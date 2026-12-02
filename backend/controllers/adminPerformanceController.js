const db = require('../models');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { formatForWhatsApp } = require('../utils/whatsappFormatter');
const { getTrialExpiryTiming } = require('../utils/trialTiming');

async function getStandardMetrics(psiId, psi) {
    const numericId = parseInt(psiId, 10);

    const [matchEventsRaw] = await db.sequelize.query(`SELECT COUNT(*) as count FROM "MatchEvents" WHERE "psychologistId" = :id`, { replacements: { id: numericId } }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM "MatchEvents" WHERE "PsychologistId" = :id`, { replacements: { id: numericId } })).catch(() => [[{count: 0}]]);
    const matchesCount = (parseInt(matchEventsRaw[0]?.count || 0, 10)) + (psi.profile_appearances || 0);

    const [profileViewsRaw] = await db.sequelize.query(`SELECT COUNT(*) as count FROM "ProfileAppearanceLogs" WHERE "psychologistId" = :id`, { replacements: { id: numericId } }).catch(() => db.sequelize.query(`SELECT COUNT(*) as count FROM "ProfileAppearanceLogs" WHERE "PsychologistId" = :id`, { replacements: { id: numericId } })).catch(() => [[{count: 0}]]);
    const viewsCount = parseInt(profileViewsRaw[0]?.count || 0, 10);

    let clicksCount = 0;
    if (db.WhatsAppClickLog) {
        clicksCount = await db.WhatsAppClickLog.count({ where: { psychologistId: numericId } }).catch(() => 0);
    }

    return { matchesCount, viewsCount, clicksCount };
}

function toStringArray(value) {
    if (Array.isArray(value)) {
        return value.map(v => String(v || '').trim()).filter(Boolean);
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return [];
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) {
                    return parsed.map(v => String(v || '').trim()).filter(Boolean);
                }
            } catch (_) {}
        }
        return trimmed.split(',').map(v => v.trim()).filter(Boolean);
    }
    return [];
}

function stripHtmlText(raw) {
    return String(raw || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function resolveEffectivePrice(psi) {
    const sessao = parseFloat(psi?.valor_sessao_numero || 0);
    if (Number.isFinite(sessao) && sessao > 0) return sessao;
    if (psi?.tipo_cobranca === 'mensal') {
        const mensal = parseFloat(psi?.valor_mensal_numero || 0);
        if (Number.isFinite(mensal) && mensal > 0) return mensal / 4;
    }
    return 0;
}

function resolveBottleneckType({ segment = 'paid', matches = 0, views = 0, clicks = 0 } = {}) {
    if (clicks === 0) {
        const isPageBottleneck = segment === 'trial' ? views >= 12 : views >= 10;
        if (isPageBottleneck) return 'page_conversion_bottleneck';
        const isLowVisibility = segment === 'trial'
            ? (matches <= 1 && views <= 3)
            : ((matches + views) <= 5);
        if (isLowVisibility) return 'low_visibility';
    }
    return views >= 10 && clicks === 0 ? 'page_conversion_bottleneck' : 'low_visibility';
}

async function getRecent14dMetrics(psiId) {
    const numericId = parseInt(psiId, 10);
    const [mRaw] = await db.sequelize.query(
        `SELECT COUNT(*)::int as count FROM "MatchEvents" WHERE "psychologistId" = :id AND "createdAt" >= NOW() - INTERVAL '14 days'`,
        { replacements: { id: numericId } }
    ).catch(() => [[{ count: 0 }]]);
    const [vRaw] = await db.sequelize.query(
        `SELECT COUNT(*)::int as count FROM "ProfileAppearanceLogs" WHERE "psychologistId" = :id AND "createdAt" >= NOW() - INTERVAL '14 days'`,
        { replacements: { id: numericId } }
    ).catch(() => [[{ count: 0 }]]);
    const [cRaw] = await db.sequelize.query(
        `SELECT COUNT(*)::int as count FROM "WhatsAppClickLogs" WHERE "psychologistId" = :id AND "createdAt" >= NOW() - INTERVAL '14 days'`,
        { replacements: { id: numericId } }
    ).catch(() => [[{ count: 0 }]]);
    return {
        matches14d: parseInt(mRaw?.[0]?.count || 0, 10),
        views14d: parseInt(vRaw?.[0]?.count || 0, 10),
        clicks14d: parseInt(cRaw?.[0]?.count || 0, 10)
    };
}

function diagnoseLowPerformanceProfile(psi, {
    segment = 'paid',
    matches = 0,
    views = 0,
    clicks = 0,
    reviewsCount = 0,
    blogCount = 0,
    forumCount = 0,
    bottleneckType = null
} = {}) {
    const resolvedType = bottleneckType || resolveBottleneckType({ segment, matches, views, clicks });
    const isVisibility = resolvedType === 'low_visibility';
    const bottleneckLabel = isVisibility ? 'Baixo alcance' : 'Visitas sem clique';

    const plainBio = stripHtmlText(psi?.bio);
    const hasPhoto = Boolean(psi?.fotoUrl && String(psi.fotoUrl).trim() !== '' && !String(psi.fotoUrl).includes('placehold.co'));
    const price = resolveEffectivePrice(psi);
    const temas = toStringArray(psi?.temas_atuacao);
    const temasLower = temas.map(t => t.toLowerCase());
    const hasHighDemandTheme = temasLower.some(t => t.includes('ansiedade') || t.includes('depress'));
    const modalidades = toStringArray(psi?.modalidade);
    const periodos = toStringArray(psi?.disponibilidade_periodo);
    const hasNightShift = periodos.some(p => /noite/i.test(p));
    const hasGender = Boolean(psi?.genero_identidade && String(psi.genero_identidade).trim() !== '');
    const bioStartsWithCvOrGreeting = /^(olá[,!\s]|oi[,!\s]|seja\s+(muito\s+)?bem[- ]vind|meu nome é|sou\s+(um[a]?\s+)?psicólog|sou\s+psicanalista|sou\s+graduad|psicólog[ao]\s*(clínic[ao])?\s*(crp|formad|graduad)|psicanalista\s*(clínic[ao])?\s*(graduad|formad)|formad[ao]\s+em)/i.test(plainBio);
    const hasSocialProof = (reviewsCount || 0) > 0 || (blogCount || 0) > 0 || (forumCount || 0) > 0;

    const causes = [];
    const suggestedActions = [];

    if (isVisibility) {
        if (!hasPhoto) {
            causes.push('Sem foto de perfil (bloqueia destaque no match)');
            suggestedActions.push('Subir uma foto profissional bem iluminada e acolhedora em Ajustes > Meu Perfil');
        }
        if (plainBio.length < 10) {
            causes.push('Bio não preenchida (derruba pontuação no algoritmo de match)');
            suggestedActions.push('Escrever uma bio em Ajustes > Meu Perfil falando das dores que você acolhe');
        } else if (plainBio.length < 250) {
            causes.push(`Bio curta (${plainBio.length} caracteres) com pouca informação`);
            suggestedActions.push('Expandir a bio para detalhar seu acolhimento e especialidades práticas');
        }
        if (price <= 0) {
            causes.push('Valor da sessão não definido ("a combinar")');
            suggestedActions.push('Definir um valor numérico de sessão para entrar nas buscas por faixa de preço');
        } else if (price >= 180) {
            causes.push(`Valor da sessão elevado (R$ ${Math.round(price)}) restringe faixas de orçamento`);
            suggestedActions.push('Avaliar tornar o valor mais competitivo ou reforçar diferenciais logo na abertura da bio');
        }
        if (temas.length < 3) {
            causes.push(`Poucos temas de atuação selecionados (${temas.length}/4)`);
            suggestedActions.push('Selecionar até 4 temas no dropdown de Temas de Atuação para ampliar combinações');
        } else if (!hasHighDemandTheme) {
            causes.push('Temas fora das buscas principais (sem Ansiedade/Depressão)');
            suggestedActions.push('Se fizer parte da sua prática clínica, incluir demandas de alta procura nos temas selecionados');
        }
        if (periodos.length === 1) {
            causes.push(`Disponibilidade restrita a apenas 1 turno (${periodos[0]})`);
            suggestedActions.push('Ampliar turnos de atendimento em Ajustes > Meu Perfil se houver agenda');
        } else if (periodos.length > 0 && !hasNightShift) {
            causes.push('Sem disponibilidade selecionada no turno da Noite');
            suggestedActions.push('Considerar habilitar o turno da Noite caso tenha horários após as 18h');
        }
        if (modalidades.some(m => /presencial/i.test(m)) && (!psi?.cidade || !psi?.estado)) {
            causes.push('Atendimento presencial ativo sem cidade/estado preenchidos');
            suggestedActions.push('Completar cidade e estado para aparecer em buscas presenciais');
        }
        if (causes.length === 0) {
            if (segment === 'trial') {
                causes.push('No Trial o alcance vem só do tráfego orgânico (tráfego pago prioriza assinantes)');
                suggestedActions.push('Caprichar nas 2 primeiras linhas da bio e gerar prova social (avaliações ou post no blog/fórum) para converter nas visitas orgânicas');
            } else {
                causes.push('Combinação restrita aos filtros mais buscados pelos pacientes recentes');
                suggestedActions.push('Revisar horários, faixa de valor e nicho específico na bio para ampliar aparições');
            }
        }
    } else {
        if (bioStartsWithCvOrGreeting) {
            causes.push('Abertura da bio foca em apresentação/currículo em vez da dor do paciente');
            suggestedActions.push('Reescrever as 2 primeiras linhas da bio conectando direto com a dor e o alívio que o paciente busca (deixe formação para o final)');
        }
        if (plainBio.length < 350) {
            causes.push(`Bio curta (${plainBio.length} caracteres) passa pouca segurança na página`);
            suggestedActions.push('Detalhar na bio como funcionam as sessões e para quem seu atendimento é ideal');
        }
        if (!hasGender) {
            causes.push('Campo Gênero/Identidade não preenchido no perfil');
            suggestedActions.push('Preencher Gênero/Identidade em Ajustes > Meu Perfil para passar mais clareza');
        }
        if (!hasSocialProof) {
            causes.push('Sem avaliações de pacientes ou publicações (baixa prova social)');
            suggestedActions.push('Pedir 2 avaliações de pacientes em Evolução > Solicitar Avaliações ou responder uma dúvida no Fórum/Blog');
        } else if ((reviewsCount || 0) === 0) {
            causes.push('Nenhuma avaliação visível na página pública');
            suggestedActions.push('Convidar 1 ou 2 pacientes via Evolução > Solicitar Avaliações para reforçar confiança');
        }
        if (price >= 160 && !bioStartsWithCvOrGreeting) {
            causes.push(`Valor da sessão (R$ ${Math.round(price)}) exige proposta de valor mais clara antes do clique`);
            suggestedActions.push('Explicar melhor os diferenciais do seu acompanhamento logo no início da bio');
        }
        if (causes.length === 0) {
            causes.push(`Perfil teve ${views} visitas sem clique no WhatsApp (atrito na leitura da página pública)`);
            suggestedActions.push('Revisar foto principal, 2 primeiras linhas da bio e avaliações na página pública');
        }
    }

    const possibleCause = causes.slice(0, 2).join('; ');
    const diagnosisSummary = `${bottleneckLabel} (${matches} match(es), ${views} visita(s), ${clicks} clique(s) em 14d). Possível motivo: ${possibleCause}.`;

    return {
        bottleneckType: resolvedType,
        bottleneckLabel,
        possibleCause,
        causes,
        suggestedActions: suggestedActions.slice(0, 3),
        diagnosisSummary
    };
}

exports.getLowPerformanceData = async () => {
    const Op = db.Sequelize.Op;
    const now = new Date();
    const fourDaysAgo = new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    // Avalia dois públicos elegíveis pela Opção 3:
    // 1. Assinantes ativos / VIPs cadastrados há mais de 7 dias
    // 2. Profissionais no período de teste (7 dias) com ciclo ativo (filtraremos >= 4 dias abaixo)
    const activePsis = await db.Psychologist.findAll({
        where: {
            status: 'active',
            deletedAt: null,
            plano: { [Op.or]: [{ [Op.ne]: 'Comunidade' }, { [Op.is]: null }] },
            [Op.and]: [
                {
                    [Op.or]: [
                        { is_exempt: true },
                        { planExpiresAt: { [Op.gt]: now } }
                    ]
                },
                {
                    [Op.or]: [
                        // Assinante ativo ou VIP (7+ dias)
                        {
                            createdAt: { [Op.lt]: sevenDaysAgo },
                            [Op.or]: [
                                { is_exempt: true },
                                { subscriptionId: { [Op.ne]: null } },
                                { subscription_payments_count: { [Op.gt]: 0 } }
                            ]
                        },
                        // Trial de 7 dias em andamento
                        {
                            is_exempt: { [Op.or]: [null, false] },
                            subscriptionId: null,
                            [Op.or]: [{ subscription_payments_count: null }, { subscription_payments_count: 0 }],
                            planExpiresAt: { [Op.gt]: now },
                            createdAt: { [Op.lte]: fourDaysAgo }
                        }
                    ]
                }
            ]
        },
        attributes: [
            'id', 'nome', 'telefone', 'fotoUrl', 'bio', 'slug', 'status', 'is_exempt',
            'valor_sessao_numero', 'valor_mensal_numero', 'tipo_cobranca',
            'temas_atuacao', 'abordagens_tecnicas', 'modalidade', 'disponibilidade_periodo',
            'genero_identidade', 'cidade', 'estado',
            'planExpiresAt', 'subscriptionId', 'subscription_payments_count', 'plano',
            'createdAt', 'profileActivatedAt', 'aiOptimizationHistory',
            'msg_low_performance_trial_sent_at', 'msg_low_performance_paid_sent_at'
        ]
    });

    // Janela de 14 dias
    const [matches] = await db.sequelize.query(`
        SELECT "psychologistId" as "id", COUNT(*) as count 
        FROM "MatchEvents" 
        WHERE "createdAt" >= NOW() - INTERVAL '14 days' AND "psychologistId" IS NOT NULL
        GROUP BY "psychologistId"
    `).catch(() => [[], null]);

    const [clicks] = await db.sequelize.query(`
        SELECT "psychologistId" as "id", COUNT(*) as count 
        FROM "WhatsAppClickLogs" 
        WHERE "createdAt" >= NOW() - INTERVAL '14 days' AND "psychologistId" IS NOT NULL
        GROUP BY "psychologistId"
    `).catch(() => [[], null]);

    const [views] = await db.sequelize.query(`
        SELECT "psychologistId" as "id", COUNT(*) as count 
        FROM "ProfileAppearanceLogs" 
        WHERE "createdAt" >= NOW() - INTERVAL '14 days' AND "psychologistId" IS NOT NULL
        GROUP BY "psychologistId"
    `).catch(() => [[], null]);

    const matchMap = {};
    matches.forEach(m => { matchMap[m.id] = parseInt(m.count, 10); });

    const clickMap = {};
    clicks.forEach(c => { clickMap[c.id] = parseInt(c.count, 10); });

    const viewMap = {};
    views.forEach(v => { viewMap[v.id] = parseInt(v.count, 10); });

    let benchmarkMatchesSum = 0;
    let benchmarkClicksSum = 0;
    let benchmarkCount = 0;

    const statsArray = activePsis.map(psi => {
        const isPaidOrExempt = Boolean(
            psi.is_exempt ||
            psi.subscriptionId ||
            (psi.subscription_payments_count || 0) > 0
        );
        const performanceSegment = isPaidOrExempt ? 'paid' : 'trial';
        const psiMatches = matchMap[psi.id] || 0;
        const psiClicks = clickMap[psi.id] || 0;
        const psiViews = viewMap[psi.id] || 0;

        if (isPaidOrExempt) {
            benchmarkMatchesSum += psiMatches;
            benchmarkClicksSum += psiClicks;
            benchmarkCount += 1;
        }

        const startAnchor = psi.profileActivatedAt || psi.createdAt;
        let effectiveTrialStart = startAnchor ? new Date(startAnchor) : null;
        if (performanceSegment === 'trial' && psi.planExpiresAt) {
            const trialCycleStart = new Date(new Date(psi.planExpiresAt).getTime() - 7 * 24 * 60 * 60 * 1000);
            if (!effectiveTrialStart || trialCycleStart > effectiveTrialStart) {
                effectiveTrialStart = trialCycleStart;
            }
        }
        const trialDaysElapsed = effectiveTrialStart
            ? Math.min(7, Math.max(1, Math.floor((now.getTime() - effectiveTrialStart.getTime()) / (24 * 60 * 60 * 1000))))
            : null;
        const trialDaysLeft = psi.planExpiresAt
            ? Math.max(0, Math.ceil((new Date(psi.planExpiresAt).getTime() - now.getTime()) / (24 * 60 * 60 * 1000)))
            : null;

        return {
            ...psi.toJSON(),
            performanceSegment,
            trialDaysElapsed,
            trialDaysLeft,
            matches_14d: psiMatches,
            clicks_14d: psiClicks,
            views_14d: psiViews,
            ctr: psiMatches > 0 ? (psiClicks / psiMatches) : 0
        };
    });

    const fallbackTotalMatches = statsArray.reduce((sum, p) => sum + p.matches_14d, 0);
    const fallbackTotalClicks = statsArray.reduce((sum, p) => sum + p.clicks_14d, 0);
    const avgMatches = benchmarkCount > 0
        ? (benchmarkMatchesSum / benchmarkCount)
        : (statsArray.length > 0 ? fallbackTotalMatches / statsArray.length : 0);
    const baseTotalMatches = benchmarkCount > 0 ? benchmarkMatchesSum : fallbackTotalMatches;
    const baseTotalClicks = benchmarkCount > 0 ? benchmarkClicksSum : fallbackTotalClicks;
    const avgCtr = baseTotalMatches > 0 ? baseTotalClicks / baseTotalMatches : 0;

    // Filtro Opção 3: nunca inclui quem já recebeu >= 1 clique no WPP; Trial exige >= 4 dias.
    const candidates = [];
    for (const psi of statsArray) {
        const history = Array.isArray(psi.aiOptimizationHistory) ? psi.aiOptimizationHistory : [];
        if (psi.performanceSegment === 'trial') {
            if (psi.msg_low_performance_trial_sent_at) continue;
            const sentTrialInHistory = history.some(entry =>
                entry && (entry.action === 'low_performance_trial' || entry.action === 'low_performance')
            );
            if (sentTrialInHistory) continue;
            if ((psi.trialDaysElapsed || 0) < 4) continue;
        } else {
            if (psi.msg_low_performance_paid_sent_at) continue;
            const sentPaidInHistory = history.some(entry =>
                entry && (entry.action === 'low_performance_paid' || entry.action === 'low_performance' || entry.action === 'whatsapp_ai_diagnosis')
            );
            if (sentPaidInHistory) continue;
        }

        if (psi.clicks_14d > 0) continue;

        const isLowVisibility = psi.performanceSegment === 'trial'
            ? (psi.matches_14d <= 1 && psi.views_14d <= 3)
            : ((psi.matches_14d + psi.views_14d) <= 5);
        const isPageBottleneck = psi.performanceSegment === 'trial'
            ? (psi.views_14d >= 12)
            : (psi.views_14d >= 10);

        if (!isLowVisibility && !isPageBottleneck) continue;

        psi._bottleneckType = isLowVisibility ? 'low_visibility' : 'page_conversion_bottleneck';
        candidates.push(psi);
    }

    // Busca prova social em lote só para os candidatos filtrados
    const candidateIds = candidates.map(c => c.id);
    const reviewsMap = {};
    const blogsMap = {};
    const forumMap = {};
    if (candidateIds.length > 0) {
        const [revRows] = await db.sequelize.query(
            `SELECT "psychologistId" as id, COUNT(*)::int as cnt FROM "Reviews" WHERE "psychologistId" IN (:ids) GROUP BY 1`,
            { replacements: { ids: candidateIds } }
        ).catch(() => [[], null]);
        (revRows || []).forEach(r => { reviewsMap[r.id] = parseInt(r.cnt, 10) || 0; });

        const [postRows] = await db.sequelize.query(
            `SELECT psychologist_id as id, COUNT(*)::int as cnt FROM posts WHERE psychologist_id IN (:ids) GROUP BY 1`,
            { replacements: { ids: candidateIds } }
        ).catch(() => [[], null]);
        (postRows || []).forEach(r => { blogsMap[r.id] = parseInt(r.cnt, 10) || 0; });

        const [forumRows] = await db.sequelize.query(
            `SELECT "PsychologistId" as id, COUNT(*)::int as cnt FROM "ForumComments" WHERE "PsychologistId" IN (:ids) GROUP BY 1`,
            { replacements: { ids: candidateIds } }
        ).catch(() => [[], null]);
        (forumRows || []).forEach(r => { forumMap[r.id] = parseInt(r.cnt, 10) || 0; });
    }

    const lowPerformance = candidates.map(psi => {
        const diag = diagnoseLowPerformanceProfile(psi, {
            segment: psi.performanceSegment,
            matches: psi.matches_14d,
            views: psi.views_14d,
            clicks: psi.clicks_14d,
            reviewsCount: reviewsMap[psi.id] || 0,
            blogCount: blogsMap[psi.id] || 0,
            forumCount: forumMap[psi.id] || 0,
            bottleneckType: psi._bottleneckType
        });

        psi.low_performance_reason = diag.bottleneckType;
        psi.bottleneckType = diag.bottleneckType;
        psi.bottleneckLabel = diag.bottleneckLabel;
        psi.possibleCause = diag.possibleCause;
        psi.suggestedActions = diag.suggestedActions;

        const prefix = psi.performanceSegment === 'trial'
            ? `Trial (${psi.trialDaysElapsed || '?'}d/7d)`
            : 'Assinatura ativa (14d)';
        psi.reason = `${prefix}: ${psi.matches_14d} match(es), ${psi.views_14d} visita(s) e ${psi.clicks_14d} clique(s) no WPP · Possível motivo: ${diag.possibleCause}`;
        delete psi._bottleneckType;
        return psi;
    });

    // Prioriza Pagantes primeiro, depois maior urgência (muitas visitas perdidas ou menor visibilidade)
    lowPerformance.sort((a, b) => {
        if (a.performanceSegment !== b.performanceSegment) {
            return a.performanceSegment === 'paid' ? -1 : 1;
        }
        if (a.bottleneckType !== b.bottleneckType) {
            return a.bottleneckType === 'page_conversion_bottleneck' ? -1 : 1;
        }
        if (a.bottleneckType === 'page_conversion_bottleneck') {
            return (b.views_14d || 0) - (a.views_14d || 0);
        }
        return (a.matches_14d + a.views_14d) - (b.matches_14d + b.views_14d);
    });

    return {
        platformAvgMatches: avgMatches,
        platformAvgCtr: avgCtr,
        count: lowPerformance.length,
        psychologists: lowPerformance
    };
};

exports.getLowPerformancePsychologists = async (req, res) => {
    try {
        const data = await exports.getLowPerformanceData();
        res.json(data);
    } catch (e) {
        console.error('Erro getLowPerformancePsychologists:', e);
        res.status(500).json({ error: e.message });
    }
};

exports.generateAiDiagnosis = async (req, res) => {
    try {
        const { id } = req.params;
        const psiId = parseInt(id, 10);

        let psi, blogPosts, forumAnswers, reviews, matchesCount, clicksCount, viewsCount, matches14d, views14d, clicks14d, unansweredLogs, talkingLogs, closedLogs, latestFeedbackToken, magicLink, history;

        if (psiId === 99999) {
            psi = { nome: 'Dr. Local', slug: 'dr-local', bio: 'Formado há 10 anos.', abordagens_tecnicas: ['TCC'], temas_atuacao: ['Ansiedade'], valor_sessao_numero: 150, fotoUrl: 'url_foto' };
            blogPosts = [];
            forumAnswers = [];
            reviews = [];
            matchesCount = 150;
            clicksCount = 0;
            viewsCount = 20;
            matches14d = 23;
            views14d = 13;
            clicks14d = 0;
            unansweredLogs = [{ guestName: 'Visitante', feedbackToken: 'mock_token' }];
            talkingLogs = [];
            closedLogs = [];
            latestFeedbackToken = 'mock_token';
            magicLink = `https://www.yelopsi.com.br/magic-feedback.html?token=mock_token`;
            history = [];
        } else {
            psi = await db.Psychologist.findByPk(psiId, {
                attributes: { exclude: ['senha'] }
            });

            if (!psi) return res.status(404).json({ error: 'Psicólogo não encontrado.' });

            // Coletar Métricas Padronizadas (histórico completo + janela 14d da Opção 3)
            const [metrics, recent14] = await Promise.all([
                getStandardMetrics(psiId, psi),
                getRecent14dMetrics(psiId)
            ]);
            matchesCount = metrics.matchesCount;
            viewsCount = metrics.viewsCount;
            clicksCount = metrics.clicksCount;
            matches14d = recent14.matches14d;
            views14d = recent14.views14d;
            clicks14d = recent14.clicks14d;

            // Coletar Dados do Dossiê para a IA
            [blogPosts] = await db.sequelize.query(`SELECT id, titulo FROM posts WHERE psychologist_id = :id`, { replacements: { id: psiId } }).catch(() => [[], null]);
            [forumAnswers] = await db.sequelize.query(`SELECT id FROM "ForumComments" WHERE "PsychologistId" = :id`, { replacements: { id: psiId } }).catch(() => [[], null]);
            [reviews] = await db.sequelize.query(`SELECT id, rating FROM "Reviews" WHERE "psychologistId" = :id`, { replacements: { id: psiId } }).catch(() => [[], null]);
            
            // Coletar Feedbacks de WhatsApp recentes (para status real e link rápido)
            const [recentLogs] = await db.sequelize.query(
                `SELECT "feedbackToken", "feedbackGiven", "dealClosed", "guestName" 
                 FROM "WhatsAppClickLogs" 
                 WHERE ("psychologistId" = :id OR "PsychologistId" = :id) 
                 ORDER BY "createdAt" DESC LIMIT 15`,
                { replacements: { id: psiId } }
            ).catch(() => [[], null]);

            unansweredLogs = recentLogs.filter(l => l.feedbackGiven === false || l.feedbackGiven === null);
            talkingLogs = recentLogs.filter(l => l.feedbackGiven === true && l.dealClosed === 'talking');
            closedLogs = recentLogs.filter(l => l.feedbackGiven === true && (l.dealClosed === 'yes' || l.dealClosed === 'started'));
            latestFeedbackToken = unansweredLogs[0]?.feedbackToken || talkingLogs[0]?.feedbackToken || recentLogs[0]?.feedbackToken || '';
            magicLink = latestFeedbackToken ? `https://www.yelopsi.com.br/magic-feedback?token=${latestFeedbackToken}` : `https://www.yelopsi.com.br/psi/dashboard`;

            // Historico de otimizacao anterior
            history = psi.aiOptimizationHistory || [];
        }

        const isTrialSegment = Boolean(
            psi &&
            !psi.is_exempt &&
            !psi.subscriptionId &&
            !(psi.subscription_payments_count > 0)
        );
        const segmentKey = isTrialSegment ? 'trial' : 'paid';
        const diag = diagnoseLowPerformanceProfile(psi, {
            segment: segmentKey,
            matches: matches14d,
            views: views14d,
            clicks: clicks14d,
            reviewsCount: Array.isArray(reviews) ? reviews.length : 0,
            blogCount: Array.isArray(blogPosts) ? blogPosts.length : 0,
            forumCount: Array.isArray(forumAnswers) ? forumAnswers.length : 0
        });
        const segmentContextLabel = isTrialSegment
            ? 'PERÍODO DE TESTE GRATUITO (7 DIAS) — identificar gargalos e sugerir ajustes AGORA antes do fim do trial para destravar resultados.'
            : 'ASSINATURA ATIVA — maximizar aparições, cliques na página pública e retornos da assinatura.';

        const prompt = `
Atue como Anderson, gerente de Customer Success da plataforma de saúde mental Yelo. 
Você vai redigir uma mensagem de WhatsApp para o psicólogo(a) ${psi.nome.split(' ')[0]}, oferecendo uma consultoria rápida baseada nos dados de desempenho dele na plataforma.
Momento atual do profissional: ${segmentContextLabel}
Aja em tom amigável, direto, profissional e de parceria. Sem introduções longas.

[DADOS DO DESEMPENHO NA PLATAFORMA]
- Momento na Yelo: ${isTrialSegment ? 'Período de Teste (7 dias)' : 'Assinatura Ativa'}
- Últimos 14 dias: ${matches14d} aparições em matches, ${views14d} visitas no perfil público e ${clicks14d} cliques no WhatsApp
- Total acumulado do perfil: ${matchesCount} aparições em matches, ${viewsCount} visitas no perfil público e ${clicksCount} cliques no WhatsApp

[DIAGNÓSTICO AUTOMÁTICO DO GARGALO (REGRA OPÇÃO 3)]
- Gargalo principal: ${diag.bottleneckLabel} (${diag.bottleneckType === 'low_visibility' ? 'pouco alcance em matches e visitas' : 'perfil recebe visitas, mas não converte em cliques no WhatsApp'})
- Possível motivo detectado no perfil: ${diag.possibleCause}
- Ajustes prioritários sugeridos:
${diag.suggestedActions.map((act, i) => `  ${i + 1}. ${act}`).join('\n')}

[DADOS DO PERFIL]
- Gênero/Identidade: ${psi.genero_identidade || 'Não informado'}
- Práticas Inclusivas/Afirmativas: ${(psi.praticas_inclusivas && psi.praticas_inclusivas.length > 0) ? (Array.isArray(psi.praticas_inclusivas) ? psi.praticas_inclusivas.join(', ') : psi.praticas_inclusivas) : ((psi.praticas_vivencias && psi.praticas_vivencias.length > 0) ? (Array.isArray(psi.praticas_vivencias) ? psi.praticas_vivencias.join(', ') : psi.praticas_vivencias) : 'Não preenchido')}
- Abordagem: ${psi.abordagens_tecnicas && psi.abordagens_tecnicas.length > 0 ? (Array.isArray(psi.abordagens_tecnicas) ? psi.abordagens_tecnicas.join(', ') : psi.abordagens_tecnicas) : 'Não preenchido'}
- Especialidades (Tags): ${psi.temas_atuacao && psi.temas_atuacao.length > 0 ? (Array.isArray(psi.temas_atuacao) ? psi.temas_atuacao.join(', ') : psi.temas_atuacao) : 'Não preenchido'}
- Valor da Sessão: ${psi.valor_sessao_numero ? 'R$ ' + psi.valor_sessao_numero : 'Não preenchido'}
- Turnos disponíveis: ${toStringArray(psi.disponibilidade_periodo).join(', ') || 'Não informado'}
- Tem foto? ${psi.fotoUrl ? 'Sim' : 'Não'}
- Bio: "${psi.bio || 'Não preenchida'}"

[FEEDBACKS DE CONTATOS VIA WHATSAPP]
- Há feedbacks pendentes (sem resposta)? ${unansweredLogs.length > 0 ? `Sim (${unansweredLogs.length} paciente(s) sem resposta de status)` : 'Não, todos os contatos recentes foram respondidos pelo psicólogo!'}
- Em negociação ativa? ${talkingLogs.length > 0 ? `Sim (${talkingLogs.length} em negociação)` : 'Não'}
- Pacientes fechados (agendados): ${closedLogs.length}
- Link rápido de resposta de feedback (sem precisar de login): ${magicLink}

[USO DE FERRAMENTAS DA YELO E ENGAJAMENTO]
- Artigos no Blog publicados: ${blogPosts.length}
- Respostas no Fórum de Dúvidas / Comunidade: ${forumAnswers.length}
- Avaliações (Reviews): ${reviews.length}
- Especialidades cadastradas: ${psi.temas_atuacao ? psi.temas_atuacao.length : 0}
- Tamanho da Bio: ${stripHtmlText(psi.bio).length} caracteres

ATENÇÃO: Use formatação nativa do WhatsApp (*negrito*, _itálico_) e insira quebras de linha (\\n\\n) para tornar o texto escaneável. Separe bem os parágrafos e as dicas. Não retorne um bloco de texto contínuo!

REGRAS DA CONSULTORIA (SEJA HIPER-PERSONALIZADO E DIRETO):
1. ATENÇÃO MÁXIMA SOBRE EDIÇÃO DE PERFIL: Na nossa plataforma, os campos "Temas de Atuação", "Público Alvo", "Abordagem", "Turnos" e "Práticas Inclusivas" SÃO SELEÇÕES FECHADAS (DROPDOWNS). O psicólogo NÃO pode digitar textos livres neles. O ÚNICO campo onde ele pode "nichar", escrever livremente e falar sobre dores específicas é a **BIO**. Nunca mande digitar tags livres nos dropdowns; se faltar tema/turno, diga para revisar as opções disponíveis no dropdown de *Ajustes > Meu Perfil*.
2. FOQUE NO GARGALO REAL DETECTADO EM [DIAGNÓSTICO AUTOMÁTICO DO GARGALO]:
   - Se for *Baixo alcance*: explique com empatia por que o perfil está aparecendo pouco (citando o possível motivo real, como falta de foto/bio, valor não definido/alto, poucos temas ou turnos restritos) e sugira os ajustes exatos para liberar mais aparições e visitas.
   - Se for *Visitas sem clique*: comemore que o perfil está atraindo interesse (*${views14d} visitas nos últimos 14 dias*), aponte o possível atrito na página pública (como bio curricular/curta logo nas 2 primeiras linhas, falta de gênero preenchido ou ausência de avaliações/conteúdos) e dê ajustes cirúrgicos na abertura da Bio e prova social.
3. ESTRUTURA DA MENSAGEM: Organize o feedback em duas partes claras: "*O que está ótimo ✅*" e "*O que poderia melhorar 🔧*".
4. Em "*O que está ótimo ✅*": Elogie pontos reais de [DADOS DO PERFIL] (foto, valor competitivo, práticas inclusivas, temas escolhidos ou visitas que já recebeu).
5. Em "*O que poderia melhorar 🔧*": Liste no máximo 2 ou 3 ajustes práticos alinhados diretamente aos itens detectados em [DIAGNÓSTICO AUTOMÁTICO DO GARGALO].

6. Acompanhamento de Feedbacks de WhatsApp (USE COM ATENÇÃO EXTREMA):
   - VERIFIQUE em [FEEDBACKS DE CONTATOS VIA WHATSAPP] a situação dos contatos dele:
   - SE "Há feedbacks pendentes (sem resposta)?" for NÃO (ou seja, ele já respondeu os feedbacks na plataforma): JAMAIS diga que ele "não informou se a sessão foi fechada" ou cobre atualização de status! Se houver pacientes "Em negociação ativa", pergunte amigavelmente como estão as conversas.
   - SE "Há feedbacks pendentes (sem resposta)?" for SIM: adicione solicitação amigável pedindo atualização via link rápido (sem precisar fazer login): ${magicLink}.

ESTRUTURA OBRIGATÓRIA E TOM DE VOZ:
7. Inicie com um gatilho direto e amigável, SEM apresentação formal: "Olá, ${psi.nome.split(' ')[0]}! Tudo bem? Fiz uma análise rápida do seu desempenho nos últimos 14 dias na Yelo e você teve *${matches14d} aparições em matches*, *${views14d} visitas no perfil* e *${clicks14d} cliques no WhatsApp*."
8. Aja de forma EMPÁTICA, PARCEIRA e HUMANIZADA. ZERO GÍRIAS.
9. Apresente claramente o possível motivo identificado e as sugestões de ajuste.
10. Finalize com: "Esses pequenos ajustes costumam destravar novos contatos rapidamente. Se quiser revisar comigo por aqui, é só responder! Estamos juntos. 🌿"

Retorne SOMENTE um JSON com a seguinte estrutura (não use blocos markdown de código, apenas o objeto JSON puro):
{
  "diagnosis": "Resumo de 1 linha para o admin sobre o gargalo e o possível motivo identificado",
  "whatsappCopy": "O texto completo pronto para ser copiado pro whatsapp"
}
`;

        const fallbackActionsList = diag.suggestedActions
            .map((act, idx) => `*${idx + 1}.* ${act}`)
            .join('\n');
        const introSegmentText = isTrialSegment
            ? `acompanhei seus primeiros dias no período de teste na Yelo (*${matches14d} aparições em matches*, *${views14d} visitas no perfil* e *${clicks14d} cliques no WhatsApp* nos últimos dias)`
            : `acompanhei o desempenho da sua assinatura nos últimos 14 dias na Yelo (*${matches14d} aparições em matches*, *${views14d} visitas no perfil* e *${clicks14d} cliques no WhatsApp*)`;
        const bottleneckNoteText = diag.bottleneckType === 'page_conversion_bottleneck'
            ? `O seu perfil já está atraindo visitas na página, mas os pacientes ainda não estão avançando para o clique no WhatsApp. *Possível motivo identificado:* ${diag.possibleCause}.`
            : `Notei que o seu perfil ainda está com pouca visibilidade de alcance nas buscas. *Possível motivo identificado:* ${diag.possibleCause}.`;

        const fallbackLowPerfCopy = `Olá, ${psi.nome.split(' ')[0]}! Tudo bem? 🌿\n\nEstive olhando seu perfil por aqui e ${introSegmentText}.\n\n${bottleneckNoteText}\n\n*O que recomendo ajustar agora 🔧*\n${fallbackActionsList}\n\nSe quiser revisar esses pontos comigo agora, é só me responder por aqui! Estamos juntos. 🌿`;

        if (psiId === 99999 || !process.env.GEMINI_API_KEY) {
            console.warn("⚠️ MOCK: Utilizando texto gerado localmente para o Diagnóstico IA.");
            return res.status(200).json({ 
                diagnosis: diag.diagnosisSummary,
                possibleCause: diag.possibleCause,
                bottleneckType: diag.bottleneckType,
                whatsappCopy: fallbackLowPerfCopy,
                history: history
            });
        }

        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const CANDIDATE_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
        let aiData = null;

        for (const modelName of CANDIDATE_MODELS) {
            try {
                const model = genAI.getGenerativeModel({
                    model: modelName,
                    generationConfig: {
                        responseMimeType: "application/json",
                        temperature: 0.3,
                        maxOutputTokens: 650
                    }
                });
                const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout de IA (7s)')), 7000));
                const result = await Promise.race([
                    model.generateContent({
                        contents: [{ role: 'user', parts: [{ text: prompt }] }]
                    }),
                    timeoutPromise
                ]);
                const responseText = result.response.text();
                const parsed = JSON.parse(responseText);
                if (parsed && parsed.whatsappCopy) {
                    aiData = parsed;
                    break;
                }
            } catch (genErr) {
                console.warn(`⚠️ [generateAiDiagnosis] Falha no modelo ${modelName}:`, genErr.message);
            }
        }

        if (!aiData) {
            aiData = {
                diagnosis: diag.diagnosisSummary,
                whatsappCopy: fallbackLowPerfCopy
            };
        }
        aiData.whatsappCopy = formatForWhatsApp(aiData.whatsappCopy);

        // Salvar histórico no banco apenas se não for mock
        const updatedHistory = [...history, {
            date: new Date().toISOString(),
            aiDiagnosis: aiData.diagnosis,
            possibleCause: diag.possibleCause,
            bottleneckType: diag.bottleneckType,
            whatsappCopy: aiData.whatsappCopy
        }];

        if (psiId !== 99999) {
            await psi.update({ aiOptimizationHistory: updatedHistory });
        }

        res.json({
            diagnosis: aiData.diagnosis,
            possibleCause: diag.possibleCause,
            bottleneckType: diag.bottleneckType,
            whatsappCopy: aiData.whatsappCopy,
            history: updatedHistory
        });

    } catch (e) {
        console.error('Erro generateAiDiagnosis:', e);
        res.status(500).json({ error: 'Erro interno no servidor de IA.' });
    }
};

