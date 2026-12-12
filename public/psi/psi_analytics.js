const showEmptyState = (containerId, message) => {
    const container = document.getElementById(containerId);
    if (container) {
        container.innerHTML = `<div style="display:flex; align-items:center; justify-content:center; height:100%; color:#888; font-style:italic; padding: 20px; text-align: center;">${message}</div>`;
    }
};

const escapeHtml = (str) => String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function renderComunidadeRestrictedAnalytics(container, peerStats, globalStats, featureTitle, featureDesc, isTrialEligible = true) {
    if (!container) return;
    const pStats = peerStats || {};
    const gStats = globalStats || {};
    const m30 = pStats.matches30d !== undefined ? Number(pStats.matches30d) : (Number(gStats.matches30d || 0) + 20);
    const c30 = pStats.clicks30d !== undefined ? Number(pStats.clicks30d) : (Number(gStats.clicks30d || 0) + 10);
    const c7 = Number(pStats.clicks7d ?? gStats.clicks7d ?? 0);
    const avgC30 = Number(pStats.avgClicksPerProfile30d ?? 0);
    const cohortText = pStats.scope === 'similar_profiles' ? 'perfis com atuação parecida com a sua' : 'perfis ativos no Plano Essencial';

    const statsGridHtml = (m30 > 0 || c30 > 0) ? `
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 14px; margin: 18px 0;">
            <div style="background: #ffffff; border: 1px solid #bbf7d0; border-radius: 14px; padding: 16px;">
                <div style="font-size: 2rem; font-weight: 900; color: #1B4332; line-height: 1.1;">+${c30}</div>
                <div style="font-size: 0.84rem; color: #166534; font-weight: 700; margin-top: 6px;">Cliques no WhatsApp (30 dias)</div>
                <div style="font-size: 0.78rem; color: #475569; margin-top: 2px;">${c7 > 0 ? `${c7} só nos últimos 7 dias` : 'Demanda ativa por atendimento'}</div>
            </div>
            <div style="background: #ffffff; border: 1px solid #bbf7d0; border-radius: 14px; padding: 16px;">
                <div style="font-size: 2rem; font-weight: 900; color: #1B4332; line-height: 1.1;">+${m30}</div>
                <div style="font-size: 0.84rem; color: #166534; font-weight: 700; margin-top: 6px;">Recomendações no Match (30 dias)</div>
                <div style="font-size: 0.78rem; color: #475569; margin-top: 2px;">${avgC30 >= 0.1 ? `Média de ${avgC30.toFixed(1).replace('.', ',')} cliques/perfil ativo` : 'Entre perfis visíveis nas buscas'}</div>
            </div>
        </div>
        <p style="margin: 0; color: #14532d; font-size: 0.92rem; line-height: 1.5;">
            Enquanto seu perfil permanece oculto no plano gratuito, ${cohortText} geraram <strong>${m30} matches</strong> e <strong>${c30} cliques no WhatsApp</strong> nos últimos 30 dias. Esses são contatos que você poderia estar recebendo no seu consultório.
        </p>
    ` : `
        <p style="margin: 10px 0 0 0; color: #14532d; font-size: 0.92rem; line-height: 1.5;">
            Perfis visíveis no Plano Essencial aparecem no Match Inteligente e recebem cliques diretos no WhatsApp dos pacientes interessados, além de acompanharem funil completo de demanda.
        </p>
    `;

    const badgeText = isTrialEligible
        ? '🔒 Plano Comunidade (Grátis) - Exclusivo do Plano Essencial'
        : '🔒 Período de teste encerrado - Exclusivo do Plano Essencial';
    const ctaText = isTrialEligible
        ? 'Testar Plano Essencial por 7 dias grátis &rarr;'
        : 'Assinar Plano Essencial e voltar às buscas &rarr;';

    container.innerHTML = `
        <div class="widget fade-in-up" style="grid-column: 1 / -1; padding: 28px; border-radius: 22px; background: #ffffff; border: 1px solid #e2e8f0; text-align: left;">
            <div style="display: inline-flex; align-items: center; gap: 8px; background: #FFF4E5; border: 1px solid #FFB020; color: #9A3412; padding: 6px 14px; border-radius: 999px; font-size: 0.8rem; font-weight: 800; margin-bottom: 14px;">
                ${badgeText}
            </div>
            <h2 style="margin: 0 0 8px 0; font-family: var(--font-titulos); color: #1B4332; font-size: 1.6rem;">${featureTitle}</h2>
            <p style="color: #475569; font-size: 0.96rem; line-height: 1.55; margin: 0 0 22px 0; max-width: 720px;">
                ${featureDesc}
            </p>

            <div style="background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); border: 1px solid #86efac; border-radius: 18px; padding: 22px; margin-bottom: 22px;">
                <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 6px;">
                    <span style="font-size: 1.5rem;">🔥</span>
                    <strong style="color: #166534; font-size: 1.05rem;">Desempenho de perfis como o seu na Yelo</strong>
                </div>
                ${statsGridHtml}
            </div>

            <button type="button" onclick="window.loadPage('psi_assinatura.html')" style="background: #1B4332; color: #ffffff; border: none; border-radius: 999px; padding: 13px 26px; font-weight: 700; font-size: 0.95rem; cursor: pointer; box-shadow: 0 6px 18px rgba(27, 67, 50, 0.2);">
                ${ctaText}
            </button>
        </div>
    `;
}

