const db = require('../models');
const { Op } = require('sequelize');
const PaymentStateService = require('../services/paymentStateService');
const pricingLaunch = require('../utils/pricingLaunch');
const weeklyPerformanceService = require('../services/weeklyPerformanceService');
// ============================================================================
// 0. CONVERSÃO AUTOMÁTICA DE TRIALS TOKENIZADOS (Trimestral / Semestral D+7)
// ============================================================================
async function processTokenizedTrials() {
    try {
        if (!pricingLaunch.isNewPricingActive()) return;
        const ASAAS_API_URL = PaymentStateService.getAsaasApiUrl();
        const ASAAS_API_KEY = process.env.ASAAS_API_KEY ? process.env.ASAAS_API_KEY.trim() : '';
        if (!ASAAS_API_KEY) return;

        const dueTrials = await db.Subscription.findAll({
            where: {
                status: 'TRIAL_CARD_TOKENIZED',
                currentPeriodEnd: { [Op.lte]: new Date() }
            }
        });

        for (const sub of dueTrials) {
            const psi = await db.Psychologist.findByPk(sub.psychologistId);
            if (!psi || psi.status !== 'active' || psi.cancelAtPeriodEnd || psi.subscriptionId !== sub.id) {
                await sub.update({ status: 'CANCELED' });
                if (psi && psi.subscriptionId === sub.id) {
                    await psi.update({ plano: 'Comunidade', planExpiresAt: null, subscriptionId: null, cancelAtPeriodEnd: false });
                }
                continue;
            }

            let meta;
            try { meta = JSON.parse(sub.plan); } catch (e) { continue; }
            if (!meta || !meta.token) continue;

            try {
                const { res, payData } = await PaymentStateService.createInstallmentChargeWithToken({
                    customerId: sub.asaasCustomerId,
                    creditCardToken: meta.token,
                    meta,
                    psychologistId: psi.id
                });

                if (res.ok && payData.id && !payData.errors) {
                    const realRefId = payData.installment || payData.id;
                    const monthsToAdd = meta.cycle === 'SEMIANNUAL' ? 6 : (meta.cycle === 'QUARTERLY' ? 3 : 1);
                    const now = new Date();
                    const novaValidade = PaymentStateService.addMonthsSafe(now, monthsToAdd);

                    await sub.update({ status: 'CONVERTED' });
                    await db.Subscription.upsert({
                        id: realRefId,
                        psychologistId: psi.id,
                        asaasCustomerId: sub.asaasCustomerId,
                        plan: PaymentStateService.buildInstallmentPlanMeta({
                            ...meta,
                            autoRenew: meta.cycle === 'QUARTERLY' || meta.cycle === 'SEMIANNUAL'
                        }),
                        status: 'ACTIVE',
                        currentPeriodStart: now,
                        currentPeriodEnd: novaValidade
                    });
                    await PaymentStateService.syncPaymentToDatabase(psi, {
                        ...payData,
                        value: payData.value != null ? payData.value : Number(((Number(meta.totalValue) || 0) / (Number(meta.installmentCount) || 1)).toFixed(2)),
                        billingType: payData.billingType || 'CREDIT_CARD'
                    }).catch(() => {});
                    await psi.update({
                        subscriptionId: realRefId,
                        plano: meta.planType,
                        planExpiresAt: novaValidade,
                        firstPaidAt: psi.firstPaidAt || now,
                        cancelAtPeriodEnd: false,
                        canceledAt: null
                    });
                    console.log(`✅ [CRON TRIAL] Trial tokenizado convertido (${meta.cycle}): Psi ID ${psi.id}`);
                } else {
                    await sub.update({ status: 'FAILED' });
                    await psi.update({ plano: 'Comunidade', planExpiresAt: null, subscriptionId: null });
                    console.warn(`❌ [CRON TRIAL] Falha na cobrança pós-trial do Psi ID ${psi.id}:`, payData.errors?.[0]?.description || res.status);
                }
            } catch (err) {
                console.error(`⚠️ [CRON TRIAL] Erro de rede ao cobrar trial tokenizado Psi ID ${psi.id}:`, err.message);
            }
        }
    } catch (e) {
        console.error('❌ [CRON TRIAL] Erro no processTokenizedTrials:', e.message);
    }
}

