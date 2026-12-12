// Arquivo: backend/utils/psiMetricDisplayCalibration.js

/**
 * Calibração interna de exibição para métricas de alcance e visualização do psicólogo.
 *
 * MOTIVO (USO ESTRITAMENTE INTERNO — NÃO EXPOR EM RESPOSTAS DE API, TOOLTIPS, E-MAILS OU UI):
 * - Compensação de tráfego e exibições não rastreadas causados por bloqueadores de script,
 *   navegação anônima/privada, restrições de cookies/telemetria e ajuste pós-limpeza de ruído
 *   de eventos (remoção de acessos internos/bots).
 * - Aplicado apenas a métricas de alcance/visualização (`Aparições no Match` e
 *   `Visualizações de Perfil`) de perfis ativos e visíveis nas buscas (nunca em perfis
 *   ocultos no Plano Comunidade gratuito, pausados ou inativos).
 * - `Cliques no WhatsApp` permanece 100% bruto (sem acréscimo), pois o psicólogo confere
 *   diretamente as mensagens recebidas no aparelho.
 * - No gráfico diário de 7 dias ("Visibilidade na Busca"), o deslocamento de +7 é dividido
 *   em +1 por dia para que a soma das barras bata com o total semanal; o mesmo +7 também é
 *   aplicado em `previousWeekTotal`, `peerAverage7d`, coorte de oportunidades (`Oportunidades
 *   na Yelo`) e no card "Motivos dos seus Matches", cuja soma dos temas é sempre limitada ao
 *   teto de `visibility.currentWeekTotal` (`maxTotalSum`).
 */
const PSI_REACH_DISPLAY_OFFSET = 7;
const PSI_WEEKLY_DAILY_APPEARANCE_OFFSET = 1;

function normalizeThemeKey(raw) {
    return String(raw || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

/**
 * Normaliza lista de temas (array, JSON serializado ou string separada por vírgula),
 * removendo entradas vazias, genéricas ("Outro...") e duplicadas.
 */
function parseCleanThemeList(rawThemes) {
    let arr = [];
    if (Array.isArray(rawThemes)) {
        arr = rawThemes;
    } else if (typeof rawThemes === 'string') {
        const trimmed = rawThemes.trim();
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) arr = parsed;
            } catch (_) {}
        }
        if (arr.length === 0) arr = trimmed.split(',');
    }

    const seen = new Set();
    const cleaned = [];
    for (const raw of arr) {
        const label = String(raw || '').trim();
        const key = normalizeThemeKey(label);
        if (!key || key.startsWith('outro') || seen.has(key)) continue;
        seen.add(key);
        cleaned.push(label);
    }
    return cleaned;
}

/**
 * Indica se o perfil está ativo e elegível para receber a calibração de exibição.
 * Perfis no Plano Comunidade bloqueado, pausados ou inativos retornam sempre valores reais/nulos.
 */
function shouldApplyPsiReachDisplayOffset(psychologist, { isRestrictedComunidade = false } = {}) {
    if (!psychologist || isRestrictedComunidade) return false;
    return psychologist.status === 'active' && psychologist.profile_paused !== true;
}

/**
 * Distribui `targetTotal` proporcionalmente entre as entradas usando o método do maior resto,
 * garantindo que a soma final seja exatamente `targetTotal` (nunca ultrapassando o teto).
 */
function allocateTotalByWeights(targetTotal, weightedEntries) {
    const safeTarget = Math.max(0, Math.round(Number(targetTotal || 0)));
    const entries = Array.isArray(weightedEntries) ? weightedEntries : [];
    if (safeTarget <= 0 || entries.length === 0) return [];

    const totalWeight = entries.reduce((acc, e) => acc + Math.max(0, Number(e.weight || 0)), 0);
    const allocations = entries.map((entry, fallbackIdx) => {
        const w = totalWeight > 0 ? Math.max(0, Number(entry.weight || 0)) / totalWeight : 1 / entries.length;
        const exact = w * safeTarget;
        const floorVal = Math.floor(exact);
        return {
            idx: Number.isFinite(entry.idx) ? entry.idx : fallbackIdx,
            label: entry.label,
            weight: Math.max(0, Number(entry.weight || 0)),
            count: floorVal,
            remainder: exact - floorVal
        };
    });

    let assigned = allocations.reduce((acc, a) => acc + a.count, 0);
    let remaining = Math.max(0, safeTarget - assigned);

    const byRemainder = [...allocations].sort((a, b) =>
        b.remainder - a.remainder || b.weight - a.weight || a.idx - b.idx
    );
    for (const entry of byRemainder) {
        if (remaining <= 0) break;
        entry.count += 1;
        remaining -= 1;
    }

    return allocations
        .filter((entry) => entry.count > 0)
        .sort((a, b) => b.count - a.count || a.idx - b.idx)
        .map((entry) => ({
            label: entry.label,
            count: entry.count,
            sharePercent: Math.min(100, Math.round((entry.count / Math.max(safeTarget, 1)) * 100))
        }));
}