async function initializeAnalyticsPage() {
    const token = localStorage.getItem('Yelo_token');
    const API_BASE_URL = window.API_BASE_URL || 'http://localhost:3001';

    try {
        const response = await fetch(`${API_BASE_URL}/api/psychologists/me/analytics`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!response.ok) {
            throw new Error('Não foi possível carregar os dados de análise.');
        }

        const data = await response.json();
        const psiData = typeof window.getPsychologistData === 'function' ? window.getPsychologistData() : null;

        if (data?.restricted || data?.isComunidadeRestricted) {
            const isTrialEligible = typeof window.isYeloComunidadeTrialEligible === 'function'
                ? window.isYeloComunidadeTrialEligible(psiData)
                : (!psiData || (!psiData.firstPaidAt && !psiData.subscribedAt && !psiData.canceledAt));
            const analyticsGrid = document.querySelector('#analytics-container .analytics-grid');
            renderComunidadeRestrictedAnalytics(
                analyticsGrid,
                data.peerOpportunityStats,
                psiData?.globalStats,
                'Indicadores pessoais e de mercado são restritos ao Plano Essencial',
                isTrialEligible
                    ? 'No Plano Comunidade (Grátis), seu perfil fica oculto nas buscas e não recebe cliques de pacientes. Comparativos de honorários, temas buscados pelos pacientes, visibilidade individual e força do perfil são liberados ao assinar.'
                    : 'Seu período de teste encerrou e sua conta retornou ao Plano Comunidade (Grátis), sem aparecer nas buscas e sem receber cliques. Assine o Plano Essencial para reativar comparativos de honorários, temas buscados e seus indicadores.',
                isTrialEligible
            );
            return;
        }
        
        // Obtém o valor real cadastrado no perfil do psicólogo logado
        if (psiData && data.priceComparison) {
                const isMensal = psiData.tipo_cobranca === 'mensal';
                data.priceComparison.isMensal = isMensal;
                
                if (isMensal) {
                    const realPrice = parseFloat(psiData.valor_mensal_numero);
                    if (realPrice > 0) {
                        data.priceComparison.myPrice = realPrice;
                        // Ajusta as médias (baseadas em sessão) para um equivalente mensal aproximado (4 sessões)
                        if (data.priceComparison.platformAverage && data.priceComparison.platformAverage < 500) {
                            if (data.priceComparison.cityAverage) data.priceComparison.cityAverage *= 4;
                            data.priceComparison.platformAverage *= 4;
                        }
                    }
                } else {
                    const realPrice = parseFloat(psiData.valor_sessao_numero);
                    if (realPrice > 0) data.priceComparison.myPrice = realPrice;
                }
        }

        // Renderiza todos os gráficos com os dados reais
        renderPriceChart(data.priceComparison);
        renderTopTopicsChart(data.topTopics);
        renderVisibilityChart(data.visibility);
        renderWeeklyFunnelBenchmark(data.weeklyFunnel, data.weeklyBenchmark);
        renderMatchedThemesCard(data.matchedThemes);
        renderProfileStrengthChart(data.profileStrength);

    } catch (error) {
        console.error("❌ ERRO CRÍTICO NO FRONTEND (Analytics):", error);
        showEmptyState('price-chart-container', 'Não há dados de preço suficientes.');
        showEmptyState('topics-chart-container', 'Ainda não há temas em alta.');
        showEmptyState('visibility-chart-container', 'Sem dados de visibilidade.');
        showEmptyState('weekly-funnel-chart-container', 'Sem dados de conversão semanal.');
        showEmptyState('matched-themes-chart-container', 'Sem temas de match registrados.');
        showEmptyState('profile-strength-chart-container', 'Não há dados de comparação.');
    }
}

