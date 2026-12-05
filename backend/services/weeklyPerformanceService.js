const { Op } = require('sequelize');
const db = require('../models');
const {
    LOGGED_NON_PATIENT_TYPES,
    UNLOGGED_NON_PATIENT_TYPES
} = require('../utils/actorClassifier');
const { normalizeTheme, NORMALIZED_MAPA_TEMAS } = require('./matchService');

const WEEKLY_RUN_LOG_PREFIX = '[YELO_WEEKLY_SUMMARY_RUN]';
const NON_PATIENT_ACTORS = Array.from(new Set([
    ...LOGGED_NON_PATIENT_TYPES,
    ...UNLOGGED_NON_PATIENT_TYPES,
    'internal',
    'team'
]));

function getBrtScheduleInfo(now = new Date()) {
    const ref = now instanceof Date ? now : new Date(now);
    const weekdayShort = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Sao_Paulo',
        weekday: 'short'
    }).format(ref);
    const hourStr = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        hour12: false
    }).format(ref);
    const brtDateKey = ref.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    return {
        isFriday: weekdayShort === 'Fri',
        brtHour: parseInt(hourStr, 10) % 24,
        brtDateKey
    };
}

function parseProfileThemes(rawTemas) {
    if (!rawTemas) return [];
    let arr = [];
    if (Array.isArray(rawTemas)) {
        arr = rawTemas;
    } else if (typeof rawTemas === 'string') {
        const trimmed = rawTemas.trim();
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) arr = parsed;
            } catch (_) {}
        }
        if (arr.length === 0) arr = trimmed.split(',');
    }
    return arr.map(t => String(t || '').trim()).filter(Boolean);
}

function extractExplainabilityThemes(explainabilityLog) {
    if (!explainabilityLog) return [];
    let parsed = explainabilityLog;
    if (typeof parsed === 'string') {
        try { parsed = JSON.parse(parsed); } catch (_) { return []; }
    }
    const positives = Array.isArray(parsed?.positives) ? parsed.positives : [];
    const themes = [];
    for (const item of positives) {
        const match = /^Especialista em\s+(.+)$/i.exec(String(item || '').trim());
        if (match && match[1]) themes.push(match[1].trim());
    }
    return themes;
}

function addTagCount(bucket, rawTag, weight = 1) {
    const clean = String(rawTag || '').trim();
    const norm = normalizeTheme(clean);
    if (!norm || norm.startsWith('outro')) return;
    if (!bucket[norm]) {
        bucket[norm] = { label: clean, count: 0 };
    }
    bucket[norm].count += weight;
}

async function fetchUnsubscribedEmailSet() {
    try {
        const rows = await db.sequelize.query(
            `SELECT DISTINCT LOWER(TRIM("email")) AS email FROM "NewsletterSubscriptions" WHERE LOWER(COALESCE("status", '')) = 'unsubscribed'`,
            { type: db.sequelize.QueryTypes.SELECT }
        );
        return new Set((rows || []).map(r => r.email).filter(Boolean));
    } catch (_) {
        return new Set();
    }
}

async function getEligiblePsychologists(now = new Date()) {
    const [candidates, unsubscribedEmails] = await Promise.all([
        db.Psychologist.findAll({
            where: {
                status: 'active',
                deletedAt: null,
                profile_paused: { [Op.ne]: true },
                email: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: '' }] },
                plano: { [Op.or]: [{ [Op.ne]: 'Comunidade' }, { [Op.is]: null }] },
                [Op.or]: [
                    { is_exempt: true },
                    { planExpiresAt: { [Op.gt]: now } }
                ]
            },
            order: [['id', 'ASC']]
        }),
        fetchUnsubscribedEmailSet()
    ]);

    return candidates.filter(psi => {
        const email = String(psi.email || '').trim().toLowerCase();
        return email && !unsubscribedEmails.has(email);
    });
}

async function fetchMatchCountsByPsi(ids, since) {
    const map = {};
    if (!ids.length) return map;

    const run = (colName) => db.sequelize.query(
        `SELECT "${colName}" AS id, COUNT(*)::int AS cnt
         FROM "MatchEvents"
         WHERE "${colName}" IN (:ids) AND "createdAt" >= :since
         GROUP BY "${colName}"`,
        { replacements: { ids, since }, type: db.sequelize.QueryTypes.SELECT }
    );

    const rows = await run('psychologistId').catch(() => run('PsychologistId')).catch(() => []);
    for (const row of (rows || [])) {
        map[row.id] = parseInt(row.cnt || 0, 10);
    }
    return map;
}

