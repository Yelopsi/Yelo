const db = require('../models');
const { Op } = require('sequelize');
const gamificationService = require('../services/gamificationService');
const PaymentStateService = require('../services/paymentStateService');
const { getEndOfTomorrowSaoPaulo, getTrialExpiryTiming } = require('../utils/trialTiming');
const CopilotFollowUpService = require('../services/copilotFollowUpService');

/**
 * Rota: GET /api/admin/verifications (NOVA)
 * Descrição: Busca psicólogos com status 'pending' para verificação.
 */
exports.getPendingVerifications = async (req, res) => {
    try {
        const pending = await db.Psychologist.findAll({
            where: { status: 'pending' },
            attributes: ['id', 'nome', 'email', 'crp', 'cpf', 'createdAt']
        });
        res.status(200).json(pending);
    } catch (error) {
        console.error('Erro em getPendingVerifications:', error);
        res.status(500).json({ error: 'Erro no servidor' });
    }
};

const MeasurementProtocolService = require('../services/MeasurementProtocolService');

/**
 * Rota: PUT /api/admin/psychologists/:id/moderate (NOVA)
 * Descrição: Modera (aprova/rejeita) um psicólogo.
 */
exports.moderatePsychologist = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body; // 'active' ou 'rejected'

        if (!['active', 'rejected'].includes(status)) {
            return res.status(400).json({ error: 'Status inválido. Use "active" ou "rejected".' });
        }

        console.log(`[Admin] Moderando psicólogo ${id} para ${status}`);
        
        const psychologist = await db.Psychologist.findByPk(id);
        if (psychologist) {
            const previousStatus = psychologist.status;
            await psychologist.update({ status });

            // Evento GA4 Server-Side para conversão B2B real
            if (status === 'active' && previousStatus === 'pending') {
                const userProps = {
                    utm_source: psychologist.utm_source,
                    utm_medium: psychologist.utm_medium,
                    utm_campaign: psychologist.utm_campaign,
                    utm_content: psychologist.utm_content
                };
                
                // Dispara assíncrono para não travar a request
                MeasurementProtocolService.sendEvent(
                    psychologist.email, 
                    'psychologist_approved', 
                    { psychologist_id: id },
                    userProps
                ).catch(err => console.error("Erro MP Event:", err));
            }

            res.status(200).json({ message: `Psicólogo ${status} com sucesso.` });
        } else {
            res.status(404).json({ error: 'Psicólogo não encontrado.' });
        }
    } catch (error) {
        console.error('Erro em moderatePsychologist:', error);
        res.status(500).json({ error: 'Erro no servidor' });
    }
};

/**
 * Rota: PATCH /api/admin/psychologists/:id/vip
 * Descrição: Ativa ou desativa o status VIP (isento) de um psicólogo.
 */