function renderPriceChart(data) {
    const container = document.getElementById('price-chart-container');
    if (!container || !data || data.myPrice === undefined || !data.platformAverage) {
        showEmptyState('price-chart-container', 'Não há dados de preço suficientes para comparação.');
        return;
    }

    const formatCurrency = (val) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
    const tipoLabel = data.isMensal ? 'Valor Mensal' : 'Valor da Sessão';

    // Atualiza título
    if (container.previousElementSibling && container.previousElementSibling.tagName === 'P') {
        const titleHeader = container.previousElementSibling.previousElementSibling;
        if (titleHeader && titleHeader.querySelector('h3')) titleHeader.querySelector('h3').textContent = tipoLabel;
    }

    // Calcula posições no Termômetro (0% a 100%)
    const maxPrice = Math.max(data.platformAverage * 2, data.myPrice * 1.5, 300);
    const calcPercent = (val) => Math.min(Math.max((val / maxPrice) * 100, 5), 95); // mantém dentro de 5-95 para não cortar

    const myPos = calcPercent(data.myPrice);
    const platPos = calcPercent(data.platformAverage);
    const cityPos = data.cityAverage ? calcPercent(data.cityAverage) : platPos;

    // Calcula a cor dinâmica baseada no gradiente da barra (0% = claro, 100% = escuro)
    const getDynamicColor = (percent) => {
        const c1 = [209, 250, 229]; // #d1fae5
        const c2 = [16, 185, 129];  // #10b981
        const c3 = [4, 120, 87];    // #047857
        let rgb;
        if (percent <= 50) {
            const r = percent / 50;
            rgb = c1.map((v, i) => Math.round(v + (c2[i] - v) * r));
        } else {
            const r = (percent - 50) / 50;
            rgb = c2.map((v, i) => Math.round(v + (c3[i] - v) * r));
        }
        return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    };
    const badgeColor = getDynamicColor(myPos);
    const badgeTextColor = myPos < 40 ? '#064e3b' : 'white'; // Usa texto escuro se estiver muito à esquerda

    container.innerHTML = `
        <div style="position: relative; width: 100%; height: 90px; margin-top: 15px;">
            <div style="position: absolute; top: 40px; left: 0; width: 100%; height: 8px; background: linear-gradient(90deg, #d1fae5, #10b981, #047857); border-radius: 4px;"></div>
            
            <!-- Platform Avg -->
            <div style="position: absolute; top: 12px; left: ${platPos}%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center;">
                <span style="font-size: 0.85rem; color: #64748b; font-weight: 900; margin-bottom: -2px;">${formatCurrency(data.platformAverage)}</span>
                <span style="font-size: 0.7rem; color: #64748b; font-weight: bold; white-space: nowrap;">Média Plataforma</span>
                <div style="width: 2px; height: 16px; background: #64748b; margin-top: 2px;"></div>
            </div>

            <!-- City Avg -->
            <div style="position: absolute; top: 60px; left: ${cityPos}%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center;">
                <div style="width: 2px; height: 16px; background: #f59e0b; margin-bottom: 2px;"></div>
                <span style="font-size: 0.7rem; color: #d97706; font-weight: bold; white-space: nowrap;">Sua Região</span>
                <span style="font-size: 0.85rem; color: #d97706; font-weight: 900; margin-top: -2px;">${formatCurrency(data.cityAverage)}</span>
            </div>

            <!-- My Price Marker & Tooltip -->
            <div style="position: absolute; top: 50%; left: ${myPos}%; transform: translate(-50%, -50%); z-index: 10; display: flex; flex-direction: column; align-items: center; cursor: pointer;"
                 onmouseover="this.querySelector('.price-tooltip').style.opacity='1'; this.querySelector('.price-tooltip').style.transform='translateY(0)';" 
                 onmouseout="this.querySelector('.price-tooltip').style.opacity='0'; this.querySelector('.price-tooltip').style.transform='translateY(5px)';"
                 onclick="const t = this.querySelector('.price-tooltip'); const isVis = t.style.opacity === '1'; t.style.opacity = isVis ? '0' : '1'; t.style.transform = isVis ? 'translateY(5px)' : 'translateY(0)';">
                
                <!-- Tooltip (Initially hidden) -->
                <div class="price-tooltip" style="position: absolute; bottom: 100%; margin-bottom: 10px; display: flex; flex-direction: column; align-items: center; opacity: 0; transform: translateY(5px); transition: all 0.2s ease; pointer-events: none;">
                    <div style="background: ${badgeColor}; color: ${badgeTextColor}; padding: 4px 10px; border-radius: 8px; font-weight: bold; font-size: 0.95rem; box-shadow: 0 4px 6px rgba(0,0,0,0.1); white-space: nowrap;">
                        Você: ${formatCurrency(data.myPrice)}
                    </div>
                    <div style="width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-top: 6px solid ${badgeColor};"></div>
                </div>

                <!-- Ponto Marcador na Barra -->
                <div style="width: 16px; height: 16px; background: #fff; border: 4px solid ${badgeColor}; border-radius: 50%; box-shadow: 0 2px 4px rgba(0,0,0,0.2);"></div>
            </div>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 0.7rem; color: #64748b; font-weight: 700; text-transform: uppercase; margin-top: 5px;">
            <span style="display: flex; align-items: center; gap: 4px; background: #f8fafc; padding: 4px 8px; border-radius: 6px; border: 1px solid #f1f5f9;"><span style="font-size: 0.9rem;">🤝</span> Social</span>
            <span style="display: flex; align-items: center; gap: 4px; background: #f8fafc; padding: 4px 8px; border-radius: 6px; border: 1px solid #f1f5f9;">Particular <span style="font-size: 0.9rem;">⭐</span></span>
        </div>
    `;

    const analysisText = document.getElementById('price-analysis-text');
    if (analysisText) {
        const myPriceFmt = formatCurrency(data.myPrice);
        const cityAvgFmt = formatCurrency(data.cityAverage || data.platformAverage);
        const platAvgFmt = formatCurrency(data.platformAverage);

        if (data.myPrice < (data.cityAverage || data.platformAverage) * 0.9) {
            analysisText.innerHTML = `💡 O seu valor (<strong>${myPriceFmt}</strong>) está mais acessível que a média da sua região (<strong>${cityAvgFmt}</strong>). Isso é um ótimo atrativo para novos pacientes!`;
        } else if (data.myPrice > data.platformAverage * 1.2) {
            analysisText.innerHTML = `⚠️ O seu valor (<strong>${myPriceFmt}</strong>) está acima da média geral (<strong>${platAvgFmt}</strong>). Certifique-se de destacar sua experiência, especializações e diferenciais na sua biografia para justificar o investimento.`;
        } else {
            analysisText.innerHTML = `✅ Excelente! O seu valor (<strong>${myPriceFmt}</strong>) está perfeitamente competitivo com a média do mercado (<strong>${platAvgFmt}</strong>).`;
        }
    }
}

