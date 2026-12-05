const db = require('../models');
const { Op } = require('sequelize');
const seoService = require('./seoService'); // Importa a IA para gerar os textos de conexão

// Variaveis globais de cache para o Motor de Match
// (Removido cache de impressões pois usaremos Cotas Dinâmicas baseadas em conversões)

const WEIGHTS = {
    CLINICAL: 0.65,
    OPERATIONAL: 0.35
};

const DEFAULT_NEGOTIABLE_REFERENCE_PRICE = 80;
const REFERENCE_PRICE_CACHE_TTL_MS = 60 * 60 * 1000;
let cachedReferencePrice = { value: null, source: null, updatedAt: 0 };

const normalizeTheme = (str) => String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const MAPA_TEMAS = {
    "Ansiedade, Estresse ou Tristeza": ["Ansiedade", "Estresse", "Tristeza", "Depressão"],
    "Amor, Relacionamentos e Sexualidade": ["Relacionamentos", "Sexualidade"],
    "Autoconhecimento e Autoestima": ["Autoconhecimento", "Autoestima"],
    "Carreira e Trabalho": ["Carreira", "Trabalho"],
    "Luto ou Traumas": ["Luto", "Traumas"],
    "Ansiedade ou Estresse": ["Ansiedade", "Estresse"],
    "Depressão ou Tristeza": ["Depressão", "Tristeza"]
};

const NORMALIZED_MAPA_TEMAS = Object.entries(MAPA_TEMAS).reduce((acc, [key, values]) => {
    acc[normalizeTheme(key)] = values.map(normalizeTheme);
    return acc;
}, {});

const MAPA_CARACTERISTICAS = {
    "LGBTQIAPN+ Friendly 🏳️‍🌈": ["LGBTQIAPN+ Friendly 🏳️‍🌈", "LGBTQIAPN+ friendly", "Afirmativa"],
    "Que faça parte da comunidade LGBTQIAPN+": ["Faz parte da comunidade LGBTQIAPN+ / Afirmativa", "Comunidade LGBTQIAPN+", "Que faça parte da comunidade LGBTQIAPN+"],
    "Pessoa não-branca ou com prática antirracista": ["Pessoa não-branca // Prática Antirracista", "Antirracista", "Negritude", "Pessoa não-branca // Antirracista", "Que seja uma pessoa não-branca (racializada) / prática antirracista"],
    "Que tenha uma perspectiva feminista": ["Perspectiva Feminista", "Feminista", "Perspetiva feminista", "Que tenha uma perspectiva feminista"],
    "Especialista em Neurodiversidade (TDAH, Autismo)": ["Neurodiversidade (TDAH, Autismo)", "Neurodiversidade", "TDAH", "Autismo", "Que entenda de neurodiversidade (TDAH, Autismo, etc.)"]
};

const parsePriceRange = (rangeString) => {
    if (!rangeString || typeof rangeString !== 'string') return { min: 0, max: 99999 };
    const lower = rangeString.toLowerCase();
    const numbers = rangeString.match(/\d+/g);
    if (lower.includes('acima')) {
        const min = numbers && numbers[0] ? parseInt(numbers[0], 10) : 150;
        return { min, max: 99999 };
    }
    if (!numbers || numbers.length === 0) return { min: 0, max: 99999 };
    if (numbers.length === 1 && (lower.includes('até') || lower.includes('ate'))) {
        return { min: 0, max: parseInt(numbers[0], 10) };
    }
    const min = parseInt(numbers[0], 10);
    const max = numbers.length > 1 ? parseInt(numbers[1], 10) : (min === 0 ? 99999 : min);
    return { min, max };
};

