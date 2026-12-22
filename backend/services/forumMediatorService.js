// backend/services/forumMediatorService.js
const crypto = require('crypto');
const defaultDb = require('../models');
const { Op } = require('sequelize');

const FORUM_CATEGORIES = [
    'Discussão de Casos (Intervisão)',
    'Burocracia e Legislação (CRP/CFP)',
    'Indicações e Encaminhamentos',
    'Ferramentas e Referências',
    'Marketing e Carreira',
    'Sala de Café (Off-topic)'
];

const VALID_ACTIONS = new Set([
    'APPROVE',
    'REDIRECT_DUPLICATE',
    'MOVE_CATEGORY',
    'MULTI_TOPIC_SPLIT',
    'CLOSE_OFF_SCOPE'
]);

const DEFAULT_MIN_CONFIDENCE = 0.82;
const CANDIDATE_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'];
const DEFAULT_MEDIATOR_AVATAR_URL = 'https://res.cloudinary.com/dzqmypviz/image/upload/v1795206380/yelo/profiles/profile-3398-moderacao-yelo.png';

function stripHtmlAndCompact(text, maxLen = 600) {
    const clean = String(text || '')
        .replace(/<[^>]*>?/gm, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return clean.length > maxLen ? `${clean.slice(0, maxLen).trim()}...` : clean;
}

function extractAuthorFirstName(fullName) {
    const clean = String(fullName || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    const tokens = clean.split(' ').filter(Boolean);
    let idx = 0;
    while (idx < tokens.length - 1 && /^(dr\.?|dra\.?|psic[óo]log[oa]|psi\.?)$/i.test(tokens[idx])) {
        idx += 1;
    }
    let first = tokens[idx] || '';
    first = first.replace(/[^\p{L}\p{M}'-]/gu, '');
    if (!first) return '';
    return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

/**
 * Resolve nome e saudação inclusiva baseada no gênero registrado do profissional:
 * - Masculino -> "bem-vindo"
 * - Feminino -> "bem-vinda"
 * - Outro / Não-binário / demais registrados -> "bem-vinde"
 * - Não registrado ou post anônimo -> "bem-vindo(a)"
 */
function resolveAuthorGenderProfile(post = {}) {
    let resolvedIsFirstPost;
    if (post?.isAnonymous) {
        resolvedIsFirstPost = false;
    } else if (typeof post?.isFirstPost === 'boolean') {
        resolvedIsFirstPost = post.isFirstPost;
    } else if (typeof post?.priorPostCount === 'number') {
        resolvedIsFirstPost = post.priorPostCount === 0;
    } else if (typeof post?.authorPostCount === 'number') {
        resolvedIsFirstPost = post.authorPostCount <= 1;
    }

    const authorPostCount = !post?.isAnonymous
        ? (typeof post?.authorPostCount === 'number'
            ? post.authorPostCount
            : (typeof post?.priorPostCount === 'number' ? post.priorPostCount + 1 : null))
        : null;

    if (post?.isAnonymous) {
        return {
            firstName: '',
            genderKey: 'unknown',
            welcomeForm: 'bem-vindo(a)',
            greetingLine: 'Olá!',
            isFirstPost: false,
            authorPostCount: null
        };
    }

    const firstName = extractAuthorFirstName(post.authorName || post.Psychologist?.nome || post.psychologist?.nome);
    const rawGender = String(post.authorGender ?? post.genero_identidade ?? post.Psychologist?.genero_identidade ?? '').trim().toLowerCase();

    let genderKey = 'unknown';
    let welcomeForm = 'bem-vindo(a)';

    if (
        rawGender &&
        !rawGender.includes('prefiro não') &&
        !rawGender.includes('prefiro nao') &&
        !rawGender.includes('não inform') &&
        !rawGender.includes('nao inform')
    ) {
        if (rawGender === 'masculino' || rawGender.startsWith('masc') || rawGender.startsWith('homem')) {
            genderKey = 'masculino';
            welcomeForm = 'bem-vindo';
        } else if (rawGender === 'feminino' || rawGender.startsWith('fem') || rawGender.startsWith('mulher')) {
            genderKey = 'feminino';
            welcomeForm = 'bem-vinda';
        } else {
            genderKey = 'outro';
            welcomeForm = 'bem-vinde';
        }
    }

    return {
        firstName,
        genderKey,
        welcomeForm,
        greetingLine: firstName ? `Olá, ${firstName}.` : 'Olá!',
        isFirstPost: resolvedIsFirstPost,
        authorPostCount
    };
}

function sanitizeModeratorCopy(text) {
    let out = String(text || '').trim();
    if (!out) return '';

    // Remove travessões (em-dash, en-dash ou hífen isolado com espaços), preservando hífens lexicais (bem-vindo, off-topic).
    out = out
        .replace(/\s*([,;:.!?])\s*(?:[\u2014\u2013]+|-)\s+/g, '$1 ')
        .replace(/\s*(?:[\u2014\u2013]+)\s*([,;:.!?])/g, '$1')
        .replace(/\s+-\s+([,;:.!?])/g, '$1')
        .replace(/\s*[\u2014\u2013]+\s*/g, ', ')
        .replace(/\s+-\s+/g, ', ')
        .replace(/,\s*,+/g, ',')
        .replace(/([.!?:;])\s*,/g, '$1');

    // O botão/banner de redirecionamento aparece acima da lista de comentários, nunca abaixo.
    out = out
        .replace(
            /\b((?:cliqu(?:e|em)|clicando|bot[ãa]o|card|aviso|link|faixa|quadro|atalho|acesse|veja|confira|siga|continue|dispon[íi]vel|exibid[oa]|mostrad[oa]|indicad[oa]|logo)\s+(?:logo\s+)?)abaixo\b/gi,
            '$1acima'
        )
        .replace(
            /\babaixo(\s+(?:para\s+(?:acompanhar|acessar|continuar|ver|conferir|ir|participar)|e\s+(?:acompanhe|acesse|continue)))/gi,
            'acima$1'
        );

    return out.replace(/\s{2,}/g, ' ').trim();
}

function stripNonFirstPostWelcome(text) {
    const out = String(text || '');
    if (!out.trim()) return out;

    const greetingMatch = out.match(/^(Olá(?:,\s*[^.!?\n]+)?[.!]\s+)/i);
    const greeting = greetingMatch ? greetingMatch[1] : '';
    let body = greetingMatch ? out.slice(greeting.length) : out;

    const leadingSentenceRe = /^(?:seja(?:m)?\s+(?:muito\s+)?)?(?:bem[-\s]?vind(?:o\s*\(\s*a\s*\)|o\s*\/\s*a|[oae]s?)|boas[-\s]?vindas)(?:\s+(?:de\s+volta|novamente))?(?:\s+(?:à|a)\s+(?:nossa\s+)?(?:comunidade(?:\s+yelo(?:\s+psi)?)?|f[óo]rum(?:\s+da\s+yelo)?|yelo(?:\s+psi)?)|\s+por\s+aqui)?\s*[.!:]+\s*/i;
    const leadingClauseRe = /^(?:seja(?:m)?\s+(?:muito\s+)?)?(?:bem[-\s]?vind(?:o\s*\(\s*a\s*\)|o\s*\/\s*a|[oae]s?)|boas[-\s]?vindas)(?:\s+(?:de\s+volta|novamente))?(?:\s+(?:à|a)\s+(?:nossa\s+)?(?:comunidade(?:\s+yelo(?:\s+psi)?)?|f[óo]rum(?:\s+da\s+yelo)?|yelo(?:\s+psi)?)|\s+por\s+aqui)?(?:\s*,\s*|\s+e\s+)/i;
    const midWelcomeSentenceRe = /(?:^|(?<=[.!?]\s+))(?:seja(?:m)?\s+(?:muito\s+)?)?(?:bem[-\s]?vind(?:o\s*\(\s*a\s*\)|o\s*\/\s*a|[oae]s?)|boas[-\s]?vindas)\s+(?:à|a)\s+(?:nossa\s+)?(?:comunidade(?:\s+yelo(?:\s+psi)?)?|f[óo]rum(?:\s+da\s+yelo)?|yelo(?:\s+psi)?)\s*[.!]*\s*/gi;

    let changed = true;
    while (changed) {
        const before = body;
        body = body.replace(leadingSentenceRe, '').replace(leadingClauseRe, '');
        changed = body !== before;
    }

    body = body.replace(midWelcomeSentenceRe, '').replace(/^[,.;:\s]+/, '').trim();
    if (!body) {
        return out;
    }

    body = body.replace(/^(\p{Ll})/u, (ch) => ch.toUpperCase());
    return `${greeting}${body}`;
}

function personalizeMediatorMessage(message, postOrCtx = {}) {
    let out = sanitizeModeratorCopy(message);
    if (!out) return '';

    const ctx = postOrCtx && typeof postOrCtx.welcomeForm === 'string'
        ? postOrCtx
        : resolveAuthorGenderProfile(postOrCtx);

    if (ctx.firstName) {
        const escapedName = ctx.firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const greetingPattern = new RegExp(
            `^ol[áa](?:\\s*,\\s*(?:colega|psic[óo]log[oa](?:\\(a\\))?|${escapedName}))?[!.,:\\s]*`,
            'i'
        );
        if (greetingPattern.test(out)) {
            out = out.replace(greetingPattern, `Olá, ${ctx.firstName}. `);
        } else {
            out = `Olá, ${ctx.firstName}. ${out}`;
        }
    } else {
        out = out.replace(/^ol[áa](?:\s*,\s*[^.!?\n]{1,30})?[!.,:\s]*/i, 'Olá! ');
    }

    // Preserva o título literal do tópico oficial de apresentações para não alterar a citação entre aspas.
    const introTokens = [];
    out = out.replace(
        /Apresente-se aqui!\s*Bem-vind(?:o\s*\(\s*a\s*\)|o\s*\/\s*a|[oae])\s+à\s+Comunidade\s+Yelo/gi,
        () => {
            const token = `__YELO_INTRO_HUB_TITLE_${introTokens.length}__`;
            introTokens.push('Apresente-se aqui! Bem-vindo(a) à Comunidade Yelo');
            return token;
        }
    );

    if (ctx.isFirstPost === false) {
        out = stripNonFirstPostWelcome(out);
    }

    out = out.replace(/\bbem[-\s]?vind(?:o\s*\(\s*a\s*\)|o\s*\/\s*a|[oae]\b)/gi, (match) => {
        if (match.charAt(0) === 'B') {
            return ctx.welcomeForm.charAt(0).toUpperCase() + ctx.welcomeForm.slice(1);
        }
        return ctx.welcomeForm;
    });

    introTokens.forEach((titleText, idx) => {
        out = out.replace(`__YELO_INTRO_HUB_TITLE_${idx}__`, titleText);
    });

    if (ctx.genderKey !== 'unknown') {
        const suffixMap = {
            masculino: { o: 'o', obg: 'obrigado', caro: 'caro', amigo: 'amigo' },
            feminino: { o: 'a', obg: 'obrigada', caro: 'cara', amigo: 'amiga' },
            outro: { o: 'e', obg: 'obrigade', caro: 'care', amigo: 'amigue' }
        }[ctx.genderKey];
        if (suffixMap) {
            out = out
                .replace(/\bobrigad[oa]\s*\(\s*a\s*\)/gi, suffixMap.obg)
                .replace(/\bcar[oa]\s*\(\s*a\s*\)/gi, suffixMap.caro)
                .replace(/\bamig[oa]\s*\(\s*a\s*\)/gi, suffixMap.amigo)
                .replace(/\bnov[oa]\s*\(\s*[ao]\s*\)/gi, `nov${suffixMap.o}`);
        }
    }

    return sanitizeModeratorCopy(out);
}

function normalizeInlineBoldSpacing(text) {
    return String(text || '')
        .split('\n')
        .map((line) => {
            const indices = [];
            for (let i = 0; i < line.length; i++) {
                if (line[i] === '*') indices.push(i);
            }
            if (indices.length < 2) return line;
            let out = '';
            let cursor = 0;
            for (let i = 0; i + 1 < indices.length; i += 2) {
                const open = indices[i];
                const close = indices[i + 1];
                out += line.slice(cursor, open);
                const inner = line.slice(open + 1, close).replace(/^[ \t]+|[ \t]+$/g, '');
                if (!inner) {
                    out += line.slice(open, close + 1);
                    cursor = close + 1;
                    continue;
                }
                const prevChar = out.length > 0 ? out[out.length - 1] : '';
                if (prevChar && !/[\s(\[{"'“‘«\/—–\-•]/.test(prevChar)) {
                    out += ' ';
                }
                out += `*${inner}*`;
                const nextChar = close + 1 < line.length ? line[close + 1] : '';
                if (nextChar && !/[\s.,;:!?)\]}"'”’»…—–\-]/.test(nextChar)) {
                    out += ' ';
                }
                cursor = close + 1;
            }
            out += line.slice(cursor);
            return out;
        })
        .join('\n');
}

function wrapTermInBoldIfUnbolded(text, rawTerm, { withQuotes = true, allowShortCategory = false } = {}) {
    const clean = String(rawTerm || '').trim();
    if (!clean || clean.length < 3) return text;

    const cleanNoPunct = clean.replace(/[.!?]+$/, '').trim();
    const noEmoji = clean.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '').trim();
    const noEmojiNoPunct = noEmoji.replace(/[.!?]+$/, '').trim();

    const ordered = [cleanNoPunct, clean, noEmojiNoPunct, noEmoji];
    if (allowShortCategory) {
        const shortCat = clean.replace(/\s*\([^)]*\)\s*$/, '').trim();
        if (shortCat && shortCat.length >= 3) {
            ordered.push(shortCat);
        }
    }

    const candidates = [];
    const seen = new Set();
    for (const item of ordered) {
        if (!item || item.length < 3) continue;
        const key = item.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        candidates.push(item);
    }

    const quoteRe = /["“”']/;
    for (const term of candidates) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`([*"“”']{0,2})(${escaped})([*"“”']{0,2})`, 'i');
        const match = re.exec(text);
        if (!match) continue;

        const [full, leftWrap, matchedText, rightWrap] = match;
        const start = match.index;
        const end = start + full.length;

        // Evita quebrar palavras ou frases maiores (ex.: se o match curto estiver dentro de um nome já formatado)
        const hasLeftStar = leftWrap.includes('*');
        const hasRightStar = rightWrap.includes('*');
        const hasLeftQuote = quoteRe.test(leftWrap);
        const hasRightQuote = quoteRe.test(rightWrap);

        if (hasLeftStar && hasRightStar) {
            if (withQuotes && !(hasLeftQuote && hasRightQuote)) {
                const cleanMatched = matchedText.trim();
                return `${text.slice(0, start)}*"${cleanMatched}"*${text.slice(end)}`;
            }
            return text;
        }

        if (!hasLeftStar) {
            const asterisksBefore = (text.slice(0, start).match(/\*/g) || []).length;
            if (asterisksBefore % 2 === 1) return text;
        }

        const cleanMatched = matchedText.trim();
        const replacement = withQuotes ? `*"${cleanMatched}"*` : `*${cleanMatched}*`;
        return `${text.slice(0, start)}${replacement}${text.slice(end)}`;
    }
    return text;
}

function emphasizeMediatorMessage(message, { action = '', targetPostTitle = '', targetCategory = '' } = {}) {
    let out = String(message || '').trim();
    if (!out) return '';

    // Normaliza **negrito** do Markdown para *negrito* do fórum
    out = out.replace(/\*\*([^*\n]+?)\*\*/g, '*$1*');

    if (targetPostTitle) {
        out = wrapTermInBoldIfUnbolded(out, targetPostTitle, { withQuotes: true });
    }
    if (targetCategory) {
        out = wrapTermInBoldIfUnbolded(out, targetCategory, { withQuotes: true, allowShortCategory: true });
    }
    for (const cat of FORUM_CATEGORIES) {
        if (targetCategory && cat.toLowerCase() === String(targetCategory).trim().toLowerCase()) continue;
        out = wrapTermInBoldIfUnbolded(out, cat, { withQuotes: true, allowShortCategory: true });
    }

    return normalizeInlineBoldSpacing(sanitizeModeratorCopy(out));
}

async function callGeminiMediator(prompt) {
    if (!process.env.GEMINI_API_KEY) {
        throw new Error('GEMINI_API_KEY não configurada');
    }
    const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const safetySettings = [
        { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE }
    ];

    let lastError = null;
    for (const modelName of CANDIDATE_MODELS) {
        try {
            const model = genAI.getGenerativeModel({
                model: modelName,
                safetySettings,
                generationConfig: { temperature: 0.2 }
            });
            const result = await Promise.race([
                model.generateContent(prompt),
                new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout Gemini Mediador (20s)')), 20000))
            ]);
            return result.response.text();
        } catch (err) {
            lastError = err;
            const msg = String(err.message || '');
            if (msg.includes('429') || msg.toLowerCase().includes('quota')) {
                await new Promise(r => setTimeout(r, 4200));
            }
            console.warn(`[ForumMediator] Modelo ${modelName} falhou: ${msg}`);
        }
    }
    throw lastError || new Error('Nenhum modelo Gemini respondeu');
}

function normalizeAiDecision(rawJsonText, post, candidateMap) {
    const cleanJson = String(rawJsonText || '')
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
    const parsed = JSON.parse(cleanJson);

    let action = VALID_ACTIONS.has(parsed?.action) ? parsed.action : 'APPROVE';
    const confidence = Math.max(0, Math.min(1, Number(parsed?.confidence ?? 0.5)));
    let targetPostId = parsed?.targetPostId ? parseInt(parsed.targetPostId, 10) : null;
    let targetCategory = parsed?.targetCategory ? String(parsed.targetCategory).trim() : null;
    const reasonSummary = sanitizeModeratorCopy(String(parsed?.reasonSummary || '').trim()).slice(0, 300);
    const commentMessage = String(parsed?.commentMessage || '').trim();

    if (targetPostId === post.id) {
        targetPostId = null;
    }

    if (action === 'REDIRECT_DUPLICATE') {
        if (!targetPostId || !candidateMap.has(targetPostId)) {
            // Se não apontou destino válido real, rebaixa para aprovação/revisão segura
            return {
                action: 'DEFER_INVALID_TARGET',
                originalAction: action,
                confidence,
                targetPostId: parsed?.targetPostId || null,
                targetCategory,
                reasonSummary: reasonSummary || 'IA sugeriu redirecionamento sem ID de destino válido.',
                commentMessage
            };
        }
    }

    if (action === 'MOVE_CATEGORY') {
        if (!targetCategory || !FORUM_CATEGORIES.includes(targetCategory) || targetCategory === post.category) {
            return {
                action: 'APPROVE',
                confidence: 1,
                targetPostId: null,
                targetCategory: post.category,
                reasonSummary: 'Categoria atual já é a mais adequada.',
                commentMessage: ''
            };
        }
    }

    if (action !== 'APPROVE' && !commentMessage) {
        return {
            action: 'DEFER_EMPTY_COMMENT',
            originalAction: action,
            confidence,
            targetPostId,
            targetCategory,
            reasonSummary: 'Comentário da mediadora veio vazio.',
            commentMessage: ''
        };
    }

    return {
        action,
        confidence,
        targetPostId,
        targetCategory,
        reasonSummary,
        commentMessage
    };
}

/**
 * Monta contexto compacto com tópicos oficiais (fixados) e demais discussões ativas
 * e consulta o Gemini em background para classificar o post.
 */
async function analyzePostWithAI(post, contextPosts = [], options = {}) {
    const aiRunner = options.aiRunner || callGeminiMediator;
    const minConfidence = options.minConfidence ?? DEFAULT_MIN_CONFIDENCE;

    const candidateMap = new Map();
    const hubsLines = [];
    const sameCategoryLines = [];
    const otherCategoryLines = [];

    for (const c of contextPosts) {
        if (!c || c.id === post.id) continue;
        if (c.redirectPostId || ['archived', 'closed', 'encerrada', 'hidden_by_admin', 'deleted'].includes(String(c.status || '').toLowerCase())) {
            continue;
        }
        candidateMap.set(Number(c.id), c);
        const snippetLen = 90;
        const line = `[ID: ${c.id}]${c.isPinned ? ' [FIXADO/OFICIAL]' : ''}${c.hasIncomingRedirects ? ' [HUB]' : ''} | Comentários: ${Number(c.commentCount || 0)} | Categoria: "${c.category}" | Título: "${c.title}" | Resumo: "${stripHtmlAndCompact(c.content, snippetLen)}"`;
        if (c.isPinned) hubsLines.push(line);
        else if (c.category === post.category) sameCategoryLines.push(line);
        else otherCategoryLines.push(line);
    }

    const activeLines = [...sameCategoryLines, ...otherCategoryLines];

    if (options.virtualPresentationHub && options.virtualPresentationHub.id && !candidateMap.has(Number(options.virtualPresentationHub.id))) {
        const vh = options.virtualPresentationHub;
        candidateMap.set(Number(vh.id), vh);
        hubsLines.unshift(`[ID: ${vh.id}] [FIXADO/OFICIAL - NOVO] | Categoria: "Sala de Café (Off-topic)" | Título: "${vh.title}" | Resumo: "Tópico oficial único para novos psicólogos se apresentarem e darem boas-vindas na comunidade."`);
    }

    const virtualIntroHubNote = '';
    const authorProfile = resolveAuthorGenderProfile(post);
    if (typeof authorProfile.isFirstPost !== 'boolean') {
        if (post.isAnonymous || !post.PsychologistId) {
            authorProfile.isFirstPost = false;
        } else {
            const hasOtherPostInContext = contextPosts.some(
                c => c && Number(c.PsychologistId) === Number(post.PsychologistId) && Number(c.id) !== Number(post.id)
            );
            authorProfile.isFirstPost = !hasOtherPostInContext && false;
        }
    }
    const isFirstPost = authorProfile.isFirstPost === true;
    const genderLabelMap = {
        masculino: 'masculino',
        feminino: 'feminino',
        outro: 'neutro/inclusivo',
        unknown: 'não informado (evite marcações de gênero como "(a)")'
    };
    const genderLabel = genderLabelMap[authorProfile.genderKey] || genderLabelMap.unknown;
    const historyBlock = isFirstPost
        ? `- Histórico no fórum: PRIMEIRO post do(a) autor(a) na comunidade.\n- Forma de boas-vindas conforme gênero registrado: "${authorProfile.welcomeForm}"`
        : `- Histórico no fórum: ${post.isAnonymous ? 'Post anônimo (NÃO dê boas-vindas de primeiro acesso)' : `Autor(a) já participante da comunidade (${authorProfile.authorPostCount ? `${authorProfile.authorPostCount}º post` : 'não é o primeiro post'})`}.\n- Gênero registrado para concordância: ${genderLabel}`;
    const welcomeConstraint = isFirstPost
        ? `- BOAS-VINDAS (PRIMEIRO POST): Como este é o primeiro tópico do(a) autor(a) na comunidade, inclua uma breve frase calorosa de boas-vindas usando exatamente "${authorProfile.welcomeForm}" (masculino = "bem-vindo", feminino = "bem-vinda", demais gêneros registrados = "bem-vinde", e "bem-vindo(a)" SOMENTE se o gênero não tiver sido registrado) e, na sequência, conecte a orientação ao tema específico do post.`
        : `- BOAS-VINDAS PROIBIDAS NESTE POST: Este NÃO é o primeiro post do(a) autor(a) (ou é anônimo). É ESTRITAMENTE PROIBIDO usar "Seja bem-vindo", "Seja bem-vinda", "Seja bem-vinde", "Bem-vindo(a) à comunidade" ou qualquer saudação de boas-vindas de primeiro acesso (a única exceção é citar literalmente o título oficial "Apresente-se aqui! Bem-vindo(a) à Comunidade Yelo" caso redirecione para ele).\n- TOM PERSONALIZADO E VARIADO: Vá direto ao ponto com acolhimento natural, mencionando brevemente o tema específico do post em vez de frases robóticas repetitivas. Exemplos de variação por ação: para redirecionamento (REDIRECT_DUPLICATE), "Já temos uma conversa ativa sobre [tema] em \\"[Título]\\". Encerrei este tópico para concentrar a troca por lá, clique no botão acima para acompanhar e compartilhar seu relato com os colegas." ou "Esse tema sobre [tema] já está sendo debatido em \\"[Título]\\". Fechei este post por aqui para você continuar a conversa com os colegas clicando no botão acima."; para mudança de categoria, "Para que mais colegas encontrem sua dúvida sobre [tema], movi seu tópico para [Categoria]."; para dividir temas, "Você trouxe questões importantes aqui. Para que cada ponto receba a atenção merecida, encerrei este post e sugiro abrir um tópico para cada assunto."; para fora do escopo, direcione de forma objetiva e cordial ao canal adequado.`;

    const prompt = `Você é a Yara, Mediadora Oficial da Comunidade Yelo Psi (fórum exclusivo de psicólogos clínicos no Brasil).
Analise a publicação abaixo e decida com bom senso clínico, ética e acolhimento se ela deve permanecer como está ou se precisa de organização.

POST EM ANÁLISE:
- ID: ${post.id}
- Título: "${post.title}"
- Categoria atual: "${post.category}"
- Autor(a): ${authorProfile.firstName ? authorProfile.firstName : 'Anônimo(a) (NÃO cite nome)'}
${historyBlock}
- Comentários existentes: ${Number(post.commentCount || 0)}
- Conteúdo: "${stripHtmlAndCompact(post.content, 1200)}"

CATEGORIAS OFICIAIS DISPONÍVEIS (USE EXATAMENTE UMA DESTAS):
${FORUM_CATEGORIES.map((c, idx) => `${idx + 1}. ${c}`).join('\n')}

TÓPICOS OFICIAIS FIXADOS / HUBS:
${hubsLines.length > 0 ? hubsLines.join('\n') : '(Nenhum tópico oficial fixado além da lista geral abaixo)'}${virtualIntroHubNote}

OUTRAS DISCUSSÕES ATIVAS NO FÓRUM (TODAS AS ATIVAS CONSIDERADAS):
${activeLines.slice(0, 150).join('\n') || '(Nenhuma outra discussão ativa)'}

REGRAS DE MEDIAÇÃO (SIGA ESTRITAMENTE):
1. "APPROVE": O post pertence ao fórum, trata de 1 tema coerente, está na categoria certa e não duplica tópico oficial/ativo relevante. Discussões reflexivas ou casos em "Sala de Café" que sejam claramente desabafos pessoais sem pergunta clínica também podem ficar em "Sala de Café" se fizer sentido.
2. "REDIRECT_DUPLICATE": VERIFIQUE ESTA REGRA ANTES DE MOVE_CATEGORY. Use quando o objetivo principal do post for uma apresentação pessoal/boas-vindas solta (em vez de usar o tópico oficial de apresentações) OU quando fizer a MESMA dúvida/debate prático de outro tópico aberto listado acima, mesmo com título diferente ou em categoria diferente (ex.: "Em quanto tempo aparece o primeiro paciente na Yelo?" vs "Nos 7 dias grátis já aparecem pacientes?"; "Indicação de psiquiatra" vs "Psiquiatria"; "Instagram / Redes sociais" vs "Produção de conteúdo para redes sociais"). Se já houver tópico marcado com [HUB] sobre o mesmo assunto, redirecione preferencialmente para ele. Se o autor disser apenas "sou nova por aqui" em uma frase e passar a uma pergunta específica (ex.: captação de pacientes), avalie pelo assunto principal e redirecione se essa pergunta já existir acima! Informe "targetPostId" com o ID exato da lista acima e escreva um comentário cordial e sucinto avisando que encerrou este tópico para concentrar a troca no tópico principal (citando o título) e convidando a continuar por lá clicando no botão acima.
3. "MOVE_CATEGORY": Use somente se o tema for único, NÃO duplicar tópico equivalente listado acima e tiver sido postado na categoria errada (ex.: relato de caso clínico em "Sala de Café", dúvida de CRP/documentos em "Sala de Café", dúvida de captação em "Indicações", ferramenta/prontuário em "Sala de Café"). Escolha "targetCategory" dentre as 6 categorias oficiais e escreva um comentário simpático e curto avisando que movemos o tópico para a categoria correta.
4. "MULTI_TOPIC_SPLIT": O texto mistura 2 ou mais assuntos independentes que merecem threads diferentes (ex.: apresentação pessoal detalhada + dúvida jurídica de CRP + pergunta de precificação no mesmo texto). Escreva um comentário acolhedor e sucinto listando cada assunto separado, sugerindo criar um tópico específico para cada tema (e usar o tópico oficial se um dos temas for apresentação) e avisando que este post foi encerrado para manter os debates organizados.
5. "CLOSE_OFF_SCOPE": O post NÃO pertence ao fórum aberto da comunidade (ex.: suporte técnico individual de conta/pagamento que deve ir na Central de Ajuda/Suporte, manifestação político-partidária fora do escopo da psicologia, propaganda comercial externa, ou mensagem vazia/teste). Escreva um comentário respeitoso e breve direcionando para o canal correto e informando o encerramento deste tópico.

TRAVAS IMPORTANTES:
- SAUDAÇÃO PERSONALIZADA OBRIGATÓRIA: ${authorProfile.firstName ? `Comece "commentMessage" com "Olá, ${authorProfile.firstName}."` : 'Como o post é anônimo ou sem nome, comece com "Olá!" e NÃO cite nome.'}
${welcomeConstraint}
- LINGUAGEM FIEL EM REDIRECT_DUPLICATE: Quando redirecionar um tópico (REDIRECT_DUPLICATE), o sistema NÃO move nem copia o texto do post para o outro tópico; ele apenas encerra este post e exibe o botão de redirecionamento acima. Portanto, NUNCA diga "movi seu post", "reuni seu relato" ou "unifiquei seu post". Explique que já existe uma discussão ativa sobre o tema, que este post foi encerrado/direcionado para concentrar a troca por lá e convide a clicar no botão acima para participar com os colegas.
- SEJA SUCINTO: escreva no máximo 2 frases curtas e diretas em "commentMessage" (idealmente entre 110 e 210 caracteres), com tom acolhedor e humano, sem rodeios ou frases repetitivas.
- PROIBIDO TRAVESSÃO: NUNCA use travessão (meia-risca, travessão longo ou hífen isolado com espaços " - ") em "commentMessage". Use apenas vírgula ou ponto final (hífens internos de palavras como "bem-vindo" ou "off-topic" são permitidos).
- POSIÇÃO DO BOTÃO: se orientar a clicar no botão ou card de redirecionamento, diga sempre que ele fica ACIMA dos comentários (ex.: "clique no botão acima"). NUNCA escreva "abaixo".
- NUNCA escreva IDs numéricos técnicos como "(ID: 123)", "[ID 123]" ou "#999999" dentro de "commentMessage": cite apenas o título do tópico, pois a plataforma já exibe automaticamente o botão clicável de redirecionamento acima dos comentários.
- DESTAQUES EM NEGRITO E ASPAS: Use asterisco simples com aspas (*"texto"*) para destacar títulos de tópicos e nomes de categorias em "commentMessage" (ex.: *"Título do tópico"* em REDIRECT_DUPLICATE e *"Marketing e Carreira"* em MOVE_CATEGORY), e asterisco simples (*texto*) para destacar os *temas separados* em MULTI_TOPIC_SPLIT e o *canal recomendado* (ex.: *Central de Ajuda* ou *Suporte*) em CLOSE_OFF_SCOPE. Sempre deixe espaço antes e depois dos asteriscos quando houver palavras adjacentes.
- Discussões clínicas legítimas que façam sentido na categoria NÃO devem ser fechadas; use "APPROVE".
- Só retorne "confidence" >= 0.85 quando tiver certeza clara da regra aplicada. Caso contrário use confidence < 0.80.

Responda ESTRITAMENTE em JSON puro (sem markdown):
{
  "action": "APPROVE" | "REDIRECT_DUPLICATE" | "MOVE_CATEGORY" | "MULTI_TOPIC_SPLIT" | "CLOSE_OFF_SCOPE",
  "confidence": 0.90,
  "targetPostId": null ou numero,
  "targetCategory": null ou "Nome exato da categoria",
  "reasonSummary": "Resumo técnico curto do motivo (1 frase)",
  "commentMessage": "Texto acolhedor para comentar no post (obrigatório quando action != APPROVE)"
}`;

    const rawText = await aiRunner(prompt);
    const decision = normalizeAiDecision(rawText, post, candidateMap);
    if (decision.commentMessage) {
        decision.commentMessage = personalizeMediatorMessage(decision.commentMessage, authorProfile);
        const targetTitle = decision.targetPostId && candidateMap.has(decision.targetPostId)
            ? candidateMap.get(decision.targetPostId).title
            : '';
        decision.commentMessage = emphasizeMediatorMessage(decision.commentMessage, {
            action: decision.action,
            targetPostTitle: targetTitle,
            targetCategory: decision.targetCategory || ''
        });
    }

    if (decision.action !== 'APPROVE' && decision.action !== 'DEFER_INVALID_TARGET' && decision.action !== 'DEFER_EMPTY_COMMENT') {
        if (decision.confidence < minConfidence) {
            return {
                ...decision,
                originalAction: decision.action,
                action: 'DEFER_LOW_CONFIDENCE',
                reasonSummary: `Confiança (${decision.confidence.toFixed(2)}) abaixo do limiar (${minConfidence}): ${decision.reasonSummary}`
            };
        }
        // Protege posts que já possuem 5+ comentários humanos contra fechamento automático (MOVE_CATEGORY permanece permitido pois mantém o debate aberto)
        if (Number(post.commentCount || 0) >= 5 && (decision.action === 'MULTI_TOPIC_SPLIT' || decision.action === 'CLOSE_OFF_SCOPE')) {
            return {
                ...decision,
                originalAction: decision.action,
                action: 'DEFER_ACTIVE_DISCUSSION',
                reasonSummary: `Tópico já possui ${post.commentCount} comentários humanos; mantido aberto para revisão manual.`
            };
        }
        // Protege posts que já são destino de redirecionamento de outros tópicos contra redirecionamento em cadeia
        if (post.hasIncomingRedirects && decision.action === 'REDIRECT_DUPLICATE') {
            return {
                ...decision,
                action: 'APPROVE',
                targetPostId: null,
                targetCategory: null,
                commentMessage: '',
                reasonSummary: 'Post já atua como tópico principal de redirecionamentos existentes; mantido ativo.'
            };
        }
        // Quando há duplicata, preserva o tópico com mais comentários humanos ativo (a menos que o destino já seja fixado ou hub com redirecionamentos)
        if (decision.action === 'REDIRECT_DUPLICATE') {
            const targetCandidate = candidateMap.get(Number(decision.targetPostId));
            if (targetCandidate && !targetCandidate.isPinned && !targetCandidate.hasIncomingRedirects && Number(post.commentCount || 0) > Number(targetCandidate.commentCount || 0)) {
                return {
                    ...decision,
                    action: 'APPROVE',
                    targetPostId: null,
                    targetCategory: null,
                    commentMessage: '',
                    reasonSummary: `Post possui mais comentários (${post.commentCount}) que o destino sugerido (${targetCandidate.commentCount || 0}); mantido ativo para receber o redirecionamento.`
                };
            }
        }
    }

    return decision;
}

/**
 * Busca ou cria o perfil institucional não-clínico do Mediador (apenas em modo live).
 */
async function ensureMediatorAccount(db = defaultDb, dryRun = true) {
    const mediatorEmail = (process.env.FORUM_MEDIATOR_EMAIL || 'mediador@yelopsi.com.br').trim().toLowerCase();
    const existing = await db.Psychologist.findOne({
        where: { email: mediatorEmail },
        attributes: ['id', 'nome', 'email', 'status', 'isAdmin', 'fotoUrl']
    });
    if (existing) return existing;

    if (dryRun) {
        return { id: null, nome: 'Yara - Moderadora Yelo', email: mediatorEmail, status: 'content_creator', fotoUrl: DEFAULT_MEDIATOR_AVATAR_URL };
    }

    const bcrypt = require('bcryptjs');
    const randomPassword = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);

    return db.Psychologist.create({
        nome: 'Yara - Moderadora Yelo',
        email: mediatorEmail,
        senha: randomPassword,
        status: 'content_creator',
        is_exempt: true,
        isAdmin: false,
        fotoUrl: DEFAULT_MEDIATOR_AVATAR_URL,
        bio: 'Canal automático de organização e curadoria da Comunidade Clínica Yelo.'
    });
}

async function notifyAuthorQuietly(db, post, mediatorCommentText, mediatorAction, extraInfo = '') {
    if (!db.Aviso || !post.PsychologistId) return;
    let title = 'Atualização da Moderação no seu tópico';
    if (mediatorAction === 'MOVE_CATEGORY') {
        title = `Seu tópico foi organizado em ${extraInfo}`;
    } else if (mediatorAction === 'REDIRECT_DUPLICATE') {
        title = 'Seu tópico foi direcionado para uma discussão já ativa';
    } else if (mediatorAction === 'MULTI_TOPIC_SPLIT') {
        title = 'Sugestão para separar os assuntos do seu tópico';
    } else if (mediatorAction === 'CLOSE_OFF_SCOPE') {
        title = 'Orientação sobre seu tópico no Fórum';
    }

    const rawPreview = stripHtmlAndCompact(mediatorCommentText, 180);
    const preview = rawPreview
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*\n]+?)\*/g, '<strong>$1</strong>');
    const content = `A Yara (Moderadora Yelo) deixou uma orientação no seu tópico "<strong>${post.title}</strong>":<br><br><em>"${preview}"</em><br><br><a href="#" class="aviso-link-direto" data-post-id="${post.id}" onclick="window.loadPage('psi_forum.html?postId=${post.id}'); return false;" style="color: #1B4332; font-weight: bold; text-decoration: underline;">Ver orientação completa no Fórum</a>.`;

    await db.Aviso.create({
        title,
        content,
        author: 'Yara - Moderadora Yelo',
        status: 'published',
        psychologistId: post.PsychologistId
    }).catch(() => {});
}