async function fetchPatientProfileViewsByPsi(ids, since) {
    const map = {};
    if (!ids.length) return map;

    const run = (colName, withActorFilter) => {
        const actorClause = withActorFilter
            ? `AND COALESCE("actor_type", 'patient') NOT IN (:nonPatientActors)`
            : '';
        return db.sequelize.query(
            `SELECT "${colName}" AS id, COUNT(*)::int AS cnt
             FROM "ProfileAppearanceLogs"
             WHERE "${colName}" IN (:ids)
               AND "createdAt" >= :since
               ${actorClause}
             GROUP BY "${colName}"`,
            {
                replacements: { ids, since, nonPatientActors: NON_PATIENT_ACTORS },
                type: db.sequelize.QueryTypes.SELECT
            }
        );
    };

    const rows = await run('psychologistId', true)
        .catch(() => run('PsychologistId', true))
        .catch(() => run('psychologistId', false))
        .catch(() => []);

    for (const row of (rows || [])) {
        map[row.id] = parseInt(row.cnt || 0, 10);
    }
    return map;
}

async function fetchWeeklyMatchedThemeCountsByPsi(ids, since) {
    const byPsi = {};
    if (!ids.length) return byPsi;

    const run = (colName) => db.sequelize.query(
        `SELECT "${colName}" AS id, "matchTags", "explainability_log"
         FROM "MatchEvents"
         WHERE "${colName}" IN (:ids)
           AND "createdAt" >= :since
           AND ("matchTags" IS NOT NULL OR "explainability_log" IS NOT NULL)`,
        { replacements: { ids, since }, type: db.sequelize.QueryTypes.SELECT }
    );

    const rows = await run('psychologistId').catch(() => run('PsychologistId')).catch(() => []);
    for (const row of (rows || [])) {
        const tags = Array.isArray(row.matchTags) && row.matchTags.length > 0
            ? row.matchTags
            : extractExplainabilityThemes(row.explainability_log);
        if (!tags.length) continue;

        if (!byPsi[row.id]) byPsi[row.id] = {};
        for (const tag of tags) {
            addTagCount(byPsi[row.id], tag, 1);
        }
    }
    return byPsi;
}

async function fetchWeeklyPatientSearchThemeCounts(since) {
    const counts = {};
    const rows = await db.sequelize.query(
        `WITH all_temas AS (
            SELECT value AS raw_tema
            FROM "DemandSearches",
            LATERAL jsonb_array_elements_text(CAST("searchParams" AS JSONB)->'temas') AS value
            WHERE "deletedAt" IS NULL
              AND "createdAt" >= :since
              AND COALESCE("is_disqualified", false) = false
              AND COALESCE(CAST("searchParams" AS JSONB)->>'respondent_type', 'patient') NOT IN (:nonPatientActors)
              AND NOT ((CAST("searchParams" AS JSONB)->>'avaliacao_ux') IS NOT NULL AND (CAST("searchParams" AS JSONB)->>'temas') IS NULL AND (CAST("searchParams" AS JSONB)->>'idade') IS NULL)
              AND CAST("searchParams" AS JSONB)->'temas' IS NOT NULL
              AND jsonb_typeof(CAST("searchParams" AS JSONB)->'temas') = 'array'

            UNION ALL

            SELECT CAST("searchParams" AS JSONB)->>'temas' AS raw_tema
            FROM "DemandSearches"
            WHERE "deletedAt" IS NULL
              AND "createdAt" >= :since
              AND COALESCE("is_disqualified", false) = false
              AND COALESCE(CAST("searchParams" AS JSONB)->>'respondent_type', 'patient') NOT IN (:nonPatientActors)
              AND NOT ((CAST("searchParams" AS JSONB)->>'avaliacao_ux') IS NOT NULL AND (CAST("searchParams" AS JSONB)->>'temas') IS NULL AND (CAST("searchParams" AS JSONB)->>'idade') IS NULL)
              AND CAST("searchParams" AS JSONB)->'temas' IS NOT NULL
              AND jsonb_typeof(CAST("searchParams" AS JSONB)->'temas') = 'string'
        )
        SELECT raw_tema, COUNT(*)::int AS cnt
        FROM all_temas
        WHERE raw_tema IS NOT NULL AND TRIM(raw_tema) != '' AND raw_tema NOT ILIKE 'Outro%'
        GROUP BY raw_tema`,
        {
            replacements: { since, nonPatientActors: NON_PATIENT_ACTORS },
            type: db.sequelize.QueryTypes.SELECT
        }
    ).catch(() => []);

    for (const row of (rows || [])) {
        const cnt = parseInt(row.cnt || 0, 10);
        if (cnt <= 0) continue;
        addTagCount(counts, row.raw_tema, cnt);

        const normSearch = normalizeTheme(row.raw_tema);
        const expanded = NORMALIZED_MAPA_TEMAS[normSearch] || [];
        for (const subNorm of expanded) {
            if (!counts[subNorm]) counts[subNorm] = { label: subNorm, count: 0 };
            counts[subNorm].count += cnt;
        }
    }
    return counts;
}