// ============================================================================
// 0B. RENOVAÇÃO AUTOMÁTICA DE PLANOS PARCELADOS (Trimestral / Semestral)
// ============================================================================
async function processInstallmentRenewals() {
    try {
        if (!pricingLaunch.isNewPricingActive()) return;
        const ASAAS_API_URL = PaymentStateService.getAsaasApiUrl();
        const ASAAS_API_KEY = process.env.ASAAS_API_KEY ? process.env.ASAAS_API_KEY.trim() : '';
        if (!ASAAS_API_KEY) return;

        const now = new Date();
        const dueSubs = await db.Subscription.findAll({
            where: {
                status: { [Op.in]: ['ACTIVE', 'CONFIRMED'] },
                currentPeriodEnd: { [Op.lte]: now }
            }
        });

        for (const sub of dueSubs) {
            const meta = PaymentStateService.parseSubscriptionPlanMeta(sub.plan);
            if (!meta || (meta.cycle !== 'QUARTERLY' && meta.cycle !== 'SEMIANNUAL')) {
                continue;
            }

            const psi = await db.Psychologist.findByPk(sub.psychologistId);
            if (!psi || psi.subscriptionId !== sub.id) {
                await sub.update({ status: 'INACTIVE' });
                continue;
            }

            const isNewPricing = pricingLaunch.isNewPricingActive();
            const downgradePsi = async () => {
                if (isNewPricing) {
                    await psi.update({
                        plano: 'Comunidade',
                        status: 'active',
                        planExpiresAt: null,
                        subscriptionId: null,
                        cancelAtPeriodEnd: false
                    });
                } else {
                    await psi.update({
                        status: 'inactive',
                        planExpiresAt: null,
                        subscriptionId: null,
                        cancelAtPeriodEnd: false
                    });
                }
            };

            // Respeita cancelamento agendado, ausência de cartão tokenizado ou conta inativa
            if (psi.cancelAtPeriodEnd || !meta.autoRenew || !meta.token || psi.status !== 'active') {
                await sub.update({
                    status: 'INACTIVE',
                    plan: PaymentStateService.buildInstallmentPlanMeta({ ...meta, autoRenew: false })
                });
                await downgradePsi();
                console.log(`ℹ️ [CRON RENEW] Ciclo parcelado (${meta.cycle}) encerrado sem renovação para Psi ID ${psi.id}`);
                continue;
            }

            // Verifica se houve parcela em atraso no ciclo anterior antes de renovar
            try {
                const isSinglePayRef = String(sub.id).startsWith('pay_');
                const overdueUrl = isSinglePayRef
                    ? `${ASAAS_API_URL}/payments/${sub.id}`
                    : `${ASAAS_API_URL}/payments?installment=${sub.id}&status=OVERDUE`;
                const overdueRes = await fetch(overdueUrl, {
                    headers: { 'access_token': ASAAS_API_KEY }
                });
                if (overdueRes.ok) {
                    const overdueData = await overdueRes.json();
                    const hasOverdue = isSinglePayRef
                        ? (overdueData && overdueData.status === 'OVERDUE')
                        : (overdueData && Array.isArray(overdueData.data) && overdueData.data.length > 0);
                    if (hasOverdue) {
                        console.warn(`⚠️ [CRON RENEW] Parcela OVERDUE encontrada no ciclo ${sub.id} do Psi ID ${psi.id}. Renovação suspensa.`);
                        await sub.update({ status: 'INACTIVE' });
                        await downgradePsi();
                        continue;
                    }
                }
            } catch (checkErr) {
                console.error(`⚠️ [CRON RENEW] Erro ao verificar inadimplência do ciclo ${sub.id}:`, checkErr.message);
                continue;
            }

            try {
                const { res, payData } = await PaymentStateService.createInstallmentChargeWithToken({
                    customerId: sub.asaasCustomerId,
                    creditCardToken: meta.token,
                    meta,
                    psychologistId: psi.id
                });

                if (res.ok && payData.id && !payData.errors) {
                    const newRefId = payData.installment || payData.id;
                    const monthsToAdd = meta.cycle === 'SEMIANNUAL' ? 6 : 3;
                    const novaValidade = PaymentStateService.addMonthsSafe(now, monthsToAdd);

                    await sub.update({ status: 'RENEWED' });
                    await db.Subscription.upsert({
                        id: newRefId,
                        psychologistId: psi.id,
                        asaasCustomerId: sub.asaasCustomerId,
                        plan: PaymentStateService.buildInstallmentPlanMeta({ ...meta, autoRenew: true }),
                        status: 'ACTIVE',
                        currentPeriodStart: now,
                        currentPeriodEnd: novaValidade
                    });
                    await PaymentStateService.syncPaymentToDatabase(psi, {
                        ...payData,
                        value: payData.value != null ? payData.value : Number(((Number(meta.totalValue) || 0) / (Number(meta.installmentCount) || 1)).toFixed(2)),
                        billingType: payData.billingType || 'CREDIT_CARD'
                    }).catch(() => {});
                    await psi.update({
                        subscriptionId: newRefId,
                        plano: meta.planType,
                        planExpiresAt: novaValidade,
                        cancelAtPeriodEnd: false,
                        canceledAt: null
                    });
                    console.log(`✅ [CRON RENEW] Parcelamento ${meta.cycle} renovado automaticamente (${newRefId}) para Psi ID ${psi.id}`);
                } else {
                    await sub.update({ status: 'FAILED' });
                    await downgradePsi();
                    console.warn(`❌ [CRON RENEW] Recusa ao renovar parcelamento (${meta.cycle}) do Psi ID ${psi.id}:`, payData.errors?.[0]?.description || res.status);
                }
            } catch (err) {
                console.error(`⚠️ [CRON RENEW] Erro de rede ao renovar parcelamento Psi ID ${psi.id}:`, err.message);
            }
        }
    } catch (e) {
        console.error('❌ [CRON RENEW] Erro no processInstallmentRenewals:', e.message);
    }
}

