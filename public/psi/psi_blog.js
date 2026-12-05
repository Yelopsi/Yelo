// Arquivo: psi_blog.js
// Módulo responsável pelo gerenciamento de Artigos (Blog) do Psicólogo

(function() {
    // Variáveis locais para gerenciar os eventos do formulário de forma limpa
    let blogTitleInputHandler = null;
    let blogCancelHandler = null;
    let blogSubmitHandler = null;
    let quill = null;

    window.inicializarBlog = function(preFetchedData = null) {
        const API_BASE_URL = (typeof window.API_BASE_URL !== 'undefined') ? window.API_BASE_URL : 'http://localhost:3001';
        let currentPage = 1;
        const ARTICLES_LIMIT = 3; // Limite de artigos por página
        const loadMoreBtn = document.getElementById('btn-load-more-articles');
        let blogQuota = {
            loaded: false,
            canPublishToday: true,
            nextPublishDateBr: null,
            draftCount: 0,
            scheduledCount: 0,
            publishedCount: 0,
            totalCount: 0,
            scheduledDates: []
        };
        let lastRenderedPosts = [];
        let activeFilter = 'all';
        let publishMode = 'now'; // 'now' | 'scheduled' | 'draft'
        let editingPostOriginalStatus = null;

        function getBrtYmd(dateInput = new Date()) {
            const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
            if (Number.isNaN(d.getTime())) return '';
            try {
                return new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'America/Sao_Paulo',
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit'
                }).format(d);
            } catch (_) {
                return d.toISOString().slice(0, 10);
            }
        }

        function addDaysBrtYmd(days = 1) {
            const base = getBrtYmd(new Date());
            const [y, m, d] = base.split('-').map(Number);
            const target = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
            return getBrtYmd(target);
        }

        function getNextMondayBrtYmd() {
            const base = getBrtYmd(new Date());
            const [y, m, d] = base.split('-').map(Number);
            const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
            const day = dt.getUTCDay(); // 0=dom, 1=seg
            const diff = day === 1 ? 7 : ((8 - day) % 7 || 7);
            dt.setUTCDate(dt.getUTCDate() + diff);
            return getBrtYmd(dt);
        }

        function formatScheduleBr(ymd, hm = '09:00') {
            if (!ymd || !ymd.includes('-')) return '';
            const [y, m, d] = ymd.split('-');
            return `${d}/${m}/${y} às ${hm || '09:00'}`;
        }

        function formatScheduleShortBr(ymd, hm = '09:00') {
            if (!ymd || !ymd.includes('-')) return '';
            const [, m, d] = ymd.split('-');
            return `${d}/${m} às ${hm || '09:00'}`;
        }

        function getPostScheduledValue(post) {
            return (post && (post.scheduledFor || post.scheduled_for || post.scheduled_at)) || null;
        }

        function escapeHtml(str) {
            return String(str == null ? '' : str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        function atualizarAvisoModal({ isEditing = false, isDraftPost = false, isScheduledPost = false, postStatus = null } = {}) {
            const submitBtn = document.getElementById('btn-salvar-artigo');
            const publishBox = document.getElementById('blog-publish-mode-box');
            const modeSelector = document.getElementById('blog-mode-selector');
            const boxLabel = document.getElementById('blog-publish-box-label');
            const boxSub = document.getElementById('blog-publish-box-sub');
            const modeNowBtn = document.querySelector('.blog-mode-btn[data-publish-mode="now"]');
            const modeDraftBtn = document.querySelector('.blog-mode-btn[data-publish-mode="draft"]');
            const modeNowHint = document.getElementById('mode-now-hint');
            const nextBr = blogQuota.nextPublishDateBr || 'amanhã';

            const isPublishedEdit = isEditing && postStatus === 'published';
            const isLegacyDraftEdit = isEditing && postStatus === 'draft';

            if (publishBox) {
                publishBox.style.display = isPublishedEdit ? 'none' : 'block';
            }

            if (modeNowBtn) {
                modeNowBtn.style.display = blogQuota.canPublishToday ? 'flex' : 'none';
                modeNowBtn.disabled = !blogQuota.canPublishToday;
            }
            if (modeDraftBtn) {
                modeDraftBtn.style.display = isLegacyDraftEdit ? 'flex' : 'none';
            }
            if (modeNowHint) {
                modeNowHint.textContent = 'Entra no ar imediatamente';
            }

            const isScheduleOnlyToday = !blogQuota.canPublishToday && !isLegacyDraftEdit;
            if (modeSelector) {
                modeSelector.style.display = isScheduleOnlyToday ? 'none' : 'grid';
            }
            if (boxLabel && boxSub) {
                if (isScheduleOnlyToday) {
                    boxLabel.textContent = '🗓️ Agendar publicação automática';
                    boxSub.textContent = `Você já publicou hoje (1 post/dia). Escolha abaixo uma data a partir de ${nextBr} para publicar automaticamente.`;
                } else {
                    boxLabel.textContent = 'Quando publicar?';
                    boxSub.textContent = 'Você pode publicar até 1 post por dia. Publique agora ou agende para outra data.';
                }
            }

            if (isPublishedEdit) {
                if (submitBtn) submitBtn.textContent = 'Salvar Alterações';
                return;
            }

            sincronizarUiModoPublicacao();
        }

        function setDefaultScheduleInputs(force = false) {
            const dateInput = document.getElementById('blog-schedule-date');
            const timeInput = document.getElementById('blog-schedule-time');
            const minDate = blogQuota.canPublishToday ? getBrtYmd(new Date()) : addDaysBrtYmd(1);
            if (dateInput) {
                dateInput.min = minDate;
                if (force || !dateInput.value || dateInput.value < minDate) {
                    dateInput.value = addDaysBrtYmd(1);
                }
            }
            if (timeInput && (force || !timeInput.value)) {
                timeInput.value = '09:00';
            }
        }

        function validarFeedbackAgendamento() {
            const feedbackEl = document.getElementById('blog-schedule-feedback');
            const dateInput = document.getElementById('blog-schedule-date');
            const timeInput = document.getElementById('blog-schedule-time');
            if (!feedbackEl || !dateInput || !timeInput) return true;

            const ymd = dateInput.value;
            const hm = timeInput.value || '09:00';
            feedbackEl.classList.remove('is-warning', 'is-error');

            if (!ymd) {
                feedbackEl.classList.add('is-error');
                feedbackEl.textContent = 'Selecione uma data para agendar a publicação.';
                return false;
            }

            const targetIso = `${ymd}T${hm}:00-03:00`;
            const targetMs = new Date(targetIso).getTime();
            if (Number.isNaN(targetMs) || targetMs <= Date.now()) {
                feedbackEl.classList.add('is-error');
                feedbackEl.textContent = 'Escolha uma data e horário futuros (Horário de Brasília).';
                return false;
            }

            const todayYmd = getBrtYmd(new Date());
            if (!blogQuota.canPublishToday && ymd === todayYmd) {
                feedbackEl.classList.add('is-warning');
                feedbackEl.textContent = '⚠️ Sua cota diária de hoje já foi usada. Escolha a partir de amanhã para publicar.';
                return false;
            }

            const editingId = String(document.getElementById('blog-id')?.value || '');
            const editingPost = lastRenderedPosts.find((p) => String(p.id) === editingId);
            const editingPostYmd = (editingPost && editingPost.status === 'scheduled' && getPostScheduledValue(editingPost))
                ? getBrtYmd(getPostScheduledValue(editingPost))
                : null;

            const conflictPost = lastRenderedPosts.find((p) => {
                if (String(p.id) === editingId) return false;
                if (p.status !== 'scheduled') return false;
                const val = getPostScheduledValue(p);
                return val ? getBrtYmd(val) === ymd : false;
            });

            const hasQuotaDateConflict = Array.isArray(blogQuota.scheduledDates)
                && blogQuota.scheduledDates.includes(ymd)
                && ymd !== editingPostYmd;

            if (conflictPost || hasQuotaDateConflict) {
                feedbackEl.classList.add('is-warning');
                const dateLabel = formatScheduleBr(ymd, hm).split(' às ')[0];
                feedbackEl.textContent = conflictPost
                    ? `⚠️ Você já tem o post "${conflictPost.titulo}" agendado para ${dateLabel}. Como o limite é 1 post/dia, escolha outra data.`
                    : `⚠️ Você já tem outro post agendado para ${dateLabel}. Como o limite é 1 post/dia, escolha outra data.`;
                return true;
            }

            feedbackEl.textContent = `✅ Tudo certo! O post entrará no ar automaticamente em ${formatScheduleBr(ymd, hm)} (Horário de Brasília).`;
            return true;
        }

        function sincronizarUiModoPublicacao() {
            const schedulePanel = document.getElementById('blog-schedule-panel');
            const submitBtn = document.getElementById('btn-salvar-artigo');
            const modeBtns = document.querySelectorAll('.blog-mode-btn');

            if (publishMode === 'now' && !blogQuota.canPublishToday) {
                publishMode = 'scheduled';
            }
            if (publishMode === 'draft' && editingPostOriginalStatus !== 'draft') {
                publishMode = blogQuota.canPublishToday ? 'now' : 'scheduled';
            }

            modeBtns.forEach((btn) => {
                const isActive = btn.dataset.publishMode === publishMode;
                btn.classList.toggle('active', isActive);
                btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
            });

            if (schedulePanel) {
                schedulePanel.style.display = publishMode === 'scheduled' ? 'block' : 'none';
            }

            if (publishMode === 'scheduled') {
                setDefaultScheduleInputs(false);
                validarFeedbackAgendamento();
            }

            if (submitBtn) {
                if (publishMode === 'scheduled') {
                    const ymd = document.getElementById('blog-schedule-date')?.value;
                    const hm = document.getElementById('blog-schedule-time')?.value || '09:00';
                    submitBtn.textContent = ymd
                        ? `🗓️ Agendar (${formatScheduleShortBr(ymd, hm)})`
                        : '🗓️ Agendar Post';
                } else if (publishMode === 'draft') {
                    submitBtn.textContent = '💾 Salvar Rascunho';
                } else {
                    submitBtn.textContent = editingPostOriginalStatus === 'published'
                        ? 'Salvar Alterações'
                        : '🚀 Publicar Post';
                }
            }
        }

        function atualizarContadoresFiltros(allPosts) {
            const counts = blogQuota.loaded
                ? {
                    all: blogQuota.totalCount,
                    published: blogQuota.publishedCount,
                    scheduled: blogQuota.scheduledCount,
                    draft: blogQuota.draftCount
                }
                : {
                    all: allPosts.length,
                    published: allPosts.filter((p) => p.status !== 'draft' && p.status !== 'scheduled').length,
                    scheduled: allPosts.filter((p) => p.status === 'scheduled').length,
                    draft: allPosts.filter((p) => p.status === 'draft').length
                };
            const draftPill = document.querySelector('#blog-status-filters .blog-filter-pill[data-filter="draft"]');
            if (draftPill) {
                draftPill.style.display = counts.draft > 0 ? 'inline-flex' : 'none';
            }
            if (activeFilter === 'draft' && counts.draft === 0) {
                activeFilter = 'all';
                document.querySelectorAll('#blog-status-filters .blog-filter-pill').forEach((p) => {
                    p.classList.toggle('active', p.dataset.filter === 'all');
                });
            }
            document.querySelectorAll('#blog-status-filters .pill-count').forEach((badge) => {
                const key = badge.dataset.countFor;
                if (key && Object.prototype.hasOwnProperty.call(counts, key)) {
                    badge.textContent = String(counts[key]);
                }
            });
        }

        async function carregarCotaPublicacao() {
            try {
                const res = await window.apiFetch(`${API_BASE_URL}/api/psychologists/me/posts/quota`);
                if (!res.ok) return;
                const data = await res.json();
                blogQuota = {
                    loaded: true,
                    canPublishToday: data.canPublishToday !== false,
                    nextPublishDateBr: data.nextPublishDateBr || null,
                    draftCount: Number(data.draftCount || 0),
                    scheduledCount: Number(data.scheduledCount || 0),
                    publishedCount: Number(data.publishedCount || 0),
                    totalCount: Number(data.totalCount || 0),
                    scheduledDates: Array.isArray(data.scheduledDates) ? data.scheduledDates : []
                };
                atualizarContadoresFiltros(lastRenderedPosts);
                if (lastRenderedPosts.some(p => p.status === 'draft' || p.status === 'scheduled')) {
                    renderizarLista(lastRenderedPosts, false);
                }
            } catch (_) {}
        }

        // Tenta achar os elementos cruciais
        const viewLista = document.getElementById('view-lista-artigos');
        const viewForm = document.getElementById('view-form-artigo');
        const containerLista = document.getElementById('lista-artigos-render');
        const form = document.getElementById('form-blog');
        const btnSalvar = document.getElementById('btn-salvar-artigo');
        
        // --- LIMITE DE CARACTERES DO TÍTULO (50) ---
        const inputTitulo = document.getElementById('blog-titulo');
        
        if (inputTitulo && !document.getElementById('contador-titulo-blog')) {
            inputTitulo.setAttribute('maxlength', '50');
            const contador = document.createElement('div');
            contador.id = 'contador-titulo-blog';
            contador.style.cssText = "font-size: 0.85rem; color: #666; text-align: right; margin-top: 4px;";
            contador.textContent = `${inputTitulo.value.length}/50 caracteres`;
            
            inputTitulo.parentNode.insertBefore(contador, inputTitulo.nextSibling);

            blogTitleInputHandler = function() {
                const atual = this.value.length;
                contador.textContent = `${atual}/50 caracteres`;
                if (atual >= 50) {
                    contador.style.color = "#e63946";
                    contador.style.fontWeight = "bold";
                } else {
                    contador.style.color = "#666";
                    contador.style.fontWeight = "normal";
                }
            };
            inputTitulo.addEventListener('input', blogTitleInputHandler);
        }

        // --- LÓGICA DE UPLOAD DE IMAGEM (BASE64 PREVIEW) ---
        const inputImagemUpload = document.getElementById('blog-imagem-upload');
        const imgText = document.getElementById('blog-imagem-text');
        const inputImagemHidden = document.getElementById('blog-imagem');
        const btnRemoveImagem = document.getElementById('btn-remove-imagem');

        if (inputImagemUpload) {
            inputImagemUpload.addEventListener('change', function(e) {
                const file = e.target.files[0];
                if (file) {
                    const mime = String(file.type || '').toLowerCase();
                    const ext = (file.name.split('.').pop() || '').toLowerCase();
                    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
                    const allowedExts = ['jpg', 'jpeg', 'png', 'webp'];
                    const isValidType = mime ? allowedMimes.includes(mime) : allowedExts.includes(ext);

                    if (!isValidType) {
                        window.showToast('Formato não suportado. Envie uma imagem JPG, PNG ou WebP.', 'error');
                        this.value = '';
                        if (imgText) imgText.textContent = '📎 Nenhuma imagem selecionada...';
                        if (btnRemoveImagem) btnRemoveImagem.style.display = 'none';
                        return;
                    }
                    if (file.size > 8 * 1024 * 1024) {
                        window.showToast('A imagem deve ter no máximo 8MB.', 'error');
                        this.value = '';
                        if (imgText) imgText.textContent = '📎 Nenhuma imagem selecionada...';
                        if (btnRemoveImagem) btnRemoveImagem.style.display = 'none';
                        return;
                    }
                    if (imgText) {
                        imgText.textContent = '📎 ';
                        const strong = document.createElement('strong');
                        strong.textContent = file.name;
                        imgText.appendChild(strong);
                    }
                    if (btnRemoveImagem) btnRemoveImagem.style.display = 'block';
                } else {
                    if (imgText) imgText.textContent = '📎 Nenhuma imagem selecionada...';
                    if (btnRemoveImagem) btnRemoveImagem.style.display = 'none';
                }
            });
        }

        if (btnRemoveImagem) {
            btnRemoveImagem.addEventListener('click', function(e) {
                e.preventDefault(); // Impede que o clique abra a janela de seleção de arquivo
                e.stopPropagation();
                if (inputImagemUpload) inputImagemUpload.value = '';
                if (inputImagemHidden) inputImagemHidden.value = '';
                if (imgText) imgText.innerHTML = '📎 Nenhuma imagem selecionada...';
                this.style.display = 'none';
            });
        }

        if (!viewLista || !viewForm || !form || !btnSalvar) {
            window.showToast("Erro ao carregar componentes da página. Atualize (F5).", "error");
            return;
        }

        // --- CARREGAR SUGESTÕES DE TEMAS ---
        const FALLBACK_SUGESTOES = [
            { name: "Relacionamentos e Afeto" },
            { name: "Carreira e Trabalho" },
            { name: "Ansiedade e Estresse" },
            { name: "Autoestima e Autoconhecimento" },
            { name: "Depressão e Desânimo" },
            { name: "Luto e Traumas" }
        ];

        function renderizarSugestoesNaTela(container, lista) {
            container.innerHTML = '';
            lista.slice(0, 3).forEach(tema => {
                const temaNome = tema.name || tema.topic || tema;
                if (!temaNome) return;
                const div = document.createElement('div');
                div.className = 'sugestao-item';
                div.textContent = `✍️ ${temaNome}`;
                div.title = `Clique para usar "${temaNome}" como inspiração ou título do seu novo post`;
                
                div.onclick = () => {
                    limparFormulario();
                    const inputTitulo = document.getElementById('blog-titulo');
                    if (inputTitulo) {
                        inputTitulo.value = temaNome;
                        inputTitulo.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                    const formTituloAcao = document.getElementById('form-titulo-acao');
                    if (formTituloAcao) formTituloAcao.textContent = "Novo Post";
                    publishMode = blogQuota.canPublishToday ? 'now' : 'scheduled';
                    editingPostOriginalStatus = null;
                    setDefaultScheduleInputs(true);
                    atualizarAvisoModal({ isEditing: false });
                    toggleView(true);
                };
                container.appendChild(div);
            });
        }

        async function carregarSugestoes() {
            const container = document.getElementById('lista-sugestoes-temas');
            if (!container) return;

            try {
                const res = await window.apiFetch(`${API_BASE_URL}/api/psychologists/me/stats?period=last90days`);
                if (res.ok) {
                    const stats = await res.json();
                    if (stats.topDemands && Array.isArray(stats.topDemands) && stats.topDemands.length > 0) {
                        renderizarSugestoesNaTela(container, stats.topDemands);
                        return;
                    }
                }
                renderizarSugestoesNaTela(container, FALLBACK_SUGESTOES);
            } catch (error) {
                console.warn("Usando sugestões de temas padrão:", error);
                renderizarSugestoesNaTela(container, FALLBACK_SUGESTOES);
            }
        }

        // --- Navegação ---
        const toggleView = (showForm) => {
            if (showForm) {
                viewForm.style.display = 'flex';
                setTimeout(() => document.getElementById('blog-titulo').focus(), 100);
            } else {
                viewForm.style.display = 'none';
            }
        };

        const setupBtn = (id, action) => {
            const btn = document.getElementById(id);
            if(btn) btn.onclick = action;
        };

        setupBtn('btn-novo-artigo', () => {
            limparFormulario();
            const formTitle = document.getElementById('form-titulo-acao');
            if (formTitle) formTitle.textContent = "Novo Post";
            publishMode = blogQuota.canPublishToday ? 'now' : 'scheduled';
            editingPostOriginalStatus = null;
            setDefaultScheduleInputs(true);
            atualizarAvisoModal({ isEditing: false });
            toggleView(true);
        });

        function limparFormulario() {
            const currentForm = document.getElementById('form-blog');
            if(currentForm) currentForm.reset(); 
            document.getElementById('blog-id').value = '';
            publishMode = blogQuota.canPublishToday ? 'now' : 'scheduled';
            editingPostOriginalStatus = null;
            setDefaultScheduleInputs(true);
            
            if (inputImagemHidden) inputImagemHidden.value = '';
            if (imgText) imgText.innerHTML = '📎 Nenhuma imagem selecionada...';
            if (inputImagemUpload) inputImagemUpload.value = '';
            const btnRemoveImagemLocal = document.getElementById('btn-remove-imagem');
            if (btnRemoveImagemLocal) btnRemoveImagemLocal.style.display = 'none';

            if (quill) quill.setText('');
            const contador = document.getElementById('contador-titulo-blog');
            if(contador) {
                contador.textContent = "0/50 caracteres";
                contador.style.color = "#666";
                contador.style.fontWeight = "normal";
            }
        }

        // --- CARREGAR ARTIGOS ---
        async function carregarArtigos(page = 1, append = false) {
            if (!append) containerLista.innerHTML = '<div style="text-align:center; padding:40px; color:#666;"><span style="font-size:2rem;">⏳</span><br>Carregando seus artigos...</div>';
            if (loadMoreBtn) { loadMoreBtn.textContent = 'Carregando...'; loadMoreBtn.disabled = true; }
            
            try {
                let posts;
                if (page === 1 && activeFilter === 'all' && preFetchedData) {
                    posts = await preFetchedData;
                    preFetchedData = null;
                } else {
                    const statusParam = activeFilter && activeFilter !== 'all' ? `&status=${encodeURIComponent(activeFilter)}` : '';
                    const res = await window.apiFetch(`${API_BASE_URL}/api/psychologists/me/posts?page=${page}&limit=${ARTICLES_LIMIT}${statusParam}`);
                    if (res.ok) posts = await res.json();
                    else throw new Error(`Erro no servidor: ${res.status}`);
                }

                if (!Array.isArray(posts)) posts = [];
                lastRenderedPosts = append ? lastRenderedPosts.concat(posts) : [...posts];
                let hasMore = posts.length === ARTICLES_LIMIT;
                renderizarLista(lastRenderedPosts, false);

                if (loadMoreBtn) {
                    const loadMoreWrapper = loadMoreBtn.closest('.load-more-wrapper');
                    if (hasMore) { 
                        loadMoreBtn.classList.remove('hidden'); 
                        loadMoreBtn.style.display = 'inline-flex'; 
                        if (loadMoreWrapper) loadMoreWrapper.style.display = 'block';
                    } else { 
                        loadMoreBtn.style.display = 'none'; 
                        if (loadMoreWrapper) loadMoreWrapper.style.display = 'none';
                    }
                }
            } catch (error) {
                if (!append) containerLista.innerHTML = `<div style="text-align:center; padding:30px; color:#d32f2f; background:#fff0f0; border-radius:8px;"><p><strong>Não foi possível carregar seus posts.</strong></p><p style="font-size:0.8rem;">Tente recarregar a página.</p></div>`;
            } finally {
                if (loadMoreBtn) { loadMoreBtn.textContent = 'Mostrar mais'; loadMoreBtn.disabled = false; }
            }
        }

        function renderizarLista(posts, append = false) {
            if (!append) containerLista.innerHTML = '';
            const allPosts = Array.isArray(posts) ? posts : [];
            atualizarContadoresFiltros(allPosts);

            const filteredPosts = allPosts.filter((p) => {
                if (activeFilter === 'published') return p.status !== 'draft' && p.status !== 'scheduled';
                if (activeFilter === 'scheduled') return p.status === 'scheduled';
                if (activeFilter === 'draft') return p.status === 'draft';
                return true;
            });

            if (filteredPosts.length === 0 && !append) {
                const emptyMessages = {
                    scheduled: {
                        icon: '🗓️',
                        title: 'Nenhum post agendado ainda.',
                        desc: 'Programe seus próximos artigos com antecedência para manter seu blog ativo todos os dias.',
                        cta: true
                    },
                    draft: {
                        icon: '📝',
                        title: 'Nenhum rascunho salvo.',
                        desc: 'Quando quiser escrever sem pressa, salve um rascunho para concluir depois.',
                        cta: true
                    },
                    published: {
                        icon: '📚',
                        title: 'Nenhum post publicado ainda.',
                        desc: 'Publique seu primeiro artigo para fortalecer sua presença clínica na Yelo.',
                        cta: true
                    },
                    all: {
                        icon: '📝',
                        title: 'Você ainda não tem posts publicados.',
                        desc: 'Compartilhar ideias e reflexões ajuda visitantes a conhecerem como você pensa e trabalha.',
                        cta: false
                    }
                };
                const msg = emptyMessages[activeFilter] || emptyMessages.all;
                containerLista.innerHTML = `
                    <div style="text-align:center; padding:50px 20px; color:#666; background:#f9f9f9; border-radius:16px; border: 1px dashed #e2e8e4;">
                        <p style="font-size:2.6rem; margin-bottom:10px;">${msg.icon}</p>
                        <h3 style="color:#1B4332; font-family: var(--font-titulos);">${msg.title}</h3>
                        <p style="max-width: 460px; margin: 0 auto 14px auto;">${msg.desc}</p>
                        ${msg.cta
                            ? `<button type="button" class="btn btn-principal empty-state-cta" style="border-radius: 50px; padding: 9px 20px;">+ Escrever Novo Post</button>`
                            : `<p>Clique em <strong>+ Escrever Novo Post</strong> acima para começar!</p>`}
                    </div>`;
                const emptyCta = containerLista.querySelector('.empty-state-cta');
                if (emptyCta) {
                    emptyCta.onclick = () => {
                        limparFormulario();
                        publishMode = (activeFilter === 'scheduled' || !blogQuota.canPublishToday) ? 'scheduled' : 'now';
                        atualizarAvisoModal({ isEditing: false });
                        toggleView(true);
                    };
                }
                return;
            }
            if (!filteredPosts.length) return;

            filteredPosts.forEach(post => {
                const div = document.createElement('div');
                div.className = 'artigo-item';
                const isScheduled = post.status === 'scheduled';
                const isDraftOnly = post.status === 'draft';
                const isUnpublished = isDraftOnly || isScheduled;
                const nextBr = blogQuota.nextPublishDateBr || 'amanhã';
                div.title = isUnpublished ? 'Clique para editar ou alterar a programação' : 'Clique para ver o post público';
                
                const dataStr = post.created_at || post.createdAt || new Date();
                const dataF = new Date(dataStr).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
                const safeTitulo = escapeHtml(post.titulo);
                const safeNextBr = escapeHtml(nextBr);

                const rawSchedVal = getPostScheduledValue(post);
                const scheduledDateObj = rawSchedVal ? new Date(rawSchedVal) : null;
                const scheduledYmd = scheduledDateObj && !Number.isNaN(scheduledDateObj.getTime()) ? getBrtYmd(scheduledDateObj) : '';
                const scheduledHm = scheduledDateObj && !Number.isNaN(scheduledDateObj.getTime())
                    ? scheduledDateObj.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false })
                    : '09:00';
                const scheduledLabel = scheduledYmd ? escapeHtml(formatScheduleBr(scheduledYmd, scheduledHm)) : safeNextBr;

                let statusBadgeHtml = '';
                if (isScheduled) {
                    statusBadgeHtml = `<span style="display: inline-block; background: #fffbeb; border: 1px solid #fde68a; color: #b45309; font-size: 0.78rem; font-weight: 700; padding: 3px 10px; border-radius: 999px; margin-bottom: 8px;">🗓️ Agendado para ${scheduledLabel}</span>`;
                } else if (isDraftOnly) {
                    statusBadgeHtml = blogQuota.canPublishToday
                        ? `<span style="display: inline-block; background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; font-size: 0.78rem; font-weight: 700; padding: 3px 10px; border-radius: 999px; margin-bottom: 8px;">📝 Rascunho salvo • Pronto para publicar</span>`
                        : `<span style="display: inline-block; background: #fffbeb; border: 1px solid #fde68a; color: #b45309; font-size: 0.78rem; font-weight: 700; padding: 3px 10px; border-radius: 999px; margin-bottom: 8px;">📝 Salvo como rascunho • Libera em ${safeNextBr}</span>`;
                }

                const metaDateText = isScheduled
                    ? `⏰ Publicação programada automaticamente em ${scheduledLabel}`
                    : (isDraftOnly
                        ? (blogQuota.canPublishToday
                            ? '✨ Disponível para publicação hoje'
                            : `⏳ Aguardando sua publicação a partir de ${safeNextBr}`)
                        : `📅 ${dataF}`);

                const likesHtml = isUnpublished
                    ? ''
                    : `<span style="display: flex; align-items: center; gap: 5px; color: #e63946; font-weight: bold;" title="Total de leitores que curtiram">
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M8 1.314C12.438-3.248 23.534 4.735 8 15-7.534 4.736 3.562-3.248 8 1.314z"/></svg>
                                ${post.curtidas || 0}
                            </span>`;

                const publishBtnHtml = isUnpublished
                    ? (blogQuota.canPublishToday
                        ? `<button class="btn-acao btn-publicar" title="Publicar no Blog agora">🚀 <span>Publicar agora</span></button>`
                        : `<button class="btn-acao btn-publicar-locked" title="Disponível a partir de ${safeNextBr}">⏳ <span>Libera em ${safeNextBr}</span></button>`)
                    : '';

                const rescheduleBtnHtml = isUnpublished
                    ? `<button class="btn-acao btn-reagendar" title="${isScheduled ? 'Alterar data/hora do agendamento' : 'Agendar data para este rascunho'}">🗓️ <span>${isScheduled ? 'Reagendar' : 'Agendar'}</span></button>`
                    : '';

                div.innerHTML = `
                    <div style="flex: 1;">
                        ${statusBadgeHtml}
                        <strong style="font-size:1.2rem; color:#1B4332; display:block; margin-bottom:8px;">${safeTitulo}</strong>
                        <div style="display: flex; align-items: center; gap: 20px; font-size:0.85rem; color:#666;">
                            <span style="display: flex; align-items: center; gap: 5px;">${metaDateText}</span>
                            ${likesHtml}
                        </div>
                    </div>
                    <div class="btn-acoes-grupo">
                        ${publishBtnHtml}
                        ${rescheduleBtnHtml}
                        <button class="btn-acao btn-editar" title="Editar Post">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path><path d="M15 5l4 4"></path><path d="M5 15l4 4"></path><path d="M3.5 16.5l4 4"></path></svg>
                            <span>Editar</span>
                        </button>
                        <button class="btn-acao btn-excluir" title="Excluir Post">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
                            <span>Excluir</span>
                        </button>
                    </div>
                `;

                const btnPublicar = div.querySelector('.btn-publicar');
                if (btnPublicar) {
                    btnPublicar.onclick = () => {
                        if (typeof window.abrirModalConfirmacaoPersonalizado === 'function') {
                            window.abrirModalConfirmacaoPersonalizado(
                                'Publicar Post Agora',
                                `Deseja publicar o artigo "<strong>${safeTitulo}</strong>" no Blog Yelo agora?`,
                                () => publicarArtigoSalvo(post.id)
                            );
                        } else {
                            publicarArtigoSalvo(post.id);
                        }
                    };
                }

                const btnReagendar = div.querySelector('.btn-reagendar');
                if (btnReagendar) {
                    btnReagendar.onclick = () => carregarParaEdicao(post, { forceScheduleMode: true });
                }

                const btnPublicarLocked = div.querySelector('.btn-publicar-locked');
                if (btnPublicarLocked) {
                    btnPublicarLocked.onclick = () => {
                        window.showToast(`Você já publicou seu artigo de hoje. Você pode agendá-lo ou publicar manualmente a partir de ${nextBr}.`, 'info');
                    };
                }

                div.querySelector('.btn-editar').onclick = () => carregarParaEdicao(post);
                div.querySelector('.btn-excluir').onclick = () => {
                    window.abrirModalConfirmacaoPersonalizado(
                        'Excluir Post',
                        `Tem certeza que deseja apagar o post "<strong>${safeTitulo}</strong>"?<br>Essa ação não pode ser desfeita.`,
                        () => deletarArtigo(post.id)
                    );
                };
                div.style.cursor = 'pointer';
                div.addEventListener('click', (e) => {
                    if (e.target.closest('.btn-acao')) return;
                    if (isUnpublished) {
                        carregarParaEdicao(post);
                        return;
                    }
                    window.open(`/blog/post/${post.id}`, '_blank');
                });
                containerLista.appendChild(div);
            });
        }

        async function publicarArtigoSalvo(id) {
            try {
                const res = await window.apiFetch(`${API_BASE_URL}/api/psychologists/me/posts/${id}/publish`, {
                    method: 'POST'
                });
                const rawText = await res.text();
                let payload = {};
                try { payload = JSON.parse(rawText); } catch (_) {}

                if (res.ok) {
                    window.showToast('🚀 Post publicado com sucesso no Blog!', 'success');
                    await carregarArtigos(1, false);
                    await carregarCotaPublicacao();
                } else {
                    window.showToast((payload && payload.error) || 'Não foi possível publicar o post.', 'error');
                    carregarCotaPublicacao();
                }
            } catch (e) {
                window.showToast('Erro ao conectar com o servidor para publicar.', 'error');
            }
        }

        async function deletarArtigo(id) {
            try {
                const res = await window.apiFetch(`${API_BASE_URL}/api/psychologists/me/posts/${id}`, { method: 'DELETE' });
                if(res.ok) {
                    const data = await res.json();
                    if (data.pointsDeducted) window.showToast(`Post excluído. Você perdeu ${data.pointsDeducted} XP.`, 'info');
                    else window.showToast('Post excluído com sucesso.', 'success');
                    carregarArtigos();
                    carregarCotaPublicacao();
                } else throw new Error("Falha ao excluir");
            } catch (e) { window.showToast('Erro ao excluir post.', 'error'); }
        }

        function carregarParaEdicao(post, { forceScheduleMode = false } = {}) {
            const isScheduledPost = post.status === 'scheduled';
            const isDraftPost = post.status === 'draft';
            editingPostOriginalStatus = post.status || 'published';

            document.getElementById('form-titulo-acao').textContent = forceScheduleMode
                ? (isScheduledPost ? 'Reagendar Post' : 'Agendar Post')
                : 'Editar Post';
            document.getElementById('blog-id').value = post.id;
            document.getElementById('blog-titulo').value = post.titulo;
            if (inputTitulo) inputTitulo.dispatchEvent(new Event('input', { bubbles: true }));
            if (quill) {
                quill.setText('');
                if (post.conteudo) quill.clipboard.dangerouslyPasteHTML(post.conteudo);
            }
            
            if (inputImagemHidden) inputImagemHidden.value = post.imagem_url || '';
            const btnRemoveImagemLocal2 = document.getElementById('btn-remove-imagem');
            if (imgText) {
                if (post.imagem_url) {
                    imgText.innerHTML = '📎 Imagem atual carregada (clique para alterar)';
                    if (btnRemoveImagemLocal2) btnRemoveImagemLocal2.style.display = 'block';
                } else {
                    imgText.innerHTML = '📎 Nenhuma imagem selecionada...';
                    if (btnRemoveImagemLocal2) btnRemoveImagemLocal2.style.display = 'none';
                }
            }

            const dateInput = document.getElementById('blog-schedule-date');
            const timeInput = document.getElementById('blog-schedule-time');
            const rawSchedVal = getPostScheduledValue(post);
            if (isScheduledPost && rawSchedVal) {
                const dt = new Date(rawSchedVal);
                if (!Number.isNaN(dt.getTime()) && dateInput && timeInput) {
                    dateInput.value = getBrtYmd(dt);
                    timeInput.value = dt.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false });
                }
            } else {
                setDefaultScheduleInputs(true);
            }

            if (forceScheduleMode || isScheduledPost) {
                publishMode = 'scheduled';
            } else if (isDraftPost) {
                publishMode = blogQuota.canPublishToday ? 'now' : 'draft';
            } else {
                publishMode = blogQuota.canPublishToday ? 'now' : 'scheduled';
            }

            atualizarAvisoModal({
                isEditing: true,
                isDraftPost: isDraftPost || isScheduledPost,
                isScheduledPost,
                postStatus: post.status
            });
            toggleView(true);
        }

        // --- INICIALIZAÇÃO DO QUILL ---
        if (document.getElementById('editor-container')) {
            document.getElementById('editor-container').innerHTML = '';
            quill = new Quill('#editor-container', {
                theme: 'snow',
                placeholder: 'Comece a escrever seu post aqui...',
                modules: { toolbar: [ [{ 'header': [2, 3, false] }], ['bold', 'italic', 'underline', 'strike'], [{ 'list': 'ordered'}, { 'list': 'bullet' }], ['link'], ['clean'] ] }
            });
        }

        // --- GERENCIAMENTO DE LISTENERS ---
        const btnCancelar = document.getElementById('btn-cancelar-artigo');
        const btnFecharModal = document.getElementById('btn-fechar-modal-artigo');

        document.querySelectorAll('#blog-status-filters .blog-filter-pill').forEach((pill) => {
            pill.addEventListener('click', () => {
                activeFilter = pill.dataset.filter || 'all';
                currentPage = 1;
                document.querySelectorAll('#blog-status-filters .blog-filter-pill').forEach((p) => {
                    p.classList.toggle('active', p === pill);
                });
                carregarArtigos(1, false);
            });
        });

        document.querySelectorAll('.blog-mode-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (btn.disabled) return;
                publishMode = btn.dataset.publishMode || 'now';
                sincronizarUiModoPublicacao();
            });
        });

        document.querySelectorAll('.blog-quick-slot-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const slot = btn.dataset.quickSlot;
                const dateInput = document.getElementById('blog-schedule-date');
                const timeInput = document.getElementById('blog-schedule-time');
                if (!dateInput || !timeInput) return;

                if (slot === 'tomorrow-09') dateInput.value = addDaysBrtYmd(1);
                else if (slot === 'plus2-09') dateInput.value = addDaysBrtYmd(2);
                else if (slot === 'next-mon-09') dateInput.value = getNextMondayBrtYmd();
                timeInput.value = '09:00';

                document.querySelectorAll('.blog-quick-slot-btn').forEach((b) => b.classList.toggle('active', b === btn));
                sincronizarUiModoPublicacao();
            });
        });

        const scheduleDateInput = document.getElementById('blog-schedule-date');
        const scheduleTimeInput = document.getElementById('blog-schedule-time');
        if (scheduleDateInput) {
            scheduleDateInput.addEventListener('change', () => {
                document.querySelectorAll('.blog-quick-slot-btn').forEach((b) => b.classList.remove('active'));
                sincronizarUiModoPublicacao();
            });
        }
        if (scheduleTimeInput) {
            scheduleTimeInput.addEventListener('change', () => {
                document.querySelectorAll('.blog-quick-slot-btn').forEach((b) => b.classList.remove('active'));
                sincronizarUiModoPublicacao();
            });
        }

        blogCancelHandler = (e) => { e.preventDefault(); toggleView(false); };
        if (btnCancelar) btnCancelar.addEventListener('click', blogCancelHandler);
        if (btnFecharModal) btnFecharModal.addEventListener('click', blogCancelHandler);
        if (viewForm) viewForm.addEventListener('click', (e) => { if (e.target === viewForm) blogCancelHandler(e); });

        blogSubmitHandler = async function(e) {
            e.preventDefault();
            
            const psiData = typeof window.getPsychologistData === 'function' ? window.getPsychologistData() : null;
            if (psiData && psiData.status === 'pending') {
                const isNewPricing = typeof window.isYeloNewPricingActive === 'function'
                    ? window.isYeloNewPricingActive(psiData)
                    : Date.now() >= Date.parse('2027-01-01T00:00:00-03:00');
                const pendingMsg = isNewPricing
                    ? "Complete o seu perfil na aba 'Perfil Público' para liberar publicações no Blog!"
                    : "Preencha o seu CPF na aba 'Perfil Público' para ativar os seus 7 dias de teste e publicar no Blog!";
                if (typeof window.loadPage === 'function') {
                    window.loadPage('psi_meu_perfil.html');
                }
                if (typeof window.showToast === 'function') {
                    window.showToast(pendingMsg, 'error');
                } else {
                    alert(pendingMsg);
                }
                return;
            }

            const id = document.getElementById('blog-id').value;
            const rawHtml = quill ? quill.root.innerHTML : '';
            const plainText = (quill ? quill.getText() : rawHtml.replace(/<[^>]*>?/gm, ' ')).replace(/\s+/g, ' ').trim();
            if (!id && plainText.length < 300) {
                if (typeof window.showToast === 'function') {
                    window.showToast(`Escreva pelo menos 300 caracteres para publicar um artigo completo (atual: ${plainText.length}).`, 'error');
                }
                return;
            }

            if (editingPostOriginalStatus !== 'published' && publishMode === 'scheduled') {
                if (!validarFeedbackAgendamento()) {
                    window.showToast('Revise a data e o horário do agendamento.', 'error');
                    return;
                }
            }

            const btn = document.getElementById('btn-salvar-artigo');
            const originalText = btn.innerHTML;
            btn.innerHTML = "⏳ Salvando..."; btn.disabled = true;
            try {
                const method = id ? 'PUT' : 'POST';
                const url = id ? `${API_BASE_URL}/api/psychologists/me/posts/${id}` : `${API_BASE_URL}/api/psychologists/me/posts`;
                
                const formData = new FormData();
                formData.append('titulo', document.getElementById('blog-titulo').value);
                formData.append('conteudo', quill ? quill.root.innerHTML : '');
                if (editingPostOriginalStatus !== 'published') {
                    formData.append('desired_mode', publishMode);
                    if (publishMode === 'scheduled') {
                        const ymd = document.getElementById('blog-schedule-date')?.value;
                        const hm = document.getElementById('blog-schedule-time')?.value || '09:00';
                        if (ymd) {
                            formData.append('scheduled_for', new Date(`${ymd}T${hm}:00-03:00`).toISOString());
                        }
                    }
                }
                
                const imagemUpload = document.getElementById('blog-imagem-upload');
                if (imagemUpload && imagemUpload.files[0]) {
                    formData.append('imagem', imagemUpload.files[0]);
                } else {
                    formData.append('imagem_url', document.getElementById('blog-imagem').value);
                }
                
                const res = await window.apiFetch(url, { method: method, body: formData });
                const rawText = await res.text();
                let payload = {};
                try { payload = JSON.parse(rawText); } catch (_) {}

                if (res.ok) {
                    const ymd = document.getElementById('blog-schedule-date')?.value;
                    const hm = document.getElementById('blog-schedule-time')?.value || '09:00';
                    const wasScheduled = (payload && (payload.scheduled || payload.status === 'scheduled' || payload.post?.status === 'scheduled'));
                    const publishedNow = (payload && (payload.post?.status === 'published' && editingPostOriginalStatus && editingPostOriginalStatus !== 'published'));

                    if (wasScheduled) {
                        window.showToast(`🗓️ Post agendado para ${formatScheduleShortBr(ymd, hm)}!`, 'success');
                        activeFilter = 'scheduled';
                        document.querySelectorAll('#blog-status-filters .blog-filter-pill').forEach((p) => {
                            p.classList.toggle('active', p.dataset.filter === 'scheduled');
                        });
                    } else if (publishedNow) {
                        window.showToast('🚀 Post publicado com sucesso no Blog!', 'success');
                    } else if (payload && (payload.savedAsDraft || payload.status === 'draft')) {
                        window.showToast(`📝 Post salvo como rascunho!`, 'success');
                    } else {
                        window.showToast(id ? 'Post atualizado!' : 'Post publicado!', 'success');
                    }
                    limparFormulario();
                    toggleView(false);
                    currentPage = 1;
                    await carregarArtigos(1, false);
                    await carregarCotaPublicacao();
                } else {
                    throw new Error((payload && payload.error) || `Erro ao salvar (HTTP ${res.status}).`);
                }
            } catch (error) {
                const msg = String(error?.message || '');
                if (/failed to fetch|load failed|networkerror|network request failed/i.test(msg)) {
                    window.showToast('Falha de conexão ao enviar o post. Verifique sua internet ou tente uma imagem JPG/PNG menor e clique em salvar novamente — seu texto foi mantido!', 'error');
                } else {
                    window.showToast('Não foi possível salvar: ' + msg, 'error');
                }
            }
            finally { btn.innerHTML = originalText; btn.disabled = false; }
        };
        form.addEventListener('submit', blogSubmitHandler);

        window.cleanupBlog = () => {
            if (form) form.removeEventListener('submit', blogSubmitHandler);
            if (btnCancelar) btnCancelar.removeEventListener('click', blogCancelHandler);
            if (btnFecharModal) btnFecharModal.removeEventListener('click', blogCancelHandler);
            if (inputTitulo) inputTitulo.removeEventListener('input', blogTitleInputHandler);
        };

        carregarArtigos(1, false);
        carregarCotaPublicacao();
        carregarSugestoes();
        if (loadMoreBtn) loadMoreBtn.onclick = () => carregarArtigos(++currentPage, true);
    };
})();