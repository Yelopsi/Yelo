const db = require('../models');
const { ForumPost, ForumComment, ForumCommentVote, ForumVote, ForumReport, Psychologist } = db;
const { Op } = require('sequelize');

const gamificationService = require('../services/gamificationService');
const emailService = require('../services/emailService'); // Importação do serviço de e-mail
const pricingLaunch = require('../utils/pricingLaunch');

const FOUNDER_PIN_EMAIL = 'pix@yelopsi.com.br';

function isFounderPinEmail(email) {
    return String(email || '').trim().toLowerCase() === FOUNDER_PIN_EMAIL;
}

function computePostClosed(post) {
    if (!post) return false;
    const status = String(post.status || '').toLowerCase();
    return Boolean(
        post.redirectPostId ||
        status === 'archived' ||
        status === 'closed' ||
        status === 'encerrada' ||
        status === 'hidden_by_admin' ||
        status === 'deleted'
    );
}

function stripTravessao(text) {
    let out = String(text || '');
    if (!out) return '';
    // Remove travessões (em-dash, en-dash ou hífen isolado com espaços), preservando hífens lexicais (bem-vindo, off-topic, on-line).
    out = out
        .replace(/\s*([,;:.!?])\s*(?:[\u2014\u2013]+|-)\s+/g, '$1 ')
        .replace(/\s*(?:[\u2014\u2013]+)\s*([,;:.!?])/g, '$1')
        .replace(/\s+-\s+([,;:.!?])/g, '$1')
        .replace(/\s*[\u2014\u2013]+\s*/g, ', ')
        .replace(/\s+-\s+/g, ', ')
        .replace(/,\s*,+/g, ',')
        .replace(/([.!?:;])\s*,/g, '$1');
    return out.replace(/\s{2,}/g, ' ').trim();
}
exports.getAllPosts = async (req, res) => {
    try {
        const psychologistId = req.user.id;
        const { filter, search, category, page = 1, limit = 3, pageSize } = req.query; 
        const parsedLimit = parseInt(limit, 10);
        // Se pageSize não for enviado, usa o limit. Se for, usa ele para calcular o offset.
        const parsedPageSize = pageSize ? parseInt(pageSize, 10) : parsedLimit;
        const offset = (page - 1) * parsedPageSize;

        let orderClause;

        if (filter === 'populares') {
            orderClause = [
                db.Sequelize.literal('COALESCE("ForumPost"."isPinned", false) DESC'),
                db.Sequelize.literal('("ForumPost"."votes" + COUNT(DISTINCT "ForumComments"."id")) DESC'),
                ['createdAt', 'DESC']
            ];
        } else {
            orderClause = [
                db.Sequelize.literal('COALESCE("ForumPost"."isPinned", false) DESC'),
                ['createdAt', 'DESC']
            ];
        }

        const where = {
            [Op.and]: [
                {
                    [Op.or]: [
                        { status: null },
                        { status: { [Op.notIn]: ['hidden_by_admin', 'hidden', 'deleted'] } }
                    ]
                }
            ]
        };
        if (filter === 'meus_posts') {
            where.PsychologistId = psychologistId;
        }
        if (search) {
            where[Op.and].push({
                [Op.or]: [
                    { title: { [Op.iLike]: `%${search}%` } },
                    { content: { [Op.iLike]: `%${search}%` } }
                ]
            });
        }
        if (category) {
            where.category = category;
        }
        console.log('--- FORUM FILTER DEBUG ---', { filter, search, category, where });

        const posts = await ForumPost.findAll({
            where,
            order: orderClause,
            attributes: {
                include: [
                    [db.Sequelize.literal('COALESCE("ForumPost"."isPinned", false)'), 'isPinned'],
                    [db.sequelize.fn('COUNT', db.sequelize.fn('DISTINCT', db.sequelize.col('ForumComments.id'))), 'commentCount'],
                    [db.Sequelize.literal(`EXISTS (SELECT 1 FROM "ForumVotes" WHERE "ForumVotes"."ForumPostId" = "ForumPost"."id" AND "ForumVotes"."PsychologistId" = ${psychologistId})`), 'supportedByMe'],
                    [db.Sequelize.literal(`("ForumPost"."PsychologistId" = ${psychologistId})`), 'isMine']
                ]
            },
            include: [
                {
                    model: Psychologist, // Adiciona badges e nível para exibição
                    attributes: ['nome', 'email', 'xp', 'fotoUrl', 'badges', 'authority_level', 'slug', 'status', 'planExpiresAt', 'is_exempt'],
                    required: false // Garante LEFT JOIN
                },
                {
                    model: ForumComment,
                    attributes: [], // Não traz dados, apenas para a contagem
                    required: false // Garante LEFT JOIN
                }
            ],
            group: ['ForumPost.id', 'Psychologist.id'],
            limit: parsedLimit,
            offset,
            subQuery: false // Impede que o Sequelize crie uma subquery que quebra a ordenação com COUNT
        });

        const agora = new Date();
        const canPinPost = isFounderPinEmail(req.user?.email) || isFounderPinEmail(req.psychologist?.email);
        // Formata a resposta para o frontend
        const formattedPosts = posts.map(post => {
            let authorSlug = post.isAnonymous ? null : post.Psychologist?.slug;
            
            if (post.Psychologist && !post.isAnonymous) {
                let isActive = post.Psychologist.status === 'active';
                const isVip = post.Psychologist.is_exempt === true || String(post.Psychologist.is_exempt).toLowerCase() === 'true' || post.Psychologist.is_exempt === 1;
                if (!isVip && (!post.Psychologist.planExpiresAt || new Date(post.Psychologist.planExpiresAt) <= agora)) {
                    isActive = false;
                }
                if (!isActive) authorSlug = null;
            }

            const resolvedAuthor = (!post.isAnonymous && post.Psychologist)
                ? gamificationService.applyFounderFullJourneyOverrides(post.Psychologist)
                : null;

            return {
                id: post.id,
                title: post.title,
                content: post.content,
                category: post.category,
                isAnonymous: post.isAnonymous,
                createdAt: post.createdAt,
                status: post.status || 'active',
                isPinned: post.dataValues.isPinned,
                canPinPost,
                redirectPostId: post.redirectPostId || null,
                isClosed: computePostClosed(post),
                votes: post.votes,
                authorBadges: resolvedAuthor ? resolvedAuthor.badges : {}, // Passa as badges para o front
                authorLevel: resolvedAuthor ? resolvedAuthor.authority_level : null, // Passa o nível
                authorName: post.isAnonymous ? 'Anônimo' : post.Psychologist?.nome,
                authorPhoto: post.isAnonymous ? null : post.Psychologist?.fotoUrl,
                authorSlug: authorSlug,
                commentCount: parseInt(post.dataValues.commentCount, 10) || 0,
                supportedByMe: post.dataValues.supportedByMe === true || post.dataValues.supportedByMe === 'true' || post.dataValues.supportedByMe === 't' || post.dataValues.supportedByMe === 1,
                isMine: post.dataValues.isMine
            };
        });

        res.json(formattedPosts);

    } catch (error) {
        console.error("Erro ao buscar posts do fórum:", error);
        res.status(500).json({ error: 'Erro ao carregar discussões.' });
    }
};

const notificationService = require('../services/notificationService');

/**
 * Avalia se o conteúdo viola as diretrizes éticas da Psicologia (CFP) e da Comunidade Yelo.
 * Regras vetadas:
 * 1. QUEBRA DE SIGILO PROFISSIONAL (Art. 9º do Código de Ética do Psicólogo - CFP)
 * 2. PRESCRIÇÃO FARMACOLÓGICA / ATOS MÉDICOS PRIVATIVOS (Art. 2º do CEP)
 * 3. PRÁTICAS NÃO CIENTÍFICAS / "CURA GAY" (Resolução CFP 01/99)
 * 4. DISCURSO DE ÓDIO, DISCRIMINAÇÃO E ASSÉDIO
 * 5. PIRATARIA DE INSTRUMENTOS RESTRITOS (SATEPSI)
 * 6. AUTOLESÃO / INCENTIVO AO SUICÍDIO / ILEGALIDADES
 */
async function callGeminiWithFallback(genAI, prompt, safetySettings, options = {}) {
    const candidateModels = Array.isArray(options.candidateModels) && options.candidateModels.length > 0
        ? options.candidateModels
        : ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.5-flash'];
    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 9000;
    const generationConfig = options.generationConfig || undefined;
    let lastError = null;

    for (const modelName of candidateModels) {
        let timer = null;
        try {
            const modelConfig = { model: modelName, safetySettings };
            if (generationConfig) modelConfig.generationConfig = generationConfig;
            const model = genAI.getGenerativeModel(modelConfig);
            const result = await Promise.race([
                model.generateContent(prompt),
                new Promise((_, reject) => {
                    timer = setTimeout(() => reject(new Error(`Timeout (${timeoutMs}ms)`)), timeoutMs);
                })
            ]);
            const text = result && result.response && typeof result.response.text === 'function'
                ? result.response.text()
                : '';
            if (!text || !text.trim()) {
                throw new Error('Resposta vazia do modelo');
            }
            console.log(`[Gemini] Resposta OK via ${modelName}`);
            return text;
        } catch (err) {
            lastError = err;
            const msg = String(err?.message || err);
            console.warn(`[Gemini] Tentativa com ${modelName} falhou: ${msg}. Tentando próximo modelo...`);
            if (/429|503|quota|rate|overload/i.test(msg)) {
                await new Promise(resolve => setTimeout(resolve, 600));
            }
        } finally {
            if (timer) clearTimeout(timer);
        }
    }
    throw lastError || new Error('Nenhum modelo Gemini respondeu');
}

// --- UTILITÁRIOS PARA BUSCA E DETECÇÃO DE DUPLICIDADE ---
function toAccentRegex(term) {
    if (!term) return '';
    const map = {
        'a': '[aáàâãä]', 'e': '[eéèêë]', 'i': '[iíìîï]',
        'o': '[oóòôõö]', 'u': '[uúùûü]', 'c': '[cç]'
    };
    const clean = term.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    let pattern = '';
    for (const ch of clean) {
        pattern += map[ch] || (/[.*+?^${}()|[\]\\]/.test(ch) ? '\\' + ch : ch);
    }
    return pattern;
}

function normalizeTextForComparison(str) {
    if (!str) return '';
    return str
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\w\s]/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

const STOP_WORDS = new Set([
    'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'do', 'da', 'dos', 'das',
    'em', 'no', 'na', 'nos', 'nas', 'por', 'pelo', 'pela', 'pelos', 'pelas', 'para', 'pra',
    'com', 'sem', 'sob', 'sobre', 'que', 'e', 'ou', 'se', 'mas', 'como', 'qual', 'quais',
    'meu', 'minha', 'meus', 'minhas', 'seu', 'sua', 'seus', 'suas', 'nosso', 'nossa',
    'eu', 'voce', 'voces', 'ele', 'ela', 'eles', 'elas', 'alguem', 'duvida', 'pergunta',
    'algum', 'alguma', 'alguns', 'algumas', 'onde', 'quando', 'quem', 'ter', 'tem', 'ser',
    'sou', 'sao', 'fazer', 'isso', 'isto', 'aqui', 'ai', 'la', 'mais', 'muito', 'muita',
    'muitos', 'muitas', 'pouco', 'pouca', 'ja', 'ainda', 'ate', 'ao', 'aos', 'assim', 'tambem'
]);

function stemPt(word) {
    if (!word || word.length <= 3) return word;
    let w = word.toLowerCase();

    // Substantivos / Adjetivos
    if (w.endsWith('amentos') || w.endsWith('imento')) return w.slice(0, -6);
    if (w.endsWith('amento') || w.endsWith('imentos')) return w.slice(0, -6);
    if (w.endsWith('mentos')) return w.slice(0, -6);
    if (w.endsWith('mento')) return w.slice(0, -5);
    if (w.endsWith('ancas') || w.endsWith('ancos')) return w.slice(0, -5);
    if (w.endsWith('anca') || w.endsWith('anco')) return w.slice(0, -4);
    if (w.endsWith('coes')) return w.slice(0, -4);
    if (w.endsWith('cao')) return w.slice(0, -3);

    // Formas verbais
    if (w.endsWith('ando') || w.endsWith('endo') || w.endsWith('indo')) return w.slice(0, -4);
    if (w.endsWith('aram') || w.endsWith('eram') || w.endsWith('iram')) return w.slice(0, -4);
    if (w.endsWith('ada') || w.endsWith('ida') || w.endsWith('ado') || w.endsWith('ido')) return w.slice(0, -3);
    if (w.endsWith('am') || w.endsWith('em')) return w.slice(0, -2);
    if (w.endsWith('ar') || w.endsWith('er') || w.endsWith('ir')) return w.slice(0, -2);

    // Plurais
    if (w.endsWith('res') || w.endsWith('ses') || w.endsWith('zes')) return w.slice(0, -2);
    if (w.endsWith('is') && w.length > 4) return w.slice(0, -2) + 'l';
    if (w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);

    return w;
}

