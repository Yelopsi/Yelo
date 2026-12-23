const db = require('../models');
const { Op } = require('sequelize');

const PIONEER_BADGE_LIMIT = 100;
const PIONEER_PLATFORM_LIMIT = 500;
const FOUNDER_FULL_JOURNEY_EMAIL = 'pix@yelopsi.com.br';
const FOUNDER_MAX_XP = 15000;

function isFounderFullJourneyProfile(psi) {
    return String(psi?.email || '').trim().toLowerCase() === FOUNDER_FULL_JOURNEY_EMAIL;
}

function applyFounderFullJourneyOverrides(psi, progress = {}) {
    if (!isFounderFullJourneyProfile(psi)) {
        return {
            xp: Number(psi?.xp || 0),
            authority_level: psi?.authority_level || 'nivel_iniciante',
            badges: psi?.badges || {},
            gamificationProgress: progress
        };
    }
    const mergedBadges = {
        ...(psi?.badges && typeof psi.badges === 'object' ? psi.badges : {}),
        semeador: 'ouro',
        voz_ativa: 'ouro',
        conselheiro: 'ouro',
        autentico: true,
        pioneiro: true
    };
    const blog = Math.max(Number(progress.blogPostCount ?? progress.semeador ?? 0), BADGE_THRESHOLDS.SEMEADOR.OURO);
    const forum = Math.max(Number(progress.forumActivityCount ?? progress.vozAtiva ?? 0), BADGE_THRESHOLDS.VOZ_ATIVA.OURO);
    const answers = Math.max(Number(progress.answerCount ?? progress.conselheiro ?? 0), BADGE_THRESHOLDS.CONSELHEIRO.OURO);
    return {
        xp: Math.max(FOUNDER_MAX_XP, Number(psi?.xp || 0)),
        authority_level: 'nivel_mentor',
        badges: mergedBadges,
        gamificationProgress: {
            ...progress,
            blogPostCount: blog,
            forumActivityCount: forum,
            answerCount: answers,
            semeador: blog,
            vozAtiva: forum,
            conselheiro: answers
        }
    };
}

// --- Helper para saber quanto falta para o próximo nível ---
const getNextLevelXP = (currentXP) => { const next = LEVELS.find(l => l.min > currentXP); return next ? next.min : currentXP; };

// --- Helper para início do dia no fuso horário oficial de Brasília (America/Sao_Paulo) ---
const getStartOfDayBRT = (referenceDate = new Date()) => {
    const brtDateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(referenceDate);
    return new Date(`${brtDateStr}T00:00:00-03:00`);
};

// --- TABELA DE PONTUAÇÃO ---
const SCORING_RULES = {
    'profile_complete': { points: 500, limit: 1, type: 'unique' }, // Único
    'forum_post':       { points: 25,  limit: 2, type: 'daily' }, // Criar post no fórum
    'blog_post':        { points: 50,  limit: 1, type: 'daily' }, // 1x por dia
    'forum_reply':      { points: 20,  limit: 5, type: 'daily' }, // 5x por dia
    'qna_answer':       { points: 15,  limit: 5, type: 'daily' }, // Responder pergunta da comunidade (5x por dia)
    'whatsapp_click':   { points: 10,  limit: 0, type: 'unlimited' },
    'receive_like':     { points: 5,   limit: 0, type: 'unlimited' },
    'login':            { points: 1,   limit: 1, type: 'daily' }
};

// --- RÉGUA DE EVOLUÇÃO ---
const LEVELS = [
    { slug: 'nivel_iniciante',    min: 0,      label: 'Membro Iniciante' },
    { slug: 'nivel_verificado',   min: 500,    label: 'Psicólogo Verificado' },
    { slug: 'nivel_ativo',        min: 1500,   label: 'Perfil Ativo' },
    { slug: 'nivel_especialista', min: 5000,   label: 'Especialista Yelo' },
    { slug: 'nivel_mentor',       min: 15000,  label: 'Mentor // Top Voice' }
];

// --- REGRAS DE BADGES (CONQUISTAS) ---
const BADGE_THRESHOLDS = {
    SEMEADOR: { OURO: 15, PRATA: 5, BRONZE: 1 },
    VOZ_ATIVA: { OURO: 200, PRATA: 50, BRONZE: 10 },
    CONSELHEIRO: { OURO: 150, PRATA: 50, BRONZE: 10 }
};

// --- CAMPOS OBRIGATÓRIOS PARA O PERFIL 100% (Badge Autêntico) ---
const REQUIRED_PROFILE_BASE_FIELDS = [
    'nome', 'bio', 'crp', 'telefone', 'cep', 'cidade', 'estado', 
    'fotoUrl', 'genero_identidade'
];
const REQUIRED_PROFILE_ARRAYS = [
    'temas_atuacao', 'abordagens_tecnicas', 'modalidade', 'disponibilidade_periodo'
];
const REQUIRED_PROFILE_ATTRIBUTES = [
    ...REQUIRED_PROFILE_BASE_FIELDS,
    'valor_sessao_numero',
    'valor_mensal_numero',
    'tipo_cobranca',
    ...REQUIRED_PROFILE_ARRAYS,
    'badges'
];

