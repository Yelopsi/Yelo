(function() {
    let allChanges = [];
    let allPsiEditions = [];
    let allCommits = [];
    let currentFilter = 'all';
    let searchQuery = '';
    let currentPage = 1;
    let pageSize = 10;
    let gitCurrentPage = 1;
    let gitPageSize = 10;
    let psiPreviewCategory = 'all';
    let psiPreviewSearch = '';
    let psiPreviewPage = 1;

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeStr(str) {
        return String(str || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();
    }

    function getPsiCategoryTheme(category) {
        const cat = normalizeStr(category);
        if (cat.includes('forum') || cat.includes('comunidade')) {
            return { bg: '#f0fdf4', color: '#166534', border: '#bbf7d0' };
        }
        if (cat.includes('consultorio') || cat.includes('gestao') || cat.includes('crm')) {
            return { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' };
        }
        if (cat.includes('perfil') || cat.includes('paciente')) {
            return { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' };
        }
        return { bg: '#f0fdf4', color: '#166534', border: '#bbf7d0' };
    }

    function formatDate(dateStr) {
        if (!dateStr) return 'Data não informada';
        try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return dateStr;
            return d.toLocaleDateString('pt-BR', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch (e) {
            return dateStr;
        }
    }

    // Aplica os dados e atualiza a interface
    function applyChangelogData(data) {
        allChanges = data.changes || [];
        allPsiEditions = data.psiEditions || [];
        allCommits = data.recentCommits || [];

        // Atualiza KPIs
        const totalKpi = document.getElementById('kpi-total-changes');
        if (totalKpi) totalKpi.textContent = allChanges.length;

        const syncEl = document.getElementById('changelog-last-sync');
        if (syncEl) syncEl.textContent = `Sincronizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;

        // Renderiza pills com contagens atualizadas, timeline, prévia do psi e commits
        renderCategoryPills();
        renderTimeline();
        renderPsiPreview();
        renderGitCommits();

        const loadingEl = document.getElementById('changelog-loading');
        const timelineEl = document.getElementById('changelog-timeline');
        const emptyEl = document.getElementById('changelog-empty');

        if (loadingEl) loadingEl.style.display = 'none';
        if (allChanges.length > 0) {
            if (timelineEl) timelineEl.style.display = 'block';
        } else {
            if (emptyEl) emptyEl.style.display = 'block';
        }
    }

    async function fetchChangelog(forceRefresh = false) {
        const loadingEl = document.getElementById('changelog-loading');
        const timelineEl = document.getElementById('changelog-timeline');
        const emptyEl = document.getElementById('changelog-empty');

        // Otimização Crítica de Banda: reutiliza cache em sessionStorage para evitar requisições repetidas ao Render
        if (!forceRefresh) {
            try {
                const cachedRaw = sessionStorage.getItem('yelo_changelog_cache');
                if (cachedRaw) {
                    const cached = JSON.parse(cachedRaw);
                    const now = Date.now();
                    // Válido por 5 minutos enquanto navega pelo painel (desde que já contenha psiEditions)
                    if (now - (cached.timestamp || 0) < 5 * 60 * 1000 && cached.data && Array.isArray(cached.data.psiEditions)) {
                        applyChangelogData(cached.data);
                        return;
                    }
                }
            } catch (e) {}
        }

        if (loadingEl) loadingEl.style.display = 'block';
        if (timelineEl) timelineEl.style.display = 'none';
        if (emptyEl) emptyEl.style.display = 'none';

        try {
            const token = localStorage.getItem('Yelo_token') || localStorage.getItem('token');
            const res = await fetch('/api/admin/system-changelog', {
                headers: {
                    'Authorization': token ? `Bearer ${token}` : '',
                    'Content-Type': 'application/json'
                }
            });

            if (!res.ok) throw new Error(`Status ${res.status}`);
            const data = await res.json();

            // Salva no sessionStorage para preservar banda do Render
            try {
                sessionStorage.setItem('yelo_changelog_cache', JSON.stringify({
                    timestamp: Date.now(),
                    data: data
                }));
            } catch (e) {}

            applyChangelogData(data);
        } catch (err) {
            console.error('Erro ao carregar histórico de alterações:', err);
            if (loadingEl) {
                loadingEl.innerHTML = `
                    <div style="color: #ef4444; padding: 20px;">
                        <span style="font-size: 2rem;">⚠️</span>
                        <p style="font-weight: 700; margin-top: 8px;">Erro ao carregar histórico de alterações.</p>
                        <p style="font-size: 0.85rem; color: #6b7280;">${err.message}</p>
                        <button onclick="window.fetchChangelog(true)" style="margin-top: 10px; padding: 8px 16px; border-radius: 50px; background: #1B4332; color: #FFEE8C; border: none; cursor: pointer; font-weight: 600;">Tentar Novamente</button>
                    </div>
                `;
            }
        }
    }

    // Renderiza pílulas de categorias dinamicamente com base nos dados reais
    function renderCategoryPills() {
        const groupEl = document.getElementById('category-filter-group');
        if (!groupEl) return;

        // Categorias base predefinidas
        const defaultCats = [
            'Planos & Trial',
            'Motor de Match',
            'CRM & Mensageria',
            'Billing & Asaas',
            'Admin & Plataforma',
            'Segurança & Infra',
            'Performance & Cache',
            'Analytics & Métricas'
        ];

        // Conta estados de publicação + categorias presentes
        const catCounts = {
            all: allChanges.length,
            'auto-psi': 0,
            'authorized-psi': 0,
            'pending-psi': 0
        };
        const foundCats = new Set();

        allChanges.forEach(item => {
            const isPub = item.publishedToPsi === true || item.publishedToPsi === 'true';
            const isAuto = !isPub && Boolean(item.willAutoPublishMonday);
            if (isPub) catCounts['authorized-psi'] += 1;
            else if (isAuto) catCounts['auto-psi'] += 1;
            else catCounts['pending-psi'] += 1;

            if (item.category) {
                catCounts[item.category] = (catCounts[item.category] || 0) + 1;
                foundCats.add(item.category);
            }
        });

        const specialFilterStyles = {
            'auto-psi': { label: '🤖 Vão Auto (Segunda)', baseStyle: 'background: #e0f2fe; color: #0369a1; border-color: #bae6fd; font-weight: 700;' },
            'authorized-psi': { label: '✅ Autorizadas (Segunda)', baseStyle: 'background: #ecfdf5; color: #047857; border-color: #a7f3d0; font-weight: 700;' },
            'pending-psi': { label: '⛔ Não vão auto', baseStyle: 'background: #fffbeb; color: #b45309; border-color: #fde68a; font-weight: 700;' }
        };

        // Junta filtros de status + categorias
        const allCategoryList = [
            'all',
            'auto-psi',
            'authorized-psi',
            'pending-psi',
            ...Array.from(new Set([...defaultCats, ...Array.from(foundCats)]))
        ];

        groupEl.innerHTML = allCategoryList.map(cat => {
            const count = catCounts[cat] || 0;
            const special = specialFilterStyles[cat];
            const label = cat === 'all' ? 'Todas' : (special ? special.label : cat);
            const isActive = currentFilter === cat ? 'active' : '';
            const extraStyle = special && !isActive ? `style="${special.baseStyle}"` : '';

            // Não exibe pílulas de categoria sem nenhum item (status especiais e 'all' sempre aparecem)
            if (cat !== 'all' && !special && count === 0 && currentFilter !== cat) {
                return '';
            }

            return `
                <button class="cat-pill ${isActive}" data-cat="${cat}" ${extraStyle}>
                    ${label} ${count > 0 ? `<span style="opacity: 0.75; font-size: 0.75rem; margin-left: 4px;">(${count})</span>` : ''}
                </button>
            `;
        }).join('');

        // Reatacha listeners das pílulas
        groupEl.querySelectorAll('.cat-pill').forEach(btn => {
            btn.addEventListener('click', () => {
                currentFilter = btn.getAttribute('data-cat');
                currentPage = 1; // Reseta para a página 1 ao filtrar
                renderCategoryPills();
                renderTimeline();
            });
        });
    }

    // Renderiza controles de paginação reutilizáveis
    function renderPaginationControls(containerEl, current, totalPages, onPageChange) {
        if (!containerEl) return;
        if (totalPages <= 1) {
            containerEl.style.display = 'none';
            containerEl.innerHTML = '';
            return;
        }

        containerEl.style.display = 'flex';

        let buttonsHtml = '';

        // Botão Primeira Página «
        buttonsHtml += `
            <button class="page-btn" data-page="1" ${current === 1 ? 'disabled' : ''} title="Primeira Página">
                «
            </button>
        `;

        // Botão Anterior ‹
        buttonsHtml += `
            <button class="page-btn" data-page="${current - 1}" ${current === 1 ? 'disabled' : ''} title="Página Anterior">
                ‹ Anterior
            </button>
        `;

        // Lógica de páginas numeradas com reticências
        const pageNumbers = [];
        if (totalPages <= 7) {
            for (let i = 1; i <= totalPages; i++) pageNumbers.push(i);
        } else {
            pageNumbers.push(1);
            if (current <= 4) {
                for (let i = 2; i <= 5; i++) pageNumbers.push(i);
                pageNumbers.push('...');
                pageNumbers.push(totalPages);
            } else if (current >= totalPages - 3) {
                pageNumbers.push('...');
                for (let i = totalPages - 4; i <= totalPages; i++) pageNumbers.push(i);
            } else {
                pageNumbers.push('...');
                pageNumbers.push(current - 1);
                pageNumbers.push(current);
                pageNumbers.push(current + 1);
                pageNumbers.push('...');
                pageNumbers.push(totalPages);
            }
        }

        pageNumbers.forEach(p => {
            if (p === '...') {
                buttonsHtml += `<span class="page-ellipsis">…</span>`;
            } else {
                const isActive = p === current ? 'active' : '';
                buttonsHtml += `
                    <button class="page-btn ${isActive}" data-page="${p}">
                        ${p}
                    </button>
                `;
            }
        });

        // Botão Próxima ›
        buttonsHtml += `
            <button class="page-btn" data-page="${current + 1}" ${current === totalPages ? 'disabled' : ''} title="Próxima Página">
                Próxima ›
            </button>
        `;

        // Botão Última Página »
        buttonsHtml += `
            <button class="page-btn" data-page="${totalPages}" ${current === totalPages ? 'disabled' : ''} title="Última Página">
                »
            </button>
        `;

        containerEl.innerHTML = buttonsHtml;

        // Anexa listeners de clique
        containerEl.querySelectorAll('.page-btn:not(:disabled)').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const targetPage = parseInt(btn.getAttribute('data-page'), 10);
                if (targetPage && targetPage !== current) {
                    onPageChange(targetPage);
                }
            });
        });
    }

    function renderTimeline() {
        const timelineEl = document.getElementById('changelog-timeline');
        const emptyEl = document.getElementById('changelog-empty');
        const rangeInfoEl = document.getElementById('pagination-info-range');
        const totalInfoEl = document.getElementById('pagination-info-total');
        const bottomPaginationEl = document.getElementById('changelog-pagination-bottom');

        if (!timelineEl) return;

        let filtered = allChanges.filter(item => {
            let matchesCat = true;
            const isPub = item.publishedToPsi === true || item.publishedToPsi === 'true';
            const isAuto = !isPub && Boolean(item.willAutoPublishMonday);

            if (currentFilter === 'auto-psi') {
                matchesCat = isAuto;
            } else if (currentFilter === 'pending-psi') {
                matchesCat = !isPub && !isAuto;
            } else if (currentFilter === 'authorized-psi') {
                matchesCat = isPub;
            } else if (currentFilter !== 'all') {
                matchesCat = item.category === currentFilter;
            }

            const q = searchQuery.toLowerCase().trim();
            const matchesSearch = !q || 
                (item.title && item.title.toLowerCase().includes(q)) ||
                (item.psiTitle && item.psiTitle.toLowerCase().includes(q)) ||
                (item.summary && item.summary.toLowerCase().includes(q)) ||
                (item.commit && item.commit.toLowerCase().includes(q)) ||
                (item.category && item.category.toLowerCase().includes(q));
            return matchesCat && matchesSearch;
        });

        const totalItems = filtered.length;

        // Atualiza contadores
        if (totalInfoEl) totalInfoEl.textContent = totalItems;

        if (totalItems === 0) {
            timelineEl.style.display = 'none';
            if (emptyEl) emptyEl.style.display = 'block';
            if (rangeInfoEl) rangeInfoEl.textContent = '0 - 0';
            if (bottomPaginationEl) bottomPaginationEl.style.display = 'none';
            return;
        }

        timelineEl.style.display = 'block';
        if (emptyEl) emptyEl.style.display = 'none';

        // Cálculo de Paginação
        const effectivePageSize = pageSize === 'all' ? totalItems : pageSize;
        const totalPages = Math.ceil(totalItems / effectivePageSize) || 1;

        if (currentPage > totalPages) currentPage = totalPages;
        if (currentPage < 1) currentPage = 1;

        const startIndex = (currentPage - 1) * effectivePageSize;
        const endIndex = pageSize === 'all' ? totalItems : Math.min(startIndex + effectivePageSize, totalItems);
        const visibleItems = filtered.slice(startIndex, endIndex);

        if (rangeInfoEl) {
            rangeInfoEl.textContent = `${startIndex + 1} - ${endIndex}`;
        }

        // Renderiza itens visíveis da página
        timelineEl.innerHTML = visibleItems.map(item => {
            const formattedDate = formatDate(item.date);
            const badgeColor = item.badgeColor || '#3b82f6';
            
            // Destaque rápido de Antes vs Depois
            let quickCompareHtml = '';
            if (item.before && item.after) {
                const beforeKeys = Object.keys(item.before);
                if (beforeKeys.length > 0) {
                    const firstKey = beforeKeys[0];
                    quickCompareHtml = `
                        <div style="margin-top: 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
                            <div style="font-size: 0.82rem; color: #64748b;">
                                <strong style="color: #b91c1c;">Antes:</strong> ${item.before[firstKey]} 
                                <span style="margin: 0 6px; color: #94a3b8;">➔</span> 
                                <strong style="color: #15803d;">Depois:</strong> ${item.after[firstKey]}
                            </div>
                            <span style="font-size: 0.8rem; font-weight: 700; color: #1B4332; display: flex; align-items: center; gap: 4px;">
                                Ver detalhes ➔
                            </span>
                        </div>
                    `;
                }
            }

            const isPublished = item.publishedToPsi === true || item.publishedToPsi === 'true';
            const isAutoMonday = !isPublished && Boolean(item.willAutoPublishMonday);
            const isCancelled = !isPublished && item.autoPublishReason === 'cancelled';

            let mondayLabel = 'Segunda-feira';
            const rawMon = item.scheduledMondayDate || item.scheduledMonday || item.scheduledFriday;
            if (rawMon) {
                const parsedMon = new Date(rawMon);
                if (!isNaN(parsedMon.getTime())) {
                    mondayLabel = `Seg ${parsedMon.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
                }
            }

            const reasonHints = {
                cancelled: 'Envio automático cancelado manualmente por você.',
                deduped_topic: 'Outro item mais recente desse mesmo tema já cobre a semana.',
                internal_or_non_psi: 'Alteração interna (admin, infra, mobile dev ou comercial) — não vai sozinha aos psicólogos.',
                outside_window: 'Fora da janela automática dos últimos 21 dias.',
                limit_reached: 'Limite semanal de itens automáticos atingido.',
                curated_skipped: 'Ignorada na curadoria automática.'
            };
            const nonAutoTitle = reasonHints[item.autoPublishReason] || 'Não entra no envio automático; clique em Autorizar para publicar manualmente.';

            let statusBadgeHtml = '';
            let actionButtonHtml = '';
            let cardBorderStyle = '';

            if (isPublished) {
                statusBadgeHtml = `
                    <span style="background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; font-size: 0.72rem; font-weight: 700; padding: 3px 9px; border-radius: 50px; display: inline-flex; align-items: center; gap: 4px;">
                        <span>✅</span> Autorizada (${mondayLabel})
                    </span>
                `;
                actionButtonHtml = `
                    <button class="btn-card-toggle-psi" onclick="window.togglePsiChangelog('${item.id}', 'cancel', this);" title="Cancelar publicação desta alteração para os psicólogos" style="background: #fff1f2; color: #b91c1c; border: 1px solid #fecaca; border-radius: 20px; font-size: 0.75rem; font-weight: 700; padding: 4px 10px; cursor: pointer; transition: all 0.2s;">
                        ✕ Cancelar Envio
                    </button>
                `;
            } else if (isAutoMonday) {
                cardBorderStyle = 'style="border-left: 4px solid #0284c7;"';
                statusBadgeHtml = `
                    <span title="Entrará automaticamente no compilado enviado aos psicólogos na próxima segunda-feira." style="background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; font-size: 0.72rem; font-weight: 700; padding: 3px 9px; border-radius: 50px; display: inline-flex; align-items: center; gap: 4px;">
                        <span>🤖</span> Vai Auto (${mondayLabel})
                    </span>
                `;
                actionButtonHtml = `
                    <button class="btn-card-toggle-psi" onclick="window.togglePsiChangelog('${item.id}', 'cancel', this);" title="Cancelar o envio automático na próxima segunda-feira" style="background: #fff1f2; color: #b91c1c; border: 1px solid #fecaca; border-radius: 20px; font-size: 0.75rem; font-weight: 700; padding: 4px 10px; cursor: pointer; transition: all 0.2s;">
                        🚫 Cancelar Envio
                    </button>
                `;
            } else {
                statusBadgeHtml = isCancelled ? `
                    <span title="${nonAutoTitle}" style="background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; font-size: 0.72rem; font-weight: 700; padding: 3px 9px; border-radius: 50px; display: inline-flex; align-items: center; gap: 4px;">
                        <span>⏸️</span> Envio Cancelado
                    </span>
                ` : `
                    <span title="${nonAutoTitle}" style="background: #fffbeb; color: #b45309; border: 1px solid #fde68a; font-size: 0.72rem; font-weight: 700; padding: 3px 9px; border-radius: 50px; display: inline-flex; align-items: center; gap: 4px;">
                        <span>⛔</span> Não vai automaticamente
                    </span>
                `;
                actionButtonHtml = `
                    <button class="btn-card-toggle-psi" onclick="window.togglePsiChangelog('${item.id}', 'authorize', this);" title="Autorizar lançamento manual para a próxima segunda-feira" style="background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; border-radius: 20px; font-size: 0.75rem; font-weight: 700; padding: 4px 10px; cursor: pointer; transition: all 0.2s;">
                        🚀 Autorizar p/ Segunda
                    </button>
                `;
            }

            return `
                <div class="timeline-card" ${cardBorderStyle} data-id="${item.id}" onclick="window.openChangeDetail('${item.id}')">
                    <div class="timeline-dot" style="border-color: ${badgeColor};"></div>
                    
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; margin-bottom: 8px;">
                        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                            <span style="background: ${badgeColor}18; color: ${badgeColor}; border: 1px solid ${badgeColor}33; font-size: 0.75rem; font-weight: 700; padding: 3px 10px; border-radius: 50px;">
                                ${item.category}
                            </span>
                            <span style="background: #dcfce7; color: #15803d; font-size: 0.72rem; font-weight: 600; padding: 3px 8px; border-radius: 50px;">
                                ${item.status || 'Em Produção'}
                            </span>
                            ${item.commit ? `<span style="font-family: monospace; font-size: 0.75rem; background: #f1f5f9; color: #475569; padding: 2px 7px; border-radius: 6px; border: 1px solid #e2e8f0;">#${item.commit}</span>` : ''}
                            ${statusBadgeHtml}
                        </div>
                        
                        <div style="display: flex; align-items: center; gap: 10px; margin-left: auto;">
                            <div style="color: #6b7280; font-size: 0.82rem; font-weight: 500;">
                                🕒 ${formattedDate}
                            </div>

                            <!-- BOTÕES DE AÇÃO: CANCELAR ENVIO AUTOMÁTICO OU AUTORIZAR P/ SEGUNDA -->
                            <div style="display: flex; gap: 6px; align-items: center;" onclick="event.stopPropagation();">
                                ${actionButtonHtml}
                                <button class="btn-card-edit" onclick="window.openEditChangeModal('${item.id}');" title="Editar texto e detalhes para psicólogos" style="background: #f8fafc; color: #1B4332; border: 1px solid #cbd5e1; border-radius: 20px; font-size: 0.75rem; font-weight: 700; padding: 4px 10px; cursor: pointer; transition: all 0.2s; display: inline-flex; align-items: center; gap: 4px;">
                                    ✏️ Editar Texto
                                </button>
                            </div>
                        </div>
                    </div>

                    <h3 style="font-size: 1.15rem; font-weight: 800; color: #111827; margin: 0 0 6px; line-height: 1.4;">
                        ${item.title}
                    </h3>

                    ${item.psiTitle && item.psiTitle !== item.title ? `
                        <div style="font-size: 0.88rem; font-weight: 700; color: #166534; margin-bottom: 6px; display: flex; align-items: center; gap: 5px;">
                            <span>🌱 Título Psicólogo:</span> "${item.psiTitle}"
                        </div>
                    ` : ''}

                    <p style="color: #4b5563; font-size: 0.92rem; line-height: 1.5; margin: 0;">
                        ${item.psiSummary || item.summary}
                    </p>

                    ${quickCompareHtml}
                </div>
            `;
        }).join('');

        // Renderiza botões de página inferiores
        renderPaginationControls(bottomPaginationEl, currentPage, totalPages, (newPage) => {
            currentPage = newPage;
            renderTimeline();
            const toolbar = document.getElementById('cataloged-pagination-toolbar');
            if (toolbar) {
                toolbar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        });
    }

    function renderGitCommits() {
        const listEl = document.getElementById('git-commits-list');
        const rangeInfoEl = document.getElementById('git-pagination-info-range');
        const totalInfoEl = document.getElementById('git-pagination-info-total');
        const bottomPaginationEl = document.getElementById('git-pagination-bottom');

        if (!listEl) return;

        const totalCommits = allCommits.length;
        if (totalInfoEl) totalInfoEl.textContent = totalCommits;

        if (totalCommits === 0) {
            listEl.innerHTML = `
                <div style="text-align: center; padding: 30px; color: #6b7280;">
                    Nenhum commit recente detectado ou ambiente de deploy isolado.
                </div>
            `;
            if (rangeInfoEl) rangeInfoEl.textContent = '0 - 0';
            if (bottomPaginationEl) bottomPaginationEl.style.display = 'none';
            return;
        }

        const effectiveGitPageSize = gitPageSize === 'all' ? totalCommits : gitPageSize;
        const totalGitPages = Math.ceil(totalCommits / effectiveGitPageSize) || 1;

        if (gitCurrentPage > totalGitPages) gitCurrentPage = totalGitPages;
        if (gitCurrentPage < 1) gitCurrentPage = 1;

        const startIndex = (gitCurrentPage - 1) * effectiveGitPageSize;
        const endIndex = gitPageSize === 'all' ? totalCommits : Math.min(startIndex + effectiveGitPageSize, totalCommits);
        const visibleCommits = allCommits.slice(startIndex, endIndex);

        if (rangeInfoEl) {
            rangeInfoEl.textContent = `${startIndex + 1} - ${endIndex}`;
        }

        listEl.innerHTML = visibleCommits.map(c => `
            <div class="git-commit-row">
                <div style="display: flex; align-items: center; gap: 12px; flex-grow: 1;">
                    <span style="font-family: monospace; font-weight: 700; color: #1B4332; background: #e8f5e9; padding: 4px 8px; border-radius: 6px; font-size: 0.8rem;">
                        ${c.hash}
                    </span>
                    <div>
                        <div style="font-weight: 600; color: #1f2937; font-size: 0.9rem;">${c.message}</div>
                        <div style="font-size: 0.75rem; color: #6b7280; margin-top: 2px;">
                            Por <strong>${c.author}</strong> em ${formatDate(c.date)}
                        </div>
                    </div>
                </div>
                <div style="font-size: 0.75rem; color: #10b981; font-weight: 600; background: #ecfdf5; padding: 3px 8px; border-radius: 20px;">
                    DEPLOYED
                </div>
            </div>
        `).join('');

        renderPaginationControls(bottomPaginationEl, gitCurrentPage, totalGitPages, (newPage) => {
            gitCurrentPage = newPage;
            renderGitCommits();
            const toolbar = document.getElementById('git-pagination-toolbar');
            if (toolbar) {
                toolbar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        });
    }

    function renderPsiPreviewCategoryDropdown() {
        const selectEl = document.getElementById('psi-preview-cat-select');
        if (!selectEl) return;

        const allItems = [];
        allPsiEditions.forEach(ed => (ed.items || []).forEach(it => allItems.push(it)));

        const categoriesMap = new Map();
        allItems.forEach(u => {
            const cat = u.category || 'Novidades da Plataforma';
            categoriesMap.set(cat, (categoriesMap.get(cat) || 0) + 1);
        });

        const catIcons = {
            'Fórum & Comunidade': '💬',
            'Perfil & Pacientes': '⭐',
            'Consultório & Gestão': '💼',
            'Novidades da Plataforma': '🌟'
        };

        let html = `<option value="all" ${psiPreviewCategory === 'all' ? 'selected' : ''}>Todas as Categorias (${allItems.length})</option>`;
        categoriesMap.forEach((count, cat) => {
            const icon = catIcons[cat] || '✨';
            html += `<option value="${escapeHtml(cat)}" ${psiPreviewCategory === cat ? 'selected' : ''}>${icon} ${escapeHtml(cat)} (${count})</option>`;
        });

        selectEl.innerHTML = html;
        selectEl.onchange = (e) => {
            psiPreviewCategory = e.target.value || 'all';
            psiPreviewPage = 1;
            renderPsiPreview();
        };
    }

    function renderPsiPreview() {
        renderPsiPreviewCategoryDropdown();

        const container = document.getElementById('psi-preview-timeline');
        const pagEl = document.getElementById('psi-preview-pagination');
        if (!container) return;

        const filteredEditions = [];
        const normSearch = normalizeStr(psiPreviewSearch.trim());

        allPsiEditions.forEach(edition => {
            const matchingItems = (edition.items || []).filter(item => {
                const matchCat = psiPreviewCategory === 'all' || item.category === psiPreviewCategory;
                const haystack = normalizeStr(`${item.title || ''} ${item.summary || ''} ${item.category || ''} ${item.impactBadge || ''}`);
                const matchSearch = !normSearch || haystack.includes(normSearch);
                return matchCat && matchSearch;
            });

            if (matchingItems.length > 0) {
                filteredEditions.push({ edition, matchingItems });
            }
        });

        if (filteredEditions.length === 0) {
            if (pagEl) {
                pagEl.style.display = 'none';
                pagEl.innerHTML = '';
            }
            container.innerHTML = `
                <div style="text-align: center; padding: 50px 20px; background: #fff; border-radius: 16px; border: 1.5px dashed #d1d5db;">
                    <span style="font-size: 2.5rem; display: block; margin-bottom: 8px;">🌿</span>
                    <h3 style="color: #1B4332; margin: 0 0 6px;">Nenhuma melhoria nessa visão</h3>
                    <p style="color: #6b7280; font-size: 0.9rem; margin: 0;">Ajuste os filtros ou autorize alterações na aba "Alterações Catalogadas".</p>
                </div>
            `;
            return;
        }

        const totalPages = filteredEditions.length;
        if (psiPreviewPage < 1) psiPreviewPage = 1;
        if (psiPreviewPage > totalPages) psiPreviewPage = totalPages;

        const { edition, matchingItems } = filteredEditions[psiPreviewPage - 1];
        const autoCount = matchingItems.filter(i => i.sourceType === 'auto').length;
        const authCount = matchingItems.filter(i => i.sourceType === 'authorized').length;

        const subcardsHtml = matchingItems.map(item => {
            const theme = getPsiCategoryTheme(item.category || '');
            const isAuto = item.sourceType === 'auto';
            const statusPill = isAuto
                ? `<span style="background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; font-size: 0.72rem; font-weight: 700; padding: 2px 9px; border-radius: 50px;">🤖 Envio Automático</span>`
                : `<span style="background: #dcfce7; color: #166534; border: 1px solid #86efac; font-size: 0.72rem; font-weight: 700; padding: 2px 9px; border-radius: 50px;">✅ Autorizado</span>`;

            return `
                <div class="psi-adjustment-subcard" style="${isAuto ? 'border-left: 3.5px solid #0284c7;' : ''}">
                    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 8px;">
                        <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                            <span style="background: ${theme.bg}; color: ${theme.color}; border: 1px solid ${theme.border}; font-size: 0.74rem; font-weight: 700; padding: 2px 10px; border-radius: 50px;">
                                ${escapeHtml(item.category || 'Novidades da Plataforma')}
                            </span>
                            ${item.impactBadge ? `
                                <span style="background: #fffbeb; color: #b45309; border: 1px solid #fde68a; font-size: 0.74rem; font-weight: 700; padding: 2px 10px; border-radius: 50px;">
                                    ${escapeHtml(item.impactBadge)}
                                </span>
                            ` : ''}
                            ${statusPill}
                        </div>

                        <div style="display: flex; gap: 6px; align-items: center;">
                            <button type="button" onclick="window.openEditChangeModal('${item.id}');" style="background: #fff; color: #1B4332; border: 1px solid #cbd5e1; border-radius: 20px; font-size: 0.73rem; font-weight: 700; padding: 3px 10px; cursor: pointer;">
                                ✏️ Editar Texto
                            </button>
                            <button type="button" onclick="window.togglePsiChangelog('${item.id}', 'cancel', this);" style="background: #fff1f2; color: #b91c1c; border: 1px solid #fecaca; border-radius: 20px; font-size: 0.73rem; font-weight: 700; padding: 3px 10px; cursor: pointer;">
                                🚫 Cancelar
                            </button>
                        </div>
                    </div>

                    <h4 style="color: #1e293b; font-size: 1.05rem; font-weight: 700; margin: 0 0 6px; line-height: 1.4;">
                        ${escapeHtml(item.title)}
                    </h4>
                    <p style="color: #475569; font-size: 0.92rem; line-height: 1.55; margin: 0;">
                        ${escapeHtml(item.summary)}
                    </p>
                    ${item.ctaText ? `
                        <div style="margin-top: 10px;">
                            <span style="display: inline-flex; align-items: center; gap: 6px; background: #f0fdf4; color: #166534; border: 1px solid #bbf7d0; padding: 5px 12px; border-radius: 50px; font-size: 0.78rem; font-weight: 700;">
                                ${escapeHtml(item.ctaText)}
                            </span>
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');

        const scheduleTag = edition.isUpcoming
            ? `<span style="background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; padding: 4px 10px; border-radius: 50px; font-size: 0.75rem; font-weight: 700;">🗓️ Próxima Segunda (Prévia)</span>`
            : `<span style="background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; padding: 4px 10px; border-radius: 50px; font-size: 0.75rem; font-weight: 700;">👁️ Já visível aos Psis</span>`;

        container.innerHTML = `
            <div class="psi-edition-card">
                <div class="psi-edition-dot"></div>
                <div class="psi-edition-header">
                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                        <span class="psi-edition-monday-badge">📅 Lançamentos de Segunda-feira</span>
                        <span class="psi-edition-count-badge">✨ ${matchingItems.length} melhorias (${authCount} autorizadas · ${autoCount} auto)</span>
                        ${scheduleTag}
                    </div>
                    <span style="color: #64748b; font-size: 0.82rem; font-weight: 600;">${escapeHtml(edition.formattedDate || '')}</span>
                </div>

                <h3 style="color: #0f172a; font-size: 1.32rem; font-weight: 800; margin: 0 0 6px;">Compilado de Ajustes da Semana 🚀</h3>
                <p style="color: #64748b; font-size: 0.93rem; line-height: 1.55; margin: 0 0 18px;">
                    Confira os aprimoramentos e novos recursos liberados nesta segunda-feira para apoiar o seu consultório e sua rotina na Yelo:
                </p>

                <div style="display: flex; flex-direction: column; gap: 12px;">
                    ${subcardsHtml}
                </div>
            </div>
        `;

        if (pagEl) {
            if (totalPages <= 1) {
                pagEl.style.display = 'none';
                pagEl.innerHTML = '';
            } else {
                pagEl.style.display = 'flex';
                const badgeLabel = psiPreviewPage === 1 ? 'Mais recente' : 'Edição anterior';
                const numsHtml = Array.from({ length: totalPages }, (_, idx) => idx + 1)
                    .map(p => `<button type="button" class="page-btn ${p === psiPreviewPage ? 'active' : ''}" data-psi-page="${p}">${p}</button>`)
                    .join('');

                pagEl.innerHTML = `
                    <div style="font-size: 0.85rem; color: #475569; font-weight: 600;">
                        Edição ${psiPreviewPage} de ${totalPages} • ${badgeLabel} (${escapeHtml(edition.formattedDate || '')})
                    </div>
                    <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                        <button type="button" class="page-btn" data-psi-page="${psiPreviewPage - 1}" ${psiPreviewPage <= 1 ? 'disabled' : ''}>← Mais recente</button>
                        ${numsHtml}
                        <button type="button" class="page-btn" data-psi-page="${psiPreviewPage + 1}" ${psiPreviewPage >= totalPages ? 'disabled' : ''}>Mais antiga →</button>
                    </div>
                `;
                pagEl.querySelectorAll('button[data-psi-page]:not(:disabled)').forEach(btn => {
                    btn.onclick = () => {
                        const target = Number(btn.getAttribute('data-psi-page'));
                        if (target && target !== psiPreviewPage) {
                            psiPreviewPage = target;
                            renderPsiPreview();
                            container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }
                    };
                });
            }
        }
    }

    function ensureModalsInBody() {
        ['change-detail-modal', 'new-change-modal', 'edit-change-modal'].forEach(id => {
            const all = document.querySelectorAll(`#${id}`);
            if (all.length > 1) {
                for (let i = 0; i < all.length - 1; i++) {
                    all[i].remove();
                }
            }
            const modal = document.getElementById(id);
            if (modal && modal.parentElement !== document.body) {
                document.body.appendChild(modal);
            }
        });
    }

    function lockBodyScroll() {
        const dashboardMain = document.querySelector('.dashboard-main');
        if (dashboardMain) {
            dashboardMain.dataset.prevOverflow = dashboardMain.style.overflow || '';
            dashboardMain.style.setProperty('overflow', 'hidden', 'important');
        }
        document.body.dataset.prevOverflow = document.body.style.overflow || '';
        document.body.style.setProperty('overflow', 'hidden', 'important');
        document.documentElement.style.setProperty('overflow', 'hidden', 'important');
    }

    function unlockBodyScroll() {
        const dashboardMain = document.querySelector('.dashboard-main');
        if (dashboardMain) {
            if (dashboardMain.dataset.prevOverflow) {
                dashboardMain.style.overflow = dashboardMain.dataset.prevOverflow;
            } else {
                dashboardMain.style.removeProperty('overflow');
            }
        }
        if (document.body.dataset.prevOverflow) {
            document.body.style.overflow = document.body.dataset.prevOverflow;
        } else {
            document.body.style.removeProperty('overflow');
        }
        document.documentElement.style.removeProperty('overflow');
    }

    window.openChangeDetail = function(changeId) {
        const item = allChanges.find(c => c.id === changeId);
        if (!item) return;

        ensureModalsInBody();
        const modal = document.getElementById('change-detail-modal');
        if (!modal) return;

        // Preenche campos
        document.getElementById('modal-title').textContent = item.title;
        document.getElementById('modal-date').textContent = `📅 ${formatDate(item.date)}`;
        document.getElementById('modal-author').textContent = `👤 ${item.author || 'Anderson'}`;
        
        const catBadge = document.getElementById('modal-cat-badge');
        catBadge.textContent = item.category;
        catBadge.style.background = `${item.badgeColor || '#3b82f6'}22`;
        catBadge.style.color = item.badgeColor || '#3b82f6';

        const commitBadge = document.getElementById('modal-commit-badge');
        commitBadge.textContent = item.commit ? `#${item.commit}` : 'Deploy';

        const rationaleEl = document.getElementById('modal-rationale');
        rationaleEl.textContent = item.rationale || 'Nenhum racional informado.';

        const descEl = document.getElementById('modal-description');
        descEl.textContent = item.description || item.summary;

        // Listas de Antes e Depois
        const beforeList = document.getElementById('modal-before-list');
        const afterList = document.getElementById('modal-after-list');

        if (item.before && typeof item.before === 'object' && Object.keys(item.before).length > 0) {
            beforeList.innerHTML = Object.entries(item.before).map(([key, val]) => `
                <div style="display: flex; gap: 6px; align-items: flex-start;">
                    <span style="color: #ef4444; font-weight: 800;">•</span>
                    <div><strong>${key.replace(/_/g, ' ')}:</strong> ${val}</div>
                </div>
            `).join('');
        } else {
            beforeList.innerHTML = '<div>Sem dados anteriores registrados.</div>';
        }

        if (item.after && typeof item.after === 'object' && Object.keys(item.after).length > 0) {
            afterList.innerHTML = Object.entries(item.after).map(([key, val]) => `
                <div style="display: flex; gap: 6px; align-items: flex-start;">
                    <span style="color: #10b981; font-weight: 800;">✓</span>
                    <div><strong>${key.replace(/_/g, ' ')}:</strong> ${val}</div>
                </div>
            `).join('');
        } else {
            afterList.innerHTML = '<div>Sem dados posteriores registrados.</div>';
        }

        // Tabela de Métricas para Comparar com Hoje
        const metricsTable = document.getElementById('modal-metrics-table');
        if (item.metricsToCompare && item.metricsToCompare.length > 0) {
            metricsTable.innerHTML = `
                <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 0.88rem;">
                    <thead>
                        <tr style="background: #f1f5f9; color: #475569; font-size: 0.8rem; text-transform: uppercase;">
                            <th style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0;">Indicador / Métrica</th>
                            <th style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0;">Como Era Antes</th>
                            <th style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0;">Como Ficou Depois / Hoje</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${item.metricsToCompare.map(m => `
                            <tr style="border-bottom: 1px solid #f1f5f9;">
                                <td style="padding: 12px 14px; font-weight: 700; color: #1e293b;">${m.name}</td>
                                <td style="padding: 12px 14px; color: #b91c1c; background: #fff5f5;">${m.before}</td>
                                <td style="padding: 12px 14px; color: #15803d; background: #f0fdf4; font-weight: 600;">${m.after}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        } else {
            metricsTable.innerHTML = `<div style="padding: 16px; color: #64748b; font-size: 0.85rem;">Nenhuma métrica quantitativa específica catalogada.</div>`;
        }

        // Arquivos impactados
        const filesList = document.getElementById('modal-files-list');
        if (item.filesChanged && item.filesChanged.length > 0) {
            filesList.innerHTML = item.filesChanged.map(f => `
                <span style="font-family: monospace; font-size: 0.78rem; background: #f1f5f9; color: #334155; padding: 4px 10px; border-radius: 6px; border: 1px solid #e2e8f0; display: inline-flex; align-items: center; gap: 4px;">
                    📄 ${f}
                </span>
            `).join('');
        } else {
            filesList.innerHTML = `<span style="color: #94a3b8; font-size: 0.82rem;">Nenhum arquivo especificado.</span>`;
        }

        // Reseta scroll interno para o topo
        const scrollArea = document.getElementById('modal-scrollable-area');
        if (scrollArea) scrollArea.scrollTop = 0;

        // Trava de scroll no background e exibe com pointer-events garantido
        lockBodyScroll();
        modal.classList.add('active', 'is-visible');
        modal.style.display = 'flex';
        modal.style.pointerEvents = 'auto';
    };

    function closeModal() {
        const modal = document.getElementById('change-detail-modal');
        if (modal) {
            modal.classList.remove('active', 'is-visible');
            modal.style.display = 'none';
            modal.style.pointerEvents = 'none';
        }
        unlockBodyScroll();
    }

    function closeNewChangeModal() {
        const newModal = document.getElementById('new-change-modal');
        if (newModal) {
            newModal.classList.remove('active', 'is-visible');
            newModal.style.display = 'none';
            newModal.style.pointerEvents = 'none';
        }
        unlockBodyScroll();
    }

    function closeEditChangeModal() {
        const editModal = document.getElementById('edit-change-modal');
        if (editModal) {
            editModal.classList.remove('active', 'is-visible');
            editModal.style.display = 'none';
            editModal.style.pointerEvents = 'none';
        }
        unlockBodyScroll();
    }

    window.openEditChangeModal = function(changeId) {
        const item = allChanges.find(c => String(c.id) === String(changeId));
        if (!item) return;

        ensureModalsInBody();
        const modal = document.getElementById('edit-change-modal');
        if (!modal) return;

        document.getElementById('edit-change-id').value = item.id;
        document.getElementById('edit-modal-commit-badge').textContent = item.commit ? `#${item.commit}` : 'Manual';
        document.getElementById('edit-change-title').value = item.title || '';
        document.getElementById('edit-change-category').value = item.category || 'Fórum & Comunidade';
        document.getElementById('edit-change-badge-color').value = item.badgeColor || '#1B4332';
        document.getElementById('edit-change-summary').value = item.summary || '';
        document.getElementById('edit-change-rationale').value = item.rationale || '';

        // Campos para o psicólogo (reaproveita prévia amigável caso ainda não tenha copy salvo)
        let previewItem = null;
        for (const ed of allPsiEditions) {
            const found = (ed.items || []).find(it => String(it.id) === String(item.id));
            if (found) { previewItem = found; break; }
        }

        const isPublished = item.publishedToPsi === true || item.publishedToPsi === 'true';
        document.getElementById('edit-change-published-to-psi').checked = isPublished;
        document.getElementById('edit-change-psi-title').value = item.psiTitle || (previewItem && previewItem.title) || item.title || '';
        document.getElementById('edit-change-psi-category').value = item.psiCategory || (previewItem && previewItem.category) || item.category || 'Novidades da Plataforma';
        document.getElementById('edit-change-impact-badge').value = item.impactBadge || (previewItem && previewItem.impactBadge) || 'Novo Recurso ✨';
        document.getElementById('edit-change-psi-summary').value = item.psiSummary || (previewItem && previewItem.summary) || item.summary || '';

        lockBodyScroll();
        modal.classList.add('active', 'is-visible');
        modal.style.display = 'flex';
        modal.style.pointerEvents = 'auto';
    };

    window.togglePsiChangelog = async function(changeId, actionOrBtn = null, maybeBtn = null) {
        let action = null;
        let btnElement = maybeBtn;
        if (typeof actionOrBtn === 'string') {
            action = actionOrBtn;
        } else if (actionOrBtn && typeof actionOrBtn === 'object') {
            btnElement = actionOrBtn;
        }

        if (btnElement && btnElement.disabled) return;
        if (btnElement) {
            btnElement.disabled = true;
            btnElement.style.opacity = '0.5';
            btnElement.style.pointerEvents = 'none';
        }

        try {
            const token = localStorage.getItem('Yelo_token') || localStorage.getItem('token');
            const headers = {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            };

            let res = null;
            let lastErr = null;

            // Retentativa resiliente para 503 ou breves oscilações de rede
            for (let attempt = 0; attempt < 3; attempt++) {
                try {
                    res = await fetch(`/api/admin/system-changelog/${changeId}/toggle-psi`, {
                        method: 'POST',
                        headers,
                        body: JSON.stringify(action ? { action } : {})
                    });

                    if (res && res.status === 503 && attempt < 2) {
                        await new Promise(r => setTimeout(r, 1000));
                        continue;
                    }
                    if (res && res.ok) break;
                } catch (netErr) {
                    lastErr = netErr;
                    if (attempt < 2) {
                        await new Promise(r => setTimeout(r, 1000));
                        continue;
                    }
                }
            }

            if (!res || !res.ok) {
                const errMsg = res ? `Falha HTTP ${res.status}` : (lastErr ? lastErr.message : 'Falha na conexão com o servidor');
                throw new Error(errMsg);
            }

            const data = await res.json();

            // Invalida cache de sessão e recarrega para refletir fila automática atualizada
            try { sessionStorage.removeItem('yelo_changelog_cache'); } catch(e) {}
            await fetchChangelog(true);

            if (window.showToast) {
                window.showToast(data.message || 'Status atualizado com sucesso!', 'success');
            }
        } catch (err) {
            console.error('Erro ao alternar visibilidade para psicólogos:', err);
            if (window.showToast) {
                window.showToast(`Erro: ${err.message}`, 'error');
            } else {
                alert(`Erro: ${err.message}`);
            }
        } finally {
            if (btnElement) {
                btnElement.disabled = false;
                btnElement.style.opacity = '1';
                btnElement.style.pointerEvents = 'auto';
            }
        }
    };

    // Configuração de Swipe Down para fechar o Bottom Sheet no Mobile
    function setupSwipeDownToClose(modalEl, cardSelector, closeFn) {
        if (!modalEl) return;
        const card = modalEl.querySelector(cardSelector);
        if (!card) return;

        let startY = 0;
        let currentY = 0;
        let isDragging = false;

        const handle = card.querySelector('.bottom-sheet-drag-handle');

        if (handle) {
            handle.addEventListener('touchstart', (e) => {
                if (window.innerWidth > 768) return;
                startY = e.touches[0].clientY;
                isDragging = true;
                card.style.transition = 'none';
            }, { passive: true });

            handle.addEventListener('touchmove', (e) => {
                if (!isDragging) return;
                currentY = e.touches[0].clientY;
                const diff = currentY - startY;
                if (diff > 0) {
                    card.style.transform = `translateY(${diff}px)`;
                }
            }, { passive: true });

            handle.addEventListener('touchend', () => {
                if (!isDragging) return;
                isDragging = false;
                const diff = currentY - startY;
                card.style.transition = 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)';
                if (diff > 75) {
                    card.style.transform = 'translateY(100%)';
                    setTimeout(() => {
                        card.style.transform = '';
                        closeFn();
                    }, 200);
                } else {
                    card.style.transform = 'translateY(0)';
                }
            });
        }
    }

    // Inicialização dos Event Listeners
    function setupEventListeners() {
        // Delegação global no documento para fechamento infalível de modais
        document.addEventListener('click', (e) => {
            // Fechar modal de detalhes
            if (e.target.closest('#btn-close-modal') || e.target.closest('#btn-modal-close-footer')) {
                e.preventDefault();
                e.stopPropagation();
                closeModal();
                return;
            }

            // Fechar modal de novo registro
            if (e.target.closest('#btn-close-new-modal') || e.target.closest('#btn-cancel-new-change')) {
                e.preventDefault();
                e.stopPropagation();
                closeNewChangeModal();
                return;
            }

            // Clique no backdrop transparente/escuro (fora do card)
            const detailModal = document.getElementById('change-detail-modal');
            if (detailModal && (e.target === detailModal)) {
                closeModal();
                return;
            }

            const newModal = document.getElementById('new-change-modal');
            if (newModal && (e.target === newModal)) {
                closeNewChangeModal();
                return;
            }
        });

        const modalOverlay = document.getElementById('change-detail-modal');
        if (modalOverlay) {
            setupSwipeDownToClose(modalOverlay, '#detail-card-container', closeModal);
        }

        // Fechar com tecla ESC
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                closeModal();
                closeNewChangeModal();
            }
        });

        // Seletor de Itens por Página (Catalogadas)
        const selectPerPage = document.getElementById('select-per-page');
        if (selectPerPage) {
            selectPerPage.addEventListener('change', (e) => {
                const val = e.target.value;
                pageSize = val === 'all' ? 'all' : parseInt(val, 10);
                currentPage = 1;
                renderTimeline();
            });
        }

        // Seletor de Itens por Página (Git Commits)
        const gitSelectPerPage = document.getElementById('git-select-per-page');
        if (gitSelectPerPage) {
            gitSelectPerPage.addEventListener('change', (e) => {
                const val = e.target.value;
                gitPageSize = val === 'all' ? 'all' : parseInt(val, 10);
                gitCurrentPage = 1;
                renderGitCommits();
            });
        }

        // Botão de Sincronizar com Git
        const btnSyncGit = document.getElementById('btn-sync-git-changelog');
        if (btnSyncGit) {
            btnSyncGit.addEventListener('click', async () => {
                const icon = document.getElementById('icon-sync-git');
                const text = document.getElementById('text-sync-git');
                btnSyncGit.disabled = true;
                if (icon) icon.style.animation = 'spin 0.8s linear infinite';
                if (text) text.textContent = 'Sincronizando...';

                try {
                    const token = localStorage.getItem('Yelo_token') || localStorage.getItem('token');
                    const res = await fetch('/api/admin/system-changelog/sync', {
                        method: 'POST',
                        headers: {
                            'Authorization': token ? `Bearer ${token}` : '',
                            'Content-Type': 'application/json'
                        }
                    });

                    const resData = await res.json();
                    await fetchChangelog(true);

                    if (window.showToast) {
                        window.showToast(resData.message || 'Sincronização com Git concluída com sucesso!', 'success');
                    } else {
                        alert(resData.message || 'Sincronização com Git concluída!');
                    }
                } catch (syncErr) {
                    console.error('Erro ao sincronizar com git:', syncErr);
                    alert(`Erro na sincronização: ${syncErr.message}`);
                } finally {
                    btnSyncGit.disabled = false;
                    if (icon) icon.style.animation = '';
                    if (text) text.textContent = 'Sincronizar Git';
                }
            });
        }

        // Busca
        const searchInput = document.getElementById('changelog-search');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                searchQuery = e.target.value;
                currentPage = 1;
                renderTimeline();
            });
        }

        // Busca na prévia do psicólogo
        const psiSearchInput = document.getElementById('psi-preview-search-input');
        if (psiSearchInput) {
            psiSearchInput.addEventListener('input', (e) => {
                psiPreviewSearch = e.target.value;
                psiPreviewPage = 1;
                renderPsiPreview();
            });
        }

        // Abas
        const tabBtns = document.querySelectorAll('.tab-btn');
        const tabCataloged = document.getElementById('tab-cataloged-content');
        const tabPsiPreview = document.getElementById('tab-psi-preview-content');
        const tabGit = document.getElementById('tab-git-content');
        const categoryFilterGroup = document.getElementById('category-filter-group');
        const mainSearchWrap = searchInput ? searchInput.parentElement : null;

        tabBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                tabBtns.forEach(b => {
                    b.classList.remove('active');
                    b.style.background = 'transparent';
                    b.style.color = '#6b7280';
                    b.style.boxShadow = 'none';
                });
                btn.classList.add('active');
                btn.style.background = '#fff';
                btn.style.color = '#1B4332';
                btn.style.boxShadow = '0 2px 4px rgba(0,0,0,0.06)';

                const targetTab = btn.getAttribute('data-tab');
                if (tabCataloged) tabCataloged.style.display = targetTab === 'cataloged' ? 'block' : 'none';
                if (tabPsiPreview) tabPsiPreview.style.display = targetTab === 'psi-preview' ? 'block' : 'none';
                if (tabGit) tabGit.style.display = targetTab === 'git' ? 'block' : 'none';
                if (categoryFilterGroup) categoryFilterGroup.style.display = targetTab === 'cataloged' ? 'flex' : 'none';
                if (mainSearchWrap) mainSearchWrap.style.display = targetTab === 'cataloged' ? 'block' : 'none';
            });
        });

        // Modal de Novo Registro
        const btnOpenNew = document.getElementById('btn-open-new-change-modal');
        const newModal = document.getElementById('new-change-modal');
        const btnCloseNew = document.getElementById('btn-close-new-modal');
        const btnCancelNew = document.getElementById('btn-cancel-new-change');
        const formNew = document.getElementById('form-new-change');

        if (btnOpenNew && newModal) {
            btnOpenNew.addEventListener('click', () => {
                ensureModalsInBody();
                lockBodyScroll();
                newModal.classList.add('active', 'is-visible');
                newModal.style.display = 'flex';
                newModal.style.pointerEvents = 'auto';
            });
        }
        if (btnCloseNew && newModal) {
            btnCloseNew.addEventListener('click', closeNewChangeModal);
        }
        if (btnCancelNew && newModal) {
            btnCancelNew.addEventListener('click', closeNewChangeModal);
        }
        if (newModal) {
            setupSwipeDownToClose(newModal, '.modal-content-card', closeNewChangeModal);
        }

        if (formNew) {
            formNew.addEventListener('submit', async (e) => {
                e.preventDefault();
                const submitBtn = document.getElementById('btn-submit-new-change');
                if (submitBtn) {
                    submitBtn.disabled = true;
                    submitBtn.textContent = 'Salvando...';
                }

                const title = document.getElementById('new-change-title').value;
                const category = document.getElementById('new-change-category').value;
                const commit = document.getElementById('new-change-commit').value;
                const summary = document.getElementById('new-change-summary').value;
                const rationale = document.getElementById('new-change-rationale').value;
                const beforeText = document.getElementById('new-change-before').value;
                const afterText = document.getElementById('new-change-after').value;

                try {
                    const token = localStorage.getItem('Yelo_token') || localStorage.getItem('token');
                    const res = await fetch('/api/admin/system-changelog', {
                        method: 'POST',
                        headers: {
                            'Authorization': token ? `Bearer ${token}` : '',
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            title,
                            category,
                            commit,
                            summary,
                            rationale,
                            before: beforeText ? { "regra_anterior": beforeText } : {},
                            after: afterText ? { "nova_regra": afterText } : {}
                        })
                    });

                    if (!res.ok) throw new Error('Falha ao registrar alteração');
                    const result = await res.json();

                    if (window.showToast) window.showToast('Alteração registrada com sucesso!', 'success');
                    closeNewChangeModal();
                    formNew.reset();
                    await fetchChangelog(true);
                } catch (err) {
                    console.error('Erro ao salvar alteração:', err);
                    alert(`Erro ao salvar: ${err.message}`);
                } finally {
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.textContent = 'Salvar Registro';
                    }
                }
            });
        }

        // Configuração do Modal de Edição
        const editModal = document.getElementById('edit-change-modal');
        const btnCloseEdit = document.getElementById('btn-close-edit-modal');
        const btnCancelEdit = document.getElementById('btn-cancel-edit-change');
        const formEdit = document.getElementById('form-edit-change');
        const btnDelete = document.getElementById('btn-delete-change');
        const btnAiGen = document.getElementById('btn-edit-ai-generate');

        if (btnCloseEdit && editModal) btnCloseEdit.addEventListener('click', closeEditChangeModal);
        if (btnCancelEdit && editModal) btnCancelEdit.addEventListener('click', closeEditChangeModal);
        if (editModal) setupSwipeDownToClose(editModal, '.modal-content-card', closeEditChangeModal);

        if (btnAiGen) {
            btnAiGen.addEventListener('click', async () => {
                const changeId = document.getElementById('edit-change-id').value;
                const title = document.getElementById('edit-change-title').value;
                const summary = document.getElementById('edit-change-summary').value;
                const category = document.getElementById('edit-change-category').value;
                const rationale = document.getElementById('edit-change-rationale').value;

                btnAiGen.disabled = true;
                const originalHtml = btnAiGen.innerHTML;
                btnAiGen.innerHTML = '<span>⏳ Gerando...</span>';

                try {
                    const token = localStorage.getItem('Yelo_token') || localStorage.getItem('token');
                    const res = await fetch(`/api/admin/system-changelog/${changeId}/ai-suggest`, {
                        method: 'POST',
                        headers: {
                            'Authorization': token ? `Bearer ${token}` : '',
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ title, summary, category, rationale })
                    });

                    if (!res.ok) throw new Error('Falha ao gerar sugestão com IA');
                    const data = await res.json();
                    if (data.suggestion) {
                        if (data.suggestion.psiTitle) document.getElementById('edit-change-psi-title').value = data.suggestion.psiTitle;
                        if (data.suggestion.psiSummary) document.getElementById('edit-change-psi-summary').value = data.suggestion.psiSummary;
                        if (data.suggestion.psiCategory) document.getElementById('edit-change-psi-category').value = data.suggestion.psiCategory;
                        if (data.suggestion.impactBadge) document.getElementById('edit-change-impact-badge').value = data.suggestion.impactBadge;
                        document.getElementById('edit-change-published-to-psi').checked = true;

                        if (window.showToast) window.showToast('Texto para psicólogos gerado com IA!', 'success');
                    }
                } catch (err) {
                    console.error('Erro na geração com IA:', err);
                    alert('Não foi possível gerar com IA no momento. Tente preencher manualmente.');
                } finally {
                    btnAiGen.disabled = false;
                    btnAiGen.innerHTML = originalHtml;
                }
            });
        }

        if (btnDelete) {
            btnDelete.addEventListener('click', async () => {
                const changeId = document.getElementById('edit-change-id').value;
                if (!confirm('Tem certeza que deseja excluir esta alteração do sistema? Esta ação não pode ser desfeita.')) return;

                btnDelete.disabled = true;
                btnDelete.textContent = 'Excluindo...';

                try {
                    const token = localStorage.getItem('Yelo_token') || localStorage.getItem('token');
                    const res = await fetch(`/api/admin/system-changelog/${changeId}`, {
                        method: 'DELETE',
                        headers: {
                            'Authorization': token ? `Bearer ${token}` : ''
                        }
                    });

                    if (!res.ok) throw new Error('Falha ao excluir alteração');
                    
                    allChanges = allChanges.filter(c => String(c.id) !== String(changeId));
                    try { sessionStorage.removeItem('yelo_changelog_cache'); } catch(e) {}

                    closeEditChangeModal();
                    renderCategoryPills();
                    renderTimeline();
                    if (window.showToast) window.showToast('Alteração excluída com sucesso!', 'success');
                } catch (err) {
                    console.error('Erro ao excluir:', err);
                    alert(`Erro ao excluir: ${err.message}`);
                } finally {
                    btnDelete.disabled = false;
                    btnDelete.textContent = '🗑️ Excluir';
                }
            });
        }

        if (formEdit) {
            formEdit.addEventListener('submit', async (e) => {
                e.preventDefault();
                const submitBtn = document.getElementById('btn-submit-edit-change');
                if (submitBtn) {
                    submitBtn.disabled = true;
                    submitBtn.textContent = 'Salvando...';
                }

                const changeId = document.getElementById('edit-change-id').value;
                const title = document.getElementById('edit-change-title').value;
                const category = document.getElementById('edit-change-category').value;
                const badgeColor = document.getElementById('edit-change-badge-color').value;
                const summary = document.getElementById('edit-change-summary').value;
                const rationale = document.getElementById('edit-change-rationale').value;
                const publishedToPsi = document.getElementById('edit-change-published-to-psi').checked;
                const psiTitle = document.getElementById('edit-change-psi-title').value;
                const psiCategory = document.getElementById('edit-change-psi-category').value;
                const impactBadge = document.getElementById('edit-change-impact-badge').value;
                const psiSummary = document.getElementById('edit-change-psi-summary').value;

                try {
                    const token = localStorage.getItem('Yelo_token') || localStorage.getItem('token');
                    const res = await fetch(`/api/admin/system-changelog/${changeId}`, {
                        method: 'PUT',
                        headers: {
                            'Authorization': token ? `Bearer ${token}` : '',
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            title,
                            category,
                            badgeColor,
                            summary,
                            rationale,
                            publishedToPsi,
                            psiTitle,
                            psiCategory,
                            impactBadge,
                            psiSummary
                        })
                    });

                    if (!res.ok) throw new Error('Falha ao atualizar alteração');
                    const data = await res.json();

                    // Atualiza no array local
                    const index = allChanges.findIndex(c => String(c.id) === String(changeId));
                    if (index !== -1 && data.entry) {
                        allChanges[index] = data.entry;
                    }

                    try { sessionStorage.removeItem('yelo_changelog_cache'); } catch(e) {}

                    closeEditChangeModal();
                    await fetchChangelog(true);

                    if (window.showToast) window.showToast('Alteração salva com sucesso!', 'success');
                } catch (err) {
                    console.error('Erro ao atualizar alteração:', err);
                    alert(`Erro ao atualizar: ${err.message}`);
                } finally {
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.textContent = 'Salvar Alterações';
                    }
                }
            });
        }
    }

    window.fetchChangelog = fetchChangelog;

    // Executa
    ensureModalsInBody();
    setupEventListeners();
    fetchChangelog();
})();