function renderTopTopicsChart(data) {
    const container = document.getElementById('topics-chart-container');
    if (!container || !data || data.length === 0) {
        showEmptyState('topics-chart-container', 'Ainda não há temas em alta na plataforma.');
        return;
    }

    let html = '<div style="display: flex; flex-direction: column; gap: 10px; margin-top: 10px;">';
    const medals = ['🥇', '🥈', '🥉', '🔹', '🔹'];
    
    data.slice(0, 3).forEach((item, index) => {
        html += `
            <div style="display: flex; align-items: center; background: #fff; border: 1px solid #f1f5f9; padding: 12px 16px; border-radius: 12px; box-shadow: 0 1px 2px rgba(0,0,0,0.02); transition: transform 0.2s; cursor: default;" onmouseover="this.style.transform='translateX(5px)'" onmouseout="this.style.transform='none'">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <span style="font-size: 1.3rem;">${medals[index] || '🔹'}</span>
                    <span style="font-weight: 600; color: #334155; font-size: 0.95rem;">${item.topic}</span>
                </div>
            </div>
        `;
    });
    html += '</div>';
    container.innerHTML = html;

    const analysisText = document.getElementById('topics-analysis-text');
    if (analysisText) {
        const topTopic = data[0].topic;
        analysisText.innerHTML = `💡 <strong>${topTopic}</strong> é a demanda número 1 dos pacientes atualmente. Adicionar esta especialidade ao seu perfil (se for sua área) ou publicar artigos sobre o tema atrairá muito tráfego para sua página!`;
    }
}

