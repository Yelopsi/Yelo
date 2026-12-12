// Arquivo: psi_visao_geral.js
// Módulo responsável pela Visão Geral (Home) do Psicólogo

(function() {
    window.inicializarVisaoGeral = async function() {
        const API_BASE_URL = (typeof window.API_BASE_URL !== 'undefined') ? window.API_BASE_URL : 'http://localhost:3001';
        const apiFetch = window.apiFetch;
        const showToast = window.showToast;
        const psychologistData = window.getPsychologistData();

        if (!psychologistData) return;

        // 1. Saudação Hero
        const welcomeEl = document.getElementById('psi-welcome-name');
        if (welcomeEl) {
            welcomeEl.textContent = `Olá, ${psychologistData.nome.split(' ')[0]}!`;
        }

        // Animação de carregamento geral nas métricas
        const elementsToLoad = ['hero-contacts', 'hero-views', 'kpi-whatsapp-clicks', 'kpi-profile-views', 'kpi-taxa-escolha', 'kpi-artigos', 'kpi-interacoes', 'agenda-hoje', 'faturamento-mes'];
        elementsToLoad.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = '<span class="loading-spinner-sm" style="display:inline-block; border-color: rgba(27,67,50,0.2); border-top-color: var(--verde-escuro);"></span>';
        });

        try {
            const resStats = await apiFetch(`${API_BASE_URL}/api/psychologists/me/stats?period=all_time&t=${new Date().getTime()}`);
            const stats = resStats.ok ? await resStats.json() : {};

            // Banner discreto de oferta Black Friday (quando elegível pelo e-mail)
            (async () => {
                try {
                    const bfBanner = document.getElementById('bf-visao-geral-banner');
                    if (!bfBanner) return;
                    const resPromo = await apiFetch(`${API_BASE_URL}/api/payments/promo-eligibility?planType=ESSENTIAL`);
                    const promo = resPromo.ok ? await resPromo.json() : null;
                    if (promo && promo.eligible) {
                        const titleEl = document.getElementById('bf-visao-geral-title');
                        const descEl = document.getElementById('bf-visao-geral-desc');
                        if (titleEl && promo.title) titleEl.textContent = promo.title;
                        if (descEl && promo.subtitle) descEl.textContent = promo.subtitle;
                        bfBanner.style.display = 'flex';
                        const cta = document.getElementById('btn-bf-visao-geral-cta');
                        if (cta) cta.onclick = () => window.loadPage('psi_assinatura.html');
                    }
                } catch (e) {}
            })();
            
            const isRestrictedComunidade = Boolean(
                stats?.isComunidadeRestricted ||
                (typeof window.isYeloNewPricingActive === 'function' &&
                    window.isYeloNewPricingActive(psychologistData) &&
                    !psychologistData.is_exempt &&
                    String(psychologistData.plano || '').trim() === 'Comunidade')
            );
            const isTrialEligible = typeof window.isYeloComunidadeTrialEligible === 'function'
                ? window.isYeloComunidadeTrialEligible(psychologistData)
                : (!psychologistData.firstPaidAt && !psychologistData.subscribedAt && !psychologistData.canceledAt);

            const comBanner = document.getElementById('comunidade-visao-geral-banner');
            if (comBanner) {
                comBanner.style.display = isRestrictedComunidade ? 'flex' : 'none';
                if (isRestrictedComunidade && !isTrialEligible) {
                    const bTitle = document.getElementById('comunidade-visao-geral-title');
                    const bDesc = document.getElementById('comunidade-visao-geral-desc');
                    const bCta = document.getElementById('comunidade-visao-geral-cta');
                    if (bTitle) bTitle.textContent = psychologistData.firstPaidAt
                        ? '🔒 Assinatura inativa - Perfil no Plano Comunidade (Grátis)'
                        : '🔒 Período de teste encerrado - Seu perfil não recebe cliques';
                    if (bDesc) bDesc.innerHTML = 'Seu perfil retornou ao <strong>Plano Comunidade (Grátis)</strong>. Agenda, Pacientes, Financeiro e Fórum continuam livres, mas <strong>seu perfil está oculto das buscas e você não recebe cliques nem contatos de pacientes</strong>. Assine o Plano Essencial para reativar imediatamente.';
                    if (bCta) bCta.innerHTML = 'Assinar Plano Essencial &rarr;';
                }
            }

            const formatPeerCardHtml = (peerStats, globalStats, compact = false) => {
                const pStats = peerStats || {};
                const gStats = globalStats || {};
                const m30 = pStats.matches30d !== undefined ? Number(pStats.matches30d) : (Number(gStats.matches30d || 0) + 20);
                const c30 = pStats.clicks30d !== undefined ? Number(pStats.clicks30d) : (Number(gStats.clicks30d || 0) + 10);
                const c7 = Number(pStats.clicks7d ?? gStats.clicks7d ?? 0);
                const avgC30 = Number(pStats.avgClicksPerProfile30d ?? 0);
                const cohortLabel = pStats.scope === 'similar_profiles' ? 'perfis com atuação parecida com a sua' : 'perfis ativos na Yelo';
                const fomoCtaText = isTrialEligible
                    ? 'Testar 7 dias grátis e liberar cliques &rarr;'
                    : 'Assinar Plano Essencial e voltar às buscas &rarr;';

                const numbersBlock = (m30 > 0 || c30 > 0)
                    ? `
                        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin: 12px 0;">
                            <div style="background: #ffffff; border: 1px solid #bbf7d0; border-radius: 12px; padding: 12px; text-align: left;">
                                <div style="font-size: 1.45rem; font-weight: 800; color: #1B4332; line-height: 1.1;">+${c30}</div>
                                <div style="font-size: 0.78rem; color: #166534; font-weight: 600; margin-top: 4px;">Cliques no WhatsApp recebidos (30d)</div>
                            </div>
                            <div style="background: #ffffff; border: 1px solid #bbf7d0; border-radius: 12px; padding: 12px; text-align: left;">
                                <div style="font-size: 1.45rem; font-weight: 800; color: #1B4332; line-height: 1.1;">+${m30}</div>
                                <div style="font-size: 0.78rem; color: #166534; font-weight: 600; margin-top: 4px;">Aparições no Match (30d)</div>
                            </div>
                        </div>
                        <p style="margin: 0; color: #14532d; font-size: 0.85rem; line-height: 1.45;">
                            Nos últimos 30 dias, ${cohortLabel} registraram <strong>${m30} matches</strong> e <strong>${c30} cliques no WhatsApp</strong>${avgC30 >= 0.1 ? ` (média de <strong>${avgC30.toFixed(1).replace('.', ',')} cliques/perfil ativo</strong>)` : ''}${c7 > 0 ? `, sendo <strong>${c7}</strong> só nos últimos 7 dias` : ''}. ${isTrialEligible ? 'Ative seu teste grátis de 7 dias para começar a receber esses cliques.' : 'Reative sua assinatura para voltar a receber esses cliques.'}
                        </p>
                    `
                    : `
                        <p style="margin: 8px 0 0 0; color: #14532d; font-size: 0.85rem; line-height: 1.45;">
                            No Plano Essencial, ${cohortLabel} aparecem nas recomendações do Match Inteligente e recebem cliques diretos no WhatsApp dos pacientes interessados.
                        </p>
                    `;

                return `
                    <div class="global-stats-card" style="width: 100%; background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); padding: ${compact ? '16px' : '20px'}; border-radius: 14px; border: 1px solid #86efac; text-align: left;">
                        <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 6px;">
                            <span style="font-size: 1.5rem;">🔥</span>
                            <strong style="color: #166534; font-size: 0.96rem;">Desempenho de perfis como o seu na Yelo</strong>
                        </div>
                        ${numbersBlock}
                        <div style="margin-top: 12px;">
                            <button type="button" onclick="window.loadPage('psi_assinatura.html')" style="background: #1B4332; color: #ffffff; border: none; border-radius: 999px; padding: 9px 18px; font-weight: 700; font-size: 0.85rem; cursor: pointer;">${fomoCtaText}</button>
                        </div>
                    </div>
                `;
            };

            // Inicializa visualizações sem log no console
            const profileViews = stats.profileViews || 0;
            const matchImpressions = stats.matchImpressions || 0;
            const whatsappClicks = stats.whatsappClicks || 0;

            const last7DaysContacts = stats.last7DaysStats?.whatsappClicks || 0;
            const last7DaysViews = stats.last7DaysStats?.profileViews || 0;

            if (isRestrictedComunidade) {
                const subtitle = document.querySelector('.modern-hero-subtitle');
                if (subtitle) {
                    subtitle.textContent = isTrialEligible
                        ? 'Plano Comunidade (Grátis) - perfil oculto'
                        : 'Teste encerrado - perfil oculto no Comunidade';
                }

                const elItemMatch = document.getElementById('hero-item-match-impressions');
                const elItemConv = document.getElementById('hero-item-conversions');
                if (elItemMatch) elItemMatch.style.display = 'none';
                if (elItemConv) elItemConv.style.display = 'none';

                const viewsItem = document.getElementById('hero-item-views');
                const viewsLabel = viewsItem ? viewsItem.querySelector('.hero-metric-label') : null;
                if (viewsLabel) viewsLabel.textContent = 'Visibilidade nas buscas';
                if (document.getElementById('hero-views')) {
                    document.getElementById('hero-views').innerHTML = `<span style="font-size: 1rem; color: rgba(255,255,255,0.92); font-weight: 700;">🔒 Oculto no gratuito</span>`;
                }

                const contactsItem = document.getElementById('hero-item-contacts');
                const contactsLabel = contactsItem ? contactsItem.querySelector('.hero-metric-label') : null;
                if (contactsLabel) contactsLabel.textContent = 'Cliques no WhatsApp';
                if (document.getElementById('hero-contacts')) {
                    document.getElementById('hero-contacts').innerHTML = `<span style="font-size: 1.05rem; color: #fde047; font-weight: 700; cursor: pointer;" onclick="window.loadPage('psi_assinatura.html')">0 cliques (Assinar) &rarr;</span>`;
                }

                const benchmarkEl = document.getElementById('hero-benchmark-text');
                if (benchmarkEl) {
                    benchmarkEl.innerHTML = isTrialEligible
                        ? `🔒 Indicadores e cliques exclusivos do Plano Essencial - <a href="javascript:void(0)" onclick="window.loadPage('psi_assinatura.html')" style="color: #FFEE8C; text-decoration: underline; font-weight: 700;">Testar 7 dias grátis</a>`
                        : `🔒 Seu período de teste acabou - <a href="javascript:void(0)" onclick="window.loadPage('psi_assinatura.html')" style="color: #FFEE8C; text-decoration: underline; font-weight: 700;">Assinar Plano Essencial</a>`;
                }
            } else {
                if (whatsappClicks === 0 && profileViews === 0) {
                    const subtitle = document.querySelector('.modern-hero-subtitle');
                    if (subtitle) subtitle.textContent = 'Fase de construção 🌱';
                    
                    if (document.getElementById('hero-contacts')) document.getElementById('hero-contacts').innerHTML = `<span style="font-size: 1.05rem; color: #fde047; font-weight: 600; cursor: pointer; border-bottom: 1px dashed rgba(253, 224, 71, 0.5); padding-bottom: 2px;" onclick="const card = document.querySelector('.modern-action-list')?.closest('.modern-checklist-card'); if(card) { card.scrollIntoView({behavior: 'smooth', block: 'center'}); const ogTrans = card.style.transition; card.style.transition = 'transform 0.2s, box-shadow 0.2s, background-color 0.5s ease'; card.style.backgroundColor = '#fef3c7'; setTimeout(() => { card.style.backgroundColor = ''; setTimeout(() => { card.style.transition = ogTrans; }, 500); }, 1500); }">Bora atrair pacientes? 🚀</span>`;
                    if (document.getElementById('hero-views')) document.getElementById('hero-views').innerHTML = '<span style="font-size: 1.05rem; opacity: 0.8; font-weight: 500;">Seu perfil está sendo indexado 🔍</span>';
                } else if (profileViews > 0 && whatsappClicks === 0) {
                    if(document.getElementById('hero-views')) document.getElementById('hero-views').innerHTML = `+${profileViews}`;
                    if (document.getElementById('hero-contacts')) document.getElementById('hero-contacts').innerHTML = `<span style="font-size: 1.05rem; color: #fde047; font-weight: 600; cursor: pointer; border-bottom: 1px dashed rgba(253, 224, 71, 0.5); padding-bottom: 2px;" onclick="const card = document.querySelector('.modern-action-list')?.closest('.modern-checklist-card'); if(card) { card.scrollIntoView({behavior: 'smooth', block: 'center'}); const ogTrans = card.style.transition; card.style.transition = 'transform 0.2s, box-shadow 0.2s, background-color 0.5s ease'; card.style.backgroundColor = '#fef3c7'; setTimeout(() => { card.style.backgroundColor = ''; setTimeout(() => { card.style.transition = ogTrans; }, 500); }, 1500); }">Veja como converter mais 🎯</span>`;
                } else {
                    if(document.getElementById('hero-contacts')) document.getElementById('hero-contacts').innerHTML = `+${whatsappClicks}`;
                    if(document.getElementById('hero-views')) document.getElementById('hero-views').innerHTML = `+${profileViews}`;
                }

                if (stats.matchImpressions > 0) {
                    const elItemMatch = document.getElementById('hero-item-match-impressions');
                    const elValMatch = document.getElementById('hero-match-impressions');
                    if (elItemMatch && elValMatch) {
                        elItemMatch.style.display = '';
                        elValMatch.innerHTML = `+${stats.matchImpressions}`;
                    }
                }
                
                const contatosConvertidos = stats.contatosConvertidos || 0;
                if (contatosConvertidos > 0) {
                    const elItemConv = document.getElementById('hero-item-conversions');
                    const elValConv = document.getElementById('hero-conversions');
                    if (elItemConv && elValConv) {
                        elItemConv.style.display = '';
                        elValConv.innerHTML = `+${contatosConvertidos}`;
                    }
                }
                
                const realScore = stats.betterThanPercentage !== undefined ? Math.min(stats.betterThanPercentage, 99) : 0;
                const benchmarkEl = document.getElementById('hero-benchmark-text');
                if (benchmarkEl) {
                    const benchmarkTipTitle = 'Como calculamos esse comparativo?';
                    const benchmarkTipBody = 'Comparamos a sua Força do Perfil com a de todos os outros psicólogos ativos na Yelo. Ela considera 5 pontos: perfil completo, avaliações (Yelo e Google), engajamento na Comunidade, artigos no blog e recursos de atração (vídeo de apresentação, agenda pública, redes sociais e 1ª sessão grátis).';
                    const benchmarkTipFooter = 'Veja o detalhamento nota a nota em Analytics → Força do seu Perfil.';
                    const tipBtnHtml = `<button type="button" class="yelo-metric-tip-btn yelo-metric-tip-btn--hero" aria-label="${benchmarkTipTitle}" data-metric-tip-title="${benchmarkTipTitle}" data-metric-tip="${benchmarkTipBody}" data-metric-tip-footer="${benchmarkTipFooter}">?</button>`;

                    if (realScore > 0) {
                        benchmarkEl.innerHTML = `<span>🔥 Seu perfil tem um histórico melhor que <strong>${realScore}%</strong> dos psicólogos</span>${tipBtnHtml}`;
                    } else {
                        benchmarkEl.innerHTML = `<span>🔥 Seu perfil tem um histórico crescente na plataforma</span>${tipBtnHtml}`;
                    }
                }
            }

            // Card Pacientes: Últimos 30 dias reais + Oportunidades reais sem ruído artificial
            const stats30d = stats.last30DaysStats || {};
            const whatsappClicks30d = stats30d.whatsappClicks || 0;
            const matchImpressions30d = stats30d.matchImpressions || 0;
            const profileViewsMatch30d = stats30d.profileViewsMatch || 0;
            const profileViewsDirect30d = stats30d.profileViewsDirect || 0;
            const profileViews30d = stats30d.profileViews || (profileViewsMatch30d + profileViewsDirect30d);

            const pOpp = stats.peerOpportunityStats || {};
            const hasPeerNumbers = pOpp.rawMatches30d !== undefined || pOpp.rawClicks30d !== undefined;
            const displayMatches = hasPeerNumbers
                ? Number(pOpp.rawMatches30d || 0)
                : Number(psychologistData.globalStats?.matches30d || 0);
            const displayClicks = hasPeerNumbers
                ? Number(pOpp.rawClicks30d || 0)
                : Number(psychologistData.globalStats?.clicks30d || 0);
            const opportunityCohortLabel = pOpp.scope === 'similar_profiles'
                ? 'perfis como o seu'
                : 'perfis ativos na Yelo';
            const opportunityCardHtml = (displayMatches > 0 || displayClicks > 0)
                ? `
                        <!-- NOVO CARD DE OPORTUNIDADE DE DEMANDA -->
                        <div class="p-metric global-stats-card" style="width: 100%; margin-top: 20px; background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); padding: 15px; border-radius: 12px; border: 1px solid #bbf7d0; display: flex; align-items: center; gap: 15px;">
                            <div style="font-size: 2rem; display: flex; align-items: center; justify-content: center;">🔥</div>
                            <div style="text-align: left;">
                                <div style="color: #166534; font-size: 0.9rem; font-weight: 700; margin-bottom: 4px;">Oportunidades na Yelo</div>
                                <div style="color: #14532d; font-size: 0.85rem; line-height: 1.4;">
                                    Nos últimos 30 dias, geramos <strong>${displayMatches} matches</strong> e <strong>${displayClicks} cliques</strong> no WhatsApp para ${opportunityCohortLabel}.
                                </div>
                            </div>
                        </div>
                `
                : '';

            const patientsMetricsGroup = document.querySelector('.patients-metrics-group');
            if (patientsMetricsGroup) {
                patientsMetricsGroup.style.flexWrap = 'wrap';
                if (isRestrictedComunidade) {
                    patientsMetricsGroup.innerHTML = `
                        <div style="width: 100%; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 14px; padding: 16px; margin-bottom: 14px; text-align: left;">
                            <div style="font-weight: 700; color: #0f172a; font-size: 0.95rem; margin-bottom: 4px;">
                                🔒 Indicadores individuais e comparativos bloqueados
                            </div>
                            <p style="margin: 0; color: #475569; font-size: 0.85rem; line-height: 1.45;">
                                No Plano Comunidade (Grátis), seu perfil fica oculto nas buscas e não recebe cliques de pacientes. Indicadores individuais e de mercado são exclusivos para assinantes do Plano Essencial.
                            </p>
                        </div>
                        ${formatPeerCardHtml(stats.peerOpportunityStats, psychologistData.globalStats, true)}
                    `;
                } else {
                    patientsMetricsGroup.innerHTML = `
                        <div class="p-metric" style="min-width: 45%; margin-bottom: 15px;">
                            <div class="p-metric-val" id="kpi-whatsapp-clicks">${whatsappClicks30d}</div>
                            <div class="p-metric-label">
                                Cliques no WhatsApp
                                <button type="button" class="yelo-metric-tip-btn" aria-label="Como funciona Cliques no WhatsApp?" data-metric-tip-title="Cliques no WhatsApp" data-metric-tip="Total de pacientes que clicaram para falar com você no WhatsApp nos últimos 30 dias.">?</button>
                            </div>
                        </div>
                        <div class="p-metric" style="min-width: 45%; margin-bottom: 15px;">
                            <div class="p-metric-val" id="kpi-match-impressions">${matchImpressions30d}</div>
                            <div class="p-metric-label">
                                Aparições no match
                                <button type="button" class="yelo-metric-tip-btn" aria-label="Como funciona Aparições no match?" data-metric-tip-title="Aparições no match" data-metric-tip="Vezes que seu perfil foi recomendado na tela de resultados após o questionário nos últimos 30 dias.">?</button>
                            </div>
                        </div>
                        <div class="p-metric" style="min-width: 45%; border-top: 1px solid #e9ecef; padding-top: 15px;">
                            <div class="p-metric-val" id="kpi-views-match">${profileViewsMatch30d}</div>
                            <div class="p-metric-label">
                                Visualizações pelo Match
                                <button type="button" class="yelo-metric-tip-btn" aria-label="Como funciona Visualizações pelo Match?" data-metric-tip-title="Visualizações pelo Match" data-metric-tip="Quantas vezes abriram seu perfil clicando na lista de resultados nos últimos 30 dias.">?</button>
                            </div>
                            <div style="font-size: 0.8rem; color: #16a34a; font-weight: bold; margin-top: 4px;">Conversão: ${stats30d.funnelRates?.matchToProfileViewRate || 0}%</div>
                        </div>
                        <div class="p-metric" style="min-width: 45%; border-top: 1px solid #e9ecef; padding-top: 15px;">
                            <div class="p-metric-val" id="kpi-views-direct">${profileViewsDirect30d}</div>
                            <div class="p-metric-label">
                                Visualizações Diretas
                                <button type="button" class="yelo-metric-tip-btn" aria-label="Como funciona Visualizações Diretas?" data-metric-tip-title="Visualizações Diretas" data-metric-tip="Quantas vezes abriram seu perfil por outros meios nos últimos 30 dias (Busca Orgânica, Link Direto, Comunidade, Blog).">?</button>
                            </div>
                            <div style="font-size: 0.8rem; color: #16a34a; font-weight: bold; margin-top: 4px;">Conversão p/ WhatsApp: ${stats30d.funnelRates?.directViewToWhatsappRate || 0}%</div>
                        </div>

                        ${opportunityCardHtml}
                    `;
                }
                if (!document.getElementById('patients-metrics-style')) {
                    const style = document.createElement('style');
                    style.id = 'patients-metrics-style';
                    style.innerHTML = `.patients-metrics-group .p-metric::after { display: none !important; }`;
                    document.head.appendChild(style);
                }
                
                if (typeof window.setupMobileBadgeTooltips === 'function') {
                    document.body.dataset.tooltipsSetup = '';
                    window.setupMobileBadgeTooltips();
                }
            }

            if(document.getElementById('psi-sidebar-growth-val')) {
                const growthRate = isRestrictedComunidade ? 'Grátis' : (profileViews > 0 ? '+12%' : '+0%');
                document.getElementById('psi-sidebar-growth-val').textContent = growthRate;
            }
            
            const renderFriendlyZero = (value, fallbackText) => value > 0 ? value : `<span style="font-size: 1.2rem; color: #888;">${fallbackText}</span>`;
            
            if (!isRestrictedComunidade) {
                if(document.getElementById('kpi-whatsapp-clicks')) document.getElementById('kpi-whatsapp-clicks').innerHTML = renderFriendlyZero(whatsappClicks30d, 'Ainda não');
                if(document.getElementById('kpi-profile-views')) document.getElementById('kpi-profile-views').innerHTML = renderFriendlyZero(profileViews30d, 'Nenhuma');
                if(document.getElementById('kpi-match-impressions')) document.getElementById('kpi-match-impressions').innerHTML = renderFriendlyZero(matchImpressions30d, 'Aguardando');
                if(document.getElementById('kpi-taxa-escolha')) {
                    const convRate = stats30d.funnelRates?.profileConversion;
                    if (convRate === undefined || convRate === null) {
                        document.getElementById('kpi-taxa-escolha').innerHTML = '<span style="font-size: 1.2rem; color: #888;">Em breve</span>';
                    } else {
                        document.getElementById('kpi-taxa-escolha').textContent = `${convRate}%`;
                    }
                }
            }

            const progress = stats.gamificationProgress || psychologistData.gamificationProgress || {};
            const blogCount = progress.semeador || progress.blogPostCount || stats.blogPostCount || psychologistData.blogPostCount || 0;
            const forumCount = progress.vozAtiva || progress.forumActivityCount || stats.forumActivityCount || stats.forumPosts || psychologistData.forumActivityCount || 0;
            const answersCount = progress.conselheiro || progress.answerCount || stats.answerCount || psychologistData.answerCount || 0;
            const commentCount = stats.forumComments || 0;
            const interactions = forumCount + answersCount;

            if(document.getElementById('kpi-artigos')) document.getElementById('kpi-artigos').innerHTML = renderFriendlyZero(blogCount, 'Nenhum');
            if(document.getElementById('kpi-interacoes')) document.getElementById('kpi-interacoes').innerHTML = renderFriendlyZero(interactions, 'Nenhuma');

            // Rastreador local de interações (Frontend Fallback para datas ausentes no Backend)
            const currentCounts = { blog: blogCount, forum: forumCount, comment: commentCount, answer: answersCount };
            let localDates = JSON.parse(localStorage.getItem('yelo_interaction_dates') || '{}');
            const storedCountsStr = localStorage.getItem('yelo_interaction_counts');

            if (!storedCountsStr) {
                localStorage.setItem('yelo_interaction_counts', JSON.stringify(currentCounts));
            } else {
                const storedCounts = JSON.parse(storedCountsStr);
                let datesUpdated = false;
                if (currentCounts.blog > (storedCounts.blog || 0)) { localDates.blog = new Date().toISOString(); datesUpdated = true; }
                if (currentCounts.forum > (storedCounts.forum || 0)) { localDates.forum = new Date().toISOString(); datesUpdated = true; }
                if (currentCounts.comment > (storedCounts.comment || 0)) { localDates.comment = new Date().toISOString(); datesUpdated = true; }
                if (currentCounts.answer > (storedCounts.answer || 0)) { localDates.answer = new Date().toISOString(); datesUpdated = true; }
                
                if (datesUpdated) {
                    localStorage.setItem('yelo_interaction_counts', JSON.stringify(currentCounts));
                    localStorage.setItem('yelo_interaction_dates', JSON.stringify(localDates));
                }
            }

            const interactionReminderCard = document.getElementById('interaction-reminder-card');
            if (interactionReminderCard) {
                const totalInteractionsForReminder = blogCount + interactions;
                const reminderDates = [
                    stats.lastInteractions?.blog ? new Date(stats.lastInteractions.blog) : null,
                    stats.lastInteractions?.forum ? new Date(stats.lastInteractions.forum) : null,
                    stats.lastInteractions?.comment ? new Date(stats.lastInteractions.comment) : null,
                    stats.lastInteractions?.answer ? new Date(stats.lastInteractions.answer) : null,
                    stats.lastInteractions?.vote ? new Date(stats.lastInteractions.vote) : null,
                    localDates.blog ? new Date(localDates.blog) : null,
                    localDates.forum ? new Date(localDates.forum) : null,
                    localDates.comment ? new Date(localDates.comment) : null,
                    localDates.answer ? new Date(localDates.answer) : null
                ].filter(d => d !== null && !isNaN(d.getTime()));

                let reminderDiffDays = null;
                if (reminderDates.length > 0) {
                    const lastReminderDate = new Date(Math.max.apply(null, reminderDates.map(d => d.getTime())));
                    reminderDiffDays = Math.max(0, Math.floor((Date.now() - lastReminderDate.getTime()) / (1000 * 60 * 60 * 24)));
                } else if (typeof stats.diasDesdeUltimaInteracao === 'number' && Number.isFinite(stats.diasDesdeUltimaInteracao)) {
                    reminderDiffDays = stats.diasDesdeUltimaInteracao;
                } else if (totalInteractionsForReminder > 0) {
                    reminderDiffDays = 0;
                }

                const shouldShowReminder = totalInteractionsForReminder === 0 || (reminderDiffDays !== null && reminderDiffDays >= 7);
                if (!shouldShowReminder) {
                    interactionReminderCard.style.display = 'none';
                } else {
                    const nowMs = Date.now();
                    const seteDiasEmMs = 7 * 24 * 60 * 60 * 1000;
                    const lastDismissed = localStorage.getItem('yelo_interaction_dismissed_at') || localStorage.getItem('Yelo_interaction_dismissed_at');
                    const dismissedUntil = localStorage.getItem('Yelo_interaction_dismissed');
                    const isSnoozed = Boolean(
                        (dismissedUntil && nowMs < parseInt(dismissedUntil, 10)) ||
                        (lastDismissed && (nowMs - parseInt(lastDismissed, 10)) < seteDiasEmMs)
                    );

                    if (isSnoozed) {
                        interactionReminderCard.style.display = 'none';
                    } else {
                        const timeContext = document.getElementById('interaction-time-context');
                        if (timeContext) {
                            timeContext.textContent = totalInteractionsForReminder === 0
                                ? 'ainda não interagiu'
                                : `não interage há ${reminderDiffDays} dias`;
                        }
                        interactionReminderCard.style.display = 'block';
                        const btnDismiss = document.getElementById('btn-dismiss-interaction');
                        if (btnDismiss) {
                            const newBtnDismiss = btnDismiss.cloneNode(true);
                            btnDismiss.parentNode.replaceChild(newBtnDismiss, btnDismiss);
                            newBtnDismiss.addEventListener('click', () => {
                                interactionReminderCard.style.display = 'none';
                                const nowStr = Date.now().toString();
                                localStorage.setItem('yelo_interaction_dismissed_at', nowStr);
                                localStorage.setItem('Yelo_interaction_dismissed_at', nowStr);
                                localStorage.setItem('Yelo_interaction_dismissed', (Date.now() + seteDiasEmMs).toString());
                            });
                        }
                    }
                }
            }

            const actionListContainer = document.querySelector('.modern-action-list');
            if (actionListContainer) {
                const hasPhoto = psychologistData.fotoUrl && !psychologistData.fotoUrl.includes('placehold.co');
                const hasBio = psychologistData.bio && psychologistData.bio.length > 150;
                const hasForumActivity = (forumCount + answersCount) > 0;
                const hasArticle = blogCount > 0;
                const hasCpf = psychologistData.cpf && psychologistData.cpf.replace(/\D/g, '').length >= 11;
                const hasSpecialties = psychologistData.temas_atuacao && psychologistData.temas_atuacao.length > 0;

                const phase1Steps = [
                    { title: hasPhoto ? 'Foto profissional adicionada' : 'Adicionar uma foto profissional', impact: 'Obrigatório', completed: hasPhoto, url: 'psi_meu_perfil.html' },
                    { title: hasBio ? 'Biografia otimizada' : 'Escrever biografia (mín. 150 caracteres)', impact: 'Obrigatório', completed: hasBio, url: 'psi_meu_perfil.html' },
                    { title: hasCpf ? 'Documento validado' : 'Preencher CPF/CNPJ', impact: 'Obrigatório', completed: hasCpf, url: 'psi_meu_perfil.html' },
                    { title: hasSpecialties ? 'Especialidades definidas' : 'Definir temas de atuação', impact: 'Obrigatório', completed: hasSpecialties, url: 'psi_meu_perfil.html' }
                ];

                const phase2Steps = [
                    { title: hasForumActivity ? 'Primeira participação no fórum' : 'Responder a uma dúvida na comunidade', impact: 'Maior Visibilidade', completed: hasForumActivity, url: 'psi_forum.html' },
                    { title: hasArticle ? 'Primeiro post publicado' : 'Publicar seu primeiro post', impact: 'Autoridade', completed: hasArticle, url: 'psi_blog.html' }
                ];

                const isPhase1Completed = phase1Steps.every(s => s.completed);
                const isPhase2Completed = phase2Steps.every(s => s.completed);

                let stepsToRender = [];
                let headerTitle = "";
                let isAdvancedPhase = false;

                if (!isPhase1Completed) {
                    headerTitle = "🎯 Fase 1: Primeiros passos para os matches";
                    stepsToRender = phase1Steps;
                    stepsToRender.sort((a, b) => (a.completed === b.completed ? 0 : a.completed ? 1 : -1));
                } else if (!isPhase2Completed) {
                    headerTitle = "🚀 Fase 2: Próximos passos para crescer";
                    stepsToRender = phase2Steps;
                    stepsToRender.sort((a, b) => (a.completed === b.completed ? 0 : a.completed ? 1 : -1));
                } else {
                    isAdvancedPhase = true;
                    headerTitle = "🔄 Fase 3: Manutenção de Autoridade";
                    const BLOG_MAINTENANCE_WINDOW_DAYS = 30;
                    const FORUM_MAINTENANCE_WINDOW_DAYS = 7;

                    const getValidDate = (value) => {
                        if (!value) return null;
                        const d = new Date(value);
                        return isNaN(d.getTime()) ? null : d;
                    };
                    const pickLatestDate = (...values) => {
                        const valid = values.map(getValidDate).filter(Boolean);
                        return valid.length > 0 ? new Date(Math.max.apply(null, valid.map(d => d.getTime()))) : null;
                    };
                    const calcDaysAgo = (dateObj) => dateObj
                        ? Math.max(0, Math.floor((Date.now() - dateObj.getTime()) / (1000 * 60 * 60 * 24)))
                        : null;

                    const lastBlogDate = pickLatestDate(stats.lastInteractions?.blog, localDates.blog);
                    const lastForumDate = pickLatestDate(
                        stats.lastInteractions?.forum,
                        stats.lastInteractions?.comment,
                        stats.lastInteractions?.answer,
                        stats.lastInteractions?.vote,
                        localDates.forum,
                        localDates.comment,
                        localDates.answer
                    );

                    let diasSemArtigo = calcDaysAgo(lastBlogDate);
                    if (!Number.isFinite(diasSemArtigo) && typeof stats.diasDesdeUltimoArtigo === 'number' && Number.isFinite(stats.diasDesdeUltimoArtigo)) {
                        diasSemArtigo = stats.diasDesdeUltimoArtigo;
                    }

                    let diasSemForum = calcDaysAgo(lastForumDate);
                    if (!Number.isFinite(diasSemForum) && typeof stats.diasDesdeUltimaInteracao === 'number' && Number.isFinite(stats.diasDesdeUltimaInteracao)) {
                        diasSemForum = stats.diasDesdeUltimaInteracao;
                    }

                    // Fallback inteligente: se o backend retornar null para as datas, busca diretamente dos posts reais
                    if (!Number.isFinite(diasSemArtigo) || !Number.isFinite(diasSemForum)) {
                        try {
                            const [resBlog, resForum] = await Promise.all([
                                !Number.isFinite(diasSemArtigo)
                                    ? apiFetch(`${API_BASE_URL}/api/psychologists/me/posts?page=1&limit=5`)
                                    : Promise.resolve(null),
                                !Number.isFinite(diasSemForum)
                                    ? apiFetch(`${API_BASE_URL}/api/forum/posts?filter=meus_posts&limit=5`)
                                    : Promise.resolve(null)
                            ]);

                            if (resBlog && resBlog.ok) {
                                const blogPosts = await resBlog.json();
                                if (Array.isArray(blogPosts) && blogPosts.length > 0) {
                                    const newestBlog = pickLatestDate(...blogPosts.flatMap(p => [p?.updatedAt, p?.updated_at, p?.createdAt, p?.created_at]));
                                    const calcBlog = calcDaysAgo(newestBlog);
                                    if (Number.isFinite(calcBlog)) diasSemArtigo = calcBlog;
                                }
                            }

                            if (resForum && resForum.ok) {
                                const forumPosts = await resForum.json();
                                if (Array.isArray(forumPosts) && forumPosts.length > 0) {
                                    const newestForum = pickLatestDate(...forumPosts.flatMap(p => [p?.createdAt, p?.updatedAt]));
                                    const calcForum = calcDaysAgo(newestForum);
                                    if (Number.isFinite(calcForum)) diasSemForum = calcForum;
                                }
                            }
                        } catch (e) {
                            console.error("Erro no fallback de datas de interações:", e);
                        }
                    }

                    const hasRecentArticle = Number.isFinite(diasSemArtigo) && diasSemArtigo <= BLOG_MAINTENANCE_WINDOW_DAYS;
                    const hasRecentForum = Number.isFinite(diasSemForum) && diasSemForum <= FORUM_MAINTENANCE_WINDOW_DAYS;

                    let aiMarketingTip = null;
                    let aiContentIdea = null;

                    try {
                        const resAi = await apiFetch(`${API_BASE_URL}/api/psychologists/me/ai-insights`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ stats })
                        });
                        
                        if (resAi.ok) {
                            const aiTips = await resAi.json();
                            aiMarketingTip = aiTips.marketingTip;
                            aiContentIdea = aiTips.contentIdea;
                            // Atualiza dicas visuais no painel sem log no console
                            if (aiMarketingTip && aiMarketingTip.title) {
                                aiMarketingTip.title = "✨ " + aiMarketingTip.title;
                            }
                        }
                    } catch (e) {
                        console.error("⚠️ Falha ao buscar dicas da IA no backend:", e);
                    }

                    // 1. INTEGRAÇÃO DA IA COM TAREFAS RECORRENTES (Blog/Fórum)
                    // Se o psi precisa postar no fórum (não postou nos últimos 7 dias) e a IA sugeriu fórum, usamos a sugestão. Senão, usamos o genérico.
                    const isForumIdea = aiContentIdea && aiContentIdea.url && aiContentIdea.url.includes('forum');
                    const forumPendingTitle = isForumIdea ? aiContentIdea.title : 'Já deu uma passada no fórum essa semana?';
                    stepsToRender.push({ 
                        title: hasRecentForum ? 'Você marcou presença no fórum essa semana!' : forumPendingTitle, 
                        impact: hasRecentForum ? 'Em dia!' : 'Comunidade', 
                        completed: hasRecentForum, 
                        url: 'psi_forum.html', 
                        isRecurring: true 
                    });

                    // O mesmo para o Blog
                    const isBlogIdea = aiContentIdea && aiContentIdea.url && aiContentIdea.url.includes('blog');
                    const blogPendingTitle = isBlogIdea ? aiContentIdea.title : 'Alguma ideia em mente? Que tal fazer um post no blog';
                    stepsToRender.push({ 
                        title: hasRecentArticle ? 'Seu último post no blog está em dia!' : blogPendingTitle, 
                        impact: hasRecentArticle ? 'Em dia!' : 'Autoridade', 
                        completed: hasRecentArticle, 
                        url: 'psi_blog.html', 
                        isRecurring: true 
                    });

                    // 2. DICAS DE MARKETING / CONVERSÃO (Sempre exibidas como Lâmpada 💡)
                    const activePsi = (typeof window.getPsychologistData === 'function' ? window.getPsychologistData() : null) || psychologistData || {};
                    const reviewCount = (typeof activePsi.reviewCount === 'number') 
                        ? activePsi.reviewCount 
                        : ((typeof stats.reviewCount === 'number') ? stats.reviewCount : 0);
                    const psiSlug = activePsi.slug || activePsi.customSlug || activePsi.id || '';
                    const reviewShareUrl = psiSlug ? `https://www.yelopsi.com.br/${psiSlug}/?review=true` : `https://www.yelopsi.com.br/?review=true`;
                    
                    if (reviewCount === 0) {
                        // Prioridade máxima de dica manual: Prova Social para quem ainda não tem
                        stepsToRender.push({ 
                            title: 'Você ainda não tem avaliações! Peça para pacientes antigos deixarem um depoimento no seu perfil público.', 
                            impact: 'Prova Social', 
                            completed: false, 
                            url: '#', 
                            shareUrl: reviewShareUrl,
                            isTip: true,
                            isReviewRequest: true
                        });
                    } else if (reviewCount < 5) {
                        // Psicólogo já possui avaliações: reconhece o número e incentiva expansão da prova social
                        stepsToRender.push({ 
                            title: `Você já tem ${reviewCount} ${reviewCount === 1 ? 'avaliação' : 'avaliações'}! Peça para mais pacientes deixarem um depoimento no seu perfil público.`, 
                            impact: 'Prova Social', 
                            completed: false, 
                            url: '#', 
                            shareUrl: reviewShareUrl,
                            isTip: true,
                            isReviewRequest: true
                        });
                    } else if (aiMarketingTip) {
                        stepsToRender.push({ 
                            title: aiMarketingTip.title, 
                            impact: aiMarketingTip.impact, 
                            completed: false, 
                            url: aiMarketingTip.url || 'psi_meu_perfil.html', 
                            isTip: true, // Lâmpada fixa
                            isMarketingAI: true 
                        });
                    } else if (!isRestrictedComunidade) {
                        // Fallback de Regras de Negócio (exclusivo de perfis em busca)
                        const impressions = matchImpressions;
                        const views = profileViews;
                        const viewToClickRate = views > 0 ? (whatsappClicks / views) : 0;
                        const myPrice = Number(activePsi.valor_sessao_numero || activePsi.preco_consulta || 0);
                        if (impressions >= 10 && (views / impressions) < 0.15) {
                            stepsToRender.push({ title: 'Ajustar o início do seu texto de bio para melhorar a taxa de clique no seu perfil', impact: 'Maior Conversão', completed: false, url: 'psi_meu_perfil.html', isTip: true });
                        } else if (views >= 10 && viewToClickRate >= 0.25 && myPrice > 0 && myPrice < 130) {
                            stepsToRender.push({ title: 'Sua conversão está excelente! Considere reajustar o valor da sessão para valorizar sua hora clínica', impact: 'Mais Faturamento', completed: false, url: 'psi_meu_perfil.html', isTip: true });
                        } else if (views >= 10 && viewToClickRate < 0.10 && myPrice > 160) {
                            stepsToRender.push({ title: 'Muitas visitas, mas poucos contatos. Considere reduzir o valor da sessão temporariamente para atrair pacientes', impact: 'Mais Contatos', completed: false, url: 'psi_meu_perfil.html', isTip: true });
                        } else if (views >= 5 && viewToClickRate < 0.15) {
                            stepsToRender.push({ title: 'Ajustar sua página pública e foto para passar mais confiança e receber mais chamadas', impact: 'Mais Contatos', completed: false, url: 'psi_meu_perfil.html', isTip: true });
                        }
                    }

                    stepsToRender.push({ title: 'Gestão financeira e agenda revisadas', impact: 'Organização', completed: true, url: 'psi_financeiro.html', isRecurring: true });
                    
                    stepsToRender.sort((a, b) => {
                        if (a.isTip !== b.isTip) return a.isTip ? 1 : -1;
                        return a.completed === b.completed ? 0 : a.completed ? 1 : -1;
                    });
                }

                let totalTasks = 0;
                let completedForProgress = 0;
                
                const validTasks = stepsToRender.filter(s => !s.isTip && s.title !== 'Gestão financeira e agenda revisadas');
                totalTasks = validTasks.length;
                completedForProgress = validTasks.filter(s => s.completed).length;

                actionListContainer.innerHTML = '';
                
                const checklistCard = actionListContainer.closest('.modern-checklist-card');
                const titleEl = checklistCard ? checklistCard.querySelector('.checklist-title') : document.querySelector('.checklist-title');
                if (titleEl) titleEl.textContent = headerTitle;

                stepsToRender.forEach(step => {
                    const extraStyles = isAdvancedPhase && step.completed ? 'color: #888; text-decoration: none;' : '';
                    
                    const checkboxHtml = step.isTip 
                        ? `<div class="action-checkbox tip-icon" style="border: none; background: transparent; font-size: 1.2rem; display: flex; align-items: center; justify-content: center;">💡</div>`
                        : `<div class="action-checkbox">${step.completed ? '✓' : ''}</div>`;

                    const html = `
                        <a href="javascript:void(0);" data-target-url="${step.url}" ${step.isMarketingAI ? 'data-is-marketing-ai="true"' : ''} ${step.isReviewRequest ? 'data-is-review-request="true"' : ''} ${step.shareUrl ? `data-share-url="${step.shareUrl}"` : ''} class="modern-action-item ${step.completed ? 'completed' : ''} ${step.isTip ? 'tip-item' : ''}">
                            ${checkboxHtml}
                            <div class="action-content">
                                <h4 class="action-title" style="${extraStyles}">${step.title}</h4>
                                ${!step.completed || step.isTip
                                    ? `<span class="action-impact">${step.impact}</span>` 
                                    : (isAdvancedPhase ? `<p style="margin: 4px 0 0 0; font-size: 0.85rem; color: #888;">${step.impact}</p>` : '')
                                }
                            </div>
                        </a>
                    `;
                    actionListContainer.insertAdjacentHTML('beforeend', html);
                });

                if (!actionListContainer.dataset.listenerAttached) {
                    actionListContainer.dataset.listenerAttached = 'true';
                    actionListContainer.addEventListener('click', (e) => {
                        const item = e.target.closest('.modern-action-item');
                        if (!item) return;

                        if (item.dataset.isReviewRequest === 'true') {
                            e.preventDefault();
                            const currentPsi = (typeof window.getPsychologistData === 'function' ? window.getPsychologistData() : null) || psychologistData || {};
                            const currentSlug = currentPsi.slug || currentPsi.customSlug || currentPsi.id || '';
                            const publicLink = item.dataset.shareUrl || (currentSlug ? `https://www.yelopsi.com.br/${currentSlug}/?review=true` : `https://www.yelopsi.com.br/?review=true`);
                            
                            const copyAction = (navigator.clipboard && window.isSecureContext)
                                ? navigator.clipboard.writeText(publicLink)
                                : new Promise((resolve, reject) => {
                                    try {
                                        const textArea = document.createElement('textarea');
                                        textArea.value = publicLink;
                                        textArea.style.position = 'fixed';
                                        textArea.style.left = '-999999px';
                                        textArea.style.top = '-999999px';
                                        document.body.appendChild(textArea);
                                        textArea.focus();
                                        textArea.select();
                                        const successful = document.execCommand('copy');
                                        document.body.removeChild(textArea);
                                        successful ? resolve() : reject(new Error('copy command failed'));
                                    } catch (err) {
                                        reject(err);
                                    }
                                });

                            copyAction.then(() => {
                                const titleEl = item.querySelector('.action-title');
                                const originalText = titleEl ? titleEl.textContent : '';
                                const originalColor = titleEl ? titleEl.style.color : '';
                                if (titleEl) {
                                    titleEl.textContent = '✅ Link copiado com sucesso! Envie aos pacientes.';
                                    titleEl.style.color = '#10b981';
                                    setTimeout(() => {
                                        titleEl.textContent = originalText;
                                        titleEl.style.color = originalColor;
                                    }, 3000);
                                }
                                if (typeof showToast === 'function') {
                                    showToast('Link de avaliação copiado para a área de transferência!');
                                }
                            }).catch(err => {
                                console.error('Falha ao copiar:', err);
                                if (typeof showToast === 'function') {
                                    showToast('Erro ao copiar o link.', 'error');
                                }
                            });
                            return;
                        }

                        if (item.dataset.targetUrl && item.dataset.targetUrl !== '#') {
                            e.preventDefault();
                            if (window.loadPage) window.loadPage(item.dataset.targetUrl);
                        }
                    });
                }

                const progressText = document.querySelector('.checklist-progress-text');
                const progressBar = document.querySelector('.checklist-progress-fill');
                if (progressText) progressText.textContent = isAdvancedPhase ? `${completedForProgress}/${totalTasks} em dia` : `${completedForProgress}/${totalTasks} concluídos`;
                if (progressBar) progressBar.style.width = `${totalTasks > 0 ? (completedForProgress / totalTasks) * 100 : 100}%`;
            }

            const feed = document.getElementById('notification-feed');
            const emptyState = document.getElementById('notifications-empty-state');
            
            if (feed) {
                const notifications = [];
                const diasInativo = (typeof stats.diasDesdeUltimaInteracao === 'number' && Number.isFinite(stats.diasDesdeUltimaInteracao))
                    ? stats.diasDesdeUltimaInteracao
                    : (forumCount === 0 && blogCount === 0 && answersCount === 0 ? 8 : 0);
                const novasInteracoes = stats.novasInteracoes || 0;

                if (diasInativo > 7) {
                    notifications.push({
                        type: 'reminder', icon: '🤔',
                        text: `Você não interage na comunidade há <strong>${diasInativo} dias</strong>. Que tal fortalecer sua presença?`,
                        time: 'Agora mesmo', link: 'psi_forum.html'
                    });
                }

                if (novasInteracoes > 0) {
                    notifications.push({
                        type: 'interaction', icon: '❤️',
                        text: `Suas publicações receberam <strong>${novasInteracoes} novas interações</strong>! Veja quem curtiu e respondeu.`,
                        time: 'Hoje', link: 'psi_forum.html?filter=meus_posts'
                    });
                }

                try {
                    const resAvisos = await apiFetch(`${API_BASE_URL}/api/psychologists/me/announcements?t=${new Date().getTime()}`);
                    if (resAvisos.ok) {
                        const allAvisos = await resAvisos.json();
                        const unreadAvisos = allAvisos
                            .filter(a => !a.read)
                            .sort((a, b) => {
                                const prioA = a.priority ?? (a.psychologistId ? 2 : 4);
                                const prioB = b.priority ?? (b.psychologistId ? 2 : 4);
                                if (prioA !== prioB) return prioA - prioB;
                                return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
                            })
                            .slice(0, 3);
                        
                        unreadAvisos.forEach(aviso => {
                            let icon = '📢';
                            let type = 'interaction';
                            const lowerTitle = (aviso.title || '').toLowerCase();
                            const category = aviso.category || (
                                lowerTitle.includes('assinatura') || lowerTitle.includes('vence') || lowerTitle.includes('fatura') || lowerTitle.includes('pagamento') || lowerTitle.includes('instabilidade') || lowerTitle.includes('manutenção') || lowerTitle.includes('importante')
                                    ? 'financeiro'
                                    : (aviso.psychologistId || lowerTitle.includes('resposta') || lowerTitle.includes('comentário') || lowerTitle.includes('discussão')
                                        ? 'interacao'
                                        : (lowerTitle.includes('compilado') || lowerTitle.includes('novidade') || lowerTitle.includes('lançamento') || lowerTitle.includes('melhorias') || lowerTitle.includes('ajustes')
                                            ? 'novidade'
                                            : 'comunicado'))
                            );
                            if (category === 'financeiro') {
                                icon = '⚠️';
                                type = 'reminder';
                            } else if (category === 'interacao') {
                                icon = '💬';
                            } else if (category === 'novidade') {
                                icon = '🚀';
                            }
                            
                            let cleanContent = aviso.content.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
                            if (cleanContent.length > 70) cleanContent = cleanContent.substring(0, 70) + '...';

                            let notifLink = 'psi_avisos.html';
                            const tempDiv = document.createElement('div');
                            tempDiv.innerHTML = aviso.content;
                            const linkDireto = tempDiv.querySelector('.aviso-link-direto');
                            if (linkDireto && linkDireto.dataset.postId) {
                                notifLink = `psi_forum.html?postId=${linkDireto.dataset.postId}`;
                            } else if (linkDireto && linkDireto.dataset.page) {
                                notifLink = linkDireto.dataset.page;
                            } else if (category === 'financeiro' && (lowerTitle.includes('assinatura') || lowerTitle.includes('vence') || lowerTitle.includes('fatura') || lowerTitle.includes('pagamento'))) {
                                notifLink = 'psi_assinatura.html';
                            }

                            notifications.push({
                                type: type, 
                                icon: icon,
                                text: `<strong>${aviso.title}</strong><br><span style="font-size: 0.85rem; color: #666;">${cleanContent}</span>`,
                                time: new Date(aviso.createdAt).toLocaleDateString('pt-BR'),
                                link: notifLink 
                            });
                        });
                    }
                } catch (err) {}

                try {
                    const resQna = await apiFetch(`${API_BASE_URL}/api/psychologists/me/qna-unanswered-count`);
                    if (resQna.ok) {
                        const qnaData = await resQna.json();
                        if (qnaData.count > 0) {
                            const label = qnaData.count === 1 ? 'pergunta da comunidade aguardando sua resposta' : 'perguntas da comunidade aguardando sua resposta';
                            notifications.push({
                                type: 'interaction', icon: '🙋🏽‍♀️',
                                text: `Existem <strong>${qnaData.count} ${label}</strong>.`,
                                time: 'Hoje', link: 'psi_comunidade.html'
                            });
                        }
                    }
                } catch (err) {}

                if (notifications.length > 0) {
                    if (emptyState) emptyState.style.display = 'none';
                    
                    Array.from(feed.children).forEach(child => {
                        if (child.id !== 'notifications-empty-state') child.remove();
                    });

                    notifications.forEach(notif => {
                        const item = document.createElement('a');
                        item.href = '#';
                        item.className = `notification-item type-${notif.type}`;
                        item.onclick = (e) => { e.preventDefault(); window.loadPage(notif.link); };
                        item.innerHTML = `
                            <div class="notification-icon">${notif.icon}</div>
                            <div class="notification-content">
                                <p>${notif.text}</p>
                                <span class="notification-time">${notif.time}</span>
                            </div>
                        `;
                        feed.appendChild(item);
                    });
                } else if (emptyState) {
                    emptyState.style.display = 'flex';
                }
            }

            try {
                const resAppts = await apiFetch(`${API_BASE_URL}/api/appointments`);
                if(resAppts.ok) {
                    const allAppts = await resAppts.json();
                    const todayStr = new Date().toLocaleDateString('pt-BR');
                    const todayAppts = allAppts.filter(a => new Date(a.start).toLocaleDateString('pt-BR') === todayStr && a.status !== 'available' && a.status !== 'cancelled');
                    if(document.getElementById('agenda-hoje')) {
                        document.getElementById('agenda-hoje').innerHTML = todayAppts.length > 0 ? `${todayAppts.length} atends.` : '<span style="color:#888; font-weight:normal; font-size:0.85rem;">Livre hoje</span>';
                    }
                }

                const currentMonthStr = new Date().toISOString().slice(0, 7);
                const resFin = await apiFetch(`${API_BASE_URL}/api/financials/dashboard?period=current`);
                if(resFin.ok) {
                    const finData = await resFin.json();
                    const income = (finData.appointments || []).filter(e => e.status === 'done').reduce((acc, curr) => acc + (curr.value || 0), 0);
                    if(document.getElementById('faturamento-mes')) {
                        document.getElementById('faturamento-mes').innerHTML = income > 0 ? `R$ ${income.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}` : '<span style="color:#888; font-weight:normal; font-size:0.85rem;">Sem saldo</span>';
                    }
                }
            } catch(e) {
                if(document.getElementById('agenda-hoje')) document.getElementById('agenda-hoje').innerHTML = '<span style="color:#888; font-weight:normal; font-size:0.85rem;">Livre hoje</span>';
                if(document.getElementById('faturamento-mes')) document.getElementById('faturamento-mes').innerHTML = '<span style="color:#888; font-weight:normal; font-size:0.85rem;">Sem saldo</span>';
            }

            const patientsCardHeader = document.querySelector('.modern-patients-card .card-header-modern');
            if (patientsCardHeader && !patientsCardHeader.querySelector('.period-label')) {
                const periodLabel = document.createElement('span');
                periodLabel.className = 'period-label';
                periodLabel.style.cssText = 'font-size: 0.8rem; color: #666; margin-left: auto; align-self: center;';
                periodLabel.textContent = 'Últimos 30 dias';
                patientsCardHeader.appendChild(periodLabel);
            }


        } catch (error) {
            showToast('Não foi possível atualizar todas as métricas.', 'error');
        }
    };
})();