// ============================================================================
// 1. AUDITORIA DE INTEGRIDADE DA BASE DE DADOS (Limpeza de Inadimplentes)
// ============================================================================
async function runIntegrityAudit() {
    console.log('🛡️ [CRON AUDIT] Executando auditoria de integridade da base de dados e Asaas...');
    await processTokenizedTrials();
    await processInstallmentRenewals();
    try {
        const ASAAS_API_URL = PaymentStateService.getAsaasApiUrl();

        // 1. Revoga is_exempt se a pessoa já for pagante
        await db.sequelize.query(`UPDATE "Psychologists" SET "is_exempt" = false WHERE "subscriptionId" IS NOT NULL AND "is_exempt" = true;`);
        
        // 2. Bloqueia VIPs que não tem plano setado
        const newPricingActive = pricingLaunch.isNewPricingActive();
        if (newPricingActive) {
            await db.sequelize.query(`UPDATE "Psychologists" SET "is_exempt" = false, plano = 'Comunidade' WHERE "is_exempt" = true AND ("plano" IS NULL OR "plano" = '');`);
        } else {
            await db.sequelize.query(`UPDATE "Psychologists" SET "is_exempt" = false, status = 'inactive' WHERE "is_exempt" = true AND ("plano" IS NULL OR "plano" = '');`);
        }

        // 2B. Higieniza flag transitória cancelAtPeriodEnd em contas já encerradas/inativas ou VIPs
        await db.sequelize.query(`
            UPDATE "Psychologists"
            SET "cancelAtPeriodEnd" = false
            WHERE "cancelAtPeriodEnd" = true
              AND (
                "status" IN ('inactive', 'vencido')
                OR "is_exempt" = true
                OR ("plano" = 'Comunidade' AND "subscriptionId" IS NULL)
              );
        `);

        // 3. Busca psicólogos pagos/em trial com plano vencido (exclui quem já está no Plano Comunidade gratuito)
        const expiredPsis = await db.Psychologist.findAll({
            where: {
                status: 'active',
                [Op.and]: [
                    { [Op.or]: [{ plano: null }, { plano: { [Op.ne]: 'Comunidade' } }] },
                    { [Op.or]: [{ is_exempt: null }, { is_exempt: false }] },
                    { [Op.or]: [{ planExpiresAt: { [Op.lte]: new Date() } }, { planExpiresAt: null }] }
                ]
            }
        });

        console.log(`[CRON AUDIT] Encontrados ${expiredPsis.length} psicólogos com plano vencido ou nulo. Iniciando checagem...`);

        const now = new Date();
        const fallbackDate = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000); // 3 dias atrás

        for (const psi of expiredPsis) {
            let shouldBlock = false;
            let reason = '';

            if (!psi.subscriptionId) {
                // Período de testes (Trial) encerrado sem assinatura contratada
                shouldBlock = true;
                reason = 'Período de testes (Trial) encerrado sem assinatura';
            } else if (psi.subscriptionId.startsWith('trial_tok_')) {
                // Trial tokenizado já processado acima por processTokenizedTrials
                continue;
            } else if (psi.cancelAtPeriodEnd) {
                // Usuário cancelou a renovação e o período pago já encerrou (planExpiresAt <= now)
                shouldBlock = true;
                reason = 'Período pago encerrado após cancelamento de renovação';
            } else {
                // Tem assinatura ou parcelamento -> Consulta Ativa no Asaas
                try {
                    const isRecurringSub = psi.subscriptionId.startsWith('sub_');
                    if (isRecurringSub) {
                        const subRes = await fetch(`${ASAAS_API_URL}/subscriptions/${psi.subscriptionId}`, {
                            headers: { 'access_token': process.env.ASAAS_API_KEY }
                        });
                        if (subRes.ok) {
                            const subData = await subRes.json();
                            if (subData.status === 'INACTIVE' || subData.deleted) {
                                shouldBlock = true;
                                reason = 'Assinatura inativa ou cancelada no Asaas';
                            }
                        }
                    }

                    if (!shouldBlock) {
                        const isSinglePayRef = String(psi.subscriptionId).startsWith('pay_');
                        const queryParam = isRecurringSub
                            ? `subscription=${psi.subscriptionId}`
                            : `installment=${psi.subscriptionId}`;
                        const pUrl = isSinglePayRef
                            ? `${ASAAS_API_URL}/payments/${psi.subscriptionId}`
                            : `${ASAAS_API_URL}/payments?${queryParam}`;
                        const pRes = await fetch(pUrl, {
                            headers: { 'access_token': process.env.ASAAS_API_KEY }
                        });

                        if (pRes.ok) {
                            const pData = await pRes.json();
                            const payments = isSinglePayRef ? (pData && pData.id ? [pData] : []) : (pData.data || []);

                            // Reconciliação automática: se já existe fatura paga recentemente no Asaas cobrindo o ciclo, aplica antes de expirar
                            const paidInvoices = payments
                                .filter(p => ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(p.status))
                                .sort((a, b) => new Date(b.dueDate || b.paymentDate || 0) - new Date(a.dueDate || a.paymentDate || 0));
                            const latestPaid = paidInvoices[0];
                            if (latestPaid) {
                                const paidDateStr = latestPaid.clientPaymentDate || latestPaid.confirmedDate || latestPaid.paymentDate || latestPaid.dueDate;
                                const paidDate = paidDateStr ? new Date(String(paidDateStr).slice(0, 10) + 'T12:00:00Z') : null;
                                if (paidDate && paidDate >= new Date(now.getTime() - 25 * 24 * 60 * 60 * 1000)) {
                                    console.log(`🔄 [CRON AUDIT] Fatura paga encontrada no Asaas (${latestPaid.id}) para Psi ID ${psi.id}. Reconciliando validade...`);
                                    await PaymentStateService.syncPaymentToDatabase(psi, latestPaid);
                                    await PaymentStateService.processPaymentSuccess(psi, latestPaid);
                                    continue;
                                }
                            }
                            
                            const hasOverdue = payments.some(p => p.status === 'OVERDUE');
                            
                            if (hasOverdue) {
                                shouldBlock = true;
                                reason = 'Pagamento em atraso (OVERDUE) no Asaas';

                                const overduePayment = payments.find(p => p.status === 'OVERDUE');
                                if (overduePayment && overduePayment.dueDate) {
                                    const dueDate = new Date(overduePayment.dueDate);
                                    const diffTime = now.getTime() - dueDate.getTime();
                                    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

                                    if (isRecurringSub && diffDays > 5) {
                                        try {
                                            await fetch(`${ASAAS_API_URL}/subscriptions/${psi.subscriptionId}`, {
                                                method: 'DELETE',
                                                headers: { 'access_token': process.env.ASAAS_API_KEY }
                                            });
                                            console.log(`[ASAAS] Assinatura ${psi.subscriptionId} CANCELADA. Motivo: Fatura vencida há mais de 5 dias (${diffDays} dias).`);
                                        } catch (err) {
                                            console.error(`[ASAAS] Falha ao cancelar assinatura ${psi.subscriptionId} após limite de tolerância:`, err.message);
                                        }
                                    }
                                }
                            } else {
                                // Não tem pagamento em atraso (ex: boleto aguardando, cartão agendado)
                                // Só bloqueia se já passou da tolerância de 3 dias do Yelo
                                const expDate = psi.planExpiresAt ? new Date(psi.planExpiresAt) : null;
                                if (!expDate || expDate < fallbackDate) {
                                    shouldBlock = true;
                                    reason = 'Limite de tolerância de 3 dias estourado';
                                }
                            }
                        } else {
                            console.error(`[CRON AUDIT] Erro ao consultar Asaas para pagamentos da assinatura ${psi.subscriptionId}. Mantendo ativo por segurança.`);
                        }
                    }
                } catch (err) {
                    console.error(`[CRON AUDIT] Falha na request Asaas para ${psi.subscriptionId}:`, err.message);
                }
            }

            if (shouldBlock) {
                if (newPricingActive) {
                    console.log(`❌ [CRON AUDIT] Rebaixando psicólogo ID ${psi.id} (${psi.nome}) para Comunidade. Motivo: ${reason}`);
                    if (psi.subscriptionId) {
                        await PaymentStateService.cancelAndPurgeSubscription(psi.subscriptionId, {
                            psychologistId: psi.id
                        }).catch(() => {});
                    }
                    await psi.update({
                        plano: 'Comunidade',
                        planExpiresAt: null,
                        subscriptionId: null,
                        cancelAtPeriodEnd: false,
                        canceledAt: psi.canceledAt || new Date()
                    });
                } else {
                    console.log(`❌ [CRON AUDIT] Bloqueando psicólogo ID ${psi.id} (${psi.nome}). Motivo: ${reason}`);
                    if (psi.subscriptionId) {
                        await PaymentStateService.cancelAndPurgeSubscription(psi.subscriptionId, {
                            psychologistId: psi.id
                        }).catch(() => {});
                    }
                    await psi.update({
                        status: 'inactive',
                        subscriptionId: null,
                        cancelAtPeriodEnd: false,
                        canceledAt: psi.canceledAt || new Date()
                    });
                }
            }
        }

        // 4. Checagem de integridade: pré-2027 segue critério legado exato; pós-2027 preserva cancelAtPeriodEnd até vencer planExpiresAt para permitir reativação
        const auditNow = new Date();
        const inactiveWithSub = await db.Psychologist.findAll({
            where: newPricingActive
                ? {
                    subscriptionId: { [Op.like]: 'sub_%' },
                    [Op.or]: [
                        { status: { [Op.in]: ['inactive', 'vencido'] } },
                        {
                            cancelAtPeriodEnd: true,
                            [Op.or]: [
                                { planExpiresAt: null },
                                { planExpiresAt: { [Op.lte]: auditNow } }
                            ]
                        },
                        {
                            canceledAt: { [Op.ne]: null },
                            status: { [Op.ne]: 'active' }
                        }
                    ]
                }
                : {
                    subscriptionId: { [Op.like]: 'sub_%' },
                    [Op.or]: [
                        { status: 'inactive' },
                        { status: 'vencido' },
                        { cancelAtPeriodEnd: true },
                        { canceledAt: { [Op.ne]: null } }
                    ]
                }
        });

        for (const psi of inactiveWithSub) {
            try {
                // Checa no Asaas se a assinatura ainda não foi deletada antes de purgar
                const subRes = await fetch(`${ASAAS_API_URL}/subscriptions/${psi.subscriptionId}`, {
                    headers: { 'access_token': process.env.ASAAS_API_KEY }
                });
                let subClosedInAsaas = false;
                if (subRes.ok) {
                    const subData = await subRes.json();
                    if (subData && !subData.deleted) {
                        console.log(`🛡️ [CRON AUDIT] Purgando assinatura órfã no Asaas para psicólogo inativo/vencido ID ${psi.id} (${psi.nome})...`);
                        await PaymentStateService.cancelAndPurgeSubscription(psi.subscriptionId, {
                            psychologistId: psi.id,
                            customerId: subData.customer
                        });
                        subClosedInAsaas = true;
                    } else if (subData && (subData.deleted || subData.status === 'INACTIVE')) {
                        await db.Subscription.update({ status: 'INACTIVE' }, { where: { id: psi.subscriptionId } }).catch(() => {});
                        subClosedInAsaas = true;
                    }
                } else if (subRes.status === 404) {
                    await db.Subscription.update({ status: 'INACTIVE' }, { where: { id: psi.subscriptionId } }).catch(() => {});
                    subClosedInAsaas = true;
                }

                const isExpiredOrInactive = psi.status !== 'active'
                    || (psi.cancelAtPeriodEnd && (!psi.planExpiresAt || new Date(psi.planExpiresAt) <= auditNow));
                if (subClosedInAsaas && isExpiredOrInactive) {
                    const cleanPayload = {
                        subscriptionId: null,
                        cancelAtPeriodEnd: false
                    };
                    if (psi.cancelAtPeriodEnd && !psi.canceledAt) {
                        cleanPayload.canceledAt = auditNow;
                    }
                    await psi.update(cleanPayload).catch(() => {});
                }
            } catch (err) {
                console.error(`[CRON AUDIT] Erro na checagem de assinatura inativa ${psi.subscriptionId}:`, err.message);
            }
        }
        
        console.log('✅ [CRON AUDIT] Auditoria inteligente e limpeza de inadimplentes concluída.');
    } catch (e) { 
        console.error('⚠️ [CRON AUDIT] Erro durante a auditoria de integridade:', e.message); 
    }
}

