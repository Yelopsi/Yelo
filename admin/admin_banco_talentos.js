// admin/admin_banco_talentos.js
window.initializePage = function () {
    const STATUS_LABELS = {
        novo: 'Novo',
        em_analise: 'Em análise',
        contatado: 'Contatado',
        arquivado: 'Arquivado'
    };

    const state = {
        status: 'all',
        area: 'all',
        search: '',
        searchTimer: null
    };

    const listEl = document.getElementById('bt-list-container');
    const areaSelect = document.getElementById('bt-area-filter');
    const searchInput = document.getElementById('bt-search-input');
    const pillsContainer = document.getElementById('bt-status-pills');
    const refreshBtn = document.getElementById('bt-btn-refresh');
    const backBtn = document.getElementById('bt-back-crm');

    const kpiTotal = document.getElementById('bt-kpi-total');
    const kpiNovo = document.getElementById('bt-kpi-novo');
    const kpiAnalise = document.getElementById('bt-kpi-em-analise');
    const kpiContatado = document.getElementById('bt-kpi-contatado');

    if (!listEl) return;

    const getToken = () => localStorage.getItem('Yelo_token_admin') || localStorage.getItem('Yelo_token') || '';
    const notify = (msg, type) => {
        if (typeof window.showToast === 'function') {
            window.showToast(msg, type || 'info');
        } else {
            alert(msg);
        }
    };

    const formatDateTime = (iso) => {
        if (!iso) return 'Data não informada';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return 'Data não informada';
        return d.toLocaleString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const buildWhatsappHref = (phone) => {
        const digits = String(phone || '').replace(/\D/g, '');
        if (digits.length < 10) return '';
        const normalized = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
        return `https://wa.me/${normalized}`;
    };

    const clearNode = (node) => {
        while (node.firstChild) node.removeChild(node.firstChild);
    };

    const showEmpty = (text) => {
        clearNode(listEl);
        const box = document.createElement('div');
        box.className = 'bt-empty';
        box.textContent = text;
        listEl.appendChild(box);
    };

    const renderSummary = (summary) => {
        const s = summary || {};
        if (kpiTotal) kpiTotal.textContent = String(s.total || 0);
        if (kpiNovo) kpiNovo.textContent = String(s.novo || 0);
        if (kpiAnalise) kpiAnalise.textContent = String(s.em_analise || 0);
        if (kpiContatado) kpiContatado.textContent = String(s.contatado || 0);
    };

    const renderAreaOptions = (areas) => {
        if (!areaSelect) return;
        const current = state.area;
        clearNode(areaSelect);

        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = 'Todas as áreas';
        areaSelect.appendChild(allOpt);

        (Array.isArray(areas) ? areas : []).forEach((area) => {
            const opt = document.createElement('option');
            opt.value = area;
            opt.textContent = area;
            areaSelect.appendChild(opt);
        });

        areaSelect.value = Array.from(areaSelect.options).some((o) => o.value === current) ? current : 'all';
    };

    const formatFileSize = (bytes) => {
        const n = Number(bytes) || 0;
        if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
        if (n >= 1024) return `${Math.round(n / 1024)} KB`;
        return n > 0 ? `${n} B` : '';
    };

    const openResumePdf = async (entry) => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/banco-talentos/${entry.id}/curriculo`, {
                headers: { 'Authorization': `Bearer ${getToken()}` }
            });
            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.error || 'Não foi possível abrir o currículo.');
            }
            const blob = await res.blob();
            const pdfUrl = URL.createObjectURL(blob);
            const win = window.open(pdfUrl, '_blank', 'noopener,noreferrer');
            if (!win) {
                const a = document.createElement('a');
                a.href = pdfUrl;
                a.download = entry.resumeFileName || `curriculo-${entry.id}.pdf`;
                document.body.appendChild(a);
                a.click();
                a.remove();
            }
            setTimeout(() => URL.revokeObjectURL(pdfUrl), 60000);
        } catch (err) {
            notify(err.message || 'Erro ao abrir currículo PDF.', 'error');
        }
    };

    const updateEntry = async (id, payload, successMsg) => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/banco-talentos/${id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${getToken()}`
                },
                body: JSON.stringify(payload)
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || 'Erro ao atualizar cadastro.');
            }
            notify(successMsg || 'Cadastro atualizado.', 'success');
            await loadEntries();
        } catch (err) {
            notify(err.message || 'Erro ao atualizar cadastro.', 'error');
        }
    };

    const deleteEntry = async (id, nome) => {
        if (!confirm(`Excluir o cadastro de "${nome}" do Banco de Talentos?`)) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/banco-talentos/${id}`, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${getToken()}`
                }
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || 'Erro ao excluir cadastro.');
            }
            notify('Cadastro removido.', 'success');
            await loadEntries();
        } catch (err) {
            notify(err.message || 'Erro ao excluir cadastro.', 'error');
        }
    };

    const createCard = (entry) => {
        const safeStatus = STATUS_LABELS[entry.status] ? entry.status : 'novo';
        const card = document.createElement('article');
        card.className = `bt-card status-${safeStatus}`;

        // Topo
        const top = document.createElement('div');
        top.className = 'bt-card-top';

        const identity = document.createElement('div');
        identity.className = 'bt-card-identity';

        const nameEl = document.createElement('h3');
        nameEl.className = 'bt-card-name';
        nameEl.textContent = entry.nome || 'Sem nome';

        const badges = document.createElement('div');
        badges.className = 'bt-badges';

        const statusBadge = document.createElement('span');
        statusBadge.className = `bt-badge bt-badge-status-${safeStatus}`;
        statusBadge.textContent = STATUS_LABELS[safeStatus];

        const areaBadge = document.createElement('span');
        areaBadge.className = 'bt-badge bt-badge-area';
        areaBadge.textContent = entry.area || 'Outra área';

        const sourceBadge = document.createElement('span');
        sourceBadge.className = 'bt-badge bt-badge-source';
        sourceBadge.textContent = entry.source === 'app' ? 'App' : 'Web';

        badges.appendChild(statusBadge);
        badges.appendChild(areaBadge);
        badges.appendChild(sourceBadge);

        identity.appendChild(nameEl);
        identity.appendChild(badges);

        const dateEl = document.createElement('span');
        dateEl.className = 'bt-date';
        dateEl.textContent = formatDateTime(entry.createdAt);

        top.appendChild(identity);
        top.appendChild(dateEl);
        card.appendChild(top);

        // Contatos e link externo
        const contacts = document.createElement('div');
        contacts.className = 'bt-contacts';

        if (entry.email) {
            const mailLink = document.createElement('a');
            mailLink.className = 'bt-contact-link';
            mailLink.href = `mailto:${entry.email}`;
            mailLink.textContent = entry.email;
            contacts.appendChild(mailLink);
        }

        if (entry.telefone) {
            const waHref = buildWhatsappHref(entry.telefone);
            if (waHref) {
                const waLink = document.createElement('a');
                waLink.className = 'bt-contact-link is-wa';
                waLink.href = waHref;
                waLink.target = '_blank';
                waLink.rel = 'noopener noreferrer';
                waLink.textContent = `WhatsApp: ${entry.telefone}`;
                contacts.appendChild(waLink);
            } else {
                const phoneSpan = document.createElement('span');
                phoneSpan.className = 'bt-contact-link';
                phoneSpan.textContent = entry.telefone;
                contacts.appendChild(phoneSpan);
            }
        }

        if (entry.perfilUrl && /^https?:\/\//i.test(String(entry.perfilUrl).trim())) {
            const profileLink = document.createElement('a');
            profileLink.className = 'bt-contact-link is-profile';
            profileLink.href = String(entry.perfilUrl).trim();
            profileLink.target = '_blank';
            profileLink.rel = 'noopener noreferrer';
            profileLink.textContent = 'Abrir LinkedIn / Portfólio ↗';
            contacts.appendChild(profileLink);
        }

        if (entry.hasResume) {
            const pdfBtn = document.createElement('button');
            pdfBtn.type = 'button';
            pdfBtn.className = 'bt-contact-link is-pdf';
            const sizeLabel = formatFileSize(entry.resumeSize);
            pdfBtn.textContent = sizeLabel ? `Ver currículo (PDF · ${sizeLabel})` : 'Ver currículo (PDF)';
            if (entry.resumeFileName) pdfBtn.title = entry.resumeFileName;
            pdfBtn.addEventListener('click', () => openResumePdf(entry));
            contacts.appendChild(pdfBtn);
        }

        card.appendChild(contacts);

        // Apresentação
        if (entry.resumo) {
            const summaryBox = document.createElement('div');
            summaryBox.className = 'bt-summary-box';
            summaryBox.textContent = entry.resumo;
            card.appendChild(summaryBox);
        }

        // Controles de gestão
        const controls = document.createElement('div');
        controls.className = 'bt-controls';

        const statusGroup = document.createElement('div');
        statusGroup.className = 'bt-control-group';

        const statusLabel = document.createElement('label');
        statusLabel.className = 'bt-control-label';
        statusLabel.textContent = 'Status';

        const statusSelect = document.createElement('select');
        statusSelect.className = 'bt-status-select';
        Object.keys(STATUS_LABELS).forEach((key) => {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = STATUS_LABELS[key];
            statusSelect.appendChild(opt);
        });
        statusSelect.value = safeStatus;
        statusSelect.addEventListener('change', () => {
            updateEntry(entry.id, { status: statusSelect.value }, 'Status atualizado.');
        });

        statusGroup.appendChild(statusLabel);
        statusGroup.appendChild(statusSelect);
        controls.appendChild(statusGroup);

        const notesGroup = document.createElement('div');
        notesGroup.className = 'bt-control-group is-notes';

        const notesLabel = document.createElement('label');
        notesLabel.className = 'bt-control-label';
        notesLabel.textContent = 'Notas internas';

        const notesRow = document.createElement('div');
        notesRow.className = 'bt-notes-row';

        const notesInput = document.createElement('input');
        notesInput.type = 'text';
        notesInput.className = 'bt-notes-input';
        notesInput.placeholder = 'Ex: Perfil interessante para suporte ou conteúdo...';
        notesInput.value = entry.adminNotes || '';

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'bt-btn-save';
        saveBtn.textContent = 'Salvar nota';
        saveBtn.addEventListener('click', () => {
            updateEntry(entry.id, { adminNotes: notesInput.value }, 'Nota salva com sucesso.');
        });

        notesRow.appendChild(notesInput);
        notesRow.appendChild(saveBtn);
        notesGroup.appendChild(notesLabel);
        notesGroup.appendChild(notesRow);
        controls.appendChild(notesGroup);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'bt-btn-delete';
        delBtn.textContent = 'Excluir';
        delBtn.addEventListener('click', () => deleteEntry(entry.id, entry.nome || 'candidato'));
        controls.appendChild(delBtn);

        card.appendChild(controls);
        return card;
    };

    const loadEntries = async () => {
        const params = new URLSearchParams();
        if (state.status && state.status !== 'all') params.set('status', state.status);
        if (state.area && state.area !== 'all') params.set('area', state.area);
        if (state.search) params.set('search', state.search);

        try {
            const url = `${API_BASE_URL}/api/admin/banco-talentos${params.toString() ? '?' + params.toString() : ''}`;
            const res = await fetch(url, {
                headers: { 'Authorization': `Bearer ${getToken()}` }
            });
            if (!res.ok) {
                throw new Error('Falha ao carregar cadastros.');
            }
            const data = await res.json();
            renderSummary(data.summary);
            renderAreaOptions(data.areas);

            const entries = Array.isArray(data.entries) ? data.entries : [];
            if (entries.length === 0) {
                showEmpty('Nenhum cadastro encontrado com os filtros atuais.');
                return;
            }

            clearNode(listEl);
            entries.forEach((entry) => listEl.appendChild(createCard(entry)));
        } catch (err) {
            showEmpty('Erro ao carregar o Banco de Talentos. Clique em "Atualizar lista" para tentar novamente.');
        }
    };

    if (backBtn) {
        backBtn.addEventListener('click', () => {
            if (typeof window.navigateToPage === 'function') {
                window.navigateToPage('admin_crm_hub.html');
            }
        });
    }

    if (refreshBtn) {
        refreshBtn.addEventListener('click', loadEntries);
    }

    if (pillsContainer) {
        pillsContainer.querySelectorAll('.bt-pill').forEach((btn) => {
            btn.addEventListener('click', () => {
                pillsContainer.querySelectorAll('.bt-pill').forEach((b) => b.classList.remove('active'));
                btn.classList.add('active');
                state.status = btn.getAttribute('data-status') || 'all';
                loadEntries();
            });
        });
    }

    if (areaSelect) {
        areaSelect.addEventListener('change', () => {
            state.area = areaSelect.value || 'all';
            loadEntries();
        });
    }

    if (searchInput) {
        searchInput.addEventListener('input', () => {
            if (state.searchTimer) clearTimeout(state.searchTimer);
            state.searchTimer = setTimeout(() => {
                state.search = searchInput.value.trim();
                loadEntries();
            }, 260);
        });
    }

    loadEntries();
};
