const { Op } = require('sequelize');
const db = require('../models');
const { SPECIALTY_BY_SLUG } = require('../data/specialtyPages');

function normalizeText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function decodeHtmlAndUnicode(text) {
    if (!text) return '';
    return String(text)
        .replace(/&(?:amp;)?_x([0-9a-fA-F]{4})_/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10)))
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>');
}

function cleanPlainText(raw, maxLen) {
    if (!raw) return '';
    const stripped = decodeHtmlAndUnicode(String(raw).replace(/<[^>]*>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim();
    if (!maxLen || stripped.length <= maxLen) return stripped;
    const sliced = stripped.slice(0, maxLen).replace(/\s+\S*$/, '').trim();
    return (sliced || stripped.slice(0, maxLen).trim()) + '...';
}

function toStringArray(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) {
        return raw.map((item) => String(item || '').trim()).filter(Boolean);
    }
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) return [];
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) {
                    return parsed.map((item) => String(item || '').trim()).filter(Boolean);
                }
            } catch (e) {
                // Fallback abaixo
            }
        }
        return trimmed.split(',').map((item) => item.trim()).filter(Boolean);
    }
    return [];
}

function isPaidSubscriber(psi) {
    if (!psi) return false;
    const isVip = psi.is_exempt === true || String(psi.is_exempt).toLowerCase() === 'true';
    const hasSub = Boolean(psi.subscriptionId) || (parseInt(psi.subscription_payments_count || 0, 10) > 0);
    return isVip || hasSub;
}

function hasValidPlan(psi, now) {
    if (!psi) return false;
    if (isPaidSubscriber(psi)) return true;
    return Boolean(psi.planExpiresAt && new Date(psi.planExpiresAt) > now);
}

function matchesSpecialty(psi, page) {
    const targets = (page.filterValues || []).map(normalizeText);
    if (targets.length === 0) return true;

    let field = [];
    if (page.filterType === 'abordagem') {
        field = toStringArray(psi.abordagens_tecnicas);
    } else if (page.filterType === 'pratica') {
        field = toStringArray(psi.praticas_inclusivas).concat(toStringArray(psi.praticas_vivencias));
    } else if (page.filterType === 'pratica_ou_tema') {
        field = toStringArray(psi.praticas_inclusivas)
            .concat(toStringArray(psi.praticas_vivencias))
            .concat(toStringArray(psi.temas_atuacao));
    } else {
        field = toStringArray(psi.temas_atuacao);
    }

    return field.some((entry) => {
        const normEntry = normalizeText(entry);
        return targets.some((target) => normEntry === target || normEntry.includes(target));
    });
}

function formatPriceLabel(psi) {
    const sessionPrice = Number(psi.valor_sessao_numero);
    if (Number.isFinite(sessionPrice) && sessionPrice > 0) {
        return `R$ ${Math.round(sessionPrice)} / sessão`;
    }
    const monthlyPrice = Number(psi.valor_mensal_numero);
    if (psi.tipo_cobranca === 'mensal' && Number.isFinite(monthlyPrice) && monthlyPrice > 0) {
        return `R$ ${Math.round(monthlyPrice)} / mês`;
    }
    return 'Valor a combinar';
}

function formatModalityLabel(rawModality) {
    const mods = toStringArray(rawModality);
    if (mods.length === 0) return 'Online';
    const hasOnline = mods.some((m) => normalizeText(m).includes('online'));
    const hasPresencial = mods.some((m) => normalizeText(m).includes('presencial'));
    if (hasOnline && hasPresencial) return 'Online e Presencial';
    if (hasPresencial) return 'Presencial';
    return 'Online';
}