// ============================================================================
// 2. ROTINA DE RESUMO DIÁRIO (Agenda do Psicólogo)
// ============================================================================
async function sendDailySummaries(now, currentHM) {
    try {
        const psisSummary = await db.Psychologist.findAll({ 
            where: { dailySummaryTime: currentHM } 
        });

        if (psisSummary.length > 0) {
            console.log(`⏰ [CRON] Enviando resumo diário para ${psisSummary.length} psicólogos às ${currentHM}...`);
            
            const brtDateStr = now.toLocaleDateString("sv-SE", {timeZone: "America/Sao_Paulo"}); 
            const startOfDay = new Date(`${brtDateStr}T00:00:00-03:00`);
            const endOfDay = new Date(`${brtDateStr}T23:59:59.999-03:00`);
            const psiIds = psisSummary.map(p => p.id);

            const appointments = await db.Appointment.findAll({
                where: { 
                    psychologistId: { [Op.in]: psiIds },
                    start: { [Op.between]: [startOfDay, endOfDay] }
                },
                order: [['start', 'ASC']]
            });

            const appointmentsByPsi = {};
            appointments.forEach(app => {
                if (!appointmentsByPsi[app.psychologistId]) appointmentsByPsi[app.psychologistId] = [];
                appointmentsByPsi[app.psychologistId].push(app);
            });

            for (const psi of psisSummary) {
                const apps = appointmentsByPsi[psi.id] || [];
                if (apps.length > 0) {
                    let msgLines = [`Olá ${psi.nome}. Segue o resumo das suas sessões de hoje:`];
                    for (const app of apps) {
                        const time = new Date(app.start).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
                        const patientName = app.title || 'Paciente'; 
                        let statusText = app.status;
                        if (app.status === 'confirmed') statusText = 'confirmou';
                        if (app.status === 'cancelled') statusText = 'cancelou';
                        if (app.status === 'rescheduled') statusText = 'reagendou';
                        if (app.status === 'scheduled') statusText = 'aguardando confirmação';

                        msgLines.push(`${patientName}, às ${time} - ${statusText}`);
                    }
                    // FUTURO: Integração do disparo de Email/WhatsApp viria aqui
                }
            }
        }
    } catch (e) { console.error("❌ [CRON] Erro no cron de resumo diário:", e.message); }
}