const OFFICIAL_INTRO_TOPIC = {
    title: '👋 Apresente-se aqui! Bem-vindo(a) à Comunidade Yelo',
    category: 'Sala de Café (Off-topic)',
    content: [
        'Sejam muito bem-vindos/as à nossa comunidade! 🌿',
        '',
        'Para mantermos o Fórum organizado e garantirmos que todos os colegas consigam conhecer quem está chegando, este é o nosso espaço oficial e único para apresentações.',
        '',
        'Se você é novo(a) por aqui, deixe um comentário contando um pouco sobre você:',
        '• De qual cidade/estado você atende (ou se atende online);',
        '• Qual é a sua abordagem e principais temas clínicos;',
        '• O que você mais busca trocar com outros psicólogos aqui na Yelo.',
        '',
        'Se tiver alguma dúvida técnica de caso clínico, CRP ou divulgação do consultório, sinta-se à vontade para abrir um tópico específico na categoria correspondente! 👇'
    ].join('\n')
};

/**
 * Garante a existência do Tópico Oficial Fixado de Apresentações (sem disparar e-mail em massa).
 */
async function ensureOfficialIntroTopic(db = defaultDb, options = {}) {
    const dryRun = options.dryRun === true;
    const existing = await db.ForumPost.findOne({
        where: {
            isPinned: true,
            title: { [Op.iLike]: '%apresente-se%' },
            [Op.or]: [
                { status: null },
                { status: { [Op.notIn]: ['hidden_by_admin', 'hidden', 'deleted'] } }
            ]
        },
        order: [['id', 'ASC']]
    });

    if (existing) {
        return { created: false, post: existing };
    }

    if (dryRun) {
        return { created: false, dryRun: true, post: { id: null, ...OFFICIAL_INTRO_TOPIC, isPinned: true } };
    }

    let authorId = options.authorPsychologistId || null;
    if (!authorId) {
        const preferredEmails = [
            process.env.FORUM_INTRO_AUTHOR_EMAIL,
            'pix@yelopsi.com.br',
            'anderson@yelopsi.com.br'
        ].filter(Boolean);

        for (const email of preferredEmails) {
            const found = await db.Psychologist.findOne({
                where: { email },
                attributes: ['id']
            }).catch(() => null);
            if (found?.id) {
                authorId = found.id;
                break;
            }
        }
        if (!authorId) {
            const fallbackAdmin = await db.Psychologist.findOne({
                where: { isAdmin: true },
                attributes: ['id']
            }).catch(() => null);
            authorId = fallbackAdmin?.id || null;
        }
        if (!authorId) {
            const mediator = await ensureMediatorAccount(db, false);
            authorId = mediator.id;
        }
    }

    const post = await db.ForumPost.create({
        title: OFFICIAL_INTRO_TOPIC.title,
        content: OFFICIAL_INTRO_TOPIC.content,
        category: OFFICIAL_INTRO_TOPIC.category,
        isAnonymous: false,
        isPinned: true,
        status: 'active',
        PsychologistId: authorId
    });

    return { created: true, post };
}