function hasConfiguredPrice(psi) {
    if (!psi) return false;
    const sessao = parseFloat(psi.valor_sessao_numero);
    const mensal = parseFloat(psi.valor_mensal_numero);
    return (Number.isFinite(sessao) && sessao > 0) || (Number.isFinite(mensal) && mensal > 0);
}

/**
 * Avalia a completude do perfil do psicólogo aceitando cobrança por sessão ou pacote mensal.
 */
function evaluateProfileCompleteness(psi) {
    if (!psi) {
        return { isComplete: false, filledCount: 0, totalCount: 14, scoreOutOf10: 0, missingFields: [] };
    }

    const missingFields = [];
    for (const field of REQUIRED_PROFILE_BASE_FIELDS) {
        if (psi[field] == null || String(psi[field]).trim() === '') {
            missingFields.push(field);
        }
    }
    if (!hasConfiguredPrice(psi)) {
        missingFields.push('valor_atendimento');
    }
    for (const field of REQUIRED_PROFILE_ARRAYS) {
        if (!Array.isArray(psi[field]) || psi[field].length === 0) {
            missingFields.push(field);
        }
    }

    const totalCount = REQUIRED_PROFILE_BASE_FIELDS.length + 1 + REQUIRED_PROFILE_ARRAYS.length;
    const filledCount = totalCount - missingFields.length;
    const isComplete = missingFields.length === 0;
    const scoreOutOf10 = isComplete
        ? 10
        : Math.max(0, Math.min(9, Math.round((filledCount / totalCount) * 10)));

    return { isComplete, filledCount, totalCount, scoreOutOf10, missingFields };
}

function calculateProfileCompletionScore(psi) {
    return evaluateProfileCompleteness(psi).scoreOutOf10;
}

/**
 * Tenta atribuir a badge 'Pioneiro' a um psicólogo.
 */
async function assignPioneerBadge(psychologistId) {
    const transaction = await db.sequelize.transaction();
    try {
        const totalPsychologists = await db.Psychologist.count({ transaction });
        if (totalPsychologists > PIONEER_PLATFORM_LIMIT) {
            await transaction.commit();
            return;
        }

        const pioneerCount = await db.Psychologist.count({
            where: { 'badges.pioneiro': true },
            transaction
        });

        if (pioneerCount >= PIONEER_BADGE_LIMIT) {
            await transaction.commit();
            return;
        }

        const psychologist = await db.Psychologist.findByPk(psychologistId, { transaction });

        if (!psychologist || (psychologist.badges && psychologist.badges.pioneiro)) {
            await transaction.commit();
            return;
        }

        const isEligible = psychologist.status === 'active' &&
                           (psychologist.is_exempt === true || (psychologist.planExpiresAt && new Date(psychologist.planExpiresAt) > new Date()));

        if (!isEligible) {
            await transaction.commit();
            return;
        }

        const currentBadges = psychologist.badges || {};
        const newBadges = { ...currentBadges, pioneiro: true };

        await psychologist.update({ badges: newBadges }, { transaction });
        console.log(`[GAMIFICATION] 🏆 Badge 'Pioneiro' atribuída a ${psychologist.email}.`);

        await transaction.commit();
    } catch (error) {
        await transaction.rollback();
        console.error(`[GAMIFICATION] Erro ao atribuir badge 'Pioneiro':`, error);
    }
}

/**
 * Calcula e atualiza as badges de um psicólogo.
 */
