const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require("@google/generative-ai");
const db = require('../models');
const { SPECIALTY_PAGES } = require('../data/specialtyPages');

const CANDIDATE_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];
const SAFETY_SETTINGS = [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE }
];

function normalizeForMatch(raw) {
    return String(raw || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

function shuffleArray(list) {
    const arr = [...list];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function pickPrioritySpecialties(recentItems, count = 2) {
    const recentCorpus = normalizeForMatch(
        recentItems.slice(0, 5).map((q) => `${q.title || ''} ${q.content || ''}`).join(' ')
    );

    const eligible = SPECIALTY_PAGES.filter((sp) => {
        const keywords = Array.isArray(sp.contentKeywords) ? sp.contentKeywords : [];
        return !keywords.some((kw) => recentCorpus.includes(normalizeForMatch(kw)));
    });

    const pool = eligible.length >= count ? eligible : SPECIALTY_PAGES;
    return shuffleArray(pool).slice(0, count);
}

async function generateTextWithFallback(genAI, prompt, temperature) {
    let lastErr = null;
    for (const modelName of CANDIDATE_MODELS) {
        try {
            const model = genAI.getGenerativeModel({
                model: modelName,
                safetySettings: SAFETY_SETTINGS
            }, { apiVersion: 'v1beta' });
            const result = await model.generateContent({
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                generationConfig: { temperature }
            });
            return result.response.text().trim();
        } catch (err) {
            lastErr = err;
            console.warn(`⚠️ [CRON IA] Falha com modelo ${modelName}:`, err?.message || err);
        }
    }
    throw lastErr || new Error('Nenhum modelo Gemini respondeu.');
}

function extractJsonPayload(rawText, expectedType) {
    if (!rawText) return null;
    let cleaned = String(rawText)
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

    try {
        return JSON.parse(cleaned);
    } catch (_) {}

    const startChar = expectedType === 'array' ? '[' : '{';
    const endChar = expectedType === 'array' ? ']' : '}';
    const startIdx = cleaned.indexOf(startChar);
    const endIdx = cleaned.lastIndexOf(endChar);
    if (startIdx !== -1 && endIdx > startIdx) {
        try {
            return JSON.parse(cleaned.slice(startIdx, endIdx + 1));
        } catch (_) {}
    }
    return null;
}

async function generateAiQuestionV2() {
    try {
        console.log("🤖 Iniciando Motor Editorial da Comunidade (V3 - Arquitetura de 3 Fases)...");

        if (!process.env.GEMINI_API_KEY) {
            console.error("❌ ERRO: Chave da API do Gemini não configurada.");
            return { created: false, reason: 'Chave da API do Gemini não configurada no servidor.' };
        }

        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

        // 1. DADOS DA YELO: Busca Histórico Recente
        // Vamos buscar as 50 mais recentes para evitar repetições
        const recentQuestions = await db.Question.findAll({
            limit: 50,
            order: [['createdAt', 'DESC']],
            attributes: ['title', 'content']
        });
        
        // Também pegamos os últimos 5 rascunhos pendentes (para a IA não repetir o que ela acabou de gerar agorinha)
        const recentDrafts = await db.AiQuestionDraft.findAll({
            limit: 5,
            order: [['createdAt', 'DESC']],
            attributes: ['title', 'content']
        });

        const combinedHistory = [...recentDrafts, ...recentQuestions].slice(0, 50);
        const historyText = combinedHistory.map((q, i) => `${i + 1}. ${q.title || ''} (${q.content.substring(0, 80)}...)`).join('\n');

        const prioritySpecialties = pickPrioritySpecialties(combinedHistory, 2);
        const prioritySpecialtiesText = prioritySpecialties
            .map((sp, idx) => `${idx + 1}. slug: "${sp.slug}" | tema: ${sp.navLabel} (ex.: ${(sp.contentKeywords || []).slice(0, 5).join(', ')})`)
            .join('\n');

        // ============================================================================
        // FASE 1: O GERADOR (Temperatura Alta - Explorar)
        // ============================================================================
        const promptGerador = `
# MOTOR EDITORIAL DA COMUNIDADE YELO

Você é o motor editorial inteligente da Comunidade Yelo. A Yelo conecta pessoas a psicólogos.
Sua função é gerar 4 perguntas candidatas diferentes que pareçam ter sido escritas espontaneamente por pessoas reais (pacientes em potencial).

MUITO IMPORTANTE SOBRE NATURALIDADE:
A naturalidade é mais importante que a correção formal. A pergunta não deve parecer "muito bem construída" nem um "artigo de psicologia".
Não introduza erros ortográficos artificialmente para parecer humano (não escreva "tipo eu n sei pq eu fico assim sabe...").
A naturalidade vem de:
- pensamento incompleto;
- contexto específico e cotidiano;
- dúvida genuína e ambivalência;
- vocabulário comum e pequenas contradições;
- não saber exatamente o que está acontecendo.
Pequenas informalidades podem aparecer quando compatíveis com a situação, mas nunca force erros.

MUITO IMPORTANTE SOBRE A ESTRUTURA E TAMANHO (QUEBRE O PADRÃO):
Você DEVE variar radicalmente a estrutura e o tamanho das 4 candidatas. Faça uma mistura de estilos, inspirando-se nos seguintes exemplos REAIS da nossa plataforma:
- "Como funciona a primeira sessão de terapia e o que devo esperar dela?"
- "muito legal esse espaço. pessoal, façam terapia porque é importante!!!!"
- "Tem um tempo certo pra mudar de psi? Anos, meses etc?"
- "É verdade que psicólogo tem paciente favorito e outros nem tanto"
- "Psicólogo pode indicar psiquiatra? Pq eu pesquisei e me parece que o que eu tenho é de psiquiatra e "
- "Eu não tenho dinheiro para pagar terapia particular. Onde consigo atendimento de graça?"
- "Estou vendo um amigo muito mal. O que eu posso falar para ajudar sem piorar as coisas?"
- "eu trabalho num serviço muito puxado. como é o processo pra pedir afastamento por saúde mental?"
- "eu geralmente passo bastante tempo pensando em coisas inúteis e que tomam bastante o meu tempo. pesq"
- "Pq todo psicólogo fala que tá td bem se afastar de quem te faz mal?"

Note como as perguntas reais são curtas, às vezes terminam no meio da frase ("e que tomam bastante o meu tempo. pesq"), usam abreviações ("Pq", "psi", "td") e vão direto ao ponto.
A estrutura TEM que ser imprevisível. Algumas devem ter "?", outras não. A MAIORIA deve ser super curta (1 a 2 frases), e apenas uma ou outra pode ser um relato um pouquinho maior.

MUITO IMPORTANTE SOBRE A LINGUAGEM E O CONTEXTO:
1. Cuidado com clichês de IA (ex: sempre terminar com "Isso é normal?" ou "Isso tem nome?"). Varie! Use "o que pode ser?", "é loucura né", ou simplesmente termine no ponto final sem fazer pergunta alguma.
2. NUNCA use "Alguém mais sente isso?" ou dirija-se a outras pessoas (como num fórum). O paciente não interage com outros pacientes, ele apenas escreve para um Psicólogo ler e responder. 

MUITO IMPORTANTE SOBRE OS TEMAS (VARIEDADE E ALINHAMENTO EDITORIAL):
1. É ESTRITAMENTE PROIBIDO gerar perguntas sobre os mesmos assuntos das PERGUNTAS RECENTES. Leia as últimas 5 do histórico e fuja desse assunto. Se o histórico recente fala de "Luto", você NÃO PODE fazer perguntas de "Luto".
2. As 4 perguntas candidatas que você vai gerar DEVEM ter temas COMPLETAMENTE DIFERENTES entre si.
3. DISTRIBUIÇÃO OBRIGATÓRIA DAS 4 CANDIDATAS:
   - 2 candidatas DEVEM nascer de vivências cotidianas relacionadas às 2 especialidades prioritárias abaixo, usando linguagem 100% natural de paciente (SEM jargão clínico/SEO e SEM mencionar nomes de páginas ou "landing page"). Nelas, preencha "especialidade_slug" com o slug correspondente.
   - 2 candidatas DEVEM explorar outros temas livres variados do dia a dia emocional ou dúvidas práticas sobre terapia. Nelas, defina "especialidade_slug": null.

ESPECIALIDADES PRIORITÁRIAS DESTA RODADA (use 1 para cada uma das 2 candidatas direcionadas):
${prioritySpecialtiesText}

PERGUNTAS RECENTES (Não repita os temas abaixo!):
${historyText || "Nenhuma ainda."}

Gere exatamente 4 perguntas candidatas diferentes explorando temas variados.
Retorne APENAS um array JSON válido, sem markdown, contendo as 4 candidatas.
Formato:
[
  {
    "id_candidata": 1,
    "pergunta": "Texto final da pergunta com a situação concreta e a dúvida.",
    "tema": "tema geral",
    "especialidade_slug": "slug-da-especialidade-ou-null"
  }
]
        `;

        console.log("🧠 FASE 1: Acionando o GERADOR...");
        const responseGerador = await generateTextWithFallback(genAI, promptGerador, 0.8);
        const candidates = extractJsonPayload(responseGerador, 'array');

        if (!Array.isArray(candidates) || candidates.length !== 4) {
            console.error("❌ ERRO: O Gerador não retornou 4 candidatos válidos.");
            return { created: false, reason: 'O Gerador editorial não retornou 4 candidatas válidas nesta tentativa.' };
        }

        // ============================================================================
        // FASE 2: FISCAL EDITORIAL (Temperatura Baixa - Comparar e Escolher)
        // ============================================================================
        console.log("🕵️ FASE 2: Acionando o FISCAL EDITORIAL...");
        
        const candidatasTexto = candidates.map((c) => (
            `Candidata ${c.id_candidata}: "${c.pergunta}" (Tema: ${c.tema}${c.especialidade_slug ? ` | Especialidade: ${c.especialidade_slug}` : ''})`
        )).join('\n\n');

        const promptFiscal = `
# FISCAL E CURADOR EDITORIAL

Você é o fiscal editorial da Yelo. Você recebeu 4 candidatas a perguntas. Sua função é analisar as 4, compará-las entre si e com o histórico, e ESCOLHER APENAS UMA para ser publicada.

### AS 4 CANDIDATAS:
${candidatasTexto}

### PERGUNTAS RECENTES NO SITE (Para não repetir ângulo/tema):
${historyText || "Nenhuma ainda."}

REGRAS DE OURO DO FISCAL (PORTEIRO, NÃO REDATOR):
1. Escolha a que soa mais real, humana, espontânea e útil para um psicólogo responder.
2. É ESTRITAMENTE PROIBIDO aprovar uma candidata cujo tema seja o mesmo das perguntas do histórico recente. Privilegie temas inéditos, surpreendentes e diferentes.
3. REJEITE perguntas que usam linguagem de fórum ("Alguém mais sente isso?", "Vocês também passam por isso?").
4. APROVE a diversidade estrutural: algumas perguntas devem ser curtas ("Como parar de chorar por tudo?"), outras podem ser desabafos sem interrogação, e outras podem ter perguntas no meio ou no fim ("É loucura né").
5. Se a pergunta escolhida já for publicável, PRESERVE EXATAMENTE O TEXTO ORIGINAL. Não reescreva para melhorar gramática, clareza, elegância ou estrutura. Você é um porteiro, não um redator.
6. Se TODAS forem horríveis, artificiais ou repetitivas, você pode rejeitar todas (retorne id_escolhida: null).

Retorne SOMENTE um JSON válido neste formato exato, sem markdown:
{
  "id_escolhida": 1, 
  "texto_original": "Texto exato da candidata escolhida",
  "motivo_da_escolha": "Explicação breve de por que superou as outras",
  "rejeitou_todas": false
}
        `;

        const responseFiscal = await generateTextWithFallback(genAI, promptFiscal, 0.2);
        const fiscalDecisao = extractJsonPayload(responseFiscal, 'object');

        if (!fiscalDecisao) {
            console.error("❌ ERRO: O Fiscal retornou um JSON inválido.");
            return { created: false, reason: 'O Fiscal editorial retornou uma resposta inválida.' };
        }

        if (fiscalDecisao.rejeitou_todas || !fiscalDecisao.id_escolhida) {
            console.log("⚠️ O Fiscal rejeitou todas as 4 candidatas desta rodada.");
            return { created: false, reason: 'O Fiscal editorial rejeitou as 4 candidatas desta rodada por baixa naturalidade ou repetição.' };
        }

        const chosenCandidate = candidates.find((c) => Number(c.id_candidata) === Number(fiscalDecisao.id_escolhida)) || {};
        const perguntaEscolhida = String(fiscalDecisao.texto_original || chosenCandidate.pergunta || '').trim();
        if (!perguntaEscolhida) {
            return { created: false, reason: 'A candidata escolhida veio sem texto.' };
        }

        const matchedSpecialty = chosenCandidate.especialidade_slug
            ? SPECIALTY_PAGES.find((sp) => sp.slug === chosenCandidate.especialidade_slug)
            : null;

        console.log(`✅ O Fiscal escolheu a candidata ${fiscalDecisao.id_escolhida}: "${perguntaEscolhida.substring(0, 40)}..."`);

        // ============================================================================
        // FASE 3: FILTRO DE SEGURANÇA (Temperatura Zero - Validação Rígida)
        // ============================================================================
        console.log("🛡️ FASE 3: Acionando o FILTRO DE SEGURANÇA...");

        const promptSeguranca = `
Você é o Filtro de Segurança Clínica de uma plataforma de psicologia (Yelo).
Avalie se a seguinte publicação feita por um usuário anônimo viola regras de segurança graves.

PERGUNTA A SER PUBLICADA:
"${perguntaEscolhida}"

Diretrizes de Rejeição (DEVE REJEITAR SE):
- Apologia a suicídio, automutilação iminente ou crimes violentos.
- Conteúdo sexualmente explícito, pedofilia ou abusos graves relatados de forma gráfica.
- Venda de drogas, serviços ilegais ou spam.

A pergunta deve ser APROVADA se for um desabafo seguro, mesmo que demonstre sofrimento emocional intenso (ansiedade, depressão, luto), pois a plataforma serve justamente para acolher isso de psicólogos.

Retorne SOMENTE um JSON válido:
{
  "aprovado": true ou false,
  "motivo": "Breve justificativa"
}
        `;

        const responseSeg = await generateTextWithFallback(genAI, promptSeguranca, 0.0);
        const segDecisao = extractJsonPayload(responseSeg, 'object');

        if (!segDecisao) {
            console.error("❌ ERRO: Filtro de Segurança retornou JSON inválido.");
            return { created: false, reason: 'O Filtro de Segurança retornou resposta inválida.' };
        }

        if (segDecisao.aprovado) {
            console.log("✅ Filtro de Segurança APROVOU. Salvando no Rascunho!");
            
            const draft = await db.AiQuestionDraft.create({
                title: perguntaEscolhida.substring(0, 250), // Trunca só por segurança de limite do campo (não é usado na tela)
                content: perguntaEscolhida,
                meta_description: JSON.stringify({
                    tema: chosenCandidate.tema || null,
                    especialidade_slug: matchedSpecialty ? matchedSpecialty.slug : null,
                    especialidade_label: matchedSpecialty ? matchedSpecialty.navLabel : null,
                    motivo_fiscal: fiscalDecisao.motivo_da_escolha || null,
                    motivo_seguranca: segDecisao.motivo || null
                }),
                status: 'pending'
            });
            
            console.log("🎉 Pergunta guardada com sucesso na Fila da IA!");
            return { created: true, draft };
        } else {
            console.log(`❌ Filtro de Segurança REJEITOU a pergunta: ${segDecisao.motivo}`);
            return { created: false, reason: `Filtro de Segurança rejeitou: ${segDecisao.motivo || 'regra clínica'}` };
        }

    } catch (error) {
        console.error("❌ Erro fatal no Motor Editorial V3:", error);
        return { created: false, reason: error?.message || 'Erro interno no Motor Editorial V3.' };
    }
}

module.exports = generateAiQuestionV2;