const getPlatformReferencePrice = async (forceRefresh = false) => {
    const now = Date.now();
    if (!forceRefresh && cachedReferencePrice.value !== null && (now - cachedReferencePrice.updatedAt) < REFERENCE_PRICE_CACHE_TTL_MS) {
        return cachedReferencePrice;
    }

    try {
        const rows = await db.sequelize.query(`
            WITH click_prices AS (
                SELECT
                    w."dealClosed",
                    w."createdAt",
                    CASE
                        WHEN COALESCE(p.valor_sessao_numero, 0) > 0 THEN p.valor_sessao_numero
                        WHEN p.tipo_cobranca = 'mensal' AND COALESCE(p.valor_mensal_numero, 0) > 0 THEN p.valor_mensal_numero / 4.0
                        ELSE NULL
                    END AS effective_price
                FROM "WhatsAppClickLogs" w
                JOIN "Psychologists" p ON p.id = w."psychologistId"
            )
            SELECT
                COUNT(*) FILTER (WHERE effective_price IS NOT NULL AND "dealClosed" IN ('yes', 'started') AND "createdAt" >= NOW() - INTERVAL '90 days')::int AS closed_90d_cnt,
                AVG(effective_price) FILTER (WHERE effective_price IS NOT NULL AND "dealClosed" IN ('yes', 'started') AND "createdAt" >= NOW() - INTERVAL '90 days') AS closed_90d_avg,
                COUNT(*) FILTER (WHERE effective_price IS NOT NULL AND "dealClosed" IN ('yes', 'started'))::int AS closed_all_cnt,
                AVG(effective_price) FILTER (WHERE effective_price IS NOT NULL AND "dealClosed" IN ('yes', 'started')) AS closed_all_avg,
                COUNT(*) FILTER (WHERE effective_price IS NOT NULL AND "createdAt" >= NOW() - INTERVAL '90 days')::int AS clicked_90d_cnt,
                AVG(effective_price) FILTER (WHERE effective_price IS NOT NULL AND "createdAt" >= NOW() - INTERVAL '90 days') AS clicked_90d_avg,
                COUNT(*) FILTER (WHERE effective_price IS NOT NULL)::int AS clicked_all_cnt,
                AVG(effective_price) FILTER (WHERE effective_price IS NOT NULL) AS clicked_all_avg
            FROM click_prices
        `, { type: db.sequelize.QueryTypes.SELECT });

        const row = Array.isArray(rows) ? rows[0] : rows;
        let resolvedValue = DEFAULT_NEGOTIABLE_REFERENCE_PRICE;
        let source = 'fallback';

        if (row) {
            const candidates = [
                { source: 'closed_90d', cnt: Number(row.closed_90d_cnt || 0), avg: Number(row.closed_90d_avg) },
                { source: 'closed_all', cnt: Number(row.closed_all_cnt || 0), avg: Number(row.closed_all_avg) },
                { source: 'clicked_90d', cnt: Number(row.clicked_90d_cnt || 0), avg: Number(row.clicked_90d_avg) },
                { source: 'clicked_all', cnt: Number(row.clicked_all_cnt || 0), avg: Number(row.clicked_all_avg) }
            ];
            const chosen = candidates.find(c => c.cnt >= 5 && Number.isFinite(c.avg) && c.avg > 0);
            if (chosen) {
                resolvedValue = Math.max(40, Math.min(300, Number(chosen.avg.toFixed(2))));
                source = chosen.source;
            }
        }

        cachedReferencePrice = { value: resolvedValue, source, updatedAt: now };
        return cachedReferencePrice;
    } catch (err) {
        console.warn('⚠️ [MATCH ENGINE] Falha ao calcular valor de referência da plataforma, usando fallback:', err.message);
        const fallback = { value: DEFAULT_NEGOTIABLE_REFERENCE_PRICE, source: 'fallback', updatedAt: now };
        cachedReferencePrice = fallback;
        return fallback;
    }
};

const getArrayField = (field) => {
    if (Array.isArray(field)) return field;
    if (typeof field === 'string') {
        try { return field.trim().startsWith('[') ? JSON.parse(field) : [field]; } 
        catch (e) { return []; }
    }
    return [];
};

const mapAgeToTarget = (idadeStr) => {
    if (!idadeStr || typeof idadeStr !== 'string') return [];
    if (idadeStr.includes("Menor de 18")) return ["Crianças", "Adolescentes"];
    if (idadeStr.includes("55+")) return ["Idosos", "Adultos"];
    return ["Adultos"];
};

