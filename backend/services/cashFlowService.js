const db = require('../models');
const { Op } = require('sequelize');
const subscriptionRevenue = require('../utils/subscriptionRevenue');

function extractDateParts(dateInput) {
    if (!dateInput) return null;
    if (typeof dateInput === 'string') {
        const trimmed = dateInput.trim();
        if (/^\d{4}-\d{2}/.test(trimmed)) {
            const monthYear = trimmed.slice(0, 7);
            const day = trimmed.length >= 10 ? parseInt(trimmed.slice(8, 10), 10) : 1;
            return { monthYear, day: Number.isFinite(day) ? day : 1, isoDate: trimmed.slice(0, 10) };
        }
        const parsed = new Date(trimmed);
        if (Number.isNaN(parsed.getTime())) return null;
        const brt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(parsed);
        return { monthYear: brt.slice(0, 7), day: parseInt(brt.slice(8, 10), 10) || 1, isoDate: brt };
    }
    if (dateInput instanceof Date && !Number.isNaN(dateInput.getTime())) {
        const brt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(dateInput);
        return { monthYear: brt.slice(0, 7), day: parseInt(brt.slice(8, 10), 10) || 1, isoDate: brt };
    }
    return null;
}

class CashFlowService {
    async fetchAsaasPaymentsPaginated(statuses = ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'], maxPages = 10) {
        const apiKey = process.env.ASAAS_API_KEY ? process.env.ASAAS_API_KEY.trim() : '';
        if (!apiKey || apiKey.startsWith('MOCK') || process.env.NODE_ENV === 'test') {
            return [];
        }
        const baseUrl = (process.env.ASAAS_API_URL || 'https://www.asaas.com/api/v3').replace(/\/$/, '');
        const all = [];
        for (const status of statuses) {
            let offset = 0;
            for (let page = 0; page < maxPages; page++) {
                const url = `${baseUrl}/payments?status=${encodeURIComponent(status)}&limit=100&offset=${offset}`;
                const response = await fetch(url, { headers: { 'access_token': apiKey } });
                if (!response.ok) break;
                const json = await response.json();
                const rows = Array.isArray(json?.data) ? json.data : [];
                if (rows.length === 0) break;
                all.push(...rows);
                if (!json.hasMore) break;
                offset += 100;
            }
        }
        return all;
    }

    buildMonthlyBucket(monthYear) {
        return {
            monthYear,
            grossValue: 0,
            netValue: 0,
            gatewayFees: 0,
            messagingFees: 0,
            netBeforeMessaging: 0,
            count: 0,
            pixCount: 0,
            cardCount: 0,
            avgTicket: 0,
            multiMonthCount: 0,
            nonStandardPayments: [],
            distinctValues: new Set()
        };
    }