function renderVisibilityChart(data) {
    const container = document.getElementById('visibility-chart-container');
    if (!container || !data || !data.labels || data.labels.length === 0) {
        showEmptyState('visibility-chart-container', 'Sem dados de visibilidade do seu perfil nos últimos 7 dias.');
        return;
    }

    const totalAppearances = data.currentWeekTotal !== undefined
        ? Number(data.currentWeekTotal || 0)
        : data.appearances.reduce((a, b) => a + b, 0);
    const previousWeekTotal = Number(data.previousWeekTotal || 0);
    const deltaPercent = data.deltaPercent !== undefined && data.deltaPercent !== null
        ? Number(data.deltaPercent)
        : (previousWeekTotal > 0 ? Math.round(((totalAppearances - previousWeekTotal) / previousWeekTotal) * 100) : null);
    const maxApp = Math.max(...data.appearances, 1);

    let comparisonPillHtml = '';
    if (previousWeekTotal > 0 && deltaPercent !== null) {
        if (deltaPercent > 0) {
            comparisonPillHtml = `<div style="display:inline-flex; align-items:center; gap:6px; margin-top:10px; padding:5px 12px; border-radius:999px; background:#dcfce7; color:#15803d; font-size:0.78rem; font-weight:700;">▲ +${deltaPercent}% vs semana anterior (${previousWeekTotal})</div>`;
        } else if (deltaPercent < 0) {
            comparisonPillHtml = `<div style="display:inline-flex; align-items:center; gap:6px; margin-top:10px; padding:5px 12px; border-radius:999px; background:#fef2f2; color:#b91c1c; font-size:0.78rem; font-weight:700;">▼ ${deltaPercent}% vs semana anterior (${previousWeekTotal})</div>`;
        } else {
            comparisonPillHtml = `<div style="display:inline-flex; align-items:center; gap:6px; margin-top:10px; padding:5px 12px; border-radius:999px; background:#f1f5f9; color:#475569; font-size:0.78rem; font-weight:700;">• Estável vs semana anterior (${previousWeekTotal})</div>`;
        }
    } else if (totalAppearances > 0) {
        comparisonPillHtml = `<div style="display:inline-flex; align-items:center; gap:6px; margin-top:10px; padding:5px 12px; border-radius:999px; background:#dcfce7; color:#15803d; font-size:0.78rem; font-weight:700;">✨ ${totalAppearances} nesta semana (0 na anterior)</div>`;
    } else {
        comparisonPillHtml = `<div style="display:inline-flex; align-items:center; gap:6px; margin-top:10px; padding:5px 12px; border-radius:999px; background:#f1f5f9; color:#64748b; font-size:0.78rem; font-weight:700;">• Sem aparições nas últimas 2 semanas</div>`;
    }
    
    // Cria um mini-gráfico (sparkline) de barras estilizado
    let sparklineHtml = data.appearances.map((val, idx) => {
        let h = Math.max((val / maxApp) * 100, 10);
        return `
            <div style="display: flex; flex-direction: column; align-items: center; gap: 4px;">
                <div style="width: 14px; height: 50px; display: flex; align-items: flex-end; justify-content: center; background: transparent;">
                    <div style="width: 100%; height: ${h}%; background: ${val > 0 ? '#0ea5e9' : '#e2e8f0'}; border-radius: 4px; transition: height 0.5s;"></div>
                </div>
                <span style="font-size: 0.65rem; color: #94a3b8;">${data.labels[idx].split('/')[0]}</span>
            </div>
        `;
    }).join('');

    container.innerHTML = `
        <div style="text-align: center; padding: 10px 0; width: 100%;">
            <div style="font-size: 0.85rem; color: #64748b; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 5px;">Últimos 7 dias</div>
            <div style="font-size: 4.5rem; font-weight: 900; color: #0f172a; line-height: 1;">${totalAppearances}</div>
            <div style="font-size: 1rem; color: #64748b; margin-top: 5px; font-weight: 500;">aparições nas buscas</div>
            ${comparisonPillHtml}
            
            <div style="display: flex; align-items: flex-end; justify-content: center; gap: 8px; margin-top: 24px;">
                ${sparklineHtml}
            </div>
        </div>
    `;

    const analysisText = document.getElementById('visibility-analysis-text');
    if (analysisText) {
        if (totalAppearances === 0) {
            analysisText.innerHTML = previousWeekTotal > 0
                ? `⚠️ Seu perfil caiu de <strong>${previousWeekTotal}</strong> para <strong>0 aparições</strong> nesta semana. Revise suas especialidades e disponibilidade no Meu Perfil para voltar a pontuar bem no Match.`
                : `⚠️ Seu perfil não apareceu nos resultados nesta semana. Ter um perfil 100% completo com especialidades bem definidas é a melhor forma de reverter isso.`;
        } else if (previousWeekTotal > 0 && deltaPercent !== null) {
            if (deltaPercent > 0) {
                analysisText.innerHTML = `🔥 Sua visibilidade cresceu <strong>+${deltaPercent}%</strong> em relação à semana anterior (<strong>${totalAppearances}</strong> vs ${previousWeekTotal}). Continue respondendo dúvidas na Comunidade e publicando artigos para manter o ritmo!`;
            } else if (deltaPercent < 0) {
                analysisText.innerHTML = `💡 Suas aparições variaram <strong>${deltaPercent}%</strong> em relação à semana anterior (<strong>${totalAppearances}</strong> vs ${previousWeekTotal}). Interagir na Comunidade e manter seus temas de atuação atualizados ajuda a recuperar alcance.`;
            } else {
                analysisText.innerHTML = `✅ Sua visibilidade manteve o mesmo ritmo da semana anterior (<strong>${totalAppearances} aparições</strong>).`;
            }
        } else if (totalAppearances < 10) {
            analysisText.innerHTML = `💡 Seu perfil apareceu <strong>${totalAppearances} vezes</strong> na última semana. Para impulsionar esse número, experimente interagir mais respondendo dúvidas na Comunidade!`;
        } else {
            analysisText.innerHTML = `🔥 Excelente! Seu perfil foi exibido <strong>${totalAppearances} vezes</strong> nas buscas recentes. Sua visibilidade está em alta!`;
        }
    }
}