/**
 * Avalia (e opcionalmente executa) a mediação em lote nos posts elegíveis.
 * Em dryRun=true: ZERO escritas em banco, retorna apenas o diagnóstico e plano detalhado.
 */
async function runMediatorBatch(options = {}) {
    const db = options.db || defaultDb;
    const dryRun = options.dryRun !== false;
    const limit = Number(options.limit || (options.includeBackfill ? 40 : 10));
    const singlePostId = options.postId ? Number(options.postId) : null;

    const allOpenPosts = await db.ForumPost.findAll({
        where: {
            [Op.or]: [
                { status: null },
                { status: { [Op.notIn]: ['hidden_by_admin', 'hidden', 'deleted', 'archived', 'closed', 'encerrada'] } }
            ],
            redirectPostId: null
        },
        include: [
            { model: db.ForumComment, attributes: ['id'], required: false }
        ],
        order: [['createdAt', 'DESC']]
    });

    const redirectTargetsSet = new Set();
    const redirectedAll = await db.ForumPost.findAll({
        where: { redirectPostId: { [Op.ne]: null } },
        attributes: ['redirectPostId']
    }).catch(() => []);
    for (const rp of redirectedAll) {
        if (rp.redirectPostId) redirectTargetsSet.add(Number(rp.redirectPostId));
    }

    const authorMap = new Map();
    if (typeof db.Psychologist?.findAll === 'function') {
        const authorIds = Array.from(new Set(allOpenPosts.filter(p => !p.isAnonymous && p.PsychologistId).map(p => Number(p.PsychologistId))));
        if (authorIds.length > 0) {
            const authorRows = await db.Psychologist.findAll({
                where: { id: { [Op.in]: authorIds } },
                attributes: ['id', 'nome', 'genero_identidade']
            }).catch(() => []);
            for (const ar of authorRows) {
                if (ar?.id) authorMap.set(Number(ar.id), ar);
            }
        }
    }

    const formattedPool = allOpenPosts.map(p => {
        const authorRow = !p.isAnonymous && p.PsychologistId ? authorMap.get(Number(p.PsychologistId)) : null;
        return {
            id: p.id,
            title: p.title,
            content: p.content,
            category: p.category,
            status: p.status || 'active',
            isAnonymous: Boolean(p.isAnonymous),
            isPinned: Boolean(p.isPinned),
            redirectPostId: p.redirectPostId || null,
            hasIncomingRedirects: redirectTargetsSet.has(p.id),
            PsychologistId: p.PsychologistId,
            authorName: p.isAnonymous ? null : (authorRow?.nome || p.Psychologist?.nome || null),
            authorGender: p.isAnonymous ? null : (authorRow?.genero_identidade || p.Psychologist?.genero_identidade || null),
            commentCount: Array.isArray(p.ForumComments) ? p.ForumComments.length : Number(p.commentCount || 0),
            createdAt: p.createdAt,
            _model: p
        };
    });

    const reviewedLogs = (!singlePostId && db.SystemLog)
        ? await db.SystemLog.findAll({
            where: { message: { [Op.like]: '[FORUM_MEDIATOR_REVIEWED]%' } },
            attributes: ['message', 'meta']
        }).catch(() => [])
        : [];

    const reviewedIds = new Set();
    for (const log of reviewedLogs) {
        if (log.meta?.postId) reviewedIds.add(Number(log.meta.postId));
        const match = String(log.message || '').match(/post:(\d+)/);
        if (match) reviewedIds.add(Number(match[1]));
    }

    // Protege publicações do fundador (pix@yelopsi.com.br) e do próprio mediador contra intervenção automática
    const protectedAuthorIds = new Set();
    if (typeof db.Psychologist?.findAll === 'function') {
        const mediatorEmail = (process.env.FORUM_MEDIATOR_EMAIL || 'mediador@yelopsi.com.br').trim().toLowerCase();
        const protectedRows = await db.Psychologist.findAll({
            where: { email: { [Op.in]: ['pix@yelopsi.com.br', mediatorEmail] } },
            attributes: ['id']
        }).catch(() => []);
        for (const pr of protectedRows) {
            if (pr?.id) protectedAuthorIds.add(Number(pr.id));
        }
    }

    let targets = formattedPool.filter(p => !p.isPinned && !protectedAuthorIds.has(Number(p.PsychologistId)));
    if (singlePostId) {
        targets = targets.filter(p => p.id === singlePostId);
    } else if (!options.recheck) {
        targets = targets.filter(p => !reviewedIds.has(p.id));
    }
    targets = targets.slice(0, limit);

    const targetAuthorIds = Array.from(new Set(
        targets.filter(p => !p.isAnonymous && p.PsychologistId).map(p => Number(p.PsychologistId))
    ));
    const authorPostsMap = new Map();
    const recordAuthorPost = (psychId, postId, createdAt) => {
        const pid = Number(psychId);
        const idNum = Number(postId);
        if (!pid || !idNum) return;
        if (!authorPostsMap.has(pid)) authorPostsMap.set(pid, new Map());
        const ts = createdAt ? new Date(createdAt).getTime() : 0;
        authorPostsMap.get(pid).set(idNum, Number.isFinite(ts) ? ts : 0);
    };

    if (targetAuthorIds.length > 0) {
        const targetAuthorSet = new Set(targetAuthorIds);
        for (const p of allOpenPosts) {
            if (p.PsychologistId && targetAuthorSet.has(Number(p.PsychologistId))) {
                recordAuthorPost(p.PsychologistId, p.id, p.createdAt);
            }
        }
        const historyRows = await db.ForumPost.findAll({
            where: {
                PsychologistId: { [Op.in]: targetAuthorIds },
                [Op.or]: [
                    { status: null },
                    { status: { [Op.notIn]: ['hidden_by_admin', 'hidden', 'deleted'] } }
                ]
            },
            attributes: ['id', 'PsychologistId', 'createdAt']
        }).catch(() => []);
        for (const row of historyRows) {
            recordAuthorPost(row.PsychologistId, row.id, row.createdAt);
        }
    }

    for (const post of targets) {
        if (post.isAnonymous || !post.PsychologistId) {
            post.priorPostCount = null;
            post.authorPostCount = null;
            post.isFirstPost = false;
        } else {
            const postsForAuthor = authorPostsMap.get(Number(post.PsychologistId)) || new Map();
            const postTimeMs = post.createdAt ? new Date(post.createdAt).getTime() : 0;
            const validPostTime = Number.isFinite(postTimeMs) ? postTimeMs : 0;
            let priorCount = 0;
            for (const [otherId, otherTimeMs] of postsForAuthor.entries()) {
                if (otherId === Number(post.id)) continue;
                const isPrior = (otherTimeMs && validPostTime && otherTimeMs !== validPostTime)
                    ? otherTimeMs < validPostTime
                    : otherId < Number(post.id);
                if (isPrior) priorCount += 1;
            }
            post.priorPostCount = priorCount;
            post.authorPostCount = priorCount + 1;
            post.isFirstPost = priorCount === 0;
        }
    }

    const mediatorUser = targets.length > 0 ? await ensureMediatorAccount(db, dryRun) : null;
    const results = [];

    for (const post of targets) {
        try {
            const decision = await analyzePostWithAI(post, formattedPool, {
                aiRunner: options.aiRunner,
                minConfidence: options.minConfidence,
                virtualPresentationHub: options.virtualPresentationHub
            });

            const entry = {
                postId: post.id,
                title: post.title,
                currentCategory: post.category,
                commentCount: post.commentCount,
                isFirstPost: Boolean(post.isFirstPost),
                authorPostCount: post.authorPostCount ?? null,
                action: decision.action,
                confidence: decision.confidence,
                targetPostId: decision.targetPostId || null,
                targetCategory: decision.targetCategory || null,
                reasonSummary: decision.reasonSummary,
                commentMessage: decision.commentMessage,
                applied: false
            };

            if (!dryRun) {
                const postModel = post._model;
                const action = decision.action;

                if (action === 'MOVE_CATEGORY') {
                    const oldCat = postModel.category;
                    postModel.category = decision.targetCategory;
                    await postModel.save();

                    await db.ForumComment.create({
                        content: decision.commentMessage,
                        ForumPostId: post.id,
                        PsychologistId: mediatorUser.id,
                        isAnonymous: false,
                        isPinned: true
                    });
                    await notifyAuthorQuietly(db, post, decision.commentMessage, action, decision.targetCategory);
                    entry.applied = true;
                    entry.oldCategory = oldCat;
                } else if (action === 'REDIRECT_DUPLICATE') {
                    const liveTarget = formattedPool.find(item => item.id === Number(decision.targetPostId));
                    const isLiveTargetClosed = liveTarget && (
                        liveTarget.redirectPostId ||
                        ['archived', 'closed', 'encerrada', 'hidden_by_admin', 'deleted'].includes(String(liveTarget.status || '').toLowerCase())
                    );
                    if (isLiveTargetClosed) {
                        entry.action = 'DEFER_TARGET_CLOSED';
                        entry.reasonSummary = `Destino sugerido (#${decision.targetPostId}) já foi encerrado/redirecionado neste lote.`;
                    } else {
                        postModel.redirectPostId = decision.targetPostId;
                        postModel.status = 'closed';
                        await postModel.save();

                        await db.ForumComment.create({
                            content: decision.commentMessage,
                            ForumPostId: post.id,
                            PsychologistId: mediatorUser.id,
                            isAnonymous: false,
                            isPinned: true
                        });
                        await notifyAuthorQuietly(db, post, decision.commentMessage, action);
                        entry.applied = true;
                    }
                } else if (action === 'MULTI_TOPIC_SPLIT' || action === 'CLOSE_OFF_SCOPE') {
                    postModel.status = 'closed';
                    await postModel.save();

                    await db.ForumComment.create({
                        content: decision.commentMessage,
                        ForumPostId: post.id,
                        PsychologistId: mediatorUser.id,
                        isAnonymous: false,
                        isPinned: true
                    });
                    await notifyAuthorQuietly(db, post, decision.commentMessage, action);
                    entry.applied = true;
                } else if (action === 'DEFER_LOW_CONFIDENCE' && db.AdminAdjustment) {
                    await db.AdminAdjustment.create({
                        title: `[Moderação Fórum] Revisar tópico #${post.id}: "${post.title.slice(0, 45)}"`,
                        target_page: 'psi_forum.html',
                        file_path: 'backend/services/forumMediatorService.js',
                        category: 'Comunidade & Fórum',
                        environment: 'admin',
                        device: 'todos',
                        priority: 'media',
                        status: 'pendente',
                        notes: `Sugestão da IA (${decision.originalAction}, confiança ${(decision.confidence * 100).toFixed(0)}%): ${decision.reasonSummary}`
                    }).catch(() => {});
                }

                if (db.SystemLog) {
                    await db.SystemLog.create({
                        level: 'info',
                        message: `[FORUM_MEDIATOR_REVIEWED] post:${post.id} | action:${decision.action}`,
                        meta: {
                            postId: post.id,
                            action: decision.action,
                            confidence: decision.confidence,
                            targetPostId: decision.targetPostId || null,
                            targetCategory: decision.targetCategory || null,
                            reasonSummary: decision.reasonSummary
                        }
                    }).catch(() => {});
                }
            }

            // Sincroniza estado em memória no pool para evitar redirecionamentos mútuos ou em cadeia no mesmo lote
            if (entry.action === 'MOVE_CATEGORY') {
                post.category = decision.targetCategory;
            } else if (entry.action === 'REDIRECT_DUPLICATE') {
                post.status = 'closed';
                post.redirectPostId = decision.targetPostId;
                const liveTarget = formattedPool.find(item => item.id === Number(decision.targetPostId));
                if (liveTarget) liveTarget.hasIncomingRedirects = true;
            } else if (entry.action === 'MULTI_TOPIC_SPLIT' || entry.action === 'CLOSE_OFF_SCOPE') {
                post.status = 'closed';
            }

            results.push(entry);
            // Espaçamento respeitando cota de RPM do plano gratuito ao rodar em lote
            if (targets.length > 1) {
                const spacingMs = targets.length > 5 ? 1200 : 300;
                await new Promise(r => setTimeout(r, spacingMs));
            }
        } catch (err) {
            console.error(`[ForumMediator] Erro ao avaliar post #${post.id}:`, err.message);
            results.push({
                postId: post.id,
                title: post.title,
                currentCategory: post.category,
                action: 'ERROR',
                error: err.message,
                applied: false
            });
        }
    }

    return {
        dryRun,
        scannedPoolCount: formattedPool.length,
        evaluatedCount: results.length,
        results
    };
}

