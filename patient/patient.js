// Arquivo: patient.js (Motor Unificado do Painel do Paciente)

document.addEventListener('DOMContentLoaded', () => {
    const API_BASE_URL = window.API_BASE_URL || '';

    function getValidToken() {
        const tok = localStorage.getItem('Yelo_token');
        if (!tok || tok === 'cookie_auth_active' || tok === 'null' || tok === 'undefined') {
            return null;
        }
        return tok;
    }

    function patientApiFetch(path, options = {}) {
        const headers = Object.assign({}, options.headers || {});
        const tok = getValidToken();
        if (tok && !headers['Authorization']) {
            headers['Authorization'] = `Bearer ${tok}`;
        }
        const url = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
        return fetch(url, Object.assign({}, options, {
            credentials: 'include',
            headers
        }));
    }

    function formatImageUrl(path, fallback = 'https://placehold.co/120x120/1B4332/FFEE8C?text=P') {
        if (!path) return fallback;
        if (path.startsWith('http') || path.startsWith('data:')) return path;
        let cleanPath = String(path).replace(/\\/g, '/');
        if (cleanPath.includes('uploads/')) cleanPath = cleanPath.substring(cleanPath.lastIndexOf('uploads/'));
        if (!cleanPath.startsWith('/')) cleanPath = '/' + cleanPath;
        return `${API_BASE_URL}${cleanPath}`;
    }

    // Notificação global em formato de pílula de baixo para cima
    function showToast(message, type = 'success') {
        if (!message) return;
        let container = document.getElementById('pill-notification-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'pill-notification-container';
            document.body.appendChild(container);
        }

        const pill = document.createElement('div');
        pill.className = `pill-notification ${type}`;

        let iconHtml = '';
        if (type === 'success') iconHtml = '<span class="icon">✅</span>';
        else if (type === 'error') iconHtml = '<span class="icon">❌</span>';
        else iconHtml = '<span class="icon">ℹ️</span>';

        const textSpan = document.createElement('span');
        textSpan.textContent = message;

        pill.innerHTML = iconHtml;
        pill.appendChild(textSpan);
        container.appendChild(pill);

        setTimeout(() => {
            pill.remove();
        }, 4500);
    }
    window.showToast = showToast;

    let patientData = null;
    const loginUrl = '/login';
    const sidebar = document.getElementById('sidebar');
    const mainContent = document.getElementById('patient-main-content');

    async function syncTempFavorites() {
        try {
            const raw = localStorage.getItem('temp_favorites');
            if (!raw) return;
            const ids = JSON.parse(raw);
            if (!Array.isArray(ids) || ids.length === 0) {
                localStorage.removeItem('temp_favorites');
                return;
            }
            for (const id of ids) {
                const numId = parseInt(id, 10);
                if (Number.isInteger(numId) && numId > 0) {
                    await patientApiFetch('/api/patients/favorites', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ psychologistId: numId })
                    }).catch(() => {});
                }
            }
            localStorage.removeItem('temp_favorites');
        } catch (_) {}
    }

    async function fetchPatientData() {
        try {
            const response = await patientApiFetch('/api/patients/me', { method: 'GET' });
            if (response.ok) {
                patientData = await response.json();
                updateSidebarUserInfo(patientData);

                if (patientData.nome) localStorage.setItem('Yelo_user_name', patientData.nome);
                if (patientData.fotoUrl) localStorage.setItem('Yelo_user_photo', patientData.fotoUrl);
                localStorage.setItem('Yelo_user_type', 'patient');

                await syncTempFavorites();
                initializeDashboard();
            } else {
                throw new Error('Sessão inválida.');
            }
        } catch (error) {
            console.error('Falha na autenticação inicial:', error.message);
            localStorage.removeItem('Yelo_token');
            localStorage.removeItem('Yelo_user_type');
            window.location.href = loginUrl;
        }
    }

    function updateSidebarUserInfo(data) {
        const nameEl = document.getElementById('patient-sidebar-name');
        const photoEl = document.getElementById('patient-sidebar-photo');
        const mobilePhotoEl = document.getElementById('patient-mobile-photo');

        if (nameEl && data && data.nome) {
            nameEl.textContent = data.nome.split(' ')[0];
        }
        if (data && data.fotoUrl) {
            const fotoUrl = formatImageUrl(data.fotoUrl);
            if (photoEl) photoEl.src = fotoUrl;
            if (mobilePhotoEl) mobilePhotoEl.src = fotoUrl;
        }
    }

    function updateActiveNav(pageUrl) {
        const cleanPage = String(pageUrl || '').split('?')[0];
        document.querySelectorAll('.sidebar-nav li').forEach(li => li.classList.remove('active'));
        document.querySelectorAll('.bottom-nav-item').forEach(b => b.classList.remove('active'));

        let activeLink = document.querySelector(`.sidebar-nav a[data-page="${cleanPage}"]`);
        let activeBottomLink = document.querySelector(`.bottom-nav-item[data-target-page="${cleanPage}"]`);

        if (!activeLink || !activeBottomLink) {
            let hubPage = '';
            if (['patient_matches.html', 'patient_favoritos.html', 'patient_avaliacoes.html'].includes(cleanPage)) {
                hubPage = 'patient_conexoes_hub.html';
            } else if (['patient_minha_conta.html'].includes(cleanPage)) {
                hubPage = 'patient_ajustes_hub.html';
            }
            if (hubPage) {
                if (!activeLink) activeLink = document.querySelector(`.sidebar-nav a[data-page="${hubPage}"]`);
                if (!activeBottomLink) activeBottomLink = document.querySelector(`.bottom-nav-item[data-target-page="${hubPage}"]`);
            }
        }

        if (activeLink && activeLink.closest('li')) activeLink.closest('li').classList.add('active');
        if (activeBottomLink) activeBottomLink.classList.add('active');
    }

    // -----------------------------------------------------
    // LOGOUT PADRONIZADO (Sem confirm nativo, limpa Cookie + Storage)
    // -----------------------------------------------------
    async function executeLogout() {
        try {
            await fetch('/logout', { method: 'GET', credentials: 'include' });
        } catch (_) {}
        localStorage.removeItem('Yelo_token');
        localStorage.removeItem('Yelo_user_type');
        localStorage.removeItem('Yelo_user_name');
        localStorage.removeItem('Yelo_user_photo');
        sessionStorage.removeItem('yelo_last_patient_page');
        window.location.href = '/login';
    }

    window.patientLogout = function() {
        const modal = document.getElementById('logout-confirm-modal');
        if (modal) {
            modal.style.display = 'flex';
        } else {
            executeLogout();
        }
    };

    function bindLogoutModal() {
        const modal = document.getElementById('logout-confirm-modal');
        const btnCancel = document.getElementById('btn-cancel-logout');
        const btnConfirm = document.getElementById('btn-confirm-logout');
        if (btnCancel && modal) {
            btnCancel.addEventListener('click', () => { modal.style.display = 'none'; });
        }
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) modal.style.display = 'none';
            });
        }
        if (btnConfirm) {
            btnConfirm.addEventListener('click', () => {
                btnConfirm.disabled = true;
                btnConfirm.textContent = 'Saindo...';
                executeLogout();
            });
        }
    }

    // -----------------------------------------------------
    // INTERAÇÕES COMPARTILHADAS NOS CARDS (Favorito & WhatsApp)
    // -----------------------------------------------------
    function bindProCardActions(container, onFavoriteChanged) {
        if (!container) return;

        container.querySelectorAll('.heart-icon').forEach(btn => {
            if (btn.dataset.bound === 'true') return;
            btn.dataset.bound = 'true';

            btn.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();

                const psychologistId = Number(btn.dataset.id);
                if (!psychologistId) return;

                try {
                    const response = await patientApiFetch('/api/patients/me/favorites', {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ psychologistId })
                    });
                    const data = await response.json().catch(() => ({}));
                    if (!response.ok) {
                        throw new Error(data.error || 'Erro ao atualizar favorito.');
                    }

                    const fav = Boolean(data.favorited);
                    btn.classList.toggle('favorited', fav);
                    btn.innerHTML = fav
                        ? '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>'
                        : '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>';

                    showToast(data.message || (fav ? 'Adicionado aos favoritos!' : 'Removido dos favoritos.'), 'success');
                    if (typeof onFavoriteChanged === 'function') {
                        onFavoriteChanged(psychologistId, fav);
                    }
                } catch (err) {
                    showToast(err.message || 'Erro ao atualizar favorito.', 'error');
                }
            });
        });

        container.querySelectorAll('.btn-whatsapp-patient').forEach(btn => {
            if (btn.dataset.bound === 'true') return;
            btn.dataset.bound = 'true';

            btn.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (btn.disabled) return;

                const psiId = btn.dataset.id;
                const origHtml = btn.innerHTML;
                btn.disabled = true;
                btn.innerHTML = '<span>Abrindo WhatsApp...</span>';

                try {
                    const params = new URLSearchParams({
                        utm_source: 'patient_dashboard',
                        source: 'patient_dashboard'
                    });
                    if (patientData && patientData.nome) {
                        params.append('guest_name', patientData.nome);
                    }
                    const res = await patientApiFetch(`/api/public/whatsapp/link/${psiId}?${params.toString()}`);
                    const data = await res.json().catch(() => ({}));
                    if (data && data.success && data.url) {
                        window.location.href = data.url;
                    } else {
                        throw new Error('Link indisponível');
                    }
                } catch (_) {
                    showToast('Não foi possível abrir o WhatsApp agora. Tente abrir o perfil.', 'info');
                } finally {
                    setTimeout(() => {
                        btn.disabled = false;
                        btn.innerHTML = origHtml;
                    }, 1200);
                }
            });
        });
    }

    // -----------------------------------------------------
    // 3. LÓGICA DE CADA PÁGINA DO PAINEL
    // -----------------------------------------------------
    async function inicializarVisaoGeral() {
        const welcomeHeader = document.querySelector('.modern-hero-title');
        if (welcomeHeader && patientData) {
            const nomeCurto = (patientData.nome || 'Paciente').split(' ')[0];
            let saudacao = 'Olá';
            if (patientData.identidade_genero === 'Masculino') saudacao = 'Bem-vindo';
            else if (patientData.identidade_genero === 'Feminino') saudacao = 'Bem-vinda';
            welcomeHeader.innerHTML = `${saudacao}, <span id="nome-usuario-dash" style="color: #FFEE8C;">${window.PatientUI.escapeHtml(nomeCurto)}</span>! 👋`;
        }

        const ctaBtn = document.getElementById('btn-hero-quiz');

        try {
            const [matchRes, favRes, revRes] = await Promise.all([
                patientApiFetch('/api/psychologists/matches').then(r => r.ok ? r.json() : { results: [] }).catch(() => ({ results: [] })),
                patientApiFetch('/api/patients/favorites').then(r => r.ok ? r.json() : []).catch(() => []),
                patientApiFetch('/api/patients/me/reviews').then(r => r.ok ? r.json() : []).catch(() => [])
            ]);

            const matchList = Array.isArray(matchRes) ? matchRes : (matchRes.results || []);
            const favList = Array.isArray(favRes) ? favRes : [];
            const revList = Array.isArray(revRes) ? revRes : [];

            const kpiMatches = document.getElementById('kpi-matches');
            const kpiFavs = document.getElementById('kpi-favoritos');
            const kpiRevs = document.getElementById('kpi-avaliacoes');

            if (kpiMatches) kpiMatches.textContent = matchList.length;
            if (kpiFavs) kpiFavs.textContent = favList.length;
            if (kpiRevs) kpiRevs.textContent = revList.length;

            if (ctaBtn) {
                ctaBtn.textContent = matchList.length > 0 ? 'Refazer Questionário ✨' : 'Fazer Match Agora ✨';
            }

            // Prévia: Seus Matches
            const matchesSection = document.getElementById('home-matches-preview');
            const matchesGrid = document.getElementById('home-matches-grid');
            if (matchesSection && matchesGrid && matchList.length > 0) {
                matchesSection.style.display = 'block';
                matchesGrid.innerHTML = matchList.slice(0, 2).map(pro =>
                    window.PatientUI.createProCard(pro, Boolean(pro.isFavorited), formatImageUrl)
                ).join('');
                bindProCardActions(matchesGrid, () => inicializarVisaoGeral());
            }

            // Prévia: Salvos Recentemente
            const favsSection = document.getElementById('home-favorites-preview');
            const favsGrid = document.getElementById('home-favorites-grid');
            if (favsSection && favsGrid && favList.length > 0) {
                favsSection.style.display = 'block';
                favsGrid.innerHTML = favList.slice(0, 3).map(pro =>
                    window.PatientUI.createProCard(pro, true, formatImageUrl)
                ).join('');
                bindProCardActions(favsGrid, () => inicializarVisaoGeral());
            }
        } catch (err) {
            console.error('Erro ao buscar estatísticas do paciente:', err);
        }
    }

    async function inicializarConexoesHub(initialTab = 'matches') {
        let currentTab = ['matches', 'favorites', 'reviews'].includes(initialTab) ? initialTab : 'matches';
        let matchesData = [];
        let favoritesData = [];
        let reviewsData = [];

        const tabButtons = document.querySelectorAll('.patient-tab-btn[data-tab]');
        const listContainer = document.getElementById('conexoes-content');
        if (!listContainer) return;

        function updateTabBadges() {
            const cM = document.getElementById('count-matches');
            const cF = document.getElementById('count-favorites');
            const cR = document.getElementById('count-reviews');
            if (cM) cM.textContent = matchesData.length;
            if (cF) cF.textContent = favoritesData.length;
            if (cR) cR.textContent = reviewsData.length;

            tabButtons.forEach(btn => {
                btn.classList.toggle('active', btn.dataset.tab === currentTab);
            });
        }

        function renderEmptyState(icon, title, desc, ctaText, ctaHref) {
            return `
            <div class="widget" style="text-align: center; padding: 38px 24px; border-radius: 20px;">
                <div style="font-size: 2.5rem; margin-bottom: 12px;">${icon}</div>
                <h3 style="color: #1B4332; margin: 0 0 8px 0; border: none; padding: 0;">${title}</h3>
                <p style="color: #6b7280; max-width: 420px; margin: 0 auto 20px auto; line-height: 1.5;">${desc}</p>
                ${ctaText ? `<a href="${ctaHref}" class="btn btn-principal" style="border-radius: 999px; display: inline-block; padding: 11px 26px; text-decoration: none;">${ctaText}</a>` : ''}
            </div>`;
        }

        function renderActiveTab() {
            updateTabBadges();

            if (currentTab === 'matches') {
                if (matchesData.length === 0) {
                    listContainer.innerHTML = renderEmptyState(
                        '🔍',
                        'Nenhum match salvo ainda',
                        'Responda ao questionário logado para ver aqui os profissionais com maior compatibilidade com seu momento.',
                        'Responder Questionário',
                        '/questionario'
                    );
                    return;
                }
                listContainer.innerHTML = `<div class="pro-results-grid">${matchesData.map(p =>
                    window.PatientUI.createProCard(p, Boolean(p.isFavorited), formatImageUrl)
                ).join('')}</div>`;
                bindProCardActions(listContainer, async (psiId, fav) => {
                    matchesData = matchesData.map(m => Number(m.id) === Number(psiId) ? { ...m, isFavorited: fav } : m);
                    await reloadFavoritesOnly();
                    updateTabBadges();
                });
            } else if (currentTab === 'favorites') {
                if (favoritesData.length === 0) {
                    listContainer.innerHTML = renderEmptyState(
                        '⭐',
                        'Nenhum favorito salvo',
                        'Toque no coração nos seus matches ou na página de um psicólogo para guardá-lo aqui.',
                        'Explorar Psicólogos',
                        '/questionario'
                    );
                    return;
                }
                listContainer.innerHTML = `<div class="pro-results-grid">${favoritesData.map(p =>
                    window.PatientUI.createProCard(p, true, formatImageUrl)
                ).join('')}</div>`;
                bindProCardActions(listContainer, async (psiId, fav) => {
                    matchesData = matchesData.map(m => Number(m.id) === Number(psiId) ? { ...m, isFavorited: fav } : m);
                    await reloadFavoritesOnly();
                    renderActiveTab();
                });
            } else {
                if (reviewsData.length === 0) {
                    listContainer.innerHTML = renderEmptyState(
                        '💬',
                        'Nenhuma avaliação enviada',
                        'Quando você avaliar um profissional na página dele, o histórico aparecerá aqui.',
                        '',
                        ''
                    );
                    return;
                }
                listContainer.innerHTML = reviewsData.map(r =>
                    window.PatientUI.createReviewCard(r, formatImageUrl)
                ).join('');
            }
        }

        async function reloadFavoritesOnly() {
            try {
                const favRes = await patientApiFetch('/api/patients/favorites');
                if (favRes.ok) {
                    const data = await favRes.json();
                    favoritesData = Array.isArray(data) ? data : [];
                }
            } catch (_) {}
        }

        tabButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                currentTab = btn.dataset.tab;
                renderActiveTab();
            });
        });

        try {
            const [matchRes, favRes, revRes] = await Promise.all([
                patientApiFetch('/api/psychologists/matches').then(r => r.ok ? r.json() : { results: [] }).catch(() => ({ results: [] })),
                patientApiFetch('/api/patients/favorites').then(r => r.ok ? r.json() : []).catch(() => []),
                patientApiFetch('/api/patients/me/reviews').then(r => r.ok ? r.json() : []).catch(() => [])
            ]);

            favoritesData = Array.isArray(favRes) ? favRes : [];
            const favSet = new Set(favoritesData.map(f => Number(f.id)));

            const rawMatches = Array.isArray(matchRes) ? matchRes : (matchRes.results || []);
            matchesData = rawMatches.map(m => ({
                ...m,
                isFavorited: Boolean(m.isFavorited) || favSet.has(Number(m.id))
            }));

            reviewsData = Array.isArray(revRes) ? revRes : [];
            renderActiveTab();
        } catch (err) {
            console.error('Erro ao carregar conexões:', err);
            listContainer.innerHTML = '<p style="text-align:center; color:#e63946;">Erro ao carregar conexões.</p>';
        }
    }

    async function inicializarMatches() {
        const matchesGrid = document.getElementById('matches-grid');
        if (!matchesGrid) return;
        matchesGrid.className = 'pro-results-grid';

        try {
            const [res, favRes] = await Promise.all([
                patientApiFetch('/api/psychologists/matches'),
                patientApiFetch('/api/patients/favorites').catch(() => null)
            ]);
            if (!res.ok) throw new Error('Falha ao carregar matches.');
            const responseData = await res.json();
            const favList = favRes && favRes.ok ? await favRes.json() : [];
            const favSet = new Set((Array.isArray(favList) ? favList : []).map(f => Number(f.id)));
            const psychologists = (Array.isArray(responseData) ? responseData : (responseData.results || [])).map(p => ({
                ...p,
                isFavorited: Boolean(p.isFavorited) || favSet.has(Number(p.id))
            }));

            const emptyState = document.getElementById('favoritos-vazio');
            if (psychologists.length === 0) {
                if (emptyState) emptyState.classList.remove('hidden');
                matchesGrid.innerHTML = '';
                return;
            }
            if (emptyState) emptyState.classList.add('hidden');
            matchesGrid.innerHTML = psychologists.map(pro => window.PatientUI.createProCard(pro, pro.isFavorited, formatImageUrl)).join('');
            bindProCardActions(matchesGrid);
        } catch (error) {
            matchesGrid.innerHTML = `<p style="color:#e63946; text-align:center;">Erro ao carregar profissionais: ${error.message}</p>`;
        }
    }

    async function inicializarFavoritos() {
        const favoritosGrid = document.getElementById('favoritos-grid');
        const favoritosVazio = document.getElementById('favoritos-vazio');
        if (!favoritosGrid || !favoritosVazio) return;

        try {
            const response = await patientApiFetch('/api/patients/favorites');
            if (!response.ok) throw new Error(`Status ${response.status}`);
            const favorites = await response.json();

            if (!Array.isArray(favorites) || favorites.length === 0) {
                favoritosGrid.classList.add('hidden');
                favoritosVazio.classList.remove('hidden');
            } else {
                favoritosGrid.classList.remove('hidden');
                favoritosVazio.classList.add('hidden');
                favoritosGrid.className = 'pro-results-grid';
                favoritosGrid.innerHTML = favorites.map(pro => window.PatientUI.createProCard(pro, true, formatImageUrl)).join('');
                bindProCardActions(favoritosGrid, () => inicializarFavoritos());
            }
        } catch (error) {
            favoritosGrid.innerHTML = `<p style="color: #e63946; text-align: center;">Erro ao carregar seus favoritos.</p>`;
            favoritosVazio.classList.add('hidden');
        }
    }

    async function inicializarAvaliacoes() {
        const container = document.getElementById('reviews-list-container');
        const emptyState = document.getElementById('reviews-empty-state');
        if (!container || !emptyState) return;

        try {
            const response = await patientApiFetch('/api/patients/me/reviews');
            if (!response.ok) throw new Error('Falha ao buscar avaliações.');
            const reviews = await response.json();

            if (!Array.isArray(reviews) || reviews.length === 0) {
                container.classList.add('hidden');
                emptyState.classList.remove('hidden');
            } else {
                container.classList.remove('hidden');
                emptyState.classList.add('hidden');
                container.innerHTML = reviews.map(r => window.PatientUI.createReviewCard(r, formatImageUrl)).join('');
            }
        } catch (error) {
            container.innerHTML = '<p style="color: #e63946;">Erro ao carregar suas avaliações.</p>';
            emptyState.classList.add('hidden');
        }
    }

    function inicializarAjustesHub() {
        const cardLogout = document.getElementById('btn-ajustes-sair');
        if (cardLogout) {
            cardLogout.addEventListener('click', (e) => {
                e.preventDefault();
                window.patientLogout();
            });
        }
    }

    function inicializarMinhaConta() {
        const formDados = document.getElementById('form-dados-pessoais');
        const formSenha = document.getElementById('form-senha');
        if (!formDados || !formSenha) return;

        const nomeInput = document.getElementById('nome-paciente');
        const emailInput = document.getElementById('email-paciente');
        const btnDados = formDados.querySelector('button[type="submit"]');

        if (patientData) {
            if (nomeInput && patientData.nome) nomeInput.value = patientData.nome;
            if (emailInput && patientData.email) emailInput.value = patientData.email;
        }

        const photoPreview = document.getElementById('account-profile-photo-preview');
        const photoTrigger = document.getElementById('account-photo-trigger');
        const photoInput = document.getElementById('account-photo-input');

        if (patientData && patientData.fotoUrl && photoPreview) {
            photoPreview.src = formatImageUrl(patientData.fotoUrl);
        }

        if (photoTrigger && photoInput) {
            photoTrigger.onclick = () => photoInput.click();
            photoInput.onclick = (e) => e.stopPropagation();

            photoInput.onchange = async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                if (file.size > 10 * 1024 * 1024) {
                    return showToast('Arquivo muito grande. Limite máximo: 10MB.', 'error');
                }
                const fd = new FormData();
                fd.append('foto', file);
                showToast('Enviando foto...', 'info');
                try {
                    const res = await patientApiFetch('/api/patients/me/foto', {
                        method: 'POST',
                        body: fd
                    });
                    if (!res.ok) throw new Error();
                    const d = await res.json();
                    if (patientData) patientData.fotoUrl = d.fotoUrl;
                    localStorage.setItem('Yelo_user_photo', d.fotoUrl);
                    updateSidebarUserInfo(patientData);
                    if (photoPreview) photoPreview.src = formatImageUrl(d.fotoUrl);
                    showToast('Foto atualizada com sucesso!', 'success');
                } catch (_) {
                    showToast('Erro ao atualizar foto.', 'error');
                } finally {
                    photoInput.value = '';
                }
            };
        }

        formDados.addEventListener('submit', async (e) => {
            e.preventDefault();
            const originalText = btnDados.textContent;
            btnDados.disabled = true;
            btnDados.textContent = 'Salvando...';

            try {
                const response = await patientApiFetch('/api/patients/me', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        nome: nomeInput.value.trim(),
                        email: emailInput.value.trim()
                    })
                });

                const result = await response.json();
                if (!response.ok) throw new Error(result.error || 'Erro ao atualizar dados.');

                showToast(result.message || 'Dados atualizados com sucesso!', 'success');
                if (patientData) {
                    patientData.nome = nomeInput.value.trim();
                    patientData.email = emailInput.value.trim();
                }
                localStorage.setItem('Yelo_user_name', nomeInput.value.trim());
                updateSidebarUserInfo(patientData);
            } catch (error) {
                showToast(error.message || 'Erro ao atualizar dados.', 'error');
            } finally {
                btnDados.disabled = false;
                btnDados.textContent = originalText;
            }
        });

        formSenha.addEventListener('submit', async (e) => {
            e.preventDefault();
            const senhaAtual = document.getElementById('senha-atual').value;
            const novaSenha = document.getElementById('nova-senha').value;

            try {
                const response = await patientApiFetch('/api/patients/me/password', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        senha_atual: senhaAtual,
                        nova_senha: novaSenha
                    })
                });
                const result = await response.json();
                if (!response.ok) throw new Error(result.error || 'Erro ao alterar senha.');
                showToast(result.message || 'Senha alterada com sucesso!', 'success');
                formSenha.reset();
            } catch (error) {
                showToast(error.message || 'Erro ao alterar senha.', 'error');
            }
        });

        window.handlePatientGoogleLinkResponse = async function(response) {
            try {
                const res = await patientApiFetch('/api/patients/me/link-google', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ token: response.credential })
                });
                const data = await res.json();
                if (res.ok) {
                    showToast('Conta do Google vinculada com sucesso!', 'success');
                    const lc = document.getElementById('patient-google-link-container');
                    const lm = document.getElementById('patient-google-linked-message');
                    if (lc) lc.style.display = 'none';
                    if (lm) lm.style.display = 'flex';
                    if (patientData) patientData.googleId = data.googleId;
                } else {
                    showToast(data.error || 'Erro ao vincular conta.', 'error');
                }
            } catch (_) {
                showToast('Erro de conexão ao tentar vincular o Google.', 'error');
            }
        };

        const btnExcluir = document.getElementById('btn-excluir-conta');
        const modalExclusao = document.getElementById('modal-exclusao-conta');
        const btnCancelar = document.getElementById('btn-cancelar-exclusao');
        const btnConfirmar = document.getElementById('btn-confirmar-exclusao');
        const inputSenhaExclusao = document.getElementById('senha-exclusao');

        if (patientData && patientData.googleId) {
            const labelSenha = document.getElementById('label-senha-exclusao');
            const descSenha = document.getElementById('desc-senha-exclusao');
            if (labelSenha) labelSenha.innerHTML = '<span style="color: #c53030;">Confirme sua exclusão</span>';
            if (descSenha) descSenha.style.display = 'block';
            if (inputSenhaExclusao) {
                inputSenhaExclusao.type = 'text';
                inputSenhaExclusao.placeholder = 'Digite EXCLUIR ou sua senha';
            }
            const linkContainer = document.getElementById('patient-google-link-container');
            const linkedMsg = document.getElementById('patient-google-linked-message');
            if (linkContainer && linkedMsg) {
                linkContainer.style.display = 'none';
                linkedMsg.style.display = 'flex';
            }
        }

        if (btnExcluir && modalExclusao) {
            btnExcluir.addEventListener('click', (e) => {
                e.preventDefault();
                modalExclusao.style.setProperty('display', 'flex', 'important');
                if (inputSenhaExclusao) {
                    inputSenhaExclusao.value = '';
                    setTimeout(() => inputSenhaExclusao.focus(), 100);
                }
            });

            const fecharModal = () => { modalExclusao.style.setProperty('display', 'none', 'important'); };
            if (btnCancelar) btnCancelar.addEventListener('click', (e) => { e.preventDefault(); fecharModal(); });
            modalExclusao.addEventListener('click', (e) => { if (e.target === modalExclusao) fecharModal(); });

            if (btnConfirmar) btnConfirmar.addEventListener('click', async (e) => {
                e.preventDefault();
                const senha = inputSenhaExclusao ? inputSenhaExclusao.value : '';
                if (!senha) return showToast('Por favor, digite sua senha ou EXCLUIR.', 'error');

                try {
                    btnConfirmar.textContent = 'Excluindo...';
                    btnConfirmar.disabled = true;

                    const response = await patientApiFetch('/api/patients/me', {
                        method: 'DELETE',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ senha })
                    });
                    const result = await response.json();
                    if (response.ok) {
                        showToast(result.message || 'Conta excluída.', 'success');
                        setTimeout(() => executeLogout(), 1200);
                    } else {
                        showToast(result.error || 'Erro ao excluir conta.', 'error');
                        btnConfirmar.textContent = 'Excluir Conta';
                        btnConfirmar.disabled = false;
                    }
                } catch (_) {
                    showToast('Erro de conexão.', 'error');
                    btnConfirmar.textContent = 'Excluir Conta';
                    btnConfirmar.disabled = false;
                }
            });
        }
    }

    // -----------------------------------------------------
    // 4. ROTEADOR INTERNO DO DASHBOARD
    // -----------------------------------------------------
    window.loadPage = function(pageUrl, opts = {}) {
        if (!pageUrl) return;
        const cleanUrl = pageUrl.split('?')[0];

        window.appHistory = window.appHistory || [];
        window.appForwardHistory = window.appForwardHistory || [];
        if (!window.isHistoryNav && window.appHistory[window.appHistory.length - 1] !== cleanUrl) {
            window.appHistory.push(cleanUrl);
            window.appForwardHistory = [];
        }
        window.isHistoryNav = false;

        sessionStorage.setItem('yelo_last_patient_page', cleanUrl);

        const fetchUrl = cleanUrl.startsWith('/') ? cleanUrl : `/patient/${cleanUrl}`;
        fetch(fetchUrl + `?v=${Date.now()}`)
            .then(response => response.ok ? response.text() : Promise.reject(`Arquivo não encontrado: ${cleanUrl}`))
            .then(html => {
                mainContent.innerHTML = html;
                updateActiveNav(cleanUrl);

                if (cleanUrl.includes('patient_visao_geral.html')) {
                    inicializarVisaoGeral();
                } else if (cleanUrl.includes('patient_conexoes_hub.html')) {
                    inicializarConexoesHub(opts.tab || 'matches');
                } else if (cleanUrl.includes('patient_ajustes_hub.html')) {
                    inicializarAjustesHub();
                } else if (cleanUrl.includes('patient_matches.html')) {
                    inicializarMatches();
                } else if (cleanUrl.includes('patient_avaliacoes.html')) {
                    inicializarAvaliacoes();
                } else if (cleanUrl.includes('patient_favoritos.html')) {
                    inicializarFavoritos();
                } else if (cleanUrl.includes('patient_minha_conta.html')) {
                    inicializarMinhaConta();
                }

                const bottomNav = document.querySelector('.mobile-bottom-nav');
                if (bottomNav && window.innerWidth <= 992) {
                    bottomNav.classList.remove('nav-hidden');
                }
                const scrollArea = document.querySelector('.dashboard-main');
                if (scrollArea) scrollArea.scrollTop = 0;
            })
            .catch(error => {
                mainContent.innerHTML = `<div class="widget" style="text-align:center; padding:40px;"><h3 style="color:#1B4332; border:none;">Erro ao carregar página</h3><p style="color:#666;">Tente atualizar o navegador.</p></div>`;
                console.error(error);
            });
    };

    function initializeDashboard() {
        const loader = document.getElementById('global-loader');
        if (loader) {
            loader.style.opacity = '0';
            setTimeout(() => loader.style.display = 'none', 400);
        }
        const dashboardContainer = document.getElementById('dashboard-container');
        if (dashboardContainer) dashboardContainer.style.display = 'flex';

        bindLogoutModal();

        // Upload de foto na Sidebar
        const sidebarTrigger = document.getElementById('sidebar-photo-trigger');
        const sidebarInput = document.getElementById('sidebar-photo-input');
        if (sidebarTrigger && sidebarInput) {
            sidebarTrigger.onclick = () => sidebarInput.click();
            sidebarInput.onclick = (e) => e.stopPropagation();
            sidebarInput.onchange = async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                if (file.size > 10 * 1024 * 1024) {
                    sidebarInput.value = '';
                    return showToast('Arquivo muito grande. Limite máximo: 10MB.', 'error');
                }
                const fd = new FormData();
                fd.append('foto', file);
                showToast('Enviando foto...', 'info');
                try {
                    const res = await patientApiFetch('/api/patients/me/foto', { method: 'POST', body: fd });
                    if (!res.ok) throw new Error();
                    const d = await res.json();
                    if (patientData) patientData.fotoUrl = d.fotoUrl;
                    localStorage.setItem('Yelo_user_photo', d.fotoUrl);
                    updateSidebarUserInfo(patientData);
                    showToast('Foto atualizada!', 'success');
                } catch (_) {
                    showToast('Erro ao atualizar foto.', 'error');
                } finally {
                    sidebarInput.value = '';
                }
            };
        }

        // Logout Sidebar e Mobile Header
        const logoutLink = document.getElementById('btn-logout');
        if (logoutLink) {
            logoutLink.addEventListener('click', (e) => {
                e.preventDefault();
                window.patientLogout();
            });
        }
        const mobileHeaderLogout = document.getElementById('mobile-header-logout');
        if (mobileHeaderLogout) {
            mobileHeaderLogout.addEventListener('click', (e) => {
                e.preventDefault();
                window.patientLogout();
            });
        }

        // Navegação Sidebar
        document.querySelectorAll('.sidebar-nav a[data-page]').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const page = link.getAttribute('data-page');
                if (page) window.loadPage(page);
            });
        });

        // Navegação Bottom Nav Mobile (chama loadPage diretamente sem depender da sidebar)
        document.querySelectorAll('.bottom-nav-item[data-target-page]').forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                const targetPage = item.getAttribute('data-target-page');
                if (targetPage) {
                    window.loadPage(targetPage);
                }
            });
        });

        // Navegação por cards com data-page-target
        mainContent.addEventListener('click', (e) => {
            const targetCard = e.target.closest('[data-page-target]');
            if (targetCard) {
                e.preventDefault();
                const page = targetCard.getAttribute('data-page-target');
                const tab = targetCard.getAttribute('data-tab') || undefined;
                if (page) window.loadPage(page, { tab });
            }
        });

        // Bottom Sheet de Conta no Mobile
        const accountSheetOverlay = document.getElementById('account-sheet-overlay');
        const accountSheet = document.querySelector('.account-sheet');
        const closeSheetBtn = document.getElementById('close-account-sheet');
        const openSheet = (e) => {
            if (e) e.stopPropagation();
            if (accountSheetOverlay && accountSheet) {
                accountSheetOverlay.classList.add('active');
                setTimeout(() => accountSheet.classList.add('active'), 10);
            }
        };
        const closeSheet = () => {
            if (accountSheet) accountSheet.classList.remove('active');
            if (accountSheetOverlay) setTimeout(() => accountSheetOverlay.classList.remove('active'), 300);
        };

        const avatarTrigger = document.getElementById('mobile-avatar-trigger');
        const pillTrigger = document.getElementById('mobile-pill-trigger');
        if (avatarTrigger) avatarTrigger.addEventListener('click', openSheet);
        if (pillTrigger) pillTrigger.addEventListener('click', openSheet);
        if (closeSheetBtn) closeSheetBtn.addEventListener('click', closeSheet);
        if (accountSheetOverlay) {
            accountSheetOverlay.addEventListener('click', (e) => {
                if (e.target === accountSheetOverlay) closeSheet();
            });
        }
        document.querySelectorAll('.sheet-link[data-page]').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const page = link.getAttribute('data-page');
                closeSheet();
                if (page) window.loadPage(page);
            });
        });
        const btnLogoutSheet = document.getElementById('btn-logout-sheet');
        if (btnLogoutSheet) {
            btnLogoutSheet.addEventListener('click', () => {
                closeSheet();
                window.patientLogout();
            });
        }

        // Smart Scroll Bottom Nav Mobile
        const scrollableContent = document.querySelector('.dashboard-main');
        const bottomNav = document.querySelector('.mobile-bottom-nav');
        if (window.innerWidth <= 992 && scrollableContent && bottomNav) {
            bottomNav.addEventListener('click', () => bottomNav.classList.remove('nav-hidden'));
            let lastScrollY = scrollableContent.scrollTop;
            scrollableContent.addEventListener('scroll', () => {
                const currentScrollY = scrollableContent.scrollTop;
                if (currentScrollY > lastScrollY && currentScrollY > 100) bottomNav.classList.add('nav-hidden');
                else if (currentScrollY < lastScrollY) bottomNav.classList.remove('nav-hidden');
                lastScrollY = currentScrollY <= 0 ? 0 : currentScrollY;
            }, { passive: true });
        }

        if (window.setupPullToRefresh) window.setupPullToRefresh();
        if (window.setupSwipeNavigation) window.setupSwipeNavigation();

        // Carrega última página salva ou Visão Geral
        const initialPage = sessionStorage.getItem('yelo_last_patient_page') || 'patient_visao_geral.html';
        window.loadPage(initialPage);
    }

    fetchPatientData();
});