// --- L2: SCORING CLINICO & OPERACIONAL ---
const calculateSimilarity = (psy, preferences = {}, priceRange, referencePrice = DEFAULT_NEGOTIABLE_REFERENCE_PRICE) => {
    try {
    let sClinical = 0;
    let sOp = 50;
    const explainability = { positives: [], negatives: [], neutral: [], penalties: [], absoluteBlock: false };

    // --- REQUISITOS MÍNIMOS (AGORA COMO PENALIDADES) ---
    const agora = new Date();
    const isVip = psy.is_exempt === true || String(psy.is_exempt).toLowerCase() === 'true';
    const isComunidade = psy.plano === 'Comunidade';
    const hasActivePlan = !isComunidade && (isVip || (psy.planExpiresAt && new Date(psy.planExpiresAt) > agora));
    const hasPhoto = psy.fotoUrl && psy.fotoUrl.trim() !== '' && !psy.fotoUrl.includes('placehold.co');
    const hasMinBio = psy.bio && psy.bio.trim().length >= 10;

    // Se os requisitos mínimos não forem atendidos, a pontuação será drasticamente reduzida,
    // garantindo que esses perfis só apareçam como último recurso.
    if (!hasActivePlan) sOp -= 100;
    if (!hasPhoto) sOp -= 50;
    if (!hasMinBio) sOp -= 50;

    // --- FIM DOS REQUISITOS MÍNIMOS ---

    const temasPsi = getArrayField(psy.temas_atuacao);
    const temasPsiNorm = temasPsi.map(t => ({ raw: t, norm: normalizeTheme(t) }));
    const temasBuscados = getArrayField(preferences.temas).filter(t => t && normalizeTheme(t) !== 'outro');
    
    // 1. MATCH CLÍNICO
    const matchedTags = [];
    let temasAtendidos = 0;
    let extraSubtagHits = 0;

    for (const temaBuscado of temasBuscados) {
        const temaNorm = normalizeTheme(temaBuscado);
        const sinonimos = [temaNorm, ...(NORMALIZED_MAPA_TEMAS[temaNorm] || [])];
        const hits = temasPsiNorm.filter(tp => sinonimos.includes(tp.norm));
        if (hits.length > 0) {
            temasAtendidos++;
            extraSubtagHits += Math.max(0, hits.length - 1);
            for (const h of hits) {
                if (!matchedTags.includes(h.raw)) matchedTags.push(h.raw);
            }
        }
    }

    if (temasAtendidos > 0) {
        const densityFactor = temasAtendidos / Math.log10(Math.max(10, temasPsi.length * 10));
        const subtagBonus = Math.min(10, extraSubtagHits * 5);
        sClinical += (temasAtendidos * 40) * densityFactor + subtagBonus;
        explainability.positives.push(`Especialista em ${matchedTags[0]}`);
    }

    // 1.2 MATCH DE GÊNERO
    const prefGenero = preferences.pref_genero_prof; // CORRIGIDO
    if (prefGenero && prefGenero !== 'Indiferente') {
        if (psy.genero_identidade === prefGenero) {
            sClinical += 15;
            explainability.positives.push(`Gênero de preferência atendido`);
        }
    }

    // 1.3 MATCH DE PRÁTICAS INCLUSIVAS / AFIRMATIVAS
    const praticasDesejadas = getArrayField(preferences.caracteristicas_prof); // CORRIGIDO
    const praticasPsi = getArrayField(psy.praticas_inclusivas).concat(getArrayField(psy.praticas_vivencias));
    if (praticasDesejadas.length > 0 && !praticasDesejadas.includes('Indiferente')) {
        let praticasAtendidas = 0;
        for (const pratica of praticasDesejadas) {
            const sinonimos = MAPA_CARACTERISTICAS[pratica] || [pratica];
            if (sinonimos.some(s => praticasPsi.includes(s))) {
                praticasAtendidas++;
                explainability.positives.push(pratica.replace(' 🏳️‍🌈', ''));
            }
        }
        if (praticasAtendidas > 0) {
            sClinical += (praticasAtendidas * 20); // Bônus forte por compatibilidade de vivência
        }
    }

    // 1.4 MATCH DE ABORDAGEM IDEAL (NOVO)
    const abordagemDesejada = getArrayField(preferences.abordagem_ideal);
    const abordagemPsi = getArrayField(psy.abordagens_tecnicas);
    if (abordagemDesejada.length > 0 && abordagemPsi.length > 0) {
        if (abordagemDesejada.some(a => abordagemPsi.includes(a))) {
            sClinical += 25;
            explainability.positives.push('Abordagem ideal para o seu perfil');
        }
    }

    // 2. MATCH OPERACIONAL E ORÇAMENTO
    const prefMod = preferences.modalidade_atendimento; // CORRIGIDO
    if (prefMod && prefMod !== 'Indiferente' && prefMod !== 'Indiferente (Online ou Presencial)') {
        const psiMods = getArrayField(psy.modalidade);
        if (psiMods.includes(prefMod) || psiMods.includes('Indiferente')) {
            sOp += 20;
        }
    }

    let valorPsi = parseFloat(psy.valor_sessao_numero || 0);
    if (!Number.isFinite(valorPsi) || valorPsi <= 0) valorPsi = 0;
    if (valorPsi === 0 && psy.tipo_cobranca === 'mensal') {
        const mensal = parseFloat(psy.valor_mensal_numero || 0);
        if (Number.isFinite(mensal) && mensal > 0) {
            valorPsi = mensal / 4;
        }
    }

    const isNegotiablePrice = valorPsi === 0;
    const effectivePrice = isNegotiablePrice
        ? (Number(referencePrice) || DEFAULT_NEGOTIABLE_REFERENCE_PRICE)
        : valorPsi;

    if (effectivePrice > 0) {
        if (isNegotiablePrice) {
            if (effectivePrice <= priceRange.max) {
                sOp += 15;
                explainability.neutral.push('Valor a combinar');
            } else {
                sOp -= 20;
            }
        } else if (effectivePrice >= priceRange.min && effectivePrice <= priceRange.max) {
            sOp += 30;
            explainability.positives.push("Dentro do orçamento ideal");
        } else if (effectivePrice < priceRange.min) {
            sOp += 20;
        } else if (effectivePrice > priceRange.max) {
            sOp -= 20; // Penalidade suave. Ocorre apenas se o filtro rigoroso falhar (relaxFilters ativado na L3).
        }
    }

    const rawMatchScore = (Math.max(0, Math.min(100, sClinical)) * WEIGHTS.CLINICAL) + (Math.max(0, sOp) * WEIGHTS.OPERATIONAL);
    
    // Se os requisitos mínimos não forem atendidos, limita a pontuação a um valor muito baixo.
    if (!hasActivePlan || !hasPhoto || !hasMinBio) {
        return { rawMatchScore: Math.min(5, rawMatchScore), explainability, matchedTags };
    }

    return { rawMatchScore, explainability, matchedTags };
    } catch (err) {
        console.error("🔥 [MATCH ENGINE] Erro no calculateSimilarity:", err.message);
        return { rawMatchScore: 10, explainability: { positives: [], negatives: [], neutral: [], penalties: [], absoluteBlock: false }, matchedTags: [] };
    }
};

