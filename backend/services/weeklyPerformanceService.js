const { Op } = require('sequelize');
const db = require('../models');
const {
    LOGGED_NON_PATIENT_TYPES,
    UNLOGGED_NON_PATIENT_TYPES
} = require('../utils/actorClassifier');
const { normalizeTheme, NORMALIZED_MAPA_TEMAS } = require('./matchService');
const { PSI_REACH_DISPLAY_OFFSET } = require('../utils/psiMetricDisplayCalibration');

const WEEKLY_RUN_LOG_PREFIX = '[YELO_WEEKLY_SUMMARY_RUN]';
const FORUM_AWAITING_REPLY_LOG_PREFIX = '[FORUM_AWAITING_REPLY_REMINDER]';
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

function getBrtWindowClause(colExpr = '"createdAt"', mode = 'current', tsParam = ':refTs') {
    if (mode === 'previous') {
        return `(${colExpr} AT TIME ZONE 'America/Sao_Paulo')::date >= ((CAST(${tsParam} AS timestamptz) AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '13 days')::date
            AND (${colExpr} AT TIME ZONE 'America/Sao_Paulo')::date <= ((CAST(${tsParam} AS timestamptz) AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '7 days')::date`;
    }
    return `(${colExpr} AT TIME ZONE 'America/Sao_Paulo')::date >= ((CAST(${tsParam} AS timestamptz) AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '6 days')::date
        AND (${colExpr} AT TIME ZONE 'America/Sao_Paulo')::date <= (CAST(${tsParam} AS timestamptz) AT TIME ZONE 'America/Sao_Paulo')::date`;
}

async function fetchWeeklyMatchStatsByPsi(ids, now = new Date()) {
    const current = {};
    const previous = {};
    if (!ids.length) return { current, previous };

    const refTs = (now instanceof Date ? now : new Date(now)).toISOString();
    const run = (colName) => db.sequelize.query(
        `SELECT "${colName}" AS id,
                COUNT(*) FILTER (WHERE ${getBrtWindowClause('"createdAt"', 'current', ':refTs')})::int AS current_cnt,
                COUNT(*) FILTER (WHERE ${getBrtWindowClause('"createdAt"', 'previous', ':refTs')})::int AS previous_cnt
         FROM "MatchEvents"
         WHERE "${colName}" IN (:ids)
           AND ("createdAt" AT TIME ZONE 'America/Sao_Paulo')::date >= ((CAST(:refTs AS timestamptz) AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '13 days')::date
           AND ("createdAt" AT TIME ZONE 'America/Sao_Paulo')::date <= (CAST(:refTs AS timestamptz) AT TIME ZONE 'America/Sao_Paulo')::date
         GROUP BY "${colName}"`,
        { replacements: { ids, refTs }, type: db.sequelize.QueryTypes.SELECT }
    );

    const rows = await run('psychologistId').catch(() => run('PsychologistId')).catch(() => []);
    for (const row of (rows || [])) {
        current[row.id] = parseInt(row.current_cnt || 0, 10);
        previous[row.id] = parseInt(row.previous_cnt || 0, 10);
    }
    return { current, previous };
}