exports.generateAiChurnMessage = async (req, res) => {
    try {
        const { id } = req.params;
        const psiId = parseInt(id, 10);

        let psi, matchesCount, viewsCount, clicksCount, dealYes, dealGhosted, dealNo, dealTalking;

        if (psiId === 99999) {
            // MOCK LOCAL (APENAS DADOS)
            psi = { nome: 'Dr. Local', valor_sessao_numero: 150 };
            matchesCount = 200;
            viewsCount = 15;
            clicksCount = 2;
            dealYes = 1;
            dealGhosted = 0;
            dealNo = 0;
            dealTalking = 1;
        } else {
            // DADOS REAIS
            psi = await db.Psychologist.findByPk(psiId, {
                attributes: { exclude: ['senha'] }
            });

            if (!psi) return res.status(404).json({ error: 'Psicólogo não encontrado.' });

            // Coletar Métricas Padronizadas (idênticas à página de detalhes)
            const metrics = await getStandardMetrics(psiId, psi);
            matchesCount = metrics.matchesCount;
            viewsCount = metrics.viewsCount;
            clicksCount = metrics.clicksCount;
            
            // Feedbacks
            const wppLogs = await db.WhatsAppClickLog.findAll({
                where: { psychologistId: psiId },
                attributes: ['dealClosed']
            });
            
            clicksCount = wppLogs.length > 0 ? wppLogs.length : clicksCount;
            dealYes = wppLogs.filter(l => l.dealClosed === 'yes' || l.dealClosed === 'started').length;
            dealGhosted = wppLogs.filter(l => l.dealClosed === 'ghosted').length;
            dealNo = wppLogs.filter(l => l.dealClosed === 'no' || l.dealClosed === 'not_started').length;
            dealTalking = wppLogs.filter(l => l.dealClosed === 'talking').length;
        }

        const hasClicks = clicksCount > 0;
        const hasConversions = dealYes > 0;

        let metricsBlockPrompt = '';
        let feedbackInstruction = '';

        if (hasClicks) {
            metricsBlockPrompt = `
[DADOS OBRIGATÓRIOS DO DESEMPENHO NO TRIAL]
Você DEVE citar esses indicadores no corpo do seu texto:
1. Aparições nos resultados de matches: ${matchesCount}
2. Visitas na Página (Views): ${viewsCount}
3. Contatos/Cliques no WhatsApp: ${clicksCount}
`;
            if (hasConversions) {
                feedbackInstruction = `Se ele fechou pacientes (${dealYes}), parabenize-o! É o maior argumento de que a plataforma funciona.`;
            } else {
                feedbackInstruction = `Ele recebeu ${clicksCount} contato(s) no WhatsApp, mas ainda não fechou. NUNCA diga "0 conversões" ou "nenhum fechamento". Em vez disso, diga em tom de equipe que o fluxo já começou a tracionar e que com a continuidade do perfil e pequenos ajustes na conversa/abordagem as conversões acontecem naturalmente.`;
            }
        } else {
            metricsBlockPrompt = `
[DADOS DO DESEMPENHO NO TRIAL - ATENÇÃO: 0 CLIQUES]
Você DEVE citar APENAS os indicadores positivos de visibilidade:
1. Aparições nos resultados de matches: ${matchesCount}
2. Visitas na Página (Views): ${viewsCount}

REGRA CRÍTICA PARA 0 CLIQUES:
O psicólogo teve ${matchesCount} aparições e ${viewsCount} visitas, mas ainda 0 cliques no WhatsApp.
NUNCA, sob hipótese alguma, escreva "Cliques: 0", "0 cliques" ou "0 pacientes te chamaram" - isso é extremamente desanimador e destrói a conversão para assinatura!
Em vez disso:
- Destaque o volume de pessoas que já viram o perfil dele nas buscas e visitaram a página.
- Diga que o algoritmo estava aprendendo o perfil dele e gerando tração inicial de buscas e visitas. O próximo passo natural é a conversão dessas visitas em conversas no WhatsApp.
- Diga que juntos podem revisar a apresentação/foto para destravar os primeiros contatos no WhatsApp.
`;
            feedbackInstruction = `Como não houve cliques ainda, foque exclusivamente em valorizar as buscas e visitas, sem mencionar falta de fechamento ou conversões.`;
        }

        const hasValorSessaoChurn = psi.valor_sessao_numero && psi.valor_sessao_numero > 0;
        let instrucaoFinanceiraChurn = '';
        if (hasValorSessaoChurn) {
            const val = psi.valor_sessao_numero;
            if (val >= 99) {
                instrucaoFinanceiraChurn = `Compare amigavelmente o valor da sessão dele (R$ ${val}) com a mensalidade da Yelo (R$ 99,00). Mostre que realizar apenas 1 atendimento no mês inteiro já cobre os R$ 99 da plataforma e ainda deixa lucro líquido direto no consultório dele.`;
            } else {
                const sessoes2 = val * 2;
                const sessoes4 = val * 4;
                instrucaoFinanceiraChurn = `Como a sessão dele custa R$ ${val} (que é menor que os R$ 99 da assinatura), NUNCA afirme que "1 sessão já cobre a plataforma", pois matematicamente R$ ${val} não cobre R$ 99. Em vez disso, explique que fechar com apenas 1 paciente no mês (que costuma realizar acompanhamento contínuo de 2 a 4 sessões mensais, totalizando entre R$ ${sessoes2} e R$ ${sessoes4}) já cobre a assinatura de R$ 99 com folga e se transforma em lucro líquido para o consultório dele.`;
            }
        } else {
            instrucaoFinanceiraChurn = `Lembre-o amigavelmente de que a assinatura da Yelo tem um valor fixo de R$ 99 mensais e que nós NÃO cobramos nenhuma taxa ou comissão sobre os atendimentos dele. Como ele atende com valor a combinar diretamente com o paciente no WhatsApp, ele tem total autonomia na sua precificação e 100% de tudo o que acordar nos atendimentos fica no consultório dele. NUNCA presuma que "1 sessão cobre a plataforma" ou "já cobre com folga", pois o valor é a combinar. Enfatize a autonomia de precificação e o fato de ser 0% de comissão.`;
        }

        const prompt = `
Você é Anderson, representante da equipe de Customer Success e Growth da Yelo. 
Você vai redigir uma mensagem de WhatsApp para o psicólogo(a) ${psi.nome.split(' ')[0]}, cujo período de testes (Trial) de 7 dias expirou recentemente (Churn).
O objetivo da mensagem é convencer o profissional a reativar sua assinatura (que custa R$ 99,00/mês).

Aja de forma humanizada, direta, empática e SEMPRE com tom e voz de equipe ("nós vimos", "analisamos", "acreditamos", "percebemos", "nossa equipe"). NÃO seja agressivamente vendedor e não use gírias.
Inicie cumprimentando: "Olá, ${psi.nome.split(' ')[0]}! Tudo bem? Aqui é o Anderson, da equipe da Yelo. 🌿"

${metricsBlockPrompt}

[FEEDBACKS E RESULTADOS]
- Fechou negócio (Agendou): ${dealYes}
- Em negociação: ${dealTalking}
- Paciente "fantasma" (sumiu): ${dealGhosted}
- Não fechou (achou caro ou desistiu): ${dealNo}

[ANÁLISE FINANCEIRA]
- O psicólogo cobra: ${hasValorSessaoChurn ? `R$ ${psi.valor_sessao_numero} por sessão` : 'Valor a combinar'}
- A mensalidade da Yelo custa R$ 99,00 (sem taxa nem comissão por atendimento).

[INSTRUÇÕES DA COPY (MENSAGEM)]
1. A mensagem deve ser enviada via WhatsApp. Use formatação nativa (*negrito*, _itálico_) e quebras de linha (\\n\\n).
2. Cumprimente o psicólogo pelo nome e introduza a equipe. Comece em um tom acolhedor e agradeça por ele ter testado a plataforma.
3. Seja SUAVE ao informar que o Trial de 7 dias encerrou. Exemplo: "O seu período gratuito encerrou, mas nós estávamos analisando as suas métricas e os resultados foram muito promissores..."
4. É OBRIGATÓRIO APRESENTAR AS MÉTRICAS EM TÓPICOS NATIVOS DO WHATSAPP com os números em negrito para evidenciar os números, iniciando cada linha com '* *' (ex: * *18 aparições* nos resultados de matches, * *2 visitas* na página, * *1 paciente te chamou no WhatsApp*). Se teve 0 cliques, apresente apenas as aparições e visitas.
5. Analise os resultados de fechamento de forma consultiva e empática, em tom de equipe:
   ${feedbackInstruction}
6. É OBRIGATÓRIO EXPLICAR MATEMATICAMENTE A MENSALIDADE COM RIGOR (A MATEMÁTICA DEVE SER PERFEITA E PRECISA): 
   ${instrucaoFinanceiraChurn}
7. Finalize de forma super acolhedora perguntando se faz sentido para mantermos a página ativa. Se sim, instrua-o a reativar acessando a conta na Yelo, indo na opção "Ajustes" e depois "Assinaturas e Planos".
8. REGRAS EXTRAS E ASSINATURA: NUNCA coloque despedidas ou assinaturas no final do texto. Finalize diretamente após perguntar se faz sentido reativar ou dar as instruções para ativar o plano.
`;

        let whatsappCopy = '';
        if (psiId !== 99999 && process.env.GEMINI_API_KEY) {
            try {
                const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
                const model = genAI.getGenerativeModel({ 
                    model: "gemini-3.5-flash-lite", 
                    systemInstruction: "Você é o gerente de CS e Growth da Yelo. Retorne APENAS o texto exato da mensagem de WhatsApp sem aspas extras, blocos markdown (```) ou comentários.",
                    generationConfig: {
                        temperature: 0.3,
                        maxOutputTokens: 350
                    }
                });
                
                const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout de IA (3.5s)')), 3500));
                const result = await Promise.race([model.generateContent(prompt), timeoutPromise]);
                const rawText = result.response.text();
                if (rawText && rawText.trim().length > 10) {
                    whatsappCopy = formatForWhatsApp(rawText.replace(/^```whatsapp\s*/i, '').replace(/^```\s*/, '').replace(/```$/, '').trim());
                }
            } catch (aiErr) {
                console.warn('⚠️ [AI Churn] Falha no Gemini (ativando fallback consultivo):', aiErr.message);
            }
        }

        if (!whatsappCopy) {
            let metricsText = "";
            let feedbackText = "";
            let mathText = "";

            if (hasClicks) {
                const contatoStr = clicksCount === 1 ? '1 paciente te chamou no WhatsApp' : `${clicksCount} pacientes te chamaram no WhatsApp`;
                metricsText = `Durante os testes, o seu perfil obteve:\n\n* *${matchesCount} aparições* nos resultados de matches\n* *${viewsCount} visualizações* na sua página\n* *${contatoStr}*`;
                
                if (dealYes > 0) {
                    feedbackText = `E vimos pelo seu feedback que você já conseguiu agendar com ${dealYes} paciente(s)! 🎉`;
                } else {
                    feedbackText = `O fluxo de contatos já estava começando a ganhar tração! Com a continuidade do perfil no ar e pequenos ajustes na conversa, os agendamentos acontecem naturalmente.`;
                }
            } else {
                metricsText = `Durante os testes, o seu perfil obteve:\n\n* *${matchesCount} aparições* nos resultados de buscas\n* *${viewsCount} visualizações* diretas na sua página`;
                feedbackText = `O seu perfil já começou a ganhar relevância nas buscas e visitas de potenciais pacientes. O próximo passo natural é a conversão dessas visitas em conversas no WhatsApp. Nossa equipe pode te ajudar a dar uma revisada rápida na apresentação para destravarmos esses contatos!`;
            }

            if (hasValorSessaoChurn) {
                const val = psi.valor_sessao_numero;
                if (val >= 99) {
                    mathText = `Como a sua sessão é de R$ ${val}, realizar apenas 1 atendimento no mês inteiro já cobre a plataforma com folga e ainda te deixa com lucro direto.`;
                } else {
                    const s2 = val * 2;
                    const s4 = val * 4;
                    mathText = `Como a sua sessão é de R$ ${val}, fechar com apenas 1 paciente no mês (que costuma realizar de 2 a 4 atendimentos, somando entre R$ ${s2} e R$ ${s4}) já cobre a mensalidade de R$ 99 com folga e se transforma em lucro líquido para você.`;
                }
            } else {
                mathText = `Como você atende com valor a combinar diretamente com o paciente no WhatsApp, você tem total autonomia na sua precificação e 100% de tudo o que acordar nos atendimentos fica no seu consultório, sem nenhuma taxa ou comissão da nossa parte.`;
            }

            whatsappCopy = formatForWhatsApp(
                `Olá, ${psi.nome.split(' ')[0]}! Tudo bem? Aqui é o Anderson, da equipe da Yelo. 🌿\n\nPassamos para agradecer por você ter testado a plataforma com a gente nesses últimos dias! O seu período gratuito encerrou, mas nós estávamos analisando as suas métricas e os resultados foram muito positivos.\n\n${metricsText}\n\n${feedbackText}\n\nPensando pelo seu lado financeiro: a assinatura da Yelo tem um valor fixo de R$ 99,00 mensais. ${mathText}\n\nFaria sentido para você reativarmos a sua página para não perder esse fluxo de pacientes que já estão te encontrando? Caso queira manter seu perfil no ar, basta acessar a sua conta na Yelo, ir em "Ajustes" e depois em "Assinaturas e Planos". Estamos totalmente à disposição!`
            );
        }

        return res.status(200).json({ whatsappCopy });
    } catch (e) {
        console.error('Erro generateAiChurnMessage:', e);
        res.status(500).json({ error: 'Erro interno ao processar mensagem.' });
    }
};


exports.generateAiPaidChurnMessage = async (req, res) => {
    try {
        const { id } = req.params;
        const psiId = parseInt(id, 10);

        let psi, matchesCount, viewsCount, clicksCount, dealYes, dealGhosted, dealNo, dealTalking;

        if (psiId === 99999) {
            psi = { nome: 'Dr. Local', valor_sessao_numero: 150 };
            matchesCount = 450;
            viewsCount = 62;
            clicksCount = 12;
            dealYes = 3;
            dealGhosted = 0;
            dealNo = 0;
            dealTalking = 1;
        } else {
            psi = await db.Psychologist.findByPk(psiId, {
                attributes: { exclude: ['senha'] }
            });
            if (!psi) return res.status(404).json({ error: 'Psicólogo não encontrado.' });

            // Coletar Métricas Padronizadas
            const metrics = await getStandardMetrics(psiId, psi);
            matchesCount = metrics.matchesCount;
            viewsCount = metrics.viewsCount;
            clicksCount = metrics.clicksCount;
            
            // Feedbacks
            const wppLogs = await db.WhatsAppClickLog.findAll({
                where: { psychologistId: psiId },
                attributes: ['dealClosed']
            });
            
            clicksCount = wppLogs.length > 0 ? wppLogs.length : clicksCount;
        }

        const hasClicks = clicksCount > 0;
        let metricsBlockPrompt = '';
        if (hasClicks) {
            metricsBlockPrompt = `
[DADOS HISTÓRICOS DE DESEMPENHO]
Você DEVE citar esses três indicadores no corpo do texto para lembrá-lo do valor que a plataforma já gerou:
1. Total de Aparições nos resultados de matches: ${matchesCount}
2. Total de Visitas na Página (Views): ${viewsCount}
3. Total de Cliques no WhatsApp: ${clicksCount}
`;
        } else {
            metricsBlockPrompt = `
[DADOS HISTÓRICOS DE DESEMPENHO - 0 CLIQUES]
Você DEVE citar APENAS os indicadores de visibilidade:
1. Total de Aparições nos resultados de matches: ${matchesCount}
2. Total de Visitas na Página (Views): ${viewsCount}
NUNCA escreva "0 cliques" ou "Cliques: 0". Valorize o histórico de buscas e visitas para gerar ancoragem de relevância.
`;
        }

        const hasValorSessaoPaid = psi.valor_sessao_numero && psi.valor_sessao_numero > 0;
        let instrucaoFinanceiraPaid = '';
        if (hasValorSessaoPaid) {
            const val = psi.valor_sessao_numero;
            if (val >= 99) {
                instrucaoFinanceiraPaid = `cite o valor da sessão dele (R$ ${val}) e compare com a mensalidade (R$ 99,00). Mostre que manter o perfil ativo custa menos do que realizar apenas 1 único atendimento no mês todo.`;
            } else {
                const s2 = val * 2;
                const s4 = val * 4;
                instrucaoFinanceiraPaid = `como a sessão dele é R$ ${val} (menor que R$ 99), NUNCA diga que custa menos que 1 sessão. Mostre que fechar com apenas 1 paciente no mês (que costuma realizar de 2 a 4 consultas, somando de R$ ${s2} a R$ ${s4}) já cobre todo o custo de manter o perfil ativo e ainda deixa lucro.`;
            }
        } else {
            instrucaoFinanceiraPaid = `lembre que a mensalidade tem taxa zero de comissão, sendo um valor fixo de R$ 99 mensais.`;
        }

        const prompt = `
Você é Anderson, representante da equipe de Customer Success da plataforma de saúde mental Yelo. 
Você vai redigir uma mensagem de WhatsApp para o psicólogo(a) ${psi.nome.split(' ')[0]}. 
Situação atual: Este profissional já era assinante do plano Essencial (R$ 99,00), mas a sua assinatura expirou/foi cancelada recentemente (Churn de Pagante). 
O objetivo da mensagem é entender o que houve e convencê-lo a reativar a assinatura.

Aja de forma humanizada, parceira, e SEMPRE em tom de equipe ("nós vimos", "acompanhamos", "acreditamos"). NÃO use NENHUMA gíria.

${metricsBlockPrompt}

[ANÁLISE FINANCEIRA]
- O psicólogo cobra: ${hasValorSessaoPaid ? `R$ ${psi.valor_sessao_numero} por sessão` : 'Valor a combinar'}
- A mensalidade da Yelo custa R$ 99,00 (sem taxa nem comissão).

[INSTRUÇÕES DA COPY (MENSAGEM)]
1. A mensagem deve ser enviada via WhatsApp. Use formatação nativa (*negrito*, _itálico_).
2. Cumprimente pelo nome. Comece dizendo que você notou que a assinatura dele na Yelo expirou e o perfil acabou saindo do ar, e pergunte se houve algum problema com a renovação do cartão ou se foi uma decisão de pausa.
3. Apresente os resultados históricos dele para gerar ancoragem de valor. Mostre que o perfil dele já tem relevância e que recomeçar depois pode ser mais lento.
4. Seja empático. Se ele teve cliques no passado, lembre-o de que o perfil dele atrai pacientes. Se o problema for conversão, ofereça ajuda: 'Se o volume de fechamentos não estava como você gostaria, nossa equipe pode revisar seu perfil junto com você para melhorarmos isso!'
5. É OBRIGATÓRIO EXPLICAR MATEMATICAMENTE A MENSALIDADE COM PRECISÃO: ${instrucaoFinanceiraPaid}
6. Finalize deixando a porta aberta. Pergunte como a nossa equipe pode ajudá-lo hoje a reativar o perfil, ou informe para acessar "Ajustes > Assinaturas e Planos" no app.
7. REGRAS EXTRAS E ASSINATURA: NUNCA coloque despedidas ou assinaturas no final do texto.
`;

        if (psiId === 99999 || !process.env.GEMINI_API_KEY) {
            console.warn("⚠️ MOCK: Utilizando texto gerado localmente para Paid Churn.");
            const metricsText = hasClicks
                ? `Ao todo, você já apareceu em *${matchesCount} buscas*, teve *${viewsCount} visitas* e recebeu *${clicksCount} cliques* no WhatsApp.`
                : `Ao todo, você já apareceu em *${matchesCount} buscas* e teve *${viewsCount} visitas* na sua página.`;

            let mathPaidText = '';
            if (hasValorSessaoPaid) {
                const val = psi.valor_sessao_numero;
                if (val >= 99) {
                    mathPaidText = `Como a sua sessão particular é de R$ ${val}, queríamos te lembrar que manter a sua assinatura na Yelo (R$ 99,00) acaba custando menos do que 1 único atendimento no mês todo.`;
                } else {
                    const s2 = val * 2;
                    mathPaidText = `Como a sua sessão particular é de R$ ${val}, queríamos te lembrar que fechar com apenas 1 paciente no mês (que costuma fazer ao menos 2 a 4 consultas, somando R$ ${s2}+) já cobre a assinatura da Yelo (R$ 99,00) com folga e se paga com facilidade.`;
                }
            } else {
                mathPaidText = `Como a sua assinatura na Yelo tem taxa zero de comissão, manter o seu perfil ativo tem o custo fixo de apenas R$ 99,00 mensais.`;
            }

            return res.json({
                whatsappCopy: `Olá, ${psi.nome.split(' ')[0]}! Tudo bem? Aqui é o Anderson, da equipe da Yelo. 🌿\n\nNotamos aqui no sistema que a sua assinatura expirou nos últimos dias e, por conta disso, seu perfil acabou sendo ocultado das buscas dos pacientes. Houve algum problema com a renovação do cartão ou você decidiu dar uma pausa?\n\nFomos dar uma olhada no seu histórico e vimos que seu perfil construiu uma relevância bem legal com a gente! ${metricsText}\n\n${mathPaidText}\n\nSe o motivo da pausa foi não estar conseguindo converter esses contatos, nos avise! Nossa equipe pode revisar o seu perfil com você.\n\nFaz sentido para você reativarmos o seu perfil hoje e não perder esse fluxo?`
            });
        }

        const { GoogleGenerativeAI } = require("@google/generative-ai");
        let text = '';
        if (process.env.GEMINI_API_KEY) {
            try {
                const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
                const model = genAI.getGenerativeModel({ 
                    model: "gemini-3.5-flash-lite",
                    systemInstruction: "Você é o gerente de CS e Growth da Yelo. Retorne APENAS o texto exato da mensagem de WhatsApp sem aspas extras, blocos markdown (```) ou comentários.",
                    generationConfig: {
                        temperature: 0.3,
                        maxOutputTokens: 350
                    }
                });

                const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout de IA (3.5s)')), 3500));
                const result = await Promise.race([model.generateContent(prompt), timeoutPromise]);
                const response = await result.response;
                text = formatForWhatsApp(response.text());
            } catch (aiErr) {
                console.warn('⚠️ [generateAiConversionFailure] Falha no Gemini:', aiErr.message);
            }
        }

        if (!text) {
            text = formatForWhatsApp(`Olá, ${psi.nome.split(' ')[0]}! Tudo bem? Aqui é o Anderson, da Yelo. 🌿\n\nEstava acompanhando as métricas do seu perfil na Yelo e é muito bom ver que a sua página está gerando interesse e atraindo cliques no WhatsApp! Notei, porém, que os últimos contatos acabaram ainda não avançando para o agendamento.\n\nQuando o paciente clica no WhatsApp, os primeiros minutos de acolhimento e a forma de conduzir a conversa até o valor da sessão fazem toda a diferença. Recomendo dar uma olhada na ferramenta *Clínica > Manual de Conversão* lá no seu painel — preparamos roteiros práticos justamente para evitar que o paciente deixe no vácuo.\n\nQualquer dúvida ou se quiser trocar uma ideia sobre a abordagem inicial, estou por aqui! 🌿`);
        }

        res.json({ whatsappCopy: text });
    } catch (e) {
        console.error('Erro generateAiPaidChurnMessage:', e);
        res.status(500).json({ error: 'Erro interno no servidor de IA.' });
    }
};

