const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

console.log('🧪 INICIANDO SUÍTE DE TESTES: EXPIRAÇÃO LIMPA & REATIVAÇÃO SEM ESTADO ZUMBI');
console.log('==============================================================================');

let passed = 0;
let failed = 0;

async function test(name, fn) {
    try {
        await fn();
        console.log(`  ✅ PASS: ${name}`);
        passed++;
    } catch (err) {
        console.log(`  ❌ FAIL: ${name} -> ${err.message}`);
        failed++;
    }
}

function makeRes() {
    return {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; }
    };
}

function makeUserRecord(initial) {
    const rec = { ...initial };
    rec.update = async (patch) => {
        Object.assign(rec, patch);
        return rec;
    };
    return rec;
}

function loadWithMocks({
    psychologistRow,
    fetchImpl,
    paymentRow = null,
    financialEvents = [],
    systemLogs = [],
    promoOffer = null
} = {}) {
    const originalLoad = Module._load;
    const originalFetch = global.fetch;

    const fakeDb = {
        Psychologist: {
            findByPk: async (id) => (psychologistRow && Number(psychologistRow.id) === Number(id) ? psychologistRow : null),
            findOne: async () => psychologistRow || null
        },
        Subscription: {
            findByPk: async () => null,
            findOne: async () => paymentRow?.subscriptionObj || null,
            update: async () => [1]
        },
        Payment: {
            findOne: async () => paymentRow || null,
            findAll: async () => [],
            count: async () => (paymentRow ? 1 : 0),
            upsert: async (payload) => {
                if (paymentRow) Object.assign(paymentRow, payload);
                return [paymentRow || payload, false];
            },
            update: async () => [0]
        },
        PaymentFinancialEvent: {
            findOne: async ({ where } = {}) => financialEvents.find((e) => !where?.eventType || e.eventType === where.eventType) || null,
            findAll: async () => financialEvents,
            create: async (payload) => {
                financialEvents.push(payload);
                return payload;
            }
        },
        SystemLog: {
            findOne: async () => null,
            findAll: async () => systemLogs.filter((l) => String(l.message || '').startsWith('[ASAAS] Pagamento Confirmado:')),
            create: async (payload) => {
                const entry = { ...payload, createdAt: new Date() };
                systemLogs.unshift(entry);
                return entry;
            }
        },
        sequelize: {
            getDialect: () => 'postgres',
            query: async () => [[]],
            transaction: async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } })
        },
        Sequelize: require('sequelize')
    };

    const fakeEmail = {
        sendSubscriptionCancelledEmail: async () => {},
        sendPaymentConfirmationEmail: async () => {}
    };
    const fakeGamification = { assignPioneerBadge: async () => {} };
    const fakePromo = {
        normalizeEmail: (e) => String(e || '').trim().toLowerCase(),
        resolveOfferForPayment: async () => promoOffer,
        addMonthsWithMinDays: (baseDate, months = 1, minDays = 30) => {
            const d = new Date(baseDate.getTime());
            const targetMonth = d.getMonth() + months;
            d.setMonth(targetMonth);
            if (d.getMonth() !== targetMonth % 12) d.setDate(0);
            const min = new Date(baseDate.getTime() + minDays * 24 * 60 * 60 * 1000);
            return d < min ? min : d;
        }
    };
    const fakeTrialTiming = { getEndOfTomorrowSaoPaulo: () => new Date(), getTrialExpiryTiming: () => ({}) };
    const fakeFollowUp = {};
    const fakeMp = { sendEvent: async () => {} };

    const targets = {
        models: path.resolve(__dirname, '../../backend/models'),
        emailService: path.resolve(__dirname, '../../backend/services/emailService.js'),
        gamificationService: path.resolve(__dirname, '../../backend/services/gamificationService.js'),
        promoCouponService: path.resolve(__dirname, '../../backend/services/promoCouponService.js'),
        trialTiming: path.resolve(__dirname, '../../backend/utils/trialTiming.js'),
        copilotFollowUpService: path.resolve(__dirname, '../../backend/services/copilotFollowUpService.js'),
        mpService: path.resolve(__dirname, '../../backend/services/MeasurementProtocolService.js'),
        paymentStateService: path.resolve(__dirname, '../../backend/services/paymentStateService.js'),
        subscriptionController: path.resolve(__dirname, '../../backend/controllers/subscriptionController.js'),
        paymentController: path.resolve(__dirname, '../../backend/controllers/paymentController.js'),
        adminUsersController: path.resolve(__dirname, '../../backend/controllers/adminUsersController.js')
    };

    Object.values(targets).forEach((p) => {
        delete require.cache[p];
        delete require.cache[path.join(p, 'index.js')];
    });

    if (fetchImpl) global.fetch = fetchImpl;

    Module._load = function (request, parent, isMain) {
        const resolved = request.startsWith('.') && parent
            ? path.resolve(path.dirname(parent.filename), request)
            : request;

        if (resolved === targets.models || resolved === path.join(targets.models, 'index.js')) return fakeDb;
        if (resolved === targets.emailService || resolved === targets.emailService.replace(/\.js$/, '')) return fakeEmail;
        if (resolved === targets.gamificationService || resolved === targets.gamificationService.replace(/\.js$/, '')) return fakeGamification;
        if (resolved === targets.promoCouponService || resolved === targets.promoCouponService.replace(/\.js$/, '')) return fakePromo;
        if (resolved === targets.trialTiming || resolved === targets.trialTiming.replace(/\.js$/, '')) return fakeTrialTiming;
        if (resolved === targets.copilotFollowUpService || resolved === targets.copilotFollowUpService.replace(/\.js$/, '')) return fakeFollowUp;
        if (resolved === targets.mpService || resolved === targets.mpService.replace(/\.js$/, '')) return fakeMp;
        return originalLoad.call(this, request, parent, isMain);
    };

    try {
        const PaymentStateService = require(targets.paymentStateService);
        const subscriptionController = require(targets.subscriptionController);
        const paymentController = require(targets.paymentController);
        const adminUsersController = require(targets.adminUsersController);
        return {
            PaymentStateService,
            subscriptionController,
            paymentController,
            adminUsersController,
            restore() {
                Module._load = originalLoad;
                global.fetch = originalFetch;
            }
        };
    } catch (err) {
        Module._load = originalLoad;
        global.fetch = originalFetch;
        throw err;
    }
}

