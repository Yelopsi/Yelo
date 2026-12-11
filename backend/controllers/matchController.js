// Arquivo: backend/controllers/matchController.js
const db = require('../models');
const { Op } = require('sequelize');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const matchService = require('../services/matchService'); // Algoritmo unificado de Match
const { resolveActor } = require('../utils/actorClassifier');

async function resolveOptionalPatientFromRequest(req) {
    try {
        if (req.patient && req.patient.id) return req.patient;
        if (!process.env.JWT_SECRET) return null;

        let token = null;
        const isMobile = req.headers && req.headers['x-yelo-client'] === 'mobile';
        let bearerToken = null;
        const authHeader = req.headers && req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
            const candidate = authHeader.split(' ')[1];
            if (candidate && candidate !== 'cookie_auth_active' && candidate !== 'null' && candidate !== 'undefined') {
                bearerToken = candidate;
            }
        }

        if (isMobile && bearerToken) {
            token = bearerToken;
        } else {
            token = (req.cookies && req.cookies.token) ? req.cookies.token : bearerToken;
        }
        if (!token) return null;

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (!decoded || (decoded.type !== 'patient' && decoded.role !== 'patient')) return null;

        return await db.Patient.findByPk(decoded.id, { attributes: { exclude: ['senha'] } });
    } catch (_) {
        return null;
    }
}

async function attachFavoriteFlags(payload, patientId) {
    if (!payload || !Array.isArray(payload.results) || payload.results.length === 0) {
        return payload;
    }
    let favIds = new Set();
    if (patientId && db.sequelize && typeof db.sequelize.query === 'function') {
        try {
            const [rows] = await db.sequelize.query(
                `SELECT "PsychologistId" FROM "PatientFavorites" WHERE "PatientId" = :patientId AND "deletedAt" IS NULL`,
                { replacements: { patientId } }
            );
            (rows || []).forEach(r => {
                if (r && r.PsychologistId !== undefined && r.PsychologistId !== null) {
                    favIds.add(Number(r.PsychologistId));
                }
            });
        } catch (_) {}
    }
    return {
        ...payload,
        results: payload.results.map(item => ({
            ...item,
            isFavorited: favIds.has(Number(item.id))
        }))
    };
}

async function persistMatchPreferencesForPatient(patient, safePreferences) {
    if (!patient || typeof patient.update !== 'function') return;
    if (Array.isArray(safePreferences.excludeIds) && safePreferences.excludeIds.length > 0) return;

    try {
        const updates = {};
        if (safePreferences.faixa_valor) updates.valor_sessao_faixa = safePreferences.faixa_valor;
        if (Array.isArray(safePreferences.temas)) updates.temas_buscados = safePreferences.temas.filter(Boolean);
        if (safePreferences.pref_genero_prof !== undefined) updates.genero_profissional = safePreferences.pref_genero_prof || null;
        if (Array.isArray(safePreferences.caracteristicas_prof)) updates.praticas_afirmativas = safePreferences.caracteristicas_prof.filter(Boolean);
        if (safePreferences.idade) {
            updates.idade = safePreferences.idade;
            updates.faixa_etaria = safePreferences.idade;
        }
        if (safePreferences.modalidade_atendimento) updates.modalidade_preferida = safePreferences.modalidade_atendimento;
        if (Array.isArray(safePreferences.abordagem_ideal)) updates.abordagem_desejada = safePreferences.abordagem_ideal.filter(Boolean);

        if (Object.keys(updates).length > 0) {
            await patient.update(updates);
        }
    } catch (err) {
        console.warn('Aviso ao persistir preferências de match no paciente:', err.message);
    }
}