exports.generateAiExpiringTrialMessage = async (req, res) => {
    try {
        const { id } = req.params;
        const psiId = parseInt(id, 10);

        let psi, matchesCount, viewsCount, clicksCount, dealYes, dealGhosted, dealNo, dealTalking, dealNoFeedback, daysLeft;

        if (psiId === 99999) {
            // MOCK LOCAL (APENAS DADOS)
            psi = { nome: 'Dr. Local', valor_sessao_numero: 150 };
            matchesCount = 180;
            viewsCount = 10;
            clicksCount = 3;
            dealYes = 0;
            dealGhosted = 1;
            dealNo = 2;
            dealTalking = 0;
            dealNoFeedback = 2;
            daysLeft = 2;
        } else {
            // DADOS REAIS
            psi = await db.Psychologist.findByPk(psiId, {
                attributes: { exclude: ['senha'] }
            });

            if (!psi) return res.status(404).json({ error: 'Psicólogo não encontrado.' });
            
            if (psi.planExpiresAt) {
                daysLeft = Math.ceil((new Date(psi.planExpiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
            } else {
                daysLeft = 0;
            }

            // Coletar Métricas Padronizadas
            const metrics = await getStandardMetrics(psiId, psi);
            matchesCount = metrics.matchesCount;
            viewsCount = metrics.viewsCount;
            clicksCount = metrics.clicksCount;
            
            // Feedbacks
            const wppLogs = await db.WhatsAppClickLog.findAll({
                where: { psychologistId: psiId },
                attributes: ['dealClosed']
            });
            
            clicksCount = wppLogs.length > 0 ? wppLogs.length : clicksCount;
            dealYes = wppLogs.filter(l => l.dealClosed === 'yes' || l.dealClosed === 'started').length;
            dealGhosted = wppLogs.filter(l => l.dealClosed === 'ghosted').length;
            dealNo = wppLogs.filter(l => l.dealClosed === 'no').length;
            dealTalking = wppLogs.filter(l => l.dealClosed === 'talking').length;
            dealNoFeedback = wppLogs.filter(l => !l.dealClosed || l.dealClosed === 'not_started').length;
        }

        const nowTime = new Date();
        const expDate = psi.planExpiresAt ? new Date(psi.planExpiresAt) : new Date(Date.now() + 24 * 60 * 60 * 1000);
        const {
            isToday,
            expiryPhrase,
            promptTimingSituation,
            promptTimingInstruction
        } = getTrialExpiryTiming(expDate, nowTime);

        const hasValorSessao = psi.valor_sessao_numero && psi.valor_sessao_numero > 0;
        let instrucaoFinanceira = '';
        if (hasValorSessao) {
            const val = psi.valor_sessao_numero;
            if (val >= 99) {
                instrucaoFinanceira = `Compare amigavelmente o valor da sessão dele (R$ ${val}) com a mensalidade da Yelo (R$ 99,00). Mostre que realizar apenas 1 atendimento no mês inteiro já cobre os R$ 99 da plataforma e ainda deixa lucro líquido direto no consultório dele.`;
            } else {
                const sessoes2 = val * 2;
                const sessoes4 = val * 4;
                instrucaoFinanceira = `Como a sessão dele custa R$ ${val} (que é menor que os R$ 99 da assinatura), NUNCA afirme que "1 sessão já cobre a plataforma", pois matematicamente R$ ${val} não cobre R$ 99. Em vez disso, explique que fechar com apenas 1 paciente no mês (que costuma realizar acompanhamento contínuo de 2 a 4 sessões mensais, totalizando entre R$ ${sessoes2} e R$ ${sessoes4}) já cobre a assinatura de R$ 99 com folga e se transforma em lucro líquido para o consultório dele.`;
            }
        } else {
            instrucaoFinanceira = `Lembre-o amigavelmente de que a assinatura da Yelo tem um valor fixo de R$ 99 mensais e que nós NÃO cobramos nenhuma taxa ou comissão sobre os atendimentos dele. Como ele atende com valor a combinar diretamente com o paciente no WhatsApp, ele tem total autonomia na sua precificação e 100% de tudo o que acordar nos atendimentos fica no consultório dele. NUNCA presuma que "1 sessão cobre a plataforma" ou "já cobre com folga", pois o valor é a combinar. Enfatize a autonomia de precificação e o fato de ser 0% de comissão.`;
        }

        const hasClicks = clicksCount > 0;
        const hasConversions = dealYes > 0;

        let performanceSection = '';
        let resultAnalysisGuideline = '';

        if (hasClicks) {
            performanceSection = `
[DADOS OBRIGATÓRIOS DO DESEMPENHO NO TRIAL]
1. Aparições nos resultados de matches: ${matchesCount}
2. Visitas na Página (Views): ${viewsCount}
3. Contatos recebidos no WhatsApp: ${clicksCount}
`;
            if (hasConversions) {
                resultAnalysisGuideline = `- O profissional já conseguiu agendar/fechar com ${dealYes} paciente(s)! Parabenize-o calorosamente em tom de equipe e mostre que isso já comprova o retorno da plataforma.`;
            } else if (dealNoFeedback > 0) {
                resultAnalysisGuideline = `- Ele recebeu ${clicksCount} contato(s) no WhatsApp, e ${dealNoFeedback} ainda estão pendentes/sem feedback. NUNCA diga "0 conversões" ou "você não fechou nada". Dê um forte incentivo para que ele chame esses contatos de volta! Reforce que fechar com *apenas um* desses contatos já garante o pagamento da plataforma e o deixa com lucro. EM SEGUIDA, adicione a instrução: "Caso já tenha conversado com eles, atualize a situação na opção *Evolução > Histórico de Contatos* para que o nosso algoritmo te entregue sempre os melhores pacientes."`;
            } else {
                resultAnalysisGuideline = `- Ele recebeu ${clicksCount} contato(s) no WhatsApp, mas ainda não houve fechamentos. NUNCA diga "0 conversões" ou "nenhum fechamento" (isso é desanimador). Use um tom de parceria construtiva e de equipe: mostre que o fluxo já começou a tracionar e que essas primeiras conversas são essenciais para calibrar a abordagem, e que manter a página ativa garante a continuidade desses contatos.`;
            }
        } else {
            // 0 CLIQUES NO WHATSAPP
            performanceSection = `
[DADOS DO DESEMPENHO NO TRIAL - ATENÇÃO: 0 CLIQUES]
1. Aparições nos resultados de matches: ${matchesCount}
2. Visitas na Página (Views): ${viewsCount}

REGRA CRÍTICA PARA 0 CLIQUES:
O psicólogo teve ${matchesCount} aparições e ${viewsCount} visitas, mas ainda 0 cliques no WhatsApp.
NUNCA, em hipótese alguma, escreva "Cliques no WhatsApp: 0", "0 cliques" ou "0 pacientes te chamaram" - isso é extremamente desanimador e destrói a conversão para assinatura!
Em vez disso:
- Apresente no texto APENAS os indicadores positivos de visibilidade: as aparições nas buscas (${matchesCount}) e as visitas na página (${viewsCount}).
- Explique de forma consultiva e positiva que nesses primeiros 7 dias o perfil dele já foi bastante encontrado e visitado, e que o algoritmo de distribuição da plataforma estava aprendendo o perfil dele. O próximo passo natural é a conversão dessas visitas em conversas no WhatsApp.
- Diga que com pequenos ajustes na apresentação/foto e dando continuidade com a assinatura, os primeiros contatos no WhatsApp começam a chegar.
`;
            resultAnalysisGuideline = `- Como ele não teve cliques ainda, foque exclusivamente em valorizar as buscas e visitas que ele já conquistou, sem falar em falta de fechamento ou conversões.`;
        }

        const prompt = `
Você é Anderson, representante da equipe de Customer Success e Growth da Yelo. 
Você vai redigir uma mensagem de WhatsApp para o psicólogo(a) ${psi.nome.split(' ')[0]}.
Situação atual: O período de testes gratuito (Trial) de 7 dias deste profissional ${promptTimingSituation}.

Aja de forma humanizada, empática, consultiva e SEMPRE com tom e voz de EQUIPE ("nós vimos", "analisamos", "acreditamos", "percebemos", "nossa equipe"). NÃO seja agressivamente vendedor e não use gírias.
NÃO se apresente ("Aqui é o Anderson..." ou similar) pois o psicólogo já conversa com você e já sabe quem você é.

${performanceSection}

[FEEDBACKS E RESULTADOS (SE HOUVER CLIQUES)]
- Fechou negócio (Agendou): ${dealYes}
- Em negociação: ${dealTalking}
- Paciente "fantasma" (sumiu): ${dealGhosted}
- Não fechou (achou caro ou desistiu): ${dealNo}
- Contatos pendentes (Ainda sem feedback): ${dealNoFeedback}

[INSTRUÇÕES DA COPY (MENSAGEM)]
1. A mensagem deve ser enviada via WhatsApp. Use formatação nativa (*negrito*, _itálico_) e quebras de linha (\\n\\n).
2. Vá direto ao ponto (cumprimente com um 'Olá [Nome], tudo bem?' ou 'Olá [Nome], como vai?' e avance em tom de equipe informando sobre o encerramento do teste):
   ${promptTimingInstruction}
   NUNCA use "restam X dias" ou "último dia (restam X dias)". Seja direto usando a referência temporal indicada.
3. É OBRIGATÓRIO APRESENTAR AS MÉTRICAS EM TÓPICOS NATIVOS DO WHATSAPP com os números em negrito para evidenciar os números, exatamente neste formato:
Seu perfil obteve:

* *${matchesCount} aparições* nos resultados de matches
* *${viewsCount} visitas* na página
* *${clicksCount === 1 ? '1 paciente te chamou no WhatsApp' : `${clicksCount} pacientes te chamaram no WhatsApp`}*

(Inicie cada linha com '* *' para que no WhatsApp apareça como tópicos e com os números em destaque em negrito. Se teve 0 cliques, apresente apenas as aparições e visitas, nunca mencione 0 cliques).
4. Analise os resultados de forma consultiva e parceira, sempre em tom de equipe:
   ${resultAnalysisGuideline}
5. É OBRIGATÓRIO EXPLICAR MATEMATICAMENTE A MENSALIDADE COM RIGOR (A MATEMÁTICA DEVE SER PERFEITA E PRECISA): 
   ${instrucaoFinanceira}
6. Finalize perguntando de forma aberta se faz sentido para mantermos a página ativa para não perder o histórico e os pacientes que já estão chegando. Instrua-o a reativar acessando a conta na Yelo, indo em "Ajustes" e depois em "Assinaturas e Planos".
7. REGRAS EXTRAS E ASSINATURA: NUNCA coloque despedidas ou assinaturas no final do texto. Finalize diretamente após a pergunta de assinatura.
`;

        let whatsappCopy = '';
        if (psiId !== 99999 && process.env.GEMINI_API_KEY) {
            try {
                const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
                const model = genAI.getGenerativeModel({ 
                    model: "gemini-3.5-flash-lite", 
                    systemInstruction: "Você é o gerente de CS e Growth da Yelo. Retorne APENAS o texto exato da mensagem de WhatsApp sem aspas extras, blocos markdown (```) ou comentários.",
                    generationConfig: {
                        temperature: 0.3,
                        maxOutputTokens: 350
                    }
                });
                
                const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout de IA (3.5s)')), 3500));
                const result = await Promise.race([model.generateContent(prompt), timeoutPromise]);
                const responseText = result.response.text();
                if (responseText && responseText.trim().length > 10) {
                    whatsappCopy = formatForWhatsApp(responseText);
                }
            } catch (aiErr) {
                console.warn('⚠️ [AI Trial Expirando] Falha no Gemini (ativando fallback consultivo):', aiErr.message);
            }
        }

        // Se a IA não gerou, deu erro ou é mock, usa o gerador consultivo determinístico de alta conversão
        if (!whatsappCopy) {
            let metricsText = "";
            let feedbackText = "";
            let mathText = "";

            if (hasClicks) {
                const contatoStr = clicksCount === 1 ? '1 paciente te chamou no WhatsApp' : `${clicksCount} pacientes te chamaram no WhatsApp`;
                metricsText = `Seu perfil obteve nestes 7 dias:\n\n* *${matchesCount} aparições* nos resultados de busca\n* *${viewsCount} visitas* diretas na sua página\n* *${contatoStr}*`;

                if (dealYes > 0) {
                    feedbackText = `Notamos que você conseguiu fechar com ${dealYes} paciente(s)! 🎉 Isso comprova na prática que a sua página já está gerando pacientes reais.`;
                } else if (dealNoFeedback > 0) {
                    feedbackText = `Vimos que você recebeu ${clicksCount} contato(s) e alguns ainda estão em conversa. Como o nosso algoritmo leva alguns dias para calibrar o perfil e as primeiras pessoas já começaram a chegar até você, acreditamos que manter o seu consultório virtual ativo é fundamental para não interromper esse fluxo que começou a tracionar.`;
                } else {
                    feedbackText = `Como o nosso algoritmo leva alguns dias para calibrar o perfil e as primeiras conversas já começaram a chegar, acreditamos que manter o seu consultório virtual ativo é essencial para dar continuidade a esse ritmo.`;
                }
            } else {
                // 0 CLIQUES
                metricsText = `Seu perfil obteve nestes 7 dias:\n\n* *${matchesCount} aparições* nos resultados de busca\n* *${viewsCount} visitas* diretas na sua página`;
                feedbackText = `Como o nosso algoritmo de distribuição leva alguns dias para calibrar o seu público ideal e o seu perfil já começou a ganhar visibilidade e visitas, o próximo passo natural é a chegada dos primeiros contatos no WhatsApp. Acreditamos que manter a sua página ativa é fundamental para não perder essa tração inicial.`;
            }

            if (hasValorSessao) {
                const val = psi.valor_sessao_numero;
                if (val >= 99) {
                    mathText = `Pensando no lado financeiro: a assinatura da Yelo é de apenas R$ 99 mensais. Como a sua sessão é R$ ${val}, realizar apenas 1 atendimento no mês inteiro já cobre a plataforma com folga e ainda te deixa com lucro direto.`;
                } else {
                    const duasSessoes = val * 2;
                    const quatroSessoes = val * 4;
                    mathText = `Pensando no lado financeiro: a assinatura da Yelo é de apenas R$ 99 mensais e nós não cobramos nenhuma taxa ou comissão sobre os seus atendimentos. Como a sua sessão é R$ ${val}, fechar com apenas 1 paciente no mês (que costuma realizar acompanhamento de 2 a 4 consultas, somando entre R$ ${duasSessoes} e R$ ${quatroSessoes}) já cobre a mensalidade de R$ 99 com muita folga e se transforma em lucro líquido para você.`;
                }
            } else {
                mathText = `Pensando no lado financeiro: a assinatura da Yelo tem um valor fixo de R$ 99 mensais e nós *não cobramos nenhuma taxa ou comissão* sobre as suas consultas. Como você atende com valor a combinar diretamente com o paciente no WhatsApp, você tem total autonomia na sua precificação e 100% de tudo o que acordar nos atendimentos fica no seu consultório.`;
            }

            whatsappCopy = formatForWhatsApp(
                `Olá, ${psi.nome.split(' ')[0]}! Como vai?\n\nNotamos que o seu período de teste gratuito na Yelo ${expiryPhrase}, e passamos para compartilhar um panorama do seu perfil nesses primeiros 7 dias.\n\n${metricsText}\n\n${feedbackText}\n\n${mathText}\n\nFaz sentido para você mantermos a sua página ativa para continuar recebendo os pacientes que chegam pela plataforma?\n\nPara renovar, basta acessar o seu painel em *Ajustes > Assinaturas e Planos*. Estamos à disposição caso precise de qualquer apoio com o acesso! 🌿`
            );
        }

        return res.status(200).json({ whatsappCopy });
    } catch (e) {
        console.error('Erro generateAiExpiringTrialMessage:', e);
        res.status(500).json({ error: 'Erro interno ao processar mensagem.' });
    }
};
