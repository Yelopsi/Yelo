document.addEventListener('DOMContentLoaded', () => {
    // [CORREÇÃO]: A página de perfil não inclui script.js. Precisamos capturar as UTMs aqui.
    if (window.location.search) {
        const urlParams = new URLSearchParams(window.location.search);
        let hasUTMs = false;
        const globalUtms = {};
        ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach(param => {
            if (urlParams.has(param)) {
                globalUtms[param] = urlParams.get(param);
                hasUTMs = true;
            }
        });
        if (hasUTMs) {
            localStorage.setItem('yelo_global_utms', JSON.stringify(globalUtms));
            if (!localStorage.getItem('yelo_global_first_utms')) {
                localStorage.setItem('yelo_global_first_utms', JSON.stringify(globalUtms));
            }
        }
    }

    const API_BASE_URL = window.API_BASE_URL || window.location.origin;
    const profileContainer = document.getElementById('profile-page-container');
    const loaderContainer = document.getElementById('loader-container');

    // Garante que a bottom nav padrão do app não apareça no perfil público
    document.querySelectorAll('.mobile-bottom-nav, .bottom-nav').forEach(nav => nav.style.setProperty('display', 'none', 'important'));

    let psi = window.YELO_PROFILE_DATA;

    if (!psi) {
        showError('Perfil não encontrado.');
        return;
    }

    // OTIMIZAÇÃO SSR E SEO: Os dados já estão completos em window.YELO_PROFILE_DATA (psi)
    populatePage(psi);
    if (loaderContainer) loaderContainer.style.display = 'none';
    if (profileContainer) profileContainer.style.display = 'block';

    function showError(message) {
        if (loaderContainer) {
            loaderContainer.innerHTML = `<div style="text-align:center; color:red; padding: 40px;"><p>${message}</p></div>`;
        }
    }

    function populatePage(psi) {
        // Título da Página agora é renderizado via SSR no backend (EJS)

        // Rastreamento GA4: Visualização do Perfil
        try {
            if (typeof gtag === 'function') {
                gtag('event', 'view_perfil_psi', {
                    'id_psi': psi.id
                });
            }
        } catch(e) { }

        // Rastreamento Yelo: Visualização do Perfil (Com Fonte)
        try {
            const urlParams = new URLSearchParams(window.location.search);
            const source = urlParams.get('ref') === 'match' ? 'profile_click_funnel' : 'direct_view';
            const userType = localStorage.getItem('Yelo_user_type') || '';
            const knownPro = localStorage.getItem('yelo_known_pro') || '';
            const headers = { 'Content-Type': 'application/json' };
            if (userType) headers['X-Yelo-User-Type'] = userType;
            if (knownPro) headers['X-Yelo-Known-Pro'] = knownPro;
            fetch(`${API_BASE_URL}/api/psychologists/${psi.id}/appearance`, {
                method: 'POST',
                credentials: 'include',
                headers,
                body: JSON.stringify({
                    type: source,
                    user_type: userType || undefined,
                    known_pro: knownPro || undefined
                })
            }).catch(() => {});
        } catch(e) {}

        // Bloco Principal
        const photoEl = document.getElementById('psi-photo');
        if (photoEl) {
            let finalPhoto = psi.fotoUrl || 'https://placehold.co/180x180/e8f5e9/1B4332?text=Psi';
            if (finalPhoto.includes('googleusercontent.com')) {
                finalPhoto = finalPhoto.replace(/=s\d+(-c)?$/, '=s800-c');
            }
            photoEl.src = finalPhoto;
            photoEl.alt = `Foto de ${psi.nome}`;
        }

        const nameEl = document.getElementById('psi-name');
        if (nameEl && psi.nome) {
            const verifiedSvg = `<svg width="32" height="32" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M22.5 12.5c0-1.58-.875-2.95-2.148-3.6.154-.435.238-.905.238-1.4 0-2.21-1.71-3.998-3.918-3.998-.47 0-.92.084-1.336.25C14.818 2.415 13.51 1.5 12 1.5s-2.816.917-3.337 2.25c-.416-.165-.866-.25-1.336-.25-2.21 0-3.918 1.79-3.918 4 0 .495.084.965.238 1.4-1.273.65-2.148 2.02-2.148 3.6 0 1.46.758 2.746 1.9 3.42-.047.19-.074.385-.074.58 0 2.21 1.71 4.002 3.918 4.002.47 0 .92-.086 1.336-.25.52 1.335 1.828 2.25 3.337 2.25s2.816-.915 3.337-2.25c.416.164.866.25 1.336.25 2.21 0 3.918-1.792 3.918-4 0-.195-.027-.39-.074-.58 1.14-.675 1.9-1.96 1.9-3.42z" fill="#1B4332"/><path d="M16.97 8.47a1.5 1.5 0 0 1 0 2.12l-6.5 6.5a1.5 1.5 0 0 1-2.12 0l-3.5-3.5a1.5 1.5 0 1 1 2.12-2.12l2.44 2.44 5.44-5.44a1.5 1.5 0 0 1 2.12 0z" fill="white"/></svg>`;
            const nameParts = psi.nome.trim().split(' ');
            if (nameParts.length > 1) {
                // XSS MITIGATION: Estrutura HTML estática, dados textuais injetados via textContent
                nameEl.innerHTML = `<span class="first-name-wrapper" style="display: inline-flex; align-items: center; gap: 4px; position: relative;"><span id="safe-first-name"></span><span title="Psicólogo Verificado" class="hero-verified-badge mobile-only-badge" style="display: inline-flex;">${verifiedSvg}</span></span><span id="safe-last-name" class="name-break-mobile"></span><span title="Psicólogo Verificado" class="hero-verified-badge desktop-only-badge" style="display: inline-flex; margin-left: 4px;">${verifiedSvg}</span>`;
                document.getElementById('safe-first-name').textContent = nameParts[0];
                document.getElementById('safe-last-name').textContent = nameParts.slice(1).join(' ');
            } else {
                nameEl.innerHTML = `<span class="first-name-wrapper" style="display: inline-flex; align-items: center; gap: 4px; position: relative;"><span id="safe-first-name"></span><span title="Psicólogo Verificado" class="hero-verified-badge mobile-only-badge" style="display: inline-flex;">${verifiedSvg}</span></span><span title="Psicólogo Verificado" class="hero-verified-badge desktop-only-badge" style="display: inline-flex; margin-left: 4px;">${verifiedSvg}</span>`;
                document.getElementById('safe-first-name').textContent = psi.nome;
            }
        }

        // Subtítulo dinâmico com base nas abordagens técnicas
        const subtitleEl = document.getElementById('psi-hero-subtitle');
        if (subtitleEl) {
            let approach = 'Psicoterapia e Acolhimento';
            if (psi.abordagens_tecnicas) {
                let ab = psi.abordagens_tecnicas;
                if (typeof ab === 'string') {
                    try { ab = JSON.parse(ab); } catch(e) {}
                }
                if (Array.isArray(ab) && ab.length > 0) {
                    approach = ab[0];
                } else if (typeof ab === 'string' && ab.trim().length > 0) {
                    approach = ab;
                }
            }

            let profTitle = "Psicólogo(a) Clínico(a)";
            let genVal = psi.genero_identidade;
            if (typeof genVal === 'string' && genVal.startsWith('[')) {
                try { genVal = JSON.parse(genVal)[0]; } catch(e) {}
            } else if (Array.isArray(genVal)) {
                genVal = genVal[0];
            }
            
            if (genVal === 'Feminino') {
                profTitle = "Psicóloga Clínica";
            } else if (genVal === 'Masculino') {
                profTitle = "Psicólogo Clínico";
            } else if (genVal === 'Não-binário' || genVal === 'Outro') {
                profTitle = "Psicólogue Clínique";
            }

            subtitleEl.textContent = `${profTitle} | ${approach}`;
        }

        const crpEl = document.getElementById('psi-crp');
        if (crpEl) crpEl.textContent = `CRP: ${psi.crp || 'Não informado'}`; // Mantido para compatibilidade, injetado no authority block

        // Cálculo de Anos de Experiência
        const expContainer = document.getElementById('auth-experiencia');
        const expText = document.getElementById('psi-experiencia-text');
        const mqExpContainer = document.getElementById('mq-experiencia');
        const mqExpText = document.getElementById('mq-experiencia-text');
        
        if (psi.ano_inicio_experiencia) {
            const currentYear = new Date().getFullYear();
            const anosExp = currentYear - parseInt(psi.ano_inicio_experiencia);
            if (anosExp >= 0) {
                const isZero = anosExp === 0;
                const textoFull = isZero ? 'Menos de 1 ano de experiência' : `Profissional com ${anosExp} ano${anosExp > 1 ? 's' : ''} de experiência`;
                const textoCurto = isZero ? 'Menos de 1 ano' : `${anosExp} ano${anosExp > 1 ? 's' : ''}`;
                
                if (expContainer && expText) {
                    expText.textContent = textoFull;
                    expContainer.style.display = 'flex';
                }
                if (mqExpContainer && mqExpText) {
                    mqExpText.textContent = textoCurto;
                    mqExpContainer.style.display = 'flex';
                }
            }
        }

        const bioEl = document.getElementById('psi-bio-text');
        if (bioEl) {
            let text = psi.bio || 'Biografia não informada.';
            
            // Decodifica entidades HTML repetidamente (proteção contra double-escaping do DB)
            let previous = "";
            while (text !== previous && text.includes('&')) {
                previous = text;
                const txt = document.createElement('textarea');
                txt.innerHTML = text;
                text = txt.value;
            }

            // Se não tiver tags HTML (texto legado plano), aplica a formatação markdown nativa
            if (!/<\/?[a-z][\s\S]*>/i.test(text)) {
                text = text.replace(/'''([\s\S]*?)'''/g, '<code style="background:#f4f4f4; padding:2px 6px; border-radius:4px; font-family:monospace; color:#333; font-size:0.9em; word-break: break-word; white-space: pre-wrap;">$1</code>');
                text = text.replace(/__([\s\S]*?)__/g, '<u>$1</u>');
                text = text.replace(/\*([\s\S]*?)\*/g, '<strong>$1</strong>');
                text = text.replace(/_([\s\S]*?)_/g, '<em>$1</em>');
                text = text.replace(/~([\s\S]*?)~/g, '<del>$1</del>');
                text = text.replace(/\n/g, '<br>');
                bioEl.style.whiteSpace = 'pre-wrap';
            } else {
                bioEl.style.whiteSpace = 'normal'; // HTML lida com quebras usando <p> e <br>
            }
            
            bioEl.innerHTML = text;
            
            // Lógica de colapsar texto longo (UX moderna)
            if (psi.bio && psi.bio.length > 350) {
                bioEl.style.display = '-webkit-box';
                bioEl.style.webkitLineClamp = '5';
                bioEl.style.webkitBoxOrient = 'vertical';
                bioEl.style.overflow = 'hidden';
                
                const readMoreBtn = document.createElement('button');
                readMoreBtn.style.cssText = "background: transparent; border: none; color: var(--verde-escuro); font-weight: 700; padding: 0; margin-top: 10px; cursor: pointer; font-size: 0.95rem; text-decoration: underline; display: block; transition: color 0.2s ease;";
                readMoreBtn.textContent = 'Ler mais sobre mim';
                
                // Efeito Hover sutil (sem alterar fundo)
                readMoreBtn.onmouseover = () => { readMoreBtn.style.color = '#143d2e'; };
                readMoreBtn.onmouseout = () => { readMoreBtn.style.color = 'var(--verde-escuro)'; };

                let isCollapsed = true;
                readMoreBtn.onclick = () => {
                    isCollapsed = !isCollapsed;
                    if (isCollapsed) {
                        bioEl.style.display = '-webkit-box';
                        readMoreBtn.textContent = 'Ler mais sobre mim';
                    } else {
                        bioEl.style.display = 'block';
                        readMoreBtn.textContent = 'Mostrar menos';
                    }
                };
                
                bioEl.parentNode.appendChild(readMoreBtn);
            }
        }

        // Localização
        const locationEl = document.getElementById('psi-location');
        const locationElMobile = document.getElementById('psi-location-mobile');
        const locationText = `${psi.cidade || 'Localidade não informada'}, ${psi.estado || 'UF'}`;
        if (locationEl) locationEl.textContent = locationText;
        if (locationElMobile) locationElMobile.textContent = locationText;

        // Preço (Investimento)
        const priceContainer = document.getElementById('price-display-container');
        const priceContainerMobile = document.getElementById('price-display-mobile');
        
        if (psi.tipo_cobranca === 'mensal') {
            if (psi.valor_mensal_numero && parseFloat(psi.valor_mensal_numero) > 0) {
                if (priceContainer) {
                    priceContainer.innerHTML = `
                        <div class="price-display" style="font-family: var(--font-titulos); font-size: 2.0rem; font-weight: 700; color: var(--verde-escuro); margin: 5px 0 0 0; line-height: 1;">R$ ${parseFloat(psi.valor_mensal_numero).toFixed(2).replace('.', ',')}</div>
                        <div class="price-suffix" style="font-size: 0.9rem; color: #999; font-weight: 500;">por mês <br> (1 sessão por semana)</div>
                    `;
                }
                if (priceContainerMobile) {
                    priceContainerMobile.innerHTML = `
                        <span class="label" style="font-size: 0.7rem; color: #888; font-weight: 700; text-transform: uppercase; margin-bottom: 2px;">Mensal</span>
                        <span class="value">R$ ${parseFloat(psi.valor_mensal_numero).toFixed(2).replace('.', ',')}</span>
                        <span class="sub-label" style="font-size: 0.65rem; color: #999; margin-top: 2px;">1 sessão por semana</span>
                    `;
                }
            } else {
                if (priceContainer) {
                    priceContainer.innerHTML = `
                        <div class="price-display" style="font-family: var(--font-titulos); font-size: 2.0rem; font-weight: 700; color: var(--verde-escuro); margin: 5px 0 0 0; line-height: 1;">A combinar</div>
                        <div class="price-suffix" style="font-size: 0.9rem; color: #999; font-weight: 500;">por mês <br> (1 sessão por semana)</div>
                    `;
                }
                if (priceContainerMobile) {
                    priceContainerMobile.innerHTML = `
                        <span class="label" style="font-size: 0.7rem; color: #888; font-weight: 700; text-transform: uppercase; margin-bottom: 2px;">Mensal</span>
                        <span class="value" style="font-size: 1.5rem;">A combinar</span>
                        <span class="sub-label" style="font-size: 0.65rem; color: #999; margin-top: 2px;">1 sessão por semana</span>
                    `;
                }
            }
        } else {
            if (psi.valor_sessao_numero && parseFloat(psi.valor_sessao_numero) > 0) {
                if (priceContainer) {
                    priceContainer.innerHTML = `
                        <div class="price-display" style="font-family: var(--font-titulos); font-size: 2.0rem; font-weight: 700; color: var(--verde-escuro); margin: 5px 0 0 0; line-height: 1;">R$ ${parseFloat(psi.valor_sessao_numero).toFixed(2).replace('.', ',')}</div>
                        <div class="price-suffix" style="font-size: 0.9rem; color: #999; font-weight: 500;">por sessão</div>
                    `;
                }
                if (priceContainerMobile) {
                    priceContainerMobile.innerHTML = `<span class="label">Por Sessão</span><span class="value">R$ ${parseFloat(psi.valor_sessao_numero).toFixed(2).replace('.', ',')}</span>`;
                }
            } else {
                if (priceContainer) {
                    priceContainer.innerHTML = `
                        <div class="price-display" style="font-family: var(--font-titulos); font-size: 2.0rem; font-weight: 700; color: var(--verde-escuro); margin: 5px 0 0 0; line-height: 1;">A combinar</div>
                        <div class="price-suffix" style="font-size: 0.9rem; color: #999; font-weight: 500;">por sessão</div>
                    `;
                }
                if (priceContainerMobile) {
                    priceContainerMobile.innerHTML = `<span class="label">Por Sessão</span><span class="value" style="font-size: 1.5rem;">A combinar</span>`;
                }
            }
        }

        // Modalidade de Atendimento
        const modalidadeEl = document.getElementById('psi-modalidade');
        const modalidadeElMobile = document.getElementById('psi-modalidade-mobile');
        if (modalidadeEl || modalidadeElMobile) {
            let modalidadeStr = 'Não informado';
            if (Array.isArray(psi.modalidade) && psi.modalidade.length > 0) {
                modalidadeStr = psi.modalidade.join(' // ');
            } else if (typeof psi.modalidade === 'string' && psi.modalidade.trim() !== '') {
                try {
                    const parsed = JSON.parse(psi.modalidade);
                    modalidadeStr = (Array.isArray(parsed) && parsed.length > 0) ? parsed.join(' // ') : psi.modalidade;
                } catch(e) {
                    modalidadeStr = psi.modalidade;
                }
            }
            
            if (modalidadeStr === '[]' || modalidadeStr === '') modalidadeStr = 'Não informado';

            if (modalidadeEl) modalidadeEl.textContent = modalidadeStr;
            if (modalidadeElMobile) modalidadeElMobile.textContent = modalidadeStr;
        }

        // Formação Acadêmica
        const formacaoNivel = document.getElementById('psi-formacao-nivel');
        const formacaoDesc = document.getElementById('psi-formacao-desc');
        const formacaoSection = document.getElementById('formacao-section');

        if (psi.formacao_nivel || psi.formacao_desc) {
            if(formacaoNivel) formacaoNivel.textContent = psi.formacao_nivel || 'Formação Superior';
            if(formacaoDesc) formacaoDesc.textContent = psi.formacao_desc || 'Sem detalhes adicionais informados.';
            if(formacaoSection) formacaoSection.style.display = 'block';
        } else {
            if(formacaoSection) formacaoSection.style.display = 'none';
        }

        // Botão do WhatsApp (Rastreamento)
        const setupZapButton = (btnId) => {
            const btnAgendar = document.getElementById(btnId);
            if (btnAgendar) {
                btnAgendar.href = '#';
                btnAgendar.onclick = async (e) => {
                    e.preventDefault();
                    if (btnAgendar.dataset.clicked) return;
                    btnAgendar.dataset.clicked = "true";
                    
                    const originalText = btnAgendar.innerHTML;
                    btnAgendar.innerHTML = 'Abrindo WhatsApp...';
                    
                    // Dispara evento para o Google Analytics (GA4)
                    try {
                        if (typeof gtag === 'function') {
                            gtag('event', 'whatsapp_click', {
                                'id_psi': psi.id,
                                'nome_psi': psi.nome,
                                'btn_id': btnId
                            });
                        }
                    } catch(e) {}

                    // 1. O tracking detalhado e o incremento são feitos exclusivamente pela nova API A/B
                    let whatsappLink = '';
                    let isSkippedProClick = false;
                    
                    try {
                        // Faz a requisição pro backend pra pegar a URL com a Variante A/B já montada
                        // Passa o UTM salvo no localStorage e o nome do visitante (se disponível)
                        let utmSource = 'organico';
                        try {
                            const urlParams = new URLSearchParams(window.location.search);
                            if (urlParams.has('utm_source')) {
                                utmSource = urlParams.get('utm_source');
                            } else {
                                const globalUtms = JSON.parse(localStorage.getItem('yelo_global_utms') || '{}');
                                utmSource = globalUtms.utm_source || 'organico';
                            }
                        } catch(e) {}
                        const guestName = localStorage.getItem('yelo_guest_name') || '';
                        const abParams = new URLSearchParams();
                        if (utmSource) abParams.append('utm_source', utmSource);
                        if (guestName) abParams.append('guest_name', guestName);
                        
                        // Busca o searchId (sessão do paciente) no sessionStorage ou localStorage
                        const searchId = sessionStorage.getItem('currentSearchId') || localStorage.getItem('yelo_current_search_id') || '';
                        if (searchId) {
                            abParams.append('searchId', searchId);
                        }
                        const clickSource = (new URLSearchParams(window.location.search).get('ref') === 'match') ? 'profile_click_funnel' : 'direct_view';
                        abParams.append('source', clickSource);

                        const abQuery = abParams.toString() ? `?${abParams.toString()}` : '';
                        const waHeaders = {};
                        const authToken = localStorage.getItem('Yelo_token');
                        if (authToken && authToken !== 'cookie_auth_active') waHeaders['Authorization'] = `Bearer ${authToken}`;
                        const userType = localStorage.getItem('Yelo_user_type') || '';
                        const knownPro = localStorage.getItem('yelo_known_pro') || '';
                        if (userType) waHeaders['X-Yelo-User-Type'] = userType;
                        if (knownPro) waHeaders['X-Yelo-Known-Pro'] = knownPro;
                        const res = await fetch(`${API_BASE_URL}/api/public/whatsapp/link/${psi.id}${abQuery}`, {
                            credentials: 'include',
                            headers: waHeaders
                        });
                        const data = await res.json();
                        
                        if (data.success && data.url) {
                            whatsappLink = data.url;
                            isSkippedProClick = Boolean(data.skipped);
                        } else {
                            throw new Error('Falha ao gerar link do WhatsApp');
                        }
                    } catch (error) {
                        console.error(error);
                        // Fallback seguro caso a API falhe
                        const cleanPhone = (psi.telefone || '').replace(/\D/g, '');
                        const firstName = (psi.nome || '').trim().split(' ')[0] || 'Profissional';
                        const fallbackMsg = `Olá, ${firstName}! Encontrei seu perfil na Yelo e gostaria de tirar algumas dúvidas sobre como funciona o seu atendimento.`;
                        whatsappLink = `https://wa.me/55${cleanPhone}?text=${encodeURIComponent(fallbackMsg)}`;
                    }

                    const goToWhatsApp = () => {
                        let finalUrl = whatsappLink;
                        if (window.__yeloSelectedSlot && finalUrl) {
                            try {
                                const parsedUrl = new URL(finalUrl);
                                const currentText = parsedUrl.searchParams.get('text') || '';
                                const slotNote = `Tenho interesse no horário de ${window.__yeloSelectedSlot.dayLabel} às ${window.__yeloSelectedSlot.time}.`;
                                if (!currentText.includes(window.__yeloSelectedSlot.time)) {
                                    parsedUrl.searchParams.set('text', currentText ? `${currentText} ${slotNote}` : slotNote);
                                    finalUrl = parsedUrl.toString();
                                }
                            } catch (_) {}
                        }
                        window.location.href = finalUrl;
                        setTimeout(() => {
                            btnAgendar.innerHTML = originalText;
                            delete btnAgendar.dataset.clicked;
                        }, 1500); // Restaura o botão após redirecionar
                    };
                    
                    // 2. Dispara a Conversão do Google Ads com delay de 300ms para carregar (apenas para pacientes reais)
                    let redirectDone = false;
                    if (!isSkippedProClick && typeof gtag === 'function') {
                        gtag('event', 'conversion', {
                            'send_to': 'AW-11236864912/Y_n_COzEiaUcEJDnk-4p',
                            'event_callback': function() {
                                if (!redirectDone) {
                                    redirectDone = true;
                                    setTimeout(goToWhatsApp, 300); // Delay extra para Ads processar
                                }
                            }
                        });
                        
                        // Fallback: Se o script do Ads falhar/demorar, libera o clique
                        setTimeout(() => { 
                            if (!redirectDone) { 
                                redirectDone = true; 
                                goToWhatsApp(); 
                            } 
                        }, 600);
                    } else {
                        // Se houver AdBlocker impedindo o gtag, espera 300ms e redireciona
                        setTimeout(goToWhatsApp, 300);
                    }
                };
            }
        };
        setupZapButton('btn-agendar-whatsapp');
        setupZapButton('btn-agendar-whatsapp-mobile');
        setupZapButton('btn-agendar-whatsapp-reviews');
        setupZapButton('btn-agendar-whatsapp-mobile-reviews');
        setupZapButton('btn-agendar-whatsapp-slot');
        setupZapButton('btn-agendar-whatsapp-reel');

        // Teste Frontend: Vídeo estilo Reels + Agenda Interativa
        setupReelsSection(psi);

        // Tags de Especialidades e Atuação
        populateTags('psi-temas-container', psi.temas_atuacao);
        populateTags('psi-publico-container', psi.publico_alvo);
        populateTags('psi-abordagem-container', psi.abordagens_tecnicas);
        populateTags('psi-praticas-container', psi.praticas_inclusivas);

        // Avaliações (Renderizadas via SSR no backend)
        setupReviewsModalControls();

        // Redes Sociais
        populateSocialLinks(psi);

        // Configura o formulário e modal de avaliação (inclui edição da própria avaliação)
        setupReviewSection(psi.id);

        // Próximo Horário Disponível (A partir de 1h) — respeita preferência de exibição do psicólogo
        if (psi.show_public_availability === false) {
            ['agenda-section', 'agenda-sidebar-preview', 'proximo-horario-badge', 'proximo-horario-badge-mobile', 'reel-go-agenda-btn'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.style.display = 'none';
            });
        } else {
            try {
                fetch(`${API_BASE_URL}/api/public/psychologists/${encodeURIComponent(psi.slug)}/availability`)
                .then(res => res.ok ? res.json() : [])
                .then(slots => {
                    if (!Array.isArray(slots)) return;
                    const nowPlus1h = new Date(Date.now() + 60 * 60 * 1000);
                    const futureSlots = slots
                        .filter(s => new Date(s.start) > nowPlus1h && s.status === 'available')
                        .sort((a, b) => new Date(a.start) - new Date(b.start));
                        
                    if (futureSlots.length > 0) {
                        const nextSlot = new Date(futureSlots[0].start);
                        const now = new Date();
                        const tomorrow = new Date(now);
                        tomorrow.setDate(tomorrow.getDate() + 1);
                        
                        let dateStr = nextSlot.toDateString() === now.toDateString() ? 'Hoje' 
                                    : nextSlot.toDateString() === tomorrow.toDateString() ? 'Amanhã' 
                                    : nextSlot.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
                        
                        const timeStr = nextSlot.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
                        
                        const badge = document.getElementById('proximo-horario-badge');
                        const texto = document.getElementById('proximo-horario-texto');
                        if (badge && texto) {
                            texto.textContent = `${dateStr}, às ${timeStr}`;
                            badge.style.display = 'flex';
                        }
                        
                        const badgeMobile = document.getElementById('proximo-horario-badge-mobile');
                        const textoMobile = document.getElementById('proximo-horario-texto-mobile');
                        if (badgeMobile && textoMobile) {
                            textoMobile.textContent = `${dateStr}, às ${timeStr}`;
                            badgeMobile.style.display = 'flex';
                            
                            // Lógica de fechamento (Click/Tap no X)
                            const closeBtn = document.getElementById('close-badge-mobile');
                            if (closeBtn) {
                                closeBtn.onclick = (e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    badgeMobile.style.opacity = '0';
                                    setTimeout(() => badgeMobile.style.display = 'none', 300);
                                };
                            }
                            
                            // Lógica de Swipe
                            let startX = 0;
                            let currentX = 0;
                            let isDragging = false;
                            
                            badgeMobile.addEventListener('touchstart', (e) => {
                                startX = e.touches[0].clientX;
                                currentX = startX;
                                isDragging = true;
                                badgeMobile.style.transition = 'none';
                                badgeMobile.style.animation = 'none';
                            }, {passive: true});
                            
                            badgeMobile.addEventListener('touchmove', (e) => {
                                if (!isDragging) return;
                                currentX = e.touches[0].clientX;
                                const diff = currentX - startX;
                                badgeMobile.style.transform = `translateX(${diff}px)`;
                            }, {passive: true});
                            
                            badgeMobile.addEventListener('touchend', (e) => {
                                if (!isDragging) return;
                                isDragging = false;
                                const diff = currentX - startX;
                                badgeMobile.style.transition = 'transform 0.3s ease-out, opacity 0.3s ease-out';
                                
                                if (Math.abs(diff) > 50) {
                                    badgeMobile.style.transform = `translateX(${diff > 0 ? 150 : -150}%)`;
                                    badgeMobile.style.opacity = '0';
                                    setTimeout(() => badgeMobile.style.display = 'none', 300);
                                } else {
                                    badgeMobile.style.transform = '';
                                    setTimeout(() => { badgeMobile.style.animation = ''; }, 300);
                                }
                            });
                        }
                    }

                    setupInteractiveAgenda(psi, slots);
                }).catch(() => {
                    setupInteractiveAgenda(psi, []);
                });
            } catch (e) {
                setupInteractiveAgenda(psi, []);
            }
        }
    }

    function setSectionCollapsed(sectionEl, toggleBtn, collapsed, collapsedLabel) {
        if (!sectionEl || !toggleBtn) return;
        sectionEl.classList.toggle('is-collapsed', collapsed);
        toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        const labelEl = toggleBtn.querySelector('.yelo-collapse-label');
        if (labelEl) {
            labelEl.textContent = collapsed ? collapsedLabel : 'Ocultar';
        }
    }

    function bindCollapsibleSection(sectionId, toggleId, collapsedLabel) {
        const sectionEl = document.getElementById(sectionId);
        const toggleBtn = document.getElementById(toggleId);
        if (!sectionEl || !toggleBtn) return;
        setSectionCollapsed(sectionEl, toggleBtn, true, collapsedLabel);
        toggleBtn.addEventListener('click', () => {
            const willExpand = sectionEl.classList.contains('is-collapsed');
            setSectionCollapsed(sectionEl, toggleBtn, !willExpand, collapsedLabel);
        });
    }

    function setupReelsSection(psi) {
        const heroTrigger = document.getElementById('hero-reel-trigger');
        const heroPill = document.getElementById('hero-reel-pill');
        const heroPillText = document.getElementById('hero-reel-pill-text');
        const modal = document.getElementById('psi-reel-modal');

        const rawVideoUrl = psi.video_url || psi.reels_url || psi.video_apresentacao_url || '';
        const hasRealVideo = typeof rawVideoUrl === 'string' && /^https?:\/\//i.test(rawVideoUrl.trim());

        if (!hasRealVideo) {
            if (heroTrigger) {
                heroTrigger.classList.remove('has-reel');
                heroTrigger.removeAttribute('role');
                heroTrigger.removeAttribute('tabindex');
            }
            if (heroPill) heroPill.style.display = 'none';
            return;
        }

        if (!modal) return;

        const closeBtn = document.getElementById('reel-close-btn');
        const muteBtn = document.getElementById('reel-mute-btn');
        const muteIcon = document.getElementById('reel-mute-icon');
        const goAgendaBtn = document.getElementById('reel-go-agenda-btn');
        const videoEl = document.getElementById('reel-video-el');
        const fallbackImg = document.getElementById('reel-fallback-img');
        const progressFill = document.getElementById('reel-progress-fill');

        const videoUrl = rawVideoUrl.trim();
        const durSec = Math.round(Number(psi.video_duration) || 0);

        if (heroPill) heroPill.style.display = '';
        if (heroPillText) heroPillText.textContent = durSec > 0 ? `Vídeo ${durSec}s` : 'Vídeo';
        if (heroTrigger) {
            heroTrigger.classList.add('has-reel');
            heroTrigger.setAttribute('role', 'button');
            heroTrigger.setAttribute('tabindex', '0');
        }

        const updateMuteIcon = (isMuted) => {
            if (!muteIcon) return;
            muteIcon.innerHTML = isMuted
                ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line>'
                : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>';
        };

        const stopReel = () => {
            modal.classList.remove('active');
            document.body.style.overflow = '';
            if (videoEl) {
                videoEl.pause();
            }
        };

        const openReel = (startSeconds = 0) => {
            modal.classList.add('active');
            document.body.style.overflow = 'hidden';

            if (videoEl) {
                if (fallbackImg) fallbackImg.style.display = 'none';
                videoEl.style.display = 'block';
                if (videoEl.src !== videoUrl) {
                    videoEl.src = videoUrl;
                }
                const seekTo = (durSec > 0 && startSeconds >= durSec) ? 0 : startSeconds;
                try { videoEl.currentTime = seekTo; } catch (_) {}
                videoEl.muted = false;
                updateMuteIcon(false);
                videoEl.play().catch(() => {
                    videoEl.muted = true;
                    updateMuteIcon(true);
                    videoEl.play().catch(() => {});
                });
                videoEl.ontimeupdate = () => {
                    if (videoEl.duration && progressFill) {
                        progressFill.style.width = `${(videoEl.currentTime / videoEl.duration) * 100}%`;
                    }
                };
            }
        };

        if (heroTrigger) {
            heroTrigger.addEventListener('click', () => openReel(0));
            heroTrigger.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openReel(0);
                }
            });
        }

        if (closeBtn) closeBtn.addEventListener('click', stopReel);
        modal.addEventListener('click', (e) => {
            if (e.target === modal) stopReel();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && modal.classList.contains('active')) stopReel();
        });

        if (muteBtn) {
            muteBtn.addEventListener('click', () => {
                if (videoEl) {
                    videoEl.muted = !videoEl.muted;
                    updateMuteIcon(videoEl.muted);
                }
            });
        }

        if (goAgendaBtn) {
            if (psi.show_public_availability === false) {
                goAgendaBtn.style.display = 'none';
            } else {
                goAgendaBtn.addEventListener('click', () => {
                    stopReel();
                    const agendaEl = document.getElementById('agenda-section');
                    const agendaToggle = document.getElementById('agenda-collapse-toggle');
                    setSectionCollapsed(agendaEl, agendaToggle, false, 'Ver horários');
                    if (agendaEl) agendaEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                });
            }
        }
    }

    function setupInteractiveAgenda(psi, rawSlots) {
        if (psi && psi.show_public_availability === false) return;
        bindCollapsibleSection('agenda-section', 'agenda-collapse-toggle', 'Ver horários');
        const daysStrip = document.getElementById('agenda-days-strip');
        const slotsGrid = document.getElementById('agenda-slots-grid');
        const sidebarPills = document.getElementById('agenda-sidebar-pills');
        const sourceBadge = document.getElementById('agenda-source-badge');
        const selectedTitle = document.getElementById('agenda-selected-title');
        const selectedMeta = document.getElementById('agenda-selected-meta');
        const slotCtaLabel = document.getElementById('btn-slot-cta-label');
        const sidebarJump = document.getElementById('agenda-sidebar-jump');
        const periodTabs = document.querySelectorAll('#agenda-period-tabs .agenda-period-chip');

        if (!daysStrip || !slotsGrid) return;

        if (sidebarJump) {
            sidebarJump.addEventListener('click', (e) => {
                e.preventDefault();
                const agendaEl = document.getElementById('agenda-section');
                const agendaToggle = document.getElementById('agenda-collapse-toggle');
                setSectionCollapsed(agendaEl, agendaToggle, false, 'Ver horários');
                if (agendaEl) agendaEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        }

        const nowPlus1h = new Date(Date.now() + 60 * 60 * 1000);
        const realAvailable = Array.isArray(rawSlots)
            ? rawSlots
                .filter(s => s && s.status === 'available' && new Date(s.start) > nowPlus1h)
                .sort((a, b) => new Date(a.start) - new Date(b.start))
            : [];

        const classifyPeriod = (hour) => {
            if (hour < 12) return 'Manhã';
            if (hour < 18) return 'Tarde';
            return 'Noite';
        };

        const formatDayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const weekNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
        const getFriendlyDayHeader = (d) => {
            const today = new Date();
            const tomorrow = new Date(today);
            tomorrow.setDate(today.getDate() + 1);
            if (d.toDateString() === today.toDateString()) return { week: 'Hoje', num: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) };
            if (d.toDateString() === tomorrow.toDateString()) return { week: 'Amanhã', num: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) };
            return { week: weekNames[d.getDay()], num: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) };
        };

        let dayBuckets = [];
        let isRealSchedule = false;

        const defaultSlotSubLabel = (psi.free_session_active && psi.free_session_time)
            ? `Grátis ${psi.free_session_time.replace(' minutos', 'm')}`
            : '50 min';

        if (realAvailable.length > 0) {
            isRealSchedule = true;
            const grouped = new Map();
            realAvailable.forEach((slot) => {
                const startDate = new Date(slot.start);
                const endDate = slot.end ? new Date(slot.end) : null;
                const durMins = (endDate && !isNaN(endDate.getTime()))
                    ? Math.round((endDate.getTime() - startDate.getTime()) / 60000)
                    : 50;
                const durLabel = (psi.free_session_active && psi.free_session_time)
                    ? defaultSlotSubLabel
                    : (durMins >= 60 && durMins % 60 === 0 ? `${durMins / 60}h` : `${durMins} min`);
                const key = formatDayKey(startDate);
                if (!grouped.has(key)) {
                    const hdr = getFriendlyDayHeader(startDate);
                    grouped.set(key, { key, week: hdr.week, num: hdr.num, dayLabel: `${hdr.week} (${hdr.num})`, slots: [] });
                }
                const hh = String(startDate.getHours()).padStart(2, '0');
                const mm = String(startDate.getMinutes()).padStart(2, '0');
                grouped.get(key).slots.push({
                    id: String(slot.id || `${key}-${hh}${mm}`),
                    dayKey: key,
                    time: `${hh}:${mm}`,
                    period: classifyPeriod(startDate.getHours()),
                    dayLabel: grouped.get(key).dayLabel,
                    durLabel
                });
            });
            dayBuckets = Array.from(grouped.values()).slice(0, 7);
        } else {
            let periodosPsi = psi.disponibilidade_periodo;
            if (typeof periodosPsi === 'string') {
                try { periodosPsi = JSON.parse(periodosPsi); } catch (_) { periodosPsi = []; }
            }
            if (!Array.isArray(periodosPsi) || periodosPsi.length === 0) {
                periodosPsi = ['Manhã', 'Tarde', 'Noite'];
            }
            const templateByPeriod = {
                'Manhã': ['09:00', '10:30'],
                'Tarde': ['14:00', '15:30', '17:00'],
                'Noite': ['19:00', '20:30']
            };
            const baseDate = new Date();
            let offset = 1;
            while (dayBuckets.length < 5 && offset < 12) {
                const candidate = new Date(baseDate);
                candidate.setDate(baseDate.getDate() + offset);
                offset++;
                if (candidate.getDay() === 0) continue; // Pula domingo na prévia padrão
                const key = formatDayKey(candidate);
                const hdr = getFriendlyDayHeader(candidate);
                const dayLabel = `${hdr.week} (${hdr.num})`;
                const slots = [];
                periodosPsi.forEach(per => {
                    (templateByPeriod[per] || []).forEach((t, idx) => {
                        if ((candidate.getDate() + idx) % 4 !== 0) {
                            slots.push({ id: `${key}-${t}`, dayKey: key, time: t, period: per, dayLabel });
                        }
                    });
                });
                if (slots.length > 0) {
                    dayBuckets.push({ key, week: hdr.week, num: hdr.num, dayLabel, slots });
                }
            }
        }

        if (sourceBadge) {
            sourceBadge.textContent = isRealSchedule
                ? '● Horários em tempo real • Brasília'
                : 'Horários habituais • Confirmar no WhatsApp';
        }

        const selectionBar = document.getElementById('agenda-selection-bar');
        const periodTabsContainer = document.getElementById('agenda-period-tabs');
        const slotSubLabel = defaultSlotSubLabel;

        let activeDayKey = dayBuckets[0]?.key || '';
        let activePeriod = 'all';
        let selectedSlot = null;

        const updateSelectionSummary = () => {
            if (!selectedTitle || !selectedMeta || !slotCtaLabel) return;
            if (!selectedSlot) {
                if (selectionBar) {
                    selectionBar.classList.add('is-idle');
                    selectionBar.classList.remove('has-selection');
                }
                selectedTitle.textContent = 'Toque em um horário acima para pré-reservar';
                selectedMeta.textContent = 'Sem cobrança antecipada • Confirmação direto no WhatsApp';
                slotCtaLabel.textContent = 'Confirmar horário no WhatsApp';
                return;
            }
            if (selectionBar) {
                selectionBar.classList.remove('is-idle');
                selectionBar.classList.add('has-selection');
            }
            const sessionDetail = psi.free_session_active && psi.free_session_time
                ? `Inclui conversa inicial grátis (${psi.free_session_time})`
                : 'Sessão de 50 min • Confirmação direta no WhatsApp';
            selectedTitle.textContent = `${selectedSlot.dayLabel} às ${selectedSlot.time}`;
            selectedMeta.textContent = `${selectedSlot.period} • ${sessionDetail}`;
            slotCtaLabel.textContent = `Pré-reservar ${selectedSlot.time} no WhatsApp`;
        };

        const selectSlot = (slot) => {
            if (selectedSlot && selectedSlot.id === slot.id) {
                selectedSlot = null;
                window.__yeloSelectedSlot = null;
            } else {
                selectedSlot = slot;
                window.__yeloSelectedSlot = slot;
            }
            updateSelectionSummary();
            renderSlots();
            renderSidebarPreview();
        };

        const renderDays = () => {
            daysStrip.textContent = '';
            dayBuckets.forEach((day) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `agenda-day-pill${day.key === activeDayKey ? ' active' : ''}`;
                const weekSpan = document.createElement('span');
                weekSpan.className = 'day-week';
                weekSpan.textContent = day.week;
                const numSpan = document.createElement('span');
                numSpan.className = 'day-num';
                numSpan.textContent = day.num;
                const countSpan = document.createElement('span');
                countSpan.className = 'day-count';
                countSpan.textContent = `${day.slots.length} livre${day.slots.length > 1 ? 's' : ''}`;
                btn.appendChild(weekSpan);
                btn.appendChild(numSpan);
                btn.appendChild(countSpan);
                btn.addEventListener('click', () => {
                    activeDayKey = day.key;
                    activePeriod = 'all';
                    periodTabs.forEach(c => c.classList.toggle('active', c.getAttribute('data-period') === 'all'));
                    renderDays();
                    renderSlots();
                });
                daysStrip.appendChild(btn);
            });
        };

        const renderSlots = () => {
            slotsGrid.textContent = '';
            const currentDay = dayBuckets.find(d => d.key === activeDayKey) || dayBuckets[0];
            if (!currentDay) {
                if (periodTabsContainer) periodTabsContainer.style.display = 'none';
                const empty = document.createElement('p');
                empty.style.cssText = 'color:#64748b; font-size:0.9rem; margin:0;';
                empty.textContent = 'Consulte horários disponíveis diretamente pelo WhatsApp.';
                slotsGrid.appendChild(empty);
                return;
            }

            const availablePeriods = ['Manhã', 'Tarde', 'Noite'].filter(p => currentDay.slots.some(s => s.period === p));
            if (periodTabsContainer) {
                periodTabsContainer.style.display = availablePeriods.length > 1 ? 'flex' : 'none';
                periodTabs.forEach((chip) => {
                    const p = chip.getAttribute('data-period');
                    if (p === 'all' || availablePeriods.includes(p)) {
                        chip.style.display = '';
                    } else {
                        chip.style.display = 'none';
                    }
                });
            }

            const filtered = currentDay.slots.filter(s => activePeriod === 'all' || s.period === activePeriod);
            if (filtered.length === 0) {
                const empty = document.createElement('p');
                empty.style.cssText = 'color:#64748b; font-size:0.88rem; margin: 4px 0;';
                empty.textContent = 'Nenhum horário neste turno para este dia. Tente outro turno ou dia.';
                slotsGrid.appendChild(empty);
                return;
            }

            const periodsToRender = activePeriod === 'all' ? availablePeriods : [activePeriod];
            const periodIcons = { 'Manhã': '🌅', 'Tarde': '☀️', 'Noite': '🌙' };

            periodsToRender.forEach((periodName) => {
                const groupSlots = filtered.filter(s => s.period === periodName);
                if (groupSlots.length === 0) return;

                const groupWrap = document.createElement('div');
                const label = document.createElement('div');
                label.className = 'agenda-group-label';
                label.textContent = `${periodIcons[periodName] || ''} ${periodName}`.trim();
                groupWrap.appendChild(label);

                const grid = document.createElement('div');
                grid.className = 'agenda-slots-grid';
                groupSlots.forEach((slot) => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    const isSelected = selectedSlot && selectedSlot.id === slot.id;
                    btn.className = `agenda-slot-btn${isSelected ? ' selected' : ''}`;
                    const timeSpan = document.createElement('span');
                    timeSpan.textContent = isSelected ? `✓ ${slot.time}` : slot.time;
                    const metaSmall = document.createElement('small');
                    metaSmall.textContent = isSelected ? 'Selecionado' : (slot.durLabel || slotSubLabel);
                    btn.appendChild(timeSpan);
                    btn.appendChild(metaSmall);
                    btn.addEventListener('click', () => selectSlot(slot));
                    grid.appendChild(btn);
                });
                groupWrap.appendChild(grid);
                slotsGrid.appendChild(groupWrap);
            });
        };

        const renderSidebarPreview = () => {
            if (!sidebarPills) return;
            sidebarPills.textContent = '';
            const quickSlots = dayBuckets.flatMap(d => d.slots).slice(0, 4);
            quickSlots.forEach((slot) => {
                const pill = document.createElement('button');
                pill.type = 'button';
                const isSelected = selectedSlot && selectedSlot.id === slot.id;
                pill.className = `agenda-sidebar-pill${isSelected ? ' selected' : ''}`;
                pill.textContent = `${slot.dayLabel.split(' ')[0]} ${slot.time}`;
                pill.addEventListener('click', () => {
                    activeDayKey = slot.dayKey || slot.id.slice(0, 10);
                    renderDays();
                    selectSlot(slot);
                });
                sidebarPills.appendChild(pill);
            });
        };

        periodTabs.forEach((chip) => {
            chip.addEventListener('click', () => {
                activePeriod = chip.getAttribute('data-period') || 'all';
                periodTabs.forEach(c => c.classList.toggle('active', c === chip));
                renderSlots();
            });
        });

        renderDays();
        renderSlots();
        renderSidebarPreview();
        updateSelectionSummary();
    }

    function populateTags(containerId, tagsArray) {
        const container = document.getElementById(containerId);
        if (!container) return;
        
        container.innerHTML = '';
        let parsedTags = tagsArray;
        
        if (typeof tagsArray === 'string') {
            try { parsedTags = JSON.parse(tagsArray); } catch(e) { parsedTags = []; }
        }

        if (Array.isArray(parsedTags) && parsedTags.length > 0) {
            const finalTags = new Set();
            parsedTags.forEach(tag => {
                if (!tag) return;
                let displayTag = tag.trim();
                
                if (containerId === 'psi-praticas-container') {
                    if (displayTag === "Que faça parte da comunidade LGBTQIAPN+" || displayTag === "Comunidade LGBTQIAPN+") displayTag = "Faz parte da comunidade LGBTQIAPN+ / Afirmativa";
                    else if (displayTag === "LGBTQIAPN+ friendly" || displayTag === "LGBTQIAPN+ Friendly") displayTag = "LGBTQIAPN+ Friendly 🏳️‍🌈";
                    else if (displayTag.includes("não-branca") || displayTag.includes("Antirracista")) displayTag = "Pessoa não-branca // Prática Antirracista";
                    else if (displayTag.includes("Feminista")) displayTag = "Perspectiva Feminista";
                    else if (displayTag.includes("Neurodiversidade") || displayTag.includes("TDAH") || displayTag.includes("Autismo")) displayTag = "Neurodiversidade (TDAH, Autismo)";
                }
                if (displayTag !== "Indiferente" && displayTag !== "Nenhuma específica") {
                    finalTags.add(displayTag);
                }
            });
            if (finalTags.size > 0) {
                finalTags.forEach(tag => {
                    const tagElement = document.createElement('span');
                    tagElement.style.cssText = 'background-color: #f0fdf4; color: #166534; padding: 5px 14px; border-radius: 20px; font-size: 0.85rem; font-weight: 600; border: 1px solid #bbf7d0; display: inline-block; word-break: break-word; white-space: normal; box-sizing: border-box; max-width: 100%;';
                    tagElement.textContent = tag;
                    container.appendChild(tagElement);
                });
            } else {
                container.innerHTML = '<span style="color: #aaa; font-size: 0.85rem; font-style: italic;">Não informado</span>';
            }
        } else {
            container.innerHTML = '<span style="color: #aaa; font-size: 0.85rem; font-style: italic;">Não informado</span>';
        }
    }

    // AVALIAÇÕES - CONTROLE DO MODAL DE VER TODAS (Substitui antiga populateReviews que foi para SSR)
    function setupReviewsModalControls() {
        const view = document.getElementById('all-reviews-view');
        const closeBtn = document.getElementById('btn-close-all-reviews');

        if (closeBtn && view) {
            closeBtn.onclick = () => {
                view.style.display = 'none';
                document.body.style.overflow = '';
            };
        }
    }

    function showToast(message, type = 'success') {
        let container = document.getElementById('pill-notification-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'pill-notification-container';
            document.body.appendChild(container);
        }
        const pill = document.createElement('div');
        pill.className = `pill-notification ${type}`;
        let iconHtml = type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️';
        pill.innerHTML = `<span class="icon">${iconHtml}</span><span>${message}</span>`;
        container.appendChild(pill);
        setTimeout(() => pill.remove(), 4500);
    }

    function showModernModal(icon, title, message, primaryText, primaryUrl, secondaryText, customHtml = '') {
        const existing = document.getElementById('modern-modal-overlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'modern-modal-overlay';
        overlay.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.6); z-index:200005; display:flex; align-items:center; justify-content:center; backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); box-sizing: border-box; padding: 15px;";
        
        const box = document.createElement('div');
        box.style.cssText = "background:#fff; padding:35px 25px; border-radius:24px; width:100%; max-width:420px; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,0.25); box-sizing: border-box; position:relative;";
        
        box.innerHTML = `
            <div style="font-size:3rem; margin-bottom:12px; line-height:1;">${icon}</div>
            <h3 style="color:var(--verde-escuro, #1B4332); margin:0 0 10px 0; font-family: var(--font-titulos, serif); font-size:1.5rem;">${title}</h3>
            <p style="color:#555; font-size:0.95rem; line-height:1.5; margin:0 0 24px 0;">${message}</p>
            ${customHtml}
            <div style="display:flex; flex-direction:column; gap:10px; margin-top:15px;">
                ${primaryText ? `<button id="modal-primary-btn" style="background:var(--verde-escuro, #1B4332); color:#fff; border:none; padding:14px; border-radius:50px; font-weight:bold; font-size:1rem; cursor:pointer; box-shadow: 0 4px 15px rgba(27,67,50,0.2);">${primaryText}</button>` : ''}
                <button id="modal-secondary-btn" style="background:transparent; color:#666; border:none; padding:10px; font-weight:600; cursor:pointer; text-decoration:underline; font-size:0.9rem;">${secondaryText}</button>
            </div>
        `;
        
        overlay.appendChild(box);
        document.body.appendChild(overlay);
        
        const closeModal = () => {
            overlay.remove();
        };
        const secBtn = document.getElementById('modal-secondary-btn');
        if (secBtn) secBtn.onclick = closeModal;
        overlay.onclick = (e) => { if(e.target === overlay) closeModal(); };
    }

    function setupReviewSection(psychologistId) {
        const form = document.getElementById('form-nova-avaliacao');
        const btnOpen = document.getElementById('btn-open-review-modal');
        const modal = document.getElementById('modal-review');
        const btnClose = document.getElementById('btn-close-review-modal');
        const modalTitle = document.getElementById('review-modal-title');
        const btnSubmit = document.getElementById('btn-submit-review');
        const authHint = document.getElementById('review-edit-auth-hint');
        const btnAuthEdit = document.getElementById('btn-auth-edit-review');
        const allReviewsView = document.getElementById('all-reviews-view');

        if (!form) return;

        const draftKey = `review_draft_${psychologistId}`;
        let myReview = null;
        let isPatientAuthenticated = false;

        const getAuthHeaders = (explicitToken = null) => {
            const headers = { 'Content-Type': 'application/json' };
            const storedToken = explicitToken || localStorage.getItem('Yelo_token');
            if (storedToken && storedToken !== 'cookie_auth_active' && storedToken !== 'null' && storedToken !== 'undefined') {
                headers['Authorization'] = `Bearer ${storedToken}`;
            }
            return headers;
        };

        const syncReviewModalFields = (targetReview = myReview) => {
            const isEditing = Boolean(targetReview && targetReview.id);
            if (modalTitle) {
                modalTitle.textContent = isEditing ? 'Editar sua avaliação' : 'Deixe sua avaliação';
            }
            if (btnSubmit) {
                btnSubmit.textContent = isEditing ? 'Salvar alterações' : 'Avaliar Profissional';
            }
            if (authHint) {
                authHint.style.display = (isEditing || isPatientAuthenticated) ? 'none' : 'block';
            }

            const commentInput = form.querySelector('textarea[name="comentario"]');
            form.querySelectorAll('input[name="rating"]').forEach((r) => { r.checked = false; });

            if (isEditing) {
                if (commentInput) commentInput.value = targetReview.comment || '';
                const starEl = form.querySelector(`input[name="rating"][value="${targetReview.rating}"]`);
                if (starEl) starEl.checked = true;
                return;
            }

            if (commentInput) commentInput.value = '';
            const savedDraft = localStorage.getItem(draftKey);
            if (savedDraft) {
                try {
                    const { rating, comment } = JSON.parse(savedDraft);
                    if (comment && commentInput) commentInput.value = comment;
                    const draftStar = rating ? form.querySelector(`input[name="rating"][value="${rating}"]`) : null;
                    if (draftStar) draftStar.checked = true;
                } catch (e) { }
            }
        };

        const openReviewModal = (useExisting = Boolean(myReview && myReview.id)) => {
            if (!modal) return;
            syncReviewModalFields(useExisting ? myReview : null);
            modal.style.display = 'flex';
        };

        const highlightOwnReviewCards = () => {
            document.querySelectorAll('.review-card.is-own-review, .all-reviews-yelo-item.is-own-review').forEach((el) => {
                el.classList.remove('is-own-review');
            });
            document.querySelectorAll('.review-own-badge, .review-edit-inline-btn, .all-reviews-own-footer').forEach((el) => {
                el.remove();
            });

            if (btnOpen) {
                btnOpen.textContent = (myReview && myReview.id) ? '✏️ Editar minha avaliação' : '+ Escrever avaliação';
            }

            if (!myReview || !myReview.id) return;

            const selectorId = String(myReview.id);

            // Cards do carrossel horizontal
            document.querySelectorAll(`#reviews-list-container .review-card[data-review-id="${selectorId}"]`).forEach((card) => {
                card.classList.add('is-own-review');
                const footer = card.querySelector('.review-card-footer');
                if (footer) {
                    const badge = document.createElement('span');
                    badge.className = 'review-own-badge';
                    badge.textContent = 'Sua avaliação';

                    const editBtn = document.createElement('button');
                    editBtn.type = 'button';
                    editBtn.className = 'review-edit-inline-btn';
                    editBtn.textContent = '✏️ Editar';
                    editBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        openReviewModal(true);
                    });

                    footer.insertBefore(badge, footer.firstChild);
                    footer.appendChild(editBtn);
                }
            });

            // Cards do modal "Todas as Avaliações"
            document.querySelectorAll(`#all-reviews-view .all-reviews-yelo-item[data-review-id="${selectorId}"]`).forEach((item) => {
                item.classList.add('is-own-review');
                const ownBar = document.createElement('div');
                ownBar.className = 'all-reviews-own-footer';
                ownBar.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:12px; padding-top:10px; border-top:1px solid rgba(22,101,52,0.12);';

                const badge = document.createElement('span');
                badge.className = 'review-own-badge';
                badge.textContent = 'Sua avaliação';

                const editBtn = document.createElement('button');
                editBtn.type = 'button';
                editBtn.className = 'review-edit-inline-btn';
                editBtn.textContent = '✏️ Editar avaliação';
                editBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (allReviewsView) {
                        allReviewsView.style.display = 'none';
                        document.body.style.overflow = '';
                    }
                    openReviewModal(true);
                });

                ownBar.appendChild(badge);
                ownBar.appendChild(editBtn);
                item.appendChild(ownBar);
            });
        };

        const fetchMyReview = async (explicitToken = null) => {
            try {
                const headers = {};
                const storedToken = explicitToken || localStorage.getItem('Yelo_token');
                if (storedToken && storedToken !== 'cookie_auth_active' && storedToken !== 'null' && storedToken !== 'undefined') {
                    headers['Authorization'] = `Bearer ${storedToken}`;
                }
                const res = await fetch(`${API_BASE_URL}/api/reviews/my/${psychologistId}`, {
                    method: 'GET',
                    headers,
                    credentials: 'include'
                });
                if (!res.ok) return null;
                const data = await res.json().catch(() => ({}));
                isPatientAuthenticated = Boolean(data.authenticated);
                myReview = data.review || null;
                highlightOwnReviewCards();
                if (modal && modal.style.display === 'flex') {
                    syncReviewModalFields(myReview);
                } else if (authHint) {
                    authHint.style.display = (myReview || isPatientAuthenticated) ? 'none' : 'block';
                }
                return myReview;
            } catch (e) {
                return null;
            }
        };

        if (btnOpen && modal) {
            btnOpen.onclick = () => openReviewModal(Boolean(myReview && myReview.id));
        }

        // Se URL tiver ?review=true, abre o modal automaticamente (Link Mágico)
        try {
            const urlParams = new URLSearchParams(window.location.search);
            if (modal && urlParams.get('review') === 'true') {
                openReviewModal(Boolean(myReview && myReview.id));
                window.history.replaceState({}, document.title, window.location.pathname);
            }
        } catch (e) {}

        if (btnClose && modal) {
            btnClose.onclick = () => { modal.style.display = 'none'; };
        }
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) modal.style.display = 'none';
            });
        }

        const promptGoogleValidation = (currentRating, currentComment, mode = 'submit') => {
            if (mode === 'submit' && currentRating) {
                localStorage.setItem(draftKey, JSON.stringify({ rating: currentRating, comment: currentComment }));
            }

            const modalSubtitle = mode === 'lookup'
                ? 'Entre com a mesma conta Google usada ao avaliar para localizar e editar sua avaliação.'
                : 'Para garantir autenticidade e evitar perfis falsos, confirme sua identidade com o Google para enviar sua avaliação.';

            showModernModal(
                '🔒',
                'Identificação Necessária',
                modalSubtitle,
                null,
                null,
                'Cancelar',
                '<div id="google-btn-container" style="display:flex; justify-content:center; align-items:center; min-height:48px; width:100%; margin:10px 0;"></div>'
            );

            let gsiInitialized = false;

            const renderButtonOnly = () => {
                const btnContainer = document.getElementById('google-btn-container');
                if (!btnContainer || typeof google === 'undefined' || !google.accounts || !google.accounts.id) return;
                btnContainer.innerHTML = '';
                const btnWidth = Math.min(window.innerWidth - 80, 300);
                google.accounts.id.renderButton(btnContainer, {
                    type: 'standard',
                    theme: 'outline',
                    size: 'large',
                    shape: 'pill',
                    text: 'continue_with',
                    logo_alignment: 'left',
                    width: btnWidth
                });
            };

            const setupGoogleAuth = () => {
                const btnContainer = document.getElementById('google-btn-container');
                if (!btnContainer || typeof google === 'undefined' || !google.accounts || !google.accounts.id) return;

                if (!gsiInitialized) {
                    try {
                        google.accounts.id.initialize({
                            client_id: '283886540808-qj13i35cfagnp9rc6qou1o66mdv3ppkl.apps.googleusercontent.com',
                            callback: async (response) => {
                                try {
                                    if (btnContainer) {
                                        btnContainer.innerHTML = '<span style="color:#1B4332; font-weight:600; font-size:0.95rem;">Validando identidade...</span>';
                                    }
                                    const authRes = await fetch(`${API_BASE_URL}/api/patients/google`, {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        credentials: 'include',
                                        body: JSON.stringify({ token: response.credential, isReviewValidation: true })
                                    });

                                    const authData = await authRes.json().catch(() => ({}));

                                    if (authRes.ok && authData.token) {
                                        localStorage.setItem('Yelo_token', authData.token);
                                        if (authData.nome) localStorage.setItem('Yelo_user_name', authData.nome);
                                        localStorage.setItem('Yelo_user_type', 'patient');

                                        const modernOverlay = document.getElementById('modern-modal-overlay');
                                        if (modernOverlay) modernOverlay.remove();

                                        if (mode === 'lookup') {
                                            const found = await fetchMyReview(authData.token);
                                            if (found) {
                                                openReviewModal(true);
                                                showToast('Sua avaliação foi carregada para edição.', 'success');
                                            } else {
                                                syncReviewModalFields(null);
                                                showToast('Você ainda não avaliou este profissional. Pode enviar sua avaliação agora!', 'info');
                                            }
                                        } else {
                                            enviarAvaliacao(authData.token, currentRating, currentComment);
                                        }
                                    } else {
                                        console.error('[Google Auth Error]:', authRes.status, authData);
                                        showToast(authData.error || 'Falha na autenticação com Google.', 'error');
                                        renderButtonOnly();
                                    }
                                } catch (error) {
                                    console.error('[Google Auth Connection Error]:', error);
                                    showToast('Erro de conexão ao validar Google.', 'error');
                                    renderButtonOnly();
                                }
                            },
                            auto_select: false,
                            itp_support: true
                        });
                        gsiInitialized = true;
                    } catch (e) {
                        console.error('[Google GSI Error]:', e);
                    }
                }

                renderButtonOnly();
            };

            if (typeof google !== 'undefined' && google.accounts && google.accounts.id) {
                setupGoogleAuth();
            } else {
                let attempts = 0;
                const checkGoogle = setInterval(() => {
                    attempts++;
                    if (typeof google !== 'undefined' && google.accounts && google.accounts.id) {
                        clearInterval(checkGoogle);
                        setupGoogleAuth();
                    } else if (attempts > 30) {
                        clearInterval(checkGoogle);
                        const btnContainer = document.getElementById('google-btn-container');
                        if (btnContainer) {
                            btnContainer.innerHTML = '<span style="color:#dc2626; font-size:0.9rem;">Não foi possível carregar o Google. Verifique sua conexão e tente novamente.</span>';
                        }
                    }
                }, 150);
            }
        };

        if (btnAuthEdit) {
            btnAuthEdit.onclick = () => promptGoogleValidation(null, null, 'lookup');
        }

        const enviarAvaliacao = async (authToken, ratingVal, commentVal) => {
            const isEditing = Boolean(myReview && myReview.id);
            const btn = form.querySelector('button[type="submit"]');
            if (btn) {
                btn.disabled = true;
                btn.textContent = isEditing ? 'Salvando...' : 'Enviando...';
            }

            try {
                const headers = getAuthHeaders(authToken);
                const endpoint = isEditing
                    ? `${API_BASE_URL}/api/reviews/${myReview.id}`
                    : `${API_BASE_URL}/api/reviews`;
                const method = isEditing ? 'PUT' : 'POST';
                const payload = isEditing
                    ? { rating: parseInt(ratingVal, 10), comment: commentVal }
                    : { psychologistId, rating: parseInt(ratingVal, 10), comment: commentVal };

                const response = await fetch(endpoint, {
                    method,
                    headers,
                    credentials: 'include',
                    body: JSON.stringify(payload)
                });

                if (response.ok) {
                    showToast(isEditing ? 'Avaliação atualizada com sucesso!' : 'Avaliação enviada com sucesso!', 'success');
                    localStorage.removeItem(draftKey);
                    if (modal) modal.style.display = 'none';
                    setTimeout(() => window.location.reload(), 1200);
                } else if (response.status === 409) {
                    const errData = await response.json().catch(() => ({}));
                    if (errData.existingReview && errData.existingReview.id) {
                        myReview = errData.existingReview;
                        isPatientAuthenticated = true;
                        highlightOwnReviewCards();
                        if (modalTitle) modalTitle.textContent = 'Editar sua avaliação';
                        if (authHint) authHint.style.display = 'none';

                        showModernModal(
                            '✏️',
                            'Você já avaliou este profissional',
                            'Encontramos sua avaliação anterior. Deseja substituí-la pelo que acabou de preencher ou carregar a anterior para editar?',
                            'Atualizar minha avaliação',
                            null,
                            'Carregar avaliação anterior'
                        );

                        const primaryBtn = document.getElementById('modal-primary-btn');
                        const secondaryBtn = document.getElementById('modal-secondary-btn');
                        const modernOverlay = document.getElementById('modern-modal-overlay');

                        if (primaryBtn) {
                            primaryBtn.onclick = () => {
                                if (modernOverlay) modernOverlay.remove();
                                enviarAvaliacao(authToken, ratingVal, commentVal);
                            };
                        }
                        if (secondaryBtn) {
                            secondaryBtn.onclick = () => {
                                if (modernOverlay) modernOverlay.remove();
                                openReviewModal(true);
                            };
                        }
                    } else {
                        showToast('Você já avaliou este profissional.', 'info');
                    }
                } else if (response.status === 401) {
                    promptGoogleValidation(ratingVal, commentVal, 'submit');
                } else {
                    const errData = await response.json().catch(() => ({}));
                    showToast(errData.error || 'Erro ao enviar avaliação.', 'error');
                }
            } catch (error) {
                showToast('Erro de conexão.', 'error');
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = (myReview && myReview.id) ? 'Salvar alterações' : 'Avaliar Profissional';
                }
            }
        };

        form.onsubmit = async (e) => {
            e.preventDefault();

            const ratingInput = form.querySelector('input[name="rating"]:checked');
            const commentInput = form.querySelector('textarea[name="comentario"]');
            const rating = ratingInput ? ratingInput.value : null;
            const comment = commentInput ? commentInput.value.trim() : '';

            if (!rating) {
                showToast('Por favor, selecione uma nota (estrelas).', 'error');
                return;
            }

            const storedToken = localStorage.getItem('Yelo_token');
            const hasAuthToken = storedToken && storedToken !== 'cookie_auth_active';

            await enviarAvaliacao(hasAuthToken ? storedToken : null, rating, comment);
        };

        syncReviewModalFields(null);
        fetchMyReview();
    }

    function populateSocialLinks(psi) {
        const container = document.getElementById('psi-social-links');
        const section = document.getElementById('redes-sociais-section');
        if (!container) return;
        
        container.innerHTML = '';

        const socialMap = {
            instagram_url: { base: 'https://instagram.com/', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg>' },
            linkedin_url: { base: 'https://linkedin.com/in/', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"></path><rect x="2" y="9" width="4" height="12"></rect><circle cx="4" cy="4" r="2"></circle></svg>' },
            facebook_url: { base: 'https://facebook.com/', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path></svg>' },
            tiktok_url: { base: 'https://tiktok.com/@', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"></path></svg>' },
            x_url: { base: 'https://twitter.com/', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4l11.733 16h4.267l-11.733 -16z"></path><path d="M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772"></path></svg>' }
        };

        let hasLinks = false;
        for (const key in socialMap) {
            if (psi[key]) {
                hasLinks = true;
                const link = document.createElement('a');
                let userHandle = psi[key].replace('@', '');
                link.href = socialMap[key].base + userHandle;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.title = `Ver perfil social`;
                link.style.cssText = 'width: 44px; height: 44px; border-radius: 50%; border: 1px solid #e0e0e0; display: flex; align-items: center; justify-content: center; color: #555; text-decoration: none; transition: all 0.2s; background: #f8f9fa;';
                link.innerHTML = socialMap[key].icon;
                
                link.onmouseover = function() { this.style.backgroundColor = 'var(--verde-escuro)'; this.style.color = '#fff'; this.style.borderColor = 'var(--verde-escuro)'; this.style.transform = 'translateY(-3px)'; };
                link.onmouseout = function() { this.style.backgroundColor = '#f8f9fa'; this.style.color = '#555'; this.style.borderColor = '#e0e0e0'; this.style.transform = 'translateY(0)'; };

                container.appendChild(link);
            }
        }

        if (!hasLinks && section) {
            section.style.display = 'none';
        } else if (section) {
            section.style.display = 'block';
        }
    }
});