// --- CACHE LRU (Evitar Denial of Wallet e DB Exhaustion) ---
class MatchLRUCache {
    constructor(maxSize, ttlMs) {
        this.cache = new Map();
        this.maxSize = maxSize;
        this.ttlMs = ttlMs;
    }
    get(key) {
        if (!this.cache.has(key)) return null;
        const entry = this.cache.get(key);
        if (Date.now() - entry.timestamp > this.ttlMs) {
            this.cache.delete(key);
            return null;
        }
        // LRU Update: remove e reinsere no final
        this.cache.delete(key);
        this.cache.set(key, entry);
        return entry.data;
    }
    set(key, data) {
        if (this.cache.has(key)) this.cache.delete(key);
        if (this.cache.size >= this.maxSize) {
            this.cache.delete(this.cache.keys().next().value); // Evicção do mais antigo
        }
        this.cache.set(key, { data, timestamp: Date.now() });
    }
}
const recentMatchesCache = new MatchLRUCache(1000, 5 * 60 * 1000); // Max 1000 items, 5 minutos TTL

// --- INPUT VALIDATION & SANITIZATION ---
const validateAndSanitizeMatchPreferences = (prefs) => {
    // 1. Rejeita estruturalmente inválido
    if (!prefs || typeof prefs !== 'object') throw new Error('Preferências inválidas.');
    if (JSON.stringify(prefs).length > 2000) throw new Error('Payload excessivo.');

    const sanitizeString = (str) => {
        if (typeof str !== 'string') return '';
        return str.substring(0, 50).trim();
    };

    const sanitizeArray = (arr) => {
        if (Array.isArray(arr)) {
            if (arr.length > 5) throw new Error('Número máximo de opções excedido.');
            return arr.map(sanitizeString);
        } else if (typeof arr === 'string') {
            return [sanitizeString(arr)];
        }
        return [];
    };

    return {
        faixa_valor: sanitizeString(prefs.faixa_valor),
        temas: sanitizeArray(prefs.temas),
        pref_genero_prof: sanitizeString(prefs.pref_genero_prof),
        caracteristicas_prof: sanitizeArray(prefs.caracteristicas_prof),
        idade: sanitizeString(prefs.idade),
        modalidade_atendimento: sanitizeString(prefs.modalidade_atendimento),
        abordagem_ideal: sanitizeArray(prefs.abordagem_ideal),
        utm_source: sanitizeString(prefs.utm_source || prefs.utmSource),
        utm_campaign: sanitizeString(prefs.utm_campaign || prefs.utmCampaign),
        utm_medium: sanitizeString(prefs.utm_medium || prefs.utmMedium),
        excludeIds: Array.isArray(prefs.excludeIds) ? prefs.excludeIds.map(id => parseInt(id, 10)).filter(id => !isNaN(id)) : []
    };
};

// Flag global de otimização: Evita executar ALTER TABLE em todas as buscas de Match
let matchSchemaChecked = false;

// --- SINGLE FLIGHT (Deduplicação de Promises em Voo) ---
const inFlightMatches = new Map();

