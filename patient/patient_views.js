/**
 * Arquivo: patient_views.js
 * Responsabilidade: Módulo de UI para gerar os cards HTML modernos do painel do paciente.
 */

window.PatientUI = (function() {
    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function cleanBio(rawText) {
        if (!rawText || typeof rawText !== 'string') return '';
        let text = rawText
            .replace(/<br\s*[\/]?>/gi, ' ')
            .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&_x([0-9a-fA-F]{2,6})_/g, (_, hex) => {
                const code = parseInt(hex, 16);
                return Number.isFinite(code) ? String.fromCharCode(code) : '';
            });
        try {
            const temp = document.createElement('textarea');
            temp.innerHTML = text;
            text = temp.value;
        } catch (e) {}
        return text.replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
    }

    function parseList(raw) {
        if (Array.isArray(raw)) return raw.map(v => String(v || '').trim()).filter(Boolean);
        if (typeof raw === 'string' && raw.trim()) {
            const trimmed = raw.trim();
            if (trimmed.startsWith('[')) {
                try {
                    const parsed = JSON.parse(trimmed);
                    if (Array.isArray(parsed)) return parsed.map(v => String(v || '').trim()).filter(Boolean);
                } catch (_) {}
            }
            return trimmed.split(',').map(v => v.trim()).filter(Boolean);
        }
        return [];
    }

    function formatPrice(pro) {
        const isMensal = pro.tipo_cobranca === 'mensal';
        const raw = isMensal
            ? (pro.valor_mensal_numero || pro.valor_sessao_numero)
            : (pro.valor_sessao_numero || pro.valor_mensal_numero);
        const num = Number(raw);
        if (Number.isFinite(num) && num > 0) {
            return `R$ ${Math.round(num)} / ${isMensal ? 'mês' : 'sessão'}`;
        }
        return 'Valor a combinar';
    }

    function createProCard(pro, isFavorite, formatImageFn) {
        const fotoUrl = formatImageFn(
            pro.fotoUrl || pro.foto,
            'https://placehold.co/200x200/1B4332/FFEE8C?text=Psi'
        );
        const approaches = parseList(pro.abordagens_tecnicas);
        const primaryApproach = approaches[0] || 'Psicologia Clínica';
        const topics = parseList(pro.temas_atuacao || pro.temas).slice(0, 3);
        const bioClean = cleanBio(pro.bio);
        const priceLabel = formatPrice(pro);
        const profileLink = pro.slug ? `/${encodeURIComponent(pro.slug)}` : `/perfil_psicologo.html?id=${encodeURIComponent(pro.id)}`;
        const fav = typeof isFavorite === 'boolean' ? isFavorite : Boolean(pro.isFavorited);

        const heartSvg = fav
            ? '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>'
            : '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>';

        const tagsHtml = [
            `<span class="lp-tag-approach">${escapeHtml(primaryApproach)}</span>`,
            ...topics.map(t => `<span class="lp-tag-topic">${escapeHtml(t)}</span>`)
        ].join('');

        return `
        <article class="match-card lp-psi-card" style="opacity: 1; transform: none; animation: none;" data-profile-link="${escapeHtml(profileLink)}">
            <div class="lp-psi-top" style="align-items: center;">
                <img src="${escapeHtml(fotoUrl)}" alt="${escapeHtml(pro.nome)}" class="lp-psi-photo" style="width: 76px; height: 76px;">
                <div class="lp-psi-id" style="flex: 1; min-width: 0;">
                    <h3 style="margin: 0 0 5px 0;">${escapeHtml(pro.nome || 'Profissional Yelo')}</h3>
                    <span class="lp-psi-crp">✓ CRP ${escapeHtml(pro.crp || 'Ativo')}</span>
                </div>
                <button type="button" class="heart-icon ${fav ? 'favorited' : ''}" data-id="${escapeHtml(pro.id)}" title="${fav ? 'Remover dos favoritos' : 'Salvar nos favoritos'}" aria-label="Favoritar" style="flex-shrink: 0;">
                    ${heartSvg}
                </button>
            </div>

            <div class="lp-psi-tags" style="display: flex;">
                ${tagsHtml}
            </div>

            ${bioClean ? `<p class="lp-psi-bio">${escapeHtml(bioClean)}</p>` : '<div style="flex-grow: 1;"></div>'}

            <div class="lp-psi-foot">
                <div class="lp-psi-foot-top">
                    <div class="lp-psi-price">${escapeHtml(priceLabel)}<small>Combinado direto no WhatsApp</small></div>
                    <a href="${escapeHtml(profileLink)}" class="lp-psi-btn">Ver perfil →</a>
                </div>
                <button type="button" class="btn-whatsapp-match btn-whatsapp-patient" data-id="${escapeHtml(pro.id)}">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                    <span>Chamar no WhatsApp</span>
                </button>
            </div>
        </article>`;
    }

    function createReviewCard(review, formatImageFn) {
        const rating = Math.max(1, Math.min(5, Number(review.rating || 5)));
        const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
        const psy = review.psychologist || {};
        const fotoUrl = formatImageFn
            ? formatImageFn(psy.fotoUrl, 'https://placehold.co/100x100/1B4332/FFEE8C?text=Psi')
            : (psy.fotoUrl || 'https://placehold.co/100x100/1B4332/FFEE8C?text=Psi');
        const profileLink = psy.slug ? `/${encodeURIComponent(psy.slug)}` : '#';
        const dateStr = review.createdAt ? new Date(review.createdAt).toLocaleDateString('pt-BR') : '';

        return `
        <div class="widget" style="padding: 20px; border-radius: 20px; margin-bottom: 14px; border: 1px solid #e5e7eb; background: #fff;">
            <div style="display: flex; align-items: center; gap: 14px; margin-bottom: 12px;">
                <img src="${escapeHtml(fotoUrl)}" alt="${escapeHtml(psy.nome || 'Psicólogo')}" style="width: 54px; height: 54px; border-radius: 50%; object-fit: cover; object-position: center 20%; border: 2px solid #E6F4F1; flex-shrink: 0;">
                <div style="flex: 1; min-width: 0;">
                    <h3 style="margin: 0 0 3px 0; font-size: 1.05rem; color: #1B4332; border: none; padding: 0;">${escapeHtml(psy.nome || 'Profissional Yelo')}</h3>
                    <span style="font-size: 0.82rem; color: #6b7280;">Avaliado em ${escapeHtml(dateStr)}</span>
                </div>
                <span style="color: #f59e0b; font-size: 1rem; font-weight: 700; letter-spacing: 1px;">${stars}</span>
            </div>
            <p style="margin: 0 0 10px 0; color: #374151; font-size: 0.94rem; line-height: 1.55;">
                ${review.comment ? escapeHtml(review.comment) : '<i style="color:#9ca3af;">Nenhum comentário adicionado.</i>'}
            </p>
            ${psy.slug ? `<a href="${escapeHtml(profileLink)}" style="font-size: 0.85rem; font-weight: 700; color: #1B4332; text-decoration: none;">Ver ou editar avaliação no perfil →</a>` : ''}
        </div>`;
    }

    return { createProCard, createReviewCard, escapeHtml, formatPrice };
})();