    finalizeMonthlyList(bucketMap, isCashMode = false) {
        return Object.values(bucketMap)
            .map(bucket => {
                const grossValue = subscriptionRevenue.round2(bucket.grossValue);
                const gatewayFees = subscriptionRevenue.round2(bucket.gatewayFees);
                const messagingFees = subscriptionRevenue.round2(bucket.messagingFees);
                const netBeforeMessaging = subscriptionRevenue.round2(bucket.netValue);
                const netValue = isCashMode
                    ? subscriptionRevenue.round2(netBeforeMessaging - messagingFees)
                    : netBeforeMessaging;
                const avgTicket = bucket.count > 0 ? subscriptionRevenue.round2(grossValue / bucket.count) : 0;

                const hintParts = [];
                if (bucket.nonStandardPayments.length > 0) {
                    const grouped = new Map();
                    for (const item of bucket.nonStandardPayments) {
                        const key = `${item.value}|${item.monthsCovered}`;
                        grouped.set(key, (grouped.get(key) || 0) + 1);
                    }
                    const parts = Array.from(grouped.entries()).map(([key, qty]) => {
                        const [valStr, monthsStr] = key.split('|');
                        const valFmt = subscriptionRevenue.formatMoneyCompact(Number(valStr));
                        const monthsNum = Number(monthsStr);
                        return monthsNum > 1 ? `${qty}× R$ ${valFmt} (${monthsNum}m)` : `${qty}× R$ ${valFmt}`;
                    });
                    hintParts.push(`Inclui ${parts.join(', ')} · Ticket R$ ${subscriptionRevenue.formatMoneyCompact(avgTicket)}`);
                } else if (bucket.distinctValues.size > 1 && bucket.count > 1) {
                    hintParts.push(`Ticket médio R$ ${subscriptionRevenue.formatMoneyCompact(avgTicket)}`);
                }

                if (isCashMode) {
                    const mix = [];
                    if (bucket.pixCount > 0) mix.push(`${bucket.pixCount} Pix`);
                    if (bucket.cardCount > 0) mix.push(`${bucket.cardCount} Cartão`);
                    if (mix.length > 0) hintParts.push(mix.join(' · '));
                    if (messagingFees > 0) {
                        hintParts.push(`-R$ ${subscriptionRevenue.formatMoneyCompact(messagingFees)} mensageria`);
                    }
                }

                return {
                    monthYear: bucket.monthYear,
                    grossValue,
                    netValue,
                    netBeforeMessaging,
                    gatewayFees,
                    messagingFees,
                    count: bucket.count,
                    pixCount: bucket.pixCount,
                    cardCount: bucket.cardCount,
                    avgTicket,
                    multiMonthCount: bucket.multiMonthCount,
                    summaryHint: hintParts.join(' · ')
                };
            })
            .sort((a, b) => b.monthYear.localeCompare(a.monthYear));
    }

