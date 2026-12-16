// Arquivo: backend/utils/specialtyLinkMatcher.js

const { SPECIALTY_PAGES } = require('../data/specialtyPages');

function normalizeText(raw) {
    return String(raw || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

function stripHtml(raw) {
    return String(raw || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeTagsInput(tags) {
    if (Array.isArray(tags)) return tags.map((t) => String(t || '').trim()).filter(Boolean);
    if (typeof tags === 'string') {
        const trimmed = tags.trim();
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) return parsed.map((t) => String(t || '').trim()).filter(Boolean);
            } catch (_) {}
        }
        return trimmed.split(',').map((t) => t.trim()).filter(Boolean);
    }
    return [];
}

const SPECIALTY_KEYWORDS = {
    'psicologo-ansiedade': [
        'ansiedade', 'ansioso', 'ansiosa', 'panico', 'medo', 'insonia',
        'mente acelerada', 'preocupacao', 'angustia', 'taquicardia', 'alerta'
    ],
    'terapia-de-casal': [
        'casal', 'relacionamento', 'relacionamentos', 'namoro', 'casamento',
        'parceiro', 'parceira', 'ciume', 'ciumes', 'ranco', 'amigo', 'amigos',
        'amizade', 'termino', 'terminos', 'afastamento', 'apego', 'limites'
    ],
    'psicologo-depressao': [
        'depressao', 'depressivo', 'tristeza', 'desanimo', 'vazio', 'apatia',
        'culpa', 'falta de sentido', 'melancolia'
    ],
    'terapia-autoestima': [
        'autoestima', 'autoconhecimento', 'inseguranca', 'insuficiente', 'comparacao',
        'inveja', 'autocritica', 'qualidades', 'amor proprio', 'autenticidade'
    ],
    'psicologo-estresse-burnout': [
        'burnout', 'estresse', 'fadiga', 'fadiga emocional', 'cansaco', 'cansaco mental',
        'esgotamento', 'exaustao', 'sobrecarga', 'trabalho', 'carreira', 'distracoes',
        'sem rumo', 'descansar', 'preguica'
    ],
    'psicanalise-online': [
        'psicanalise', 'inconsciente', 'sonho', 'sonhar', 'sonhos', 'freud',
        'escuta', 'repeticao', 'desejo', 'sintoma'
    ],
    'psicologo-tcc-online': [
        'tcc', 'cognitivo comportamental', 'pensamentos', 'crenca', 'crencas',
        'habito', 'habitos', 'foco', 'procrastinacao', 'distracao'
    ],
    'psicologo-lgbtqiapn-online': [
        'lgbt', 'lgbtq', 'lgbtqiapn', 'gay', 'lesbica', 'bissexual', 'trans',
        'sexualidade', 'identidade de genero', 'preconceito'
    ],
    'terapia-feminista-online': [
        'feminista', 'feminismo', 'mulher', 'mulheres', 'maternidade', 'machismo',
        'carga mental', 'papel de genero'
    ],
    'psicologo-antirracista': [
        'antirracista', 'racismo', 'racial', 'negro', 'negra', 'pretos', 'identidade racial'
    ],
    'psicologo-neurodiversidade-tdah-autismo': [
        'tdah', 'autismo', 'tea', 'neurodiversidade', 'neurodivergente',
        'hiperfoco', 'desatencao', 'distracoes', 'distraio'
    ],
    'terapia-para-traumas': [
        'trauma', 'traumas', 'abuso', 'violencia', 'tept', 'abandono', 'ferida emocional'
    ],
    'terapia-para-luto': [
        'luto', 'perda', 'morte', 'falecimento', 'fim de ciclos', 'ciclo', 'despedida'
    ]
};

const FALLBACK_PRIORITY_SLUGS = [
    'psicologo-ansiedade',
    'terapia-de-casal',
    'psicanalise-online',
    'psicologo-estresse-burnout',
    'terapia-autoestima'
];

const SPECIALTY_PAGE_MAP = new Map(
    SPECIALTY_PAGES.map((page) => [
        page.slug,
        {
            slug: page.slug,
            navLabel: page.navLabel,
            pillLabel: page.pillLabel
        }
    ])
);

function countKeywordMatches(haystack, keywords) {
    if (!haystack) return 0;
    let hits = 0;
    for (const kw of keywords) {
        if (haystack.includes(kw)) hits += 1;
    }
    return hits;
}

/**
 * Seleciona até `limit` LPs de especialidades contextualmente alinhadas ao post ou pergunta
 * para fortalecer a linkagem interna SEO sem poluir os URLs com parâmetros UTM.
 */
function findRelatedSpecialtyPages({ title = '', tags = [], content = '', limit = 3 } = {}) {
    const safeLimit = Math.max(1, Math.min(6, Number(limit) || 3));
    const normTitle = normalizeText(title);
    const normTags = normalizeText(normalizeTagsInput(tags).join(' '));
    const normBody = normalizeText(stripHtml(content).slice(0, 1200));

    const scored = [];
    SPECIALTY_PAGES.forEach((page, originalIdx) => {
        const keywords = SPECIALTY_KEYWORDS[page.slug] || [];
        const score =
            countKeywordMatches(normTitle, keywords) * 4 +
            countKeywordMatches(normTags, keywords) * 3 +
            countKeywordMatches(normBody, keywords);

        if (score > 0) {
            scored.push({
                item: SPECIALTY_PAGE_MAP.get(page.slug),
                score,
                originalIdx
            });
        }
    });

    scored.sort((a, b) => b.score - a.score || a.originalIdx - b.originalIdx);

    const related = [];
    const seen = new Set();

    for (const entry of scored) {
        if (related.length >= safeLimit) break;
        if (entry.item && !seen.has(entry.item.slug)) {
            seen.add(entry.item.slug);
            related.push(entry.item);
        }
    }

    for (const fallbackSlug of FALLBACK_PRIORITY_SLUGS) {
        if (related.length >= safeLimit) break;
        const item = SPECIALTY_PAGE_MAP.get(fallbackSlug);
        if (item && !seen.has(item.slug)) {
            seen.add(item.slug);
            related.push(item);
        }
    }

    return {
        primary: related[0] || null,
        related
    };
}

module.exports = {
    findRelatedSpecialtyPages
};
