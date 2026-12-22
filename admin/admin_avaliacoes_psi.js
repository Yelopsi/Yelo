window.initializePage = function() {
    const token = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? 'cookie_auth_active' : localStorage.getItem('Yelo_token');
    const API_BASE_URL = window.API_BASE_URL || 'http://localhost:3001';

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    const reasonMap = {
        financeiro: 'Preço / Financeiro',
        custo: 'Valor da Assinatura / Custo',
        demanda: 'Baixa Demanda',
        pouco_retorno: 'Pouco Retorno de Pacientes',
        plataforma: 'Dificuldade com a Plataforma',
        plataforma_dificil: 'Plataforma Difícil de Usar',
        suporte: 'Suporte Insuficiente',
        pausa: 'Pausa nos Atendimentos',
        migracao: 'Migração para outra Plataforma',
        outro: 'Outro Motivo'
    };

    const btnFiltrar = document.getElementById('btn-filtrar-exit');
    const listaContainer = document.getElementById('lista-exit');

    // KPIs
    const kpiTotal = document.getElementById('exit-total');
    const kpiMedia = document.getElementById('exit-media');
    const kpiMediaSub = document.getElementById('exit-media-sub');
    const kpiMotivo = document.getElementById('exit-motivo');

    async function loadExitSurveys() {
        try {
            const motivo = document.getElementById('filtro-motivo').value;
            const nota = document.getElementById('filtro-nota').value;
            const inicio = document.getElementById('filtro-data-inicio').value;
            const fim = document.getElementById('filtro-data-fim').value;

            const params = new URLSearchParams();
            if (motivo) params.append('motivo', motivo);
            if (nota) params.append('nota', nota);
            if (inicio) params.append('startDate', inicio);
            if (fim) params.append('endDate', fim);

            listaContainer.innerHTML = '<p style="text-align:center; color:#999;">Carregando...</p>';

            const response = await fetch(`${API_BASE_URL}/api/admin/exit-surveys?${params.toString()}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (!response.ok) throw new Error('Erro ao carregar dados.');

            const data = await response.json();
            renderKPIs(data.stats || {});
            renderList(data.list || []);

        } catch (error) {
            console.error(error);
            listaContainer.innerHTML = '<p style="text-align:center; color:red;">Erro ao carregar dados.</p>';
        }
    }

    function renderKPIs(stats) {
        const total = Number(stats.total || 0);
        const ratedCount = Number(stats.ratedCount || 0);

        if (kpiTotal) kpiTotal.innerText = total.toLocaleString('pt-BR');
        if (kpiMedia) {
            kpiMedia.innerText =
                ratedCount > 0 && stats.media !== null && stats.media !== undefined
                    ? Number(stats.media).toFixed(1)
                    : '--';
        }
        if (kpiMediaSub) {
            kpiMediaSub.innerText =
                total > 0
                    ? (ratedCount > 0 ? `Base: ${ratedCount} de ${total} com nota` : 'Nenhuma saída com nota')
                    : '';
        }

        const rawReason = stats.topReason;
        const displayReason = reasonMap[rawReason] || rawReason || 'Aguardando dados';

        if (kpiMotivo) kpiMotivo.innerText = displayReason;
    }

    function buildWhatsappUrl(phone) {
        let digits = String(phone || '').replace(/\D/g, '');
        if (!digits) return '';
        if (digits.length === 10 || digits.length === 11) {
            digits = `55${digits}`;
        }
        return `https://wa.me/${digits}`;
    }

    function renderList(list) {
        listaContainer.innerHTML = '';
        if (!list || list.length === 0) {
            listaContainer.innerHTML = '<p style="text-align:center; color:#999;">Nenhum registro encontrado para os filtros selecionados.</p>';
            return;
        }

        list.forEach(item => {
            const hasRating = item.avaliacao !== null && item.avaliacao !== undefined && Number(item.avaliacao) > 0;
            const ratingVal = hasRating ? Math.max(1, Math.min(5, Math.round(Number(item.avaliacao)))) : null;
            const borderColor = hasRating ? getRatingColor(ratingVal) : '#cbd5e1';
            const badgeColor = hasRating ? getRatingColor(ratingVal) : '#94a3b8';
            const ratingText = hasRating ? `${ratingVal} ★` : 'Sem nota';

            const card = document.createElement('div');
            card.className = 'review-card';
            card.style.borderLeft = `4px solid ${borderColor}`;
            card.style.padding = '20px';
            card.style.background = '#fff';
            card.style.borderRadius = '8px';
            card.style.boxShadow = '0 2px 5px rgba(0,0,0,0.05)';

            const motivoTexto = reasonMap[item.motivo] || item.motivo || 'Sem motivo especificado';
            const rawSugestao = item.sugestao ? String(item.sugestao).trim() : '';
            const hasSugestao = rawSugestao !== '' && rawSugestao !== 'Não informado';
            const sugestaoHtml = hasSugestao
                ? `<p style="margin: 0; color: #555; font-style: italic; line-height: 1.5;">"${escapeHtml(rawSugestao)}"</p>`
                : `<p style="margin: 0; color: #94a3b8; font-style: italic; line-height: 1.5;">Sem comentários adicionais.</p>`;

            const dataObj = item.createdAt ? new Date(item.createdAt) : null;
            const dataTexto = dataObj
                ? `${dataObj.toLocaleDateString('pt-BR')} às ${dataObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                : '-';

            const waUrl = buildWhatsappUrl(item.psychologistPhone);
            const psiLabel = item.psychologistName
                ? `${escapeHtml(item.psychologistName)} (ID: ${escapeHtml(item.psychologistId)})`
                : `ID do Profissional: ${escapeHtml(item.psychologistId)}`;
            const footerHtml = item.psychologistId
                ? `<div style="margin-top:15px; font-size:0.82rem; color:#64748b; border-top: 1px solid #eee; padding-top: 8px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                        <span>${psiLabel}</span>
                        ${waUrl ? `<a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:999px; background:#f0fdf4; border:1px solid #bbf7d0; color:#166534; font-weight:600; text-decoration:none; font-size:0.78rem;">WhatsApp</a>` : ''}
                   </div>`
                : '';

            card.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
                    <div>
                        <h4 style="margin: 0; color: #333; font-size: 1.1rem;">${escapeHtml(motivoTexto)}</h4>
                        <span style="font-size: 0.85rem; color: #888;">${dataTexto}</span>
                    </div>
                    <div style="font-weight: bold; color: ${badgeColor}; font-size: ${hasRating ? '1.2rem' : '0.85rem'}; white-space: nowrap;">
                        ${ratingText}
                    </div>
                </div>
                ${sugestaoHtml}
                ${footerHtml}
            `;
            listaContainer.appendChild(card);
        });
    }

    function getRatingColor(rating) {
        if (rating >= 4) return '#27ae60';
        if (rating === 3) return '#f39c12';
        return '#e74c3c';
    }

    if (btnFiltrar) btnFiltrar.addEventListener('click', loadExitSurveys);

    loadExitSurveys();
};