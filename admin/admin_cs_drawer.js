window.closeCSDrawer = function() {
    const overlay = document.getElementById('drawer-cs-overlay');
    if (!overlay) return;
    overlay.classList.remove('active');
    const drawerContent = overlay.querySelector('.drawer-content');
    if (drawerContent) {
        setTimeout(() => {
            drawerContent.style.removeProperty('transform');
            drawerContent.style.removeProperty('transition');
        }, 300);
    }
};

function setCSHealthExpanded(expanded, okCount, totalCount) {
    const card = document.getElementById('cs-health-card');
    const toggle = document.getElementById('cs-health-toggle');
    const checksUl = document.getElementById('cs-health-checks');
    const hintEl = document.getElementById('cs-health-hint-text');

    if (card) card.classList.toggle('expanded', !!expanded);
    if (toggle) toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    if (checksUl) checksUl.style.display = expanded ? 'flex' : 'none';
    if (hintEl) {
        if (expanded) {
            hintEl.textContent = 'Ocultar checklist completo';
        } else if (typeof okCount === 'number' && typeof totalCount === 'number' && totalCount > 0) {
            hintEl.textContent = `Ver checklist (${okCount}/${totalCount} concluídos)`;
        } else {
            hintEl.textContent = 'Ver checklist completo';
        }
    }
}