async function calculateBadges(psychologistId) {
    try {
        const psi = await db.Psychologist.findByPk(psychologistId);
        if (!psi) return;

        let badges = psi.badges ? JSON.parse(JSON.stringify(psi.badges)) : {};
        badges.progress = badges.progress || {};

        const postCount = await db.Post.count({ where: { psychologist_id: psychologistId, status: 'published' } })
            .catch(async () => await db.Post.count({ where: { psychologist_id: psychologistId } }).catch(() => 0));
        if (postCount >= BADGE_THRESHOLDS.SEMEADOR.OURO) badges.semeador = 'ouro';
        else if (postCount >= BADGE_THRESHOLDS.SEMEADOR.PRATA) badges.semeador = 'prata';
        else if (postCount >= BADGE_THRESHOLDS.SEMEADOR.BRONZE) badges.semeador = 'bronze';
        else delete badges.semeador;

        let forumPostCount = 0;
        try {
            const forumPostsRes = await db.sequelize.query(`SELECT COUNT(*) as count FROM "ForumPosts" WHERE "PsychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT });
            forumPostCount = parseInt(forumPostsRes[0]?.count || 0, 10);
        } catch (e) {
            try {
                const forumPostsRes2 = await db.sequelize.query(`SELECT COUNT(*) as count FROM "ForumPosts" WHERE "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT });
                forumPostCount = parseInt(forumPostsRes2[0]?.count || 0, 10);
            } catch(e2) {}
        }
        const commentCount = await db.ForumComment.count({ where: { PsychologistId: psychologistId } });
        const forumActivityCount = commentCount + forumPostCount;

        if (forumActivityCount >= BADGE_THRESHOLDS.VOZ_ATIVA.OURO) badges.voz_ativa = 'ouro';
        else if (forumActivityCount >= BADGE_THRESHOLDS.VOZ_ATIVA.PRATA) badges.voz_ativa = 'prata';
        else if (forumActivityCount >= BADGE_THRESHOLDS.VOZ_ATIVA.BRONZE) badges.voz_ativa = 'bronze';
        else delete badges.voz_ativa;

        let answerCount = 0;
        try {
            const answerRes = await db.sequelize.query(`SELECT COUNT(*) as count FROM "answers" WHERE "psychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT });
            answerCount = parseInt(answerRes[0]?.count || 0, 10);
        } catch (e) {
            try {
                const answerRes2 = await db.sequelize.query(`SELECT COUNT(*) as count FROM "answers" WHERE "PsychologistId" = :psiId`, { replacements: { psiId: psychologistId }, type: db.sequelize.QueryTypes.SELECT });
                answerCount = parseInt(answerRes2[0]?.count || 0, 10);
            } catch(e2) {}
        }
        
        if (answerCount >= BADGE_THRESHOLDS.CONSELHEIRO.OURO) badges.conselheiro = 'ouro';
        else if (answerCount >= BADGE_THRESHOLDS.CONSELHEIRO.PRATA) badges.conselheiro = 'prata';
        else if (answerCount >= BADGE_THRESHOLDS.CONSELHEIRO.BRONZE) badges.conselheiro = 'bronze';
        else delete badges.conselheiro;

        const { isComplete } = evaluateProfileCompleteness(psi);

        if (isComplete) badges.autentico = true;
        else delete badges.autentico;

        if (isFounderFullJourneyProfile(psi)) {
            badges.semeador = 'ouro';
            badges.voz_ativa = 'ouro';
            badges.conselheiro = 'ouro';
            badges.autentico = true;
            badges.pioneiro = true;
            await psi.update({
                badges,
                xp: Math.max(FOUNDER_MAX_XP, Number(psi.xp || 0)),
                authority_level: 'nivel_mentor'
            });
            return badges;
        }

        await psi.update({ badges });
        return badges;
    } catch (error) {
        console.error("Erro em calculateBadges:", error);
    }
}

/**
 * Processa uma ação de gamificação.
 * @param {number} psychologistId O ID do psicólogo.
 * @param {string} actionType O tipo de ação (ex: 'blog_post', 'forum_post', 'qna_answer').
 * @param {Object|null} metadata Metadados opcionais para vínculo de origem (ex: { postId }).
 */
async function processAction(psychologistId, actionType, metadata = null) {
    try {
        const rule = SCORING_RULES[actionType];
        if (!rule) return null;

        const now = new Date();
        const startOfDay = getStartOfDayBRT(now);

        if (rule.limit > 0) {
            const where = { psychologistId, actionType };
            if (rule.type === 'daily') {
                where.createdAt = { [Op.gte]: startOfDay };
            }
            const count = await db.GamificationLog.count({ where });
            if (count >= rule.limit) return null;
        }

        const logPayload = { psychologistId, actionType, points: rule.points };
        if (metadata && typeof metadata === 'object') {
            logPayload.metadata = metadata;
        }
        await db.GamificationLog.create(logPayload);
        const psi = await db.Psychologist.findByPk(psychologistId);
        if (!psi) return null;
        let newXP = (psi.xp || 0) + rule.points;

        let newLevel = psi.authority_level;
        for (let i = LEVELS.length - 1; i >= 0; i--) {
            if (newXP >= LEVELS[i].min) {
                newLevel = LEVELS[i].slug;
                break;
            }
        }

        if (isFounderFullJourneyProfile(psi)) {
            newXP = Math.max(FOUNDER_MAX_XP, newXP);
            newLevel = 'nivel_mentor';
        }

        await psi.update({ xp: newXP, authority_level: newLevel });
        await calculateBadges(psychologistId);

        return { xp: newXP, level: newLevel, pointsEarned: rule.points };
    } catch (error) {
        console.error(`Erro gamification (${actionType}):`, error);
        return null;
    }
}

/**
 * Verifica se o perfil está 100% completo.
 */
async function checkProfileCompletion(psychologistId) {
    await calculateBadges(psychologistId);
    const psi = await db.Psychologist.findByPk(psychologistId, { attributes: ['badges'] });
    if (psi && psi.badges && psi.badges.autentico) {
        await processAction(psychologistId, 'profile_complete');
    }
}

/**
 * Desfaz uma ação de gamificação (remove XP) e recalcula as badges.
 * @param {number} psychologistId O ID do psicólogo.
 * @param {string} actionType O tipo de ação (ex: 'blog_post', 'forum_post').
 * @param {number|string|null} itemId ID do conteúdo excluído (para evitar remover XP de outro item que gerou pontos).
 */
async function rollbackAction(psychologistId, actionType, itemId = null) {
    try {
        const rule = SCORING_RULES[actionType];
        if (!rule) return null;

        let logToDestroy = null;
        if (itemId !== null && itemId !== undefined) {
            const recentLogs = await db.GamificationLog.findAll({
                where: { psychologistId, actionType },
                order: [['createdAt', 'DESC']],
                limit: 50
            });
            logToDestroy = recentLogs.find(
                (l) => l.metadata && (String(l.metadata.postId || '') === String(itemId) || String(l.metadata.itemId || '') === String(itemId))
            ) || null;
            if (!logToDestroy) {
                // Fallback seguro apenas para logs legados sem metadata vinculada a outro item
                logToDestroy = recentLogs.find((l) => !l.metadata || (!l.metadata.postId && !l.metadata.itemId)) || null;
            }
        } else {
            logToDestroy = await db.GamificationLog.findOne({
                where: { psychologistId, actionType },
                order: [['createdAt', 'DESC']]
            });
        }

        const psi = await db.Psychologist.findByPk(psychologistId);
        if (!psi) return null;

        let pointsDeducted = 0;

        if (logToDestroy) {
            pointsDeducted = logToDestroy.points || rule.points;
            await logToDestroy.destroy();
            
            let newXP = Math.max(0, (psi.xp || 0) - pointsDeducted);
            
            let newLevel = LEVELS[0].slug;
            for (let i = LEVELS.length - 1; i >= 0; i--) {
                if (newXP >= LEVELS[i].min) {
                    newLevel = LEVELS[i].slug;
                    break;
                }
            }

            if (isFounderFullJourneyProfile(psi)) {
                newXP = Math.max(FOUNDER_MAX_XP, newXP);
                newLevel = 'nivel_mentor';
            }

            await psi.update({ xp: newXP, authority_level: newLevel });
        }

        // O recálculo de badges deve ocorrer INDEPENDENTE de ter perdido XP
        await calculateBadges(psychologistId);

        return { success: true, pointsDeducted };
    } catch (error) {
        console.error(`Erro gamification rollback (${actionType}):`, error);
        return null;
    }
}

async function ensureFounderMaxJourneyPersisted() {
    try {
        const founder = await db.Psychologist.findOne({
            where: { email: FOUNDER_FULL_JOURNEY_EMAIL }
        });
        if (!founder) return;

        const currentBadges = (founder.badges && typeof founder.badges === 'object') ? founder.badges : {};
        const desiredXp = Math.max(FOUNDER_MAX_XP, Number(founder.xp || 0));
        const needsUpdate =
            Number(founder.xp || 0) < FOUNDER_MAX_XP ||
            founder.authority_level !== 'nivel_mentor' ||
            currentBadges.semeador !== 'ouro' ||
            currentBadges.voz_ativa !== 'ouro' ||
            currentBadges.conselheiro !== 'ouro' ||
            currentBadges.autentico !== true ||
            currentBadges.pioneiro !== true;

        if (!needsUpdate) return;

        await founder.update({
            xp: desiredXp,
            authority_level: 'nivel_mentor',
            badges: {
                ...currentBadges,
                semeador: 'ouro',
                voz_ativa: 'ouro',
                conselheiro: 'ouro',
                autentico: true,
                pioneiro: true
            }
        });
    } catch (error) {
        console.warn('[Gamification] Aviso ao garantir jornada máxima do fundador:', error?.message || error);
    }
}

// Sincronização silenciosa ao carregar o módulo
ensureFounderMaxJourneyPersisted().catch(() => {});

module.exports = {
    assignPioneerBadge,
    processAction,
    rollbackAction,
    calculateBadges,
    checkProfileCompletion,
    evaluateProfileCompleteness,
    calculateProfileCompletionScore,
    isFounderFullJourneyProfile,
    applyFounderFullJourneyOverrides,
    ensureFounderMaxJourneyPersisted,
    REQUIRED_PROFILE_ATTRIBUTES,
    getStartOfDayBRT,
    SCORING_RULES, // Exportados para uso externo (ex: Admin Panel)
    LEVELS,
    BADGE_THRESHOLDS
};