async function executeMatchSingleFlight(safePreferences, matchHash, patient, isPatientActor = true) {
    if (inFlightMatches.has(matchHash)) {
        return await inFlightMatches.get(matchHash);
    }

    const matchPromise = (async () => {
        const matchResult = await matchService.calculateMatches(safePreferences);

        // Garante que os valores financeiros sejam enviados ao frontend e enriquece avaliações públicas
        if (matchResult && matchResult.results && matchResult.results.length > 0) {
            for (let psi of matchResult.results) {
                if (psi.valor_sessao_numero === undefined || psi.tipo_cobranca === undefined) {
                    const dbPsi = await db.Psychologist.findByPk(psi.id, { attributes: ['valor_sessao_numero', 'valor_mensal_numero', 'tipo_cobranca'] });
                    if (dbPsi) {
                        psi.valor_sessao_numero = dbPsi.valor_sessao_numero;
                        psi.valor_mensal_numero = dbPsi.valor_mensal_numero;
                        psi.tipo_cobranca = dbPsi.tipo_cobranca;
                    }
                }
            }

            try {
                const psiIds = matchResult.results.map(p => p.id).filter(Boolean);
                const reviewStatsMap = {};
                if (psiIds.length > 0 && db.sequelize && typeof db.sequelize.query === 'function') {
                    const revRows = await db.sequelize.query(
                        `SELECT "psychologistId", COUNT(*)::int AS cnt, AVG(rating)::float AS avg_rating FROM "Reviews" WHERE "psychologistId" IN (:ids) GROUP BY "psychologistId"`,
                        { replacements: { ids: psiIds }, type: db.sequelize.QueryTypes.SELECT }
                    );
                    for (const row of (revRows || [])) {
                        reviewStatsMap[row.psychologistId] = {
                            cnt: Number(row.cnt || 0),
                            avg: Number(row.avg_rating || 0)
                        };
                    }
                }

                for (const psi of matchResult.results) {
                    const dbStats = reviewStatsMap[psi.id] || { cnt: 0, avg: 0 };
                    let gData = psi.google_reviews_data;
                    if (typeof gData === 'string') {
                        try { gData = JSON.parse(gData); } catch (e) { gData = null; }
                    }
                    const hasGoogle = gData && gData.success && !gData.is_simulated && gData.is_live === true && Array.isArray(gData.reviews) && gData.reviews.length > 0;
                    const gCnt = hasGoogle ? Number(gData.user_ratings_total || gData.reviews.length || 0) : 0;
                    const gRating = hasGoogle ? Number(gData.rating || 5) : 0;

                    const totalCnt = dbStats.cnt + gCnt;
                    let avgFinal = 0;
                    if (totalCnt > 0) {
                        const scoreSum = (dbStats.avg * dbStats.cnt) + (gRating * gCnt);
                        avgFinal = Number((scoreSum / totalCnt).toFixed(1));
                    }
                    psi.reviewCount = totalCnt;
                    psi.averageRating = avgFinal > 0 ? avgFinal.toFixed(1) : null;
                }
            } catch (revErr) {
                console.warn('Aviso ao enriquecer avaliações no match:', revErr.message);
            }
        }

        // --- LOG DE EVENTO DE MATCH E UPDATE DE FAIRNESS (APENAS PARA PACIENTES REAIS) ---
        // Testes de psicólogos ou admins não devem colocar profissionais reais em cooldown (last_shown_match_at) nem inflar profile_appearances/MatchEvents.
        if (isPatientActor && matchResult && matchResult.results && matchResult.results.length > 0) {
            const matchEvents = matchResult.results.map(psi => ({
                psychologistId: psi.id,
                patientId: patient ? patient.id : null,
                matchScore: psi.matchScore,
                source: patient ? 'patient_dashboard' : 'questionnaire',
                matchTagsJson: Array.isArray(psi.matchedTags) && psi.matchedTags.length > 0
                    ? JSON.stringify(psi.matchedTags.map(t => String(t || '').trim()).filter(Boolean))
                    : null,
                explainability_log: psi.explainability ? JSON.stringify(psi.explainability) : null,
                ai_justification: psi.matchReasons || null
            }));
            try {
                if (!matchSchemaChecked) {
                    await db.sequelize.query(`
                        CREATE TABLE IF NOT EXISTS "MatchEvents" (
                            "id" SERIAL PRIMARY KEY,
                            "psychologistId" INTEGER,
                            "patientId" INTEGER,
                            "matchTags" TEXT[], 
                            "matchScore" FLOAT,
                            "source" VARCHAR(255),
                            "explainability_log" JSONB,
                            "ai_justification" TEXT,
                            "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
                        );
                    `).catch(() => {});
                    await db.sequelize.query(`ALTER TABLE "MatchEvents" ADD COLUMN IF NOT EXISTS "patientId" INTEGER, ADD COLUMN IF NOT EXISTS "matchTags" TEXT[], ADD COLUMN IF NOT EXISTS "source" VARCHAR(255), ADD COLUMN IF NOT EXISTS "matchScore" FLOAT, ADD COLUMN IF NOT EXISTS "explainability_log" JSONB, ADD COLUMN IF NOT EXISTS "ai_justification" TEXT;`).catch(() => {});
                    await db.sequelize.query(`ALTER TABLE "Psychologists" ADD COLUMN IF NOT EXISTS "last_shown_match_at" TIMESTAMP WITH TIME ZONE;`).catch(() => {});
                    matchSchemaChecked = true;
                }

                for (const event of matchEvents) {
                    await db.sequelize.query(
                        `INSERT INTO "MatchEvents" ("psychologistId", "patientId", "matchTags", "matchScore", "source", "explainability_log", "ai_justification", "createdAt", "updatedAt")
                         VALUES (:psychologistId, :patientId, CASE WHEN :matchTagsJson IS NOT NULL THEN ARRAY(SELECT jsonb_array_elements_text(CAST(:matchTagsJson AS jsonb))) ELSE NULL END, :matchScore, :source, :explainability_log, :ai_justification, NOW(), NOW())`,
                        { replacements: event, type: db.sequelize.QueryTypes.INSERT }
                    );
                }

                const idsParaAtualizar = matchResult.results.map(psi => psi.id);
                if (idsParaAtualizar.length > 0) {
                    await db.sequelize.query(
                        `UPDATE "Psychologists" 
                         SET profile_appearances = profile_appearances + 1, 
                             last_shown_match_at = NOW() 
                         WHERE id IN (:ids)`,
                        { 
                            replacements: { ids: idsParaAtualizar }, 
                            type: db.sequelize.QueryTypes.UPDATE 
                        }
                    );
                }
            } catch (err) {
                console.error("Erro ao registrar evento de match: ", err);
            }
        }

        // O payload exato que a rota devolverá
        const finalPayload = {
            message: matchResult.matchTier === 'ideal' ? 'Psicólogos compatíveis encontrados!' : 'Psicólogos próximos encontrados!',
            matchTier: matchResult.matchTier,
            results: matchResult.results,
            compromiseText: matchResult.compromiseText,
            hasMore: matchResult.hasMore
        };
        
        // Salva no cache LRU ANTES de resolver a promise
        recentMatchesCache.set(matchHash, finalPayload);
        
        return finalPayload;
    })();

    inFlightMatches.set(matchHash, matchPromise);

    try {
        return await matchPromise;
    } finally {
        // Remove do inFlight, garantindo que não cresça indefinidamente 
        // e que novas requisições em caso de falha possam ser retentadas
        inFlightMatches.delete(matchHash);
    }
}