function formatPlanDisplayName(rawPlano) {
    if (!rawPlano) return null;
    const norm = String(rawPlano).trim().toUpperCase();
    if (!norm || norm === 'NENHUM' || norm === 'NULL' || norm === 'NONE') return null;
    const map = {
        ESSENTIAL: 'Essencial',
        ESSENCIAL: 'Essencial',
        CLINICAL: 'Clínico',
        'CLÍNICO': 'Clínico',
        CLINICO: 'Clínico',
        REFERENCE: 'Referência',
        'REFERÊNCIA': 'Referência',
        REFERENCIA: 'Referência',
        SOL: 'Referência'
    };
    if (map[norm]) return map[norm];
    const clean = String(rawPlano).trim();
    return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

function getCSSubscriptionSummary(psy, fullData) {
    const now = new Date();
    const isVip = psy.is_exempt === true;
    const planLabel = formatPlanDisplayName(psy.plano);

    const rawExp = psy.planExpiresAt || fullData?.subscription?.nextDueDate || null;
    const expDate = rawExp ? new Date(rawExp) : null;
    const isPerpetualResidual = !!(!isVip && expDate && !isNaN(expDate.getTime()) && expDate.getFullYear() >= 2090);
    const isEpochExpired = !!(expDate && !isNaN(expDate.getTime()) && expDate.getFullYear() < 2000);
    const hasValidExp = !!(expDate && !isNaN(expDate.getTime()) && !isEpochExpired && !isPerpetualResidual);
    const formattedExpDate = hasValidExp
        ? expDate.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
        : null;

    const payments = Array.isArray(fullData?.payments) ? fullData.payments : [];
    const hasPaidPayments =
        (psy.subscription_payments_count && Number(psy.subscription_payments_count) > 0) ||
        !!psy.firstPaidAt ||
        payments.some((p) => ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(String(p.status || '').toUpperCase()));
    const hasPaidHistory = !!(psy.subscriptionId || fullData?.subscription?.id || fullData?.asaasSubscription?.id || hasPaidPayments);

    if (isVip) {
        return {
            planText: planLabel ? `${planLabel} (VIP)` : 'VIP (Isento)',
            planColor: '#b45309',
            expireLabel: 'Vencimento',
            expireText: 'Vitalício (VIP)',
            expireColor: '#d4af37',
            isExpired: false,
            isTrial: false
        };
    }

    const isExpiredByDate = hasValidExp && expDate <= now;
    const isExpired = psy.status === 'inactive' || isExpiredByDate || isEpochExpired;

    if (psy.status === 'pending' && !hasPaidHistory && !hasValidExp && !isEpochExpired) {
        return {
            planText: 'Nenhum',
            planColor: '#64748b',
            expireLabel: 'Vencimento',
            expireText: '-',
            expireColor: '#64748b',
            isExpired: false,
            isTrial: false
        };
    }

    if (isExpired) {
        let expiredPlanText = 'Expirado';
        if (hasPaidHistory) {
            expiredPlanText = planLabel ? `Expirado (${planLabel})` : 'Expirado';
        } else if (planLabel || hasValidExp || isEpochExpired) {
            expiredPlanText = planLabel ? `Trial Expirado (${planLabel})` : 'Trial Expirado';
        }
        return {
            planText: expiredPlanText,
            planColor: '#ef4444',
            expireLabel: formattedExpDate ? 'Expirou em' : 'Expiração',
            expireText: formattedExpDate || 'Expirado',
            expireColor: '#ef4444',
            isExpired: true,
            isTrial: !hasPaidHistory
        };
    }

    if (psy.status === 'active' && !hasPaidHistory) {
        const diffHours = hasValidExp ? (expDate.getTime() - now.getTime()) / (1000 * 60 * 60) : null;
        return {
            planText: planLabel ? `Trial (${planLabel})` : 'Trial',
            planColor: '#2563eb',
            expireLabel: 'Expira em',
            expireText: formattedExpDate || '-',
            expireColor: diffHours !== null && diffHours <= 48 ? '#d97706' : '#1e293b',
            isExpired: false,
            isTrial: true
        };
    }

    if (psy.status === 'active' && (hasPaidHistory || planLabel)) {
        const cancelSuffix = psy.cancelAtPeriodEnd ? ' (Cancelamento agendado)' : '';
        return {
            planText: `${planLabel || 'Ativo'}${cancelSuffix}`,
            planColor: psy.cancelAtPeriodEnd ? '#d97706' : '#166534',
            expireLabel: psy.cancelAtPeriodEnd ? 'Expira em' : 'Vencimento',
            expireText: formattedExpDate || '-',
            expireColor: '#1e293b',
            isExpired: false,
            isTrial: false
        };
    }

    return {
        planText: planLabel || 'Nenhum',
        planColor: planLabel ? '#1e293b' : '#64748b',
        expireLabel: 'Vencimento',
        expireText: formattedExpDate || '-',
        expireColor: '#64748b',
        isExpired: false,
        isTrial: false
    };
}

window.openCSDrawer = async function(idStr) {
    const API_BASE_URL = window.API_BASE_URL || '';
    const token = localStorage.getItem('Yelo_token');
    
    if (!token) {
        alert('Sessão expirada. Faça login novamente.');
        return;
    }

    try {
        let overlay = document.getElementById('drawer-cs-overlay');
        if (!overlay) {
            const htmlRes = await fetch('admin_cs_drawer.html?v=2.0');
            const htmlText = await htmlRes.text();
            document.body.insertAdjacentHTML('beforeend', htmlText);
            overlay = document.getElementById('drawer-cs-overlay');
            
            // Bind close event once
            const btnClose = document.getElementById('btn-close-cs-drawer');
            if (btnClose) {
                btnClose.addEventListener('click', window.closeCSDrawer);
            }
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) window.closeCSDrawer();
            });

            if (!window.__csDrawerGlobalEventsBound) {
                window.__csDrawerGlobalEventsBound = true;
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape') {
                        const activeOverlay = document.getElementById('drawer-cs-overlay');
                        if (activeOverlay && activeOverlay.classList.contains('active')) {
                            window.closeCSDrawer();
                        }
                    }
                });
                window.addEventListener('vipStatusUpdated', () => {
                    window.closeCSDrawer();
                });
            }

            // Toggle colapsável de Saúde do Perfil (inicia sempre colapsado)
            const healthToggle = document.getElementById('cs-health-toggle');
            if (healthToggle) {
                const toggleHealth = () => {
                    const card = document.getElementById('cs-health-card');
                    const isExpanded = card ? card.classList.contains('expanded') : false;
                    const checksCount = window.__csHealthChecksCount || { ok: 0, total: 0 };
                    setCSHealthExpanded(!isExpanded, checksCount.ok, checksCount.total);
                };
                healthToggle.addEventListener('click', toggleHealth);
                healthToggle.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleHealth();
                    }
                });
            }
            
            // Swipe down APENAS no cabeçalho no Mobile Web (para não bloquear scroll do corpo)
            const drawerContent = overlay.querySelector('.drawer-content');
            const drawerHeader = overlay.querySelector('.drawer-header-mobile');
            let startY = 0, currentY = 0;
            if (drawerHeader && drawerContent) {
                drawerHeader.addEventListener('touchstart', e => {
                    if (window.innerWidth > 768) return;
                    startY = e.touches[0].clientY;
                    currentY = startY;
                    drawerContent.style.setProperty('transition', 'none', 'important');
                }, { passive: true });
                drawerHeader.addEventListener('touchmove', e => {
                    if (window.innerWidth > 768 || startY === 0) return;
                    currentY = e.touches[0].clientY;
                    const diffY = currentY - startY;
                    if (diffY > 0) {
                        drawerContent.style.setProperty('transform', `translateY(${diffY}px)`, 'important');
                        e.preventDefault();
                    }
                }, { passive: false });
                drawerHeader.addEventListener('touchend', () => {
                    if (window.innerWidth > 768 || startY === 0) return;
                    const diffY = currentY - startY;
                    drawerContent.style.setProperty('transition', 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1)', 'important');
                    if (diffY > 80) {
                        window.closeCSDrawer();
                    } else {
                        drawerContent.style.setProperty('transform', 'translateY(0)', 'important');
                        setTimeout(() => {
                            drawerContent.style.removeProperty('transform');
                            drawerContent.style.removeProperty('transition');
                        }, 300);
                    }
                    startY = 0;
                    currentY = 0;
                });
            }
        }

        // Reset Drawer fields temporarily e garante Saúde do Perfil colapsado
        window.__csHealthChecksCount = { ok: 0, total: 0 };
        setCSHealthExpanded(false);
        document.getElementById('cs-name').innerHTML = '<span class="loading-spinner-sm" style="border-width:2px;"></span>';
        document.getElementById('cs-email').textContent = '';
        document.getElementById('cs-phone').textContent = 'Tel: -';
        document.getElementById('cs-crp').textContent = 'CRP: -';
        document.getElementById('cs-date').textContent = 'Desde: -';
        document.getElementById('cs-plan').textContent = '-';
        document.getElementById('cs-plan').style.color = '#1e293b';
        const expireLabelResetEl = document.getElementById('cs-expire-label');
        if (expireLabelResetEl) expireLabelResetEl.textContent = 'Vencimento';
        document.getElementById('cs-expire').textContent = '-';
        document.getElementById('cs-expire').style.color = '#1e293b';
        document.getElementById('cs-health-pct').textContent = '0%';
        document.getElementById('cs-health-bar').style.width = '0%';
        document.getElementById('cs-health-checks').innerHTML = '';
        document.getElementById('cs-actions-container').innerHTML = '';
        const bodyScroll = overlay.querySelector('.drawer-body-scroll');
        if (bodyScroll) bodyScroll.scrollTop = 0;
        
        overlay.classList.add('active');

        // Fetch user data
        const res = await fetch(`${API_BASE_URL}/api/admin/psychologists/${idStr}/full-details`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!res.ok) throw new Error('Falha ao buscar detalhes do psicólogo');
        const data = await res.json();
        window.csDrawerDataCache = data;
        
        // The endpoint returns either { psychologist, blogPosts, ... } or just the psychologist
        const psy = data.psychologist || data;
        
        // Copiar o array de lembretes pendentes da mesma forma que o original fazia
        let pendingReminders = [];
        try {
            pendingReminders = JSON.parse(localStorage.getItem('yelo_psi_pending_reminder') || '[]');
        } catch(e){}

        const imgAvatar = document.getElementById('cs-avatar');
        const fbAvatar = document.getElementById('cs-avatar-fallback');
        if (psy.fotoUrl) {
            imgAvatar.src = psy.fotoUrl; imgAvatar.style.display = 'block'; fbAvatar.style.display = 'none';
        } else {
            imgAvatar.style.display = 'none'; fbAvatar.style.display = 'flex'; fbAvatar.textContent = psy.nome ? psy.nome.charAt(0).toUpperCase() : '?';
        }

        let nameHtml = psy.nome || 'Sem Nome';
        if (psy.status === 'pending' && pendingReminders.includes(String(psy.id))) {
            nameHtml += ' <span class="badge-pending" title="Lembrete Enviado" style="margin-left: 5px; font-size: 0.8rem;">✉️</span>';
        }
        document.getElementById('cs-name').innerHTML = `<span id="name-psy-${psy.id}">${nameHtml}</span>`;

        document.getElementById('cs-email').textContent = psy.email;
        document.getElementById('cs-phone').textContent = `Tel: ${psy.telefone || 'N/A'}`;
        document.getElementById('cs-crp').textContent = `CRP: ${psy.crp || 'N/A'}`;
        document.getElementById('cs-date').textContent = `Desde: ${new Date(psy.createdAt).toLocaleDateString('pt-BR')}`;

        const isVip = psy.is_exempt === true;
        const subSummary = getCSSubscriptionSummary(psy, data);
        const planEl = document.getElementById('cs-plan');
        const expireLabelEl = document.getElementById('cs-expire-label');
        const expireEl = document.getElementById('cs-expire');

        planEl.textContent = subSummary.planText;
        planEl.style.color = subSummary.planColor;
        if (expireLabelEl) expireLabelEl.textContent = subSummary.expireLabel;
        expireEl.textContent = subSummary.expireText;
        expireEl.style.color = subSummary.expireColor;

        const health = calculateProfileHealth(psy);
        const okChecksCount = health.checks.filter(c => c.ok).length;
        window.__csHealthChecksCount = { ok: okChecksCount, total: health.checks.length };

        document.getElementById('cs-health-pct').textContent = `${health.score}%`;
        const bar = document.getElementById('cs-health-bar');
        bar.style.width = `${health.score}%`;
        if (health.score >= 80) bar.style.background = '#10b981';
        else if (health.score >= 50) bar.style.background = '#f59e0b';
        else bar.style.background = '#ef4444';

        const checksUl = document.getElementById('cs-health-checks');
        checksUl.innerHTML = '';
        health.checks.forEach(c => {
            const li = document.createElement('li');
            li.style.display = 'flex'; li.style.justifyContent = 'space-between'; li.style.marginBottom = '5px';
            li.innerHTML = `<span>${c.text}</span> <strong style="color: ${c.ok ? '#10b981' : '#ef4444'};">${c.ok ? '✓' : '✗'}</strong>`;
            checksUl.appendChild(li);
        });
        setCSHealthExpanded(false, okChecksCount, health.checks.length);

        // ACTIONS
        const actionsContainer = document.getElementById('cs-actions-container');
        actionsContainer.innerHTML = '';

        // 1. VIP
        const btnVip = document.createElement('button');
        btnVip.className = 'btn-tabela';
        btnVip.style.width = '100%'; btnVip.style.justifyContent = 'center'; btnVip.style.padding = '12px'; btnVip.style.borderRadius = '50px';
        btnVip.style.background = '#f0fdf4'; btnVip.style.color = '#166534'; btnVip.style.border = '1px solid #bbf7d0';
        btnVip.textContent = isVip ? 'Gerenciar Isenção VIP (Atual: VIP)' : 'Conceder Isenção VIP';
        btnVip.onclick = () => {
            if(window.openVipModal) window.openVipModal({ id: psy.id, nome: psy.nome, is_exempt: isVip, plano: psy.plano });
        };
        actionsContainer.appendChild(btnVip);

        // 1.5 Dossiê
        const btnDossie = document.createElement('button');
        btnDossie.className = 'btn-tabela';
        btnDossie.style.width = '100%'; btnDossie.style.justifyContent = 'center'; btnDossie.style.padding = '12px'; btnDossie.style.borderRadius = '50px';
        btnDossie.style.background = '#f8fafc'; btnDossie.style.color = '#334155'; btnDossie.style.border = '1px solid #cbd5e1';
        btnDossie.innerHTML = 'Ver Dossiê Completo 🗂️';
        btnDossie.onclick = () => {
            if (window.navigateToPage) {
                window.navigateToPage(`admin_detalhes_psicologo.html?id=${psy.id}`);
            } else {
                window.location.href = `admin.html#admin_detalhes_psicologo.html?id=${psy.id}`;
            }
        };
        actionsContainer.appendChild(btnDossie);

        // 2. Perfil
        if (psy.slug) {
            const btnProfile = document.createElement('button');
            btnProfile.className = 'btn-tabela';
            btnProfile.style.width = '100%'; btnProfile.style.justifyContent = 'center'; btnProfile.style.padding = '12px'; btnProfile.style.borderRadius = '50px';
            btnProfile.style.background = '#f0fdf4'; btnProfile.style.color = '#166534'; btnProfile.style.border = '1px solid #bbf7d0';
            btnProfile.innerHTML = 'Ver Perfil Público 🔗';
            btnProfile.onclick = () => window.open(`/${psy.slug}`, '_blank');
            actionsContainer.appendChild(btnProfile);
        }

        // 3. WhatsApp
        if (psy.telefone) {
            const btnZap = document.createElement('button');
            btnZap.className = 'btn-tabela';
            btnZap.style.width = '100%'; btnZap.style.justifyContent = 'center'; btnZap.style.padding = '12px'; btnZap.style.borderRadius = '50px';
            btnZap.style.background = '#e0f2fe'; btnZap.style.color = '#0369a1'; btnZap.style.border = '1px solid #bae6fd';
            btnZap.innerHTML = 'Chamar no WhatsApp 📱';
            btnZap.onclick = async () => {
                const tel = String(psy.telefone).replace(/\D/g, '');
                const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
                
                let whatsappUrl = `https://wa.me/55${tel}`;
                
                if (psy.status === 'pending') {
                    const firstName = psy.nome ? psy.nome.split(' ')[0] : 'Psicólogo(a)';
                    const isNewPricing = typeof window.yeloAdminNewPricingActive === 'boolean'
                        ? window.yeloAdminNewPricingActive
                        : (Date.now() >= Date.parse('2027-01-01T00:00:00-03:00'));
                    const copyTrialText = isNewPricing
                        ? `Passei só para te lembrar que você pode finalizar seu perfil gratuitamente no Plano Comunidade e ativar os *7 dias grátis do Plano Essencial* (mediante cadastro do cartão na assinatura) para começar a receber pacientes!`
                        : `Passei só para te lembrar que os seus 7 dias de teste gratuito (sem precisar cadastrar cartão de crédito) só começam a contar *depois* que o seu perfil estiver completo e a sua página disponível para receber pacientes!`;
                    const copyMsg = `Olá, ${firstName}! Tudo bem? Aqui é o Anderson, da Yelo. 🌿\n\nVi que você deu o primeiro passo e iniciou o seu cadastro na nossa plataforma, mas acabou não finalizando o preenchimento do seu perfil. Eu sei bem que a rotina de atendimentos acaba engolindo o nosso tempo, né? rs\n\n${copyTrialText}\n\nÉ a oportunidade perfeita para você testar na prática como a plataforma te conecta com pacientes direto no seu WhatsApp, lembrando que a gente não cobra nenhuma taxa ou comissão pelas suas sessões.\n\nFalta bem pouco para o seu perfil ficar ativo nas buscas! Para continuar de onde parou, basta entrar na sua conta por aqui:\nhttps://yelopsi.com.br/login\n\nSe precisar de uma mãozinha para preencher a sua bio ou tiver qualquer dúvida, é só me dar um toque respondendo esta mensagem. Sigo super à disposição por aqui!`;
                    
                    const copyToClipboardFallback = (text) => {
                        if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
                        return new Promise((resolve, reject) => {
                            const textArea = document.createElement("textarea");
                            textArea.value = text;
                            textArea.style.position = "fixed"; textArea.style.left = "-999999px";
                            document.body.appendChild(textArea);
                            textArea.focus(); textArea.select();
                            document.execCommand('copy') ? resolve() : reject();
                            textArea.remove();
                        });
                    };

                    try {
                        await copyToClipboardFallback(copyMsg);
                        
                        let pReminders = JSON.parse(localStorage.getItem('yelo_psi_pending_reminder') || '[]');
                        if (!pReminders.includes(String(psy.id))) {
                            pReminders.push(String(psy.id));
                            localStorage.setItem('yelo_psi_pending_reminder', JSON.stringify(pReminders));
                        }
                        const nameEl = document.getElementById(`name-psy-${psy.id}`);
                        if (nameEl && !nameEl.innerHTML.includes('✉️')) {
                            nameEl.innerHTML += '<span class="badge-pending" title="Lembrete Enviado" style="margin-left: 5px; font-size: 0.8rem;">✉️</span>';
                        }
                        
                        if(window.showToast) window.showToast("Mensagem de perfil incompleto copiada!", "success");
                    } catch(e) {
                        console.log("Erro ao copiar", e);
                    }
                    
                    whatsappUrl += `?text=${encodeURIComponent(copyMsg)}`;
                } else if (subSummary.isExpired || (psy.status === 'inactive' && psy.plano && psy.plano !== 'nenhum')) {
                    const firstName = psy.nome ? psy.nome.split(' ')[0] : 'Psicólogo(a)';
                    const currentMonthName = new Date().toLocaleString('pt-BR', { month: 'long' });
                    const rawValor = psy.valor_sessao_numero || psy.valorSessao;
                    const VALOR = rawValor ? parseFloat(rawValor).toFixed(2).replace('.', ',') : '150,00';
                    
                    let X = 0, Y = 0;
                    if (window.csDrawerDataCache && window.csDrawerDataCache.whatsappLogs) {
                        const now = new Date();
                        const currentMonthLogs = window.csDrawerDataCache.whatsappLogs.filter(log => {
                            const logDate = new Date(log.createdAt);
                            return logDate.getMonth() === now.getMonth() && logDate.getFullYear() === now.getFullYear();
                        });
                        X = currentMonthLogs.length;
                        Y = currentMonthLogs.filter(log => log.status === 'fechou' || log.dealClosed === 'yes').length;
                    }
                    let isVoluntaryChurn = true;
                    let asaasReasonText = 'O banco acabou recusando a transação no seu cartão de crédito (geralmente é só limite do mês virando ou bloqueio preventivo do banco para assinaturas).';
                    if (window.csDrawerDataCache && window.csDrawerDataCache.asaasFailedReason) {
                        const billingMode = window.csDrawerDataCache.asaasFailedBillingType === 'PIX' ? 'o pagamento via Pix' : 'a transação no seu cartão de crédito';
                        asaasReasonText = `O sistema acabou não conseguindo processar ${billingMode}. O motivo reportado foi: *"${window.csDrawerDataCache.asaasFailedReason}"*.`;
                        isVoluntaryChurn = false;
                    }

                    let performanceBlock = '';
                    let copyMsg = '';
                    const contatoStr = X === 1 ? 'contato' : 'contatos';
                    const pacienteStr = Y === 1 ? 'paciente novo' : 'pacientes novos';
                    const pacientePotencialStr = X === 1 ? 'contato de paciente' : 'contatos de pacientes';

                    if (isVoluntaryChurn) {
                        if (Y > 0) {
                            performanceBlock = `Antes de mais nada, dei uma olhada nos seus resultados de ${currentMonthName} e fiquei super feliz! Vi que só neste mês você recebeu ${X} ${contatoStr} e conseguiu fechar com ${Y} ${pacienteStr}. 🚀\n\nNo entanto, vi aqui no sistema que você optou por cancelar a sua assinatura e o seu plano não foi renovado.\n\nComo a gente sabe que só com os pacientes novos que você fechou agora em ${currentMonthName} (a R$ ${VALOR} a sessão) a plataforma já se pagou com muita sobra, queria entender o que motivou o seu cancelamento. Foi alguma dificuldade técnica ou algo em que possamos melhorar?`;
                        } else if (X > 0) {
                            performanceBlock = `Antes de mais nada, dei uma olhada nos seus resultados de ${currentMonthName} e vi que você recebeu ${X} ${pacientePotencialStr}! O fluxo está começando a ganhar tração. 🚀\n\nNo entanto, vi aqui no sistema que você optou por cancelar a sua assinatura e o seu plano não foi renovado.\n\nComo você já estava começando a receber potenciais pacientes, queria entender o que motivou o seu cancelamento. Acha que os contatos não estavam no perfil ideal ou teve alguma dificuldade técnica?`;
                        } else {
                            performanceBlock = `Dei uma olhada no seu perfil e vi que ele tem muito potencial para atrair pacientes na plataforma! 🌱\n\nNo entanto, notei que você optou por cancelar a sua assinatura e o seu plano não foi renovado.\n\nQueria entender o que motivou a sua decisão. Faltou algum suporte nosso para te ajudar nas otimizações iniciais do perfil ou teve alguma outra dificuldade? Seu feedback é super importante pra gente!`;
                        }
                        copyMsg = `Olá, ${firstName}! Tudo bem? Aqui é o Anderson da Yelo.\n\n${performanceBlock}\n\nFico no aguardo. Um abraço! 🌿`;
                    } else {
                        if (Y > 0) {
                            performanceBlock = `Antes de mais nada, dei uma olhada nos seus resultados de ${currentMonthName} e fiquei super feliz! Vi que só neste mês você recebeu ${X} ${contatoStr} e conseguiu fechar com ${Y} ${pacienteStr}. 🚀\n\nEu recebi um alerta do nosso sistema hoje informando que a renovação automática da sua assinatura não conseguiu ser processada. ${asaasReasonText}\n\nComo a gente sabe que só com os pacientes novos que você fechou agora em ${currentMonthName} (a R$ ${VALOR} a sessão) a plataforma já se pagou com muita sobra, não quero que o seu perfil saia do ar e você perca o embalo de novos agendamentos que estamos construindo.`;
                        } else if (X > 0) {
                            performanceBlock = `Antes de mais nada, dei uma olhada nos seus resultados de ${currentMonthName} e vi que você recebeu ${X} ${pacientePotencialStr}! O fluxo está começando a ganhar tração. 🚀\n\nNo entanto, recebi um alerta do nosso sistema hoje informando que a renovação automática da sua assinatura não conseguiu ser processada. ${asaasReasonText}\n\nNão quero que o seu perfil saia do ar e você perca os potenciais pacientes que já estão visitando e clicando no seu perfil. A constância é o segredo para fechar novos pacientes.`;
                        } else {
                            performanceBlock = `Dei uma olhada no seu perfil e vi que ele tem muito potencial para atrair pacientes na plataforma! 🌱\n\nNo entanto, recebi um alerta do nosso sistema hoje informando que a renovação automática da sua assinatura não conseguiu ser processada. ${asaasReasonText}\n\nComo o algoritmo de distribuição da plataforma está aprendendo sobre o seu perfil, não quero que você saia do ar agora e perca o histórico que já estamos construindo.`;
                        }
                        copyMsg = `Olá, ${firstName}! Tudo bem? Aqui é o Anderson da Yelo.\n\nEstou passando para te dar um toque rápido sobre a sua assinatura. ${performanceBlock}\n\nPara regularizar e manter seu consultório virtual ativo recebendo pacientes, é só acessar a sua conta na Yelo, ir na aba "Ajustes" > "Assinaturas e Planos" e atualizar o seu cartão ou emitir um novo Pix.\n\nSe precisar de alguma ajuda ou tiver qualquer dificuldade no painel, me dá um alô aqui. Um abraço! 🌿`;
                    }
                    
                    const copyToClipboardFallback = (text) => {
                        if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
                        return new Promise((resolve, reject) => {
                            const textArea = document.createElement("textarea");
                            textArea.value = text;
                            textArea.style.position = "fixed"; textArea.style.left = "-999999px";
                            document.body.appendChild(textArea);
                            textArea.focus(); textArea.select();
                            document.execCommand('copy') ? resolve() : reject();
                            textArea.remove();
                        });
                    };

                    try {
                        await copyToClipboardFallback(copyMsg);
                        
                        let pReminders = JSON.parse(localStorage.getItem('yelo_psi_pending_reminder') || '[]');
                        if (!pReminders.includes(String(psy.id))) {
                            pReminders.push(String(psy.id));
                            localStorage.setItem('yelo_psi_pending_reminder', JSON.stringify(pReminders));
                        }
                        const nameEl = document.getElementById(`name-psy-${psy.id}`);
                        if (nameEl && !nameEl.innerHTML.includes('✉️')) {
                            nameEl.innerHTML += '<span class="badge-pending" title="Mensagem Enviada" style="margin-left: 5px; font-size: 0.8rem;">✉️</span>';
                        }
                        
                        if(window.showToast) window.showToast("Playbook Cartão Recusado copiado!", "success");
                    } catch(e) {
                        console.log("Erro ao copiar", e);
                    }
                    
                    whatsappUrl += `?text=${encodeURIComponent(copyMsg)}`;
                }

                if (isMobile) window.location.href = whatsappUrl;
                else window.open(whatsappUrl, '_blank');
                
                try {
                    fetch(`${API_BASE_URL}/api/admin/psychologists/${psy.id}/analyzed`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
                    });
                } catch(e) {}
                
                // Em vez de remover a linha, apenas atualiza visualmente com o emoji de contatado
                const nameEl = document.getElementById(`name-psy-${psy.id}`);
                if (nameEl && !nameEl.innerHTML.includes('✉️') && !nameEl.innerHTML.includes('📱')) {
                    nameEl.innerHTML += '<span class="badge-pending" title="Contato Realizado" style="margin-left: 5px; font-size: 0.8rem;">📱</span>';
                }
            };
            actionsContainer.appendChild(btnZap);
        }

        // 4. Copiar para Análise (IA)
        const btnCopy = document.createElement('button');
        btnCopy.className = 'btn-tabela';
        btnCopy.id = `btn-analise-${psy.id}`;
        
        let copiedList = JSON.parse(localStorage.getItem('yelo_psi_copied_analysis') || '[]');
        const isCopied = psy.isProfileAnalyzed === true || copiedList.includes(String(psy.id));

        btnCopy.style.width = '100%'; btnCopy.style.justifyContent = 'center'; btnCopy.style.padding = '12px'; btnCopy.style.borderRadius = '50px';
        
        if (isCopied) {
            btnCopy.style.background = '#dcfce7'; btnCopy.style.color = '#166534'; btnCopy.style.border = '1px solid #bbf7d0';
            btnCopy.innerHTML = '✨ Análise Copiada ✅';
        } else {
            btnCopy.style.background = '#fef08a'; btnCopy.style.color = '#b45309'; btnCopy.style.border = '1px solid #fde047';
            btnCopy.innerHTML = '✨ Análise de Perfil (IA)';
        }

        btnCopy.onclick = () => window.gerarAnaliseCS(psy.id);
        actionsContainer.appendChild(btnCopy);
        
        // --- NOVAS AÇÕES (Expirar e Estender) ---
        const btnExpire = document.createElement('button');
        btnExpire.className = 'btn-tabela';
        btnExpire.style.width = '100%'; btnExpire.style.justifyContent = 'center'; btnExpire.style.padding = '12px'; btnExpire.style.borderRadius = '50px';
        btnExpire.style.background = '#fef2f2'; btnExpire.style.color = '#991b1b'; btnExpire.style.border = '1px solid #fecaca';
        btnExpire.style.marginTop = '15px';
        btnExpire.innerHTML = 'Expirar Perfil (Inativo) ⚠️';
        btnExpire.onclick = () => {
            const executeExpire = async () => {
                try {
                    btnExpire.innerHTML = 'Processando...';
                    btnExpire.disabled = true;
                    
                    // Endpoint genérico para atualização de status
                    const res = await fetch(`${API_BASE_URL}/api/admin/psychologists/${psy.id}/status`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                        body: JSON.stringify({ status: 'inactive' })
                    });
                    
                    if (!res.ok) throw new Error('Erro ao expirar perfil. Endpoint inexistente ou erro no servidor.');
                    
                    if(window.showToast) window.showToast("Perfil expirado com sucesso!", "success");
                    else alert('Perfil expirado com sucesso!');
                    setTimeout(() => window.location.reload(), 1500);
                } catch(e) {
                    alert('Aviso: ' + e.message + '\\n\\nO backend precisa ter a rota PUT /api/admin/psychologists/:id/status implementada.');
                    btnExpire.innerHTML = 'Expirar Perfil (Inativo) ⚠️';
                    btnExpire.disabled = false;
                }
            };

            if (window.openConfirmationModal) {
                window.openConfirmationModal('Expirar Perfil', `Tem certeza que deseja marcar o perfil de <strong>${psy.nome}</strong> como INATIVO (Expirado)?`, executeExpire);
            } else {
                if (confirm(`Tem certeza que deseja marcar o perfil de ${psy.nome} como INATIVO (Expirado)?`)) {
                    executeExpire();
                }
            }
        };
        actionsContainer.appendChild(btnExpire);

        const btnExtend = document.createElement('button');
        btnExtend.className = 'btn-tabela';
        btnExtend.style.width = '100%'; btnExtend.style.justifyContent = 'center'; btnExtend.style.padding = '12px'; btnExtend.style.borderRadius = '50px';
        btnExtend.style.background = '#f0fdf4'; btnExtend.style.color = '#166534'; btnExtend.style.border = '1px solid #bbf7d0';
        btnExtend.innerHTML = 'Estender Período Grátis 🎁';
        btnExtend.onclick = () => {
            const executeExtend = async (days = 7) => {
                try {
                    btnExtend.innerHTML = 'Processando...';
                    btnExtend.disabled = true;
                    
                    // Endpoint genérico para estender trial
                    const res = await fetch(`${API_BASE_URL}/api/admin/psychologists/${psy.id}/extend-trial`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                        body: JSON.stringify({ days: parseInt(days) })
                    });
                    
                    if (!res.ok) throw new Error('Erro ao estender período. Endpoint inexistente ou erro no servidor.');
                    
                    if(window.showToast) window.showToast(`Período estendido em ${days} dias!`, "success");
                    else alert(`Período estendido em ${days} dias!`);
                    setTimeout(() => window.location.reload(), 1500);
                } catch(e) {
                    alert('Aviso: ' + e.message + '\\n\\nO backend precisa ter a rota POST /api/admin/psychologists/:id/extend-trial implementada.');
                    btnExtend.innerHTML = 'Estender Período Grátis 🎁';
                    btnExtend.disabled = false;
                }
            };

            if (window.openConfirmationModal) {
                window.openConfirmationModal('Estender Período', `Deseja adicionar <strong>7 dias</strong> extras de período grátis para <strong>${psy.nome}</strong>?`, () => executeExtend(7));
            } else {
                const days = prompt(`Quantos dias extras de período grátis você quer dar para ${psy.nome}?`, '7');
                if (days && !isNaN(days)) {
                    executeExtend(days);
                }
            }
        };
        actionsContainer.appendChild(btnExtend);
        
        // --- CONSULTOR IA (PERFORMANCE) ---
        const btnGenAI = document.getElementById('btn-generate-ai');
        const btnSendAI = document.getElementById('btn-send-ai-whatsapp');
        const aiDiagnosisContainer = document.getElementById('ai-diagnosis-container');
        const aiDiagnosisText = document.getElementById('ai-diagnosis-text');
        const aiCopyText = document.getElementById('ai-copy-text');

        if (btnGenAI) {
            const isChurn = subSummary.isExpired || (psy.status === 'inactive' && psy.planExpiresAt && new Date(psy.planExpiresAt) < new Date());
            const isPayingActive = Boolean(
                psy.status === 'active' &&
                psy.plano !== 'Comunidade' &&
                !psy.is_exempt &&
                !subSummary.isExpired &&
                !subSummary.isTrial &&
                (psy.subscriptionId || Number(psy.subscription_payments_count || 0) > 0)
            );

            // Reset state
            btnSendAI.style.display = 'none';
            aiDiagnosisContainer.style.display = 'none';
            aiCopyText.textContent = '';
            aiDiagnosisText.textContent = '';

            if (!isChurn && !isPayingActive) {
                btnGenAI.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> Apenas para pagantes`;
                btnGenAI.disabled = true;
                btnGenAI.title = 'Usuários em Trial ou isentos não entram neste follow-up (Trial já recebe a primeira sugestão).';
                btnGenAI.onclick = null;
            } else {
                btnGenAI.title = '';
                btnGenAI.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polygon points="10 8 16 12 10 16 10 8"></polygon></svg> ${isChurn ? 'Gerar Resgate de Churn' : 'Gerar Diagnóstico'}`;
                btnGenAI.disabled = false;

            btnGenAI.onclick = async () => {
                btnGenAI.disabled = true;
                btnGenAI.innerHTML = '<span class="loading-spinner-sm" style="width:14px; height:14px; margin-right:5px; border-width:2px; display:inline-block;"></span> Gerando...';
                
                try {
                    const endpoint = isChurn ? 'ai-churn-message' : 'ai-diagnosis';
                    const res = await fetch(`${API_BASE_URL}/api/admin/psychologists/${psy.id}/${endpoint}`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    const data = await res.json();
                    
                    if (!res.ok) throw new Error(data.error || 'Erro na IA');

                    aiDiagnosisContainer.style.display = 'block';
                    aiDiagnosisText.textContent = data.diagnosis || 'Análise de métricas e cálculo de ROI de sessão concluídos. Veja a copy abaixo:';
                    aiCopyText.textContent = data.whatsappCopy;

                    btnGenAI.innerHTML = isChurn ? '✨ Resgate Atualizado' : '✨ Diagnóstico Atualizado';
                    btnGenAI.disabled = false;
                    
                    btnSendAI.style.display = 'inline-flex';
                    btnSendAI.onclick = async () => {
                        let phone = (psy.telefone || '').replace(/\D/g, '');
                        if (phone && phone.length === 11 && !phone.startsWith('55')) phone = '55' + phone;
                        
                        let whatsappUrl = '';
                        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
                        if (isMobile) {
                            whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(data.whatsappCopy)}`;
                        } else {
                            whatsappUrl = `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(data.whatsappCopy)}`;
                        }
                        
                        try {
                            await fetch(`${API_BASE_URL}/api/admin/psychologists/${psy.id}/action-sent`, {
                                method: 'PATCH',
                                headers: {
                                    'Authorization': `Bearer ${token}`,
                                    'Content-Type': 'application/json'
                                },
                                body: JSON.stringify({ actionType: 'low_performance', messageContent: data.whatsappCopy })
                            });
                        } catch(e) {
                            console.warn("Falha ao salvar marcação de low_performance", e);
                        }

                        // Atualiza visualmente com o emoji de contatado
                        const nameEl = document.getElementById(`name-psy-${psy.id}`);
                        if (nameEl && !nameEl.innerHTML.includes('🤖📱')) {
                            nameEl.innerHTML += '<span class="badge-pending" title="Contato IA Realizado" style="margin-left: 5px; font-size: 0.8rem;">🤖📱</span>';
                        }

                        window.open(whatsappUrl, '_blank');
                    };
                } catch (err) {
                    console.error(err);
                    alert('Erro ao gerar diagnóstico: ' + err.message);
                    btnGenAI.disabled = false;
                    btnGenAI.innerHTML = 'Tentar Novamente';
                }
            };
            }
            
            // Auto-trigger removido conforme solicitado: o usuário precisa clicar no botão.
        }
        
    } catch (err) {
        console.error('Erro ao abrir CS Drawer:', err);
        alert('Erro ao carregar detalhes do usuário.');
    }
};

window.gerarAnaliseCS = async function(psiId) {
    const API_BASE_URL = window.API_BASE_URL || '';
    const btn = document.getElementById(`btn-analise-${psiId}`);
    const originalBg = btn ? btn.style.background : '';
    if(btn) { 
        btn.disabled = true; 
        btn.innerHTML = '<span class="loading-spinner-sm" style="width:14px; height:14px; margin-right:5px; border-width:2px; display:inline-block;"></span> Gerando...'; 
    }
    
    try {
        const token = localStorage.getItem('Yelo_token_admin') === 'cookie_auth_active' ? (localStorage.getItem('Yelo_token') || 'cookie_auth_active') : (localStorage.getItem('Yelo_token') || localStorage.getItem('Yelo_token_admin') || '');
        const res = await fetch(`${API_BASE_URL}/api/admin/psychologists/${psiId}/analyze`, {
            headers: { 'Authorization': `Bearer ${token}` },
            credentials: 'include'
        });
        const data = await res.json();
        if(data.message) {
            const copyToClipboardFallback = (text) => {
                if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
                return new Promise((resolve, reject) => {
                    const textArea = document.createElement("textarea");
                    textArea.value = text;
                    textArea.style.position = "fixed"; textArea.style.left = "-999999px";
                    document.body.appendChild(textArea);
                    textArea.focus(); textArea.select();
                    document.execCommand('copy') ? resolve() : reject();
                    textArea.remove();
                });
            };
            
            await copyToClipboardFallback(data.message);

            let currentList = JSON.parse(localStorage.getItem('yelo_psi_copied_analysis') || '[]');
            if (!currentList.includes(String(psiId))) {
                currentList.push(String(psiId));
                localStorage.setItem('yelo_psi_copied_analysis', JSON.stringify(currentList));
            }

            try {
                await fetch(`${API_BASE_URL}/api/admin/psychologists/${psiId}/analyzed`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                    body: JSON.stringify({ isProfileAnalyzed: true })
                });
            } catch (e) {
                console.warn("Falha ao salvar marcação", e);
            }

            const nameEl = document.getElementById(`name-psy-${psiId}`);
            if (nameEl && !nameEl.innerHTML.includes('✅')) {
                nameEl.innerHTML += '<span class="badge-copied" title="Análise Copiada" style="margin-left: 5px; font-size: 0.8rem;">✅</span>';
            }

            if(window.showToast) window.showToast("Análise gerada e copiada com sucesso!", "success");
            else alert("Análise copiada!");

            if(btn) { 
                btn.style.background = '#dcfce7'; 
                btn.style.color = '#166534'; 
                btn.style.border = '1px solid #bbf7d0';
                btn.innerHTML = '✨ Análise Copiada ✅'; 
            }
        } else {
            throw new Error(data.error || "Erro na resposta");
        }
    } catch(e) {
        if(window.showToast) window.showToast(e.message || "Erro ao gerar análise", "error");
        else alert(e.message || "Erro ao gerar análise");
        if(btn) { 
            btn.disabled = false; 
            btn.innerHTML = '✨ Análise de Perfil (IA)'; 
            btn.style.background = originalBg;
        }
    } finally {
        if(btn) btn.disabled = false;
    }
};

function calculateProfileHealth(psy) {
    const checks = [
        { text: 'Foto de Perfil', ok: !!psy.fotoUrl },
        { text: 'Nome de Exibição', ok: !!psy.nome },
        { text: 'Número do CRP', ok: !!(psy.crp && String(psy.crp).length > 3) },
        { text: 'WhatsApp', ok: !!(psy.telefone && String(psy.telefone).length > 8) },
        { text: 'Documento (CPF/CNPJ)', ok: !!(psy.cpf || psy.cnpj || psy.document_number) },
        { text: 'Localização (CEP)', ok: !!psy.cep },
        { text: 'Link Personalizado', ok: !!psy.slug },
        { text: 'Biografia', ok: !!(psy.bio && psy.bio.trim().length >= 10) },
        { text: 'Ano de Início', ok: !!psy.ano_inicio_experiencia },
        { text: 'Valor da Consulta', ok: (psy.valor_sessao_numero !== null && psy.valor_sessao_numero !== undefined) || (psy.valor_mensal_numero !== null && psy.valor_mensal_numero !== undefined) },
        { text: 'Formação Acadêmica', ok: !!psy.formacao_nivel },
        { text: 'Redes Sociais', ok: !!(psy.instagram_url || psy.linkedin_url || psy.tiktok_url || psy.facebook_url || psy.x_url) },
        { text: 'Temas de Atuação', ok: Array.isArray(psy.temas_atuacao) ? psy.temas_atuacao.length > 0 : !!psy.temas_atuacao },
        { text: 'Público-Alvo', ok: Array.isArray(psy.publico_alvo) ? psy.publico_alvo.length > 0 : !!psy.publico_alvo },
        { text: 'Identidade e Inclusão', ok: Array.isArray(psy.praticas_inclusivas) ? psy.praticas_inclusivas.length > 0 : !!psy.praticas_inclusivas },
        { text: 'Gênero', ok: !!psy.genero_identidade },
        { text: 'Abordagens e Técnicas', ok: Array.isArray(psy.abordagens_tecnicas) ? psy.abordagens_tecnicas.length > 0 : !!psy.abordagens_tecnicas },
        { text: 'Modalidade de Atendimento', ok: Array.isArray(psy.modalidade) ? psy.modalidade.length > 0 : !!psy.modalidade },
        { text: 'Turnos Disponíveis', ok: Array.isArray(psy.disponibilidade_periodo) ? psy.disponibilidade_periodo.length > 0 : !!psy.disponibilidade_periodo }
    ];
    const okCount = checks.filter(c => c.ok).length;
    const score = Math.round((okCount / checks.length) * 100);
    return { score, checks };
}