// ============================================================================
// 3. ROTINA DE LEMBRETES DE SESSÃO
// ============================================================================
async function checkSessionReminders(now) {
    console.log("⏰ [CRON] Verificando lembretes de sessão...");
    try {
        const lookAhead = new Date(now.getTime() + 48 * 60 * 60 * 1000);
        
        // Graças à nossa nova model Appointment.js, esse include vai funcionar perfeitamente!
        const upcomingAppointments = await db.Appointment.findAll({
            where: { 
                start: { [Op.between]: [now, lookAhead] },
                status: { [Op.in]: ['scheduled'] } 
            },
            include: [{ model: db.Psychologist, as: 'psychologist' }]
        });
        
        if (upcomingAppointments.length > 0) {
            /// a lógica de disparo de mensagens fica preservada aqui, pronta para o futuro
            // console.log(`[CRON] ${upcomingAppointments.length} lembretes pendentes encontrados.`);
        }
    } catch (e) { 
        console.error("❌ [CRON] Erro no cron de lembretes:", e.message); 
    }
}

// ============================================================================
// 4. ROTINA DE LEMBRETES DE FEEDBACK DE WHATSAPP
// ============================================================================
async function checkFeedbackReminders(now) {
    console.log("⏰ [CRON] Verificando lembretes de feedback de WhatsApp pendentes...");
    try {
        const emailService = require('../services/emailService');
        const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        
        const pendingFeedbacks = await db.WhatsAppClickLog.findAll({
            where: {
                feedbackGiven: false,
                reminderEmailSent: false,
                createdAt: { [Op.lte]: twentyFourHoursAgo }
            },
            include: [{ model: db.Psychologist, as: 'psychologist' }]
        });
        
        for (const log of pendingFeedbacks) {
            if (log.psychologist && log.psychologist.email) {
                let nameToUse = log.guestName && log.guestName !== 'Visitante' ? log.guestName : 'um paciente';
                await emailService.sendFeedbackRequestEmail(log.psychologist, nameToUse);
                try {
                    if (db.Aviso) {
                        const marker = `data-wpp-feedback-log="${log.id}"`;
                        const existingAviso = await db.Aviso.findOne({
                            where: {
                                psychologistId: log.psychologistId,
                                content: { [Op.like]: `%${marker}%` }
                            }
                        });
                        if (!existingAviso) {
                            await db.Aviso.create({
                                title: '💬 Confirme o retorno do seu contato no WhatsApp',
                                content: `Olá, [nome]! Há mais de 24 horas ${nameToUse} clicou para conversar com você no WhatsApp. Confirme em segundos se a conversa aconteceu e qual foi o desfecho.\n\n<button type="button" class="aviso-link-direto" data-page="psi_historico_contatos.html" ${marker} onclick="if(window.loadPage) window.loadPage('psi_historico_contatos.html')" style="background: #1B4332; color: #FFEE8C; font-weight: 700; border: none; padding: 8px 18px; border-radius: 50px; cursor: pointer; font-size: 0.85rem; display: inline-flex; align-items: center; gap: 6px;">Confirmar Retorno do Contato ➔</button>`,
                                status: 'published',
                                author: 'Equipe Yelo',
                                psychologistId: log.psychologistId
                            });
                        }
                    }
                } catch (avisoErr) {
                    console.warn('⚠️ [CRON] Falha ao criar aviso in-app de feedback:', avisoErr.message);
                }
                log.reminderEmailSent = true;
                await log.save();
            }
        }
        if (pendingFeedbacks.length > 0) {
            console.log(`✅ [CRON] Enviados ${pendingFeedbacks.length} e-mails de lembrete de feedback.`);
        }
    } catch (e) {
        console.error("❌ [CRON] Erro no cron de lembretes de feedback:", e.message);
    }
}