// --- L3: FAIRNESS (MATCH V6 CAPPING) ---
const isPaidSubscriber = (psy) => {
    if (!psy) return false;
    const isVip = psy.is_exempt === true || String(psy.is_exempt).toLowerCase() === 'true';
    const hasSub = !!(psy.subscriptionId) || (parseInt(psy.subscription_payments_count || 0, 10) > 0);
    return isVip || hasSub;
};

const applyFairness = (scoredCandidates, fairShare) => {
    return scoredCandidates.map((c) => {
        try {
            // Cooldown Progressivo MVP: Penalidade máxima de 50% decaindo para 0% ao longo de 24 horas
            const minutesSinceLastShown = c.last_shown_match_at ? (new Date() - new Date(c.last_shown_match_at)) / 60000 : 99999;
            
            let cooldownPenalty = 1.0;
            if (minutesSinceLastShown < 1440) {
                const decayProgress = minutesSinceLastShown / 1440; // De 0 a 1
                cooldownPenalty = 0.50 + (0.50 * decayProgress); 
            }

            let finalScore = c.rawMatchScore;

            // Identificação precisa do perfil (Trial vs Pagante) alinhada com o KPI do sistema
            const isPaid = isPaidSubscriber(c);
            const isTrial = !isPaid && (c.planExpiresAt && new Date(c.planExpiresAt) > new Date());

            const conversoes = c.conversoes30d || 0;
            const leads = c.leads30d || 0;
            const clicks = c.clicks30d || 0;

            let isCapped = false; // FLAG PARA O CAPPED FALLBACK DA VAGA 1

            // --- CAPPING CUSTOMIZADO POR PERFIL ---
            // Késia Barbosa Lopes (ID 106): cota estrita de no máximo 1 clique / mês (30 dias)
            const isSingleClickCap = (c.id === 106 || (c.nome && c.nome.toLowerCase().includes('késia barbosa lopes')));

            // --- NOVO SISTEMA DE CAPPING (MATCH V6) ---
            if (isSingleClickCap) {
                if (clicks >= 1 || leads >= 1 || conversoes >= 1) {
                    finalScore *= 0.01; 
                    isCapped = true;
                } else {
                    finalScore += 20;
                }
            } else if (isTrial) {
                if (leads >= 1 || conversoes >= 1) {
                    // Atingiu a cota de 1 clique do Trial de 7 dias (ou teve a sorte de fechar).
                    finalScore *= 0.10; 
                    isCapped = true;
                } else {
                    // Trial zerado ganha boost para ter a chance rápida de receber 1 clique
                    finalScore += 50; 
                }
            } else if (isPaid) {
                if (leads >= 3 || conversoes >= 1) {
                    // Atingiu a cota mensal de cliques (3) ou fechou 1 paciente.
                    finalScore *= 0.30; 
                    isCapped = true;
                } else if (leads === 0) {
                    // Assinante esfomeado (0 cliques no mês). Ganha o bônus máximo.
                    finalScore += 100;
                } else {
                    // Boost intermediário para quem tem 1 ou 2 cliques e ainda não fechou
                    finalScore += 25; 
                }
            }

            // --- TRIAL-END BOOST ---
            if (c.planExpiresAt) {
                const daysUntilExpiry = (new Date(c.planExpiresAt) - new Date()) / (1000 * 60 * 60 * 24);
                if (daysUntilExpiry > 0 && daysUntilExpiry <= 3) {
                    finalScore += 5; 
                }
            }

            // --- WELCOME BOOST (primeiros 5 dias no Essencial/trial para evitar fila fria) ---
            const refStartDate = c.subscribedAt || c.createdAt;
            if (refStartDate) {
                const daysSinceJoin = (new Date() - new Date(refStartDate)) / (1000 * 60 * 60 * 24);
                if (daysSinceJoin >= 0 && daysSinceJoin <= 5 && leads < 2) {
                    finalScore += 30;
                }
            }

            // --- MULTIPLICADOR VIP (Pagantes) ---
            if (isPaid) {
                finalScore *= 1.25; // Boost de 25% garantido para manter assinantes no topo
            }

            // Aplica o cooldown no score FINAL
            finalScore *= cooldownPenalty;

            if (isNaN(finalScore) || finalScore < 0) finalScore = c.rawMatchScore || 1;

            return { ...c, finalScore, isCapped, isPaid };
        } catch(e) {
            console.error("🔥 [MATCH ENGINE] Erro no applyFairness:", e.message);
            return { ...c, finalScore: c.rawMatchScore || 1 };
        }
    });
};