(async () => {
    await test('01. expirePsychologistIfNeeded limpa cancelAtPeriodEnd e subscriptionId ao expirar conta pre-2027 (caso Lucas Gobato)', async () => {
        const user = makeUserRecord({
            id: 3014,
            email: 'psi.lucasgobato@gmail.com',
            status: 'active',
            plano: 'ESSENTIAL',
            is_exempt: false,
            cancelAtPeriodEnd: true,
            canceledAt: new Date('2026-11-10T20:29:33Z'),
            planExpiresAt: new Date('2026-11-27T12:00:00Z'),
            subscriptionId: 'sub_tvpfttmgjr7ivfq8'
        });

        const mods = loadWithMocks({ psychologistRow: user });
        try {
            const changed = await mods.PaymentStateService.expirePsychologistIfNeeded(user, new Date('2026-11-30T15:00:00Z'));
            assert.strictEqual(changed, true);
            assert.strictEqual(user.status, 'inactive');
            assert.strictEqual(user.cancelAtPeriodEnd, false);
            assert.strictEqual(user.subscriptionId, null);
        } finally {
            mods.restore();
        }
    });

    await test('02. expirePsychologistIfNeeded cura estado zumbi em VIP e conta já inativa mantendo ativo vigente intocado', async () => {
        const vip = makeUserRecord({
            id: 3014,
            status: 'active',
            plano: 'CLINICAL',
            is_exempt: true,
            cancelAtPeriodEnd: true,
            subscriptionId: null
        });
        const inactiveZombie = makeUserRecord({
            id: 738,
            status: 'inactive',
            plano: 'ESSENTIAL',
            is_exempt: false,
            cancelAtPeriodEnd: true,
            planExpiresAt: new Date('2026-11-20T12:00:00Z'),
            subscriptionId: 'sub_01vuf12ypjse1lgn'
        });
        const activeScheduled = makeUserRecord({
            id: 1077,
            status: 'active',
            plano: 'ESSENTIAL',
            is_exempt: false,
            cancelAtPeriodEnd: true,
            planExpiresAt: new Date('2027-01-17T12:00:00Z'),
            subscriptionId: 'sub_1pw70fojmgngk34g'
        });

        const mods = loadWithMocks();
        try {
            await mods.PaymentStateService.expirePsychologistIfNeeded(vip, new Date('2026-11-30T15:00:00Z'));
            assert.strictEqual(vip.cancelAtPeriodEnd, false);
            assert.strictEqual(vip.status, 'active');

            await mods.PaymentStateService.expirePsychologistIfNeeded(inactiveZombie, new Date('2026-11-30T15:00:00Z'));
            assert.strictEqual(inactiveZombie.cancelAtPeriodEnd, false);
            assert.strictEqual(inactiveZombie.subscriptionId, null);

            const touchedActive = await mods.PaymentStateService.expirePsychologistIfNeeded(activeScheduled, new Date('2026-11-30T15:00:00Z'));
            assert.strictEqual(touchedActive, false);
            assert.strictEqual(activeScheduled.cancelAtPeriodEnd, true);
            assert.strictEqual(activeScheduled.subscriptionId, 'sub_1pw70fojmgngk34g');
        } finally {
            mods.restore();
        }
    });

    await test('03. reactivateSubscription rejeita conta expirada/inativa com SUBSCRIPTION_EXPIRED e limpa flags zumbis', async () => {
        const expiredUser = makeUserRecord({
            id: 3014,
            status: 'inactive',
            plano: 'ESSENTIAL',
            cancelAtPeriodEnd: true,
            planExpiresAt: new Date('2026-11-27T12:00:00Z'),
            subscriptionId: 'sub_tvpfttmgjr7ivfq8'
        });

        const mods = loadWithMocks({ psychologistRow: expiredUser });
        try {
            const req = { psychologist: { id: 3014 } };
            const res = makeRes();
            await mods.subscriptionController.reactivateSubscription(req, res);

            assert.strictEqual(res.statusCode, 400);
            assert.strictEqual(res.body.code, 'SUBSCRIPTION_EXPIRED');
            assert.strictEqual(expiredUser.cancelAtPeriodEnd, false);
            assert.strictEqual(expiredUser.subscriptionId, null);
        } finally {
            mods.restore();
        }
    });

    await test('04. reactivateSubscription retorna SUBSCRIPTION_REQUIRES_NEW_CHECKOUT se assinatura ainda vigente foi deletada no Asaas', async () => {
        const activePurgedUser = makeUserRecord({
            id: 1077,
            status: 'active',
            plano: 'ESSENTIAL',
            cancelAtPeriodEnd: true,
            planExpiresAt: new Date('2027-01-17T12:00:00Z'),
            subscriptionId: 'sub_1pw70fojmgngk34g'
        });

        const mods = loadWithMocks({
            psychologistRow: activePurgedUser,
            fetchImpl: async () => ({
                status: 200,
                text: async () => JSON.stringify({ id: 'sub_1pw70fojmgngk34g', deleted: true })
            })
        });
        try {
            const res = makeRes();
            await mods.subscriptionController.reactivateSubscription({ psychologist: { id: 1077 } }, res);
            assert.strictEqual(res.statusCode, 400);
            assert.strictEqual(res.body.code, 'SUBSCRIPTION_REQUIRES_NEW_CHECKOUT');
        } finally {
            mods.restore();
        }
    });

    await test('05. updateSubscriptionMethod bloqueia assinatura inativa ou com cancelamento agendado com SUBSCRIPTION_INACTIVE', async () => {
        const inactiveUser = makeUserRecord({
            id: 3014,
            status: 'inactive',
            is_exempt: false,
            cancelAtPeriodEnd: true,
            subscriptionId: 'sub_tvpfttmgjr7ivfq8'
        });

        const mods = loadWithMocks({ psychologistRow: inactiveUser });
        try {
            const res = makeRes();
            await mods.paymentController.updateSubscriptionMethod(
                { psychologist: { id: 3014 }, body: { billingType: 'PIX' } },
                res
            );
            assert.strictEqual(res.statusCode, 400);
            assert.strictEqual(res.body.code, 'SUBSCRIPTION_INACTIVE');
        } finally {
            mods.restore();
        }
    });

    await test('06. updateVipStatus limpa cancelAtPeriodEnd ao conceder VIP', async () => {
        const user = makeUserRecord({
            id: 3014,
            status: 'inactive',
            plano: 'ESSENTIAL',
            is_exempt: false,
            cancelAtPeriodEnd: true,
            subscriptionId: 'sub_old'
        });

        const mods = loadWithMocks({ psychologistRow: user });
        try {
            const res = makeRes();
            await mods.adminUsersController.updateVipStatus(
                { params: { id: 3014 }, body: { plan: 'CLINICAL' } },
                res
            );
            assert.strictEqual(res.statusCode, 200);
            assert.strictEqual(user.is_exempt, true);
            assert.strictEqual(user.cancelAtPeriodEnd, false);
            assert.strictEqual(user.subscriptionId, null);
        } finally {
            mods.restore();
        }
    });

    await test('07. cronScheduler, Web UI e Mobile App blindam ciclo inativo contra estado zumbi', () => {
        const cronSrc = fs.readFileSync(path.resolve(__dirname, '../../backend/jobs/cronScheduler.js'), 'utf8');
        const subCtrlSrc = fs.readFileSync(path.resolve(__dirname, '../../backend/controllers/subscriptionController.js'), 'utf8');
        const psiHtml = fs.readFileSync(path.resolve(__dirname, '../../public/psi/psi_assinatura.html'), 'utf8');
        const psiJs = fs.readFileSync(path.resolve(__dirname, '../../public/psi/psi_assinatura.js'), 'utf8');
        const mobileTsx = fs.readFileSync(path.resolve(__dirname, '../../mobile/src/app/(tabs)/assinatura.tsx'), 'utf8');

        assert.ok(cronSrc.includes('Higieniza flag transitória cancelAtPeriodEnd'), 'cronScheduler precisa higienizar cancelAtPeriodEnd');
        assert.ok(!cronSrc.includes("status: 'inactive',\n                        cancelAtPeriodEnd: true"), 'cronScheduler não pode setar cancelAtPeriodEnd: true ao bloquear para inactive');
        assert.ok(!subCtrlSrc.includes("status: 'inactive',\n                        planExpiresAt: new Date(),\n                        cancelAtPeriodEnd: true"), 'subscriptionController não pode setar cancelAtPeriodEnd: true ao estornar e inativar');

        assert.ok(psiJs.includes('window.isUpdatePaymentMethodMode = false;'), 'psi_assinatura.js precisa resetar isUpdatePaymentMethodMode');
        assert.ok(psiJs.includes('resolveSubscriptionStateFlags'), 'psi_assinatura.js precisa usar resolveSubscriptionStateFlags');
        assert.ok(psiHtml.includes('getSubscriptionLifecycleFlags'), 'psi_assinatura.html precisa usar getSubscriptionLifecycleFlags');
        assert.ok(!psiHtml.includes('if (!container) return alert(message);'), 'psi_assinatura.html não deve cair em alert() nativo ao mostrar toast');

        assert.ok(mobileTsx.includes('hasActiveScheduledCancel'), 'mobile assinatura.tsx precisa restringir Cancelamento Agendado e Reativar a contas ativas e vigentes');
    });

    await test('08. Race asaas_dre_sync antes do WebhookProcessor não pula processPaymentSuccess (caso Jennifer Palma) e preserva idempotência', async () => {
        const user = makeUserRecord({
            id: 3683,
            email: 'jenniferpalma99@hotmail.com',
            status: 'inactive',
            plano: 'Comunidade',
            is_exempt: false,
            cancelAtPeriodEnd: false,
            canceledAt: null,
            planExpiresAt: null,
            subscriptionId: 'sub_90mlqytb9nebzm5y',
            firstPaidAt: null,
            subscribedAt: null,
            subscription_payments_count: 0,
            msg_paid_churn_sent_at: new Date('2026-12-03T15:54:25.421Z')
        });

        const existingPayment = {
            id: 'pay_0_e46egiddzi06z8',
            psychologistId: 3683,
            status: 'CONFIRMED',
            value: 99.00,
            billingType: 'CREDIT_CARD',
            dueDate: '2026-12-03',
            paymentDate: new Date('2026-12-03T12:00:00.000Z')
        };

        const financialEvents = [{
            paymentId: 'pay_0_e46egiddzi06z8',
            eventType: 'PAYMENT_CONFIRMED',
            grossAmount: '99.00',
            sourceMetadata: { source: 'asaas_dre_sync' }
        }];
        const systemLogs = [];

        const mods = loadWithMocks({
            psychologistRow: user,
            paymentRow: existingPayment,
            financialEvents,
            systemLogs
        });

        try {
            const eventPayload = {
                event: 'PAYMENT_CONFIRMED',
                payment: {
                    id: 'pay_0_e46egiddzi06z8',
                    externalReference: '3683',
                    subscription: 'sub_90mlqytb9nebzm5y',
                    status: 'CONFIRMED',
                    value: 99.0,
                    netValue: 95.55,
                    billingType: 'CREDIT_CARD',
                    dueDate: '2026-12-03',
                    clientPaymentDate: '2026-12-03',
                    confirmedDate: '2026-12-03',
                    description: 'Assinatura Yelo - Plano ESSENTIAL'
                }
            };

            // 1a execução: payment já existia como CONFIRMED via asaas_dre_sync, mas webhook precisa ativar plano e limpar recall
            await mods.PaymentStateService.updateFinancialState(eventPayload, eventPayload.payment);

            assert.strictEqual(user.status, 'active');
            assert.strictEqual(user.plano, 'ESSENTIAL');
            assert.strictEqual(user.is_exempt, false);
            assert.ok(user.firstPaidAt instanceof Date, 'firstPaidAt deve ser preenchido');
            assert.strictEqual(user.subscription_payments_count, 1);
            assert.strictEqual(user.msg_paid_churn_sent_at, null, 'recall indevido precisa ser limpo');
            assert.ok(new Date(user.planExpiresAt) > new Date('2027-01-01T00:00:00Z'), 'validade precisa avançar para próximo ciclo');
            assert.strictEqual(systemLogs.length, 1, 'SystemLog [ASAAS] Pagamento Confirmado deve ser criado');

            const expiryAfterFirst = new Date(user.planExpiresAt).getTime();

            // 2a execução (replay idempotente): não pode reprocessar nem empurrar validade
            await mods.PaymentStateService.updateFinancialState(eventPayload, eventPayload.payment);
            assert.strictEqual(systemLogs.length, 1, 'replay não pode duplicar log de confirmação');
            assert.strictEqual(new Date(user.planExpiresAt).getTime(), expiryAfterFirst);
        } finally {
            mods.restore();
        }
    });

    await test('09. Proteção mesmo dia BRT em expirePsychologistIfNeeded e paridade Vence hoje Web/Mobile', async () => {
        const dueTodayUser = makeUserRecord({
            id: 3683,
            status: 'active',
            plano: 'ESSENTIAL',
            is_exempt: false,
            cancelAtPeriodEnd: false,
            canceledAt: null,
            planExpiresAt: new Date('2026-12-03T12:00:00Z'),
            subscriptionId: 'sub_90mlqytb9nebzm5y'
        });

        const mods = loadWithMocks({ psychologistRow: dueTodayUser });
        try {
            // 15:00Z = 12:00 BRT do próprio dia 03/12/2026 -> NÃO pode expirar assinatura recorrente no mesmo dia
            const expiredSameDay = await mods.PaymentStateService.expirePsychologistIfNeeded(
                dueTodayUser,
                new Date('2026-12-03T15:00:00Z')
            );
            assert.strictEqual(expiredSameDay, false);
            assert.strictEqual(dueTodayUser.status, 'active');
        } finally {
            mods.restore();
        }

        const adminJs = fs.readFileSync(path.resolve(__dirname, '../../admin/admin_detalhes_psicologo.js'), 'utf8');
        const mobileCrmTsx = fs.readFileSync(path.resolve(__dirname, '../../mobile/src/app/(admin)/crm-modulo/detalhes-psicologo.tsx'), 'utf8');
        assert.ok(adminJs.includes('function extractBrtCalendarYmd('), 'admin_detalhes_psicologo.js deve normalizar DATEONLY/BRT');
        assert.ok(mobileCrmTsx.includes('function extractBrtCalendarYmd('), 'detalhes-psicologo.tsx deve normalizar DATEONLY/BRT');

        // Valida comportamento exato da função extractBrtCalendarYmd para '2026-12-03' e mesmo dia BRT
        const extractMatch = adminJs.match(/function extractBrtCalendarYmd[\s\S]*?\n\}/);
        const formatMatch = adminJs.match(/function formatDateBR[\s\S]*?\n\}/);
        assert.ok(extractMatch && formatMatch);
        const fn = new Function(`${extractMatch[0]}\n${formatMatch[0]}\nreturn { extractBrtCalendarYmd, formatDateBR };`);
        const { formatDateBR, extractBrtCalendarYmd } = fn();
        assert.strictEqual(formatDateBR('2026-12-03'), '03/12/2026');
        assert.strictEqual(formatDateBR('2026-12-03T00:00:00.000Z'), '03/12/2026');
        assert.strictEqual(extractBrtCalendarYmd('2026-12-03T12:00:00.000Z'), '2026-12-03');
    });

    await test('10. Remover VIP restaura assinatura paga recente e limpa 2099-12-31 residual se não houver assinatura', async () => {
        const psiWithPaidSub = makeUserRecord({
            id: 3683,
            email: 'jenniferpalma99@hotmail.com',
            status: 'active',
            plano: 'ESSENTIAL',
            is_exempt: true,
            planExpiresAt: new Date('2099-12-31T23:59:59.000Z'),
            subscriptionId: null,
            firstPaidAt: null,
            subscribedAt: null,
            subscription_payments_count: 0,
            msg_paid_churn_sent_at: new Date('2026-12-03T15:54:25.421Z')
        });

        const recentPayWithSub = {
            id: 'pay_0_e46egiddzi06z8',
            psychologistId: 3683,
            status: 'CONFIRMED',
            value: '99.00',
            billingType: 'CREDIT_CARD',
            dueDate: '2026-12-03',
            paymentDate: new Date('2026-12-03T12:00:00.000Z'),
            subscriptionObj: {
                id: 'sub_90mlqytb9nebzm5y',
                psychologistId: 3683,
                plan: 'ESSENTIAL',
                status: 'ACTIVE'
            }
        };

        const modsPaid = loadWithMocks({ psychologistRow: psiWithPaidSub, paymentRow: recentPayWithSub });
        try {
            const res1 = makeRes();
            await modsPaid.adminUsersController.updateVipStatus({ params: { id: 3683 }, body: { plan: null } }, res1);
            assert.strictEqual(res1.statusCode, 200);
            assert.strictEqual(psiWithPaidSub.is_exempt, false);
            assert.strictEqual(psiWithPaidSub.status, 'active');
            assert.strictEqual(psiWithPaidSub.plano, 'ESSENTIAL');
            assert.strictEqual(psiWithPaidSub.subscriptionId, 'sub_90mlqytb9nebzm5y');
            assert.ok(new Date(psiWithPaidSub.planExpiresAt).getFullYear() === 2027, 'validade deve ser ciclo 2027, não 2099');
            assert.strictEqual(psiWithPaidSub.msg_paid_churn_sent_at, null);
        } finally {
            modsPaid.restore();
        }

        const psiNoSub = makeUserRecord({
            id: 9001,
            email: 'exvip@yelo.com.br',
            status: 'active',
            plano: 'CLINICAL',
            is_exempt: true,
            planExpiresAt: new Date('2099-12-31T23:59:59.000Z'),
            subscriptionId: null
        });
        const modsNoSub = loadWithMocks({ psychologistRow: psiNoSub, paymentRow: null });
        try {
            const res2 = makeRes();
            await modsNoSub.adminUsersController.updateVipStatus({ params: { id: 9001 }, body: { plan: null } }, res2);
            assert.strictEqual(res2.statusCode, 200);
            assert.strictEqual(psiNoSub.is_exempt, false);
            assert.strictEqual(psiNoSub.status, 'inactive');
            assert.strictEqual(psiNoSub.plano, null);
            assert.strictEqual(psiNoSub.planExpiresAt, null, 'não pode deixar 2099-12-31 ao remover VIP sem assinatura');
        } finally {
            modsNoSub.restore();
        }
    });

    console.log('\n==============================================================================');
    console.log(`Resultado: ${passed} PASS | ${failed} FAIL`);
    process.exit(failed > 0 ? 1 : 0);
})();