function renderWeeklyFunnelBenchmark(funnel, benchmark) {
    const container = document.getElementById('weekly-funnel-chart-container');
    const analysisText = document.getElementById('weekly-funnel-analysis-text');
    if (!container) return;

    if (!funnel && !benchmark) {
        showEmptyState('weekly-funnel-chart-container', 'Sem dados suficientes de funil nesta semana.');
        return;
    }

    const matchAppearances = Number(funnel?.matchAppearances || 0);
    const profileViews = Number(funnel?.profileViews || 0);
    const whatsappClicks = Number(funnel?.whatsappClicks || 0);
    const matchToProfileRate = Number(funnel?.matchToProfileRate || 0);
    const profileToClickRate = Number(funnel?.profileToClickRate || 0);

    const myAvg = Number(benchmark?.myAppearances7d ?? matchAppearances);
    const peerAvg = Number(benchmark?.peerAverage7d || 0);
    const peerAvgFormatted = peerAvg.toLocaleString('pt-BR', { minimumFractionDigits: peerAvg % 1 === 0 ? 0 : 1, maximumFractionDigits: 1 });
    const cohortLabel = benchmark?.scope === 'similar_profiles' ? 'perfis como o seu' : 'perfis ativos na Yelo';
    const maxBench = Math.max(myAvg, peerAvg, 1);
    const myWidth = myAvg > 0 ? Math.max(8, Math.round((myAvg / maxBench) * 100)) : 0;
    const peerWidth = peerAvg > 0 ? Math.max(8, Math.round((peerAvg / maxBench) * 100)) : 0;

    container.innerHTML = `
        <div style="width: 100%;">
            <div style="font-size: 0.78rem; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 10px;">
                Funil dos últimos 7 dias
            </div>
            <div style="display: grid; grid-template-columns: 1fr auto 1fr auto 1fr; align-items: center; gap: 6px; margin-bottom: 12px;">
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 8px; text-align: center;">
                    <div style="font-size: 1.55rem; font-weight: 900; color: #0f172a; line-height: 1.1;">${matchAppearances}</div>
                    <div style="font-size: 0.72rem; color: #475569; font-weight: 600; margin-top: 4px;">Aparições no Match</div>
                </div>
                <span style="color: #94a3b8; font-weight: 700; font-size: 0.95rem;">&rarr;</span>
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 8px; text-align: center;">
                    <div style="font-size: 1.55rem; font-weight: 900; color: #0f172a; line-height: 1.1;">${profileViews}</div>
                    <div style="font-size: 0.72rem; color: #475569; font-weight: 600; margin-top: 4px;">Visitas no Perfil</div>
                </div>
                <span style="color: #94a3b8; font-weight: 700; font-size: 0.95rem;">&rarr;</span>
                <div style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 12px; padding: 12px 8px; text-align: center;">
                    <div style="font-size: 1.55rem; font-weight: 900; color: #047857; line-height: 1.1;">${whatsappClicks}</div>
                    <div style="font-size: 0.72rem; color: #065f46; font-weight: 700; margin-top: 4px;">Cliques no WhatsApp</div>
                </div>
            </div>

            <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px;">
                <span style="background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; font-size: 0.76rem; font-weight: 700; padding: 4px 10px; border-radius: 999px;">
                    Match &rarr; Perfil: ${matchToProfileRate}%
                </span>
                <span style="background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; font-size: 0.76rem; font-weight: 700; padding: 4px 10px; border-radius: 999px;">
                    Perfil &rarr; WhatsApp: ${profileToClickRate}%
                </span>
            </div>

            <div style="border-top: 1px solid #f1f5f9; padding-top: 14px;">
                <div style="font-size: 0.78rem; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 10px;">
                    Benchmark semanal (${escapeHtml(cohortLabel)})
                </div>
                <div style="display: flex; flex-direction: column; gap: 10px;">
                    <div>
                        <div style="display: flex; justify-content: space-between; font-size: 0.84rem; margin-bottom: 4px;">
                            <span style="font-weight: 700; color: #0f172a;">Você (últimos 7 dias)</span>
                            <span style="font-weight: 800; color: #059669;">${myAvg} aparições</span>
                        </div>
                        <div style="width: 100%; height: 10px; background: #e2e8f0; border-radius: 999px; overflow: hidden;">
                            <div style="width: ${myWidth}%; height: 100%; background: #10b981; border-radius: 999px; transition: width 0.6s ease;"></div>
                        </div>
                    </div>
                    <div>
                        <div style="display: flex; justify-content: space-between; font-size: 0.84rem; margin-bottom: 4px;">
                            <span style="font-weight: 600; color: #475569;">Média de ${escapeHtml(cohortLabel)}</span>
                            <span style="font-weight: 700; color: #64748b;">${peerAvgFormatted} aparições</span>
                        </div>
                        <div style="width: 100%; height: 10px; background: #e2e8f0; border-radius: 999px; overflow: hidden;">
                            <div style="width: ${peerWidth}%; height: 100%; background: #94a3b8; border-radius: 999px; transition: width 0.6s ease;"></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    if (analysisText) {
        if (whatsappClicks > 0) {
            analysisText.innerHTML = `✅ Você já converteu <strong>${whatsappClicks} ${whatsappClicks === 1 ? 'clique' : 'cliques'}</strong> no WhatsApp esta semana. ${myAvg >= peerAvg && peerAvg > 0 ? `Além disso, seu alcance semanal (<strong>${myAvg}</strong>) está <strong>acima da média</strong> de ${escapeHtml(cohortLabel)} (${peerAvgFormatted}).` : 'Mantenha sua agenda pública e foto atualizadas para continuar convertendo visitas em contatos.'}`;
        } else if (matchAppearances >= 5 && profileViews === 0) {
            analysisText.innerHTML = `💡 Seu perfil apareceu <strong>${matchAppearances} vezes</strong> no Match esta semana, mas ainda não recebeu cliques para abrir a página. Melhorar a foto de capa e as 2 primeiras linhas da bio aumenta a curiosidade do paciente.`;
        } else if (profileViews >= 3 && whatsappClicks === 0) {
            analysisText.innerHTML = `🎯 Pacientes visitaram seu perfil (<strong>${profileViews} visitas</strong> na semana), mas ainda não clicaram no WhatsApp. Destacar sua primeira sessão, abordagem e valores costuma destravar o contato.`;
        } else if (peerAvg > 0 && myAvg >= peerAvg) {
            analysisText.innerHTML = `🔥 Suas <strong>${myAvg} aparições</strong> na semana superam a média de ${escapeHtml(cohortLabel)} (<strong>${peerAvgFormatted}</strong>).`;
        } else {
            analysisText.innerHTML = `📊 Acompanhe semanalmente quantas aparições no Match se transformam em visitas e contatos reais para saber exatamente qual etapa do seu perfil otimizar.`;
        }
    }
}

function renderMatchedThemesCard(matchedThemes) {
    const container = document.getElementById('matched-themes-chart-container');
    const analysisText = document.getElementById('matched-themes-analysis-text');
    if (!container) return;

    const items = Array.isArray(matchedThemes?.items) ? matchedThemes.items : [];
    const windowDays = Number(matchedThemes?.windowDays || 7);

    if (items.length === 0) {
        showEmptyState('matched-themes-chart-container', 'Ainda não há temas de Match registrados no período recente.');
        if (analysisText) {
            analysisText.innerHTML = `💡 Mantenha seus <strong>temas de atuação</strong> atualizados em Meu Perfil para que o algoritmo consiga conectar sua página às buscas exatas dos pacientes.`;
        }
        return;
    }

    const maxCount = Math.max(...items.map(i => Number(i.count || 0)), 1);
    const itemsHtml = items.map((item, idx) => {
        const count = Number(item.count || 0);
        const widthPct = Math.max(10, Math.round((count / maxCount) * 100));
        const safeLabel = escapeHtml(item.label || 'Tema');
        const badgeColor = idx === 0 ? '#4f46e5' : '#6366f1';
        return `
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px;">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 6px;">
                    <span style="font-size: 0.88rem; font-weight: 700; color: #1e293b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${idx + 1}. ${safeLabel}</span>
                    <span style="font-size: 0.76rem; font-weight: 800; color: ${badgeColor}; background: #eef2ff; padding: 2px 8px; border-radius: 999px; flex-shrink: 0;">${count} ${count === 1 ? 'match' : 'matches'}</span>
                </div>
                <div style="width: 100%; height: 7px; background: #e2e8f0; border-radius: 999px; overflow: hidden;">
                    <div style="width: ${widthPct}%; height: 100%; background: ${badgeColor}; border-radius: 999px;"></div>
                </div>
            </div>
        `;
    }).join('');

    container.innerHTML = `
        <div style="width: 100%;">
            <div style="display: flex; justify-content: flex-end; margin-bottom: 10px;">
                <span style="font-size: 0.72rem; font-weight: 700; color: #4f46e5; background: #eef2ff; padding: 3px 10px; border-radius: 999px; text-transform: uppercase; letter-spacing: 0.4px;">
                    Últimos ${windowDays} dias
                </span>
            </div>
            <div style="display: flex; flex-direction: column; gap: 10px;">
                ${itemsHtml}
            </div>
        </div>
    `;

    if (analysisText) {
        const topTheme = escapeHtml(items[0].label || '');
        analysisText.innerHTML = `🏷️ <strong>${topTheme}</strong> foi o principal motivo de recomendação do seu perfil nos últimos ${windowDays} dias. Vale reforçar esse tema logo no início da sua biografia e em posts no blog.`;
    }
}

function renderProfileStrengthChart(data) {
    const container = document.getElementById('profile-strength-chart-container');
    if (!container || !data || !data.myScores || !data.averageScores) {
        showEmptyState('profile-strength-chart-container', 'Não há dados suficientes para comparar a força do seu perfil.');
        return;
    }

    const defaultCategories = ['Completude do Perfil', 'Avaliações de Pacientes', 'Engajamento & Comunidade', 'Publicação de Artigos', 'Atração & Conversão'];
    const categories = Array.isArray(data.categories) && data.categories.length === data.myScores.length
        ? data.categories
        : defaultCategories;
    const pillarTooltips = {
        'Completude do Perfil': 'Mede quantos campos essenciais do seu perfil estão preenchidos: foto, bio, CRP, valor da sessão, especialidades, abordagens, localização e disponibilidade.',
        'Avaliações de Pacientes': 'Combina a média das suas avaliações na Yelo com as do Google Meu Negócio. A nota máxima é atingida com boas avaliações e pelo menos 5 relatos de pacientes.',
        'Engajamento & Comunidade': 'Soma a sua pontuação (XP) acumulada na plataforma com a sua participação respondendo dúvidas de pacientes na Comunidade.',
        'Publicação de Artigos': 'Considera a quantidade de artigos publicados no blog da Yelo. Você atinge a nota máxima (10/10) a partir de 5 artigos publicados.',
        'Atração & Conversão': 'Avalia recursos que ajudam pacientes a escolherem você: Vídeo de Apresentação (+4), Agenda Pública com horários ativos (+4), redes sociais (+1) e 1ª sessão grátis (+1).'
    };
    const fallbackPillarTips = [
        pillarTooltips['Completude do Perfil'],
        pillarTooltips['Avaliações de Pacientes'],
        pillarTooltips['Engajamento & Comunidade'],
        pillarTooltips['Publicação de Artigos'],
        pillarTooltips['Atração & Conversão']
    ];
    const escapeAttr = (str) => String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const totalMax = categories.length * 10;
    const myTotal = data.myScores.reduce((a, b) => a + b, 0);
    const percentage = Math.round((myTotal / totalMax) * 100);
    
    let color = percentage >= 80 ? '#10b981' : percentage >= 50 ? '#f59e0b' : '#ef4444';

    let html = `
        <div style="margin-top: 10px; width: 100%;">
            <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 12px;">
                <span style="font-weight: 700; color: #334155; font-size: 1.1rem;">Índice de Força</span>
                <span style="font-weight: 900; color: ${color}; font-size: 1.8rem;">${percentage}%</span>
            </div>
            
            <div style="width: 100%; height: 16px; background: #e2e8f0; border-radius: 12px; overflow: hidden; margin-bottom: 25px; box-shadow: inset 0 1px 3px rgba(0,0,0,0.1);">
                <div style="height: 100%; width: ${percentage}%; background: ${color}; border-radius: 12px; transition: width 1s ease;"></div>
            </div>
            
            <div style="display: flex; flex-direction: column; gap: 10px;">
    `;

    categories.forEach((cat, idx) => {
        const score = Math.round(Number(data.myScores[idx]) || 0);
        const avg = Math.round(Number(data.averageScores[idx]) || 0);
        // Determina se a nota do usuário está boa (acima/igual à média da plataforma ou acima de 7)
        const isGood = score >= avg || score >= 7;
        const icon = isGood ? '✅' : '⚠️';
        const colorText = isGood ? '#475569' : '#ef4444';
        const tipText = pillarTooltips[cat] || fallbackPillarTips[idx] || '';
        const safeCat = escapeAttr(cat);
        const safeTip = escapeAttr(tipText);
        
        html += `
                <div style="display: flex; align-items: center; justify-content: space-between; font-size: 0.9rem; color: ${colorText}; background: #f8fafc; padding: 8px 12px; border-radius: 8px;">
                    <div style="display: flex; align-items: center; gap: 8px; min-width: 0;">
                        <span>${icon}</span>
                        <span style="${!isGood ? 'font-weight: 600;' : 'font-weight: 500;'}">${cat}</span>
                        ${tipText ? `<button type="button" class="yelo-metric-tip-btn" aria-label="Como funciona ${safeCat}" data-metric-tip-title="${safeCat}" data-metric-tip="${safeTip}">?</button>` : ''}
                    </div>
                    <span style="font-size: 0.8rem; font-weight: 700; opacity: 0.7; flex-shrink: 0; margin-left: 8px;">${score}/10</span>
                </div>
        `;
    });

    html += `
            </div>
        </div>
    `;

    container.innerHTML = html;

    const analysisText = document.getElementById('profile-analysis-text');
    if (analysisText) {
        const avgTotal = data.averageScores.reduce((a, b) => a + b, 0);
        if (myTotal >= avgTotal) {
            analysisText.innerHTML = `✅ <strong>Parabéns!</strong> A força do seu perfil está <strong>acima da média</strong> da plataforma. Mantenha avaliações, publicações, vídeo e agenda atualizados para continuar no topo!`;
        } else {
            analysisText.innerHTML = `💪 Seu perfil tem bastante <strong>espaço para crescer</strong> em relação à concorrência. Foque nos itens marcados com alerta acima (como avaliações, vídeo Reels, agenda pública ou artigos) para melhorar seu posicionamento.`;
        }
    }
}

// Inicializa a página assim que o script é carregado.
initializeAnalyticsPage();