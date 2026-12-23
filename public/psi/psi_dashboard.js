// Arquivo: psi_dashboard.js (VERSÃO FINAL 2.1)

document.addEventListener('DOMContentLoaded', function () {
    // --- SHADOW TRACKING (TELEMETRIA DE USO) ---
    document.body.addEventListener('click', function (e) {
        // Captura cliques em elementos com classe track-feature ou em links de navegação do menu principal
        const trackEl = e.target.closest('.track-feature') || e.target.closest('.sidebar-nav a') || e.target.closest('.bottom-nav-item');

        if (trackEl) {
            let funcionalidade = trackEl.getAttribute('data-feature');

            // Fallback: se não tiver data-feature explícito, extrai do data-page (ex: 'psi_financeiro.html' vira 'financeiro')
            if (!funcionalidade) {
                const page = trackEl.getAttribute('data-page') || trackEl.getAttribute('data-target-page');
                if (page) {
                    funcionalidade = page.replace('psi_', '').replace('.html', '');
                }
            }

            if (!funcionalidade) return;

            const token = localStorage.getItem('Yelo_token');
            if (!token) return;

            const API_BASE_URL = (typeof window.API_BASE_URL !== 'undefined') ? window.API_BASE_URL : 'http://localhost:3001';

            fetch(`${API_BASE_URL}/api/tracking/uso-feature`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ feature: funcionalidade })
            }).catch(err => { });
        }
    });

    // --- FIX BLINDADO: Eventos Globais Delegados (Benchmarking e Botões Dinâmicos) ---
    document.addEventListener('click', function (e) {
        // 1. Procura por um link com data-page dentro dos cards de KPI
        const link = e.target.closest('.kpi-card a[data-page]');
        if (link) {
            e.preventDefault();
            const pageToLoad = link.getAttribute('data-page');
            if (pageToLoad && typeof window.loadPage === 'function') {
                window.loadPage(pageToLoad);
            }
        }

        // 2. Fix para o botão "Melhorar meu perfil" que carrega dinamicamente
        const btnMelhorarPerfil = e.target.closest('.modern-hero-cta');
        if (btnMelhorarPerfil) {
            e.preventDefault();
            if (typeof window.loadPage === 'function') {
                window.loadPage('psi_meu_perfil.html');
            }
        }
    }, true); // Usa capture phase para garantir que o clique não seja bloqueado por outros elementos


    let psychologistData = null;

    // --- EXPOSIÇÃO DE ESTADO PARA MÓDULOS ---
    window.getPsychologistData = () => psychologistData;
    window.setPsychologistData = (data) => { psychologistData = data; };
    window.isYeloNewPricingActive = (data) => {
        const ref = data || psychologistData;
        if (ref && typeof ref.isNewPricingActive === 'boolean') return ref.isNewPricingActive;
        return Date.now() >= Date.parse('2027-01-01T00:00:00-03:00');
    };
    window.isYeloComunidadeTrialEligible = (data) => {
        const ref = data || psychologistData;
        if (!ref || ref.is_exempt) return false;
        const hasSub = Boolean(ref.stripeSubscriptionId || ref.subscriptionId);
        return String(ref.plano || '').trim() === 'Comunidade'
            && !hasSub
            && !ref.firstPaidAt
            && !ref.subscribedAt
            && !ref.canceledAt;
    };
    window.atualizarInterfaceLateral = atualizarInterfaceLateral;

    const mainContent = document.getElementById('main-content');

    // Estado global para contar conversas não lidas
    window.psiUnreadConversations = new Set();

    // --- ESTILOS GLOBAIS (BADGE + BLOQUEIO) ---
    const globalStyles = document.createElement('style');
    globalStyles.innerHTML = `
        /* BADGE DA SIDEBAR */
        .sidebar-badge {
            background-color: #E63946; /* Vermelho Alerta (Mais visível) */
            color: white;
            border-radius: 50px;
            min-width: 20px;
            height: 20px;
            padding: 0 6px;
            margin-left: auto; /* Empurra para o canto direito no flexbox sem sobrepor o texto */
            display: none;
            font-size: 11px;
            font-weight: 800;
            align-items: center;
            justify-content: center;
            z-index: 10;
        }
        .sidebar-badge.visible { display: flex; }
        .sidebar-nav li a { position: relative; }

        /* MODO RESTRITO (SEM PLANO) - Substitui o antigo Lock Overlay */
        .dashboard-main.restricted-mode button, 
        .dashboard-main.restricted-mode input, 
        .dashboard-main.restricted-mode textarea, 
        .dashboard-main.restricted-mode select, 
        .dashboard-main.restricted-mode a {
            pointer-events: none !important;
            opacity: 0.5 !important;
            cursor: not-allowed !important;
            filter: grayscale(100%);
        }

        /* Banner Flutuante de Restrição */
        .restriction-floating-banner {
            position: fixed;
            bottom: 30px;
            left: 50%;
            transform: translateX(-50%);
            background-color: #1B4332;
            color: white;
            padding: 15px 30px;
            border-radius: 50px;
            box-shadow: 0 10px 40px rgba(0,0,0,0.3);
            z-index: 10000;
            display: flex;
            align-items: center;
            gap: 20px;
            font-size: 1rem;
            animation: fadeInUp 0.5s ease-out;
            width: max-content;
            max-width: 90%;
            border: 1px solid #FFEE8C;
        }
        
        .restriction-floating-banner button {
            background: #FFEE8C;
            color: #1B4332;
            border: none;
            padding: 8px 20px;
            border-radius: 20px;
            font-weight: 800;
            cursor: pointer;
            font-size: 0.9rem;
            transition: transform 0.2s;
            pointer-events: auto !important; /* Garante clique */
            opacity: 1 !important;
            filter: none !important;
        }
        
        .restriction-floating-banner button:hover {
            transform: scale(1.05);
        }

        @keyframes fadeInUpBanner {
            from { opacity: 0; transform: translate(-50%, 20px); }
            to { opacity: 1; transform: translate(-50%, 0); }
        }

        /* ANIMAÇÃO PULSE (BOTÃO DESTAQUE) */
        @keyframes pulse-green {
            0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(27, 67, 50, 0.7); }
            70% { transform: scale(1.03); box-shadow: 0 0 0 10px rgba(27, 67, 50, 0); }
            100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(27, 67, 50, 0); }
        }
        .btn-pulse-effect {
            animation: pulse-green 2s infinite;
        }

        /* BOTÕES MOSTRAR MAIS ESTILO PÍLULA (ARTIGOS) */
        #btn-load-more-articles {
            background: transparent !important;
            border: 1.5px solid var(--verde-escuro, #1B4332) !important;
            color: var(--verde-escuro, #1B4332) !important;
            border-radius: 50px !important;
            text-decoration: none !important;
            font-weight: 600 !important;
            box-shadow: none !important;
            padding: 8px 26px !important;
            margin: 0 auto !important;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: fit-content;
        }
        #btn-load-more-articles:hover {
            color: var(--verde-escuro, #1B4332) !important;
            background: #f0fdf4 !important;
            transform: translateY(-1px) !important;
        }
    `;
    document.head.appendChild(globalStyles);

    // Função para controlar a badge no menu
    function updateSidebarBadge(pageName, show) {
        let targetPage = pageName;
        // O motivo da bolinha amarela aparecer em Ajustes foi eliminado:
        // if (pageName === 'psi_caixa_de_entrada.html') {
        //     targetPage = 'psi_ajustes_hub.html';
        // }

        const updateBadgeOnElement = (element, isBottomNav = false) => {
            if (!element) return;
            let badge = element.querySelector('.sidebar-badge');
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'sidebar-badge';
                if (isBottomNav) {
                    badge.style.position = 'absolute';
                    badge.style.top = '0';
                    badge.style.right = '10px';
                    badge.style.transform = 'none';
                    badge.style.margin = '0';
                    element.style.position = 'relative';
                }
                element.appendChild(badge);
            }

            // Permite receber um número direto ou boolean
            let num = 0;
            if (typeof show === 'number') {
                num = show;
            } else if (show === true) {
                num = window.psiUnreadConversations ? window.psiUnreadConversations.size : 0;
            }

            if (num > 0) {
                badge.textContent = num > 99 ? '99+' : num;
                badge.classList.add('visible');
                badge.style.display = 'flex';
            } else {
                badge.classList.remove('visible');
                badge.textContent = '';
                badge.style.display = 'none';
            }
        };

        // Atualiza na sidebar desktop
        updateBadgeOnElement(document.querySelector(`.sidebar-nav a[data-page="${targetPage}"]`), false);
        // Atualiza na bottom nav mobile
        updateBadgeOnElement(document.querySelector(`.bottom-nav-item[data-target-page="${targetPage}"]`), true);

        // Atualiza no sino do header mobile (Avisos)
        if (targetPage === 'psi_avisos.html') {
            const mobileAvisosTrigger = document.getElementById('mobile-avisos-trigger');
            if (mobileAvisosTrigger) {
                let badge = mobileAvisosTrigger.querySelector('.sidebar-badge');
                if (!badge) {
                    badge = document.createElement('span');
                    badge.className = 'sidebar-badge';
                    badge.style.position = 'absolute';
                    badge.style.top = '-2px';
                    badge.style.right = '-2px';
                    badge.style.transform = 'none';
                    badge.style.margin = '0';
                    badge.style.padding = '0 5px';
                    badge.style.fontSize = '9px';
                    mobileAvisosTrigger.appendChild(badge);
                }

                let num = 0;
                if (typeof show === 'number') num = show;
                else if (show === true) num = window.psiUnreadConversations ? window.psiUnreadConversations.size : 0;

                if (num > 0) {
                    badge.textContent = num > 99 ? '99+' : num;
                    badge.classList.add('visible');
                    badge.style.display = 'flex';
                } else {
                    badge.classList.remove('visible');
                    badge.textContent = '';
                    badge.style.display = 'none';
                }
            }
        }
    }
    window.updateSidebarBadge = updateSidebarBadge;

    // --- MÓDULO DA SIDEBAR (MENU E UPLOAD) ---
    if (window.PsiSidebar) {
        window.PsiSidebar.initMenu();
        window.PsiSidebar.initUpload();
    }

    // --- LÓGICA DO BOTÃO SAIR (LOGOUT) ---
    const btnsLogout = document.querySelectorAll('.btn-logout-action, #btn-logout, #btn-logout-mobile');
    btnsLogout.forEach(btn => {
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation(); // Impede interferência de cliques da sidebar
            const span = this.querySelector('span') || this;
            span.textContent = "Saindo...";
            localStorage.removeItem('Yelo_token');
            localStorage.removeItem('yelo_last_psi_page'); // Limpa resquícios da versão antiga
            sessionStorage.removeItem('yelo_last_psi_page');
            window.location.href = '/';
        });
    });

    // --- HELPERS E FETCH (Agora importados via scripts globais em /js) ---
    const showToast = window.showToast;
    const formatImageUrl = window.formatImageUrl;
    const apiFetch = window.apiFetch;

    // --- FUNÇÃO AUXILIAR: TRADUZ MARKDOWN PARA HTML E MANTÉM QUEBRAS DE LINHA ---
    window.formatTextContent = function (text) {
        if (!text) return '';
        let formatted = text;

        // Normaliza &amp; para & dentro de URLs para que os regexes funcionem mesmo com HTML pré-sanitizado
        formatted = formatted.replace(/(https?:\/\/[^\s<]+|\/psi\/[^\s<]+|psi_[^\s<]+)/g, function(url) {
            return url.replace(/&amp;/g, '&');
        });

        // Formatações Markdown padrão
        formatted = formatted.replace(/'''([\s\S]*?)'''/g, '<code style="background:#f4f4f4; padding:2px 6px; border-radius:4px; font-family:monospace; color:#333; font-size:0.9em;">$1</code>');
        formatted = formatted.replace(/__([\s\S]*?)__/g, '<u>$1</u>');
        formatted = formatted.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
        formatted = formatted.replace(/\*([^*\n]+?)\*/g, '<strong>$1</strong>');
        formatted = formatted.replace(/_([\s\S]*?)_/g, '<em>$1</em>');
        formatted = formatted.replace(/~([\s\S]*?)~/g, '<del>$1</del>');

        // Helper para gerar o Mention Pill da Discussão do Fórum
        const buildForumMentionPillHtml = (id) => {
            const cached = (typeof window !== 'undefined' && window.forumSnippetsCache && window.forumSnippetsCache[id]) ? window.forumSnippetsCache[id] : null;
            const hasRealTitle = cached && cached.title && !cached.notFound;
            const title = hasRealTitle ? cached.title : `#${id}`;
            const titleAttr = hasRealTitle ? `Abrir discussão #${id}: ${cached.title}` : `Abrir discussão #${id}`;
            return `<a href="javascript:void(0)" onclick="window.yeloOpenForumPost(${id})" class="forum-mention-pill" data-post-id="${id}" title="${titleAttr}"><span class="mention-pill-text mention-pill-${id}">${title}</span></a>`;
        };

        // 1. URLs de tópicos do fórum (ex: http://localhost:3001/psi/psi_dashboard.html?tab=forum&post=502)
        const forumUrlRegex = /(?:https?:\/\/[^\s<]+)?(?:\/psi\/|psi_|\/forum\/|\/posts\/|\.html|\?tab=forum)[^\s<]*(?:[?&#]|&amp;)(?:postId|post)=(\d+)[^\s<]*/gi;
        formatted = formatted.replace(forumUrlRegex, function(match, id) {
            return buildForumMentionPillHtml(id);
        });

        // 2. Rotas diretas de posts (ex: /posts/502 ou /api/forum/posts/502 ou /forum/502)
        const forumRouteRegex = /(?:https?:\/\/[^\s<]+)?(?:\/api\/forum\/posts\/|\/posts\/|\/forum\/|\/topico\/)(\d+)\b[^\s<]*/gi;
        formatted = formatted.replace(forumRouteRegex, function(match, id) {
            return buildForumMentionPillHtml(id);
        });

        // 3. Menções e hashtags (#502, @topico:502), ignorando tags HTML já geradas
        formatted = formatted.replace(/(<[^>]+>)|((?:^|[\s(])(?:#|@topico:|@post:|#topico:)(\d+)\b)/gi, function(match, tag, fullMention, id) {
            if (tag) return tag;
            const prefix = match.match(/^[\s(]/) ? match[0] : '';
            return `${prefix}${buildForumMentionPillHtml(id)}`;
        });

        // 4. Links externos genéricos (preservando tags HTML já geradas)
        formatted = formatted.replace(/(<[^>]+>)|(https?:\/\/[^\s<]+)/gi, function(match, tag, url) {
            if (tag) return tag;
            return `<a href="${url}" target="_blank" rel="noopener noreferrer" style="color: #1B4332; text-decoration: underline; font-weight: 600; word-break: break-all;">${url}</a>`;
        });

        // 5. Quebras de linha por último
        formatted = formatted.replace(/\n/g, '<br>');

        return formatted;
    };

    window.yeloOpenForumPost = function(postId) {
        const parsedId = parseInt(postId, 10);
        if (isNaN(parsedId)) return;

        if (typeof window.loadFullPost === 'function' && document.getElementById('forum-posts-container')) {
            window.loadFullPost(parsedId);
        } else {
            window.yeloPostToOpen = parsedId;
            const forumNav = document.querySelector('[data-page="forum"]') || 
                             document.querySelector('[data-target-page="psi_forum.html"]') || 
                             document.querySelector('a[data-page="psi_forum.html"]');
            if (forumNav) {
                forumNav.click();
            } else if (typeof window.loadPage === 'function') {
                window.loadPage('psi_forum.html');
            }
        }
    };

    async function fetchPsychologistData() {
        const token = localStorage.getItem('Yelo_token');
        if (!token) {
            localStorage.removeItem('yelo_last_psi_page'); // Limpa resquícios da versão antiga
            sessionStorage.removeItem('yelo_last_psi_page');
            // Salva intenção de post/comentário caso o usuário não esteja logado e tenha vindo do e-mail
            const urlParams = new URLSearchParams(window.location.search);
            const intentPostVal = urlParams.get('postId') || urlParams.get('post');
            if (intentPostVal) {
                localStorage.setItem('yelo_intent_post', intentPostVal);
            }
            if (urlParams.has('commentId')) {
                localStorage.setItem('yelo_intent_comment', urlParams.get('commentId'));
            }
            const currentUrl = window.location.pathname + window.location.search;
            window.location.href = '/login?redirect=' + encodeURIComponent(currentUrl);
            return false;
        }
        try {
            // Adicionado timestamp (?t=...) para evitar que o navegador use dados velhos do cache
            const response = await fetch(`${API_BASE_URL}/api/psychologists/me?t=${new Date().getTime()}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (response.ok) {
                psychologistData = await response.json();

                // Sincroniza o nome e foto no LocalStorage para o Header Público
                if (psychologistData.nome) {
                    localStorage.setItem('Yelo_user_name', psychologistData.nome);
                }
                if (psychologistData.fotoUrl) {
                    localStorage.setItem('Yelo_user_photo', psychologistData.fotoUrl);
                }

                // --- SANITIZAÇÃO DE DADOS LEGADOS (GHOST TAGS) ---
                // Impede que tags antigas fiquem presas e invisíveis no painel de edição
                const sanitizeTags = (field) => {
                    if (!psychologistData[field]) return;
                    let arr = psychologistData[field];

                    if (typeof arr === 'string') {
                        if (arr.trim().startsWith('[')) {
                            try { arr = JSON.parse(arr); } catch (e) { arr = [arr]; }
                        } else {
                            arr = [arr];
                        }
                    }

                    if (Array.isArray(arr)) {
                        let clean = [];
                        arr.flat(Infinity).forEach(tag => {
                            if (!tag) return;
                            let t = typeof tag === 'string' ? tag.trim() : tag;

                            // Divide strings legadas concatenadas por vírgula (Ignora vírgula dentro de parênteses como no TDAH)
                            let subTags = [t];
                            if (typeof t === 'string' && t.includes(',')) {
                                subTags = t.split(/,(?![^\(\)]*\))/).map(s => s.trim());
                            }

                            subTags.forEach(subT => {
                                if (!subT) return;
                                if (field === 'praticas_inclusivas') {
                                    if (subT === "Que faça parte da comunidade LGBTQIAPN+" || subT === "Comunidade LGBTQIAPN+") clean.push("Faz parte da comunidade LGBTQIAPN+ / Afirmativa");
                                    else if (subT === "LGBTQIAPN+ friendly" || subT === "LGBTQIAPN+ Friendly") clean.push("LGBTQIAPN+ Friendly 🏳️‍🌈");
                                    else if (subT.includes("não-branca") || subT.includes("Antirracista")) clean.push("Pessoa não-branca // Prática Antirracista");
                                    else if (subT.includes("Feminista")) clean.push("Perspectiva Feminista");
                                    else if (subT.includes("Neurodiversidade") || subT.includes("TDAH") || subT.includes("Autismo")) clean.push("Neurodiversidade (TDAH, Autismo)");
                                    else if (subT === "Faz parte da comunidade LGBTQIAPN+ / Afirmativa" || subT === "LGBTQIAPN+ Friendly 🏳️‍🌈") clean.push(subT);
                                    else if (subT !== "Indiferente" && subT !== "Nenhuma específica") clean.push(subT);
                                } else {
                                    if (subT !== "Indiferente" && subT !== "Nenhuma específica") clean.push(subT);
                                }
                            });
                        });
                        psychologistData[field] = [...new Set(clean)];
                    }
                };

                const multiSelectFields = ['temas_atuacao', 'publico_alvo', 'praticas_inclusivas', 'abordagens_tecnicas', 'modalidade', 'disponibilidade_periodo', 'estilo_terapia'];
                multiSelectFields.forEach(f => sanitizeTags(f));

                atualizarInterfaceLateral();
                return true;
            } else if (response.status === 401) {
                // Apenas 401 (Não autorizado) deve causar logout
                throw new Error("Token inválido");
            } else {
                // Erros 500, 502, 503 (Servidor/Banco) não devem deslogar o usuário
                return false; // Retorna false para tratar na inicialização
            }
        } catch (error) {
            if (error.message === "Token inválido") {
                localStorage.removeItem('Yelo_token');
                localStorage.removeItem('yelo_last_psi_page'); // Limpa resquícios da versão antiga
                sessionStorage.removeItem('yelo_last_psi_page');
                const currentUrl = window.location.pathname + window.location.search;
                window.location.href = '/login?redirect=' + encodeURIComponent(currentUrl);
            } else {
                // Não desloga em erro de rede/fetch
            }
            return false;
        }
    }

    function atualizarInterfaceLateral() {
        if (!psychologistData) return;
        const nameEl = document.getElementById('psi-sidebar-name');
        const imgEl = document.getElementById('psi-sidebar-photo');
        if (nameEl) nameEl.textContent = psychologistData.nome;
        if (imgEl) {
            imgEl.src = formatImageUrl(psychologistData.fotoUrl);
            // Correção para imagem quebrada (404)
            imgEl.onerror = function () { this.src = 'https://placehold.co/70x70/1B4332/FFFFFF?text=Psi'; };
        }
        const btnLink = document.getElementById('btn-view-public-profile');
        if (btnLink && psychologistData.slug) btnLink.href = `/${psychologistData.slug}`;

        // --- NOVO: Atualiza a foto na tela de Ajustes de Perfil (Modo Mobile) ---
        const mobileImgEl = document.getElementById('mobile-profile-photo-preview');
        if (mobileImgEl) {
            mobileImgEl.src = formatImageUrl(psychologistData.fotoUrl);
            mobileImgEl.onerror = function () { this.src = 'https://placehold.co/120x120/1B4332/FFFFFF?text=Psi'; };
        }

        // --- NOVO: Atualiza o Nível Globalmente na Sidebar e no Header Mobile ---
        const xpVal = Number(psychologistData.xp || 0);
        let level = String(psychologistData.authority_level || 'nivel_iniciante').trim();
        if (level === 'nivel_mentor' || xpVal >= 15000) level = 'nivel_mentor';
        else if (level === 'nivel_especialista' || xpVal >= 5000) level = 'nivel_especialista';
        else if (level === 'nivel_ativo' || xpVal >= 1500) level = 'nivel_ativo';
        else if (level === 'nivel_verificado' || xpVal >= 500) level = 'nivel_verificado';

        const levelMap = { 'nivel_iniciante': 'Iniciante', 'nivel_verificado': 'Verificado', 'nivel_ativo': 'Ativo', 'nivel_especialista': 'Especialista', 'nivel_mentor': 'Mentor' };
        const isMentor = level === 'nivel_mentor';
        const levelHtml = `${isMentor ? '👑' : '🔥'} Nível: <strong>${levelMap[level] || 'Iniciante'}</strong>`;
        const levelDisplaySidebar = document.getElementById('psi-sidebar-level');
        if (levelDisplaySidebar) {
            levelDisplaySidebar.innerHTML = levelHtml;
            if (isMentor) {
                levelDisplaySidebar.style.background = '#FFF8DB';
                levelDisplaySidebar.style.borderColor = '#FDE68A';
            }
        }
        const levelDisplayMobile = document.getElementById('psi-mobile-level');
        if (levelDisplayMobile) {
            levelDisplayMobile.innerHTML = levelHtml;
            if (isMentor) {
                levelDisplayMobile.style.background = '#FFF8DB';
                levelDisplayMobile.style.border = '1px solid #FDE68A';
            }
        }

        // --- NOVO: Renderiza as badges ---
        if (psychologistData) {
            if (window.renderSidebarBadges) window.renderSidebarBadges(psychologistData);
            if (window.YeloDevRoleSwitcher && typeof window.YeloDevRoleSwitcher.initPsiUI === 'function') {
                window.YeloDevRoleSwitcher.initPsiUI(psychologistData);
            }
        }
    }

    // --- FUNÇÃO DE BLOQUEIO GERAL (NOVA) ---
    function verificarBloqueioGeral(url) {
        if (!psychologistData) return;

        // Páginas permitidas mesmo com o status inativo (para assinar, ajustar perfil, suporte ou exclusão)
        const paginasPermitidas = ['psi_assinatura.html', 'psi_ajustes_hub.html', 'psi_caixa_de_entrada.html', 'psi_excluir_conta.html', 'psi_novidades.html', 'psi_faq.html'];

        // O Paywall de fim de teste é acionado quando o status muda para inactive
        const estaInativo = psychologistData.status === 'inactive';

        const mainEl = document.querySelector('.dashboard-main');
        const paywallOverlay = document.getElementById('paywall-overlay');
        const bannerAnterior = document.querySelector('.restriction-floating-banner');
        const trialPremiumBanner = document.getElementById('trial-premium-banner');


        if (!mainEl) return;

        // 1. Limpa os bloqueios visuais da tela anterior
        mainEl.classList.remove('blocked-view');
        mainEl.classList.remove('restricted-mode');
        if (paywallOverlay) paywallOverlay.style.display = 'none';
        if (trialPremiumBanner) trialPremiumBanner.style.display = 'none'; // Esconde o banner de trial por padrão
        if (bannerAnterior) bannerAnterior.remove();

        const isNewPricing = window.isYeloNewPricingActive(psychologistData);

        // Usuários VIP/Isentos nunca são bloqueados
        if (psychologistData.is_exempt) return;

        // 2. Aplica o Paywall se estiver inativo e em página restrita
        if (estaInativo && !paginasPermitidas.includes(url)) {
            mainEl.classList.add('blocked-view');

            if (paywallOverlay) {
                const paywallTitle = paywallOverlay.querySelector('h2');
                const paywallText = paywallOverlay.querySelector('p');
                const paywallBtn = paywallOverlay.querySelector('button');
                if (!isNewPricing) {
                    if (paywallTitle) paywallTitle.textContent = 'Seu período de teste terminou!';
                    if (paywallText) paywallText.textContent = 'Seu período de avaliação gratuita acabou! Mas seus pacientes continuam esperando por você. Assine agora para manter seu perfil visível nos resultados e desbloquear recursos exclusivos.';
                    if (paywallBtn) paywallBtn.textContent = 'Ativar Agora';
                }
                paywallOverlay.style.display = 'flex';
            } else {
                mainEl.classList.add('restricted-mode');
                const banner = document.createElement('div');
                banner.className = 'restriction-floating-banner';
                banner.innerHTML = `<span>🔒 Seu período de teste expirou. Ative o Premium para continuar.</span><button onclick="window.loadPage('psi_assinatura.html')">Assinar Agora</button>`;
                document.body.appendChild(banner);
            }
        } else if (psychologistData.showTrialBanner && trialPremiumBanner) {
            // Exibe o banner de trial premium se a flag do backend for true
            trialPremiumBanner.style.display = 'flex';
            const titleEl = document.getElementById('trial-premium-title');
            const messageEl = document.getElementById('trial-premium-message');
            const btnEl = document.getElementById('trial-premium-btn') || trialPremiumBanner.querySelector('button');
            if (!isNewPricing) {
                if (titleEl) titleEl.textContent = psychologistData.trialBannerMessage || "Complete seu CPF para liberar o Plano Essencial!";
                if (messageEl) messageEl.textContent = "Seu perfil está quase pronto! Adicione seu CPF para ativar seus 7 dias de teste grátis do Plano Essencial e começar a receber pacientes.";
                if (btnEl) {
                    btnEl.textContent = "Completar Agora";
                    btnEl.onclick = () => window.loadPage('psi_meu_perfil.html');
                }
            } else {
                if (titleEl) titleEl.textContent = psychologistData.trialBannerMessage || "Ative o Plano Essencial com 7 dias grátis!";
                if (messageEl) messageEl.textContent = "Cadastre seu cartão na página de Assinatura para testar a vitrine completa por 7 dias grátis antes da primeira cobrança.";
                if (btnEl) {
                    btnEl.textContent = "Ver Planos";
                    btnEl.onclick = () => window.loadPage('psi_assinatura.html');
                }
            }
        }

        // Banner informativo para quem já é assinante após a virada de preços (preço e condições preservados)
        const legacyNoticeBanner = document.getElementById('legacy-pricing-notice-banner');
        if (legacyNoticeBanner) {
            if (isNewPricing && psychologistData.isLegacySubscriber && !localStorage.getItem('yelo_dismissed_legacy_notice_v1')) {
                legacyNoticeBanner.style.display = 'flex';
                const btnDismissLegacy = document.getElementById('btn-dismiss-legacy-notice');
                if (btnDismissLegacy) {
                    btnDismissLegacy.onclick = () => {
                        legacyNoticeBanner.style.display = 'none';
                        localStorage.setItem('yelo_dismissed_legacy_notice_v1', '1');
                    };
                }
            } else {
                legacyNoticeBanner.style.display = 'none';
            }
        }
    }

    // --- FUNÇÃO PARA OCULTAR LEMBRETE DE INTERAÇÃO ---
    function verificarLembreteInteracao() {
        const interactionReminder = document.getElementById('interaction-reminder-card');
        if (interactionReminder && psychologistData) {
            const prog = psychologistData.gamificationProgress || {};
            const totalInteractions = (prog.semeador || prog.blogPostCount || 0) +
                (prog.vozAtiva || prog.forumActivityCount || 0) +
                (prog.conselheiro || prog.answerCount || 0);

            const dismissedUntil = localStorage.getItem('Yelo_interaction_dismissed');
            const isDismissed = dismissedUntil && Date.now() < parseInt(dismissedUntil, 10);

            if (totalInteractions > 0 || isDismissed) {
                interactionReminder.style.display = 'none';
            }

            const btnDismiss = document.getElementById('btn-dismiss-interaction');
            if (btnDismiss) {
                btnDismiss.onclick = () => {
                    interactionReminder.style.display = 'none';
                    localStorage.setItem('Yelo_interaction_dismissed', Date.now() + (7 * 24 * 60 * 60 * 1000));
                };
            }
        }
    }

    function inicializarAjustesHub() {
        const btnPublic = document.getElementById('hub-btn-public-profile');
        if (btnPublic && psychologistData && psychologistData.slug) {
            btnPublic.href = `/${psychologistData.slug}`;
        }
    }

    const PSI_ROUTE_ALIASES = {
        '/psi/meu-perfil': 'psi_meu_perfil.html',
        'meu-perfil': 'psi_meu_perfil.html',
        '/psi/comunidade': 'psi_comunidade.html',
        'comunidade': 'psi_comunidade.html',
        '/psi/forum': 'psi_forum.html',
        'forum': 'psi_forum.html',
        '/psi/blog': 'psi_blog.html',
        'blog': 'psi_blog.html',
        '/psi/financeiro': 'psi_financeiro.html',
        'financeiro': 'psi_financeiro.html',
        '/psi/assinatura': 'psi_assinatura.html',
        'assinatura': 'psi_assinatura.html',
        '/psi/analytics': 'psi_analytics.html',
        'analytics': 'psi_analytics.html',
        '/psi/pacientes': 'psi_pacientes.html',
        'pacientes': 'psi_pacientes.html',
        '/psi/avisos': 'psi_avisos.html',
        'avisos': 'psi_avisos.html',
        '/psi/jornada': 'psi_jornada.html',
        'jornada': 'psi_jornada.html',
        '/psi/visao-geral': 'psi_visao_geral.html',
        'visao-geral': 'psi_visao_geral.html'
    };

    function normalizePsiPageUrl(rawUrl) {
        if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
        const [rawPath, query] = rawUrl.trim().split('?');
        const cleanKey = rawPath.replace(/\/+$/, '').toLowerCase();
        const mapped = PSI_ROUTE_ALIASES[cleanKey]
            || (/^\/psi\/[a-z0-9_]+\.html$/i.test(rawPath) ? rawPath.replace(/^\/psi\//i, '') : rawPath);
        return query ? `${mapped}?${query}` : mapped;
    }

    let currentPageUrl = 'psi_visao_geral.html';

    window.loadPage = function (url) {
        if (!url) return;
        url = normalizePsiPageUrl(url);

        window.appHistory = window.appHistory || [];
        window.appForwardHistory = window.appForwardHistory || [];

        if (!window.isHistoryNav) {
            if (window.appHistory[window.appHistory.length - 1] !== url) {
                window.appHistory.push(url);
                window.appForwardHistory = [];
            }
        }
        window.isHistoryNav = false;

        currentPageUrl = url;

        // NOVO: Extrai parâmetros do link (ex: psi_forum.html?postId=123 ou tab=forum&post=123)
        const [pageUrl, queryString] = url.split('?');
        if (queryString && (queryString.includes('postId=') || queryString.includes('post='))) {
            const params = new URLSearchParams(queryString);
            window.yeloPostToOpen = params.get('postId') || params.get('post');
            if (params.has('commentId')) {
                window.yeloCommentToHighlight = params.get('commentId');
            }
        }

        // --- V6: Limpeza de listeners da página de Blog ---
        if (typeof window.cleanupBlog === 'function') {
            window.cleanupBlog();
            window.cleanupBlog = null;
        }

        // --- Limpeza do estado da página Jornada ---
        if (typeof window.cleanupPaginaJornada === 'function') {
            window.cleanupPaginaJornada();
        }

        // --- Limpeza de modais/portais movidos para document.body por subpáginas SPA ---
        if (typeof window.cleanupPacientesAgenda === 'function') {
            window.cleanupPacientesAgenda();
            window.cleanupPacientesAgenda = null;
        }
        document.querySelectorAll(
            'body > [data-yelo-page-portal], body > #modal-event-actions, body > #modal-appt-form, body > #modal-calendar-picker, body > #modal-patient-detail, body > #modal-patient-form, body > #modal-cancelamento, body > #qna-answer-modal'
        ).forEach((el) => el.remove());

        // Salva a página atual para persistir após o refresh
        sessionStorage.setItem('yelo_last_psi_page', url);
        // Spinner de carregamento entre páginas
        mainContent.innerHTML = `
            <div class="loader-wrapper" style="height: 100%; min-height: 400px; align-items: center;">
                <div class="loader-spinner"></div>
            </div>`;

        document.querySelectorAll('.sidebar-nav li').forEach(li => li.classList.remove('active'));
        document.querySelectorAll('.bottom-nav-item').forEach(b => b.classList.remove('active'));

        // Garante que o menu inferior reapareça se estivesse oculto pelo Smart Scroll
        const bNav = document.querySelector('.mobile-bottom-nav');
        if (bNav) bNav.classList.remove('nav-hidden');

        // Garante que o header mobile reapareça caso tenha sido oculto por alguma tela full-screen (como posts do fórum)
        const mHeader = document.querySelector('.mobile-header');
        if (mHeader) mHeader.style.display = '';
        const dMainPad = document.querySelector('.dashboard-main');
        if (dMainPad && window.innerWidth <= 992) {
            dMainPad.style.paddingTop = '';
            dMainPad.style.paddingLeft = '';
            dMainPad.style.paddingRight = '';
        }

        const cleanUrl = String(url || '').split('?')[0].split('#')[0].replace(/^\/psi\//, '');
        let activeLink = document.querySelector(`.sidebar-nav a[data-page="${cleanUrl}"]`);
        let activeBottomLink = document.querySelector(`.bottom-nav-item[data-target-page="${cleanUrl}"]`);

        if (!activeLink || !activeBottomLink) {
            let hubPage = '';
            if (['psi_pacientes.html', 'psi_financeiro.html', 'psi_analytics.html', 'psi_favoritos_analytics.html', 'psi_calculadora_honorarios.html', 'psi_manual_conversao.html', 'psi_seguranca_clinica.html'].includes(cleanUrl)) {
                hubPage = 'psi_clinica_hub.html';
            } else if (['psi_historico_contatos.html', 'psi_jornada.html', 'psi_blog.html', 'psi_forum.html', 'psi_forum_modern.html', 'psi_comunidade.html', 'psi_hub.html', 'psi_lista_espera.html'].includes(cleanUrl)) {
                hubPage = 'psi_evolucao_hub.html';
            } else if (['psi_meu_perfil.html', 'psi_assinatura.html', 'psi_caixa_de_entrada.html', 'psi_excluir_conta.html', 'psi_novidades.html', 'psi_faq.html'].includes(cleanUrl)) {
                hubPage = 'psi_ajustes_hub.html';
            }

            if (hubPage) {
                if (!activeLink) activeLink = document.querySelector(`.sidebar-nav a[data-page="${hubPage}"]`);
                if (!activeBottomLink) activeBottomLink = document.querySelector(`.bottom-nav-item[data-target-page="${hubPage}"]`);
            }
        }

        if (activeLink) activeLink.closest('li').classList.add('active');
        if (activeBottomLink) activeBottomLink.classList.add('active');

        // Destaca o sino no header se for a página de avisos
        const mobileAvisosTrigger = document.getElementById('mobile-avisos-trigger');
        if (mobileAvisosTrigger) {
            if (cleanUrl === 'psi_avisos.html') {
                mobileAvisosTrigger.style.backgroundColor = '#f0fdf4';
                mobileAvisosTrigger.style.color = 'var(--verde-escuro)';
            } else {
                mobileAvisosTrigger.style.backgroundColor = 'transparent';
                mobileAvisosTrigger.style.color = '#1B4332';
            }
        }

        // --- OTIMIZAÇÃO: PRÉ-FETCH DE DADOS (Paralelismo) ---
        // Dispara a busca de dados IMEDIATAMENTE, sem esperar o HTML carregar
        let dataPromise = null;
        if (url.includes('psi_blog.html')) {
            dataPromise = apiFetch(`${API_BASE_URL}/api/psychologists/me/posts?page=1&limit=3`).then(r => r.ok ? r.json() : null).catch(() => null);
        } else if (url.includes('psi_comunidade.html')) {
            dataPromise = apiFetch(`${API_BASE_URL}/api/qna?page=1&limit=500`).then(r => r.ok ? r.json() : null).catch(() => null);
        } else if (url.includes('psi_forum.html')) {
            // Busca 4 itens (3 para exibir + 1 para checar se tem mais), informando o tamanho real da página para o offset
            dataPromise = apiFetch(`${API_BASE_URL}/api/forum/posts?filter=recentes&search=&page=1&limit=4&pageSize=3`).then(r => r.ok ? r.json() : null).catch(() => null);
        }

        // Se for a caixa de entrada, remove a badge
        if (url.includes('caixa_de_entrada')) {
            window.psiUnreadConversations.clear();
            updateSidebarBadge('psi_caixa_de_entrada.html', false);
        }

        // FIX: Garante que o arquivo seja buscado da raiz da pasta /psi/ com cache-busting dinâmico
        const fetchUrl = url.startsWith('/') ? url : `/psi/${url}`;
        fetch(fetchUrl + '?v=' + new Date().getTime()).then(r => r.ok ? r.text() : Promise.reject(url))
            .then(html => {
                mainContent.innerHTML = html;

                // FIX: Reseta o scroll do container e da janela
                const dMain = document.querySelector('.dashboard-main');
                if (dMain) dMain.scrollTop = 0;
                if (window.innerWidth <= 992) {
                    window.scrollTo(0, 0);
                    if (document.documentElement) document.documentElement.scrollTop = 0;
                    if (document.body) document.body.scrollTop = 0;
                }

                // --- VERIFICAÇÃO DE BLOQUEIO ---
                verificarBloqueioGeral(url);
                verificarLembreteInteracao();

                if (url.includes('jornada')) {
                    if (psychologistData && window.updateGamificationWidgets) window.updateGamificationWidgets(psychologistData);
                }
                else if (url.includes('visao_geral')) { if (window.inicializarVisaoGeral) window.inicializarVisaoGeral(); }
                else if (url.includes('comunidade')) { if (window.inicializarComunidade) window.inicializarComunidade(dataPromise); }
                else if (url.includes('psi_hub')) { if (window.inicializarHubComunidade) window.inicializarHubComunidade(); }
                else if (url.includes('psi_ajustes_hub')) inicializarAjustesHub();
                else if (url.includes('psi_blog')) { if (window.inicializarBlog) window.inicializarBlog(dataPromise); }
                else if (url.includes('psi_forum')) { if (window.inicializarForum) window.inicializarForum(dataPromise); }
                else if (url.includes('psi_meu_perfil')) { if (window.inicializarLogicaDoPerfil) window.inicializarLogicaDoPerfil(); }
                else if (url.includes('psi_assinatura')) { if (window.inicializarAssinatura) window.inicializarAssinatura(); }
                else if (url.includes('psi_favoritos_analytics.html')) {
                    /// a página se auto-inicializa, mas garantimos que o cleanup de outras páginas rode.
                }
                else if (url.includes('psi_novidades')) { if (window.inicializarNovidades) window.inicializarNovidades(); }
                else if (url.includes('psi_faq')) { if (window.inicializarFaq) window.inicializarFaq(); }
                else if (url.includes('psi_manual_conversao')) { if (window.inicializarManualConversao) window.inicializarManualConversao(); }
                else if (url.includes('psi_seguranca_clinica')) { if (window.inicializarSegurancaClinica) window.inicializarSegurancaClinica(); }
                // Adicione outras inicializações de página aqui

                // SEMPRE atualiza a bolinha do sino ao navegar entre as páginas do painel
                if (typeof window.carregarAvisosBackground === 'function') {
                    window.carregarAvisosBackground();
                }
            })
            .catch(e => mainContent.innerHTML = `<p>Erro ao carregar: ${e}</p>`);

        // --- LÓGICA DE VISIBILIDADE DA BOTTOM NAV (SEMPRE ACESSÍVEL) ---
        const bottomNav = document.querySelector('.mobile-bottom-nav');
        if (bottomNav && window.innerWidth <= 992) {
            bottomNav.classList.remove('nav-hidden');
        }
    }

    // INIT
    fetchPsychologistData().then(ok => {
        // Remove o loader global com fade-out
        const loader = document.getElementById('global-loader');
        if (loader) {
            loader.style.opacity = '0';
            setTimeout(() => loader.style.display = 'none', 500);
        }

        if (ok) {
            // --- NOVO: MODAL DE BOAS-VINDAS (PRIMEIRO ACESSO) ---
            const _previewPricingParam = new URLSearchParams(window.location.search).get('previewPricingModal');
            const _isPricingPreview = Boolean(_previewPricingParam && ['1', 'true', 'subscriber', 'non_subscriber'].includes(_previewPricingParam));
            if (psychologistData.hasSeenWelcome === false && !_isPricingPreview) {
                // Atualiza o estado local para não repetir na mesma sessão
                psychologistData.hasSeenWelcome = true;

                // Salva no banco de dados para garantir que a flag persista entre celular e computador (Acesso Absoluto)
                apiFetch(`${API_BASE_URL}/api/psychologists/me/welcome-seen`, { method: 'POST' }).catch(() => { });

                const welcomeModal = document.createElement('div');
                welcomeModal.id = 'modal-boas-vindas-psi';
                welcomeModal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0, 0, 0, 0.65); display: flex; z-index: 100000; animation: fadeIn 0.3s ease; backdrop-filter: blur(4px);';

                const firstName = psychologistData.nome ? psychologistData.nome.split(' ')[0] : 'colega';

                welcomeModal.innerHTML = `
                    <style>
                        #modal-boas-vindas-psi {
                            justify-content: center; 
                            align-items: center;
                        }
                        .welcome-modal-box {
                            background: white; 
                            padding: 40px 30px; 
                            border-radius: 20px; 
                            width: 90%; 
                            max-width: 450px; 
                            text-align: center; 
                            box-shadow: 0 10px 40px rgba(0,0,0,0.2); 
                            position: relative; 
                            animation: slideUpWelcome 0.4s cubic-bezier(0.16, 1, 0.3, 1);
                        }
                        @keyframes slideUpWelcome {
                            from { transform: translateY(30px); opacity: 0; }
                            to { transform: translateY(0); opacity: 1; }
                        }
                        @media (max-width: 768px) {
                            #modal-boas-vindas-psi {
                                align-items: flex-end; /* Empurra pro chão no celular */
                            }
                            .welcome-modal-box {
                                width: 100%;
                                max-width: 100%;
                                border-radius: 24px 24px 0 0; /* Apenas o topo arredondado */
                                padding: 30px 20px 40px 20px;
                                margin: 0;
                                animation: slideUpSheet 0.4s cubic-bezier(0.16, 1, 0.3, 1);
                            }
                            @keyframes slideUpSheet {
                                from { transform: translateY(100%); }
                                to { transform: translateY(0); }
                            }
                            /* Tracinho visual de "arrastar" no topo */
                            .welcome-modal-box::before {
                                content: '';
                                display: block;
                                width: 40px;
                                height: 5px;
                                background: #e0e0e0;
                                border-radius: 5px;
                                margin: -15px auto 20px auto;
                            }
                        }
                    </style>
                    <div class="welcome-modal-box">
                        <div style="font-size: 3.5rem; margin-bottom: 15px;">💛</div>
                        <h3 style="color: var(--verde-escuro, #1B4332); margin-bottom: 15px; font-family: var(--font-titulos, 'Fraunces', serif); font-size: 1.6rem; line-height: 1.2;">Que alegria ter você aqui, ${firstName}!</h3>
                        <p style="color: #444; line-height: 1.6; margin-bottom: 25px; font-size: 1rem; font-family: var(--font-principal, 'Inter', sans-serif);">
                            A Yelo nasceu do sonho de conectar pessoas à saúde mental de forma humana, acessível e ética. <br><br>
                            Sinta-se em casa. Este é o seu novo consultório digital e a sua nova comunidade. Prepare o seu perfil, interaja no nosso fórum e conte com a gente para apoiar o crescimento da sua prática clínica.
                        </p>
                        <button id="btn-close-welcome" style="background-color: var(--verde-escuro, #1B4332); color: white; border: none; padding: 14px 28px; border-radius: 50px; font-weight: bold; cursor: pointer; width: 100%; font-size: 1.05rem; transition: transform 0.2s, background-color 0.2s;">Começar minha jornada</button>
                    </div>
                `;
                document.body.appendChild(welcomeModal);

                document.getElementById('btn-close-welcome').onclick = () => {
                    const box = welcomeModal.querySelector('.welcome-modal-box');
                    if (box) {
                        box.style.transition = 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.3s ease';
                        box.style.transform = window.innerWidth <= 768 ? 'translateY(100%)' : 'translateY(30px)';
                        box.style.opacity = '0';
                    }
                    welcomeModal.style.transition = 'opacity 0.3s ease';
                    welcomeModal.style.opacity = '0';
                    setTimeout(() => welcomeModal.remove(), 300);
                };
            }

            // --- NOVO: MODAL DE NOVIDADE GOOGLE MEU NEGÓCIO (PERSISTIDO NO BANCO PARA NUNCA REPETIR ENTRE DISPOSITIVOS) ---
            if (psychologistData.hasSeenWelcome !== false) {
                const psiId = psychologistData.id || '';
                const gmbSeenInDb = psychologistData.has_seen_gmb_modal === true;
                const gmbSeenInStorage = (psiId && localStorage.getItem('yelo_modal_gmb_reviews_seen_' + psiId) === 'true') || 
                                         (localStorage.getItem('yelo_modal_gmb_reviews_seen') === 'true');
                const alreadyLinked = !!(psychologistData.google_business_url || psychologistData.google_place_id || (psychologistData.google_reviews_data && psychologistData.google_reviews_data.rating) || (psychologistData.google_reviews && psychologistData.google_reviews.rating));

                if (alreadyLinked || gmbSeenInDb) {
                    if (!gmbSeenInDb) {
                        psychologistData.has_seen_gmb_modal = true;
                        apiFetch(`${API_BASE_URL}/api/psychologists/me/gmb-modal-seen`, { method: 'POST' }).catch(() => {});
                    }
                    if (psiId) localStorage.setItem('yelo_modal_gmb_reviews_seen_' + psiId, 'true');
                    localStorage.setItem('yelo_modal_gmb_reviews_seen', 'true');
                } else if (!gmbSeenInStorage) {
                    const modalGmb = document.getElementById('modal-novidade-google-reviews');
                    if (modalGmb) {
                        setTimeout(() => {
                            modalGmb.style.display = 'flex';

                            // Salva no banco de dados imediatamente para garantir que não apareça em nenhum outro dispositivo
                            psychologistData.has_seen_gmb_modal = true;
                            apiFetch(`${API_BASE_URL}/api/psychologists/me/gmb-modal-seen`, { method: 'POST' }).catch(() => {});
                            if (psiId) localStorage.setItem('yelo_modal_gmb_reviews_seen_' + psiId, 'true');
                            localStorage.setItem('yelo_modal_gmb_reviews_seen', 'true');

                            const markSeenAndClose = () => {
                                modalGmb.style.transition = 'opacity 0.25s ease';
                                modalGmb.style.opacity = '0';
                                setTimeout(() => {
                                    modalGmb.style.display = 'none';
                                    modalGmb.style.opacity = '';
                                }, 250);
                            };

                            const btnConectar = document.getElementById('btn-conectar-gmb-agora');
                            if (btnConectar) {
                                btnConectar.onclick = () => {
                                    sessionStorage.setItem('yelo_scroll_to_block', 'google-reviews');
                                    markSeenAndClose();
                                    if (typeof window.loadPage === 'function') {
                                        window.loadPage('psi_meu_perfil.html');
                                    } else {
                                        window.location.href = 'psi_meu_perfil.html';
                                    }
                                };
                            }

                            const btnFecharX = document.getElementById('btn-fechar-novidade-gmb-x');
                            if (btnFecharX) btnFecharX.onclick = markSeenAndClose;

                            const btnLembrar = document.getElementById('btn-lembrar-gmb-depois');
                            if (btnLembrar) btnLembrar.onclick = markSeenAndClose;

                            modalGmb.onclick = (e) => {
                                if (e.target === modalGmb) markSeenAndClose();
                            };
                        }, 900);
                    }
                }
            }

            // Lógica do Modal de Instabilidade
            if (!localStorage.getItem('Yelo_aviso_instabilidade_lido')) {
                const modalInstabilidade = document.getElementById('modal-aviso-instabilidade');
                const btnEntendi = document.getElementById('btn-entendi-instabilidade');
                const nomeEl = document.getElementById('aviso-instabilidade-nome');

                if (modalInstabilidade) {
                    if (nomeEl && psychologistData && psychologistData.nome) {
                        nomeEl.textContent = psychologistData.nome.split(' ')[0];
                    }
                    modalInstabilidade.style.display = 'flex';

                    if (btnEntendi) {
                        btnEntendi.onclick = () => {
                            modalInstabilidade.style.display = 'none';
                            localStorage.setItem('Yelo_aviso_instabilidade_lido', 'true');
                        };
                    }
                }
            }

            // --- MODAL AGENDADO (01 A 31/12/2026): MUDANÇA DE VALORES EM 01/01/2027 ---
            iniciarModalAvisoValoresJan27(psychologistData);

            function iniciarModalAvisoValoresJan27(psiData) {
                const modal = document.getElementById('modal-aviso-valores-jan27');
                if (!modal || modal.dataset.initialized === 'true') return;
                modal.dataset.initialized = 'true';

                const iconEl = document.getElementById('pricing-notice-icon');
                const eyebrowEl = document.getElementById('pricing-notice-eyebrow');
                const titleEl = document.getElementById('pricing-notice-title');
                const subEl = document.getElementById('pricing-notice-sub');
                const contextEl = document.getElementById('pricing-notice-user-context');
                const gridEl = document.getElementById('pricing-notice-grid');
                const btnAck = document.getElementById('btn-pricing-notice-ack');
                const btnLater = document.getElementById('btn-pricing-notice-later');
                const btnCloseX = document.getElementById('btn-fechar-pricing-notice-x');

                const WINDOW_START = new Date('2026-12-01T00:00:00-03:00').getTime();
                const WINDOW_END = new Date('2026-12-31T23:59:59.999-03:00').getTime();
                const ACK_STORAGE_KEY = `yelo_pricing_notice_jan27_ack_${psiData?.id || 'psi'}`;
                const LATER_SESSION_KEY = 'yelo_pricing_notice_jan27_later_session';

                const detectIsSubscriber = (data) => {
                    if (!data) return false;
                    const plano = String(data.plano || '').trim().toLowerCase();
                    const hasSubId = Boolean(data.stripeSubscriptionId || data.subscriptionId);
                    const isActivePaid = data.status === 'active' && Boolean(plano) && plano !== 'comunidade';
                    return Boolean((hasSubId && isActivePaid) || data.is_exempt);
                };

                const renderVariant = (forcedVariant) => {
                    const isSubscriber = forcedVariant === 'subscriber'
                        ? true
                        : forcedVariant === 'non_subscriber'
                            ? false
                            : detectIsSubscriber(psiData);

                    const isExempt = Boolean(psiData?.is_exempt);

                    if (isSubscriber) {
                        if (iconEl) iconEl.textContent = '🛡️';
                        if (eyebrowEl) {
                            eyebrowEl.textContent = 'Comunicado importante';
                            eyebrowEl.style.background = '#dcfce7';
                            eyebrowEl.style.color = '#166534';
                        }
                        if (titleEl) titleEl.textContent = 'Comunicado importante sobre os planos da Yelo';
                        if (subEl) {
                            subEl.textContent = 'A Yelo está passando por algumas alterações de valores que entram em vigor a partir de 01/01/2027, acompanhando a evolução da plataforma. Mas queremos te tranquilizar logo de início: para quem já é assinante, nada muda.';
                        }
                        if (contextEl) {
                            contextEl.style.display = 'inline-block';
                            contextEl.style.background = isExempt ? '#e0e7ff' : '#dcfce7';
                            contextEl.style.color = isExempt ? '#3730a3' : '#166534';
                            contextEl.style.border = isExempt ? '1px solid #c7d2fe' : '1px solid #86efac';
                            contextEl.innerHTML = isExempt
                                ? '✨ <strong>Sua conta possui isenção ativa:</strong> nenhuma cobrança ou reajuste será aplicado em janeiro.'
                                : '✅ <strong>Sua conta já possui assinatura ativa:</strong> você segue com exatamente o mesmo valor e os mesmos benefícios.';
                        }
                        if (gridEl) {
                            gridEl.innerHTML = `
                                <div class="pricing-notice-card is-current">
                                    <span class="pricing-card-tag" style="background: #dcfce7; color: #166534;">Valor protegido</span>
                                    <h4>Para você, nada muda em janeiro</h4>
                                    <p>
                                        Enquanto a sua assinatura atual permanecer <strong>ativa e vigente</strong>, você continua pagando exatamente o mesmo valor contratado hoje, sem nenhum reajuste.
                                    </p>
                                </div>
                                <div class="pricing-notice-card is-neutral">
                                    <span class="pricing-card-tag" style="background: #e2e8f0; color: #334155;">Regra de vigência</span>
                                    <h4>Quando os novos valores se aplicam</h4>
                                    <p>
                                        As novas regras valem apenas para novas contratações a partir de <strong>01/01/2027</strong>, ou caso você cancele sua assinatura atual e decida assinar novamente após essa data.
                                    </p>
                                </div>
                            `;
                        }
                    } else {
                        if (iconEl) iconEl.textContent = '📅';
                        if (eyebrowEl) {
                            eyebrowEl.textContent = 'Comunicado importante';
                            eyebrowEl.style.background = '#fef3c7';
                            eyebrowEl.style.color = '#92400e';
                        }
                        if (titleEl) titleEl.textContent = 'Comunicado importante sobre os planos da Yelo';
                        if (subEl) {
                            subEl.textContent = 'A Yelo está passando por algumas alterações de planos e valores para continuar evoluindo a plataforma e atraindo mais pacientes. As novas regras entram em vigor em 01/01/2027, e queremos te avisar com antecedência.';
                        }
                        if (contextEl) {
                            contextEl.style.display = 'inline-block';
                            contextEl.style.background = '#fef3c7';
                            contextEl.style.color = '#92400e';
                            contextEl.style.border = '1px solid #fcd34d';
                            contextEl.innerHTML = '💡 <strong>Sua conta ainda não possui assinatura ativa:</strong> contratações feitas a partir de <strong>01/01/2027</strong> seguirão os novos valores.';
                        }
                        if (gridEl) {
                            gridEl.innerHTML = `
                                <div class="pricing-notice-card is-new">
                                    <span class="pricing-card-tag" style="background: #fef3c7; color: #92400e;">A partir de 01/01/2027</span>
                                    <h4>Como ficam os novos planos</h4>
                                    <p>Para quem contratar a partir de janeiro de 2027:</p>
                                    <ul class="pricing-notice-list">
                                        <li><strong>Plano Comunidade (Grátis):</strong> ferramentas internas da plataforma, sem aparecer nas buscas nem receber cliques de pacientes.</li>
                                        <li><strong>Plano Essencial:</strong> Semestral em 6x de R$ 99/mês, Trimestral em 3x de R$ 129/mês ou Mensal por R$ 159/mês (com 7 dias grátis).</li>
                                    </ul>
                                </div>
                                <div class="pricing-notice-card is-current">
                                    <span class="pricing-card-tag" style="background: #dcfce7; color: #166534;">Válido até 31/12/2026</span>
                                    <h4>Assinando ainda em dezembro</h4>
                                    <p>Quem assinar até <strong>31/12/2026</strong> garante as condições vigentes atualmente e mantém o valor enquanto a assinatura permanecer ativa:</p>
                                    <ul class="pricing-notice-list">
                                        <li><strong>Plano Essencial Mensal:</strong> R$ 99/mês (sem fidelidade).</li>
                                        <li><strong>Benefícios atuais:</strong> 7 dias grátis sem cartão, Match Inteligente com pacientes, Agenda e Financeiro.</li>
                                    </ul>
                                </div>
                            `;
                        }
                    }
                };

                const persistStatus = async (action) => {
                    const rawToken = localStorage.getItem('Yelo_token');
                    const hasBearer = rawToken && rawToken !== 'cookie_auth_active' && rawToken !== 'null' && rawToken !== 'undefined';
                    const base = (typeof window.API_BASE_URL !== 'undefined')
                        ? window.API_BASE_URL
                        : ((typeof API_BASE_URL !== 'undefined') ? API_BASE_URL : '');

                    let lastError = null;
                    for (let attempt = 0; attempt < 2; attempt++) {
                        try {
                            const headers = { 'Content-Type': 'application/json' };
                            if (hasBearer) headers['Authorization'] = `Bearer ${rawToken}`;
                            const res = await fetch(`${base}/api/psychologists/me/pricing-notice-status`, {
                                method: 'POST',
                                credentials: 'include',
                                keepalive: true,
                                headers,
                                body: JSON.stringify({ action })
                            });
                            if (!res.ok) {
                                const errPayload = await res.json().catch(() => ({}));
                                throw new Error(errPayload.error || `HTTP ${res.status}`);
                            }
                            const data = await res.json().catch(() => ({}));
                            if (!data || data.pricing_notice_jan27_status !== action) {
                                throw new Error('Resposta inválida ao salvar status do comunicado');
                            }
                            return data;
                        } catch (err) {
                            lastError = err;
                        }
                    }
                    throw lastError || new Error('Falha ao salvar preferência no servidor.');
                };

                const closeModal = () => {
                    modal.style.display = 'none';
                };

                const openModal = (forcedVariant) => {
                    if (modal.parentElement !== document.body) {
                        document.body.appendChild(modal);
                    }
                    renderVariant(forcedVariant);
                    modal.style.display = 'flex';
                };

                // Exposto globalmente para preview local / console:
                // window.abrirPreviewModalMudancaValores('subscriber' | 'non_subscriber')
                window.abrirPreviewModalMudancaValores = openModal;

                let actionInFlight = false;
                const handleAction = async (action) => {
                    if (actionInFlight) return;
                    actionInFlight = true;

                    const targetBtn = action === 'acknowledged' ? btnAck : btnLater;
                    const originalText = targetBtn ? targetBtn.textContent : '';
                    if (btnAck) btnAck.disabled = true;
                    if (btnLater) btnLater.disabled = true;
                    if (targetBtn) targetBtn.textContent = 'Salvando...';

                    try {
                        const saved = await persistStatus(action);
                        if (action === 'acknowledged') {
                            localStorage.setItem(ACK_STORAGE_KEY, 'true');
                            if (psiData) psiData.pricing_notice_jan27_status = 'acknowledged';
                        } else {
                            sessionStorage.setItem(LATER_SESSION_KEY, '1');
                            if (psiData) {
                                psiData.pricing_notice_jan27_status = 'later';
                                psiData.pricing_notice_jan27_snooze_until = saved.pricing_notice_jan27_snooze_until || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
                            }
                        }
                        closeModal();
                        if (typeof window.showToast === 'function') {
                            window.showToast(
                                action === 'acknowledged'
                                    ? 'Ok! Esse comunicado não será exibido novamente.'
                                    : 'Tudo bem! Vamos te lembrar novamente mais tarde.',
                                'success'
                            );
                        }
                    } catch (err) {
                        console.warn('Não foi possível salvar preferência do aviso de valores no banco:', err);
                        if (action === 'later') {
                            sessionStorage.setItem(LATER_SESSION_KEY, '1');
                            closeModal();
                        } else if (typeof window.showToast === 'function') {
                            window.showToast('Não foi possível confirmar no servidor. Verifique sua conexão e tente novamente.', 'error');
                        }
                    } finally {
                        actionInFlight = false;
                        if (btnAck) btnAck.disabled = false;
                        if (btnLater) btnLater.disabled = false;
                        if (targetBtn) targetBtn.textContent = originalText;
                    }
                };

                if (btnAck) btnAck.onclick = () => handleAction('acknowledged');
                if (btnLater) btnLater.onclick = () => handleAction('later');
                if (btnCloseX) btnCloseX.onclick = () => handleAction('later');
                modal.onclick = (e) => {
                    if (e.target === modal) handleAction('later');
                };

                const previewParam = new URLSearchParams(window.location.search).get('previewPricingModal');
                if (previewParam === 'subscriber' || previewParam === 'non_subscriber' || previewParam === '1' || previewParam === 'true') {
                    const variant = (previewParam === 'subscriber' || previewParam === 'non_subscriber') ? previewParam : undefined;
                    setTimeout(() => openModal(variant), 250);
                    return;
                }

                const nowMs = psiData?.serverNow ? new Date(psiData.serverNow).getTime() : Date.now();
                const inScheduleWindow = nowMs >= WINDOW_START && nowMs <= WINDOW_END;
                if (!inScheduleWindow) return;

                const dbStatus = psiData?.pricing_notice_jan27_status;
                const snoozeMs = psiData?.pricing_notice_jan27_snooze_until
                    ? new Date(psiData.pricing_notice_jan27_snooze_until).getTime()
                    : 0;
                const localAck = localStorage.getItem(ACK_STORAGE_KEY) === 'true';

                if (dbStatus === 'acknowledged') {
                    if (!localAck) localStorage.setItem(ACK_STORAGE_KEY, 'true');
                    return;
                }
                if (localAck) {
                    // Auto-repara: navegador já havia confirmado antes, garante gravação global no banco
                    persistStatus('acknowledged').then(() => {
                        if (psiData) psiData.pricing_notice_jan27_status = 'acknowledged';
                    }).catch(() => {});
                    return;
                }
                if (sessionStorage.getItem(LATER_SESSION_KEY) === '1') {
                    return;
                }
                if (dbStatus === 'later' && snoozeMs > nowMs) {
                    return;
                }

                // Aguarda modais de boas-vindas / novidade GMB fecharem antes de exibir
                let attempts = 0;
                const waitForClearStage = () => {
                    const firstWelcomeOpen = Boolean(document.getElementById('modal-boas-vindas-psi'));
                    const welcomeOpen = document.getElementById('modal-welcome-back')?.style.display === 'flex';
                    const gmbOpen = document.getElementById('modal-novidade-google-reviews')?.style.display === 'flex';
                    if (!firstWelcomeOpen && !welcomeOpen && !gmbOpen) {
                        openModal();
                        return;
                    }
                    if (attempts++ < 25) {
                        setTimeout(waitForClearStage, 1000);
                    }
                };
                setTimeout(waitForClearStage, 700);
            }

            // --- LÓGICA DE FEEDBACK DE WHATSAPP (PLG CONVERSÃO) ---
            // Dá 4 segundos para a página carregar tudo antes de mostrar
            setTimeout(async () => {
                try {
                    const res = await apiFetch(`${API_BASE_URL}/api/psychologists/me/pending-whatsapp-feedback`);
                    let data = {};
                    if (res.ok) {
                        data = await res.json();
                        if (data && data.pending && data.pending.length > 0) {
                            const modal = document.createElement('div');
                            modal.id = 'modal-feedback-wpp';
                            // Adicionado backdrop-filter forte e pointer-events auto para bloquear a tela inteira
                            modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0, 0, 0, 0.7); display: flex; justify-content: center; align-items: center; z-index: 100000; animation: fadeIn 0.3s ease; backdrop-filter: blur(12px);';

                            const pendingListHtml = data.pending.map((item, index) => {
                                const rawName = item.guestName ? item.guestName.trim() : '';
                                const isGenericName = !rawName || 
                                    rawName.toLowerCase() === 'um paciente' || 
                                    rawName.toLowerCase() === 'visitante' || 
                                    rawName.toLowerCase() === 'paciente';
                                const gName = isGenericName 
                                    ? (data.pending.length > 1 ? `Paciente Encaminhado #${index + 1}` : 'Paciente Encaminhado') 
                                    : rawName;
                                const dStr = new Date(item.createdAt).toLocaleDateString('pt-BR');
                                return `
                                    <div class="pending-item" id="pending-item-${item.id}" style="border: 1px solid #eaeaea; padding: 18px; border-radius: 14px; margin-bottom: 15px; text-align: left; background: #fafafa;">
                                        <div style="display: flex; justify-content: space-between; margin-bottom: 12px; align-items: center;">
                                            <h4 style="margin: 0; color: var(--verde-escuro); font-size: 1.05rem;">${gName}</h4>
                                            <span style="font-size: 0.8rem; color: #888;">${dStr}</span>
                                        </div>
                                        
                                        <div id="step1-${item.id}">
                                            <div style="display: flex; flex-direction: column; gap: 8px;">
                                                <button onclick="window.goToStep2Wpp('${item.id}', true)" style="padding: 12px; border-radius: 50px; border:none; background: var(--verde-escuro); color: white; cursor: pointer; font-weight: bold; font-size: 0.95rem;">💬 Sim, conversamos</button>
                                                <button onclick="window.submitListFeedback('${item.id}', false, 'no_contact')" style="padding: 12px; border-radius: 50px; border: 1px solid #ccc; background: white; color: #555; cursor: pointer; font-weight: bold; font-size: 0.95rem;">⏳ Ainda não</button>
                                                <button onclick="window.submitListFeedback('${item.id}', false, 'colleague_inquiry')" style="padding: 12px; border-radius: 50px; border: 1px solid #c7d2fe; background: #eef2ff; color: #3730a3; cursor: pointer; font-weight: bold; font-size: 0.92rem;">🩺 Outro psicólogo (dúvida sobre a Yelo)</button>
                                            </div>
                                        </div>

                                        <div id="step2a-${item.id}" style="display: none;">
                                            <p style="margin: 0 0 12px 0; font-size: 0.95rem; color: #444; font-weight: bold; text-align: center;">Como está esse atendimento?</p>
                                            <div style="display: flex; flex-direction: column; gap: 6px;">
                                                <button onclick="window.submitListFeedback('${item.id}', true, 'started')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:12px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">✅ Já iniciou a terapia</button>
                                                <button onclick="window.submitListFeedback('${item.id}', true, 'talking')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:12px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">🤝 Estamos negociando</button>
                                                <button onclick="window.goToStep3Wpp('${item.id}')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:12px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">❌ Decidiu não iniciar</button>
                                                <button onclick="window.submitListFeedback('${item.id}', true, 'ghosted')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:12px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">👻 Parou de responder</button>
                                                <button onclick="window.submitListFeedback('${item.id}', false, 'colleague_inquiry')" class="btn-list-opt" style="background:#eef2ff; border:1px solid #c7d2fe; padding:12px; border-radius:50px; text-align:left; cursor:pointer; color:#3730a3; font-weight:600;">🩺 Era outro psicólogo (dúvida sobre a Yelo)</button>
                                            </div>
                                            <div style="text-align: center;"><button onclick="window.backToStep1Wpp('${item.id}')" style="margin-top: 10px; background: transparent; border: none; color: #888; font-size:0.85rem; cursor:pointer; font-weight: 500;">⬅ Voltar</button></div>
                                        </div>

                                        <div id="step3-${item.id}" style="display: none;">
                                            <p style="margin: 0 0 12px 0; font-size: 0.95rem; color: #444; font-weight: bold; text-align: center;">Qual foi o motivo principal?</p>
                                            <div style="display: flex; flex-direction: column; gap: 6px;">
                                                <button onclick="window.submitListFeedback('${item.id}', true, 'not_started_price')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:12px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">💰 Preço incompatível</button>
                                                <button onclick="window.submitListFeedback('${item.id}', true, 'not_started_schedule')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:12px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">⏰ Horário incompatível</button>
                                                <button onclick="window.submitListFeedback('${item.id}', true, 'not_started_other')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:12px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">🤷‍♂️ Outro motivo</button>
                                            </div>
                                            <div style="text-align: center;"><button onclick="window.backToStep2Wpp('${item.id}')" style="margin-top: 10px; background: transparent; border: none; color: #888; font-size:0.85rem; cursor:pointer; font-weight: 500;">⬅ Voltar</button></div>
                                        </div>
                                    </div>
                                `;
                            }).join('');

                            const psiFirstName = psychologistData && psychologistData.nome ? psychologistData.nome.split(' ')[0] : 'Psicólogo(a)';

                            modal.innerHTML = `
                                <style>
                                    .feedback-wpp-box {
                                        background: white; padding: 30px; border-radius: 20px; width: 90%; max-width: 500px; text-align: center; box-shadow: 0 10px 40px rgba(0,0,0,0.2); position: relative; max-height: 85vh; display: flex; flex-direction: column; animation: slideUpWelcome 0.4s cubic-bezier(0.16, 1, 0.3, 1);
                                    }
                                    @media (max-width: 768px) {
                                        .feedback-wpp-box {
                                            width: 100% !important;
                                            max-width: 100% !important;
                                            border-radius: 30px 30px 0 0 !important;
                                            position: absolute !important;
                                            bottom: 0 !important;
                                            margin: 0 !important;
                                            max-height: 90dvh !important;
                                            padding: 0 24px 0 24px !important;
                                            box-sizing: border-box;
                                            animation: slideUpMobile 0.4s cubic-bezier(0.16, 1, 0.3, 1);
                                        }
                                        .drag-handle-area {
                                            position: sticky;
                                            top: 0;
                                            margin: 0 -24px;
                                            height: 38px;
                                            background-color: #fff;
                                            border-radius: 30px 30px 0 0;
                                            cursor: grab;
                                            z-index: 50;
                                        }
                                        .drag-handle-area::before {
                                            content: ""; position: absolute; top: 15px; left: 50%; transform: translateX(-50%); width: 40px; height: 5px; background-color: #E2E8F0; border-radius: 10px;
                                        }
                                        /* Spacer para o problema do Chrome no Android */
                                        .feedback-wpp-box::after {
                                            content: ""; display: block; width: 100%; height: calc(60px + env(safe-area-inset-bottom)); flex-shrink: 0;
                                        }
                                    }
                                    @keyframes slideUpMobile {
                                        from { transform: translateY(100%); }
                                        to { transform: translateY(0); }
                                    }
                                </style>
                                <div class="welcome-modal-box feedback-wpp-box">
                                    <div class="drag-handle-area"></div>
                                    <div style="font-size: 3rem; margin-bottom: 10px;">💬</div>
                                    <h3 style="color: var(--verde-escuro, #1B4332); margin-bottom: 10px; font-family: var(--font-titulos, 'Fraunces', serif); font-size: 1.4rem; line-height: 1.3;">Olá, ${psiFirstName}!</h3>
                                    <p style="color: #666; line-height: 1.5; margin-bottom: 20px; font-size: 0.95rem; font-family: var(--font-principal, 'Inter', sans-serif);">
                                        Os pacientes abaixo entraram em contato com você pelo WhatsApp? Essa informação ajuda a Yelo a entender se a conexão aconteceu e melhorar as próximas indicações.
                                    </p>
                                    <div style="overflow-y: auto; flex: 1; padding-right: 5px;" id="pending-wpp-list">
                                        ${pendingListHtml}
                                    </div>
                                    <p id="pending-wpp-done-msg" style="display:none; color: var(--verde-escuro); font-weight: bold; margin-top: 20px;">Tudo respondido! Obrigado. 🎉</p>
                                </div>
                            `;
                            document.body.appendChild(modal);

                            window.goToStep2Wpp = (id, received) => {
                                document.getElementById(`step1-${id}`).style.display = 'none';
                                if (received) {
                                    document.getElementById(`step2a-${id}`).style.display = 'block';
                                } else {
                                    document.getElementById(`step2b-${id}`).style.display = 'block';
                                }
                            };

                            window.goToStep3Wpp = (id) => {
                                document.getElementById(`step2a-${id}`).style.display = 'none';
                                document.getElementById(`step3-${id}`).style.display = 'block';
                            };

                            window.backToStep2Wpp = (id) => {
                                document.getElementById(`step3-${id}`).style.display = 'none';
                                document.getElementById(`step2a-${id}`).style.display = 'block';
                            };

                            window.backToStep1Wpp = (id) => {
                                document.getElementById(`step2a-${id}`).style.display = 'none';
                                document.getElementById(`step2b-${id}`).style.display = 'none';
                                document.getElementById(`step3-${id}`).style.display = 'none';
                                document.getElementById(`step1-${id}`).style.display = 'block';
                            };

                            let answeredCount = 0;
                            const totalPending = data.pending.length;

                            window.submitListFeedback = async (id, contact_received, deal_closed) => {
                                const itemDiv = document.getElementById(`pending-item-${id}`);
                                itemDiv.style.opacity = '0.5';
                                itemDiv.style.pointerEvents = 'none';
                                const thanksMsg = contact_received
                                    ? 'Obrigado! Estas informações ajudam a Yelo a melhorar as próximas indicações.'
                                    : 'Obrigado! Vamos acompanhar esse caso e usar essa informação para melhorar as próximas conexões.';

                                itemDiv.innerHTML = `<div style="text-align:center; padding: 20px; color: var(--verde-escuro); font-weight: 500; line-height: 1.4;">✅ Resposta enviada!<br><br><span style="font-size: 0.9rem; color: #555;">${thanksMsg}</span></div>`;

                                try {
                                    await apiFetch(`${API_BASE_URL}/api/psychologists/me/whatsapp-feedback`, {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('Yelo_token')}` },
                                        body: JSON.stringify({ clickLogId: id, contact_received, deal_closed })
                                    });
                                } catch (e) { }

                                answeredCount++;
                                if (answeredCount >= totalPending) {
                                    document.getElementById('pending-wpp-list').style.display = 'none';
                                    document.getElementById('pending-wpp-done-msg').style.display = 'block';
                                    setTimeout(() => {
                                        modal.style.transition = 'opacity 0.3s ease';
                                        modal.style.opacity = '0';
                                        setTimeout(() => modal.remove(), 300);
                                    }, 1500);
                                }
                            };
                        }
                    }
                    // NOVO MODAL: Em Negociação (se não houver feedback inicial pendente)
                    if (!data.pending || data.pending.length === 0) {
                        try {
                            if (!localStorage.getItem('yelo_negotiation_adiado_ate') || new Date().getTime() > parseInt(localStorage.getItem('yelo_negotiation_adiado_ate'))) {
                            // Checagem silenciosa de pendências
                                const resNeg = await apiFetch(`${API_BASE_URL}/api/psychologists/me/pending-negotiation-feedback`);
                                const dataNeg = await resNeg.json();
                                // Apenas segue fluxo sem logs
                                if (dataNeg.pending && dataNeg.pending.length > 0) {
                                    // Modal Injetado
                                    let modalNeg = document.createElement('div');
                                    modalNeg.id = 'modal-negotiation-wpp';
                                    modalNeg.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0, 0, 0, 0.7); display: flex; justify-content: center; align-items: center; z-index: 100000; animation: fadeIn 0.3s ease; backdrop-filter: blur(12px);';
                                    modalNeg.innerHTML = `
                                        <style>
                                            .feedback-wpp-box {
                                                background: white; padding: 30px; border-radius: 20px; width: 90%; max-width: 500px; text-align: center; box-shadow: 0 10px 40px rgba(0,0,0,0.2); position: relative; max-height: 85vh; display: flex; flex-direction: column; animation: slideUpWelcome 0.4s cubic-bezier(0.16, 1, 0.3, 1);
                                            }
                                            @media (max-width: 768px) {
                                                .feedback-wpp-box {
                                                    width: 100% !important;
                                                    max-width: 100% !important;
                                                    border-radius: 30px 30px 0 0 !important;
                                                    position: absolute !important;
                                                    bottom: 0 !important;
                                                    margin: 0 !important;
                                                    max-height: 90dvh !important;
                                                    padding: 0 24px 0 24px !important;
                                                    box-sizing: border-box;
                                                    animation: slideUpMobile 0.4s cubic-bezier(0.16, 1, 0.3, 1);
                                                }
                                                .drag-handle-area {
                                                    position: sticky;
                                                    top: 0;
                                                    margin: 0 -24px;
                                                    height: 38px;
                                                    background-color: #fff;
                                                    border-radius: 30px 30px 0 0;
                                                    cursor: grab;
                                                    z-index: 50;
                                                }
                                                .drag-handle-area::before {
                                                    content: ""; position: absolute; top: 15px; left: 50%; transform: translateX(-50%); width: 40px; height: 5px; background-color: #E2E8F0; border-radius: 10px;
                                                }
                                                /* Spacer para o problema do Chrome no Android */
                                                .feedback-wpp-box::after {
                                                    content: ""; display: block; width: 100%; height: calc(60px + env(safe-area-inset-bottom)); flex-shrink: 0;
                                                }
                                            }
                                            @keyframes slideUpMobile {
                                                from { transform: translateY(100%); }
                                                to { transform: translateY(0); }
                                            }
                                        </style>
                                        <div class="welcome-modal-box feedback-wpp-box">
                                            <div class="drag-handle-area"></div>
                                            <div style="text-align:center; margin-bottom:20px;">
                                                <h2 style="font-family: var(--font-titulos); color:var(--verde-escuro); font-size:1.6rem; margin:0;">Atualização de Contatos ⏳</h2>
                                                <p style="color:#555; margin-top:5px; font-size:1.05rem;">Você tem contatos em negociação há alguns dias. Conseguiram iniciar a terapia?</p>
                                            </div>
                                            <div id="pending-neg-list" style="max-height: 50vh; overflow-y: auto; margin-bottom: 20px;">
                                                ${dataNeg.pending.map(item => {
                                                    const rawNegName = item.guestName ? item.guestName.trim() : '';
                                                    const isGenericNeg = !rawNegName || rawNegName.toLowerCase() === 'um paciente' || rawNegName.toLowerCase() === 'visitante';
                                                    const negDisplayName = isGenericNeg ? 'Paciente Encaminhado' : rawNegName;
                                                    return `
                                                    <div id="neg-item-${item.id}" style="background: #f9fafb; padding: 15px; border-radius: 12px; margin-bottom: 15px; border: 1px solid #eee;">
                                                        <div style="font-weight: bold; color: #333; margin-bottom: 5px; font-size: 1.1rem;">👤 ${negDisplayName}</div>
                                                        <div style="color: #666; font-size: 0.9rem; margin-bottom: 10px;">Em negociação desde ${new Date(item.updatedAt).toLocaleDateString('pt-BR')}</div>
                                                        <div style="display:flex; flex-direction:column; gap:8px;" id="neg-btns-${item.id}">
                                                            <button onclick="window.submitNegotiationFeedback('${item.id}', true, 'started')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:10px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">✅ Já iniciou a terapia</button>
                                                            <button onclick="window.postponeNegotiation('${item.id}')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:10px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">🤝 Estamos negociando</button>
                                                            <button onclick="window.showNegStep3('${item.id}')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:10px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">❌ Decidiu não iniciar</button>
                                                            <button onclick="window.submitNegotiationFeedback('${item.id}', true, 'ghosted')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:10px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">👻 Parou de responder</button>
                                                            <button onclick="window.submitNegotiationFeedback('${item.id}', false, 'colleague_inquiry')" class="btn-list-opt" style="background:#eef2ff; border:1px solid #c7d2fe; padding:10px; border-radius:50px; text-align:left; cursor:pointer; color:#3730a3; font-weight:600;">🩺 Era outro psicólogo (dúvida sobre a Yelo)</button>
                                                        </div>
                                                        <div style="display:none; flex-direction:column; gap:8px;" id="neg-step3-${item.id}">
                                                            <p style="margin: 0 0 5px 0; font-size: 0.9rem; color: #444; font-weight: bold; text-align: center;">Qual o motivo?</p>
                                                            <button onclick="window.submitNegotiationFeedback('${item.id}', true, 'not_started_price')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:10px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">💰 Preço incompatível</button>
                                                            <button onclick="window.submitNegotiationFeedback('${item.id}', true, 'not_started_schedule')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:10px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">⏰ Horário incompatível</button>
                                                            <button onclick="window.submitNegotiationFeedback('${item.id}', true, 'not_started_other')" class="btn-list-opt" style="background:transparent; border:1px solid #ddd; padding:10px; border-radius:50px; text-align:left; cursor:pointer; color:#333;">🤷‍♂️ Outro motivo</button>
                                                            <button onclick="window.hideNegStep3('${item.id}')" style="background:transparent; border:none; color:#888; text-align:center; padding:5px; cursor:pointer; font-size:0.85rem;">⬅ Voltar</button>
                                                        </div>
                                                    </div>
                                                `;
                                                }).join('')}
                                            </div>
                                            <div id="pending-neg-done-msg" style="display:none; text-align:center; padding:30px; font-size:1.2rem; color:var(--verde-escuro); font-weight:bold;">
                                                🎉 Status atualizado! Muito obrigado.
                                            </div>
                                            <button onclick="document.getElementById('modal-negotiation-wpp').style.display='none'; localStorage.setItem('yelo_negotiation_adiado_ate', new Date().getTime() + 86400000);" style="width:100%; background:transparent; border:1px solid #ccc; color:#555; padding:15px; border-radius:50px; cursor:pointer; font-weight:bold;">Responder Mais Tarde</button>
                                        </div>
                                    `;
                                    document.body.appendChild(modalNeg);

                                    let totalNeg = dataNeg.pending.length;
                                    let answeredNeg = 0;

                                    window.showNegStep3 = (id) => {
                                        document.getElementById(`neg-btns-${id}`).style.display = 'none';
                                        document.getElementById(`neg-step3-${id}`).style.display = 'flex';
                                    };
                                    
                                    window.hideNegStep3 = (id) => {
                                        document.getElementById(`neg-step3-${id}`).style.display = 'none';
                                        document.getElementById(`neg-btns-${id}`).style.display = 'flex';
                                    };

                                    window.submitNegotiationFeedback = async (id, contact_received, deal_closed) => {
                                        const itemDiv = document.getElementById(`neg-item-${id}`);
                                        itemDiv.style.opacity = '0.5';
                                        itemDiv.style.pointerEvents = 'none';
                                        itemDiv.innerHTML = `<div style="text-align:center; padding: 20px; color: var(--verde-escuro); font-weight: 500; line-height: 1.4;">✅ Status atualizado!</div>`;
                                        try {
                                            await apiFetch(`${API_BASE_URL}/api/psychologists/me/whatsapp-feedback`, {
                                                method: 'POST',
                                                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('Yelo_token')}` },
                                                body: JSON.stringify({ clickLogId: id, contact_received, deal_closed })
                                            });
                                        } catch (e) { }
                                        answeredNeg++;
                                        if (answeredNeg >= totalNeg) {
                                            document.getElementById('pending-neg-list').style.display = 'none';
                                            document.getElementById('pending-neg-done-msg').style.display = 'block';
                                            setTimeout(() => {
                                                modalNeg.style.transition = 'opacity 0.3s ease';
                                                modalNeg.style.opacity = '0';
                                                setTimeout(() => modalNeg.remove(), 300);
                                            }, 1500);
                                        }
                                    };

                                    window.postponeNegotiation = async (id) => {
                                        const itemDiv = document.getElementById(`neg-item-${id}`);
                                        itemDiv.style.opacity = '0.5';
                                        itemDiv.style.pointerEvents = 'none';
                                        itemDiv.innerHTML = `<div style="text-align:center; padding: 20px; color: #666; font-weight: 500; line-height: 1.4;">Adiado! Perguntaremos de novo em 3 dias.</div>`;
                                        try {
                                            await apiFetch(`${API_BASE_URL}/api/psychologists/me/postpone-negotiation`, {
                                                method: 'PATCH',
                                                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('Yelo_token')}` },
                                                body: JSON.stringify({ clickLogId: id })
                                            });
                                        } catch (e) { }
                                        answeredNeg++;
                                        if (answeredNeg >= totalNeg) {
                                            document.getElementById('pending-neg-list').style.display = 'none';
                                            document.getElementById('pending-neg-done-msg').style.display = 'block';
                                            setTimeout(() => {
                                                modalNeg.style.transition = 'opacity 0.3s ease';
                                                modalNeg.style.opacity = '0';
                                                setTimeout(() => modalNeg.remove(), 300);
                                            }, 1500);
                                        }
                                    };
                                }
                            }
                        } catch (err) {
                            console.error('Erro no modal de negociação:', err);
                        }
                    }
                } catch (err) { }
            }, 4000);

            document.getElementById('dashboard-container').style.display = 'flex';
            document.querySelectorAll('.sidebar-nav a').forEach(l => {
                if (l.classList.contains('btn-logout-action')) return; // Ignora o botão de sair pois já tem listener próprio
                l.onclick = (e) => {
                    e.preventDefault();
                    loadPage(l.getAttribute('data-page'));
                    // FECHA O MENU NO MOBILE AO CLICAR
                    const sidebarEl = document.querySelector('.dashboard-sidebar');
                    if (window.innerWidth <= 992 && sidebarEl && sidebarEl.classList.contains('is-open')) {
                        sidebarEl.classList.remove('is-open');
                    }
                };
            });
            const urlParams = new URLSearchParams(window.location.search);
            const intentPost = localStorage.getItem('yelo_intent_post');
            const intentComment = localStorage.getItem('yelo_intent_comment');
            localStorage.removeItem('yelo_promo_coupon');

            if (urlParams.has('status') || urlParams.get('bf') === '1') {
                loadPage('psi_assinatura.html');
                if (urlParams.get('status') === 'approved') {
                    showToast('Pagamento Aprovado!', 'success');
                    window.history.replaceState({}, document.title, window.location.pathname);
                }
            } else if (urlParams.has('postId') || urlParams.has('post') || intentPost) {
                if (intentPost) localStorage.removeItem('yelo_intent_post');
                if (intentComment) localStorage.removeItem('yelo_intent_comment');

                window.yeloPostToOpen = urlParams.get('postId') || urlParams.get('post') || intentPost;
                const targetCommentId = urlParams.get('commentId') || intentComment;
                if (targetCommentId) {
                    window.yeloCommentToHighlight = targetCommentId;
                }

                window.history.replaceState({}, document.title, window.location.pathname);
                loadPage('psi_forum.html');
            } else if (urlParams.has('page')) {
                loadPage(urlParams.get('page'));
                window.history.replaceState({}, document.title, window.location.pathname);
            } else {
                // Carrega a última página visitada ou a visão geral como padrão.
                let lastPage = sessionStorage.getItem('yelo_last_psi_page');

                // Se o usuário acabou de vir da tela de login ou cadastro, ignora a última página e zera a memória
                if (document.referrer && (document.referrer.includes('/login') || document.referrer.includes('/cadastro') || document.referrer.includes('/registro'))) {
                    lastPage = null;
                    sessionStorage.removeItem('yelo_last_psi_page');
                }

                loadPage(lastPage || 'psi_visao_geral.html');
            }

            // --- LÓGICA DE SMART SCROLL (OCULTAR MENU INFERIOR AO ROLAR) ---
            function setupSmartScroll() {
                // Só executa em telas mobile
                if (window.innerWidth > 992) return;

                const bottomNav = document.querySelector('.mobile-bottom-nav');
                const scrollableContent = document.querySelector('.dashboard-main');

                if (!bottomNav) return;

                // Adiciona listener para expandir ao clicar na barra encolhida (executa uma vez)
                bottomNav.addEventListener('click', () => {
                    if (bottomNav.classList.contains('nav-hidden')) {
                        // Apenas remove a classe, a navegação continua se o clique foi num link
                        bottomNav.classList.remove('nav-hidden');
                    }
                });

                const getScrollY = () => {
                    return window.scrollY || document.documentElement.scrollTop || (scrollableContent ? scrollableContent.scrollTop : 0);
                };

                let lastScrollY = getScrollY();
                const scrollThreshold = 70; // Distância mínima para começar a ocultar

                const handleScroll = () => {
                    const currentScrollY = getScrollY();

                    if (currentScrollY > lastScrollY && currentScrollY > scrollThreshold) {
                        // Rolando para baixo: Oculta o menu
                        bottomNav.classList.add('nav-hidden');
                    } else if (currentScrollY < lastScrollY) {
                        // Rolando para cima: Mostra o menu
                        bottomNav.classList.remove('nav-hidden');
                    }
                    lastScrollY = currentScrollY <= 0 ? 0 : currentScrollY;
                };

                window.addEventListener('scroll', handleScroll, { passive: true });
                if (scrollableContent) {
                    scrollableContent.addEventListener('scroll', handleScroll, { passive: true });
                }

                // Auto-scroll para inputs quando o teclado virtual sobe no iOS / Android (apenas área de comentários/respostas onde o teclado cobre)
                document.addEventListener('focusin', (e) => {
                    if (window.innerWidth > 992) return;
                    const target = e.target;
                    if (!target) return;
                    const isCommentOrReply = target.closest('#comment-form') || (target.classList && target.classList.contains('rich-mention-input')) || target.closest('.comment-section');
                    if (isCommentOrReply) {
                        setTimeout(() => {
                            if (target.scrollIntoViewIfNeeded) {
                                target.scrollIntoViewIfNeeded();
                            } else {
                                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }
                        }, 350);
                    }
                }, true);

                if (window.visualViewport) {
                    window.visualViewport.addEventListener('resize', () => {
                        if (window.innerWidth > 992) return;
                        const active = document.activeElement;
                        if (active && (active.closest('#comment-form') || (active.classList && active.classList.contains('rich-mention-input')) || active.closest('.comment-section'))) {
                            setTimeout(() => {
                                if (active.scrollIntoViewIfNeeded) active.scrollIntoViewIfNeeded();
                                else active.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }, 100);
                        }
                    });
                }
            }
            setupSmartScroll();

            // --- NOVO: INICIA A LÓGICA DE TOOLTIPS MOBILE ---
            setupMobileBadgeTooltips();
            if (typeof window.initYeloMetricPopovers === 'function') {
                window.initYeloMetricPopovers();
            }

            // --- NOVO: INICIA A LÓGICA DE NOTIFICAÇÕES DE NAVEGADOR ---
            if (typeof window.setupSessionNotifications === 'function') {
                window.setupSessionNotifications();
            }

            // --- NOVO: INICIA A LÓGICA DE FEEDBACK DA PLATAFORMA ---
            if (window.PsiFeedback) {
                window.PsiFeedback.checkAndShowModal();
            }

            // --- INICIA PULL TO REFRESH NO MOBILE ---
            if (window.setupPullToRefresh) window.setupPullToRefresh();

            // --- INICIA NAVEGAÇÃO POR SWIPE NO MOBILE ---
            if (window.setupSwipeNavigation) window.setupSwipeNavigation();
        } else {
            // Se falhou mas não deslogou (ex: erro 500 do banco), mostra tela de erro amigável
            // Isso evita que o usuário veja uma tela branca ou seja deslogado injustamente
            if (localStorage.getItem('Yelo_token')) {
                document.body.innerHTML = `
                    <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; height:100vh; font-family:sans-serif; color:#1B4332; text-align:center; padding:20px;">
                        <div style="font-size:3rem; margin-bottom:20px;">🛠️</div>
                        <h2>Instabilidade Temporária</h2>
                        <p style="color:#666; max-width:400px; margin:0 auto;">Estamos com uma breve instabilidade na conexão com o banco de dados. Seus dados estão seguros.</p>
                        <button onclick="window.location.reload()" style="padding:12px 30px; background:#1B4332; color:white; border:none; border-radius:50px; cursor:pointer; margin-top:25px; font-weight:bold; font-size:1rem; transition: transform 0.2s;">Tentar Novamente</button>
                    </div>
                `;
            }
        }
    });

    window.setupMobileBadgeTooltips = function () {
        if (document.body.dataset.tooltipsSetup) return;
        document.body.dataset.tooltipsSetup = 'true';

        let activeTooltip = null;

        const createTooltip = (target) => {
            const title = target.getAttribute('title') || target.dataset.originalTitle;
            if (!title) return null;
            if (target.getAttribute('title')) { target.dataset.originalTitle = title; target.removeAttribute('title'); }
            if (activeTooltip) activeTooltip.remove();

            const tooltip = document.createElement('div');
            tooltip.className = 'mobile-badge-tooltip';
            tooltip.textContent = title;
            document.body.appendChild(tooltip);
            activeTooltip = tooltip;

            const targetRect = target.getBoundingClientRect();
            const tooltipRect = tooltip.getBoundingClientRect();

            let top = targetRect.bottom + 10;
            tooltip.classList.add('bottom');

            if ((top + tooltipRect.height) > window.innerHeight - 20) {
                top = targetRect.top - tooltipRect.height - 10;
                tooltip.classList.remove('bottom');
                tooltip.classList.add('top');
            }

            let left = targetRect.left + (targetRect.width / 2) - (tooltipRect.width / 2);
            if (left < 10) left = 10;
            if (left + tooltipRect.width > window.innerWidth - 10) left = window.innerWidth - tooltipRect.width - 10;

            tooltip.style.top = `${top}px`; tooltip.style.left = `${left}px`;
            return tooltip;
        };

        const removeTooltip = () => { if (activeTooltip) { activeTooltip.remove(); activeTooltip = null; } };

        document.body.addEventListener('click', function (e) {
            const target = e.target.closest('.badge-card, .badge-item');
            if (!target) { removeTooltip(); return; }
            if (window.innerWidth <= 992) { e.preventDefault(); e.stopPropagation(); createTooltip(target); }
        });

        document.body.addEventListener('mouseover', function (e) {
            if (window.innerWidth <= 992) return;
            const target = e.target.closest('.badge-card, .badge-item');
            if (target) createTooltip(target);
        });

        document.body.addEventListener('mouseout', function (e) {
            if (window.innerWidth <= 992) return;
            const target = e.target.closest('.badge-card, .badge-item');
            if (target) removeTooltip();
        });
    };

    window.initYeloMetricPopovers = function () {
        if (document.body.dataset.metricPopoversSetup) return;
        document.body.dataset.metricPopoversSetup = 'true';

        let activePopover = null;
        let activeTrigger = null;
        let pinnedTrigger = null;

        const closePopover = () => {
            if (activePopover) {
                activePopover.remove();
                activePopover = null;
            }
            activeTrigger = null;
            pinnedTrigger = null;
        };

        const openPopover = (trigger) => {
            const bodyText = trigger.getAttribute('data-metric-tip');
            if (!bodyText) return;

            if (activePopover) {
                activePopover.remove();
                activePopover = null;
            }

            const titleText = trigger.getAttribute('data-metric-tip-title');
            const footerText = trigger.getAttribute('data-metric-tip-footer');

            const pop = document.createElement('div');
            pop.className = 'yelo-metric-popover';
            pop.setAttribute('role', 'tooltip');

            if (titleText) {
                const titleEl = document.createElement('div');
                titleEl.className = 'yelo-metric-popover-title';
                titleEl.textContent = titleText;
                pop.appendChild(titleEl);
            }

            const bodyEl = document.createElement('div');
            bodyEl.className = 'yelo-metric-popover-body';
            bodyEl.textContent = bodyText;
            pop.appendChild(bodyEl);

            if (footerText) {
                const footerEl = document.createElement('div');
                footerEl.className = 'yelo-metric-popover-footer';
                footerEl.textContent = footerText;
                pop.appendChild(footerEl);
            }

            pop.style.visibility = 'hidden';
            document.body.appendChild(pop);

            const rect = trigger.getBoundingClientRect();
            const popRect = pop.getBoundingClientRect();

            let top = rect.top - popRect.height - 10;
            if (top < 12) {
                top = rect.bottom + 10;
                if (top + popRect.height > window.innerHeight - 12) {
                    top = Math.max(12, window.innerHeight - popRect.height - 12);
                }
            }

            let left = rect.left + (rect.width / 2) - (popRect.width / 2);
            left = Math.max(12, Math.min(left, window.innerWidth - popRect.width - 12));

            pop.style.top = `${Math.round(top)}px`;
            pop.style.left = `${Math.round(left)}px`;
            pop.style.visibility = 'visible';

            activePopover = pop;
            activeTrigger = trigger;
        };

        document.body.addEventListener('click', function (e) {
            const trigger = e.target.closest('[data-metric-tip]');
            if (trigger) {
                e.preventDefault();
                e.stopPropagation();
                if (pinnedTrigger === trigger && activePopover) {
                    closePopover();
                } else {
                    openPopover(trigger);
                    pinnedTrigger = trigger;
                }
                return;
            }
            if (activePopover && !e.target.closest('.yelo-metric-popover')) {
                closePopover();
            }
        });

        const supportsHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;
        if (supportsHover) {
            document.body.addEventListener('mouseover', function (e) {
                const trigger = e.target.closest('[data-metric-tip]');
                if (!trigger || pinnedTrigger) return;
                if (activeTrigger !== trigger) {
                    openPopover(trigger);
                }
            });

            document.body.addEventListener('mouseout', function (e) {
                const trigger = e.target.closest('[data-metric-tip]');
                if (!trigger || pinnedTrigger) return;
                if (e.relatedTarget && trigger.contains(e.relatedTarget)) return;
                if (activeTrigger === trigger) {
                    closePopover();
                }
            });
        }

        document.body.addEventListener('focusin', function (e) {
            const trigger = e.target.closest('[data-metric-tip]');
            if (!trigger || pinnedTrigger) return;
            openPopover(trigger);
        });

        document.body.addEventListener('focusout', function (e) {
            const trigger = e.target.closest('[data-metric-tip]');
            if (!trigger || pinnedTrigger) return;
            if (activeTrigger === trigger) {
                closePopover();
            }
        });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && activePopover) {
                closePopover();
            }
        });

        window.addEventListener('scroll', function () {
            if (activePopover) closePopover();
        }, true);
    };

});     