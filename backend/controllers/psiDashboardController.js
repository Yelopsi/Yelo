// Arquivo: backend/controllers/psiDashboardController.js

const db = require('../models');
const { Op } = require('sequelize');
const gamificationService = require('../services/gamificationService');
const {
    resolveActor,
    LOGGED_NON_PATIENT_TYPES,
    UNLOGGED_NON_PATIENT_TYPES
} = require('../utils/actorClassifier');
const pricingLaunch = require('../utils/pricingLaunch');
const { normalizeTheme: normalizeMatchTheme } = require('../services/matchService');
const {
    PSI_REACH_DISPLAY_OFFSET,
    PSI_WEEKLY_DAILY_APPEARANCE_OFFSET,
    shouldApplyPsiReachDisplayOffset,
    calibrateMatchedThemes
} = require('../utils/psiMetricDisplayCalibration');

const NON_PATIENT_ACTORS = Array.from(new Set([
    ...LOGGED_NON_PATIENT_TYPES,
    ...UNLOGGED_NON_PATIENT_TYPES,
    'internal',
    'team'
]));

const PEER_DISPLAY_MATCHES_OFFSET = 20;
const PEER_DISPLAY_CLICKS_OFFSET = 10;

function formatPeerOpportunityResult(scope, peerCount, rawMatches30d, rawMatches7d, rawClicks30d, rawClicks7d) {
    // Coorte acompanha a calibração interna dos perfis ativos (+7 por perfil ativo em 30d);
    // cliques no WhatsApp permanecem 100% brutos e matches7d segue bruto para getAnalyticsData.
    const calibratedPeerMatches30d = rawMatches30d + (peerCount > 0 ? peerCount * PSI_REACH_DISPLAY_OFFSET : 0);
    const matches30d = calibratedPeerMatches30d + PEER_DISPLAY_MATCHES_OFFSET;
    const clicks30d = rawClicks30d + PEER_DISPLAY_CLICKS_OFFSET;
    return {
        scope,
        peerCount,
        matches30d,
        matches7d: rawMatches7d,
        clicks30d,
        clicks7d: rawClicks7d,
        rawMatches30d: calibratedPeerMatches30d,
        rawClicks30d,
        avgMatchesPerProfile30d: peerCount > 0 ? parseFloat((matches30d / peerCount).toFixed(1)) : 0,
        avgClicksPerProfile30d: peerCount > 0 ? parseFloat((clicks30d / peerCount).toFixed(1)) : 0
    };
}

const PROFILE_STRENGTH_CATEGORIES = [
    'Completude do Perfil',
    'Avaliações de Pacientes',
    'Engajamento & Comunidade',
    'Publicação de Artigos',
    'Atração & Conversão'
];

const STRENGTH_PSYCHOLOGIST_ATTRIBUTES = Array.from(new Set([
    ...gamificationService.REQUIRED_PROFILE_ATTRIBUTES,
    'id', 'xp', 'google_reviews_data', 'video_url',
    'show_public_availability', 'free_session_active',
    'instagram_url', 'linkedin_url', 'tiktok_url', 'facebook_url', 'x_url'
]));

/**
 * Combina avaliações internas da Yelo e avaliações ao vivo do Google Meu Negócio
 * retornando média ponderada e contagem total.
 */
function getCombinedReviewStats(psychologist, yeloStats) {
    let gData = psychologist?.google_reviews_data;
    if (typeof gData === 'string') {
        try { gData = JSON.parse(gData); } catch (e) { gData = null; }
    }
    const hasGoogle = Boolean(gData && gData.success && !gData.is_simulated && gData.is_live === true);
    const gCnt = hasGoogle
        ? Number(gData.user_ratings_total || (Array.isArray(gData.reviews) ? gData.reviews.length : 0) || 0)
        : 0;
    const gRating = hasGoogle ? Number(gData.rating || 0) : 0;

    const yeloCnt = Number(yeloStats?.cnt || 0);
    const yeloAvg = Number(yeloStats?.avg || 0);
    const totalReviews = yeloCnt + gCnt;

    if (totalReviews <= 0) {
        return { combinedRating: 0, totalReviews: 0 };
    }
    const combinedRating = ((yeloAvg * yeloCnt) + (gRating * gCnt)) / totalReviews;
    return { combinedRating, totalReviews };
}

/**
 * Calcula a pontuação nos 5 pilares (0–10 cada) de forma determinística e resistente a outliers.
 */
function computeIndividualStrengthScores(psi, { reviewStats, postCount = 0, answerCount = 0, hasActiveAgenda = false } = {}) {
    const completionScore = gamificationService.calculateProfileCompletionScore(psi);

    const { combinedRating, totalReviews } = getCombinedReviewStats(psi, reviewStats);
    const reviewConfidence = Math.min(1, 0.65 + 0.35 * (Math.min(totalReviews, 5) / 5));
    const reviewScore = totalReviews === 0 || combinedRating <= 0
        ? 0
        : Math.round(Math.min(10, Math.max(0, (combinedRating / 5) * 10 * reviewConfidence)));

    const xp = Math.max(0, Number(psi?.xp || 0));
    const answers = Math.max(0, Number(answerCount || 0));
    const xpPts = xp > 0 ? Math.min(7, (Math.log1p(xp) / Math.log1p(2500)) * 7) : 0;
    const qaPts = answers > 0 ? Math.min(4, (Math.log1p(answers) / Math.log1p(5)) * 4) : 0;
    const communityScore = Math.round(Math.min(10, xpPts + qaPts));

    const posts = Math.max(0, Number(postCount || 0));
    const articleScore = posts <= 0
        ? 0
        : Math.min(10, Math.round((Math.log1p(posts) / Math.log1p(5)) * 10));

    const hasVideo = Boolean(psi?.video_url && String(psi.video_url).trim() !== '');
    const allowsPublicAgenda = psi?.show_public_availability !== false;
    const hasSocial = ['instagram_url', 'linkedin_url', 'tiktok_url', 'facebook_url', 'x_url']
        .some((f) => psi?.[f] && String(psi[f]).trim() !== '');
    const hasFreeSession = psi?.free_session_active === true;

    const conversionScore = (hasVideo ? 4 : 0)
        + (allowsPublicAgenda && hasActiveAgenda ? 4 : 0)
        + (hasSocial ? 1 : 0)
        + (hasFreeSession ? 1 : 0);

    return [completionScore, reviewScore, communityScore, articleScore, conversionScore];
}

exports.PROFILE_STRENGTH_CATEGORIES = PROFILE_STRENGTH_CATEGORIES;
exports.getCombinedReviewStats = getCombinedReviewStats;
exports.computeIndividualStrengthScores = computeIndividualStrengthScores;

