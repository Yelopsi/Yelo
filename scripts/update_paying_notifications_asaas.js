const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { Client } = require('pg');

const ASAAS_API_URL = (process.env.ASAAS_API_URL || 'https://api.asaas.com/v3').trim().replace(/\/+$/, '');
const ASAAS_API_KEY = (process.env.ASAAS_API_KEY || '').trim();

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function runBatchDisablePaidNotifications({ dryRun = false } = {}) {
    console.log(`[${new Date().toISOString()}] Desativando notificações pagas ao cliente no Asaas (dryRun=${dryRun})...`);

    if (!ASAAS_API_KEY) {
        throw new Error('ASAAS_API_KEY não encontrada no .env');
    }

    const pgClient = new Client({
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.NODE_ENV === 'production' || (process.env.DATABASE_URL || '').includes('render.com')
            ? { rejectUnauthorized: false }
            : false
    });
    await pgClient.connect();
    const dbSubsRes = await pgClient.query(`
        SELECT DISTINCT "asaasCustomerId"
        FROM "Subscriptions"
        WHERE "asaasCustomerId" IS NOT NULL
    `);
    await pgClient.end();

    const customerIds = new Set(dbSubsRes.rows.map(r => r.asaasCustomerId).filter(Boolean));
    const subsRes = await fetch(`${ASAAS_API_URL}/subscriptions?status=ACTIVE&limit=100`, {
        headers: { 'access_token': ASAAS_API_KEY }
    });
    if (subsRes.ok) {
        const subsData = await subsRes.json().catch(() => ({ data: [] }));
        for (const s of (subsData.data || [])) {
            if (s.customer) customerIds.add(s.customer);
        }
    }

    console.log(`Total de clientes Asaas únicos identificados: ${customerIds.size}`);

    let disabledCustomerCount = 0;
    let updatedRulesCount = 0;
    let alreadyDisabledCount = 0;

    for (const customerId of customerIds) {
        await sleep(120);
        const custRes = await fetch(`${ASAAS_API_URL}/customers/${customerId}`, {
            headers: { 'access_token': ASAAS_API_KEY }
        });
        if (!custRes.ok) continue;
        const custData = await custRes.json();

        let changed = false;
        if (!custData.notificationDisabled) {
            changed = true;
            if (!dryRun) {
                await fetch(`${ASAAS_API_URL}/customers/${customerId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', 'access_token': ASAAS_API_KEY },
                    body: JSON.stringify({ notificationDisabled: true })
                });
            }
            disabledCustomerCount++;
        }

        const notifRes = await fetch(`${ASAAS_API_URL}/customers/${customerId}/notifications`, {
            headers: { 'access_token': ASAAS_API_KEY }
        });
        if (notifRes.ok) {
            const notifData = await notifRes.json().catch(() => ({ data: [] }));
            const rules = notifData.data || [];
            const hasPaidChannelEnabled = rules.some(r =>
                r.emailEnabledForCustomer || r.smsEnabledForCustomer || r.whatsappEnabledForCustomer || r.phoneCallEnabledForCustomer
            );
            if (hasPaidChannelEnabled && rules.length > 0) {
                changed = true;
                if (!dryRun) {
                    await fetch(`${ASAAS_API_URL}/notifications/batch`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json', 'access_token': ASAAS_API_KEY },
                        body: JSON.stringify({
                            customer: customerId,
                            notifications: rules.map(r => ({
                                id: r.id,
                                emailEnabledForCustomer: false,
                                smsEnabledForCustomer: false,
                                whatsappEnabledForCustomer: false,
                                phoneCallEnabledForCustomer: false
                            }))
                        })
                    });
                }
                updatedRulesCount++;
            }
        }

        if (!changed) alreadyDisabledCount++;
    }

    console.log({
        totalProcessed: customerIds.size,
        disabledCustomerCount,
        updatedRulesCount,
        alreadyDisabledCount,
        dryRun
    });
    return { totalProcessed: customerIds.size, disabledCustomerCount, updatedRulesCount, alreadyDisabledCount };
}

if (require.main === module) {
    const dryRun = process.argv.includes('--dry-run');
    runBatchDisablePaidNotifications({ dryRun })
        .then(() => process.exit(0))
        .catch(err => {
            console.error('Erro na execução do lote:', err);
            process.exit(1);
        });
}

module.exports = { runBatchDisablePaidNotifications };