    async buildCashFlowData() {
        try {
            // 1. Busca todos os pagamentos locais, eventos financeiros reais (Asaas ledger) e assinaturas
            const [localPayments, financialEvents, subscriptions] = await Promise.all([
                db.Payment.findAll({
                    where: {
                        status: {
                            [Op.in]: ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']
                        }
                    },
                    raw: true
                }),
                db.PaymentFinancialEvent
                    ? db.PaymentFinancialEvent.findAll({
                        attributes: ['paymentId', 'eventType', 'grossAmount', 'feeAmount', 'netCashAmount', 'cashDeltaAmount', 'eventDate', 'sourceMetadata'],
                        raw: true
                    }).catch(() => [])
                    : Promise.resolve([]),
                db.Subscription
                    ? db.Subscription.findAll({
                        attributes: ['id', 'psychologistId', 'plan', 'currentPeriodStart', 'currentPeriodEnd'],
                        raw: true
                    }).catch(() => [])
                    : Promise.resolve([])
            ]);

            const confByPaymentId = new Map();
            const credByPaymentId = new Map();
            const negPaymentIds = new Set();
            const messagingFeesByMonth = new Map();

            for (const ev of (financialEvents || [])) {
                if (ev.eventType === 'GATEWAY_CASH_MOVEMENT') {
                    const dp = extractDateParts(ev.eventDate);
                    const delta = Number(ev.cashDeltaAmount);
                    const fee = Math.abs(Number(ev.feeAmount ?? (Number.isFinite(delta) && delta < 0 ? delta : ev.grossAmount) ?? 0));
                    if (dp && fee > 0 && Number.isFinite(delta) && delta < 0) {
                        messagingFeesByMonth.set(dp.monthYear, subscriptionRevenue.round2((messagingFeesByMonth.get(dp.monthYear) || 0) + fee));
                    }
                    continue;
                }
                if (!ev.paymentId) continue;
                if (ev.eventType === 'PAYMENT_CONFIRMED') {
                    confByPaymentId.set(ev.paymentId, ev);
                } else if (ev.eventType === 'PAYMENT_CREDITED') {
                    credByPaymentId.set(ev.paymentId, ev);
                } else if (ev.eventType === 'REFUND' || ev.eventType === 'CHARGEBACK') {
                    negPaymentIds.add(ev.paymentId);
                }
            }

            const subById = new Map();
            const subByPsi = new Map();
            for (const s of (subscriptions || [])) {
                if (s.id) subById.set(s.id, s);
                if (s.psychologistId) subByPsi.set(s.psychologistId, s);
            }

            const mergedPayments = {};
            localPayments.forEach(p => {
                mergedPayments[p.id] = { ...p };
            });

            // 2. Complementa com dados paginados do Asaas quando API estiver ativa
            try {
                const asaasPayments = await this.fetchAsaasPaymentsPaginated();
                asaasPayments.forEach(p => {
                    const confDate = p.confirmedDate || p.clientPaymentDate || p.paymentDate || p.dateCreated;
                    if (!mergedPayments[p.id]) {
                        mergedPayments[p.id] = {
                            id: p.id,
                            value: p.value,
                            netValue: p.netValue,
                            billingType: p.billingType || 'UNDEFINED',
                            paymentDate: confDate,
                            creditDate: p.creditDate || null,
                            estimatedCreditDate: p.estimatedCreditDate || null,
                            dueDate: p.dueDate,
                            status: p.status,
                            subscriptionId: p.subscription || null
                        };
                    } else {
                        if (confDate && !confByPaymentId.has(p.id)) {
                            mergedPayments[p.id].paymentDate = confDate;
                        }
                        if (p.creditDate) mergedPayments[p.id].creditDate = p.creditDate;
                        if (p.estimatedCreditDate) mergedPayments[p.id].estimatedCreditDate = p.estimatedCreditDate;
                        if (p.status) mergedPayments[p.id].status = p.status;
                        if (p.billingType) mergedPayments[p.id].billingType = p.billingType;
                        if (p.netValue !== undefined && p.netValue !== null) mergedPayments[p.id].netValue = p.netValue;
                        if (!mergedPayments[p.id].subscriptionId && p.subscription) {
                            mergedPayments[p.id].subscriptionId = p.subscription;
                        }
                    }
                });
            } catch (asaasErr) {
                console.error("Aviso: Falha ao buscar histórico do Asaas, usando apenas banco local.", asaasErr);
            }

            const allPayments = Object.values(mergedPayments);
            const accrualByMonth = {};
            const weeklyAccrual = {};
            const cashByMonth = {};
            const weeklyCash = {};
            const pendingByMonth = {};
            const pendingItems = [];

            const parseMeta = (ev) => {
                if (!ev || ev.sourceMetadata == null) return null;
                if (typeof ev.sourceMetadata === 'string') {
                    try { return JSON.parse(ev.sourceMetadata); } catch (_) { return null; }
                }
                return typeof ev.sourceMetadata === 'object' ? ev.sourceMetadata : null;
            };

            const accumulateBucket = (bucketMap, weeklyMap, dateParts, payment, grossVal, netVal, feeVal) => {
                const { monthYear, day } = dateParts;
                if (!bucketMap[monthYear]) bucketMap[monthYear] = this.buildMonthlyBucket(monthYear);
                if (!weeklyMap[monthYear]) weeklyMap[monthYear] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

                const sub = (payment.subscriptionId && subById.get(payment.subscriptionId)) || (payment.psychologistId && subByPsi.get(payment.psychologistId)) || null;
                let monthsCovered = 1;
                if (sub?.currentPeriodStart && sub?.currentPeriodEnd) {
                    const pTime = new Date(dateParts.isoDate).getTime();
                    const sStart = new Date(sub.currentPeriodStart).getTime();
                    const sEnd = new Date(sub.currentPeriodEnd).getTime();
                    if (!Number.isNaN(pTime) && pTime >= (sStart - 3 * 86400000) && pTime <= sEnd) {
                        monthsCovered = subscriptionRevenue.computeMonthsFromDates(sub.currentPeriodStart, sub.currentPeriodEnd);
                    }
                }

                const bucket = bucketMap[monthYear];
                bucket.grossValue += grossVal;
                bucket.netValue += netVal > 0 ? netVal : grossVal;
                bucket.gatewayFees += Math.max(0, feeVal);
                bucket.count += 1;
                if (String(payment.billingType || '').toUpperCase() === 'PIX') bucket.pixCount += 1;
                else if (String(payment.billingType || '').toUpperCase() === 'CREDIT_CARD') bucket.cardCount += 1;
                bucket.distinctValues.add(subscriptionRevenue.round2(grossVal));

                if (monthsCovered > 1 && grossVal > 100) {
                    bucket.multiMonthCount += 1;
                    bucket.nonStandardPayments.push({ value: subscriptionRevenue.round2(grossVal), monthsCovered });
                } else if (Math.abs(grossVal - 99) >= 1 && grossVal > 99) {
                    bucket.nonStandardPayments.push({ value: subscriptionRevenue.round2(grossVal), monthsCovered });
                }

                const weekNum = Math.min(Math.ceil(day / 7), 5);
                if (weekNum >= 1 && weekNum <= 5) {
                    weeklyMap[monthYear][weekNum] += 1;
                }
            };

            allPayments.forEach(payment => {
                const confEv = confByPaymentId.get(payment.id);
                const credEv = credByPaymentId.get(payment.id);
                const confMeta = parseMeta(confEv);
                const grossVal = parseFloat(payment.value) || 0;

                const metaNet = confMeta?.netValue !== undefined && confMeta?.netValue !== null ? Number(confMeta.netValue) : NaN;
                const asaasNet = payment.netValue !== undefined && payment.netValue !== null ? Number(payment.netValue) : NaN;
                const credNet = credEv ? Number(credEv.netCashAmount) : NaN;

                const resolvedNet = Number.isFinite(credNet) && credNet > 0
                    ? credNet
                    : (Number.isFinite(asaasNet) && asaasNet > 0
                        ? asaasNet
                        : (Number.isFinite(metaNet) && metaNet > 0
                            ? metaNet
                            : (grossVal > 1.99 ? grossVal - 1.99 : grossVal)));
                const resolvedFee = subscriptionRevenue.round2(Math.max(0, grossVal - resolvedNet));

                // 1) Competência (data da confirmação/pagamento, sem misturar creditDate futuro/passado de cartão)
                const accrualParts = extractDateParts(confEv?.eventDate || payment.paymentDate || payment.dueDate || payment.createdAt);
                if (accrualParts) {
                    accumulateBucket(accrualByMonth, weeklyAccrual, accrualParts, payment, grossVal, resolvedNet, resolvedFee);
                }

                // 2) Caixa Real (apenas cobranças liquidadas, agrupadas pela data de crédito no Asaas)
                const statusUpper = String(payment.status || '').toUpperCase();
                const isSettled = Boolean(credEv) || (['RECEIVED', 'RECEIVED_IN_CASH'].includes(statusUpper) && !confEv);
                if (isSettled) {
                    const cashParts = extractDateParts(credEv?.eventDate || payment.creditDate || payment.paymentDate || payment.dueDate || payment.createdAt);
                    if (cashParts) {
                        const cashGross = credEv ? Number(credEv.grossAmount || grossVal) : grossVal;
                        const cashNet = Number.isFinite(credNet) && credNet > 0 ? credNet : resolvedNet;
                        const cashFee = credEv && credEv.feeAmount !== null && credEv.feeAmount !== undefined
                            ? Number(credEv.feeAmount)
                            : Math.max(0, cashGross - cashNet);
                        accumulateBucket(cashByMonth, weeklyCash, cashParts, payment, cashGross, cashNet, cashFee);
                    }
                } else if (statusUpper === 'CONFIRMED' && !negPaymentIds.has(payment.id)) {
                    const expectedCredit = payment.creditDate || payment.estimatedCreditDate || confMeta?.expectedCreditDate || null;
                    const expParts = extractDateParts(expectedCredit);
                    const expMk = expParts ? expParts.monthYear : 'A definir';
                    if (!pendingByMonth[expMk]) {
                        pendingByMonth[expMk] = { monthYear: expMk, count: 0, grossValue: 0, netValue: 0 };
                    }
                    pendingByMonth[expMk].count += 1;
                    pendingByMonth[expMk].grossValue = subscriptionRevenue.round2(pendingByMonth[expMk].grossValue + grossVal);
                    pendingByMonth[expMk].netValue = subscriptionRevenue.round2(pendingByMonth[expMk].netValue + resolvedNet);

                    pendingItems.push({
                        id: payment.id,
                        confirmedDate: accrualParts ? accrualParts.isoDate : null,
                        expectedCreditDate: expParts ? expParts.isoDate : null,
                        billingType: payment.billingType || 'CREDIT_CARD',
                        grossValue: subscriptionRevenue.round2(grossVal),
                        netValue: subscriptionRevenue.round2(resolvedNet)
                    });
                }
            });

            // Aplica taxas de mensageria Asaas (GATEWAY_CASH_MOVEMENT) em cada mês do Caixa Real
            for (const [mk, msgFee] of messagingFeesByMonth.entries()) {
                if (cashByMonth[mk]) {
                    cashByMonth[mk].messagingFees = subscriptionRevenue.round2(cashByMonth[mk].messagingFees + msgFee);
                }
            }

            const monthly = this.finalizeMonthlyList(accrualByMonth, false);
            const cashMonthly = this.finalizeMonthlyList(cashByMonth, true);

            const pendingMonthly = Object.values(pendingByMonth)
                .sort((a, b) => a.monthYear.localeCompare(b.monthYear));
            const pendingReceivables = {
                count: pendingItems.length,
                grossTotal: subscriptionRevenue.round2(pendingItems.reduce((acc, i) => acc + i.grossValue, 0)),
                netTotal: subscriptionRevenue.round2(pendingItems.reduce((acc, i) => acc + i.netValue, 0)),
                byMonth: pendingMonthly,
                items: pendingItems.sort((a, b) => String(a.expectedCreditDate || '9999').localeCompare(String(b.expectedCreditDate || '9999')))
            };

            return {
                monthly,
                weekly: weeklyAccrual,
                cashMonthly,
                cashWeekly: weeklyCash,
                pendingReceivables
            };
        } catch (error) {
            console.error("Erro no buildCashFlowData:", error);
            throw error;
        }
    }
    async getAsaasMRR() {
        const fetch = require('node-fetch');
        try {
            const ASAAS_API_URL = process.env.ASAAS_API_URL || 'https://sandbox.asaas.com/api/v3';
            const ASAAS_API_KEY = process.env.ASAAS_API_KEY;
            
            let allSubscriptions = [];
            let offset = 0;
            const limit = 100;
            let hasMore = true;

            while (hasMore) {
                const res = await fetch(`${ASAAS_API_URL}/subscriptions?limit=${limit}&offset=${offset}&status=ACTIVE`, {
                    headers: { 'access_token': ASAAS_API_KEY }
                });
                const data = await res.json();
                if (data && data.data) {
                    allSubscriptions = allSubscriptions.concat(data.data);
                    hasMore = data.hasMore;
                    offset += limit;
                } else {
                    hasMore = false;
                }
            }
            
            let overdueSubscriptions = new Set();
            let offsetOverdue = 0;
            let hasMoreOverdue = true;

            while (hasMoreOverdue) {
                const res = await fetch(`${ASAAS_API_URL}/payments?status=OVERDUE&limit=100&offset=${offsetOverdue}`, {
                    headers: { 'access_token': ASAAS_API_KEY }
                });
                const data = await res.json();
                if (data && data.data) {
                    data.data.forEach(p => {
                        if (p.subscription) overdueSubscriptions.add(p.subscription);
                    });
                    hasMoreOverdue = data.hasMore;
                    offsetOverdue += 100;
                } else {
                    hasMoreOverdue = false;
                }
            }
            
            let mrr = 0;
            allSubscriptions.forEach(sub => {
                if (!overdueSubscriptions.has(sub.id)) {
                    mrr += sub.value;
                }
            });
            return mrr;
        } catch (error) {
            console.error("Erro ao buscar MRR no Asaas:", error);
            return 0;
        }
    }
}

module.exports = new CashFlowService();