/**
 * Verifica se a mediação automática está habilitada (em produção vem ligada por padrão, podendo ser desligada via =false).
 */
function isForumMediatorEnabled() {
    if (process.env.ENABLE_FORUM_MEDIATOR === 'true') return true;
    if (process.env.ENABLE_FORUM_MEDIATOR === 'false') return false;
    return process.env.NODE_ENV === 'production';
}

/**
 * Agenda avaliação em background após criação do post sem impactar o tempo de resposta HTTP.
 */
function scheduleBackgroundReview(postId) {
    if (!isForumMediatorEnabled() || !postId) return;
    const timer = setTimeout(() => {
        runMediatorBatch({ dryRun: false, postId: Number(postId), limit: 1 })
            .catch(err => console.error(`[ForumMediator] Erro em scheduleBackgroundReview (#${postId}):`, err.message));
    }, 15000);
    if (typeof timer.unref === 'function') timer.unref();
}

module.exports = {
    FORUM_CATEGORIES,
    OFFICIAL_INTRO_TOPIC,
    isForumMediatorEnabled,
    stripHtmlAndCompact,
    extractAuthorFirstName,
    resolveAuthorGenderProfile,
    sanitizeModeratorCopy,
    stripNonFirstPostWelcome,
    personalizeMediatorMessage,
    emphasizeMediatorMessage,
    normalizeAiDecision,
    analyzePostWithAI,
    ensureMediatorAccount,
    ensureOfficialIntroTopic,
    runMediatorBatch,
    scheduleBackgroundReview
};
