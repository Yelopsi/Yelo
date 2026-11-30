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

function loadWithMocks({ psychologistRow, fetchImpl } = {}) {
    const originalLoad = Module._load;
    const originalFetch = global.fetch;

    const fakeDb = {
        Psychologist: {
            findByPk: async (id) => (psychologistRow && Number(psychologistRow.id) === Number(id) ? psychologistRow : null)
        },
        Subscription: {
            findByPk: async () => null,
            update: async () => [1]
        },
        Payment: {
            update: async () => [0]
        },
        sequelize: {
            getDialect: () => 'postgres',
            query: async () => [[]]
        },
        Sequelize: require('sequelize')
    };

    const fakeEmail = { sendSubscriptionCancelledEmail: async () => {} };
    const fakeGamification = { assignPioneerBadge: async () => {} };
    const fakePromo = {};
    const fakeTrialTiming = { getEndOfTomorrowSaoPaulo: () => new Date(), getTrialExpiryTiming: () => ({}) };
    const fakeFollowUp = {};
    const fakeMp = {};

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

    console.log('\n==============================================================================');
    console.log(`Resultado: ${passed} PASS | ${failed} FAIL`);
    process.exit(failed > 0 ? 1 : 0);
})();