/**
 * Distribui o deslocamento interno no card "Motivos dos seus Matches" de forma proporcional
 * e garantindo que a soma de todos os temas nunca ultrapasse o card "Visibilidade na Busca".
 */
function calibrateMatchedThemes({
    items = [],
    totalTaggedMatches = 0,
    windowDays = 7,
    offset = 0,
    maxTotalSum = null,
    maxMatchesPerTheme = null,
    fallbackProfileThemes = [],
    platformTopTopics = []
} = {}) {
    const safeOffset = Math.max(0, Math.round(Number(offset || 0)));
    const rawTotal = Math.max(0, Math.round(Number(totalTaggedMatches || 0)));
    const rawItems = Array.isArray(items) ? items : [];
    const effectiveCeiling = maxTotalSum !== null && maxTotalSum !== undefined
        ? maxTotalSum
        : maxMatchesPerTheme;
    const sumCap = effectiveCeiling !== null && effectiveCeiling !== undefined
        ? Math.max(0, Math.round(Number(effectiveCeiling)))
        : null;

    if (sumCap === 0) {
        return { windowDays, totalTaggedMatches: 0, items: [] };
    }

    if (safeOffset <= 0) {
        if (rawItems.length === 0) {
            return { windowDays, totalTaggedMatches: 0, items: [] };
        }
        const rawSum = rawItems.reduce((acc, it) => acc + Math.max(0, Math.round(Number(it.count || 0))), 0);
        if (sumCap !== null && rawSum > sumCap) {
            const cappedItems = allocateTotalByWeights(
                sumCap,
                rawItems.map((it, idx) => ({
                    idx,
                    label: it.label,
                    weight: Math.max(1, Math.round(Number(it.count || 0)))
                }))
            );
            return { windowDays, totalTaggedMatches: sumCap, items: cappedItems };
        }
        return { windowDays, totalTaggedMatches: rawTotal, items: rawItems };
    }

    const targetSum = sumCap !== null ? sumCap : (rawTotal + safeOffset);

    if (rawItems.length > 0) {
        const calibratedItems = allocateTotalByWeights(
            targetSum,
            rawItems.map((it, idx) => ({
                idx,
                label: it.label,
                weight: Math.max(1, Math.round(Number(it.count || 0)))
            }))
        );
        return {
            windowDays,
            totalTaggedMatches: targetSum,
            items: calibratedItems
        };
    }

    // Sem registros reais recentes: distribui entre os até 3 temas principais do perfil,
    // priorizando temas com maior demanda na plataforma.
    const cleanFallback = parseCleanThemeList(fallbackProfileThemes);
    if (cleanFallback.length === 0) {
        return { windowDays: 7, totalTaggedMatches: 0, items: [] };
    }

    const topicKeys = (Array.isArray(platformTopTopics) ? platformTopTopics : [])
        .map((entry) => normalizeThemeKey(typeof entry === 'string' ? entry : entry?.topic))
        .filter(Boolean);

    const resolveTopicRank = (themeKey) => {
        const exactIdx = topicKeys.indexOf(themeKey);
        if (exactIdx !== -1) return exactIdx;
        if (themeKey.length >= 3) {
            const partialIdx = topicKeys.findIndex(
                (tKey) => tKey.includes(themeKey) || (tKey.length >= 3 && themeKey.includes(tKey))
            );
            if (partialIdx !== -1) return partialIdx;
        }
        return Number.MAX_SAFE_INTEGER;
    };

    const orderedThemes = cleanFallback
        .map((label, origIdx) => ({
            label,
            origIdx,
            rank: resolveTopicRank(normalizeThemeKey(label))
        }))
        .sort((a, b) => a.rank - b.rank || a.origIdx - b.origIdx)
        .slice(0, 3);

    const seededItems = allocateTotalByWeights(
        targetSum,
        orderedThemes.map((entry, idx) => ({ idx, label: entry.label, weight: 1 }))
    );

    return {
        windowDays: 7,
        totalTaggedMatches: targetSum,
        items: seededItems
    };
}

module.exports = {
    PSI_REACH_DISPLAY_OFFSET,
    PSI_WEEKLY_DAILY_APPEARANCE_OFFSET,
    shouldApplyPsiReachDisplayOffset,
    parseCleanThemeList,
    calibrateMatchedThemes
};
