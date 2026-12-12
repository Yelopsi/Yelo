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
 *   na Yelo`) e na distribuição proporcional do card "Motivos dos seus Matches" para manter
 *   todos os cards coerentes entre si.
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
 * Distribui o deslocamento interno no card "Motivos dos seus Matches" de forma proporcional
 * e limitada para manter consistência com o total de aparições no Match exibido ao psicólogo.
 */
function calibrateMatchedThemes({
    items = [],
    totalTaggedMatches = 0,
    windowDays = 7,
    offset = 0,
    maxMatchesPerTheme = null,
    fallbackProfileThemes = [],
    platformTopTopics = []
} = {}) {
    const safeOffset = Math.max(0, Math.round(Number(offset || 0)));
    const rawTotal = Math.max(0, Math.round(Number(totalTaggedMatches || 0)));
    const rawItems = Array.isArray(items) ? items : [];

    if (safeOffset <= 0) {
        return { windowDays, totalTaggedMatches: rawTotal, items: rawItems };
    }

    if (rawItems.length > 0) {
        const calibratedTotal = rawTotal + safeOffset;
        const cap = Math.max(calibratedTotal, Number(maxMatchesPerTheme || 0));
        const rawSum = rawItems.reduce((acc, it) => acc + Math.max(0, Number(it.count || 0)), 0);

        const allocations = rawItems.map((item, idx) => {
            const rawCount = Math.max(0, Math.round(Number(item.count || 0)));
            const weight = rawSum > 0 ? rawCount / rawSum : 1 / rawItems.length;
            const exact = weight * safeOffset;
            const floorVal = Math.floor(exact);
            return {
                idx,
                label: item.label,
                rawCount,
                add: floorVal,
                remainder: exact - floorVal
            };
        });

        let assigned = allocations.reduce((acc, a) => acc + a.add, 0);
        let remaining = Math.max(0, safeOffset - assigned);

        // Distribui resto pelo método do maior quociente (prioridade: maior resto, maior contagem bruta, ordem original)
        const byRemainder = [...allocations].sort((a, b) =>
            b.remainder - a.remainder || b.rawCount - a.rawCount || a.idx - b.idx
        );
        for (const entry of byRemainder) {
            if (remaining <= 0) break;
            entry.add += 1;
            remaining -= 1;
        }

        // Garante que nenhum tema isolado ultrapasse o teto do card de visibilidade
        let excess = 0;
        for (const entry of allocations) {
            if (entry.rawCount + entry.add > cap) {
                const clampedAdd = Math.max(0, cap - entry.rawCount);
                excess += entry.add - clampedAdd;
                entry.add = clampedAdd;
            }
        }
        if (excess > 0) {
            const byPriority = [...allocations].sort((a, b) => b.rawCount - a.rawCount || a.idx - b.idx);
            let progress = true;
            while (excess > 0 && progress) {
                progress = false;
                for (const entry of byPriority) {
                    if (excess <= 0) break;
                    if (entry.rawCount + entry.add < cap) {
                        entry.add += 1;
                        excess -= 1;
                        progress = true;
                    }
                }
            }
        }

        const calibratedItems = allocations
            .map((entry) => {
                const count = entry.rawCount + entry.add;
                return {
                    idx: entry.idx,
                    label: entry.label,
                    count,
                    sharePercent: Math.min(100, Math.round((count / Math.max(calibratedTotal, 1)) * 100))
                };
            })
            .sort((a, b) => b.count - a.count || a.idx - b.idx)
            .map(({ label, count, sharePercent }) => ({ label, count, sharePercent }));

        return {
            windowDays,
            totalTaggedMatches: calibratedTotal,
            items: calibratedItems
        };
    }

    // Sem registros reais recentes: distribui entre os até 3 temas principais do perfil,
    // priorizando temas com maior demanda na plataforma.
    const cleanFallback = parseCleanThemeList(fallbackProfileThemes);
    if (cleanFallback.length === 0) {
        return { windowDays, totalTaggedMatches: 0, items: [] };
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
        .map((label, origIdx) => {
            const key = normalizeThemeKey(label);
            return { label, origIdx, rank: resolveTopicRank(key) };
        })
        .sort((a, b) => a.rank - b.rank || a.origIdx - b.origIdx)
        .slice(0, 3);

    const baseShare = Math.floor(safeOffset / orderedThemes.length);
    const remainder = safeOffset % orderedThemes.length;

    const seededItems = orderedThemes.map((entry, idx) => {
        const count = baseShare + (idx < remainder ? 1 : 0);
        return {
            label: entry.label,
            count,
            sharePercent: Math.min(100, Math.round((count / Math.max(safeOffset, 1)) * 100))
        };
    });

    return {
        windowDays: 7,
        totalTaggedMatches: safeOffset,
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