function pickCardTags(psi, page) {
    const approaches = toStringArray(psi.abordagens_tecnicas);
    const primaryApproach = approaches[0] || 'Psicologia Clínica';
    const temas = toStringArray(psi.temas_atuacao);
    const praticas = toStringArray(psi.praticas_inclusivas).concat(toStringArray(psi.praticas_vivencias));
    const targets = (page.filterValues || []).map(normalizeText);

    // Garante que a tag inclusiva ou tema correspondente apareça primeiro quando existir
    const matchedPraticas = ['pratica', 'pratica_ou_tema'].includes(page.filterType)
        ? praticas
            .filter((entry) => targets.some((t) => normalizeText(entry).includes(t)))
            .map((entry) => entry.replace('Pessoa não-branca // Prática Antirracista', 'Prática Antirracista').replace(/\s*\/\s*Afirmativa/i, ''))
        : [];

    const sortedTemas = [...temas].sort((a, b) => {
        const aMatch = targets.some((t) => normalizeText(a).includes(t)) ? 0 : 1;
        const bMatch = targets.some((t) => normalizeText(b).includes(t)) ? 0 : 1;
        return aMatch - bMatch;
    });

    const combinedTopics = [];
    [...matchedPraticas, ...sortedTemas].forEach((tag) => {
        if (combinedTopics.length < 3 && tag && !combinedTopics.includes(tag)) {
            combinedTopics.push(tag);
        }
    });

    return {
        abordagem: primaryApproach,
        temas: combinedTopics
    };
}

function selectFairRotation(pool, count, diversifyApproach, clicks30dMap) {
    if (!Array.isArray(pool) || pool.length === 0) return [];

    // Efraimidis-Spirakis: psicólogos pagantes com menos cliques em 30d recebem maior peso de exposição
    const ranked = pool
        .map((psi) => {
            const clicks = clicks30dMap.get(psi.id) || 0;
            const tierWeight = isPaidSubscriber(psi) ? 10.0 : 2.5;
            const weight = tierWeight / (1 + clicks * 0.45);
            const sortKey = -Math.log(Math.max(1e-9, Math.random())) / weight;
            const primaryApproach = toStringArray(psi.abordagens_tecnicas)[0] || '';
            return { psi, sortKey, approachNorm: normalizeText(primaryApproach) };
        })
        .sort((a, b) => a.sortKey - b.sortKey);

    if (!diversifyApproach) {
        return ranked.slice(0, count).map((item) => item.psi);
    }

    const picked = [];
    const seenApproaches = new Set();

    for (const item of ranked) {
        if (picked.length >= count) break;
        if (item.approachNorm && !seenApproaches.has(item.approachNorm)) {
            picked.push(item.psi);
            seenApproaches.add(item.approachNorm);
        }
    }

    for (const item of ranked) {
        if (picked.length >= count) break;
        if (!picked.some((p) => p.id === item.psi.id)) {
            picked.push(item.psi);
        }
    }

    return picked;
}