// ============================================================================
// 5. ROTINA DE RESUMO SEMANAL DE PERFORMANCE (Sexta-feira)
// ============================================================================
async function sendWeeklyPerformanceEmails(now = new Date(), { force = false } = {}) {
    console.log("📊 [CRON] Iniciando rotina de Resumo Semanal de Performance...");
    try {
        const emailService = require('../services/emailService');
        const { brtDateKey } = weeklyPerformanceService.getBrtScheduleInfo(now);

        if (!force && await weeklyPerformanceService.hasWeeklySummaryRunToday(brtDateKey)) {
            console.log(`📊 [CRON] Resumo semanal já registrado hoje (${brtDateKey}). Disparo ignorado.`);
            return { alreadyRan: true, sent: 0, skippedByQuota: 0 };
        }

        const batch = await weeklyPerformanceService.buildWeeklyPerformanceBatch(now);
        if (batch.length === 0) {
            console.log("📊 [CRON] Nenhum psicólogo elegível encontrado para o resumo semanal.");
            await weeklyPerformanceService.markWeeklySummaryRunToday(brtDateKey, { eligibleCount: 0, sent: 0 });
            return { alreadyRan: false, sent: 0, skippedByQuota: 0 };
        }

        if (!force) {
            await weeklyPerformanceService.markWeeklySummaryRunToday(brtDateKey, { eligibleCount: batch.length });
        }

        let sentCount = 0;
        let skippedByQuotaCount = 0;

        for (const item of batch) {
            try {
                const res = await emailService.sendWeeklyPerformanceEmail(
                    item.psi,
                    item.matchesCount,
                    item.profileViewsCount,
                    item.topTheme,
                    {
                        previousMatchesCount: item.previousMatchesCount,
                        matchesDeltaPercent: item.matchesDeltaPercent,
                        whatsappClicksCount: item.whatsappClicksCount,
                        peerAverage7d: item.peerAverage7d,
                        topThemes: item.topThemes,
                        forumDigest: item.forumDigest
                    }
                );
                if (res && res.skippedByQuota) {
                    skippedByQuotaCount += batch.length - (sentCount + skippedByQuotaCount);
                    console.warn(`⚠️ [CRON] Cota Brevo atingida durante o resumo semanal (${sentCount} enviados, ${skippedByQuotaCount} pulados).`);
                    break;
                }
                sentCount += 1;
            } catch (err) {
                console.error(`❌ [CRON] Erro ao enviar resumo semanal para ${item.psi.email}:`, err.message);
            }
        }
        console.log(`✅ [CRON] Resumo Semanal de Performance: ${sentCount} enviados de ${batch.length} elegíveis (${skippedByQuotaCount} pulados por cota).`);
        return { alreadyRan: false, sent: sentCount, skippedByQuota: skippedByQuotaCount, eligible: batch.length };
    } catch (e) {
        console.error("❌ [CRON] Erro geral no cron de resumo semanal:", e.message);
        return { error: e.message, sent: 0, skippedByQuota: 0 };
    }
}

// ============================================================================
// 5B. LEMBRETE CONSOLIDADO DE 48H PARA TÓPICOS DO FÓRUM SEM RETORNO DO AUTOR
// ============================================================================
async function checkForumAwaitingReplyReminders(now = new Date()) {
    try {
        const emailService = require('../services/emailService');
        if (!emailService || typeof emailService.sendForumAwaitingReplyReminderEmail !== 'function') {
            return { eligible: 0, sent: 0, skippedByQuota: 0 };
        }

        const items = await weeklyPerformanceService.findForumPostsAwaitingAuthorReply(now, { minHours: 48, maxHours: 96 });
        if (!items || items.length === 0) {
            return { eligible: 0, sent: 0, skippedByQuota: 0 };
        }

        let sent = 0;
        let skippedByQuota = 0;

        for (const item of items) {
            try {
                const res = await emailService.sendForumAwaitingReplyReminderEmail(item.author, {
                    postId: item.postId,
                    postTitle: item.postTitle,
                    commentsCount: item.commentsCount,
                    latestCommentId: item.latestCommentId,
                    commentsPreview: item.commentsPreview
                });
                if (res && res.skippedByQuota) {
                    skippedByQuota = items.length - sent;
                    console.warn(`⚠️ [CRON] Cota Brevo atingida no lembrete 48h do Fórum (${sent} enviados, ${skippedByQuota} aguardando próxima janela).`);
                    break;
                }
                await weeklyPerformanceService.markForumAwaitingReplyReminderSent(item.postId, {
                    authorId: item.author.id,
                    commentsCount: item.commentsCount
                });
                sent += 1;
            } catch (err) {
                console.error(`❌ [CRON] Erro ao enviar lembrete 48h do Fórum (post #${item.postId}):`, err.message);
            }
        }

        if (sent > 0) {
            console.log(`💬 [CRON] Lembretes 48h do Fórum: ${sent}/${items.length} enviados.`);
        }
        return { eligible: items.length, sent, skippedByQuota };
    } catch (e) {
        console.error("❌ [CRON] Erro geral nos lembretes 48h do Fórum:", e.message);
        return { error: e.message, eligible: 0, sent: 0, skippedByQuota: 0 };
    }
}

