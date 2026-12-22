function initPerguntas() {
    const BASE_URL = typeof window.API_BASE_URL !== 'undefined' ? window.API_BASE_URL : 'http://localhost:3001';

    const form = document.getElementById('anonymous-question-form');
    const container = document.getElementById('qa-container');
    const submitBtn = document.getElementById('submit-question-btn');
    const textarea = document.getElementById('question-text');
    const charCounter = document.getElementById('char-counter');
    const errorMessage = document.getElementById('char-error-message');
    const btnLoadMore = document.getElementById('btn-load-more');
    const loadMoreContainer = document.getElementById('load-more-container');
    const notifyCheckbox = document.getElementById('notify-checkbox');
    const notifyEmail = document.getElementById('notify-email');
    const searchInput = document.getElementById('qa-search-input');
    const searchClear = document.getElementById('qa-search-clear');
    const topicChips = document.querySelectorAll('.yqa-topic-chip');
    const sortTabs = document.querySelectorAll('.yqa-sort-tab');
    const resultsCount = document.getElementById('yqa-results-count');
    const plgModal = document.getElementById('modal-conversao-plg');
    const plgMatchBtn = document.getElementById('yqa-modal-match-btn');
    const plgCloseBtn = document.getElementById('yqa-modal-close-btn');

    let allQuestions = [];
    let visibleCount = 6;
    const INCREMENT = 6;
    let currentSort = 'recentes';
    let currentQuery = '';
    let activeTopic = '';
    let searchDebounce = null;

    function normalizeText(value) {
        return String(value || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();
    }

    if (plgMatchBtn) {
        plgMatchBtn.addEventListener('click', () => {
            window.location.href = '/questionario';
        });
    }

    if (plgCloseBtn && plgModal) {
        plgCloseBtn.addEventListener('click', () => {
            plgModal.style.display = 'none';
        });
        plgModal.addEventListener('click', (e) => {
            if (e.target === plgModal) plgModal.style.display = 'none';
        });
    }

    if (notifyCheckbox && notifyEmail) {
        notifyCheckbox.addEventListener('change', function () {
            if (this.checked) {
                notifyEmail.style.display = 'block';
                notifyEmail.required = true;
                notifyEmail.focus();
            } else {
                notifyEmail.style.display = 'none';
                notifyEmail.required = false;
                notifyEmail.value = '';
            }
        });
    }

    function getFilteredAndSortedQuestions() {
        const needle = normalizeText(currentQuery || activeTopic);
        let list = allQuestions.slice();

        if (needle) {
            list = list.filter((q) => {
                const haystackParts = [
                    q.title || '',
                    q.content || q.conteudo || ''
                ];
                if (Array.isArray(q.answers)) {
                    q.answers.forEach((ans) => {
                        haystackParts.push(ans.content || ans.conteudo || '');
                        if (ans.psychologist && ans.psychologist.nome) {
                            haystackParts.push(ans.psychologist.nome);
                        }
                    });
                }
                return normalizeText(haystackParts.join(' ')).includes(needle);
            });
        }

        if (currentSort === 'respondidas') {
            list.sort((a, b) => {
                const lenDiff = (Array.isArray(b.answers) ? b.answers.length : 0) - (Array.isArray(a.answers) ? a.answers.length : 0);
                if (lenDiff !== 0) return lenDiff;
                return new Date(b.createdAt) - new Date(a.createdAt);
            });
        } else {
            list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }

        return list;
    }

    function updateClearButton() {
        if (!searchClear) return;
        const hasFilter = Boolean(currentQuery.trim() || activeTopic);
        searchClear.classList.toggle('visible', hasFilter);
    }

    function clearAllFilters() {
        currentQuery = '';
        activeTopic = '';
        visibleCount = 6;
        if (searchInput) searchInput.value = '';
        topicChips.forEach((chip) => chip.classList.remove('active'));
        updateClearButton();
        updateListDisplay();
    }

    if (searchInput) {
        searchInput.addEventListener('input', () => {
            clearTimeout(searchDebounce);
            searchDebounce = setTimeout(() => {
                currentQuery = searchInput.value.trim();
                activeTopic = '';
                topicChips.forEach((chip) => {
                    const topic = normalizeText(chip.dataset.topic || '');
                    chip.classList.toggle('active', Boolean(currentQuery) && normalizeText(currentQuery) === topic);
                });
                visibleCount = 6;
                updateClearButton();
                updateListDisplay();
            }, 180);
        });
    }

    if (searchClear) {
        searchClear.addEventListener('click', clearAllFilters);
    }

    topicChips.forEach((chip) => {
        chip.addEventListener('click', () => {
            const topic = chip.dataset.topic || '';
            const label = chip.textContent.trim();
            if (activeTopic === topic) {
                activeTopic = '';
                currentQuery = '';
                if (searchInput) searchInput.value = '';
                chip.classList.remove('active');
            } else {
                activeTopic = topic;
                currentQuery = '';
                if (searchInput) searchInput.value = label;
                topicChips.forEach((c) => c.classList.remove('active'));
                chip.classList.add('active');
            }
            visibleCount = 6;
            updateClearButton();
            updateListDisplay();
        });
    });

    sortTabs.forEach((tab) => {
        tab.addEventListener('click', () => {
            const nextSort = tab.dataset.sort === 'respondidas' ? 'respondidas' : 'recentes';
            currentSort = nextSort;
            sortTabs.forEach((t) => {
                const isActive = t === tab;
                t.classList.toggle('active', isActive);
                t.setAttribute('aria-selected', isActive ? 'true' : 'false');
            });
            visibleCount = 6;
            updateListDisplay();
        });
    });

    loadQuestions();

    async function loadQuestions() {
        try {
            const res = await fetch(`${BASE_URL}/api/qna/public?v=${Date.now()}`);
            if (!res.ok) throw new Error('Falha ao buscar perguntas');
            const data = await res.json();
            allQuestions = Array.isArray(data) ? data : [];
            updateListDisplay();
        } catch (_) {
            if (container && !container.children.length) {
                const empty = document.createElement('p');
                empty.style.cssText = 'text-align:center; color:#64748B;';
                empty.textContent = 'Ainda não há perguntas publicadas. Seja a primeira pessoa a perguntar!';
                container.appendChild(empty);
            }
        }
    }

    function updateListDisplay() {
        const filtered = getFilteredAndSortedQuestions();
        const visibleQuestions = filtered.slice(0, visibleCount);
        renderQuestions(visibleQuestions, filtered.length);

        if (resultsCount) {
            const activeLabel = currentQuery || (activeTopic ? (document.querySelector(`.yqa-topic-chip[data-topic="${activeTopic}"]`)?.textContent || activeTopic) : '');
            if (activeLabel) {
                resultsCount.textContent = filtered.length === 1
                    ? `1 pergunta encontrada para "${activeLabel}"`
                    : `${filtered.length} perguntas encontradas para "${activeLabel}"`;
            } else if (filtered.length > 0) {
                resultsCount.textContent = `Mostrando ${visibleQuestions.length} de ${filtered.length} perguntas`;
            } else {
                resultsCount.textContent = '0 perguntas';
            }
        }

        if (loadMoreContainer) {
            loadMoreContainer.style.display = visibleCount < filtered.length ? 'block' : 'none';
        }
    }

    function buildInlineMatchBanner() {
        const banner = document.createElement('div');
        banner.className = 'yqa-inline-cta';

        const textBox = document.createElement('div');
        textBox.className = 'yqa-inline-cta-text';

        const h3 = document.createElement('h3');
        h3.textContent = 'Procurando um psicólogo para acompanhar o seu caso?';

        const p = document.createElement('p');
        p.textContent = 'Em menos de 1 minuto nosso questionário indica profissionais verificados compatíveis com o que você está vivendo.';

        textBox.appendChild(h3);
        textBox.appendChild(p);

        const cta = document.createElement('a');
        cta.href = '/questionario';
        cta.className = 'yqa-inline-cta-btn';
        cta.textContent = 'Encontrar meu psicólogo →';

        banner.appendChild(textBox);
        banner.appendChild(cta);
        return banner;
    }

    function renderQuestions(list) {
        if (!container) return;
        container.textContent = '';

        if (!list || list.length === 0) {
            const emptyBox = document.createElement('div');
            emptyBox.className = 'yqa-empty-state';

            const h3 = document.createElement('h3');
            h3.textContent = 'Nenhuma pergunta encontrada';

            const p = document.createElement('p');
            p.textContent = 'Tente buscar por outro termo ou envie sua dúvida anonimamente para nossos psicólogos.';

            emptyBox.appendChild(h3);
            emptyBox.appendChild(p);

            if (currentQuery || activeTopic) {
                const resetBtn = document.createElement('button');
                resetBtn.type = 'button';
                resetBtn.className = 'yqa-empty-reset';
                resetBtn.textContent = 'Limpar filtros';
                resetBtn.addEventListener('click', clearAllFilters);
                emptyBox.appendChild(resetBtn);
            }

            container.appendChild(emptyBox);
            return;
        }

        const templateCard = document.getElementById('qa-card-template');
        const templateAnswer = document.getElementById('qa-answer-template');
        if (!templateCard || !templateAnswer) return;

        list.forEach((q, idx) => {
            const clone = templateCard.content.cloneNode(true);
            const cardEl = clone.firstElementChild;
            const qUrl = (q.slug || q.id) ? `/perguntas/${q.slug || q.id}` : null;
            const answersArr = Array.isArray(q.answers)
                ? q.answers.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                : [];

            const badgeEl = clone.querySelector('.yqa-answers-badge');
            if (badgeEl) {
                if (answersArr.length > 0) {
                    badgeEl.classList.remove('is-waiting');
                    badgeEl.textContent = answersArr.length === 1
                        ? '1 resposta de psicólogo'
                        : `${answersArr.length} respostas de psicólogos`;
                } else {
                    badgeEl.classList.add('is-waiting');
                    badgeEl.textContent = '⏳ Aguardando resposta';
                }
            }

            const titleEl = clone.querySelector('.yqa-question-title');
            if (titleEl) {
                titleEl.textContent = '';
                const titleText = q.title || 'Dúvida da Comunidade';
                if (qUrl) {
                    const link = document.createElement('a');
                    link.href = qUrl;
                    link.textContent = titleText;
                    titleEl.appendChild(link);
                } else {
                    titleEl.textContent = titleText;
                }
            }

            const bodyEl = clone.querySelector('.yqa-question-body');
            if (bodyEl) {
                const fullText = String(q.content || q.conteudo || '');
                if (fullText.length > 380) {
                    const shortText = `${fullText.substring(0, 380)}...`;
                    bodyEl.textContent = shortText;
                    const readMoreBtn = document.createElement('button');
                    readMoreBtn.type = 'button';
                    readMoreBtn.className = 'yqa-read-more-btn';
                    readMoreBtn.textContent = 'Ler mais';
                    let collapsed = true;
                    readMoreBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        collapsed = !collapsed;
                        bodyEl.textContent = collapsed ? shortText : fullText;
                        readMoreBtn.textContent = collapsed ? 'Ler mais' : 'Mostrar menos';
                    });
                    bodyEl.after(readMoreBtn);
                } else {
                    bodyEl.textContent = fullText;
                }
            }

            const answersWrap = clone.querySelector('.yqa-answers-wrap');
            if (answersWrap) {
                if (answersArr.length > 0) {
                    renderSingleAnswer(answersArr[0], answersWrap, templateAnswer);
                    if (answersArr.length > 1 && qUrl) {
                        const footer = document.createElement('div');
                        footer.className = 'yqa-card-footer';
                        const seeAll = document.createElement('a');
                        seeAll.href = qUrl;
                        seeAll.className = 'yqa-see-all-link';
                        seeAll.textContent = `Ver todas as ${answersArr.length} respostas →`;
                        footer.appendChild(seeAll);
                        answersWrap.appendChild(footer);
                    }
                } else {
                    const waiting = document.createElement('div');
                    waiting.className = 'yqa-waiting-box';
                    waiting.textContent = '⏳ Aguardando resposta de um psicólogo verificado...';
                    answersWrap.appendChild(waiting);
                }
            }

            if (cardEl && qUrl) {
                cardEl.addEventListener('click', (e) => {
                    const target = e.target;
                    if (target.closest && (target.closest('a') || target.closest('button'))) return;
                    window.location.href = qUrl;
                });
            }

            container.appendChild(clone);

            // Banner PLG full-width após a 4ª pergunta (ou após a 3ª se houver exatamente 3)
            if ((idx === 3 && list.length >= 4) || (idx === 2 && list.length === 3)) {
                container.appendChild(buildInlineMatchBanner());
            }
        });
    }

    function renderSingleAnswer(ans, containerEl, templateElement) {
        const ansClone = templateElement.content.cloneNode(true);
        const ansContentEl = ansClone.querySelector('.yqa-answer-text');

        const fullText = String(ans.content || ans.conteudo || '');
        if (ansContentEl) {
            if (fullText.length > 420) {
                const shortText = `${fullText.substring(0, 420)}...`;
                ansContentEl.textContent = shortText;
                const readMoreBtn = document.createElement('button');
                readMoreBtn.type = 'button';
                readMoreBtn.className = 'yqa-read-more-btn';
                readMoreBtn.textContent = 'Ler mais';
                let collapsed = true;
                readMoreBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    collapsed = !collapsed;
                    ansContentEl.textContent = collapsed ? shortText : fullText;
                    readMoreBtn.textContent = collapsed ? 'Ler mais' : 'Mostrar menos';
                });
                ansContentEl.after(readMoreBtn);
            } else {
                ansContentEl.textContent = fullText;
            }
        }

        const header = ansClone.querySelector('.yqa-psi-header');
        if (ans.psychologist) {
            const nameEl = ansClone.querySelector('.yqa-psi-name');
            const crpTextEl = ansClone.querySelector('.yqa-psi-crp-text');
            const img = ansClone.querySelector('.yqa-psi-photo');
            const btnPerfil = ansClone.querySelector('.yqa-btn-perfil');

            if (nameEl) nameEl.textContent = ans.psychologist.nome || 'Psicólogo Verificado';
            if (crpTextEl) crpTextEl.textContent = `CRP ${ans.psychologist.crp || ''}`.trim();

            if (img) {
                let url = ans.psychologist.fotoUrl;
                if (url && !url.startsWith('http')) url = `${BASE_URL}${url}`;
                img.src = url || 'https://placehold.co/88x88/1B4332/FFEE8C?text=Psi';
                img.alt = `Foto de ${ans.psychologist.nome || 'Psicólogo'}`;
            }

            if (btnPerfil) {
                if (ans.psychologist.slug) {
                    const profileUrl = `/${ans.psychologist.slug}`;
                    btnPerfil.href = profileUrl;
                    if (img) {
                        img.style.cursor = 'pointer';
                        img.addEventListener('click', (e) => {
                            e.stopPropagation();
                            window.location.href = profileUrl;
                        });
                    }
                    if (nameEl) {
                        nameEl.style.cursor = 'pointer';
                        nameEl.addEventListener('click', (e) => {
                            e.stopPropagation();
                            window.location.href = profileUrl;
                        });
                    }
                } else {
                    btnPerfil.style.display = 'none';
                }
            }
        } else if (header) {
            header.remove();
        }

        containerEl.appendChild(ansClone);
    }

    // Enviar nova pergunta anônima
    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!textarea || !submitBtn) return;

            const conteudo = textarea.value.trim();
            if (conteudo.length < 50) return;

            let emailValue = null;
            if (notifyCheckbox && notifyCheckbox.checked) {
                emailValue = notifyEmail ? notifyEmail.value.trim() : '';
                if (!emailValue || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue)) {
                    showToast('Por favor, insira um e-mail válido para ser avisado.', 'error');
                    if (notifyEmail) notifyEmail.focus();
                    return;
                }
            }

            const originalText = submitBtn.textContent;
            submitBtn.textContent = 'Enviando...';
            submitBtn.disabled = true;

            try {
                const res = await fetch(`${BASE_URL}/api/qna/ask`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        conteudo,
                        content: conteudo,
                        titulo: 'Dúvida da Comunidade',
                        title: 'Dúvida da Comunidade',
                        notify_email: emailValue
                    })
                });

                const data = await res.json().catch(() => ({}));
                if (res.ok) {
                    textarea.value = '';
                    if (notifyCheckbox) notifyCheckbox.checked = false;
                    if (notifyEmail) {
                        notifyEmail.value = '';
                        notifyEmail.style.display = 'none';
                        notifyEmail.required = false;
                    }
                    checkCharCount();
                    showToast('Sua pergunta foi enviada com sucesso!', 'success');

                    allQuestions.unshift({
                        title: conteudo.substring(0, 60) + (conteudo.length > 60 ? '...' : ''),
                        content: conteudo,
                        createdAt: new Date().toISOString(),
                        answers: []
                    });
                    visibleCount = Math.max(visibleCount, 6);
                    updateListDisplay();

                    if (plgModal) {
                        plgModal.style.display = 'flex';
                    }
                } else {
                    showToast('Erro: ' + (data.error || 'Não foi possível enviar.'), 'error');
                }
            } catch (_) {
                showToast('Erro de conexão com o servidor.', 'error');
            } finally {
                submitBtn.textContent = originalText;
                if (textarea.value.length < 50) submitBtn.disabled = true;
            }
        });
    }

    if (btnLoadMore) {
        btnLoadMore.addEventListener('click', () => {
            visibleCount += INCREMENT;
            updateListDisplay();
        });
    }

    function checkCharCount() {
        if (!textarea || !submitBtn) return;
        const len = textarea.value.length;
        if (charCounter) charCounter.textContent = `${len}/50 caracteres`;

        if (len >= 50) {
            submitBtn.disabled = false;
            if (errorMessage) errorMessage.textContent = '';
            if (charCounter) {
                charCounter.style.color = '#1B4332';
                charCounter.style.fontWeight = '700';
            }
        } else {
            submitBtn.disabled = true;
            if (len > 0 && errorMessage) errorMessage.textContent = `Faltam ${50 - len} caracteres`;
            else if (errorMessage) errorMessage.textContent = '';
            if (charCounter) {
                charCounter.style.color = '#64748B';
                charCounter.style.fontWeight = '600';
            }
        }
    }

    if (textarea && submitBtn) {
        checkCharCount();
        textarea.addEventListener('input', checkCharCount);
    }

    function showToast(message, type = 'success') {
        let toastContainer = document.getElementById('pill-notification-container');
        if (!toastContainer) {
            toastContainer = document.createElement('div');
            toastContainer.id = 'pill-notification-container';
            toastContainer.style.cssText = 'position:fixed; bottom:20px; left:50%; transform:translateX(-50%); z-index:999999; display:flex; flex-direction:column; gap:10px; align-items:center;';
            document.body.appendChild(toastContainer);
        }

        const pill = document.createElement('div');
        pill.className = `pill-notification ${type}`;
        pill.style.cssText = `background:${type === 'success' ? '#1B4332' : '#DC2626'}; color:#FFFFFF; padding:12px 22px; border-radius:999px; display:flex; align-items:center; gap:8px; font-weight:600; box-shadow:0 8px 20px rgba(0,0,0,0.16); font-family:var(--font-principal, sans-serif); font-size:0.92rem;`;

        const icon = document.createElement('span');
        icon.textContent = type === 'success' ? '✅' : (type === 'error' ? '❌' : 'ℹ️');
        const txt = document.createElement('span');
        txt.textContent = message;

        pill.appendChild(icon);
        pill.appendChild(txt);
        toastContainer.appendChild(pill);

        setTimeout(() => {
            pill.remove();
        }, 4200);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPerguntas);
} else {
    initPerguntas();
}