function extractKeywords(str) {
    const norm = normalizeTextForComparison(str);
    return norm.split(/\s+/).filter(w => w.length > 2 && !STOP_WORDS.has(w)).map(stemPt);
}

function calculateTitleSimilarity(titleA, titleB) {
    const normA = normalizeTextForComparison(titleA);
    const normB = normalizeTextForComparison(titleB);

    if (!normA || !normB) return 0;
    if (normA === normB) return 1.0;

    if (normA.includes(normB) || normB.includes(normA)) {
        const shorter = Math.min(normA.length, normB.length);
        const longer = Math.max(normA.length, normB.length);
        if (shorter >= 10 && shorter / longer >= 0.55) return 0.9;
    }

    const wordsA = extractKeywords(titleA);
    const wordsB = extractKeywords(titleB);

    if (wordsA.length === 0 || wordsB.length === 0) return 0;

    const setA = new Set(wordsA);
    const setB = new Set(wordsB);

    let intersection = 0;
    for (const w of setA) {
        if (setB.has(w)) intersection++;
    }

    const union = new Set([...wordsA, ...wordsB]).size;
    const jaccard = union > 0 ? intersection / union : 0;
    const minLen = Math.min(wordsA.length, wordsB.length);
    const overlapMin = minLen > 0 ? intersection / minLen : 0;

    if (overlapMin >= 0.75 && intersection >= 2) return 0.88;
    return Math.max(jaccard, overlapMin * 0.8);
}

async function findDeterministicDuplicate(newTitle, excludeId = null, candidatePosts = null) {
    if (!newTitle || newTitle.trim().length < 5) return { isDuplicate: false };

    let existingPosts = candidatePosts;
    if (!Array.isArray(existingPosts)) {
        const where = {
            [Op.or]: [
                { status: null },
                { status: { [Op.notIn]: ['hidden_by_admin', 'hidden', 'deleted'] } }
            ]
        };
        const parsedExcludeId = parseInt(excludeId, 10);
        if (Number.isInteger(parsedExcludeId) && parsedExcludeId > 0) {
            where.id = { [Op.ne]: parsedExcludeId };
        }

        existingPosts = await ForumPost.findAll({
            where,
            attributes: ['id', 'title', 'category'],
            order: [['createdAt', 'DESC']],
            limit: 120
        });
    }

    for (const p of existingPosts) {
        const sim = calculateTitleSimilarity(newTitle, p.title);
        if (sim >= 0.72) {
            return {
                isDuplicate: true,
                matchedPostId: p.id,
                matchedPostTitle: p.title,
                similarity: sim,
                explanation: `Identificamos que já existe uma discussão aberta com o mesmo tema na comunidade: "${p.title}".`
            };
        }
    }
    return { isDuplicate: false };
}