function resolveWeeklyTopTheme({ psi, matchesCount, profileViewsCount, matchedBucket, searchDemandCounts }) {
    if (matchesCount <= 0 && profileViewsCount <= 0) {
        return { topTheme: null, source: 'no_activity' };
    }

    const psiThemes = parseProfileThemes(psi.temas_atuacao);
    const psiOrderMap = new Map();
    psiThemes.forEach((t, idx) => {
        const norm = normalizeTheme(t);
        if (norm && !psiOrderMap.has(norm)) psiOrderMap.set(norm, idx);
    });

    const matchedEntries = Object.entries(matchedBucket || {});
    if (matchedEntries.length > 0) {
        matchedEntries.sort(([normA, a], [normB, b]) => {
            if (b.count !== a.count) return b.count - a.count;
            const searchDiff = (searchDemandCounts[normB]?.count || 0) - (searchDemandCounts[normA]?.count || 0);
            if (searchDiff !== 0) return searchDiff;
            const orderA = psiOrderMap.has(normA) ? psiOrderMap.get(normA) : Number.MAX_SAFE_INTEGER;
            const orderB = psiOrderMap.has(normB) ? psiOrderMap.get(normB) : Number.MAX_SAFE_INTEGER;
            return orderA - orderB;
        });
        return { topTheme: matchedEntries[0][1].label, source: 'match_events' };
    }

    let bestDemandTheme = null;
    let bestDemandCount = 0;
    for (const theme of psiThemes) {
        const norm = normalizeTheme(theme);
        const demandCount = searchDemandCounts[norm]?.count || 0;
        if (demandCount > bestDemandCount) {
            bestDemandCount = demandCount;
            bestDemandTheme = theme;
        }
    }

    if (bestDemandTheme && bestDemandCount > 0) {
        return { topTheme: bestDemandTheme, source: 'demand_searches' };
    }

    return { topTheme: null, source: 'generic_active' };
}

async function buildWeeklyPerformanceBatch(now = new Date()) {
    const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const eligiblePsis = await getEligiblePsychologists(now);
    const ids = eligiblePsis.map(p => p.id);

    const [matchCounts, viewCounts, matchedThemesByPsi, searchDemandCounts] = await Promise.all([
        fetchMatchCountsByPsi(ids, since),
        fetchPatientProfileViewsByPsi(ids, since),
        fetchWeeklyMatchedThemeCountsByPsi(ids, since),
        fetchWeeklyPatientSearchThemeCounts(since)
    ]);

    return eligiblePsis.map(psi => {
        const matchesCount = matchCounts[psi.id] || 0;
        const profileViewsCount = viewCounts[psi.id] || 0;
        const highlight = resolveWeeklyTopTheme({
            psi,
            matchesCount,
            profileViewsCount,
            matchedBucket: matchedThemesByPsi[psi.id],
            searchDemandCounts
        });

        return {
            psi,
            matchesCount,
            profileViewsCount,
            topTheme: highlight.topTheme,
            highlightSource: highlight.source
        };
    });
}

async function hasWeeklySummaryRunToday(brtDateKey) {
    if (!db.SystemLog) return false;
    try {
        const existing = await db.SystemLog.findOne({
            where: { message: `${WEEKLY_RUN_LOG_PREFIX} ${brtDateKey}` }
        });
        return Boolean(existing);
    } catch (_) {
        return false;
    }
}

async function markWeeklySummaryRunToday(brtDateKey, meta = {}) {
    if (!db.SystemLog) return;
    try {
        await db.SystemLog.create({
            level: 'info',
            message: `${WEEKLY_RUN_LOG_PREFIX} ${brtDateKey}`,
            meta
        });
    } catch (_) {}
}

module.exports = {
    WEEKLY_RUN_LOG_PREFIX,
    NON_PATIENT_ACTORS,
    getBrtScheduleInfo,
    parseProfileThemes,
    extractExplainabilityThemes,
    getEligiblePsychologists,
    fetchMatchCountsByPsi,
    fetchPatientProfileViewsByPsi,
    fetchWeeklyMatchedThemeCountsByPsi,
    fetchWeeklyPatientSearchThemeCounts,
    resolveWeeklyTopTheme,
    buildWeeklyPerformanceBatch,
    hasWeeklySummaryRunToday,
    markWeeklySummaryRunToday
};