// ============================================================================
// 5. LEMBRETES PROATIVOS DE COBRANÇA PIX/BOLETO PELA YELO (Economia Asaas)
// ============================================================================
async function checkUpcomingBillingReminders(now = new Date()) {
    try {
        const asaasKey = process.env.ASAAS_API_KEY ? process.env.ASAAS_API_KEY.trim() : '';
        if (!asaasKey) return { checked: 0, sent: 0 };

        const asaasUrl = PaymentStateService.getAsaasApiUrl();
        const emailService = require('../services/emailService');

        const windowStart = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
        const windowEnd = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000);

        const activePsis = await db.Psychologist.findAll({
            where: {
                status: 'active',
                is_exempt: false,
                cancelAtPeriodEnd: false,
                canceledAt: null,
                subscriptionId: { [Op.ne]: null },
                plano: { [Op.ne]: 'Comunidade' },
                planExpiresAt: { [Op.between]: [windowStart, windowEnd] }
            },
            attributes: ['id', 'nome', 'email', 'plano', 'subscriptionId', 'planExpiresAt']
        });

        if (!activePsis.length) return { checked: 0, sent: 0 };

        const todayBrt = now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
        const [ny, nm, nd] = todayBrt.split('-').map(Number);
        const todayUtc = Date.UTC(ny, nm - 1, nd);

        let sentCount = 0;

        for (const psi of activePsis) {
            try {
                const res = await fetch(`${asaasUrl}/payments?subscription=${psi.subscriptionId}&status=PENDING&limit=5`, {
                    headers: { 'access_token': asaasKey }
                });
                if (!res.ok) continue;
                const data = await res.json().catch(() => ({ data: [] }));
                const pendingPayments = Array.isArray(data.data) ? data.data : [];

                for (const p of pendingPayments) {
                    const bType = String(p.billingType || '').toUpperCase();
                    if (bType !== 'PIX' && bType !== 'BOLETO') continue;
                    if (!p.dueDate) continue;

                    const dueYmd = String(p.dueDate).trim().slice(0, 10);
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueYmd)) continue;
                    const [dy, dm, dd] = dueYmd.split('-').map(Number);
                    const dueUtc = Date.UTC(dy, dm - 1, dd);
                    const diffDays = Math.round((dueUtc - todayUtc) / (1000 * 60 * 60 * 24));

                    let stage = null;
                    if (diffDays === 0) stage = 'due_today';
                    else if (diffDays >= 2 && diffDays <= 3) stage = 'pre_due_3d';
                    if (!stage) continue;

                    const logMsg = `[YELO_BILLING_REMINDER] pay:${p.id} | stage:${stage}`;
                    const alreadySent = db.SystemLog
                        ? await db.SystemLog.findOne({ where: { message: logMsg } }).catch(() => null)
                        : null;
                    if (alreadySent) continue;

                    await emailService.sendDueDateWarningEmail(psi, { ...p, daysUntilDue: diffDays });

                    if (db.SystemLog) {
                        await db.SystemLog.create({
                            level: 'info',
                            message: logMsg,
                            meta: { paymentId: p.id, psychologistId: psi.id, stage, dueDate: dueYmd, diffDays }
                        }).catch(() => {});
                    }

                    if (db.Aviso) {
                        const dueBr = dueYmd.split('-').reverse().join('/');
                        const avisoTitle = diffDays === 0
                            ? 'Sua assinatura Yelo vence hoje ⚠️'
                            : `Lembrete: sua assinatura Yelo vence em ${dueBr}`;
                        const avisoBody = diffDays === 0
                            ? `Sua mensalidade (${bType}) vence hoje (${dueBr}). Regularize na aba Minha Assinatura ou pelo e-mail com Código PIX Copia e Cola que enviamos para você.`
                            : `Sua mensalidade (${bType}) vencerá em ${dueBr}. Enviamos o código de pagamento para o seu e-mail para facilitar a renovação.`;
                        await db.Aviso.create({
                            title: avisoTitle,
                            content: avisoBody,
                            author: 'Financeiro Yelo',
                            status: 'published',
                            psychologistId: psi.id
                        }).catch(() => {});
                    }

                    sentCount++;
                }
            } catch (psiErr) {
                console.warn(`⚠️ [CRON COBRANÇA YELO] Falha ao processar psi ${psi.id}:`, psiErr.message);
            }
        }

        if (sentCount > 0) {
            console.log(`📧 [CRON COBRANÇA YELO] ${sentCount} lembretes próprios enviados (sem custo no Asaas).`);
        }
        return { checked: activePsis.length, sent: sentCount };
    } catch (e) {
        console.error('❌ [CRON COBRANÇA YELO] Erro geral:', e.message);
        return { checked: 0, sent: 0, error: e.message };
    }
}

