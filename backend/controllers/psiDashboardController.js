// Arquivo: backend/controllers/psiDashboardController.js

const db = require('../models');
const { Op } = require('sequelize');
const gamificationService = require('../services/gamificationService');
const { resolveActor } = require('../utils/actorClassifier');
const pricingLaunch = require('../utils/pricingLaunch');

const PEER_DISPLAY_MATCHES_OFFSET = 20;
const PEER_DISPLAY_CLICKS_OFFSET = 10;

function formatPeerOpportunityResult(scope, peerCount, rawMatches30d, rawMatches7d, rawClicks30d, rawClicks7d) {
    const matches30d = rawMatches30d + PEER_DISPLAY_MATCHES_OFFSET;
    const clicks30d = rawClicks30d + PEER_DISPLAY_CLICKS_OFFSET;
    return {
        scope,
        peerCount,
        matches30d,
        matches7d: rawMatches7d,
        clicks30d,
        clicks7d: rawClicks7d,
        rawMatches30d,
        rawClicks30d,
        avgMatchesPerProfile30d: peerCount > 0 ? parseFloat((matches30d / peerCount).toFixed(1)) : 0,
        avgClicksPerProfile30d: peerCount > 0 ? parseFloat((clicks30d / peerCount).toFixed(1)) : 0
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

async function fetchCommunityActivitySummary(psychologistId) {
    const [
        blogPostCountResult,
        forumPostCountResult,
        forumCommentCountResult,
        answerCountResult,
        lastPostRes,
        lastForumRes,
        lastCommentRes
    ] = await Promise.all([
        db.sequelize.query(`SELECT COUNT(*) as count FROM posts WHERE psychologist_id = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM posts WHERE "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT })).catch(() => [{ count: 0 }]),
        db.sequelize.query(`SELECT COUNT(*) as count FROM "ForumPosts" WHERE "PsychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM "ForumPosts" WHERE "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT })).catch(() => [{ count: 0 }]),
        db.sequelize.query(`SELECT COUNT(*) as count FROM "ForumComments" WHERE "PsychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM "ForumComments" WHERE "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT })).catch(() => [{ count: 0 }]),
        db.sequelize.query(`SELECT COUNT(*) as count FROM "answers" WHERE "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM "answers" WHERE "PsychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT })).catch(() => [{ count: 0 }]),
        db.sequelize.query(`SELECT MAX(COALESCE(created_at, "createdAt")) as last_date FROM posts WHERE psychologist_id = :psiId OR "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }).catch(() => []),
        db.sequelize.query(`SELECT MAX("createdAt") as last_date FROM "ForumPosts" WHERE "PsychologistId" = :psiId OR "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }).catch(() => []),
        db.sequelize.query(`SELECT MAX("createdAt") as last_date FROM "ForumComments" WHERE "PsychologistId" = :psiId OR "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }).catch(() => [])
    ]);

    const blogPostCount = parseInt(blogPostCountResult[0]?.count || 0, 10);
    const forumPostCount = parseInt(forumPostCountResult[0]?.count || 0, 10);
    const forumCommentCount = parseInt(forumCommentCountResult[0]?.count || 0, 10);
    const answerCount = parseInt(answerCountResult[0]?.count || 0, 10);

    return {
        blogPostCount,
        forumPostCount,
        forumCommentCount,
        answerCount,
        forumActivityCount: forumPostCount + forumCommentCount,
        lastInteractions: {
            blog: lastPostRes?.[0]?.last_date || null,
            forum: lastForumRes?.[0]?.last_date || null,
            comment: lastCommentRes?.[0]?.last_date || null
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

        const psychologist = await db.Psychologist.findByPk(psychologistId, {
            attributes: ['temas_atuacao', 'xp', 'profile_appearances', 'whatsapp_clicks', 'plano', 'is_exempt', 'subscriptionId', 'subscribedAt', 'firstPaidAt', 'canceledAt']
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
                profileViewsMatch: null,
                profileViewsDirect: null,
                whatsappMatch: null,
                whatsappDirect: null,
                contatosConvertidos: null,
                lastInteractions: community.lastInteractions,
                gamificationProgress: {
                    blogPostCount: community.blogPostCount,
                    forumActivityCount: community.forumActivityCount,
                    answerCount: community.answerCount,
                    semeador: community.blogPostCount,
                    vozAtiva: community.forumActivityCount,
                    conselheiro: community.answerCount
                },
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
        const replacements = { psiId: psychologistId };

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

        const [
            clicksResult, appearancesResult, favoritesResult,
            xpHistoryResult, blogPostCountResult, forumPostCountResult,
            forumCommentCountResult, answerCountResult, matchesResult, blogLikesResult,
            topDemands
        ] = await Promise.all([
            db.sequelize.query(`SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE source = 'match' OR source = 'profile_click_funnel') as match_clicks, COUNT(*) FILTER (WHERE source = 'direct_view' OR source IS NULL) as direct_clicks, COUNT(*) FILTER (WHERE "createdAt" >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) as today, COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '7 days') as last_7d FROM "WhatsAppClickLogs" WHERE "psychologistId" = :psiId ${dateCondition}`, { replacements, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE source = 'match' OR source = 'profile_click_funnel') as match_clicks, COUNT(*) FILTER (WHERE source = 'direct_view' OR source IS NULL) as direct_clicks, COUNT(*) FILTER (WHERE "createdAt" >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) as today, COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '7 days') as last_7d FROM "WhatsAppClickLogs" WHERE "PsychologistId" = :psiId ${dateCondition}`, { replacements, type: db.sequelize.QueryTypes.SELECT })).catch(err => [{ total: 0, match_clicks: 0, direct_clicks: 0, today: 0, last_7d: 0 }]),
            db.sequelize.query(`SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE source = 'match' OR source = 'profile_click_funnel') as match_views, COUNT(*) FILTER (WHERE source = 'direct_view' OR source IS NULL) as direct_views, COUNT(*) FILTER (WHERE "createdAt" >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) as today, COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '7 days') as last_7d FROM "ProfileAppearanceLogs" WHERE "psychologistId" = :psiId ${dateCondition}`, { replacements, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE source = 'match' OR source = 'profile_click_funnel') as match_views, COUNT(*) FILTER (WHERE source = 'direct_view' OR source IS NULL) as direct_views, COUNT(*) FILTER (WHERE "createdAt" >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) as today, COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '7 days') as last_7d FROM "ProfileAppearanceLogs" WHERE "PsychologistId" = :psiId ${dateCondition}`, { replacements, type: db.sequelize.QueryTypes.SELECT })).catch(err => [{ total: 0, match_views: 0, direct_views: 0, today: 0, last_7d: 0 }]),
            db.sequelize.query(`SELECT COUNT(*) as count FROM "PatientFavorites" WHERE "PsychologistId" = :psiId`, { replacements, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM "PatientFavorites" WHERE "psychologistId" = :psiId`, { replacements, type: db.sequelize.QueryTypes.SELECT })).catch(err => [{ count: 0 }]),
            db.sequelize.query(`SELECT TO_CHAR("createdAt", 'YYYY-MM-DD') as date, SUM("points") as points FROM "GamificationLogs" WHERE "psychologistId" = :psiId ${dateCondition} GROUP BY TO_CHAR("createdAt", 'YYYY-MM-DD') ORDER BY date ASC`, { replacements, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT TO_CHAR("createdAt", 'YYYY-MM-DD') as date, SUM("points") as points FROM "GamificationLogs" WHERE "PsychologistId" = :psiId ${dateCondition} GROUP BY TO_CHAR("createdAt", 'YYYY-MM-DD') ORDER BY date ASC`, { replacements, type: db.sequelize.QueryTypes.SELECT })).catch(err => []),
            db.sequelize.query(`SELECT COUNT(*) as count FROM posts WHERE psychologist_id = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM posts WHERE "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT })).catch(() => [{ count: 0 }]),
            db.sequelize.query(`SELECT COUNT(*) as count FROM "ForumPosts" WHERE "PsychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM "ForumPosts" WHERE "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT })).catch(() => [{ count: 0 }]),
            db.sequelize.query(`SELECT COUNT(*) as count FROM "ForumComments" WHERE "PsychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM "ForumComments" WHERE "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT })).catch(() => [{ count: 0 }]),
            db.sequelize.query(`SELECT COUNT(*) as count FROM "answers" WHERE "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM "answers" WHERE "PsychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT })).catch(() => [{ count: 0 }]),
            db.sequelize.query(`SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE "createdAt" >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) as today, COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '7 days') as last_7d FROM "MatchEvents" WHERE "psychologistId" = :psiId ${dateCondition}`, { replacements, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE "createdAt" >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) as today, COUNT(*) FILTER (WHERE "createdAt" >= NOW() - INTERVAL '7 days') as last_7d FROM "MatchEvents" WHERE "PsychologistId" = :psiId ${dateCondition}`, { replacements, type: db.sequelize.QueryTypes.SELECT })).catch(err => [{ total: 0, today: 0, last_7d: 0 }]),
            db.sequelize.query(`SELECT SUM(curtidas) as sum FROM "posts" WHERE "psychologist_id" = :psiId`, { replacements, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`SELECT SUM(curtidas) as sum FROM "posts" WHERE "psychologistId" = :psiId`, { replacements, type: db.sequelize.QueryTypes.SELECT })).catch(() => [{ sum: 0 }]),
            getTopDemandsData(dateCondition, psiTemas)
        ]);

        const blogPostCount = parseInt(blogPostCountResult[0]?.count || 0, 10);
        const forumPostCount = parseInt(forumPostCountResult[0]?.count || 0, 10);
        const forumCommentCount = parseInt(forumCommentCountResult[0]?.count || 0, 10);
        const answerCount = parseInt(answerCountResult[0]?.count || 0, 10);

        let whatsappClicks = parseInt(clicksResult[0]?.total || clicksResult[0]?.count || 0, 10);
        
        const whatsappMatch = parseInt(clicksResult[0]?.match_clicks || 0, 10);
        const whatsappDirect = parseInt(clicksResult[0]?.direct_clicks || 0, 10);
        const whatsappClicksToday = parseInt(clicksResult[0]?.today || 0, 10);
        const whatsappClicks7d = parseInt(clicksResult[0]?.last_7d || 0, 10);
        
        const profileViews = parseInt(appearancesResult[0]?.total || appearancesResult[0]?.count || 0, 10);
        const profileViewsMatch = parseInt(appearancesResult[0]?.match_views || 0, 10);
        const profileViewsDirect = parseInt(appearancesResult[0]?.direct_views || 0, 10);
        const profileViewsToday = parseInt(appearancesResult[0]?.today || 0, 10);
        const profileViews7d = parseInt(appearancesResult[0]?.last_7d || 0, 10);
        
        let matchImpressions = parseInt(matchesResult[0]?.total || matchesResult[0]?.count || 0, 10);
        // Inclui as aparições legadas históricas para que a contagem coincida com a visão 360º do Admin (141 + 487 = 628)
        if (!dateCondition) {
            matchImpressions += parseInt(psychologist?.profile_appearances || 0, 10);
        }
        
        const matchImpressionsToday = parseInt(matchesResult[0]?.today || 0, 10);
        const matchImpressions7d = parseInt(matchesResult[0]?.last_7d || 0, 10);
        
        const favoritesCount = parseInt(favoritesResult[0]?.count || 0, 10);
        const blogLikes = parseInt(blogLikesResult[0]?.sum || 0, 10);

        const safeCalc = (numerator, denominator) => (!denominator || denominator <= 0) ? 0 : parseFloat(((numerator / denominator) * 100).toFixed(1));

        const funnelRates = {
            matchToProfileViewRate: safeCalc(profileViewsMatch, matchImpressions),
            directViewToWhatsappRate: safeCalc(whatsappDirect, profileViewsDirect),
            profileConversion: safeCalc(whatsappMatch, profileViewsMatch),
            finalConversion: safeCalc(whatsappClicks, matchImpressions)
        };

        const myEngagement = psychologist?.xp || 0;
        const myCompletion = (psychologist?.badges && psychologist.badges.autentico) ? 10 : 5;
        
        let myAvgRating = 0;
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
            const myReviews = await db.Review.findAll({ where: { psychologistId }, attributes: [[db.sequelize.fn('AVG', db.sequelize.col('rating')), 'avgRating']] });
            myAvgRating = parseFloat(myReviews[0]?.dataValues.avgRating || 0);
        } catch(e) {}

        let platformStrength = {};
        try {
            const [pStrength] = await db.sequelize.query(`SELECT AVG(xp) as "avgEngagement", (SELECT AVG(rating) FROM "Reviews") as "avgRating", (SELECT CAST(COUNT(*) AS FLOAT) / NULLIF((SELECT COUNT(*) FROM "Psychologists" WHERE status='active'), 0) FROM posts) as "avgPosts" FROM "Psychologists" WHERE status = 'active'`);
            platformStrength = pStrength || {};
        } catch(e) {}
        
        const myPostCount = (blogPostCountResult && blogPostCountResult[0]?.count) ? parseInt(blogPostCountResult[0].count, 10) : 0;
        const normalize = (value, avg, max) => Math.min(10, Math.max(0, (value / (avg * 1.5 || max)) * 10));

        const myScores = [
            myCompletion, 
            normalize(myAvgRating, parseFloat(platformStrength.avgRating || 0), 5), 
            normalize(myEngagement, parseFloat(platformStrength.avgEngagement || 0), 5000), 
            normalize(myPostCount, parseFloat(platformStrength.avgPosts || 0), 10), 
            8
        ];
        
        const averageScores = [
            7, 
            normalize(parseFloat(platformStrength.avgRating || 0), parseFloat(platformStrength.avgRating || 0), 5), 
            normalize(parseFloat(platformStrength.avgEngagement || 0), parseFloat(platformStrength.avgEngagement || 0), 5000), 
            normalize(parseFloat(platformStrength.avgPosts || 0), parseFloat(platformStrength.avgPosts || 0), 10), 
            7
        ];

        const myScoreTotal = myScores.reduce((a, b) => a + b, 0);
        const avgScoreTotal = averageScores.reduce((a, b) => a + b, 0);
        
        let percentage = 50;
        if (myScoreTotal <= avgScoreTotal) {
            percentage = (myScoreTotal / (avgScoreTotal || 1)) * 50;
        } else {
            percentage = 50 + ((myScoreTotal - avgScoreTotal) / (50 - avgScoreTotal)) * 49;
        }
        const betterThanPercentage = Math.round(percentage);

        let lastPostDate = null, lastForumDate = null, lastCommentDate = null;
        try { const [postRes] = await db.sequelize.query(`SELECT MAX(COALESCE(created_at, "createdAt")) as last_date FROM posts WHERE psychologist_id = :psiId OR "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }); lastPostDate = postRes?.last_date; } catch(e) {}
        try { const [forumRes] = await db.sequelize.query(`SELECT MAX("createdAt") as last_date FROM "ForumPosts" WHERE "PsychologistId" = :psiId OR "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }); lastForumDate = forumRes?.last_date; } catch(e) {}
        try { const [commentRes] = await db.sequelize.query(`SELECT MAX("createdAt") as last_date FROM "ForumComments" WHERE "PsychologistId" = :psiId OR "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT }); lastCommentDate = commentRes?.last_date; } catch(e) {}

        res.json({
            whatsappClicks, profileViews, matchImpressions, favoritesCount, funnelRates, topDemands, betterThanPercentage, xpHistory: xpHistoryResult,
            todayStats: { whatsappClicks: whatsappClicksToday, profileViews: profileViewsToday, matchImpressions: matchImpressionsToday },
            last7DaysStats: { whatsappClicks: whatsappClicks7d, profileViews: profileViews7d, matchImpressions: matchImpressions7d },
            profileViewsMatch, profileViewsDirect, whatsappMatch, whatsappDirect,
            lastInteractions: { blog: lastPostDate, forum: lastForumDate, comment: lastCommentDate },
            gamificationProgress: { blogPostCount, forumActivityCount: forumPostCount + forumCommentCount, answerCount, semeador: blogPostCount, vozAtiva: forumPostCount + forumCommentCount, conselheiro: answerCount },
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
        if (actor.isPatient) {
            await db.Psychologist.increment('profile_appearances', { where: { id } }).catch(() => {});
        }
        await db.sequelize.query(
            `INSERT INTO "ProfileAppearanceLogs" ("psychologistId", "source", "actor_type", "createdAt", "updatedAt") VALUES (:id, :source, :actorType, NOW(), NOW())`,
            { replacements: { id, source, actorType: actor.actorType }, type: db.sequelize.QueryTypes.INSERT }
        ).catch(e => {});
        res.status(200).json({ success: true });
    } catch (error) { res.status(200).json({ success: false }); }
};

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

        const [visibilityRaw] = await db.sequelize.query(`SELECT TO_CHAR(d.day, 'DD/MM') as label, COALESCE(COUNT(p.id), 0) as appearances FROM (SELECT generate_series(CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, '1 day')::date AS day) d LEFT JOIN "ProfileAppearanceLogs" p ON p."createdAt"::date = d.day AND p."psychologistId" = :psychologistId GROUP BY d.day ORDER BY d.day ASC;`, { replacements: { psychologistId } });
        const visibility = { labels: visibilityRaw.map(v => v.label), appearances: visibilityRaw.map(v => parseInt(v.appearances, 10)) };

        const myReviews = await db.Review.findAll({ where: { psychologistId }, attributes: [[db.sequelize.fn('AVG', db.sequelize.col('rating')), 'avgRating']] });
        let myPostCount = 0;
        if (db.Post) myPostCount = await db.Post.count({ where: { psychologistId } }).catch(async () => await db.Post.count({ where: { psychologist_id: psychologistId } }).catch(() => 0));
        
        const myEngagement = psychologist.xp || 0;
        const myCompletion = (psychologist.badges && psychologist.badges.autentico) ? 10 : 5;
        const myAvgRating = parseFloat(myReviews[0]?.dataValues.avgRating || 0);

        const [platformStrength] = await db.sequelize.query(`SELECT AVG(xp) as "avgEngagement", (SELECT AVG(rating) FROM "Reviews") as "avgRating", (SELECT CAST(COUNT(*) AS FLOAT) / NULLIF((SELECT COUNT(*) FROM "Psychologists" WHERE status='active'), 0) FROM posts) as "avgPosts" FROM "Psychologists" WHERE status = 'active'`);
        
        const normalize = (value, avg, max) => Math.min(10, Math.max(0, (value / (avg * 1.5 || max)) * 10));
        
        const myScores = [myCompletion, normalize(myAvgRating, parseFloat(platformStrength?.avgRating || 0), 5), normalize(myEngagement, parseFloat(platformStrength?.avgEngagement || 0), 5000), normalize(myPostCount, parseFloat(platformStrength?.avgPosts || 0), 10), 8];
        const averageScores = [7, normalize(parseFloat(platformStrength?.avgRating || 0), parseFloat(platformStrength?.avgRating || 0), 5), normalize(parseFloat(platformStrength?.avgEngagement || 0), parseFloat(platformStrength?.avgEngagement || 0), 5000), normalize(parseFloat(platformStrength?.avgPosts || 0), parseFloat(platformStrength?.avgPosts || 0), 10), 7];
        
        const myScoreTotal = myScores.reduce((a, b) => a + b, 0);
        const avgScoreTotal = averageScores.reduce((a, b) => a + b, 0);
        let percentage = 50;
        if (myScoreTotal <= avgScoreTotal) {
            percentage = (myScoreTotal / (avgScoreTotal || 1)) * 50;
        } else {
            percentage = 50 + ((myScoreTotal - avgScoreTotal) / (50 - avgScoreTotal)) * 49;
        }
        const betterThanPercentage = Math.round(percentage);

        res.json({
            priceComparison: { myPrice, cityAverage, platformAverage },
            topTopics, visibility, betterThanPercentage,
            profileStrength: {
                myScores: [myCompletion, normalize(myAvgRating, parseFloat(platformStrength?.avgRating || 0), 5), normalize(myEngagement, parseFloat(platformStrength?.avgEngagement || 0), 5000), normalize(myPostCount, parseFloat(platformStrength?.avgPosts || 0), 10), 8],
                averageScores: [7, normalize(parseFloat(platformStrength?.avgRating || 0), parseFloat(platformStrength?.avgRating || 0), 5), normalize(parseFloat(platformStrength?.avgEngagement || 0), parseFloat(platformStrength?.avgEngagement || 0), 5000), normalize(parseFloat(platformStrength?.avgPosts || 0), parseFloat(platformStrength?.avgPosts || 0), 10), 7]
            }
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

exports.getAnnouncements = async (req, res) => {
    try {
        const psychologistId = req.psychologist?.id || req.userDecoded?.id || req.user?.id;
        if (db.Aviso) await db.Aviso.sync();
        if (db.AvisoLido) await db.AvisoLido.sync();

        // Sincroniza notificação da edição semanal de sexta-feira
        await syncFridayEditionsToAvisos();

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

            return { ...avisoObj, read: lidosIds.has(avisoObj.id) };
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
        if (db.Aviso) await db.Aviso.sync();
        if (db.AvisoLido) await db.AvisoLido.sync();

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
            attributes: ['id']
        });

        const targetIds = visibleAvisos.map(a => a.id);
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
        if (db.AvisoLido) await db.AvisoLido.sync();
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