exports.updateVipStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { plan } = req.body; // Recebe 'ESSENTIAL', 'CLINICAL', 'REFERENCE', ou null

        const psychologist = await db.Psychologist.findByPk(id);

        if (!psychologist) {
            return res.status(404).json({ error: 'Psicólogo não encontrado.' });
        }

        let message;
        let newExemptStatus;
        let newPlan;
        let updatePayload = {};

        if (plan) {
            newExemptStatus = true;
            newPlan = plan;
            message = `Isenção do plano ${plan} concedida com sucesso.`;
            updatePayload.status = 'active';
            updatePayload.planExpiresAt = new Date('2099-12-31T23:59:59.000Z');
            updatePayload.subscriptionId = null;
            updatePayload.stripeSubscriptionId = null;
            updatePayload.cancelAtPeriodEnd = false;
            updatePayload.is_exempt = newExemptStatus;
            updatePayload.plano = newPlan;

            await psychologist.update(updatePayload);
        } else {
            const now = new Date();
            newExemptStatus = false;
            newPlan = null;
            message = 'Isenção removida com sucesso.';
            updatePayload.is_exempt = false;
            updatePayload.cancelAtPeriodEnd = false;

            const currentSubId = psychologist.subscriptionId;
            const activeSub = db.Subscription && typeof db.Subscription.findOne === 'function'
                ? await db.Subscription.findOne({
                    where: currentSubId
                        ? { id: currentSubId }
                        : { psychologistId: psychologist.id, status: 'ACTIVE' },
                    order: [['createdAt', 'DESC']]
                }).catch(() => null)
                : null;

            const fortyFiveDaysAgo = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000);
            const recentPaid = db.Payment && typeof db.Payment.findOne === 'function'
                ? await db.Payment.findOne({
                    where: {
                        psychologistId: psychologist.id,
                        status: { [Op.in]: ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'] },
                        paymentDate: { [Op.gte]: fortyFiveDaysAgo }
                    },
                    order: [['paymentDate', 'DESC']]
                }).catch(() => null)
                : null;

            if (activeSub && recentPaid && PaymentStateService && typeof PaymentStateService.processPaymentSuccess === 'function') {
                // Limpa o vencimento perpétuo de VIP (2099) e reativa o ciclo pago real vinculado à assinatura
                await psychologist.update({
                    is_exempt: false,
                    cancelAtPeriodEnd: false,
                    subscriptionId: activeSub.id,
                    planExpiresAt: null
                });
                const paidIso = recentPaid.paymentDate ? new Date(recentPaid.paymentDate).toISOString().slice(0, 10) : null;
                const dueIso = recentPaid.dueDate ? new Date(recentPaid.dueDate).toISOString().slice(0, 10) : paidIso;
                await PaymentStateService.processPaymentSuccess(psychologist, {
                    id: recentPaid.id,
                    value: recentPaid.value,
                    billingType: recentPaid.billingType,
                    dueDate: dueIso,
                    paymentDate: paidIso,
                    clientPaymentDate: paidIso,
                    confirmedDate: paidIso,
                    subscription: activeSub.id,
                    description: `Assinatura Yelo - Plano ${activeSub.plan || psychologist.plano || 'ESSENTIAL'}`
                });
                await psychologist.reload?.().catch(() => {});
                newPlan = psychologist.plano || activeSub.plan || 'ESSENTIAL';
                message = `Isenção removida e assinatura paga (${newPlan}) restaurada com sucesso.`;
            } else if (activeSub && activeSub.currentPeriodEnd && new Date(activeSub.currentPeriodEnd) > now) {
                newPlan = activeSub.plan || 'ESSENTIAL';
                await psychologist.update({
                    is_exempt: false,
                    status: 'active',
                    plano: newPlan,
                    subscriptionId: activeSub.id,
                    planExpiresAt: activeSub.currentPeriodEnd,
                    cancelAtPeriodEnd: false
                });
                message = `Isenção removida e vigência da assinatura (${newPlan}) restaurada.`;
            } else {
                const rawExp = psychologist.planExpiresAt ? new Date(psychologist.planExpiresAt) : null;
                const isVipPerpetual = Boolean(rawExp && !Number.isNaN(rawExp.getTime()) && rawExp.getFullYear() >= 2090);
                updatePayload.plano = null;
                if (isVipPerpetual || !psychologist.subscriptionId) {
                    updatePayload.planExpiresAt = null;
                }
                if (!psychologist.subscriptionId) {
                    updatePayload.status = 'inactive';
                }
                await psychologist.update(updatePayload);
            }
        }

        // --- GAMIFICATION: Tenta atribuir a badge de Pioneiro se virou VIP ---
        if (plan) {
            gamificationService.assignPioneerBadge(psychologist.id).catch(e => console.error("Erro no hook de badge Pioneiro (VIP):", e));
        }

        res.status(200).json({
            message,
            is_exempt: newExemptStatus,
            plano: newPlan
        });

    } catch (error) {
        console.error('Erro ao atualizar status VIP:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

/**
 * Rota: GET /api/admin/psychologists/:id/full-details
 * Descrição: Busca TODOS os dados relacionados a um psicólogo (Visão 360º).
 */
exports.getPsychologistFullDetails = async (req, res) => {
    try {
        const { id } = req.params;

        const psychologist = await db.Psychologist.findByPk(id, {
            attributes: { exclude: ['senha', 'resetPasswordToken', 'resetPasswordExpires'] },
            paranoid: false 
        });

        if (!psychologist) {
            return res.status(404).json({ error: 'Psicólogo não encontrado.' });
        }

        const numericId = parseInt(id, 10);

        let blogPosts = await db.sequelize.query(
            `SELECT * FROM posts WHERE psychologist_id = :id ORDER BY created_at DESC`,
            { replacements: { id: numericId }, type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => []);

        let forumPosts = await db.sequelize.query(
            `SELECT * FROM "ForumPosts" WHERE "PsychologistId" = :id ORDER BY "createdAt" DESC`,
            { replacements: { id: numericId }, type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => []);

        let forumComments = await db.sequelize.query(
            `SELECT fc.*, fp.title as "postTitle"
             FROM "ForumComments" fc
             LEFT JOIN "ForumPosts" fp ON fc."ForumPostId" = fp.id
             WHERE fc."PsychologistId" = :id
             ORDER BY fc."createdAt" DESC`,
            { replacements: { id: numericId }, type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => []);

        const reviews = await db.Review.findAll({
            where: { psychologistId: id },
            order: [['createdAt', 'DESC']]
        }).catch(() => []);

        let matches = await db.sequelize.query(
            `SELECT id, "psychologistId", "matchScore", "createdAt", "updatedAt", "patientId", "source" FROM "MatchEvents" WHERE "psychologistId" = :id`,
            { replacements: { id: numericId }, type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => db.sequelize.query(
            `SELECT id, "PsychologistId", "matchScore", "createdAt", "updatedAt", "patientId", "source" FROM "MatchEvents" WHERE "PsychologistId" = :id`,
            { replacements: { id: numericId }, type: db.sequelize.QueryTypes.SELECT }
        )).catch(() => []);
        
        const matchesCount = matches.length;

        if (matches && Array.isArray(matches)) {
            matches.sort((a, b) => new Date(b.createdAt || b.created_at || 0) - new Date(a.createdAt || a.created_at || 0));
        } else {
            matches = [];
        }

        const whatsappStats = await db.sequelize.query(
            `SELECT COUNT(*) as count FROM "WhatsAppClickLogs" WHERE "psychologistId" = :id`,
            { replacements: { id: numericId }, type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => db.sequelize.query(
            `SELECT COUNT(*) as count FROM "WhatsAppClickLogs" WHERE "PsychologistId" = :id`,
            { replacements: { id: numericId }, type: db.sequelize.QueryTypes.SELECT }
        )).catch(() => [{ count: 0 }]);
        
        const whatsappLogs = await db.sequelize.query(
            `SELECT * FROM "WhatsAppClickLogs" WHERE "psychologistId" = :id ORDER BY "createdAt" DESC LIMIT 100`,
            { replacements: { id: numericId }, type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => db.sequelize.query(
            `SELECT * FROM "WhatsAppClickLogs" WHERE "PsychologistId" = :id ORDER BY "createdAt" DESC LIMIT 100`,
            { replacements: { id: numericId }, type: db.sequelize.QueryTypes.SELECT }
        )).catch(() => []);
        const profileViewsStats = await db.sequelize.query(
            `SELECT COUNT(*) as count FROM "ProfileAppearanceLogs" WHERE "psychologistId" = :id`,
            { replacements: { id: numericId }, type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => [{ count: 0 }]); // Fix: removed incorrect fallback to profile_appearances
        
        let matchesCountFixed = matches.length + (psychologist.profile_appearances || 0);
        
        let wpClicksFixed = whatsappStats[0] ? parseInt(whatsappStats[0].count) : 0;
        
        let profileViewsFixed = profileViewsStats[0] ? parseInt(profileViewsStats[0].count) : 0;

        const payments = await db.Payment.findAll({
            where: { psychologistId: id },
            order: [['dueDate', 'DESC']]
        }).catch(() => []);

        let subscription = null;
        if (psychologist.subscriptionId) {
            subscription = await db.Subscription.findOne({
                where: { id: psychologist.subscriptionId }
            }).catch(() => null);
        }
        if (!subscription) {
            subscription = await db.Subscription.findOne({
                where: { psychologistId: id },
                order: [['createdAt', 'DESC']]
            }).catch(() => null);
        }

        const responsePayload = {
            psychologist,
            subscription,
            stats: {
                matches: matchesCountFixed,
                whatsappClicks: wpClicksFixed,
                forumActivities: forumPosts.length + forumComments.length,
                profileViews: profileViewsFixed
            },
            blogPosts,
            forumPosts,
            forumComments: forumComments.map(c => c.toJSON ? { ...c.toJSON(), postTitle: c.ForumPost?.titulo } : c),
            reviews,
            matches: matches.map(m => ({ ...m, createdAt: m.createdAt || m.created_at })) || [],
            whatsappLogs,
            payments: payments.map(p => p.toJSON ? p.toJSON() : p),
            asaasFailedReason: null,
            asaasFailedBillingType: null,
            asaasSubscription: null
        };

        // Tenta buscar dados em tempo real no Asaas se houver uma assinatura ativa/cadastrada
        const asaasSubIdToFetch = psychologist.subscriptionId || (!psychologist.is_exempt && subscription?.status === 'ACTIVE' ? subscription.id : null);
        if (asaasSubIdToFetch) {
            try {
                const fetch = require('node-fetch');
                let ASAAS_API_URL = process.env.ASAAS_API_URL || 'https://sandbox.asaas.com/v3';
                ASAAS_API_URL = ASAAS_API_URL.trim().replace(/\/+$/, '');
                if (ASAAS_API_URL.includes('sandbox.asaas.com') && !ASAAS_API_URL.includes('/api')) {
                    ASAAS_API_URL = ASAAS_API_URL.replace('sandbox.asaas.com', 'sandbox.asaas.com/api');
                }
                const ASAAS_API_KEY = process.env.ASAAS_API_KEY ? process.env.ASAAS_API_KEY.trim() : '';
                
                const [subRes, paymentsRes] = await Promise.allSettled([
                    fetch(`${ASAAS_API_URL}/subscriptions/${asaasSubIdToFetch}`, {
                        headers: { 'access_token': ASAAS_API_KEY },
                        timeout: 2500
                    }),
                    fetch(`${ASAAS_API_URL}/payments?subscription=${asaasSubIdToFetch}&limit=20`, {
                        headers: { 'access_token': ASAAS_API_KEY },
                        timeout: 2500
                    })
                ]);

                if (subRes.status === 'fulfilled' && subRes.value && subRes.value.ok) {
                    const subData = await subRes.value.json().catch(() => null);
                    if (subData && subData.id) {
                        responsePayload.asaasSubscription = {
                            id: subData.id,
                            status: subData.status,
                            nextDueDate: subData.nextDueDate,
                            value: subData.value,
                            cycle: subData.cycle,
                            billingType: subData.billingType,
                            description: subData.description,
                            creditCard: subData.creditCard ? {
                                creditCardBrand: subData.creditCard.creditCardBrand,
                                creditCardNumber: subData.creditCard.creditCardNumber
                            } : null
                        };
                    }
                }

                if (paymentsRes.status === 'fulfilled' && paymentsRes.value && paymentsRes.value.ok) {
                    const asaasData = await paymentsRes.value.json().catch(() => null);
                    if (asaasData && Array.isArray(asaasData.data) && asaasData.data.length > 0) {
                        // Só considera falha real e ativa se a cobrança do ciclo estiver OVERDUE,
                        // e não houver pagamento posterior já RECEBIDO/CONFIRMADO nem plano ainda ativo
                        const isPlanCurrentlyActive = psychologist.planExpiresAt && new Date(psychologist.planExpiresAt) > new Date();
                        
                        // Ignora cobranças futuras PENDING e estornos históricos REFUNDED (não são falhas ativas)
                        const pastDueOrDuePayments = asaasData.data.filter(p => p.status !== 'PENDING' && p.status !== 'REFUNDED');
                        const latestPastPayment = pastDueOrDuePayments[0]; // Mais recente já processada

                        if (latestPastPayment && latestPastPayment.status === 'OVERDUE' && !isPlanCurrentlyActive) {
                            let failReason = latestPastPayment.creditCard?.returnMessage;
                            if (!failReason) {
                                failReason = latestPastPayment.billingType === 'PIX' 
                                    ? 'Prazo de pagamento do Pix expirado sem confirmação.' 
                                    : 'Transação recusada pelo emissor do cartão de crédito.';
                            }
                            responsePayload.asaasFailedReason = failReason;
                            responsePayload.asaasFailedBillingType = latestPastPayment.billingType || 'CREDIT_CARD';
                        }

                        // Mescla ou enriquece lista de pagamentos com dados ricos do Asaas (invoiceUrl, etc)
                        const paymentMap = new Map();
                        responsePayload.payments.forEach(p => paymentMap.set(p.id, p));

                        asaasData.data.forEach(asPmt => {
                            const existing = paymentMap.get(asPmt.id);
                            if (existing) {
                                existing.invoiceUrl = asPmt.invoiceUrl || existing.invoiceUrl;
                                existing.bankSlipUrl = asPmt.bankSlipUrl || existing.bankSlipUrl;
                                existing.creditCardNumber = asPmt.creditCard?.creditCardNumber || existing.creditCardNumber;
                                existing.creditCardBrand = asPmt.creditCard?.creditCardBrand || existing.creditCardBrand;
                                existing.description = asPmt.description || existing.description;
                                if (!existing.paymentDate && (asPmt.paymentDate || asPmt.clientPaymentDate)) {
                                    existing.paymentDate = asPmt.paymentDate || asPmt.clientPaymentDate;
                                }
                            } else {
                                responsePayload.payments.push({
                                    id: asPmt.id,
                                    subscriptionId: asPmt.subscription,
                                    psychologistId: psychologist.id,
                                    status: asPmt.status,
                                    value: asPmt.value,
                                    billingType: asPmt.billingType,
                                    dueDate: asPmt.dueDate,
                                    paymentDate: asPmt.paymentDate || asPmt.clientPaymentDate,
                                    invoiceUrl: asPmt.invoiceUrl,
                                    bankSlipUrl: asPmt.bankSlipUrl,
                                    creditCardNumber: asPmt.creditCard?.creditCardNumber,
                                    creditCardBrand: asPmt.creditCard?.creditCardBrand,
                                    description: asPmt.description
                                });
                            }
                        });

                        // Reordena decrescente por data de vencimento
                        responsePayload.payments.sort((a, b) => new Date(b.dueDate || 0) - new Date(a.dueDate || 0));
                    }
                }
            } catch (err) {
                console.error('Erro ao buscar dados do Asaas em getPsychologistFullDetails:', err);
            }
        }

        res.status(200).json(responsePayload);


    } catch (error) {
        console.error('Erro ao buscar detalhes completos do psicólogo:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

/**
 * Rota: POST /api/admin/psychologists/grant-trial-all
 * Descrição: Libera 7 dias de teste do Plano Essencial para todos os psicólogos pendentes/inativos.
 */
exports.grantTrialToAll = async (req, res) => {
    try {
        const trialEndDate = new Date();
        trialEndDate.setDate(trialEndDate.getDate() + 7);

        const [updatedRows, metadata] = await db.sequelize.query(`
            UPDATE "Psychologists" 
            SET status = 'active', 
                plano = 'Essencial', 
                "planExpiresAt" = :trialEndDate 
            WHERE status IN ('pending', 'inactive') 
            AND ("is_exempt" IS NULL OR "is_exempt" = false) 
            AND "subscriptionId" IS NULL
        `, { replacements: { trialEndDate } });

        console.log(`[Admin] 7 dias de teste liberados para os psicólogos.`);
        res.status(200).json({ message: `Sucesso! 7 dias liberados para os profissionais pendentes e inativos.` });
    } catch (error) {
        console.error('Erro ao conceder 7 dias para todos:', error);
        res.status(500).json({ error: 'Erro interno ao processar a liberação em massa.' });
    }
};

exports.getAllPsychologists = async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = parseInt(req.query.limit, 10) || 10;
        const offset = (page - 1) * limit;
        const { search, status, plano, isVip, notAnalyzed, utmChannel, startDate, endDate } = req.query;
        const whereClause = {};
        let isParanoid = true; 
        if (search) {
            whereClause[Op.or] = [
                { nome: { [Op.iLike]: `%${search}%` } },
                { email: { [Op.iLike]: `%${search}%` } },
                { crp: { [Op.iLike]: `%${search}%` } }
            ];
        }
        if (status) {
            if (status === 'deleted') {
                whereClause.deletedAt = { [Op.ne]: null };
                isParanoid = false; 
            } else if (status === 'active_paying') {
                whereClause.status = 'active';
                whereClause.is_exempt = { [Op.or]: [null, false] };
                if (!whereClause[Op.and]) whereClause[Op.and] = [];
                whereClause[Op.and].push({
                    [Op.or]: [{ subscriptionId: { [Op.ne]: null } }, { subscription_payments_count: { [Op.gt]: 0 } }]
                });
                whereClause.planExpiresAt = { [Op.gt]: new Date() };
            } else if (status === 'active_trial') {
                whereClause.status = 'active';
                whereClause.is_exempt = { [Op.or]: [null, false] };
                if (!whereClause[Op.and]) whereClause[Op.and] = [];
                whereClause[Op.and].push({
                    subscriptionId: null,
                    [Op.or]: [{ subscription_payments_count: null }, { subscription_payments_count: 0 }]
                });
                whereClause.planExpiresAt = { [Op.gt]: new Date() };
            } else if (status === 'utm_whatsapp') {
                whereClause.utm_source = 'whatsapp';
            } else if (status === 'utm_meta') {
                whereClause.utm_source = { [Op.in]: ['meta_ads', 'facebook', 'instagram'] };
            } else if (status === 'utm_instagram_bio') {
                whereClause.utm_source = 'instagram_bio';
            } else if (status === 'utm_google') {
                whereClause.utm_source = 'google';
            } else if (status === 'utm_outros') {
                whereClause.utm_source = {
                    [Op.or]: [
                        { [Op.is]: null },
                        { [Op.notIn]: ['whatsapp', 'meta_ads', 'facebook', 'instagram', 'google', 'instagram_bio'] }
                    ]
                };

            } else if (status === 'churn_month') {
                const now = new Date();
                const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
                whereClause.is_exempt = { [Op.or]: [null, false] };
                if (!whereClause[Op.and]) whereClause[Op.and] = [];
                // 1. Deve ter realizado ao menos 1 pagamento
                whereClause[Op.and].push({
                    [Op.or]: [
                        { subscription_payments_count: { [Op.gt]: 0 } },
                        { firstPaidAt: { [Op.ne]: null } },
                        db.Sequelize.literal(`EXISTS (SELECT 1 FROM "Payments" p WHERE p."psychologistId" = "Psychologist"."id" AND p.status IN ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'))`)
                    ]
                });
                // 2. Perfil EFETIVAMENTE inativado/expirado (NUNCA ativo dentro da validade)
                whereClause[Op.and].push({
                    [Op.or]: [
                        { status: 'inactive' },
                        { planExpiresAt: { [Op.lte]: now } }
                    ]
                });
                whereClause[Op.and].push({
                    [Op.not]: {
                        [Op.and]: [
                            { status: 'active' },
                            {
                                [Op.or]: [
                                    { planExpiresAt: { [Op.is]: null } },
                                    { planExpiresAt: { [Op.gt]: now } }
                                ]
                            }
                        ]
                    }
                });
                // 3. O término da assinatura/churn ocorreu no mês atual (já concretizado, nunca no futuro)
                whereClause[Op.and].push({
                    [Op.or]: [
                        { canceledAt: { [Op.between]: [startOfMonth, now] } },
                        { planExpiresAt: { [Op.between]: [startOfMonth, now] } },
                        db.Sequelize.literal(`EXISTS (
                            SELECT 1 FROM "Payments" p 
                            WHERE p."psychologistId" = "Psychologist"."id" 
                              AND p.status IN ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH')
                            GROUP BY p."psychologistId"
                            HAVING (MAX(p."paymentDate") + INTERVAL '30 days') >= '${startOfMonth.toISOString()}' 
                               AND (MAX(p."paymentDate") + INTERVAL '30 days') <= '${now.toISOString()}'
                        )`)
                    ]
                });
            } else if (status === 'pending_expiring_trial') {
                const now = new Date();
                const expirationUpperBound = getEndOfTomorrowSaoPaulo(now);
                whereClause.status = 'active';
                whereClause.subscriptionId = null;
                whereClause.is_exempt = { [Op.or]: [null, false] };
                if (!whereClause[Op.and]) whereClause[Op.and] = [];
                whereClause[Op.and].push({
                    [Op.or]: [{ subscription_payments_count: null }, { subscription_payments_count: 0 }]
                });
                whereClause.planExpiresAt = {
                    [Op.gt]: now,
                    [Op.lte]: expirationUpperBound
                };
                whereClause.admin_billing_sent_at = null;
                whereClause.deletedAt = null;
                whereClause.telefone = { [Op.ne]: null, [Op.not]: '' };
            } else if (status === 'pending_paid_churn') {
                const now = new Date();
                const fortyEightHoursAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000);
                whereClause.status = 'inactive';
                whereClause.deletedAt = null;
                whereClause.msg_paid_churn_sent_at = null;
                if (!whereClause[Op.and]) whereClause[Op.and] = [];
                whereClause[Op.and].push({
                    subscription_payments_count: { [Op.gt]: 0 }
                });
                whereClause.planExpiresAt = { [Op.lte]: now };
                whereClause.telefone = { [Op.ne]: null, [Op.not]: '' };
            } else if (status === 'pending_incomplete') {
                const now = new Date();
                const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
                whereClause.createdAt = { [Op.lte]: oneDayAgo };
                whereClause.status = 'pending';
                whereClause.msg_incomplete_profile_sent_at = null;
                whereClause.deletedAt = null;
                whereClause.telefone = { [Op.ne]: null, [Op.not]: '' };
            } else {
                whereClause.status = status;
            }
        }
        
        if (utmChannel) {
            if (utmChannel === 'utm_whatsapp') {
                whereClause.utm_source = 'whatsapp';
            } else if (utmChannel === 'utm_meta') {
                whereClause.utm_source = { [Op.in]: ['meta_ads', 'facebook', 'instagram'] };
            } else if (utmChannel === 'utm_instagram_bio') {
                whereClause.utm_source = 'instagram_bio';
            } else if (utmChannel === 'utm_google') {
                whereClause.utm_source = 'google';
            } else if (utmChannel === 'utm_outros') {
                whereClause.utm_source = {
                    [Op.or]: [
                        { [Op.is]: null },
                        { [Op.notIn]: ['whatsapp', 'meta_ads', 'facebook', 'instagram', 'google', 'instagram_bio'] }
                    ]
                };
            }
        }
        
        if (startDate && endDate && !search && status !== 'active_paying') {
            whereClause.createdAt = {
                [Op.between]: [new Date(startDate + 'T00:00:00.000Z'), new Date(endDate + 'T23:59:59.999Z')]
            };
        }
        
        if (plano) whereClause.plano = plano;
        if (isVip === 'true') whereClause.is_exempt = true;
        if (notAnalyzed === 'true') {
            whereClause.isProfileAnalyzed = { [Op.ne]: true };
            whereClause.status = { [Op.in]: ['active', 'pending'] }; // Foca nos reais
        }
        let dateFilterQuery = '';
        const replacements = {};
        if (startDate && endDate) {
            dateFilterQuery = ` AND "createdAt" BETWEEN :startDate AND :endDate `;
            replacements.startDate = new Date(startDate + 'T00:00:00.000Z');
            replacements.endDate = new Date(endDate + 'T23:59:59.999Z');
        }

        const kpisQuery = `
            SELECT 
                COUNT(*) as total,
                COUNT(*) FILTER (WHERE status = 'active' AND ("subscriptionId" IS NOT NULL OR "subscription_payments_count" > 0) AND (is_exempt IS NULL OR is_exempt = false) AND "planExpiresAt" > NOW()) as active_paying,
                COUNT(*) FILTER (WHERE status = 'active' AND (is_exempt IS NULL OR is_exempt = false) AND "subscriptionId" IS NULL AND ("subscription_payments_count" IS NULL OR "subscription_payments_count" = 0) AND "planExpiresAt" > NOW()) as active_trial,
                COUNT(*) FILTER (WHERE status = 'pending') as pending,
                COUNT(*) FILTER (WHERE status = 'inactive' OR ("status" = 'active' AND "planExpiresAt" < NOW())) as inactive,
                COUNT(*) FILTER (WHERE 
                    (is_exempt IS NULL OR is_exempt = false)
                    AND (
                        "subscription_payments_count" > 0 
                        OR "firstPaidAt" IS NOT NULL 
                        OR EXISTS (SELECT 1 FROM "Payments" p WHERE p."psychologistId" = "Psychologists"."id" AND p.status IN ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'))
                    )
                    AND (
                        status = 'inactive' 
                        OR ("planExpiresAt" IS NOT NULL AND "planExpiresAt" <= NOW())
                    )
                    AND NOT (status = 'active' AND ("planExpiresAt" IS NULL OR "planExpiresAt" > NOW()))
                    AND (
                        ("canceledAt" IS NOT NULL AND "canceledAt" >= DATE_TRUNC('month', NOW()) AND "canceledAt" <= NOW())
                        OR
                        ("planExpiresAt" IS NOT NULL AND "planExpiresAt" >= DATE_TRUNC('month', NOW()) AND "planExpiresAt" <= NOW())
                        OR
                        (
                            "planExpiresAt" IS NULL 
                            AND EXISTS (
                                SELECT 1 FROM "Payments" p 
                                WHERE p."psychologistId" = "Psychologists"."id" 
                                  AND p.status IN ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH')
                                GROUP BY p."psychologistId"
                                HAVING (MAX(p."paymentDate") + INTERVAL '30 days') >= DATE_TRUNC('month', NOW())
                                   AND (MAX(p."paymentDate") + INTERVAL '30 days') <= NOW()
                            )
                        )
                    )
                ) as churn_month,
                COUNT(*) FILTER (WHERE is_exempt = true) as vip,
                COUNT(*) FILTER (WHERE (status = 'active' OR status = 'pending') AND ("isProfileAnalyzed" IS NULL OR "isProfileAnalyzed" = false)) as fila_cs,
                COUNT(*) FILTER (WHERE utm_source = 'whatsapp') as utm_whatsapp,
                COUNT(*) FILTER (WHERE utm_source IN ('meta_ads', 'facebook', 'instagram') OR first_utm_source IN ('meta_ads', 'facebook', 'instagram')) as utm_meta,
                COUNT(*) FILTER (WHERE utm_source = 'instagram_bio') as utm_instagram_bio,
                COUNT(*) FILTER (WHERE utm_source = 'google') as utm_google,
                COUNT(*) FILTER (WHERE utm_source IS NULL OR utm_source NOT IN ('whatsapp', 'meta_ads', 'facebook', 'instagram', 'google', 'instagram_bio')) as utm_outros,
                
                COUNT(*) FILTER (WHERE (utm_source IN ('meta_ads', 'facebook', 'instagram') OR first_utm_source IN ('meta_ads', 'facebook', 'instagram')) AND status = 'active' AND ("subscriptionId" IS NOT NULL OR "subscription_payments_count" > 0) AND (is_exempt IS NULL OR is_exempt = false) AND "planExpiresAt" > NOW()) as meta_paying,
                COUNT(*) FILTER (WHERE (utm_source IN ('meta_ads', 'facebook', 'instagram') OR first_utm_source IN ('meta_ads', 'facebook', 'instagram')) AND status = 'active' AND (is_exempt IS NULL OR is_exempt = false) AND "subscriptionId" IS NULL AND ("subscription_payments_count" IS NULL OR "subscription_payments_count" = 0) AND "planExpiresAt" > NOW()) as meta_trial,
                COUNT(*) FILTER (WHERE utm_source = 'google' AND status = 'active' AND ("subscriptionId" IS NOT NULL OR "subscription_payments_count" > 0) AND (is_exempt IS NULL OR is_exempt = false) AND "planExpiresAt" > NOW()) as google_paying,
                COUNT(*) FILTER (WHERE utm_source = 'google' AND status = 'active' AND (is_exempt IS NULL OR is_exempt = false) AND "subscriptionId" IS NULL AND ("subscription_payments_count" IS NULL OR "subscription_payments_count" = 0) AND "planExpiresAt" > NOW()) as google_trial
            FROM "Psychologists"
            WHERE "deletedAt" IS NULL AND ("isAdmin" IS NULL OR "isAdmin" = false)
            ${dateFilterQuery}
        `;
        const campaignsQuery = `
            SELECT utm_campaign, utm_content, COUNT(*) as count
            FROM "Psychologists"
            WHERE "deletedAt" IS NULL 
              AND ("isAdmin" IS NULL OR "isAdmin" = false)
              AND utm_source IN ('meta_ads', 'facebook', 'instagram', 'meta')
              ${dateFilterQuery}
            GROUP BY utm_campaign, utm_content
            ORDER BY count DESC
        `;
        
        const b2cQuery = `
            SELECT 
                COUNT(*) as google_b2c_clicks,
                COUNT(*) FILTER (WHERE "contactReceived" = true AND "dealClosed" IN ('yes', 'started')) as google_b2c_fechados
            FROM "WhatsAppClickLogs"
            WHERE ("utmSource" ILIKE '%google%' OR "utmSource" ILIKE '%adwords%')
            ${dateFilterQuery}
        `;
        
        const globalPayingQuery = `
            SELECT
                COUNT(*) FILTER (
                    WHERE status = 'active'
                      AND ("subscriptionId" IS NOT NULL OR "subscription_payments_count" > 0)
                      AND (is_exempt IS NULL OR is_exempt = false)
                      AND "planExpiresAt" > NOW()
                ) as active_paying,
                COUNT(*) FILTER (
                    WHERE status = 'active'
                      AND ("subscriptionId" IS NOT NULL OR "subscription_payments_count" > 0)
                      AND (is_exempt IS NULL OR is_exempt = false)
                      AND "planExpiresAt" > NOW()
                      AND "firstPaidAt" >= (DATE_TRUNC('month', NOW() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')
                ) as new_paying_month,
                COUNT(*) FILTER (
                    WHERE status = 'active'
                      AND (is_exempt IS NULL OR is_exempt = false)
                      AND "subscriptionId" IS NULL
                      AND ("subscription_payments_count" IS NULL OR "subscription_payments_count" = 0)
                      AND "planExpiresAt" > NOW()
                      AND "createdAt" >= NOW() - INTERVAL '7 days'
                ) as new_trials_week,
                COUNT(*) FILTER (
                    WHERE status = 'pending'
                      AND "createdAt" <= NOW() - INTERVAL '3 days'
                ) as pending_over_3d,
                COUNT(*) FILTER (
                    WHERE (status = 'inactive' OR ("status" = 'active' AND "planExpiresAt" < NOW()))
                      AND (
                          ("canceledAt" IS NOT NULL AND "canceledAt" >= (DATE_TRUNC('month', NOW() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo') AND "canceledAt" <= NOW())
                          OR ("planExpiresAt" IS NOT NULL AND "planExpiresAt" >= '2000-01-01' AND "planExpiresAt" >= (DATE_TRUNC('month', NOW() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo') AND "planExpiresAt" <= NOW())
                          OR (
                              "canceledAt" IS NULL
                              AND ("planExpiresAt" IS NULL OR "planExpiresAt" < '2000-01-01')
                              AND (
                                  EXISTS (
                                      SELECT 1 FROM "Payments" p
                                      WHERE p."psychologistId" = "Psychologists"."id"
                                        AND p.status IN ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH')
                                      GROUP BY p."psychologistId"
                                      HAVING (MAX(p."paymentDate") + INTERVAL '30 days') >= (DATE_TRUNC('month', NOW() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')
                                         AND (MAX(p."paymentDate") + INTERVAL '30 days') <= NOW()
                                  )
                                  OR (
                                      NOT EXISTS (
                                          SELECT 1 FROM "Payments" p
                                          WHERE p."psychologistId" = "Psychologists"."id"
                                            AND p.status IN ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH')
                                      )
                                      AND "updatedAt" >= (DATE_TRUNC('month', NOW() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')
                                  )
                              )
                          )
                      )
                ) as new_inactive_month
            FROM "Psychologists"
            WHERE "deletedAt" IS NULL
              AND ("isAdmin" IS NULL OR "isAdmin" = false)
        `;

        const [kpiResults] = await db.sequelize.query(kpisQuery, { type: db.sequelize.QueryTypes.SELECT, replacements });
        const [globalPayingResult] = await db.sequelize.query(globalPayingQuery, { type: db.sequelize.QueryTypes.SELECT });
        const campaignsResult = await db.sequelize.query(campaignsQuery, { type: db.sequelize.QueryTypes.SELECT, replacements });
        const [b2cResult] = await db.sequelize.query(b2cQuery, { type: db.sequelize.QueryTypes.SELECT, replacements });

        const { count, rows } = await db.Psychologist.findAndCountAll({
            where: whereClause,
            limit,
            offset,
            attributes: { exclude: ['senha', 'resetPasswordToken', 'resetPasswordExpires'] },
            order: [['createdAt', 'DESC']],
            paranoid: isParanoid
        });
        const totalPages = Math.ceil(count / limit);
        
        const kpisObj = kpiResults || { total: 0, active: 0, pending: 0, inactive: 0, vip: 0, fila_cs: 0 };
        kpisObj.period_active_paying = kpisObj.active_paying || 0;
        if (globalPayingResult) {
            if (globalPayingResult.active_paying !== undefined) kpisObj.active_paying = globalPayingResult.active_paying;
            kpisObj.new_paying_month = parseInt(globalPayingResult.new_paying_month || 0, 10);
            kpisObj.new_trials_week = parseInt(globalPayingResult.new_trials_week || 0, 10);
            kpisObj.pending_over_3d = parseInt(globalPayingResult.pending_over_3d || 0, 10);
            kpisObj.new_inactive_month = parseInt(globalPayingResult.new_inactive_month || 0, 10);
        }
        kpisObj.meta_campaigns = campaignsResult || [];
        
        res.status(200).json({
            data: rows,
            totalPages,
            currentPage: page,
            totalCount: count,
            totalItems: count,
            kpis: kpisObj
        });
    } catch (error) {
        console.error('Erro ao buscar lista de psicólogos:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.getAllPatients = async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = parseInt(req.query.limit, 10) || 10;
        const offset = (page - 1) * limit;
        const { search, status, utmChannel, startDate, endDate } = req.query;
        const whereClause = {};
        let isParanoid = true; 

        if (search) {
            whereClause[Op.or] = [
                { nome: { [Op.iLike]: `%${search}%` } },
                { email: { [Op.iLike]: `%${search}%` } }
            ];
        }

        if (status) {
            if (status === 'deleted') {
                whereClause.deletedAt = { [Op.ne]: null };
                isParanoid = false; 
            } else if (status === 'utm_whatsapp') {
                whereClause.utm_source = 'whatsapp';
            } else if (status === 'utm_meta') {
                whereClause.utm_source = { [Op.in]: ['meta_ads', 'facebook', 'instagram'] };
            } else if (status === 'utm_instagram_bio') {
                whereClause.utm_source = 'instagram_bio';
            } else if (status === 'utm_google') {
                whereClause.utm_source = 'google';
            } else if (status === 'utm_outros') {
                whereClause.utm_source = {
                    [Op.or]: [
                        { [Op.is]: null },
                        { [Op.notIn]: ['whatsapp', 'meta_ads', 'facebook', 'instagram', 'google', 'instagram_bio'] }
                    ]
                };
            } else {
                whereClause.status = status;
            }
        }
        
        if (utmChannel) {
            if (utmChannel === 'utm_whatsapp') {
                whereClause.utm_source = 'whatsapp';
            } else if (utmChannel === 'utm_meta') {
                whereClause.utm_source = { [Op.in]: ['meta_ads', 'facebook', 'instagram'] };
            } else if (utmChannel === 'utm_instagram_bio') {
                whereClause.utm_source = 'instagram_bio';
            } else if (utmChannel === 'utm_google') {
                whereClause.utm_source = 'google';
            } else if (utmChannel === 'utm_outros') {
                whereClause.utm_source = {
                    [Op.or]: [
                        { [Op.is]: null },
                        { [Op.notIn]: ['whatsapp', 'meta_ads', 'facebook', 'instagram', 'google', 'instagram_bio'] }
                    ]
                };
            }
        }
        
        if (startDate && endDate && !search && status !== 'active_paying') {
            whereClause.createdAt = {
                [Op.between]: [new Date(startDate + 'T00:00:00.000Z'), new Date(endDate + 'T23:59:59.999Z')]
            };
        }
        let dateFilterQuery = '';
        const replacements = {};
        if (startDate && endDate) {
            dateFilterQuery = ` AND "createdAt" BETWEEN :startDate AND :endDate `;
            replacements.startDate = new Date(startDate + 'T00:00:00.000Z');
            replacements.endDate = new Date(endDate + 'T23:59:59.999Z');
        }

        const kpisQuery = `
            SELECT 
                COUNT(*) as total,
                COUNT(*) FILTER (WHERE status = 'active') as active,
                COUNT(*) FILTER (WHERE status = 'inactive') as inactive,
                COUNT(*) FILTER (WHERE utm_source = 'whatsapp') as utm_whatsapp,
                COUNT(*) FILTER (WHERE utm_source IN ('meta_ads', 'facebook', 'instagram') OR first_utm_source IN ('meta_ads', 'facebook', 'instagram')) as utm_meta,
                COUNT(*) FILTER (WHERE utm_source = 'instagram_bio') as utm_instagram_bio,
                COUNT(*) FILTER (WHERE utm_source = 'google') as utm_google,
                COUNT(*) FILTER (WHERE utm_source IS NULL OR utm_source NOT IN ('whatsapp', 'meta_ads', 'facebook', 'instagram', 'google', 'instagram_bio')) as utm_outros,
                COUNT(*) FILTER (WHERE "deletedAt" IS NOT NULL) as deleted
            FROM "Patients"
            WHERE ("deletedAt" IS NULL OR "deletedAt" IS NOT NULL)
            ${dateFilterQuery}
        `;
        const [kpiResults] = await db.sequelize.query(kpisQuery, { type: db.sequelize.QueryTypes.SELECT, replacements });

        const { count, rows } = await db.Patient.findAndCountAll({
            where: whereClause,
            limit,
            offset,
            attributes: { exclude: ['senha', 'resetPasswordToken', 'resetPasswordExpires'] },
            order: [['createdAt', 'DESC']],
            paranoid: isParanoid
        });

        const dataWithId = rows.map(p => {
            const patientJson = p.toJSON();
            patientJson.nome = `[ID: ${patientJson.id}] ${patientJson.nome}`;
            return patientJson;
        });

        res.status(200).json({ 
            data: dataWithId, 
            totalPages: Math.ceil(count / limit), 
            currentPage: page, 
            totalCount: count,
            kpis: kpiResults || { total: 0, active: 0, inactive: 0, utm_whatsapp: 0, utm_meta: 0, utm_instagram_bio: 0, utm_google: 0, utm_outros: 0, deleted: 0 }
        });
    } catch (error) {
        console.error('Erro ao buscar lista de pacientes:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.updatePsychologistStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        if (!status || !['active', 'inactive', 'pending', 'vencido'].includes(status)) {
            return res.status(400).json({ error: 'Status inválido.' });
        }
        const psychologist = await db.Psychologist.findByPk(id);
        if (!psychologist) {
            return res.status(404).json({ error: 'Psicólogo não encontrado.' });
        }
        
        const previousStatus = psychologist.status;
        
        // Intercepta 'vencido' legado do cache do navegador e força para 'inactive'
        let finalStatus = status === 'vencido' ? 'inactive' : status;
        const updatePayload = { status: finalStatus };
        
        if (finalStatus === 'inactive') {
            updatePayload.planExpiresAt = new Date(Date.now() - 24 * 60 * 60 * 1000); // Expira a validade
            updatePayload.cancelAtPeriodEnd = true;
            if (!psychologist.canceledAt) {
                updatePayload.canceledAt = new Date();
            }
            if (psychologist.subscriptionId) {
                PaymentStateService.cancelAndPurgeSubscription(psychologist.subscriptionId, {
                    psychologistId: psychologist.id
                }).catch(err => console.error('Erro ao purgar assinatura do psicólogo inativado:', err));
            }
        }
        
        await psychologist.update(updatePayload);

        // Evento GA4 Server-Side para conversão B2B real
        if (status === 'active' && previousStatus === 'pending') {
            const userProps = {
                utm_source: psychologist.utm_source,
                utm_medium: psychologist.utm_medium,
                utm_campaign: psychologist.utm_campaign,
                utm_content: psychologist.utm_content
            };
            
            // Dispara assíncrono para não travar a request
            MeasurementProtocolService.sendEvent(
                psychologist.email, 
                'psychologist_approved', 
                { psychologist_id: id },
                userProps
            ).catch(err => console.error("Erro MP Event:", err));
        }

        res.status(200).json(psychologist);
    } catch (error) {
        console.error('Erro ao atualizar status do psicólogo:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.extendTrialPeriod = async (req, res) => {
    try {
        const { id } = req.params;
        const { days } = req.body;
        
        if (!days || isNaN(days)) {
            return res.status(400).json({ error: 'Número de dias inválido.' });
        }

        const psychologist = await db.Psychologist.findByPk(id);
        if (!psychologist) {
            return res.status(404).json({ error: 'Psicólogo não encontrado.' });
        }

        // Add `days` to `planExpiresAt`. If `planExpiresAt` is null or in the past, start from today.
        const now = new Date();
        let baseDate = psychologist.planExpiresAt ? new Date(psychologist.planExpiresAt) : now;
        
        if (baseDate < now) {
            baseDate = now;
        }

        baseDate.setDate(baseDate.getDate() + parseInt(days));

        const payload = { planExpiresAt: baseDate, status: 'active' };
        if (!psychologist.profileActivatedAt) payload.profileActivatedAt = new Date();
        await psychologist.update(payload);

        res.json({ success: true, newExpirationDate: baseDate });
    } catch (error) {
        console.error('Erro ao estender período grátis:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.updatePatientStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        if (!status || !['active', 'inactive'].includes(status)) {
            return res.status(400).json({ error: 'Status inválido.' });
        }
        const patient = await db.Patient.findByPk(id);
        if (!patient) return res.status(404).json({ error: 'Paciente não encontrado.' });
        
        await patient.update({ status });
        res.status(200).json({ message: 'Status atualizado com sucesso.' });
    } catch (error) {
        console.error('Erro ao atualizar status do paciente:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.deletePsychologist = async (req, res) => {
    try {
        const { id } = req.params;
        const psychologist = await db.Psychologist.findByPk(id);
        if (!psychologist) return res.status(404).json({ error: 'Psicólogo não encontrado.' });
        
        if (psychologist.subscriptionId) {
            PaymentStateService.cancelAndPurgeSubscription(psychologist.subscriptionId, {
                psychologistId: psychologist.id
            }).catch(err => console.error('Erro ao purgar assinatura do psicólogo excluído:', err));
        }

        // Libera campos únicos (CRP, CPF, e-mail e slug) para não travar novos cadastros com os mesmos documentos
        await psychologist.update({
            crp: null,
            cpf: null,
            email: `${psychologist.email}__deleted__${psychologist.id}`,
            slug: `${psychologist.slug || 'slug'}__deleted__${psychologist.id}`
        });

        await psychologist.destroy();
        res.status(200).json({ message: 'Psicólogo excluído com sucesso e identificadores liberados.' });
    } catch (error) {
        console.error('Erro ao excluir psicólogo:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.forceDeletePsychologist = async (req, res) => {
    try {
        const { id } = req.params;
        const psychologist = await db.Psychologist.findByPk(id, { paranoid: false });
        if (!psychologist) return res.status(404).json({ error: 'Psicólogo não encontrado.' });

        if (psychologist.subscriptionId) {
            PaymentStateService.cancelAndPurgeSubscription(psychologist.subscriptionId, {
                psychologistId: psychologist.id
            }).catch(err => console.error('Erro ao purgar assinatura do psicólogo excluído:', err));
        }

        await psychologist.destroy({ force: true });
        res.status(200).json({ message: 'Psicólogo excluído permanentemente com sucesso. O e-mail agora está liberado.' });
    } catch (error) {
        console.error('Erro ao excluir psicólogo permanentemente:', error);
        res.status(500).json({ error: 'Erro interno no servidor ao realizar a exclusão permanente.' });
    }
};

exports.deletePatient = async (req, res) => {
    try {
        const { id } = req.params;
        const patient = await db.Patient.findByPk(id);
        if (!patient) return res.status(404).json({ error: 'Paciente não encontrado.' });
        await patient.destroy();
        res.status(200).json({ message: 'Paciente excluído com sucesso.' });
    } catch (error) {
        console.error('Erro ao excluir paciente:', error);
        res.status(500).json({ error: 'Erro interno no servidor ao excluir o paciente.' });
    }
};

exports.forceDeletePatient = async (req, res) => {
    try {
        const { id } = req.params;
        const patient = await db.Patient.findByPk(id, { paranoid: false });
        if (!patient) return res.status(404).json({ error: 'Paciente não encontrado.' });
        await patient.destroy({ force: true });
        res.status(200).json({ message: 'Paciente excluído permanentemente com sucesso. O e-mail agora está liberado.' });
    } catch (error) {
        console.error('Erro ao excluir paciente permanentemente:', error);
        res.status(500).json({ error: 'Erro interno no servidor ao realizar a exclusão permanente.' });
    }
};

exports.restorePatient = async (req, res) => {
    try {
        const { id } = req.params;
        const patient = await db.Patient.findByPk(id, { paranoid: false });

        if (!patient) return res.status(404).json({ error: 'Paciente não encontrado na lixeira.' });
        if (!patient.deletedAt) return res.status(400).json({ error: 'Este paciente não está na lixeira.' });

        await patient.restore();
        res.status(200).json({ message: 'Paciente restaurado com sucesso.' });
    } catch (error) {
        console.error('Erro ao restaurar paciente:', error);
        res.status(500).json({ error: 'Erro interno no servidor ao restaurar paciente.' });
    }
};

/**
 * Rota: GET /api/admin/pending-actions
 * Descrição: Busca psicólogos que precisam de contato manual (Follow-up)
 */
exports.getPendingActions = async (req, res) => {
    try {
        const now = new Date();
        const sixHoursAgo = new Date(now.getTime() - 6 * 60 * 60 * 1000);
        const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const fortyEightHoursAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000);
        const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
        const startOfToday = new Date(now);
        startOfToday.setHours(0, 0, 0, 0);

        const pendingList = [];

        // 1. Análise (Cadastrado > 6h E status = active E msg_analysis_sent_at NULA)
        const analysisCandidates = await db.Psychologist.findAll({
            where: {
                createdAt: { [Op.lte]: sixHoursAgo },
                status: 'active',
                subscriptionId: null,
                msg_analysis_sent_at: null,
                deletedAt: null,
                telefone: { [Op.ne]: null, [Op.not]: '' },
                [Op.or]: [
                    { is_exempt: true },
                    { planExpiresAt: { [Op.gt]: now } }
                ]
            },
            attributes: ['id', 'nome', 'telefone', 'createdAt', 'fotoUrl', 'bio']
        });
        analysisCandidates.forEach(p => pendingList.push({ ...p.toJSON(), actionType: 'analysis', reason: 'Perfil preenchido há mais de 6h' }));

        // 2. Perfil Incompleto (Cadastrado > 24h E status = pending E msg_incomplete_profile_sent_at NULA)
        const incompleteCandidates = await db.Psychologist.findAll({
            where: {
                createdAt: { [Op.lte]: oneDayAgo },
                status: 'pending',
                msg_incomplete_profile_sent_at: null,
                deletedAt: null,
                telefone: { [Op.ne]: null, [Op.not]: '' }
            },
            attributes: ['id', 'nome', 'telefone', 'createdAt']
        });
        incompleteCandidates.forEach(p => pendingList.push({ ...p.toJSON(), actionType: 'incomplete', reason: 'Perfil incompleto há mais de 24h' }));

        // 3. Falha de Conversão (somente quando o psicólogo recebeu a mensagem do paciente e não fechou 2 contatos seguidos)
        if (db.WhatsAppClickLog) {
            const EXCLUDED_NON_CONVERSATION_STATUSES = ['colleague_inquiry', 'no_contact', 'wpp_issue', 'unknown'];
            const CLOSED_OR_ACTIVE_STATUSES = ['yes', 'started', 'talking'];

            const allAnsweredClicks = await db.WhatsAppClickLog.findAll({
                where: {
                    feedbackGiven: true,
                    contactReceived: true
                },
                order: [['psychologistId', 'ASC'], ['createdAt', 'DESC']],
                attributes: ['psychologistId', 'contactReceived', 'dealClosed', 'createdAt']
            });

            const groupedByPsi = {};
            allAnsweredClicks.forEach(c => {
                if (c.contactReceived !== true) return;
                if (EXCLUDED_NON_CONVERSATION_STATUSES.includes(c.dealClosed)) return;
                if (!groupedByPsi[c.psychologistId]) groupedByPsi[c.psychologistId] = [];
                groupedByPsi[c.psychologistId].push(c);
            });

            const conversionFailureIds = [];
            const failureDataMap = {};

            const isReceivedAndNotClosed = (log) =>
                Boolean(log) &&
                log.contactReceived === true &&
                Boolean(log.dealClosed) &&
                !CLOSED_OR_ACTIVE_STATUSES.includes(log.dealClosed) &&
                !EXCLUDED_NON_CONVERSATION_STATUSES.includes(log.dealClosed);

            Object.keys(groupedByPsi).forEach(psiId => {
                const logs = groupedByPsi[psiId];
                if (logs.length >= 2) {
                    const first = logs[0];
                    const second = logs[1];
                    if (isReceivedAndNotClosed(first) && isReceivedAndNotClosed(second)) {
                        conversionFailureIds.push(psiId);
                        failureDataMap[psiId] = {
                            latestFailureDate: first.createdAt,
                            consecutiveCount: 2
                        };
                    }
                }
            });

            if (conversionFailureIds.length > 0) {
                const cfCandidates = await db.Psychologist.findAll({
                    where: {
                        id: { [Op.in]: conversionFailureIds },
                        deletedAt: null,
                        msg_conversion_failure_sent_at: null,
                        telefone: { [Op.ne]: null, [Op.not]: '' },
                        status: 'active',
                        [Op.or]: [
                            { is_exempt: true },
                            { planExpiresAt: { [Op.gt]: now } }
                        ]
                    },
                    attributes: ['id', 'nome', 'telefone', 'aiOptimizationHistory', 'msg_conversion_failure_sent_at']
                });
                
                cfCandidates.forEach(p => {
                    const hasSentConversionFailure = Boolean(p.msg_conversion_failure_sent_at) || (
                        Array.isArray(p.aiOptimizationHistory) &&
                        p.aiOptimizationHistory.some(h => h && h.action === 'conversion_failure')
                    );

                    if (!hasSentConversionFailure) {
                        const pObj = p.toJSON();
                        delete pObj.aiOptimizationHistory;
                        pendingList.push({ 
                            ...pObj, 
                            actionType: 'conversion_failure', 
                            reason: 'Recebeu 2 contatos seguidos no WhatsApp e não fechou',
                            metrics: { hasBeenSentBefore: false, totalPreviousSent: 0 }
                        });
                    }
                });
            }
        }


        // 4. Feedback / Cobrança (Clique WhatsApp > 48h E adminWppReminderSentAt NULA E feedbackGiven = false)
        if (db.WhatsAppClickLog) {
            const clicks = await db.WhatsAppClickLog.findAll({
                where: {
                    createdAt: { [Op.lte]: fortyEightHoursAgo },
                    feedbackGiven: { [Op.not]: true },
                    adminWppReminderSentAt: null
                },
                order: [['psychologistId', 'ASC'], ['createdAt', 'DESC']]
            });

            // Filtra o clique mais recente por psicólogo
            const uniqueClicks = [];
            const seenPsyIds = new Set();
            for (const c of clicks) {
                if (!seenPsyIds.has(c.psychologistId)) {
                    seenPsyIds.add(c.psychologistId);
                    uniqueClicks.push(c);
                }
            }

            const clickedIds = uniqueClicks.map(c => c.psychologistId);

            if (clickedIds.length > 0) {
                const billingCandidates = await db.Psychologist.findAll({
                    where: {
                        id: { [Op.in]: clickedIds },
                        deletedAt: null,
                        telefone: { [Op.ne]: null, [Op.not]: '' },
                        status: 'active',
                        [Op.or]: [
                            { is_exempt: true },
                            { planExpiresAt: { [Op.gt]: now } }
                        ]
                    },
                    attributes: ['id', 'nome', 'telefone']
                });
                
                // Buscar todos os feedbacks pendentes para os candidatos, para saber o número total pendente
                const allPendingClicks = await db.WhatsAppClickLog.findAll({
                    where: {
                        psychologistId: { [Op.in]: clickedIds },
                        feedbackGiven: false
                    },
                    attributes: ['psychologistId', 'guestName', 'id']
                });

                // Buscar se o psicólogo já recebeu cobrança alguma vez (para saber se é 1ª vez ou recorrente)
                const remindedClicks = await db.WhatsAppClickLog.findAll({
                    where: {
                        psychologistId: { [Op.in]: clickedIds },
                        adminWppReminderSentAt: { [Op.ne]: null }
                    },
                    attributes: ['psychologistId']
                });
                const remindedPsyIds = new Set(remindedClicks.map(c => c.psychologistId));

                billingCandidates.forEach(p => {
                    const clickData = uniqueClicks.find(r => String(r.psychologistId) === String(p.id));
                    const psiPendingClicks = allPendingClicks.filter(c => String(c.psychologistId) === String(p.id));
                    const pendingCount = psiPendingClicks.length;
                    
                    const pName = clickData ? (clickData.guestName || 'um paciente') : 'um paciente';
                    const token = clickData ? clickData.feedbackToken : '';
                    const isFirstFeedbackRequest = !remindedPsyIds.has(p.id);

                    pendingList.push({ 
                        ...p.toJSON(), 
                        actionType: 'billing_feedback', 
                        reason: 'Recebeu clique há mais de 48h',
                        patientName: pName,
                        feedbackToken: token,
                        metrics: { pendingCount, isFirstFeedbackRequest }
                    });
                });
            }
        }

        // 5. Expirando Trial (Ativos em Trial, expirando hoje ou amanhã no fuso America/Sao_Paulo — exatamente 1 dia antes)
        const expirationUpperBound = getEndOfTomorrowSaoPaulo(now);
        
        const expiringCandidates = await db.Psychologist.findAll({
            where: {
                status: 'active',
                subscriptionId: null,
                is_exempt: { [Op.or]: [null, false] },
                [Op.or]: [{ subscription_payments_count: null }, { subscription_payments_count: 0 }],
                planExpiresAt: {
                    [Op.gt]: now, // Garante que o perfil AINDA está ativo
                    [Op.lte]: expirationUpperBound
                },
                admin_billing_sent_at: null,
                deletedAt: null,
                telefone: { [Op.ne]: null, [Op.not]: '' }
            },
            attributes: ['id', 'nome', 'telefone', 'planExpiresAt', 'plano', 'profile_appearances', 'whatsapp_clicks', 'createdAt']
        });

        if (expiringCandidates.length > 0) {
            const expIds = expiringCandidates.map(c => c.id);
            const wppLogsExp = await db.WhatsAppClickLog.findAll({
                where: { psychologistId: { [Op.in]: expIds } },
                attributes: ['psychologistId', 'dealClosed']
            });
            
            const matchEventsExpCount = await db.sequelize.query(`
                SELECT "psychologistId", COUNT(*) as count 
                FROM "MatchEvents" 
                WHERE "psychologistId" IN (:expIds) 
                GROUP BY "psychologistId"
            `, { replacements: { expIds }, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`
                SELECT "PsychologistId" as "psychologistId", COUNT(*) as count 
                FROM "MatchEvents" 
                WHERE "PsychologistId" IN (:expIds) 
                GROUP BY "PsychologistId"
            `, { replacements: { expIds }, type: db.sequelize.QueryTypes.SELECT })).catch(() => []);
            
            const profileViewsExpCount = await db.sequelize.query(`
                SELECT "psychologistId", COUNT(*) as count 
                FROM "ProfileAppearanceLogs" 
                WHERE "psychologistId" IN (:expIds) 
                GROUP BY "psychologistId"
            `, { replacements: { expIds }, type: db.sequelize.QueryTypes.SELECT }).catch(() => db.sequelize.query(`
                SELECT "PsychologistId" as "psychologistId", COUNT(*) as count 
                FROM "ProfileAppearanceLogs" 
                WHERE "PsychologistId" IN (:expIds) 
                GROUP BY "PsychologistId"
            `, { replacements: { expIds }, type: db.sequelize.QueryTypes.SELECT })).catch(() => []);

            expiringCandidates.forEach(p => {
                const logs = wppLogsExp.filter(l => l.psychologistId === p.id);
                const closedDeals = logs.filter(l => l.dealClosed === 'yes' || l.dealClosed === 'talking');
                const dealClosed = closedDeals.length > 0;
                const closedDealsCount = closedDeals.length;
                
                const matchEv = matchEventsExpCount.find(m => m.psychologistId == p.id);
                const profView = profileViewsExpCount.find(m => m.psychologistId == p.id);
                
                let appearances = p.profile_appearances || 0;
                let views = 0;
                if (matchEv) appearances += parseInt(matchEv.count, 10);
                if (profView) views = parseInt(profView.count, 10);
                const clicks = (p.whatsapp_clicks || 0) + logs.length;
                
                const { isToday, diffHours, reasonTiming } = getTrialExpiryTiming(p.planExpiresAt, now);

                pendingList.push({
                    ...p.toJSON(),
                    actionType: 'expiring_trial',
                    reason: reasonTiming,
                    metrics: {
                        appearances,
                        views,
                        clicks,
                        dealClosed,
                        closedDealsCount,
                        isToday,
                        diffHours
                    }
                });
            });
        }

        // 6. Consultor IA (Apenas Assinaturas Pagantes Ativas — Trial já recebe a primeira sugestão)
        try {
            const perfController = require('./adminPerformanceController');
            if (perfController && perfController.getLowPerformanceData) {
                const perfData = await perfController.getLowPerformanceData();
                if (perfData && perfData.psychologists) {
                    perfData.psychologists.forEach(p => {
                        if (!p.telefone || String(p.telefone).trim() === '') return;
                        if (p.status !== 'active' || p.is_exempt || p.plano === 'Comunidade') return;
                        if (!p.subscriptionId && !(Number(p.subscription_payments_count || 0) > 0)) return;
                        const pExpiresAt = p.planExpiresAt ? new Date(p.planExpiresAt) : null;
                        if (!pExpiresAt || pExpiresAt <= now) return;

                        pendingList.push({
                            ...p,
                            actionType: 'low_performance',
                            reason: p.reason || 'Baixa performance de matches ou cliques na página pública',
                            bottleneckType: p.bottleneckType || null,
                            bottleneckLabel: p.bottleneckLabel || null,
                            possibleCause: p.possibleCause || null,
                            suggestedActions: Array.isArray(p.suggestedActions) ? p.suggestedActions : [],
                            metrics: {
                                ...(p.metrics || {}),
                                performanceSegment: 'paid',
                                matches_14d: p.matches_14d ?? 0,
                                views_14d: p.views_14d ?? 0,
                                clicks_14d: p.clicks_14d ?? 0,
                                low_performance_reason: p.low_performance_reason || null,
                                bottleneckType: p.bottleneckType || null,
                                bottleneckLabel: p.bottleneckLabel || null,
                                possibleCause: p.possibleCause || null
                            }
                        });
                    });
                }
            }
        } catch(e) {
            console.error('Erro ao buscar Consultor IA em getPendingActions:', e);
        }

        // 7. Negociação prolongada (dealClosed === 'talking' > 7 dias, adminWppReminderCount < 2)
        if (db.WhatsAppClickLog) {
            const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            const negotiationLogs = await db.WhatsAppClickLog.findAll({
                where: {
                    dealClosed: 'talking',
                    updatedAt: { [Op.lte]: sevenDaysAgo },
                    [Op.or]: [
                        { adminWppReminderCount: { [Op.lt]: 2 } },
                        { adminWppReminderCount: null }
                    ]
                },
                order: [['psychologistId', 'ASC'], ['updatedAt', 'ASC']]
            });

            const groupedNegotiations = {};
            negotiationLogs.forEach(log => {
                if (!groupedNegotiations[log.psychologistId]) {
                    groupedNegotiations[log.psychologistId] = [];
                }
                groupedNegotiations[log.psychologistId].push(log);
            });

            const negotiationPsiIds = Object.keys(groupedNegotiations);
            if (negotiationPsiIds.length > 0) {
                const negCandidates = await db.Psychologist.findAll({
                    where: {
                        id: { [Op.in]: negotiationPsiIds },
                        deletedAt: null,
                        telefone: { [Op.ne]: null, [Op.not]: '' },
                        status: 'active',
                        [Op.or]: [
                            { is_exempt: true },
                            { planExpiresAt: { [Op.gt]: now } }
                        ]
                    },
                    attributes: ['id', 'nome', 'telefone']
                });

                negCandidates.forEach(p => {
                    const logs = groupedNegotiations[p.id];
                    const pendingCount = logs.length;
                    let pName = 'um paciente';
                    if (pendingCount > 1) {
                        pName = 'Alguns pacientes';
                    } else if (logs[0].guestName && logs[0].guestName !== 'Visitante' && logs[0].guestName.trim() !== '') {
                        pName = logs[0].guestName;
                    }
                    
                    const token = logs[0].feedbackToken || '';
                    const dataNeg = logs[0].updatedAt.toLocaleDateString('pt-BR');

                    pendingList.push({ 
                        ...p.toJSON(), 
                        actionType: 'negotiation', 
                        reason: `Em negociação > 7 dias (${pendingCount} leads)`,
                        patientName: pName,
                        feedbackToken: token,
                        metrics: { pendingCount, dataNeg }
                    });
                });
            }
        }

        // 8. Recall de Pagantes / Churn Pago (Falhas no Asaas, cartão recusado, PIX expirado ou cancelamento recente)
        // REGRA: Deve aparecer apenas UMA vez por encerramento (msg_paid_churn_sent_at IS NULL).
        // Só volta a ficar elegível se o profissional assinar/pagar novamente (o webhook de pagamento limpa msg_paid_churn_sent_at) e deixar de assinar depois.
        const thirtyDaysAgoForPaidChurn = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

        const paidChurnCandidates = await db.Psychologist.findAll({
            where: {
                deletedAt: null,
                msg_paid_churn_sent_at: null,
                telefone: { [Op.ne]: null, [Op.not]: '' },
                is_exempt: { [Op.or]: [null, false] },
                [Op.or]: [
                    { subscription_payments_count: { [Op.gt]: 0 } },
                    { firstPaidAt: { [Op.ne]: null } },
                    db.Sequelize.literal(`EXISTS (SELECT 1 FROM "Payments" p WHERE p."psychologistId" = "Psychologist"."id" AND p.status IN ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'))`)
                ],
                [Op.and]: [
                    {
                        [Op.or]: [
                            { status: 'inactive' },
                            { planExpiresAt: { [Op.lte]: now } }
                        ]
                    },
                    {
                        [Op.or]: [
                            { canceledAt: { [Op.gte]: thirtyDaysAgoForPaidChurn } },
                            { planExpiresAt: { [Op.between]: [thirtyDaysAgoForPaidChurn, now] } },
                            db.Sequelize.literal(`EXISTS (
                                SELECT 1 FROM "Payments" p 
                                WHERE p."psychologistId" = "Psychologist"."id" 
                                  AND p.status IN ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH')
                                GROUP BY p."psychologistId"
                                HAVING (MAX(p."paymentDate") + INTERVAL '30 days') >= '${thirtyDaysAgoForPaidChurn.toISOString()}'
                                   AND (MAX(p."paymentDate") + INTERVAL '30 days') <= '${now.toISOString()}'
                            )`)
                        ]
                    }
                ]
            },
            attributes: ['id', 'nome', 'telefone', 'email', 'plano', 'status', 'planExpiresAt', 'canceledAt', 'cancelAtPeriodEnd', 'subscriptionId', 'firstPaidAt', 'subscription_payments_count', 'valor_sessao_numero', 'abordagens_tecnicas', 'whatsapp_clicks', 'profile_appearances', 'createdAt', 'msg_paid_churn_sent_at']
        });

        if (paidChurnCandidates.length > 0) {
            const paidChurnIds = paidChurnCandidates.map(c => c.id);

            const lastPayments = await db.Payment.findAll({
                where: { psychologistId: { [Op.in]: paidChurnIds } },
                order: [['dueDate', 'DESC']]
            }).catch(() => []);

            const paymentByPsi = {};
            lastPayments.forEach(p => {
                if (!paymentByPsi[p.psychologistId]) {
                    paymentByPsi[p.psychologistId] = p;
                }
            });

            const wppLogsPaidChurn = db.WhatsAppClickLog ? await db.WhatsAppClickLog.findAll({
                where: { psychologistId: { [Op.in]: paidChurnIds } },
                attributes: ['psychologistId', 'dealClosed', 'createdAt']
            }).catch(() => []) : [];

            paidChurnCandidates.forEach(p => {
                const lastPay = paymentByPsi[p.id];
                const logs = wppLogsPaidChurn.filter(l => l.psychologistId === p.id);
                const totalContacts = Math.max(logs.length, p.whatsapp_clicks || 0);

                // REQUISITO: Só disponibilizar recall para psicólogos com ao menos 2 contatos de pacientes
                if (totalContacts < 2) {
                    return;
                }

                const closedDeals = logs.filter(l => l.dealClosed === 'yes');
                const dealClosedCount = closedDeals.length;

                let churnSubType = 'expired_cycle';
                let reasonText = 'Ciclo da assinatura finalizado';
                let lastDueDateStr = '';

                // Se o psicólogo solicitou cancelamento ou teve estorno/fatura cancelada, é cancelamento voluntário e NUNCA falha de cartão/PIX
                if (p.cancelAtPeriodEnd || p.canceledAt || (lastPay && (lastPay.status === 'REFUNDED' || lastPay.status === 'CANCELED'))) {
                    churnSubType = 'voluntary_refund';
                    reasonText = 'Cancelamento voluntário / Encerramento solicitado';
                } else if (lastPay) {
                    if (lastPay.dueDate) {
                        lastDueDateStr = new Date(lastPay.dueDate).toLocaleDateString('pt-BR');
                    }
                    if (lastPay.status === 'OVERDUE' && lastPay.billingType === 'CREDIT_CARD') {
                        churnSubType = 'card_declined';
                        reasonText = `Cartão de crédito recusado (${lastDueDateStr || 'recente'})`;
                    } else if (lastPay.status === 'OVERDUE' && lastPay.billingType === 'PIX') {
                        churnSubType = 'pix_expired';
                        reasonText = `PIX de renovação expirou sem pagamento (${lastDueDateStr || 'recente'})`;
                    } else {
                        churnSubType = 'expired_cycle';
                        reasonText = `Ciclo da assinatura encerrou em ${lastDueDateStr || 'recente'}`;
                    }
                }

                pendingList.push({
                    ...p.toJSON(),
                    actionType: 'paid_churn',
                    churnType: churnSubType,
                    reason: reasonText,
                    metrics: {
                        churnType: churnSubType,
                        lastBillingType: lastPay ? lastPay.billingType : 'CREDIT_CARD',
                        lastDueDate: lastDueDateStr,
                        lastValue: lastPay ? lastPay.value : '99.00',
                        clicks: totalContacts,
                        dealClosedCount,
                        sessionPrice: p.valor_sessao_numero || '150,00',
                        approach: (p.abordagens_tecnicas && p.abordagens_tecnicas[0]) || 'Psicologia Clínica'
                    }
                });
            });
        }

        // MOCK PARA TESTE LOCAL
        if (req.hostname === 'localhost' || req.hostname === '127.0.0.1') {

            pendingList.push({
                id: 99999,
                nome: 'MOCK EXPIRANDO - Dr. Local',
                telefone: '5511999999999',
                status: 'active',
                plano: 'premium_mensal',
                planExpiresAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
                actionType: 'expiring_trial',
                reason: 'MOCK: Trial expira em 2 dias (Apenas Local)',
                metrics: { appearances: 180, views: 10, clicks: 3, dealClosedCount: 0, daysLeft: 2 }
            });

            pendingList.push({
                id: 99999,
                nome: 'MOCK BAIXA PERFORMANCE - Dr. Local',
                telefone: '5511999999999',
                status: 'active',
                plano: 'premium_mensal',
                planExpiresAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString(),
                actionType: 'low_performance',
                reason: 'MOCK: Gargalo de Conversão (Apenas Local)',
                matches_30d: 150,
                views_30d: 20,
                clicks_30d: 0,
                ctr: 0
            });
        }
        // 8. Follow-ups agendados via Yelo Copilot (vencidos ate o momento, sem interferir nos legados)
        try {
            const copilotFollowUps = await CopilotFollowUpService.getDuePendingActions(now);
            if (Array.isArray(copilotFollowUps) && copilotFollowUps.length > 0) {
                pendingList.push(...copilotFollowUps);
            }
        } catch (copilotFuErr) {
            console.error('Erro ao buscar follow-ups do Copilot em getPendingActions:', copilotFuErr.message);
        }

        // Ordena da mais antiga para a mais recente (Data de Inscrição / createdAt)
        pendingList.sort((a, b) => {
            const dateA = new Date(a.createdAt || 0).getTime();
            const dateB = new Date(b.createdAt || 0).getTime();
            return dateA - dateB;
        });

        res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.status(200).json(pendingList);
    } catch (error) {
        console.error('Erro em getPendingActions:', error);
        res.status(500).json({ error: 'Erro no servidor' });
    }
};

/**
 * Rota: PATCH /api/admin/psychologists/:id/action-sent
 * Descrição: Marca que uma ação de follow-up foi realizada
 */
exports.markActionSent = async (req, res) => {
    try {
        const { id } = req.params;
        const { actionType, followUpId, dismissed } = req.body;

        const psychologist = await db.Psychologist.findByPk(id);
        if (!psychologist) {
            return res.status(404).json({ error: 'Psicólogo não encontrado.' });
        }

        const now = new Date();
        const updateData = {};
        let copilotFollowUpResult = null;
        
        if (actionType === 'analysis') {
            updateData.msg_analysis_sent_at = now;
        } else if (actionType === 'incomplete') {
            updateData.msg_incomplete_profile_sent_at = now;
        } else if (actionType === 'churn') {
            updateData.msg_churn_followup_sent_at = now;
        } else if (actionType === 'paid_churn') {
            updateData.msg_paid_churn_sent_at = now;
        } else if (actionType === 'billing_feedback') {
            if (db.WhatsAppClickLog) {
                await db.WhatsAppClickLog.update(
                    { adminWppReminderSentAt: now, adminWppReminderCount: 1 }, 
                    { where: { psychologistId: id, feedbackGiven: { [Op.not]: true }, adminWppReminderSentAt: null } }
                );
            }
        } else if (actionType === 'expiring_trial') {
            updateData.admin_billing_sent_at = now;
        } else if (actionType === 'conversion_failure') {
            updateData.msg_conversion_failure_sent_at = now;
        } else if (actionType === 'low_performance') {
            const isPaidOrExempt = req.body.performanceSegment
                ? req.body.performanceSegment === 'paid'
                : Boolean(
                    psychologist.is_exempt ||
                    psychologist.subscriptionId ||
                    (psychologist.subscription_payments_count || 0) > 0
                );
            if (isPaidOrExempt) {
                updateData.msg_low_performance_paid_sent_at = now;
            } else {
                updateData.msg_low_performance_trial_sent_at = now;
            }
        } else if (actionType === 'expired_pix_fomo') {
            // Logica unificada abaixo (apenas grava no histórico)
        } else if (actionType === 'negotiation') {
            if (db.WhatsAppClickLog) {
                await db.WhatsAppClickLog.update(
                    { adminWppReminderSentAt: now, adminWppReminderCount: 2 }, 
                    { where: { psychologistId: id, dealClosed: 'talking' } }
                );
            }
        } else if (actionType === 'copilot_followup') {
            copilotFollowUpResult = await CopilotFollowUpService.completeOrDismissFollowUp({
                psychologistId: parseInt(id, 10),
                followUpId,
                dismissed: Boolean(dismissed),
                messageContent: req.body.messageContent || null
            });
        } else {
            return res.status(400).json({ error: 'Tipo de ação inválido.' });
        }

        const isDismissedAction = Boolean(dismissed) || /ação ignorada\/descartada/i.test(String(req.body.messageContent || ''));
        if (req.body.messageContent && !(actionType === 'copilot_followup' && isDismissedAction)) {
            let history = psychologist.aiOptimizationHistory ? [...psychologist.aiOptimizationHistory] : [];
            const historyAction = actionType === 'low_performance'
                ? (updateData.msg_low_performance_trial_sent_at ? 'low_performance_trial' : 'low_performance_paid')
                : actionType;
            history.push({ 
                sentAt: now, 
                action: historyAction, 
                contentSnippet: req.body.messageContent.substring(0, 1000) 
            });
            if (history.length > 5) history = history.slice(history.length - 5);
            updateData.aiOptimizationHistory = history;
        }

        if (Object.keys(updateData).length > 0) {
            await psychologist.update(updateData);
        }

        res.status(200).json({
            message: 'Ação registrada com sucesso!',
            scheduledNextEvaluation: copilotFollowUpResult?.scheduledNextEvaluation || null
        });
    } catch (error) {
        console.error('Erro em markActionSent:', error);
        res.status(500).json({ error: 'Erro no servidor' });
    }
};

exports.resetCrm = async (req, res) => {
    try {
        const Op = db.Sequelize.Op;
        await db.Psychologist.update({
            msg_analysis_sent_at: null,
            msg_incomplete_profile_sent_at: null,
            msg_churn_followup_sent_at: null,
            admin_billing_sent_at: null,
            msg_paid_churn_sent_at: null,
            msg_conversion_failure_sent_at: null,
            msg_low_performance_trial_sent_at: null,
            msg_low_performance_paid_sent_at: null
        }, {
            where: {
                [Op.or]: [
                    { msg_analysis_sent_at: { [Op.ne]: null } },
                    { msg_incomplete_profile_sent_at: { [Op.ne]: null } },
                    { msg_churn_followup_sent_at: { [Op.ne]: null } },
                    { admin_billing_sent_at: { [Op.ne]: null } },
                    { msg_paid_churn_sent_at: { [Op.ne]: null } },
                    { msg_conversion_failure_sent_at: { [Op.ne]: null } },
                    { msg_low_performance_trial_sent_at: { [Op.ne]: null } },
                    { msg_low_performance_paid_sent_at: { [Op.ne]: null } }
                ]
            }
        });
        if (db.WhatsAppClickLog) {
            await db.WhatsAppClickLog.update({
                adminWppReminderSentAt: null,
                adminWppReminderCount: 0
            }, {
                where: {
                    adminWppReminderSentAt: { [Op.ne]: null }
                }
            });
        }
        res.status(200).json({ message: 'CRM resetado com sucesso!' });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao resetar CRM' });
    }
};

exports.debugCrm = async (req, res) => {
    try {
        const Op = db.Sequelize.Op;
        const result = {};
        
        result.totalPsychologists = await db.Psychologist.count();
        result.totalClickLogs = await db.WhatsAppClickLog ? await db.WhatsAppClickLog.count() : 0;
        
        result.withMsgAnalysis = await db.Psychologist.count({ where: { msg_analysis_sent_at: { [Op.ne]: null } } });
        result.withMsgIncomplete = await db.Psychologist.count({ where: { msg_incomplete_profile_sent_at: { [Op.ne]: null } } });
        result.withMsgChurn = await db.Psychologist.count({ where: { msg_churn_followup_sent_at: { [Op.ne]: null } } });
        result.withAdminBilling = await db.Psychologist.count({ where: { admin_billing_sent_at: { [Op.ne]: null } } });
        
        if (db.WhatsAppClickLog) {
            result.withWppReminder = await db.WhatsAppClickLog.count({ where: { adminWppReminderSentAt: { [Op.ne]: null } } });
            result.feedbacksNotTrue = await db.WhatsAppClickLog.count({ where: { feedbackGiven: { [Op.not]: true } } });
        }

        const clicksQuery = `
            SELECT DISTINCT ON (w."psychologistId") w."psychologistId"
            FROM "WhatsAppClickLogs" w
            WHERE w."feedbackGiven" IS NOT TRUE
              AND w."adminWppReminderSentAt" IS NULL
            ORDER BY w."psychologistId", w."createdAt" DESC
        `;
        result.rawFeedbackCandidates = await db.sequelize.query(clicksQuery, { type: db.sequelize.QueryTypes.SELECT });
        
        if (result.rawFeedbackCandidates && result.rawFeedbackCandidates.length > 0) {
            const psiIds = result.rawFeedbackCandidates.map(c => c.psychologistId);
            result.billingCandidatesFound = await db.Psychologist.findAll({
                where: { id: { [Op.in]: psiIds }, deletedAt: null },
                attributes: ['id', 'status', 'deletedAt']
            });
            result.billingCandidatesAll = await db.Psychologist.findAll({
                where: { id: { [Op.in]: psiIds } },
                paranoid: false,
                attributes: ['id', 'status', 'deletedAt']
            });
        }

        res.status(200).json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};