async function fetchFairSamplePsychologists(page) {
    const now = new Date();
    const allActive = await db.Psychologist.findAll({
        where: {
            status: 'active'
        },
        attributes: [
            'id', 'nome', 'slug', 'crp', 'fotoUrl', 'modalidade',
            'abordagens_tecnicas', 'temas_atuacao', 'praticas_inclusivas',
            'praticas_vivencias', 'valor_sessao_numero', 'valor_mensal_numero',
            'tipo_cobranca', 'bio', 'is_exempt', 'subscriptionId',
            'subscription_payments_count', 'planExpiresAt',
            'google_reviews_data', 'profile_paused'
        ],
        raw: true
    });

    const eligible = allActive.filter((psi) => (
        psi.profile_paused !== true
        && Boolean(psi.slug)
        && Boolean(psi.crp)
        && Boolean(psi.nome)
        && Boolean(psi.fotoUrl && String(psi.fotoUrl).trim())
        && cleanPlainText(psi.bio).length >= 30
        && hasValidPlan(psi, now)
    ));

    const matchedPaid = [];
    const matchedTrial = [];
    const otherPaid = [];

    for (const psi of eligible) {
        const isMatched = matchesSpecialty(psi, page);
        const paid = isPaidSubscriber(psi);
        if (isMatched && paid) matchedPaid.push(psi);
        else if (isMatched) matchedTrial.push(psi);
        else if (paid) otherPaid.push(psi);
    }

    const candidatePool = [...matchedPaid, ...matchedTrial, ...otherPaid];
    const candidateIds = candidatePool.map((p) => p.id);

    const clicks30dMap = new Map();
    const reviewAggMap = new Map();

    if (candidateIds.length > 0) {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

        const [clickRows, reviewRows] = await Promise.all([
            db.WhatsAppClickLog ? db.WhatsAppClickLog.findAll({
                where: {
                    psychologistId: candidateIds,
                    createdAt: { [Op.gte]: thirtyDaysAgo }
                },
                attributes: ['psychologistId'],
                raw: true
            }).catch(() => []) : [],
            db.Review ? db.Review.findAll({
                where: { psychologistId: candidateIds },
                attributes: ['psychologistId', 'rating'],
                raw: true
            }).catch(() => []) : []
        ]);

        for (const row of clickRows) {
            clicks30dMap.set(row.psychologistId, (clicks30dMap.get(row.psychologistId) || 0) + 1);
        }

        for (const row of reviewRows) {
            const agg = reviewAggMap.get(row.psychologistId) || { sum: 0, count: 0 };
            agg.sum += Number(row.rating || 5);
            agg.count += 1;
            reviewAggMap.set(row.psychologistId, agg);
        }
    }

    // Prioriza pool pagante do nicho; completa apenas se houver menos de 3 especialistas
    const picked = [];
    const pushUnique = (items) => {
        for (const item of items) {
            if (picked.length >= 3) break;
            if (!picked.some((p) => p.id === item.id)) picked.push(item);
        }
    };

    const diversify = page.filterType !== 'abordagem';
    pushUnique(selectFairRotation(matchedPaid, 3, diversify, clicks30dMap));
    if (picked.length < 3) pushUnique(selectFairRotation(matchedTrial, 3 - picked.length, diversify, clicks30dMap));
    if (picked.length < 3) pushUnique(selectFairRotation(otherPaid, 3 - picked.length, diversify, clicks30dMap));

    return picked.map((psi) => {
        const dbAgg = reviewAggMap.get(psi.id) || { sum: 0, count: 0 };
        let gmbCount = 0;
        let gmbAvg = 0;

        if (psi.google_reviews_data) {
            const gData = typeof psi.google_reviews_data === 'string'
                ? (() => { try { return JSON.parse(psi.google_reviews_data); } catch (e) { return null; } })()
                : psi.google_reviews_data;
            if (gData) {
                gmbCount = Number(gData.user_ratings_total || gData.total || (Array.isArray(gData.reviews) ? gData.reviews.length : 0)) || 0;
                gmbAvg = Number(gData.rating || 5.0) || 5.0;
            }
        }

        const totalReviews = dbAgg.count + gmbCount;
        const avgRating = totalReviews > 0
            ? ((dbAgg.sum + (gmbCount * gmbAvg)) / totalReviews).toFixed(1)
            : null;

        const tags = pickCardTags(psi, page);

        return {
            slug: psi.slug,
            nome: psi.nome,
            crp: psi.crp,
            foto: psi.fotoUrl || 'https://placehold.co/200x200/1B4332/FFF?text=Psi',
            modalidade: formatModalityLabel(psi.modalidade),
            abordagem: tags.abordagem,
            temas: tags.temas,
            bio: cleanPlainText(psi.bio, 185),
            priceLabel: formatPriceLabel(psi),
            rating: avgRating,
            reviews: totalReviews
        };
    });
}

function countKeywordHits(text, keywords) {
    const norm = normalizeText(text);
    return keywords.reduce((hits, kw) => (norm.includes(normalizeText(kw)) ? hits + 1 : hits), 0);
}

async function fetchMatchedBlogPosts(page) {
    if (!db.Post) return [];
    const posts = await db.Post.findAll({
        where: {
            status: 'published',
            slug: { [Op.ne]: null }
        },
        include: [{
            model: db.Psychologist,
            as: 'autor',
            attributes: ['nome', 'crp'],
            required: false
        }],
        order: [['curtidas', 'DESC'], ['created_at', 'DESC']],
        limit: 40
    }).catch(() => []);

    const scored = posts.map((post) => {
        const plain = post.get({ plain: true });
        const text = `${plain.titulo || ''} ${plain.tags || ''} ${plain.meta_description || ''}`;
        const hits = countKeywordHits(text, page.contentKeywords || []);
        return { post: plain, hits };
    });

    const matched = scored
        .filter((s) => s.hits > 0)
        .sort((a, b) => b.hits - a.hits || (b.post.curtidas || 0) - (a.post.curtidas || 0))
        .map((s) => s.post);

    const chosen = [...matched.slice(0, 3)];
    if (chosen.length < 3) {
        for (const item of scored) {
            if (chosen.length >= 3) break;
            if (!chosen.some((p) => p.id === item.post.id)) chosen.push(item.post);
        }
    }

    return chosen.map((post) => {
        const author = post.autor;
        const byline = author && author.nome && author.crp
            ? `Por Psi. ${author.nome} • CRP ${author.crp}`
            : 'Artigo clínico • Blog Yelo';
        return {
            slug: post.slug,
            titulo: post.titulo,
            excerpt: cleanPlainText(post.meta_description || post.conteudo, 130),
            byline
        };
    });
}

