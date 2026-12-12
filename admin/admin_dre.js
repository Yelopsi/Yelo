(function () {
    'use strict';

    const API_BASE = window.API_BASE_URL || '';
    const TAX_REGIME_LABELS = {
        SIMPLES_NACIONAL: 'Simples Nacional',
        MEI: 'MEI',
        LUCRO_PRESUMIDO: 'Lucro Presumido',
        LUCRO_REAL: 'Lucro Real'
    };

    const PAGE_SIZE = 40;

    let state = {
        year: new Date().getFullYear(),
        month: new Date().getMonth() + 1,
        regime: 'accrual',
        report: null,
        chart: null,
        revPage: 1,
        collapsedGroups: new Set(),
        toastTimer: null,
        boundHandlers: []
    };

    function escapeHtml(val) {
        if (val === null || val === undefined) return '';
        return String(val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function activateDreTab(target, scrollTargetId = null) {
        const targetBtn = document.querySelector(`.dre-tab-btn[data-tab="${target}"]`);
        if (!targetBtn) return;
        document.querySelectorAll('.dre-tab-btn').forEach(b => {
            const isActive = b === targetBtn;
            b.classList.toggle('active', isActive);
            b.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
        document.querySelectorAll('.dre-tab-pane').forEach(p => p.classList.toggle('active', p.id === target));
        const viewLabel = document.getElementById('dre-view-trigger-label');
        if (viewLabel) {
            const labelSpan = targetBtn.querySelector('span:first-child');
            viewLabel.textContent = (labelSpan ? labelSpan.textContent : targetBtn.textContent).trim();
        }
        const viewDropdown = document.getElementById('dre-view-dropdown');
        const viewTrigger = document.getElementById('dre-view-trigger');
        if (viewDropdown) viewDropdown.classList.remove('open');
        if (viewTrigger) viewTrigger.setAttribute('aria-expanded', 'false');
        if (scrollTargetId) {
            setTimeout(() => {
                const el = document.getElementById(scrollTargetId);
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 80);
        }
    }

    const SHORT_MONTHS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    function fmtMonthKeyShort(mk) {
        const parts = String(mk || '').split('-');
        if (parts.length !== 2) return mk || '—';
        const idx = Number(parts[1]) - 1;
        return SHORT_MONTHS_PT[idx] ? `${SHORT_MONTHS_PT[idx]}/${parts[0]}` : mk;
    }

    function fmtCurrency(val) {
        const num = Number(val || 0);
        return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }

    function fmtSignedCurrency(val, sign) {
        const num = Number(val || 0);
        if (Math.abs(num) < 0.005) return fmtCurrency(0);
        if (sign === '-') return `(${fmtCurrency(Math.abs(num))})`;
        return fmtCurrency(num);
    }

    function fmtPct(val, showSign) {
        if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
        const n = Number(val);
        const prefix = showSign && n > 0 ? '+' : '';
        return `${prefix}${n.toFixed(1).replace('.', ',')}%`;
    }

    function getAuthHeaders(extra) {
        const token = localStorage.getItem('Yelo_admin_token') || localStorage.getItem('Yelo_token');
        const headers = { ...(extra || {}) };
        if (token && token !== 'cookie_auth_active') {
            headers.Authorization = `Bearer ${token}`;
        }
        return headers;
    }

    async function apiFetch(path, options) {
        const opts = {
            credentials: 'include',
            ...(options || {}),
            headers: getAuthHeaders(options && options.headers)
        };
        const res = await fetch(`${API_BASE}${path}`, opts);
        if (!res.ok) {
            let msg = `Erro HTTP ${res.status}`;
            try {
                const body = await res.json();
                if (body && body.error) msg = body.error;
            } catch (_) {}
            throw new Error(msg);
        }
        return res.json();
    }

    function showToast(msg, isError) {
        const el = document.getElementById('dre-toast');
        if (!el) return;
        el.textContent = msg;
        el.style.background = isError ? '#b91c1c' : '#0f172a';
        el.style.display = 'block';
        if (state.toastTimer) clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => {
            el.style.display = 'none';
        }, 3600);
    }

    function openYeloConfirmModal(title, bodyHtml, onConfirm) {
        if (typeof window.openConfirmationModal === 'function') {
            window.openConfirmationModal(title, bodyHtml, onConfirm);
            return;
        }
        const modal = document.getElementById('dre-confirm-fallback-modal');
        if (!modal) return;
        const titleEl = document.getElementById('dre-confirm-fallback-title');
        const bodyEl = document.getElementById('dre-confirm-fallback-body');
        const okBtn = document.getElementById('dre-confirm-fallback-ok');
        const cancelBtn = document.getElementById('dre-confirm-fallback-cancel');
        if (titleEl) titleEl.textContent = title;
        if (bodyEl) bodyEl.innerHTML = bodyHtml;
        const close = () => { modal.style.display = 'none'; };
        if (okBtn) okBtn.onclick = () => { close(); if (typeof onConfirm === 'function') onConfirm(); };
        if (cancelBtn) cancelBtn.onclick = close;
        modal.onclick = (e) => { if (e.target === modal) close(); };
        modal.style.display = 'flex';
    }

    function formatIsoDateBr(iso) {
        return iso ? String(iso).split('-').reverse().join('/') : '--';
    }

    function getPsiFirstName(nome) {
        const raw = String(nome || '').trim();
        if (!raw) return 'Profissional';
        return raw.split(/\s+/)[0] || 'Profissional';
    }

    function buildMissingNfDataCopy(item) {
        const firstName = getPsiFirstName(item?.psiNome);
        const valueFmt = fmtCurrency(item?.value || 0);
        const paidBr = formatIsoDateBr(item?.paidDate);

        return `Olá, ${firstName}! Tudo bem?\n\nEmitimos a Nota Fiscal (NFS-e) do seu pagamento na Yelo (referente a ${paidBr}, no valor de *${valueFmt}*, CNPJ ${item?.cnpjFormatted || ''}), mas o seu cadastro está sem o *e-mail* atualizado para o envio automático.\n\nVocê consegue conferir/atualizar o e-mail em *Ajustes > Meu Perfil* ou me confirmar por aqui para enviarmos o PDF da nota? Obrigado! 🌿`;
    }

    function buildNfServiceDescription(item, taxRegime = null, extraNote = '') {
        const valueFmt = fmtCurrency(item?.value || 0);
        const paidBr = formatIsoDateBr(item?.paidDate);
        const plano = item?.plano || 'Essencial';
        let regimeClause = '';
        if (taxRegime === 'MEI') {
            regimeClause = ' Documento emitido por MEI optante pelo Simples Nacional (LC 123/2006), sem retencao de ISSQN ou tributos federais na fonte.';
        } else if (taxRegime === 'SIMPLES_NACIONAL') {
            regimeClause = ' Documento emitido por empresa optante pelo Simples Nacional (LC 123/2006).';
        }
        const extra = extraNote && String(extraNote).trim() ? ` ${String(extraNote).trim()}` : '';
        return `Assinatura mensal da plataforma Yelo Saude Mental (Plano ${plano}) - Ref. pagamento ${paidBr} (${valueFmt}) - ID ${item?.paymentId || ''}.${regimeClause}${extra}`;
    }

    async function copyTextToClipboard(text) {
        const str = String(text || '');
        if (!str) return false;
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(str);
                return true;
            }
        } catch (_) {}
        try {
            const ta = document.createElement('textarea');
            ta.value = str;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed; left:-9999px; top:-9999px; opacity:0;';
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            document.body.removeChild(ta);
            return Boolean(ok);
        } catch (_) {
            return false;
        }
    }

    function on(el, event, handler) {
        if (!el) return;
        el.addEventListener(event, handler);
        state.boundHandlers.push({ el, event, handler });
    }

    function populateSelectors(meta, dreGroupOptions) {
        const yearSel = document.getElementById('dre-year-select');
        const monthSel = document.getElementById('dre-month-select');
        const regimeSel = document.getElementById('dre-regime-select');
        const expGroupSel = document.getElementById('exp-group');
        const expFilterGroupSel = document.getElementById('exp-filter-group');
        const recGroupSel = document.getElementById('rec-group');

        if (yearSel && meta && Array.isArray(meta.availableYears)) {
            yearSel.innerHTML = meta.availableYears
                .map(y => `<option value="${Number(y)}">${Number(y)}</option>`)
                .join('');
            yearSel.value = String(meta.year);
        }
        if (monthSel && meta) monthSel.value = String(meta.selectedMonth);
        if (regimeSel && meta) regimeSel.value = meta.regime;

        if (Array.isArray(dreGroupOptions)) {
            if (expGroupSel) {
                const prev = expGroupSel.value;
                expGroupSel.innerHTML = dreGroupOptions
                    .map(opt => `<option value="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</option>`)
                    .join('');
                expGroupSel.value = prev || 'OPEX_ADMIN';
            }
            if (recGroupSel) {
                const prevRec = recGroupSel.value;
                recGroupSel.innerHTML = dreGroupOptions
                    .map(opt => `<option value="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</option>`)
                    .join('');
                recGroupSel.value = prevRec || 'OPEX_ADMIN';
            }
            if (expFilterGroupSel) {
                const prevFilter = expFilterGroupSel.value || 'ALL';
                expFilterGroupSel.innerHTML = `<option value="ALL">Todas as Contas DRE</option>` + dreGroupOptions
                    .map(opt => `<option value="${escapeHtml(opt.value)}">${escapeHtml(opt.shortLabel)}</option>`)
                    .join('');
                expFilterGroupSel.value = prevFilter;
            }
        }
    }

    function renderHeaderAndKpis(report) {
        const { meta, company, selectedMonthSummary: sel, prevMonthSummary: prev, annualSummary: ann, alerts } = report;

        const nameEl = document.getElementById('dre-company-name');
        const cnpjEl = document.getElementById('dre-company-cnpj');
        const regimeBadge = document.getElementById('dre-tax-regime-badge');
        const statusBadge = document.getElementById('dre-month-status-badge');
        const taxPill = document.getElementById('dre-tax-source-pill');
        const inlineCloseBtn = document.getElementById('dre-btn-toggle-close-inline');

        if (nameEl) nameEl.textContent = company.legalName || 'Yelo Saúde Mental Ltda';
        if (cnpjEl) cnpjEl.textContent = company.cnpj ? `CNPJ: ${company.cnpj}` : 'CNPJ não configurado';
        if (regimeBadge) regimeBadge.textContent = TAX_REGIME_LABELS[company.taxRegime] || company.taxRegime || 'Simples Nacional';

        const isClosed = Boolean(sel.taxConfig && sel.taxConfig.isClosed);
        if (statusBadge) {
            statusBadge.textContent = isClosed ? `🔒 Fechado (${meta.selectedMonthKey})` : `🔓 Mês Aberto (${meta.selectedMonthKey})`;
            statusBadge.className = `dre-badge ${isClosed ? 'status-closed' : 'status-open'}`;
        }
        if (inlineCloseBtn) {
            inlineCloseBtn.textContent = isClosed ? '🔓 Reabrir Mês' : '🔒 Fechar Mês';
        }
        if (taxPill) {
            const varRate = sel.taxConfig && sel.taxConfig.variableRate !== null
                ? `${(sel.taxConfig.variableRate * 100).toFixed(2).replace('.', ',')}%`
                : '0%';
            const fixedTax = sel.taxConfig && sel.taxConfig.fixedMonthly ? fmtCurrency(sel.taxConfig.fixedMonthly) : 'R$ 0,00';
            const srcLabel = (sel.taxConfig?.taxSource === 'MONTHLY_SNAPSHOT' || sel.taxConfig?.taxSource === 'MONTH_SNAPSHOT')
                ? 'Mês'
                : ((sel.taxConfig?.taxSource === 'GLOBAL_SETTING' || sel.taxConfig?.taxSource === 'SYSTEM_DEFAULT') ? 'Padrão' : 'Não config.');
            taxPill.textContent = `Regra Fiscal (${srcLabel}): ${varRate} + ${fixedTax}`;
        }

        const printComp = document.getElementById('dre-print-company');
        const printMeta = document.getElementById('dre-print-meta');
        const printSign = document.getElementById('dre-print-sign-company');
        if (printComp) printComp.textContent = `${company.legalName || 'Yelo'} ${company.cnpj ? `— CNPJ: ${company.cnpj}` : ''} (${TAX_REGIME_LABELS[company.taxRegime] || ''})`;
        if (printMeta) printMeta.textContent = `Exercício: ${meta.year} | Competência Ref.: ${meta.selectedMonthLabel}/${meta.year} | ${meta.regimeLabel}`;
        if (printSign) printSign.textContent = company.legalName || 'Representante Legal';

        const alertsEl = document.getElementById('dre-alerts');
        if (alertsEl) {
            alertsEl.innerHTML = (alerts || []).map(a => `
                <div class="dre-alert ${escapeHtml(a.type || 'info')}">
                    <div>
                        <strong>${escapeHtml(a.title)}:</strong> ${escapeHtml(a.message)}
                    </div>
                    ${a.code === 'MISSING_TAX_CONFIG'
                        ? '<button type="button" class="dre-btn dre-btn-outline dre-alert-cfg-btn">Configurar agora</button>'
                        : (a.code === 'PENDING_CNPJ_NF'
                            ? '<button type="button" class="dre-btn dre-btn-outline dre-alert-nf-btn">Ver fila NFS-e</button>'
                            : '')}
                </div>
            `).join('');
            const cfgBtn = alertsEl.querySelector('.dre-alert-cfg-btn');
            if (cfgBtn) cfgBtn.addEventListener('click', openFiscalModal);
            const nfBtn = alertsEl.querySelector('.dre-alert-nf-btn');
            if (nfBtn) {
                nfBtn.addEventListener('click', () => {
                    activateDreTab('tab-dre-razao', 'dre-cnpj-nf-card');
                });
            }
        }

        const prevLabel = meta.prevMonthKey || 'mês ant.';
        const cmp = report.kpiComparison || null;
        const isPaceMode = cmp && cmp.mode === 'PACE_PROJECTION';
        const cmpSuffix = isPaceMode ? 'ritmo' : 'm/m';
        const cmpProj = cmp && cmp.projected ? cmp.projected : {};
        const cmpPrev = cmp && cmp.previous ? cmp.previous : {};

        const formatKpiTrend = (metricKey, currFallback, previousFallback, isReversed = false) => {
            const curNum = Number(isPaceMode && cmpProj[metricKey] !== undefined ? cmpProj[metricKey] : currFallback || 0);
            const prevNum = Number(cmpPrev[metricKey] !== undefined ? cmpPrev[metricKey] : previousFallback || 0);

            const tooltipText = isPaceMode
                ? `Comparação justa (mês parcial: ${cmp.daysElapsed} de ${cmp.daysInMonth} dias). Projeção no ritmo atual: ${fmtCurrency(curNum)}/mês (variáveis proporcionais + fixos 1x) vs ${escapeHtml(prevLabel)} completo (${fmtCurrency(prevNum)}).`
                : `Mês anterior (${escapeHtml(prevLabel)}): ${fmtCurrency(prevNum)}`;
            const titleAttr = `title="${tooltipText}"`;

            if (Math.abs(prevNum) < 0.01) {
                if (Math.abs(curNum) < 0.01) {
                    return `<span class="dre-trend-badge neutral" ${titleAttr}>▬ 0,0% ${cmpSuffix}</span>`;
                }
                const isUp = curNum > 0;
                const icon = isUp ? '▲' : '▼';
                const isGood = isReversed ? !isUp : isUp;
                const tone = isGood ? 'pos' : 'neg';
                return `<span class="dre-trend-badge ${tone}" ${titleAttr}>${icon} Novo</span>`;
            }

            const pct = ((curNum - prevNum) / Math.abs(prevNum)) * 100;
            if (Math.abs(pct) < 0.05) {
                return `<span class="dre-trend-badge neutral" ${titleAttr}>▬ 0,0% ${cmpSuffix}</span>`;
            }

            const isUp = pct > 0;
            const icon = isUp ? '▲' : '▼';
            const isGood = isReversed ? !isUp : isUp;
            const tone = isGood ? 'pos' : 'neg';
            return `<span class="dre-trend-badge ${tone}" ${titleAttr}>${icon} ${fmtPct(pct, true)} ${cmpSuffix}</span>`;
        };

        document.getElementById('kpi-paid-count').textContent = `${sel.paidCount || 0} pgtos`;
        document.getElementById('kpi-gross-rev').textContent = fmtCurrency(sel.grossRevenue);
        document.getElementById('kpi-gross-rev-year').textContent = fmtCurrency(ann.grossRevenue);
        document.getElementById('kpi-gross-delta').innerHTML = formatKpiTrend('grossRevenue', sel.grossRevenue, prev.grossRevenue, false);

        const rateTxt = sel.taxConfig && sel.taxConfig.variableRate !== null
            ? `${(sel.taxConfig.variableRate * 100).toFixed(1).replace('.', ',')}%`
            : '0%';
        document.getElementById('kpi-tax-rate').textContent = `Alíq. ${rateTxt}`;
        document.getElementById('kpi-deductions').textContent = fmtCurrency(sel.totalDeductions);
        document.getElementById('kpi-deductions-delta').innerHTML = formatKpiTrend('totalDeductions', sel.totalDeductions, prev.totalDeductions, true);
        document.getElementById('kpi-refunds').textContent = fmtCurrency(sel.refunds);
        document.getElementById('kpi-taxes').textContent = fmtCurrency(sel.taxesOnRevenue);

        document.getElementById('kpi-net-rev').textContent = fmtCurrency(sel.netRevenue);
        document.getElementById('kpi-net-rev-year').textContent = fmtCurrency(ann.netRevenue);
        document.getElementById('kpi-net-delta').innerHTML = formatKpiTrend('netRevenue', sel.netRevenue, prev.netRevenue, false);

        const selCostsOpex = (sel.totalCogs || 0) + (sel.totalOpex || 0);
        const prevCostsOpex = (prev.totalCogs || 0) + (prev.totalOpex || 0);
        document.getElementById('kpi-costs-opex').textContent = fmtCurrency(selCostsOpex);
        document.getElementById('kpi-costs-delta').innerHTML = formatKpiTrend('costsPlusOpex', selCostsOpex, prevCostsOpex, true);
        document.getElementById('kpi-cogs').textContent = fmtCurrency(sel.totalCogs);
        document.getElementById('kpi-opex').textContent = fmtCurrency(sel.totalOpex);

        document.getElementById('kpi-ebitda').textContent = fmtCurrency(sel.ebitda);
        document.getElementById('kpi-ebitda-margin').textContent = `Mg ${fmtPct(sel.ebitdaMarginPct)}`;
        document.getElementById('kpi-ebitda-year').textContent = fmtCurrency(ann.ebitda);
        document.getElementById('kpi-ebitda-delta').innerHTML = formatKpiTrend('ebitda', sel.ebitda, prev.ebitda, false);

        const netIncomeCard = document.getElementById('kpi-net-income-card');
        if (netIncomeCard) {
            netIncomeCard.classList.toggle('highlight', sel.netIncome >= 0);
            netIncomeCard.classList.toggle('highlight-negative', sel.netIncome < 0);
        }
        document.getElementById('kpi-net-income').textContent = fmtCurrency(sel.netIncome);
        document.getElementById('kpi-net-margin').textContent = `Mg ${fmtPct(sel.netMarginPct)}`;
        document.getElementById('kpi-net-income-year').textContent = fmtCurrency(ann.netIncome);
        document.getElementById('kpi-net-income-delta').innerHTML = formatKpiTrend('netIncome', sel.netIncome, prev.netIncome, false);
    }

    function getDreChildCountMap(dreRows) {
        const counts = new Map();
        (dreRows || []).forEach(r => {
            const codeStr = String(r.code || '');
            if (codeStr.includes('.')) {
                const parent = codeStr.split('.')[0];
                counts.set(parent, (counts.get(parent) || 0) + 1);
            }
        });
        return counts;
    }

    function applyGroupCollapseState() {
        const allGroups = new Set();
        document.querySelectorAll('#dre-monthly-tbody tr[data-group-code], #dre-annual-tbody tr[data-group-code]').forEach(tr => {
            const code = tr.getAttribute('data-group-code');
            allGroups.add(code);
            tr.classList.toggle('is-collapsed', state.collapsedGroups.has(code));
        });
        document.querySelectorAll('#dre-monthly-tbody tr[data-parent-group], #dre-annual-tbody tr[data-parent-group]').forEach(tr => {
            const parent = tr.getAttribute('data-parent-group');
            tr.classList.toggle('dre-row-hidden', state.collapsedGroups.has(parent));
        });

        const toggleAllBtn = document.getElementById('dre-btn-toggle-collapse-all');
        if (toggleAllBtn) {
            const allCollapsed = allGroups.size > 0 && Array.from(allGroups).every(g => state.collapsedGroups.has(g));
            toggleAllBtn.textContent = allCollapsed ? '↕️ Expandir Grupos' : '↕️ Recolher Grupos';
        }
    }

    function toggleGroupCollapse(groupCode) {
        if (!groupCode) return;
        if (state.collapsedGroups.has(groupCode)) {
            state.collapsedGroups.delete(groupCode);
        } else {
            state.collapsedGroups.add(groupCode);
        }
        applyGroupCollapseState();
    }

    function bindGroupRowClicks(container) {
        if (!container) return;
        container.querySelectorAll('tr.dre-group-row').forEach(tr => {
            tr.addEventListener('click', () => {
                toggleGroupCollapse(tr.getAttribute('data-group-code'));
            });
        });
    }

    function renderMonthlyDreTable(report) {
        const { meta, dreRows } = report;
        document.getElementById('dre-mensal-title').textContent = `Demonstração do Resultado — ${meta.selectedMonthLabel} / ${meta.year} (${meta.regimeLabel})`;
        document.getElementById('th-sel-month').textContent = `${meta.selectedMonthLabel.slice(0, 3)}/${meta.year}`;
        document.getElementById('th-prev-month').textContent = fmtMonthKeyShort(meta.prevMonthKey);
        document.getElementById('th-year-total').textContent = `Total ${meta.year}`;

        const childCounts = getDreChildCountMap(dreRows);
        const tbody = document.getElementById('dre-monthly-tbody');
        tbody.innerHTML = (dreRows || []).map(row => {
            const codeStr = String(row.code || '');
            const isChild = codeStr.includes('.');
            const parentCode = isChild ? codeStr.split('.')[0] : '';
            const childCount = !isChild ? (childCounts.get(codeStr) || 0) : 0;
            const isGroupHeader = childCount > 0;

            let ahClass = '';
            if (row.ahPct !== null && Math.abs(row.ahPct) > 0.05) {
                const isUp = row.ahPct > 0;
                const isGood = row.sign === '-' ? !isUp : isUp;
                ahClass = isGood ? 'dre-val-pos' : 'dre-val-neg';
            }
            const valClass = row.sign === '-' && row.selectedValue > 0 ? 'dre-val-neg' : (row.rowType === 'grand_total' ? (row.selectedValue >= 0 ? 'dre-val-pos' : 'dre-val-neg') : '');

            const rowClasses = [`row-${escapeHtml(row.rowType)}`];
            if (isGroupHeader) rowClasses.push('dre-group-row');

            const groupAttrs = isGroupHeader
                ? `data-group-code="${escapeHtml(codeStr)}" title="Clique para recolher/expandir subcontas"`
                : (isChild ? `data-parent-group="${escapeHtml(parentCode)}"` : '');

            const labelHtml = isGroupHeader
                ? `<span class="dre-collapse-chevron" aria-hidden="true">▾</span>${escapeHtml(row.label)}<span class="dre-collapsed-badge">${childCount} subconta${childCount > 1 ? 's' : ''}</span>`
                : escapeHtml(row.label);

            return `
                <tr class="${rowClasses.join(' ')}" ${groupAttrs}>
                    <td><strong>${escapeHtml(row.code)}</strong></td>
                    <td>${labelHtml}</td>
                    <td class="num ${valClass}">${escapeHtml(fmtSignedCurrency(row.selectedValue, row.sign))}</td>
                    <td class="num">${escapeHtml(fmtPct(row.selectedAvPct))}</td>
                    <td class="num">${escapeHtml(fmtSignedCurrency(row.prevMonthValue, row.sign))}</td>
                    <td class="num ${ahClass}">${escapeHtml(row.ahPct === null ? '—' : fmtPct(row.ahPct, true))}</td>
                    <td class="num">${escapeHtml(fmtSignedCurrency(row.annualTotal, row.sign))}</td>
                    <td class="num">${escapeHtml(fmtPct(row.annualAvPct))}</td>
                </tr>
            `;
        }).join('');

        bindGroupRowClicks(tbody);
        applyGroupCollapseState();
    }

    function renderCardReconciliation(report) {
        const rec = report && report.cashReconciliation;
        const pending = report && report.pendingCardReceivables;
        const gridEl = document.getElementById('dre-reconcile-grid');
        const noteEl = document.getElementById('dre-reconcile-note');
        const titleEl = document.getElementById('dre-reconcile-title');
        const subEl = document.getElementById('dre-reconcile-sub');
        if (!rec || !gridEl) return;

        const { meta } = report;
        const asaas = rec.asaas || {};
        const card = rec.card || {};
        const fmtBr = (iso) => (iso ? String(iso).split('-').reverse().join('/') : '--');

        if (titleEl) {
            titleEl.textContent = `💳 Conciliação: Caixa Real Asaas × Fatura do Cartão — ${meta.selectedMonthLabel}/${meta.year} (Ciclo até dia ${rec.closingDay || 26})`;
        }
        if (subEl) {
            subEl.textContent = card.hasImportedStatement
                ? `Janela da fatura: ${fmtBr(rec.cycleStartDate)} a ${fmtBr(rec.cycleEndDate)}. Fatura CSV importada conciliada com entradas liquidadas no Asaas.`
                : `Janela do cartão configurada: ${fmtBr(rec.cycleStartDate)} a ${fmtBr(rec.cycleEndDate)}. Importe o CSV da fatura para conciliar centavo a centavo.`;
        }

        const opBalance = Number(rec.operationalCashBalance || 0);
        const balColor = opBalance >= 0 ? '#059669' : '#dc2626';
        const balBg = opBalance >= 0 ? '#ecfdf5' : '#fef2f2';
        const balBorder = opBalance >= 0 ? '#a7f3d0' : '#fecaca';

        const pendingByMonthTxt = (pending?.byMonth || []).map(b => `${fmtMonthKeyShort(b.monthKey)}: ${fmtCurrency(b.netAmount)} (${b.count}×)`).join(' · ');
        const provParts = [];
        if (card.byProvider?.GOOGLE > 0) provParts.push(`Google ${fmtCurrency(card.byProvider.GOOGLE)}`);
        if (card.byProvider?.META > 0) provParts.push(`Meta ${fmtCurrency(card.byProvider.META)}`);
        if (card.byProvider?.RENDER > 0) provParts.push(`Render ${fmtCurrency(card.byProvider.RENDER)}`);
        if (card.byProvider?.OTHER > 0) provParts.push(`Outros ${fmtCurrency(card.byProvider.OTHER)}`);

        gridEl.innerHTML = `
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:12px;">
                <div style="font-size:0.74rem; font-weight:700; color:#64748b; text-transform:uppercase;">Entradas Liquidadas Asaas (Mês)</div>
                <div style="font-size:1.22rem; font-weight:800; color:#0f766e; margin:4px 0;">${escapeHtml(fmtCurrency(asaas.netCashIn || 0))}</div>
                <div style="font-size:0.75rem; color:#475569;">${asaas.settledCount || 0} liquidações · Bruto ${escapeHtml(fmtCurrency(asaas.settledGross || 0))} (-${escapeHtml(fmtCurrency(asaas.messagingFees || 0))} mensag.)</div>
                <div style="font-size:0.72rem; color:#64748b; margin-top:3px;">No ciclo ${escapeHtml(fmtBr(rec.cycleStartDate))}–${escapeHtml(fmtBr(rec.cycleEndDate))}: <strong>${escapeHtml(fmtCurrency(asaas.cycleNetCashIn || 0))}</strong> (${asaas.cycleCount || 0}×)</div>
            </div>
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:12px;">
                <div style="font-size:0.74rem; font-weight:700; color:#64748b; text-transform:uppercase;">${card.hasImportedStatement ? 'Saídas Yelo (Fatura + DAS/Outras)' : 'Saídas Planejadas (DRE + DAS)'}</div>
                <div style="font-size:1.22rem; font-weight:800; color:#b91c1c; margin:4px 0;">${escapeHtml(fmtCurrency(rec.yeloOutflowsForCash || 0))}</div>
                <div style="font-size:0.75rem; color:#475569;">${card.hasImportedStatement
                    ? `Yelo no cartão: ${escapeHtml(fmtCurrency(card.businessChargesTotal || 0))} + DAS ${escapeHtml(fmtCurrency(rec.taxesCashOut || 0))}${rec.nonCardYeloExpenses > 0 ? ` + Fora cartão ${escapeHtml(fmtCurrency(rec.nonCardYeloExpenses))}` : ''}`
                    : `Despesas + impostos cadastrados (sem CSV importado)`}</div>
                ${provParts.length > 0 ? `<div style="font-size:0.72rem; color:#64748b; margin-top:3px;">${escapeHtml(provParts.join(' · '))}</div>` : ''}
            </div>
            <div style="background:${balBg}; border:1px solid ${balBorder}; border-radius:10px; padding:12px;">
                <div style="font-size:0.74rem; font-weight:700; color:${balColor}; text-transform:uppercase;">Saldo Caixa Operacional vs Saídas</div>
                <div style="font-size:1.22rem; font-weight:800; color:${balColor}; margin:4px 0;">${escapeHtml(fmtCurrency(opBalance))}</div>
                <div style="font-size:0.75rem; color:#334155;">${opBalance >= 0 ? 'O caixa do mês cobriu as saídas da Yelo.' : 'Diferença que exigiu capital próprio para pagar as saídas Yelo.'}</div>
                ${card.personalChargesTotal > 0 ? `<div style="font-size:0.72rem; color:#9a3412; font-weight:600; margin-top:3px;">Pessoal isolado na fatura: ${escapeHtml(fmtCurrency(card.personalChargesTotal))} (Fatura total c/ pessoal: ${escapeHtml(fmtCurrency(card.invoiceTotalCharges))})</div>` : ''}
            </div>
            <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:12px;">
                <div style="font-size:0.74rem; font-weight:700; color:#1d4ed8; text-transform:uppercase;">A Receber Asaas (Cartão D+30)</div>
                <div style="font-size:1.22rem; font-weight:800; color:#1e40af; margin:4px 0;">${escapeHtml(fmtCurrency(pending?.netTotal || 0))}</div>
                <div style="font-size:0.75rem; color:#1e3a8a;">${pending?.count || 0} cobranças confirmadas aguardando crédito futuro</div>
                <div style="font-size:0.72rem; color:#3b82f6; margin-top:3px;">${escapeHtml(pendingByMonthTxt || 'Nenhum cartão D+30 pendente')}</div>
            </div>
        `;

        if (noteEl) {
            const notes = [];
            notes.push(`<strong>Leitura de Bolso:</strong> No mês ${meta.selectedMonthKey}, entraram <strong>${fmtCurrency(asaas.netCashIn || 0)}</strong> líquidos no Asaas.`);
            if (card.hasImportedStatement) {
                notes.push(`A fatura importada soma <strong>${fmtCurrency(card.invoiceTotalCharges || 0)}</strong> (${fmtCurrency(card.businessChargesTotal || 0)} da Yelo e ${fmtCurrency(card.personalChargesTotal || 0)} pessoais isolados${card.priorInvoicePaymentsTotal > 0 ? ` · pagamento fatura anterior registrado: ${fmtCurrency(card.priorInvoicePaymentsTotal)}` : ''}).`);
            }
            if ((pending?.count || 0) > 0) {
                notes.push(`Além disso, há <strong>${fmtCurrency(pending.netTotal || 0)}</strong> líquidos de vendas já pagas no cartão aguardando liberação D+30.`);
            }
            noteEl.innerHTML = notes.join(' ');
        }

        renderCardTransactionsTable(report);
    }

    function renderCardTransactionsTable(report) {
        const rec = report && report.cashReconciliation;
        const card = rec && rec.card ? rec.card : { items: [], hasImportedStatement: false };
        const items = Array.isArray(card.items) ? card.items : [];
        const { meta } = report;

        const titleEl = document.getElementById('dre-card-tx-title');
        const subEl = document.getElementById('dre-card-tx-sub');
        const clearBtn = document.getElementById('dre-btn-clear-card-month');
        const tbody = document.getElementById('dre-card-tx-tbody');
        if (!tbody) return;

        if (titleEl) {
            titleEl.textContent = `💳 Fatura do Cartão Importada — ${meta.selectedMonthLabel}/${meta.year}`;
        }
        if (clearBtn) {
            clearBtn.style.display = items.length > 0 ? 'inline-flex' : 'none';
        }
        if (subEl) {
            subEl.textContent = items.length > 0
                ? `${card.chargesCount || 0} compras (${fmtCurrency(card.businessChargesTotal || 0)} Yelo · ${fmtCurrency(card.personalChargesTotal || 0)} Pessoal isolado)`
                : 'Importe o CSV do Nubank para conciliar quanto da fatura é gasto Yelo sem misturar gastos pessoais nem duplicar a DRE Competência.';
        }

        if (items.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#64748b; padding:18px;">Nenhuma fatura CSV importada para ${escapeHtml(meta.selectedMonthKey)}. Clique em "Importar Fatura CSV" acima.</td></tr>`;
            return;
        }

        tbody.innerHTML = items.map(item => {
            const isPay = item.txKind === 'INVOICE_PAYMENT';
            const pill = isPay
                ? `<span class="dre-pill pill-gray">Pagamento Fatura Ant.</span>`
                : (item.isBusiness
                    ? `<span class="dre-pill pill-green">Empresa (Yelo)</span>`
                    : `<span class="dre-pill pill-amber">Pessoal (Isolado)</span>`);
            const toggleBtn = isPay
                ? `<span style="font-size:0.75rem; color:#64748b;">Informativo</span>`
                : `<button type="button" class="dre-btn dre-btn-outline dre-card-toggle-btn" data-id="${escapeHtml(item.id)}" data-next="${item.isBusiness ? 'false' : 'true'}">${item.isBusiness ? 'Marcar Pessoal' : 'Marcar Yelo'}</button>`;

            return `
                <tr>
                    <td>${escapeHtml(item.txDate)}</td>
                    <td><strong>${escapeHtml(item.title)}</strong></td>
                    <td><span class="dre-pill pill-gray">${escapeHtml(item.provider || 'OTHER')}</span></td>
                    <td>${pill}</td>
                    <td class="num ${isPay ? 'dre-val-pos' : ''}"><strong>${escapeHtml(fmtCurrency(item.amount))}</strong></td>
                    <td class="num">${toggleBtn}</td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('.dre-card-toggle-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                toggleCardTransactionBusiness(btn.getAttribute('data-id'), btn.getAttribute('data-next') === 'true');
            });
        });
    }

    function openCardImportModal() {
        if (!state.report) return;
        const monthEl = document.getElementById('card-import-month');
        const fileEl = document.getElementById('card-import-file');
        const txtEl = document.getElementById('card-import-csv-text');
        if (monthEl) monthEl.value = state.report.meta.selectedMonthKey;
        if (fileEl) fileEl.value = '';
        if (txtEl) txtEl.value = '';
        const modal = document.getElementById('dre-card-import-modal');
        if (modal) modal.classList.add('open');
    }

    function closeCardImportModal() {
        const modal = document.getElementById('dre-card-import-modal');
        if (modal) modal.classList.remove('open');
    }

    async function handleCardImportSubmit(e) {
        e.preventDefault();
        const invoiceMonth = document.getElementById('card-import-month')?.value;
        const csvText = document.getElementById('card-import-csv-text')?.value?.trim();
        if (!invoiceMonth || !csvText) {
            showToast('Selecione o mês da fatura e envie/cole o CSV.', true);
            return;
        }
        const btn = document.getElementById('dre-card-import-submit');
        if (btn) btn.disabled = true;
        try {
            const res = await apiFetch('/api/admin/dre/card-transactions/import', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ invoiceMonth, csvText })
            });
            showToast(`Fatura importada: ${res.insertedCount} item(ns) novo(s), ${res.duplicatesSkipped || 0} duplicado(s) ignorado(s).`);
            closeCardImportModal();
            await loadDreData();
        } catch (err) {
            showToast(err.message || 'Erro ao importar CSV da fatura.', true);
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    async function toggleCardTransactionBusiness(id, nextIsBusiness) {
        try {
            await apiFetch(`/api/admin/dre/card-transactions/${encodeURIComponent(id)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ isBusiness: Boolean(nextIsBusiness) })
            });
            showToast(nextIsBusiness ? 'Item incluído como despesa Yelo.' : 'Item isolado como gasto pessoal.');
            await loadDreData();
        } catch (err) {
            showToast(err.message || 'Erro ao atualizar classificação do item.', true);
        }
    }

    async function handleClearCardMonth() {
        if (!state.report) return;
        const mk = state.report.meta.selectedMonthKey;
        openYeloConfirmModal(
            'Limpar Fatura Importada',
            `Deseja remover todos os itens da fatura CSV importada de <strong>${escapeHtml(mk)}</strong>?`,
            async () => {
                try {
                    const res = await apiFetch(`/api/admin/dre/card-transactions?invoiceMonth=${encodeURIComponent(mk)}`, {
                        method: 'DELETE'
                    });
                    showToast(`${res.deletedCount || 0} item(ns) removido(s) da fatura de ${mk}.`);
                    await loadDreData();
                } catch (err) {
                    showToast(err.message || 'Erro ao limpar fatura importada.', true);
                }
            }
        );
    }

    function renderAnnualMatrixTable(report) {
        const { meta, dreRows } = report;
        document.getElementById('dre-annual-title').textContent = `Matriz Contábil Anual — Exercício ${meta.year} (${meta.regimeLabel})`;
        const childCounts = getDreChildCountMap(dreRows);
        const tbody = document.getElementById('dre-annual-tbody');
        tbody.innerHTML = (dreRows || []).map(row => {
            const codeStr = String(row.code || '');
            const isChild = codeStr.includes('.');
            const parentCode = isChild ? codeStr.split('.')[0] : '';
            const childCount = !isChild ? (childCounts.get(codeStr) || 0) : 0;
            const isGroupHeader = childCount > 0;

            const rowClasses = [`row-${escapeHtml(row.rowType)}`];
            if (isGroupHeader) rowClasses.push('dre-group-row');

            const groupAttrs = isGroupHeader
                ? `data-group-code="${escapeHtml(codeStr)}"`
                : (isChild ? `data-parent-group="${escapeHtml(parentCode)}"` : '');

            const labelHtml = isGroupHeader
                ? `<span class="dre-collapse-chevron" aria-hidden="true">▾</span>${escapeHtml(row.label)}<span class="dre-collapsed-badge">${childCount}</span>`
                : escapeHtml(row.label);

            const monthCells = (row.months || []).map(val => {
                const cls = row.sign === '-' && val > 0 ? 'dre-val-neg' : '';
                return `<td class="num ${cls}">${escapeHtml(fmtSignedCurrency(val, row.sign))}</td>`;
            }).join('');
            return `
                <tr class="${rowClasses.join(' ')}" ${groupAttrs}>
                    <td class="sticky-col">${labelHtml}</td>
                    ${monthCells}
                    <td class="num"><strong>${escapeHtml(fmtSignedCurrency(row.annualTotal, row.sign))}</strong></td>
                    <td class="num">${escapeHtml(fmtPct(row.annualAvPct))}</td>
                </tr>
            `;
        }).join('');

        bindGroupRowClicks(tbody);
        applyGroupCollapseState();
    }

    function renderEvolutionChart(report) {
        const canvas = document.getElementById('dre-evolution-chart');
        if (!canvas || typeof window.Chart === 'undefined') return;

        if (state.chart) {
            state.chart.destroy();
            state.chart = null;
        }
        if (typeof window.Chart.getChart === 'function') {
            const existing = window.Chart.getChart(canvas);
            if (existing) existing.destroy();
        }

        const series = report.monthlySeries || [];
        const labels = series.map(m => m.monthFullLabel || m.monthLabel);
        const netRevData = series.map(m => Number(m.netRevenue || 0));
        const totalOutData = series.map(m => Number(((m.totalCogs || 0) + (m.totalOpex || 0)).toFixed(2)));
        const netIncomeData = series.map(m => Number(m.netIncome || 0));

        // Compensa CSS `zoom: 0.88` do body administrativo para que o hover X/Y bata exatamente com cada coluna
        const zoomCoordFixPlugin = {
            id: 'zoomCoordFix',
            beforeEvent(chart, args) {
                const e = args && args.event;
                const native = e && e.native;
                if (!native || !chart || !chart.canvas || !chart.width || !chart.height) return;
                const src = (native.touches && native.touches[0])
                    || (native.changedTouches && native.changedTouches[0])
                    || native;
                if (!Number.isFinite(src.clientX) || !Number.isFinite(src.clientY)) return;
                const rect = chart.canvas.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                e.x = Math.round(((src.clientX - rect.left) / rect.width) * chart.width);
                e.y = Math.round(((src.clientY - rect.top) / rect.height) * chart.height);
                args.inChartArea = chart.isPointInArea(e);
            }
        };

        state.chart = new window.Chart(canvas.getContext('2d'), {
            type: 'bar',
            plugins: [zoomCoordFixPlugin],
            data: {
                labels: series.map(m => m.monthLabel),
                datasets: [
                    {
                        label: 'Receita Líquida',
                        data: netRevData,
                        backgroundColor: 'rgba(27, 67, 50, 0.85)',
                        hoverBackgroundColor: 'rgba(27, 67, 50, 1)',
                        borderRadius: 6,
                        order: 2
                    },
                    {
                        label: 'Custos + OPEX',
                        data: totalOutData,
                        backgroundColor: 'rgba(239, 68, 68, 0.72)',
                        hoverBackgroundColor: 'rgba(239, 68, 68, 0.92)',
                        borderRadius: 6,
                        order: 2
                    },
                    {
                        type: 'line',
                        label: 'Lucro Líquido',
                        data: netIncomeData,
                        borderColor: '#2563eb',
                        backgroundColor: '#2563eb',
                        pointBackgroundColor: '#ffffff',
                        pointBorderColor: '#2563eb',
                        pointBorderWidth: 2,
                        borderWidth: 2.5,
                        tension: 0.25,
                        pointRadius: 4,
                        pointHoverRadius: 6,
                        pointHitRadius: 12,
                        order: 0
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'],
                interaction: {
                    mode: 'index',
                    axis: 'x',
                    intersect: false
                },
                layout: {
                    padding: { top: 12, right: 12, left: 6, bottom: 4 }
                },
                plugins: {
                    legend: { position: 'top' },
                    tooltip: {
                        enabled: true,
                        mode: 'index',
                        axis: 'x',
                        intersect: false,
                        backgroundColor: 'rgba(15, 23, 42, 0.94)',
                        titleColor: '#ffffff',
                        bodyColor: '#f8fafc',
                        footerColor: '#cbd5e1',
                        padding: 12,
                        cornerRadius: 10,
                        displayColors: true,
                        callbacks: {
                            title: (items) => {
                                if (!items || !items.length) return '';
                                const idx = items[0].dataIndex;
                                return `${labels[idx] || items[0].label} / ${report.meta.year}`;
                            },
                            label: (ctx) => ` ${ctx.dataset.label}: ${fmtCurrency(ctx.parsed.y)}`,
                            footer: (items) => {
                                if (!items || !items.length) return '';
                                const idx = items[0].dataIndex;
                                const m = series[idx];
                                if (!m) return '';
                                return `Margem Líq.: ${fmtPct(m.netMarginPct)} • ${m.paidCount || 0} pgto(s)`;
                            }
                        }
                    }
                },
                scales: {
                    y: {
                        ticks: {
                            callback: (val) => fmtCurrency(val)
                        }
                    }
                }
            }
        });
    }

    function renderExpensesSection(report) {
        const { meta, ledger, selectedMonthSummary } = report;
        const isClosed = Boolean(selectedMonthSummary.taxConfig && selectedMonthSummary.taxConfig.isClosed);

        const defaultExpDate = document.getElementById('exp-date');
        if (defaultExpDate && !document.getElementById('exp-edit-id').value) {
            defaultExpDate.value = `${meta.selectedMonthKey}-01`;
        }

        const copyBtn = document.getElementById('dre-btn-copy-prev');
        const saveExpBtn = document.getElementById('dre-btn-save-expense');
        if (copyBtn) copyBtn.disabled = isClosed;
        if (saveExpBtn) saveExpBtn.disabled = isClosed;

        const scope = document.getElementById('exp-filter-scope').value;
        const groupFilter = document.getElementById('exp-filter-group').value;
        const search = (document.getElementById('exp-filter-search').value || '').trim().toLowerCase();

        const list = (ledger.expenses || []).filter(exp => {
            if (scope === 'month' && exp.monthYear !== meta.selectedMonthKey) return false;
            if (groupFilter !== 'ALL' && exp.dreGroup !== groupFilter) return false;
            if (search) {
                const hay = `${exp.name || ''} ${exp.category || ''} ${exp.documentNumber || ''} ${exp.notes || ''}`.toLowerCase();
                if (!hay.includes(search)) return false;
            }
            return true;
        });

        const totalFiltered = list.reduce((acc, item) => acc + Number(item.amount || 0), 0);
        document.getElementById('dre-expenses-count-sub').textContent =
            `${list.length} lançamento(s) exibido(s) • Total filtrado: ${fmtCurrency(totalFiltered)}`;

        const tbody = document.getElementById('dre-expenses-tbody');
        if (list.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:#64748b; padding:24px;">Nenhum lançamento encontrado para os filtros atuais.</td></tr>`;
            return;
        }

        tbody.innerHTML = list.map(exp => {
            let originBadge = `<span class="dre-pill pill-gray">${escapeHtml(exp.entryMethod || 'MANUAL')}</span>`;
            if (exp.isVirtual) {
                originBadge = `<span class="dre-pill pill-blue" title="Consolidado automaticamente de ManualAdMetrics">Auto Ads</span>`;
            } else if (exp.entryMethod === 'API') {
                originBadge = `<span class="dre-pill pill-blue" title="Sincronizado automaticamente via API">Auto API</span>`;
            } else if (exp.entryMethod === 'SYSTEM') {
                originBadge = `<span class="dre-pill pill-green" title="Custo fixo recorrente automático">Auto Fixo</span>`;
            }

            const lockBadge = exp.isClosedMonth ? `<span class="dre-pill pill-amber">Fechado</span>` : '';

            const actionsHtml = exp.isVirtual
                ? `<span style="font-size:0.75rem; color:#64748b;">Automático</span>`
                : `<div style="display:flex; gap:6px; justify-content:flex-end;">
                        <button type="button" class="dre-btn dre-btn-outline dre-exp-edit-btn" data-id="${escapeHtml(exp.id)}" ${exp.isClosedMonth ? 'disabled' : ''}>Editar</button>
                        <button type="button" class="dre-btn dre-btn-danger dre-exp-del-btn" data-id="${escapeHtml(exp.id)}" ${exp.isClosedMonth ? 'disabled' : ''}>Excluir</button>
                   </div>`;

            return `
                <tr>
                    <td>${escapeHtml(exp.monthYear)} ${lockBadge}</td>
                    <td>${escapeHtml(exp.expenseDate || '—')}</td>
                    <td>
                        <strong>${escapeHtml(exp.name)}</strong>
                        ${exp.notes ? `<div style="font-size:0.76rem; color:#64748b;">${escapeHtml(exp.notes)}</div>` : ''}
                    </td>
                    <td><span class="dre-pill pill-gray">${escapeHtml(exp.dreGroupLabel || exp.dreGroup)}</span></td>
                    <td>${originBadge}</td>
                    <td>${escapeHtml(exp.documentNumber || '—')}</td>
                    <td class="num"><strong>${escapeHtml(fmtCurrency(exp.amount))}</strong></td>
                    <td class="num">${actionsHtml}</td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('.dre-exp-edit-btn').forEach(btn => {
            btn.addEventListener('click', () => startEditExpense(btn.getAttribute('data-id')));
        });
        tbody.querySelectorAll('.dre-exp-del-btn').forEach(btn => {
            btn.addEventListener('click', () => deleteExpense(btn.getAttribute('data-id')));
        });
    }

    function renderTaxAuditAndLedger(report) {
        const { meta, taxAudit, ledger, selectedMonthSummary } = report;

        const taxTbody = document.getElementById('dre-tax-audit-tbody');
        taxTbody.innerHTML = (taxAudit || []).map(row => {
            const statusPill = row.isClosed
                ? `<span class="dre-pill pill-green">Fechado</span>`
                : `<span class="dre-pill pill-amber">Aberto</span>`;
            const closeBtn = row.isClosed
                ? `<button type="button" class="dre-btn dre-btn-outline dre-audit-toggle-btn" data-mk="${escapeHtml(row.monthKey)}" data-action="reopen">Reabrir</button>`
                : `<button type="button" class="dre-btn dre-btn-primary dre-audit-toggle-btn" data-mk="${escapeHtml(row.monthKey)}" data-action="close">Fechar Mês</button>`;

            return `
                <tr ${row.monthKey === meta.selectedMonthKey ? 'style="background:#f0fdf4;"' : ''}>
                    <td><strong>${escapeHtml(row.monthLabel)}</strong> <span style="color:#64748b; font-size:0.76rem;">(${escapeHtml(row.monthKey)})</span></td>
                    <td class="num">${escapeHtml(fmtCurrency(row.grossRevenue))}</td>
                    <td class="num dre-val-neg">${escapeHtml(fmtCurrency(row.refunds))}</td>
                    <td class="num">${escapeHtml(fmtCurrency(row.taxableBase))}</td>
                    <td class="num">${row.variableRatePct !== null ? `${Number(row.variableRatePct).toFixed(2).replace('.', ',')}%` : '—'}</td>
                    <td class="num">${escapeHtml(fmtCurrency(row.fixedMonthly))}</td>
                    <td class="num"><strong>${escapeHtml(fmtCurrency((row.taxesOnRevenue || 0) + (row.profitTaxes || 0)))}</strong></td>
                    <td class="num ${row.netIncome >= 0 ? 'dre-val-pos' : 'dre-val-neg'}"><strong>${escapeHtml(fmtCurrency(row.netIncome))}</strong></td>
                    <td>${statusPill}</td>
                    <td class="num">${closeBtn}</td>
                </tr>
            `;
        }).join('');

        taxTbody.querySelectorAll('.dre-audit-toggle-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                toggleMonthLock(btn.getAttribute('data-mk'), btn.getAttribute('data-action'));
            });
        });

        const openRec = selectedMonthSummary.openReceivables || { pendingCount: 0, pendingTotal: 0, overdueCount: 0, overdueTotal: 0 };
        document.getElementById('dre-open-receivables-note').textContent =
            `Nota Extra-DRE (${meta.selectedMonthKey}): ${openRec.pendingCount} pendente(s) (${fmtCurrency(openRec.pendingTotal)}) • ${openRec.overdueCount} vencido(s) (${fmtCurrency(openRec.overdueTotal)})`;

        renderCnpjNfSection(report);
        renderRevenueLedgerRows(report);
    }

    function findCnpjItemByPaymentId(paymentId) {
        const items = (state.report && state.report.cnpjNf && state.report.cnpjNf.items) || [];
        return items.find(i => String(i.paymentId) === String(paymentId)) || null;
    }

    function closeCnpjNfIssueModal() {
        const modal = document.getElementById('dre-nf-issue-modal');
        if (modal) modal.style.display = 'none';
        const fileEl = document.getElementById('dre-nf-pdf-file');
        if (fileEl) fileEl.value = '';
    }

    function openCnpjNfIssueModal(paymentId) {
        const item = findCnpjItemByPaymentId(paymentId);
        if (!item) return;
        const modal = document.getElementById('dre-nf-issue-modal');
        if (!modal) return;

        document.getElementById('dre-nf-payment-id').value = item.paymentId;
        document.getElementById('dre-nf-number').value = item.nfNumber || '';
        document.getElementById('dre-nf-url').value = item.nfUrl || '';
        const fileEl = document.getElementById('dre-nf-pdf-file');
        if (fileEl) fileEl.value = '';
        const hintEl = document.getElementById('dre-nf-pdf-hint');
        if (hintEl) hintEl.textContent = 'Se anexado, o PDF segue em anexo automático no e-mail do profissional.';

        const sendChk = document.getElementById('dre-nf-send-email');
        const targetEl = document.getElementById('dre-nf-email-target');
        const submitBtn = document.getElementById('dre-nf-issue-submit');
        const hasEmail = Boolean(item.psiEmail && String(item.psiEmail).trim());
        if (sendChk) {
            sendChk.checked = hasEmail;
            sendChk.disabled = !hasEmail;
        }
        if (targetEl) {
            targetEl.textContent = hasEmail
                ? `Destinatário: ${item.psiEmail}`
                : 'Profissional sem e-mail cadastrado — apenas registrará a emissão.';
        }
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = hasEmail ? '✓ Confirmar e Enviar E-mail' : '✓ Salvar Emissão';
        }

        const tomadorCard = document.getElementById('dre-nf-tomador-card');
        if (tomadorCard) {
            const addrHtml = item.hasFullAddress
                ? `${escapeHtml(item.addressLine)}${item.cityState ? ` - ${escapeHtml(item.cityState)}` : ''}`
                : `<span style="color:#b45309; font-weight:600;">Endereço incompleto</span>`;
            tomadorCard.innerHTML = `
                <div style="font-weight: 700; color: #0f172a;">${escapeHtml(item.razaoSocial || item.psiNome)}</div>
                <div style="margin-top: 3px;">CNPJ: <strong>${escapeHtml(item.cnpjFormatted)}</strong> • Valor: <strong>${escapeHtml(fmtCurrency(item.value))}</strong></div>
                <div style="margin-top: 2px; font-size: 0.78rem; color: #64748b;">${addrHtml}</div>
            `;
        }

        modal.style.display = 'flex';
    }

    async function handleCnpjNfIssueSubmit(e) {
        e.preventDefault();
        const paymentId = document.getElementById('dre-nf-payment-id')?.value;
        if (!paymentId) return;

        const nfNumber = (document.getElementById('dre-nf-number')?.value || '').trim();
        const nfUrl = (document.getElementById('dre-nf-url')?.value || '').trim();
        const sendEmail = Boolean(document.getElementById('dre-nf-send-email')?.checked);
        const fileEl = document.getElementById('dre-nf-pdf-file');
        const pdfFile = fileEl && fileEl.files && fileEl.files[0] ? fileEl.files[0] : null;
        const submitBtn = document.getElementById('dre-nf-issue-submit');
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = sendEmail ? 'Enviando...' : 'Salvando...';
        }

        try {
            let res;
            if (pdfFile) {
                const formData = new FormData();
                formData.append('issued', 'true');
                formData.append('sendEmail', sendEmail ? 'true' : 'false');
                if (nfNumber) formData.append('nfNumber', nfNumber);
                if (nfUrl) formData.append('nfUrl', nfUrl);
                formData.append('nfPdf', pdfFile);
                res = await apiFetch(`/api/admin/dre/cnpj-nf/${encodeURIComponent(paymentId)}`, {
                    method: 'POST',
                    body: formData
                });
            } else {
                res = await apiFetch(`/api/admin/dre/cnpj-nf/${encodeURIComponent(paymentId)}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ issued: true, nfNumber: nfNumber || null, nfUrl: nfUrl || null, sendEmail })
                });
            }

            const itemRes = res?.item || {};
            closeCnpjNfIssueModal();
            if (sendEmail && itemRes.emailSent) {
                showToast('NFS-e registrada e enviada por e-mail ao profissional!');
            } else if (sendEmail && itemRes.emailError) {
                showToast(`NFS-e registrada, mas e-mail falhou: ${itemRes.emailError}`, true);
            } else {
                showToast('NFS-e marcada como emitida.');
            }
            await loadDreData();
        } catch (err) {
            showToast(err.message || 'Erro ao registrar NFS-e.', true);
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = '✓ Confirmar e Enviar E-mail';
            }
        }
    }

    function confirmUndoCnpjNf(paymentId) {
        const item = findCnpjItemByPaymentId(paymentId);
        const label = item ? escapeHtml(item.razaoSocial || item.psiNome) : 'este CNPJ';
        openYeloConfirmModal(
            'Desfazer Marcação de NFS-e',
            `Deseja voltar o pagamento de <strong>${label}</strong> para a fila de NFS-e pendentes?`,
            async () => {
                try {
                    await apiFetch(`/api/admin/dre/cnpj-nf/${encodeURIComponent(paymentId)}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ issued: false })
                    });
                    showToast('Pagamento retornado para a fila pendente.');
                    await loadDreData();
                } catch (err) {
                    showToast(err.message || 'Erro ao atualizar status da NFS-e.', true);
                }
            }
        );
    }

    let activeMissingNfItem = null;
    function closeCnpjNfMissingModal() {
        const modal = document.getElementById('dre-nf-missing-modal');
        if (modal) modal.style.display = 'none';
        activeMissingNfItem = null;
    }

    const NF_PREP_STORAGE_KEY = 'yelo_nfse_prep_defaults_v1';

    function loadNfPrepDefaults() {
        try {
            const raw = localStorage.getItem(NF_PREP_STORAGE_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (_) {
            return {};
        }
    }

    function saveNfPrepDefaults(defaultsObj) {
        try {
            localStorage.setItem(NF_PREP_STORAGE_KEY, JSON.stringify(defaultsObj || {}));
        } catch (_) {}
    }

    let activeGuideNfPaymentId = null;
    let nfGuideState = null;

    function closeCnpjNfGuideModal() {
        const modal = document.getElementById('dre-nf-guide-modal');
        if (modal) modal.style.display = 'none';
        activeGuideNfPaymentId = null;
        nfGuideState = null;
    }

    function renderPrepOriginTag(origin) {
        if (origin === 'auto') return '<span class="nf-prep-origin nf-origin-auto">Automático</span>';
        if (origin === 'config') return '<span class="nf-prep-origin nf-origin-config">Configuração</span>';
        if (origin === 'check') return '<span class="nf-prep-origin nf-origin-check">Conferência necessária</span>';
        if (origin === 'missing') return '<span class="nf-prep-origin nf-origin-missing">Dado ausente</span>';
        return '';
    }

    function renderCopyRowHtml({ label, value, rawCopyValue, origin = 'auto', note = '', warning = false, missing = false }) {
        const safeVal = escapeHtml(value || '—');
        const copyVal = rawCopyValue !== undefined && rawCopyValue !== null ? String(rawCopyValue).trim() : '';
        const rowClass = missing ? 'nf-prep-row is-missing' : (warning ? 'nf-prep-row is-warning' : 'nf-prep-row');
        const copyBtn = copyVal
            ? `<button type="button" class="nf-prep-copy-btn dre-guide-copy-btn" data-copy="${escapeHtml(copyVal)}">COPIAR</button>`
            : '';
        return `
            <div class="${rowClass}">
                <div class="nf-prep-row-info">
                    <div class="nf-prep-row-head">
                        <span class="nf-prep-row-label">${escapeHtml(label)}</span>
                        ${renderPrepOriginTag(origin)}
                    </div>
                    <div class="nf-prep-row-value">${safeVal}</div>
                    ${note ? `<div class="nf-prep-row-note">${escapeHtml(note)}</div>` : ''}
                </div>
                ${copyBtn}
            </div>
        `;
    }

    function renderSelectRowHtml({ label, badgeType = 'opt', badgeText = '', note = '', origin = '', warning = false }) {
        const badgeClassMap = {
            sim: 'nf-instr-sim',
            nao: 'nf-instr-nao',
            opt: 'nf-instr-opt',
            check: 'nf-instr-check',
            empty: 'nf-instr-empty',
            warn: 'nf-instr-warn'
        };
        const badgeCls = badgeClassMap[badgeType] || 'nf-instr-opt';
        const rowCls = warning || badgeType === 'warn' ? 'nf-prep-select-row is-warning' : 'nf-prep-select-row';
        return `
            <div class="${rowCls}">
                <div class="nf-prep-row-info">
                    <div class="nf-prep-row-head">
                        <span class="nf-prep-row-label">${escapeHtml(label)}</span>
                        ${origin ? renderPrepOriginTag(origin) : ''}
                    </div>
                    ${note ? `<div class="nf-prep-row-note">${escapeHtml(note)}</div>` : ''}
                </div>
                <span class="nf-instr-badge ${badgeCls}">${escapeHtml(badgeText)}</span>
            </div>
        `;
    }

    function formatCopyAllBlock(title, pairs) {
        const valid = (pairs || []).filter(([, val]) => val !== null && val !== undefined && String(val).trim() !== '');
        if (!valid.length) return '';
        return `${title}\n` + valid.map(([k, v]) => `${k}: ${String(v).trim()}`).join('\n');
    }

    function renderPrepGroup({ title, subtitle = '', copyAllText = '', badgeHtml = '', open = true, bodyHtml = '' }) {
        const copyAllBtn = copyAllText
            ? `<button type="button" class="nf-prep-copy-all-btn dre-guide-copy-all-btn" data-copy="${escapeHtml(copyAllText)}">COPIAR TODOS</button>`
            : '';
        return `
            <details class="nf-prep-group"${open ? ' open' : ''}>
                <summary>
                    <div class="nf-prep-group-title">
                        <span>${escapeHtml(title)}</span>
                        ${badgeHtml}
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        ${subtitle ? `<span style="font-size:0.72rem; color:#64748b;">${escapeHtml(subtitle)}</span>` : ''}
                        ${copyAllBtn}
                    </div>
                </summary>
                <div class="nf-prep-group-body">${bodyHtml}</div>
            </details>
        `;
    }

    function createInitialNfGuideState(item, company) {
        const saved = loadNfPrepDefaults();
        const is2027OrLater = String(item.paidDate || '') >= '2027-01-01';
        return {
            item,
            activeStage: '1',
            showDefaultsEditor: false,
            is2027OrLater,
            prepDefaults: {
                codigoComplementarMunicipal: saved.codigoComplementarMunicipal || '',
                infoComplementares: saved.infoComplementares || '',
                regimeEspecialTributacao: saved.regimeEspecialTributacao || '',
                regimeApuracaoSimples: saved.regimeApuracaoSimples || '',
                issqnAliquota: saved.issqnAliquota || '',
                ibsCbsValidado: Boolean(saved.ibsCbsValidado),
                ibsCbsCstRegular: saved.ibsCbsCstRegular || '',
                ibsCbsClassTribRegular: saved.ibsCbsClassTribRegular || '',
                ibsCbsInfoRegular: saved.ibsCbsInfoRegular || ''
            },
            checklist: {
                tomador: false,
                local: false,
                codigo: false,
                descricao: false,
                valores: false,
                issqn: false,
                ibscbs: false,
                outrosTributos: false
            }
        };
    }

    function renderCnpjNfGuideModal() {
        const modal = document.getElementById('dre-nf-guide-modal');
        const body = document.getElementById('dre-nf-guide-body');
        const subtitleEl = document.getElementById('dre-nf-guide-subtitle');
        if (!modal || !body || !nfGuideState) return;

        const item = nfGuideState.item;
        const company = (state.report && state.report.company) || {};
        const nfDefaults = company.nfDefaults || {};
        const taxRegime = company.taxRegime || 'SIMPLES_NACIONAL';
        const taxRegimeLabel = TAX_REGIME_LABELS[taxRegime] || taxRegime;
        const prep = nfGuideState.prepDefaults;

        const municipality = nfDefaults.municipality || '';
        const cTribNac = nfDefaults.cTribNac || '';
        const nbs = nfDefaults.nbs || '';
        const cst = nfDefaults.cst || '';
        const cClassTrib = nfDefaults.cClassTrib || '';
        const cIndOp = nfDefaults.cIndOp || '';

        const competenciaBr = formatIsoDateBr(item.paidDate);
        const valueNum = Number(item.value || 0);
        const valueNumStr = valueNum.toFixed(2).replace('.', ',');
        const phoneDigits = String(item.psiTelefone || '').replace(/\D/g, '');
        const companyCnpjDigits = String(company.cnpj || '').replace(/\D/g, '');
        const companyCnpjFormatted = companyCnpjDigits.length === 14
            ? companyCnpjDigits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
            : (company.cnpj || '');
        const description = buildNfServiceDescription(item, taxRegime);

        if (subtitleEl) {
            subtitleEl.textContent = `${item.razaoSocial || item.psiNome} • CNPJ ${item.cnpjFormatted} • Competência ${competenciaBr} • R$ ${valueNumStr}`;
        }

        // Indicadores de conferência/pendência por etapa
        const tomadorMissing = [];
        if (!item.cnpj) tomadorMissing.push('CNPJ');
        if (!item.psiEmail) tomadorMissing.push('E-mail');
        if (!company.cnpj) tomadorMissing.push('CNPJ Emitente');
        if (!company.legalName) tomadorMissing.push('Razão Social Emitente');

        const stage1WarnCount = tomadorMissing.length + (taxRegime !== 'MEI' && !prep.regimeApuracaoSimples ? 1 : 0);

        const ibsActive = Boolean(nfGuideState.is2027OrLater);
        const missingStage2Codes = [!municipality, !cTribNac].filter(Boolean).length
            + (ibsActive ? [!nbs, !cst, !cClassTrib, !cIndOp, !prep.ibsCbsValidado].filter(Boolean).length : 0);
        const stage2WarnCount = missingStage2Codes;

        const retencaoIssqnStatus = taxRegime === 'MEI' ? 'NAO' : 'CONFERIR';
        const retencaoFedStatus = taxRegime === 'MEI' ? 'NAO' : 'CONFERIR';
        const parseAliqNum = parseFloat(String(prep.issqnAliquota || '').replace(/\./g, '').replace(',', '.'));
        const hasValidAliq = Number.isFinite(parseAliqNum) && parseAliqNum > 0;
        const stage3WarnCount =
            (retencaoIssqnStatus === 'CONFERIR' ? 1 : 0) +
            (taxRegime !== 'MEI' && !prep.regimeEspecialTributacao ? 1 : 0) +
            (taxRegime !== 'MEI' && !hasValidAliq ? 1 : 0) +
            (retencaoFedStatus === 'CONFERIR' ? 1 : 0) +
            (ibsActive && !prep.ibsCbsValidado ? 1 : 0);

        const checkedCount = Object.values(nfGuideState.checklist).filter(Boolean).length;

        // ---------------- ETAPA 1: PESSOAS ----------------
        let emitenteRegimeRow;
        let emitenteApuracaoRow = '';
        if (taxRegime === 'MEI') {
            emitenteRegimeRow = renderSelectRowHtml({
                label: 'Opção no Simples Nacional (Emitente)',
                badgeType: 'opt',
                badgeText: 'SELECIONAR: Optante - Microempreendedor Individual (MEI)',
                origin: 'config',
                note: 'Baseado no Regime Tributário configurado para a empresa.'
            });
        } else if (taxRegime === 'SIMPLES_NACIONAL') {
            emitenteRegimeRow = renderSelectRowHtml({
                label: 'Opção no Simples Nacional (Emitente)',
                badgeType: 'opt',
                badgeText: 'SELECIONAR: Optante - ME/EPP (Simples Nacional)',
                origin: 'config'
            });
            emitenteApuracaoRow = prep.regimeApuracaoSimples
                ? renderSelectRowHtml({
                    label: 'Regime de Apuração dos Tributos no SN',
                    badgeType: 'opt',
                    badgeText: `SELECIONAR: ${prep.regimeApuracaoSimples}`,
                    origin: 'config'
                })
                : renderSelectRowHtml({
                    label: 'Regime de Apuração dos Tributos no SN',
                    badgeType: 'warn',
                    badgeText: 'CONFERÊNCIA NECESSÁRIA',
                    origin: 'check',
                    warning: true,
                    note: 'Confirme no Emissor Nacional se a apuração é pelo Simples Nacional ou ISSQN/tributos municipais e, se desejar, salve nas Configurações padrão.'
                });
        } else {
            emitenteRegimeRow = renderSelectRowHtml({
                label: 'Opção no Simples Nacional (Emitente)',
                badgeType: 'opt',
                badgeText: 'SELECIONAR: Não Optante',
                origin: 'config'
            });
            emitenteApuracaoRow = renderSelectRowHtml({
                label: `Regime Tributário (${taxRegimeLabel})`,
                badgeType: 'warn',
                badgeText: 'CONFERÊNCIA NECESSÁRIA',
                origin: 'check',
                warning: true,
                note: 'Confirme o regime de apuração solicitado no cadastro do emissor.'
            });
        }

        const emitenteCopyAll = formatCopyAllBlock('DADOS DO EMITENTE (YELO)', [
            ['CNPJ', companyCnpjFormatted || company.cnpj],
            ['Razão Social', company.legalName],
            ['Município', municipality],
            ['Regime', taxRegimeLabel]
        ]);

        const tomadorIdCopyAll = formatCopyAllBlock('TOMADOR - IDENTIFICAÇÃO', [
            ['País', item.pais || 'Brasil'],
            ['CNPJ', item.cnpjFormatted],
            ['Razão Social / Nome', item.razaoSocial || item.psiNome],
            ['Telefone', item.psiTelefone],
            ['E-mail', item.psiEmail]
        ]);

        const tomadorEndCopyAll = formatCopyAllBlock('TOMADOR - ENDEREÇO', [
            ['CEP', item.cep],
            ['Estado (UF)', item.estado],
            ['Município', item.municipio],
            ['Bairro', item.bairro],
            ['Logradouro', item.logradouro],
            ['Número', item.numero],
            ['Complemento', item.complemento]
        ]);

        const intermediarioHtml = renderSelectRowHtml({
            label: 'Existe intermediário na operação?',
            badgeType: 'opt',
            badgeText: 'SELECIONAR: Intermediário não informado',
            origin: 'auto',
            note: 'Operação direta entre a Yelo e o profissional contratante, sem intermediário.'
        });

        const destinatarioHtml = renderSelectRowHtml({
            label: 'Para fins de IBS/CBS, o destinatário é o próprio adquirente?',
            badgeType: ibsActive ? 'sim' : 'empty',
            badgeText: ibsActive ? 'SELECIONAR: SIM' : 'NÃO PREENCHER (ou SELECIONAR: SIM se campo ativo)',
            origin: 'auto',
            note: ibsActive
                ? 'O próprio profissional tomador é o destinatário final da assinatura.'
                : 'Em competência 2026 com IBS/CBS = Não, o portal normalmente desabilita este bloco; caso apareça ativo, selecione SIM.'
        });

        const stage1Html = `
            <div class="nf-prep-stage-card">
                ${renderPrepGroup({
                    title: '1.1 Informações Gerais e Competência',
                    open: true,
                    bodyHtml: `
                        ${renderCopyRowHtml({
                            label: 'Data de Competência',
                            value: competenciaBr,
                            rawCopyValue: competenciaBr,
                            origin: 'auto',
                            note: 'Data efetiva do pagamento no fuso de Brasília.'
                        })}
                        ${renderSelectRowHtml({
                            label: 'Preencher as informações IBS/CBS?',
                            badgeType: ibsActive ? 'sim' : 'nao',
                            badgeText: ibsActive ? 'SELECIONAR: SIM' : 'SELECIONAR: NÃO',
                            origin: 'auto',
                            note: ibsActive
                                ? 'Competência a partir de 01/01/2027: preenchimento obrigatório de IBS/CBS no Emissor Nacional.'
                                : 'Competência em 2026 (transição): para emissão padrão da Yelo até 31/12/2026, marque NÃO.'
                        })}
                        ${renderSelectRowHtml({
                            label: 'Você irá emitir esta NFS-e como?',
                            badgeType: 'opt',
                            badgeText: 'SELECIONAR: Prestador/Fornecedor',
                            origin: 'auto'
                        })}
                        ${renderSelectRowHtml({
                            label: 'A operação se trata de uma compra governamental?',
                            badgeType: 'nao',
                            badgeText: 'SELECIONAR: NÃO',
                            origin: 'auto',
                            note: 'Operação B2B privada com profissional da plataforma.'
                        })}
                    `
                })}

                ${renderPrepGroup({
                    title: '1.2 Dados do Emitente (Yelo)',
                    copyAllText: emitenteCopyAll,
                    open: true,
                    badgeHtml: (!company.cnpj || !company.legalName) ? '<span class="nf-prep-origin nf-origin-missing">Faltam dados</span>' : '',
                    bodyHtml: `
                        ${renderCopyRowHtml({
                            label: 'CNPJ do Emitente',
                            value: companyCnpjFormatted || company.cnpj || 'Não configurado em Config. Fiscal',
                            rawCopyValue: companyCnpjDigits || company.cnpj || '',
                            origin: company.cnpj ? 'config' : 'missing',
                            missing: !company.cnpj
                        })}
                        ${renderCopyRowHtml({
                            label: 'Razão Social do Emitente',
                            value: company.legalName || 'Não configurada em Config. Fiscal',
                            rawCopyValue: company.legalName || '',
                            origin: company.legalName ? 'config' : 'missing',
                            missing: !company.legalName
                        })}
                        ${renderCopyRowHtml({
                            label: 'Município do Emitente',
                            value: municipality || 'Não configurado em Config. Fiscal',
                            rawCopyValue: municipality,
                            origin: municipality ? 'config' : 'check',
                            warning: !municipality
                        })}
                        ${emitenteRegimeRow}
                        ${emitenteApuracaoRow}
                    `
                })}

                ${renderPrepGroup({
                    title: '1.3 Dados do Tomador (Identificação)',
                    copyAllText: tomadorIdCopyAll,
                    open: true,
                    badgeHtml: !item.psiEmail ? '<span class="nf-prep-origin nf-origin-missing">Sem e-mail</span>' : '',
                    bodyHtml: `
                        ${renderSelectRowHtml({
                            label: 'Onde está localizado o estabelecimento/domicílio?',
                            badgeType: 'sim',
                            badgeText: 'SELECIONAR: Brasil',
                            origin: 'auto'
                        })}
                        ${renderCopyRowHtml({
                            label: 'CPF/CNPJ do Tomador',
                            value: item.cnpjFormatted,
                            rawCopyValue: item.cnpj,
                            origin: 'auto',
                            note: 'Digite/cole e clique na lupa 🔍 para o Emissor Nacional puxar Razão Social e Endereço da Receita Federal.'
                        })}
                        ${renderCopyRowHtml({
                            label: 'Nome ou Razão Social',
                            value: item.razaoSocial || item.psiNome,
                            rawCopyValue: item.razaoSocial || item.psiNome,
                            origin: item.razaoSocial ? 'auto' : 'check',
                            warning: !item.razaoSocial,
                            note: !item.razaoSocial ? 'Razão social não cadastrada na Yelo; confira com o retorno da lupa 🔍 na Receita Federal.' : ''
                        })}
                        ${renderSelectRowHtml({
                            label: 'Inscrição Municipal (Indicador Municipal)',
                            badgeType: 'empty',
                            badgeText: 'NÃO PREENCHER',
                            origin: 'auto',
                            note: 'Deixe em branco para tomadores padrão de assinatura Yelo, salvo exigência municipal específica.'
                        })}
                        ${renderCopyRowHtml({
                            label: 'Telefone',
                            value: item.psiTelefone || 'Não cadastrado',
                            rawCopyValue: phoneDigits,
                            origin: phoneDigits ? 'auto' : 'missing',
                            missing: !phoneDigits
                        })}
                        ${renderCopyRowHtml({
                            label: 'E-mail',
                            value: item.psiEmail || 'Sem e-mail cadastrado (necessário para envio da NFS-e)',
                            rawCopyValue: item.psiEmail || '',
                            origin: item.psiEmail ? 'auto' : 'missing',
                            missing: !item.psiEmail
                        })}
                    `
                })}

                ${renderPrepGroup({
                    title: '1.4 Endereço do Tomador',
                    copyAllText: tomadorEndCopyAll,
                    open: Boolean(item.hasFullAddress),
                    subtitle: 'Auto pela lupa 🔍 ou manual',
                    bodyHtml: `
                        ${renderSelectRowHtml({
                            label: 'Checkbox "Informar endereço"',
                            badgeType: 'check',
                            badgeText: 'MARCAR (ou conferir preenchimento da Receita via lupa 🔍)',
                            origin: 'auto'
                        })}
                        ${renderCopyRowHtml({ label: 'CEP', value: item.cep || 'Puxar pela lupa 🔍', rawCopyValue: item.cep || '', origin: item.cep ? 'auto' : 'check' })}
                        ${renderCopyRowHtml({ label: 'Estado (UF)', value: item.estado || 'Puxar pela lupa 🔍', rawCopyValue: item.estado || '', origin: item.estado ? 'auto' : 'check' })}
                        ${renderCopyRowHtml({ label: 'Município', value: item.municipio || 'Puxar pela lupa 🔍', rawCopyValue: item.municipio || '', origin: item.municipio ? 'auto' : 'check' })}
                        ${renderCopyRowHtml({ label: 'Bairro', value: item.bairro || 'Puxar pela lupa 🔍', rawCopyValue: item.bairro || '', origin: item.bairro ? 'auto' : 'check' })}
                        ${renderCopyRowHtml({ label: 'Logradouro', value: item.logradouro || 'Puxar pela lupa 🔍', rawCopyValue: item.logradouro || '', origin: item.logradouro ? 'auto' : 'check' })}
                        ${renderCopyRowHtml({ label: 'Número', value: item.numero || 'Puxar pela lupa 🔍', rawCopyValue: item.numero || '', origin: item.numero ? 'auto' : 'check' })}
                        ${renderCopyRowHtml({ label: 'Complemento', value: item.complemento || 'Não informado', rawCopyValue: item.complemento || '', origin: item.complemento ? 'auto' : 'check' })}
                    `
                })}

                ${renderPrepGroup({
                    title: '1.5 Intermediário e Destinatário',
                    open: true,
                    bodyHtml: `${intermediarioHtml}${destinatarioHtml}`
                })}
            </div>
        `;

        // ---------------- ETAPA 2: SERVIÇO / FORNECIMENTO PRESTADO ----------------
        const tribSelectedLabel = 'Operação tributável';

        const serviceLocalCopyAll = formatCopyAllBlock('LOCAL E ENQUADRAMENTO DO SERVIÇO', [
            ['País da prestação', 'Brasil'],
            ['Município da prestação', municipality],
            ['Código de Tributação Nacional', cTribNac],
            ['Código Complementar Municipal', prep.codigoComplementarMunicipal]
        ]);

        const serviceDescCopyAll = formatCopyAllBlock('DESCRIÇÃO E COMPLEMENTARES', [
            ['Descrição do Serviço', description],
            ['Informações Complementares', prep.infoComplementares]
        ]);

        const ibsCodesCopyAll = ibsActive
            ? formatCopyAllBlock('CÓDIGOS IBS/CBS', [
                ['Código NBS', nbs],
                ['CST', cst],
                ['cClassTrib', cClassTrib],
                ['cIndOp', cIndOp]
            ])
            : '';

        const stage2Html = `
            <div class="nf-prep-stage-card">
                ${renderPrepGroup({
                    title: '2.1 Local da Prestação e Códigos do Serviço',
                    copyAllText: serviceLocalCopyAll,
                    open: true,
                    bodyHtml: `
                        ${renderSelectRowHtml({
                            label: 'País da Prestação do Serviço',
                            badgeType: 'sim',
                            badgeText: 'SELECIONAR: Brasil',
                            origin: 'auto'
                        })}
                        ${renderCopyRowHtml({
                            label: 'Município da Prestação',
                            value: municipality || 'Não configurado — defina nas Configurações Fiscais',
                            rawCopyValue: municipality,
                            origin: municipality ? 'config' : 'check',
                            warning: !municipality
                        })}
                        ${renderCopyRowHtml({
                            label: 'Código de Tributação Nacional',
                            value: cTribNac || 'Não configurado — CONFERÊNCIA NECESSÁRIA',
                            rawCopyValue: cTribNac,
                            origin: cTribNac ? 'config' : 'check',
                            warning: !cTribNac,
                            note: !cTribNac ? 'Configure em "Config. Fiscal" após validar seu CNAE/LC 116.' : ''
                        })}
                        ${prep.codigoComplementarMunicipal
                            ? renderCopyRowHtml({
                                label: 'Código Complementar Municipal',
                                value: prep.codigoComplementarMunicipal,
                                rawCopyValue: prep.codigoComplementarMunicipal,
                                origin: 'config'
                            })
                            : renderSelectRowHtml({
                                label: 'Código Complementar Municipal',
                                badgeType: 'empty',
                                badgeText: 'NÃO PREENCHER (ou conferir se município exigir)',
                                origin: 'check',
                                note: 'Se a prefeitura exigir código complementar, cadastre nas Configurações padrão do preparador.'
                            })
                        }
                    `
                })}

                ${renderPrepGroup({
                    title: '2.2 Tributação do Serviço',
                    open: true,
                    bodyHtml: `
                        ${renderSelectRowHtml({
                            label: 'Tributação do serviço',
                            badgeType: 'opt',
                            badgeText: 'SELECIONAR: Operação tributável',
                            origin: 'auto'
                        })}
                        ${renderSelectRowHtml({
                            label: 'O serviço é imunidade, exportação ou não incidência do ISSQN?',
                            badgeType: 'nao',
                            badgeText: 'SELECIONAR: NÃO',
                            origin: 'auto',
                            note: 'Assinatura de plano da Yelo para profissional atuante no Brasil caracteriza operação tributável comum.'
                        })}
                    `
                })}

                ${renderPrepGroup({
                    title: '2.3 Descrição e Informações Complementares',
                    copyAllText: serviceDescCopyAll,
                    open: true,
                    bodyHtml: `
                        ${renderCopyRowHtml({
                            label: 'Descrição do Serviço / Fornecimento',
                            value: description,
                            rawCopyValue: description,
                            origin: 'auto'
                        })}
                        ${prep.infoComplementares
                            ? renderCopyRowHtml({
                                label: 'Informações Complementares',
                                value: prep.infoComplementares,
                                rawCopyValue: prep.infoComplementares,
                                origin: 'config'
                            })
                            : renderSelectRowHtml({
                                label: 'Informações Complementares',
                                badgeType: 'empty',
                                badgeText: 'NÃO PREENCHER (opcional)',
                                origin: 'auto'
                            })
                        }
                    `
                })}

                ${renderPrepGroup({
                    title: '2.4 Classificação NBS e IBS/CBS (Transição 2026 / 2027+)',
                    copyAllText: ibsCodesCopyAll,
                    open: true,
                    badgeHtml: (ibsActive && !prep.ibsCbsValidado) ? '<span class="nf-prep-origin nf-origin-check">Conferência necessária</span>' : '',
                    bodyHtml: !ibsActive
                        ? `
                            ${renderSelectRowHtml({
                                label: 'Campos NBS / CST / cClassTrib / cIndOp (IBS/CBS = NÃO)',
                                badgeType: 'empty',
                                badgeText: 'NÃO PREENCHER (campos bloqueados/opcionais em 2026)',
                                origin: 'auto',
                                note: 'Para competência em 2026 com IBS/CBS = Não, deixe esses campos em branco no portal. Em notas com competência a partir de 01/01/2027, eles passam a ser exibidos automaticamente.'
                            })}
                        `
                        : `
                            ${!prep.ibsCbsValidado
                                ? `<div style="background:#fffbeb; border:1px solid #fcd34d; border-radius:9px; padding:8px 10px; font-size:0.75rem; color:#92400e;">
                                    <strong>⚠️ CONFERÊNCIA NECESSÁRIA (Transição 2026/2027):</strong> confirme com sua contabilidade se os códigos abaixo correspondem ao enquadramento vigente antes de transmitir a NFS-e.
                                   </div>`
                                : ''
                            }
                            ${renderCopyRowHtml({
                                label: 'Item da NBS correspondente (Código NBS)',
                                value: nbs || 'Não configurado — CONFERÊNCIA NECESSÁRIA',
                                rawCopyValue: nbs,
                                origin: (nbs && prep.ibsCbsValidado) ? 'config' : 'check',
                                warning: !nbs || !prep.ibsCbsValidado
                            })}
                            ${renderCopyRowHtml({
                                label: 'Código de Situação Tributária (CST IBS/CBS)',
                                value: cst || 'Não configurado — CONFERÊNCIA NECESSÁRIA',
                                rawCopyValue: cst,
                                origin: (cst && prep.ibsCbsValidado) ? 'config' : 'check',
                                warning: !cst || !prep.ibsCbsValidado
                            })}
                            ${renderCopyRowHtml({
                                label: 'Código de Classificação Tributária (cClassTrib)',
                                value: cClassTrib || 'Não configurado — CONFERÊNCIA NECESSÁRIA',
                                rawCopyValue: cClassTrib,
                                origin: (cClassTrib && prep.ibsCbsValidado) ? 'config' : 'check',
                                warning: !cClassTrib || !prep.ibsCbsValidado
                            })}
                            ${renderCopyRowHtml({
                                label: 'Código Indicador da Operação (cIndOp)',
                                value: cIndOp || 'Não configurado — CONFERÊNCIA NECESSÁRIA',
                                rawCopyValue: cIndOp,
                                origin: (cIndOp && prep.ibsCbsValidado) ? 'config' : 'check',
                                warning: !cIndOp || !prep.ibsCbsValidado
                            })}
                        `
                })}
            </div>
        `;

        // ---------------- ETAPA 3: VALORES DO SERVIÇO ----------------
        const parseNum = (s) => {
            const n = parseFloat(String(s || '').replace(/\./g, '').replace(',', '.'));
            return Number.isFinite(n) && n >= 0 ? n : 0;
        };
        const fmtBrNum = (n) => Number(n || 0).toFixed(2).replace('.', ',');
        const baseCalculoVal = valueNum;
        const baseCalculoStr = fmtBrNum(baseCalculoVal);
        const aliqNum = parseNum(prep.issqnAliquota);
        const issqnValorCalculado = taxRegime === 'MEI'
            ? 0
            : (aliqNum > 0 ? (baseCalculoVal * (aliqNum / 100)) : null);

        const valoresBaseCopyAll = formatCopyAllBlock('VALORES DO SERVIÇO', [
            ['Valor do Serviço (R$)', valueNumStr],
            ['Desconto Incondicionado', '0,00'],
            ['Desconto Condicionado', '0,00'],
            ['Deduções e Reduções', '0,00']
        ]);

        const issqnGroupBody = `
            ${renderSelectRowHtml({
                label: 'Tributação do ISSQN',
                badgeType: 'opt',
                badgeText: `SELECIONAR: ${tribSelectedLabel}`,
                origin: 'auto'
            })}
            ${prep.regimeEspecialTributacao
                ? renderSelectRowHtml({
                    label: 'Regime Especial de Tributação',
                    badgeType: 'opt',
                    badgeText: `SELECIONAR: ${prep.regimeEspecialTributacao}`,
                    origin: 'config'
                })
                : renderSelectRowHtml({
                    label: 'Regime Especial de Tributação',
                    badgeType: taxRegime === 'MEI' ? 'opt' : 'warn',
                    badgeText: taxRegime === 'MEI' ? 'SELECIONAR: Nenhum' : 'CONFERÊNCIA NECESSÁRIA (ex.: Sociedade de Profissionais)',
                    origin: taxRegime === 'MEI' ? 'config' : 'check',
                    warning: taxRegime !== 'MEI'
                })
            }
            ${renderSelectRowHtml({
                label: 'Exigibilidade do ISSQN suspensa?',
                badgeType: 'nao',
                badgeText: 'SELECIONAR: NÃO',
                origin: 'auto',
                note: 'Faturamento regular sem suspensão judicial ou administrativa.'
            })}
            ${renderSelectRowHtml({
                label: 'Há retenção de ISSQN?',
                badgeType: retencaoIssqnStatus === 'NAO' ? 'nao' : 'warn',
                badgeText: retencaoIssqnStatus === 'NAO'
                    ? 'SELECIONAR: NÃO'
                    : 'CONFERÊNCIA NECESSÁRIA',
                origin: retencaoIssqnStatus === 'NAO' ? 'config' : 'check',
                warning: retencaoIssqnStatus === 'CONFERIR',
                note: taxRegime === 'MEI'
                    ? 'MEI possui recolhimento fixo via DAS e não sofre retenção de ISSQN na fonte (LC 123/2006).'
                    : 'Verifique com sua contabilidade se este município exige retenção de ISSQN pelo tomador.'
            })}
            ${taxRegime === 'MEI'
                ? renderSelectRowHtml({
                    label: 'Alíquota do ISSQN',
                    badgeType: 'empty',
                    badgeText: 'NÃO PREENCHER (DAS fixo MEI)',
                    origin: 'config'
                })
                : (aliqNum > 0
                    ? renderCopyRowHtml({
                        label: 'Alíquota do ISSQN (%)',
                        value: `${fmtBrNum(aliqNum)}%`,
                        rawCopyValue: fmtBrNum(aliqNum),
                        origin: 'config'
                    })
                    : renderSelectRowHtml({
                        label: 'Alíquota do ISSQN',
                        badgeType: 'warn',
                        badgeText: 'CONFERÊNCIA NECESSÁRIA (defina em Padrões do Preparador se aplicável)',
                        origin: 'check',
                        warning: true
                    })
                )
            }
            ${renderSelectRowHtml({
                label: 'Existe benefício municipal?',
                badgeType: 'nao',
                badgeText: 'SELECIONAR: NÃO',
                origin: 'auto',
                note: 'Operação padrão de assinatura sem incentivo fiscal municipal.'
            })}
            ${renderCopyRowHtml({
                label: 'Base de Cálculo do ISSQN (R$)',
                value: `R$ ${baseCalculoStr}`,
                rawCopyValue: baseCalculoStr,
                origin: 'auto'
            })}
            ${taxRegime === 'MEI'
                ? renderSelectRowHtml({
                    label: 'Valor do ISSQN',
                    badgeType: 'empty',
                    badgeText: 'NÃO PREENCHER / R$ 0,00 (MEI recolhe no DAS)',
                    origin: 'config'
                })
                : (issqnValorCalculado !== null
                    ? renderCopyRowHtml({
                        label: 'Valor do ISSQN (R$)',
                        value: `R$ ${fmtBrNum(issqnValorCalculado)} (base ${fmtBrNum(baseCalculoVal)} x ${fmtBrNum(aliqNum)}%)`,
                        rawCopyValue: fmtBrNum(issqnValorCalculado),
                        origin: 'config'
                    })
                    : renderSelectRowHtml({
                        label: 'Valor do ISSQN',
                        badgeType: 'warn',
                        badgeText: 'CONFERÊNCIA NECESSÁRIA (cadastre a alíquota em Padrões do Preparador ou confira no Emissor)',
                        origin: 'check',
                        warning: true
                    })
                )
            }
        `;

        const ibsValuesGroupBody = !ibsActive
            ? `
                ${renderSelectRowHtml({
                    label: 'Bloco Valores de IBS / CBS (Competência 2026 com IBS/CBS = NÃO)',
                    badgeType: 'empty',
                    badgeText: 'NÃO PREENCHER',
                    origin: 'auto',
                    note: 'Todos os campos de IBS/CBS permanecem inativos quando "Preencher informações IBS/CBS" estiver marcado como NÃO na Etapa 1.'
                })}
            `
            : `
                ${!prep.ibsCbsValidado
                    ? `<div style="background:#fffbeb; border:1px solid #fcd34d; border-radius:9px; padding:8px 10px; font-size:0.75rem; color:#92400e;">
                        <strong>⚠️ CONFERÊNCIA NECESSÁRIA:</strong> não inventamos alíquotas ou valores de IBS/CBS. Confira os códigos configurados e os valores calculados pelo portal ou contabilidade antes de emitir.
                       </div>`
                    : ''
                }
                ${renderCopyRowHtml({ label: 'Código de Situação Tributária (CST)', value: cst || 'CONFERÊNCIA NECESSÁRIA', rawCopyValue: cst, origin: (cst && prep.ibsCbsValidado) ? 'config' : 'check', warning: !cst || !prep.ibsCbsValidado })}
                ${renderCopyRowHtml({ label: 'Código de Classificação Tributária (cClassTrib)', value: cClassTrib || 'CONFERÊNCIA NECESSÁRIA', rawCopyValue: cClassTrib, origin: (cClassTrib && prep.ibsCbsValidado) ? 'config' : 'check', warning: !cClassTrib || !prep.ibsCbsValidado })}
                ${prep.ibsCbsCstRegular
                    ? renderCopyRowHtml({ label: 'CST Regular', value: prep.ibsCbsCstRegular, rawCopyValue: prep.ibsCbsCstRegular, origin: 'config' })
                    : renderSelectRowHtml({ label: 'CST Regular', badgeType: 'warn', badgeText: 'CONFERÊNCIA NECESSÁRIA (quando aplicável)', origin: 'check' })
                }
                ${prep.ibsCbsClassTribRegular
                    ? renderCopyRowHtml({ label: 'cClassTrib Regular', value: prep.ibsCbsClassTribRegular, rawCopyValue: prep.ibsCbsClassTribRegular, origin: 'config' })
                    : renderSelectRowHtml({ label: 'cClassTrib Regular', badgeType: 'warn', badgeText: 'CONFERÊNCIA NECESSÁRIA (quando aplicável)', origin: 'check' })
                }
                ${prep.ibsCbsInfoRegular
                    ? renderCopyRowHtml({ label: 'Informações de Tributação Regular', value: prep.ibsCbsInfoRegular, rawCopyValue: prep.ibsCbsInfoRegular, origin: 'config' })
                    : renderSelectRowHtml({ label: 'Informações de Tributação Regular', badgeType: 'empty', badgeText: 'NÃO PREENCHER (ou preencher se exigido)', origin: 'check' })
                }
                ${renderSelectRowHtml({
                    label: 'Valores de IBS e CBS',
                    badgeType: 'warn',
                    badgeText: 'CONFERÊNCIA NECESSÁRIA (calculado pelo portal / alíquota vigente)',
                    origin: 'check',
                    warning: !prep.ibsCbsValidado,
                    note: 'Confira no próprio Emissor Nacional o cálculo automático de IBS/CBS sobre a base de R$ ' + baseCalculoStr + '.'
                })}
                ${renderSelectRowHtml({
                    label: 'Diferimento / Crédito Presumido / Ajustes da Base de Cálculo',
                    badgeType: 'empty',
                    badgeText: 'DEIXAR DESMARCADO / NÃO PREENCHER',
                    origin: 'auto',
                    note: 'Operação padrão de assinatura mensal da Yelo não utiliza diferimento, crédito presumido ou ajuste de base.'
                })}
            `;

        const outrosTributosBody = retencaoFedStatus === 'NAO'
            ? `
                ${renderSelectRowHtml({
                    label: 'Tipo de Retenção (PIS/COFINS/CSLL)',
                    badgeType: 'nao',
                    badgeText: 'SELECIONAR: Não retido',
                    origin: 'config',
                    note: 'MEI optante pelo Simples Nacional é dispensado das retenções federais na fonte (LC 123/2006).'
                })}
                ${renderSelectRowHtml({
                    label: 'PIS / COFINS / CSLL / IRRF / Contribuição Previdenciária',
                    badgeType: 'empty',
                    badgeText: 'NÃO PREENCHER (R$ 0,00)',
                    origin: 'config'
                })}
            `
            : `
                ${renderSelectRowHtml({
                    label: 'PIS • COFINS • CSLL • IRRF • Contribuição Previdenciária • Tipo de Retenção',
                    badgeType: 'warn',
                    badgeText: 'CONFERÊNCIA NECESSÁRIA',
                    origin: 'check',
                    warning: true,
                    note: `Regime ${taxRegimeLabel}: verifique com sua contabilidade se há dispensa pelo Simples Nacional ou retenção federal aplicável.`
                })}
            `;

        const stage3Html = `
            <div class="nf-prep-stage-card">
                ${renderPrepGroup({
                    title: '3.1 Valores do Serviço e Descontos',
                    copyAllText: valoresBaseCopyAll,
                    open: true,
                    bodyHtml: `
                        ${renderCopyRowHtml({
                            label: 'Valor do Serviço (R$)',
                            value: `R$ ${valueNumStr}`,
                            rawCopyValue: valueNumStr,
                            origin: 'auto'
                        })}
                        ${renderSelectRowHtml({
                            label: 'Desconto Incondicionado',
                            badgeType: 'empty',
                            badgeText: 'NÃO PREENCHER (R$ 0,00)',
                            origin: 'auto'
                        })}
                        ${renderSelectRowHtml({
                            label: 'Desconto Condicionado',
                            badgeType: 'empty',
                            badgeText: 'NÃO PREENCHER (R$ 0,00)',
                            origin: 'auto'
                        })}
                        ${renderSelectRowHtml({
                            label: 'Deduções e Reduções',
                            badgeType: 'empty',
                            badgeText: 'NÃO PREENCHER',
                            origin: 'auto',
                            note: 'Assinatura cobrada pelo valor integral, sem descontos ou deduções na nota.'
                        })}
                    `
                })}

                ${renderPrepGroup({
                    title: '3.2 ISSQN',
                    open: true,
                    badgeHtml: (retencaoIssqnStatus === 'CONFERIR' || (taxRegime !== 'MEI' && (!hasValidAliq || !prep.regimeEspecialTributacao))) ? '<span class="nf-prep-origin nf-origin-check">Conferência necessária</span>' : '',
                    bodyHtml: issqnGroupBody
                })}

                ${renderPrepGroup({
                    title: '3.3 IBS / CBS',
                    open: Boolean(ibsActive),
                    badgeHtml: ibsActive
                        ? (!prep.ibsCbsValidado ? '<span class="nf-prep-origin nf-origin-check">Conferência necessária</span>' : '<span class="nf-prep-origin nf-origin-config">Ativo</span>')
                        : '<span class="nf-prep-origin nf-origin-auto">Inativo em 2026</span>',
                    bodyHtml: ibsValuesGroupBody
                })}

                ${renderPrepGroup({
                    title: '3.4 Outros Tributos (PIS, COFINS, CSLL, IRRF, INSS)',
                    open: true,
                    badgeHtml: retencaoFedStatus === 'CONFERIR' ? '<span class="nf-prep-origin nf-origin-check">Conferência necessária</span>' : '',
                    bodyHtml: outrosTributosBody
                })}
            </div>
        `;

        // ---------------- ETAPA 4: CONFERÊNCIA FINAL ----------------
        const checkItems = [
            {
                key: 'tomador',
                title: 'Dados do tomador',
                detail: `${item.razaoSocial || item.psiNome} • CNPJ ${item.cnpjFormatted}${item.psiEmail ? ` • ${item.psiEmail}` : ' (sem e-mail)'}`,
                status: (!item.cnpj || !item.psiEmail) ? 'Dado ausente' : 'Pronto',
                statusType: (!item.cnpj || !item.psiEmail) ? 'missing' : 'ok',
                goStage: '1'
            },
            {
                key: 'local',
                title: 'Local da prestação',
                detail: `Brasil • ${municipality || 'Município não configurado'}`,
                status: municipality ? 'Pronto' : 'Conferir',
                statusType: municipality ? 'ok' : 'check',
                goStage: '2'
            },
            {
                key: 'codigo',
                title: 'Código de tributação',
                detail: cTribNac ? `cTribNac: ${cTribNac}${prep.codigoComplementarMunicipal ? ` • Comp.: ${prep.codigoComplementarMunicipal}` : ''}` : 'Código de Tributação Nacional não configurado',
                status: cTribNac ? 'Pronto' : 'Conferir',
                statusType: cTribNac ? 'ok' : 'check',
                goStage: '2'
            },
            {
                key: 'descricao',
                title: 'Descrição do serviço',
                detail: description,
                status: 'Pronto',
                statusType: 'ok',
                goStage: '2'
            },
            {
                key: 'valores',
                title: 'Valores',
                detail: `Serviço: R$ ${valueNumStr} • Base: R$ ${baseCalculoStr}`,
                status: 'Pronto',
                statusType: 'ok',
                goStage: '3'
            },
            {
                key: 'issqn',
                title: 'ISSQN',
                detail: `${tribSelectedLabel} • Retenção: ${retencaoIssqnStatus === 'NAO' ? 'Não' : 'Conferir'}`,
                status: (retencaoIssqnStatus === 'CONFERIR' || (taxRegime !== 'MEI' && !hasValidAliq)) ? 'Conferir' : 'Pronto',
                statusType: (retencaoIssqnStatus === 'CONFERIR' || (taxRegime !== 'MEI' && !hasValidAliq)) ? 'check' : 'ok',
                goStage: '3'
            },
            {
                key: 'ibscbs',
                title: 'IBS/CBS',
                detail: !ibsActive
                    ? 'Desativado nesta nota (IBS/CBS = Não em 2026)'
                    : `CST: ${cst || '—'} • cClassTrib: ${cClassTrib || '—'} • NBS: ${nbs || '—'}`,
                status: (!ibsActive || (prep.ibsCbsValidado && cst && cClassTrib && nbs && cIndOp)) ? 'Pronto' : 'Conferir',
                statusType: (!ibsActive || (prep.ibsCbsValidado && cst && cClassTrib && nbs && cIndOp)) ? 'ok' : 'check',
                goStage: '2'
            },
            {
                key: 'outrosTributos',
                title: 'Outros tributos',
                detail: retencaoFedStatus === 'NAO'
                    ? 'Sem retenção de PIS/COFINS/CSLL/IRRF/INSS (MEI)'
                    : `Conferência necessária conforme regime (${taxRegimeLabel})`,
                status: retencaoFedStatus === 'CONFERIR' ? 'Conferir' : 'Pronto',
                statusType: retencaoFedStatus === 'CONFERIR' ? 'check' : 'ok',
                goStage: '3'
            }
        ];

        const stage4Html = `
            <div class="nf-prep-stage-card">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:10px 13px;">
                    <div>
                        <div style="font-size:0.84rem; font-weight:800; color:#1B4332;">Checklist de Conferência Final (${checkedCount}/8 conferidos)</div>
                        <div style="font-size:0.74rem; color:#64748b;">Marque cada bloco após conferir no Emissor Nacional antes de finalizar a emissão.</div>
                    </div>
                    <button type="button" class="dre-btn dre-btn-outline" data-nf-action="check-all-final" style="font-size:0.75rem; padding:5px 11px;">✓ Marcar todos</button>
                </div>

                ${checkItems.map(ci => {
                    const isChecked = Boolean(nfGuideState.checklist[ci.key]);
                    const statusBadge = ci.statusType === 'ok'
                        ? '<span class="nf-prep-origin nf-origin-auto" style="background:#dcfce7; color:#166534;">Pronto</span>'
                        : (ci.statusType === 'missing'
                            ? '<span class="nf-prep-origin nf-origin-missing">Dado ausente</span>'
                            : '<span class="nf-prep-origin nf-origin-check">Conferência necessária</span>');
                    return `
                        <label class="nf-prep-checklist-item ${isChecked ? 'is-checked' : ''}">
                            <div style="display:flex; align-items:flex-start; gap:10px; flex:1; min-width:0;">
                                <input type="checkbox" data-nf-check="${escapeHtml(ci.key)}" ${isChecked ? 'checked' : ''} style="margin-top:3px; width:16px; height:16px; accent-color:#1B4332;">
                                <div style="min-width:0; flex:1;">
                                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                        <strong style="font-size:0.82rem; color:#0f172a;">${escapeHtml(ci.title)}</strong>
                                        ${statusBadge}
                                    </div>
                                    <div style="font-size:0.74rem; color:#475569; margin-top:2px; word-break:break-word;">${escapeHtml(ci.detail)}</div>
                                </div>
                            </div>
                            <button type="button" class="dre-btn dre-btn-outline" data-nf-action="goto-stage" data-stage="${ci.goStage}" style="padding:3px 9px; font-size:0.72rem; flex-shrink:0;">Ver Etapa ${ci.goStage}</button>
                        </label>
                    `;
                }).join('')}
            </div>
        `;

        // ---------------- PAINEL DE CONFIGURAÇÕES PADRÃO RECORRENTES ----------------
        const defaultsPanelHtml = nfGuideState.showDefaultsEditor ? `
            <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:12px; display:flex; flex-direction:column; gap:10px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <strong style="font-size:0.82rem; color:#1B4332;">⚙️ Configurações padrão recorrentes deste Preparador</strong>
                    <button type="button" class="dre-btn dre-btn-outline" id="dre-guide-edit-defaults-btn" style="padding:4px 10px; font-size:0.72rem;">Editar CNPJ / Regime / Códigos no Banco</button>
                </div>
                <div class="nf-prep-inline-grid" style="background:#f8fafc;">
                    <div class="dre-field">
                        <label>Cód. Complementar Municipal</label>
                        <input type="text" class="dre-input" data-nf-def="codigoComplementarMunicipal" value="${escapeHtml(prep.codigoComplementarMunicipal)}" placeholder="Opcional">
                    </div>
                    <div class="dre-field">
                        <label>Regime Especial Tributação</label>
                        <input type="text" class="dre-input" data-nf-def="regimeEspecialTributacao" value="${escapeHtml(prep.regimeEspecialTributacao)}" placeholder="Ex: Nenhum">
                    </div>
                    <div class="dre-field">
                        <label>Alíquota ISSQN padrão (%)</label>
                        <input type="text" class="dre-input" data-nf-def="issqnAliquota" value="${escapeHtml(prep.issqnAliquota)}" placeholder="Ex: 2,00 (vazio p/ MEI)">
                    </div>
                    <div class="dre-field">
                        <label>Regime Apuração Simples</label>
                        <input type="text" class="dre-input" data-nf-def="regimeApuracaoSimples" value="${escapeHtml(prep.regimeApuracaoSimples)}" placeholder="Se Simples Nacional">
                    </div>
                    <div class="dre-field">
                        <label>CST Regular (IBS/CBS)</label>
                        <input type="text" class="dre-input" data-nf-def="ibsCbsCstRegular" value="${escapeHtml(prep.ibsCbsCstRegular)}" placeholder="Opcional">
                    </div>
                    <div class="dre-field">
                        <label>cClassTrib Regular (IBS/CBS)</label>
                        <input type="text" class="dre-input" data-nf-def="ibsCbsClassTribRegular" value="${escapeHtml(prep.ibsCbsClassTribRegular)}" placeholder="Opcional">
                    </div>
                    <div class="dre-field" style="grid-column:1 / -1;">
                        <label>Info. Tributação Regular (IBS/CBS)</label>
                        <input type="text" class="dre-input" data-nf-def="ibsCbsInfoRegular" value="${escapeHtml(prep.ibsCbsInfoRegular)}" placeholder="Opcional">
                    </div>
                    <div class="dre-field" style="grid-column:1 / -1;">
                        <label>Informações Complementares padrão</label>
                        <textarea class="dre-input" rows="2" data-nf-def="infoComplementares" placeholder="Texto adicional opcional para o campo Informações Complementares">${escapeHtml(prep.infoComplementares)}</textarea>
                    </div>
                </div>
                <label style="display:flex; align-items:center; gap:8px; font-size:0.78rem; color:#334155; cursor:pointer;">
                    <input type="checkbox" data-nf-def-chk="ibsCbsValidado" ${prep.ibsCbsValidado ? 'checked' : ''} style="width:15px; height:15px; accent-color:#1B4332;">
                    <span>Confirmo que os códigos NBS / CST / cClassTrib / cIndOp foram validados com minha contabilidade (remove alerta de conferência).</span>
                </label>
                <div style="display:flex; justify-content:flex-end; gap:8px;">
                    <button type="button" class="dre-btn dre-btn-outline" data-nf-action="toggle-defaults" style="padding:5px 12px; font-size:0.76rem;">Fechar painel</button>
                    <button type="button" class="dre-btn dre-btn-primary" data-nf-action="save-defaults" style="padding:5px 12px; font-size:0.76rem;">💾 Salvar padrões do preparador</button>
                </div>
            </div>
        ` : '';

        const stage = nfGuideState.activeStage;
        const stageContentHtml = stage === 'all'
            ? `
                <div style="font-size:0.84rem; font-weight:800; color:#1B4332; margin-top:4px;">1️⃣ ETAPA 1: PESSOAS</div>
                ${stage1Html}
                <div style="font-size:0.84rem; font-weight:800; color:#1B4332; margin-top:10px;">2️⃣ ETAPA 2: SERVIÇO / FORNECIMENTO PRESTADO</div>
                ${stage2Html}
                <div style="font-size:0.84rem; font-weight:800; color:#1B4332; margin-top:10px;">3️⃣ ETAPA 3: VALORES DO SERVIÇO</div>
                ${stage3Html}
                <div style="font-size:0.84rem; font-weight:800; color:#1B4332; margin-top:10px;">4️⃣ ETAPA 4: CONFERÊNCIA FINAL</div>
                ${stage4Html}
            `
            : (stage === '1' ? stage1Html : (stage === '2' ? stage2Html : (stage === '3' ? stage3Html : stage4Html)));

        const prevStage = stage === '2' ? '1' : (stage === '3' ? '2' : (stage === '4' ? '3' : null));
        const nextStage = stage === '1' ? '2' : (stage === '2' ? '3' : (stage === '3' ? '4' : null));

        const stageFooterNav = stage !== 'all' ? `
            <div class="nf-prep-nav-footer">
                ${prevStage ? `<button type="button" class="dre-btn dre-btn-outline" data-nf-action="goto-stage" data-stage="${prevStage}">← Etapa ${prevStage}</button>` : '<span></span>'}
                ${nextStage ? `<button type="button" class="dre-btn dre-btn-primary" data-nf-action="goto-stage" data-stage="${nextStage}">Avançar para Etapa ${nextStage} →</button>` : '<span></span>'}
            </div>
        ` : '';

        body.innerHTML = `
            <div class="nf-prep-summary-bar">
                <div style="min-width:0; flex:1;">
                    <strong>Regime Emitente:</strong> ${escapeHtml(taxRegimeLabel)} •
                    <strong>Competência:</strong> ${escapeHtml(competenciaBr)} (${nfGuideState.is2027OrLater ? '2027+' : 'Transição 2026'}) •
                    <strong>Valor:</strong> R$ ${escapeHtml(valueNumStr)}
                </div>
                <button type="button" class="dre-btn dre-btn-outline" data-nf-action="toggle-defaults" style="padding:4px 10px; font-size:0.73rem; background:#ffffff;">⚙️ Padrões do Preparador</button>
            </div>

            ${defaultsPanelHtml}

            <div class="nf-prep-stepper">
                <button type="button" class="nf-prep-step-btn ${stage === '1' ? 'active' : ''} ${stage1WarnCount > 0 ? 'step-warn' : ''}" data-nf-action="goto-stage" data-stage="1">1. Pessoas ${stage1WarnCount > 0 ? `(${stage1WarnCount} ⚠️)` : '✓'}</button>
                <button type="button" class="nf-prep-step-btn ${stage === '2' ? 'active' : ''} ${stage2WarnCount > 0 ? 'step-warn' : ''}" data-nf-action="goto-stage" data-stage="2">2. Serviço ${stage2WarnCount > 0 ? `(${stage2WarnCount} ⚠️)` : '✓'}</button>
                <button type="button" class="nf-prep-step-btn ${stage === '3' ? 'active' : ''} ${stage3WarnCount > 0 ? 'step-warn' : ''}" data-nf-action="goto-stage" data-stage="3">3. Valores ${stage3WarnCount > 0 ? `(${stage3WarnCount} ⚠️)` : '✓'}</button>
                <button type="button" class="nf-prep-step-btn ${stage === '4' ? 'active' : ''}" data-nf-action="goto-stage" data-stage="4">4. Conferência (${checkedCount}/8)</button>
                <button type="button" class="nf-prep-step-btn ${stage === 'all' ? 'active' : ''}" data-nf-action="goto-stage" data-stage="all" style="margin-left:auto;">Ver todas</button>
            </div>

            ${stageContentHtml}
            ${stageFooterNav}
        `;

        // Bind de eventos sem handlers inline
        body.querySelectorAll('.dre-guide-copy-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const txt = btn.getAttribute('data-copy') || '';
                if (!txt) return;
                const ok = await copyTextToClipboard(txt);
                if (ok) {
                    const old = btn.textContent;
                    btn.textContent = 'COPIADO!';
                    setTimeout(() => { btn.textContent = old; }, 1200);
                    showToast('Copiado para a área de transferência!');
                } else {
                    showToast('Não foi possível copiar automaticamente.', true);
                }
            });
        });

        body.querySelectorAll('.dre-guide-copy-all-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();
                const txt = btn.getAttribute('data-copy') || '';
                if (!txt) return;
                const ok = await copyTextToClipboard(txt);
                if (ok) {
                    const old = btn.textContent;
                    btn.textContent = 'GRUPO COPIADO!';
                    setTimeout(() => { btn.textContent = old; }, 1400);
                    showToast('Bloco completo copiado!');
                } else {
                    showToast('Não foi possível copiar o grupo.', true);
                }
            });
        });

        body.querySelectorAll('[data-nf-action]').forEach(el => {
            el.addEventListener('click', () => {
                if (!nfGuideState) return;
                const act = el.getAttribute('data-nf-action');
                if (act === 'goto-stage') {
                    nfGuideState.activeStage = el.getAttribute('data-stage') || '1';
                    body.scrollTop = 0;
                    renderCnpjNfGuideModal();
                } else if (act === 'toggle-defaults') {
                    nfGuideState.showDefaultsEditor = !nfGuideState.showDefaultsEditor;
                    renderCnpjNfGuideModal();
                } else if (act === 'save-defaults') {
                    saveNfPrepDefaults(nfGuideState.prepDefaults);
                    nfGuideState.showDefaultsEditor = false;
                    showToast('Padrões do preparador salvos!');
                    renderCnpjNfGuideModal();
                } else if (act === 'check-all-final') {
                    Object.keys(nfGuideState.checklist).forEach(k => { nfGuideState.checklist[k] = true; });
                    renderCnpjNfGuideModal();
                }
            });
        });

        body.querySelectorAll('[data-nf-def]').forEach(input => {
            input.addEventListener('input', () => {
                if (!nfGuideState) return;
                const key = input.getAttribute('data-nf-def');
                if (key) nfGuideState.prepDefaults[key] = input.value;
            });
        });

        body.querySelectorAll('[data-nf-def-chk]').forEach(chk => {
            chk.addEventListener('change', () => {
                if (!nfGuideState) return;
                const key = chk.getAttribute('data-nf-def-chk');
                if (key) nfGuideState.prepDefaults[key] = Boolean(chk.checked);
            });
        });

        body.querySelectorAll('[data-nf-check]').forEach(chk => {
            chk.addEventListener('change', () => {
                if (!nfGuideState) return;
                const key = chk.getAttribute('data-nf-check');
                if (key) {
                    nfGuideState.checklist[key] = Boolean(chk.checked);
                    renderCnpjNfGuideModal();
                }
            });
        });

        const cfgShortcutBtn = document.getElementById('dre-guide-edit-defaults-btn');
        if (cfgShortcutBtn) {
            cfgShortcutBtn.addEventListener('click', () => {
                closeCnpjNfGuideModal();
                openFiscalModal();
            });
        }

        modal.style.display = 'flex';
    }

    function openCnpjNfGuideModal(paymentId) {
        const item = findCnpjItemByPaymentId(paymentId);
        if (!item) return;
        activeGuideNfPaymentId = paymentId;
        const company = (state.report && state.report.company) || {};
        nfGuideState = createInitialNfGuideState(item, company);
        renderCnpjNfGuideModal();
    }

    function openCnpjNfMissingModal(paymentId) {
        const item = findCnpjItemByPaymentId(paymentId);
        if (!item) return;
        activeMissingNfItem = item;
        const modal = document.getElementById('dre-nf-missing-modal');
        if (!modal) return;

        const psiEl = document.getElementById('dre-nf-missing-psi');
        const pillsEl = document.getElementById('dre-nf-missing-pills');
        const copyEl = document.getElementById('dre-nf-missing-copy');
        const wppBtn = document.getElementById('dre-nf-missing-wpp-btn');

        if (psiEl) {
            psiEl.innerHTML = `<strong>${escapeHtml(item.razaoSocial || item.psiNome)}</strong> • CNPJ ${escapeHtml(item.cnpjFormatted)}${item.psiTelefone ? ` • ${escapeHtml(item.psiTelefone)}` : ''}`;
        }
        if (pillsEl) {
            const missing = Array.isArray(item.missingNfFields) ? item.missingNfFields : [];
            pillsEl.innerHTML = missing.length > 0
                ? missing.map(f => `<span class="dre-pill pill-amber">Falta: ${escapeHtml(f)}</span>`).join('')
                : '<span class="dre-pill pill-green">Todos os dados principais preenchidos</span>';
        }
        if (copyEl) {
            copyEl.value = buildMissingNfDataCopy(item);
        }
        if (wppBtn) {
            const phoneDigits = String(item.psiTelefone || '').replace(/\D/g, '');
            wppBtn.disabled = !phoneDigits;
            wppBtn.title = phoneDigits ? 'Enviar via WhatsApp Web/App' : 'Profissional sem telefone cadastrado';
        }

        modal.style.display = 'flex';
    }

    function renderCnpjNfSection(report) {
        const cnpjNf = (report && report.cnpjNf) || { summary: {}, items: [] };
        const sum = cnpjNf.summary || {};
        const items = Array.isArray(cnpjNf.items) ? cnpjNf.items : [];

        const summaryEl = document.getElementById('dre-cnpj-nf-summary');
        const tbody = document.getElementById('dre-cnpj-nf-tbody');
        const card = document.getElementById('dre-cnpj-nf-card');
        if (!summaryEl || !tbody) return;

        const readyCount = sum.readyCount || 0;
        const waitingCount = sum.waitingCount || 0;
        const issuedCount = sum.issuedCount || 0;
        summaryEl.textContent = `${readyCount} liberado(s) (+7d: ${fmtCurrency(sum.readyAmount || 0)}) • ${waitingCount} em garantia 7d (${fmtCurrency(sum.waitingAmount || 0)}) • ${issuedCount} já emitida(s)`;
        if (card) {
            card.style.borderLeftColor = readyCount > 0 ? '#d97706' : (waitingCount > 0 ? '#3b82f6' : '#10b981');
        }

        const filterSel = document.getElementById('cnpj-nf-filter-status');
        const filterVal = filterSel ? filterSel.value : 'PENDING';
        const filtered = items.filter(item => {
            if (filterVal === 'READY') return item.nfStatus === 'READY';
            if (filterVal === 'ISSUED') return item.nfStatus === 'ISSUED';
            if (filterVal === 'PENDING') return item.nfStatus === 'READY' || item.nfStatus === 'WAITING_7D';
            return true;
        });

        if (filtered.length === 0) {
            const emptyMsg = filterVal === 'PENDING'
                ? 'Nenhum pagamento de CNPJ pendente de NFS-e no momento.'
                : 'Nenhum pagamento de CNPJ encontrado neste filtro.';
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#64748b; padding:22px;">${emptyMsg}</td></tr>`;
            return;
        }

        const fmtDateBr = (iso) => formatIsoDateBr(iso);

        tbody.innerHTML = filtered.map(item => {
            let statusPill = '';
            if (item.nfStatus === 'READY') {
                statusPill = `<span class="dre-pill pill-amber">Liberado (+7d)</span>`;
            } else if (item.nfStatus === 'WAITING_7D') {
                statusPill = `<span class="dre-pill pill-gray">Aguarda ${item.daysRemaining}d</span>`;
            } else {
                const nfNumTag = item.nfNumber ? ` #${escapeHtml(item.nfNumber)}` : '';
                const mailTag = item.nfEmailSentAt
                    ? `<div style="font-size:0.72rem; color:#15803d; font-weight:600; margin-top:2px;">✉️ E-mail enviado (${escapeHtml(fmtDateBr(item.nfEmailSentAt))})</div>`
                    : `<div style="font-size:0.72rem; color:#64748b; margin-top:2px;">E-mail não enviado</div>`;
                statusPill = `<span class="dre-pill pill-green">Emitida${nfNumTag}</span><div style="font-size:0.74rem; color:#64748b; margin-top:3px;">Em ${escapeHtml(fmtDateBr(item.nfIssuedAt))}</div>${mailTag}`;
            }

            const titleName = escapeHtml(item.razaoSocial || item.psiNome);
            const subName = item.razaoSocial && item.psiNome && item.razaoSocial !== item.psiNome
                ? `<div style="font-size:0.75rem; color:#64748b;">Resp.: ${escapeHtml(item.psiNome)}</div>`
                : '';
            const missingList = Array.isArray(item.missingNfFields) ? item.missingNfFields : [];
            const addrTxt = item.hasFullAddress
                ? `${escapeHtml(item.addressLine)}${item.cityState ? ` - ${escapeHtml(item.cityState)}` : ''}${item.cep ? ` (CEP ${escapeHtml(item.cep)})` : ''}`
                : `<span style="color:#64748b;">Endereço preenchido automaticamente pelo CNPJ no Emissor Nacional</span>`;
            const missingHintHtml = missingList.length > 0 && item.nfStatus !== 'ISSUED'
                ? `<div style="font-size:0.73rem; color:#b45309; margin-top:3px;"><strong>Sem e-mail p/ envio automático:</strong> ${escapeHtml(missingList.join(', '))}</div>`
                : '';

            const askDataBtn = missingList.length > 0 && item.nfStatus !== 'ISSUED'
                ? `<button type="button" class="dre-btn dre-btn-outline dre-cnpj-missing-btn" data-pid="${escapeHtml(item.paymentId)}" style="border-color:#f59e0b; color:#b45309; background:#fffbeb;">📋 Pedir e-mail</button>`
                : '';

            const actionBtn = item.nfStatus === 'ISSUED'
                ? `<div style="display:inline-flex; gap:6px; flex-wrap:wrap; justify-content:flex-end;">
                    <button type="button" class="dre-btn dre-btn-outline dre-cnpj-mark-btn" data-pid="${escapeHtml(item.paymentId)}">✉️ Enviar / Editar</button>
                    <button type="button" class="dre-btn dre-btn-outline dre-cnpj-undo-btn" data-pid="${escapeHtml(item.paymentId)}">Desfazer</button>
                   </div>`
                : `<div style="display:inline-flex; gap:6px; flex-wrap:wrap; justify-content:flex-end;">
                    <button type="button" class="dre-btn dre-btn-outline dre-cnpj-guide-btn" data-pid="${escapeHtml(item.paymentId)}">📋 Dados p/ emitir</button>
                    ${askDataBtn}
                    <button type="button" class="dre-btn ${item.nfStatus === 'READY' ? 'dre-btn-primary' : 'dre-btn-outline'} dre-cnpj-mark-btn" data-pid="${escapeHtml(item.paymentId)}">✓ Marcar NF emitida</button>
                   </div>`;

            return `
                <tr>
                    <td>${statusPill}</td>
                    <td>
                        <div><strong>${escapeHtml(fmtDateBr(item.paidDate))}</strong></div>
                        <div style="font-size:0.75rem; color:#64748b;">Libera: ${escapeHtml(fmtDateBr(item.eligibleDate))}</div>
                    </td>
                    <td>
                        <div style="font-weight:700;">${titleName}</div>
                        ${subName}
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-top:2px;">
                            <span style="font-family:monospace; font-size:0.78rem; color:#0f172a;">${escapeHtml(item.cnpjFormatted)}</span>
                            <button type="button" class="dre-btn dre-btn-outline dre-copy-cnpj-btn" data-cnpj="${escapeHtml(item.cnpj)}" style="padding:2px 8px; font-size:0.72rem;">Copiar</button>
                        </div>
                        <div style="font-size:0.74rem; color:#64748b; margin-top:3px;">${addrTxt}</div>
                        ${missingHintHtml}
                    </td>
                    <td>
                        <div>${escapeHtml(item.plano)}</div>
                        <div style="font-size:0.74rem; color:#64748b;">${escapeHtml(item.billingType)}</div>
                    </td>
                    <td class="num"><strong>${escapeHtml(fmtCurrency(item.value))}</strong></td>
                    <td class="num">${actionBtn}</td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('.dre-copy-cnpj-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const cnpj = btn.getAttribute('data-cnpj') || '';
                try {
                    await navigator.clipboard.writeText(cnpj);
                    showToast(`CNPJ ${cnpj} copiado!`);
                } catch (_) {
                    showToast(`CNPJ: ${cnpj}`);
                }
            });
        });
        tbody.querySelectorAll('.dre-cnpj-guide-btn').forEach(btn => {
            btn.addEventListener('click', () => openCnpjNfGuideModal(btn.getAttribute('data-pid')));
        });
        tbody.querySelectorAll('.dre-cnpj-missing-btn').forEach(btn => {
            btn.addEventListener('click', () => openCnpjNfMissingModal(btn.getAttribute('data-pid')));
        });
        tbody.querySelectorAll('.dre-cnpj-mark-btn').forEach(btn => {
            btn.addEventListener('click', () => openCnpjNfIssueModal(btn.getAttribute('data-pid')));
        });
        tbody.querySelectorAll('.dre-cnpj-undo-btn').forEach(btn => {
            btn.addEventListener('click', () => confirmUndoCnpjNf(btn.getAttribute('data-pid')));
        });
    }

    function renderRevenueLedgerRows(report) {
        const { meta, ledger } = report;
        const scope = document.getElementById('rev-filter-scope').value;
        const search = (document.getElementById('rev-filter-search').value || '').trim().toLowerCase();

        const filtered = (ledger.revenues || []).filter(r => {
            if (scope === 'month' && r.monthKey !== meta.selectedMonthKey) return false;
            if (search) {
                const hay = `${r.psiNome || ''} ${r.id || ''} ${r.plano || ''} ${r.billingType || ''}`.toLowerCase();
                if (!hay.includes(search)) return false;
            }
            return true;
        });

        const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
        if (state.revPage > totalPages) state.revPage = totalPages;
        const start = (state.revPage - 1) * PAGE_SIZE;
        const pageItems = filtered.slice(start, start + PAGE_SIZE);

        const tbody = document.getElementById('dre-revenues-tbody');
        if (pageItems.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; color:#64748b; padding:24px;">Nenhuma receita ou estorno encontrado neste filtro.</td></tr>`;
        } else {
            tbody.innerHTML = pageItems.map(r => {
                const typeBadge = r.type === 'ESTORNO'
                    ? `<span class="dre-pill pill-red">ESTORNO</span>`
                    : (r.type === 'TAXA_MENSAGERIA'
                        ? `<span class="dre-pill pill-amber">MENSAGERIA</span>`
                        : `<span class="dre-pill pill-green">RECEITA</span>`);
                const feeNote = r.feeEstimated ? ' <span title="Taxa estimada" style="color:#d97706;">(est.)</span>' : '';
                return `
                    <tr>
                        <td>${escapeHtml(r.eventDate || r.paymentDate || '—')}</td>
                        <td>${typeBadge}</td>
                        <td style="font-family:monospace; font-size:0.78rem;">${escapeHtml(r.id)}</td>
                        <td>${escapeHtml(r.psiNome)}</td>
                        <td>${escapeHtml(r.plano)}</td>
                        <td>${escapeHtml(r.billingType)}</td>
                        <td class="num ${r.grossAmount < 0 ? 'dre-val-neg' : ''}">${escapeHtml(fmtCurrency(r.grossAmount))}</td>
                        <td class="num">${escapeHtml(fmtCurrency(r.feeAmount))}${feeNote}</td>
                        <td class="num"><strong>${escapeHtml(fmtCurrency(r.netAmount))}</strong></td>
                    </tr>
                `;
            }).join('');
        }

        document.getElementById('dre-rev-page-info').textContent =
            `Exibindo ${filtered.length === 0 ? 0 : start + 1}–${Math.min(start + PAGE_SIZE, filtered.length)} de ${filtered.length} registro(s) • Página ${state.revPage} de ${totalPages}`;
        document.getElementById('dre-rev-prev').disabled = state.revPage <= 1;
        document.getElementById('dre-rev-next').disabled = state.revPage >= totalPages;
    }

    function renderRecurringRules(report) {
        const listEl = document.getElementById('dre-recurring-list');
        if (!listEl) return;
        const rules = report.autoRecurringExpenses || [];
        if (rules.length === 0) {
            listEl.innerHTML = `<span style="font-size:0.82rem; color:#64748b;">Nenhuma automação fixa ativa ainda. Cadastre serviços recorrentes (como Render Cloud R$ 81,98) acima.</span>`;
            return;
        }

        listEl.innerHTML = rules.map(rule => `
            <div style="display:inline-flex; align-items:center; gap:8px; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:999px; padding:6px 12px; font-size:0.82rem; color:#14532d;">
                <strong>${escapeHtml(rule.name)}</strong>
                <span>${escapeHtml(fmtCurrency(rule.amount))}/mês</span>
                <span style="color:#475569;">(desde ${escapeHtml(rule.startMonth)})</span>
                <button type="button" class="dre-rec-del-btn" data-id="${escapeHtml(rule.id)}" title="Remover automação" style="background:#dcfce7; border:none; border-radius:50%; width:20px; height:20px; cursor:pointer; font-weight:700; color:#166534;">×</button>
            </div>
        `).join('');

        listEl.querySelectorAll('.dre-rec-del-btn').forEach(btn => {
            btn.addEventListener('click', () => removeRecurringRule(btn.getAttribute('data-id')));
        });
    }

    async function saveRecurringRulesList(nextRules, toastMsg) {
        const res = await apiFetch('/api/admin/dre/recurring-rules', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rules: nextRules, targetYear: state.year })
        });
        showToast(toastMsg || `Automação salva (${res.appliedCount || 0} lançamento(s) aplicado(s)).`);
        await loadDreData();
    }

    async function handleRecurringSubmit(e) {
        e.preventDefault();
        if (!state.report) return;
        const name = document.getElementById('rec-name').value.trim();
        const amount = Number(document.getElementById('rec-amount').value);
        const dreGroup = document.getElementById('rec-group').value;
        const provider = document.getElementById('rec-provider').value;
        const startMonth = document.getElementById('rec-start-month').value;
        if (!name || !Number.isFinite(amount) || amount <= 0 || !startMonth) return;

        const currentRules = Array.isArray(state.report.autoRecurringExpenses)
            ? [...state.report.autoRecurringExpenses]
            : [];
        currentRules.push({
            id: `rule-${Date.now()}`,
            name,
            amount,
            dreGroup,
            category: provider === 'RENDER' ? 'Cloud / Infraestrutura' : name,
            provider,
            startMonth,
            active: true
        });

        try {
            await saveRecurringRulesList(currentRules, `Automação "${name}" (${fmtCurrency(amount)}/mês) ativada!`);
            document.getElementById('dre-recurring-form').reset();
            document.getElementById('rec-start-month').value = startMonth;
        } catch (err) {
            showToast(err.message || 'Erro ao salvar automação fixa.', true);
        }
    }

    async function removeRecurringRule(ruleId) {
        if (!state.report) return;
        openYeloConfirmModal(
            'Desativar Automação Mensal',
            'Desativar esta automação mensal para os próximos meses? (Lançamentos antigos permanecem salvos.)',
            async () => {
                const currentRules = (state.report.autoRecurringExpenses || []).filter(r => r.id !== ruleId);
                try {
                    await saveRecurringRulesList(currentRules, 'Automação recorrente removida.');
                } catch (err) {
                    showToast(err.message || 'Erro ao remover automação.', true);
                }
            }
        );
    }

    async function loadDreData(forceRefresh) {
        try {
            const qs = new URLSearchParams({
                year: String(state.year),
                month: String(state.month),
                regime: state.regime
            });
            if (forceRefresh) qs.set('refresh', '1');
            const report = await apiFetch(`/api/admin/dre?${qs.toString()}`);
            state.report = report;
            state.year = report.meta.year;
            state.month = report.meta.selectedMonth;
            state.regime = report.meta.regime;

            populateSelectors(report.meta, report.dreGroupOptions);
            renderHeaderAndKpis(report);
            renderMonthlyDreTable(report);
            renderCardReconciliation(report);
            renderAnnualMatrixTable(report);
            renderEvolutionChart(report);
            renderRecurringRules(report);
            renderExpensesSection(report);
            renderTaxAuditAndLedger(report);
        } catch (err) {
            console.error('[DRE] Falha ao carregar:', err);
            showToast(err.message || 'Erro ao carregar DRE contábil.', true);
        }
    }

    function startEditExpense(id) {
        if (!state.report) return;
        const exp = (state.report.ledger.expenses || []).find(item => String(item.id) === String(id));
        if (!exp || exp.isVirtual) return;

        document.getElementById('exp-edit-id').value = String(exp.id);
        document.getElementById('exp-name').value = exp.name || '';
        document.getElementById('exp-amount').value = Number(exp.amount || 0).toFixed(2);
        document.getElementById('exp-group').value = exp.dreGroup || 'OPEX_ADMIN';
        document.getElementById('exp-date').value = exp.expenseDate || `${exp.monthYear}-01`;
        document.getElementById('exp-category').value = exp.category || '';
        document.getElementById('exp-provider').value = exp.provider || 'OTHER';
        document.getElementById('exp-doc').value = exp.documentNumber || '';
        document.getElementById('exp-notes').value = exp.notes || '';
        document.getElementById('exp-repeat-wrap').style.display = 'none';
        document.getElementById('dre-btn-cancel-edit').style.display = 'inline-flex';
        document.getElementById('dre-expense-form-title').textContent = `Editando Lançamento #${exp.id} (${exp.monthYear})`;
        document.getElementById('dre-btn-save-expense').textContent = '💾 Atualizar Lançamento';
        document.getElementById('dre-expense-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function resetExpenseForm() {
        document.getElementById('dre-expense-form').reset();
        document.getElementById('exp-edit-id').value = '';
        document.getElementById('exp-repeat-wrap').style.display = '';
        document.getElementById('dre-btn-cancel-edit').style.display = 'none';
        document.getElementById('dre-expense-form-title').textContent = 'Novo Lançamento Contábil / Despesa';
        document.getElementById('dre-btn-save-expense').textContent = '💾 Salvar Lançamento';
        if (state.report && state.report.meta) {
            document.getElementById('exp-date').value = `${state.report.meta.selectedMonthKey}-01`;
        }
    }

    async function handleExpenseSubmit(e) {
        e.preventDefault();
        if (!state.report) return;
        const editId = document.getElementById('exp-edit-id').value;
        const payload = {
            name: document.getElementById('exp-name').value.trim(),
            amount: Number(document.getElementById('exp-amount').value),
            dreGroup: document.getElementById('exp-group').value,
            expenseDate: document.getElementById('exp-date').value || `${state.report.meta.selectedMonthKey}-01`,
            category: document.getElementById('exp-category').value.trim(),
            provider: document.getElementById('exp-provider').value,
            documentNumber: document.getElementById('exp-doc').value.trim(),
            notes: document.getElementById('exp-notes').value.trim(),
            monthYear: state.report.meta.selectedMonthKey,
            repeatMonths: Number(document.getElementById('exp-repeat').value || 1)
        };

        try {
            if (editId) {
                await apiFetch(`/api/admin/dre/expenses/${encodeURIComponent(editId)}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                showToast('Lançamento atualizado com sucesso!');
            } else {
                const res = await apiFetch('/api/admin/dre/expenses', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const msg = res.skippedClosed && res.skippedClosed.length > 0
                    ? `${res.createdCount} criado(s). Ignorados (fechados): ${res.skippedClosed.join(', ')}`
                    : `${res.createdCount || 1} lançamento(s) registrado(s) na DRE!`;
                showToast(msg);
            }
            resetExpenseForm();
            await loadDreData();
        } catch (err) {
            showToast(err.message || 'Erro ao salvar despesa.', true);
        }
    }

    async function deleteExpense(id) {
        openYeloConfirmModal(
            'Excluir Lançamento Contábil',
            'Deseja realmente excluir este lançamento contábil da DRE?',
            async () => {
                try {
                    await apiFetch(`/api/admin/dre/expenses/${encodeURIComponent(id)}`, { method: 'DELETE' });
                    showToast('Lançamento removido.');
                    await loadDreData();
                } catch (err) {
                    showToast(err.message || 'Erro ao excluir lançamento.', true);
                }
            }
        );
    }

    async function handleCopyPreviousFixed() {
        if (!state.report) return;
        try {
            const res = await apiFetch('/api/admin/dre/expenses/copy-previous', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ monthYear: state.report.meta.selectedMonthKey })
            });
            showToast(res.message || `${res.copiedCount || 0} despesa(s) fixa(s) copiada(s).`);
            await loadDreData();
        } catch (err) {
            showToast(err.message || 'Erro ao copiar despesas fixas.', true);
        }
    }

    async function handleSyncAds() {
        if (!state.report) return;
        const btn = document.getElementById('dre-btn-sync-ads');
        if (btn) btn.disabled = true;
        try {
            await loadDreData(true);
            const synced = (state.report?.autoSync?.synced || []);
            const info = synced.length > 0
                ? `Atualizado (${synced.length} lançamento(s) sincronizado(s))`
                : 'Dados e APIs atualizados!';
            showToast(info);
        } catch (err) {
            showToast(err.message || 'Erro ao atualizar sincronização.', true);
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    function openFiscalModal() {
        if (!state.report) return;
        const { company, meta, selectedMonthSummary } = state.report;
        const cfg = selectedMonthSummary.taxConfig || {};

        document.getElementById('cfg-legal-name').value = company.legalName || '';
        document.getElementById('cfg-cnpj').value = company.cnpj || '';
        document.getElementById('cfg-tax-regime').value = company.taxRegime || 'SIMPLES_NACIONAL';
        document.getElementById('cfg-default-var-tax').value = company.defaultTaxVariableRate !== null && company.defaultTaxVariableRate !== undefined
            ? (Number(company.defaultTaxVariableRate) * 100).toFixed(2)
            : '';
        document.getElementById('cfg-default-fixed-tax').value = company.defaultTaxFixedMonthly !== null && company.defaultTaxFixedMonthly !== undefined
            ? Number(company.defaultTaxFixedMonthly).toFixed(2)
            : '';
        const closingDayEl = document.getElementById('cfg-card-closing-day');
        if (closingDayEl) {
            closingDayEl.value = company.creditCardClosingDay || meta.creditCardClosingDay || 26;
        }
        const nfDefaults = company.nfDefaults || {};
        const nfMunEl = document.getElementById('cfg-nf-municipality');
        const nfCtribEl = document.getElementById('cfg-nf-ctrib');
        const nfNbsEl = document.getElementById('cfg-nf-nbs');
        const nfCstEl = document.getElementById('cfg-nf-cst');
        const nfClassEl = document.getElementById('cfg-nf-classtrib');
        const nfIndOpEl = document.getElementById('cfg-nf-indop');
        if (nfMunEl) nfMunEl.value = nfDefaults.municipality || '';
        if (nfCtribEl) nfCtribEl.value = nfDefaults.cTribNac || '';
        if (nfNbsEl) nfNbsEl.value = nfDefaults.nbs || '';
        if (nfCstEl) nfCstEl.value = nfDefaults.cst || '';
        if (nfClassEl) nfClassEl.value = nfDefaults.cClassTrib || '';
        if (nfIndOpEl) nfIndOpEl.value = nfDefaults.cIndOp || '';

        document.getElementById('cfg-month-label').textContent = `${meta.selectedMonthLabel}/${meta.year}`;
        document.getElementById('cfg-month-var-tax').value = cfg.taxSource === 'MONTH_SNAPSHOT' && cfg.variableRate !== null
            ? (Number(cfg.variableRate) * 100).toFixed(2)
            : '';
        document.getElementById('cfg-month-fixed-tax').value = cfg.taxSource === 'MONTH_SNAPSHOT' && cfg.fixedMonthly !== null
            ? Number(cfg.fixedMonthly).toFixed(2)
            : '';
        document.getElementById('cfg-month-profit-tax').value = cfg.profitTaxRate
            ? (Number(cfg.profitTaxRate) * 100).toFixed(2)
            : '';
        document.getElementById('cfg-month-notes').value = cfg.notes || '';

        const saveCloseBtn = document.getElementById('dre-btn-save-and-close-month');
        if (saveCloseBtn) {
            saveCloseBtn.style.display = cfg.isClosed ? 'none' : 'inline-flex';
        }
        document.getElementById('dre-fiscal-modal').classList.add('open');
    }

    function closeFiscalModal() {
        document.getElementById('dre-fiscal-modal').classList.remove('open');
    }

    async function submitFiscalConfig(action) {
        if (!state.report) return;
        const pctToDecimal = (val) => {
            if (val === '' || val === null || val === undefined) return '';
            return Number(val) / 100;
        };

        const payload = {
            companyLegalName: document.getElementById('cfg-legal-name').value.trim(),
            companyCnpj: document.getElementById('cfg-cnpj').value.trim(),
            taxRegime: document.getElementById('cfg-tax-regime').value,
            defaultTaxVariableRate: pctToDecimal(document.getElementById('cfg-default-var-tax').value),
            defaultTaxFixedMonthly: document.getElementById('cfg-default-fixed-tax').value,
            creditCardClosingDay: Number(document.getElementById('cfg-card-closing-day')?.value || 26),
            nfServiceMunicipality: document.getElementById('cfg-nf-municipality')?.value.trim() || '',
            nfCtribNac: document.getElementById('cfg-nf-ctrib')?.value.trim() || '',
            nfServiceNbs: document.getElementById('cfg-nf-nbs')?.value.trim() || '',
            nfIbsCst: document.getElementById('cfg-nf-cst')?.value.trim() || '',
            nfIbsClassTrib: document.getElementById('cfg-nf-classtrib')?.value.trim() || '',
            nfIbsIndOp: document.getElementById('cfg-nf-indop')?.value.trim() || '',
            monthYear: state.report.meta.selectedMonthKey,
            monthTaxVariableRate: pctToDecimal(document.getElementById('cfg-month-var-tax').value),
            monthTaxFixedMonthly: document.getElementById('cfg-month-fixed-tax').value,
            monthProfitTaxRate: pctToDecimal(document.getElementById('cfg-month-profit-tax').value),
            monthNotes: document.getElementById('cfg-month-notes').value.trim(),
            action: action || 'save'
        };

        try {
            const res = await apiFetch('/api/admin/dre/fiscal-config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            showToast(res.message || 'Configurações fiscais atualizadas!');
            closeFiscalModal();
            await loadDreData();
        } catch (err) {
            showToast(err.message || 'Erro ao salvar configuração fiscal.', true);
        }
    }

    async function toggleMonthLock(monthYear, action) {
        const promptMsg = action === 'close'
            ? `Fechar contabilmente <strong>${escapeHtml(monthYear)}</strong>? Lançamentos e edições ficarão travados até reabertura.`
            : `Reabrir o mês contábil <strong>${escapeHtml(monthYear)}</strong> para novos lançamentos/ajustes?`;
        openYeloConfirmModal(
            action === 'close' ? 'Fechar Mês Contábil' : 'Reabrir Mês Contábil',
            promptMsg,
            async () => {
                try {
                    const res = await apiFetch('/api/admin/dre/fiscal-config', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ monthYear, action })
                    });
                    showToast(res.message || 'Status do mês atualizado.');
                    await loadDreData();
                } catch (err) {
                    showToast(err.message || 'Erro ao alterar fechamento mensal.', true);
                }
            }
        );
    }

    async function downloadProtectedExport(url, fallbackFilename) {
        try {
            const res = await fetch(`${API_BASE}${url}`, {
                credentials: 'include',
                headers: getAuthHeaders()
            });
            if (!res.ok) {
                throw new Error(`Falha ao exportar (HTTP ${res.status})`);
            }
            const blob = await res.blob();
            const disposition = res.headers.get('Content-Disposition') || '';
            const match = disposition.match(/filename="?([^"]+)"?/i);
            const filename = match ? match[1] : fallbackFilename;

            const objectUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = objectUrl;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(objectUrl);
            showToast(`Arquivo ${filename} exportado!`);
        } catch (err) {
            showToast(err.message || 'Erro ao gerar arquivo de exportação.', true);
        }
    }

    function handleExportAction(type) {
        const menu = document.getElementById('dre-export-menu');
        if (menu) menu.classList.remove('open');

        const qs = `year=${encodeURIComponent(state.year)}&month=${encodeURIComponent(state.month)}&regime=${encodeURIComponent(state.regime)}`;
        if (type === 'excel') {
            downloadProtectedExport(`/api/admin/dre/export/excel?${qs}`, `DRE_Contabil_Yelo_${state.year}.xls`);
        } else if (type === 'csv-annual') {
            downloadProtectedExport(`/api/admin/dre/export/csv?${qs}&type=annual`, `DRE_Anual_${state.year}.csv`);
        } else if (type === 'csv-monthly') {
            downloadProtectedExport(`/api/admin/dre/export/csv?${qs}&type=monthly`, `DRE_Mensal_${state.year}_${state.month}.csv`);
        } else if (type === 'csv-revenues') {
            downloadProtectedExport(`/api/admin/dre/export/csv?${qs}&type=ledger_revenues`, `Razao_Receitas_${state.year}.csv`);
        } else if (type === 'csv-expenses') {
            downloadProtectedExport(`/api/admin/dre/export/csv?${qs}&type=ledger_expenses`, `Razao_Despesas_${state.year}.csv`);
        } else if (type === 'print') {
            window.print();
        }
    }

    window.initializePage = async function () {
        const yearSel = document.getElementById('dre-year-select');
        const monthSel = document.getElementById('dre-month-select');
        const regimeSel = document.getElementById('dre-regime-select');
        const exportToggle = document.getElementById('dre-btn-export-toggle');
        const exportMenu = document.getElementById('dre-export-menu');

        on(yearSel, 'change', () => {
            state.year = Number(yearSel.value);
            state.revPage = 1;
            loadDreData();
        });
        on(monthSel, 'change', () => {
            state.month = Number(monthSel.value);
            state.revPage = 1;
            loadDreData();
        });
        on(regimeSel, 'change', () => {
            state.regime = regimeSel.value;
            state.revPage = 1;
            loadDreData();
        });

        const viewDropdown = document.getElementById('dre-view-dropdown');
        const viewTrigger = document.getElementById('dre-view-trigger');
        const viewLabel = document.getElementById('dre-view-trigger-label');
        const closeViewDropdown = () => {
            if (!viewDropdown) return;
            viewDropdown.classList.remove('open');
            if (viewTrigger) viewTrigger.setAttribute('aria-expanded', 'false');
        };

        on(exportToggle, 'click', (e) => {
            e.stopPropagation();
            closeViewDropdown();
            if (exportMenu) exportMenu.classList.toggle('open');
        });
        on(document, 'click', (e) => {
            if (exportMenu && !exportMenu.contains(e.target) && e.target !== exportToggle) {
                exportMenu.classList.remove('open');
            }
            if (viewDropdown && !viewDropdown.contains(e.target)) {
                closeViewDropdown();
            }
        });
        document.querySelectorAll('.dre-export-item').forEach(btn => {
            on(btn, 'click', () => handleExportAction(btn.getAttribute('data-export')));
        });

        if (viewTrigger && viewDropdown) {
            on(viewTrigger, 'click', (e) => {
                e.stopPropagation();
                if (exportMenu) exportMenu.classList.remove('open');
                const isOpen = viewDropdown.classList.toggle('open');
                viewTrigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            });
        }
        on(document, 'keydown', (e) => {
            if (e.key === 'Escape') closeViewDropdown();
        });

        document.querySelectorAll('.dre-tab-btn').forEach(btn => {
            on(btn, 'click', () => activateDreTab(btn.getAttribute('data-tab')));
        });

        on(document.getElementById('dre-btn-fiscal'), 'click', openFiscalModal);
        on(document.getElementById('dre-btn-sync-ads'), 'click', handleSyncAds);
        on(document.getElementById('dre-btn-copy-prev'), 'click', handleCopyPreviousFixed);
        on(document.getElementById('dre-btn-cancel-edit'), 'click', resetExpenseForm);
        on(document.getElementById('dre-expense-form'), 'submit', handleExpenseSubmit);
        on(document.getElementById('dre-recurring-form'), 'submit', handleRecurringSubmit);
        on(document.getElementById('dre-btn-quick-render'), 'click', () => {
            document.getElementById('rec-name').value = 'Render Cloud';
            document.getElementById('rec-amount').value = '81.98';
            document.getElementById('rec-group').value = 'OPEX_ADMIN';
            document.getElementById('rec-provider').value = 'RENDER';
            document.getElementById('rec-start-month').focus();
            showToast('Campos preenchidos! Confira o Mês Início e clique em "Ativar Automação".');
        });

        on(document.getElementById('dre-btn-toggle-collapse-all'), 'click', () => {
            if (!state.report) return;
            const childCounts = getDreChildCountMap(state.report.dreRows);
            const allGroups = Array.from(childCounts.keys());
            const allCollapsed = allGroups.length > 0 && allGroups.every(g => state.collapsedGroups.has(g));
            if (allCollapsed) {
                state.collapsedGroups.clear();
            } else {
                allGroups.forEach(g => state.collapsedGroups.add(g));
            }
            applyGroupCollapseState();
        });

        document.querySelectorAll('.dre-th-tip').forEach(tip => {
            on(tip, 'click', (e) => {
                e.stopPropagation();
                const wasOpen = tip.classList.contains('tip-open');
                document.querySelectorAll('.dre-th-tip.tip-open').forEach(t => t.classList.remove('tip-open'));
                if (!wasOpen) tip.classList.add('tip-open');
            });
        });
        on(document, 'click', () => {
            document.querySelectorAll('.dre-th-tip.tip-open').forEach(t => t.classList.remove('tip-open'));
        });

        on(document.getElementById('dre-btn-toggle-close-inline'), 'click', () => {
            if (!state.report) return;
            const isClosed = Boolean(state.report.selectedMonthSummary.taxConfig?.isClosed);
            toggleMonthLock(state.report.meta.selectedMonthKey, isClosed ? 'reopen' : 'close');
        });

        on(document.getElementById('exp-filter-scope'), 'change', () => state.report && renderExpensesSection(state.report));
        on(document.getElementById('exp-filter-group'), 'change', () => state.report && renderExpensesSection(state.report));
        on(document.getElementById('exp-filter-search'), 'input', () => state.report && renderExpensesSection(state.report));

        on(document.getElementById('cnpj-nf-filter-status'), 'change', () => {
            if (state.report) renderCnpjNfSection(state.report);
        });

        on(document.getElementById('rev-filter-scope'), 'change', () => {
            state.revPage = 1;
            if (state.report) renderRevenueLedgerRows(state.report);
        });
        on(document.getElementById('rev-filter-search'), 'input', () => {
            state.revPage = 1;
            if (state.report) renderRevenueLedgerRows(state.report);
        });
        on(document.getElementById('dre-rev-prev'), 'click', () => {
            if (state.revPage > 1) {
                state.revPage -= 1;
                if (state.report) renderRevenueLedgerRows(state.report);
            }
        });
        on(document.getElementById('dre-rev-next'), 'click', () => {
            state.revPage += 1;
            if (state.report) renderRevenueLedgerRows(state.report);
        });

        on(document.getElementById('dre-modal-close'), 'click', closeFiscalModal);
        on(document.getElementById('dre-modal-cancel'), 'click', closeFiscalModal);
        on(document.getElementById('dre-fiscal-form'), 'submit', (e) => {
            e.preventDefault();
            submitFiscalConfig('save');
        });
        on(document.getElementById('dre-btn-save-and-close-month'), 'click', () => {
            openYeloConfirmModal(
                'Fechar Mês Contábil',
                'Deseja salvar as configurações fiscais e <strong>fechar contabilmente</strong> este mês?',
                () => submitFiscalConfig('close')
            );
        });

        on(document.getElementById('dre-nf-issue-close'), 'click', closeCnpjNfIssueModal);
        on(document.getElementById('dre-nf-issue-cancel'), 'click', closeCnpjNfIssueModal);
        on(document.getElementById('dre-nf-issue-modal'), 'click', (e) => {
            if (e.target && e.target.id === 'dre-nf-issue-modal') closeCnpjNfIssueModal();
        });
        on(document.getElementById('dre-nf-issue-form'), 'submit', handleCnpjNfIssueSubmit);
        on(document.getElementById('dre-nf-pdf-file'), 'change', (e) => {
            const file = e.target.files && e.target.files[0];
            const hintEl = document.getElementById('dre-nf-pdf-hint');
            if (!hintEl) return;
            hintEl.textContent = file
                ? `PDF selecionado: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`
                : 'Se anexado, o PDF segue em anexo automático no e-mail do profissional.';
        });

        on(document.getElementById('dre-nf-guide-close'), 'click', closeCnpjNfGuideModal);
        on(document.getElementById('dre-nf-guide-cancel'), 'click', closeCnpjNfGuideModal);
        on(document.getElementById('dre-nf-guide-modal'), 'click', (e) => {
            if (e.target && e.target.id === 'dre-nf-guide-modal') closeCnpjNfGuideModal();
        });
        on(document.getElementById('dre-nf-guide-issued-btn'), 'click', () => {
            const pid = activeGuideNfPaymentId;
            closeCnpjNfGuideModal();
            if (pid) openCnpjNfIssueModal(pid);
        });

        on(document.getElementById('dre-nf-missing-close'), 'click', closeCnpjNfMissingModal);
        on(document.getElementById('dre-nf-missing-cancel'), 'click', closeCnpjNfMissingModal);
        on(document.getElementById('dre-nf-missing-modal'), 'click', (e) => {
            if (e.target && e.target.id === 'dre-nf-missing-modal') closeCnpjNfMissingModal();
        });
        on(document.getElementById('dre-nf-missing-copy-btn'), 'click', async () => {
            const text = document.getElementById('dre-nf-missing-copy')?.value || '';
            if (!text) return;
            try {
                await navigator.clipboard.writeText(text);
                showToast('Mensagem copiada!');
            } catch (_) {
                showToast('Copie o texto manualmente da caixa acima.', true);
            }
        });
        on(document.getElementById('dre-nf-missing-wpp-btn'), 'click', () => {
            const text = document.getElementById('dre-nf-missing-copy')?.value || '';
            let phone = String(activeMissingNfItem?.psiTelefone || '').replace(/\D/g, '');
            if (!phone || !text) return;
            if ((phone.length === 10 || phone.length === 11) && !phone.startsWith('55')) {
                phone = `55${phone}`;
            }
            const isMob = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
            const url = isMob
                ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
                : `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(text)}`;
            window.open(url, '_blank', 'noopener,noreferrer');
        });

        on(document.getElementById('dre-btn-open-card-import'), 'click', openCardImportModal);
        on(document.getElementById('dre-btn-open-card-import-2'), 'click', openCardImportModal);
        on(document.getElementById('dre-btn-goto-card-items'), 'click', () => {
            activateDreTab('tab-dre-despesas', 'dre-card-transactions-section');
        });
        on(document.getElementById('dre-btn-clear-card-month'), 'click', handleClearCardMonth);
        on(document.getElementById('dre-card-import-close'), 'click', closeCardImportModal);
        on(document.getElementById('dre-card-import-cancel'), 'click', closeCardImportModal);
        on(document.getElementById('dre-card-import-form'), 'submit', handleCardImportSubmit);
        on(document.getElementById('card-import-file'), 'change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
                const ta = document.getElementById('card-import-csv-text');
                if (ta) ta.value = String(reader.result || '');
            };
            reader.readAsText(file, 'utf-8');
        });

        await loadDreData();

        if (window.pageQueryString) {
            const params = new URLSearchParams(window.pageQueryString);
            const targetTab = params.get('tab');
            const focusArea = params.get('focus');
            if (targetTab) {
                activateDreTab(targetTab, focusArea === 'cnpj-nf' ? 'dre-cnpj-nf-card' : null);
            }
        }
    };

    window.cleanupPage = function () {
        if (state.chart) {
            state.chart.destroy();
            state.chart = null;
        }
        if (state.toastTimer) {
            clearTimeout(state.toastTimer);
            state.toastTimer = null;
        }
        state.boundHandlers.forEach(({ el, event, handler }) => {
            try { el.removeEventListener(event, handler); } catch (_) {}
        });
        state.boundHandlers = [];
        state.report = null;
    };
})();