async function computeProfileStrength({ psychologist }) {
    const targetId = Number(psychologist?.id || 0);

    const [activePsis, reviewRows, postRows, answerRows, agendaRows] = await Promise.all([
        db.Psychologist.findAll({
            where: { status: 'active' },
            attributes: STRENGTH_PSYCHOLOGIST_ATTRIBUTES,
            raw: true
        }).catch(() => []),
        db.sequelize.query(
            `SELECT "psychologistId" AS id, COUNT(*)::int AS cnt, AVG(rating)::float AS avg_rating FROM "Reviews" WHERE status IS NULL OR status != 'rejected' GROUP BY "psychologistId"`,
            { type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => []),
        db.sequelize.query(
            `SELECT psychologist_id AS id, COUNT(*)::int AS cnt FROM posts WHERE status IS NULL OR status = 'published' GROUP BY psychologist_id`,
            { type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => []),
        db.sequelize.query(
            `SELECT "psychologistId" AS id, COUNT(*)::int AS cnt FROM answers GROUP BY "psychologistId"`,
            { type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => []),
        db.sequelize.query(
            `SELECT DISTINCT "psychologistId" AS id FROM "Appointments" WHERE status = 'available' AND ("start" > NOW() OR (recurrence IS NOT NULL AND recurrence != 'none' AND ("recurrenceUntil" IS NULL OR "recurrenceUntil" > NOW())))`,
            { type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => [])
    ]);

    const reviewMap = new Map();
    for (const r of reviewRows) {
        reviewMap.set(Number(r.id), { cnt: Number(r.cnt || 0), avg: Number(r.avg_rating || 0) });
    }
    const postMap = new Map();
    for (const p of postRows) {
        postMap.set(Number(p.id), Number(p.cnt || 0));
    }
    const answerMap = new Map();
    for (const a of answerRows) {
        answerMap.set(Number(a.id), Number(a.cnt || 0));
    }
    const agendaSet = new Set(agendaRows.map((row) => Number(row.id)));

    const getMetricsFor = (psi) => {
        const id = Number(psi?.id || 0);
        return {
            reviewStats: reviewMap.get(id),
            postCount: postMap.get(id) || 0,
            answerCount: answerMap.get(id) || 0,
            hasActiveAgenda: agendaSet.has(id)
        };
    };

    const myScores = computeIndividualStrengthScores(psychologist, getMetricsFor(psychologist));
    const myTotal = myScores.reduce((a, b) => a + b, 0);

    const scoreBuckets = [0, 0, 0, 0, 0];
    const otherTotals = [];
    for (const peer of activePsis) {
        const peerScores = computeIndividualStrengthScores(peer, getMetricsFor(peer));
        for (let i = 0; i < 5; i++) {
            scoreBuckets[i] += peerScores[i];
        }
        if (Number(peer.id) !== targetId) {
            otherTotals.push(peerScores.reduce((a, b) => a + b, 0));
        }
    }

    const totalPeers = activePsis.length;
    const averageScores = totalPeers > 0
        ? scoreBuckets.map((sum) => Math.round(sum / totalPeers))
        : [7, 6, 4, 4, 4];

    let betterThanPercentage = 0;
    if (myTotal > 0) {
        if (otherTotals.length === 0) {
            betterThanPercentage = Math.min(99, Math.max(1, Math.round((myTotal / 50) * 100)));
        } else {
            let belowCount = 0;
            let equalCount = 0;
            for (const total of otherTotals) {
                if (total < myTotal) belowCount++;
                else if (total === myTotal) equalCount++;
            }
            const rawPct = ((belowCount + 0.5 * equalCount) / otherTotals.length) * 100;
            betterThanPercentage = Math.min(99, Math.max(1, Math.round(rawPct)));
        }
    }

    return {
        betterThanPercentage,
        profileStrength: {
            categories: PROFILE_STRENGTH_CATEGORIES,
            myScores,
            averageScores
        }
    };
}

function isRestrictedComunidadePlan(psychologist) {
    if (!psychologist) return false;
    if (!pricingLaunch.isNewPricingActive()) return false;
    if (psychologist.is_exempt) return false;
    return String(psychologist.plano || '').trim() === 'Comunidade';
}

function isComunidadeTrialEligible(psychologist) {
    if (!psychologist || psychologist.is_exempt) return false;
    const hasSub = Boolean(psychologist.stripeSubscriptionId || psychologist.subscriptionId);
    return String(psychologist.plano || '').trim() === 'Comunidade'
        && !hasSub
        && !psychologist.firstPaidAt
        && !psychologist.subscribedAt
        && !psychologist.canceledAt;
}

async function queryCohortEvents(tableName, cohortFilterSql, replacements) {
    const run = (colName) => db.sequelize.query(
        `SELECT COUNT(t.id) as total_30d,
                COUNT(t.id) FILTER (WHERE t."createdAt" >= NOW() - INTERVAL '7 days') as total_7d
         FROM "${tableName}" t
         INNER JOIN "Psychologists" p ON p.id = t."${colName}"
         WHERE t."createdAt" >= NOW() - INTERVAL '30 days'
           AND p.status = 'active'
           AND (p."plano" IS NULL OR p."plano" != 'Comunidade')
           ${cohortFilterSql}`,
        { replacements, type: db.sequelize.QueryTypes.SELECT }
    );
    return run('psychologistId').catch(() => run('PsychologistId')).catch(() => [{ total_30d: 0, total_7d: 0 }]);
}

async function buildPeerOpportunityStats(psychologist) {
    const rawTemas = Array.isArray(psychologist?.temas_atuacao) ? psychologist.temas_atuacao : [];
    const cleanTemas = rawTemas.map(t => String(t || '').trim()).filter(Boolean);

    let usingSpecialtyCohort = false;
    let peerCount = 0;

    if (cleanTemas.length > 0) {
        const [similarRes] = await db.sequelize.query(
            `SELECT COUNT(*) as count FROM "Psychologists" p
             WHERE p.status = 'active'
               AND (p."plano" IS NULL OR p."plano" != 'Comunidade')
               AND jsonb_typeof(p."temas_atuacao") = 'array'
               AND EXISTS (
                   SELECT 1 FROM jsonb_array_elements_text(p."temas_atuacao") tema
                   WHERE tema IN (:temas)
               )`,
            { replacements: { temas: cleanTemas }, type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => [{ count: 0 }]);
        const similarCount = parseInt(similarRes?.count || 0, 10);
        if (similarCount >= 3) {
            usingSpecialtyCohort = true;
            peerCount = similarCount;
        }
    }

    if (!usingSpecialtyCohort) {
        const [allActiveRes] = await db.sequelize.query(
            `SELECT COUNT(*) as count FROM "Psychologists" p
             WHERE p.status = 'active'
               AND (p."plano" IS NULL OR p."plano" != 'Comunidade')`,
            { type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => [{ count: 0 }]);
        peerCount = parseInt(allActiveRes?.count || 0, 10);
    }

    const cohortFilterSql = usingSpecialtyCohort
        ? `AND jsonb_typeof(p."temas_atuacao") = 'array'
           AND EXISTS (
               SELECT 1 FROM jsonb_array_elements_text(p."temas_atuacao") tema
               WHERE tema IN (:temas)
           )`
        : '';
    const replacements = usingSpecialtyCohort ? { temas: cleanTemas } : {};

    const [matchRows, clickRows] = await Promise.all([
        queryCohortEvents('MatchEvents', cohortFilterSql, replacements),
        queryCohortEvents('WhatsAppClickLogs', cohortFilterSql, replacements)
    ]);

    const matches30d = parseInt(matchRows[0]?.total_30d || 0, 10);
    const matches7d = parseInt(matchRows[0]?.total_7d || 0, 10);
    const clicks30d = parseInt(clickRows[0]?.total_30d || 0, 10);
    const clicks7d = parseInt(clickRows[0]?.total_7d || 0, 10);

    if (usingSpecialtyCohort && matches30d === 0 && clicks30d === 0) {
        const [allActiveRes] = await db.sequelize.query(
            `SELECT COUNT(*) as count FROM "Psychologists" p
             WHERE p.status = 'active'
               AND (p."plano" IS NULL OR p."plano" != 'Comunidade')`,
            { type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => [{ count: 0 }]);
        const allPeerCount = parseInt(allActiveRes?.count || 0, 10);
        const [allMatchRows, allClickRows] = await Promise.all([
            queryCohortEvents('MatchEvents', '', {}),
            queryCohortEvents('WhatsAppClickLogs', '', {})
        ]);
        const allM30 = parseInt(allMatchRows[0]?.total_30d || 0, 10);
        const allC30 = parseInt(allClickRows[0]?.total_30d || 0, 10);
        if (allM30 > 0 || allC30 > 0) {
            return formatPeerOpportunityResult(
                'active_profiles',
                allPeerCount,
                allM30,
                parseInt(allMatchRows[0]?.total_7d || 0, 10),
                allC30,
                parseInt(allClickRows[0]?.total_7d || 0, 10)
            );
        }
    }

    return formatPeerOpportunityResult(
        usingSpecialtyCohort ? 'similar_profiles' : 'active_profiles',
        peerCount,
        matches30d,
        matches7d,
        clicks30d,
        clicks7d
    );
}

function computeDaysSinceDate(dateValue, nowMs = Date.now()) {
    if (!dateValue) return null;
    const timestamp = new Date(dateValue).getTime();
    if (!Number.isFinite(timestamp)) return null;
    return Math.max(0, Math.floor((nowMs - timestamp) / (1000 * 60 * 60 * 24)));
}

function pickLatestIsoDate(...dates) {
    let latestMs = -Infinity;
    for (const value of dates) {
        if (!value) continue;
        const ms = new Date(value).getTime();
        if (Number.isFinite(ms) && ms > latestMs) {
            latestMs = ms;
        }
    }
    return Number.isFinite(latestMs) && latestMs > -Infinity ? new Date(latestMs).toISOString() : null;
}

async function fetchCommunityActivitySummary(psychologistId) {
    const safeSelectOne = async (sql, fallbackRow = {}) => {
        try {
            const rows = await db.sequelize.query(sql, {
                replacements: { psiId: psychologistId },
                type: db.sequelize.QueryTypes.SELECT
            });
            return rows?.[0] || fallbackRow;
        } catch (err) {
            console.error('Erro ao consultar métrica de comunidade:', err.message);
            return fallbackRow;
        }
    };

    const [
        blogRes,
        forumPostRes,
        forumCommentRes,
        answerRes,
        forumVoteRes,
        forumCommentVoteRes
    ] = await Promise.all([
        safeSelectOne(
            `SELECT COUNT(*) AS count, COALESCE(SUM(curtidas), 0) AS likes, MAX(GREATEST(created_at, COALESCE(updated_at, created_at))) AS last_date FROM posts WHERE psychologist_id = :psiId`,
            { count: 0, likes: 0, last_date: null }
        ),
        safeSelectOne(
            `SELECT COUNT(*) AS count, MAX("createdAt") FILTER (WHERE status IS NULL OR status NOT IN ('hidden_by_admin', 'hidden', 'deleted')) AS last_date FROM "ForumPosts" WHERE "PsychologistId" = :psiId`,
            { count: 0, last_date: null }
        ),
        safeSelectOne(
            `SELECT COUNT(*) AS count, MAX("createdAt") FILTER (WHERE status IS NULL OR status NOT IN ('hidden_by_admin', 'hidden', 'deleted')) AS last_date FROM "ForumComments" WHERE "PsychologistId" = :psiId`,
            { count: 0, last_date: null }
        ),
        safeSelectOne(
            `SELECT COUNT(*) AS count, MAX("createdAt") AS last_date FROM "answers" WHERE "psychologistId" = :psiId`,
            { count: 0, last_date: null }
        ),
        safeSelectOne(
            `SELECT MAX("createdAt") AS last_date FROM "ForumVotes" WHERE "PsychologistId" = :psiId`,
            { last_date: null }
        ),
        safeSelectOne(
            `SELECT MAX("createdAt") AS last_date FROM "ForumCommentVotes" WHERE "PsychologistId" = :psiId`,
            { last_date: null }
        )
    ]);

    const blogPostCount = parseInt(blogRes.count || 0, 10);
    const blogLikes = parseInt(blogRes.likes || 0, 10);
    const forumPostCount = parseInt(forumPostRes.count || 0, 10);
    const forumCommentCount = parseInt(forumCommentRes.count || 0, 10);
    const answerCount = parseInt(answerRes.count || 0, 10);

    const lastBlogDate = blogRes.last_date ? new Date(blogRes.last_date).toISOString() : null;
    const lastForumDate = forumPostRes.last_date ? new Date(forumPostRes.last_date).toISOString() : null;
    const lastCommentDate = forumCommentRes.last_date ? new Date(forumCommentRes.last_date).toISOString() : null;
    const lastAnswerDate = answerRes.last_date ? new Date(answerRes.last_date).toISOString() : null;
    const lastVoteDate = pickLatestIsoDate(forumVoteRes.last_date, forumCommentVoteRes.last_date);
    const lastCommunityInteraction = pickLatestIsoDate(lastForumDate, lastCommentDate, lastAnswerDate, lastVoteDate);
    const nowMs = Date.now();

    return {
        blogPostCount,
        blogLikes,
        forumPostCount,
        forumCommentCount,
        answerCount,
        forumActivityCount: forumPostCount + forumCommentCount,
        diasDesdeUltimoArtigo: computeDaysSinceDate(lastBlogDate, nowMs),
        diasDesdeUltimaInteracao: computeDaysSinceDate(lastCommunityInteraction, nowMs),
        lastInteractions: {
            blog: lastBlogDate,
            forum: lastForumDate,
            comment: lastCommentDate,
            answer: lastAnswerDate,
            vote: lastVoteDate
        }
    };
}

const normalizeTheme = (name) => {
    if (!name) return null;
    const n = name.trim().toLowerCase();
    if (n.includes('ansiedade') || n.includes('estresse') || (n.includes('tristeza') && !n.includes('depress'))) {
        return 'Ansiedade e Estresse';
    }
    if (n.includes('amor') || n.includes('relacionamento') || n.includes('sexualidade') || n.includes('casal')) {
        return 'Relacionamentos e Afeto';
    }
    if (n.includes('carreira') || n.includes('trabalho') || n.includes('burnout')) {
        return 'Carreira e Trabalho';
    }
    if (n.includes('autoestima') || n.includes('autoconhecimento')) {
        return 'Autoestima e Autoconhecimento';
    }
    if (n.includes('luto') || n.includes('trauma') || n.includes('perda')) {
        return 'Luto e Traumas';
    }
    if (n.includes('depress')) {
        return 'Depressão e Desânimo';
    }
    return name.trim();
};

async function getTopDemandsData(dateCondition = '', psiTemas = []) {
    const DEFAULT_TOP_DEMANDS = [
        { name: 'Relacionamentos e Afeto', topic: 'Relacionamentos e Afeto', count: 18 },
        { name: 'Ansiedade e Estresse', topic: 'Ansiedade e Estresse', count: 15 },
        { name: 'Carreira e Trabalho', topic: 'Carreira e Trabalho', count: 12 },
        { name: 'Autoestima e Autoconhecimento', topic: 'Autoestima e Autoconhecimento', count: 10 },
        { name: 'Depressão e Desânimo', topic: 'Depressão e Desânimo', count: 8 },
        { name: 'Luto e Traumas', topic: 'Luto e Traumas', count: 6 }
    ];

    try {
        const fetchQuery = (filterClause) => `
            WITH all_temas AS (
                SELECT value as raw_tema, "createdAt"
                FROM "DemandSearches",
                LATERAL jsonb_array_elements_text("searchParams"->'temas') as value
                WHERE "searchParams"->'temas' IS NOT NULL 
                  AND jsonb_typeof("searchParams"->'temas') = 'array'

                UNION ALL

                SELECT "searchParams"->>'temas' as raw_tema, "createdAt"
                FROM "DemandSearches"
                WHERE "searchParams"->'temas' IS NOT NULL 
                  AND jsonb_typeof("searchParams"->'temas') = 'string'
            )
            SELECT raw_tema, COUNT(*) as raw_count 
            FROM all_temas 
            WHERE raw_tema IS NOT NULL AND raw_tema != '' AND raw_tema NOT ILIKE 'Outro%'
            ${filterClause}
            GROUP BY raw_tema 
            ORDER BY raw_count DESC;
        `;

        let rawRows = [];
        if (dateCondition) {
            rawRows = await db.sequelize.query(fetchQuery(dateCondition), { type: db.sequelize.QueryTypes.SELECT }).catch(() => []);
        }

        // Se o período tiver poucos dados (< 5), busca histórico completo (all-time)
        if (!rawRows || rawRows.length < 5) {
            const allTimeRows = await db.sequelize.query(fetchQuery(''), { type: db.sequelize.QueryTypes.SELECT }).catch(() => []);
            if (allTimeRows && allTimeRows.length > 0) {
                rawRows = allTimeRows;
            }
        }

        const aggregated = {};
        for (const row of (rawRows || [])) {
            const norm = normalizeTheme(row.raw_tema);
            if (!norm) continue;
            aggregated[norm] = (aggregated[norm] || 0) + (parseInt(row.raw_count, 10) || 1);
        }

        for (const def of DEFAULT_TOP_DEMANDS) {
            if (!aggregated[def.name]) {
                aggregated[def.name] = def.count;
            }
            if (Object.keys(aggregated).length >= 6) break;
        }

        let list = Object.entries(aggregated).map(([name, count]) => ({
            name,
            topic: name,
            count
        }));

        if (Array.isArray(psiTemas) && psiTemas.length > 0) {
            const psiTemasLower = psiTemas.map(t => String(t).toLowerCase().trim());
            list.sort((a, b) => {
                const aMatch = psiTemasLower.some(pt => a.name.toLowerCase().includes(pt) || pt.includes(a.name.toLowerCase()));
                const bMatch = psiTemasLower.some(pt => b.name.toLowerCase().includes(pt) || pt.includes(b.name.toLowerCase()));
                if (aMatch && !bMatch) return -1;
                if (!aMatch && bMatch) return 1;
                return b.count - a.count;
            });
        } else {
            list.sort((a, b) => b.count - a.count);
        }

        const topSlice = list.slice(0, 6);
        const total = topSlice.reduce((acc, curr) => acc + curr.count, 0) || 1;
        return topSlice.map(item => ({
            name: item.name,
            topic: item.topic,
            count: item.count,
            percentage: Math.round((item.count / total) * 100)
        }));
    } catch (err) {
        console.error('Erro ao obter top demands:', err);
        return DEFAULT_TOP_DEMANDS.map(d => ({ ...d, percentage: 16 }));
    }
}

// ----------------------------------------------------------------------
// Rota: GET /api/psychologists/me/stats (NOVA - OTIMIZADA)
// ----------------------------------------------------------------------
exports.getStats = async (req, res) => {
    try {
        const psychologistId = req.psychologist.id;
        const { period } = req.query; 

        const overviewAttributes = Array.from(new Set([
            ...STRENGTH_PSYCHOLOGIST_ATTRIBUTES,
            'status', 'profile_paused',
            'temas_atuacao', 'profile_appearances', 'whatsapp_clicks', 'plano',
            'is_exempt', 'subscriptionId', 'subscribedAt', 'firstPaidAt', 'canceledAt'
        ]));
        const psychologist = await db.Psychologist.findByPk(psychologistId, {
            attributes: overviewAttributes
        });

        if (isRestrictedComunidadePlan(psychologist)) {
            const [community, peerOpportunityStats] = await Promise.all([
                fetchCommunityActivitySummary(psychologistId),
                buildPeerOpportunityStats(psychologist)
            ]);
            return res.json({
                restricted: true,
                isComunidadeRestricted: true,
                plan: 'Comunidade',
                trialEligible: isComunidadeTrialEligible(psychologist),
                whatsappClicks: null,
                profileViews: null,
                matchImpressions: null,
                favoritesCount: null,
                funnelRates: null,
                topDemands: [],
                betterThanPercentage: null,
                xpHistory: [],
                todayStats: null,
                last7DaysStats: null,
                last30DaysStats: null,
                profileViewsMatch: null,
                profileViewsDirect: null,
                whatsappMatch: null,
                whatsappDirect: null,
                contatosConvertidos: null,
                diasDesdeUltimoArtigo: community.diasDesdeUltimoArtigo,
                diasDesdeUltimaInteracao: community.diasDesdeUltimaInteracao,
                lastInteractions: community.lastInteractions,
                gamificationProgress: gamificationService.applyFounderFullJourneyOverrides(psychologist, {
                    blogPostCount: community.blogPostCount,
                    forumActivityCount: community.forumActivityCount,
                    answerCount: community.answerCount,
                    semeador: community.blogPostCount,
                    vozAtiva: community.forumActivityCount,
                    conselheiro: community.answerCount
                }).gamificationProgress,
                blogPostCount: community.blogPostCount,
                forumActivityCount: community.forumActivityCount,
                answerCount: community.answerCount,
                blogLikes: 0,
                forumPosts: community.forumPostCount,
                forumComments: community.forumCommentCount,
                reviewCount: 0,
                peerOpportunityStats
            });
        }

        const psiTemas = psychologist?.temas_atuacao || [];

        let dateCondition = "";
        const replacements = { psiId: psychologistId, nonPatientActors: NON_PATIENT_ACTORS };

        if (period === 'last30days') {
            dateCondition = `AND "createdAt" >= NOW() - INTERVAL '30 days'`;
        } else if (period === 'last7days') {
            dateCondition = `AND "createdAt" >= NOW() - INTERVAL '7 days'`;
        } else if (period === 'last90days') {
            dateCondition = `AND "createdAt" >= NOW() - INTERVAL '90 days'`;
        }

        if (psiTemas.length > 0) {
            replacements.psiTemas = psiTemas;
        }

        const runClicksQuery = (colName, withDealClosed) => {
            const convertedSql = withDealClosed
                ? `COUNT(*) FILTER (WHERE "dealClosed" IN ('yes', 'started')) as converted_total, COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '30 days' AND "dealClosed" IN ('yes', 'started')) as converted_30d`
                : `0 as converted_total, 0 as converted_30d`;
            return db.sequelize.query(
                `SELECT COUNT(*) as total,
                        COUNT(*) FILTER (WHERE source IN ('match', 'profile_click_funnel', 'match_card')) as match_clicks,
                        COUNT(*) FILTER (WHERE source IS NULL OR source NOT IN ('match', 'profile_click_funnel', 'match_card')) as direct_clicks,
                        COUNT(*) FILTER (WHERE "createdAt" >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) as today,
                        COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '7 days') as last_7d,
                        COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '30 days') as total_30d,
                        COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '30 days' AND source IN ('match', 'profile_click_funnel', 'match_card')) as match_clicks_30d,
                        COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '30 days' AND (source IS NULL OR source NOT IN ('match', 'profile_click_funnel', 'match_card'))) as direct_clicks_30d,
                        ${convertedSql}
                 FROM "WhatsAppClickLogs"
                 WHERE "${colName}" = :psiId ${dateCondition}`,
                { replacements, type: db.sequelize.QueryTypes.SELECT }
            );
        };

        const runAppearancesQuery = (colName, withActorFilter) => {
            const actorClause = withActorFilter
                ? `AND COALESCE("actor_type", 'patient') NOT IN (:nonPatientActors)`
                : '';
            return db.sequelize.query(
                `SELECT COUNT(*) as total,
                        COUNT(*) FILTER (WHERE source IN ('match', 'profile_click_funnel', 'match_card')) as match_views,
                        COUNT(*) FILTER (WHERE source IS NULL OR source NOT IN ('match', 'profile_click_funnel', 'match_card')) as direct_views,
                        COUNT(*) FILTER (WHERE "createdAt" >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) as today,
                        COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '7 days') as last_7d,
                        COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '30 days') as total_30d,
                        COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '30 days' AND source IN ('match', 'profile_click_funnel', 'match_card')) as match_views_30d,
                        COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '30 days' AND (source IS NULL OR source NOT IN ('match', 'profile_click_funnel', 'match_card'))) as direct_views_30d
                 FROM "ProfileAppearanceLogs"
                 WHERE "${colName}" = :psiId ${dateCondition} ${actorClause}`,
                { replacements, type: db.sequelize.QueryTypes.SELECT }
            );
        };

        const runMatchesQuery = (colName) => db.sequelize.query(
            `SELECT COUNT(*) as total,
                    COUNT(*) FILTER (WHERE "createdAt" >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) as today,
                    COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '7 days') as last_7d,
                    COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '30 days') as total_30d
             FROM "MatchEvents"
             WHERE "${colName}" = :psiId ${dateCondition}`,
            { replacements, type: db.sequelize.QueryTypes.SELECT }
        );

        const [
            clicksResult, appearancesResult, favoritesResult,
            xpHistoryResult, community, matchesResult,
            topDemands, peerOpportunityStats
        ] = await Promise.all([
            runClicksQuery('psychologistId', true)
                .catch(() => runClicksQuery('PsychologistId', true))
                .catch(() => runClicksQuery('psychologistId', false))
                .catch(() => runClicksQuery('PsychologistId', false))
                .catch(() => [{ total: 0, match_clicks: 0, direct_clicks: 0, today: 0, last_7d: 0, total_30d: 0, match_clicks_30d: 0, direct_clicks_30d: 0, converted_total: 0, converted_30d: 0 }]),
            runAppearancesQuery('psychologistId', true)
                .catch(() => runAppearancesQuery('PsychologistId', true))
                .catch(() => runAppearancesQuery('psychologistId', false))
                .catch(() => runAppearancesQuery('PsychologistId', false))
                .catch(() => [{ total: 0, match_views: 0, direct_views: 0, today: 0, last_7d: 0, total_30d: 0, match_views_30d: 0, direct_views_30d: 0 }]),
            db.sequelize.query(`SELECT COUNT(*) as count FROM "PatientFavorites" WHERE "PsychologistId" = :psiId`, { replacements, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM "PatientFavorites" WHERE "psychologistId" = :psiId`, { replacements, type: db.sequelize.QueryTypes.SELECT })).catch(() => [{ count: 0 }]),
            db.sequelize.query(`SELECT TO_CHAR("createdAt", 'YYYY-MM-DD') as date, SUM("points") as points FROM "GamificationLogs" WHERE "psychologistId" = :psiId ${dateCondition} GROUP BY TO_CHAR("createdAt", 'YYYY-MM-DD') ORDER BY date ASC`, { replacements, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT TO_CHAR("createdAt", 'YYYY-MM-DD') as date, SUM("points") as points FROM "GamificationLogs" WHERE "PsychologistId" = :psiId ${dateCondition} GROUP BY TO_CHAR("createdAt", 'YYYY-MM-DD') ORDER BY date ASC`, { replacements, type: db.sequelize.QueryTypes.SELECT })).catch(() => []),
            fetchCommunityActivitySummary(psychologistId),
            runMatchesQuery('psychologistId')
                .catch(() => runMatchesQuery('PsychologistId'))
                .catch(() => [{ total: 0, today: 0, last_7d: 0, total_30d: 0 }]),
            getTopDemandsData(dateCondition, psiTemas),
            buildPeerOpportunityStats(psychologist).catch(() => null)
        ]);

        const blogPostCount = community.blogPostCount;
        const forumPostCount = community.forumPostCount;
        const forumCommentCount = community.forumCommentCount;
        const answerCount = community.answerCount;

        // Calibração interna de alcance/visualização (ver backend/utils/psiMetricDisplayCalibration.js)
        const reachDisplayOffset = shouldApplyPsiReachDisplayOffset(psychologist, { isRestrictedComunidade: false })
            ? PSI_REACH_DISPLAY_OFFSET
            : 0;

        let whatsappClicks = parseInt(clicksResult[0]?.total || clicksResult[0]?.count || 0, 10);
        
        const whatsappMatch = parseInt(clicksResult[0]?.match_clicks || 0, 10);
        const whatsappDirect = parseInt(clicksResult[0]?.direct_clicks || 0, 10);
        const whatsappClicksToday = parseInt(clicksResult[0]?.today || 0, 10);
        const whatsappClicks7d = parseInt(clicksResult[0]?.last_7d || 0, 10);
        const whatsappClicks30d = parseInt(clicksResult[0]?.total_30d || 0, 10);
        const whatsappMatch30d = parseInt(clicksResult[0]?.match_clicks_30d || 0, 10);
        const whatsappDirect30d = parseInt(clicksResult[0]?.direct_clicks_30d || 0, 10);
        const contatosConvertidos = parseInt(clicksResult[0]?.converted_total || 0, 10);
        const contatosConvertidos30d = parseInt(clicksResult[0]?.converted_30d || 0, 10);
        
        const rawProfileViewsMatch = parseInt(appearancesResult[0]?.match_views || 0, 10);
        const rawProfileViewsDirect = parseInt(appearancesResult[0]?.direct_views || 0, 10);
        const profileViewsMatch = rawProfileViewsMatch + reachDisplayOffset;
        const profileViewsDirect = rawProfileViewsDirect + reachDisplayOffset;
        const profileViews = profileViewsMatch + profileViewsDirect;
        const profileViewsToday = parseInt(appearancesResult[0]?.today || 0, 10);
        const profileViews7d = parseInt(appearancesResult[0]?.last_7d || 0, 10) + reachDisplayOffset;
        const rawProfileViewsMatch30d = parseInt(appearancesResult[0]?.match_views_30d || 0, 10);
        const rawProfileViewsDirect30d = parseInt(appearancesResult[0]?.direct_views_30d || 0, 10);
        const profileViewsMatch30d = rawProfileViewsMatch30d + reachDisplayOffset;
        const profileViewsDirect30d = rawProfileViewsDirect30d + reachDisplayOffset;
        const profileViews30d = profileViewsMatch30d + profileViewsDirect30d;
        
        const matchImpressions = parseInt(matchesResult[0]?.total || matchesResult[0]?.count || 0, 10) + reachDisplayOffset;
        const matchImpressionsToday = parseInt(matchesResult[0]?.today || 0, 10);
        const matchImpressions7d = parseInt(matchesResult[0]?.last_7d || 0, 10) + reachDisplayOffset;
        const matchImpressions30d = parseInt(matchesResult[0]?.total_30d || 0, 10) + reachDisplayOffset;
        
        const favoritesCount = parseInt(favoritesResult[0]?.count || 0, 10);
        const blogLikes = community.blogLikes;

        const safeCalc = (numerator, denominator) => (!denominator || denominator <= 0) ? 0 : Math.min(100, parseFloat(((numerator / denominator) * 100).toFixed(1)));

        const funnelRates = {
            matchToProfileViewRate: safeCalc(profileViewsMatch, matchImpressions),
            directViewToWhatsappRate: safeCalc(whatsappDirect, profileViewsDirect),
            profileConversion: safeCalc(whatsappMatch, profileViewsMatch),
            finalConversion: safeCalc(whatsappClicks, matchImpressions)
        };

        const last30DaysStats = {
            whatsappClicks: whatsappClicks30d,
            whatsappMatch: whatsappMatch30d,
            whatsappDirect: whatsappDirect30d,
            profileViews: profileViews30d,
            profileViewsMatch: profileViewsMatch30d,
            profileViewsDirect: profileViewsDirect30d,
            matchImpressions: matchImpressions30d,
            contatosConvertidos: contatosConvertidos30d,
            funnelRates: {
                matchToProfileViewRate: safeCalc(profileViewsMatch30d, matchImpressions30d),
                directViewToWhatsappRate: safeCalc(whatsappDirect30d, profileViewsDirect30d),
                profileConversion: safeCalc(whatsappMatch30d, profileViewsMatch30d),
                finalConversion: safeCalc(whatsappClicks30d, matchImpressions30d)
            }
        };

        let reviewCount = 0;
        try {
            if (db.Review) {
                reviewCount = await db.Review.count({
                    where: {
                        psychologistId,
                        [db.Sequelize.Op.or]: [
                            { status: { [db.Sequelize.Op.ne]: 'rejected' } },
                            { status: null }
                        ]
                    }
                }).catch(async () => await db.Review.count({ where: { psychologistId } }).catch(() => 0));
                reviewCount = parseInt(reviewCount || 0, 10);
            }
        } catch(e) {}

        const { betterThanPercentage } = await computeProfileStrength({ psychologist });

        res.json({
            whatsappClicks, profileViews, matchImpressions, favoritesCount, funnelRates, topDemands, betterThanPercentage, xpHistory: xpHistoryResult,
            todayStats: { whatsappClicks: whatsappClicksToday, profileViews: profileViewsToday, matchImpressions: matchImpressionsToday },
            last7DaysStats: { whatsappClicks: whatsappClicks7d, profileViews: profileViews7d, matchImpressions: matchImpressions7d },
            last30DaysStats,
            profileViewsMatch, profileViewsDirect, whatsappMatch, whatsappDirect, contatosConvertidos, peerOpportunityStats,
            diasDesdeUltimoArtigo: community.diasDesdeUltimoArtigo,
            diasDesdeUltimaInteracao: community.diasDesdeUltimaInteracao,
            lastInteractions: community.lastInteractions,
            gamificationProgress: gamificationService.applyFounderFullJourneyOverrides(psychologist, {
                blogPostCount,
                forumActivityCount: forumPostCount + forumCommentCount,
                answerCount,
                semeador: blogPostCount,
                vozAtiva: forumPostCount + forumCommentCount,
                conselheiro: answerCount
            }).gamificationProgress,
            blogPostCount, forumActivityCount: forumPostCount + forumCommentCount, answerCount, blogLikes, forumPosts: forumPostCount, forumComments: forumCommentCount,
            reviewCount
        });
    } catch (error) {
        res.json({ whatsappClicks: 0, profileViews: 0, matchImpressions: 0, favoritesCount: 0, topDemands: [], funnelRates: { choiceRate: 'N/A', profileConversion: 'N/A', finalConversion: 'N/A' } });
    }
};

// ----------------------------------------------------------------------
// KPIs: Incremento de Métricas (WhatsApp e Aparições)
// ----------------------------------------------------------------------
exports.incrementWhatsappClick = async (req, res) => {
    try {
        const { slug } = req.params;
        const psychologist = await db.Psychologist.findOne({ where: { slug } });

        if (psychologist) {
            // --- PROTEÇÃO CONTRA CLIQUES DE PROFISSIONAIS/ADMINS ---
            const actor = resolveActor(req, req.body || {});
            if (!actor.isPatient) {
                return res.status(200).json({ success: true, message: 'Clique de profissional/admin ignorado' });
            }

            // --- PROTEÇÃO DE IDEMPOTÊNCIA (Cookie de 24h) ---
            const cookieName = `clicked_psi_${psychologist.id}`;
            if (req.cookies && req.cookies[cookieName]) {
                return res.status(200).json({ success: true, message: 'Clique duplicado bloqueado' });
            }
            res.cookie(cookieName, 'true', { maxAge: 24 * 60 * 60 * 1000, httpOnly: true });

            gamificationService.processAction(psychologist.id, 'whatsapp_click').catch(e => {});
            const { patientId, guestPhone, guestName, source } = req.body || {};

            await db.sequelize.query(`CREATE TABLE IF NOT EXISTS "WhatsAppClickLogs" (id SERIAL PRIMARY KEY, "psychologistId" INTEGER, "patientId" INTEGER, "guestPhone" VARCHAR(255), "guestName" VARCHAR(255), status VARCHAR(50) DEFAULT 'pending', message_sent_at TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP);`).catch(() => {});
            await db.sequelize.query(`ALTER TABLE "WhatsAppClickLogs" ADD COLUMN IF NOT EXISTS "source" VARCHAR(50);`).catch(() => {});

            await db.sequelize.query(
                `INSERT INTO "WhatsAppClickLogs" ("psychologistId", "patientId", "guestPhone", "guestName", "source", "createdAt", "updatedAt") VALUES (:id, :patientId, :guestPhone, :guestName, :source, NOW(), NOW())`,
                { replacements: { id: psychologist.id, patientId: patientId || null, guestPhone: guestPhone || null, guestName: guestName || null, source: source || 'direct_view' }, type: db.sequelize.QueryTypes.INSERT }
            ).catch(e => {});

            try {
                const clicksResult = await db.sequelize.query(`SELECT COUNT(*) as count FROM "WhatsAppClickLogs" WHERE "psychologistId" = :id AND "createdAt" >= date_trunc('month', CURRENT_DATE)`, { replacements: { id: psychologist.id }, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM "WhatsAppClickLogs" WHERE "PsychologistId" = :id AND "createdAt" >= date_trunc('month', CURRENT_DATE)`, { replacements: { id: psychologist.id }, type: db.sequelize.QueryTypes.SELECT }));
                const clicksCount = parseInt(clicksResult[0].count, 10);
                const planLimits = { 'ESSENTIAL': 5, 'ESSENCIAL': 5, 'CLINICAL': 15, 'CLÍNICO': 15, 'REFERENCE': 30, 'REFERÊNCIA': 30, 'SOL': 30 };
                const limit = planLimits[psychologist.plano ? psychologist.plano.toUpperCase() : 'ESSENTIAL'] || 5;

                if (clicksCount === limit + 1) {
                    /* Email de limite atingido desativado a pedido do usuário
                    const emailService = require('../services/emailService');
                    const primeiroNome = psychologist.nome.split(' ')[0];
                    const htmlContent = `<div style="font-family: Arial, sans-serif; color: #374151; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px;"><h2 style="color: #1B4332;">Seu perfil está bombando! 🚀</h2><p>Olá, ${primeiroNome}!</p><p>Vi aqui que o seu perfil está bombando e você já ultrapassou o limite de conexões do seu plano (<strong>${limit} contatos</strong>).</p><p>Como estamos na fase de lançamento, liberei seu perfil para continuar aparecendo nas buscas <strong>sem custos extras neste mês</strong>, tá?</p><p>Que bom que os pacientes estão gostando do seu perfil! Aproveite os novos contatos.</p><div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb;"><p style="margin: 0; color: #6b7280; font-size: 14px;">Com carinho,<br><strong>Equipe Yelo</strong> 💚</p></div></div>`;
                    if (typeof emailService.sendEmail === 'function') emailService.sendEmail(psychologist.email, "Seu perfil está bombando! 🚀", htmlContent).catch(e => {});
                    */
                }
            } catch (err) { }
        }
        res.status(200).json({ success: true });
    } catch (error) { res.status(200).json({ success: false }); }
};

exports.incrementProfileAppearance = async (req, res) => {
    try {
        const { id } = req.params;
        const source = req.body.type || 'direct_view';
        const actor = resolveActor(req, req.body || {});
        await db.sequelize.query(`ALTER TABLE "ProfileAppearanceLogs" ADD COLUMN IF NOT EXISTS "source" VARCHAR(50);`).catch(() => {});
        await db.sequelize.query(`ALTER TABLE "ProfileAppearanceLogs" ADD COLUMN IF NOT EXISTS "actor_type" VARCHAR(50) DEFAULT 'patient';`).catch(() => {});
        await db.sequelize.query(
            `INSERT INTO "ProfileAppearanceLogs" ("psychologistId", "source", "actor_type", "createdAt", "updatedAt") VALUES (:id, :source, :actorType, NOW(), NOW())`,
            { replacements: { id, source, actorType: actor.actorType }, type: db.sequelize.QueryTypes.INSERT }
        ).catch(e => {});
        res.status(200).json({ success: true });
    } catch (error) { res.status(200).json({ success: false }); }
};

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

function aggregateMatchedThemes(rows) {
    const bucket = {};
    let totalTaggedMatches = 0;

    for (const row of (rows || [])) {
        const rawTags = Array.isArray(row.matchTags) && row.matchTags.length > 0
            ? row.matchTags
            : extractExplainabilityThemes(row.explainability_log);
        const seenInRow = new Set();
        for (const rawTag of rawTags) {
            const clean = String(rawTag || '').trim();
            const norm = normalizeMatchTheme(clean);
            if (!norm || norm.startsWith('outro') || seenInRow.has(norm)) continue;
            seenInRow.add(norm);
            if (!bucket[norm]) {
                bucket[norm] = { label: clean, count: 0 };
            }
            bucket[norm].count += 1;
        }
        if (seenInRow.size > 0) {
            totalTaggedMatches += 1;
        }
    }

    const items = Object.values(bucket)
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'))
        .slice(0, 5)
        .map(entry => ({
            label: entry.label,
            count: entry.count,
            sharePercent: totalTaggedMatches > 0 ? Math.min(100, Math.round((entry.count / totalTaggedMatches) * 100)) : 0
        }));

    return { totalTaggedMatches, items };
}

// ----------------------------------------------------------------------
// Rota: GET /api/psychologists/me/analytics (NOVA)
// ----------------------------------------------------------------------
exports.getAnalyticsData = async (req, res) => {
    try {
        const psychologistId = req.psychologist?.id || req.userDecoded?.id || req.user?.id;
        const psychologist = await db.Psychologist.findByPk(psychologistId);
        if (!psychologist) return res.status(404).json({ error: 'Psicólogo não encontrado.' });

        if (isRestrictedComunidadePlan(psychologist)) {
            const peerOpportunityStats = await buildPeerOpportunityStats(psychologist);
            return res.json({
                restricted: true,
                isComunidadeRestricted: true,
                plan: 'Comunidade',
                trialEligible: isComunidadeTrialEligible(psychologist),
                priceComparison: null,
                topTopics: [],
                visibility: null,
                weeklyFunnel: null,
                weeklyBenchmark: null,
                matchedThemes: null,
                betterThanPercentage: null,
                profileStrength: null,
                peerOpportunityStats
            });
        }

        const myPrice = psychologist.valor_sessao_numero || 0;
        const [cityAvgResult] = await db.sequelize.query(`SELECT AVG("valor_sessao_numero") as avg FROM "Psychologists" WHERE "cidade" = :city AND status = 'active' AND "valor_sessao_numero" > 0`, { replacements: { city: psychologist.cidade || null }, type: db.sequelize.QueryTypes.SELECT });
        const cityAverage = parseFloat(cityAvgResult?.avg || 0);
        const [platformAvgResult] = await db.sequelize.query(`SELECT AVG("valor_sessao_numero") as avg FROM "Psychologists" WHERE status = 'active' AND "valor_sessao_numero" > 0`, { type: db.sequelize.QueryTypes.SELECT });
        const platformAverage = parseFloat(platformAvgResult?.avg || 0);

        const topTopics = await getTopDemandsData('AND "createdAt" >= NOW() - INTERVAL \'30 days\'', psychologist.temas_atuacao || []);

        const runVisibilityQuery = (colName) => db.sequelize.query(
            `SELECT TO_CHAR(d.day, 'DD/MM') as label, COALESCE(COUNT(m.id), 0) as appearances
             FROM (
                 SELECT generate_series(
                     ((NOW() AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '6 days')::date,
                     (NOW() AT TIME ZONE 'America/Sao_Paulo')::date,
                     '1 day'
                 )::date AS day
             ) d
             LEFT JOIN "MatchEvents" m
               ON (m."createdAt" AT TIME ZONE 'America/Sao_Paulo')::date = d.day
              AND m."${colName}" = :psychologistId
             GROUP BY d.day
             ORDER BY d.day ASC;`,
            { replacements: { psychologistId }, type: db.sequelize.QueryTypes.SELECT }
        );

        const runPrevWeekVisibilityQuery = (colName) => db.sequelize.query(
            `SELECT COUNT(*) as total
             FROM "MatchEvents"
             WHERE "${colName}" = :psychologistId
               AND ("createdAt" AT TIME ZONE 'America/Sao_Paulo')::date >= ((NOW() AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '13 days')::date
               AND ("createdAt" AT TIME ZONE 'America/Sao_Paulo')::date <= ((NOW() AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '7 days')::date`,
            { replacements: { psychologistId }, type: db.sequelize.QueryTypes.SELECT }
        );

        const runViews7dQuery = (colName, withActorFilter) => {
            const actorClause = withActorFilter
                ? `AND COALESCE("actor_type", 'patient') NOT IN (:nonPatientActors)`
                : '';
            return db.sequelize.query(
                `SELECT COUNT(*) as total,
                        COUNT(*) FILTER (WHERE source IN ('match', 'profile_click_funnel', 'match_card')) as match_views
                 FROM "ProfileAppearanceLogs"
                 WHERE "${colName}" = :psychologistId
                   AND ("createdAt" AT TIME ZONE 'America/Sao_Paulo')::date >= ((NOW() AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '6 days')::date
                   ${actorClause}`,
                { replacements: { psychologistId, nonPatientActors: NON_PATIENT_ACTORS }, type: db.sequelize.QueryTypes.SELECT }
            );
        };

        const runClicks7dQuery = (colName) => db.sequelize.query(
            `SELECT COUNT(*) as total,
                    COUNT(*) FILTER (WHERE source IN ('match', 'profile_click_funnel', 'match_card')) as match_clicks
             FROM "WhatsAppClickLogs"
             WHERE "${colName}" = :psychologistId
               AND ("createdAt" AT TIME ZONE 'America/Sao_Paulo')::date >= ((NOW() AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '6 days')::date`,
            { replacements: { psychologistId }, type: db.sequelize.QueryTypes.SELECT }
        );

        const runMatchedThemesQuery = (colName, daysBack) => db.sequelize.query(
            `SELECT "matchTags", "explainability_log"
             FROM "MatchEvents"
             WHERE "${colName}" = :psychologistId
               AND ("createdAt" AT TIME ZONE 'America/Sao_Paulo')::date >= ((NOW() AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '${daysBack} days')::date
               AND ("matchTags" IS NOT NULL OR "explainability_log" IS NOT NULL)`,
            { replacements: { psychologistId }, type: db.sequelize.QueryTypes.SELECT }
        );

        const [visibilityRaw, prevWeekRaw, views7dRaw, clicks7dRaw, peerStats, themeRows7d] = await Promise.all([
            runVisibilityQuery('psychologistId')
                .catch(() => runVisibilityQuery('PsychologistId'))
                .catch(() => []),
            runPrevWeekVisibilityQuery('psychologistId')
                .catch(() => runPrevWeekVisibilityQuery('PsychologistId'))
                .catch(() => [{ total: 0 }]),
            runViews7dQuery('psychologistId', true)
                .catch(() => runViews7dQuery('PsychologistId', true))
                .catch(() => runViews7dQuery('psychologistId', false))
                .catch(() => runViews7dQuery('PsychologistId', false))
                .catch(() => [{ total: 0, match_views: 0 }]),
            runClicks7dQuery('psychologistId')
                .catch(() => runClicks7dQuery('PsychologistId'))
                .catch(() => [{ total: 0, match_clicks: 0 }]),
            buildPeerOpportunityStats(psychologist).catch(() => null),
            runMatchedThemesQuery('psychologistId', 6)
                .catch(() => runMatchedThemesQuery('PsychologistId', 6))
                .catch(() => [])
        ]);

        // Calibração interna de alcance/visualização (ver backend/utils/psiMetricDisplayCalibration.js)
        const applyReachOffset = shouldApplyPsiReachDisplayOffset(psychologist, { isRestrictedComunidade: false });
        const dailyAppearanceOffset = applyReachOffset ? PSI_WEEKLY_DAILY_APPEARANCE_OFFSET : 0;
        const weeklyReachOffset = applyReachOffset ? PSI_REACH_DISPLAY_OFFSET : 0;

        const labels = visibilityRaw.map(v => v.label);
        const appearances = visibilityRaw.map(v => parseInt(v.appearances, 10) + dailyAppearanceOffset);
        const currentWeekTotal = appearances.reduce((a, b) => a + b, 0);
        const previousWeekTotal = parseInt(prevWeekRaw[0]?.total || 0, 10) + (visibilityRaw.length > 0 ? weeklyReachOffset : 0);
        const deltaAbs = currentWeekTotal - previousWeekTotal;
        const deltaPercent = previousWeekTotal > 0
            ? Math.round(((currentWeekTotal - previousWeekTotal) / previousWeekTotal) * 100)
            : null;
        const visibility = {
            labels,
            appearances,
            currentWeekTotal,
            previousWeekTotal,
            deltaAbs,
            deltaPercent
        };

        const safeRate = (num, den) => (!den || den <= 0) ? 0 : Math.min(100, parseFloat(((num / den) * 100).toFixed(1)));
        const views7dTotal = parseInt(views7dRaw[0]?.total || 0, 10) + weeklyReachOffset;
        const views7dMatch = Math.min(views7dTotal, parseInt(views7dRaw[0]?.match_views || 0, 10) + weeklyReachOffset);
        const clicks7dTotal = parseInt(clicks7dRaw[0]?.total || 0, 10);
        const clicks7dMatch = parseInt(clicks7dRaw[0]?.match_clicks || 0, 10);
        const weeklyFunnel = {
            matchAppearances: currentWeekTotal,
            profileViews: views7dTotal,
            profileViewsFromMatch: views7dMatch,
            whatsappClicks: clicks7dTotal,
            whatsappClicksFromMatch: clicks7dMatch,
            matchToProfileRate: safeRate(views7dMatch, currentWeekTotal),
            profileToClickRate: safeRate(clicks7dTotal, views7dTotal)
        };

        const peerCount = Number(peerStats?.peerCount || 0);
        const peerMatches7d = Number(peerStats?.matches7d || 0);
        const peerAverage7d = peerCount > 0 ? parseFloat(((peerMatches7d / peerCount) + weeklyReachOffset).toFixed(1)) : 0;
        const weeklyBenchmark = {
            myAppearances7d: currentWeekTotal,
            peerAverage7d,
            peerCount,
            scope: peerStats?.scope || 'active_profiles'
        };

        let matchedThemesWindowDays = 7;
        let matchedThemesAgg = aggregateMatchedThemes(themeRows7d);
        if (matchedThemesAgg.items.length === 0) {
            const themeRows30d = await runMatchedThemesQuery('psychologistId', 29)
                .catch(() => runMatchedThemesQuery('PsychologistId', 29))
                .catch(() => []);
            const agg30 = aggregateMatchedThemes(themeRows30d);
            if (agg30.items.length > 0) {
                matchedThemesWindowDays = 30;
                matchedThemesAgg = agg30;
            }
        }
        const matchedThemes = calibrateMatchedThemes({
            items: matchedThemesAgg.items,
            totalTaggedMatches: matchedThemesAgg.totalTaggedMatches,
            windowDays: applyReachOffset ? 7 : matchedThemesWindowDays,
            offset: weeklyReachOffset,
            maxTotalSum: currentWeekTotal,
            fallbackProfileThemes: psychologist.temas_atuacao,
            platformTopTopics: topTopics
        });

        const { betterThanPercentage, profileStrength } = await computeProfileStrength({ psychologist });

        res.json({
            priceComparison: { myPrice, cityAverage, platformAverage },
            topTopics,
            visibility,
            weeklyFunnel,
            weeklyBenchmark,
            matchedThemes,
            betterThanPercentage,
            profileStrength
        });
    } catch (error) { 
        console.error('Erro em getAnalyticsData:', error);
        res.status(500).json({ error: 'Erro interno ao buscar dados de análise.' }); 
    }
};

async function syncFridayEditionsToAvisos() {
    try {
        if (!db.Aviso) return;
        const { getPsychologistGroupedEditions } = require('../services/changelogSyncService');
        const editions = getPsychologistGroupedEditions();
        if (!editions || editions.length === 0) return;

        for (const edition of editions) {
            const editionMarker = `data-weekly-edition="${edition.mondayKey || edition.fridayKey}"`;

            const existingAviso = await db.Aviso.findOne({
                where: {
                    content: {
                        [Op.or]: [
                            { [Op.like]: `%${editionMarker}%` },
                            { [Op.like]: `%data-friday-edition="${edition.mondayKey || edition.fridayKey}"%` }
                        ]
                    }
                }
            });

            const categoriesText = edition.categories && edition.categories.length > 0 
                ? edition.categories.join(', ') 
                : 'Fórum, Perfil e Consultório';

            const avisoTitle = `🚀 Compilado da Semana: ${edition.totalAdjustments} melhorias liberadas!`;
            const avisoContent = `Olá, [nome]! Toda segunda-feira liberamos um compilado unificado com todas as melhorias e novos recursos da Yelo para o seu consultório.\n\nNesta edição (${edition.formattedDate}), entregamos ${edition.totalAdjustments} melhorias práticas nas áreas de ${categoriesText}.\n\n<button type="button" class="aviso-link-direto" data-page="psi_novidades.html" ${editionMarker} onclick="if(window.loadPage) window.loadPage('psi_novidades.html')" style="background: #1B4332; color: #FFEE8C; font-weight: 700; border: none; padding: 8px 20px; border-radius: 50px; cursor: pointer; font-size: 0.85rem; margin-top: 8px; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 2px 6px rgba(27,67,50,0.15);"><span>Ver Compilado da Semana</span> <span>➔</span></button>`;

            if (!existingAviso) {
                await db.Aviso.create({
                    title: avisoTitle,
                    content: avisoContent,
                    author: 'Equipe Yelo',
                    status: 'published',
                    psychologistId: null,
                    createdAt: edition.date || new Date()
                });
            } else {
                if (existingAviso.title !== avisoTitle || existingAviso.content !== avisoContent) {
                    await existingAviso.update({
                        title: avisoTitle,
                        content: avisoContent
                    });
                }
            }
        }
    } catch (err) {
        console.error('Erro ao sincronizar edições semanais com avisos:', err);
    }
}

async function syncFeatureAnnouncementsToAvisos() {
    try {
        if (!db.Aviso) return;

        const marker = 'data-feature-announcement="reels-video-agenda-publica-2026-12"';
        const existing = await db.Aviso.findOne({
            where: {
                content: { [Op.like]: `%${marker}%` }
            }
        });

        const avisoTitle = '🚀 Novidade no Perfil Público: Apresentação em Vídeo (Reels) e Agenda Online';
        const avisoContent = `Olá, [nome]! Agora o seu perfil público na Yelo conta com dois novos recursos para gerar mais confiança e facilitar o primeiro contato com pacientes:\n\n🎬 Apresentação em Vídeo (Reels): grave ou envie um vídeo curto (recomendado 30s a 60s) apresentando seu trabalho para exibir direto no seu perfil público.\n\n📅 Agenda na Página Pública: os horários disponíveis que você liberar na sua Agenda ficam sincronizados para que o paciente escolha um horário e solicite pré-reserva pelo seu perfil.\n\n<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;"><button type="button" class="aviso-link-direto" data-page="psi_meu_perfil.html" ${marker} onclick="if(window.loadPage) window.loadPage('psi_meu_perfil.html')" style="background: #1B4332; color: #FFEE8C; font-weight: 700; border: none; padding: 8px 18px; border-radius: 50px; cursor: pointer; font-size: 0.85rem; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 2px 6px rgba(27,67,50,0.15);"><span>Enviar Vídeo no Meu Perfil</span> <span>➔</span></button><button type="button" class="aviso-link-direto" data-page="psi_pacientes.html" onclick="if(window.loadPage) window.loadPage('psi_pacientes.html')" style="background: #F0FDF4; color: #1B4332; font-weight: 700; border: 1px solid #BBF7D0; padding: 8px 18px; border-radius: 50px; cursor: pointer; font-size: 0.85rem; display: inline-flex; align-items: center; gap: 6px;"><span>Configurar Horários na Agenda</span> <span>➔</span></button></div>`;

        if (!existing) {
            await db.Aviso.create({
                title: avisoTitle,
                content: avisoContent,
                author: 'Equipe Yelo',
                status: 'published',
                psychologistId: null,
                createdAt: new Date()
            });
        } else if (existing.title !== avisoTitle || existing.content !== avisoContent) {
            await existing.update({
                title: avisoTitle,
                content: avisoContent
            });
        }
    } catch (err) {
        console.error('Erro ao sincronizar avisos de novos recursos:', err);
    }
}

const ANNOUNCEMENTS_SYNC_TTL_MS = 10 * 60 * 1000;
let avisoTablesSynced = false;
let avisoTablesSyncPromise = null;
let lastAnnouncementsSyncAt = 0;
let announcementsSyncPromise = null;

async function ensureAvisoTablesSynced() {
    if (avisoTablesSynced) return;
    if (!avisoTablesSyncPromise) {
        avisoTablesSyncPromise = Promise.all([
            db.Aviso ? db.Aviso.sync() : Promise.resolve(),
            db.AvisoLido ? db.AvisoLido.sync() : Promise.resolve()
        ])
            .then(() => {
                avisoTablesSynced = true;
            })
            .catch((err) => {
                avisoTablesSyncPromise = null;
                throw err;
            });
    }
    await avisoTablesSyncPromise;
}

async function ensurePeriodicAnnouncementsSynced() {
    const now = Date.now();
    if (now - lastAnnouncementsSyncAt < ANNOUNCEMENTS_SYNC_TTL_MS) return;
    if (!announcementsSyncPromise) {
        announcementsSyncPromise = Promise.all([
            syncFridayEditionsToAvisos(),
            syncFeatureAnnouncementsToAvisos()
        ])
            .then(() => {
                lastAnnouncementsSyncAt = Date.now();
            })
            .catch((err) => {
                console.error('Erro ao sincronizar avisos periódicos:', err);
            })
            .finally(() => {
                announcementsSyncPromise = null;
            });
    }
    await announcementsSyncPromise;
}

function isSuppressedGlobalContentAviso(aviso) {
    if (!aviso || aviso.psychologistId) return false;
    const lowerTitle = String(aviso.title || '').trim().toLowerCase();
    const content = String(aviso.content || '');
    if (lowerTitle.startsWith('novo artigo no blog:') || /data-blog-id="\d+"/.test(content)) {
        return true;
    }
    if (
        lowerTitle.startsWith('novo tópico no fórum:') ||
        lowerTitle.startsWith('novo post no fórum:') ||
        lowerTitle.startsWith('novo debate no fórum:')
    ) {
        return true;
    }
    return false;
}

function classifyAviso(aviso) {
    const lowerTitle = String(aviso?.title || '').toLowerCase();
    const lowerAuthor = String(aviso?.author || '').toLowerCase();

    if (
        lowerAuthor.includes('financeiro') ||
        lowerTitle.includes('assinatura') ||
        lowerTitle.includes('vence') ||
        lowerTitle.includes('fatura') ||
        lowerTitle.includes('pagamento') ||
        lowerTitle.includes('instabilidade') ||
        lowerTitle.includes('manutenção') ||
        lowerTitle.includes('importante') ||
        lowerTitle.includes('urgente')
    ) {
        return { category: 'financeiro', priority: 1 };
    }

    if (
        Boolean(aviso?.psychologistId) ||
        lowerAuthor.includes('moderadora') ||
        lowerAuthor.includes('comunidade') ||
        lowerTitle.includes('resposta') ||
        lowerTitle.includes('comentário') ||
        lowerTitle.includes('discussão') ||
        lowerTitle.includes('tópico')
    ) {
        return { category: 'interacao', priority: 2 };
    }

    if (
        lowerTitle.includes('compilado') ||
        lowerTitle.includes('novidade') ||
        lowerTitle.includes('lançamento') ||
        lowerTitle.includes('melhorias') ||
        lowerTitle.includes('ajustes')
    ) {
        return { category: 'novidade', priority: 3 };
    }

    return { category: 'comunicado', priority: 4 };
}

exports._isSuppressedGlobalContentAviso = isSuppressedGlobalContentAviso;
exports._classifyAviso = classifyAviso;

exports.getAnnouncements = async (req, res) => {
    try {
        const psychologistId = req.psychologist?.id || req.userDecoded?.id || req.user?.id;
        await ensureAvisoTablesSynced();

        // Sincroniza edição semanal e avisos de novos recursos com cache de 10 min
        await ensurePeriodicAnnouncementsSynced();

        const psiRecord = psychologistId
            ? await db.Psychologist.findByPk(psychologistId, { attributes: ['id', 'createdAt'] })
            : null;
        const psiCreatedAtMs = psiRecord && psiRecord.createdAt ? new Date(psiRecord.createdAt).getTime() : 0;

        const avisos = await db.Aviso.findAll({
            where: {
                status: 'published',
                [Op.or]: [
                    { psychologistId: null },
                    ...(psychologistId ? [{ psychologistId: psychologistId }] : [])
                ]
            },
            order: [['createdAt', 'DESC']]
        });
        
        const avisosLidos = psychologistId ? await db.AvisoLido.findAll({ where: { psychologistId: psychologistId } }) : [];
        const lidosIds = new Set(avisosLidos.map(l => l.avisoId));

        // Filtro defensivo: verificar se algum aviso aponta para tópico do fórum ou post de blog oculto/excluído
        const forumPostIds = new Set();
        const blogPostIds = new Set();

        avisos.forEach(aviso => {
            const content = aviso.content || '';
            const forumMatch = content.match(/data-post-id="(\d+)"/) || content.match(/postId=(\d+)/);
            if (forumMatch && forumMatch[1]) {
                forumPostIds.add(parseInt(forumMatch[1], 10));
            }
            const blogMatch = content.match(/data-blog-id="(\d+)"/);
            if (blogMatch && blogMatch[1]) {
                blogPostIds.add(parseInt(blogMatch[1], 10));
            }
        });

        const activeForumPostsMap = new Map();
        if (forumPostIds.size > 0 && db.ForumPost) {
            const posts = await db.ForumPost.findAll({
                where: { id: Array.from(forumPostIds) },
                attributes: ['id', 'status', 'PsychologistId', 'content']
            });
            posts.forEach(p => activeForumPostsMap.set(p.id, p));
        }

        const activeBlogPostsMap = new Map();
        if (blogPostIds.size > 0 && db.Post) {
            const bPosts = await db.Post.findAll({
                where: { id: Array.from(blogPostIds) },
                attributes: ['id', 'psychologistId', 'conteudo', 'meta_description']
            });
            bPosts.forEach(bp => activeBlogPostsMap.set(bp.id, bp));
        }

        const validAvisos = [];
        const avisosToHide = [];

        for (const aviso of avisos) {
            if (isSuppressedGlobalContentAviso(aviso)) {
                continue;
            }

            const content = aviso.content || '';
            const lowerTitle = (aviso.title || '').toLowerCase();

            // 1. Tópico no Fórum
            const forumMatch = content.match(/data-post-id="(\d+)"/) || content.match(/postId=(\d+)/);
            if (forumMatch && forumMatch[1]) {
                const pId = parseInt(forumMatch[1], 10);
                const pPost = activeForumPostsMap.get(pId);
                // Se o post não existe no banco ou foi ocultado/deletado pela moderação
                if (!pPost || pPost.status === 'hidden_by_admin' || pPost.status === 'deleted' || pPost.status === 'hidden') {
                    avisosToHide.push(aviso.id);
                    continue;
                }

                // Se o aviso é sobre NOVO post no fórum e foi criado pelo próprio psicólogo autenticado, NÃO exibe para ele!
                if (lowerTitle.includes('novo tópico') || lowerTitle.includes('novo post') || lowerTitle.includes('novo debate')) {
                    if (psychologistId && pPost.PsychologistId === psychologistId) {
                        continue;
                    }
                }
            }

            // 2. Artigo no Blog
            const blogMatch = content.match(/data-blog-id="(\d+)"/);
            if (blogMatch && blogMatch[1]) {
                const bId = parseInt(blogMatch[1], 10);
                const bPost = activeBlogPostsMap.get(bId);
                if (!bPost || bPost.status === 'deleted' || bPost.status === 'inactive' || bPost.status === 'hidden') {
                    avisosToHide.push(aviso.id);
                    continue;
                }

                // Se o artigo foi criado pelo próprio psicólogo autenticado, NÃO exibe para ele!
                if (lowerTitle.includes('novo artigo') || lowerTitle.includes('novo post')) {
                    if (psychologistId && bPost.psychologistId === psychologistId) {
                        continue;
                    }
                }
            }

            // 3. Fallback adicional via data-author-id no link do conteúdo
            const authorMatch = content.match(/data-author-id="(\d+)"/);
            if (authorMatch && authorMatch[1] && psychologistId && parseInt(authorMatch[1], 10) === psychologistId) {
                if (lowerTitle.includes('novo tópico') || lowerTitle.includes('novo artigo')) {
                    continue;
                }
            }

            validAvisos.push(aviso);
        }

        // Sincroniza em segundo plano os avisos de posts ocultos/deletados para não aparecerem mais
        if (avisosToHide.length > 0 && db.Aviso) {
            db.Aviso.update(
                { status: 'hidden_by_admin' },
                { where: { id: avisosToHide } }
            ).catch(err => console.error("Erro ao sincronizar avisos inativos:", err));
        }

        const NEW_ACCOUNT_PRE_SIGNUP_LIMIT = 10;
        let preSignupGlobalIncluded = 0;
        const scopedAvisos = [];
        for (const aviso of validAvisos) {
            const isPersonal = Boolean(psychologistId && aviso.psychologistId === psychologistId);
            const avisoCreatedMs = aviso.createdAt ? new Date(aviso.createdAt).getTime() : 0;
            const isAfterSignup = !psiCreatedAtMs || avisoCreatedMs >= psiCreatedAtMs;
            if (isPersonal || isAfterSignup) {
                scopedAvisos.push(aviso);
            } else if (preSignupGlobalIncluded < NEW_ACCOUNT_PRE_SIGNUP_LIMIT) {
                scopedAvisos.push(aviso);
                preSignupGlobalIncluded += 1;
            }
        }

        const responseData = scopedAvisos.map(aviso => {
            const avisoObj = aviso.toJSON ? aviso.toJSON() : { ...aviso };
            let contentStr = avisoObj.content || '';

            if (/acabamos de publicar/i.test(contentStr)) {
                let rawBody = '';
                const fMatch = contentStr.match(/data-post-id="(\d+)"/) || contentStr.match(/postId=(\d+)/);
                if (fMatch && fMatch[1]) {
                    const fPost = activeForumPostsMap.get(parseInt(fMatch[1], 10));
                    if (fPost && fPost.content) rawBody = fPost.content;
                }
                if (!rawBody) {
                    const bMatch = contentStr.match(/data-blog-id="(\d+)"/);
                    if (bMatch && bMatch[1]) {
                        const bPost = activeBlogPostsMap.get(parseInt(bMatch[1], 10));
                        if (bPost) rawBody = bPost.conteudo || bPost.meta_description || '';
                    }
                }
                const cleanBody = String(rawBody || '')
                    .replace(/<[^>]*>?/gm, ' ')
                    .replace(/&nbsp;/gi, ' ')
                    .replace(/\s+/g, ' ')
                    .trim();
                if (cleanBody) {
                    const excerpt = cleanBody.length > 180 ? `${cleanBody.substring(0, 180).trim()}...` : cleanBody;
                    contentStr = contentStr.replace(
                        /Ei!\s*Acabamos de publicar um conteúdo novo que pode te interessar\.\s*Vá dar uma olhada e interaja com a comunidade!/i,
                        `"${excerpt}"`
                    );
                    avisoObj.content = contentStr;
                }
            }

            const { category, priority } = classifyAviso(avisoObj);
            return { ...avisoObj, category, priority, read: lidosIds.has(avisoObj.id) };
        });
        res.status(200).json(responseData);
    } catch (error) {
        console.error('Erro em getAnnouncements:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.markAllAnnouncementsAsRead = async (req, res) => {
    try {
        const psychologistId = req.psychologist?.id || req.userDecoded?.id || req.user?.id;
        if (!psychologistId) return res.status(401).json({ error: 'Não autorizado.' });
        await ensureAvisoTablesSynced();

        const requestedIds = Array.isArray(req.body?.avisoIds)
            ? [...new Set(req.body.avisoIds.map(id => parseInt(id, 10)).filter(id => Number.isInteger(id) && id > 0))]
            : [];

        const visibleAvisos = await db.Aviso.findAll({
            where: {
                status: 'published',
                [Op.or]: [
                    { psychologistId: null },
                    { psychologistId }
                ],
                ...(requestedIds.length > 0 ? { id: requestedIds } : {})
            },
            attributes: ['id', 'title', 'content', 'psychologistId']
        });

        const targetIds = visibleAvisos
            .filter(a => !isSuppressedGlobalContentAviso(a))
            .map(a => a.id);
        if (targetIds.length === 0) {
            return res.status(200).json({ message: 'Nenhum aviso pendente.', markedCount: 0 });
        }

        const existing = await db.AvisoLido.findAll({
            where: { psychologistId, avisoId: targetIds },
            attributes: ['avisoId']
        });
        const alreadyRead = new Set(existing.map(l => l.avisoId));
        const rowsToCreate = targetIds
            .filter(id => !alreadyRead.has(id))
            .map(avisoId => ({ psychologistId, avisoId }));

        if (rowsToCreate.length > 0) {
            await db.AvisoLido.bulkCreate(rowsToCreate);
        }

        res.status(200).json({
            message: 'Todos os avisos foram marcados como lidos.',
            markedCount: rowsToCreate.length
        });
    } catch (error) {
        console.error('Erro em markAllAnnouncementsAsRead:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.markAnnouncementAsRead = async (req, res) => {
    try {
        const psychologistId = req.psychologist?.id || req.userDecoded?.id || req.user?.id;
        const avisoId = parseInt(req.params.avisoId, 10);
        if (!Number.isInteger(avisoId) || avisoId <= 0) {
            return res.status(400).json({ error: 'ID de aviso inválido.' });
        }
        await ensureAvisoTablesSynced();
        await db.AvisoLido.findOrCreate({ where: { avisoId, psychologistId } });
        res.status(200).json({ message: 'Aviso marcado como lido.' });
    } catch (error) { res.status(500).json({ error: 'Erro interno no servidor.' }); }
};

exports.savePlatformReview = async (req, res) => {
    try {
        const psychologistId = req.psychologist?.id || req.userDecoded?.id || req.user?.id;
        const { rating, comment } = req.body;
        if (!rating) return res.status(400).json({ error: 'A nota é obrigatória.' });

        await db.sequelize.query(`CREATE TABLE IF NOT EXISTS "PlatformReviews" (id SERIAL PRIMARY KEY, "psychologistId" INTEGER REFERENCES "Psychologists"(id) ON DELETE CASCADE, rating INTEGER NOT NULL, comment TEXT, "isTestimonial" BOOLEAN DEFAULT false, "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP);`);
        await db.sequelize.query(`INSERT INTO "PlatformReviews" ("psychologistId", rating, comment, "createdAt", "updatedAt") VALUES (:psychologistId, :rating, :comment, NOW(), NOW())`, {
            replacements: { psychologistId, rating: parseInt(rating, 10), comment: comment ? comment.trim() : '' }, type: db.sequelize.QueryTypes.INSERT
        });
        res.status(200).json({ message: 'Avaliação salva com sucesso!' });
    } catch (error) { res.status(500).json({ error: 'Erro interno ao salvar avaliação.' }); }
};

function normalizeInsightTargetUrl(rawUrl, fallbackUrl = 'psi_meu_perfil.html') {
    if (!rawUrl || typeof rawUrl !== 'string') return fallbackUrl;
    const clean = rawUrl.trim().split('?')[0].replace(/\/+$/, '').toLowerCase();
    const aliasMap = {
        '/psi/meu-perfil': 'psi_meu_perfil.html',
        'meu-perfil': 'psi_meu_perfil.html',
        '/psi/psi_meu_perfil.html': 'psi_meu_perfil.html',
        'psi_meu_perfil.html': 'psi_meu_perfil.html',
        '/psi/comunidade': 'psi_comunidade.html',
        'comunidade': 'psi_comunidade.html',
        '/psi/psi_comunidade.html': 'psi_comunidade.html',
        'psi_comunidade.html': 'psi_comunidade.html',
        '/psi/forum': 'psi_forum.html',
        'forum': 'psi_forum.html',
        '/psi/psi_forum.html': 'psi_forum.html',
        'psi_forum.html': 'psi_forum.html',
        '/psi/blog': 'psi_blog.html',
        'blog': 'psi_blog.html',
        '/psi/psi_blog.html': 'psi_blog.html',
        'psi_blog.html': 'psi_blog.html',
        '/psi/financeiro': 'psi_financeiro.html',
        'financeiro': 'psi_financeiro.html',
        '/psi/psi_financeiro.html': 'psi_financeiro.html',
        'psi_financeiro.html': 'psi_financeiro.html',
        '/psi/assinatura': 'psi_assinatura.html',
        'assinatura': 'psi_assinatura.html',
        '/psi/psi_assinatura.html': 'psi_assinatura.html',
        'psi_assinatura.html': 'psi_assinatura.html',
        '/psi/analytics': 'psi_analytics.html',
        'analytics': 'psi_analytics.html',
        '/psi/psi_analytics.html': 'psi_analytics.html',
        'psi_analytics.html': 'psi_analytics.html'
    };
    if (aliasMap[clean]) return aliasMap[clean];
    if (/^[a-z0-9_]+\.html$/i.test(clean)) return clean;
    if (/^\/psi\/[a-z0-9_]+\.html$/i.test(clean)) return clean.replace(/^\/psi\//, '');
    return fallbackUrl;
}

function normalizeInsightsPayload(tips) {
    if (!tips || typeof tips !== 'object') return tips;
    return {
        ...tips,
        marketingTip: tips.marketingTip ? {
            ...tips.marketingTip,
            url: normalizeInsightTargetUrl(tips.marketingTip.url, 'psi_meu_perfil.html')
        } : tips.marketingTip,
        contentIdea: tips.contentIdea ? {
            ...tips.contentIdea,
            url: normalizeInsightTargetUrl(tips.contentIdea.url, 'psi_comunidade.html')
        } : tips.contentIdea
    };
}

exports.getAiInsights = async (req, res) => {
    try {
        const psychologistId = req.psychologist?.id || req.userDecoded?.id || req.user?.id;
        const stats = req.body.stats || {};
        
        const psychologist = await db.Psychologist.findByPk(psychologistId);
        if (!psychologist) return res.status(404).json({ error: 'Psicólogo não encontrado.' });

        if (isRestrictedComunidadePlan(psychologist)) {
            return res.status(200).json({
                restricted: true,
                isComunidadeRestricted: true,
                marketingTip: {
                    title: "Ative o Plano Essencial para aparecer nas buscas e receber cliques",
                    impact: "7 dias grátis",
                    url: "psi_assinatura.html"
                },
                contentIdea: {
                    title: "Fortaleça sua presença no Fórum e Blog da Comunidade",
                    impact: "Comunidade",
                    url: "psi_comunidade.html"
                }
            });
        }

        if (psychologist.ai_insights_cache) {
            const cacheData = psychologist.ai_insights_cache;
            const diasPassados = (Date.now() - cacheData.timestamp) / (1000 * 60 * 60 * 24);
            if (diasPassados < 3 && cacheData.tips) {
                console.log("💡 [Growth Coach Backend] Dicas carregadas do cache do banco de dados.");
                return res.status(200).json(normalizeInsightsPayload(cacheData.tips));
            }
        }

        const seoService = require('../services/seoService');
        let insights = await seoService.generateDashboardInsights(stats, psychologist);
        
        // Dicas padrões seguras caso a API do Google caia ou atinja limites de quota
        const fallbackInsights = {
            marketingTip: {
                title: "Deixe seu perfil reluzente",
                impact: "Garantir que as informações como valores, fotos e atuação estejam bem preenchidos atrai as pessoas certas nas buscas da plataforma.",
                url: "psi_meu_perfil.html"
            },
            contentIdea: {
                title: "Construa sua autoridade online",
                impact: "Muitos pacientes fecham sessão após lerem dúvidas respondidas de forma acolhedora e empática pelos especialistas na comunidade.",
                url: "psi_comunidade.html"
            }
        };
        
        if (!insights || !insights.marketingTip || !insights.contentIdea) {
            console.log("⚠️ [Growth Coach] Google Gemini falhou, devolvendo dicas de Fallback seguras.");
            insights = fallbackInsights;
        } else {
            insights = normalizeInsightsPayload(insights);
        }

        // Atualiza cache mesmo se for fallback (previne ficar chamando API que está fora do ar toda hora)
        psychologist.ai_insights_cache = {
            timestamp: Date.now(),
            tips: insights
        };
        await psychologist.save();
        
        res.status(200).json(insights);
    } catch (error) {
        console.error("Erro em getAiInsights:", error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.getFavoritesProfile = async (req, res) => {
    try {
        const psychologistId = req.psychologist?.id || req.userDecoded?.id || req.user?.id;
        if (!psychologistId) {
            return res.status(401).json({ error: 'Psicólogo não autenticado.' });
        }

        const psychologist = await db.Psychologist.findByPk(psychologistId, {
            attributes: ['id', 'plano', 'is_exempt', 'temas_atuacao', 'subscriptionId', 'subscribedAt', 'firstPaidAt', 'canceledAt']
        });
        if (!psychologist) {
            return res.status(404).json({ error: 'Psicólogo não encontrado.' });
        }

        if (isRestrictedComunidadePlan(psychologist)) {
            const peerOpportunityStats = await buildPeerOpportunityStats(psychologist);
            return res.json({
                restricted: true,
                isComunidadeRestricted: true,
                plan: 'Comunidade',
                trialEligible: isComunidadeTrialEligible(psychologist),
                total: 0,
                temas: {},
                faixaValor: {},
                genero: {},
                peerOpportunityStats
            });
        }

        const [patients] = await db.sequelize.query(`
            SELECT 
                pt."id",
                pt."temas_buscados",
                pt."valor_sessao_faixa",
                pt."identidade_genero"
            FROM "PatientFavorites" pf
            JOIN "Patients" pt ON pf."PatientId" = pt."id"
            WHERE pf."PsychologistId" = :psychologistId 
              AND pf."deletedAt" IS NULL 
              AND pt."deletedAt" IS NULL
        `, { replacements: { psychologistId } });

        if (!patients || patients.length === 0) {
            return res.json({ total: 0, temas: {}, faixaValor: {}, genero: {} });
        }

        const total = patients.length;
        const temasCount = {};
        const faixaValorCount = {};
        const generoCount = {};

        for (const p of patients) {
            // Temas buscados
            if (Array.isArray(p.temas_buscados)) {
                for (const t of p.temas_buscados) {
                    if (t) {
                        const tema = t.trim();
                        temasCount[tema] = (temasCount[tema] || 0) + 1;
                    }
                }
            } else if (typeof p.temas_buscados === 'string') {
                try {
                    const parsed = JSON.parse(p.temas_buscados);
                    if (Array.isArray(parsed)) {
                        for (const t of parsed) {
                            if (t) {
                                const tema = t.trim();
                                temasCount[tema] = (temasCount[tema] || 0) + 1;
                            }
                        }
                    }
                } catch (e) {
                    const tema = p.temas_buscados.trim();
                    if (tema) temasCount[tema] = (temasCount[tema] || 0) + 1;
                }
            }

            // Faixa de valor
            if (p.valor_sessao_faixa) {
                const faixa = p.valor_sessao_faixa.trim();
                if (faixa) faixaValorCount[faixa] = (faixaValorCount[faixa] || 0) + 1;
            }

            // Gênero
            if (p.identidade_genero) {
                const genero = p.identidade_genero.trim();
                if (genero) generoCount[genero] = (generoCount[genero] || 0) + 1;
            }
        }

        res.json({
            total,
            temas: temasCount,
            faixaValor: faixaValorCount,
            genero: generoCount
        });
    } catch (error) {
        console.error("Erro em getFavoritesProfile:", error);
        res.status(500).json({ error: 'Erro ao buscar perfil de favoritos.' });
    }
};