async function fetchMatchCountsByPsi(ids, since, now = null) {
    if (now) {
        const stats = await fetchWeeklyMatchStatsByPsi(ids, now);
        return stats.current;
    }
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

async function fetchPatientProfileViewsByPsi(ids, since, now = null) {
    const map = {};
    if (!ids.length) return map;

    const useBrtWindow = Boolean(now);
    const refTs = (now instanceof Date ? now : new Date(now || Date.now())).toISOString();
    const dateClause = useBrtWindow
        ? getBrtWindowClause('"createdAt"', 'current', ':refTs')
        : `"createdAt" >= :since`;

    const run = (colName, withActorFilter) => {
        const actorClause = withActorFilter
            ? `AND COALESCE("actor_type", 'patient') NOT IN (:nonPatientActors)`
            : '';
        return db.sequelize.query(
            `SELECT "${colName}" AS id, COUNT(*)::int AS cnt
             FROM "ProfileAppearanceLogs"
             WHERE "${colName}" IN (:ids)
               AND ${dateClause}
               ${actorClause}
             GROUP BY "${colName}"`,
            {
                replacements: { ids, since, refTs, nonPatientActors: NON_PATIENT_ACTORS },
                type: db.sequelize.QueryTypes.SELECT
            }
        );
    };

    const rows = await run('psychologistId', true)
        .catch(() => run('PsychologistId', true))
        .catch(() => run('psychologistId', false))
        .catch(() => run('PsychologistId', false))
        .catch(() => []);

    for (const row of (rows || [])) {
        map[row.id] = parseInt(row.cnt || 0, 10);
    }
    return map;
}

async function fetchWhatsappClicksByPsi(ids, now = new Date()) {
    const map = {};
    if (!ids.length) return map;

    const refTs = (now instanceof Date ? now : new Date(now)).toISOString();
    const run = (colName) => db.sequelize.query(
        `SELECT "${colName}" AS id, COUNT(*)::int AS cnt
         FROM "WhatsAppClickLogs"
         WHERE "${colName}" IN (:ids)
           AND ${getBrtWindowClause('"createdAt"', 'current', ':refTs')}
         GROUP BY "${colName}"`,
        { replacements: { ids, refTs }, type: db.sequelize.QueryTypes.SELECT }
    );

    const rows = await run('psychologistId').catch(() => run('PsychologistId')).catch(() => []);
    for (const row of (rows || [])) {
        map[row.id] = parseInt(row.cnt || 0, 10);
    }
    return map;
}

async function fetchWeeklyMatchedThemeCountsByPsi(ids, since, now = null) {
    const byPsi = {};
    if (!ids.length) return byPsi;

    const useBrtWindow = Boolean(now);
    const refTs = (now instanceof Date ? now : new Date(now || Date.now())).toISOString();
    const dateClause = useBrtWindow
        ? getBrtWindowClause('"createdAt"', 'current', ':refTs')
        : `"createdAt" >= :since`;

    const run = (colName) => db.sequelize.query(
        `SELECT "${colName}" AS id, "matchTags", "explainability_log"
         FROM "MatchEvents"
         WHERE "${colName}" IN (:ids)
           AND ${dateClause}
           AND ("matchTags" IS NOT NULL OR "explainability_log" IS NOT NULL)`,
        { replacements: { ids, since, refTs }, type: db.sequelize.QueryTypes.SELECT }
    );

    const rows = await run('psychologistId').catch(() => run('PsychologistId')).catch(() => []);
    for (const row of (rows || [])) {
        const tags = Array.isArray(row.matchTags) && row.matchTags.length > 0
            ? row.matchTags
            : extractExplainabilityThemes(row.explainability_log);
        if (!tags.length) continue;

        if (!byPsi[row.id]) byPsi[row.id] = {};
        const seenInRow = new Set();
        for (const tag of tags) {
            const norm = normalizeTheme(String(tag || '').trim());
            if (!norm || norm.startsWith('outro') || seenInRow.has(norm)) continue;
            seenInRow.add(norm);
            addTagCount(byPsi[row.id], tag, 1);
        }
    }
    return byPsi;
}

function makeCommentSnippet(text, maxLen = 135) {
    const clean = String(text || '')
        .replace(/<[^>]*>?/gm, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!clean) return '';
    return clean.length > maxLen ? `${clean.slice(0, maxLen).trim()}...` : clean;
}

function getCommenterFirstName(comment) {
    if (!comment || comment.isAnonymous) return 'Um(a) colega';
    const rawName = String(comment.Psychologist?.nome || comment.psychologist?.nome || '').trim();
    if (!rawName) return 'Um(a) colega';
    return rawName.split(/\s+/)[0];
}

async function fetchWeeklyForumDigestByPsi(ids, now = new Date()) {
    const digestByPsi = {};
    if (!ids.length || !db.ForumPost || !db.ForumComment) return digestByPsi;

    try {
        const refMs = (now instanceof Date ? now : new Date(now)).getTime();
        const since7d = new Date(refMs - 7 * 24 * 60 * 60 * 1000);
        const since14d = new Date(refMs - 14 * 24 * 60 * 60 * 1000);
        const since21d = new Date(refMs - 21 * 24 * 60 * 60 * 1000);

        const openPosts = await db.ForumPost.findAll({
            where: {
                redirectPostId: null,
                [Op.or]: [
                    { status: null },
                    { status: { [Op.notIn]: ['hidden_by_admin', 'hidden', 'deleted', 'archived', 'closed', 'encerrada'] } }
                ]
            },
            attributes: ['id', 'title', 'category', 'PsychologistId', 'createdAt'],
            order: [['createdAt', 'DESC']],
            limit: 300
        }).catch(() => []);

        if (!openPosts.length) return digestByPsi;

        const postById = new Map();
        const openPostIds = [];
        for (const p of openPosts) {
            postById.set(Number(p.id), p);
            openPostIds.push(p.id);
        }

        const recentComments = await db.ForumComment.findAll({
            where: {
                ForumPostId: { [Op.in]: openPostIds },
                createdAt: { [Op.gte]: since21d }
            },
            include: db.Psychologist ? [{ model: db.Psychologist, attributes: ['id', 'nome'], required: false }] : [],
            order: [['createdAt', 'ASC']]
        }).catch(() => db.ForumComment.findAll({
            where: {
                ForumPostId: { [Op.in]: openPostIds },
                createdAt: { [Op.gte]: since21d }
            },
            order: [['createdAt', 'ASC']]
        })).catch(() => []);

        const commentsByPostId = new Map();
        for (const c of recentComments) {
            const pid = Number(c.ForumPostId);
            if (!commentsByPostId.has(pid)) commentsByPostId.set(pid, []);
            commentsByPostId.get(pid).push(c);
        }

        // Precompute hot topics (Priority 3 fallback): last 7d first, fallback to 14d
        const buildHotTopics = (cutoffDate) => {
            const ranked = [];
            for (const post of openPosts) {
                const list = (commentsByPostId.get(Number(post.id)) || [])
                    .filter(c => new Date(c.createdAt).getTime() >= cutoffDate.getTime());
                if (list.length > 0) {
                    ranked.push({
                        post,
                        count: list.length,
                        lastAt: new Date(list[list.length - 1].createdAt).getTime()
                    });
                }
            }
            ranked.sort((a, b) => b.count - a.count || b.lastAt - a.lastAt);
            return ranked.slice(0, 2).map(item => ({
                postId: item.post.id,
                postTitle: item.post.title,
                category: item.post.category || 'Discussão Clínica',
                commentCount: item.count
            }));
        };

        let hotTopics = buildHotTopics(since7d);
        if (hotTopics.length === 0) {
            hotTopics = buildHotTopics(since14d);
        }

        const ownPostsByAuthor = new Map();
        for (const post of openPosts) {
            const authorId = Number(post.PsychologistId);
            if (!authorId) continue;
            if (!ownPostsByAuthor.has(authorId)) ownPostsByAuthor.set(authorId, []);
            ownPostsByAuthor.get(authorId).push(post);
        }

        for (const rawId of ids) {
            const psiId = Number(rawId);

            // Tier 1: Own open topic with unanswered colleague comment(s) in the last 14 days
            let bestUnanswered = null;
            const myOwnPosts = ownPostsByAuthor.get(psiId) || [];
            for (const post of myOwnPosts) {
                const postComments = commentsByPostId.get(Number(post.id)) || [];
                if (postComments.length === 0) continue;

                let myLastAt = 0;
                const otherRecent = [];
                for (const c of postComments) {
                    const cTime = new Date(c.createdAt).getTime();
                    if (Number(c.PsychologistId) === psiId) {
                        if (cTime > myLastAt) myLastAt = cTime;
                    } else {
                        otherRecent.push(c);
                    }
                }

                const pendingAfterMe = otherRecent.filter(c => {
                    const cTime = new Date(c.createdAt).getTime();
                    return cTime >= since14d.getTime() && cTime > myLastAt;
                });

                if (pendingAfterMe.length > 0) {
                    const latestOther = pendingAfterMe[pendingAfterMe.length - 1];
                    const latestAt = new Date(latestOther.createdAt).getTime();
                    if (!bestUnanswered || latestAt > bestUnanswered.latestAt) {
                        bestUnanswered = {
                            latestAt,
                            digest: {
                                mode: 'unanswered_own_topic',
                                postId: post.id,
                                postTitle: post.title,
                                pendingCommentsCount: pendingAfterMe.length,
                                latestCommentId: latestOther.id,
                                latestCommenterName: getCommenterFirstName(latestOther),
                                latestCommentSnippet: makeCommentSnippet(latestOther.content)
                            }
                        };
                    }
                }
            }

            if (bestUnanswered) {
                digestByPsi[rawId] = bestUnanswered.digest;
                continue;
            }

            // Tier 2: Ongoing discussion where psi commented in last 21d and peers replied after in last 7d
            let bestOngoing = null;
            for (const [pid, postComments] of commentsByPostId.entries()) {
                const post = postById.get(pid);
                if (!post || Number(post.PsychologistId) === psiId) continue;

                let myLastAt = 0;
                for (const c of postComments) {
                    if (Number(c.PsychologistId) === psiId) {
                        const cTime = new Date(c.createdAt).getTime();
                        if (cTime > myLastAt) myLastAt = cTime;
                    }
                }
                if (myLastAt <= 0) continue;

                const peerRepliesAfter = postComments.filter(c => {
                    const cTime = new Date(c.createdAt).getTime();
                    return Number(c.PsychologistId) !== psiId && cTime > myLastAt && cTime >= since7d.getTime();
                });

                if (peerRepliesAfter.length > 0) {
                    const latestReply = peerRepliesAfter[peerRepliesAfter.length - 1];
                    const latestAt = new Date(latestReply.createdAt).getTime();
                    if (!bestOngoing || latestAt > bestOngoing.latestAt) {
                        bestOngoing = {
                            latestAt,
                            digest: {
                                mode: 'ongoing_discussion',
                                postId: post.id,
                                postTitle: post.title,
                                newRepliesCount: peerRepliesAfter.length,
                                latestCommentId: latestReply.id,
                                latestCommenterName: getCommenterFirstName(latestReply),
                                latestCommentSnippet: makeCommentSnippet(latestReply.content)
                            }
                        };
                    }
                }
            }

            if (bestOngoing) {
                digestByPsi[rawId] = bestOngoing.digest;
                continue;
            }

            // Tier 3: Hot topics in the community
            if (hotTopics.length > 0) {
                digestByPsi[rawId] = {
                    mode: 'hot_topics',
                    topics: hotTopics
                };
            } else {
                digestByPsi[rawId] = null;
            }
        }
    } catch (err) {
        console.warn('⚠️ [WEEKLY_FORUM] Erro ao montar digest semanal do fórum:', err.message);
    }

    return digestByPsi;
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

    const [matchStats, viewCounts, clickCounts, matchedThemesByPsi, searchDemandCounts, forumDigests] = await Promise.all([
        fetchWeeklyMatchStatsByPsi(ids, now),
        fetchPatientProfileViewsByPsi(ids, since, now),
        fetchWhatsappClicksByPsi(ids, now),
        fetchWeeklyMatchedThemeCountsByPsi(ids, since, now),
        fetchWeeklyPatientSearchThemeCounts(since),
        fetchWeeklyForumDigestByPsi(ids, now)
    ]);

    const matchCounts = matchStats.current || {};
    const prevMatchCounts = matchStats.previous || {};
    const totalCurrentMatches = Object.values(matchCounts).reduce((acc, v) => acc + (Number(v) || 0), 0);
    // Calibração interna de alcance/visualização alinhada com /me/stats e /me/analytics (ver backend/utils/psiMetricDisplayCalibration.js)
    const peerAverage7d = eligiblePsis.length > 0
        ? parseFloat(((totalCurrentMatches / eligiblePsis.length) + PSI_REACH_DISPLAY_OFFSET).toFixed(1))
        : 0;

    return eligiblePsis.map(psi => {
        const matchesCount = (matchCounts[psi.id] || 0) + PSI_REACH_DISPLAY_OFFSET;
        const previousMatchesCount = (prevMatchCounts[psi.id] || 0) + PSI_REACH_DISPLAY_OFFSET;
        const matchesDeltaPercent = previousMatchesCount > 0
            ? Math.round(((matchesCount - previousMatchesCount) / previousMatchesCount) * 100)
            : null;
        const profileViewsCount = (viewCounts[psi.id] || 0) + PSI_REACH_DISPLAY_OFFSET;
        const whatsappClicksCount = clickCounts[psi.id] || 0;

        const psiMatchedBucket = matchedThemesByPsi[psi.id] || {};
        const topThemes = Object.values(psiMatchedBucket)
            .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'))
            .slice(0, 3)
            .map(item => item.label);

        const highlight = resolveWeeklyTopTheme({
            psi,
            matchesCount,
            profileViewsCount,
            matchedBucket: psiMatchedBucket,
            searchDemandCounts
        });

        return {
            psi,
            matchesCount,
            previousMatchesCount,
            matchesDeltaPercent,
            profileViewsCount,
            whatsappClicksCount,
            peerAverage7d,
            topThemes,
            topTheme: highlight.topTheme,
            highlightSource: highlight.source,
            forumDigest: forumDigests[psi.id] || null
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

async function findForumPostsAwaitingAuthorReply(now = new Date(), { minHours = 48, maxHours = 96 } = {}) {
    if (!db.ForumPost || !db.ForumComment || !db.Psychologist) return [];

    const refMs = (now instanceof Date ? now : new Date(now)).getTime();
    const lookbackCutoff = new Date(refMs - 30 * 24 * 60 * 60 * 1000);

    const [unsubscribedEmails, sentLogs, openPosts] = await Promise.all([
        fetchUnsubscribedEmailSet(),
        db.SystemLog
            ? db.SystemLog.findAll({
                where: { message: { [Op.like]: `${FORUM_AWAITING_REPLY_LOG_PREFIX} post:%` } },
                attributes: ['message']
            }).catch(() => [])
            : Promise.resolve([]),
        db.ForumPost.findAll({
            where: {
                redirectPostId: null,
                createdAt: { [Op.gte]: lookbackCutoff },
                [Op.or]: [
                    { status: null },
                    { status: { [Op.notIn]: ['hidden_by_admin', 'hidden', 'deleted', 'archived', 'closed', 'encerrada'] } }
                ]
            },
            attributes: ['id', 'title', 'PsychologistId', 'createdAt'],
            order: [['createdAt', 'DESC']]
        }).catch(() => [])
    ]);

    if (!openPosts.length) return [];

    const sentPostIds = new Set();
    for (const row of sentLogs) {
        const match = /post:(\d+)/.exec(String(row.message || ''));
        if (match && match[1]) sentPostIds.add(Number(match[1]));
    }

    const candidatePosts = openPosts.filter(p => p.PsychologistId && !sentPostIds.has(Number(p.id)));
    if (!candidatePosts.length) return [];

    const postIds = candidatePosts.map(p => p.id);
    const comments = await db.ForumComment.findAll({
        where: { ForumPostId: { [Op.in]: postIds } },
        attributes: ['id', 'ForumPostId', 'PsychologistId', 'content', 'isAnonymous', 'createdAt'],
        order: [['createdAt', 'ASC']]
    }).catch(() => []);

    if (!comments.length) return [];

    const allPsiIds = Array.from(new Set([
        ...candidatePosts.map(p => Number(p.PsychologistId)),
        ...comments.map(c => Number(c.PsychologistId))
    ].filter(id => Number.isFinite(id) && id > 0)));

    const psiRows = allPsiIds.length > 0
        ? await db.Psychologist.findAll({
            where: { id: { [Op.in]: allPsiIds } },
            attributes: ['id', 'nome', 'email', 'isAdmin', 'deletedAt']
        }).catch(() => [])
        : [];

    const psiById = new Map();
    for (const psi of psiRows) {
        psiById.set(Number(psi.id), psi);
    }

    const commentsByPostId = new Map();
    for (const c of comments) {
        const pid = Number(c.ForumPostId);
        if (!commentsByPostId.has(pid)) commentsByPostId.set(pid, []);
        commentsByPostId.get(pid).push(c);
    }

    const results = [];
    for (const post of candidatePosts) {
        const author = psiById.get(Number(post.PsychologistId));
        if (!author || author.isAdmin || author.deletedAt) continue;
        const email = String(author.email || '').trim().toLowerCase();
        if (!email || unsubscribedEmails.has(email)) continue;

        const postComments = commentsByPostId.get(Number(post.id)) || [];
        if (!postComments.length) continue;

        const hasAuthorComment = postComments.some(c => Number(c.PsychologistId) === Number(post.PsychologistId));
        if (hasAuthorComment) continue;

        const colleagueComments = postComments.filter(c => {
            if (Number(c.PsychologistId) === Number(post.PsychologistId)) return false;
            const commenter = psiById.get(Number(c.PsychologistId));
            return !(commenter && commenter.isAdmin);
        });
        if (!colleagueComments.length) continue;

        const firstPeerAt = new Date(colleagueComments[0].createdAt).getTime();
        const ageHours = (refMs - firstPeerAt) / (1000 * 60 * 60);
        if (ageHours < minHours || ageHours > maxHours) continue;

        const commentsPreview = colleagueComments.slice(-3).map(c => {
            const commenter = psiById.get(Number(c.PsychologistId));
            return {
                authorName: c.isAnonymous
                    ? 'Um(a) colega'
                    : (String(commenter?.nome || '').trim().split(/\s+/)[0] || 'Um(a) colega'),
                snippet: makeCommentSnippet(c.content, 140)
            };
        });

        results.push({
            postId: post.id,
            postTitle: post.title,
            author: { id: author.id, nome: author.nome, email: author.email },
            commentsCount: colleagueComments.length,
            latestCommentId: colleagueComments[colleagueComments.length - 1]?.id || null,
            commentsPreview
        });
    }

    return results;
}

async function markForumAwaitingReplyReminderSent(postId, meta = {}) {
    if (!db.SystemLog) return;
    try {
        await db.SystemLog.create({
            level: 'info',
            message: `${FORUM_AWAITING_REPLY_LOG_PREFIX} post:${postId}`,
            meta
        });
    } catch (_) {}
}

module.exports = {
    WEEKLY_RUN_LOG_PREFIX,
    FORUM_AWAITING_REPLY_LOG_PREFIX,
    NON_PATIENT_ACTORS,
    getBrtScheduleInfo,
    parseProfileThemes,
    extractExplainabilityThemes,
    getEligiblePsychologists,
    fetchWeeklyMatchStatsByPsi,
    fetchMatchCountsByPsi,
    fetchPatientProfileViewsByPsi,
    fetchWhatsappClicksByPsi,
    fetchWeeklyMatchedThemeCountsByPsi,
    fetchWeeklyPatientSearchThemeCounts,
    fetchWeeklyForumDigestByPsi,
    resolveWeeklyTopTheme,
    buildWeeklyPerformanceBatch,
    hasWeeklySummaryRunToday,
    markWeeklySummaryRunToday,
    findForumPostsAwaitingAuthorReply,
    markForumAwaitingReplyReminderSent
};
