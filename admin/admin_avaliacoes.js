window.initializePage = async function() {
    const API_BASE_URL = (typeof window.API_BASE_URL !== 'undefined') ? window.API_BASE_URL : 'http://localhost:3001';
    const token = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? 'cookie_auth_active' : localStorage.getItem('Yelo_token');

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    let allReviews = [];
    let allUxReviews = [];

    // Lógica para alternar abas
    window.switchAvaliacoesTab = function(btn) {
        document.querySelectorAll('.content-tab-btn').forEach(b => {
            b.classList.remove('active');
            b.style.background = '#fff';
            b.style.color = '#333';
        });
        btn.classList.add('active');
        btn.style.background = 'var(--verde-escuro)';
        btn.style.color = '#fff';
        
        document.querySelectorAll('.analytics-tab-content').forEach(tab => tab.style.display = 'none');
        
        const targetId = btn.getAttribute('data-target');
        const targetTab = document.getElementById(targetId);
        if (targetTab) {
            targetTab.style.display = 'block';
        }
    };

    const totalEl = document.getElementById('nps-total');
    const mediaEl = document.getElementById('nps-media');
    const aprovadosEl = document.getElementById('nps-aprovados');
    const tbody = document.querySelector('#tabela-nps tbody');
    const filtroNota = document.getElementById('filtro-nota-nps');
    const filtroDepoimento = document.getElementById('filtro-depoimento-nps');

    async function loadPlatformReviews() {
        try {
            const [resPsis, resUx, resPerfis] = await Promise.all([
                fetch(`${API_BASE_URL}/api/admin/platform-reviews`, { headers: { 'Authorization': `Bearer ${token}` } }),
                fetch(`${API_BASE_URL}/api/admin/feedbacks`, { headers: { 'Authorization': `Bearer ${token}` } }).catch(() => null),
                fetch(`${API_BASE_URL}/api/admin/reviews`, { headers: { 'Authorization': `Bearer ${token}` } }).catch(() => null)
            ]);
            
            if (!resPsis.ok) throw new Error('Falha ao buscar avaliações dos psicólogos.');
            
            allReviews = await resPsis.json();
            updateDashboard(allReviews);
            renderTable(allReviews);

            if (resUx && resUx.ok) {
                const dataUx = await resUx.json();
                allUxReviews = dataUx.reviews || [];
                updateUxDashboard(dataUx.stats);
                renderUxTable(allUxReviews);
            }

            if (resPerfis && resPerfis.ok) {
                const dataPerfis = await resPerfis.json();
                renderPerfisTable(dataPerfis);
            }

        } catch (error) {
            console.error(error);
            if (tbody) tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:red;">Erro ao carregar dados.</td></tr>`;
        }
    }

    function updateUxDashboard(stats) {
        const uxTotalEl = document.getElementById('ux-total');
        const uxMediaEl = document.getElementById('ux-media');

        const trueTotal = stats && stats.total ? parseInt(stats.total, 10) : 0;
        if (uxTotalEl) uxTotalEl.textContent = trueTotal.toLocaleString('pt-BR');

        const mediaDisplay =
            trueTotal > 0 && stats && stats.media !== undefined && stats.media !== null
                ? parseFloat(stats.media).toFixed(1)
                : '0.0';
        if (uxMediaEl) uxMediaEl.textContent = mediaDisplay;
    }

    function renderUxTable(reviews) {
        const uxTbody = document.getElementById('ux-feedbacks-tbody');
        if (!uxTbody) return;

        if (!reviews || reviews.length === 0) {
            uxTbody.innerHTML = '<tr><td colspan="3" style="text-align: center; padding: 40px; color: #666;">Ainda não há avaliações enviadas por pacientes.</td></tr>';
            return;
        }

        uxTbody.innerHTML = reviews.map(r => {
            const ratingVal = Math.max(0, Math.min(5, Math.round(Number(r.rating || 0))));
            const dataRow = r.createdAt ? new Date(r.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
            const starsHtml = '⭐'.repeat(ratingVal) + '<span style="color:#e2e8f0;">' + '⭐'.repeat(5 - ratingVal) + '</span>';
            const feedbackText = r.feedback && String(r.feedback).trim()
                ? `"${escapeHtml(r.feedback)}"`
                : '<em style="color:#aaa;">Sem comentário</em>';
            
            return `<tr>
                <td data-label="Data" style="color: #666; font-size: 0.9rem; white-space: nowrap;">${dataRow}</td>
                <td data-label="Nota" style="text-align: center; font-size: 1.1rem;" title="Nota ${ratingVal}">${starsHtml}</td>
                <td data-label="Comentário" style="max-width: 400px; white-space: normal; overflow-wrap: break-word; color: #333;">${feedbackText}</td>
            </tr>`;
        }).join('');
    }

    function renderPerfisTable(reviews) {
        const perfisTbody = document.getElementById('perfis-tbody');
        const totalEl = document.getElementById('perfis-total');
        const mediaEl = document.getElementById('perfis-media');

        if (!reviews || !Array.isArray(reviews)) reviews = [];

        if (totalEl) totalEl.textContent = reviews.length.toLocaleString('pt-BR');
        if (mediaEl) {
            if (reviews.length > 0) {
                const sum = reviews.reduce((acc, r) => acc + Number(r.rating || 0), 0);
                mediaEl.textContent = (sum / reviews.length).toFixed(1);
            } else {
                mediaEl.textContent = '0.0';
            }
        }

        if (!perfisTbody) return;

        if (reviews.length === 0) {
            perfisTbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 40px; color: #666;">Nenhuma avaliação encontrada nos perfis.</td></tr>';
            return;
        }

        perfisTbody.innerHTML = reviews.map(r => {
            const ratingVal = Math.max(0, Math.min(5, Math.round(Number(r.rating || 0))));
            const dataRow = r.createdAt ? new Date(r.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '-';
            const starsHtml = '⭐'.repeat(ratingVal) + '<span style="color:#e2e8f0;">' + '⭐'.repeat(5 - ratingVal) + '</span>';
            const psiName = (r.psychologist && r.psychologist.nome) || (r.Psychologist && r.Psychologist.nome) || 'Desconhecido';
            const patName = (r.patient && r.patient.nome) || (r.Patient && r.Patient.nome) || 'Anônimo';
            const comment = r.comment && String(r.comment).trim()
                ? `"${escapeHtml(r.comment)}"`
                : '<em style="color:#aaa;">Sem comentário</em>';
            
            let statusHtml = '';
            if (r.status === 'pending') statusHtml = '<span style="background: #fef08a; color: #854d0e; padding: 4px 8px; border-radius: 12px; font-size: 0.8rem;">Pendente</span>';
            else if (r.status === 'approved') statusHtml = '<span style="background: #bbf7d0; color: #166534; padding: 4px 8px; border-radius: 12px; font-size: 0.8rem;">Aprovado</span>';
            else statusHtml = '<span style="background: #fecaca; color: #991b1b; padding: 4px 8px; border-radius: 12px; font-size: 0.8rem;">Rejeitado</span>';

            return `<tr>
                <td data-label="Data" style="color: #666; font-size: 0.9rem; white-space: nowrap;">${dataRow}</td>
                <td data-label="Paciente"><strong>${escapeHtml(patName)}</strong></td>
                <td data-label="Psicólogo" style="color: var(--verde-escuro); font-weight: 500;">${escapeHtml(psiName)}</td>
                <td data-label="Nota" style="text-align: center; font-size: 1.1rem;" title="Nota ${ratingVal}">${starsHtml}</td>
                <td data-label="Comentário" style="max-width: 300px; white-space: normal; overflow-wrap: break-word;">${comment}</td>
                <td data-label="Status" style="text-align: center;">${statusHtml}</td>
                <td data-label="Ações" style="text-align: center;">
                    <button class="btn-tabela btn-tabela-perigo" onclick="window.deleteReview(${r.id})" style="padding: 5px 12px; border-radius: 6px; font-size: 0.82rem; cursor: pointer;">Excluir</button>
                </td>
            </tr>`;
        }).join('');
    }

    function updateDashboard(data) {
        if (!data || data.length === 0) {
            if (totalEl) totalEl.textContent = '0';
            if (mediaEl) mediaEl.textContent = '0.0';
            if (aprovadosEl) aprovadosEl.textContent = '0';
            return;
        }

        const total = data.length;
        const sum = data.reduce((acc, curr) => acc + Number(curr.rating || 0), 0);
        const aprovados = data.filter(r => Boolean(r.isTestimonial)).length;

        if (totalEl) totalEl.textContent = total;
        if (mediaEl) mediaEl.textContent = (sum / total).toFixed(1);
        if (aprovadosEl) aprovadosEl.textContent = aprovados;
    }

    function renderTable(data) {
        if (!tbody) return;
        tbody.innerHTML = '';

        if (!data || data.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;">Nenhuma avaliação encontrada.</td></tr>`;
            return;
        }

        data.forEach(review => {
            const tr = document.createElement('tr');
            
            const dataFormatada = new Date(review.createdAt).toLocaleDateString('pt-BR');
            const estrelas = '⭐'.repeat(review.rating);
            
            const btnTestimonialText = review.isTestimonial ? 'Remover da LP' : 'Aprovar p/ LP';
            const btnClass = review.isTestimonial ? 'btn-tabela-perigo' : 'btn-tabela-aviso';

            tr.innerHTML = `
                <td data-label="Psicólogo">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <img src="${escapeHtml(review.psychologistPhoto || 'https://placehold.co/40x40/1B4332/FFFFFF?text=Psi')}" alt="Avatar" style="width:30px; height:30px; border-radius:50%; object-fit:cover;">
                        <div style="display:flex; flex-direction:column;">
                            <strong style="color:var(--verde-escuro);">${escapeHtml(review.psychologistName || 'Usuário Removido')}</strong>
                            <span style="font-size:0.75rem; color:#666;">${escapeHtml(review.psychologistEmail || '')}</span>
                        </div>
                    </div>
                </td>
                <td data-label="Nota"><span style="font-size:1.1rem;" title="${Number(review.rating || 0)} Estrelas">${estrelas}</span></td>
                <td data-label="Comentário" style="max-width:300px; white-space:normal; overflow-wrap:break-word;">
                    ${review.comment ? `"${escapeHtml(review.comment)}"` : '<em style="color:#aaa;">Sem comentário</em>'}
                </td>
                <td data-label="Data">${dataFormatada}</td>
                <td data-label="Prova Social">
                    <button class="btn-tabela ${btnClass}" onclick="toggleTestimonial(${review.id}, ${!review.isTestimonial})">${btnTestimonialText}</button>
                </td>
                <td data-label="Ações" style="text-align: center;">
                    <button class="btn-tabela btn-tabela-perigo" onclick="deletePlatformReview(${review.id})" style="padding: 5px 12px; border-radius: 6px; font-size: 0.82rem; cursor: pointer;">Excluir</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    window.deleteReview = async function(id) {
        if (!confirm('Tem certeza que deseja excluir esta avaliação do perfil do profissional? Esta ação não pode ser desfeita.')) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/reviews/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                window.showToast('Avaliação excluída com sucesso!', 'success');
                loadPlatformReviews();
            } else {
                const data = await res.json().catch(() => ({}));
                window.showToast(data.error || 'Erro ao excluir avaliação.', 'error');
            }
        } catch(e) {
            window.showToast('Erro de conexão ao excluir avaliação.', 'error');
        }
    };

    window.deletePlatformReview = async function(id) {
        if (!confirm('Tem certeza que deseja excluir esta avaliação da plataforma?')) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/platform-reviews/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                window.showToast('Avaliação da plataforma excluída com sucesso!', 'success');
                loadPlatformReviews();
            } else {
                const data = await res.json().catch(() => ({}));
                window.showToast(data.error || 'Erro ao excluir avaliação.', 'error');
            }
        } catch(e) {
            window.showToast('Erro de conexão ao excluir avaliação.', 'error');
        }
    };

    window.toggleTestimonial = async function(id, isTestimonial) {
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/platform-reviews/${id}/testimonial`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ isTestimonial })
            });
            if (res.ok) {
                window.showToast(isTestimonial ? 'Depoimento adicionado à Landing Page!' : 'Depoimento removido.', 'success');
                loadPlatformReviews();
            } else throw new Error();
        } catch(e) {
            window.showToast('Erro ao atualizar status.', 'error');
        }
    };

    function applyFilters() {
        const nota = filtroNota ? filtroNota.value : '';
        const status = filtroDepoimento ? filtroDepoimento.value : '';
        
        let filtered = allReviews.filter(r => (!nota || String(r.rating ?? '') === nota) && (!status || Boolean(r.isTestimonial).toString() === status));
        renderTable(filtered);
    }

    if (filtroNota) filtroNota.addEventListener('change', applyFilters);
    if (filtroDepoimento) filtroDepoimento.addEventListener('change', applyFilters);

    loadPlatformReviews();
};