exports.calculateMatches = async (preferences = {}) => {
    // --- MODO DEBUG ---
    const debugLog = [];
    const startTime = Date.now();
    debugLog.push(`\n======================================================================`);
    debugLog.push(`🧩 [MATCH ENGINE V4 - DEBUG MODE] - ${new Date().toISOString()}`);
    debugLog.push(`======================================================================`);
    debugLog.push(`[0ms] ➡️  Iniciando novo match.`);
    debugLog.push(`[0ms] 🎯 Preferências do Paciente: ${JSON.stringify(preferences)}`);
    
    console.log("\n=======================================================");
    console.log("🧩 [MATCH ENGINE V4 - DEBUG MODE] INICIANDO NOVO MOTOR DE MATCH");
    console.log("🧩 PREFERÊNCIAS DO PACIENTE:", JSON.stringify(preferences));
    
    try {
        const agora = new Date();

        // --- MUDANÇA ESTRATÉGICA: BUSCA RESTRITA A ATIVOS E TRIALS COMPLETOS (EXCLUI COMUNIDADE) ---
        const baseWhereConditions = { 
            status: { [Op.in]: ['active', 'trial'] },
            [Op.or]: [{ plano: null }, { plano: { [Op.ne]: 'Comunidade' } }],
            bio: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: '' }] },
            cpf: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: '' }] },
            fotoUrl: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: '' }] },
            profile_paused: { [Op.ne]: true }
        };

        if (preferences.excludeIds && Array.isArray(preferences.excludeIds) && preferences.excludeIds.length > 0) {
            baseWhereConditions.id = { [Op.notIn]: preferences.excludeIds };
        }

        debugLog.push(`[${Date.now() - startTime}ms] 🔍 Buscando candidatos elegíveis no banco de dados...`);
        const rawPsychologists = await db.Psychologist.findAll({ where: baseWhereConditions });
        
        // FILTRO DEFINITIVO DA ÚNICA FONTE DE VERDADE
        const allEligiblePsychologists = rawPsychologists.filter(psy => exports.isEligibleForMatch(psy));
        
        debugLog.push(`[${Date.now() - startTime}ms] ✅ Encontrados ${allEligiblePsychologists.length} candidatos elegíveis após filtro de verdade.`);

        if (allEligiblePsychologists.length === 0) {
            debugLog.push(`[${Date.now() - startTime}ms] ❌ FIM DO MATCH: A base de dados não possui profissionais com assinatura ativa e perfil preenchido.`);
            console.log(debugLog.join('\n'));
            return { 
                matchTier: 'none', 
                compromiseText: 'Puxa! Não encontramos profissionais disponíveis em nossa plataforma no momento. Nossa base de especialistas cresce todos os dias, por favor, tente novamente mais tarde.',
                results: [] 
            };
        }

        // --- MATCH V6: FAIRNESS POR LEADS VÁLIDOS E CAPPING ---
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        
        debugLog.push(`[${Date.now() - startTime}ms] 📊 Carregando CRM e calculando Leads Válidos (30 dias)...`);
        // Para pagantes, só contabiliza leads/conversões a partir de subscribedAt/firstPaidAt
        // para que o fechamento obtido no trial não bloqueie o primeiro mês pago.
        const logs30d = await db.sequelize.query(`
            SELECT 
                w."psychologistId", 
                COUNT(*) as total_clicks,
                SUM(CASE WHEN w."dealClosed" IN ('yes', 'started') THEN 1 ELSE 0 END) as conversoes,
                COUNT(*) - SUM(CASE WHEN w."contactReceived" = false OR w."dealClosed" IN ('no_contact', 'ghosted', 'wpp_issue') THEN 1 ELSE 0 END) as valid_leads
            FROM "WhatsAppClickLogs" w
            LEFT JOIN "Psychologists" p ON p.id = w."psychologistId"
            WHERE w."createdAt" >= :thirtyDaysAgo
              AND (
                p.id IS NULL
                OR NOT (
                  COALESCE(p.is_exempt, false) = true
                  OR COALESCE(p."subscriptionId", '') <> ''
                  OR COALESCE(p.subscription_payments_count, 0) > 0
                )
                OR COALESCE(p."subscribedAt", p."firstPaidAt") IS NULL
                OR w."createdAt" >= COALESCE(p."subscribedAt", p."firstPaidAt")
              )
            GROUP BY w."psychologistId"
        `, { replacements: { thirtyDaysAgo: thirtyDaysAgo }, type: db.sequelize.QueryTypes.SELECT });
        
        const psyStats = {};
        let totalConversoes = 0;
        
        logs30d.forEach(log => {
            const pid = log.psychologistId;
            const totalClicks = parseInt(log.total_clicks || 0, 10);
            const conversoes = parseInt(log.conversoes || 0, 10);
            const validLeads = parseInt(log.valid_leads || 0, 10);
            
            psyStats[pid] = { clicks: totalClicks, leads: validLeads, conversoes: conversoes };
            totalConversoes += conversoes;
        });

        const fairShare = allEligiblePsychologists.length > 0 
            ? Math.max(1, Math.ceil(totalConversoes / allEligiblePsychologists.length))
            : 1;

        debugLog.push(`[${Date.now() - startTime}ms] 🎯 Cota Justa (Fair Share) de Conversões / mês: ${fairShare}`);

        const priceRange = parsePriceRange(preferences.faixa_valor);
        const refPriceInfo = await getPlatformReferencePrice();
        debugLog.push(`[${Date.now() - startTime}ms] 💲 Valor de referência "A combinar": R$ ${refPriceInfo.value} (origem: ${refPriceInfo.source})`);
        debugLog.push(`[${Date.now() - startTime}ms] 💯 Calculando pontuação de similaridade para ${allEligiblePsychologists.length} candidatos...`);
        
        let scored = allEligiblePsychologists.map(psy => {
            const { rawMatchScore, explainability, matchedTags = [] } = calculateSimilarity(psy, preferences, priceRange, refPriceInfo.value);
            const psyJSON = psy.toJSON ? psy.toJSON() : psy;
            
            const stats = psyStats[psyJSON.id] || { clicks: 0, leads: 0, conversoes: 0 };
            
            debugLog.push(`   - ID: ${psyJSON.id} | Score Clínico: ${rawMatchScore.toFixed(2)} | Cliques 30d: ${stats.clicks} | Leads 30d: ${stats.leads} | Fechados 30d: ${stats.conversoes}`);
            
            return { 
                ...psyJSON, 
                clicks30d: stats.clicks,
                leads30d: stats.leads,
                conversoes30d: stats.conversoes,
                rawMatchScore, 
                matchedTags,
                matchDetails: [...new Set(explainability.positives)],
                explainability 
            };
        });

        // --- REMOÇÃO DO FILTRO RÍGIDO ---
        // O filtro `strictScored` foi removido. Agora, todos os candidatos elegíveis
        // entram na fase de "fairness" e ordenação, garantindo que ninguém seja
        // descartado prematuramente por uma pontuação baixa.
        debugLog.push(`[${Date.now() - startTime}ms] 🗑️ Filtro de score bruto > 20 foi REMOVIDO. Todos os ${scored.length} candidatos seguem para a próxima fase.`);

        debugLog.push(`[${Date.now() - startTime}ms] ⚖️ Aplicando algoritmos de fairness V5 (Bônus Fome, Penalidade Desperdício)...`);
        scored = applyFairness(scored, fairShare);

        // --- MATCH V6.1: BLINDAGEM ESTRITA DE TRÁFEGO PAGO (GOOGLE ADS / B2C) ---
        // Se a busca vem de tráfego pago (Google Ads / CPC), o pool base deve ser restrito aos psicólogos
        // pagantes ativos ANTES do corte de nota >= 50 e do filtro de não-cappados. Assim, se menos de 3
        // pagantes tiverem rawMatchScore >= 50, os demais slots são preenchidos pelos melhores pagantes
        // (e nunca por trials gratuitos).
        const utmSource = String(preferences.utm_source || preferences.utmSource || '').toLowerCase().trim();
        const isPaidTraffic = utmSource.includes('google') || utmSource.includes('adwords') || utmSource.includes('cpc') || utmSource === 'gads';

        let candidatePool = [...scored];
        if (isPaidTraffic) {
            debugLog.push(`[${Date.now() - startTime}ms] 💰 Tráfego Pago Google Ads detectado (UTM: "${utmSource}").`);
            const allPaidCandidates = scored.filter(c => c.isPaid);
            if (allPaidCandidates.length >= 3) {
                debugLog.push(`   💎 ${allPaidCandidates.length} assinantes pagantes ativos na base. Blindando pool 100% para pagantes antes do corte.`);
                candidatePool = allPaidCandidates;
            } else if (allPaidCandidates.length > 0) {
                debugLog.push(`   ⚠️ Apenas ${allPaidCandidates.length} pagantes ativos na base. Pagantes terão prioridade absoluta nas primeiras vagas.`);
            }
        }

        debugLog.push(`[${Date.now() - startTime}ms] 📊 Candidatos elegíveis (Nota de Corte >= 50)...`);
        
        let eligibleForSlots = candidatePool.filter(c => c.rawMatchScore >= 50);
        if (eligibleForSlots.length === 0) {
            debugLog.push(`   ⚠️ Ninguém passou no corte (>=50). Flexibilizando para os melhores disponíveis do pool.`);
            eligibleForSlots = [...candidatePool];
        } else if (isPaidTraffic && eligibleForSlots.length < 3 && candidatePool.length >= 3) {
            const alreadyIds = new Set(eligibleForSlots.map(c => c.id));
            const fallbackPaid = candidatePool
                .filter(c => !alreadyIds.has(c.id))
                .sort((a, b) => (b.rawMatchScore - a.rawMatchScore) || (b.finalScore - a.finalScore));
            debugLog.push(`   🛡️ Apenas ${eligibleForSlots.length} pagante(s) com score >= 50. Complementando pool com os demais pagantes elegíveis para evitar vazamento para trials.`);
            eligibleForSlots = [...eligibleForSlots, ...fallbackPaid];
        }

        // --- PROTEÇÃO DE VAGAS: OCULTA OS CAPPADOS SE HOUVER OPÇÕES SUFICIENTES ---
        const nonCappedEligible = eligibleForSlots.filter(c => !c.isCapped);
        if (nonCappedEligible.length >= 3) {
            debugLog.push(`   🛡️ Encontrados ${nonCappedEligible.length} candidatos NÃO cappados. Profissionais que estouraram a cota foram ocultados desta rodada.`);
            eligibleForSlots = nonCappedEligible;
        } else if (nonCappedEligible.length > 0) {
            debugLog.push(`   ⚠️ Apenas ${nonCappedEligible.length} não-cappados. Mantendo a base inteira para garantir preenchimento das 3 vagas.`);
        }

        if (isPaidTraffic) {
            const paidEligible = eligibleForSlots.filter(c => c.isPaid);
            if (paidEligible.length >= 3) {
                eligibleForSlots = paidEligible;
            } else if (paidEligible.length > 0) {
                const remainingTrials = eligibleForSlots.filter(c => !c.isPaid);
                eligibleForSlots = [...paidEligible, ...remainingTrials];
            }
        }

        const results = [];

        // --- VAGA 1: MAIOR MÉRITO CLÍNICO ---
        let slot1Candidates = [...eligibleForSlots];
        if (isPaidTraffic) {
            const paidInPool = slot1Candidates.filter(c => c.isPaid);
            if (paidInPool.length > 0) slot1Candidates = paidInPool;
        }
        slot1Candidates.sort((a, b) => b.rawMatchScore - a.rawMatchScore);
        if (slot1Candidates.length > 0) {
            results.push(slot1Candidates[0]);
            debugLog.push(`   🥇 Vaga 1 (Maior Score Clínico): ID ${slot1Candidates[0].id} (Score: ${slot1Candidates[0].rawMatchScore}) | Pagante: ${!!slot1Candidates[0].isPaid}`);
            eligibleForSlots = eligibleForSlots.filter(c => c.id !== slot1Candidates[0].id);
        }

        // --- VAGA 2: O MAIS OCIOSO (Justiça) ---
        if (eligibleForSlots.length > 0) {
            let slot2Candidates = [...eligibleForSlots];
            if (isPaidTraffic) {
                const paidInPool = slot2Candidates.filter(c => c.isPaid);
                if (paidInPool.length > 0) slot2Candidates = paidInPool;
            }
            slot2Candidates.sort((a, b) => b.finalScore - a.finalScore);
            results.push(slot2Candidates[0]);
            debugLog.push(`   ⚖️ Vaga 2 (Justiça/Ocioso): ID ${slot2Candidates[0].id} (Score Final c/ Bônus: ${slot2Candidates[0].finalScore}) | Pagante: ${!!slot2Candidates[0].isPaid}`);
            eligibleForSlots = eligibleForSlots.filter(c => c.id !== slot2Candidates[0].id);
        }

        // --- VAGA 3: SORTEIO LINEAR C/ HARD COOLDOWN ---
        if (eligibleForSlots.length > 0) {
            let slot3Pool = [...eligibleForSlots];
            if (isPaidTraffic) {
                const paidInPool = slot3Pool.filter(c => c.isPaid);
                if (paidInPool.length > 0) slot3Pool = paidInPool;
            }

            // Elimina quem já apareceu na vitrine nas últimas 3 horas (180 mins)
            let slot3Eligible = slot3Pool.filter(c => {
                if (!c.last_shown_match_at) return true;
                const mins = (new Date() - new Date(c.last_shown_match_at)) / 60000;
                return mins > 180;
            });

            if (slot3Eligible.length === 0) {
                debugLog.push(`   ⚠️ Todos da base estão em cooldown < 3h. Relaxando regra da Vaga 3.`);
                slot3Eligible = slot3Pool;
            }

            const totalWeight = slot3Eligible.reduce((acc, val) => acc + (val.finalScore || 1), 0);
            let randomPoint = Math.random() * totalWeight;
            
            let winner3 = null;
            for (let i = 0; i < slot3Eligible.length; i++) {
                randomPoint -= (slot3Eligible[i].finalScore || 1);
                if (randomPoint <= 0) {
                    winner3 = slot3Eligible[i];
                    break;
                }
            }
            if (!winner3) winner3 = slot3Eligible[0]; // Fallback
            
            results.push(winner3);
            debugLog.push(`   🎲 Vaga 3 (Sorteio): ID ${winner3.id} (Peso de Sorteio Linear: ${winner3.finalScore}) | Pagante: ${!!winner3.isPaid}`);
        }

        debugLog.push(`[${Date.now() - startTime}ms] ✅ Seleção de Slots concluída!`);

        let tier = 'ideal';
        let compromiseText = "";
        if (results.length > 0) {
            const bestScore = results[0].rawMatchScore;
            if (bestScore < 75 && bestScore >= 50) {
                tier = 'near';
                compromiseText = "Compreendemos o que você busca! Não encontramos um profissional com 100% exato de sinergia, mas selecionamos excelentes especialistas que chegam muito perto.";
            } else if (bestScore < 50) {
                tier = 'fallback';
                compromiseText = "Para não te deixar sem apoio, flexibilizamos levemente alguns detalhes e encontramos ótimos profissionais prontos para te acolher.";
            }

            results.forEach(r => {
                let display = r.rawMatchScore || 0;
                if (display < 50) display = Math.max(45, 60 + (display / 100));
                if (display > 98) display = 98;
                r.displayMatchScore = parseFloat(display.toFixed(1));
                r.matchScore = r.displayMatchScore; 
            });
        }
        
        if (results.length > 0) {
            try {
                const psiDataForAI = results.map(r => ({
                    id: r.id,
                    nome: r.nome,
                    temas_atuacao: r.temas_atuacao,
                    modalidade: r.modalidade,
                    bio: r.bio || ''
                }));
                
                const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve({ error: "Gemini Timeout após 30 segundos" }), 30000));
                
                const aiReasons = await Promise.race([
                    seoService.generateMatchCopy(preferences, psiDataForAI), 
                    timeoutPromise
                ]);

                if (aiReasons && aiReasons.error) {
                    results.forEach(r => r.aiError = aiReasons.error);
                } else if (aiReasons) {
                    results.forEach(r => {
                        const psiAi = aiReasons[r.id] || aiReasons[String(r.id)];
                        if (psiAi) {
                            r.matchReasons = psiAi.reasons || psiAi; // Fallback se retornar array antigo
                            r.miniBio = psiAi.miniBio || null;
                        }
                    });
                }
            } catch (aiErr) {
                debugLog.push(`[${Date.now() - startTime}ms] ⚠️ Fallback da IA de Match: ${aiErr.message}`);
            }
        }

        debugLog.push(`[${Date.now() - startTime}ms] 🏁 Match finalizado.`);
        console.log(debugLog.join('\n'));
        
        const hasMore = eligibleForSlots.length > 0;
        return { matchTier: tier, compromiseText, results, hasMore };
    } catch (error) {
        debugLog.push(`[${Date.now() - startTime}ms] 🔥 Erro fatal no calculateMatches: ${error.message}`);
        console.error(debugLog.join('\n'), error);
        throw error;
    }
};
exports.isEligibleForMatch = (psy) => {
    if (!psy) return false;
    const isVip = psy.is_exempt === true || String(psy.is_exempt).toLowerCase() === 'true';
    const isComunidade = psy.plano === 'Comunidade';
    const hasActivePlan = !isComunidade && (isVip || (psy.planExpiresAt && new Date(psy.planExpiresAt) > new Date()));
    const validStatus = psy.status === 'active' || psy.status === 'trial';
    const hasMinBio = psy.bio && psy.bio.trim().length >= 10;
    const hasPhoto = psy.fotoUrl && psy.fotoUrl.trim() !== '' && !psy.fotoUrl.includes('placehold.co');
    const hasCpf = psy.cpf && psy.cpf.trim() !== '';
    const isNotPaused = psy.profile_paused !== true && String(psy.profile_paused).toLowerCase() !== 'true';

    return validStatus && hasActivePlan && hasMinBio && hasPhoto && hasCpf && isNotPaused;
};

exports.parsePriceRange = parsePriceRange;
exports.calculateSimilarity = calculateSimilarity;
exports.getPlatformReferencePrice = getPlatformReferencePrice;
exports.isPaidSubscriber = isPaidSubscriber;
exports.normalizeTheme = normalizeTheme;
exports.NORMALIZED_MAPA_TEMAS = NORMALIZED_MAPA_TEMAS;
exports._resetReferencePriceCache = () => {
    cachedReferencePrice = { value: null, source: null, updatedAt: 0 };
};