// Função auxiliar para proteger a privacidade do paciente nas avaliações (Ex: "Suzana Gomes" -> "Suzana G.")
const formatPatientName = (name) => {
    if (!name || name === 'Anônimo') return 'Anônimo';
    const parts = name.trim().split(' ');
    if (parts.length === 1) return parts[0];
    return `${parts[0]} ${parts[parts.length - 1].charAt(0)}.`;
};

// ----------------------------------------------------------------------
// Rota: GET /api/psychologists/matches (Rota Protegida - Usuário Logado)
// ----------------------------------------------------------------------
exports.getPatientMatches = async (req, res) => {
    try {
        const patient = req.patient;

        if (!patient) {
            return res.status(401).json({ error: 'Paciente não autenticado.' });
        }

        // --- CORREÇÃO: Normaliza as preferências do paciente para o formato esperado pelo motor de match ---
        // O motor de match espera as mesmas chaves enviadas pelo questionário anônimo.
        const patientPreferences = {
            faixa_valor: patient.valor_sessao_faixa || '',
            temas: Array.isArray(patient.temas_buscados) ? patient.temas_buscados : [],
            pref_genero_prof: patient.genero_profissional || '',
            caracteristicas_prof: Array.isArray(patient.praticas_afirmativas) ? patient.praticas_afirmativas : [],
            idade: patient.idade || patient.faixa_etaria || '',
            modalidade_atendimento: patient.modalidade_preferida || '',
            abordagem_ideal: Array.isArray(patient.abordagem_desejada) ? patient.abordagem_desejada : []
        };

        // Validação rápida se o perfil está vazio
        const hasData = patientPreferences.faixa_valor || (patientPreferences.temas && patientPreferences.temas.length > 0);
        if (!hasData) {
            return res.status(200).json({
                message: 'Por favor, preencha o questionário para encontrar psicólogos compatíveis.',
                matchTier: 'none',
                results: []
            });
        }

        const safePreferences = validateAndSanitizeMatchPreferences(patientPreferences);

        // Gera Hash Único da Busca para cachear o resultado
        const matchHash = crypto.createHash('md5').update(JSON.stringify(safePreferences) + patient.id).digest('hex');
        
        // --- EARLY RETURN (CACHE HIT) ---
        const cachedResult = recentMatchesCache.get(matchHash);
        if (cachedResult) {
            const withFavs = await attachFavoriteFlags(cachedResult, patient.id);
            return res.status(200).json(withFavs);
        }

        const authenticatedPatient = await db.Patient.findByPk(patient.id);
        const finalPayload = await executeMatchSingleFlight(safePreferences, matchHash, authenticatedPatient);
        const enrichedPayload = await attachFavoriteFlags(finalPayload, patient.id);
        
        res.status(200).json(enrichedPayload);

    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor ao buscar psicólogos compatíveis.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/psychologists/match (Endpoint Público - Anônimo)
// ----------------------------------------------------------------------
exports.getAnonymousMatches = async (req, res) => {
    try {
        // As respostas do questionário (req.body) já vêm no formato que o motor de match espera.
        // Não é necessário remapear as chaves.
        const patientPreferences = req.body;

        if (!patientPreferences.faixa_valor) {
             return res.status(400).json({ error: 'Faixa de valor é obrigatória.' });
        }

        let safePreferences;
        try {
            safePreferences = validateAndSanitizeMatchPreferences(patientPreferences);
        } catch (err) {
            return res.status(400).json({ error: err.message });
        }

        const actor = resolveActor(req, req.body || {});
        const authenticatedPatient = actor.isPatient ? await resolveOptionalPatientFromRequest(req) : null;

        if (authenticatedPatient) {
            await persistMatchPreferencesForPatient(authenticatedPatient, safePreferences);
        }

        // Gera Hash Único da Busca usando o IP + tipo de ator para não misturar cache de teste de psicólogo com paciente real
        const userIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'anon';
        const cacheOwner = authenticatedPatient ? `patient:${authenticatedPatient.id}` : `${userIp}${actor.isPatient ? ':p' : ':pro'}`;
        const matchHash = crypto.createHash('md5').update(JSON.stringify(safePreferences) + cacheOwner).digest('hex');
        
        // --- EARLY RETURN (CACHE HIT) ---
        const cachedResult = recentMatchesCache.get(matchHash);
        if (cachedResult) {
            const withFavs = authenticatedPatient ? await attachFavoriteFlags(cachedResult, authenticatedPatient.id) : cachedResult;
            return res.status(200).json(withFavs);
        }

        const finalPayload = await executeMatchSingleFlight(safePreferences, matchHash, authenticatedPatient, actor.isPatient);
        const enrichedPayload = authenticatedPatient ? await attachFavoriteFlags(finalPayload, authenticatedPatient.id) : finalPayload;
        res.status(200).json(enrichedPayload);

    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor ao buscar recomendações.' });
    }
};

// ----------------------------------------------------------------------
// Rota: GET /api/psychologists/showcase
// ----------------------------------------------------------------------
exports.getShowcasePsychologists = async (req, res) => {
    try {
        // Lê o limite da URL ou usa 4 como padrão para não quebrar outras páginas (ex: Home)
        const limit = parseInt(req.query.limit, 10) || 4;
        const dbLimit = limit > 4 ? limit * 2 : 20; // Busca um pouco mais no DB para compensar possíveis inativos

        const baseWhere = {
            id: {
                [Op.notIn]: [232] // Exclui avatares gráficos/letras que não sejam fotos reais de psicólogos
            },
            fotoUrl: {
                [Op.and]: [
                    { [Op.ne]: null },
                    { [Op.ne]: '' },
                    { [Op.notILike]: '%googleusercontent%' },
                    { [Op.notILike]: '%placehold%' },
                    { [Op.notILike]: '%placeholder%' },
                    { [Op.notILike]: '%default-avatar%' },
                    { [Op.notILike]: '%profile-232.%' }
                ]
            }
        };

        // Filtra estritamente psicólogos que fizeram upload real de foto (armazenada no Cloudinary)
        let psychologists = await db.Psychologist.findAll({
            where: {
                fotoUrl: {
                    [Op.and]: [
                        baseWhere.fotoUrl,
                        { [Op.iLike]: '%cloudinary%' }
                    ]
                }
            },
            order: db.sequelize.random(), 
            limit: dbLimit, 
            attributes: ['id', 'nome', 'slug', 'fotoUrl', 'status', 'createdAt', 'planExpiresAt', 'is_exempt'] 
        });

        // Fallback seguro em desenvolvimento local caso a base não possua registros Cloudinary
        if (psychologists.length === 0 && process.env.NODE_ENV !== 'production') {
            psychologists = await db.Psychologist.findAll({
                where: baseWhere,
                order: db.sequelize.random(), 
                limit: dbLimit, 
                attributes: ['id', 'nome', 'slug', 'fotoUrl', 'status', 'createdAt', 'planExpiresAt', 'is_exempt'] 
            });
        }

        const agora = new Date();
        const validPsychologists = psychologists.map(psy => {
            let isActive = psy.status === 'active';
            const isVip = psy.is_exempt === true || String(psy.is_exempt).toLowerCase() === 'true' || psy.is_exempt === 1;
            
            if (!isVip && (!psy.planExpiresAt || new Date(psy.planExpiresAt) <= agora)) {
                isActive = false;
            }
            
            const psyData = psy.toJSON ? psy.toJSON() : { ...psy };
            // Se o psicólogo estiver inativo ou com plano vencido, anulamos o link de perfil dele.
            if (!isActive) psyData.slug = null; 
            
            return psyData;
        }).slice(0, limit);

        res.status(200).json(validPsychologists);
    } catch (error) {
        console.error('[Showcase] Erro ao buscar vitrine de psicólogos:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

// ----------------------------------------------------------------------
// Rota: GET /api/psychologists/slug/:slug (VERSÃO DESTRAVADA PARA DEV)
// ----------------------------------------------------------------------
exports.getProfileBySlug = async (req, res) => {
  try {
    const { slug } = req.params;

    const psychologist = await db.Psychologist.findOne({
      where: { slug: { [Op.iLike]: slug } }, 
      attributes: { exclude: ['senha', 'resetPasswordToken', 'resetPasswordExpires', 'cpf'] },
    });

    if (!psychologist) {
      return res.status(404).json({ error: 'Perfil não encontrado.' });
    }

    if (psychologist.status === 'content_creator') {
        return res.status(404).json({ error: 'Perfil não encontrado.' });
    }

    const hoje = new Date();
    const validade = psychologist.planExpiresAt ? new Date(psychologist.planExpiresAt) : null;
    const status = psychologist.status;
    const isVip = psychologist.is_exempt === true || String(psychologist.is_exempt).toLowerCase() === 'true' || psychologist.is_exempt === 1;
    const isFreemium = psychologist.plano === 'Comunidade';

    if (!isVip && !isFreemium) {
        if (!validade || validade <= hoje) {
            return res.status(404).json({ error: 'Perfil indisponível (Assinatura inativa).' });
        }
    }
    
    if (status !== 'active' || psychologist.profile_paused) {
        return res.status(404).json({ error: 'Perfil indisponível no momento.' });
    }

    const [reviews, postsAutor] = await Promise.all([
      db.Review.findAll({
        where: { psychologistId: psychologist.id },
        include: [{ model: db.Patient, as: 'patient', attributes: ['nome'] }],
        order: [['createdAt', 'DESC']]
      }),
      db.Post.findAll({
        where: {
          psychologistId: psychologist.id,
          status: 'published',
          slug: { [Op.not]: null }
        },
        limit: 3,
        order: [['curtidas', 'DESC']],
        attributes: ['id', 'titulo', 'slug', 'imagem_url', 'curtidas', 'createdAt']
      })
    ]);

    const psiData = psychologist.toJSON();

    if (isFreemium && typeof psiData.bio === 'string' && psiData.bio) {
        psiData.bio = psiData.bio
            .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[Contato Oculto]')
            .replace(/(?:\+?55\s?)?(?:\(?\d{2}\)?\s?)?\d{4,5}[-\s]?\d{4}/g, '[Contato Oculto]');
    }

    if (psiData.fotoUrl && psiData.fotoUrl.includes('googleusercontent.com')) {
        psiData.fotoUrl = psiData.fotoUrl.replace(/=s\d+(-c)?$/, '=s800-c');
    }

    const formattedReviews = reviews
      .map(r => ({
        id: r.id,
        rating: r.rating,
        comment: (r.comment === 'null' || r.comment === null) ? '' : String(r.comment || '').trim(),
        patientName: formatPatientName(r.patient?.nome),
        createdAt: r.createdAt
      }))
      .sort((a, b) => {
        const aHasText = a.comment && a.comment.length > 0 ? 1 : 0;
        const bHasText = b.comment && b.comment.length > 0 ? 1 : 0;
        if (aHasText !== bHasText) return bHasText - aHasText;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });

    const responseData = {
      ...psiData,
      isFreemium,
      reviews: formattedReviews,
      postsAutor: postsAutor || []
    };
    res.status(200).json(responseData);
  } catch (error) { res.status(500).json({ error: 'Erro interno no servidor.' }); }
};

// ----------------------------------------------------------------------
// Rota: GET /api/psychologists/:id
// ----------------------------------------------------------------------
exports.getPsychologistProfile = async (req, res) => {
    try {
        const { id } = req.params;
        if (!/^\d+$/.test(id)) return res.status(404).json({ error: 'ID inválido ou rota não encontrada.' });

        const psychologist = await db.Psychologist.findByPk(id, { attributes: { exclude: ['senha', 'resetPasswordToken', 'resetPasswordExpires'] } });
        if (!psychologist) return res.status(404).json({ error: 'Psicólogo não encontrado.' });

        const isVip = psychologist.is_exempt === true || String(psychologist.is_exempt).toLowerCase() === 'true' || psychologist.is_exempt === 1;
        const hoje = new Date();
        const validade = psychologist.planExpiresAt ? new Date(psychologist.planExpiresAt) : null;
        
        if (!isVip && (!validade || validade <= hoje)) return res.status(404).json({ error: 'Perfil indisponível (Assinatura inativa).' });
        if (psychologist.status !== 'active') return res.status(404).json({ error: 'Perfil indisponível no momento.' });

        const reviews = await db.Review.findAll({ where: { psychologistId: id }, include: [{ model: db.Patient, as: 'patient', attributes: ['nome'] }], order: [['createdAt', 'DESC']] });

        const totalRating = reviews.reduce((sum, review) => sum + review.rating, 0);
        const average_rating = reviews.length > 0 ? (totalRating / reviews.length).toFixed(1) : 0;

        const psychologistData = {
            ...psychologist.toJSON(),
            average_rating, review_count: reviews.length,
            reviews: reviews.map(r => { const rev = r.toJSON(); if (rev.patient && rev.patient.nome) { rev.patient.nome = formatPatientName(rev.patient.nome); } rev.comment = (rev.comment === 'null' || rev.comment === null) ? '' : rev.comment; return rev; })
        };
        res.status(200).json(psychologistData);
    } catch (error) { res.status(500).json({ error: 'Erro interno no servidor.' }); }
};

// ----------------------------------------------------------------------
// Rota: GET /api/psychologists/:id/reviews
// ----------------------------------------------------------------------
exports.getPsychologistReviews = async (req, res) => {
    try {
        const { id } = req.params;
        const reviews = await db.Review.findAll({
            where: { psychologistId: id },
            include: [{ model: db.Patient, as: 'patient', attributes: ['nome', 'fotoUrl'] }], 
            order: [['createdAt', 'DESC']]
        });

        const formattedReviews = reviews.map(r => {
            const rev = r.toJSON();
            if (rev.patient && rev.patient.nome) rev.patient.nome = formatPatientName(rev.patient.nome);
            rev.comment = (rev.comment === 'null' || rev.comment === null) ? '' : rev.comment;
            return rev;
        });
        return res.json({ reviews: formattedReviews }); 
    } catch (error) { res.status(500).json({ error: 'Erro interno no servidor ao buscar avaliações.' }); }
};