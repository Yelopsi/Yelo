(function() {

    const API_BASE_URL = window.API_BASE_URL || 'http://localhost:3001';
    let psychologistData = null;
    let originalProfileData = {};
    const dirtyBlocks = new Set();
    const debounceTimers = {};
    let documentMaskInstance = null;
    let quillBio = null;
    let mobileResizeBound = false;

    function isMobileViewport() {
        return window.innerWidth <= 992 || /Android|webOS|iPhone|iPad|iPod/i.test(navigator.userAgent);
    }

    function syncMobileViewportClass() {
        const isMobile = isMobileViewport();
        document.body.classList.toggle('is-mobile', isMobile);
        document.body.classList.toggle('is-desktop', !isMobile);
        return isMobile;
    }

    function syncQuillBlankState() {
        if (!quillBio || !quillBio.root) return;
        const plainText = typeof quillBio.getText === 'function'
            ? quillBio.getText().replace(/\s+/g, '').trim()
            : quillBio.root.textContent.replace(/\s+/g, '').trim();
        const hasEmbed = /<(img|video|iframe|hr)\b/i.test(quillBio.root.innerHTML || '');
        quillBio.root.classList.toggle('ql-blank', plainText.length === 0 && !hasEmbed);
    }

    function setQuillBioContent(htmlContent) {
        if (!quillBio) return;
        const rawHtml = typeof htmlContent === 'string' ? htmlContent.trim() : '';
        const isEmptyHtml = rawHtml === '' || rawHtml === '<p><br></p>' || rawHtml === '<p></p>';
        const wasEnabled = typeof quillBio.isEnabled === 'function'
            ? quillBio.isEnabled()
            : !quillBio.container?.classList.contains('ql-disabled');

        quillBio.enable(true);
        if (!isEmptyHtml && quillBio.clipboard && typeof quillBio.clipboard.dangerouslyPasteHTML === 'function') {
            quillBio.setText('', 'silent');
            quillBio.clipboard.dangerouslyPasteHTML(0, rawHtml, 'silent');
        } else if (typeof quillBio.setText === 'function') {
            quillBio.setText('', 'silent');
        } else {
            quillBio.root.innerHTML = isEmptyHtml ? '<p><br></p>' : rawHtml;
        }
        syncQuillBlankState();
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(syncQuillBlankState);
        }
        quillBio.enable(Boolean(wasEnabled));
    }

    // --- HELPERS ---
    function showToast(message, type = 'success') {
        let container = document.getElementById('pill-notification-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'pill-notification-container';
            document.body.appendChild(container);
        }
        const existingToasts = container.querySelectorAll('.pill-notification');
        for (const t of existingToasts) {
            if (t.textContent.includes(message)) return;
        }
        const pill = document.createElement('div');
        pill.className = `pill-notification ${type}`;
        let iconHtml = type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️';
        pill.innerHTML = `<span class="icon">${iconHtml}</span><span>${message}</span>`;
        container.appendChild(pill);
        setTimeout(() => pill.remove(), 4500);
    }

    async function apiFetch(url, options = {}) {
        const token = localStorage.getItem('Yelo_token');
        if (!token) { window.location.href = '/login'; throw new Error("Sessão expirada."); }
        const headers = { 'Authorization': `Bearer ${token}`, ...options.headers };
        if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
        const response = await fetch(url, { ...options, headers });
        if (response.status === 401) { localStorage.removeItem('Yelo_token'); window.location.href = '/'; throw new Error("Sessão expirada."); }
        return response;
    }

    function formatImageUrl(path) {
        if (!path) return 'https://placehold.co/70x70/1B4332/FFFFFF?text=Psi';
        if (path.includes('googleusercontent.com')) return path.replace(/=s\d+(-c)?$/, '=s800-c');
        if (path.startsWith('http')) return path;
        let cleanPath = path.replace(/\\/g, '/');
        if (cleanPath.includes('uploads/')) cleanPath = cleanPath.substring(cleanPath.lastIndexOf('uploads/'));
        if (!cleanPath.startsWith('/')) cleanPath = '/' + cleanPath;
        return `${API_BASE_URL}${cleanPath}`;
    }

    // --- COMPONENTES ---

    function isValidCPF(cpf) {
        cpf = String(cpf || '').replace(/\D/g, '');
        if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
        let sum = 0;
        for (let i = 1; i <= 9; i++) sum += parseInt(cpf.substring(i - 1, i), 10) * (11 - i);
        let rest = (sum * 10) % 11;
        if (rest === 10 || rest === 11) rest = 0;
        if (rest !== parseInt(cpf.substring(9, 10), 10)) return false;
        sum = 0;
        for (let i = 1; i <= 10; i++) sum += parseInt(cpf.substring(i - 1, i), 10) * (12 - i);
        rest = (sum * 10) % 11;
        if (rest === 10 || rest === 11) rest = 0;
        if (rest !== parseInt(cpf.substring(10, 11), 10)) return false;
        return true;
    }

    function isValidCNPJ(cnpj) {
        cnpj = String(cnpj || '').replace(/\D/g, '');
        if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
        let size = cnpj.length - 2;
        let numbers = cnpj.substring(0, size);
        let digits = cnpj.substring(size);
        let sum = 0, pos = size - 7;
        for (let i = size; i >= 1; i--) {
            sum += parseInt(numbers.charAt(size - i), 10) * pos--;
            if (pos < 2) pos = 9;
        }
        let result = sum % 11 < 2 ? 0 : 11 - (sum % 11);
        if (result !== parseInt(digits.charAt(0), 10)) return false;
        size = size + 1;
        numbers = cnpj.substring(0, size);
        sum = 0; pos = size - 7;
        for (let i = size; i >= 1; i--) {
            sum += parseInt(numbers.charAt(size - i), 10) * pos--;
            if (pos < 2) pos = 9;
        }
        result = sum % 11 < 2 ? 0 : 11 - (sum % 11);
        if (result !== parseInt(digits.charAt(1), 10)) return false;
        return true;
    }

    function isValidDocument(doc) {
        const clean = String(doc || '').replace(/\D/g, '');
        if (clean.length === 11) return isValidCPF(clean);
        if (clean.length === 14) return isValidCNPJ(clean);
        return false;
    }

    function validateDocumentField() {
        const inputDoc = document.getElementById('cpf');
        const feedback = document.getElementById('cpf-feedback');
        if (!inputDoc) return true;
        const clean = inputDoc.value.replace(/\D/g, '');
        if (!clean) {
            if (feedback) feedback.style.display = 'none';
            inputDoc.style.borderColor = '';
            return true;
        }
        if (clean.length < 11) {
            if (feedback) {
                feedback.textContent = 'Documento incompleto';
                feedback.style.display = 'block';
            }
            inputDoc.style.borderColor = '#e63946';
            return false;
        }
        const valid = isValidDocument(clean);
        if (!valid) {
            if (feedback) {
                feedback.textContent = clean.length > 11 ? 'CNPJ inválido. Verifique os dígitos.' : 'CPF inválido. Verifique os dígitos.';
                feedback.style.display = 'block';
            }
            inputDoc.style.borderColor = '#e63946';
            return false;
        } else {
            if (feedback) feedback.style.display = 'none';
            inputDoc.style.borderColor = '';
            return true;
        }
    }
 
    function setupDocumentMask() {
        if (typeof IMask === 'undefined') return;
        const inputDoc = document.getElementById('cpf');
        const groupRazao = document.getElementById('group-razao-social');
        if (!inputDoc) return;
        if (documentMaskInstance) documentMaskInstance.destroy();
        documentMaskInstance = IMask(inputDoc, { mask: [{ mask: '000.000.000-00' }, { mask: '00.000.000/0000-00' }] });
        inputDoc.maskRef = documentMaskInstance;
        documentMaskInstance.on('accept', () => {
            if (groupRazao) groupRazao.classList.toggle('hidden', documentMaskInstance.unmaskedValue.length <= 11);
            if (documentMaskInstance.unmaskedValue.length >= 11) {
                validateDocumentField();
            } else {
                const feedback = document.getElementById('cpf-feedback');
                if (feedback) feedback.style.display = 'none';
                inputDoc.style.borderColor = '';
            }
        });
        inputDoc.addEventListener('blur', validateDocumentField);
    }
    function setupMasks() {
        if (typeof IMask === 'undefined') return;
        const tel = document.getElementById('telefone');
        const crp = document.getElementById('crp');
        if (tel) tel.maskRef = IMask(tel, { mask: '(00) 00000-0000' });
        if (crp) crp.maskRef = IMask(crp, { mask: '00/000000' });
        setupDocumentMask();
    }
    function setupCepSearch() {
        const elCep = document.getElementById('cep');
        if (!elCep) return;
        elCep.addEventListener('input', (e) => {
            let val = e.target.value.replace(/\D/g, '');
            if (val.length > 5) val = val.substring(0, 5) + '-' + val.substring(5, 8);
            e.target.value = val;
        });
        elCep.addEventListener('blur', async (e) => {
            const rawCep = e.target.value.replace(/\D/g, '');
            if (rawCep.length !== 8) return;
            const loadingEl = document.getElementById('cep-loading');
            if (loadingEl) loadingEl.style.display = 'block';
            try {
                const res = await fetch(`https://viacep.com.br/ws/${rawCep}/json/`);
                if (!res.ok) throw new Error('Erro na API ViaCEP');
                const data = await res.json();
                
                const inputCidade = document.getElementById('cidade');
                const inputEstado = document.getElementById('estado');
                const inputRua = document.getElementById('rua');
                const inputBairro = document.getElementById('bairro');
                
                if (data.erro) {
                    showToast('CEP não encontrado.', 'error');
                    if (inputCidade) inputCidade.value = '';
                    if (inputEstado) inputEstado.value = '';
                    if (inputRua) inputRua.value = '';
                    if (inputBairro) inputBairro.value = '';
                } else {
                    if (inputCidade) inputCidade.value = data.localidade || '';
                    if (inputEstado) inputEstado.value = data.uf || '';
                    if (inputRua) inputRua.value = data.logradouro || '';
                    if (inputBairro) inputBairro.value = data.bairro || '';
                }
                
                // Dispara o evento de input para o form reconhecer a mudança e liberar o botão "Salvar"
                if (inputCidade) inputCidade.dispatchEvent(new Event('input', { bubbles: true }));
                if (inputRua) inputRua.dispatchEvent(new Event('input', { bubbles: true }));
            } catch (err) { 
                showToast('Erro ao buscar CEP. Verifique sua conexão.', 'error'); 
            }
            finally { if (loadingEl) loadingEl.style.display = 'none'; }
        });
    }

    // --- LÓGICA DE VINCULAR GOOGLE ---
    window.handleGoogleLinkResponse = async function(response) {
        try {
            const res = await apiFetch(`${API_BASE_URL}/api/psychologists/me/link-google`, {
                method: 'POST',
                body: JSON.stringify({ token: response.credential })
            });
            const data = await res.json();
            if (res.ok) {
                showToast('Conta do Google vinculada com sucesso!', 'success');
                document.getElementById('google-link-container').style.display = 'none';
                document.getElementById('google-linked-message').style.display = 'flex';
                if (psychologistData) psychologistData.googleId = data.googleId;
            } else {
                showToast(data.error || 'Erro ao vincular conta do Google.', 'error');
            }
        } catch (error) {
            showToast('Erro de conexão ao tentar vincular o Google.', 'error');
        }
    };

    // --- LÓGICA PRINCIPAL DO PERFIL ---
    window.inicializarLogicaDoPerfil = function() {
        const profileContainer = document.getElementById('profile-blocks-container');
        if (!profileContainer) return;
        
        // Sincroniza com os dados globais do Dashboard (evita delay de rede e o "Carregando...")
        if (typeof window.getPsychologistData === 'function') {
            const globalData = window.getPsychologistData();
            if (globalData) psychologistData = { ...psychologistData, ...globalData };
        }

        // --- DETECÇÃO DE DISPOSITIVO (Para CSS e JS Condicional) ---
        syncMobileViewportClass();
        if (!mobileResizeBound) {
            mobileResizeBound = true;
            window.addEventListener('resize', syncMobileViewportClass);
        }

        function setBlockAriaExpanded(block, isExpanded) {
            const header = block?.querySelector('.block-header');
            if (header) header.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
        }

        function collapseOtherBlocks(activeBlock) {
            if (!isMobileViewport()) return;
            profileContainer.querySelectorAll('.profile-block').forEach(other => {
                if (other === activeBlock || other.classList.contains('editing')) return;
                other.classList.add('collapsed');
                setBlockAriaExpanded(other, false);
            });
        }

        originalProfileData = { ...psychologistData };
        const stickyFooter = document.getElementById('sticky-actions');
        const dirtyCountSpan = document.getElementById('dirty-count');
        const saveAllButton = document.getElementById('btn-save-all');

        // --- LÓGICA DO MODELO DE COBRANÇA (INTEGRADA) ---
        const tipoCobrancaRadios = document.querySelectorAll('input[name="tipo_cobranca"]');
        const valorDinamicoLabel = document.getElementById('valor_dinamico_label');
        const valorDinamicoInput = document.getElementById('valor_dinamico_input');
        const roiSpeechBubble = document.getElementById('roi_speech_bubble');
        const roiBubbleText = document.getElementById('roi_bubble_text');

        function updateRoiBadge() {
            if (!roiSpeechBubble || !roiBubbleText || !valorDinamicoInput) return;
            const valStr = valorDinamicoInput.value;
            const cleanStr = valStr.replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '');
            const val = parseFloat(cleanStr);
            if (!val || val <= 0) {
                roiSpeechBubble.style.display = 'none';
                return;
            }
            const sessions = Math.ceil(99 / val);
            const tipoSelecionado = document.querySelector('input[name="tipo_cobranca"]:checked')?.value || 'sessao';
            const unidade = tipoSelecionado === 'sessao'
                ? (sessions === 1 ? 'sessão' : 'sessões')
                : (sessions === 1 ? 'mensalidade' : 'mensalidades');
            roiBubbleText.innerHTML = `Com ${sessions} ${unidade} a Yelo se paga. O restante é seu lucro!`;
            roiSpeechBubble.style.display = 'block';
        }

        if (valorDinamicoInput) {
            valorDinamicoInput.addEventListener('input', updateRoiBadge);
            valorDinamicoInput.addEventListener('keyup', updateRoiBadge);
            valorDinamicoInput.addEventListener('change', updateRoiBadge);
        }

        function updateBillingFields(isInitialLoad = false) {
            if (!valorDinamicoLabel || !valorDinamicoInput) return;
            
            const tipoSelecionado = document.querySelector('input[name="tipo_cobranca"]:checked')?.value || 'sessao';

            if (tipoSelecionado === 'sessao') {
                valorDinamicoLabel.textContent = 'Valor da Sessão (R$)';
                valorDinamicoInput.name = 'valor_sessao_numero';
                valorDinamicoInput.placeholder = 'Deixe vazio para \'A combinar\'';
                if (isInitialLoad) {
                    const val = originalProfileData.valor_sessao_numero;
                    valorDinamicoInput.value = val ? val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
                }
            } else { // mensal
                valorDinamicoLabel.textContent = 'Valor Mensal (R$)';
                valorDinamicoInput.name = 'valor_mensal_numero';
                valorDinamicoInput.placeholder = 'Deixe vazio para \'A combinar\'';
                if (isInitialLoad) {
                    const val = originalProfileData.valor_mensal_numero;
                    valorDinamicoInput.value = val ? val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
                }
            }
            updateRoiBadge();
        }

        if (tipoCobrancaRadios.length) {
            tipoCobrancaRadios.forEach(radio => {
                radio.addEventListener('change', () => {
                    updateBillingFields(false); // É uma mudança do usuário, não carrega valor antigo
                    valorDinamicoInput.value = ''; // Limpa o campo para evitar confusão
                    updateRoiBadge(); // Esconde a badge
                    const block = radio.closest('.profile-block');
                    if (block) checkForChanges(block);
                });
            });
        }

        function populateBlockForm(data) {
            // --- ETAPA 1: Header Hero ---
            const avatarImg = document.getElementById('ph-avatar-img');
            if (avatarImg) {
                avatarImg.src = formatImageUrl(data.fotoUrl);
                avatarImg.onerror = function() { this.src = 'https://placehold.co/150x150/e8f5e9/1B4332?text=Psi'; };
            }
            
            const nameDisplay = document.getElementById('ph-nome-display');
            if (nameDisplay) nameDisplay.textContent = data.nome || 'Seu Nome';
            
            const slugPreview = document.getElementById('ph-slug-preview');
            if (slugPreview) slugPreview.textContent = data.slug || '...';
            
            const btnPublic = document.getElementById('btn-view-public-profile');
            if (btnPublic && data.slug) {
                btnPublic.href = `/${data.slug}`;
                
                // UX FIX: Verifica se o status é ativo para permitir o clique
                const hoje = new Date();
                const validade = data.planExpiresAt ? new Date(data.planExpiresAt) : null;
                const isVip = data.is_exempt === true;
                const isComunidadePlan = !isVip && String(data.plano || '').trim() === 'Comunidade';
                const isAtivoEValido = data.status === 'active' && !isComunidadePlan && (isVip || (validade && validade > hoje));
                
                if (data.status === 'pending' || !isAtivoEValido || data.profile_paused) {
                    btnPublic.style.opacity = 0.5;
                    btnPublic.style.pointerEvents = 'auto'; // Mantém o evento para disparar o alerta
                    btnPublic.onclick = (e) => {
                        e.preventDefault();
                        const msg = data.status === 'pending' 
                            ? 'Complete seu perfil (incluindo CPF) para liberar sua URL pública.'
                            : isComunidadePlan
                                ? 'Seu perfil está no Plano Comunidade (Grátis): oculto das buscas e sem receber cliques de pacientes. Ative o Plano Essencial para liberar sua página pública.'
                                : 'Seu perfil está inativo ou pausado. Reative-o para visualizar sua página.';
                        window.showToast ? window.showToast(msg, 'error') : alert(msg);
                    };
                } else {
                    btnPublic.style.opacity = 1;
                    btnPublic.style.pointerEvents = 'auto';
                    btnPublic.onclick = null; // Limpa qualquer onclick anterior
                }
            }

            ['nome', 'email', 'crp', 'telefone', 'bio', 'slug', 'cep', 'cidade', 'estado', 'rua', 'numero', 'bairro', 'complemento', 'razao_social', 'formacao_desc', 'ano_inicio_experiencia', 'cpf', 'video_title'].forEach(id => {
                const el = document.getElementById(id);
                if (el) {
                    el.value = data[id] || '';
                    if (el.maskRef) el.maskRef.updateValue();
                }
                if (id === 'bio' && quillBio) {
                    setQuillBioContent(data[id] || '');
                }
            });

            // Documento (CPF/CNPJ)
            const inputDoc = document.getElementById('cpf');
            if (inputDoc && documentMaskInstance) {
                documentMaskInstance.value = data.cpf || data.cnpj || data.document_number || '';
                const groupRazao = document.getElementById('group-razao-social');
                if (groupRazao) {
                    groupRazao.classList.toggle('hidden', documentMaskInstance.unmaskedValue.length <= 11);
                }
            } else if (inputDoc) { // Fallback if IMask is not loaded
                inputDoc.value = data.cpf || data.cnpj || data.document_number || '';
            }

            // Modelo de Cobrança
            const tipoCobranca = data.tipo_cobranca || 'sessao';
            const radioSessao = document.getElementById('tipo_cobranca_sessao');
            if (radioSessao) radioSessao.checked = tipoCobranca === 'sessao';
            const radioMensal = document.getElementById('tipo_cobranca_mensal');
            if (radioMensal) radioMensal.checked = tipoCobranca === 'mensal';
            updateBillingFields(true);

            // Redes Sociais
            ['linkedin_url', 'instagram_url', 'facebook_url', 'tiktok_url', 'x_url'].forEach(key => {
                const el = document.getElementById(key);
                if (el && data[key]) el.value = data[key].replace(/https?:\/\/(www\.)?/, '').replace(/linkedin\.com\/in\//, '').replace(/instagram\.com\//, '');
            });

            // Google Meu Negócio & Avaliações
            const googleUrlInput = document.getElementById('google_business_url');
            if (googleUrlInput) googleUrlInput.value = data.google_business_url || '';
            const googlePlaceIdInput = document.getElementById('google_place_id');
            if (googlePlaceIdInput) googlePlaceIdInput.value = data.google_place_id || '';
            const previewContainer = document.getElementById('google-reviews-preview-container');
            if (data.google_reviews_data && (data.google_business_url || data.google_place_id)) {
                renderGoogleReviewsPreview(data.google_reviews_data);
            } else if (previewContainer) {
                previewContainer.style.display = 'none';
            }

            // --- NOVOS CAMPOS: Sessão Grátis e Pausa de Perfil ---
            const freeSessionActive = document.getElementById('free_session_active');
            if (freeSessionActive) freeSessionActive.checked = data.free_session_active === true;
            const freeSessionTime = document.getElementById('free_session_time');
            if (freeSessionTime) freeSessionTime.value = data.free_session_time || '';
            const profilePaused = document.getElementById('profile_paused');
            if (profilePaused) profilePaused.checked = data.profile_paused === true;

            renderReelVideoPreview(data);

            // Multiselects e Selects Nativos
            const multiSelectIds = ['temas_atuacao', 'publico_alvo', 'praticas_inclusivas', 'abordagens_tecnicas', 'genero_identidade', 'modalidade', 'disponibilidade_periodo', 'formacao_nivel'];
            multiSelectIds.forEach(id => {
                const desktopId = `${id}_multiselect`;
                const nativeId = `${id}_native`;
                const values = data[id] || [];
                
                const el = document.getElementById(id);
                if (el) {
                    if (el.tomselect) {
                        el.tomselect.setValue(values, true);
                    } else {
                        const valuesArray = Array.isArray(values) ? values : (values ? [values] : []);
                        Array.from(el.options).forEach(opt => {
                            opt.selected = valuesArray.includes(opt.value);
                        });
                    }
                }
            });
            
            // Mostra o banner explicativo de limite de temas se o profissional antigo já tiver mais de 4 temas salvos
            const temasArray = Array.isArray(data['temas_atuacao']) ? data['temas_atuacao'] : (data['temas_atuacao'] ? [data['temas_atuacao']] : []);
            const bannerTemas = document.getElementById('banner-limite-temas');
            if (bannerTemas) {
                bannerTemas.style.display = temasArray.length > 4 ? 'block' : 'none';
            }

            updateProfileInsights();
        }

        function updateProfileInsights() {
            // Lê os dados ao vivo do formulário, mesclando com o que já existe (como fotoUrl)
            let liveData = { ...originalProfileData };
            const profileContainer = document.getElementById('profile-blocks-container');
            if (profileContainer) {
                profileContainer.querySelectorAll('.profile-block').forEach(block => {
                    Object.assign(liveData, getBlockData(block));
                });
            }
            
            const checks = [
                { key: 'fotoUrl', label: 'Foto de Perfil' },
                { key: 'nome', label: 'Nome de Exibição' },
                { key: 'crp', label: 'Número do CRP' },
                { key: 'telefone', label: 'WhatsApp' },
                { key: 'cpf', label: 'Documento (CPF/CNPJ)', condition: (v, data) => isValidDocument(data.cpf || data.cnpj || data.document_number) },
                { key: 'cep', label: 'Localização (CEP)' },
                { key: 'slug', label: 'Link Personalizado' },
                { key: 'bio', label: 'Biografia', condition: (v) => v && String(v).trim().length >= 10 },
                { key: 'ano_inicio_experiencia', label: 'Ano de Início' },
                { key: 'valor', label: 'Valor da Sessão', condition: (v, data) => (data.valor_sessao_numero !== null && !isNaN(data.valor_sessao_numero)) || (data.valor_mensal_numero !== null && !isNaN(data.valor_mensal_numero)) },
                { key: 'formacao_nivel', label: 'Formação Acadêmica' },
                { key: 'social', label: 'Redes Sociais', condition: (v, data) => !!(data.instagram_url || data.linkedin_url || data.tiktok_url || data.facebook_url || data.x_url) },
                { key: 'temas_atuacao', label: 'Temas de Atuação' },
                { key: 'publico_alvo', label: 'Público-Alvo' },
                { key: 'praticas_inclusivas', label: 'Identidade e Inclusão' },
                { key: 'genero_identidade', label: 'Gênero' },
                { key: 'abordagens_tecnicas', label: 'Abordagens e Técnicas' },
                { key: 'modalidade', label: 'Modalidade de Atendimento' },
                { key: 'disponibilidade_periodo', label: 'Disponibilidade' }
            ];
            
            let filledCount = 0;
            let checklistHtml = '';

            checks.forEach(check => {
                let isFilled = false;
                const val = liveData[check.key];
                
                if (check.condition) {
                    isFilled = check.condition(val, liveData);
                } else {
                    if (Array.isArray(val)) isFilled = val.length > 0;
                    else if (typeof val === 'string') isFilled = val.trim().length > 0 && !val.includes('placehold.co');
                    else isFilled = !!val;
                }

                if (isFilled) {
                    filledCount++;
                    checklistHtml += `<li class="done">✓ ${check.label}</li>`;
                } else {
                    checklistHtml += `<li class="pending">⚠ ${check.label}</li>`;
                }
            });
            
            const score = Math.round((filledCount / checks.length) * 100);
            
            const fillEl = document.getElementById('quality-progress-fill');
            const scoreBadge = document.getElementById('quality-score-badge');
            const checklistEl = document.getElementById('quality-checklist');
            
            if (fillEl) fillEl.style.width = `${score}%`;
            if (scoreBadge) scoreBadge.textContent = `${score}%`;
            if (checklistEl) checklistEl.innerHTML = checklistHtml;
            
            const statusBadge = document.getElementById('ph-status-display');
            if (statusBadge) {
                if (score === 100) {
                    statusBadge.textContent = 'Perfil 100% Otimizado';
                    statusBadge.style.background = '#dcfce7'; statusBadge.style.color = '#166534'; statusBadge.style.borderColor = '#bbf7d0';
                } else if (score >= 70) {
                    statusBadge.textContent = 'Perfil Forte';
                    statusBadge.style.background = '#fef3c7'; statusBadge.style.color = '#b45309'; statusBadge.style.borderColor = '#fde68a';
                } else {
                    statusBadge.textContent = 'Perfil Incompleto';
                    statusBadge.style.background = '#fee2e2'; statusBadge.style.color = '#b91c1c'; statusBadge.style.borderColor = '#fecaca';
                }
            }
        }
        
        async function fetchPerformanceData() {
            const elViews = document.getElementById('perf-views');
            const elClicks = document.getElementById('perf-clicks');
            const elFavs = document.getElementById('perf-favs');
            if (!elViews && !elClicks && !elFavs) return;
            try {
                const res = await apiFetch(`${API_BASE_URL}/api/psychologists/me/stats?period=last30days`);
                if (res.ok) {
                    const stats = await res.json();
                    if (elViews) elViews.textContent = stats.profileViews || 0;
                    if (elClicks) elClicks.textContent = stats.whatsappClicks || 0;
                    if (elFavs) elFavs.textContent = stats.favoritesCount || 0;
                }
            } catch(e) { }
        }

        function getBlockData(block) {
            const data = {};
            block.querySelectorAll('input, textarea, select').forEach(input => {
                if (input.name && input.type !== 'radio' && !input.classList.contains('native-select-mobile') && !input.classList.contains('ts-control') && !input.id.endsWith('-ts-control')) {
                    if (input.tagName === 'SELECT') {
                        if (input.tomselect) {
                            data[input.name] = input.tomselect.getValue();
                        } else if (input.multiple) {
                            data[input.name] = Array.from(input.selectedOptions).map(opt => opt.value);
                        } else {
                            data[input.name] = input.value;
                        }
                    } else if (input.type === 'number' || input.id === 'valor_dinamico_input') {
                        const valStr = input.value.toString().replace(/\./g, '').replace(',', '.').trim();
                        const parsed = parseFloat(valStr);
                        data[input.name] = !isNaN(parsed) ? parsed : null;
                    } else if (input.id === 'cpf' || input.id === 'telefone') {
                        data[input.name] = input.value.replace(/\D/g, '');
                    } else if (input.type === 'checkbox') {
                        data[input.name] = input.checked;
                    } else {
                        data[input.name] = input.value;
                    }
                }
            });
            // Trata o radio de cobrança
            const tipoCobrancaRadio = block.querySelector('input[name="tipo_cobranca"]:checked');
            if (tipoCobrancaRadio) {
                data.tipo_cobranca = tipoCobrancaRadio.value;
                // Garante que o valor do outro modelo seja zerado no payload
                if (data.tipo_cobranca === 'sessao') {
                    data.valor_mensal_numero = null;
                } else {
                    data.valor_sessao_numero = null;
                }
            }

            // Trata bloco Google: se ambos estiverem vazios, zera as avaliações no payload
            if (block.dataset.blockId === 'google-reviews') {
                const url = (data.google_business_url || '').trim();
                const placeId = (data.google_place_id || '').trim();
                if (!url && !placeId) {
                    data.google_reviews_data = null;
                }
            }

            return data;
        }

        function checkForChanges(block) {
            const blockId = block.dataset.blockId;
            const currentData = getBlockData(block);
            let isDirty = false;

            for (const key in currentData) {
                let origVal = originalProfileData[key];
                let currVal = currentData[key];

                if (key === 'tipo_cobranca' && origVal === undefined) origVal = 'sessao';

                if (Array.isArray(currVal)) {
                    const sortedOriginal = [...(origVal || [])].sort();
                    const sortedCurrent = [...currVal].sort();
                    if (JSON.stringify(sortedOriginal) !== JSON.stringify(sortedCurrent)) {
                        isDirty = true; break;
                    }
                } else {
                    // Evita falsos positivos com strings numéricas
                    if ((key === 'cpf' || key === 'telefone') && String(origVal || '').replace(/\D/g, '') !== String(currVal || '').replace(/\D/g, '')) {
                         isDirty = true; break;
                    }
                    else if (key !== 'cpf' && key !== 'telefone' && String(origVal || '') !== String(currVal || '')) {
                        isDirty = true; break;
                    }
                }
            }

            if (isDirty) dirtyBlocks.add(blockId); else dirtyBlocks.delete(blockId);
            updateStickyFooter();
        }

        function updateStickyFooter() {
            if (!stickyFooter || !dirtyCountSpan) return;
            const count = dirtyBlocks.size;
            stickyFooter.classList.toggle('hidden', count === 0);
            if (count > 0) dirtyCountSpan.textContent = count;
        }

        function setBlockState(block, state, message = '') {
            const statusEl = block.querySelector('.block-status');
            if (!statusEl) return;
            statusEl.className = 'block-status';
            switch (state) {
                case 'saving': statusEl.textContent = 'Salvando...'; statusEl.classList.add('visible'); break;
                case 'success': statusEl.textContent = message || 'Salvo ✔'; statusEl.classList.add('visible', 'success'); setTimeout(() => statusEl.classList.remove('visible'), 2500); break;
                case 'error': statusEl.textContent = message || 'Erro.'; statusEl.classList.add('visible', 'error'); break;
                default: statusEl.classList.remove('visible'); break;
            }
        }

        function lockBlockControls(block) {
            if (!block || block.classList.contains('no-edit-mode')) return;
            block.querySelectorAll('input, textarea, select').forEach(el => {
                el.disabled = true;
                if (el.tomselect) el.tomselect.disable();
            });
            const btnSyncGoogle = block.querySelector('#btn-sync-google-reviews');
            if (btnSyncGoogle) btnSyncGoogle.disabled = true;
            const btnSubmitPw = block.querySelector('#btn-submit-password');
            if (btnSubmitPw) btnSubmitPw.disabled = true;
            const btnOptimize = block.querySelector('#btn-optimize-bio');
            if (btnOptimize) btnOptimize.style.display = 'none';
            const btnClearGoogle = block.querySelector('#btn-clear-google-data');
            if (btnClearGoogle) {
                btnClearGoogle.classList.add('hidden');
                btnClearGoogle.style.display = 'none';
            }
            if (quillBio && block.contains(document.getElementById('bio-editor'))) {
                quillBio.enable(false);
                const toolbar = document.querySelector('#bio-editor-container .ql-toolbar');
                if (toolbar) {
                    toolbar.style.opacity = '0.4';
                    toolbar.style.pointerEvents = 'none';
                }
            }
        }

        function enterEditMode(block) {
            if (!block || block.classList.contains('no-edit-mode')) return;
            collapseOtherBlocks(block);
            block.classList.remove('collapsed');
            setBlockAriaExpanded(block, true);
            block.classList.add('editing');
            setBlockState(block, 'default');
            block.querySelectorAll('input, textarea, select').forEach(el => {
                // Impede edição de dados sensíveis ou controlados por API
                if (el.id !== 'email' && el.id !== 'cidade' && el.id !== 'estado') {
                    // Bloqueia edição do CPF/CNPJ caso já esteja preenchido E seja um documento válido
                    if (el.id === 'cpf' && originalProfileData.cpf) {
                        const cleanSavedDoc = String(originalProfileData.cpf).replace(/\D/g, '');
                        if (isValidDocument(cleanSavedDoc)) {
                            return; // Mantém o disabled no input de documento caso seja válido
                        }
                        // Se o documento no banco for inválido, libera a edição para o psicólogo corrigir!
                    }
                    el.disabled = false;
                    if (el.tomselect) el.tomselect.enable();
                }
            });
            const btnSyncGoogle = block.querySelector('#btn-sync-google-reviews');
            if (btnSyncGoogle) btnSyncGoogle.disabled = false;
            const btnSubmitPw = block.querySelector('#btn-submit-password');
            if (btnSubmitPw) btnSubmitPw.disabled = false;

            const btnEdit = block.querySelector('.btn-edit');
            if (btnEdit) btnEdit.classList.add('hidden');
            const btnCancel = block.querySelector('.btn-cancel');
            if (btnCancel) btnCancel.classList.remove('hidden');
            const btnSave = block.querySelector('.btn-save');
            if (btnSave) btnSave.classList.remove('hidden');
            const btnOptimize = block.querySelector('#btn-optimize-bio');
            if (btnOptimize) btnOptimize.style.display = 'inline-flex';
            const btnClearGoogle = block.querySelector('#btn-clear-google-data');
            if (btnClearGoogle) {
                btnClearGoogle.classList.remove('hidden');
                btnClearGoogle.style.display = 'inline-flex';
            }
            
            if (quillBio && block.contains(document.getElementById('bio-editor'))) {
                quillBio.enable(true);
                const toolbar = document.querySelector('#bio-editor-container .ql-toolbar');
                if (toolbar) {
                    toolbar.style.opacity = '1';
                    toolbar.style.pointerEvents = 'auto';
                }
            }
        }

        function exitEditMode(block) {
            if (!block || block.classList.contains('no-edit-mode')) return;
            block.classList.remove('editing');
            block.classList.add('collapsed');
            setBlockAriaExpanded(block, false);
            lockBlockControls(block);
            const btnEdit = block.querySelector('.btn-edit');
            if (btnEdit) btnEdit.classList.remove('hidden');
            const btnCancel = block.querySelector('.btn-cancel');
            if (btnCancel) btnCancel.classList.add('hidden');
            const btnSave = block.querySelector('.btn-save');
            if (btnSave) btnSave.classList.add('hidden');
        }

        function cancelEditMode(block) {
            if (!block) return;
            if (block.dataset.blockId === 'password') {
                const pwForm = document.getElementById('password-form');
                if (pwForm) pwForm.reset();
                exitEditMode(block);
                return;
            }
            populateBlockForm(originalProfileData);
            exitEditMode(block);
            checkForChanges(block);
        }

        async function saveBlockData(block) {
            if (block.dataset.blockId === 'personal') {
                if (!validateDocumentField()) {
                    showToast('O CPF ou CNPJ informado é inválido. Por favor, confira os números.', 'error');
                    setBlockState(block, 'error', 'Documento inválido');
                    return;
                }
            }
            setBlockState(block, 'saving');
            const payload = getBlockData(block);
            if (block.dataset.blockId === 'google-reviews') {
                const url = (payload.google_business_url || '').trim();
                const placeId = (payload.google_place_id || '').trim();
                if (!url && !placeId) {
                    payload.google_reviews_data = null;
                }
            }
            try {
                const res = await apiFetch(`${API_BASE_URL}/api/psychologists/me`, { method: 'PUT', body: JSON.stringify(payload) });
                const resData = await res.json();
                
                if (!res.ok) throw new Error(resData.error || 'Falha ao salvar.');
                Object.assign(originalProfileData, payload, resData);
                psychologistData = { ...psychologistData, ...payload, ...resData };

                if (block.dataset.blockId === 'google-reviews') {
                    const url = (payload.google_business_url || '').trim();
                    const placeId = (payload.google_place_id || '').trim();
                    if (!url && !placeId) {
                        originalProfileData.google_reviews_data = null;
                        originalProfileData.google_business_url = null;
                        originalProfileData.google_place_id = null;
                        if (psychologistData) {
                            psychologistData.google_reviews_data = null;
                            psychologistData.google_business_url = null;
                            psychologistData.google_place_id = null;
                        }
                        const previewContainer = document.getElementById('google-reviews-preview-container');
                        if (previewContainer) previewContainer.style.display = 'none';
                    }
                }
                
                // --- ATUALIZA O ESTADO GLOBAL E ESCONDE O BANNER DE TRIAL IMEDIATAMENTE ---
                if (window.getPsychologistData && window.setPsychologistData) {
                    const globalData = window.getPsychologistData();
                    if (globalData) {
                        const newGlobalData = { ...globalData, ...payload, ...resData };
                        if (newGlobalData.cpf && isValidDocument(newGlobalData.cpf)) {
                            newGlobalData.showTrialBanner = false;
                            const banner = document.getElementById('trial-premium-banner');
                            if (banner) banner.style.display = 'none';
                        }
                        window.setPsychologistData(newGlobalData);
                    }
                }
                
                setBlockState(block, 'success');
                dirtyBlocks.delete(block.dataset.blockId);
                updateStickyFooter();
                setTimeout(() => exitEditMode(block), 600);
                updateProfileInsights();
            } catch (err) {
                setBlockState(block, 'error', err.message);
            }
        }

        // --- Eventos de Edição (Delegação) ---
        if (profileContainer.dataset.eventsBound !== 'true') {
            profileContainer.dataset.eventsBound = 'true';

            profileContainer.addEventListener('click', (e) => {
                const btnEdit = e.target.closest('.btn-edit');
                const btnCancel = e.target.closest('.btn-cancel');
                const btnSave = e.target.closest('.btn-save');
                
                if (btnEdit) { 
                    e.preventDefault(); 
                    const block = btnEdit.closest('.profile-block');
                    if (block && !block.classList.contains('no-edit-mode')) {
                        enterEditMode(block);
                    }
                }
                else if (btnCancel) { e.preventDefault(); cancelEditMode(btnCancel.closest('.profile-block')); }
                else if (btnSave) { e.preventDefault(); saveBlockData(btnSave.closest('.profile-block')); }
            });

            profileContainer.addEventListener('input', (e) => {
                const block = e.target.closest('.profile-block');
                if (block && block.classList.contains('editing')) {
                    const blockId = block.dataset.blockId;
                    if (blockId === 'google-reviews') {
                        const urlVal = (document.getElementById('google_business_url')?.value || '').trim();
                        const placeIdVal = (document.getElementById('google_place_id')?.value || '').trim();
                        const previewContainer = document.getElementById('google-reviews-preview-container');
                        if (previewContainer) {
                            if (!urlVal && !placeIdVal) {
                                previewContainer.style.display = 'none';
                            } else if (originalProfileData.google_reviews_data && (urlVal === originalProfileData.google_business_url || placeIdVal === originalProfileData.google_place_id)) {
                                renderGoogleReviewsPreview(originalProfileData.google_reviews_data);
                            }
                        }
                    }
                    clearTimeout(debounceTimers[blockId]);
                    debounceTimers[blockId] = setTimeout(() => { checkForChanges(block); updateProfileInsights(); }, 600);
                }
            });

            profileContainer.addEventListener('change', (e) => {
                const block = e.target.closest('.profile-block');
                if (block && block.classList.contains('editing')) {
                    const blockId = block.dataset.blockId;
                    clearTimeout(debounceTimers[blockId]);
                    debounceTimers[blockId] = setTimeout(() => { 
                        checkForChanges(block); 
                        updateProfileInsights();
                    }, 600);
                }
            });
        }

        if (saveAllButton) {
            // Clona o botão para limpar eventos mortos
            const newBtn = saveAllButton.cloneNode(true);
            saveAllButton.parentNode.replaceChild(newBtn, saveAllButton);

            newBtn.addEventListener('click', async () => {
                const btnText = newBtn.querySelector('.btn-text') || newBtn;
                const spinner = newBtn.querySelector('.spinner');
                
                newBtn.disabled = true;
                if (btnText) btnText.classList.add('hidden');
                if (spinner) spinner.classList.remove('hidden');

                const allDirtyData = {};
                dirtyBlocks.forEach(blockId => {
                    const block = profileContainer.querySelector(`[data-block-id="${blockId}"]`);
                    if (block) {
                        Object.assign(allDirtyData, getBlockData(block));
                        setBlockState(block, 'saving');
                    }
                });

                // --- PREVENÇÃO DE BUG ---
                // O backend requer que os dados de cobrança sempre sejam enviados
                if (allDirtyData.tipo_cobranca === undefined) {
                    allDirtyData.tipo_cobranca = originalProfileData.tipo_cobranca || 'sessao';
                    allDirtyData.valor_mensal_numero = originalProfileData.valor_mensal_numero || null;
                    allDirtyData.valor_sessao_numero = originalProfileData.valor_sessao_numero || null;
                }

                if (allDirtyData.cpf && allDirtyData.cpf.length <= 11) allDirtyData.razao_social = '';

                if (allDirtyData.cpf !== undefined && allDirtyData.cpf !== null) {
                    const cleanDoc = String(allDirtyData.cpf).replace(/\D/g, '');
                    if (cleanDoc.length > 0 && !isValidDocument(cleanDoc)) {
                        showToast('O CPF ou CNPJ informado é inválido. Por favor, confira os números.', 'error');
                        newBtn.disabled = false;
                        if (btnText) btnText.classList.remove('hidden');
                        if (spinner) spinner.classList.add('hidden');
                        const personalBlock = profileContainer.querySelector('[data-block-id="personal"]');
                        if (personalBlock) setBlockState(personalBlock, 'error', 'Documento inválido');
                        return;
                    }
                }

                try {
                    const res = await apiFetch(`${API_BASE_URL}/api/psychologists/me`, {
                        method: 'PUT',
                        body: JSON.stringify(allDirtyData)
                    });

                    const resData = await res.json();
                    
                    if (!res.ok) throw new Error(resData.error || 'Falha ao salvar tudo.');

                    Object.assign(originalProfileData, allDirtyData, resData);
                    psychologistData = { ...psychologistData, ...allDirtyData, ...resData };

                    if (allDirtyData.google_business_url !== undefined && !allDirtyData.google_business_url && !allDirtyData.google_place_id) {
                        originalProfileData.google_reviews_data = null;
                        if (psychologistData) psychologistData.google_reviews_data = null;
                        const previewContainer = document.getElementById('google-reviews-preview-container');
                        if (previewContainer) previewContainer.style.display = 'none';
                    }
                    
                    // --- ATUALIZA O ESTADO GLOBAL E ESCONDE O BANNER DE TRIAL IMEDIATAMENTE ---
                    if (window.getPsychologistData && window.setPsychologistData) {
                        const globalData = window.getPsychologistData();
                        if (globalData) {
                            const newGlobalData = { ...globalData, ...allDirtyData, ...resData };
                            if (newGlobalData.cpf && isValidDocument(newGlobalData.cpf)) {
                                newGlobalData.showTrialBanner = false;
                                const banner = document.getElementById('trial-premium-banner');
                                if (banner) banner.style.display = 'none';
                            }
                            window.setPsychologistData(newGlobalData);
                        }
                    }
                    
                    dirtyBlocks.forEach(blockId => {
                        const block = profileContainer.querySelector(`[data-block-id="${blockId}"]`);
                        if (block) {
                            setBlockState(block, 'success');
                            setTimeout(() => exitEditMode(block), 500);
                        }
                    });
                    
                    dirtyBlocks.clear();
                    updateStickyFooter();
                    updateProfileInsights();
                    showToast('Todas as alterações salvas!', 'success');

                } catch (err) {
                    showToast(err.message, 'error');
                    dirtyBlocks.forEach(blockId => {
                        const block = profileContainer.querySelector(`[data-block-id="${blockId}"]`);
                        if (block) setBlockState(block, 'error');
                    });
                } finally {
                    newBtn.disabled = false;
                    if (btnText) btnText.classList.remove('hidden');
                    if (spinner) spinner.classList.add('hidden');
                }
            });
        }

        // --- Inicialização ---
        setupMasks();
        setupCepSearch();

        // --- QUILL BIO EDITOR ---
        // Inicializa (ou re-inicializa) o Quill sempre que o HTML do perfil é injetado pelo SPA.
        // Verificamos se o elemento #bio-editor é o mesmo DOM node de antes; caso contrário, recriamos.
        const bioEditorEl = document.getElementById('bio-editor');
        if (bioEditorEl && typeof Quill !== 'undefined') {
            const isNewNode = !quillBio || quillBio.container !== bioEditorEl;
            if (isNewNode) {
                const containerParent = bioEditorEl.parentElement;
                if (containerParent) {
                    containerParent.querySelectorAll('.ql-toolbar').forEach((tb) => tb.remove());
                }
                quillBio = new Quill('#bio-editor', {
                    theme: 'snow',
                    placeholder: 'Escreva um texto acolhedor contando sua experiência, abordagem e como você pode ajudar o paciente...',
                    modules: {
                        toolbar: [
                            ['bold', 'italic', 'underline'],
                            [{ 'list': 'ordered'}, { 'list': 'bullet' }],
                            ['clean']
                        ]
                    }
                });

                // Sincroniza Quill → textarea hidden
                const bioTextarea = document.getElementById('bio');
                quillBio.on('text-change', function() {
                    syncQuillBlankState();
                    const html = quillBio.root.innerHTML;
                    if (bioTextarea) {
                        bioTextarea.value = html === '<p><br></p>' ? '' : html;
                        bioTextarea.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                });

                // Inicializa desabilitado (modo de visualização padrão)
                quillBio.enable(false);
                const toolbar = document.querySelector('#bio-editor-container .ql-toolbar');
                if (toolbar) {
                    toolbar.style.opacity = '0.4';
                    toolbar.style.pointerEvents = 'none';
                }
            }

            // Popula o conteúdo da bio assim que o Quill estiver pronto
            if (psychologistData) {
                setQuillBioContent(psychologistData.bio || '');
                const bioTextarea = document.getElementById('bio');
                if (bioTextarea) bioTextarea.value = psychologistData.bio || '';
            }
        }

        
        if (typeof TomSelect !== 'undefined') {
            const isMobile = document.body.classList.contains('is-mobile');
            document.querySelectorAll('select.ts-select').forEach(el => {
                if (isMobile && !el.multiple) {
                    return; // Mantemos nativo apenas para single selects (que funcionam bem no mobile)
                }
                if (!el.tomselect) {
                    try {
                        const tsConfig = {
                            create: false,
                            maxItems: el.hasAttribute('data-max-items') ? parseInt(el.getAttribute('data-max-items'), 10) : (el.multiple ? null : 1),
                            maxOptions: null,
                            controlInput: '<input type="text" autocomplete="off" size="1" tabindex="-1" inputmode="none" readonly>',
                            onInitialize: function() {
                                if (this.control_input) {
                                    this.control_input.readOnly = true;
                                    this.control_input.setAttribute('inputmode', 'none');
                                }
                            }
                        };
                        if (el.multiple) {
                            tsConfig.plugins = ['remove_button'];
                        }
                        const ph = el.getAttribute('data-placeholder');
                        tsConfig.placeholder = ph ? ph : 'Selecione...';
                        
                        new TomSelect(el, tsConfig);
                        if (el.disabled) el.tomselect.disable();
                    } catch (error) {
                        console.error('Erro ao inicializar TomSelect em', el.id, error);
                    }
                }
            });
        } else {
            console.warn("TomSelect não está carregado no escopo global.");
        }


        profileContainer.querySelectorAll('.profile-block').forEach(block => {
            if (!block.classList.contains('editing') && !block.classList.contains('no-edit-mode')) {
                lockBlockControls(block);
            }
        });

        if (profileContainer.dataset.accordionBound !== 'true') {
            profileContainer.dataset.accordionBound = 'true';
            profileContainer.querySelectorAll('.profile-block').forEach(block => {
                const isCollapsible = block.classList.contains('collapsible-block');
                const isEditing = block.classList.contains('editing');
                if (!isEditing) {
                    block.classList.add('collapsed');
                    setBlockAriaExpanded(block, false);
                } else {
                    setBlockAriaExpanded(block, true);
                }

                const header = block.querySelector('.block-header');
                if (header) {
                    header.onclick = function(e) {
                        if (isCollapsible) {
                            if (e.target.closest('.block-actions') || e.target.closest('button') || e.target.closest('a')) return;
                            if (block.classList.contains('editing')) return;
                            const willOpen = block.classList.contains('collapsed');
                            if (willOpen) collapseOtherBlocks(block);
                            block.classList.toggle('collapsed');
                            setBlockAriaExpanded(block, willOpen);
                            return;
                        }
                        if (!isMobileViewport()) return;
                        if (e.target.closest('.block-actions')) return;
                        if (block.classList.contains('editing')) return;
                        const willOpen = block.classList.contains('collapsed');
                        if (willOpen) collapseOtherBlocks(block);
                        block.classList.toggle('collapsed');
                        setBlockAriaExpanded(block, willOpen);
                    };
                }
            });
        }

        if (psychologistData) {
            populateBlockForm(psychologistData);
            
            const googleLinkContainer = document.getElementById('google-link-container');
            const googleLinkedMessage = document.getElementById('google-linked-message');
            if (googleLinkContainer && googleLinkedMessage && psychologistData.googleId) {
                googleLinkContainer.style.display = 'none';
                googleLinkedMessage.style.display = 'flex';
            }
            
            // Aviso de senha para quem usa Google
            const passwordForm = document.getElementById('password-form');
            if (passwordForm && psychologistData.googleId && !document.getElementById('aviso-senha-google')) {
                const p = document.createElement('p');
                p.id = 'aviso-senha-google';
                p.style.cssText = "font-size: 0.85rem; color: #b45309; background: #fffbeb; padding: 10px; border-radius: 8px; margin-bottom: 15px;";
                p.innerHTML = `💡 <strong>Aviso:</strong> Como você vinculou o Google, pode não saber sua "Senha Atual" (ela foi gerada aleatoriamente na criação). Caso queira cadastrar uma senha manual, saia da conta e use a opção <strong>"Esqueci minha senha"</strong> na página de login.`;
                passwordForm.prepend(p);
            }
        }

        // Formulário de Alteração de Senha
        const passwordForm = document.getElementById('password-form');
        if (passwordForm) {
            passwordForm.onsubmit = async function(e) {
                e.preventDefault();
                const pwBlock = document.querySelector('.profile-block[data-block-id="password"]');
                if (!pwBlock || !pwBlock.classList.contains('editing')) return;

                const senhaAtual = (document.getElementById('senha_atual').value || '').trim();
                const novaSenha = (document.getElementById('nova_senha').value || '').trim();
                const submitBtn = document.getElementById('btn-submit-password') || passwordForm.querySelector('button[type="submit"]');

                if (!senhaAtual || !novaSenha) {
                    showToast('Preencha a senha atual e a nova senha.', 'error');
                    return;
                }

                if (submitBtn) {
                    submitBtn.disabled = true;
                    submitBtn.textContent = 'Alterando...';
                }

                try {
                    const res = await apiFetch(`${API_BASE_URL}/api/psychologists/me/password`, {
                        method: 'PUT',
                        body: JSON.stringify({ senha_atual: senhaAtual, nova_senha: novaSenha })
                    });
                    const resData = await res.json();
                    if (!res.ok) throw new Error(resData.error || 'Falha ao alterar senha.');

                    showToast('Senha alterada com sucesso!', 'success');
                    passwordForm.reset();
                    exitEditMode(pwBlock);
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    if (submitBtn) {
                        submitBtn.textContent = 'Alterar Senha';
                        submitBtn.disabled = !(pwBlock && pwBlock.classList.contains('editing'));
                    }
                }
            };
        }
        
        // Evento Copiar Link
        const btnCopyLink = document.getElementById('btn-copy-profile-link');
        if (btnCopyLink) {
            btnCopyLink.addEventListener('click', () => {
                if (originalProfileData && originalProfileData.slug) {
                    // UX FIX: Impede a cópia do link se o perfil não estiver ativo e válido
                    const hoje = new Date();
                    const validade = originalProfileData.planExpiresAt ? new Date(originalProfileData.planExpiresAt) : null;
                    const isVip = originalProfileData.is_exempt === true;
                    const isComunidadePlan = !isVip && String(originalProfileData.plano || '').trim() === 'Comunidade';
                    const isAtivoEValido = originalProfileData.status === 'active' && !isComunidadePlan && (isVip || (validade && validade > hoje));
                    
                    if (originalProfileData.status === 'pending' || !isAtivoEValido || originalProfileData.profile_paused) {
                        const msg = originalProfileData.status === 'pending' 
                            ? 'Sua URL não está ativa porque o perfil está incompleto (falta CPF).'
                            : isComunidadePlan
                                ? 'Seu perfil está no Plano Comunidade (Grátis): oculto das buscas e sem receber cliques de pacientes. Ative o Plano Essencial para liberar sua URL pública.'
                                : 'Sua URL está inativa. Reative seu perfil primeiro.';
                        window.showToast ? window.showToast(msg, 'error') : alert(msg);
                        return;
                    }

                    const url = `${window.location.origin}/${originalProfileData.slug}`;
                    navigator.clipboard.writeText(url).then(() => showToast('Link copiado para a área de transferência!', 'success'));
                }
            });
        }
        
        function renderGoogleReviewsPreview(reviewsData) {
            const previewContainer = document.getElementById('google-reviews-preview-container');
            if (!previewContainer) return;

            let dataObj = reviewsData;
            if (typeof dataObj === 'string') {
                try { dataObj = JSON.parse(dataObj); } catch(e) { dataObj = null; }
            }

            if (!dataObj || !dataObj.success) {
                previewContainer.style.display = 'none';
                return;
            }

            previewContainer.style.display = 'block';

            const ratingEl = document.getElementById('preview-google-rating');
            if (ratingEl) ratingEl.textContent = dataObj.rating ? Number(dataObj.rating).toFixed(1) : '5.0';

            const starsEl = document.getElementById('preview-google-stars');
            if (starsEl) {
                const r = Math.round(Number(dataObj.rating) || 5);
                let stars = '';
                for (let i = 1; i <= 5; i++) {
                    stars += i <= r ? '★' : '☆';
                }
                starsEl.textContent = stars;
            }

            const countEl = document.getElementById('preview-google-count');
            if (countEl) {
                const total = dataObj.user_ratings_total !== undefined ? dataObj.user_ratings_total : (dataObj.reviews ? dataObj.reviews.length : 0);
                countEl.textContent = total > 0 ? `(${total} avaliaç${total === 1 ? 'ão' : 'ões'})` : '(0 avaliações)';
            }

            const syncedAtEl = document.getElementById('preview-google-synced-at');
            if (syncedAtEl) {
                if (dataObj.synced_at) {
                    const d = new Date(dataObj.synced_at);
                    syncedAtEl.textContent = `Sincronizado em ${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
                } else {
                    syncedAtEl.textContent = 'Sincronizado recentemente';
                }
            }

            const badgeEl = document.getElementById('preview-google-mode-badge');
            if (badgeEl) {
                const reviewsCount = dataObj.reviews ? dataObj.reviews.length : 0;
                if (reviewsCount > 0) {
                    badgeEl.textContent = 'Google Maps Conectado ✔';
                    badgeEl.style.background = '#dcfce7';
                    badgeEl.style.color = '#166534';
                } else {
                    badgeEl.textContent = 'Google Conectado (Sem avaliações)';
                    badgeEl.style.background = '#f1f5f9';
                    badgeEl.style.color = '#475569';
                }
            }

            const listEl = document.getElementById('preview-google-reviews-list');
            if (listEl) {
                listEl.innerHTML = '';
                const reviews = dataObj.reviews || [];
                if (reviews.length === 0) {
                    listEl.innerHTML = '<div style="grid-column: 1 / -1; padding: 14px 16px; background: #fff; border: 1.5px dashed #cbd5e1; border-radius: 12px; color: #475569; font-size: 0.88rem; line-height: 1.5;">' +
                        '✅ <strong>Perfil do Google Meu Negócio vinculado com sucesso!</strong><br>' +
                        '<span style="color: #64748b; font-size: 0.83rem;">No momento este local não possui avaliações públicas registradas no Google Maps. Quando seus pacientes deixarem avaliações no seu perfil do Google, clique em <em>Sincronizar Avaliações Agora</em> para exibi-las em seu perfil público na Yelo.</span>' +
                        '</div>';
                } else {
                    reviews.slice(0, 4).forEach(rev => {
                        const card = document.createElement('div');
                        card.style.cssText = 'background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; padding: 14px; box-shadow: 0 1px 4px rgba(0,0,0,0.03); display: flex; flex-direction: column; gap: 8px;';
                        
                        let starStr = '';
                        for (let i = 1; i <= 5; i++) {
                            starStr += `<span style="color: ${i <= (rev.rating || 5) ? '#f59e0b' : '#cbd5e1'}; font-size: 0.85rem;">★</span>`;
                        }

                        const avatarHtml = rev.profile_photo_url
                            ? `<img src="${rev.profile_photo_url}" alt="${rev.author_name || 'Paciente'}" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover;" referrerpolicy="no-referrer">`
                            : `<div style="width: 32px; height: 32px; border-radius: 50%; background: #e2e8f0; color: #475569; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 0.8rem;">${(rev.author_name || 'P')[0].toUpperCase()}</div>`;

                        card.innerHTML = `
                            <div style="display: flex; justify-content: space-between; align-items: center;">
                                <div style="display: flex; align-items: center; gap: 8px;">
                                    ${avatarHtml}
                                    <div>
                                        <div style="font-weight: 600; color: #1e293b; font-size: 0.88rem;">${rev.author_name || 'Paciente Verificado'}</div>
                                        <div style="font-size: 0.75rem; color: #94a3b8;">${rev.relative_time_description || 'recentemente'}</div>
                                    </div>
                                </div>
                                <div>${starStr}</div>
                            </div>
                            <p style="margin: 0; color: #475569; font-size: 0.85rem; line-height: 1.4; font-style: italic;">"${rev.text || 'Atendimento excelente!'}"</p>
                        `;
                        listEl.appendChild(card);
                    });
                }
            }
        }

        function setupGoogleReviewsSync() {
            const btnSync = document.getElementById('btn-sync-google-reviews');
            if (btnSync && btnSync.dataset.syncBound !== 'true') {
                btnSync.dataset.syncBound = 'true';
                btnSync.addEventListener('click', async (e) => {
                e.preventDefault();
                const googleBlock = btnSync.closest('.profile-block');
                if (!googleBlock || !googleBlock.classList.contains('editing')) return;

                const urlInput = document.getElementById('google_business_url');
                const placeIdInput = document.getElementById('google_place_id');
                const badge = document.getElementById('google-sync-status-badge');
                const spinner = document.getElementById('google-sync-spinner');
                const icon = document.getElementById('google-sync-icon');
                const btnText = document.getElementById('google-sync-btn-text');

                let googleUrl = urlInput ? urlInput.value.trim() : '';
                let placeId = placeIdInput ? placeIdInput.value.trim() : '';

                // UX Inteligente: se o usuário colou uma URL no campo de Place ID por engano
                if (placeId && (/^https?:\/\//i.test(placeId) || placeId.includes('g.page') || placeId.includes('google.com') || placeId.includes('goo.gl'))) {
                    if (!googleUrl || !googleUrl.includes('g.page')) {
                        googleUrl = placeId;
                        if (urlInput) urlInput.value = googleUrl;
                    }
                    placeId = '';
                    if (placeIdInput) placeIdInput.value = '';
                }

                if (!googleUrl && !placeId) {
                    showToast('Por favor, informe o link do Google Maps ou o Place ID.', 'error');
                    if (urlInput) urlInput.focus();
                    return;
                }

                btnSync.disabled = true;
                if (spinner) spinner.classList.remove('hidden');
                if (icon) icon.classList.add('hidden');
                if (btnText) btnText.textContent = 'Sincronizando com Google...';
                if (badge) badge.style.display = 'none';

                try {
                    const res = await apiFetch(`${API_BASE_URL}/api/psychologists/me/sync-google-reviews`, {
                        method: 'POST',
                        body: JSON.stringify({
                            google_business_url: googleUrl,
                            google_place_id: placeId
                        })
                    });

                    const resData = await res.json();
                    if (!res.ok) {
                        throw new Error(resData.error || 'Não foi possível sincronizar com o Google.');
                    }

                    const resultData = resData.google_reviews_data;
                    originalProfileData.google_reviews_data = resultData;
                    psychologistData.google_reviews_data = resultData;

                    if (resultData.place_url && urlInput) {
                        urlInput.value = resultData.place_url;
                        originalProfileData.google_business_url = resultData.place_url;
                    }
                    if (resultData.place_id && placeIdInput) {
                        placeIdInput.value = resultData.place_id;
                        originalProfileData.google_place_id = resultData.place_id;
                    }

                    renderGoogleReviewsPreview(resultData);

                    if (badge) {
                        badge.style.display = 'inline-block';
                        badge.style.background = '#dcfce7';
                        badge.style.color = '#166534';
                        badge.textContent = 'Sincronizado ✔';
                        setTimeout(() => { badge.style.display = 'none'; }, 4000);
                    }

                    showToast(resData.message || 'Avaliações do Google sincronizadas com sucesso!', 'success');
                } catch (err) {
                    showToast(err.message, 'error');
                    if (badge) {
                        badge.style.display = 'inline-block';
                        badge.style.background = '#fee2e2';
                        badge.style.color = '#991b1b';
                        badge.textContent = 'Erro ao sincronizar';
                    }
                } finally {
                    btnSync.disabled = !(googleBlock && googleBlock.classList.contains('editing'));
                    if (spinner) spinner.classList.add('hidden');
                    if (icon) icon.classList.remove('hidden');
                    if (btnText) btnText.textContent = 'Sincronizar Avaliações Agora';
                }
            });
            }

            // Botão para limpar e desconectar avaliações do Google
            const btnClear = document.getElementById('btn-clear-google-data');
            if (btnClear && btnClear.dataset.clearBound !== 'true') {
                btnClear.dataset.clearBound = 'true';
                btnClear.addEventListener('click', async (e) => {
                    e.preventDefault();
                    const urlInput = document.getElementById('google_business_url');
                    const placeIdInput = document.getElementById('google_place_id');
                    if (urlInput) urlInput.value = '';
                    if (placeIdInput) placeIdInput.value = '';
                    const previewContainer = document.getElementById('google-reviews-preview-container');
                    if (previewContainer) previewContainer.style.display = 'none';

                    // Se já havia dados salvos no banco, executa a desconexão no backend imediatamente
                    if (originalProfileData.google_business_url || originalProfileData.google_place_id || originalProfileData.google_reviews_data) {
                        try {
                            await apiFetch(`${API_BASE_URL}/api/psychologists/me/sync-google-reviews`, {
                                method: 'POST',
                                body: JSON.stringify({ google_business_url: '', google_place_id: '' })
                            });
                            originalProfileData.google_business_url = null;
                            originalProfileData.google_place_id = null;
                            originalProfileData.google_reviews_data = null;
                            if (psychologistData) {
                                psychologistData.google_business_url = null;
                                psychologistData.google_place_id = null;
                                psychologistData.google_reviews_data = null;
                            }
                            showToast('Google Meu Negócio desconectado com sucesso!', 'success');
                        } catch (err) {
                            showToast('Erro ao desconectar Google: ' + err.message, 'error');
                        }
                    } else {
                        showToast('Campos do Google limpos.', 'info');
                    }

                    const block = btnClear.closest('.profile-block');
                    if (block) {
                        checkForChanges(block);
                        updateProfileInsights();
                    }
                });
            }
        }


        // Inicializa a sincronização do Google
        setupGoogleReviewsSync();

        // Inicializa o uploader do Vídeo de Apresentação (Reels)
        setupReelVideoUpload();

        // Toggle de colapso do card "Preenchimento do Perfil"
        const qualityCard = document.getElementById('quality-card');
        const qualityToggle = document.getElementById('quality-collapse-toggle');
        if (qualityCard && qualityToggle && qualityToggle.dataset.bound !== 'true') {
            qualityToggle.dataset.bound = 'true';
            qualityToggle.addEventListener('click', () => {
                const isCollapsed = qualityCard.classList.toggle('is-collapsed');
                qualityToggle.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
            });
        }

        // Dispara a busca dos dados do Card de Desempenho
        fetchPerformanceData();
    }

    function formatReelDurationLabel(seconds) {
        const s = Math.max(0, Math.round(Number(seconds) || 0));
        if (!s) return '';
        const mins = Math.floor(s / 60);
        const rem = s % 60;
        return `${mins}:${String(rem).padStart(2, '0')}`;
    }

    function renderReelVideoPreview(data) {
        const frame = document.getElementById('reel-preview-frame');
        const emptyBox = document.getElementById('reel-preview-empty');
        const videoEl = document.getElementById('reel-profile-video-preview');
        const btnDelete = document.getElementById('btn-delete-reel-video');
        const btnUploadLabel = document.getElementById('btn-upload-reel-label');
        const metaInfo = document.getElementById('reel-video-meta-info');
        const btnSaveTitle = document.getElementById('btn-save-reel-title');

        const url = data?.video_url;
        if (url) {
            if (frame) frame.classList.add('has-video');
            if (emptyBox) emptyBox.style.display = 'none';
            if (videoEl) {
                videoEl.style.display = 'block';
                if (videoEl.src !== url) videoEl.src = url;
                if (data.video_poster_url) videoEl.poster = data.video_poster_url;
            }
            if (btnDelete) btnDelete.classList.remove('hidden');
            if (btnUploadLabel) btnUploadLabel.textContent = 'Substituir vídeo';
            const durText = formatReelDurationLabel(data.video_duration);
            if (metaInfo) metaInfo.textContent = durText ? `Publicado no perfil (${durText})` : 'Publicado no seu perfil público';
        } else {
            if (frame) frame.classList.remove('has-video');
            if (emptyBox) emptyBox.style.display = 'flex';
            if (videoEl) {
                videoEl.pause();
                videoEl.removeAttribute('src');
                videoEl.removeAttribute('poster');
                videoEl.style.display = 'none';
            }
            if (btnDelete) btnDelete.classList.add('hidden');
            if (btnUploadLabel) btnUploadLabel.textContent = 'Enviar vídeo de apresentação';
            if (metaInfo) metaInfo.textContent = 'MP4, MOV ou WebM • Otimização automática • Máx. 90s';
        }
        if (btnSaveTitle) btnSaveTitle.classList.add('hidden');
    }

    function readLocalVideoMetadata(file) {
        return new Promise((resolve) => {
            try {
                const tempUrl = URL.createObjectURL(file);
                const probe = document.createElement('video');
                probe.preload = 'metadata';
                probe.onloadedmetadata = () => {
                    const duration = Number.isFinite(probe.duration) ? probe.duration : null;
                    const width = Number(probe.videoWidth) || 0;
                    const height = Number(probe.videoHeight) || 0;
                    URL.revokeObjectURL(tempUrl);
                    resolve({ duration, width, height });
                };
                probe.onerror = () => {
                    URL.revokeObjectURL(tempUrl);
                    resolve({ duration: null, width: 0, height: 0 });
                };
                probe.src = tempUrl;
            } catch (_) {
                resolve({ duration: null, width: 0, height: 0 });
            }
        });
    }

    function formatBytesMB(bytes) {
        return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
    }

    async function compressVideoInBrowser(file, meta, onProgress) {
        if (typeof window.VideoEncoder === 'undefined') {
            throw new Error('UNSUPPORTED_WEBCODECS');
        }
        const mb = await import('https://cdn.jsdelivr.net/npm/mediabunny@1/+esm');
        const { Input, Output, Conversion, ALL_FORMATS, BlobSource, Mp4OutputFormat, BufferTarget, canEncode } = mb;

        const avcOk = await canEncode('avc');
        if (!avcOk) throw new Error('UNSUPPORTED_AVC');

        const isVertical = !meta.width || !meta.height || meta.height >= meta.width;
        const durationSec = Math.max(10, Number(meta.duration) || 60);
        // Mira em qualidade ótima (~2,4 Mbps em 720p) garantindo arquivo bem abaixo do limite de 60 MB
        const targetVideoBitrate = Math.min(2_400_000, Math.max(850_000, Math.floor((45 * 1024 * 1024 * 8) / durationSec) - 128_000));

        const videoConfig = {
            codec: 'avc',
            bitrate: targetVideoBitrate,
            forceTranscode: true
        };
        if (isVertical) {
            videoConfig.width = meta.width ? Math.min(meta.width, 720) : 720;
        } else {
            videoConfig.height = meta.height ? Math.min(meta.height, 720) : 720;
        }

        const aacOk = await canEncode('aac').catch(() => false);
        const opusOk = !aacOk ? await canEncode('opus').catch(() => false) : false;

        const attemptConvert = async (audioCfg) => {
            const input = new Input({
                source: new BlobSource(file),
                formats: ALL_FORMATS
            });
            const output = new Output({
                format: new Mp4OutputFormat(),
                target: new BufferTarget()
            });
            const opts = { input, output, video: videoConfig };
            if (audioCfg) opts.audio = audioCfg;

            const conversion = await Conversion.init(opts);
            if (!conversion.isValid) {
                throw new Error('INVALID_CONVERSION');
            }
            conversion.onProgress = (progress) => {
                if (typeof onProgress === 'function') onProgress(Math.max(0, Math.min(1, Number(progress) || 0)));
            };
            await conversion.execute();
            return new Blob([output.target.buffer], { type: 'video/mp4' });
        };

        try {
            const audioCfg = aacOk
                ? { codec: 'aac', bitrate: 128_000 }
                : (opusOk ? { codec: 'opus', bitrate: 96_000 } : null);
            return await attemptConvert(audioCfg);
        } catch (err) {
            // Fallback mantendo trilha de áudio original se encoder de áudio do aparelho falhar
            return await attemptConvert(null);
        }
    }

    function uploadBlobDirectToCloudinary(fileOrBlob, filename, signatureData, onProgress) {
        return new Promise((resolve, reject) => {
            const formData = new FormData();
            formData.append('file', fileOrBlob, filename);
            formData.append('api_key', signatureData.apiKey);
            formData.append('timestamp', String(signatureData.timestamp));
            formData.append('signature', signatureData.signature);
            formData.append('folder', signatureData.folder);
            formData.append('public_id', signatureData.publicId);
            formData.append('overwrite', String(signatureData.overwrite || 'true'));
            formData.append('invalidate', String(signatureData.invalidate || 'true'));

            const xhr = new XMLHttpRequest();
            xhr.open('POST', `https://api.cloudinary.com/v1_1/${encodeURIComponent(signatureData.cloudName)}/video/upload`, true);
            xhr.withCredentials = false;

            xhr.upload.onprogress = (ev) => {
                if (ev.lengthComputable && ev.total > 0 && typeof onProgress === 'function') {
                    onProgress(ev.loaded / ev.total);
                }
            };
            xhr.onload = () => {
                let data = {};
                try { data = JSON.parse(xhr.responseText || '{}'); } catch (_) {}
                if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
                    resolve(data);
                } else {
                    reject(new Error(data?.error?.message || 'Falha no envio para o servidor de mídia.'));
                }
            };
            xhr.onerror = () => reject(new Error('Falha de rede durante o envio do vídeo.'));
            xhr.send(formData);
        });
    }

    function setupReelVideoUpload() {
        const btnTrigger = document.getElementById('btn-upload-reel-video');
        const btnDelete = document.getElementById('btn-delete-reel-video');
        const fileInput = document.getElementById('reel-video-file-input');
        const progressWrap = document.getElementById('reel-upload-progress-wrap');
        const progressText = document.getElementById('reel-upload-progress-text');
        const progressPct = document.getElementById('reel-upload-progress-pct');
        const progressFill = document.getElementById('reel-upload-progress-fill');

        if (!btnTrigger || !fileInput || btnTrigger.dataset.reelBound === 'true') return;
        btnTrigger.dataset.reelBound = 'true';

        btnTrigger.addEventListener('click', () => {
            fileInput.value = '';
            fileInput.click();
        });

        fileInput.addEventListener('change', async () => {
            const rawFile = fileInput.files && fileInput.files[0];
            if (!rawFile) return;

            const setProgress = (pct, label) => {
                const clamped = Math.max(0, Math.min(100, Math.round(pct)));
                if (progressWrap) progressWrap.style.display = 'block';
                if (progressFill) progressFill.style.width = `${clamped}%`;
                if (progressPct) progressPct.textContent = `${clamped}%`;
                if (progressText && label) progressText.textContent = label;
            };

            const meta = await readLocalVideoMetadata(rawFile);
            if (meta.duration && meta.duration > 95) {
                showToast('O vídeo deve ter no máximo 90 segundos para manter carregamento rápido no celular.', 'error');
                return;
            }

            btnTrigger.disabled = true;
            if (btnDelete) btnDelete.disabled = true;

            try {
                let fileToUpload = rawFile;
                let uploadName = rawFile.name || 'apresentacao.mp4';
                const shouldCompress = rawFile.size > 25 * 1024 * 1024 || Math.max(meta.width, meta.height) > 1280;

                if (shouldCompress) {
                    setProgress(2, `Otimizando vídeo (${formatBytesMB(rawFile.size)}) no aparelho...`);
                    try {
                        const compressed = await compressVideoInBrowser(rawFile, meta, (p) => {
                            setProgress(2 + p * 46, `Comprimindo em 720p HD (${formatBytesMB(rawFile.size)})...`);
                        });
                        if (compressed && compressed.size > 0 && compressed.size < rawFile.size) {
                            fileToUpload = compressed;
                            uploadName = 'apresentacao-720p.mp4';
                        }
                    } catch (compErr) {
                        console.warn('Compressão local indisponível/ignorada:', compErr?.message);
                    }
                }

                if (fileToUpload.size > 98 * 1024 * 1024) {
                    throw new Error(`Mesmo após a tentativa de otimização o vídeo ficou com ${formatBytesMB(fileToUpload.size)} (limite: 98 MB). Tente gravar em 1080p ou reduzir a duração.`);
                }

                const sizeLabel = fileToUpload !== rawFile
                    ? `Otimizado (${formatBytesMB(rawFile.size)} → ${formatBytesMB(fileToUpload.size)}) • Enviando...`
                    : `Enviando vídeo (${formatBytesMB(fileToUpload.size)})...`;
                setProgress(shouldCompress ? 50 : 5, sizeLabel);

                // 1. Solicita assinatura segura de upload direto
                const sigRes = await apiFetch(`${API_BASE_URL}/api/psychologists/me/video-signature`);
                const sigData = await sigRes.json();
                if (!sigRes.ok) throw new Error(sigData.error || 'Erro ao preparar upload.');

                // 2. Upload direto para Cloudinary
                const cldRes = await uploadBlobDirectToCloudinary(fileToUpload, uploadName, sigData, (p) => {
                    const base = shouldCompress ? 50 : 5;
                    const span = shouldCompress ? 45 : 90;
                    setProgress(base + p * span, sizeLabel);
                });

                // 3. Confirma metadados no backend
                setProgress(97, 'Finalizando publicação...');
                const titleVal = (document.getElementById('video_title')?.value || '').trim();
                const saveRes = await apiFetch(`${API_BASE_URL}/api/psychologists/me/video`, {
                    method: 'PUT',
                    body: JSON.stringify({
                        public_id: cldRes.public_id,
                        video_url: cldRes.secure_url,
                        duration: cldRes.duration || (meta.duration ? Math.round(meta.duration) : null),
                        video_title: titleVal
                    })
                });
                const resData = await saveRes.json();
                if (!saveRes.ok) throw new Error(resData.error || 'Não foi possível salvar os dados do vídeo.');

                setProgress(100, 'Vídeo publicado!');
                Object.assign(originalProfileData, {
                    video_url: resData.video_url,
                    video_poster_url: resData.video_poster_url,
                    video_duration: resData.video_duration,
                    video_title: resData.video_title ?? originalProfileData.video_title
                });
                if (psychologistData) Object.assign(psychologistData, originalProfileData);
                if (window.getPsychologistData && window.setPsychologistData) {
                    const globalData = window.getPsychologistData();
                    if (globalData) window.setPsychologistData({ ...globalData, ...originalProfileData });
                }
                renderReelVideoPreview(originalProfileData);
                showToast('Vídeo otimizado e publicado com sucesso!', 'success');
                setTimeout(() => { if (progressWrap) progressWrap.style.display = 'none'; }, 2000);
            } catch (err) {
                if (progressWrap) progressWrap.style.display = 'none';
                showToast(err.message || 'Não foi possível enviar o vídeo.', 'error');
            } finally {
                btnTrigger.disabled = false;
                if (btnDelete) btnDelete.disabled = false;
            }
        });

        if (btnDelete && btnDelete.dataset.reelDeleteBound !== 'true') {
            btnDelete.dataset.reelDeleteBound = 'true';
            btnDelete.addEventListener('click', async () => {
                if (!confirm('Deseja remover o vídeo de apresentação do seu perfil público?')) return;
                btnDelete.disabled = true;
                try {
                    const res = await apiFetch(`${API_BASE_URL}/api/psychologists/me/video`, { method: 'DELETE' });
                    const resData = await res.json();
                    if (!res.ok) throw new Error(resData.error || 'Erro ao remover vídeo.');

                    Object.assign(originalProfileData, {
                        video_url: null,
                        video_poster_url: null,
                        video_duration: null,
                        video_title: null
                    });
                    const titleInput = document.getElementById('video_title');
                    if (titleInput) titleInput.value = '';
                    if (psychologistData) Object.assign(psychologistData, originalProfileData);
                    if (window.getPsychologistData && window.setPsychologistData) {
                        const globalData = window.getPsychologistData();
                        if (globalData) window.setPsychologistData({ ...globalData, ...originalProfileData });
                    }
                    renderReelVideoPreview(originalProfileData);
                    showToast('Vídeo removido do perfil.', 'success');
                } catch (err) {
                    showToast(err.message || 'Erro ao remover vídeo.', 'error');
                } finally {
                    btnDelete.disabled = false;
                }
            });
        }

        const titleInput = document.getElementById('video_title');
        const btnSaveTitle = document.getElementById('btn-save-reel-title');
        if (titleInput && btnSaveTitle && titleInput.dataset.reelTitleBound !== 'true') {
            titleInput.dataset.reelTitleBound = 'true';
            const syncTitleBtn = () => {
                const current = (titleInput.value || '').trim();
                const saved = String(originalProfileData?.video_title || '').trim();
                btnSaveTitle.classList.toggle('hidden', current === saved);
            };
            titleInput.addEventListener('input', syncTitleBtn);
            btnSaveTitle.addEventListener('click', async () => {
                const titleVal = (titleInput.value || '').trim();
                btnSaveTitle.disabled = true;
                btnSaveTitle.textContent = 'Salvando...';
                try {
                    const res = await apiFetch(`${API_BASE_URL}/api/psychologists/me`, {
                        method: 'PUT',
                        body: JSON.stringify({ video_title: titleVal })
                    });
                    const resData = await res.json();
                    if (!res.ok) throw new Error(resData.error || 'Erro ao salvar título.');
                    const nextTitle = resData.video_title ?? titleVal;
                    originalProfileData.video_title = nextTitle;
                    if (psychologistData) psychologistData.video_title = nextTitle;
                    if (window.getPsychologistData && window.setPsychologistData) {
                        const globalData = window.getPsychologistData();
                        if (globalData) window.setPsychologistData({ ...globalData, video_title: nextTitle });
                    }
                    syncTitleBtn();
                    showToast('Título do vídeo salvo!', 'success');
                } catch (err) {
                    showToast(err.message || 'Erro ao salvar título.', 'error');
                } finally {
                    btnSaveTitle.disabled = false;
                    btnSaveTitle.textContent = 'Salvar título';
                }
            });
        }
    }

    // --- LÓGICA DO BOTÃO DE OTIMIZAR BIO (Separada para clareza) ---
    function setupOptimizeBioButton() {
        const btnOptimizeBio = document.getElementById('btn-optimize-bio');
        if (!btnOptimizeBio) return;

        btnOptimizeBio.addEventListener('click', async () => {
            const bioTextarea = document.getElementById('bio');
            const currentBio = bioTextarea.value;

            if (currentBio.trim().length < 15) {
                showToast('Escreva pelo menos um rascunho para a IA otimizar.', 'error');
                return;
            }

            const btnText = btnOptimizeBio.querySelector('.btn-text');
            const spinner = btnOptimizeBio.querySelector('.spinner');

            btnOptimizeBio.disabled = true;
            if(btnText) btnText.textContent = 'Otimizando...';
            if(spinner) spinner.classList.remove('hidden');

            try {
                const temas = document.getElementById('temas_atuacao')?.tomselect?.getValue();
                const abordagens = document.getElementById('abordagens_tecnicas')?.tomselect?.getValue();

                const res = await apiFetch(`${API_BASE_URL}/api/psychologists/me/optimize-bio`, {
                    method: 'POST',
                    body: JSON.stringify({ bio: currentBio, temas_atuacao: temas, abordagens_tecnicas: abordagens })
                });

                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Falha ao otimizar a biografia.');

                if (data.optimizedBio) {
                    bioTextarea.value = data.optimizedBio;
                    setQuillBioContent(data.optimizedBio);
                    bioTextarea.dispatchEvent(new Event('input', { bubbles: true }));
                    showToast('Biografia otimizada com sucesso!', 'success');
                }
            } catch (error) {
                showToast(error.message, 'error');
            } finally {
                btnOptimizeBio.disabled = false;
                if(btnText) btnText.textContent = '✨ Otimizar com IA';
                if(spinner) spinner.classList.add('hidden');
            }
        });
    }

    // --- INICIALIZAÇÃO DA PÁGINA ---
    async function initPage() {
        const token = localStorage.getItem('Yelo_token');
        if (!token) { window.location.href = '/login'; return; }

        try {
            const response = await fetch(`${API_BASE_URL}/api/psychologists/me?t=${new Date().getTime()}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (response.ok) {
                psychologistData = await response.json();
                if (window.inicializarLogicaDoPerfil) window.inicializarLogicaDoPerfil();
                setupOptimizeBioButton(); // Inicializa o botão da IA
                
                // Auto-scroll para bloco específico se solicitado (ex: após clicar no modal de novidades do Google Meu Negócio)
                const targetBlockId = sessionStorage.getItem('yelo_scroll_to_block');
                if (targetBlockId) {
                    sessionStorage.removeItem('yelo_scroll_to_block');
                    setTimeout(() => {
                        const targetBlock = document.querySelector(`.profile-block[data-block-id="${targetBlockId}"]`);
                        if (targetBlock) {
                            targetBlock.classList.remove('collapsed');
                            targetBlock.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            const editBtn = targetBlock.querySelector('.btn-edit');
                            if (editBtn && !targetBlock.classList.contains('editing')) {
                                editBtn.click();
                            }
                        }
                    }, 450);
                }
                
                // O Quill é inicializado dentro de inicializarLogicaDoPerfil() a cada injeção do SPA.
                // Nada a fazer aqui.
            } else {
                throw new Error("Falha ao carregar dados do perfil.");
            }
        } catch (error) {
            console.error("Erro no carregamento do Perfil:", error);
            const mainContent = document.getElementById('main-content') || document.body;
            mainContent.innerHTML = `<div class="widget" style="text-align:center; color:red;"><p>Erro ao carregar seus dados. Tente recarregar a página.</p></div>`;
        }
    }

    initPage();
})();