async function fetchMatchedQnaThreads(page) {
    if (!db.Question || !db.Answer) return [];
    const questions = await db.Question.findAll({
        where: {
            status: { [Op.in]: ['answered', 'approved'] },
            slug: { [Op.ne]: null }
        },
        include: [{
            model: db.Answer,
            as: 'answers',
            attributes: ['content'],
            required: true,
            include: [{
                model: db.Psychologist,
                as: 'psychologist',
                attributes: ['nome', 'crp'],
                required: false
            }]
        }],
        order: [['createdAt', 'DESC']],
        limit: 60
    }).catch(() => []);

    const scored = questions.map((question) => {
        const plain = question.get({ plain: true });
        const text = `${plain.title || ''} ${plain.content || ''}`;
        const hits = countKeywordHits(text, page.contentKeywords || []);
        return { question: plain, hits };
    });

    const matched = scored
        .filter((s) => s.hits > 0)
        .sort((a, b) => b.hits - a.hits)
        .map((s) => s.question);

    const chosen = [...matched.slice(0, 3)];
    if (chosen.length < 3) {
        for (const item of scored) {
            if (chosen.length >= 3) break;
            if (!chosen.some((q) => q.id === item.question.id)) chosen.push(item.question);
        }
    }

    return chosen.map((q) => {
        const answers = Array.isArray(q.answers) ? q.answers : [];
        const firstAns = answers[0] || {};
        const firstPsi = firstAns.psychologist;
        let byline = 'Respondida por psicólogos Yelo →';
        if (firstPsi && firstPsi.nome && firstPsi.crp) {
            byline = answers.length > 1
                ? `Psi. ${firstPsi.nome} • CRP ${firstPsi.crp} e colegas`
                : `Psi. ${firstPsi.nome} • CRP ${firstPsi.crp}`;
        }

        return {
            slug: q.slug,
            title: q.title,
            excerpt: cleanPlainText(firstAns.content || q.meta_description || q.content, 130),
            byline
        };
    });
}

async function loadSpecialtyPayload(slug) {
    const page = SPECIALTY_BY_SLUG[slug];
    if (!page) return null;

    const [amostraRotativa, blogPosts, qnaThreads] = await Promise.all([
        fetchFairSamplePsychologists(page),
        fetchMatchedBlogPosts(page),
        fetchMatchedQnaThreads(page)
    ]);

    return {
        page,
        amostraRotativa,
        blogPosts,
        qnaThreads,
        canonicalUrl: `https://www.yelopsi.com.br/${page.slug}`
    };
}

exports.loadSpecialtyPayload = loadSpecialtyPayload;

exports.renderSpecialtyPage = (explicitSlug) => async (req, res, next) => {
    try {
        const slug = explicitSlug || req.params.specialtySlug || String(req.path || '').replace(/^\/+|\/+$/g, '');
        const payload = await loadSpecialtyPayload(slug);
        if (!payload) return next();

        return res.render('especialidade', payload);
    } catch (error) {
        console.error('Erro ao renderizar página de especialidade:', error);
        return next(error);
    }
};

exports.getSpecialtyPageJson = async (req, res) => {
    try {
        const slug = String(req.params.slug || '').replace(/^\/+|\/+$/g, '');
        const payload = await loadSpecialtyPayload(slug);
        if (!payload) {
            return res.status(404).json({ error: 'Especialidade não encontrada.' });
        }

        return res.json({
            page: payload.page,
            amostraRotativa: payload.amostraRotativa,
            blogPosts: payload.blogPosts,
            qnaThreads: payload.qnaThreads
        });
    } catch (error) {
        console.error('Erro ao carregar dados JSON da especialidade:', error);
        return res.status(500).json({ error: 'Erro interno ao carregar especialidade.' });
    }
};
