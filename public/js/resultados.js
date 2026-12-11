document.addEventListener('DOMContentLoaded', () => {
    // Pega a URL base do config.js ou usa fallback
    const BASE_URL = window.API_BASE_URL || 'http://localhost:3001';

    const loadingScreen = document.getElementById('loading-screen');
    const resultsContent = document.getElementById('results-content');
    const grid = document.getElementById('results-grid');
    
    // Elementos do Load More
    const loadMoreContainer = document.getElementById('load-more-container');
    const btnLoadMore = document.getElementById('btn-load-more');
    const loadMoreSpinner = document.getElementById('load-more-spinner');
    
    let currentDisplayedIds = [];
    let clickCount = 0;
    const MAX_CLICKS = 1; // Limite de 1 clique (trazendo mais 3 psicólogos no total, somando 6 na tela)
    
    // Helper para limpar e higienizar qualquer HTML/entidade e formatar o texto do card
    function cleanCardText(rawText, maxLen = 0) {
        if (!rawText || typeof rawText !== 'string') return '';
        // 1. Substitui quebras e elementos de bloco por espaço para não colar palavras
        let text = rawText
            .replace(/<br\s*[\/]?>/gi, ' ')
            .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, ' ')
            .replace(/<[^>]+>/g, ' ');

        // 2. Decodifica entidades HTML (inclusive hex estilo &_x002D_) com segurança via textarea temporária
        const decodeHexEscapes = (s) => s.replace(/&_x([0-9a-fA-F]{2,6})_/g, (_, hex) => {
            const code = parseInt(hex, 16);
            return Number.isFinite(code) ? String.fromCharCode(code) : '';
        });
        text = decodeHexEscapes(text);
        try {
            const temp = document.createElement('textarea');
            temp.innerHTML = text;
            text = temp.value;
        } catch (e) {
            text = text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
        }
        text = decodeHexEscapes(text);

        // 3. Normaliza espaços múltiplos e caracteres invisíveis
        text = text.replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();

        // 4. Remove aspas do início e fim caso já venham com aspas do modelo ou texto
        text = text.replace(/^["'“”«»]+|["'“”«»]+$/g, '').trim();

        // 5. Trunca suavemente na fronteira de palavras se maxLen for definido
        if (maxLen > 0 && text.length > maxLen) {
            text = text.substring(0, maxLen).replace(/\s+\S*$/, '') + '...';
        }

        return text;
    }

    function formatModalityInfo(rawModalidade) {
        let items = [];
        if (Array.isArray(rawModalidade)) {
            items = rawModalidade;
        } else if (typeof rawModalidade === 'string' && rawModalidade.trim() !== '') {
            const trimmed = rawModalidade.trim();
            if (trimmed.startsWith('[')) {
                try {
                    const parsed = JSON.parse(trimmed);
                    if (Array.isArray(parsed)) items = parsed;
                } catch (e) {
                    items = [trimmed];
                }
            } else {
                items = trimmed.split(/[,/|]+/);
            }
        }

        const normalized = items
            .map(item => String(item || '').trim().toLowerCase())
            .filter(Boolean);

        if (normalized.length === 0) return null;

        const hasHybridKeyword = normalized.some(v =>
            v.includes('híbrid') || v.includes('hibrid') || v.includes('ambos') || v.includes('indiferente')
        );
        const hasOnline = hasHybridKeyword || normalized.some(v => v.includes('online'));
        const hasPresencial = hasHybridKeyword || normalized.some(v => v.includes('presencial'));

        if (hasOnline && hasPresencial) {
            return { type: 'both', label: 'Atende Online e Presencial' };
        }
        if (hasOnline) {
            return { type: 'online', label: 'Atende Online' };
        }
        if (hasPresencial) {
            return { type: 'presencial', label: 'Atende Presencial' };
        }
        return null;
    }

    const MODALITY_ICONS = {
        online: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect></svg>',
        presencial: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>',
        both: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>'
    };

    function parseListField(rawVal) {
        if (Array.isArray(rawVal)) return rawVal.map(v => String(v || '').trim()).filter(Boolean);
        if (typeof rawVal === 'string' && rawVal.trim() !== '') {
            const trimmed = rawVal.trim();
            if (trimmed.startsWith('[')) {
                try {
                    const parsed = JSON.parse(trimmed);
                    if (Array.isArray(parsed)) return parsed.map(v => String(v || '').trim()).filter(Boolean);
                } catch (e) {}
            }
            return trimmed.split(',').map(v => v.trim()).filter(Boolean);
        }
        return [];
    }

    function createCard(profile) {
        let precoHtml = '';
        const isMensal = profile.tipo_cobranca === 'mensal';

        const rawValue = isMensal
            ? (profile.valor_mensal_numero || profile.valor_sessao_numero)
            : (profile.valor_sessao_numero || profile.valor_mensal_numero);

        const parsePrice = (val) => {
            if (!val) return 0;
            if (typeof val === 'number') return val;
            let str = String(val).replace(/[R$\s]/gi, '');
            if (str.includes(',') && str.includes('.')) {
                str = str.replace(/\./g, '').replace(',', '.');
            } else if (str.includes(',')) {
                str = str.replace(',', '.');
            }
            return parseFloat(str) || 0;
        };

        const priceNum = parsePrice(rawValue);

        if (priceNum > 0) {
            const priceFormatted = priceNum.toLocaleString('pt-BR', { minimumFractionDigits: priceNum % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
            precoHtml = `R$ ${priceFormatted} / ${isMensal ? 'mês' : 'sessão'}<small>Combinado direto no WhatsApp</small>`;
        } else {
            precoHtml = `Valor a combinar<small>Combinado direto no WhatsApp</small>`;
        }

        let isFav = Boolean(profile.isFavorited);
        const token = localStorage.getItem('Yelo_token');
        const userType = String(localStorage.getItem('Yelo_user_type') || '').toLowerCase();

        if (!token && userType !== 'patient') {
            const tempFavs = JSON.parse(localStorage.getItem('temp_favorites') || '[]');
            if (tempFavs.includes(String(profile.id))) isFav = true;
        }

        const heartClass = isFav ? 'heart-icon favorited' : 'heart-icon';
        const heartSymbol = isFav ? '♥' : '♡';

        const displayScore = (85 + (parseFloat(profile.score) * 0.14)).toFixed(1);

        const isSafeFoto = (profile.fotoUrl && (profile.fotoUrl.startsWith('http://') || profile.fotoUrl.startsWith('https://')));
        const placeholderFoto = 'https://placehold.co/200x200/1B4332/FFF?text=Psi';

        return `
            <article class="match-card lp-psi-card" id="card-${profile.id}" style="animation-delay: ${profile.animationDelay}s; cursor: pointer;">
                <div class="lp-card-badge-row">
                    <span class="match-compat-pill">${displayScore}% Compatível</span>
                    <button type="button" class="${heartClass}" data-id="${profile.id}" title="Favoritar" aria-label="Favoritar">${heartSymbol}</button>
                </div>

                <div class="lp-psi-top">
                    <img id="img-${profile.id}" src="${isSafeFoto ? profile.fotoUrl : placeholderFoto}" class="lp-psi-photo" onerror="this.src='${placeholderFoto}'" loading="lazy">
                    <div class="lp-psi-id">
                        <h3 id="nome-${profile.id}"></h3>
                        <span id="crp-${profile.id}" class="lp-psi-crp"></span>
                    </div>
                </div>

                <div class="lp-psi-meta" id="meta-${profile.id}" style="display: none;">
                    <span id="rating-${profile.id}" class="lp-psi-rating" style="display: none;"></span>
                    <span id="meta-sep-${profile.id}" style="display: none;" aria-hidden="true">•</span>
                    <span id="modalidade-${profile.id}" class="lp-psi-modality" style="display: none;">
                        <span id="modalidade-icon-${profile.id}" class="match-modality-icon" aria-hidden="true"></span>
                        <span id="modalidade-text-${profile.id}"></span>
                    </span>
                </div>

                <div id="tags-${profile.id}" class="lp-psi-tags" style="display: none;"></div>

                <p id="bio-text-${profile.id}" class="lp-psi-bio"></p>

                <div class="lp-psi-foot">
                    <div class="lp-psi-foot-top">
                        <div class="lp-psi-price">${precoHtml}</div>
                        <a id="link-${profile.id}" class="lp-psi-btn" target="_blank">Ver perfil →</a>
                    </div>
                    <button type="button" id="zap-${profile.id}" class="btn-whatsapp-match" data-id="${profile.id}">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                        <span>Chamar no WhatsApp</span>
                    </button>
                </div>
            </article>
        `;
    }

    function syncServerFavorites() {
        const userType = String(localStorage.getItem('Yelo_user_type') || '').toLowerCase();
        if (userType !== 'patient') return;
        fetch(`${BASE_URL}/api/patients/favorites`, {
            method: 'GET',
            credentials: 'include',
            headers: buildActorHeaders(false)
        })
        .then(res => res.ok ? res.json() : [])
        .then(favs => {
            if (!Array.isArray(favs)) return;
            const favSet = new Set(favs.map(f => String(f.id)));
            document.querySelectorAll('.heart-icon').forEach(btn => {
                const isFav = favSet.has(String(btn.dataset.id));
                btn.classList.toggle('favorited', isFav);
                btn.textContent = isFav ? '♥' : '♡';
            });
        })
        .catch(() => {});
    }

    // Função para ativar os botões de coração
    function setupFavoriteButtons() {
        document.querySelectorAll('.heart-icon').forEach(btn => {
            if (btn.dataset.favBound === 'true') return;
            btn.dataset.favBound = 'true';

            btn.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();

                const id = btn.dataset.id;
                const userType = String(localStorage.getItem('Yelo_user_type') || '').toLowerCase();
                const isPatientLogged = userType === 'patient';
                const prevFav = btn.classList.contains('favorited');

                // Alterna visualmente na hora (Feedback instantâneo)
                const isNowFav = btn.classList.toggle('favorited');
                btn.textContent = isNowFav ? '♥' : '♡';

                if (!isPatientLogged) {
                    // --- MODO OFFLINE / VISITANTE ---
                    let tempFavs = JSON.parse(localStorage.getItem('temp_favorites') || '[]');
                    if (isNowFav) {
                        if (!tempFavs.includes(id)) tempFavs.push(id);
                        showToast('Salvo nos favoritos! Faça login como paciente para manter na sua conta.', 'info');
                    } else {
                        tempFavs = tempFavs.filter(favId => favId !== id);
                        showToast('Removido dos favoritos.', 'info');
                    }
                    localStorage.setItem('temp_favorites', JSON.stringify(tempFavs));
                } else {
                    // --- MODO ONLINE (PACIENTE LOGADO - Cookie ou Bearer) ---
                    try {
                        const res = await fetch(`${BASE_URL}/api/patients/me/favorites`, {
                            method: 'PUT',
                            credentials: 'include',
                            headers: buildActorHeaders(true),
                            body: JSON.stringify({ psychologistId: Number(id) })
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) {
                            throw new Error(data.error || 'Erro ao salvar favorito.');
                        }
                        const serverFav = typeof data.favorited === 'boolean' ? data.favorited : isNowFav;
                        btn.classList.toggle('favorited', serverFav);
                        btn.textContent = serverFav ? '♥' : '♡';
                        showToast(data.message || (serverFav ? 'Adicionado aos favoritos!' : 'Removido dos favoritos.'), 'success');
                    } catch (error) {
                        // Reverte se der erro
                        btn.classList.toggle('favorited', prevFav);
                        btn.textContent = prevFav ? '♥' : '♡';
                        showToast(error.message || 'Erro ao salvar favorito.', 'error');
                    }
                }
            });
        });
    }

    function buildActorHeaders(includeJson = true) {
        const headers = includeJson ? { 'Content-Type': 'application/json' } : {};
        const authToken = localStorage.getItem('Yelo_token');
        if (authToken && authToken !== 'cookie_auth_active' && authToken !== 'null' && authToken !== 'undefined') {
            headers['Authorization'] = `Bearer ${authToken}`;
        }
        const userType = localStorage.getItem('Yelo_user_type') || '';
        const knownPro = localStorage.getItem('yelo_known_pro') || '';
        if (userType) headers['X-Yelo-User-Type'] = userType;
        if (knownPro) headers['X-Yelo-Known-Pro'] = knownPro;
        return headers;
    }

    function setupWhatsAppButtons(profiles) {
        const profileMap = new Map((profiles || []).map(p => [String(p.id), p]));
        document.querySelectorAll('.btn-whatsapp-match').forEach(btn => {
            if (btn.dataset.bound === 'true') return;
            btn.dataset.bound = 'true';

            btn.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (btn.disabled) return;

                const psiId = btn.dataset.id;
                const profile = profileMap.get(String(psiId)) || { id: psiId, nome: 'Profissional' };
                const originalHtml = btn.innerHTML;
                btn.disabled = true;
                btn.innerHTML = '<span>Abrindo WhatsApp...</span>';

                try {
                    if (typeof gtag === 'function') {
                        gtag('event', 'whatsapp_click', {
                            'id_psi': profile.id,
                            'nome_psi': profile.nome,
                            'btn_id': 'match_card_whatsapp'
                        });
                    }
                } catch (err) {}

                try {
                    let utmSource = 'organico';
                    try {
                        const globalUtms = JSON.parse(localStorage.getItem('yelo_global_utms') || '{}');
                        utmSource = globalUtms.utm_source || globalUtms.source || localStorage.getItem('yelo_utm_source') || 'organico';
                    } catch (err) {}

                    const guestName = localStorage.getItem('yelo_guest_name') || '';
                    const searchId = sessionStorage.getItem('currentSearchId') || localStorage.getItem('yelo_current_search_id') || '';
                    const abParams = new URLSearchParams();
                    if (utmSource) abParams.append('utm_source', utmSource);
                    if (guestName) abParams.append('guest_name', guestName);
                    if (searchId) abParams.append('searchId', searchId);
                    abParams.append('source', 'match_card');

                    const res = await fetch(`${BASE_URL}/api/public/whatsapp/link/${psiId}?${abParams.toString()}`, {
                        credentials: 'include',
                        headers: buildActorHeaders(false)
                    });
                    const data = await res.json();
                    if (data && data.success && data.url) {
                        const goToWhatsApp = () => {
                            window.location.href = data.url;
                            setTimeout(() => {
                                btn.disabled = false;
                                btn.innerHTML = originalHtml;
                            }, 1500);
                        };

                        let redirectDone = false;
                        if (!data.skipped && typeof gtag === 'function') {
                            gtag('event', 'conversion', {
                                'send_to': 'AW-11236864912/Y_n_COzEiaUcEJDnk-4p',
                                'event_callback': function() {
                                    if (!redirectDone) {
                                        redirectDone = true;
                                        setTimeout(goToWhatsApp, 300);
                                    }
                                }
                            });
                            setTimeout(() => {
                                if (!redirectDone) {
                                    redirectDone = true;
                                    goToWhatsApp();
                                }
                            }, 600);
                        } else {
                            setTimeout(goToWhatsApp, 200);
                        }
                        return;
                    }
                    throw new Error('Link não retornado');
                } catch (err) {
                    btn.disabled = false;
                    btn.innerHTML = originalHtml;
                    if (profile.slug) {
                        window.location.href = `/${profile.slug}?ref=match`;
                    }
                }
            });
        });
    }

    function init() {
        // BLOQUEIO: Verifica se há resultados para mostrar
        const storedResults = sessionStorage.getItem('matchResults');
        const pendingAnswers = sessionStorage.getItem('pendingMatchAnswers');

        if (!storedResults && !pendingAnswers) {
            createBlockingModal(
                "Ops! Nenhum resultado.",
                "Você precisa responder o questionário antes de ver os resultados.",
                "/questionario.html"
            );
            return;
        }

        // Recuperar excludeIds, se já existir
        const storedExcludeIds = sessionStorage.getItem('yelo_excludeIds');
        if (storedExcludeIds) {
            currentDisplayedIds = JSON.parse(storedExcludeIds);
        }

        if (loadingScreen) {
            loadingScreen.style.display = 'flex';
            loadingScreen.style.opacity = '1';
        }
        if (resultsContent) {
            resultsContent.style.display = 'none';
        }

        if (pendingAnswers) {
            const userAnswers = JSON.parse(pendingAnswers);
            if (userAnswers.searchId) {
                try {
                    sessionStorage.setItem('currentSearchId', String(userAnswers.searchId));
                    localStorage.setItem('yelo_current_search_id', String(userAnswers.searchId));
                } catch (e) {}
            }
            if (!userAnswers.utm_source) {
                try {
                    const globalUtms = JSON.parse(localStorage.getItem('yelo_global_utms') || '{}');
                    if (globalUtms.utm_source) userAnswers.utm_source = globalUtms.utm_source;
                    if (globalUtms.utm_campaign) userAnswers.utm_campaign = globalUtms.utm_campaign;
                    if (globalUtms.utm_medium) userAnswers.utm_medium = globalUtms.utm_medium;
                } catch(e) {}
            }
            fetch(`${BASE_URL}/api/psychologists/match`, {
                method: 'POST',
                credentials: 'include',
                headers: buildActorHeaders(true),
                body: JSON.stringify(userAnswers),
            })
            .then(res => res.ok ? res.json() : { matchTier: 'none', results: [] })
            .then(matchData => {
                sessionStorage.setItem('matchResults', JSON.stringify(matchData));
                sessionStorage.setItem('yelo_lastAnswers', pendingAnswers);
                sessionStorage.removeItem('pendingMatchAnswers');
                
                // Salvar IDs iniciais
                if (matchData.results) {
                    currentDisplayedIds = matchData.results.map(r => r.id);
                    sessionStorage.setItem('yelo_excludeIds', JSON.stringify(currentDisplayedIds));
                }
                
                renderData(matchData, false);
            })
            .catch(() => renderData({ matchTier: 'none', results: [] }, false));
        } else {
            renderData(JSON.parse(storedResults), false);
        }
    }

    function renderData(parsed, isAppend = false) {
        let dataToRender = [];
        if (parsed && parsed.results && parsed.results.length > 0) {
            const top3Results = parsed.results.slice(0, 3);
            dataToRender = top3Results.map((p, index) => ({
                id: p.id,
                nome: p.nome,
                crp: p.crp,
                fotoUrl: p.fotoUrl || "https://placehold.co/200x200/1B4332/FFF?text=Psi",
                tipo_cobranca: p.tipo_cobranca || 'sessao',
                valor_sessao_numero: p.valor_sessao_numero,
                valor_mensal_numero: p.valor_mensal_numero,
                modalidade: p.modalidade,
                abordagens_tecnicas: p.abordagens_tecnicas,
                temas_atuacao: p.temas_atuacao,
                reviewCount: Number(p.reviewCount || 0),
                averageRating: p.averageRating || null,
                bio: p.bio || "",
                slug: p.slug,
                tags: p.matchDetails || p.temas_atuacao || [],
                score: p.matchScore || 90,
                isFavorited: p.isFavorited || false,
                animationDelay: index * 0.15
            }));
        }

        if (dataToRender.length === 0 && !isAppend) {
            grid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: #666;">Nenhum profissional encontrado com os critérios selecionados. <br><a href="/questionario.html" style="color: var(--verde-escuro); font-weight: bold;">Refazer busca</a></div>';
        } else if (dataToRender.length > 0) {
            const htmlToInject = dataToRender.map(createCard).join('');
            if (isAppend) {
                grid.insertAdjacentHTML('beforeend', htmlToInject);
            } else {
                grid.innerHTML = htmlToInject;
            }
            
            // XSS MITIGATION (Vulnerabilidade #9): Preencher TODOS os dados controlados por usuário via DOM API segura.
            dataToRender.forEach(profile => {
                // Preenchimento textual seguro (escapa HTML nativamente)
                const nomeEl = document.getElementById(`nome-${profile.id}`);
                if (nomeEl) nomeEl.textContent = profile.nome || 'Não informado';

                const crpEl = document.getElementById(`crp-${profile.id}`);
                if (crpEl) crpEl.textContent = `✓ CRP ${profile.crp || 'Ativo'}`;

                const metaEl = document.getElementById(`meta-${profile.id}`);
                const ratingEl = document.getElementById(`rating-${profile.id}`);
                const metaSepEl = document.getElementById(`meta-sep-${profile.id}`);
                const modalityInfo = formatModalityInfo(profile.modalidade);
                const modalidadeEl = document.getElementById(`modalidade-${profile.id}`);
                const modalidadeIconEl = document.getElementById(`modalidade-icon-${profile.id}`);
                const modalidadeTextEl = document.getElementById(`modalidade-text-${profile.id}`);

                let hasMeta = false;
                let hasRating = false;
                if (ratingEl && profile.reviewCount > 0 && profile.averageRating) {
                    const starEl = document.createElement('span');
                    starEl.className = 'star';
                    starEl.textContent = '★';
                    ratingEl.textContent = '';
                    ratingEl.appendChild(starEl);
                    ratingEl.appendChild(document.createTextNode(` ${profile.averageRating} (${profile.reviewCount} ${profile.reviewCount === 1 ? 'avaliação' : 'avaliações'})`));
                    ratingEl.style.display = 'inline-flex';
                    hasMeta = true;
                    hasRating = true;
                }

                if (modalidadeEl && modalidadeTextEl && modalityInfo) {
                    if (modalidadeIconEl) modalidadeIconEl.innerHTML = MODALITY_ICONS[modalityInfo.type] || '';
                    const shortLabel = modalityInfo.label.replace(/^Atende\s+/i, '');
                    modalidadeTextEl.textContent = shortLabel;
                    modalidadeEl.style.display = 'inline-flex';
                    if (metaSepEl && hasRating) metaSepEl.style.display = 'inline';
                    hasMeta = true;
                }

                if (metaEl && hasMeta) {
                    metaEl.style.display = 'flex';
                }

                // Abordagem + até 3 temas (DOM API segura)
                const tagsEl = document.getElementById(`tags-${profile.id}`);
                if (tagsEl) {
                    const approaches = parseListField(profile.abordagens_tecnicas);
                    const topics = parseListField(profile.temas_atuacao);
                    tagsEl.textContent = '';

                    if (approaches.length > 0) {
                        const appSpan = document.createElement('span');
                        appSpan.className = 'lp-tag-approach';
                        appSpan.textContent = approaches[0];
                        tagsEl.appendChild(appSpan);
                    }

                    topics.slice(0, 3).forEach(t => {
                        const topicSpan = document.createElement('span');
                        topicSpan.className = 'lp-tag-topic';
                        topicSpan.textContent = t;
                        tagsEl.appendChild(topicSpan);
                    });

                    if (tagsEl.children.length > 0) {
                        tagsEl.style.display = 'flex';
                    }
                }

                // Injeção de atributos segura via setAttribute e validação de base
                const imgEl = document.getElementById(`img-${profile.id}`);
                if (imgEl && profile.nome) {
                    imgEl.setAttribute('alt', `Psicólogo(a) ${profile.nome}${profile.crp ? ' - CRP ' + profile.crp : ''}`);
                }

                const cardEl = document.getElementById(`card-${profile.id}`);
                if (cardEl && profile.slug) cardEl.setAttribute('data-slug', profile.slug);

                const linkEl = document.getElementById(`link-${profile.id}`);
                if (linkEl && profile.slug) {
                    // O slug já é higienizado pelo backend (só letras e números), mas a API setAttribute protege adicionalmente o href.
                    linkEl.setAttribute('href', `/${profile.slug}?ref=match`);
                }

                const bioEl = document.getElementById(`bio-text-${profile.id}`);
                if (bioEl) {
                    const cleanBio = cleanCardText(profile.bio, 0);
                    if (cleanBio) {
                        bioEl.textContent = cleanBio;
                        bioEl.style.display = '-webkit-box';
                    } else {
                        bioEl.textContent = '';
                        bioEl.style.display = 'none';
                    }
                }
            });
        }
        
        // Ativar botão de Load More baseado na flag hasMore E no limite de cliques
        if (parsed.hasMore === true && clickCount < MAX_CLICKS) {
            loadMoreContainer.style.display = 'block';
        } else {
            loadMoreContainer.style.display = 'none';
        }

        setupFavoriteButtons();
        syncServerFavorites();
        setupWhatsAppButtons(dataToRender);

        loadingScreen.style.transition = 'opacity 0.3s ease';
        loadingScreen.style.opacity = '0';
        setTimeout(() => {
            loadingScreen.style.display = 'none';
            resultsContent.style.opacity = '0';
            resultsContent.style.display = 'block';
            resultsContent.style.transition = 'opacity 0.4s ease';
            requestAnimationFrame(() => {
                resultsContent.style.opacity = '1';
            });
        }, 150);
        
        if (!grid.dataset.cardClickBound) {
            grid.dataset.cardClickBound = 'true';
            grid.addEventListener('click', (e) => {
                const card = e.target.closest('.match-card');
                if (card && !e.target.closest('.heart-icon') && !e.target.closest('.btn-whatsapp-match')) {
                    const slug = card.dataset.slug;
                    if (!e.target.closest('.lp-psi-btn') && !e.target.closest('.btn-profile') && slug) {
                        window.open(`/${slug}?ref=match`, '_blank');
                    }
                }
            });
        }
    }

    // --- LÓGICA DO BOTÃO CARREGAR MAIS ---
    if (btnLoadMore) {
        btnLoadMore.addEventListener('click', () => {
            if (clickCount >= MAX_CLICKS) return;
            
            const lastAnswersStr = sessionStorage.getItem('yelo_lastAnswers');
            if (!lastAnswersStr) {
                showToast("Suas respostas expiraram. Por favor, refaça o questionário.", "error");
                return;
            }
            
            const userAnswers = JSON.parse(lastAnswersStr);
            userAnswers.excludeIds = currentDisplayedIds;
            
            // UI Feedback
            btnLoadMore.disabled = true;
            btnLoadMore.style.opacity = '0.7';
            if (loadMoreSpinner) loadMoreSpinner.style.display = 'inline-block';
            
            fetch(`${BASE_URL}/api/psychologists/match`, {
                method: 'POST',
                credentials: 'include',
                headers: buildActorHeaders(true),
                body: JSON.stringify(userAnswers),
            })
            .then(res => res.ok ? res.json() : { matchTier: 'none', results: [], hasMore: false })
            .then(matchData => {
                // UI Feedback Reset
                btnLoadMore.disabled = false;
                btnLoadMore.style.opacity = '1';
                if (loadMoreSpinner) loadMoreSpinner.style.display = 'none';
                
                if (matchData.results && matchData.results.length > 0) {
                    const newIds = matchData.results.map(r => r.id);
                    currentDisplayedIds = currentDisplayedIds.concat(newIds);
                    sessionStorage.setItem('yelo_excludeIds', JSON.stringify(currentDisplayedIds));
                    
                    clickCount++; // Incrementa o contador de cliques
                    renderData(matchData, true); // true = isAppend
                } else {
                    // Sem mais resultados
                    loadMoreContainer.style.display = 'none';
                    showToast("Você já viu todos os profissionais compatíveis!", "info");
                }
            })
            .catch(() => {
                btnLoadMore.disabled = false;
                btnLoadMore.style.opacity = '1';
                if (loadMoreSpinner) loadMoreSpinner.style.display = 'none';
                showToast("Erro ao buscar mais profissionais.", "error");
            });
        });
    }

    // Função de Notificação (Estilo WhatsApp)
    function showToast(message, type = 'success') {
        // Garante que o container exista
        let container = document.getElementById('pill-notification-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'pill-notification-container';
            document.body.appendChild(container);
        }

        const pill = document.createElement('div');
        pill.className = `pill-notification ${type}`;

        // Ícones para cada tipo
        let iconHtml = '';
        if (type === 'success') {
            iconHtml = '<span class="icon">✅</span>';
        } else if (type === 'error') {
            iconHtml = '<span class="icon">❌</span>';
        } else if (type === 'info') {
            iconHtml = '<span class="icon">ℹ️</span>';
        }

        pill.innerHTML = `${iconHtml}<span>${message}</span>`;
        
        container.appendChild(pill);

        /// a animação CSS cuida da entrada e saída. Apenas removemos o elemento do DOM depois.
        setTimeout(() => {
            pill.remove();
        }, 4500); // O tempo da animação é 4.5s
    }

    init();

    // Função para criar Modal de Bloqueio (Estilo Yelo)
    function createBlockingModal(title, message, redirectUrl) {
        const overlay = document.createElement('div');
        overlay.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.6); z-index:99999; display:flex; align-items:center; justify-content:center; backdrop-filter: blur(3px); animation: modalOverlayFade 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;";
        const modal = document.createElement('div');
        modal.style.cssText = "background:white; padding:30px; border-radius:16px; width:90%; max-width:400px; text-align:center; box-shadow:0 20px 40px rgba(0,0,0,0.2); font-family: 'Inter', sans-serif; animation: modalContentPop 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;";
        modal.innerHTML = `
            <div style="font-size:3rem; margin-bottom:15px;">⚠️</div>
            <h3 style="color:#1B4332; margin:0 0 10px 0; font-size:1.5rem;">${title}</h3>
            <p style="color:#555; font-size:1rem; line-height:1.5; margin-bottom:25px;">${message}</p>
            <button id="btn-block-redirect" style="background:#1B4332; color:white; border:none; padding:12px 30px; border-radius:50px; font-weight:bold; font-size:1rem; cursor:pointer; width:100%; transition: transform 0.2s;">Entendi</button>
        `;
        
        const style = document.createElement('style');
        style.innerHTML = `@keyframes modalOverlayFade { from { opacity: 0; backdrop-filter: blur(0px); } to { opacity: 1; backdrop-filter: blur(3px); } } @keyframes modalContentPop { from { opacity: 0; transform: translateY(30px) scale(0.95); } to { opacity: 1; transform: translateY(0) scale(1); } }`;
        document.head.appendChild(style);
        overlay.appendChild(modal);
        document.body.appendChild(overlay);
        document.getElementById('btn-block-redirect').onclick = () => window.location.href = redirectUrl;
    }

    // --- LÓGICA DO MODAL EXIT-INTENT (FEEDBACK) ---
    const feedbackModal = document.getElementById('exit-feedback-modal');
    if (feedbackModal) {
        let hasShownFeedback = sessionStorage.getItem('yelo_feedback_shown') === 'true';
        let ratingValue = 0;

        const showFeedbackModal = () => {
            if (hasShownFeedback) return;
            hasShownFeedback = true;
            sessionStorage.setItem('yelo_feedback_shown', 'true');
            feedbackModal.style.display = 'flex';
            // Pega o frame seguinte para garantir que a transição do CSS ocorra
            requestAnimationFrame(() => feedbackModal.classList.add('active'));
        };

        const closeFeedbackModal = () => {
            feedbackModal.classList.remove('active');
            setTimeout(() => { feedbackModal.style.display = 'none'; }, 300);
        };

        // 1. Rastreamento Desktop (Mouse saiu para cima)
        document.addEventListener('mouseleave', (e) => {
            if (e.clientY < 5) showFeedbackModal();
        });

        // 2. Rastreamento Mobile (Fallback por tempo após 15 segundos)
        setTimeout(() => {
            showFeedbackModal();
        }, 15000);

        // UI Eventos
        const closeBtn = document.getElementById('close-feedback-btn');
        if(closeBtn) closeBtn.addEventListener('click', closeFeedbackModal);
        
        const stars = document.querySelectorAll('input[name="ux-rating"]');
        stars.forEach(star => {
            star.addEventListener('change', (e) => {
                ratingValue = e.target.value;
            });
        });

        const submitBtn = document.getElementById('submit-feedback-btn');
        if(submitBtn) {
            submitBtn.addEventListener('click', async () => {
                if (ratingValue == 0) {
                    showToast('Por favor, selecione uma nota de 1 a 5 estrelas.', 'error');
                    return;
                }
                const feedbackText = document.getElementById('ux-feedback-text').value;
                submitBtn.textContent = 'Enviando...';
                submitBtn.disabled = true;

                try {
                    const userType = localStorage.getItem('Yelo_user_type') || '';
                    const knownPro = localStorage.getItem('yelo_known_pro') || '';
                    const headers = { 'Content-Type': 'application/json' };
                    if (userType) headers['X-Yelo-User-Type'] = userType;
                    if (knownPro) headers['X-Yelo-Known-Pro'] = knownPro;
                    await fetch(`${BASE_URL}/api/demand/searches`, {
                        method: 'POST',
                        credentials: 'include',
                        headers: buildActorHeaders(true),
                        body: JSON.stringify({
                            searchId: sessionStorage.getItem('currentSearchId') || localStorage.getItem('yelo_current_search_id') || null,
                            user_type: userType || undefined,
                            known_pro: knownPro || undefined,
                            avaliacao_ux: { rating: ratingValue, feedback: feedbackText }
                        })
                    });
                    closeFeedbackModal();
                    showToast('Muito obrigado pelo seu feedback!', 'success');
                } catch (err) {
                    closeFeedbackModal();
                }
            });
        }
    }
});