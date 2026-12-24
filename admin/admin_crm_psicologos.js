window.initializePage = function () {
    const API_BASE_URL = window.API_BASE_URL || '';
    const token = localStorage.getItem('Yelo_token');

    function getAdminAuthToken() {
        const adminTok = localStorage.getItem('Yelo_token_admin');
        if (adminTok && adminTok !== 'cookie_auth_active' && adminTok !== 'null' && adminTok !== 'undefined') return adminTok;
        const mainTok = localStorage.getItem('Yelo_token');
        if (mainTok && mainTok !== 'cookie_auth_active' && mainTok !== 'null' && mainTok !== 'undefined') return mainTok;
        return adminTok || mainTok || '';
    }

    function buildAdminHeaders(extra = {}) {
        const headers = { ...extra };
        const resolved = getAdminAuthToken();
        if (resolved && resolved !== 'cookie_auth_active') {
            headers['Authorization'] = `Bearer ${resolved}`;
        }
        return headers;
    }

    const SENT_ACTION_TTL_MS = 30000;
    window.__sendingPendingActionKeys = window.__sendingPendingActionKeys || new Set();
    window.__sentPendingActionKeys = window.__sentPendingActionKeys || new Map();

    function cleanupExpiredSentActionKeys() {
        const nowTs = Date.now();
        if (!window.__sentPendingActionKeys) return;
        for (const [k, ts] of window.__sentPendingActionKeys.entries()) {
            if (nowTs - ts > SENT_ACTION_TTL_MS) {
                window.__sentPendingActionKeys.delete(k);
            }
        }
    }

    function removePendingActionRow(actionKey) {
        if (window.__pendingActionsMap) {
            window.__pendingActionsMap.delete(actionKey);
        }
        if (Array.isArray(window.__pendingActionsList)) {
            window.__pendingActionsList = window.__pendingActionsList.filter(a => {
                const k = a.followUpId ? `${a.id}_${a.actionType}_${a.followUpId}` : `${a.id}_${a.actionType}`;
                return k !== actionKey;
            });
        }
        if (tableBody) {
            const escapedKey = (typeof CSS !== 'undefined' && CSS.escape)
                ? CSS.escape(actionKey)
                : actionKey.replace(/"/g, '\\"');
            const rowEl = tableBody.querySelector(`tr[data-action-key="${escapedKey}"]`);
            if (rowEl) rowEl.remove();

            const remaining = tableBody.querySelectorAll('tr[data-action-key]').length;
            const infoEl = document.getElementById('pagination-info');
            if (infoEl) infoEl.textContent = `Mostrando ${remaining} ações`;
            if (remaining === 0 && tableBody.querySelectorAll('tr').length === 0) {
                tableBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 40px; color: var(--cinza-texto);">Nenhuma ação pendente! 🎉</td></tr>`;
            }
        }
    }

    if (window.__crmPendingVisHandler) {
        document.removeEventListener('visibilitychange', window.__crmPendingVisHandler);
    }
    window.__crmPendingVisHandler = function () {
        if (document.hidden || !window.__crmNeedsPendingSync) return;
        const statusEl = document.getElementById('crm-status-psi');
        if (statusEl && (statusEl.value === 'pending_actions' || statusEl.value === 'low_performance' || statusEl.value.startsWith('pending_'))) {
            window.__crmNeedsPendingSync = false;
            fetchAndRenderPsis(window.currentCrmPage || 1);
        }
    };
    document.addEventListener('visibilitychange', window.__crmPendingVisHandler);

    const tableBody = document.getElementById('crm-psis-body');
    const tableHead = document.getElementById('crm-table-head') || document.querySelector('.tabela-gerenciamento thead');
    const searchInput = document.getElementById('crm-search-psi');
    const statusInput = document.getElementById('crm-status-psi');

    let searchTimeout;
    let psisDataCache = [];
    let isVipFilterActive = false;
    let isNotAnalyzedFilterActive = false;

    // Renderiza a setinha e badge de comparação com os 30 dias anteriores (em pontos percentuais)
    function renderMetricDiff(el, diff, prevRate) {
        if (!el) return;
        if (diff === undefined || diff === null || isNaN(diff)) {
            el.innerHTML = '';
            return;
        }

        const diffPct = (diff * 100).toFixed(1);
        const numDiff = parseFloat(diffPct);
        const prevPct = prevRate !== undefined && !isNaN(prevRate) ? (prevRate * 100).toFixed(1) : null;
        const prevText = prevPct !== null ? ` (30d ant: ${prevPct}%)` : '';

        if (numDiff > 0) {
            el.innerHTML = `
                <span style="background: rgba(52, 211, 153, 0.15); color: #34d399; padding: 2px 6px; border-radius: 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;" title="Melhorou ${diffPct} p.p. em relação aos 30 dias anteriores${prevText}">
                    <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>
                    +${diffPct} p.p.
                </span>
            `;
        } else if (numDiff < 0) {
            el.innerHTML = `
                <span style="background: rgba(248, 113, 113, 0.15); color: #f87171; padding: 2px 6px; border-radius: 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;" title="Piorou ${Math.abs(numDiff)} p.p. em relação aos 30 dias anteriores${prevText}">
                    <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                    ${diffPct} p.p.
                </span>
            `;
        } else {
            el.innerHTML = `
                <span style="background: rgba(255, 255, 255, 0.08); color: rgba(255, 255, 255, 0.7); padding: 2px 6px; border-radius: 6px; font-weight: 500; display: inline-flex; align-items: center; gap: 3px;" title="Estável em relação aos 30 dias anteriores${prevText}">
                    <span style="font-weight: bold; line-height: 1;">=</span> 0.0 p.p.
                </span>
            `;
        }
    }

    // Renderiza a setinha e badge de variação de MRR (em % vs 30 dias atrás)
    function renderMrrDiff(el, mrrDiffRate, mrrDiff, prevMrr) {
        if (!el) return;
        if (mrrDiffRate === undefined || mrrDiffRate === null || isNaN(mrrDiffRate)) {
            el.innerHTML = 'tempo real';
            return;
        }
        const pctStr = (mrrDiffRate * 100).toFixed(1);
        const numPct = parseFloat(pctStr);
        const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        const prevText = prevMrr !== undefined && !isNaN(prevMrr) ? ` (há 30d: ${fmt(prevMrr)})` : '';
        const diffSign = mrrDiff > 0 ? '+' : '';

        if (numPct > 0) {
            el.innerHTML = `
                <span style="background: rgba(52, 211, 153, 0.15); color: #34d399; padding: 2px 6px; border-radius: 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;" title="Subiu ${diffSign}${fmt(mrrDiff)} em relação a 30 dias atrás${prevText}">
                    <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>
                    +${pctStr}%
                </span>
            `;
        } else if (numPct < 0) {
            el.innerHTML = `
                <span style="background: rgba(248, 113, 113, 0.15); color: #f87171; padding: 2px 6px; border-radius: 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;" title="Caiu ${fmt(Math.abs(mrrDiff))} em relação a 30 dias atrás${prevText}">
                    <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                    ${pctStr}%
                </span>
            `;
        } else {
            el.innerHTML = `
                <span style="background: rgba(255, 255, 255, 0.08); color: rgba(255, 255, 255, 0.7); padding: 2px 6px; border-radius: 6px; font-weight: 500; display: inline-flex; align-items: center; gap: 3px;" title="Estável em relação a 30 dias atrás${prevText}">
                    <span style="font-weight: bold; line-height: 1;">=</span> 0.0%
                </span>
            `;
        }
    }

    // Fetch Advanced KPIs for Header (MRR, Activation, Retention) nos últimos 30 dias com comparativo
    async function loadAdvancedKpis() {
        try {
            const [founderRes, statsRes] = await Promise.all([
                fetch(`${API_BASE_URL}/api/admin/founder-metrics`, { headers: { 'Authorization': `Bearer ${token}` } }),
                fetch(`${API_BASE_URL}/api/admin/stats`, { headers: { 'Authorization': `Bearer ${token}` } })
            ]);

            if (founderRes.ok) {
                const data = await founderRes.json();
                const metrics = data.metrics || {};

                // 0. Variação de MRR vs 30 dias atrás
                const mrrDiffEl = document.getElementById('crm-mrr-diff');
                const mrrTooltip = document.getElementById('tooltip-mrr');
                renderMrrDiff(mrrDiffEl, metrics.mrrDiffRate, metrics.mrrDiff, metrics.prevMRR);
                if (mrrTooltip && metrics.prevMRR !== undefined) {
                    const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                    const diffVal = Number(metrics.mrrDiff || 0);
                    const diffLabel = `${diffVal > 0 ? '+' : ''}${fmt(diffVal)}`;
                    mrrTooltip.setAttribute('data-tooltip', `MRR em tempo real das assinaturas pagantes ativas. Há 30 dias: ${fmt(metrics.prevMRR)} (${diffLabel} nos últimos 30d).`);
                }

                // 1. Ativação (30 dias vs 30 dias anteriores)
                const activationEl = document.getElementById('crm-activation');
                const activationDiffEl = document.getElementById('crm-activation-diff');
                const activationTooltip = document.getElementById('tooltip-activation');
                if (activationEl && metrics.activationRate !== undefined) {
                    const actPct = (metrics.activationRate * 100).toFixed(1);
                    activationEl.innerText = `${actPct}%`;
                    renderMetricDiff(activationDiffEl, metrics.activationDiff, metrics.prevActivationRate);
                    if (activationTooltip && metrics.activationTotal !== undefined) {
                        const prevPct = (metrics.prevActivationRate !== undefined) ? (metrics.prevActivationRate * 100).toFixed(1) : '0.0';
                        activationTooltip.setAttribute('data-tooltip', `${metrics.activationActive || 0} de ${metrics.activationTotal || 0} psicólogos cadastrados nos últimos 30 dias (${actPct}%) ativaram o perfil (exclui pendentes <24h). 30d anteriores: ${prevPct}%.`);
                    }
                }

                // 2. Retenção Pós-Trial (30 dias vs 30 dias anteriores)
                const retentionEl = document.getElementById('crm-retention');
                const retentionDiffEl = document.getElementById('crm-retention-diff');
                const postTrialTooltip = document.getElementById('tooltip-post-trial');
                if (retentionEl) {
                    const postTrialPct = (metrics.postTrialRetentionRate !== undefined)
                        ? (metrics.postTrialRetentionRate * 100).toFixed(1)
                        : '0.0';
                    retentionEl.innerText = `${postTrialPct}%`;
                    renderMetricDiff(retentionDiffEl, metrics.postTrialDiff, metrics.prevPostTrialRetentionRate);
                    if (postTrialTooltip) {
                        const totalBase = metrics.postTrialTotal !== undefined ? metrics.postTrialTotal : ((metrics.payingUsers || 0) + (metrics.postTrialChurn30d || 0));
                        const paying = metrics.postTrialPaying !== undefined ? metrics.postTrialPaying : (metrics.payingUsers || 0);
                        const churn30 = metrics.postTrialChurn30d !== undefined ? metrics.postTrialChurn30d : Math.max(0, totalBase - paying);
                        const prevPct = (metrics.prevPostTrialRetentionRate !== undefined) ? (metrics.prevPostTrialRetentionRate * 100).toFixed(1) : '--';
                        postTrialTooltip.setAttribute('data-tooltip', `${paying} de ${totalBase} pagantes expostos nos últimos 30 dias (${postTrialPct}%) seguem ativos (${churn30} saída(s) no período). 30d anteriores: ${prevPct}%.`);
                    }
                }

                // 3. Renovação de Mensalidade (30 dias vs 30 dias anteriores)
                const renewalEl = document.getElementById('crm-renewal-rate');
                const renewalDiffEl = document.getElementById('crm-renewal-diff');
                const renewalTooltip = document.getElementById('tooltip-renewal');
                if (renewalEl) {
                    const renewalPct = (metrics.renewalRate !== undefined)
                        ? (metrics.renewalRate * 100).toFixed(1)
                        : '0.0';
                    renewalEl.innerText = `${renewalPct}%`;
                    renderMetricDiff(renewalDiffEl, metrics.renewalDiff, metrics.prevRenewalRate);
                    if (renewalTooltip && metrics.eligibleForRenewal !== undefined) {
                        const prevPct = (metrics.prevRenewalRate !== undefined) ? (metrics.prevRenewalRate * 100).toFixed(1) : '--';
                        renewalTooltip.setAttribute('data-tooltip', `${metrics.renewedUsers || 0} de ${metrics.eligibleForRenewal || 0} ciclos vencidos nos últimos 30 dias (${renewalPct}%) foram renovados. 30d anteriores: ${prevPct}%.`);
                    }
                }
            }

            if (statsRes.ok) {
                const stats = await statsRes.json();
                // MRR (espelhando a lógica e valor do admin_visao_geral)
                const mrrEl = document.getElementById('crm-mrr');
                if (mrrEl) {
                    mrrEl.innerText = Number(stats.mrr || 0).toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL'
                    });
                }
            }
        } catch (e) {
            console.error('Erro ao carregar KPIs avançados:', e);
        }
    }
    loadAdvancedKpis();

    document.querySelectorAll('.crm-pill').forEach(btn => {
        btn.addEventListener('click', (e) => {
            window.filterByKpi(e.currentTarget.dataset.filter);
        });
    });

    window.filterByKpi = function (filterVal) {
        // Atualiza Pills
        document.querySelectorAll('.crm-pill').forEach(b => b.classList.remove('active'));
        const pill = document.querySelector(`.crm-pill[data-filter="${filterVal}"]`);
        if (pill) pill.classList.add('active');

        // Atualiza Cards
        document.querySelectorAll('.kpi-card').forEach(c => c.classList.remove('active'));
        const card = document.querySelector(`.kpi-card[data-kpi="${filterVal}"]`);
        if (card) card.classList.add('active');

        isVipFilterActive = false;
        isNotAnalyzedFilterActive = false;
        statusInput.value = '';

        if (filterVal === 'vip') isVipFilterActive = true;
        else if (filterVal === 'not_analyzed') isNotAnalyzedFilterActive = true;
        else statusInput.value = filterVal;

        fetchAndRenderPsis(1);

        // Scroll suave para a tabela
        document.querySelector('.tabela-container')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    window.currentCrmPage = 1;

    // Define período padrão de 30 dias (de 30 dias atrás até hoje)
    const endDef = new Date();
    const startDef = new Date();
    startDef.setDate(endDef.getDate() - 30);
    const fmtYMD = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const defaultStartDate = fmtYMD(startDef);
    const defaultEndDate = fmtYMD(endDef);

    const inputStart = document.getElementById('crm-date-start');
    const inputEnd = document.getElementById('crm-date-end');

    if (inputStart && !inputStart.value) {
        inputStart.value = defaultStartDate;
    }
    if (inputEnd && !inputEnd.value) {
        inputEnd.value = defaultEndDate;
    }

    function syncCrmDatePickers() {
        if (inputStart) {
            if (!inputStart.value) inputStart.value = defaultStartDate;
            if (inputStart._flatpickr && (!inputStart._flatpickr.selectedDates || inputStart._flatpickr.selectedDates.length === 0)) {
                inputStart._flatpickr.setDate(inputStart.value || defaultStartDate, false);
            }
        }
        if (inputEnd) {
            if (!inputEnd.value) inputEnd.value = defaultEndDate;
            if (inputEnd._flatpickr && (!inputEnd._flatpickr.selectedDates || inputEnd._flatpickr.selectedDates.length === 0)) {
                inputEnd._flatpickr.setDate(inputEnd.value || defaultEndDate, false);
            }
        }
    }
    syncCrmDatePickers();
    setTimeout(syncCrmDatePickers, 100);
    setTimeout(syncCrmDatePickers, 300);
    setTimeout(syncCrmDatePickers, 600);

    document.getElementById('crm-per-page')?.addEventListener('change', () => fetchAndRenderPsis(1));
    document.getElementById('crm-date-start')?.addEventListener('change', () => fetchAndRenderPsis(1));
    document.getElementById('crm-date-end')?.addEventListener('change', () => fetchAndRenderPsis(1));

    document.getElementById('btn-prev-page')?.addEventListener('click', () => {
        if (window.currentCrmPage > 1) fetchAndRenderPsis(window.currentCrmPage - 1);
    });
    document.getElementById('btn-next-page')?.addEventListener('click', () => {
        fetchAndRenderPsis(window.currentCrmPage + 1);
    });

    // --- SORTING LOGIC ---
    let currentSortColumn = '';
    let currentSortOrder = 'asc';
    let currentTableMode = 'standard';

    function updateTableHeaders(mode) {
        if (currentTableMode === mode && tableHead && tableHead.innerHTML.trim() !== '') return;
        currentTableMode = mode;
        if (!tableHead) return;

        if (mode === 'pending_actions') {
            tableHead.innerHTML = `
                <tr>
                    <th style="min-width: 180px;">Profissional</th>
                    <th>Status da Ação</th>
                    <th>Motivo do Contato</th>
                    <th>Data / Previsão</th>
                    <th>Plano</th>
                    <th style="text-align: right; min-width: 140px;">Ações CS</th>
                </tr>
            `;
        } else {
            tableHead.innerHTML = `
                <tr>
                    <th class="sortable" data-sort="nome" style="cursor: pointer; user-select: none;" title="Clique para ordenar">Profissional <span class="sort-icon" style="font-size: 0.8rem; color: #94a3b8; margin-left: 5px;">${currentSortColumn === 'nome' ? (currentSortOrder === 'asc' ? ' ↑' : ' ↓') : ''}</span></th>
                    <th class="sortable" data-sort="status" style="cursor: pointer; user-select: none;" title="Clique para ordenar">Status / Plano <span class="sort-icon" style="font-size: 0.8rem; color: #94a3b8; margin-left: 5px;">${currentSortColumn === 'status' ? (currentSortOrder === 'asc' ? ' ↑' : ' ↓') : ''}</span></th>
                    <th class="sortable" data-sort="score" style="cursor: pointer; user-select: none;" title="Clique para ordenar">Força do Perfil <span class="sort-icon" style="font-size: 0.8rem; color: #94a3b8; margin-left: 5px;">${currentSortColumn === 'score' ? (currentSortOrder === 'asc' ? ' ↑' : ' ↓') : ''}</span></th>
                    <th class="sortable" data-sort="utm_source" style="cursor: pointer; user-select: none;" title="Clique para ordenar">Origem (UTM) <span class="sort-icon" style="font-size: 0.8rem; color: #94a3b8; margin-left: 5px;">${currentSortColumn === 'utm_source' ? (currentSortOrder === 'asc' ? ' ↑' : ' ↓') : ''}</span></th>
                    <th class="sortable" data-sort="createdAt" style="cursor: pointer; user-select: none;" title="Clique para ordenar">Data de Inscrição <span class="sort-icon" style="font-size: 0.8rem; color: #94a3b8; margin-left: 5px;">${currentSortColumn === 'createdAt' ? (currentSortOrder === 'asc' ? ' ↑' : ' ↓') : ''}</span></th>
                    <th style="text-align: right; min-width: 140px;">Ações CS</th>
                </tr>
            `;
        }
    }

    if (tableHead) {
        tableHead.addEventListener('click', (e) => {
            const th = e.target.closest('th.sortable');
            if (!th) return;

            const column = th.dataset.sort;
            if (!column) return;

            if (currentSortColumn === column) {
                currentSortOrder = currentSortOrder === 'asc' ? 'desc' : 'asc';
            } else {
                currentSortColumn = column;
                currentSortOrder = 'asc';
            }

            // Update icons
            tableHead.querySelectorAll('th.sortable .sort-icon').forEach(icon => icon.textContent = '');
            const icon = th.querySelector('.sort-icon');
            if (icon) icon.textContent = currentSortOrder === 'asc' ? ' ↑' : ' ↓';

            // Sort data cache
            psisDataCache.sort((a, b) => {
                let valA = a[column];
                let valB = b[column];

                if (column === 'score') {
                    valA = window.calculateProfileHealth ? window.calculateProfileHealth(a).score : 0;
                    valB = window.calculateProfileHealth ? window.calculateProfileHealth(b).score : 0;
                } else if (column === 'xp') {
                    valA = a.xp || 0;
                    valB = b.xp || 0;
                } else if (column === 'status') {
                    valA = (a.status || '') + (a.plano || '');
                    valB = (b.status || '') + (b.plano || '');
                } else if (column === 'createdAt') {
                    valA = new Date(a.createdAt || 0).getTime();
                    valB = new Date(b.createdAt || 0).getTime();
                } else if (typeof valA === 'string') {
                    valA = valA.toLowerCase();
                    valB = (valB || '').toLowerCase();
                }

                if (valA < valB) return currentSortOrder === 'asc' ? -1 : 1;
                if (valA > valB) return currentSortOrder === 'asc' ? 1 : -1;
                return 0;
            });

            renderTable(psisDataCache);
        });
    }

    // Handle auto search from other pages
    const autoSearchName = localStorage.getItem('autoSearchPsiName');
    if (autoSearchName && searchInput) {
        searchInput.value = autoSearchName;
    }

    searchInput.addEventListener('keyup', () => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => fetchAndRenderPsis(1), 500);
    });

    async function fetchAndRenderPsis(page = 1) {
        if (!tableBody) return;
        tableBody.innerHTML = `<tr><td colspan="6" class="loading-row" style="text-align: center; padding: 40px; color: var(--cinza-texto);"><span class="loading-spinner-sm"></span> Carregando CRM...</td></tr>`;

        const searchTerm = searchInput.value;
        const status = statusInput.value;
        const futureBar = document.getElementById('crm-future-followups-bar');

        if (status === 'pending_actions') {
            loadFutureCopilotFollowUps();
        } else if (futureBar) {
            futureBar.style.display = 'none';
        }

        // NOVO LÓGICA PARA FOLLOW-UPS
        if (status === 'pending_actions' || status === 'pending_paid_churn' || status === 'pending_expiring_trial' || status === 'pending_incomplete') {
            try {
                const response = await fetch(`${API_BASE_URL}/api/admin/pending-actions?_t=${Date.now()}`, {
                    headers: buildAdminHeaders(),
                    credentials: 'include',
                    cache: 'no-store'
                });
                if (!response.ok) throw new Error('Falha ao buscar pendências.');
                const pendingData = await response.json();
                let actionsArray = pendingData.pendingActions || pendingData;

                if (status === 'pending_paid_churn') {
                    actionsArray = actionsArray.filter(a => ['paid_churn', 'billing_feedback', 'churn'].includes(a.actionType));
                } else if (status === 'pending_expiring_trial') {
                    actionsArray = actionsArray.filter(a => a.actionType === 'expiring_trial');
                } else if (status === 'pending_incomplete') {
                    actionsArray = actionsArray.filter(a => a.actionType === 'incomplete');
                }

                renderPendingActionsTable(actionsArray);

                const renderedCount = tableBody.querySelectorAll('tr[data-action-key]').length;
                const infoEl = document.getElementById('pagination-info');
                if (infoEl) infoEl.textContent = `Mostrando ${renderedCount} ações`;
                return;
            } catch (error) {
                tableBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 40px; color: var(--coral-quente);">Erro ao carregar ações pendentes.</td></tr>`;
                return;
            }
        }

        if (status === 'low_performance') {
            try {
                const response = await fetch(`${API_BASE_URL}/api/admin/psychologists/low-performance?_t=${Date.now()}`, {
                    headers: buildAdminHeaders(),
                    credentials: 'include',
                    cache: 'no-store'
                });
                if (!response.ok) throw new Error('Falha ao buscar performance.');
                const data = await response.json();

                const aiKpiEl = document.getElementById('kpi-ai-psis');
                if (aiKpiEl) aiKpiEl.textContent = data.count || 0;

                psisDataCache = (data.psychologists || []).map(p => ({
                    ...p,
                    actionType: 'low_performance',
                    reason: p.reason || `Assinatura ativa (14d): ${p.matches_14d ?? 0} match(es), ${p.views_14d ?? 0} visita(s), ${p.clicks_14d ?? 0} clique(s)`,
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
                        bottleneckType: p.bottleneckType || null,
                        bottleneckLabel: p.bottleneckLabel || null,
                        possibleCause: p.possibleCause || null
                    }
                }));
                renderPendingActionsTable(psisDataCache);

                const infoEl = document.getElementById('pagination-info');
                if (infoEl) infoEl.textContent = `Mostrando ${psisDataCache.length} psicólogos (0 cliques no WPP: Baixo alcance ou Muitas visitas sem clique)`;
                return;
            } catch (error) {
                console.error(error);
                tableBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 40px; color: var(--coral-quente);">Erro ao carregar análise de performance.</td></tr>`;
                return;
            }
        }

        const startDate = document.getElementById('crm-date-start')?.value || '';
        const endDate = document.getElementById('crm-date-end')?.value || '';
        const limit = document.getElementById('crm-per-page')?.value || 20;

        try {
            const response = await fetch(`${API_BASE_URL}/api/admin/psychologists?page=${page}&limit=${limit}&search=${searchTerm}&status=${status}&isVip=${isVipFilterActive}&notAnalyzed=${isNotAnalyzedFilterActive}&startDate=${startDate}&endDate=${endDate}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) throw new Error('Falha ao buscar dados.');

            const { data, totalPages, currentPage, totalItems, kpis } = await response.json();
            psisDataCache = data;

            renderTable(data);
            renderPagination(totalPages, currentPage, totalItems, limit);

            if (kpis) {
                const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value || 0; };
                setText('kpi-total-psis', kpis.total);
                setText('kpi-pagantes-psis', kpis.active_paying || 0);
                setText('kpi-trial-psis', kpis.active_trial || 0);
                setText('kpi-churn-month-psis', kpis.churn_month || 0);
                setText('kpi-pendentes-psis', kpis.pending);
                setText('kpi-inativos-psis', kpis.inactive);
                setText('kpi-whatsapp-psis', kpis.utm_whatsapp || 0);
                setText('kpi-meta-psis', kpis.utm_meta || 0);
                setText('kpi-instagram-psis', kpis.utm_instagram_bio || 0);
                setText('kpi-google-psis', kpis.utm_google || 0);
                setText('kpi-outros-psis', kpis.utm_outros || 0);
                setText('kpi-alerta-pendentes', kpis.pending || 0);

                const setTrendText = (id, text, cls) => {
                    const el = document.getElementById(id);
                    if (!el) return;
                    el.textContent = text;
                    el.className = `kpi-trend ${cls}`;
                };
                const newPayingMonth = parseInt(kpis.new_paying_month || 0, 10);
                setTrendText('kpi-trend-pagantes', newPayingMonth > 0 ? `+${newPayingMonth} este mês` : 'Sem novas este mês', newPayingMonth > 0 ? 'positive' : 'neutral');

                const newTrialsWeek = parseInt(kpis.new_trials_week || 0, 10);
                setTrendText('kpi-trend-trial', newTrialsWeek > 0 ? `+${newTrialsWeek} esta semana` : 'Sem novos na semana', newTrialsWeek > 0 ? 'positive' : 'neutral');

                const churnMonthCount = parseInt(kpis.churn_month || 0, 10);
                setTrendText('kpi-trend-churn', churnMonthCount > 0 ? `${churnMonthCount} no mês atual` : 'Zero churn no mês', churnMonthCount > 0 ? 'negative' : 'positive');

                const pendingOver3d = parseInt(kpis.pending_over_3d || 0, 10);
                setTrendText('kpi-trend-pendentes', pendingOver3d > 0 ? `${pendingOver3d} há > 3 dias` : 'Em dia (< 3 dias)', pendingOver3d > 0 ? 'negative' : 'positive');

                const newInactiveMonth = parseInt(kpis.new_inactive_month || 0, 10);
                setTrendText('kpi-trend-inativos', newInactiveMonth > 0 ? `+${newInactiveMonth} neste mês` : 'Estável neste mês', newInactiveMonth > 0 ? 'negative' : 'neutral');

                // Ativação: só sobrescreve se houver filtro customizado de data ativo no CRM
                const activationEl = document.getElementById('crm-activation');
                if ((startDate || endDate) && activationEl && kpis.total > 0) {
                    const periodPaying = kpis.period_active_paying !== undefined ? parseInt(kpis.period_active_paying) : (parseInt(kpis.active_paying) || 0);
                    const ativos = (periodPaying || 0) + (parseInt(kpis.active_trial) || 0) + (parseInt(kpis.vip) || 0);
                    const actPct = ((ativos / kpis.total) * 100).toFixed(1);
                    activationEl.innerText = `${actPct}%`;
                    const diffEl = document.getElementById('crm-activation-diff');
                    if (diffEl) diffEl.innerHTML = `<span style="color: rgba(255,255,255,0.6); font-size: 0.72rem;">período filtrado</span>`;
                }
            }

            // Auto open logic
            const autoOpenId = localStorage.getItem('autoOpenPsiId');
            if (autoOpenId && data.some(p => String(p.id) === String(autoOpenId))) {
                localStorage.removeItem('autoOpenPsiId');
                localStorage.removeItem('autoSearchPsiName');
                setTimeout(() => window.openCSDrawer(autoOpenId), 300);
            }
        } catch (error) {
            tableBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 40px; color: var(--coral-quente);">Erro ao carregar dados.</td></tr>`;
        }
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    async function loadFutureCopilotFollowUps() {
        const bar = document.getElementById('crm-future-followups-bar');
        if (!bar) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/copilot/followups?status=scheduled&futureOnly=true&limit=20`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) {
                bar.style.display = 'none';
                return;
            }
            const data = await res.json().catch(() => ({}));
            const list = Array.isArray(data.followUps) ? data.followUps : [];
            if (list.length === 0) {
                bar.style.display = 'none';
                bar.innerHTML = '';
                return;
            }

            const isExpanded = bar.dataset.expanded === 'true';
            bar.style.display = 'block';
            bar.innerHTML = `
                <div style="background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 12px; padding: 11px 16px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                        <div style="font-size: 0.84rem; font-weight: 700; color: #0369a1;">
                            📅 ${list.length} follow-up${list.length > 1 ? 's' : ''} do Copilot agendado${list.length > 1 ? 's' : ''} para datas futuras (entram na fila automaticamente no dia)
                        </div>
                        <button type="button" id="btn-toggle-future-followups" style="background: #ffffff; border: 1px solid #bae6fd; color: #0369a1; padding: 5px 12px; border-radius: 999px; font-size: 0.76rem; font-weight: 700; cursor: pointer;">
                            ${isExpanded ? 'Ocultar lista ▲' : 'Ver agendamentos ▼'}
                        </button>
                    </div>
                    <div id="future-followups-list" style="display: ${isExpanded ? 'flex' : 'none'}; flex-direction: column; gap: 8px; margin-top: 10px;">
                        ${list.map(f => {
                            const dueStr = f.dueAt ? new Date(f.dueAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-';
                            const label = escapeHtml(f.subTypeLabel || f.subType || 'Combinado');
                            const psiName = escapeHtml(f.psychologistName || `Psicólogo #${f.psychologistId}`);
                            const reasonSafe = escapeHtml(f.reason || '');
                            return `
                                <div style="background: #ffffff; border: 1px solid #e0f2fe; border-radius: 10px; padding: 9px 12px; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                                    <div style="min-width: 0; flex: 1;">
                                        <div style="font-size: 0.82rem; font-weight: 700; color: #0f172a;">
                                            ${psiName} <span style="background: #e0f2fe; color: #0369a1; padding: 2px 8px; border-radius: 999px; font-size: 0.7rem; margin-left: 4px;">${label}</span>
                                        </div>
                                        <div style="font-size: 0.78rem; color: #475569; margin-top: 2px;">${reasonSafe}</div>
                                        <div style="font-size: 0.72rem; color: #0284c7; font-weight: 600; margin-top: 2px;">Previsto para: ${dueStr}</div>
                                    </div>
                                    <button type="button" class="btn-cancel-future-fu" data-fu-id="${Number(f.id)}" style="background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; padding: 5px 11px; border-radius: 999px; font-size: 0.74rem; font-weight: 700; cursor: pointer;">Cancelar</button>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;

            const toggleBtn = document.getElementById('btn-toggle-future-followups');
            if (toggleBtn) {
                toggleBtn.addEventListener('click', () => {
                    const next = bar.dataset.expanded !== 'true';
                    bar.dataset.expanded = next ? 'true' : 'false';
                    const listEl = document.getElementById('future-followups-list');
                    if (listEl) listEl.style.display = next ? 'flex' : 'none';
                    toggleBtn.textContent = next ? 'Ocultar lista ▲' : 'Ver agendamentos ▼';
                });
            }

            bar.querySelectorAll('.btn-cancel-future-fu').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const fuId = btn.getAttribute('data-fu-id');
                    if (!fuId) return;
                    const execCancel = async () => {
                        try {
                            const r = await fetch(`${API_BASE_URL}/api/admin/copilot/followups/${fuId}`, {
                                method: 'PATCH',
                                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                                body: JSON.stringify({ status: 'dismissed' })
                            });
                            if (r.ok) {
                                if (window.showToast) window.showToast('Agendamento futuro cancelado.', 'success');
                                loadFutureCopilotFollowUps();
                            }
                        } catch (_) {}
                    };
                    if (window.openConfirmationModal) {
                        window.openConfirmationModal('Cancelar Agendamento', 'Deseja cancelar este follow-up agendado no Copilot?', execCancel);
                    } else if (confirm('Deseja cancelar este follow-up agendado no Copilot?')) {
                        execCancel();
                    }
                });
            });
        } catch (_) {
            bar.style.display = 'none';
        }
    }

    function renderPendingActionsTable(data) {
        updateTableHeaders('pending_actions');
        tableBody.innerHTML = '';
        cleanupExpiredSentActionKeys();
        const filteredData = (Array.isArray(data) ? data : []).filter(item => {
            const k = item.followUpId
                ? `${item.id}_${item.actionType}_${item.followUpId}`
                : `${item.id}_${item.actionType}`;
            return !window.__sentPendingActionKeys.has(k);
        });
        if (filteredData.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 40px; color: var(--cinza-texto);">Nenhuma ação pendente! 🎉</td></tr>`;
            return;
        }

        window.__pendingActionsMap = window.__pendingActionsMap || new Map();
        window.__pendingActionsMap.clear();
        window.__pendingActionsList = filteredData;

        filteredData.forEach(item => {
            const actionKey = item.followUpId
                ? `${item.id}_${item.actionType}_${item.followUpId}`
                : `${item.id}_${item.actionType}`;
            window.__pendingActionsMap.set(actionKey, item);

            let dateStr = '-';
            if (item.actionType === 'copilot_followup' && item.dueAt) {
                dateStr = new Date(item.dueAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
            } else if (item.actionType === 'expiring_trial' && item.planExpiresAt) {
                dateStr = new Date(item.planExpiresAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
            } else if (item.createdAt) {
                dateStr = new Date(item.createdAt).toLocaleDateString('pt-BR');
            }

            let actionBadge = '';
            if (item.actionType === 'analysis') actionBadge = '<span class="status status-active">Análise Pronta</span>';
            else if (item.actionType === 'incomplete') actionBadge = '<span class="status status-pending">Perfil Incompleto</span>';
            else if (item.actionType === 'churn') actionBadge = '<span class="status status-cancelada">Churn Trial</span>';
            else if (item.actionType === 'paid_churn') actionBadge = '<span class="status status-cancelada" style="background:#ffe4e6; color:#be123c;">Churn Pago</span>';
            else if (item.actionType === 'billing_feedback') actionBadge = '<span class="status" style="background:#e0e7ff; color:#4338ca;">Feedback/Cobrança</span>';
            else if (item.actionType === 'expiring_trial') actionBadge = '<span class="status" style="background:#fef08a; color:#b45309;">Trial Expirando</span>';
            else if (item.actionType === 'low_performance') {
                actionBadge = '<span class="status" style="background:#f3e8ff; color:#7c3aed;">Baixa Perf. (Pagante)</span>';
            }
            else if (item.actionType === 'conversion_failure') actionBadge = '<span class="status" style="background:#fee2e2; color:#b91c1c;">Falha Conversão</span>';
            else if (item.actionType === 'negotiation') actionBadge = '<span class="status" style="background:#ffedd5; color:#c2410c;">Em Negociação</span>';
            else if (item.actionType === 'copilot_followup') {
                const sub = item.followUpSubType;
                if (sub === 'promessa_retorno') actionBadge = '<span class="status" style="background:#e0f2fe; color:#0369a1;">Retorno Combinado</span>';
                else if (sub === 'ajuste_perfil') actionBadge = '<span class="status" style="background:#ccfbf1; color:#0f766e;">Check-in Ajustes</span>';
                else if (sub === 'avaliacao_pos_ajuste') actionBadge = '<span class="status" style="background:#dcfce7; color:#047857;">Resultado Pós-Ajuste 📈</span>';
                else if (sub === 'aviso_novidade') actionBadge = '<span class="status" style="background:#ede9fe; color:#6d28d9;">Aviso Novidade</span>';
                else actionBadge = '<span class="status" style="background:#e0f2fe; color:#0369a1;">Combinado (Copilot)</span>';
            }

            let nameHtml = `<strong style="color: var(--verde-escuro); cursor: pointer; white-space: normal; word-break: break-word; overflow-wrap: break-word; line-height: 1.35;" onclick="window.openCSDrawer('${item.id}')" id="name-psy-${item.id}">${escapeHtml(item.nome)}</strong>`;

            if (item.actionType === 'low_performance' && item.aiOptimizationHistory) {
                const history = Array.isArray(item.aiOptimizationHistory) ? item.aiOptimizationHistory : [];
                if (history.some(h => h.action === 'whatsapp_ai_diagnosis')) {
                    nameHtml = `<strong style="color: var(--verde-escuro); cursor: pointer; white-space: normal; word-break: break-word; overflow-wrap: break-word; line-height: 1.35;" onclick="window.openCSDrawer('${item.id}')" id="name-psy-${item.id}">${escapeHtml(item.nome)} <span class="badge-pending" title="Contato IA Realizado" style="margin-left: 5px; font-size: 0.8rem;">🤖📱</span></strong>`;
                }
            }

            const planoLabel = item.plano ? (item.plano.charAt(0).toUpperCase() + item.plano.slice(1).toLowerCase()) : '-';
            let btnPrimaryLabel = 'Contatar (WhatsApp)';
            let btnPrimaryClass = 'btn-tabela btn-tabela-wpp';
            let btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>';

            if (item.actionType === 'conversion_failure') {
                btnPrimaryLabel = 'Reverter Falha (IA)';
                btnPrimaryClass = 'btn-tabela btn-tabela-conversion';
                btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>';
            } else if (item.actionType === 'analysis') {
                btnPrimaryLabel = 'Enviar Análise (IA)';
                btnPrimaryClass = 'btn-tabela btn-tabela-analysis';
                btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
            } else if (item.actionType === 'low_performance') {
                btnPrimaryLabel = 'Sugerir Ajustes (IA)';
                btnPrimaryClass = 'btn-tabela btn-tabela-lowperf';
                btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>';
            } else if (item.actionType === 'expiring_trial') {
                btnPrimaryLabel = 'Converter Plano (IA)';
                btnPrimaryClass = 'btn-tabela btn-tabela-trial';
                btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>';
            } else if (item.actionType === 'churn') {
                btnPrimaryLabel = 'Resgate Trial (IA)';
                btnPrimaryClass = 'btn-tabela btn-tabela-churn';
                btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="4"></circle><line x1="4.93" y1="4.93" x2="9.17" y2="9.17"></line><line x1="14.83" y1="14.83" x2="19.07" y2="19.07"></line><line x1="14.83" y1="9.17" x2="19.07" y2="4.93"></line><line x1="4.93" y1="19.07" x2="9.17" y2="14.83"></line></svg>';
            } else if (item.actionType === 'paid_churn') {
                btnPrimaryLabel = 'Recuperar Assinante';
                btnPrimaryClass = 'btn-tabela btn-tabela-paidchurn';
                btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>';
            } else if (item.actionType === 'billing_feedback') {
                btnPrimaryLabel = 'Checar Contato';
                btnPrimaryClass = 'btn-tabela btn-tabela-feedback';
                btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>';
            } else if (item.actionType === 'incomplete') {
                btnPrimaryLabel = 'Ativar Perfil';
                btnPrimaryClass = 'btn-tabela btn-tabela-incomplete';
                btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7.5" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line></svg>';
            } else if (item.actionType === 'negotiation') {
                btnPrimaryLabel = 'Acompanhar Negociação';
                btnPrimaryClass = 'btn-tabela btn-tabela-negotiation';
                btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>';
            } else if (item.actionType === 'copilot_followup') {
                const sub = item.followUpSubType;
                if (sub === 'ajuste_perfil') {
                    btnPrimaryLabel = 'Checar Ajustes (IA)';
                    btnPrimaryClass = 'btn-tabela btn-tabela-copilot-adjust';
                    btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>';
                } else if (sub === 'avaliacao_pos_ajuste') {
                    btnPrimaryLabel = 'Avaliar Frutos (IA)';
                    btnPrimaryClass = 'btn-tabela btn-tabela-copilot-eval';
                    btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>';
                } else if (sub === 'aviso_novidade') {
                    btnPrimaryLabel = 'Avisar Novidade (IA)';
                    btnPrimaryClass = 'btn-tabela btn-tabela-copilot';
                    btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>';
                } else {
                    btnPrimaryLabel = 'Retomar (IA)';
                    btnPrimaryClass = 'btn-tabela btn-tabela-copilot';
                    btnPrimaryIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>';
                }
            }

            const fuIdArg = item.followUpId ? String(item.followUpId) : '';
            const causeText = item.possibleCause || item.metrics?.possibleCause || '';
            const rawReason = String(item.reason || '');
            const reasonMetricsText = causeText && rawReason.includes('· Possível motivo:')
                ? rawReason.split('· Possível motivo:')[0].trim()
                : rawReason;
            const bottleneckTag = item.bottleneckLabel || item.metrics?.bottleneckLabel || (item.bottleneckType === 'page_conversion_bottleneck' ? 'Visitas sem clique' : 'Baixo alcance');
            const reasonHtml = (item.actionType === 'low_performance' && causeText)
                ? `<span class="motivo-contato-texto">${escapeHtml(reasonMetricsText)}</span>
                   <div style="margin-top: 6px; padding: 6px 8px; border-radius: 8px; background: #f5f3ff; border: 1px solid #ddd6fe; font-size: 0.78rem; color: #4c1d95; line-height: 1.35;">
                       <strong>${escapeHtml(bottleneckTag)}:</strong> ${escapeHtml(causeText)}
                   </div>`
                : `<span class="motivo-contato-texto">${escapeHtml(rawReason)}</span>`;
            const row = document.createElement('tr');
            row.dataset.actionKey = actionKey;
            row.innerHTML = `
                <td data-label="Profissional">
                    <div style="display: flex; align-items: center; gap: 10px; width: 100%; min-width: 0;">
                        <div style="display: flex; flex-direction: column; min-width: 0; flex: 1;">
                            ${nameHtml}
                            <span style="font-size: 0.75rem; color: #64748b; margin-top: 2px;">${escapeHtml(item.telefone || 'Sem telefone')}</span>
                        </div>
                    </div>
                </td>
                <td data-label="Status da Ação">
                    ${actionBadge}
                </td>
                <td data-label="Motivo do Contato">
                    ${reasonHtml}
                </td>
                <td data-label="Data / Previsão">
                    <span style="color: #64748b; font-size: 0.88rem; font-weight: 500;">${escapeHtml(dateStr)}</span>
                </td>
                <td data-label="Plano">
                    <span style="font-size: 0.82rem; color: #64748b; font-weight: 500;">${escapeHtml(planoLabel)}</span>
                </td>
                <td data-label="Ações CS" style="white-space: nowrap; text-align: right;">
                    <button class="${btnPrimaryClass}" onclick="window.sendPendingAction('${item.id}', '${item.actionType}', this, '${fuIdArg}')" title="${btnPrimaryLabel}">
                        ${btnPrimaryIcon} <span>${btnPrimaryLabel}</span>
                    </button>
                    <button class="btn-tabela btn-tabela-dispensar" onclick="window.dismissAction('${item.id}', '${item.actionType}', '${fuIdArg}')" style="margin-left: 6px;" title="Ignorar esta ação">
                        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> <span>Ignorar</span>
                    </button>
                </td>
            `;
            tableBody.appendChild(row);
        });
    }

    window.sendPendingAction = function (id, actionType, btnElement, followUpId = '') {
        const actionKey = followUpId
            ? `${id}_${actionType}_${followUpId}`
            : `${id}_${actionType}`;
        let item = window.__pendingActionsMap?.get(actionKey);
        if (!item) {
            const list = window.__pendingActionsList || [];
            item = (followUpId
                ? list.find(a => String(a.id) === String(id) && a.actionType === actionType && String(a.followUpId || '') === String(followUpId))
                : null)
                || list.find(a => String(a.id) === String(id) && a.actionType === actionType)
                || list.find(a => String(a.id) === String(id));
        }
        if (!item) {
            const nameEl = document.getElementById(`name-psy-${id}`);
            const name = nameEl ? nameEl.innerText.trim() : 'Colega';
            item = { id, nome: name, telefone: null, actionType, followUpId: followUpId || undefined };
        }
        const itemMetrics = { ...(item.metrics || {}) };
        if (item.performanceSegment && !itemMetrics.performanceSegment) {
            itemMetrics.performanceSegment = item.performanceSegment;
        }
        if (item.followUpId || followUpId) {
            itemMetrics.followUpId = item.followUpId || followUpId;
        }
        window.sendWhatsAppAction(
            item.id,
            item.telefone,
            item.nome,
            item.actionType,
            item.patientName || '',
            item.feedbackToken || '',
            encodeURIComponent(JSON.stringify(itemMetrics)),
            btnElement
        );
    };

    window.dismissAction = function (id, actionType, followUpId = '') {
        if (window.openConfirmationModal) {
            window.openConfirmationModal('Descartar Ação', 'Deseja ignorar esta ação e removê-la da lista (nenhuma mensagem será enviada)?', async () => {
                await performDismiss(id, actionType, followUpId);
            });
        } else {
            if (!confirm('Deseja ignorar esta ação e removê-la da lista (nenhuma mensagem será enviada)?')) return;
            performDismiss(id, actionType, followUpId);
        }
    };

    async function performDismiss(id, actionType, followUpId = '') {
        try {
            const actionKey = followUpId ? `${id}_${actionType}_${followUpId}` : `${id}_${actionType}`;
            const cachedItem = window.__pendingActionsMap?.get(actionKey)
                || (window.__pendingActionsList || []).find(a => String(a.id) === String(id) && a.actionType === actionType);
            const payload = {
                actionType,
                messageContent: 'Ação ignorada/descartada pelo Admin.'
            };
            if (cachedItem?.performanceSegment || cachedItem?.metrics?.performanceSegment) {
                payload.performanceSegment = cachedItem.performanceSegment || cachedItem.metrics.performanceSegment;
            }
            if (followUpId) {
                payload.followUpId = followUpId;
                payload.dismissed = true;
            }
            const res = await fetch(`${API_BASE_URL}/api/admin/psychologists/${id}/action-sent`, {
                method: 'PATCH',
                headers: buildAdminHeaders({ 'Content-Type': 'application/json' }),
                credentials: 'include',
                cache: 'no-store',
                body: JSON.stringify(payload)
            });
            if (res.ok) {
                window.__sentPendingActionKeys.set(actionKey, Date.now());
                removePendingActionRow(actionKey);
                window.__crmNeedsPendingSync = true;
                if (window.showToast) window.showToast('Ação descartada com sucesso!', 'success');
                const statusInput = document.getElementById('crm-status-psi');
                if (statusInput && (statusInput.value === 'pending_actions' || statusInput.value === 'low_performance' || statusInput.value.startsWith('pending_'))) {
                    setTimeout(() => fetchAndRenderPsis(window.currentCrmPage || 1), 300);
                }
            } else {
                if (window.showToast) window.showToast('Erro ao descartar ação', 'error');
            }
        } catch (e) {
            console.error('Erro ao descartar ação', e);
            if (window.showToast) window.showToast('Erro na requisição', 'error');
        }
    }

    function normalizeWhatsAppBoldLine(line) {
        const bulletMatch = line.match(/^([ \t]*\*[ \t]+)(.*)$/);
        const prefix = bulletMatch ? bulletMatch[1] : '';
        const body = bulletMatch ? bulletMatch[2] : line;

        const indices = [];
        for (let i = 0; i < body.length; i++) {
            if (body[i] === '*') indices.push(i);
        }
        if (indices.length < 2) return line;

        let out = '';
        let cursor = 0;
        for (let i = 0; i + 1 < indices.length; i += 2) {
            const open = indices[i];
            const close = indices[i + 1];
            out += body.slice(cursor, open);
            const rawInner = body.slice(open + 1, close);
            const trimmed = rawInner.replace(/^[ \t]+|[ \t]+$/g, '');
            if (!trimmed) {
                out += body.slice(open, close + 1);
                cursor = close + 1;
                continue;
            }
            const prevChar = out.length > 0 ? out[out.length - 1] : '';
            if (prevChar && !/[\s(\[{"'“‘«\/—–\-•]/.test(prevChar)) {
                out += ' ';
            }
            out += `*${trimmed}*`;
            const nextChar = close + 1 < body.length ? body[close + 1] : '';
            if (nextChar && !/[\s.,;:!?)\]}"'”’»…—–\-]/.test(nextChar)) {
                out += ' ';
            }
            cursor = close + 1;
        }
        out += body.slice(cursor);
        return prefix + out;
    }

    function normalizeWhatsAppItalicLine(line) {
        const urlRanges = [];
        const urlRegex = /https?:\/\/\S+/g;
        let urlMatch;
        while ((urlMatch = urlRegex.exec(line)) !== null) {
            urlRanges.push([urlMatch.index, urlMatch.index + urlMatch[0].length]);
        }
        const isInsideUrl = (pos) => urlRanges.some(([start, end]) => pos >= start && pos < end);

        const indices = [];
        for (let i = 0; i < line.length; i++) {
            if (line[i] !== '_') continue;
            if (isInsideUrl(i)) continue;
            const prev = i > 0 ? line[i - 1] : '';
            const next = i + 1 < line.length ? line[i + 1] : '';
            if (/[A-Za-z0-9]/.test(prev) && /[A-Za-z0-9]/.test(next)) continue;
            indices.push(i);
        }
        if (indices.length < 2) return line;

        let out = '';
        let cursor = 0;
        for (let i = 0; i + 1 < indices.length; i += 2) {
            const open = indices[i];
            const close = indices[i + 1];
            out += line.slice(cursor, open);
            const rawInner = line.slice(open + 1, close);
            const trimmed = rawInner.replace(/^[ \t]+|[ \t]+$/g, '');
            if (!trimmed) {
                out += line.slice(open, close + 1);
                cursor = close + 1;
                continue;
            }
            const prevChar = out.length > 0 ? out[out.length - 1] : '';
            if (prevChar && !/[\s(\[{"'“‘«\/—–\-•]/.test(prevChar)) {
                out += ' ';
            }
            out += `_${trimmed}_`;
            const nextChar = close + 1 < line.length ? line[close + 1] : '';
            if (nextChar && !/[\s.,;:!?)\]}"'”’»…—–\-]/.test(nextChar)) {
                out += ' ';
            }
            cursor = close + 1;
        }
        out += line.slice(cursor);
        return out;
    }

    function formatForWhatsApp(text) {
        if (!text || typeof text !== 'string') return '';
        return text
            .replace(/\\r\\n/g, '\n')
            .replace(/\\n/g, '\n')
            .replace(/\r\n/g, '\n')
            .replace(/\r/g, '\n')
            .replace(/^```[a-zA-Z]*\n?/gm, '')
            .replace(/```$/gm, '')
            .replace(/^["'“”](.*)["'“”]$/s, '$1')
            .replace(/^[-*_]{3,}\s*$/gm, '')
            .replace(/^#{1,6}\s*(.+)$/gm, '*$1*')
            .replace(/\[([^\]]+)\]\((https?:\/\/[^\)]+)\)/g, '$1: $2')
            .replace(/\*\*([^*\n]+?)\*\*/g, '*$1*')
            .replace(/__([^_\n]+?)__/g, '_$1_')
            .replace(/^[-]\s+/gm, '* ')
            .split('\n')
            .map(normalizeWhatsAppBoldLine)
            .map(normalizeWhatsAppItalicLine)
            .join('\n')
            .replace(/[ \t]+$/gm, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    window.sendWhatsAppAction = async function (id, phone, name, actionType, patientName = '', feedbackToken = '', metricsStr = '{}', btnElement = null) {
        if (btnElement && btnElement.disabled) return;

        let preMetrics = {};
        try {
            preMetrics = metricsStr && metricsStr !== '{}' ? JSON.parse(decodeURIComponent(metricsStr)) : {};
        } catch (_) {
            preMetrics = {};
        }
        const actionKey = preMetrics.followUpId
            ? `${id}_${actionType}_${preMetrics.followUpId}`
            : `${id}_${actionType}`;

        cleanupExpiredSentActionKeys();
        if (window.__sendingPendingActionKeys.has(actionKey) || window.__sentPendingActionKeys.has(actionKey)) {
            if (window.showToast) window.showToast('Este follow-up já foi enviado ou está sendo registrado.', 'info');
            return;
        }
        window.__sendingPendingActionKeys.add(actionKey);
        let actionRegistered = false;

        let originalHtml = '';
        if (btnElement) {
            originalHtml = btnElement.innerHTML;
            btnElement.disabled = true;
            btnElement.innerHTML = `<svg style="animation: spin 1s linear infinite; margin-right: 4px; vertical-align: middle;" xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg> <span>Gerando...</span>`;
        }

        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        let popupWindow = null;
        let cleanPhone = (phone || '').toString().replace(/\D/g, '');

        if (!cleanPhone) {
            const manualPhone = prompt(`O profissional ${name || 'selecionado'} não possui telefone cadastrado.\n\nInforme o número do WhatsApp com DDD para abrir a conversa (ou clique em OK/Cancelar para apenas gerar e copiar o texto da mensagem):`, '');
            if (manualPhone && manualPhone.trim()) {
                cleanPhone = manualPhone.replace(/\D/g, '');
            }
        }

        // Se tiver telefone e for desktop, abre uma aba em branco imediatamente durante o clique do usuário para o navegador nunca bloquear como popup
        if (!isMobile && cleanPhone) {
            try {
                popupWindow = window.open('about:blank', '_blank');
                if (popupWindow) {
                    popupWindow.document.write('<title>Yelo CRM - Gerando...</title><body style="background:#0f172a;color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;"><div style="text-align:center;"><p style="font-size:1.1rem;font-weight:600;margin-bottom:8px;">🌿 Gerando mensagem com IA...</p><p style="color:#94a3b8;font-size:0.9rem;">Abrindo WhatsApp em instantes...</p></div></body>');
                }
            } catch (_) { }
        }

        try {
            const firstName = (name || 'Colega').split(' ')[0];
            const metrics = metricsStr && metricsStr !== '{}' ? JSON.parse(decodeURIComponent(metricsStr)) : {};
            let msg = '';

            if (actionType === 'analysis') {
                try {
                    if (window.showToast) window.showToast('Gerando mensagem de boas-vindas / análise com IA... Aguarde.', 'info');
                    const tokenAdmin = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? (localStorage.getItem('Yelo_token') || 'cookie_auth_active') : (localStorage.getItem('Yelo_token') || localStorage.getItem('Yelo_token_admin') || '');
                    const resAnalise = await fetch(`${API_BASE_URL}/api/admin/psychologists/${id}/analyze`, {
                        headers: { 'Authorization': `Bearer ${tokenAdmin}` },
                        credentials: 'include'
                    });
                    if (resAnalise.ok) {
                        const data = await resAnalise.json();
                        if (data && data.message) {
                            msg = data.message;
                            await fetch(`${API_BASE_URL}/api/admin/psychologists/${id}/analyzed`, {
                                method: 'PUT',
                                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokenAdmin}` },
                                credentials: 'include',
                                body: JSON.stringify({ isProfileAnalyzed: true })
                            }).catch(() => { });
                        }
                    }
                } catch (e) {
                    console.warn("Aviso ao buscar análise de perfil:", e);
                }

                if (!msg) {
                    msg = `Olá, ${firstName}! Como vai?\nAqui é o Anderson, da Yelo. 🌿\n\nPassamos para te desejar boas-vindas e compartilhar uma análise que fizemos do seu perfil agora que você iniciou sua trajetória na plataforma!\n\nAnalisamos a sua página e achamos excelente a sua iniciativa de construir sua vitrine por aqui. Percebemos, no entanto, que a sua *biografia profissional ainda não foi preenchida*.\n\nPara quem busca terapia, a bio é o elemento mais decisivo: é através dela que o paciente compreende como funciona o seu acolhimento e se sente seguro para te chamar no WhatsApp. Sem ela, o perfil perde grande parte do potencial de conversão.\n\nPara deixar sua página completa e pronta para receber contatos, acesse seu painel em *Ajustes > Meu Perfil* e adicione um texto de apresentação simples explicando sua condução clínica.\n\nSe quiser, nossa equipe pode te ajudar com ideias para estruturar esse texto. Estamos totalmente à disposição por aqui! 🚀`;
                }
            } else if (actionType === 'incomplete') {
                const isNewPricing = typeof window.yeloAdminNewPricingActive === 'boolean'
                    ? window.yeloAdminNewPricingActive
                    : (Date.now() >= Date.parse('2027-01-01T00:00:00-03:00'));
                const infoTrial = isNewPricing
                    ? `Passei só para te lembrar que você já pode finalizar seu perfil gratuitamente no Plano Comunidade e, quando quiser aparecer nas buscas de pacientes, testar os *7 dias grátis do Plano Essencial* (mediante cadastro do cartão na aba Assinatura)!`
                    : `Passei só para te lembrar que os seus 7 dias de teste gratuito (sem precisar cadastrar cartão de crédito) só começam a contar depois que o seu perfil estiver completo e a sua página disponível para receber pacientes!`;
                msg = `Olá, ${firstName}! Tudo bem? Aqui é o Anderson, da Yelo. 🌿\n\nVi que você deu o primeiro passo e iniciou o seu cadastro na nossa plataforma, mas acabou não finalizando o preenchimento do seu perfil. Eu sei bem que a rotina de atendimentos acaba engolindo o nosso tempo, né? rs\n\n${infoTrial}\n\nÉ a oportunidade perfeita para você testar na prática como a plataforma te conecta com pacientes direto no seu WhatsApp, lembrando que a gente não cobra nenhuma taxa ou comissão pelas suas sessões.\n\nFalta bem pouco para o seu perfil ficar ativo nas buscas! Para continuar de onde parou, basta entrar na sua conta por aqui:\nhttps://yelopsi.com.br/login\n\nSe precisar de uma mãozinha para preencher a sua bio ou tiver qualquer dúvida, é só me dar um toque respondendo esta mensagem. Sigo super à disposição por aqui!`;

            } else if (actionType === 'expired_pix_fomo') {
                const m = metrics || {};
                const approach = m.approach || 'Psicologia';

                let performanceText = '';
                if (m.startedTherapyCount > 0 || m.negotiatingCount > 0) {
                    let statusDetails = [];
                    if (m.startedTherapyCount > 0) {
                        statusDetails.push(`*${m.startedTherapyCount} paciente(s) já iniciou(aram) terapia*`);
                    }
                    if (m.negotiatingCount > 0) {
                        statusDetails.push(`*${m.negotiatingCount} ainda está(ão) em negociação*`);
                    }

                    performanceText = `alcançando *${m.appearances || 0} aparições em buscas*, *${m.views || 0} visualizações na sua página* e *${m.clicks || 0} cliques para o seu WhatsApp*. Desses contatos, sabemos que ${statusDetails.join(' e ')} com você!`;
                } else if (m.clicks > 0) {
                    performanceText = `alcançando *${m.appearances || 0} aparições em buscas* e *${m.clicks || 0} pacientes chegaram a te chamar no WhatsApp* para negociar.`;
                } else {
                    performanceText = `alcançando *${m.appearances || 0} aparições em buscas de pacientes*.`;
                }

                let potentialText = '';
                if (m.dealClosed) {
                    potentialText = `A sua apresentação focada na *${approach}* tem um potencial gigante para continuar atraindo os pacientes certos para a sua clínica.`;
                } else if (m.clicks > 0) {
                    potentialText = `A sua apresentação focada na *${approach}* tem um potencial gigante e é só questão de tempo até convertermos esses contatos em pacientes reais para a sua clínica.`;
                } else {
                    potentialText = `A sua apresentação focada na *${approach}* tem um diferencial enorme e o algoritmo estava justamente aprendendo o seu perfil para te ranquear melhor.`;
                }

                msg = `Bom dia, ${firstName}! Como vai?\n\nPassando por aqui com um aviso importante: a sua assinatura da Yelo venceu ontem e, por conta disso, o seu perfil acabou entrando em pausa no sistema e saiu do ar temporariamente.\n\nComo acompanho de perto a sua trajetória, não queria deixar você perder a ótima tração que construímos juntos. O seu perfil vinha com uma visibilidade excelente — ${performanceText}\n\n${potentialText}\n\nPara o seu perfil voltar ao ar imediatamente e não quebrarmos o ritmo que o algoritmo já gerou para você, basta regularizar a assinatura.\n\nÉ bem simples: basta acessar a sua conta, ir no menu *Ajustes > Assinaturas e Planos* e atualizar a forma de pagamento.\n\nSe precisar de qualquer ajuda com o acesso, sigo totalmente à disposição. 🌿`;

            } else if (actionType === 'paid_churn') {
                const currentMonthName = new Date().toLocaleString('pt-BR', { month: 'long' });
                const m = metrics || {};
                const churnType = m.churnType || 'expired_cycle';

                let X = m.clicks || 0, Y = m.dealClosedCount || 0, VALOR = m.sessionPrice ? String(m.sessionPrice).replace('.', ',') : '150,00';
                let approach = m.approach || 'Psicologia Clínica';

                try {
                    const tokenAdmin = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? 'cookie_auth_active' : token;
                    const res = await fetch(`${API_BASE_URL}/api/admin/psychologists/${id}/full-details`, {
                        headers: { 'Authorization': `Bearer ${tokenAdmin}` }
                    });
                    if (res.ok) {
                        const data = await res.json();
                        if (data.whatsappLogs) {
                            const now = new Date();
                            const currentMonthLogs = data.whatsappLogs.filter(log => {
                                const logDate = new Date(log.createdAt);
                                return logDate.getMonth() === now.getMonth() && logDate.getFullYear() === now.getFullYear();
                            });
                            if (currentMonthLogs.length > 0) {
                                X = currentMonthLogs.length;
                                Y = currentMonthLogs.filter(log => log.status === 'fechou' || log.dealClosed === 'yes').length;
                            }
                        }
                        const psy = data.psychologist || data;
                        if (psy.valorSessao) VALOR = parseFloat(psy.valorSessao).toFixed(2).replace('.', ',');
                        if (psy.abordagens_tecnicas && psy.abordagens_tecnicas.length > 0) approach = psy.abordagens_tecnicas[0];
                    }
                } catch (e) { console.error('Erro ao buscar stats para churn', e); }

                // Trava de segurança: só disponibilizar para quem recebeu ao menos 2 contatos de pacientes
                if (X < 2) {
                    if (window.showToast) window.showToast('Ação de recall disponível apenas para profissionais com ao menos 2 contatos de pacientes.', 'warning');
                    return;
                }

                const contatoStr = X === 1 ? 'contato de paciente' : 'contatos de pacientes';
                const pacienteStr = Y === 1 ? 'paciente novo' : 'pacientes novos';

                let perfSnippet = '';
                if (Y > 0) {
                    perfSnippet = `Dei uma olhada nos seus resultados recentes e vi que você recebeu ${X} ${contatoStr} e fechou com ${Y} ${pacienteStr} pela Yelo (o que a R$ ${VALOR} por sessão já pagou a sua assinatura com muita folga!). 🚀`;
                } else if (X > 0) {
                    perfSnippet = `Dei uma olhada nos seus números e vi que você já recebeu ${X} ${contatoStr} pelo WhatsApp. O seu perfil com foco em *${approach}* estava ganhando uma tração bem legal! 🚀`;
                } else {
                    perfSnippet = `O seu perfil voltado para *${approach}* tem um diferencial excelente e o algoritmo da plataforma já estava começando a posicionar você melhor nas buscas! 🌱`;
                }

                // CENÁRIO 1: CARTÃO DE CRÉDITO RECUSADO NA RENOVAÇÃO
                if (churnType === 'card_declined') {
                    msg = `Olá, ${firstName}! Tudo bem? Aqui é o Anderson da Yelo. 🌿\n\nEstou passando para te dar um toque rápido e super importante sobre a sua conta: o nosso sistema tentou renovar automaticamente a sua assinatura mensal, mas a operadora do seu cartão recusou a cobrança (geralmente é só limite do mês virando ou um bloqueio preventivo do banco para pagamentos recorrentes online).\n\nPor conta disso, o seu perfil entrou em pausa temporária para novos pacientes.\n\n${perfSnippet}\n\nNão quero de forma alguma que você saia do ar e perca o embalo de novos agendamentos que estamos construindo juntos.\n\nPara o seu perfil voltar ao ar imediatamente, é super simples: basta acessar sua conta na Yelo, ir na aba *"Ajustes" > "Assinaturas e Planos"* e atualizar o seu cartão ou emitir um Pix.\n\nSe preferir, posso te enviar a chave Pix direto por aqui também. Qualquer dúvida, estou à disposição! 🌿`;

                    // CENÁRIO 2: PIX DE RENOVAÇÃO EXPIRADO
                } else if (churnType === 'pix_expired') {
                    msg = `Olá, ${firstName}! Tudo bem? Aqui é o Anderson da Yelo. 🌿\n\nPassando rapidinho para te avisar que o código Pix de renovação da sua mensalidade da Yelo acabou vencendo e expirou no sistema.\n\nPor conta disso, o seu perfil entrou em pausa automática nas buscas de pacientes.\n\n${perfSnippet}\n\nComo não quero que você perca os pacientes que estão procurando atendimento na sua especialidade, quer que eu te envie um novo código Pix copia-e-cola direto por aqui para você reativar em 1 minuto?\n\n*(Dica: se preferir não ter que se preocupar com datas todo mês, você também pode cadastrar um cartão de crédito no seu painel em Ajustes > Assinaturas e Planos).*\n\nSigo à disposição por aqui! Um abraço. 🌿`;

                    // CENÁRIO 3: CANCELAMENTO VOLUNTÁRIO / ESTORNO
                } else if (churnType === 'voluntary_refund') {
                    msg = `Olá, ${firstName}! Tudo bem? Aqui é o Anderson da Yelo. 🌿\n\nVi aqui no sistema que você optou por encerrar a sua assinatura e o seu plano foi desativado.\n\nQueria te mandar essa mensagem primeiro para agradecer pelo período em que estivemos juntos e, principalmente, para te ouvir com sinceridade. Como estamos sempre aprimorando a Yelo para os psicólogos clínicos, seu feedback é precioso pra gente:\n\n${perfSnippet}\n\nO que mais pesou na sua decisão de não continuar neste momento? Faltou algum suporte nosso, o retorno de pacientes foi diferente do esperado ou foi uma questão de momento pessoal/financeiro?\n\nFico super aberto para entender e, caso queira conversar, as portas da Yelo estarão sempre abertas para você. Um grande abraço! 🌱`;

                    // CENÁRIO 4: TÉRMINO DE CICLO GERAL
                } else {
                    msg = `Olá, ${firstName}! Tudo bem? Aqui é o Anderson da Yelo. 🌿\n\nPassando para te dar um toque sobre a sua assinatura da Yelo: o seu ciclo mensal chegou ao fim e o seu perfil entrou em pausa para novas buscas.\n\n${perfSnippet}\n\nPara não quebrar a consistência que o algoritmo já gerou para você e manter o seu consultório virtual ativo recebendo pacientes, basta renovar o plano.\n\nÉ bem prático: acesse seu painel na Yelo, vá em *"Ajustes" > "Assinaturas e Planos"* e escolha o pagamento via Cartão ou Pix.\n\nSe precisar de qualquer ajuda com o acesso, estou à disposição! 🌿`;
                }
            } else if (actionType === 'churn') {
                try {
                    if (window.showToast) window.showToast('Gerando copy de resgate com IA... Aguarde.', 'info');
                    const tokenAdmin = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? (localStorage.getItem('Yelo_token') || 'cookie_auth_active') : (localStorage.getItem('Yelo_token') || localStorage.getItem('Yelo_token_admin') || '');
                    const resAi = await fetch(`${API_BASE_URL}/api/admin/psychologists/${id}/ai-churn-message`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${tokenAdmin}`, 'Content-Type': 'application/json' },
                        credentials: 'include'
                    });
                    const data = await resAi.json();
                    if (data.whatsappCopy) {
                        msg = data.whatsappCopy;
                    } else {
                        if (window.showToast) window.showToast(data.error || "Erro ao gerar copy de resgate", "error");
                        return;
                    }
                } catch (e) {
                    if (window.showToast) window.showToast("Erro na IA: " + e.message, "error");
                    return;
                }
            } else if (actionType === 'expiring_trial') {
                try {
                    if (window.showToast) window.showToast('Gerando mensagem consultiva com IA... Aguarde.', 'info');
                    const tokenAdmin = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? (localStorage.getItem('Yelo_token') || 'cookie_auth_active') : (localStorage.getItem('Yelo_token') || localStorage.getItem('Yelo_token_admin') || '');
                    const resAi = await fetch(`${API_BASE_URL}/api/admin/psychologists/${id}/ai-expiring-trial-message`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${tokenAdmin}`, 'Content-Type': 'application/json' },
                        credentials: 'include'
                    });
                    const data = await resAi.json();
                    if (data.whatsappCopy) {
                        msg = data.whatsappCopy;
                    } else {
                        if (window.showToast) window.showToast(data.error || "Erro ao gerar copy consultiva", "error");
                        return;
                    }
                } catch (e) {
                    if (window.showToast) window.showToast("Erro na IA: " + e.message, "error");
                    return;
                }
            } else if (actionType === 'billing_feedback') {
                let baseUrlFeedback = window.location.origin.includes('localhost') ? 'http://localhost:3000' : 'https://www.yelopsi.com.br';
                let linkFeedback = feedbackToken ? `${baseUrlFeedback}/magic-feedback?token=${feedbackToken}` : `${baseUrlFeedback}/psi/dashboard`;

                const pendingCount = metrics.pendingCount || 1;
                const isFirst = metrics.isFirstFeedbackRequest !== false;

                let introText = '';

                if (pendingCount > 1) {
                    introText = `Alguns pacientes entraram`;
                } else {
                    if (patientName && patientName.toLowerCase() !== 'visitante' && patientName.toLowerCase() !== 'um paciente') {
                        introText = `O(a) paciente ${patientName} entrou`;
                    } else {
                        introText = `Um paciente entrou`;
                    }
                }

                if (isFirst) {
                    msg = `Olá, ${firstName}! Tudo bem?\n\n${introText} em contato com você pela Yelo. Você pode acessar o link abaixo e informar:\n\n• A mensagem chegou?\n• O paciente iniciou a terapia?\n\nLeva menos de 1 minuto e essa informação é essencial para avaliarmos a qualidade dos encaminhamentos.\n\n*Responder agora:*\n👉 ${linkFeedback}\n\nObrigado! 🌿`;
                } else {
                    let introTextRecorrente = '';
                    if (pendingCount > 1) {
                        introTextRecorrente = `mais alguns pacientes tentaram`;
                    } else {
                        if (patientName && patientName.toLowerCase() !== 'visitante' && patientName.toLowerCase() !== 'um paciente') {
                            introTextRecorrente = `o(a) paciente ${patientName} tentou`;
                        } else {
                            introTextRecorrente = `mais um paciente tentou`;
                        }
                    }

                    msg = `Olá, ${firstName}! Tudo bem?\n\nO seu perfil continua gerando resultados na Yelo! ✨\nPercebemos que ${introTextRecorrente} entrar em contato com você recentemente.\n\nPara mantermos o seu perfil forte e continuarmos te indicando no nosso ranking, precisamos apenas da sua confirmação rápida. Acesse o link abaixo e nos conte:\n\n• A mensagem chegou?\n• O paciente iniciou a terapia?\n\nLeva menos de 1 minuto!\n\n*Responder agora:*\n👉 ${linkFeedback}\n\nMuito obrigado pela parceria! 🌿`;
                }
            } else if (actionType === 'low_performance') {
                try {
                    if (window.showToast) window.showToast('Gerando consultoria com IA... Aguarde.', 'info');
                    const tokenAdmin = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? (localStorage.getItem('Yelo_token') || 'cookie_auth_active') : (localStorage.getItem('Yelo_token') || localStorage.getItem('Yelo_token_admin') || '');
                    const resAi = await fetch(`${API_BASE_URL}/api/admin/psychologists/${id}/ai-diagnosis`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${tokenAdmin}`, 'Content-Type': 'application/json' },
                        credentials: 'include'
                    });
                    const data = await resAi.json();
                    if (data.whatsappCopy) {
                        msg = data.whatsappCopy;
                    } else {
                        if (window.showToast) window.showToast(data.error || "Erro ao gerar consultoria", "error");
                        return;
                    }
                } catch (e) {
                    if (window.showToast) window.showToast("Erro na IA: " + e.message, "error");
                    return;
                }
            } else if (actionType === 'conversion_failure') {
                try {
                    if (window.showToast) window.showToast('Analisando perfil para fundo de funil... Aguarde.', 'info');
                    const tokenAdmin = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? (localStorage.getItem('Yelo_token') || 'cookie_auth_active') : (localStorage.getItem('Yelo_token') || localStorage.getItem('Yelo_token_admin') || '');
                    const resAi = await fetch(`${API_BASE_URL}/api/admin/psychologists/${id}/ai-conversion-failure`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${tokenAdmin}`, 'Content-Type': 'application/json' },
                        credentials: 'include'
                    });
                    if (resAi.status === 400) {
                        const data = await resAi.json().catch(() => ({}));
                        if (popupWindow) popupWindow.close();
                        if (window.showToast) window.showToast(data.error || 'Ação indisponível: o psicólogo não possui contatos recebidos sem fechamento.', 'error');
                        return;
                    }
                    if (resAi.ok) {
                        const data = await resAi.json();
                        if (data && data.whatsappCopy) {
                            msg = data.whatsappCopy;
                        }
                    }
                } catch (e) {
                    console.warn("Aviso ao buscar copy de conversão:", e);
                }

                if (!msg) {
                    msg = `Olá, ${firstName}! Tudo bem?\n\nEstava acompanhando as métricas do seu perfil na Yelo e é muito bom ver que a sua página está gerando interesse e atraindo cliques no WhatsApp! Notei, porém, que os últimos contatos acabaram ainda não avançando para o agendamento.\n\nQuando o paciente clica no WhatsApp, os primeiros minutos de acolhimento e a forma de conduzir a conversa até o valor da sessão fazem toda a diferença. Recomendo dar uma olhada na ferramenta *Clínica > Manual de Conversão* lá no seu painel — preparamos roteiros práticos justamente para evitar que o paciente deixe no vácuo.\n\nQualquer dúvida ou se quiser trocar uma ideia sobre a abordagem inicial, estou por aqui! 🌿`;
                }
            } else if (actionType === 'negotiation') {
                const metrics = metricsStr && metricsStr !== '{}' ? JSON.parse(decodeURIComponent(metricsStr)) : {};
                const dataNeg = metrics.dataNeg || 'alguns dias';
                msg = `Olá, ${firstName}. Como vai?\n\nPreciso da sua ajuda com um retorno rápido.\n\nVocê estava em negociação com ${patientName} desde ${dataNeg}:\n\n• Conseguiram conversar novamente?\n• O paciente iniciou a terapia?\n\nLeva menos de 1 minuto e essa informação é essencial para avaliarmos a qualidade dos encaminhamentos.\n\nPara responder, acesse sua conta na Yelo e vá até a opção *Evolução > Histórico de Contatos* e mude o status "⏳ Em negociação".\n\nObrigado! 🌿`;
            } else if (actionType === 'copilot_followup') {
                try {
                    if (window.showToast) window.showToast('Gerando mensagem personalizada com Copilot + Banco... Aguarde.', 'info');
                    if (!metrics.followUpId) {
                        throw new Error('Identificador do follow-up ausente.');
                    }
                    const tokenAdmin = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? (localStorage.getItem('Yelo_token') || 'cookie_auth_active') : (localStorage.getItem('Yelo_token') || localStorage.getItem('Yelo_token_admin') || '');
                    const resAi = await fetch(`${API_BASE_URL}/api/admin/copilot/followups/${metrics.followUpId}/ai-message`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${tokenAdmin}`, 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({ psychologistId: id })
                    });
                    const data = await resAi.json().catch(() => ({}));
                    if (resAi.ok && data.whatsappCopy) {
                        msg = data.whatsappCopy;
                    } else {
                        if (popupWindow) popupWindow.close();
                        if (window.showToast) window.showToast(data.error || 'Erro ao gerar mensagem do follow-up.', 'error');
                        return;
                    }
                } catch (e) {
                    if (popupWindow) popupWindow.close();
                    if (window.showToast) window.showToast('Erro ao gerar mensagem: ' + e.message, 'error');
                    return;
                }
            }

            // Formata e sanitiza para o parser nativo do WhatsApp não perder a formatação
            msg = formatForWhatsApp(msg);

            // Se o psicólogo não possui telefone cadastrado e o admin não informou manualmente:
            if (!cleanPhone) {
                if (popupWindow) popupWindow.close();
                try {
                    await navigator.clipboard.writeText(msg);
                    if (window.showToast) window.showToast('Mensagem gerada e copiada para a área de transferência! (Profissional sem telefone)', 'success');
                    else alert('Mensagem gerada e copiada para a área de transferência!');
                } catch (_) {
                    prompt('Profissional sem telefone cadastrado. Copie o texto gerado abaixo:', msg);
                }
                return;
            }

            // Garante formato 55DDD999999999 sem duplicar o DDI 55
            let fullPhone = cleanPhone;
            if (fullPhone.length === 10 || fullPhone.length === 11) {
                fullPhone = '55' + fullPhone;
            }

            // Links de envio do WhatsApp
            const webWhatsAppUrl = `https://api.whatsapp.com/send?phone=${fullPhone}&text=${encodeURIComponent(msg)}`;
            const nativeWhatsAppUrl = `whatsapp://send?phone=${fullPhone}&text=${encodeURIComponent(msg)}`;

            // 1. Registra o envio no banco ANTES de abrir o WhatsApp (com timeout de 5s + 1 retry em erro de rede)
            const actionPayload = {
                actionType,
                messageContent: msg
            };
            if (metrics.performanceSegment) {
                actionPayload.performanceSegment = metrics.performanceSegment;
            }
            if (metrics.followUpId) {
                actionPayload.followUpId = metrics.followUpId;
            }

            const sendActionSentWithRetry = async () => {
                let lastErr = null;
                for (let attempt = 0; attempt < 2; attempt++) {
                    const controller = new AbortController();
                    const timerId = setTimeout(() => controller.abort(), 5000);
                    try {
                        const r = await fetch(`${API_BASE_URL}/api/admin/psychologists/${id}/action-sent`, {
                            method: 'PATCH',
                            headers: buildAdminHeaders({ 'Content-Type': 'application/json' }),
                            credentials: 'include',
                            cache: 'no-store',
                            keepalive: true,
                            signal: controller.signal,
                            body: JSON.stringify(actionPayload)
                        });
                        clearTimeout(timerId);
                        return r;
                    } catch (err) {
                        clearTimeout(timerId);
                        lastErr = err;
                    }
                }
                throw lastErr || new Error('Falha de rede ao registrar ação.');
            };

            let patchRes;
            try {
                patchRes = await sendActionSentWithRetry();
            } catch (err) {
                console.error('Erro de rede ao marcar ação como enviada:', err);
                if (popupWindow && !popupWindow.closed) popupWindow.close();
                if (window.showToast) window.showToast('Não foi possível registrar o follow-up no sistema. Tente novamente.', 'error');
                return;
            }

            if (!patchRes || !patchRes.ok) {
                console.error('Resposta não OK ao marcar ação como enviada:', patchRes && patchRes.status);
                if (popupWindow && !popupWindow.closed) popupWindow.close();
                if (window.showToast) window.showToast('Não foi possível registrar o follow-up no sistema. Tente novamente.', 'error');
                return;
            }

            const respData = await patchRes.json().catch(() => ({}));
            window.__sentPendingActionKeys.set(actionKey, Date.now());
            window.__crmNeedsPendingSync = true;
            actionRegistered = true;
            removePendingActionRow(actionKey);

            if (respData?.scheduledNextEvaluation?.dueAt) {
                const nextDateBr = new Date(respData.scheduledNextEvaluation.dueAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
                if (window.showToast) window.showToast(`Ação registrada! Nova avaliação pós-ajuste agendada para ${nextDateBr}.`, 'success');
            } else if (window.showToast) {
                window.showToast('Ação registrada com sucesso!', 'success');
            }

            // 2. Abre o WhatsApp somente após confirmação da baixa no banco
            if (isMobile) {
                const tempLink = document.createElement('a');
                tempLink.href = nativeWhatsAppUrl;
                tempLink.style.display = 'none';
                document.body.appendChild(tempLink);
                tempLink.click();
                setTimeout(() => tempLink.remove(), 1000);
            } else if (popupWindow && !popupWindow.closed) {
                popupWindow.location.href = webWhatsAppUrl;
            } else {
                const win = window.open(webWhatsAppUrl, '_blank');
                if (!win) {
                    window.location.href = webWhatsAppUrl;
                }
            }
        } catch (err) {
            console.error('Erro em sendWhatsAppAction:', err);
            if (popupWindow && !popupWindow.closed) popupWindow.close();
            if (window.showToast) window.showToast('Erro ao processar mensagem: ' + (err.message || err), 'error');
        } finally {
            window.__sendingPendingActionKeys.delete(actionKey);
            if (btnElement && !actionRegistered) {
                btnElement.disabled = false;
                btnElement.innerHTML = originalHtml;
            }
        }
    };

    function renderTable(psis) {
        updateTableHeaders('standard');
        tableBody.innerHTML = '';
        if (psis.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 40px; color: var(--cinza-texto);">Nenhum profissional encontrado.</td></tr>`;
            return;
        }

        let copiedList = JSON.parse(localStorage.getItem('yelo_psi_copied_analysis') || '[]');
        let pendingReminders = JSON.parse(localStorage.getItem('yelo_psi_pending_reminder') || '[]');

        psis.forEach(psy => {
            const isVip = psy.is_exempt === true;
            const isDeleted = psy.deletedAt !== null && psy.deletedAt !== undefined;

            // 🧠 Sincronização Híbrida: Lê do Banco de Dados (isProfileAnalyzed) ou do cache local do navegador
            const isCopied = psy.isProfileAnalyzed === true || copiedList.includes(String(psy.id));
            const copyBadge = isCopied ? '<span class="badge-copied" title="Análise Copiada" style="margin-left: 5px; font-size: 0.8rem;">✅</span>' : '';

            const hasPlaybookSent = psy.msg_analysis_sent_at || psy.msg_incomplete_profile_sent_at || psy.msg_churn_followup_sent_at || psy.msg_paid_churn_sent_at || psy.admin_billing_sent_at || (psy.aiOptimizationHistory && psy.aiOptimizationHistory.length > 0);
            const pendingBadge = (hasPlaybookSent || pendingReminders.includes(String(psy.id))) ? '<span class="badge-pending" title="Playbook/Mensagem Enviada (Salvo no Banco de Dados)" style="margin-left: 5px; font-size: 0.8rem;">✉️</span>' : '';
            const dataInscricao = new Date(psy.createdAt).toLocaleDateString('pt-BR');

            let statusLabel = psy.status || 'inativo';
            let statusClass = `status-${psy.status || 'inactive'}`;

            if (isDeleted) {
                statusLabel = 'excluído';
                statusClass = 'status-cancelada';
            } else if (psy.status === 'active') {
                if (isVip) {
                    statusLabel = 'VIP';
                } else if (psy.plano === 'Comunidade') {
                    statusLabel = 'Comunidade';
                    statusClass = 'status-pending';
                } else if (psy.planExpiresAt && new Date(psy.planExpiresAt) <= new Date()) {
                    // Força status "Expirado" no front caso a data já tenha passado (Lazy Evaluation Fallback)
                    statusLabel = 'Expirado';
                    statusClass = 'status-inactive';
                } else if (!psy.subscriptionId && !(psy.subscription_payments_count && psy.subscription_payments_count > 0)) {
                    statusLabel = 'Trial';
                    statusClass = 'status-pending'; // Trial usa cor amarela/pendente
                } else {
                    statusLabel = 'Ativo';
                    // statusClass já é status-active
                }
            } else if (psy.status === 'pending') {
                statusLabel = 'Incompleto';
            } else if (psy.status === 'inactive') {
                statusLabel = 'Expirado';
            }

            const planoName = psy.plano ? (psy.plano.charAt(0).toUpperCase() + psy.plano.slice(1).toLowerCase()) : 'Nenhum';
            const { score } = calculateProfileHealth(psy);

            let scoreColor = '#ef4444';
            if (score >= 75) scoreColor = '#10b981';
            else if (score >= 50) scoreColor = '#f59e0b';

            // Gamificação Level
            const levelMap = { 'nivel_iniciante': 'Iniciante', 'nivel_verificado': 'Verificado', 'nivel_ativo': 'Ativo', 'nivel_especialista': 'Especialista', 'nivel_mentor': 'Mentor' };
            const xpStr = psy.xp ? `${psy.xp} XP` : '0 XP';
            const levelStr = levelMap[psy.authority_level] || 'Iniciante';

            // UTM Source
            let utmBadge = `<span style="color: #94a3b8; font-size: 0.8rem;">Orgânico/Direto</span>`;
            if (psy.utm_source) {
                let badgeColor = '#64748b'; let bgBadge = '#f1f5f9';
                if (psy.utm_source === 'whatsapp') { badgeColor = '#10b981'; bgBadge = '#d1fae5'; }
                else if (psy.utm_source === 'meta_ads' || psy.utm_source === 'facebook' || psy.utm_source === 'instagram') { badgeColor = '#3b82f6'; bgBadge = '#dbeafe'; }
                else if (psy.utm_source === 'instagram_bio') { badgeColor = '#ec4899'; bgBadge = '#fce7f3'; }
                else if (psy.utm_source === 'google') { badgeColor = '#f59e0b'; bgBadge = '#fef3c7'; }

                utmBadge = `<span class="utm-pill-tag" style="background: ${bgBadge}; color: ${badgeColor};">${psy.utm_source}</span>`;
                if (psy.utm_medium) utmBadge += `<br><span style="font-size: 0.72rem; color: #64748b; margin-top: 3px; display: inline-block;">${psy.utm_medium}</span>`;
                if (psy.utm_content) utmBadge += `<br><span style="font-size: 0.72rem; color: #94a3b8; font-style: italic; display: inline-block;">${psy.utm_content}</span>`;
            }

            const safeTitleName = (psy.nome || '').replace(/"/g, '&quot;');
            const safeDeleteName = (psy.nome || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');

            const row = document.createElement('tr');
            row.innerHTML = `
                <td data-label="Profissional">
                    <div style="display: flex; align-items: center; gap: 12px; width: 100%;">
                        ${psy.fotoUrl ? `<img src="${psy.fotoUrl}" class="avatar-img" style="width:38px; min-width:38px; max-width:38px; height:38px; min-height:38px; max-height:38px; aspect-ratio: 1 / 1; border-radius:50%; object-fit:cover; flex: 0 0 38px; flex-shrink:0; flex-grow:0; border: 1px solid #e2e8f0;">` : `<div class="avatar-placeholder" style="width: 38px; min-width: 38px; max-width: 38px; height: 38px; min-height: 38px; max-height: 38px; aspect-ratio: 1 / 1; border-radius: 50%; background-color: #f0fdf4; color: #166534; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 0.88rem; flex: 0 0 38px; flex-shrink:0; flex-grow:0; border: 1px solid #bbf7d0;">${(psy.nome || '?').charAt(0).toUpperCase()}</div>`}
                        <div class="profissional-info-col" style="display: flex; flex-direction: column; max-width: calc(100% - 50px); min-width: 0; flex: 1;">
                            <strong style="color: var(--verde-escuro); cursor: pointer; white-space: normal; word-break: break-word; line-height: 1.3;" onclick="window.openCSDrawer('${psy.id}')" id="name-psy-${psy.id}" title="${safeTitleName}">${psy.nome}${copyBadge}${pendingBadge}</strong>
                            <span style="font-size: 0.75rem; color: #64748b; white-space: normal; word-break: break-word; margin-top: 2px;" title="${psy.email}">${psy.email}</span>
                        </div>
                    </div>
                </td>
                <td data-label="Status / Plano">
                    <span class="status ${statusClass}" style="margin-bottom: 4px;">${statusLabel}</span><br>
                    <span style="font-size: 0.8rem; font-weight: 600; color: #475569;">${planoName}</span>
                </td>
                <td data-label="Força do Perfil">
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <div style="width: 50px; height: 6px; background: #e2e8f0; border-radius: 3px; overflow: hidden;">
                            <div style="width: ${score}%; height: 100%; background: ${scoreColor};"></div>
                        </div>
                        <span style="font-size: 0.85rem; font-weight: 600; color: ${scoreColor};">${score}%</span>
                    </div>
                </td>
                <td data-label="Origem (UTM)">
                    ${utmBadge}
                </td>
                <td data-label="Data de Inscrição">
                    <span style="color: #64748b; font-size: 0.88rem; font-weight: 500;">${dataInscricao}</span>
                </td>
                <td data-label="Ações CS" style="white-space: nowrap; text-align: right;">
                    <button class="btn-tabela" onclick="window.openCSDrawer('${psy.id}')" title="Visão 360 do Profissional">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path></svg>
                        <span>Visão 360</span>
                    </button>
                    ${isDeleted ? '' : `<button class="btn-tabela btn-tabela-perigo" onclick="window.forceDeletePsy('${psy.id}', '${safeDeleteName}')" style="margin-left: 6px;" title="Excluir Profissional"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg> <span>Excluir</span></button>`}
                </td>
            `;
            tableBody.appendChild(row);
        });
    }

    window.forceDeletePsy = function (id, name) {
        if (window.openConfirmationModal) {
            window.openConfirmationModal('Excluir Profissional', `Tem certeza que deseja excluir o psicólogo <strong>${name}</strong> permanentemente?`, async () => {
                try {
                    const res = await fetch(`${API_BASE_URL}/api/admin/psychologists/${id}`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` } });
                    if (res.ok) { window.showToast('Excluído com sucesso.', 'success'); fetchAndRenderPsis(1); }
                    else throw new Error('Erro ao excluir');
                } catch (e) { window.showToast(e.message, 'error'); }
            });
        }
    };

    function renderPagination(totalPages, currentPage, totalItems, limit) {
        window.currentCrmPage = currentPage;
        const infoEl = document.getElementById('pagination-info');
        const btnPrev = document.getElementById('btn-prev-page');
        const btnNext = document.getElementById('btn-next-page');

        if (!infoEl || !btnPrev || !btnNext) return;

        const effectiveTotal = totalItems || (totalPages * limit) || 0;
        const startItem = effectiveTotal === 0 ? 0 : ((currentPage - 1) * limit) + 1;
        const endItem = Math.min(currentPage * limit, effectiveTotal);

        infoEl.textContent = `Mostrando ${startItem}–${endItem} de ${effectiveTotal}`;

        btnPrev.disabled = currentPage <= 1;
        btnNext.disabled = currentPage >= totalPages || totalPages === 0;
    }
    window.loadCrmPsisPage = function (p) { fetchAndRenderPsis(p); };

    // Ouvinte para quando um VIP for atualizado pelo modal global
    const onVipStatusUpdated = () => {
        fetchAndRenderPsis(1);
        if (typeof window.closeCSDrawer === 'function') window.closeCSDrawer();
    };
    window.addEventListener('vipStatusUpdated', onVipStatusUpdated);

    window.cleanupPage = function () {
        window.removeEventListener('vipStatusUpdated', onVipStatusUpdated);
    };

    // ==============================================
    // LÓGICA DE APROVAÇÃO DE PERGUNTAS IA (Q&A)
    // ==============================================
    async function loadPendingQuestions() {
        const tbody = document.getElementById('crm-qna-pending-body');
        if (!tbody) return;

        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/qna/pending`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) throw new Error('Falha ao buscar perguntas.');

            const questions = await res.json();
            tbody.innerHTML = '';

            if (questions.length === 0) {
                tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px; color: #64748b;">Nenhuma pergunta pendente no momento.</td></tr>`;
                return;
            }

            questions.forEach(q => {
                const tr = document.createElement('tr');
                const dateStr = new Date(q.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                tr.innerHTML = `
                    <td data-label="Data">
                        <div style="text-align: left; color: #64748b; font-size: 0.85rem; padding: 10px 0;">${dateStr}</div>
                    </td>
                    <td data-label="Conteúdo">
                        <textarea id="edit-content-${q.id}" style="width: 100%; min-height: 80px; padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-family: inherit; font-size: 0.9rem; color: #334155; resize: vertical; margin: 10px 0; outline: none; transition: border-color 0.2s;" onfocus="this.style.borderColor='#1B4332'" onblur="this.style.borderColor='#cbd5e1'">${q.content}</textarea>
                    </td>
                    <td data-label="Título SEO">
                        <textarea id="edit-title-${q.id}" style="width: 100%; min-height: 60px; padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-family: inherit; font-size: 0.9rem; font-weight: 500; color: #1e293b; resize: vertical; margin: 10px 0; outline: none; transition: border-color 0.2s;" onfocus="this.style.borderColor='#1B4332'" onblur="this.style.borderColor='#cbd5e1'">${q.title || ''}</textarea>
                    </td>
                    <td data-label="Ações">
                        <div style="text-align: right; padding: 10px 0; display: flex; flex-direction: column; gap: 8px; align-items: flex-end;">
                            <button onclick="window.moderateQuestion(${q.id}, 'approve')" style="background: #10b981; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 0.85rem; font-weight: bold; width: 100px;">Aprovar</button>
                            <button onclick="window.moderateQuestion(${q.id}, 'reject')" style="background: #ef4444; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 0.85rem; font-weight: bold; width: 100px;">Rejeitar</button>
                        </div>
                    </td>
                `;
                tbody.appendChild(tr);
            });
        } catch (e) {
            tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px; color: #ef4444;">Erro ao carregar perguntas: ${e.message}</td></tr>`;
        }
    }

    window.moderateQuestion = async function (id, action) {
        let title = undefined;
        let content = undefined;

        if (action === 'approve') {
            const titleEl = document.getElementById(`edit-title-${id}`);
            const contentEl = document.getElementById(`edit-content-${id}`);
            if (titleEl) title = titleEl.value.trim();
            if (contentEl) content = contentEl.value.trim();

            if (!content) {
                if (window.showToast) window.showToast("O conteúdo da pergunta não pode estar vazio.", "error");
                else alert("O conteúdo da pergunta não pode estar vazio.");
                return;
            }
        }

        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/qna/${id}/moderate`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ action, title, content })
            });

            const data = await res.json();
            if (res.ok) {
                if (window.showToast) window.showToast(data.message, 'success');
                loadPendingQuestions();
            } else {
                throw new Error(data.error || 'Erro na moderação');
            }
        } catch (e) {
            if (window.showToast) window.showToast(e.message, 'error');
            else alert(e.message);
        }
    };

    loadPendingQuestions();
    // ==============================================

    // ==============================================
    // MODERAÇÃO DE IA (MOTOR EDITORIAL)
    // ==============================================

    function escapeAiHtml(raw) {
        return String(raw || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function parseAiDraftMeta(rawMeta) {
        if (!rawMeta || typeof rawMeta !== 'string') return {};
        const trimmed = rawMeta.trim();
        if (!trimmed.startsWith('{')) return {};
        try {
            return JSON.parse(trimmed) || {};
        } catch (_) {
            return {};
        }
    }

    function updateAiDraftsBadge(count) {
        const badge = document.getElementById('ai-drafts-badge');
        if (!badge) return;
        const safeCount = Number(count) || 0;
        if (safeCount > 0) {
            badge.textContent = safeCount;
            badge.style.display = 'inline-flex';
        } else {
            badge.textContent = '0';
            badge.style.display = 'none';
        }
    }

    async function refreshAiDraftsCount() {
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/qna/ai-drafts`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) return;
            const drafts = await res.json();
            if (Array.isArray(drafts)) updateAiDraftsBadge(drafts.length);
        } catch (_) {}
    }

    window.toggleAiDrawer = function () {
        const drawer = document.getElementById('ai-drawer');
        if (drawer) {
            drawer.classList.toggle('active');
            if (drawer.classList.contains('active')) {
                loadAiDrafts();
            }
        }
    };

    async function loadAiDrafts() {
        const listContainer = document.getElementById('ai-drafts-list');
        if (!listContainer) return;

        listContainer.innerHTML = '<div style="text-align: center; color: #94a3b8; margin-top: 40px;">Carregando rascunhos...</div>';

        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/qna/ai-drafts`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const drafts = await res.json();

            if (!res.ok) throw new Error(drafts.error || 'Erro ao carregar rascunhos da IA');

            listContainer.innerHTML = '';
            const safeDrafts = Array.isArray(drafts) ? drafts : [];
            updateAiDraftsBadge(safeDrafts.length);

            if (safeDrafts.length === 0) {
                listContainer.innerHTML = '<div style="text-align: center; color: #94a3b8; margin-top: 40px; padding: 20px;">Nenhum rascunho de IA pendente no momento.</div>';
                return;
            }

            safeDrafts.forEach(draft => {
                const card = document.createElement('div');
                card.style.cssText = "background: white; border: 1px solid #e2e8f0; border-radius: 12px; padding: 15px; box-shadow: 0 2px 4px rgba(0,0,0,0.02); display: flex; flex-direction: column; gap: 10px;";

                const dateStr = new Date(draft.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
                const meta = parseAiDraftMeta(draft.meta_description);
                const topicLabel = meta.especialidade_label || meta.tema || '';
                const topicPill = topicLabel
                    ? `<span style="font-size: 0.72rem; color: #1B4332; background: #ecfdf5; border: 1px solid #bbf7d0; padding: 3px 8px; border-radius: 12px; font-weight: 600;">${escapeAiHtml(topicLabel)}</span>`
                    : '';
                const fiscalNote = meta.motivo_fiscal
                    ? `<div style="font-size: 0.76rem; color: #64748b; background: #f8fafc; padding: 6px 9px; border-radius: 8px; border-left: 3px solid #cbd5e1; line-height: 1.35;"><strong>Fiscal:</strong> ${escapeAiHtml(meta.motivo_fiscal)}</div>`
                    : '';

                card.innerHTML = `
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
                        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                            <span style="font-size: 0.75rem; color: #64748b; background: #f1f5f9; padding: 3px 8px; border-radius: 12px; font-weight: 600;">🤖 IA Gerador</span>
                            ${topicPill}
                        </div>
                        <span style="font-size: 0.75rem; color: #94a3b8;">${escapeAiHtml(dateStr)}</span>
                    </div>
                    <!-- O título será gerado pela Inteligência SEO no backend ao aprovar -->
                    <div style="position: relative; margin-top: 2px;">
                        <textarea id="ai-content-${draft.id}" style="width: 100%; border: 1px dashed transparent; font-size: 0.9rem; color: #475569; outline: none; resize: vertical; min-height: 80px; background: #f8fafc; border-radius: 8px; padding: 10px; padding-right: 30px; transition: all 0.2s;" onfocus="this.style.border='1px solid #1B4332'; this.style.background='white';" onblur="this.style.border='1px dashed transparent'; this.style.background='#f8fafc';" placeholder="Conteúdo da pergunta">${escapeAiHtml(draft.content)}</textarea>
                        <svg onclick="document.getElementById('ai-content-${draft.id}').focus()" style="position: absolute; right: 10px; top: 10px; cursor: pointer; color: #94a3b8;" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                    </div>
                    ${fiscalNote}
                    <div style="display: flex; gap: 10px; margin-top: 5px;">
                        <button onclick="window.moderateAiDraft(${draft.id}, 'reject')" style="flex: 1; padding: 8px; border: 1px solid #ef4444; background: white; color: #ef4444; border-radius: 8px; font-weight: 600; cursor: pointer; transition: all 0.2s;">❌ Rejeitar</button>
                        <button onclick="window.moderateAiDraft(${draft.id}, 'approve')" style="flex: 1; padding: 8px; border: none; background: #1B4332; color: white; border-radius: 8px; font-weight: 600; cursor: pointer; transition: all 0.2s;">✅ Aprovar (Gera SEO)</button>
                    </div>
                `;

                listContainer.appendChild(card);
            });

        } catch (error) {
            listContainer.innerHTML = `<div style="text-align: center; color: #ef4444; margin-top: 40px; padding: 20px;">Erro: ${escapeAiHtml(error.message)}</div>`;
        }
    }

    window.moderateAiDraft = async function (id, action) {
        let content = '';

        if (action === 'approve') {
            const contentEl = document.getElementById(`ai-content-${id}`);
            if (contentEl) content = contentEl.value.trim();

            if (!content) {
                if (window.showToast) window.showToast("O conteúdo não pode estar vazio.", "error");
                else alert("O conteúdo não pode estar vazio.");
                return;
            }
        }

        try {
            const method = action === 'approve' ? 'PUT' : 'DELETE';
            const url = action === 'approve' ? `${API_BASE_URL}/api/admin/qna/ai-drafts/${id}/approve` : `${API_BASE_URL}/api/admin/qna/ai-drafts/${id}`;

            const res = await fetch(url, {
                method,
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: action === 'approve' ? JSON.stringify({ content }) : undefined
            });

            const data = await res.json();
            if (res.ok) {
                if (window.showToast) window.showToast(data.message, 'success');
                loadAiDrafts();
            } else {
                throw new Error(data.error || 'Erro na moderação do rascunho');
            }
        } catch (e) {
            if (window.showToast) window.showToast(e.message, 'error');
            else alert(e.message);
        }
    };

    window.forceAiGeneration = async function () {
        const btn = document.getElementById('btn-force-ai');
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span class="loading-spinner-sm" style="margin-right: 5px;"></span> Solicitando...';
        }

        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/qna/ai-drafts/generate-now`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });

            const data = await res.json();
            if (res.ok) {
                if (data.created === false) {
                    if (window.showToast) window.showToast(data.message, 'info');
                } else {
                    if (window.showToast) window.showToast(data.message, 'success');
                    // Recarrega a lista para mostrar a nova pergunta
                    loadAiDrafts();
                }
            } else {
                throw new Error(data.error || 'Erro ao forçar geração.');
            }
        } catch (e) {
            if (window.showToast) window.showToast(e.message, 'error');
            else alert(e.message);
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg> Forçar Geração Agora';
            }
        }
    };

    async function fetchPendingCounts() {
        try {
            const response = await fetch(`${API_BASE_URL}/api/admin/pending-actions`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (response.ok) {
                const pendingData = await response.json();
                const actionsArray = pendingData.pendingActions || pendingData || [];

                const countExpiring = actionsArray.filter(a => a.actionType === 'expiring_trial').length;
                const countPaidChurn = actionsArray.filter(a => ['paid_churn', 'billing_feedback', 'churn'].includes(a.actionType)).length;
                const countIncomplete = actionsArray.filter(a => a.actionType === 'incomplete').length;

                const elExp = document.getElementById('kpi-alerta-expiring');
                const elChurn = document.getElementById('kpi-alerta-paid-churn');
                const elInc = document.getElementById('kpi-alerta-pendentes');

                if (elExp) elExp.textContent = countExpiring;
                if (elChurn) elChurn.textContent = countPaidChurn;
                if (elInc) elInc.textContent = countIncomplete;
            }
        } catch (e) {
            console.error('Erro ao buscar badges de pendencias', e);
        }
    }

    fetchPendingCounts();
    refreshAiDraftsCount();
    fetchAndRenderPsis(1);
};