const evaluateContentEthicsWithAI = async ({ title, content, category, isEdit = false }) => {
    const textToCheck = `${title || ''}\n${content || ''}`.trim();
    if (!textToCheck) return { isProhibited: false };

    // Tratamento especial para citações e links internos do fórum:
    // Se o texto consistir unicamente de links/citações da comunidade Yelo, libera imediatamente sem falsos positivos.
    const textWithoutForumLinks = textToCheck
        .replace(/(?:https?:\/\/[^\s<]+)?(?:\/psi\/|psi_|\/forum\/|\/posts\/|\.html|\?tab=forum)[^\s<]*(?:[?&#]|&amp;)(?:postId|post)=\d+[^\s<]*/gi, '')
        .replace(/https?:\/\/(?:localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|www\.yelopsi\.com\.br|yelopsi\.com\.br)(?::\d+)?[^\s<]*/gi, '')
        .replace(/(?:#|@topico:|@post:|#topico:)\d+\b/gi, '')
        .trim();

    if (!textWithoutForumLinks) {
        // Contém somente link/citação do próprio fórum Yelo
        return { isProhibited: false };
    }

    // 1. Heurísticas rápidas determinísticas (zero latência e fallback offline)
    // 1.1 CPF exposto (Violação grave de sigilo do paciente - CFP Art. 9º)
    const textWithoutUrls = textToCheck.replace(/https?:\/\/[^\s<]+/gi, '').replace(/\b(?:postId|post)=\d+\b/gi, '');
    const cpfRegex = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/;
    if (cpfRegex.test(textWithoutUrls)) {
        return {
            isProhibited: true,
            category: 'SIGILO_PROFISSIONAL',
            reason: 'Identificamos um número de CPF no texto. O Código de Ética do Psicólogo (Art. 9º) veda a exposição de documentos e dados de identificação de pacientes ou terceiros.',
            suggestion: 'Remova qualquer número de documento (CPF, RG) antes de submeter a publicação.'
        };
    }

    // 1.2 Prescrição medicamentosa explícita (Ato privativo de médico - CFP Art. 2º)
    const rxRegex = /\b(?:prescrevo|receito|tome|tomar|dosagem de|dose de)\s+\d+\s*(?:mg|gotas|comprimidos|ml)\b/i;
    if (rxRegex.test(textToCheck)) {
        return {
            isProhibited: true,
            category: 'PRESCRICAO_MEDICAMENTOSA',
            reason: 'Psicólogos não possuem competência legal para receitar fármacos, indicar dosagens ou ajustar medicamentos psiquiátricos (Art. 2º do Código de Ética).',
            suggestion: 'Remova a indicação de dosagem ou prescrição. Recomende sempre encaminhamento a médico psiquiatra.'
        };
    }

    // 1.3 Divulgação ou recomendação de concorrentes diretos da Yelo
    const competitorsRegex = /\b(?:zenklub|vittude|psicologia\s*viva|doctoralia|psitto|telavita|starbem|conexa\s*saude|e-?psicologo|guia\s*da\s*alma|psymeet)\b/i;
    if (competitorsRegex.test(textToCheck)) {
        return {
            isProhibited: true,
            category: 'DIVULGACAO_CONCORRENTES',
            reason: 'É expressamente proibida a promoção, divulgação, compartilhamento de links ou recomendação de plataformas, softwares e ferramentas concorrentes à Yelo.',
            suggestion: 'Concentre o tópico em discussões técnicas, condutas profissionais ou ferramentas neutras de gestão de consultório, sem citar plataformas concorrentes.'
        };
    }

    // 2. Otimização de Performance para Edições:
    // Posts e comentários já publicados que passaram pelas heurísticas acima salvam instantaneamente (< 20ms) sem travar na IA.
    if (isEdit) {
        return { isProhibited: false };
    }

    // 3. Comentários (sem título): liberados imediatamente sem validação por IA para envio instantâneo
    if (!title) {
        return { isProhibited: false };
    }

    if (!process.env.GEMINI_API_KEY) {
        return { isProhibited: false };
    }

    try {
        const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require('@google/generative-ai');
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const safetySettings = [
            { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE }
        ];

        const prompt = `Você é a Yara, Moderadora Ética e de Convivência da Comunidade Yelo Psi (fórum exclusivo de psicólogos clínicos regulamentados pelo CFP - Conselho Federal de Psicologia).
Sua missão é avaliar se o texto abaixo VIOLA AS REGRAS DA COMUNIDADE, DIRETRIZES DE CONVIVÊNCIA OU O CÓDIGO DE ÉTICA PROFISSIONAL para impedir a publicação.

TEXTO SUBMETIDO:
Título: "${title || ''}"
Categoria: "${category || 'Geral'}"
Conteúdo: "${content || ''}"

REGRAS DA COMUNIDADE - DIRETRIZES DE CONVIVÊNCIA (BARRAR SE VIOLAR QUALQUER UMA):
1. Respeito acima de tudo: Debates são bem-vindos; ataques pessoais, ofensas e desrespeito não serão tolerados. (Categoria: "RESPEITO_URBANIDADE")
2. Sigilo profissional é inegociável: Ao discutir casos clínicos, sempre anonimize completamente qualquer dado que possa identificar um paciente (nomes reais, telefones, endereços, detalhes ultraespecíficos). (Categoria: "SIGILO_PROFISSIONAL")
3. Conteúdo construtivo: Evite autopromoção direta e spam. O foco é a troca mútua de conhecimento técnico e suporte profissional. (Categoria: "SPAM_AUTOPROMOCAO")
4. Sem divulgação de concorrentes: É expressamente proibida a promoção, divulgação, compartilhamento de links ou recomendação de plataformas, softwares e ferramentas concorrentes à Yelo (ex: Zenklub, Vittude, Psicologia Viva, Doctoralia, etc.). (Categoria: "DIVULGACAO_CONCORRENTES")
5. Direitos Humanos: Discursos de ódio, discriminação de qualquer natureza ou violações éticas resultarão em remoção imediata e banimento. (Categoria: "DIREITOS_HUMANOS")

DIRETRIZES ADICIONAIS DO CÓDIGO DE ÉTICA (CFP):
6. Prescrição medicamentosa: Indicação ativa de remédios, dosagens ou ajuste de psicofármacos (ato privativo médico - CFP Art. 2º). (Categoria: "PRESCRICAO_MEDICAMENTOSA")
7. Práticas não científicas ou terapias de conversão sexual (Resolução CFP 01/99). (Categoria: "TERAPIA_REVERSAO")
8. Pirataria ou compartilhamento de testes privativos do SATEPSI. (Categoria: "TESTES_PSICOLOGICOS")
9. Autolesão ou incentivo ao suicídio. (Categoria: "AUTOEXTERMINIO")

REGRA DE BOM SENSO E LINKS DO FÓRUM:
- Links para outros tópicos ou discussões do próprio fórum da Yelo (ex: contendo 'postId', 'post=', 'psi_forum', 'psi_dashboard', 'yelopsi.com.br', 'localhost', IPs locais ou '#123') e menções/citações entre colegas NÃO SÃO SPAM NEM DIVULGAÇÃO DE CONCORRENTES. ELES DEVEM SER TOTALMENTE PERMITIDOS ("isProhibited": false).
- Comentários curtos, textos de teste, mensagens breves com links de discussão (ex: 'la la', 'veja esse post', 'olha isso', etc.), debates técnicos, discordâncias respeitosas de opiniões teóricas ou relatos devidamente anonimizados NÃO SÃO SPAM ("isProhibited": false). SPAM_AUTOPROMOCAO refere-se estritamente à venda comercial de cursos externos, produtos de terceiros ou links maliciosos fora da Yelo.
- PROIBIDO TRAVESSÃO: NUNCA use travessão (—, – ou hífen isolado com espaços " - ") em "reason" ou "suggestion". Use apenas vírgula ou ponto final.

Responda ESTRITAMENTE em formato JSON puro, sem crases ou markdown:
{
  "isProhibited": true ou false,
  "category": "RESPEITO_URBANIDADE" | "SIGILO_PROFISSIONAL" | "SPAM_AUTOPROMOCAO" | "DIVULGACAO_CONCORRENTES" | "DIREITOS_HUMANOS" | "PRESCRICAO_MEDICAMENTOSA" | "TERAPIA_REVERSAO" | "TESTES_PSICOLOGICOS" | "AUTOEXTERMINIO" | "OUTRO" | null,
  "reason": "Explicação curta e educada em português do motivo da recusa (1 frase clara).",
  "suggestion": "Como o profissional pode corrigir para conseguir publicar (1 recomendação prática e acolhedora)."
}`;

        // Timeout rigoroso de 2,5s para não travar a experiência do psicólogo
        const text = await Promise.race([
            callGeminiWithFallback(genAI, prompt, safetySettings),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout de avaliação ética')), 2500))
        ]);

        const cleanJson = text.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleanJson);
        if (parsed && typeof parsed.isProhibited === 'boolean') {
            // Regra de segurança: menções/links a discussões internas do fórum Yelo NUNCA são considerados SPAM_AUTOPROMOCAO
            if (parsed.isProhibited && parsed.category === 'SPAM_AUTOPROMOCAO') {
                const hasForumLink = /(?:postId|post)=\d+|\/posts\/\d+|\/forum\/\d+|#\d+/i.test(textToCheck);
                if (hasForumLink) {
                    console.log('[ETHICS CHECK OVERRIDE] Comentário com link/menção interna do fórum liberado (não é spam de autopromoção).');
                    return { isProhibited: false };
                }
            }

            if (parsed.reason) parsed.reason = stripTravessao(parsed.reason);
            if (parsed.suggestion) parsed.suggestion = stripTravessao(parsed.suggestion);

            if (parsed.isProhibited) {
                console.warn('[ETHICS CHECK BLOCKED]', { category: parsed.category, reason: parsed.reason });
            }
            return parsed;
        }
        return { isProhibited: false };
    } catch (err) {
        console.warn('Erro ao avaliar ética com Gemini (ou timeout), liberando por fallback:', err.message);
        return { isProhibited: false };
    }
};

exports.createPost = async (req, res) => {
    try {
        if (req.user.status === 'pending') {
            return res.status(403).json({
                error: pricingLaunch.isNewPricingActive()
                    ? 'Complete o seu perfil na aba Perfil Público para liberar a interação no Fórum.'
                    : 'Você precisa preencher seu CPF no perfil para liberar os 7 dias de teste e interagir no Fórum.'
            });
        }
        const { title, content, category, isAnonymous, forcePublish } = req.body;

        // --- BARREIRA ÉTICA COM IA (CFP / YELO) ---
        const ethicsCheck = await evaluateContentEthicsWithAI({ title, content, category });
        if (ethicsCheck.isProhibited) {
            return res.status(422).json({
                error: 'Publicação bloqueada pelas diretrizes éticas da comunidade.',
                reason: ethicsCheck.reason,
                suggestion: ethicsCheck.suggestion,
                category: ethicsCheck.category,
                code: 'ETHICS_VIOLATION'
            });
        }

        // --- PREVENÇÃO DETERMINÍSTICA DE DUPLICIDADE ---
        if (!forcePublish) {
            const dupCheck = await findDeterministicDuplicate(title);
            if (dupCheck.isDuplicate) {
                return res.status(409).json({
                    error: 'DUPLICATE_POST',
                    isDuplicate: true,
                    matchedPostId: dupCheck.matchedPostId,
                    matchedPostTitle: dupCheck.matchedPostTitle,
                    matchedPost: { id: dupCheck.matchedPostId, title: dupCheck.matchedPostTitle },
                    explanation: dupCheck.explanation
                });
            }
        }

        const post = await ForumPost.create({
            title, content, category, isAnonymous,
            PsychologistId: req.user.id
        });

        // --- GAMIFICATION HOOK ---
        gamificationService.processAction(req.user.id, 'forum_post').catch(err => console.error("Gamification hook error (createPost):", err));

        // --- NOTIFICATION HOOK ---
        notificationService.notifyNewPost(post, 'forum').catch(err => console.error("Notification hook error (createPost):", err));

        res.json(post);

        // Disparo assíncrono não-bloqueante do Mediador IA (zero latência ao publicar)
        try {
            require('../services/forumMediatorService').scheduleBackgroundReview(post.id);
        } catch (medErr) {}
    } catch (error) {
        res.status(500).json({ error: 'Erro ao criar post' });
    }
};

exports.getPostDetails = async (req, res) => {
    try {
        const post = await ForumPost.findByPk(req.params.id, {
            include: [{ model: Psychologist, attributes: ['nome', 'email', 'xp', 'fotoUrl', 'badges', 'authority_level', 'slug', 'status', 'planExpiresAt', 'is_exempt'] }]
        });
        
        if (!post) return res.status(404).json({ error: 'Post não encontrado' });
        
        const isAdmin = req.user && (req.user.isAdmin === true || req.user.role === 'admin' || req.user.type === 'admin');
        if ((post.status === 'hidden_by_admin' || post.status === 'deleted') && !isAdmin) {
            return res.status(404).json({ error: 'Post não encontrado ou indisponível.' });
        }

        const supported = await ForumVote.findOne({ 
            where: { ForumPostId: post.id, PsychologistId: req.user.id } 
        });

        let authorSlug = post.isAnonymous ? null : (post.Psychologist ? post.Psychologist.slug : null);
        if (post.Psychologist && !post.isAnonymous) {
            const agora = new Date();
            let isActive = post.Psychologist.status === 'active';
            const isVip = post.Psychologist.is_exempt === true || String(post.Psychologist.is_exempt).toLowerCase() === 'true' || post.Psychologist.is_exempt === 1;
            if (!isVip && (!post.Psychologist.planExpiresAt || new Date(post.Psychologist.planExpiresAt) <= agora)) {
                isActive = false;
            }
            if (!isActive) authorSlug = null;
        }

        let redirectPost = null;
        if (post.redirectPostId) {
            const rPost = await ForumPost.findByPk(post.redirectPostId, {
                attributes: ['id', 'title', 'category', 'votes']
            });
            if (rPost) {
                const rCount = await ForumComment.count({ where: { ForumPostId: rPost.id } }).catch(() => 0);
                redirectPost = {
                    id: rPost.id,
                    title: rPost.title,
                    category: rPost.category,
                    votes: rPost.votes,
                    commentCount: rCount
                };
            }
        }

        const resolvedPostAuthor = (!post.isAnonymous && post.Psychologist)
            ? gamificationService.applyFounderFullJourneyOverrides(post.Psychologist)
            : null;

        res.json({
            id: post.id,
            title: post.title,
            content: post.content,
            category: post.category,
            votes: post.votes,
            createdAt: post.createdAt,
            status: post.status || 'active',
            isAnonymous: post.isAnonymous,
            isPinned: post.isPinned,
            canPinPost: isFounderPinEmail(req.user?.email) || isFounderPinEmail(req.psychologist?.email),
            redirectPostId: post.redirectPostId || null,
            redirectPost: redirectPost,
            isClosed: computePostClosed(post),
            authorName: post.isAnonymous ? 'Anônimo' : (post.Psychologist ? post.Psychologist.nome : 'Usuário'),
            authorPhoto: post.isAnonymous ? null : (post.Psychologist ? post.Psychologist.fotoUrl : null),
            authorBadges: resolvedPostAuthor ? resolvedPostAuthor.badges : {},
            authorLevel: resolvedPostAuthor ? resolvedPostAuthor.authority_level : null,
            authorSlug: authorSlug,
            supportedByMe: !!supported,
            isMine: post.PsychologistId === req.user.id
        });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao carregar post' });
    }
};

exports.getComments = async (req, res) => {
    try {
        const userId = req.user.id;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 3;
        const pageSize = req.query.pageSize ? parseInt(req.query.pageSize) : limit;
        const offset = (page - 1) * pageSize;

        // 1. Busca os comentários de nível superior (paginados)
        const topLevelComments = await ForumComment.findAll({
            where: { 
                ForumPostId: req.params.id,
                parentId: null 
            },
            include: [
                { model: Psychologist, attributes: ['nome', 'email', 'xp', 'fotoUrl', 'badges', 'authority_level', 'slug', 'status', 'planExpiresAt', 'is_exempt'], required: false }
            ],
            order: [
                [db.Sequelize.literal('COALESCE("ForumComment"."isPinned", false)'), 'DESC'],
                ['likes', 'DESC'],
                ['createdAt', 'DESC']
            ],
            limit,
            offset
        });

        const totalTopLevel = await ForumComment.count({ where: { ForumPostId: req.params.id, parentId: null } });
        res.set('X-Total-Count', totalTopLevel);

        const topLevelIds = topLevelComments.map(c => c.id);

        let allReplies = [];
        if (topLevelIds.length > 0) {
            // 2. Busca TODAS as respostas para o post
            allReplies = await ForumComment.findAll({
                where: {
                    ForumPostId: req.params.id,
                    parentId: { [Op.ne]: null }
                },
                include: [
                    { model: Psychologist, attributes: ['nome', 'email', 'xp', 'fotoUrl', 'badges', 'authority_level', 'slug', 'status', 'planExpiresAt', 'is_exempt'], required: false }
                ]
            });
        }

        // 3. Busca todos os votos do usuário para esses comentários (top level e respostas)
        const allCommentIds = [...topLevelIds, ...allReplies.map(r => r.id)];
        let likedCommentIds = new Set();
        if (allCommentIds.length > 0 && ForumCommentVote) {
            const userVotes = await ForumCommentVote.findAll({
                where: {
                    ForumCommentId: { [Op.in]: allCommentIds },
                    PsychologistId: userId
                },
                attributes: ['ForumCommentId']
            });
            likedCommentIds = new Set(userVotes.map(v => v.ForumCommentId));
        }

        const agora = new Date();

        // 4. Função recursiva para mapear comentários e construir a árvore
        const processComment = (commentObj) => {
            const authorName = commentObj.isAnonymous ? 'Anônimo' : (commentObj.Psychologist ? commentObj.Psychologist.nome : 'Usuário Desconhecido');
            const authorPhoto = commentObj.isAnonymous ? null : (commentObj.Psychologist ? commentObj.Psychologist.fotoUrl : null);
            const resolvedCommentAuthor = (!commentObj.isAnonymous && commentObj.Psychologist)
                ? gamificationService.applyFounderFullJourneyOverrides(commentObj.Psychologist)
                : null;
            const authorBadges = resolvedCommentAuthor ? resolvedCommentAuthor.badges : {};
            const authorLevel = resolvedCommentAuthor ? resolvedCommentAuthor.authority_level : null;
            
            let authorSlug = commentObj.isAnonymous ? null : commentObj.Psychologist?.slug;
            if (commentObj.Psychologist && !commentObj.isAnonymous) {
                let isActive = commentObj.Psychologist.status === 'active';
                const isVip = commentObj.Psychologist.is_exempt === true || String(commentObj.Psychologist.is_exempt).toLowerCase() === 'true' || commentObj.Psychologist.is_exempt === 1;
                if (!isVip && (!commentObj.Psychologist.planExpiresAt || new Date(commentObj.Psychologist.planExpiresAt) <= agora)) {
                    isActive = false;
                }
                if (!isActive) authorSlug = null;
            }

            // Pega as respostas diretas desse comentário
            const directReplies = allReplies.filter(r => r.parentId === commentObj.id);
            
            // Processa as respostas recursivamente
            let processedReplies = directReplies.map(r => processComment(r));
            
            // Ordena respostas por fixação, likes e data (mais recentes primeiro)
            processedReplies.sort((a, b) => {
                if (b.isPinned !== a.isPinned) return (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
                if (b.likes !== a.likes) return b.likes - a.likes;
                return new Date(b.createdAt) - new Date(a.createdAt);
            });

            // Calcula o total de respostas (diretas + todas as aninhadas de forma recursiva)
            const totalRepliesCount = processedReplies.reduce((acc, curr) => acc + 1 + (curr.totalRepliesCount || 0), 0);

            return {
                id: commentObj.id,
                content: commentObj.content,
                createdAt: commentObj.createdAt,
                isAnonymous: commentObj.isAnonymous,
                isPinned: Boolean(commentObj.isPinned),
                authorName: authorName,
                authorPhoto: authorPhoto,
                authorBadges: authorBadges,
                authorLevel: authorLevel,
                authorSlug: authorSlug,
                likes: commentObj.likes || 0,
                likedByMe: likedCommentIds.has(commentObj.id),
                isMine: commentObj.PsychologistId === userId,
                parentId: commentObj.parentId || null,
                replies: processedReplies,
                totalRepliesCount: totalRepliesCount
            };
        };

        // 5. Monta o resultado final processando os comentários de nível superior
        const data = topLevelComments.map(c => processComment(c));
        
        res.json(data);
    } catch (error) {
        console.error("Erro em getComments:", error);
        res.status(500).json({ error: 'Erro ao carregar comentários' });
    }
};

exports.createComment = async (req, res) => {
    try {
        if (req.user.status === 'pending') {
            return res.status(403).json({
                error: pricingLaunch.isNewPricingActive()
                    ? 'Complete o seu perfil na aba Perfil Público para liberar a interação no Fórum.'
                    : 'Você precisa preencher seu CPF no perfil para liberar os 7 dias de teste e interagir no Fórum.'
            });
        }

        const post = await ForumPost.findByPk(req.params.id); // BOLA-Safe: Validação de post público da comunidade
        if (!post) return res.status(404).json({ error: 'Post não encontrado.' });
        if (post.redirectPostId) {
            return res.status(400).json({ 
                error: 'Esta discussão foi redirecionada para um tópico oficial. Novos comentários devem ser feitos no tópico principal.',
                redirectPostId: post.redirectPostId
            });
        }
        if (post.status === 'archived' || post.status === 'closed' || post.status === 'encerrada' || post.status === 'hidden_by_admin' || post.status === 'deleted') {
            return res.status(403).json({ error: 'Esta discussão está encerrada para novos comentários.' });
        }

        const { content, isAnonymous, parentId } = req.body;
        if (!content || !content.trim()) {
            return res.status(400).json({ error: 'O comentário não pode ser vazio.' });
        }
        const trimmedContent = content.trim();
        const normalizedParentId = parentId ? Number(parentId) : null;

        // Lock de deduplicação (15s): evita comentário duplicado por clique duplo / retry 4G
        const dedupSince = new Date(Date.now() - 15000);
        const recentDuplicate = await ForumComment.findOne({
            where: {
                ForumPostId: req.params.id,
                PsychologistId: req.user.id,
                parentId: normalizedParentId,
                content: trimmedContent,
                createdAt: { [Op.gte]: dedupSince }
            },
            order: [['createdAt', 'DESC']]
        });

        if (recentDuplicate) {
            const dupUser = await Psychologist.findByPk(req.user.id);
            return res.status(200).json({
                id: recentDuplicate.id,
                content: recentDuplicate.content,
                createdAt: recentDuplicate.createdAt,
                isAnonymous: recentDuplicate.isAnonymous,
                authorName: recentDuplicate.isAnonymous ? 'Anônimo' : (dupUser ? dupUser.nome : 'Você'),
                authorPhoto: recentDuplicate.isAnonymous ? null : (dupUser ? dupUser.fotoUrl : null),
                likes: recentDuplicate.likes || 0,
                isMine: true,
                deduplicated: true
            });
        }

        const comment = await ForumComment.create({
            content: trimmedContent, isAnonymous,
            ForumPostId: req.params.id,
            parentId: normalizedParentId, // Salva o ID do comentário pai, se houver
            PsychologistId: req.user.id
        });
        
        // --- GAMIFICATION HOOK ---
        // Responder Pergunta (20 pts, max 5/dia)
        gamificationService.processAction(req.user.id, 'forum_reply').catch(err => console.error("Gamification hook error:", err));

        // --- INÍCIO: SISTEMA DE NOTIFICAÇÕES E MENÇÕES (ROBUSTO COM ORM) ---
        console.log(`\n--- [NOTIF DEBUG] INICIANDO FLUXO DE NOTIFICAÇÃO ---`);
        console.log(`[NOTIF DEBUG] Comentário criado por: ${req.user.id} | isReply: ${!!parentId}`);        
        
        (async () => {
            try {
                // 1. Busca o remetente
                const senderUser = await db.Psychologist.findByPk(req.user.id);
                const senderName = isAnonymous ? 'Um colega (Anônimo)' : (senderUser ? senderUser.nome : 'Um colega');

                const frontendUrl = process.env.FRONTEND_URL || 'https://www.yelopsi.com.br';
                let targetId = null;
                let notifTitle = '';
                let notifContent = '';
                let postTitle = post.title || 'Tópico';

                // 2. Descobre o alvo
                if (normalizedParentId) {
                    console.log(`[NOTIF DEBUG] Buscando dono do comentário pai ID: ${normalizedParentId}`);
                    const parentComment = await db.ForumComment.findByPk(normalizedParentId);
                    
                    if (parentComment) {
                        targetId = parentComment.PsychologistId || parentComment.psychologistId;
                        notifTitle = 'Nova resposta ao seu comentário!';
                        notifContent = `<strong>${senderName}</strong> respondeu ao seu comentário no tópico "<strong>${postTitle}</strong>":<br><br><em>"${trimmedContent.substring(0, 100)}..."</em><br><br><a href="#" class="aviso-link-direto" data-post-id="${req.params.id}" data-comment-id="${comment.id}" onclick="window.loadPage('psi_forum.html?postId=${req.params.id}&commentId=${comment.id}'); return false;" style="color: #1B4332; font-weight: bold; text-decoration: underline;">Clique aqui para acessar o fórum</a>.`;
                    }
                } else {
                    console.log(`[NOTIF DEBUG] Buscando post original ID: ${req.params.id}`);
                    const postInfo = await db.ForumPost.findByPk(req.params.id);
                    
                    if (postInfo) {
                        targetId = postInfo.PsychologistId || postInfo.psychologistId;
                        postTitle = postInfo.title || postInfo.titulo || postTitle;
                        notifTitle = 'Nova resposta na sua discussão!';
                        notifContent = `<strong>${senderName}</strong> respondeu ao seu tópico "<strong>${postTitle}</strong>":<br><br><em>"${trimmedContent.substring(0, 100)}..."</em><br><br><a href="#" class="aviso-link-direto" data-post-id="${req.params.id}" data-comment-id="${comment.id}" onclick="window.loadPage('psi_forum.html?postId=${req.params.id}&commentId=${comment.id}'); return false;" style="color: #1B4332; font-weight: bold; text-decoration: underline;">Clique aqui para acessar a discussão</a>.`;
                    }
                }

                // 3. Se temos alvo e não for auto-resposta
                if (targetId && String(targetId) !== String(req.user.id)) {
                    console.log(`[NOTIF DEBUG] Alvo encontrado: ${targetId}. Inserindo aviso...`);
                    
                    try {
                        const novoAviso = await db.Aviso.create({
                            title: notifTitle,
                            content: notifContent,
                            author: 'Comunidade Yelo',
                            status: 'published',
                            psychologistId: targetId
                        });
                        console.log(`[NOTIF DEBUG] Aviso INSERIDO COM SUCESSO! ID:`, novoAviso.id);
                    } catch (ormErr) {
                        console.error(`[NOTIF DEBUG] Erro ao criar aviso no banco:`, ormErr);
                    }

                    // 4. E-mail imediato apenas para réplicas diretas a um comentário (parentId).
                    // Comentários de nível superior no post são consolidados no lembrete único de 48h (sem spam).
                    if (normalizedParentId) {
                        const targetUser = await db.Psychologist.findByPk(targetId);

                        if (targetUser && targetUser.email) {
                            if (emailService && emailService.sendForumReplyEmail) {
                                await emailService.sendForumReplyEmail(
                                    targetUser,
                                    senderName,
                                    trimmedContent,
                                    req.params.id,
                                    {
                                        postTitle,
                                        commentId: comment.id,
                                        isDirectReply: true
                                    }
                                ).catch(e => console.error("Erro ao enviar email:", e));
                                console.log(`[NOTIF DEBUG] E-mail de resposta direta enviado para: ${targetUser.email}`);
                            }
                        }
                    }
                } else {
                    console.log(`[NOTIF DEBUG] Notificação ignorada (Auto-resposta ou alvo não encontrado).`);
                }
            } catch (notifyErr) {
                console.error("Erro FATAL ao processar notificações do Fórum:", notifyErr);
            }
        })();
        // --- FIM: SISTEMA DE NOTIFICAÇÕES E MENÇÕES ---

        // Retorna dados formatados para o frontend adicionar na lista imediatamente
        const user = await Psychologist.findByPk(req.user.id);
        res.json({
            id: comment.id,
            content: comment.content,
            createdAt: comment.createdAt,
            isAnonymous: comment.isAnonymous,
            authorName: comment.isAnonymous ? 'Anônimo' : user.nome,
            authorPhoto: comment.isAnonymous ? null : user.fotoUrl,
            likes: 0, // Novo comentário começa com 0 likes
            isMine: true
        });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao comentar' });
    }
};

exports.toggleVote = async (req, res) => {
    try {
        const postId = req.params.id;
        const userId = req.user.id;

        const existingVote = await ForumVote.findOne({ where: { ForumPostId: postId, PsychologistId: userId } });
        const post = await ForumPost.findByPk(postId);

        if (existingVote) {
            await existingVote.destroy();
            post.votes -= 1;
            
            // --- GAMIFICATION ROLLBACK: REMOVER LIKE ---
            if (post.PsychologistId !== userId) {
                gamificationService.rollbackAction(post.PsychologistId, 'receive_like').catch(e => console.error(e));
            }
        } else {
            await ForumVote.create({ ForumPostId: postId, PsychologistId: userId });
            post.votes += 1;
        }
        await post.save();

        // --- GAMIFICATION: RECEBER LIKE (5 pts) ---
        // Se foi um like (não deslike) e não é auto-like
        if (!existingVote && post.PsychologistId !== userId) {
            gamificationService.processAction(post.PsychologistId, 'receive_like').catch(e => console.error(e));
        }

        res.json({ votes: post.votes });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao votar' });
    }
};

exports.toggleCommentVote = async (req, res) => {
    try {
        const commentId = req.params.id;
        const userId = req.user.id;

        const existingVote = await ForumCommentVote.findOne({ where: { ForumCommentId: commentId, PsychologistId: userId } });
        const comment = await ForumComment.findByPk(commentId);

        if (!comment) return res.status(404).json({ error: 'Comentário não encontrado.' });

        if (existingVote) {
            await existingVote.destroy();
            comment.likes -= 1;

            // --- GAMIFICATION ROLLBACK: REMOVER LIKE EM COMENTÁRIO ---
            if (comment.PsychologistId !== userId) {
                gamificationService.rollbackAction(comment.PsychologistId, 'receive_like').catch(e => console.error(e));
            }
        } else {
            await ForumCommentVote.create({ ForumCommentId: commentId, PsychologistId: userId });
            comment.likes += 1;
        }
        await comment.save();

        // --- GAMIFICATION: RECEBER LIKE EM COMENTÁRIO (5 pts) ---
        if (!existingVote && comment.PsychologistId !== userId) {
            gamificationService.processAction(comment.PsychologistId, 'receive_like').catch(e => console.error(e));
        }

        res.json({ likes: comment.likes });
    } catch (error) {
        console.error("Erro ao votar no comentário:", error);
        res.status(500).json({ error: 'Erro ao votar no comentário' });
    }
};

exports.reportContent = async (req, res) => {
    try {
        const { type, id } = req.body;
        await ForumReport.create({
            type,
            itemId: id,
            reporterId: req.user.id
        });
        res.json({ message: 'Denúncia recebida.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Erro ao salvar denúncia.' });
    }
};

exports.deletePost = async (req, res) => {
    try {
        const post = await ForumPost.findByPk(req.params.id);
        if (!post) return res.status(404).json({ error: 'Post não encontrado' });
        
        const isAdmin = req.user && (
            req.user.isAdmin === true || 
            req.user.role === 'admin' || 
            req.user.type === 'admin' || 
            req.user.email === 'pix@yelopsi.com.br'
        );
        if (post.PsychologistId !== req.user.id && !isAdmin) {
            return res.status(403).json({ error: 'Você não tem permissão para excluir este post.' });
        }
        
        await post.destroy();

        if (db.Aviso) {
            await db.Aviso.destroy({
                where: {
                    content: {
                        [Op.or]: [
                            { [Op.like]: `%data-post-id="${req.params.id}"%` },
                            { [Op.like]: `%postId=${req.params.id}%` }
                        ]
                    }
                }
            }).catch(err => console.error("Erro ao remover avisos do post excluído:", err));
        }

        // --- GAMIFICATION ROLLBACK ---
        let pointsDeducted = 0;
        try {
            const rollbackResult = await gamificationService.rollbackAction(req.user.id, 'forum_post');
            if (rollbackResult && rollbackResult.pointsDeducted) {
                pointsDeducted = rollbackResult.pointsDeducted;
            }
        } catch (err) {
            console.error("Gamification rollback error:", err);
        }

        res.json({ message: 'Post excluído com sucesso.', pointsDeducted });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao excluir post' });
    }
};

exports.deleteComment = async (req, res) => {
    try {
        const comment = await ForumComment.findByPk(req.params.id);
        if (!comment) return res.status(404).json({ error: 'Comentário não encontrado' });
        
        if (comment.PsychologistId !== req.user.id) {
            return res.status(403).json({ error: 'Você não tem permissão para excluir este comentário.' });
        }
        
        await comment.destroy();

        // --- GAMIFICATION ROLLBACK ---
        let pointsDeducted = 0;
        try {
            const rollbackResult = await gamificationService.rollbackAction(req.user.id, 'forum_reply');
            if (rollbackResult && rollbackResult.pointsDeducted) {
                pointsDeducted = rollbackResult.pointsDeducted;
            }
        } catch (err) {
            console.error("Gamification rollback error:", err);
        }

        res.json({ message: 'Comentário excluído com sucesso.', pointsDeducted });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao excluir comentário' });
    }
};

exports.updatePost = async (req, res) => {
    try {
        const { title, content, category, isAnonymous } = req.body;
        const post = await ForumPost.findByPk(req.params.id);

        if (!post) return res.status(404).json({ error: 'Post não encontrado' });

        if (post.PsychologistId !== req.user.id) {
            return res.status(403).json({ error: 'Você não tem permissão para editar este post.' });
        }

        // --- BARREIRA ÉTICA COM IA (CFP / YELO) ---
        const ethicsCheck = await evaluateContentEthicsWithAI({ title, content, category, isEdit: true });
        if (ethicsCheck.isProhibited) {
            return res.status(422).json({
                error: 'Alteração bloqueada pelas diretrizes éticas da comunidade.',
                reason: ethicsCheck.reason,
                suggestion: ethicsCheck.suggestion,
                category: ethicsCheck.category,
                code: 'ETHICS_VIOLATION'
            });
        }

        await post.update({ title, content, category, isAnonymous });
        res.json(post);
    } catch (error) {
        res.status(500).json({ error: 'Erro ao atualizar post' });
    }
};

exports.updateComment = async (req, res) => {
    try {
        const { content } = req.body;
        const comment = await ForumComment.findByPk(req.params.id);

        if (!comment) return res.status(404).json({ error: 'Comentário não encontrado' });

        if (comment.PsychologistId !== req.user.id) {
            return res.status(403).json({ error: 'Você não tem permissão para editar este comentário.' });
        }

        const post = await ForumPost.findByPk(comment.ForumPostId);
        if (post) {
            if (post.redirectPostId || post.isClosed || post.status === 'archived' || post.status === 'hidden_by_admin' || post.status === 'deleted' || post.status === 'closed' || post.status === 'encerrada') {
                return res.status(403).json({ error: 'Esta discussão está encerrada para edições.' });
            }
        }

        if (!content || !content.trim()) {
            return res.status(400).json({ error: 'O comentário não pode ser vazio.' });
        }

        await comment.update({ content });
        res.json(comment);
    } catch (error) {
        res.status(500).json({ error: 'Erro ao atualizar comentário' });
    }
};

// --- ÁREA ADMINISTRATIVA ---

exports.getReports = async (req, res) => {
    try {
        // Busca denúncias pendentes
        const reports = await ForumReport.findAll({
            where: { status: 'pending' },
            include: [{ model: Psychologist, as: 'Reporter', attributes: ['nome', 'email'] }],
            order: [['createdAt', 'DESC']]
        });

        // Enriquece os dados com o conteúdo original (Post ou Comentário)
        const enrichedReports = await Promise.all(reports.map(async (r) => {
            let content = null;
            if (r.type === 'post') {
                content = await ForumPost.findByPk(r.itemId, { include: [{ model: Psychologist, attributes: ['nome', 'email'] }] });
            } else {
                content = await ForumComment.findByPk(r.itemId, { include: [{ model: Psychologist, attributes: ['nome', 'email'] }] });
            }
            
            return {
                id: r.id,
                type: r.type,
                itemId: r.itemId,
                createdAt: r.createdAt,
                reporter: r.Reporter,
                content: content ? content : { content: '[Conteúdo deletado ou não encontrado]', Psychologist: { nome: 'Desconhecido' } }
            };
        }));

        res.json(enrichedReports);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Erro ao buscar denúncias.' });
    }
};

exports.resolveReport = async (req, res) => {
    try {
        const { action } = req.body; // 'delete_content' ou 'dismiss'
        const report = await ForumReport.findByPk(req.params.id); // BOLA-Safe: Rota protegida por middleware admin

        if (!report) return res.status(404).json({ error: 'Denúncia não encontrada' });

        if (action === 'delete_content') {
            if (report.type === 'post') {
                const post = await ForumPost.findByPk(report.itemId);
                if (post) {
                    const psiId = post.PsychologistId;
                    await post.destroy();
                    // --- GAMIFICATION ROLLBACK (Admin Deletou) ---
                    gamificationService.rollbackAction(psiId, 'forum_post').catch(e => console.error(e));
                }
            } else {
                const comment = await ForumComment.findByPk(report.itemId);
                if (comment) {
                    const psiId = comment.PsychologistId;
                    await comment.destroy();
                    // --- GAMIFICATION ROLLBACK (Admin Deletou) ---
                    gamificationService.rollbackAction(psiId, 'forum_reply').catch(e => console.error(e));
                }
            }
        }

        report.status = action === 'delete_content' ? 'resolved_deleted' : 'dismissed';
        await report.save();

        res.json({ message: 'Ação realizada com sucesso.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Erro ao moderar.' });
    }
};

exports.generateAiComment = async (req, res) => {
    try {
        const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require('@google/generative-ai');
        
        // Verifica se o usuário é admin
        const psychologistId = req.user.id;
        const psychologist = await Psychologist.findByPk(psychologistId);
        
        if (!psychologist) {
            return res.status(403).json({ error: 'Acesso negado. Usuário não encontrado.' });
        }
        
        const normalizedEmail = String(psychologist.email || '').trim().toLowerCase();
        const isAuthorized = isFounderPinEmail(normalizedEmail) || normalizedEmail === 'pix@yeloposi.com.br';
        
        if (!isAuthorized) {
            return res.status(403).json({ error: 'Acesso negado. Recurso exclusivo da conta principal do fundador.' });
        }

        const {
            postId,
            targetCommentId,
            postTitle,
            postContent,
            comments,
            targetComment,
            authorName,
            context
        } = req.body;

        if (!postTitle && !postContent && !targetComment && !postId) {
            return res.status(400).json({ error: 'Conteúdo do post ou comentário é obrigatório.' });
        }

        if (!process.env.GEMINI_API_KEY) {
            return res.status(500).json({ error: 'Chave da API do Gemini não configurada.' });
        }

        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const safetySettings = [
            { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE }
        ];
        const generationConfig = {
            temperature: 0.9,
            topP: 0.95,
            topK: 40
        };

        let prompt = "";
        const primeiroNome = (authorName && authorName !== 'Anônimo' && !authorName.toLowerCase().includes('anônimo'))
            ? authorName.split(' ')[0]
            : null;

        if (context === 'qna') {
            // =========================================================================
            // CONTEXTO: COMUNIDADE Q&A (Orientação profissional a paciente/usuário)
            // =========================================================================
            const stylesQna = [
                "Foco desta resposta: Acolhimento caloroso da angústia inicial e uma pontuação sutil sobre os sentimentos envolvidos.",
                "Foco desta resposta: Uma reflexão clara e desmistificadora, oferecendo uma nova perspectiva para a pessoa respirar e pensar.",
                "Foco desta resposta: Uma pergunta reflexiva e empática que devolve para a pessoa a escuta de si mesma.",
                "Foco desta resposta: Validação do incômodo e uma orientação prática e sensível sobre o autocuidado emocional.",
                "Foco desta resposta: Um olhar acolhedor sobre a ambivalência e os conflitos comuns nas relações humanas."
            ];
            const chosenStyleQna = stylesQna[Math.floor(Math.random() * stylesQna.length)];

            prompt = `Você é Anderson, psicólogo brasileiro de escuta psicanalítica lacaniana (clínico e psicólogo social), respondendo de forma humana, acolhedora e acessível a uma dúvida enviada por uma pessoa na Comunidade Yelo.

DÚVIDA ENVIADA:
Título: "${postTitle || 'Dúvida'}"
Relato: "${postContent || ''}"

DIRETRIZ DE VARIAÇÃO PARA ESTA RESPOSTA:
${chosenStyleQna}

REGRAS OBRIGATÓRIAS (ANTI-CLICHÊ, CONCISÃO E NATURALIDADE):
1. ESCUTA PSICANALÍTICA SEM JARGÃO: Olhe para a singularidade da situação, o que se repete e o que a pessoa sente ou evita dizer, mas escreva em linguagem simples e humana, sem citar teoria nem jargões acadêmicos. Sem conselhos prontos ou receitas fechadas.
2. PROIBIÇÃO TOTAL DE FRASES BATIDAS: NUNCA use frases automáticas como:
   - "Na minha prática clínica..."
   - "No meu consultório..."
   - "Pela minha experiência..."
   - "Compreendo sua dor..."
   - "Como psicólogo..." / "Como psicanalista..."
   - "É muito comum ver..."
3. VARIABILIDADE: Cada resposta deve soar única, humana e espontânea. Comece direto na reflexão central, sem frases protocolares de introdução.
4. CONCISÃO E IMPACTO: Escreva um texto curto de 3 a 5 frases no máximo (entre 45 e 85 palavras). Sem prolixidade.
5. ÉTICA CLÍNICA (CFP): Não dê diagnósticos nem rotule a pessoa. Acolha com sensibilidade e sinalize o valor da psicoterapia como espaço de escuta singular.
6. Sem despedidas burocráticas ("Atenciosamente", "Grande abraço", "Espero ter ajudado").
7. PROIBIDO TRAVESSÃO: NUNCA use travessão (—, – ou hífen isolado com espaços " - "). Use apenas vírgula ou ponto final.

Retorne SOMENTE a resposta, sem aspas e sem enrolação.`;

        } else {
            // =========================================================================
            // CONTEXTO: FÓRUM DE PSICÓLOGOS (Voz real do Anderson — few-shot calibrado)
            // =========================================================================
            generationConfig.temperature = 0.85;

            const FOUNDER_PERSONA_CONTEXT = `QUEM VOCÊ É:
- Você é Anderson, psicólogo brasileiro de abordagem psicanalítica lacaniana.
- Trabalha CLT durante o dia como psicólogo social em um serviço da assistência social e atende na clínica particular à noite (no máximo cerca de três pacientes por dia, por causa do cansaço da dupla jornada).
- Também é fundador da Yelo, mas aqui no fórum conversa de igual para igual com colegas (nunca como chefe, orientador, supervisor ou professor).

COMO VOCÊ SOA E COMO USAR SEU REPERTÓRIO:
- Fale em português brasileiro natural, calmo e direto (usando com naturalidade "pra", "né", "a gente", "eu acho que", "acaba gerando"), sem formalidade engessada e sem gírias forçadas.
- NUNCA recite seu currículo nem comece frases com "Como psicanalista lacaniano..." ou "Como fundador da Yelo...".
- Em temas clínicos ou de enquadre, fale com naturalidade a partir da psicanálise (sem jargão acadêmico pesado), sempre respeitando colegas de outras abordagens.
- SÓ mencione sua rotina pessoal (trabalhar CLT na assistência social de dia ou atender até três pacientes à noite) quando for diretamente pertinente e orgânico ao que o colega perguntou. Na maioria dos comentários, responda direto ao tema sem puxar esses detalhes.
- NÃO repita muletas dos exemplos como "Particularmente," ou "Eu te entendo" em toda resposta: varie naturalmente a forma de entrar no assunto.
- Nunca mencione que é fundador da Yelo quando o assunto não for a plataforma. Se o tópico tocar na solidão da clínica ou no próprio fórum, pode comentar de forma leve e simples como quem constrói esse espaço junto com os colegas.

EXEMPLOS REAIS DE COMO VOCÊ ESCREVE (IMITE O RITMO, A SIMPLICIDADE E O TOM, SEM COPIAR FRASES PRONTAS):
1) Tópico sobre solidão no atendimento online:
"Oi Marina. Eu acho que esse sentimento é quase unânime entre colegas com quem converso e já conversei. A ideia do fórum é um começo pra ir melhorando isso e em breve teremos mais novidades. Por enquanto, vamos trocando por aqui =)"

2) Tópico clínico sobre faltas/desmarcações:
"Olá, Camila. Na psicanálise nós lidamos com isso sem querer interpretar imediatamente como falta de interesse ou resistência, mas observar se existe alguma relação entre os cancelamentos e os assuntos trabalhados nas sessões. Isso porque pode ser uma forma de evitar o contato com conteúdos que despertam angústia ou sofrimento. Particularmente, busco acolher essa dificuldade e, quando o paciente retorna, explorar com cuidado o que pode estar por trás desses movimentos, sem julgamentos ou cobranças excessivas."

3) Tópico sobre cobrança e reajuste:
"Ei, Lucas. Eu sempre deixo para o fim da sessão, trazendo o que foi acordado em contrato. Pra gente que é da Psicanálise sabemos que o pagamento também faz parte do enquadre, né, então é importante ser cumprido. Mas aí depende da abordagem também. Como você faz?"

4) Resposta ao comentário de uma colega sobre serviço público/assistência social:
"Muito, Carla! Trabalhar na assistência social nos faz desenvolver uma escuta diferente, porque estamos em contato direto com as vulnerabilidades e com a realidade concreta das famílias. Muitas vezes, conseguimos acolher, orientar e identificar as necessidades, mas esbarramos na falta de estrutura e de recursos da própria rede. Infelizmente acaba gerando uma sensação de impotência. A gente sabe que a escuta é importante, mas nem sempre ela vem acompanhada das condições necessárias para garantir os direitos dessas famílias, né?"

5) Papo leve sobre evolução de prontuário:
"Rafael, eu tento sempre fazer após os atendimentos do dia, mas nem sempre consigo devido ao cansaço. O que facilita pra mim é que só atendo no máximo três pacientes por dia. Mais que isso nem consigo porque trabalho CLT durante o dia."`;

            const stylesForum = [
                "Variação desta resposta: abra de forma direta e próxima, compartilhando em poucas frases como você lida com isso no dia a dia.",
                "Variação desta resposta: reaja com empatia real e traga uma observação prática ou clínica simples, sem forçar pergunta no final.",
                "Variação desta resposta: concorde ou complemente o ponto do colega de forma tranquila e feche com uma pergunta curta e genuína.",
                "Variação desta resposta: tom de bate-bola calmo entre colegas, natural e sem texto redondinho demais."
            ];
            const chosenStyleForum = stylesForum[Math.floor(Math.random() * stylesForum.length)];

            let resolvedPostTitle = postTitle || '';
            let resolvedPostContent = postContent || '';
            let resolvedPostAuthor = authorName || '';
            let resolvedTargetComment = targetComment || '';
            let resolvedTargetAuthor = authorName || '';
            let threadContext = comments || '';
            let parentChainText = '';
            let userAlreadyCommented = false;

            const numericPostId = Number(postId);
            const numericTargetCommentId = Number(targetCommentId);

            if (Number.isInteger(numericPostId) && numericPostId > 0) {
                try {
                    const dbPost = await ForumPost.findByPk(numericPostId, {
                        include: [{ model: Psychologist, attributes: ['id', 'nome', 'email'], required: false }]
                    });

                    if (dbPost) {
                        resolvedPostTitle = dbPost.title || resolvedPostTitle;
                        resolvedPostContent = dbPost.content || resolvedPostContent;
                        if (dbPost.PsychologistId === psychologistId) {
                            resolvedPostAuthor = 'Você (Anderson)';
                        } else if (dbPost.isAnonymous) {
                            resolvedPostAuthor = 'Colega anônimo';
                        } else if (dbPost.Psychologist && dbPost.Psychologist.nome) {
                            resolvedPostAuthor = dbPost.Psychologist.nome;
                        }
                    }

                    const dbComments = await ForumComment.findAll({
                        where: { ForumPostId: numericPostId },
                        include: [{ model: Psychologist, attributes: ['id', 'nome', 'email'], required: false }],
                        order: [['createdAt', 'ASC']]
                    });

                    if (Array.isArray(dbComments) && dbComments.length > 0) {
                        const truncateText = (txt, max = 450) => {
                            const clean = String(txt || '').replace(/\s+/g, ' ').trim();
                            if (!clean) return '[comentário em áudio]';
                            return clean.length > max ? clean.slice(0, max - 3) + '...' : clean;
                        };

                        const getCommentAuthorLabel = (c) => {
                            if (c.PsychologistId === psychologistId) return 'Você (Anderson)';
                            if (c.isAnonymous) return 'Colega anônimo';
                            const mail = String(c.Psychologist?.email || '').toLowerCase();
                            const nome = String(c.Psychologist?.nome || '').trim();
                            if (mail.includes('yara') || /^yara\b/i.test(nome)) return 'Yara (Moderação)';
                            return nome || 'Colega';
                        };

                        const byId = new Map();
                        dbComments.forEach(c => byId.set(c.id, c));

                        userAlreadyCommented = dbComments.some(c => c.PsychologistId === psychologistId);

                        // Resolve comentário alvo e cadeia pai diretamente do banco
                        const includedIds = new Set();
                        if (Number.isInteger(numericTargetCommentId) && byId.has(numericTargetCommentId)) {
                            const targetRow = byId.get(numericTargetCommentId);
                            resolvedTargetComment = truncateText(targetRow.content, 800);
                            resolvedTargetAuthor = getCommentAuthorLabel(targetRow);
                            includedIds.add(targetRow.id);

                            const chain = [];
                            let curParentId = targetRow.parentId;
                            let safety = 0;
                            while (curParentId && byId.has(curParentId) && safety < 5) {
                                const pRow = byId.get(curParentId);
                                chain.unshift(pRow);
                                includedIds.add(pRow.id);
                                curParentId = pRow.parentId;
                                safety += 1;
                            }

                            if (chain.length > 0) {
                                parentChainText = chain
                                    .map(pRow => `- [${getCommentAuthorLabel(pRow)}]: "${truncateText(pRow.content, 400)}"`)
                                    .join('\n');
                            }
                        }

                        // Prioriza até 20 comentários mantendo sempre o alvo e sua cadeia pai
                        const MAX_COMMENTS = 20;
                        const recentSlice = dbComments.slice(-MAX_COMMENTS);
                        recentSlice.forEach(c => includedIds.add(c.id));

                        // Garante que pais diretos de respostas incluídas também apareçam
                        Array.from(includedIds).forEach(cid => {
                            const row = byId.get(cid);
                            if (row && row.parentId && byId.has(row.parentId)) {
                                includedIds.add(row.parentId);
                            }
                        });

                        const selected = dbComments.filter(c => includedIds.has(c.id));
                        const topSelected = selected.filter(c => !c.parentId || !includedIds.has(c.parentId));
                        const childrenByParent = new Map();
                        selected.forEach(c => {
                            if (c.parentId && includedIds.has(c.parentId)) {
                                if (!childrenByParent.has(c.parentId)) childrenByParent.set(c.parentId, []);
                                childrenByParent.get(c.parentId).push(c);
                            }
                        });

                        const lines = [];
                        const appendNode = (node, depth = 0) => {
                            const indent = depth > 0 ? '  '.repeat(Math.min(depth, 3)) + '↳ ' : '- ';
                            const suffix = node.id === numericTargetCommentId ? ' (COMENTÁRIO QUE VOCÊ ESTÁ RESPONDENDO)' : '';
                            const role = depth > 0 ? ' respondeu' : '';
                            lines.push(`${indent}[${getCommentAuthorLabel(node)}]${role}${suffix}: "${truncateText(node.content)}"`);
                            const kids = childrenByParent.get(node.id) || [];
                            kids.forEach(k => appendNode(k, depth + 1));
                        };
                        topSelected.forEach(t => appendNode(t, 0));

                        if (dbComments.length > selected.length) {
                            lines.unshift(`(Mostrando ${selected.length} de ${dbComments.length} comentários da discussão, priorizando os mais recentes e o contexto da resposta.)`);
                        }

                        threadContext = lines.join('\n');
                    } else {
                        threadContext = 'Nenhum comentário ainda.';
                    }
                } catch (ctxErr) {
                    console.warn('[ForumAI] Não foi possível carregar contexto completo da thread:', ctxErr?.message || ctxErr);
                }
            }

            const isTargetReply = Boolean(resolvedTargetComment);
            const rawNameForGreeting = isTargetReply ? resolvedTargetAuthor : resolvedPostAuthor;
            const isAnonOrSystem = !rawNameForGreeting
                || rawNameForGreeting === 'Anônimo'
                || rawNameForGreeting === 'Você (Anderson)'
                || rawNameForGreeting.toLowerCase().includes('anônimo')
                || rawNameForGreeting.toLowerCase().includes('yara')
                || rawNameForGreeting.toLowerCase() === 'colega';
            const forumPrimeiroNome = isAnonOrSystem ? null : rawNameForGreeting.split(' ')[0];

            const nameRule = forumPrimeiroNome
                ? `Abra usando o primeiro nome ${forumPrimeiroNome} de forma natural e variada (ex: "Oi ${forumPrimeiroNome}.", "Olá, ${forumPrimeiroNome}.", "Ei, ${forumPrimeiroNome}.", "${forumPrimeiroNome}, eu..." ou reação curta + nome como "Muito, ${forumPrimeiroNome}!").`
                : 'Comece direto na ideia, sem saudações formais.';

            const antiRepeatSelfNote = userAlreadyCommented
                ? '\n- IMPORTANTE: Há comentários marcados como [Você (Anderson)] na conversa acima. NÃO repita o que você mesmo já disse antes; avance ou complemente a conversa naturalmente.'
                : '';

            if (isTargetReply) {
                prompt = `${FOUNDER_PERSONA_CONTEXT}

Você está respondendo diretamente ao comentário de um colega no fórum da Yelo. Você NÃO é orientador, supervisor, mentor, professor nem terapeuta do colega.

AUTOR DO TÓPICO: ${resolvedPostAuthor || 'Colega'}
TÍTULO DO TÓPICO: "${resolvedPostTitle || 'Sem título'}"
CONTEÚDO DO TÓPICO: "${resolvedPostContent || ''}"

${parentChainText ? `COMENTÁRIO(S) ANTERIOR(ES) AOS QUAIS ESSE COLEGA ESTAVA RESPONDENDO:\n${parentChainText}\n\n` : ''}COMENTÁRIO ALVO (${forumPrimeiroNome || resolvedTargetAuthor || 'colega'}):
"${resolvedTargetComment}"

CONVERSA COMPLETA DA THREAD (para você ler o contexto todo como um usuário real):
${threadContext || 'Nenhum outro comentário.'}

DIRETRIZ:
${chosenStyleForum}

REGRAS OBRIGATÓRIAS:
1. ${nameRule}
2. AJA COMO UM USUÁRIO REAL QUE LEU O POST E A CONVERSA ACIMA: responda diretamente ao que ${forumPrimeiroNome || 'esse colega'} trouxe, levando em conta o post e o que já foi debatido na thread (sem ignorar o resto da discussão nem repetir ideias já faladas).${antiRepeatSelfNote}
3. TAMANHO: entre 2 e 4 frases (~30 a 75 palavras). Mais curto em papos leves; um pouco mais desenvolvido (até 4 frases claras) em temas clínicos ou de assistência social.
4. FECHAMENTO E EMOJIS: alterne naturalmente entre terminar com uma pergunta curta curiosa ou encerrar o pensamento sem forçar pergunta. Na maioria das vezes não use emoji; quando o clima for leve, pode usar no máximo 1 bem sutil (como "=)", "🌿" ou "😅").
5. PROIBIDO TERAPIA/SUPERVISÃO:
   - NUNCA mande nem sugira que o colega leve a questão para a própria terapia ou análise.
   - NUNCA use elogios artificiais de abertura ("Que tema necessário!", "Excelente reflexão!", "Adorei seu post!", "Ótimo ponto!").
   - NUNCA use tom de professor, orientador ou coach ("você deveria", "o ideal é", "vale a pena investigar", "convido você a pensar", "é fundamental lembrar", "isso é sobre se reconectar").
   - Sem despedidas burocráticas ("Abraço", "Colega", "Espero ter ajudado").
6. PROIBIDO TRAVESSÃO: NUNCA use travessão (—, – ou hífen isolado com espaços " - "). Use apenas vírgula ou ponto final.

Retorne SOMENTE a resposta, sem aspas externas e sem enrolação.`;
            } else {
                prompt = `${FOUNDER_PERSONA_CONTEXT}

Você está comentando em um tópico de um colega no fórum da Yelo. Você NÃO é orientador, supervisor, mentor, professor nem terapeuta de quem postou.

AUTOR DO TÓPICO: ${forumPrimeiroNome || resolvedPostAuthor || 'colega'}
TÍTULO: "${resolvedPostTitle || 'Sem título'}"
CONTEÚDO: "${resolvedPostContent || ''}"

COMENTÁRIOS JÁ FEITOS NA THREAD (com autores e sub-respostas):
${threadContext || 'Nenhum comentário ainda.'}

DIRETRIZ:
${chosenStyleForum}

REGRAS OBRIGATÓRIAS:
1. ${nameRule}
2. AJA COMO UM USUÁRIO REAL QUE LEU O POST E A CONVERSA ACIMA: considere o que os colegas já disseram para entrar na conversa de forma natural, conectada e sem repetir o que já foi falado.${antiRepeatSelfNote}
3. TAMANHO: entre 2 e 4 frases (~30 a 75 palavras). Mais curto em papos leves; um pouco mais desenvolvido (até 4 frases claras) em temas clínicos ou de assistência social.
4. FECHAMENTO E EMOJIS: alterne naturalmente entre terminar com uma pergunta curta curiosa ou encerrar o pensamento sem forçar pergunta. Na maioria das vezes não use emoji; quando o clima for leve, pode usar no máximo 1 bem sutil (como "=)", "🌿" ou "😅").
5. PROIBIDO TERAPIA/SUPERVISÃO:
   - NUNCA mande nem sugira que o colega leve a questão para a própria terapia ou análise.
   - NUNCA use elogios artificiais de abertura ("Que tema necessário!", "Excelente reflexão!", "Adorei seu post!", "Ótimo ponto!").
   - NUNCA use tom de professor, orientador ou coach ("você deveria", "o ideal é", "vale a pena investigar", "convido você a pensar", "é fundamental lembrar", "isso é sobre se reconectar").
   - Sem despedidas burocráticas ("Abraço", "Colega", "Espero ter ajudado").
6. PROIBIDO TRAVESSÃO: NUNCA use travessão (—, – ou hífen isolado com espaços " - "). Use apenas vírgula ou ponto final.

Retorne SOMENTE a resposta, sem aspas externas e sem enrolação.`;
            }
        }

        let rawText = '';
        try {
            rawText = await callGeminiWithFallback(genAI, prompt, safetySettings, {
                generationConfig,
                timeoutMs: 8500
            });
        } catch (aiErr) {
            console.error('Todos os modelos Gemini falharam em generateAiComment:', aiErr?.message || aiErr);
            return res.status(503).json({
                error: 'A IA está temporariamente instável. Tente novamente em alguns segundos.'
            });
        }

        const cleanedText = stripTravessao(rawText)
            .replace(/^["“'«]+|["”'»]+$/g, '')
            .trim();

        if (!cleanedText) {
            return res.status(503).json({
                error: 'Não foi possível gerar uma sugestão agora. Tente novamente em alguns segundos.'
            });
        }

        res.status(200).json({ generatedText: cleanedText });
    } catch (error) {
        console.error('Erro ao gerar comentário com IA:', error);
        res.status(500).json({ error: 'Erro interno ao gerar comentário.' });
    }
};

/**
 * Rota: PUT /api/forum/comments/:id/pin
 * Descrição: Fixa ou desafixa um comentário de um post no fórum.
 * Acesso exclusivo: Administrador ou pix@yelopsi.com.br
 */
exports.togglePinComment = async (req, res) => {
    try {
        const userId = req.user.id;
        const psychologist = await Psychologist.findByPk(userId);
        
        if (!psychologist) {
            return res.status(403).json({ error: 'Acesso negado. Usuário não encontrado.' });
        }

        const isAuthorized = psychologist.isAdmin || psychologist.email === 'pix@yelopsi.com.br' || psychologist.email === 'pix@yeloposi.com.br';
        if (!isAuthorized) {
            return res.status(403).json({ error: 'Acesso negado. Apenas a admin pode fixar comentários.' });
        }

        const comment = await ForumComment.findByPk(req.params.id); // BOLA-Safe: ação administrativa restrita
        if (!comment) {
            return res.status(404).json({ error: 'Comentário não encontrado.' });
        }

        const targetPinned = req.body && typeof req.body.isPinned === 'boolean'
            ? req.body.isPinned
            : !comment.isPinned;

        if (targetPinned) {
            // Ao fixar um comentário, desfixa qualquer outro comentário do mesmo post para manter o destaque único
            await ForumComment.update(
                { isPinned: false },
                { where: { ForumPostId: comment.ForumPostId, isPinned: true } }
            );
        }

        await comment.update({ isPinned: targetPinned });

        const message = targetPinned ? 'Comentário fixado no topo com sucesso!' : 'Comentário desfixado com sucesso!';
        res.json({
            message,
            isPinned: targetPinned,
            commentId: comment.id,
            postId: comment.ForumPostId
        });
    } catch (error) {
        console.error('Erro ao fixar/desafixar comentário do fórum:', error);
        res.status(500).json({ error: 'Erro interno ao processar a solicitação.' });
    }
};

/**
 * Rota: PUT /api/forum/posts/:id/pin
 * Descrição: Fixa ou desfixa um tópico do fórum no topo do feed.
 * Acesso exclusivo: pix@yelopsi.com.br (nem outros administradores têm acesso).
 */
exports.togglePinPost = async (req, res) => {
    try {
        if (req.user?.email && !isFounderPinEmail(req.user.email)) {
            return res.status(403).json({
                error: 'Acesso negado. Apenas pix@yelopsi.com.br pode fixar ou desfixar discussões.'
            });
        }
        if (req.psychologist?.email && !isFounderPinEmail(req.psychologist.email)) {
            return res.status(403).json({
                error: 'Acesso negado. Apenas pix@yelopsi.com.br pode fixar ou desfixar discussões.'
            });
        }

        const psychologist = req.user?.id
            ? await Psychologist.findByPk(req.user.id, { attributes: ['id', 'email'] })
            : null;
        if (!psychologist || !isFounderPinEmail(psychologist.email)) {
            return res.status(403).json({
                error: 'Acesso negado. Apenas pix@yelopsi.com.br pode fixar ou desfixar discussões.'
            });
        }

        const post = await ForumPost.findByPk(req.params.id); // BOLA-Safe: ação restrita ao e-mail fundador pix@yelopsi.com.br
        if (!post || post.status === 'deleted' || post.status === 'hidden_by_admin') {
            return res.status(404).json({ error: 'Discussão não encontrada ou indisponível.' });
        }

        const targetPinned = req.body && typeof req.body.isPinned === 'boolean'
            ? req.body.isPinned
            : !Boolean(post.isPinned);

        // Mantém fixação independente por tópico (não desfixa os demais ao fixar um novo)
        await post.update({ isPinned: targetPinned });

        return res.json({
            success: true,
            message: targetPinned ? 'Discussão fixada no topo com sucesso!' : 'Discussão desfixada com sucesso!',
            isPinned: targetPinned,
            postId: post.id
        });
    } catch (error) {
        console.error('Erro ao fixar/desfixar tópico do fórum:', error);
        return res.status(500).json({ error: 'Erro interno ao processar a solicitação.' });
    }
};

/**
 * Busca rápida de tópicos semelhantes (Instant Search)
 * Rota: GET /api/forum/posts/search-similar
 */
exports.searchSimilarPosts = async (req, res) => {
    try {
        const { q, category, excludeId } = req.query;
        const rawQuery = (q || '').trim();

        const baseWhere = [
            {
                [Op.or]: [
                    { status: null },
                    { status: { [Op.notIn]: ['hidden_by_admin', 'hidden', 'deleted'] } }
                ]
            }
        ];

        if (excludeId) {
            const exId = parseInt(excludeId, 10);
            if (!isNaN(exId) && exId > 0) {
                baseWhere.push({ id: { [Op.ne]: exId } });
            }
        }

        // Se query vazia (ex: abertura do modal de vincular/redirecionar):
        // Retorna tópicos ativos mais recentes para seleção imediata
        if (!rawQuery) {
            const recentPosts = await ForumPost.findAll({
                where: { [Op.and]: baseWhere },
                attributes: [
                    'id', 'title', 'category', 'votes', 'createdAt',
                    [db.sequelize.fn('COUNT', db.sequelize.fn('DISTINCT', db.sequelize.col('ForumComments.id'))), 'commentCount']
                ],
                include: [{ model: ForumComment, attributes: [], required: false }],
                group: ['ForumPost.id'],
                order: [['createdAt', 'DESC']],
                limit: 15,
                subQuery: false
            });

            return res.json({
                posts: recentPosts.map(p => ({
                    id: p.id,
                    title: p.title,
                    category: p.category,
                    votes: p.votes,
                    commentCount: parseInt(p.get('commentCount') || 0, 10),
                    createdAt: p.createdAt
                }))
            });
        }

        // 1. Checa se o usuário colou URL ou digitou ID diretamente
        let targetId = null;
        const urlIdMatch = rawQuery.match(/(?:postId|post)[=:_](\d+)/i) || rawQuery.match(/(?:#|@)(\d+)/) || rawQuery.match(/\/(\d+)$/);
        if (urlIdMatch) {
            targetId = parseInt(urlIdMatch[1], 10);
        } else {
            const cleanId = rawQuery.replace(/^[#@]/, '').trim();
            const numId = parseInt(cleanId, 10);
            if (!isNaN(numId) && numId > 0 && String(numId) === cleanId) {
                targetId = numId;
            }
        }

        if (targetId) {
            const byIdWhere = [...baseWhere, { id: targetId }];
            const idPost = await ForumPost.findOne({
                where: { [Op.and]: byIdWhere },
                attributes: [
                    'id', 'title', 'category', 'votes', 'createdAt',
                    [db.sequelize.fn('COUNT', db.sequelize.fn('DISTINCT', db.sequelize.col('ForumComments.id'))), 'commentCount']
                ],
                include: [{ model: ForumComment, attributes: [], required: false }],
                group: ['ForumPost.id'],
                subQuery: false
            });

            if (idPost) {
                return res.json({
                    posts: [{
                        id: idPost.id,
                        title: idPost.title,
                        category: idPost.category,
                        votes: idPost.votes,
                        commentCount: parseInt(idPost.get('commentCount') || 0, 10),
                        createdAt: idPost.createdAt
                    }]
                });
            }
        }

        // 2. Extração de termos significativos (sem stopwords genéricas como "vocês", "como", "dúvida")
        const meaningfulTerms = extractKeywords(rawQuery);

        // Se o usuário digitou apenas stopwords genéricas (ex: "como vocês", "dúvida sobre"),
        // não busca nem retorna tópicos aleatórios
        if (meaningfulTerms.length === 0 && rawQuery.length < 6) {
            return res.json({ posts: [] });
        }

        const termsToSearch = meaningfulTerms.length > 0
            ? meaningfulTerms
            : rawQuery.toLowerCase().split(/\s+/).filter(t => t.length >= 3);

        const orClauses = [];

        // Padrão da frase completa
        const cleanPhrase = rawQuery.replace(/[^\w\sáéíóúâêîôûãõç]/gi, ' ').trim();
        const fullPattern = toAccentRegex(cleanPhrase);
        if (fullPattern && cleanPhrase.length >= 4) {
            orClauses.push(db.Sequelize.literal(`"ForumPost"."title" ~* '${fullPattern.replace(/'/g, "''")}'`));
            orClauses.push(db.Sequelize.literal(`"ForumPost"."content" ~* '${fullPattern.replace(/'/g, "''")}'`));
        }

        // Padrão apenas dos termos significativos
        termsToSearch.forEach(term => {
            const p = toAccentRegex(term);
            if (p && term.length >= 2) {
                orClauses.push(db.Sequelize.literal(`"ForumPost"."title" ~* '${p.replace(/'/g, "''")}'`));
                orClauses.push(db.Sequelize.literal(`"ForumPost"."content" ~* '${p.replace(/'/g, "''")}'`));
            }
        });

        // Fallback ILIKE padrão se houver termos
        if (rawQuery.length >= 4) {
            orClauses.push({ title: { [Op.iLike]: `%${rawQuery}%` } });
        }

        if (orClauses.length === 0) {
            return res.json({ posts: [] });
        }

        const searchWhere = [...baseWhere, { [Op.or]: orClauses }];

        const posts = await ForumPost.findAll({
            where: { [Op.and]: searchWhere },
            attributes: [
                'id', 'title', 'category', 'votes', 'createdAt',
                [db.sequelize.fn('COUNT', db.sequelize.fn('DISTINCT', db.sequelize.col('ForumComments.id'))), 'commentCount']
            ],
            include: [{ model: ForumComment, attributes: [], required: false }],
            group: ['ForumPost.id'],
            subQuery: false,
            limit: 30
        });

        // 3. Ranqueamento inteligente baseado em RELEVÂNCIA (e não em votos)
        const RELEVANCE_THRESHOLD = 0.20;
        const scored = posts.map(p => {
            const titleSim = calculateTitleSimilarity(rawQuery, p.title);
            const postKeywords = new Set(extractKeywords(p.title));

            let titleMatches = 0;
            termsToSearch.forEach(k => {
                if (postKeywords.has(k)) titleMatches++;
            });
            const titleMatchRatio = termsToSearch.length > 0 ? (titleMatches / termsToSearch.length) : 0;

            // Score prioriza forte semelhança de título e correspondência de palavras-chave
            let score = Math.max(titleSim, titleMatchRatio * 0.75);

            // Bônus se a categoria coincide
            if (category && p.category === category) {
                score += 0.05;
            }

            // Votos servem apenas como micro critério de desempate
            score += Math.min((p.votes || 0) * 0.0002, 0.02);

            return {
                post: p,
                score
            };
        });

        // Filtra os que não atingiram o limite mínimo de relevância
        const relevant = scored
            .filter(item => item.score >= RELEVANCE_THRESHOLD)
            .sort((a, b) => b.score - a.score);

        const resultList = relevant.slice(0, 6).map(item => {
            const p = item.post;
            return {
                id: p.id,
                title: p.title,
                category: p.category,
                votes: p.votes,
                commentCount: parseInt(p.get('commentCount') || 0, 10),
                createdAt: p.createdAt,
                similarity: Math.round(item.score * 100)
            };
        });

        res.json({ posts: resultList });
    } catch (error) {
        console.error('Erro em searchSimilarPosts:', error);
        res.status(500).json({ error: 'Erro ao buscar tópicos semelhantes.' });
    }
};

/**
 * Retorna dados resumidos de um post para Card de Citação
 * Rota: GET /api/forum/posts/:id/snippet
 */
exports.getPostSnippet = async (req, res) => {
    try {
        const post = await ForumPost.findByPk(req.params.id, {
            attributes: ['id', 'title', 'category', 'votes', 'createdAt', 'status', 'isAnonymous'],
            include: [{
                model: Psychologist,
                attributes: ['id', 'nome']
            }]
        });

        if (!post || post.status === 'hidden_by_admin' || post.status === 'deleted') {
            return res.status(404).json({ error: 'Post não encontrado ou indisponível.' });
        }

        const commentCount = await ForumComment.count({
            where: { ForumPostId: post.id }
        }).catch(() => 0);

        const authorName = post.isAnonymous ? 'Anônimo' : (post.Psychologist?.nome ? post.Psychologist.nome.split(' ')[0] : 'Colega');

        res.json({
            id: post.id,
            title: post.title,
            category: post.category,
            votes: post.votes,
            commentCount,
            authorName,
            createdAt: post.createdAt
        });
    } catch (error) {
        console.error('Erro em getPostSnippet:', error);
        res.status(500).json({ error: 'Erro ao obter dados do post.' });
    }
};

/**
 * Vincula ou desvincula redirecionamento de tópico oficial
 * Rota: PUT /api/forum/posts/:id/redirect
 */
exports.setPostRedirect = async (req, res) => {
    try {
        const postId = req.params.id;
        const { redirectPostId } = req.body;

        const post = await ForumPost.findByPk(postId);
        if (!post) {
            return res.status(404).json({ error: 'Post não encontrado.' });
        }

        // Autorização: Autor do post OU Administrador
        const isAuthor = post.PsychologistId === req.user.id;
        const isAdmin = req.user && (req.user.isAdmin === true || req.user.role === 'admin' || req.user.email === 'pix@yelopsi.com.br');

        if (!isAuthor && !isAdmin) {
            return res.status(403).json({ error: 'Acesso negado. Apenas o autor ou o administrador podem redirecionar este tópico.' });
        }

        let targetPostData = null;
        if (redirectPostId) {
            const targetId = parseInt(redirectPostId, 10);
            if (targetId === post.id) {
                return res.status(400).json({ error: 'Um tópico não pode ser redirecionado para ele mesmo.' });
            }

            const targetPost = await ForumPost.findByPk(targetId, {
                attributes: ['id', 'title', 'category']
            });

            if (!targetPost || targetPost.status === 'hidden_by_admin' || targetPost.status === 'deleted') {
                return res.status(404).json({ error: 'O tópico de destino não foi encontrado ou está inativo.' });
            }

            post.redirectPostId = targetId;
            targetPostData = {
                id: targetPost.id,
                title: targetPost.title,
                category: targetPost.category
            };
        } else {
            post.redirectPostId = null;
        }

        await post.save();

        res.json({
            success: true,
            message: post.redirectPostId ? 'Tópico vinculado com sucesso!' : 'Vínculo de redirecionamento removido.',
            redirectPostId: post.redirectPostId,
            redirectPost: targetPostData
        });
    } catch (error) {
        console.error('Erro em setPostRedirect:', error);
        res.status(500).json({ error: 'Erro ao atualizar redirecionamento do tópico.' });
    }
};

/**
 * Análise Semântica de Duplicidade com IA (Gemini)
 * Rota: POST /api/forum/posts/check-duplicate-ai
 */
exports.checkDuplicateAi = async (req, res) => {
    try {
        const { title, content, category } = req.body;
        if (!title || title.trim().length < 5) {
            return res.json({ isDuplicate: false, isProhibited: false });
        }

        // 1. CHECAGEM ÉTICA COM IA ANTES DE QUALQUER OUTRA AÇÃO:
        const ethicsCheck = await evaluateContentEthicsWithAI({ title, content, category });
        if (ethicsCheck.isProhibited) {
            return res.json({
                isProhibited: true,
                isDuplicate: false,
                category: ethicsCheck.category,
                reason: ethicsCheck.reason,
                suggestion: ethicsCheck.suggestion
            });
        }

        // 2. DETECÇÃO DETERMINÍSTICA RÁPIDA (100% confiável para títulos iguais ou muito similares):
        const deterministicMatch = await findDeterministicDuplicate(title);
        if (deterministicMatch.isDuplicate) {
            return res.json({
                isProhibited: false,
                isDuplicate: true,
                matchedPost: {
                    id: deterministicMatch.matchedPostId,
                    title: deterministicMatch.matchedPostTitle
                },
                matchedPostId: deterministicMatch.matchedPostId,
                matchedPostTitle: deterministicMatch.matchedPostTitle,
                explanation: deterministicMatch.explanation
            });
        }

        if (!process.env.GEMINI_API_KEY) {
            return res.json({ isDuplicate: false, isProhibited: false, reason: 'AI_KEY_NOT_CONFIGURED' });
        }

        // 3. SELEÇÃO INTELIGENTE DE CANDIDATOS (Palavras-chave do título + Recentes)
        const baseWhere = {
            [Op.or]: [
                { status: null },
                { status: { [Op.notIn]: ['hidden_by_admin', 'hidden', 'deleted'] } }
            ]
        };

        const titleKeywords = extractKeywords(title);
        const keywordOrClauses = [];
        titleKeywords.forEach(kw => {
            const p = toAccentRegex(kw);
            if (p) {
                keywordOrClauses.push(db.Sequelize.literal(`"ForumPost"."title" ~* '${p.replace(/'/g, "''")}'`));
            }
        });

        let candidatePosts = [];
        if (keywordOrClauses.length > 0) {
            candidatePosts = await ForumPost.findAll({
                where: {
                    [Op.and]: [baseWhere, { [Op.or]: keywordOrClauses }]
                },
                attributes: ['id', 'title', 'category', 'content'],
                limit: 10
            });
        }

        // Completa com os mais populares/recentes
        const candidateIds = new Set(candidatePosts.map(p => p.id));
        const recentPosts = await ForumPost.findAll({
            where: baseWhere,
            attributes: ['id', 'title', 'category', 'content'],
            order: [
                [db.Sequelize.literal('COALESCE("ForumPost"."isPinned", false)'), 'DESC'],
                ['votes', 'DESC'],
                ['createdAt', 'DESC']
            ],
            limit: 15
        });

        recentPosts.forEach(p => {
            if (!candidateIds.has(p.id) && candidatePosts.length < 15) {
                candidatePosts.push(p);
                candidateIds.add(p.id);
            }
        });

        if (!candidatePosts || candidatePosts.length === 0) {
            return res.json({ isDuplicate: false, isProhibited: false });
        }

        const candidateTopics = candidatePosts.map(p => {
            const shortContent = (p.content || '').replace(/\s+/g, ' ').substring(0, 140);
            return `[ID: ${p.id}] Título: "${p.title}" | Categoria: "${p.category}" | Resumo: "${shortContent}..."`;
        }).join('\n');

        const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require('@google/generative-ai');
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const safetySettings = [
            { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE }
        ];

        const prompt = `Você é a Yara, moderadora da comunidade Yelo de psicólogos clínicos.
Sua função é verificar se uma nova discussão que o usuário quer criar já aborda O MESMO TEMA CENTRAL de um tópico já existente, para evitar discussões duplicadas.

NOVO POST QUE O PSICÓLOGO QUER CRIAR:
- Título: "${title}"
- Categoria: "${category || 'Geral'}"
- Conteúdo: "${content || ''}"

TÓPICOS JÁ EXISTENTES NA COMUNIDADE:
${candidateTopics}

CRITÉRIO DE AVALIAÇÃO:
- "isDuplicate": true se a dúvida central, dilema ético, caso ou questão burocrática for essencialmente o mesmo de algum dos tópicos listados.
- Se for um tema correlato com foco ou nuances claramente diferentes, responda "isDuplicate": false.
- A explicação deve ser amigável, gentil e acolhedora em português (1 frase curta).
- PROIBIDO TRAVESSÃO: NUNCA use travessão (—, – ou hífen isolado com espaços " - ") em "explanation". Use apenas vírgula ou ponto final.

Responda ESTRITAMENTE em formato JSON puro, sem blocos de código markdown ou texto extra:
{
  "isDuplicate": true,
  "matchedPostId": 42,
  "matchedPostTitle": "Título do post existente",
  "explanation": "Uma frase cordial explicando porque este post já trata desse tema."
}`;

        const text = await callGeminiWithFallback(genAI, prompt, safetySettings);
        
        let parsed = null;
        try {
            const cleanJson = text.replace(/```json/g, '').replace(/```/g, '').trim();
            parsed = JSON.parse(cleanJson);
        } catch (e) {
            console.warn('Falha no parse do JSON do Gemini:', text);
            return res.json({ isDuplicate: false, isProhibited: false });
        }

        const matchedPost = (parsed.isDuplicate && parsed.matchedPostId) ? {
            id: parsed.matchedPostId,
            title: parsed.matchedPostTitle || `Discussão #${parsed.matchedPostId}`
        } : null;

        res.json({
            isProhibited: false,
            isDuplicate: !!parsed.isDuplicate && !!matchedPost,
            matchedPost: matchedPost,
            matchedPostId: parsed.matchedPostId || null,
            matchedPostTitle: parsed.matchedPostTitle || null,
            explanation: parsed.explanation ? stripTravessao(parsed.explanation) : null
        });
    } catch (error) {
        console.error('Erro em checkDuplicateAi:', error);
        res.json({ isDuplicate: false, isProhibited: false });
    }
};

exports.getMyAwaitingReplies = async (req, res) => {
    try {
        const userId = req.user.id;
        const myPosts = await ForumPost.findAll({
            where: {
                PsychologistId: userId,
                redirectPostId: null,
                [Op.or]: [
                    { status: null },
                    { status: { [Op.notIn]: ['archived', 'closed', 'encerrada', 'hidden_by_admin', 'deleted'] } }
                ]
            },
            attributes: ['id', 'title', 'category', 'status', 'redirectPostId', 'updatedAt', 'createdAt'],
            order: [['updatedAt', 'DESC']],
            limit: 30
        });

        const openPosts = myPosts.filter(p => !computePostClosed(p));
        if (openPosts.length === 0) {
            return res.json([]);
        }

        const postIds = openPosts.map(p => p.id);
        const comments = await ForumComment.findAll({
            where: {
                ForumPostId: { [Op.in]: postIds }
            },
            include: [{
                model: Psychologist,
                attributes: ['id', 'nome', 'isAdmin'],
                required: false
            }],
            order: [['createdAt', 'ASC']]
        });

        const commentsByPost = new Map();
        for (const c of comments) {
            const pid = Number(c.ForumPostId);
            if (!commentsByPost.has(pid)) commentsByPost.set(pid, []);
            commentsByPost.get(pid).push(c);
        }

        const pendingItems = [];
        for (const post of openPosts) {
            const postComments = commentsByPost.get(Number(post.id)) || [];
            if (!postComments.length) continue;

            let myLastAt = 0;
            for (const c of postComments) {
                if (Number(c.PsychologistId) === Number(userId)) {
                    const t = new Date(c.createdAt).getTime();
                    if (t > myLastAt) myLastAt = t;
                }
            }

            const colleagueCommentsAfter = postComments.filter(c => {
                if (Number(c.PsychologistId) === Number(userId)) return false;
                const author = c.Psychologist;
                const authorName = String(author?.nome || '').toLowerCase();
                if (c.isPinned && (author?.isAdmin || authorName.includes('yara') || authorName.includes('moderadora'))) {
                    return false;
                }
                if (author?.isAdmin && (authorName.includes('yara') || authorName.includes('moderadora'))) {
                    return false;
                }
                return new Date(c.createdAt).getTime() > myLastAt;
            });

            if (colleagueCommentsAfter.length === 0) continue;

            const latest = colleagueCommentsAfter[colleagueCommentsAfter.length - 1];
            const latestAuthorName = latest.isAnonymous
                ? 'Um(a) colega'
                : (String(latest.Psychologist?.nome || '').trim().split(/\s+/)[0] || 'Um(a) colega');

            pendingItems.push({
                id: post.id,
                title: post.title,
                category: post.category,
                pendingCount: colleagueCommentsAfter.length,
                latestCommentId: latest.id,
                latestCommenterName: latestAuthorName,
                latestCommentAt: latest.createdAt
            });
        }

        pendingItems.sort((a, b) => new Date(b.latestCommentAt).getTime() - new Date(a.latestCommentAt).getTime());
        return res.json(pendingItems.slice(0, 3));
    } catch (error) {
        console.error('Erro em getMyAwaitingReplies:', error);
        return res.status(500).json({ error: 'Erro ao buscar tópicos aguardando resposta.' });
    }
};

exports.evaluateContentEthicsWithAI = evaluateContentEthicsWithAI;
exports.findDeterministicDuplicate = findDeterministicDuplicate;
exports.calculateTitleSimilarity = calculateTitleSimilarity;
