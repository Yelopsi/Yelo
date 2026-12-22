// c:\Users\Anderson\Desktop\Yelo\admin\admin_analytics_funil.js

window.initializePage = function () {
    const API_BASE_URL = (typeof window.API_BASE_URL !== 'undefined') ? window.API_BASE_URL : '';
    let exportData = null; // Guarda os dados do funil
    let globalRankingData = []; // Armazena o ranking para ordenação no front
    window.auditoriaData = null;
    let currentRankingSort = { column: 'posicao', direction: 'asc' }; // Estado da ordenação

    // Renderiza a setinha e porcentagem de tendência em relação à janela anterior equivalente
    let comparisonPeriodHint = '';
    const renderTrend = (current, previous, inverted = false, opts = {}) => {
        const cur = parseFloat(current) || 0;
        const prev = parseFloat(previous);
        if (isNaN(prev)) return '';

        const isRate = !!opts.isRate;
        const isNeutral = !!opts.neutral;
        const prevPrefix = comparisonPeriodHint ? `Anterior (${comparisonPeriodHint}):` : 'Anterior:';
        const formatPrevVal = isRate ? `${prev.toFixed(1)}%` : prev.toLocaleString('pt-BR');

        if (isRate) {
            const diffPp = cur - prev;
            if (Math.abs(diffPp) < 0.05) {
                return `<span style="font-size: 0.78rem; font-weight: 700; margin-left: 6px; color: #94a3b8; vertical-align: middle; white-space: nowrap;" title="${prevPrefix} ${formatPrevVal} (estável em pontos percentuais)">▬ 0.0 p.p.</span>`;
            }
            let isGood = diffPp > 0;
            if (inverted) isGood = !isGood;
            const color = isNeutral ? (diffPp > 0 ? '#2563eb' : '#64748b') : (isGood ? '#10b981' : '#ef4444');
            const icon = diffPp > 0 ? '▲' : '▼';
            const sign = diffPp > 0 ? '+' : '';
            return `<span style="font-size: 0.78rem; font-weight: 700; margin-left: 6px; color: ${color}; vertical-align: middle; white-space: nowrap;" title="${prevPrefix} ${formatPrevVal} (${diffPp > 0 ? '+' : ''}${diffPp.toFixed(1)} p.p.)">${icon} ${sign}${diffPp.toFixed(1)} p.p.</span>`;
        }

        if (prev === 0 && cur === 0) {
            return `<span style="font-size: 0.78rem; font-weight: 700; margin-left: 6px; color: #94a3b8; vertical-align: middle; white-space: nowrap;" title="${prevPrefix} 0 (sem alteração)">▬ 0.0%</span>`;
        }
        if (prev === 0 && cur > 0) {
            const color = isNeutral ? '#2563eb' : (inverted ? '#ef4444' : '#10b981');
            return `<span style="font-size: 0.78rem; font-weight: 700; margin-left: 6px; color: ${color}; vertical-align: middle; white-space: nowrap;" title="${prevPrefix} 0 (novo no período)">▲ Novo</span>`;
        }

        const delta = ((cur - prev) / prev) * 100;
        if (Math.abs(delta) < 0.05) {
            return `<span style="font-size: 0.78rem; font-weight: 700; margin-left: 6px; color: #94a3b8; vertical-align: middle; white-space: nowrap;" title="${prevPrefix} ${formatPrevVal} (estável)">▬ 0.0%</span>`;
        }

        let isGood = delta > 0;
        if (inverted) isGood = !isGood;
        const color = isNeutral ? (delta > 0 ? '#2563eb' : '#64748b') : (isGood ? '#10b981' : '#ef4444');
        const icon = delta > 0 ? '▲' : '▼';
        const sign = delta > 0 ? '+' : '';
        const lowSampleNote = prev > 0 && prev < 5 ? ' · base anterior pequena' : '';
        return `<span style="font-size: 0.78rem; font-weight: 700; margin-left: 6px; color: ${color}; vertical-align: middle; white-space: nowrap;" title="${prevPrefix} ${formatPrevVal} (${delta > 0 ? '+' : ''}${delta.toFixed(1)}%${lowSampleNote})">${icon} ${sign}${delta.toFixed(1)}%</span>`;
    };

    const formatDateLocal = (date) => {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    };

    const applyFunilPreset = (preset) => {
        if (!startInput || !endInput) return;
        const today = new Date();
        const start = new Date(today);
        if (preset === 'mtd') {
            start.setDate(1);
        } else {
            const days = Math.max(1, parseInt(preset, 10) || 30);
            start.setDate(today.getDate() - (days - 1));
        }
        startInput.value = formatDateLocal(start);
        endInput.value = formatDateLocal(today);
    };

    // Inicializa as datas de filtro (últimos 30 dias por padrão)
    const startInput = document.getElementById('funil-start');
    const endInput = document.getElementById('funil-end');
    if (startInput && endInput) {
        applyFunilPreset('30');
    }

    // Dicionário com a pergunta exata e o rótulo de cada etapa do questionario.js
    const stepNames = {
        'idade': {
            label: 'Faixa Etária',
            question: 'Para começarmos, qual a sua faixa etária?'
        },
        'responsavel_menor': {
            label: 'Responsável Legal',
            question: 'Você é o responsável legal por este paciente?'
        },
        'pref_genero_prof': {
            label: 'Preferência de Gênero',
            question: 'Você tem preferência pelo gênero do(a) profissional?'
        },
        'temas': {
            label: 'Motivo da Busca (Temas)',
            question: 'O que te motivou a procurar terapia agora?'
        },
        'abordagem_ideal': {
            label: 'Estilo de Terapia (Abordagem)',
            question: 'Como o terapeuta poderia te ajudar melhor? (Estilo de condução da sessão)'
        },
        'caracteristicas_prof': {
            label: 'Características do Profissional',
            question: 'Existem características importantes para você no profissional?'
        },
        'faixa_valor': {
            label: 'Faixa de Investimento / Preço',
            question: 'Qual a faixa de valor que você pode investir por sessão?'
        },
        'modalidade_atendimento': {
            label: 'Modalidade de Atendimento',
            question: 'Como você prefere ser atendido(a)? (Online ou Presencial)'
        },
        'cep': {
            label: 'Localização (CEP)',
            question: 'Qual o seu CEP?'
        },
        'final': {
            label: 'Geração de Resultados (Final)',
            question: 'Tudo pronto! Analisando respostas e gerando recomendações'
        },
        // Etapas legadas para manter compatibilidade com histórico de logs antigos
        'nome': {
            label: 'Preenchimento do Nome',
            question: 'Qual é o seu nome? (Etapa legada - removida do questionário)',
            isLegacy: true
        },
        'contato': {
            label: 'Preenchimento do Contato',
            question: 'Contato final (Etapa legada)',
            isLegacy: true
        },
        'intro': {
            label: 'Página Inicial (Introdução)',
            question: 'Introdução do questionário',
            isLegacy: true
        },
        'motivo': {
            label: 'Motivo da Busca',
            question: 'O que te traz aqui? (Etapa legada)',
            isLegacy: true
        },
        'abordagem': {
            label: 'Estilo de Terapia',
            question: 'Abordagem clínica (Etapa legada)',
            isLegacy: true
        },
        'publico': {
            label: 'Perfil / Público Alvo',
            question: 'Perfil do paciente (Etapa legada)',
            isLegacy: true
        },
        'valor': {
            label: 'Faixa de Preço',
            question: 'Faixa de valor (Etapa legada)',
            isLegacy: true
        },
        'identidade': {
            label: 'Preferência de Profissional',
            question: 'Identidade (Etapa legada)',
            isLegacy: true
        }
    };

    function getStepInfo(stepId) {
        if (stepNames[stepId]) {
            return stepNames[stepId];
        }
        const formatted = stepId ? (stepId.charAt(0).toUpperCase() + stepId.slice(1)).replace(/_/g, ' ') : 'Saída Imediata';
        return {
            label: formatted,
            question: formatted,
            isLegacy: false
        };
    }

    // --- CORREÇÃO: TOOLTIPS NO MOBILE ---
    // Dispositivos touch não lidam bem com o pseudo-elemento :hover.
    // Isso garante que ao tocar no ícone "i", o tooltip abra e feche corretamente.
    document.addEventListener('click', function (e) {
        const isTooltip = e.target.closest('.info-tooltip');

        // Fecha todos os tooltips ativos quando o usuário clicar fora
        document.querySelectorAll('.info-tooltip.active').forEach(tt => {
            if (tt !== isTooltip) tt.classList.remove('active');
        });

        // Alterna o tooltip clicado (Tocar para abrir, tocar de novo para fechar)
        if (isTooltip) {
            isTooltip.classList.toggle('active');
        }
    });

    // --- TAB SWITCHING ---
    window.switchFunilTab = function (btn) {
        document.querySelectorAll('.content-tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        document.querySelectorAll('.analytics-tab-content').forEach(tab => tab.style.display = 'none');

        const targetId = btn.getAttribute('data-target');
        const targetTab = document.getElementById(targetId);
        if (targetTab) {
            targetTab.style.display = 'block';
        }

        if (targetId === 'tab-v6-impact') {
            const token = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? 'cookie_auth_active' : localStorage.getItem('Yelo_token');
            loadV6Impact(token);
        }
    };

    async function carregarDadosFunil() {
        const loadingEl = document.getElementById('loading-funil');
        const contentEl = document.getElementById('content-funil');
        const btnAtualizar = document.getElementById('btn-atualizar-funil');

        if (loadingEl) loadingEl.style.display = 'block';
        if (contentEl) contentEl.style.display = 'none';

        if (btnAtualizar) {
            btnAtualizar.disabled = true;
            btnAtualizar.innerHTML = '<span class="loading-spinner-sm"></span> Atualizando...';
        }

        try {
            const token = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? 'cookie_auth_active' : localStorage.getItem('Yelo_token');

            const queryParams = new URLSearchParams();
            if (startInput && startInput.value) queryParams.append('startDate', startInput.value);
            if (endInput && endInput.value) queryParams.append('endDate', endInput.value);

            const [res, resWpp, resRanking] = await Promise.all([
                fetch(`${API_BASE_URL}/api/admin/analytics/funnel?${queryParams.toString()}`, { headers: { 'Authorization': `Bearer ${token}` } }),
                fetch(`${API_BASE_URL}/api/admin/whatsapp-feedbacks?${queryParams.toString()}&includeComparison=true`, { headers: { 'Authorization': `Bearer ${token}` } }),
                fetch(`${API_BASE_URL}/api/admin/analytics/ranking?${queryParams.toString()}`, { headers: { 'Authorization': `Bearer ${token}` } }).catch(() => null)
            ]);

            if (!res.ok) throw new Error("Falha ao buscar dados de funil");
            const data = await res.json();

            const compLabelEl = document.getElementById('funil-comparison-label');
            comparisonPeriodHint = '';
            if (data.comparisonPeriod) {
                const fmtBr = (iso) => {
                    const dt = new Date(iso);
                    return isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });
                };
                const dCount = data.comparisonPeriod.days || '';
                comparisonPeriodHint = `${fmtBr(data.comparisonPeriod.prevStart)}–${fmtBr(data.comparisonPeriod.prevEnd)}${dCount ? ` · ${dCount}d` : ''}`;
                if (compLabelEl) {
                    compLabelEl.textContent = `Comparando ${fmtBr(data.comparisonPeriod.start)}–${fmtBr(data.comparisonPeriod.end)} (${dCount}d) vs ${fmtBr(data.comparisonPeriod.prevStart)}–${fmtBr(data.comparisonPeriod.prevEnd)} (${dCount}d)`;
                }
            }

            let dataWpp = [];
            let prevWpp = [];
            let discardedProClicks = [];
            let discardedProSummary = null;
            let prevDiscardedProCount = null;
            let daysCount = 30;
            let daysExact = null;

            if (resWpp.ok) {
                const rawWpp = await resWpp.json();
                if (rawWpp && typeof rawWpp === 'object' && !Array.isArray(rawWpp)) {
                    dataWpp = rawWpp.feedbacks || [];
                    prevWpp = rawWpp.prevFeedbacks || [];
                    discardedProClicks = Array.isArray(rawWpp.discardedProClicks) ? rawWpp.discardedProClicks : [];
                    discardedProSummary = rawWpp.discardedProSummary || null;
                    prevDiscardedProCount = typeof rawWpp.prevDiscardedProCount === 'number' ? rawWpp.prevDiscardedProCount : null;
                    daysCount = rawWpp.days || 30;
                    daysExact = rawWpp.daysExact || null;
                } else if (Array.isArray(rawWpp)) {
                    dataWpp = rawWpp;
                }
            }
            const dataRanking = (resRanking && resRanking.ok) ? await resRanking.json() : null;

            exportData = data; // Salva os dados globais para permitir a exportação no CSV

            renderWppFeedbacks(dataWpp, prevWpp, daysCount, daysExact, {
                discardedProClicks,
                discardedProSummary,
                prevDiscardedProCount
            });
            globalRankingData = dataRanking ? (Array.isArray(dataRanking) ? dataRanking : dataRanking.ranking) : null;

            if (globalRankingData) {
                globalRankingData.forEach((item, idx) => {
                    item.originalPos = idx + 1; // Salva a posição oficial do backend
                    const visitasTotais = (item.aparicoesBusca || 0) + (item.visitasDiretas || 0);
                    item.conversaoVal = visitasTotais > 0 ? ((item.cliquesWpp || 0) / visitasTotais) * 100 : 0;
                    item.conversaoFechamentoVal = (item.cliquesWpp || 0) > 0 ? ((item.fechamentos || 0) / item.cliquesWpp) * 100 : 0;
                });
            }

            // Reseta a ordenação e renderiza
            currentRankingSort = { column: 'posicao', direction: 'asc' };
            updateSortIndicators('posicao');
            renderRankingPsi(globalRankingData);

            // --- POPULA KPIs DO RANKING ---
            if (globalRankingData) {
                const totalPsis = globalRankingData.length;
                const totalBusca = globalRankingData.reduce((acc, curr) => acc + (curr.aparicoesBusca || 0), 0);
                const totalDiretas = globalRankingData.reduce((acc, curr) => acc + (curr.visitasDiretas || 0), 0);
                const totalWpp = globalRankingData.reduce((acc, curr) => acc + (curr.cliquesWpp || 0), 0);

                const elTotal = document.getElementById('kpi-ranking-total');
                const elBusca = document.getElementById('kpi-ranking-busca');
                const elDiretas = document.getElementById('kpi-ranking-diretas');
                const elWpp = document.getElementById('kpi-ranking-wpp');

                if (elTotal) elTotal.textContent = totalPsis.toLocaleString();
                if (elBusca) elBusca.textContent = totalBusca.toLocaleString();
                if (elDiretas) elDiretas.textContent = totalDiretas.toLocaleString();
                if (elWpp) elWpp.textContent = totalWpp.toLocaleString();
            }

            // --- FUNÇÃO AUXILIAR PARA RENDERIZAR AS METAS VISUAIS ---
            const getColorForGoal = (currentPct, goalPct) => {
                const isGood = parseFloat(currentPct) >= goalPct;
                return isGood ? '#10b981' : (parseFloat(currentPct) >= (goalPct * 0.6) ? '#f59e0b' : '#ef4444');
            };

            const renderGoalBar = (currentPct, goalPct, label, barColor) => {
                const pctFill = Math.min(100, (parseFloat(currentPct) / goalPct) * 100);
                return `
                    <div style="display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:5px;">
                        <span style="font-weight:600; color:${barColor};">${currentPct}% ${label}</span>
                        <span style="color:#64748b; font-size:0.75rem; font-weight: 600;">Meta: ${goalPct}%</span>
                    </div>
                    <div style="width:100%; background:#e2e8f0; height:6px; border-radius:4px; overflow:hidden;">
                        <div style="width:${pctFill}%; height:100%; background:${barColor}; border-radius:4px; transition:width 0.5s ease-out;"></div>
                    </div>
                `;
            };

            const applyColorToKpi = (kpiId, color) => {
                const el = document.getElementById(kpiId);
                if (el) {
                    el.style.color = color;
                    const card = el.closest('.kpi-card');
                    if (card) card.style.borderTopColor = color;
                }
            };



            // --- 1. POPULA KPIs SUPERIORES ---
            const kpiVisitas = document.getElementById('kpi-visitas');
            if (kpiVisitas) kpiVisitas.innerHTML = `${data.visitas.toLocaleString()}${renderTrend(data.visitas, data.prevVisitas)}`;

            const kpiIniciaram = document.getElementById('kpi-iniciaram');
            if (kpiIniciaram) kpiIniciaram.innerHTML = `${data.iniciaram.toLocaleString()}${renderTrend(data.iniciaram, data.prevIniciaram)}`;

            const kpiCompletaram = document.getElementById('kpi-completaram');
            if (kpiCompletaram) kpiCompletaram.innerHTML = `${data.completaram.toLocaleString()}${renderTrend(data.completaram, data.prevCompletaram)}`;

            const kpiWhatsapp = document.getElementById('kpi-whatsapp');
            if (kpiWhatsapp) kpiWhatsapp.innerHTML = `${data.whatsappUnique.toLocaleString()}${renderTrend(data.whatsappUnique, data.prevWhatsappUnique)}`;

            const kpiWhatsappDistribuidos = document.getElementById('kpi-whatsapp-distribuidos');
            if (kpiWhatsappDistribuidos) kpiWhatsappDistribuidos.textContent = `${data.whatsappClicks.toLocaleString()} leads distribuídos`;

            const kpiDesqualificados = document.getElementById('kpi-desqualificados');
            if (kpiDesqualificados) kpiDesqualificados.innerHTML = `${(data.desqualificados || 0).toLocaleString()}${renderTrend(data.desqualificados, data.prevDesqualificados, true)}`;

            const desc = data.descartadosProfissionais || {};
            const stageDiscarded = (key) => {
                const raw = desc[key] || {};
                const logados = parseInt(raw.logados || 0, 10);
                const naoLogados = parseInt(raw.naoLogados || 0, 10);
                const total = parseInt(raw.total ?? (logados + naoLogados), 10);
                const prevTotal = parseInt(raw.prevTotal || 0, 10);
                return { total, logados, naoLogados, prevTotal };
            };

            const totalDesc = stageDiscarded('totalEventos');
            const kpiPsiQ = document.getElementById('kpi-psicologos-questionarios');
            if (kpiPsiQ) kpiPsiQ.innerHTML = `${totalDesc.total.toLocaleString()}${renderTrend(totalDesc.total, totalDesc.prevTotal, false, { neutral: true })}`;
            const kpiPsiDetalhe = document.getElementById('kpi-psicologos-detalhe');
            if (kpiPsiDetalhe) {
                kpiPsiDetalhe.textContent = `${totalDesc.logados.toLocaleString()} logados | ${totalDesc.naoLogados.toLocaleString()} não logados`;
            }

            const discardedRows = [
                { key: 'visitas', label: '1. Acessaram o Site (Visitas)', valid: parseInt(data.visitas || 0, 10) },
                { key: 'iniciaram', label: '2. Iniciaram Questionário', valid: parseInt(data.iniciaram || 0, 10) },
                { key: 'completaram', label: '3. Chegaram aos Resultados', valid: parseInt(data.completaram || 0, 10) },
                { key: 'profileViews', label: '4. Visualizações de Perfis', valid: parseInt(data.profileViews || 0, 10) },
                { key: 'whatsapp', label: '5. Cliques no WhatsApp', valid: parseInt(data.whatsappClicks || 0, 10) }
            ];

            const badgesEl = document.getElementById('discarded-summary-badges');
            if (badgesEl) {
                badgesEl.innerHTML = `
                    <span style="background: #eef2ff; color: #4338ca; padding: 5px 10px; border-radius: 999px; font-size: 0.78rem; font-weight: 700;">Total: ${totalDesc.total.toLocaleString()}</span>
                    <span style="background: #f0fdf4; color: #166534; padding: 5px 10px; border-radius: 999px; font-size: 0.78rem; font-weight: 600;">Logados: ${totalDesc.logados.toLocaleString()}</span>
                    <span style="background: #fff7ed; color: #c2410c; padding: 5px 10px; border-radius: 999px; font-size: 0.78rem; font-weight: 600;">Não logados: ${totalDesc.naoLogados.toLocaleString()}</span>
                `;
            }

            const breakdownBody = document.getElementById('discarded-breakdown-body');
            if (breakdownBody) {
                breakdownBody.innerHTML = discardedRows.map((row) => {
                    const st = stageDiscarded(row.key);
                    const gross = row.valid + st.total;
                    const pctGross = gross > 0 ? ((st.total / gross) * 100).toFixed(1) : '0.0';
                    return `
                        <tr style="border-bottom: 1px solid #f1f5f9;">
                            <td style="padding: 10px 8px; font-weight: 600; color: #1e293b;">${row.label}</td>
                            <td style="padding: 10px 8px; text-align: right; color: #0f172a;">${row.valid.toLocaleString()}</td>
                            <td style="padding: 10px 8px; text-align: right; font-weight: 700; color: #4338ca;">${st.total.toLocaleString()}</td>
                            <td style="padding: 10px 8px; text-align: right; color: #15803d;">${st.logados.toLocaleString()}</td>
                            <td style="padding: 10px 8px; text-align: right; color: #c2410c;">${st.naoLogados.toLocaleString()}</td>
                            <td style="padding: 10px 8px; text-align: right; font-weight: 600; color: #64748b;">${pctGross}%</td>
                        </tr>
                    `;
                }).join('');
            }

            const taxaInicio = data.visitas > 0 ? ((data.iniciaram / data.visitas) * 100).toFixed(1) : 0;
            const corTaxaInicio = getColorForGoal(taxaInicio, 15);
            const elTaxaInicio = document.getElementById('taxa-inicio');
            if (elTaxaInicio) elTaxaInicio.innerHTML = renderGoalBar(taxaInicio, 15, 'das visitas', corTaxaInicio);
            applyColorToKpi('kpi-iniciaram', corTaxaInicio);

            const taxaCompletaram = data.iniciaram > 0 ? ((data.completaram / data.iniciaram) * 100).toFixed(1) : 0;
            const corTaxaCompletaram = getColorForGoal(taxaCompletaram, 65);
            const elTaxaCompletaram = document.getElementById('taxa-completaram');
            if (elTaxaCompletaram) elTaxaCompletaram.innerHTML = renderGoalBar(taxaCompletaram, 65, 'dos iniciados', corTaxaCompletaram);
            applyColorToKpi('kpi-completaram', corTaxaCompletaram);

            const taxaGlobal = data.visitas > 0 ? ((data.whatsappUnique / data.visitas) * 100).toFixed(2) : 0;
            const corTaxaGlobal = getColorForGoal(taxaGlobal, 3);
            const elTaxaGlobal = document.getElementById('taxa-conclusao-final');
            if (elTaxaGlobal) elTaxaGlobal.innerHTML = renderGoalBar(taxaGlobal, 3, 'do tráfego', corTaxaGlobal);
            applyColorToKpi('kpi-whatsapp', corTaxaGlobal);



            // --- 2. RENDERIZA FUNIL VISUAL END-TO-END ---
            const maxFunnel = data.visitas > 0 ? data.visitas : 1; // Previne divisão por zero
            const funilHtml = [
                { id: 'step-1', discKey: 'visitas', icon: '👁️', bg: '#e0f2fe', color: '#0284c7', label: '1. Acessaram o Site', value: data.visitas, prevValue: data.prevVisitas, parent: data.visitas, desc: 'Visualizações no Período' },
                { id: 'step-2', discKey: 'iniciaram', icon: '🚀', bg: '#f3e8ff', color: '#7e22ce', label: '2. Iniciaram o Questionário', value: data.iniciaram, prevValue: data.prevIniciaram, parent: data.visitas, desc: 'Clicaram em Começar' },
                { id: 'step-3', discKey: 'completaram', icon: '📋', bg: '#fef3c7', color: '#d97706', label: '3. Finalizaram Questionário (Leads)', value: data.completaram, prevValue: data.prevCompletaram, parent: data.iniciaram, desc: 'Chegaram aos Resultados' },
                { id: 'step-4', discKey: 'profileViews', icon: '👤', bg: '#e8f5e9', color: '#166534', label: '4. Visualizações de Perfis', value: data.profileViews, prevValue: data.prevProfileViews, parent: data.completaram, desc: 'Acessos detalhados aos resultados' },
                { id: 'step-5', discKey: 'whatsapp', icon: '💬', bg: '#dcfce7', color: '#15803d', label: '5. Clicaram no WhatsApp (Pacientes)', value: data.whatsappUnique, prevValue: data.prevWhatsappUnique, parent: data.profileViews, desc: `Gerou ${data.whatsappClicks} clicks totais` }
            ].map((step, i, arr) => {
                const stDisc = stageDiscarded(step.discKey);
                const discardedNote = stDisc.total > 0
                    ? ` · <span style="color:#4338ca; font-weight:600;">🛡️ ${stDisc.total.toLocaleString()} descartado(s) (${stDisc.logados.toLocaleString()} log., ${stDisc.naoLogados.toLocaleString()} não log.)</span>`
                    : '';
                const rateToParentRaw = step.parent > 0 ? (step.value / step.parent) : 0;
                const rateToParentPct = (rateToParentRaw * 100).toFixed(1);

                // Limita a largura do background a 100% para evitar quebra de layout quando há mais visualizações do que visitas
                const absoluteFill = Math.min(100, ((step.value / maxFunnel) * 100)).toFixed(1);

                // Trava visualmente a porcentagem em 100% para manter a lógica estrita de funil
                const displayPct = Math.min(100, rateToParentPct).toFixed(1);

                let rateClass = 'rate-good';
                if (displayPct < 40) rateClass = 'rate-bad';
                else if (displayPct < 70) rateClass = 'rate-warn';

                const rateHtml = i === 0 ? '' : `<span class="funnel-rate ${rateClass}">${displayPct}% da etapa anterior</span>`;
                const trendHtml = renderTrend(step.value, step.prevValue);

                return `
                    <div class="funnel-stage">
                        <div class="funnel-bg-fill" style="width: ${absoluteFill}%;"></div>
                        <div class="funnel-stage-info">
                            <div class="funnel-icon" style="background: ${step.bg}; color: ${step.color};">${step.icon}</div>
                            <div>
                                <h4>${step.label}</h4>
                                <p>${step.desc}${discardedNote}</p>
                            </div>
                        </div>
                        <div class="funnel-metrics">
                            <div style="display: flex; align-items: baseline; justify-content: flex-end;">
                                <span class="funnel-count">${step.value.toLocaleString()}</span>
                                ${trendHtml}
                            </div>
                            ${rateHtml}
                        </div>
                    </div>
                `;
            }).join('');

            document.getElementById('funnel-visual-container').innerHTML = funilHtml;

            // --- 3. RANKING DE ABANDONO (DROP-OFFS) ---
            const kpiTxDesistencia = document.getElementById('kpi-tx-desistencia');
            const kpiTxDesistenciaGlobal = document.getElementById('kpi-tx-desistencia-global');

            if (data.iniciaram > 0) {
                const desqualificadosCount = parseInt(data.desqualificados || 0, 10);
                const abandonosCount = Math.max(0, data.iniciaram - data.completaram - desqualificadosCount);
                const taxaDesistenciaPct = ((abandonosCount / data.iniciaram) * 100).toFixed(1);
                const desistenciaColor = taxaDesistenciaPct <= 30 ? '#10b981' : '#dc2626';

                let prevTaxaDesistenciaPct = null;
                if (data.prevIniciaram > 0) {
                    const prevDesqCount = parseInt(data.prevDesqualificados || 0, 10);
                    const prevAbandonosCount = Math.max(0, data.prevIniciaram - data.prevCompletaram - prevDesqCount);
                    prevTaxaDesistenciaPct = ((prevAbandonosCount / data.prevIniciaram) * 100).toFixed(1);
                }

                if (kpiTxDesistencia) {
                    const trendTxDesistencia = prevTaxaDesistenciaPct !== null ? renderTrend(taxaDesistenciaPct, prevTaxaDesistenciaPct, true, { isRate: true }) : '';
                    kpiTxDesistencia.innerHTML = `${taxaDesistenciaPct}%${trendTxDesistencia}`;
                    kpiTxDesistencia.style.color = desistenciaColor;
                }
                if (kpiTxDesistenciaGlobal) {
                    kpiTxDesistenciaGlobal.innerHTML = `${taxaDesistenciaPct}%${prevTaxaDesistenciaPct !== null ? renderTrend(taxaDesistenciaPct, prevTaxaDesistenciaPct, true, { isRate: true }) : ''}`;
                    applyColorToKpi('kpi-tx-desistencia-global', desistenciaColor);
                }
            } else {
                if (kpiTxDesistencia) {
                    kpiTxDesistencia.textContent = '--%';
                    kpiTxDesistencia.style.color = '#64748b';
                }
                if (kpiTxDesistenciaGlobal) {
                    kpiTxDesistenciaGlobal.textContent = '--%';
                    applyColorToKpi('kpi-tx-desistencia-global', '#64748b');
                }
            }

            const containerAbandonos = document.getElementById('lista-abandonos');
            if (containerAbandonos) {
                containerAbandonos.innerHTML = '';
                if (data.abandonos && data.abandonos.length > 0) {
                    const totalPerdasMapeadas = data.abandonos.reduce((acc, a) => acc + parseInt(a.count, 10), 0);
                    const maxAbandono = Math.max(...data.abandonos.map(a => parseInt(a.count, 10)));

                    const prevAbandonosMap = {};
                    if (data.prevAbandonos && Array.isArray(data.prevAbandonos)) {
                        data.prevAbandonos.forEach(p => {
                            prevAbandonosMap[p.step] = parseInt(p.count, 10);
                        });
                    }

                    data.abandonos.forEach(item => {
                        const count = parseInt(item.count, 10);
                        const pctBar = ((count / maxAbandono) * 100).toFixed(0);
                        const pctShare = totalPerdasMapeadas > 0 ? ((count / totalPerdasMapeadas) * 100).toFixed(1) : 0;
                        const stepInfo = getStepInfo(item.step);
                        const prevCount = prevAbandonosMap[item.step] !== undefined ? prevAbandonosMap[item.step] : null;
                        const trendLosses = prevCount !== null ? renderTrend(count, prevCount, true) : '';

                        // Classificação de Benchmark e Severidade
                        let statusBadge = '';
                        let barColor = '#10b981'; // Verde padrão (saudável)

                        if (stepInfo.isLegacy) {
                            statusBadge = `<span style="font-size: 0.72rem; background: #f1f5f9; color: #64748b; border: 1px solid #cbd5e1; padding: 2px 8px; border-radius: 20px; font-weight: 600;">⚪ Etapa Antiga (Resolvido)</span>`;
                            barColor = '#94a3b8';
                        } else if (pctShare >= 20) {
                            statusBadge = `<span style="font-size: 0.72rem; background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; padding: 2px 8px; border-radius: 20px; font-weight: 700;">🔴 Gargalo Alto</span>`;
                            barColor = '#E63946';
                        } else if (pctShare >= 12) {
                            statusBadge = `<span style="font-size: 0.72rem; background: #fef3c7; color: #b45309; border: 1px solid #fde68a; padding: 2px 8px; border-radius: 20px; font-weight: 700;">🟡 Atenção</span>`;
                            barColor = '#f59e0b';
                        } else {
                            statusBadge = `<span style="font-size: 0.72rem; background: #dcfce7; color: #15803d; border: 1px solid #bbf7d0; padding: 2px 8px; border-radius: 20px; font-weight: 600;">🟢 Normal / Esperado</span>`;
                            barColor = '#10b981';
                        }

                        containerAbandonos.innerHTML += `
                            <div style="background: #ffffff; padding: 12px 14px; border: 1px solid #e2e8f0; border-radius: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.03);">
                                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px; gap: 12px;">
                                    <div style="flex: 1; min-width: 0;">
                                        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                                            <span style="font-size: 0.95rem; font-weight: 700; color: #1e293b;">${stepInfo.label}</span>
                                            ${statusBadge}
                                        </div>
                                        <div style="font-size: 0.82rem; color: #64748b; font-style: italic; margin-top: 3px; line-height: 1.35;">
                                            "${stepInfo.question}"
                                        </div>
                                    </div>
                                    <div style="text-align: right; flex-shrink: 0;">
                                        <div style="display: flex; align-items: baseline; justify-content: flex-end;">
                                            <span style="color: #1e293b; font-weight: 700; font-size: 0.95rem;">${count} perdas</span>
                                            ${trendLosses}
                                            <span style="font-size: 0.8rem; font-weight: 500; color: #64748b; margin-left: 5px;">(${pctShare}%)</span>
                                        </div>
                                    </div>
                                </div>
                                <div style="width: 100%; background-color: #f1f5f9; border-radius: 10px; height: 8px; overflow: hidden; margin-top: 8px;">
                                    <div style="width: ${pctBar}%; background-color: ${barColor}; height: 100%; border-radius: 10px; transition: width 0.4s ease;"></div>
                                </div>
                            </div>
                        `;
                    });
                } else {
                    containerAbandonos.innerHTML = '<p style="color: #888; text-align: center; padding: 20px; font-style: italic;">Dados insuficientes para traçar abandonos.</p>';
                }
            }

            // --- 4. ORIGENS DE TRÁFEGO (CANAIS) ---
            const containerOrigens = document.getElementById('traffic-channels');
            if (containerOrigens) {
                // Agrupa as origens inteligentemente
                let canais = { 'Google Ads': 0, 'Meta/Insta Ads': 0, 'Orgânico/Direto': 0, 'Outros': 0 };
                let prevCanais = { 'Google Ads': 0, 'Meta/Insta Ads': 0, 'Orgânico/Direto': 0, 'Outros': 0 };
                let totalOrigens = 0;

                if (data.origens && data.origens.length > 0) {
                    data.origens.forEach(o => {
                        const src = (o.source || '').toLowerCase();
                        const count = parseInt(o.count, 10);
                        totalOrigens += count;

                        // Mapeamento Estrito para evitar falsos positivos de palavras nas UTMs
                        if (src === 'google' || src === 'google_ads' || src === 'gads' || src === 'google ads') {
                            canais['Google Ads'] += count;
                        } else if (src === 'fb' || src === 'facebook' || src === 'ig' || src === 'instagram' || src === 'meta' || src === 'fb_ads' || src === 'meta_ads') {
                            canais['Meta/Insta Ads'] += count;
                        } else if (src === 'direto' || src === 'organico' || src === 'organic' || src === '') {
                            canais['Orgânico/Direto'] += count;
                        } else {
                            canais['Outros'] += count;
                        }
                    });
                }

                if (data.prevOrigens && data.prevOrigens.length > 0) {
                    data.prevOrigens.forEach(o => {
                        const src = (o.source || '').toLowerCase();
                        const count = parseInt(o.count, 10);
                        if (src === 'google' || src === 'google_ads' || src === 'gads' || src === 'google ads') {
                            prevCanais['Google Ads'] += count;
                        } else if (src === 'fb' || src === 'facebook' || src === 'ig' || src === 'instagram' || src === 'meta' || src === 'fb_ads' || src === 'meta_ads') {
                            prevCanais['Meta/Insta Ads'] += count;
                        } else if (src === 'direto' || src === 'organico' || src === 'organic' || src === '') {
                            prevCanais['Orgânico/Direto'] += count;
                        } else {
                            prevCanais['Outros'] += count;
                        }
                    });
                }

                if (totalOrigens > 0 || (data.prevOrigens && data.prevOrigens.length > 0)) {
                    containerOrigens.innerHTML = Object.entries(canais).sort((a, b) => b[1] - a[1]).map(([nome, count]) => {
                        if (count === 0 && (!prevCanais[nome] || prevCanais[nome] === 0)) return '';
                        const pct = totalOrigens > 0 ? ((count / totalOrigens) * 100).toFixed(1) : 0;
                        const prevCount = prevCanais[nome] !== undefined ? prevCanais[nome] : null;
                        const trendChannel = prevCount !== null ? renderTrend(count, prevCount) : '';

                        return `
                        <div style="display: flex; align-items: center; justify-content: space-between; padding: 12px; background: #f8f9fa; border-radius: 8px; border: 1px solid #eee;">
                            <span style="font-weight: 600; color: #333;">${nome}</span>
                            <div style="text-align: right; display: flex; align-items: baseline; justify-content: flex-end;">
                                <span style="font-size: 1.1rem; font-weight: bold; color: var(--verde-escuro);">${count}</span>
                                ${trendChannel}
                                <span style="font-size: 0.8rem; color: #888; margin-left: 6px;">(${pct}%)</span>
                            </div>
                        </div>`;
                    }).join('');
                } else {
                    containerOrigens.innerHTML = '<p style="color: #888; text-align: center; padding: 20px; font-style: italic;">Sem rastreamento UTM mapeado.</p>';
                }
            }

            // --- 5. INTELIGÊNCIA ARTIFICIAL (INSIGHTS AUTOMÁTICOS) ---
            const insightsList = document.getElementById('ai-insights-list');
            if (insightsList) {
                let insightsHtml = '';

                // Top Funnel Insight (Tráfego -> Início)
                const tInicio = data.visitas > 0 ? (data.iniciaram / data.visitas) : 0;
                if (tInicio < 0.15) {
                    insightsHtml += `<div class="insight-item"><div class="insight-icon">⚠️</div><div class="insight-text"><h5>Baixa adesão na Landing Page (${(tInicio * 100).toFixed(1)}%)</h5><p>Sua meta é 15% a 20%. O volume que inicia o questionário está baixo. Continue testando quebras de objeção financeira e chamadas para ação (CTAs) mais evidentes na primeira dobra do site.</p></div></div>`;
                } else {
                    insightsHtml += `<div class="insight-item"><div class="insight-icon">🔥</div><div class="insight-text"><h5>Landing Page Saudável (${(tInicio * 100).toFixed(1)}%)</h5><p>O engajamento inicial atingiu ou superou a meta de 15%. As quebras de objeção estão funcionando!</p></div></div>`;
                }

                // Mid Funnel Insight (Início -> Fim Questionário)
                const tFim = data.iniciaram > 0 ? (data.completaram / data.iniciaram) : 0;
                if (tFim < 0.65) {
                    const worstStepInfo = (data.abandonos && data.abandonos[0]) ? getStepInfo(data.abandonos[0].step) : null;
                    const worstStep = worstStepInfo ? `${worstStepInfo.label} ("${worstStepInfo.question}")` : 'no meio do formulário';
                    insightsHtml += `<div class="insight-item"><div class="insight-icon">📉</div><div class="insight-text"><h5>Atrito no Questionário (${(tFim * 100).toFixed(1)}%)</h5><p>Sua meta é manter acima de 65%. Muitas pessoas abandonam em: <strong>${worstStep}</strong>. Avalie se as perguntas estão muito complexas ou se exigem muito esforço.</p></div></div>`;
                }

                // Bottom Funnel Insight (Fim Questionário -> Clique WhatsApp)
                const tWhats = data.completaram > 0 ? (data.whatsappUnique / data.completaram) : 0;
                if (tWhats < 0.35) {
                    insightsHtml += `<div class="insight-item"><div class="insight-icon">👀</div><div class="insight-text"><h5>Falta de Conexão Final (${(tWhats * 100).toFixed(1)}% dos resultados)</h5><p>Sua meta é 35% a 40%. Os pacientes vêm os matches, mas não clicam. Soluções possíveis: forçar os psicólogos a melhorarem fotos/bios, ou refinar a IA para explicar melhor o porquê daquele match.</p></div></div>`;
                } else if (tWhats >= 0.35) {
                    insightsHtml += `<div class="insight-item"><div class="insight-icon">💸</div><div class="insight-text"><h5>Excelente Conversão Final! (${(tWhats * 100).toFixed(1)}% dos resultados)</h5><p>Você atingiu a meta de conversão final! O algoritmo de recomendação está fazendo um match perfeito com o público.</p></div></div>`;
                }

                insightsList.innerHTML = insightsHtml || '<p>Sem insights críticos no momento. Tudo operando dentro do esperado.</p>';
            }

            if (loadingEl) loadingEl.style.display = 'none';
            if (contentEl) contentEl.style.display = 'block';

        } catch (e) {
            console.error(e);
            if (loadingEl) loadingEl.innerHTML = `<p style="color: #E63946;">Falha ao carregar os dados. Tente novamente.</p>`;
        } finally {
            if (btnAtualizar) {
                btnAtualizar.disabled = false;
                btnAtualizar.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.59-10.09l5.67-5.67"/></svg> Atualizar`;
            }
        }
    }

    function downloadCSV(filename, content) {
        const blob = new Blob(["\uFEFF" + content], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", filename);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    // --- 6. EXPORTAÇÃO CSV DINÂMICA (POR ABA) ---
    function exportarCSV() {
        const activeTabBtn = document.querySelector('.content-tab-btn.active');
        const tabTarget = activeTabBtn ? activeTabBtn.getAttribute('data-target') : 'tab-funil';

        const formatToBR = (dateStr) => {
            if (!dateStr) return 'N/A';
            const [y, m, d] = dateStr.split('-');
            return `${d}/${m}/${y}`;
        };
        const safeStr = (str) => (str || '').toString().replace(/;/g, ' - ');

        const dataInicial = formatToBR(startInput ? startInput.value : '');
        const dataFinal = formatToBR(endInput ? endInput.value : '');
        const periodStr = `${dataInicial} a ${dataFinal}`;

        if (tabTarget === 'tab-funil') {
            if (!exportData) return alert("Nenhum dado para exportar. Atualize a página.");

            const taxaConversao = exportData.visitas > 0 ? ((exportData.whatsappUnique / exportData.visitas) * 100).toFixed(2) : 0;

            let csvContent = `RELATÓRIO DE BUSINESS INTELLIGENCE E FUNIL DE PACIENTES\n`;
            csvContent += `Período: ${periodStr}\n\n`;
            csvContent += `--- FUNIL DE CONVERSÃO ---\n`;
            csvContent += `Etapa;Quantidade\n`;
            csvContent += `1. Visitantes Totais (Site);${exportData.visitas}\n`;
            csvContent += `2. Iniciaram Questionário;${exportData.iniciaram}\n`;
            csvContent += `3. Completaram Questionário;${exportData.completaram}\n`;
            csvContent += `4. Acessaram Perfis Detalhados;${exportData.profileViews}\n`;
            csvContent += `5. Pacientes Convertidos (Únicos);${exportData.whatsappUnique}\n`;
            csvContent += `5.1 Leads Distribuídos (Total Cliques);${exportData.whatsappClicks}\n`;
            csvContent += `Taxa de Conversão Final;${taxaConversao}%\n\n`;

            csvContent += `--- RETENÇÃO E PERDAS ---\n`;
            csvContent += `Categoria;Quantidade\n`;
            csvContent += `Desqualificados (Menor de Idade / Regras de Negócio);${exportData.desqualificados || 0}\n`;
            csvContent += `Questionários Concluídos por Psicólogos (Excluídos do Funil de Pacientes);${exportData.psicologosCompletaram || 0}\n`;
            csvContent += `Questionários Iniciados por Psicólogos (Excluídos do Funil de Pacientes);${exportData.psicologosIniciaram || 0}\n`;
            const descCsv = exportData.descartadosProfissionais || {};
            if (descCsv.totalEventos) {
                csvContent += `Total Eventos Descartados (Pros);${descCsv.totalEventos.total || 0} (Logados: ${descCsv.totalEventos.logados || 0} | Não Logados: ${descCsv.totalEventos.naoLogados || 0})\n`;
            }

            if (exportData.abandonos && exportData.abandonos.length > 0) {
                exportData.abandonos.forEach(a => {
                    const stepName = getStepInfo(a.step).label;
                    csvContent += `Abandono - ${stepName};${a.count}\n`;
                });
            } else {
                csvContent += `Abandonos no Questionário;0\n`;
            }
            csvContent += `\n`;

            csvContent += `--- ORIGENS DE TRÁFEGO (UTMs) ---\n`;
            csvContent += `Origem / Campanha;Acessos\n`;
            if (exportData.origens && exportData.origens.length > 0) {
                exportData.origens.forEach(o => csvContent += `${safeStr(o.source) || 'Direto/Orgânico'};${o.count}\n`);
            } else {
                csvContent += `Sem dados de UTM mapeados;0\n`;
            }
            csvContent += `\n`;

            if (exportData.inteligencia) {
                csvContent += `--- INTELIGÊNCIA DE DEMANDA (PACIENTES QUE CONCLUÍRAM) ---\n`;
                csvContent += `Top Temas Buscados;Quantidade\n`;
                (exportData.inteligencia.topTemas || []).forEach(t => csvContent += `${safeStr(t.value)};${t.count}\n`);
                csvContent += `\nFaixa de Valor Desejada;Quantidade\n`;
                (exportData.inteligencia.faixaValor || []).forEach(f => csvContent += `${safeStr(f.value)};${f.count}\n`);
                csvContent += `\nModalidade Preferida;Quantidade\n`;
                (exportData.inteligencia.modalidades || []).forEach(m => csvContent += `${safeStr(m.value)};${m.count}\n`);
            }

            downloadCSV(`yelo_funil_export_${new Date().toISOString().split('T')[0]}.csv`, csvContent);

        } else if (tabTarget === 'tab-conversoes') {
            const wppData = window.wppDataState ? window.wppDataState.allFeedbacks : [];
            if (!wppData || wppData.length === 0) return alert("Nenhum dado de conversão para exportar.");

            let csvContent = `RELATÓRIO DE CONVERSÕES (PLG)\nPeríodo: ${periodStr}\n\n`;
            csvContent += `Data;Tipo;Psicólogo;Paciente (Visitante / Autor);Origem (UTM);Recebeu Contato?;Fechou Negócio?;Status\n`;

            wppData.forEach(l => {
                const dataFormatada = new Date(l.createdAt).toLocaleDateString('pt-BR');
                const pName = safeStr(l.guestName);
                const psiName = l.psychologist ? safeStr(l.psychologist.nome) : 'N/A';
                const origemUTM = safeStr(l.utmSource) || 'N/A';

                if (l.isDiscardedProClick) {
                    const tipoActor = String(l.actorType || '').startsWith('admin') ? 'Admin (Teste Descartado)' : 'Psicólogo (Teste Descartado)';
                    csvContent += `${dataFormatada};${tipoActor};${psiName};${pName};${origemUTM};Descartado;-;Descartado (Sem feedback)\n`;
                    return;
                }

                const recContato = l.contactReceived === true ? 'Sim' : (l.contactReceived === false ? 'Não' : 'Pendente');
                const status = l.feedbackGiven ? 'Respondido' : (l.adminWppReminderSentAt ? 'Cobrado' : 'Pendente');

                // Mapeia fechou granularmente
                let fechou = 'Pendente';
                if (l.dealClosed === 'colleague_inquiry') fechou = 'Outro Psicólogo (Dúvida sobre a Yelo)';
                else if (l.dealClosed === 'yes' || l.dealClosed === 'started') fechou = 'Sim';
                else if (l.dealClosed === 'no' || l.dealClosed === 'not_started' || l.dealClosed === 'ghosted' || (l.dealClosed && l.dealClosed.startsWith('not_started_'))) {
                    if (l.dealClosed === 'not_started_price') fechou = 'Não (Motivo: Valor)';
                    else if (l.dealClosed === 'not_started_schedule') fechou = 'Não (Motivo: Horário)';
                    else if (l.dealClosed === 'not_started_other') fechou = 'Não (Motivo: Outro)';
                    else if (l.dealClosed === 'ghosted') fechou = 'Não (Parou de responder)';
                    else fechou = 'Não';
                }
                else if (l.dealClosed === 'talking') fechou = 'Em Negociação';
                else if (l.dealClosed) fechou = 'Sem Contato';

                csvContent += `${dataFormatada};Paciente;${psiName};${pName};${origemUTM};${recContato};${fechou};${status}\n`;
            });
            downloadCSV(`yelo_conversoes_${new Date().toISOString().split('T')[0]}.csv`, csvContent);

        } else if (tabTarget === 'tab-ranking') {
            if (!globalRankingData || globalRankingData.length === 0) return alert("Nenhum dado de ranking para exportar.");

            let csvContent = `RANKING DE PSICÓLOGOS\nPeríodo: ${periodStr}\n\n`;
            csvContent += `Posição;Nome;Acesso Direto;Busca (Filtros);Visitantes Totais;Cliques no WhatsApp;Taxa de Conversão\n`;

            globalRankingData.forEach((item, idx) => {
                const pos = idx + 1;
                const visitasTotais = (item.aparicoesBusca || 0) + (item.visitasDiretas || 0);
                const conver = item.conversaoVal ? item.conversaoVal.toFixed(2) : '0.00';
                csvContent += `${pos};${safeStr(item.nome)};${item.visitasDiretas || 0};${item.aparicoesBusca || 0};${visitasTotais};${item.cliquesWpp || 0};${conver}%\n`;
            });
            downloadCSV(`yelo_ranking_${new Date().toISOString().split('T')[0]}.csv`, csvContent);


        } else if (tabTarget === 'tab-auditoria') {
            if (!window.auditoriaData || window.auditoriaData.length === 0) return alert("Nenhum dado de auditoria. Faça a busca primeiro.");
            let csvContent = `AUDITORIA DE LEADS (PERÍODO)\nPeríodo: ${periodStr}\n\n`;
            csvContent += `Psicólogo;Status da Assinatura;Total de Leads Recebidos\n`;
            window.auditoriaData.forEach(l => {
                const status = l.status === 'active' ? 'Ativo' : (l.status === 'pending' ? 'Pendente' : 'Inativo');
                csvContent += `${safeStr(l.nome)};${status};${l.leads_recentes}\n`;
            });
            downloadCSV(`yelo_auditoria_${new Date().toISOString().split('T')[0]}.csv`, csvContent);
        }
    }

    // --- FUNÇÕES DE RENDERIZAÇÃO SECUNDÁRIAS ---

    // Estado Global de Paginação WPP
    window.wppDataState = {
        allFeedbacks: [],
        filteredFeedbacks: [],
        currentPage: 1,
        itemsPerPage: 15,
        currentFilter: 'todos',
        sortColumn: 'data',
        sortDirection: 'desc'
    };

    window.applyWppFilter = function () {
        const select = document.getElementById('filter-wpp-status');
        const searchInput = document.getElementById('search-wpp-name');
        if (!select) return;
        window.wppDataState.currentFilter = select.value;
        const searchTerm = searchInput ? searchInput.value.trim().toLowerCase() : '';
        window.wppDataState.currentPage = 1;

        const filterVal = window.wppDataState.currentFilter;
        window.wppDataState.filteredFeedbacks = window.wppDataState.allFeedbacks.filter(f => {
            if (searchTerm) {
                const psiName = f.psychologist && f.psychologist.nome ? f.psychologist.nome.toLowerCase() : '';
                const patientName = f.guestName ? f.guestName.toLowerCase() : '';
                const actorPsi = f.actorPsiNome ? f.actorPsiNome.toLowerCase() : '';
                if (!psiName.includes(searchTerm) && !patientName.includes(searchTerm) && !actorPsi.includes(searchTerm)) {
                    return false;
                }
            }
            if (filterVal === 'todos') return true;
            if (filterVal === 'somente_pacientes') return !f.isDiscardedProClick;
            if (filterVal === 'cliques_psis') return Boolean(f.isDiscardedProClick);

            // Cliques de teste de psicólogos nunca entram em filtros de feedback/cobrança
            if (f.isDiscardedProClick) return false;

            if (filterVal === 'cobrar_agora') {
                if (f.feedbackGiven) return false;
                const ageHours = (Date.now() - new Date(f.createdAt).getTime()) / (1000 * 60 * 60);
                if (ageHours <= 24 || !f.psychologist || !f.psychologist.telefone) return false;
                const sentAtMs = f.adminWppReminderSentAt ? new Date(f.adminWppReminderSentAt).getTime() : 0;
                return sentAtMs === 0 || ((Date.now() - sentAtMs) / (1000 * 60 * 60)) >= 48;
            }
            if (filterVal === 'pendente') return !f.feedbackGiven;
            if (filterVal === 'respondido') return f.feedbackGiven;
            if (filterVal === 'fechou') return f.feedbackGiven && (f.dealClosed === 'yes' || f.dealClosed === 'started');
            if (filterVal === 'nao_recebeu') return f.feedbackGiven && !f.contactReceived;
            return true;
        });
        applyWppSort();
    };

    window.sortWppData = function (column) {
        if (window.wppDataState.sortColumn === column) {
            window.wppDataState.sortDirection = window.wppDataState.sortDirection === 'asc' ? 'desc' : 'asc';
        } else {
            window.wppDataState.sortColumn = column;
            window.wppDataState.sortDirection = 'asc';
        }

        ['data', 'origem', 'psi', 'paciente', 'recebeu', 'fechou', 'status'].forEach(col => {
            const icon = document.getElementById(`sort-wpp-${col}`);
            if (icon) {
                if (col === column) {
                    icon.textContent = window.wppDataState.sortDirection === 'asc' ? '↑' : '↓';
                    icon.style.opacity = '1';
                } else {
                    icon.textContent = '↕';
                    icon.style.opacity = '0.5';
                }
            }
        });

        applyWppSort();
    };

    function applyWppSort() {
        if (!window.wppDataState.filteredFeedbacks) return;
        const col = window.wppDataState.sortColumn;
        const dir = window.wppDataState.sortDirection === 'asc' ? 1 : -1;

        window.wppDataState.filteredFeedbacks.sort((a, b) => {
            let valA, valB;

            if (col === 'data') {
                valA = new Date(a.createdAt).getTime();
                valB = new Date(b.createdAt).getTime();
            } else if (col === 'origem') {
                valA = (a.utmSource || '').toLowerCase();
                valB = (b.utmSource || '').toLowerCase();
            } else if (col === 'psi') {
                valA = a.psychologist && a.psychologist.nome ? a.psychologist.nome.toLowerCase() : '';
                valB = b.psychologist && b.psychologist.nome ? b.psychologist.nome.toLowerCase() : '';
            } else if (col === 'paciente') {
                valA = (a.guestName || '').toLowerCase();
                valB = (b.guestName || '').toLowerCase();
            } else if (col === 'recebeu') {
                valA = a.contactReceived === true ? 1 : (a.contactReceived === false ? -1 : 0);
                valB = b.contactReceived === true ? 1 : (b.contactReceived === false ? -1 : 0);
            } else if (col === 'fechou') {
                valA = (a.dealClosed === 'yes' || a.dealClosed === 'started') ? 1 : ((a.dealClosed === 'no' || a.dealClosed === 'not_started' || a.dealClosed === 'ghosted' || (a.dealClosed && a.dealClosed.startsWith('not_started_'))) ? -1 : 0);
                valB = (b.dealClosed === 'yes' || b.dealClosed === 'started') ? 1 : ((b.dealClosed === 'no' || b.dealClosed === 'not_started' || b.dealClosed === 'ghosted' || (b.dealClosed && b.dealClosed.startsWith('not_started_'))) ? -1 : 0);
            } else if (col === 'status') {
                valA = a.feedbackGiven ? 1 : -1;
                valB = b.feedbackGiven ? 1 : -1;
            }

            if (valA < valB) return -1 * dir;
            if (valA > valB) return 1 * dir;
            return 0;
        });

        renderWppTableOnly();
    }

    window.prevWppPage = function () {
        if (window.wppDataState.currentPage > 1) {
            window.wppDataState.currentPage--;
            renderWppTableOnly();
        }
    };

    window.nextWppPage = function () {
        const totalPages = Math.ceil(window.wppDataState.filteredFeedbacks.length / window.wppDataState.itemsPerPage);
        if (window.wppDataState.currentPage < totalPages) {
            window.wppDataState.currentPage++;
            renderWppTableOnly();
        }
    };

    window.markWppAsSent = async function (psiId, wppLink) {
        // Abre o wpp imediatamente para não ser bloqueado pelo popup blocker
        window.open(wppLink, '_blank');

        try {
            const token = localStorage.getItem('Yelo_admin_token') || localStorage.getItem('Yelo_token');
            const response = await fetch(`/api/admin/whatsapp-feedbacks/remind/${psiId}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            });
            if (response.ok) {
                // Ao dar certo, recarrega a tabela de conversões para pegar os novos dados do banco
                const btnLoad = document.querySelector(`button[onclick="loadWppFeedbacks()"]`);
                if (btnLoad) {
                    btnLoad.click();
                } else if (typeof loadWppFeedbacks === 'function') {
                    loadWppFeedbacks();
                }
            } else {
                console.error('Falha ao registrar cobrança no servidor.');
            }
        } catch (e) {
            console.error('Erro ao marcar reminder:', e);
        }
    };

    function renderWppTableOnly() {
        const tbody = document.getElementById('whatsapp-feedback-tbody');
        const paginationControls = document.getElementById('wpp-pagination-controls');
        const paginationInfo = document.getElementById('wpp-pagination-info');
        const btnPrev = document.getElementById('btn-wpp-prev');
        const btnNext = document.getElementById('btn-wpp-next');

        if (!tbody) return;

        const filtered = window.wppDataState.filteredFeedbacks;

        if (filtered.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 40px; color: #666;">Nenhum contato encontrado para este filtro.</td></tr>';
            if (paginationControls) paginationControls.style.display = 'none';
            return;
        }

        const totalPages = Math.ceil(filtered.length / window.wppDataState.itemsPerPage);
        if (window.wppDataState.currentPage > totalPages) window.wppDataState.currentPage = totalPages;

        const startIdx = (window.wppDataState.currentPage - 1) * window.wppDataState.itemsPerPage;
        const endIdx = startIdx + window.wppDataState.itemsPerPage;
        const pageItems = filtered.slice(startIdx, endIdx);

        if (paginationControls) {
            paginationControls.style.display = 'flex';
            paginationInfo.innerText = `Mostrando ${startIdx + 1}-${Math.min(endIdx, filtered.length)} de ${filtered.length}`;
            btnPrev.disabled = window.wppDataState.currentPage === 1;
            btnNext.disabled = window.wppDataState.currentPage === totalPages;
        }

        tbody.innerHTML = pageItems.map(f => {
            const dataClique = new Date(f.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
            let contato = '<span class="status status-pendente" style="background: #f8fafc; color: #64748b; border: 1px solid #e2e8f0; font-size: 0.75rem;">⏳ Aguardando psi</span>';
            let fechou = '<span style="color: #94a3b8; font-weight: 500;">-</span>';
            let status = '<span class="status status-pendente" style="background: #f8fafc; color: #64748b; border: 1px solid #dee2e6; font-size: 0.75rem;">Pendente</span>';

            const safePsiId = f.psychologistId || (f.psychologist ? f.psychologist.id : '');
            const psiNome = f.psychologist ? f.psychologist.nome : 'Psi Removido';
            const psiInitial = psiNome.charAt(0).toUpperCase();
            const psiEmail = f.psychologist ? (f.psychologist.email || '') : '';
            const psiFoto = f.psychologist ? f.psychologist.fotoUrl : null;
            const safePsiTitle = psiNome.replace(/"/g, '&quot;');

            if (f.isDiscardedProClick) {
                contato = '<span class="status" style="background: #e0e7ff; color: #4338ca; border: 1px solid #c7d2fe; font-size: 0.75rem;">🧪 Teste (Descartado)</span>';
                fechou = '<span style="color: #6366f1; font-size: 0.78rem; font-weight: 500;">Não contabilizado</span>';
                status = '<span class="status" title="Clique de psicólogo/equipe descartado: não gera feedback pendente e não conta no total de cliques do psicólogo." style="background: #eef2ff; color: #4338ca; border: 1px solid #c7d2fe; font-size: 0.75rem;">🛡️ Descartado (Sem feedback)</span>';
            } else {
                if (!f.feedbackGiven && f.adminWppReminderSentAt) {
                    const sentDate = new Date(f.adminWppReminderSentAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
                    status = `<span class="status status-pendente" title="Follow-up enviado pelo CRM" style="background: #fef08a; color: #854d0e; border: 1px solid #fde047; font-size: 0.75rem;">Cobrado (${sentDate})</span>`;
                }

                if (f.feedbackGiven) {
                    status = '<span class="status status-ativo" style="background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; font-size: 0.75rem;">Respondido</span>';
                    if (f.dealClosed === 'colleague_inquiry') {
                        contato = '<span class="status status-neutro" style="background: #eef2ff; color: #4338ca; border: 1px solid #c7d2fe; font-size: 0.75rem;">🩺 Outro Psi</span>';
                        fechou = '<span class="status status-neutro" style="background: #eef2ff; color: #4338ca; border: 1px solid #c7d2fe; font-size: 0.75rem;">Dúvida sobre a Yelo</span>';
                    } else if (f.contactReceived) {
                        contato = '<span class="status status-ativo" style="background: #dcfce7; color: #15803d; border: 1px solid #bbf7d0; font-size: 0.75rem;">✅ Sim</span>';
                        if (f.dealClosed === 'yes' || f.dealClosed === 'started') fechou = '<span class="status status-ativo" style="background: #dcfce7; color: #15803d; border: 1px solid #bbf7d0; font-size: 0.75rem;">✅ Iniciou</span>';
                        else if (f.dealClosed === 'talking') fechou = '<span class="status status-pendente" style="background: #fef3c7; color: #b45309; border: 1px solid #fde68a; font-size: 0.75rem;">🤝 Em negociação</span>';
                        else if (f.dealClosed === 'ghosted') fechou = '<span class="status status-neutro" style="background: #f1f5f9; color: #475569; border: 1px solid #e2e8f0; font-size: 0.75rem;">👻 Parou de responder</span>';
                        else if (f.dealClosed === 'no' || f.dealClosed === 'not_started' || (f.dealClosed && f.dealClosed.startsWith('not_started_'))) {
                            let subTitle = '';
                            if (f.dealClosed === 'not_started_price') subTitle = '<div style="font-size: 0.72rem; color: #64748b; margin-top: 2px;">Motivo: Valor / Preço</div>';
                            else if (f.dealClosed === 'not_started_schedule') subTitle = '<div style="font-size: 0.72rem; color: #64748b; margin-top: 2px;">Motivo: Horário / Agenda</div>';
                            else if (f.dealClosed === 'not_started_other') subTitle = '<div style="font-size: 0.72rem; color: #64748b; margin-top: 2px;">Motivo: Outro</div>';
                            fechou = `<span class="status status-inativo" style="background: #fee2e2; color: #b91c1c; border: 1px solid #fecaca; font-size: 0.75rem;">❌ Não iniciou</span>${subTitle}`;
                        }
                        else if (f.dealClosed === 'no_contact' || f.dealClosed === 'wpp_issue' || f.dealClosed === 'unknown') fechou = '<span class="status status-neutro" style="background: #f1f5f9; color: #64748b; border: 1px solid #e2e8f0; font-size: 0.75rem;">🤷‍♂️ Desconhecido</span>';
                        else fechou = '<span class="status status-inativo" style="background: #fee2e2; color: #b91c1c; border: 1px solid #fecaca; font-size: 0.75rem;">❌ Não</span>';
                    } else {
                        contato = '<span class="status status-inativo" style="background: #fee2e2; color: #b91c1c; border: 1px solid #fecaca; font-size: 0.75rem;">❌ Não chegou</span>';
                        fechou = '<span style="color: #94a3b8;">-</span>';
                    }
                    status = `<div class="wpp-status-actions-cell">${status}</div>`;
                } else {
                    // Lógica dos botões: Responder Manualmente e Cobrança via WhatsApp
                    const baseUrl = window.location.origin.includes('localhost') ? 'http://localhost:3000' : 'https://www.yelopsi.com.br';
                    const linkFeedback = f.feedbackToken ? `${baseUrl}/magic-feedback?token=${f.feedbackToken}` : `${baseUrl}/psi/dashboard`;

                    const btnManual = `<a href="${linkFeedback}" target="_blank" class="btn-icon-action btn-icon-blue" title="Responder Manualmente pelo Profissional">
                        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                    </a>`;

                    // 1. Não mostrar Wpp se tiver menos de 48h
                    const createdAtMs = new Date(f.createdAt).getTime();
                    const nowMs = Date.now();
                    const ageHours = (nowMs - createdAtMs) / (1000 * 60 * 60);

                    if (ageHours > 48 && f.psychologist && f.psychologist.telefone) {
                        const sentAtMs = f.adminWppReminderSentAt ? new Date(f.adminWppReminderSentAt).getTime() : 0;
                        const count = f.adminWppReminderCount || 0;

                        if (count >= 2) {
                            // BLOQUEADO - Já foram enviados os 2 lembretes máximos
                            const btnWpp = `<span class="btn-icon-action btn-icon-disabled" title="Lembretes esgotados (máximo de 2)">
                                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>
                            </span>`;
                            status = `<div class="wpp-status-actions-cell">${status}${btnManual}${btnWpp}</div>`;
                        } else {
                            const hoursSinceLastReminder = sentAtMs ? (nowMs - sentAtMs) / (1000 * 60 * 60) : 9999;

                            if (hoursSinceLastReminder < 48) {
                                // BLOQUEADO - Já cobrado recentemente (menos de 48h)
                                const btnWpp = `<span class="btn-icon-action btn-icon-disabled" title="Cobrança já enviada nas últimas 48h">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                </span>`;
                                status = `<div class="wpp-status-actions-cell">${status}${btnManual}${btnWpp}</div>`;
                            } else {
                                // LIBERADO - Pode cobrar
                                const phoneRaw = f.psychologist.telefone.replace(/\D/g, '');
                                const phone = phoneRaw.startsWith('55') ? phoneRaw : (phoneRaw.length >= 10 ? `55${phoneRaw}` : phoneRaw);
                                const psiNameFirst = (f.psychologist.nome || 'Psi').split(' ')[0];
                                const patientText = f.guestName ? `o(a) paciente ${f.guestName}` : 'um paciente';

                                let msgWpp = '';
                                if (count === 0) {
                                    msgWpp = `Olá, ${psiNameFirst}! Tudo bem?\n\n${patientText} entrou em contato com você pela Yelo. Você pode acessar o link abaixo e informar:\n\n• A mensagem chegou?\n• O paciente iniciou a terapia?\n\nLeva menos de 1 minuto e essa informação é essencial para avaliarmos a qualidade dos encaminhamentos.\n\n*Responder agora:*\n👉 ${linkFeedback}\n\nObrigado! 🌿`;
                                } else {
                                    msgWpp = `Olá, ${psiNameFirst}! Tudo bem? 😊\n\nPassando para lembrar sobre ${patientText}.\n\nAinda estamos aguardando seu retorno para saber o que aconteceu com esse encaminhamento. Basta informar se a mensagem chegou e se o atendimento foi iniciado.\n\nEsse retorno leva menos de 1 minuto e nos ajuda a melhorar os próximos encaminhamentos para você e para toda a comunidade da Yelo.\n\n*Responder agora:*\n👉 ${linkFeedback}\n\nObrigado! 🌿`;
                                }

                                const wppLink = `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msgWpp)}`;

                                const btnWpp = `<a href="javascript:void(0)" onclick="window.markWppAsSent('${safePsiId}', '${wppLink}')" class="btn-icon-action btn-icon-green" title="Cobrar resposta via WhatsApp">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                </a>`;
                                status = `<div class="wpp-status-actions-cell">${status}${btnManual}${btnWpp}</div>`;
                            }
                        }
                    } else {
                        // Se não tiver 48h ainda ou não tiver whatsapp, apenas exibe o btnManual
                        status = `<div class="wpp-status-actions-cell">${status}${btnManual}</div>`;
                    }
                }
            }

            // Formatação de Origem (UTM)
            let utmBadge = `<span style="color: #94a3b8; font-size: 0.8rem;">Orgânico/Direto</span>`;
            if (f.utmSource) {
                const src = f.utmSource.toLowerCase();
                let badgeColor = '#64748b'; let bgBadge = '#f1f5f9';
                if (src.includes('wpp') || src.includes('whatsapp')) { badgeColor = '#10b981'; bgBadge = '#d1fae5'; }
                else if (src.includes('meta') || src.includes('facebook') || src.includes('cpc')) { badgeColor = '#2563eb'; bgBadge = '#dbeafe'; }
                else if (src.includes('instagram')) { badgeColor = '#db2777'; bgBadge = '#fce7f3'; }
                else if (src.includes('google')) { badgeColor = '#d97706'; bgBadge = '#fef3c7'; }
                else if (src.includes('organico') || src.includes('organic')) { badgeColor = '#059669'; bgBadge = '#d1fae5'; }

                utmBadge = `<span class="utm-pill-tag" style="background: ${bgBadge}; color: ${badgeColor};">${f.utmSource}</span>`;
                if (f.utmMedium) utmBadge += `<br><span style="font-size: 0.72rem; color: #64748b; margin-top: 2px; display: inline-block;">${f.utmMedium}</span>`;
                if (f.utmCampaign) utmBadge += `<br><span style="font-size: 0.72rem; color: #94a3b8; font-style: italic; display: inline-block;">${f.utmCampaign}</span>`;
            }

            let leadDisplay = `<span style="font-weight: 600; color: #1e293b; font-size: 0.9rem;">${f.guestName || 'Visitante'}</span>`;
            if (f.isDiscardedProClick) {
                const actorTag = f.actorType === 'psychologist_logged' ? '🧪 Psicólogo (Logado)'
                    : f.actorType === 'psychologist_unlogged' ? '🧪 Psicólogo (Não logado)'
                    : f.actorType === 'admin_logged' ? '🛡️ Admin (Logado)'
                    : '🛡️ Admin (Não logado)';
                const actorDetail = f.actorPsiNome ? `<div style="font-size: 0.74rem; color: #4338ca; font-weight: 600; margin-top: 3px;">${f.actorPsiNome}</div>` : '';
                leadDisplay = `<span class="badge-psi-test">${actorTag}</span>${actorDetail}`;
            }

            return `<tr class="${f.isDiscardedProClick ? 'wpp-row-psi-test' : ''}">
                <td data-label="Data do Clique"><span style="color: #64748b; font-size: 0.88rem; font-weight: 500;">${dataClique}</span></td>
                <td data-label="Psicólogo">
                    <div style="display: flex; align-items: center; gap: 10px; width: 100%;">
                        ${psiFoto ? `<img src="${psiFoto}" class="avatar-img" style="width:34px; min-width:34px; max-width:34px; height:34px; min-height:34px; max-height:34px; aspect-ratio: 1 / 1; border-radius:50%; object-fit:cover; flex: 0 0 34px; flex-shrink:0; border: 1px solid #e2e8f0;">` : `<div class="avatar-placeholder" style="width: 34px; min-width: 34px; max-width: 34px; height: 34px; min-height: 34px; max-height: 34px; aspect-ratio: 1 / 1; border-radius: 50%; background-color: #f0fdf4; color: #166534; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 0.82rem; flex: 0 0 34px; flex-shrink:0; border: 1px solid #bbf7d0;">${psiInitial}</div>`}
                        <div style="display: flex; flex-direction: column; max-width: calc(100% - 44px); min-width: 0;">
                            <strong style="color: var(--verde-escuro); cursor: pointer; white-space: normal; word-break: break-word; line-height: 1.3;" onclick="window.openCSDrawer('${safePsiId}')" title="${safePsiTitle}">${psiNome}</strong>
                            ${psiEmail ? `<span style="font-size: 0.74rem; color: #64748b; white-space: normal; word-break: break-word; margin-top: 1px;" title="${psiEmail}">${psiEmail}</span>` : ''}
                        </div>
                    </div>
                </td>
                <td data-label="Paciente / Lead">${leadDisplay}</td>
                <td data-label="Origem (UTM)">${utmBadge}</td>
                <td data-label="Recebeu Mensagem?" style="text-align: center;">${contato}</td>
                <td data-label="Fechou Negócio?" style="text-align: center;">${fechou}</td>
                <td data-label="Status da Resposta" style="text-align: center;">${status}</td>
            </tr>`;
        }).join('');
    }

    function renderWppFeedbacks(feedbacks, prevFeedbacks = [], daysCount = 30, daysExact = null, proMeta = {}) {
        const patientFeedbacks = Array.isArray(feedbacks) ? feedbacks.filter(f => !f.isDiscardedProClick) : [];
        const discardedProClicks = Array.isArray(proMeta.discardedProClicks) ? proMeta.discardedProClicks : [];
        const discardedProSummary = proMeta.discardedProSummary || {
            total: discardedProClicks.length,
            logados: discardedProClicks.filter(c => String(c.actorType || '').endsWith('_logged')).length,
            naoLogados: discardedProClicks.filter(c => !String(c.actorType || '').endsWith('_logged')).length
        };
        const prevDiscardedProCount = typeof proMeta.prevDiscardedProCount === 'number' ? proMeta.prevDiscardedProCount : null;

        // Tabela exibe pacientes + cliques de psicólogos (destacados), mas todos os KPIs gerais excluem testes descartados e dúvidas de colegas
        window.wppDataState.allFeedbacks = [...patientFeedbacks, ...discardedProClicks];
        const patientKpiFeedbacks = patientFeedbacks.filter(f => f.dealClosed !== 'colleague_inquiry');
        const prevPatientKpiFeedbacks = Array.isArray(prevFeedbacks)
            ? prevFeedbacks.filter(f => !f.isDiscardedProClick && f.dealClosed !== 'colleague_inquiry')
            : null;

        const days = Math.max(1, parseInt(daysCount) || 30);
        const effectiveDays = Math.max(1 / 24, parseFloat(daysExact) || days);

        // --- DADOS ATUAIS (APENAS PACIENTES) ---
        const total = patientKpiFeedbacks.length;
        const mediaDia = (total / effectiveDays).toFixed(1);

        const respondidos = patientKpiFeedbacks.filter(f => f.feedbackGiven).length;
        const taxaResposta = total > 0 ? ((respondidos / total) * 100).toFixed(1) : 0;
        const taxaNaoResposta = total > 0 ? (100 - parseFloat(taxaResposta)).toFixed(1) : 0;

        // Janela madura (>= 48h): evita atribuir ao atendimento cliques recentes que ainda nem venceram o prazo de cobrança
        const cutoff48h = Date.now() - 48 * 60 * 60 * 1000;
        const matureFeedbacks = patientKpiFeedbacks.filter(f => f.createdAt && new Date(f.createdAt).getTime() <= cutoff48h);
        const pendingRecent48h = patientKpiFeedbacks.filter(f => !f.feedbackGiven && f.createdAt && new Date(f.createdAt).getTime() > cutoff48h).length;
        const matureRespondidos = matureFeedbacks.filter(f => f.feedbackGiven).length;
        const matureRespPct = matureFeedbacks.length > 0 ? ((matureRespondidos / matureFeedbacks.length) * 100).toFixed(1) : null;

        const isLostDeal = (f) => f.feedbackGiven && f.contactReceived && (
            f.dealClosed === 'no' ||
            f.dealClosed === 'ghosted' ||
            f.dealClosed === 'not_started' ||
            f.dealClosed === 'not_started_price' ||
            f.dealClosed === 'not_started_schedule' ||
            f.dealClosed === 'not_started_other'
        );

        const recebidas = patientKpiFeedbacks.filter(f => f.feedbackGiven && f.contactReceived).length;
        const fechados = patientKpiFeedbacks.filter(f => f.feedbackGiven && f.contactReceived && (f.dealClosed === 'yes' || f.dealClosed === 'started')).length;
        const negociacao = patientKpiFeedbacks.filter(f => f.feedbackGiven && f.contactReceived && f.dealClosed === 'talking').length;
        const perdidos = patientKpiFeedbacks.filter(isLostDeal).length;

        const fantasmas = patientKpiFeedbacks.filter(f => f.feedbackGiven && !f.contactReceived).length;
        const totalValidados = recebidas + fantasmas;
        const taxaContato = totalValidados > 0 ? ((recebidas / totalValidados) * 100).toFixed(1) : 0;
        const taxaFechamento = recebidas > 0 ? ((fechados / recebidas) * 100).toFixed(1) : 0;
        const taxaNaoFechamento = recebidas > 0 ? ((perdidos / recebidas) * 100).toFixed(1) : 0;

        // --- DADOS ANTERIORES (COMPARAÇÃO) ---
        const hasPrev = Array.isArray(prevPatientKpiFeedbacks);
        const prevTotal = hasPrev ? prevPatientKpiFeedbacks.length : null;
        const prevMediaDia = hasPrev ? (prevTotal / effectiveDays).toFixed(1) : null;

        const prevRespondidos = hasPrev ? prevFeedbacks.filter(f => f.feedbackGiven).length : 0;
        const prevTaxaResposta = (hasPrev && prevTotal > 0) ? ((prevRespondidos / prevTotal) * 100).toFixed(1) : null;
        const prevTaxaNaoResposta = prevTaxaResposta !== null ? (100 - parseFloat(prevTaxaResposta)).toFixed(1) : null;

        const prevRecebidas = hasPrev ? prevFeedbacks.filter(f => f.feedbackGiven && f.contactReceived).length : null;
        const prevFechados = hasPrev ? prevFeedbacks.filter(f => f.feedbackGiven && f.contactReceived && (f.dealClosed === 'yes' || f.dealClosed === 'started')).length : null;
        const prevNegociacao = hasPrev ? prevFeedbacks.filter(f => f.feedbackGiven && f.contactReceived && f.dealClosed === 'talking').length : null;
        const prevPerdidos = hasPrev ? prevFeedbacks.filter(isLostDeal).length : null;

        const prevFantasmas = hasPrev ? prevFeedbacks.filter(f => f.feedbackGiven && !f.contactReceived).length : null;
        const prevTotalValidados = (prevRecebidas || 0) + (prevFantasmas || 0);
        const prevTaxaContato = (hasPrev && prevTotalValidados > 0) ? ((prevRecebidas / prevTotalValidados) * 100).toFixed(1) : null;
        const prevTaxaFechamento = (hasPrev && prevRecebidas > 0) ? ((prevFechados / prevRecebidas) * 100).toFixed(1) : null;
        const prevTaxaNaoFechamento = (hasPrev && prevRecebidas > 0) ? ((prevPerdidos / prevRecebidas) * 100).toFixed(1) : null;

        // --- ELEMENTOS DOM ---
        const elWppTotal = document.getElementById('kpi-wpp-total-feedbacks');
        const elWppMediaDia = document.getElementById('kpi-wpp-media-dia');
        const elWppFant = document.getElementById('kpi-wpp-fantasmas');
        const elWppRec = document.getElementById('kpi-wpp-recebidas');
        const elWppTx = document.getElementById('kpi-wpp-tx-resposta');
        const elWppTxNaoResp = document.getElementById('kpi-wpp-tx-nao-resposta');

        const elWppNeg = document.getElementById('kpi-wpp-negociacao');
        const elWppFec = document.getElementById('kpi-wpp-fechados');
        const elWppPerd = document.getElementById('kpi-wpp-perdidos');
        const elWppTxContato = document.getElementById('kpi-wpp-tx-contato');
        const elWppTxFec = document.getElementById('kpi-wpp-tx-fechamento');
        const elWppTxNaoFec = document.getElementById('kpi-wpp-tx-nao-fechamento');

        // Linha 1: Topo de Funil & Qualidade dos Dados
        if (elWppTotal) elWppTotal.innerHTML = `${total.toLocaleString()}${renderTrend(total, prevTotal)}`;
        if (elWppMediaDia) elWppMediaDia.innerHTML = `${mediaDia}${renderTrend(mediaDia, prevMediaDia)}`;
        if (elWppFant) elWppFant.innerHTML = `${fantasmas.toLocaleString()}${renderTrend(fantasmas, prevFantasmas, true)}`;
        if (elWppRec) elWppRec.innerHTML = `${recebidas.toLocaleString()}${renderTrend(recebidas, prevRecebidas)}`;

        const appendMaturityTitle = (html, isNonResp = false) => {
            if (!pendingRecent48h || matureRespPct === null) return html;
            const matureVal = isNonResp ? (100 - parseFloat(matureRespPct)).toFixed(1) : matureRespPct;
            const suffix = ` · Maduros (>48h): ${matureVal}% (${pendingRecent48h} cliques <48h em aberto)`;
            return html.replace(/title="([^"]*)"/, `title="$1${suffix}"`);
        };
        if (elWppTx) {
            const trendTx = prevTaxaResposta !== null ? appendMaturityTitle(renderTrend(taxaResposta, prevTaxaResposta, false, { isRate: true }), false) : '';
            elWppTx.innerHTML = `${taxaResposta}%${trendTx}`;
        }
        if (elWppTxNaoResp) {
            const trendNaoResp = prevTaxaNaoResposta !== null ? appendMaturityTitle(renderTrend(taxaNaoResposta, prevTaxaNaoResposta, true, { isRate: true }), true) : '';
            elWppTxNaoResp.innerHTML = `${taxaNaoResposta}%${trendNaoResp}`;
        }

        const elWppCliquesPsis = document.getElementById('kpi-wpp-cliques-psis');
        const elWppCliquesPsisSub = document.getElementById('kpi-wpp-cliques-psis-sub');
        const discardedTotal = discardedProSummary.total || 0;
        if (elWppCliquesPsis) {
            elWppCliquesPsis.innerHTML = `${discardedTotal.toLocaleString()}${renderTrend(discardedTotal, prevDiscardedProCount, false, { neutral: true })}`;
        }
        if (elWppCliquesPsisSub) {
            elWppCliquesPsisSub.textContent = `${discardedProSummary.logados || 0} logado · ${discardedProSummary.naoLogados || 0} não logado — descartados`;
        }

        // Linha 2: Fundo de Funil & Performance de Vendas
        if (elWppNeg) elWppNeg.innerHTML = `${negociacao.toLocaleString()}${renderTrend(negociacao, prevNegociacao, false, { neutral: true })}`;
        if (elWppFec) elWppFec.innerHTML = `${fechados.toLocaleString()}${renderTrend(fechados, prevFechados)}`;
        if (elWppPerd) elWppPerd.innerHTML = `${perdidos.toLocaleString()}${renderTrend(perdidos, prevPerdidos, true)}`;
        if (elWppTxContato) elWppTxContato.innerHTML = `${taxaContato}%${prevTaxaContato !== null ? renderTrend(taxaContato, prevTaxaContato, false, { isRate: true }) : ''}`;
        if (elWppTxFec) elWppTxFec.innerHTML = `${taxaFechamento}%${prevTaxaFechamento !== null ? renderTrend(taxaFechamento, prevTaxaFechamento, false, { isRate: true }) : ''}`;
        if (elWppTxNaoFec) elWppTxNaoFec.innerHTML = `${taxaNaoFechamento}%${prevTaxaNaoFechamento !== null ? renderTrend(taxaNaoFechamento, prevTaxaNaoFechamento, true, { isRate: true }) : ''}`;

        window.applyWppFilter(); // Já faz o filtro, paginação e renderização da tabela
    }

    function renderUXFeedbacks(dataUx) {
        const tbody = document.getElementById('ux-feedbacks-tbody');
        const elTotal = document.getElementById('kpi-ux-total');
        const elMedia = document.getElementById('kpi-ux-media');

        if (elTotal) elTotal.innerText = dataUx.stats ? dataUx.stats.total : '0';
        if (elMedia) elMedia.innerText = dataUx.stats ? parseFloat(dataUx.stats.media).toFixed(1) : '0.0';

        if (!tbody) return;

        const reviews = dataUx.reviews || [];

        if (reviews.length === 0) {
            tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; padding: 40px; color: #666;">Nenhuma avaliação UX registrada até o momento.</td></tr>';
            return;
        }

        tbody.innerHTML = reviews.map(r => {
            const dataRow = r.createdAt ? new Date(r.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
            const starsHtml = '⭐'.repeat(r.rating || 0) + '<span style="color:#e2e8f0;">' + '⭐'.repeat(5 - (r.rating || 0)) + '</span>';
            const feedbackText = r.feedback ? `"${r.feedback}"` : '<em style="color:#aaa;">Sem comentário</em>';

            return `<tr>
                <td data-label="Data" style="color: #666; font-size: 0.9rem; white-space: nowrap;">${dataRow}</td>
                <td data-label="Nota" style="text-align: center; font-size: 1.1rem;" title="Nota ${r.rating}">${starsHtml}</td>
                <td data-label="Comentário" style="max-width: 400px; white-space: normal; overflow-wrap: break-word; color: #333;">${feedbackText}</td>
            </tr>`;
        }).join('');
    }

    // --- ORDENAÇÃO DO RANKING (FRONTEND) ---
    window.sortRanking = function (column) {
        if (!globalRankingData) return;

        if (currentRankingSort.column === column) {
            currentRankingSort.direction = currentRankingSort.direction === 'asc' ? 'desc' : 'asc';
        } else {
            currentRankingSort.column = column;
            currentRankingSort.direction = column === 'nome' || column === 'posicao' ? 'asc' : 'desc';
        }

        const sortedData = [...globalRankingData].sort((a, b) => {
            let valA = column === 'conversao' ? a.conversaoVal : (column === 'conversaoFechamento' ? a.conversaoFechamentoVal : (column === 'posicao' ? a.originalPos : a[column]));
            let valB = column === 'conversao' ? b.conversaoVal : (column === 'conversaoFechamento' ? b.conversaoFechamentoVal : (column === 'posicao' ? b.originalPos : b[column]));

            if (typeof valA === 'string') { valA = valA.toLowerCase(); valB = valB.toLowerCase(); }

            if (valA < valB) return currentRankingSort.direction === 'asc' ? -1 : 1;
            if (valA > valB) return currentRankingSort.direction === 'asc' ? 1 : -1;
            return 0;
        });

        updateSortIndicators(column);
        renderRankingPsi(sortedData);
    };

    function updateSortIndicators(activeColumn) {
        document.querySelectorAll('.sortable-header').forEach(th => {
            const col = th.getAttribute('data-sort');
            let text = th.innerText.replace(' ⬆️', '').replace(' ⬇️', '').replace(' ↕️', '');
            th.innerText = text + (col === activeColumn ? (currentRankingSort.direction === 'asc' ? ' ⬆️' : ' ⬇️') : ' ↕️');
        });
    }

    function renderRankingPsi(ranking) {
        const tbody = document.getElementById('ranking-psi-tbody');
        if (!tbody) return;

        if (!ranking) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 40px; color: #b45309; background: #fffbeb; font-weight: 500;">O endpoint <code>/api/admin/analytics/ranking</code> está pendente no servidor backend.</td></tr>';
            return;
        }

        if (ranking.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 40px; color: #666;">Nenhum dado de performance encontrado no período.</td></tr>';
            return;
        }

        tbody.innerHTML = ranking.map((item, index) => {
            let badgePos = `<strong>${item.originalPos}º</strong>`;
            if (item.originalPos === 1) badgePos = `<span style="background: #fef08a; color: #b45309; padding: 4px 10px; border-radius: 20px; font-size: 0.9rem; font-weight: bold;">🥇 1º</span>`;
            else if (item.originalPos === 2) badgePos = `<span style="background: #e5e7eb; color: #4b5563; padding: 4px 10px; border-radius: 20px; font-size: 0.9rem; font-weight: bold;">🥈 2º</span>`;
            else if (item.originalPos === 3) badgePos = `<span style="background: #fed7aa; color: #9a3412; padding: 4px 10px; border-radius: 20px; font-size: 0.9rem; font-weight: bold;">🥉 3º</span>`;

            const visitasTotais = (item.aparicoesBusca || 0) + (item.visitasDiretas || 0);
            const conversao = visitasTotais > 0 ? (((item.cliquesWpp || 0) / visitasTotais) * 100).toFixed(1) + '%' : '0%';
            const conversaoFechamento = (item.cliquesWpp || 0) > 0 ? (((item.fechamentos || 0) / item.cliquesWpp) * 100).toFixed(1) + '%' : '0%';

            return `<tr>
                <td data-label="Posição" style="text-align: center;">${badgePos}</td>
                <td data-label="Psicólogo"><strong style="color: var(--verde-escuro); cursor: pointer; text-decoration: underline;" onclick="window.openCSDrawer('${item.id}')">${item.nome}</strong></td>
                <td data-label="Cliques WhatsApp" style="text-align: center; font-weight: bold; color: #16a34a;">${item.cliquesWpp || 0}</td>
                <td data-label="Aparições na Busca" style="text-align: center; color: #4b5563;">${item.aparicoesBusca || 0}</td>
                <td data-label="Visitas Diretas" style="text-align: center; color: #4b5563;">${item.visitasDiretas || 0}</td>
                <td data-label="Conversão" style="text-align: center; font-weight: bold; color: #3b82f6;">${conversao}</td>
                <td data-label="Conv. Fechamento" style="text-align: center; font-weight: bold; color: #8b5cf6;">${conversaoFechamento} <span style="font-size: 0.75rem; color: #94a3b8; font-weight: normal;">(${item.fechamentos || 0})</span></td>
            </tr>`;
        }).join('');
    }



    // Acopla chips de período rápido (7d / 14d / 30d / Este mês)
    const funilPresetChips = document.querySelectorAll('.funil-period-chip');
    funilPresetChips.forEach(chip => {
        chip.addEventListener('click', () => {
            funilPresetChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            applyFunilPreset(chip.getAttribute('data-funil-preset'));
            carregarDadosFunil();
        });
    });

    if (startInput) startInput.addEventListener('change', () => funilPresetChips.forEach(c => c.classList.remove('active')));
    if (endInput) endInput.addEventListener('change', () => funilPresetChips.forEach(c => c.classList.remove('active')));

    // Acopla o botão
    const btnAtualizar = document.getElementById('btn-atualizar-funil');
    if (btnAtualizar) {
        btnAtualizar.addEventListener('click', carregarDadosFunil);
    }

    const btnExportar = document.getElementById('btn-export-csv');
    if (btnExportar) {
        btnExportar.addEventListener('click', exportarCSV);
    }

    // Controles do Drawer Visão 360 são gerenciados globalmente por admin_cs_drawer.js

    // --- LÓGICA DA AUDITORIA DE LEADS RECENTES ---
    const btnBuscarLeads = document.getElementById('btn-buscar-leads');
    if (btnBuscarLeads) {
        btnBuscarLeads.addEventListener('click', async () => {
            const tbody = document.getElementById('auditoria-leads-tbody');

            // UI de carregamento
            const originalText = btnBuscarLeads.innerHTML;
            btnBuscarLeads.innerHTML = '<span class="loading-spinner-sm" style="width:14px; height:14px; margin-right:5px; border-width:2px; display:inline-block;"></span> Buscando...';
            btnBuscarLeads.disabled = true;

            tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; padding: 40px;"><span class="loading-spinner-sm" style="border-width: 3px; border-top-color: #1B4332;"></span></td></tr>';

            try {
                const startInputEl = document.getElementById('funil-start');
                const endInputEl = document.getElementById('funil-end');
                const queryParams = new URLSearchParams();
                if (startInputEl && startInputEl.value) queryParams.append('startDate', startInputEl.value);
                if (endInputEl && endInputEl.value) queryParams.append('endDate', endInputEl.value);

                const token = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? 'cookie_auth_active' : localStorage.getItem('Yelo_token');
                const res = await fetch(`${API_BASE_URL}/api/admin/leads-recentes?${queryParams.toString()}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });

                if (!res.ok) throw new Error("Falha ao buscar dados de auditoria.");

                const leads = await res.json();
                window.auditoriaData = leads;

                if (!leads || leads.length === 0) {
                    tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; padding: 40px; color: #64748b;">Nenhum lead recebido no período selecionado.</td></tr>';
                    return;
                }

                tbody.innerHTML = leads.map(l => {
                    let statusBadge = '<span style="background: #f1f5f9; color: #475569; padding: 4px 10px; border-radius: 20px; font-size: 0.8rem; font-weight: 600;">Desconhecido</span>';
                    if (l.status === 'active') {
                        statusBadge = '<span style="background: #ecfdf5; color: #10b981; padding: 4px 10px; border-radius: 20px; font-size: 0.8rem; font-weight: 600;">Ativo</span>';
                    } else if (l.status === 'pending') {
                        statusBadge = '<span style="background: #fefce8; color: #ca8a04; padding: 4px 10px; border-radius: 20px; font-size: 0.8rem; font-weight: 600;">Pendente</span>';
                    } else if (l.status === 'inactive') {
                        statusBadge = '<span style="background: #fef2f2; color: #ef4444; padding: 4px 10px; border-radius: 20px; font-size: 0.8rem; font-weight: 600;">Inativo</span>';
                    }

                    return `
                        <tr style="border-bottom: 1px solid #f1f5f9;">
                            <td style="padding: 12px; font-weight: 500; color: #1e293b;">${l.nome}</td>
                            <td style="padding: 12px;">${statusBadge}</td>
                            <td style="padding: 12px; text-align: center; font-weight: bold; color: #6366f1;">${l.leads_recentes}</td>
                        </tr>
                    `;
                }).join('');

            } catch (e) {
                console.error(e);
                tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; padding: 40px; color: #ef4444;">Erro ao buscar dados. Tente novamente.</td></tr>';
            } finally {
                btnBuscarLeads.innerHTML = originalText;
                btnBuscarLeads.disabled = false;
            }
        });
    }

    // Executa assim que a view injetada carregar
    carregarDadosFunil();

    window.loadV6Impact = async function (token) {
        try {
            const response = await fetch('/api/cmo/v6-impact', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) return;
            const data = await response.json();
            if (!data.success) return;

            document.getElementById('v6-impact-subtitle').textContent = `Comparando últimos ${data.days} dias vs ${data.days} dias antes do deploy.`;

            // KPIs
            document.getElementById('v6-total-leads').innerHTML = `${data.stats.totalLeadsAfter} <span style="font-size: 0.85rem; color: #64748b; font-weight: normal; margin-left: 8px;">(Antes: ${data.stats.totalLeadsBefore})</span>`;
            document.getElementById('v6-starving').innerHTML = `${data.stats.starvingAfter} <span style="font-size: 0.85rem; color: #64748b; font-weight: normal; margin-left: 8px;">(Antes: ${data.stats.starvingBefore})</span>`;

            let concDiff = data.stats.concentrationAfter - data.stats.concentrationBefore;
            let concColor = concDiff > 0 ? '#ef4444' : (concDiff < 0 ? '#10b981' : '#64748b');
            let concArrow = concDiff > 0 ? '↑' : (concDiff < 0 ? '↓' : '−');
            let concHtml = `<span style="font-size: 0.85rem; font-weight: bold; color: ${concColor}; background-color: ${concColor}1a; padding: 2px 6px; border-radius: 4px; display: inline-block; margin-left: 8px;">${concArrow} ${Math.abs(concDiff).toFixed(1)}%</span>`;
            document.getElementById('v6-concentration').innerHTML = `${data.stats.concentrationAfter}% ${concHtml}`;

            // Tabela
            const tbody = document.getElementById('v6-impact-table-body');
            tbody.innerHTML = '';

            if (data.tableData && data.tableData.length > 0) {
                data.tableData.forEach(row => {
                    let varColor = row.variation > 0 ? '#10b981' : (row.variation < 0 ? '#ef4444' : '#64748b');
                    let varText = row.variation > 0 ? `+${row.variation}` : row.variation;

                    const tr = document.createElement('tr');
                    tr.style.borderBottom = '1px solid #f1f5f9';
                    tr.innerHTML = `
                        <td style="padding: 10px 15px; font-weight: 500; color: #334155;">${row.nome}</td>
                        <td style="padding: 10px 15px; text-align: center; color: #64748b;">${row.leadsBefore}</td>
                        <td style="padding: 10px 15px; text-align: center; font-weight: bold; color: #0f172a;">${row.leadsAfter}</td>
                        <td style="padding: 10px 15px; text-align: center; color: ${varColor}; font-weight: bold;">${varText}</td>
                    `;
                    tbody.appendChild(tr);
                });
            } else {
                tbody.innerHTML = '<tr><td colspan="4" style="padding: 15px; text-align: center; color: #94a3b8;">Nenhum dado encontrado para o período.</td></tr>';
            }
        } catch (e) {
            console.error("Erro ao carregar Impacto V6:", e);
        }
    }
};