// ============================================================================
// ORQUESTRADOR CENTRAL (Apenas Inicia e Define Tempos)
// ============================================================================
const startCronJobs = () => {
    console.log('⏰ [CRON] Inicializando agendadores de tarefas...');

    try {
        require('./scheduler.js');
        console.log('✅ [CRON] Scheduler externo ativado (Remarketing rodará às 10h).');
    } catch (err) {
        console.warn('⚠️ [CRON] Aviso: Não foi possível carregar o scheduler.js.', err.message);
    }

    let lastReminderHour = -1;
    let lastSummaryMinute = "";
    let lastAuditDay = -1;
    let lastBillingReminderDay = -1;
    let lastScraperDay = -1;
    let lastAiGenDay = '';
    let lastPrivacyPruningDay = -1;
    let lastWeeklySummaryDay = -1;

    setInterval(async () => {
        const now = new Date();
        const currentHM = now.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
        const currentBrtHour = parseInt(now.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit' }), 10);
        const currentMinute = parseInt(now.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', minute: '2-digit' }), 10);
        const currentDay = now.getDate();
        
        // 1. PROCESSADOR DE WEBHOOKS (Roda a cada minuto)
        try {
            const WebhookProcessor = require('../workers/webhookProcessor');
            await WebhookProcessor.processPendingWebhooks();
        } catch(e) {
            console.error('Erro no processador de webhooks:', e.message);
        }

        // 1B. PUBLICADOR AUTOMÁTICO DE POSTS AGENDADOS DO BLOG (Roda a cada minuto)
        try {
            const { publishDueScheduledPosts } = require('../controllers/blogController');
            if (typeof publishDueScheduledPosts === 'function') {
                await publishDueScheduledPosts(now);
            }
        } catch (e) {
            console.error('Erro no publicador de posts agendados do blog:', e.message);
        }

        // 2. RESUMO DIÁRIO (Verifica a cada minuto)
        if (currentHM !== lastSummaryMinute) {
            lastSummaryMinute = currentHM;
            await sendDailySummaries(now, currentHM);
        }

        // 2. AUDITORIA DIÁRIA (Roda uma vez às 3h da manhã)
        if (currentBrtHour === 3 && currentDay !== lastAuditDay) {
            lastAuditDay = currentDay;
            await runIntegrityAudit();
        }

        // NOVO: RESUMO SEMANAL DE PERFORMANCE (Roda toda sexta-feira às 10h BRT)
        const brtSchedule = weeklyPerformanceService.getBrtScheduleInfo(now);
        if (brtSchedule.isFriday && brtSchedule.brtHour === 10 && brtSchedule.brtDateKey !== lastWeeklySummaryDay) {
            lastWeeklySummaryDay = brtSchedule.brtDateKey;
            await sendWeeklyPerformanceEmails(now);
        }

        // 3 & 4. LEMBRETES DE SESSÃO, FEEDBACK E CONVERSÃO DE TRIAL TOKENIZADO (Verifica a cada virada de hora)
        if (currentBrtHour !== lastReminderHour) {
            lastReminderHour = currentBrtHour;
            await processTokenizedTrials();
            await checkSessionReminders(now);
            await checkFeedbackReminders(now);
            if (currentBrtHour >= 9 && currentBrtHour <= 20) {
                await checkForumAwaitingReplyReminders(now);
            }
        }

        // 5. MOTOR EDITORIAL DA COMUNIDADE (Geração automática diária de rascunhos; publicação somente sob aprovação manual no Admin)
        // Geração automática diária às 08h BRT (até 2 rascunhos/dia, teto de 5 pendentes na fila)
        if (brtSchedule.brtHour === 8 && brtSchedule.brtDateKey !== lastAiGenDay) {
            lastAiGenDay = brtSchedule.brtDateKey;
            (async () => {
                const pendingCount = await db.AiQuestionDraft.count({ where: { status: 'pending' } });
                if (pendingCount >= 5) {
                    console.log(`🤖 [CRON IA] Fila já possui ${pendingCount} rascunhos pendentes (teto 5). Pulando geração de hoje.`);
                    return;
                }
                const generateAiQuestionV2 = require('./generateAiQuestionV2');
                const toGenerate = Math.min(2, 5 - pendingCount);
                for (let i = 0; i < toGenerate; i++) {
                    await generateAiQuestionV2();
                }
            })().catch(err => console.error('Erro na geração diária da IA:', err));
        }

        // Publicação automática (releaseAiDraft) desativada por preferência do Admin:
        // as perguntas geradas permanecem em ai_question_drafts até aprovação manual no painel Web/App.

        // 6. ROBÔ DE PROSPECÇÃO (Scraper) DIÁRIO (Roda uma vez às 9h da manhã)
        if (currentBrtHour === 9 && currentDay !== lastScraperDay) {
            lastScraperDay = currentDay;
            const { runScraperJob } = require('../controllers/adminLeadController');
            runScraperJob().catch(e => console.error("Erro no job diário do scraper:", e));
        }

        // 6.5 LEMBRETES PRÓPRIOS DE COBRANÇA PIX/BOLETO (Roda diariamente às 9h BRT)
        if (currentBrtHour === 9 && currentDay !== lastBillingReminderDay) {
            lastBillingReminderDay = currentDay;
            checkUpcomingBillingReminders(now).catch(e => console.error("Erro no job de lembretes de cobrança Yelo:", e));
        }

        // 7. ROBÔ DE PRIVACIDADE E EXPURGO LGPD (Roda uma vez às 3h da manhã)
        if (currentBrtHour === 3 && currentDay !== lastPrivacyPruningDay) {
            lastPrivacyPruningDay = currentDay;
            const { runPrivacyPruning } = require('./privacyPruningJob');
            // Executando como live-run na madrugada para descarte de dados expirados
            runPrivacyPruning({ dryRun: false }).catch(e => console.error("Erro no job de privacy:", e));
        }
    }, 60000); 
};

module.exports = { startCronJobs, runIntegrityAudit, processTokenizedTrials, processInstallmentRenewals, checkUpcomingBillingReminders, checkForumAwaitingReplyReminders };
