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

function resolveBottleneckType({ matches = 0, views = 0, clicks = 0 } = {}) {
    if (clicks === 0) {
        if (views >= 10) return 'page_conversion_bottleneck';
        if (matches >= 20 && views < 10) return 'match_to_profile_bottleneck';
        if ((matches + views) <= 5) return 'low_visibility';
    }
    if (views >= 10 && clicks === 0) return 'page_conversion_bottleneck';
    if (matches >= 20 && views < 10 && clicks === 0) return 'match_to_profile_bottleneck';
    return 'low_visibility';
}

function isPayingSubscriber(psi, now = new Date()) {
    if (!psi || psi.status !== 'active' || psi.deletedAt) return false;
    if (psi.plano === 'Comunidade') return false;
    if (psi.is_exempt === true) return false;
    const expiresAt = psi.planExpiresAt ? new Date(psi.planExpiresAt) : null;
    if (!expiresAt || Number.isNaN(expiresAt.getTime()) || expiresAt <= now) return false;
    return Boolean(psi.subscriptionId) || Number(psi.subscription_payments_count || 0) > 0;
}

function getLiveGoogleReviewsStats(psi) {
    let gData = psi?.google_reviews_data;
    if (typeof gData === 'string') {
        try { gData = JSON.parse(gData); } catch (_) { gData = null; }
    }
    const hasLiveGoogle = Boolean(gData && gData.success && !gData.is_simulated && gData.is_live === true);
    if (!hasLiveGoogle) {
        return { count: 0, rating: 0, hasLiveGoogle: false };
    }
    const count = Number(gData.user_ratings_total || (Array.isArray(gData.reviews) ? gData.reviews.length : 0) || 0);
    const rating = Number(gData.rating || 0);
    return {
        count: Number.isFinite(count) ? count : 0,
        rating: Number.isFinite(rating) ? rating : 0,
        hasLiveGoogle: true
    };
}

function hasAnySocialLink(psi) {
    return ['instagram_url', 'linkedin_url', 'tiktok_url', 'facebook_url', 'x_url']
        .some((field) => psi?.[field] && String(psi[field]).trim() !== '');
}

function detectBioFilterMismatches(plainBio, psi) {
    if (!plainBio || plainBio.length < 10) return [];
    const lowerBio = plainBio.toLowerCase();
    const publico = toStringArray(psi?.publico_alvo).map(v => v.toLowerCase());
    const modalidades = toStringArray(psi?.modalidade).map(v => v.toLowerCase());
    const mismatches = [];

    const rules = [
        {
            regex: /\badolescent(e|es)\b/i,
            targetMatch: (v) => v.includes('adolescent') || v.includes('jovem') || v.includes('juven'),
            label: 'Adolescentes'
        },
        {
            regex: /\b(casal|casais)\b/i,
            targetMatch: (v) => v.includes('casal') || v.includes('casais'),
            label: 'Casais'
        },
        {
            regex: /\b(criança|crianças|infantil|ludoterapia)\b/i,
            targetMatch: (v) => v.includes('crian') || v.includes('infant'),
            label: 'Crianças'
        },
        {
            regex: /\b(idoso|idosos|terceira idade)\b/i,
            targetMatch: (v) => v.includes('idos') || v.includes('terceira'),
            label: 'Idosos'
        }
    ];

    const missingAudiences = rules
        .filter(rule => rule.regex.test(lowerBio) && !publico.some(rule.targetMatch))
        .map(rule => rule.label);

    if (missingAudiences.length > 0) {
        mismatches.push({
            priority: 95,
            issue: `Bio cita atendimento para ${missingAudiences.join('/')} mas Público-Alvo no Match não inclui`,
            action: `Marcar ${missingAudiences.join(', ')} no campo Público-Alvo em Ajustes > Meu Perfil para aparecer nessas buscas do Match`
        });
    }

    if (/\batendimento presencial\b|\bconsultório físico\b|\batendo presencialmente\b/i.test(lowerBio) && !modalidades.some(m => m.includes('presencial'))) {
        mismatches.push({
            priority: 85,
            issue: 'Bio cita atendimento presencial mas Modalidade só está Online',
            action: 'Marcar Presencial em Modalidade de Atendimento (com cidade/estado) em Ajustes > Meu Perfil se ainda atende presencialmente'
        });
    }

    return mismatches;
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
    matches = 0,
    views = 0,
    clicks = 0,
    reviewsCount = 0,
    yeloReviewsCount = null,
    yeloAvgRating = 0,
    googleReviewsCount = null,
    googleRating = null,
    blogCount = 0,
    forumCount = 0,
    answersCount = 0,
    futureSlotsCount = 0,
    bottleneckType = null
} = {}) {
    const resolvedType = bottleneckType || resolveBottleneckType({ matches, views, clicks });
    const bottleneckLabel = resolvedType === 'page_conversion_bottleneck'
        ? 'Visitas sem clique no WhatsApp'
        : resolvedType === 'match_to_profile_bottleneck'
            ? 'Match sem clique para o perfil'
            : 'Baixo alcance';
    const isConversion = resolvedType === 'page_conversion_bottleneck';
    const isMatchToProfile = resolvedType === 'match_to_profile_bottleneck';

    const plainBio = stripHtmlText(psi?.bio);
    const hasPhoto = Boolean(psi?.fotoUrl && String(psi.fotoUrl).trim() !== '' && !String(psi.fotoUrl).includes('placehold.co'));
    const price = resolveEffectivePrice(psi);
    const temas = toStringArray(psi?.temas_atuacao);
    const temasLower = temas.map(t => t.toLowerCase());
    const hasHighDemandTheme = temasLower.some(t => t.includes('ansiedade') || t.includes('depress'));
    const publicoAlvo = toStringArray(psi?.publico_alvo);
    const abordagens = toStringArray(psi?.abordagens_tecnicas);
    const praticasInclusivas = toStringArray(psi?.praticas_inclusivas);
    const modalidades = toStringArray(psi?.modalidade);
    const periodos = toStringArray(psi?.disponibilidade_periodo);
    const hasNightShift = periodos.some(p => /noite/i.test(p));
    const hasGender = Boolean(psi?.genero_identidade && String(psi.genero_identidade).trim() !== '');
    const bioStartsWithCvOrGreeting = /^(olá[,!\s]|oi[,!\s]|seja\s+(muito\s+)?bem[- ]vind|meu nome é|sou\s+(um[a]?\s+)?psicólog|sou\s+psicanalista|sou\s+graduad|psicólog[ao]\s*(clínic[ao])?\s*(crp|formad|graduad)|psicanalista\s*(clínic[ao])?\s*(graduad|formad)|formad[ao]\s+em)/i.test(plainBio);

    const hasVideo = Boolean(psi?.video_url && String(psi.video_url).trim() !== '');
    const hasVideoTitle = Boolean(psi?.video_title && String(psi.video_title).trim() !== '');
    const hasFreeSession = psi?.free_session_active === true;
    const freeSessionTime = psi?.free_session_time ? String(psi.free_session_time).trim() : '';
    const hasVisibleFreeSession = Boolean(hasFreeSession && freeSessionTime);
    const hasIncompleteFreeSession = Boolean(hasFreeSession && !freeSessionTime);
    const allowsPublicAgenda = psi?.show_public_availability !== false;
    const hasSocial = hasAnySocialLink(psi);
    const hasFormationDesc = Boolean(psi?.formacao_desc && stripHtmlText(psi.formacao_desc).length >= 15);
    const expYear = parseInt(psi?.ano_inicio_experiencia, 10);
    const currentYear = new Date().getFullYear();
    const yearsExp = Number.isFinite(expYear) && expYear > 1950 ? Math.max(0, currentYear - expYear) : null;

    const liveGoogle = getLiveGoogleReviewsStats(psi);
    const resolvedYeloCount = yeloReviewsCount !== null ? Number(yeloReviewsCount || 0) : Number(reviewsCount || 0);
    const resolvedGoogleCount = googleReviewsCount !== null ? Number(googleReviewsCount || 0) : liveGoogle.count;
    const resolvedGoogleRating = googleRating !== null ? Number(googleRating || 0) : liveGoogle.rating;
    const totalReviewsCount = resolvedYeloCount + resolvedGoogleCount;
    const totalAuthorityCount = (blogCount || 0) + (forumCount || 0) + (answersCount || 0);

    const strengths = [];
    if (hasPhoto) strengths.push('Foto de perfil publicada');
    if (hasVideo) {
        strengths.push(hasVideoTitle
            ? `Vídeo de apresentação publicado ("${psi.video_title}")`
            : 'Vídeo de apresentação (Reels) publicado na página');
    }
    if (hasVisibleFreeSession) {
        strengths.push(`1ª conversa gratuita ativa (${freeSessionTime})`);
    }
    if (totalReviewsCount > 0) {
        const parts = [];
        if (resolvedYeloCount > 0) parts.push(`${resolvedYeloCount} na Yelo${yeloAvgRating ? ` (nota ${Number(yeloAvgRating).toFixed(1)})` : ''}`);
        if (resolvedGoogleCount > 0) parts.push(`${resolvedGoogleCount} no Google${resolvedGoogleRating ? ` (nota ${Number(resolvedGoogleRating).toFixed(1)})` : ''}`);
        strengths.push(`Avaliações visíveis (${parts.join(' + ')})`);
    }
    if (allowsPublicAgenda && futureSlotsCount > 0) {
        strengths.push(`Agenda pública ativa com ${futureSlotsCount} horário(s) próximo(s) visível(is)`);
    }
    if (price > 0 && price <= 95) {
        strengths.push(`Valor da sessão competitivo (R$ ${Math.round(price)}), alinhado à maior faixa de busca da plataforma`);
    }
    if (temas.length >= 3) strengths.push(`${temas.length} temas de atuação configurados`);
    if (abordagens.length > 0) strengths.push(`Abordagem definida (${abordagens.slice(0, 2).join(', ')})`);
    if (praticasInclusivas.length > 0) strengths.push(`Práticas inclusivas sinalizadas (${praticasInclusivas.slice(0, 2).join(', ')})`);
    if (totalAuthorityCount > 0) {
        strengths.push(`Presença editorial/comunidade (${blogCount} artigo(s), ${forumCount + answersCount} resposta(s))`);
    }
    if (views >= 10) {
        strengths.push(`Perfil já desperta curiosidade (${views} visitas na página pública nos últimos 14 dias)`);
    }

    const findings = [];
    const addFinding = (priority, issue, action) => {
        findings.push({ priority, issue, action });
    };

    // 1. Foto profissional
    if (!hasPhoto) {
        addFinding(100, 'Sem foto de perfil (bloqueia destaque no Match e confiança)', 'Subir uma foto profissional bem iluminada e acolhedora em Ajustes > Meu Perfil');
    }

    // 2. Contradições entre texto da Bio e filtros do Match
    detectBioFilterMismatches(plainBio, psi).forEach(m => {
        addFinding(isMatchToProfile || !isConversion ? m.priority + 3 : m.priority - 5, m.issue, m.action);
    });

    // 3. Vídeo de Apresentação (Reels na página pública)
    if (!hasVideo) {
        addFinding(
            isConversion ? 92 : 55,
            'Sem vídeo de apresentação (Reels) na página pública',
            'Gravar um vídeo curto de 30s a 60s olhando para a câmera em Ajustes > Meu Perfil > Vídeo de Apresentação contando quem você ajuda e como é a primeira conversa'
        );
    } else if (!hasVideoTitle) {
        addFinding(
            isConversion ? 74 : 40,
            'Vídeo de apresentação sem título atrativo no card',
            'Preencher o campo Título do Vídeo em Ajustes > Meu Perfil (ex: "Como funciona a 1ª conversa" ou o principal alívio do seu atendimento)'
        );
    }

    // 4. Avaliações (Yelo + Google Meu Negócio)
    if (totalReviewsCount === 0) {
        addFinding(
            isConversion ? 90 : 62,
            'Nenhuma avaliação visível na página pública (Yelo nem Google)',
            'Convidar 2 ou 3 pacientes em Evolução > Solicitar Avaliações ou sincronizar sua ficha do Google Meu Negócio em Ajustes > Meu Perfil > Google Meu Negócio'
        );
    }

    // 5. Agenda Pública / Próximo Horário (Gatilho de urgência e clique direto)
    if (!allowsPublicAgenda) {
        addFinding(
            isConversion ? 78 : 42,
            'Agenda pública desativada na página (perde o gatilho de Próximo Horário)',
            'Ativar a exibição de horários públicos em Ajustes > Meu Perfil e liberar turnos na sua Agenda para mostrar horários disponíveis direto no card'
        );
    } else if (futureSlotsCount === 0) {
        addFinding(
            isConversion ? 80 : 45,
            'Sem horários livres futuros na Agenda Pública (oculta a pílula "Próximo horário")',
            'Cadastrar seus horários livres em Clínica > Agenda para ativar o aviso de "Próximo horário livre" e permitir pré-reserva no WhatsApp'
        );
    }

    // 6. Primeira Sessão / Conversa Breve Gratuita
    if (hasIncompleteFreeSession) {
        addFinding(
            isConversion ? 86 : 56,
            '1ª conversa gratuita ativada sem duração definida (o selo fica oculto na página pública)',
            'Definir a duração da 1ª conversa gratuita (ex: 15 ou 30 minutos) em Ajustes > Meu Perfil > Atendimento e Valores para ativar o selo de destaque na sua página pública'
        );
    } else if (!hasFreeSession && (isConversion || isMatchToProfile) && (price > 90 || totalReviewsCount === 0)) {
        addFinding(
            isConversion ? 72 : 48,
            'Sem atendimento breve inicial gratuito ativo para reduzir atrito do 1º contato',
            'Avaliar ativar um acolhimento inicial gratuito de 15 a 30 min em Ajustes > Meu Perfil > Atendimento e Valores para destravar pacientes em dúvida'
        );
    } else if (hasVisibleFreeSession && isConversion && !/(gratuit|grátis|triagem|sem custo|breve conversa)/i.test(plainBio.slice(0, 220))) {
        addFinding(
            68,
            'Abertura da bio não destaca a 1ª conversa gratuita que já está ativa',
            `Citar logo nas primeiras linhas da Bio que você oferece uma 1ª conversa gratuita de ${freeSessionTime} para o paciente perder o receio de chamar`
        );
    }

    // 7. Preço vs Demanda Real da Plataforma & Experiência
    if (price <= 0) {
        addFinding(88, 'Valor da sessão como "A combinar" (exclui buscas com filtro de preço)', 'Definir um valor numérico de sessão em Ajustes > Meu Perfil > Atendimento e Valores para aparecer nas buscas por orçamento');
    } else if (price >= 160) {
        addFinding(
            isMatchToProfile ? 94 : (isConversion ? 76 : 86),
            `Valor da sessão elevado (R$ ${Math.round(price)}) restringe orçamento e aumenta exigência`,
            'Avaliar tornar o valor mais competitivo no início ou reforçar especialização, vídeo e avaliações logo no topo da página'
        );
    } else if (price > 90 && (totalReviewsCount === 0 || (yearsExp !== null && yearsExp <= 1))) {
        const expDetail = yearsExp !== null && yearsExp <= 1 ? 'pouco tempo de formado(a)' : 'sem avaliações visíveis ainda';
        addFinding(
            isConversion ? 84 : (isMatchToProfile ? 88 : 66),
            `Valor de R$ ${Math.round(price)} acima da maior faixa buscada (até R$ 90) com perfil ${expDetail}`,
            'Como ~84% das buscas atuais filtram até R$ 90, sem avaliações visíveis o paciente costuma clicar em opções mais baratas: considere testar faixa até R$ 90/100 ou reforçar vídeo, agenda aberta e avaliações'
        );
    }

    // 8. Abertura e profundidade da Bio
    if (plainBio.length < 10) {
        addFinding(96, 'Bio não preenchida (derruba pontuação no Match e conversão)', 'Escrever uma bio em Ajustes > Meu Perfil conectando com as dores que você acolhe e como funcionam as sessões');
    } else {
        if (bioStartsWithCvOrGreeting) {
            addFinding(
                isConversion ? 93 : 60,
                'Abertura da bio foca em apresentação/currículo em vez da dor do paciente',
                'Reescrever as 2 primeiras linhas da Bio falando direto do alívio e dos desafios que você ajuda a superar (deixe formação e título para o final)'
            );
        }
        if (plainBio.length < 350) {
            addFinding(
                isConversion ? 75 : 58,
                `Bio curta (${plainBio.length} caracteres) traz pouca clareza sobre o processo`,
                'Expandir a Bio em Ajustes > Meu Perfil explicando para quem é o atendimento e o que o paciente pode esperar do primeiro encontro'
            );
        }
    }

    // 9. Filtros de Match & Modalidade
    if (temas.length < 3) {
        addFinding(isConversion ? 45 : 85, `Poucos temas de atuação selecionados (${temas.length}/4)`, 'Selecionar até 4 temas no dropdown de Temas de Atuação em Ajustes > Meu Perfil para ampliar combinações no Match');
    } else if (!hasHighDemandTheme && !isConversion) {
        addFinding(64, 'Temas sem demandas de maior volume (Ansiedade/Depressão)', 'Se fizer parte da sua prática clínica, incluir Ansiedade ou Depressão nas seleções do dropdown de Temas de Atuação');
    }
    if (publicoAlvo.length === 0) {
        addFinding(isConversion ? 40 : 82, 'Público-Alvo não preenchido no perfil', 'Selecionar quem você atende no dropdown Público-Alvo em Ajustes > Meu Perfil');
    }
    if (abordagens.length === 0) {
        addFinding(50, 'Abordagem técnica não selecionada', 'Selecionar sua abordagem no dropdown Abordagens Técnicas em Ajustes > Meu Perfil');
    }
    if (periodos.length === 1) {
        addFinding(isConversion ? 35 : 70, `Disponibilidade restrita a apenas 1 turno (${periodos[0]})`, 'Ampliar turnos em Ajustes > Meu Perfil se houver disponibilidade real');
    } else if (periodos.length > 0 && !hasNightShift && !isConversion) {
        addFinding(52, 'Sem turno da Noite marcado nos filtros', 'Considerar habilitar o turno da Noite em Ajustes > Meu Perfil caso atenda após as 18h');
    }
    if (modalidades.some(m => /presencial/i.test(m)) && (!psi?.cidade || !psi?.estado)) {
        addFinding(82, 'Atendimento presencial ativo sem cidade/estado preenchidos', 'Completar cidade e estado em Ajustes > Meu Perfil para aparecer em buscas presenciais');
    }

    // 10. Credibilidade complementar da página pública
    if (!hasFormationDesc) {
        addFinding(isConversion ? 58 : 30, 'Formação acadêmica sem descrição detalhada na página pública', 'Detalhar graduação, especializações ou cursos em Ajustes > Meu Perfil > Formação Acadêmica');
    }
    if (yearsExp === null) {
        addFinding(42, 'Ano de início de experiência não preenchido', 'Preencher o ano de início na clínica em Ajustes > Meu Perfil para exibir o selo de experiência no topo');
    }
    if (!hasGender) {
        addFinding(38, 'Campo Gênero/Identidade não preenchido no perfil', 'Preencher Gênero/Identidade em Ajustes > Meu Perfil (usado no filtro e no pronome do botão de contato)');
    }
    if (praticasInclusivas.length === 0) {
        addFinding(32, 'Práticas afirmativas/inclusivas não informadas', 'Se aplicável à sua clínica, marcar práticas inclusivas em Ajustes > Meu Perfil para destacar acolhimento na página');
    }
    if (!hasSocial) {
        addFinding(isConversion ? 48 : 25, 'Nenhuma rede social vinculada ao rodapé do perfil', 'Adicionar Instagram ou LinkedIn profissional em Ajustes > Meu Perfil para reforçar credibilidade de quem pesquisa seu nome');
    }
    if (totalAuthorityCount === 0) {
        addFinding(isConversion ? 63 : 36, 'Sem artigos no Blog nem respostas no Pergunte ao Psi / Fórum', 'Responder 1 dúvida no Pergunte ao Psi ou publicar 1 artigo curto no Blog para gerar autoridade visível no perfil público');
    }

    findings.sort((a, b) => b.priority - a.priority);

    if (findings.length === 0) {
        addFinding(
            50,
            isConversion
                ? `Perfil teve ${views} visitas sem clique no WhatsApp (atrito sutil na decisão)`
                : 'Combinação restrita aos filtros mais buscados pelos pacientes recentes',
            isConversion
                ? 'Revisar foto principal, título do vídeo, horários na agenda pública e as 2 primeiras linhas da Bio'
                : 'Revisar faixa de valor, turnos e abertura da Bio em Ajustes > Meu Perfil'
        );
    }

    const causes = findings.map(f => f.issue);
    const possibleCause = causes.slice(0, 3).join('; ');
    const suggestedActions = findings.map(f => f.action).slice(0, 4);
    const diagnosisSummary = `${bottleneckLabel} (${matches} match(es), ${views} visita(s), ${clicks} clique(s) em 14d). Possível motivo: ${possibleCause}.`;

    return {
        bottleneckType: resolvedType,
        bottleneckLabel,
        possibleCause,
        causes,
        suggestedActions,
        strengths,
        findings,
        diagnosisSummary
    };
}

exports.getLowPerformanceData = async () => {
    const Op = db.Sequelize.Op;
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    // Restrito estritamente a assinantes pagantes ativos há mais de 7 dias
    // (usuários em Trial gratuito já recebem a primeira sugestão em outro fluxo)
    const activePsis = await db.Psychologist.findAll({
        where: {
            status: 'active',
            deletedAt: null,
            plano: { [Op.or]: [{ [Op.ne]: 'Comunidade' }, { [Op.is]: null }] },
            is_exempt: { [Op.or]: [null, false] },
            planExpiresAt: { [Op.gt]: now },
            createdAt: { [Op.lt]: sevenDaysAgo },
            [Op.or]: [
                { subscriptionId: { [Op.ne]: null } },
                { subscription_payments_count: { [Op.gt]: 0 } }
            ]
        },
        attributes: [
            'id', 'nome', 'telefone', 'fotoUrl', 'bio', 'slug', 'status', 'is_exempt', 'xp',
            'valor_sessao_numero', 'valor_mensal_numero', 'tipo_cobranca',
            'temas_atuacao', 'abordagens_tecnicas', 'publico_alvo', 'praticas_inclusivas',
            'modalidade', 'disponibilidade_periodo', 'genero_identidade', 'cidade', 'estado',
            'video_url', 'video_title', 'free_session_active', 'free_session_time',
            'google_reviews_data', 'google_business_url', 'show_public_availability',
            'ano_inicio_experiencia', 'formacao_nivel', 'formacao_desc',
            'instagram_url', 'linkedin_url', 'tiktok_url', 'facebook_url', 'x_url',
            'planExpiresAt', 'subscriptionId', 'subscription_payments_count', 'plano',
            'createdAt', 'firstPaidAt', 'profileActivatedAt', 'aiOptimizationHistory',
            'msg_low_performance_paid_sent_at'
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
        const psiMatches = matchMap[psi.id] || 0;
        const psiClicks = clickMap[psi.id] || 0;
        const psiViews = viewMap[psi.id] || 0;

        benchmarkMatchesSum += psiMatches;
        benchmarkClicksSum += psiClicks;
        benchmarkCount += 1;

        return {
            ...psi.toJSON(),
            performanceSegment: 'paid',
            matches_14d: psiMatches,
            clicks_14d: psiClicks,
            views_14d: psiViews,
            ctr: psiMatches > 0 ? (psiClicks / psiMatches) : 0
        };
    });

    const avgMatches = benchmarkCount > 0 ? (benchmarkMatchesSum / benchmarkCount) : 0;
    const avgCtr = benchmarkMatchesSum > 0 ? (benchmarkClicksSum / benchmarkMatchesSum) : 0;

    // Apenas assinantes pagantes com 0 cliques em 14d e gargalo relevante
    const candidates = [];
    for (const psi of statsArray) {
        const history = Array.isArray(psi.aiOptimizationHistory) ? psi.aiOptimizationHistory : [];
        if (psi.msg_low_performance_paid_sent_at) continue;
        const sentPaidInHistory = history.some(entry =>
            entry && (entry.action === 'low_performance_paid' || entry.action === 'low_performance' || entry.action === 'whatsapp_ai_diagnosis')
        );
        if (sentPaidInHistory) continue;
        if (psi.clicks_14d > 0) continue;

        const isPageBottleneck = psi.views_14d >= 10;
        const isMatchClickBottleneck = psi.matches_14d >= 20 && psi.views_14d < 10;
        const isLowVisibility = (psi.matches_14d + psi.views_14d) <= 5;

        if (!isLowVisibility && !isMatchClickBottleneck && !isPageBottleneck) continue;

        psi._bottleneckType = isPageBottleneck
            ? 'page_conversion_bottleneck'
            : (isMatchClickBottleneck ? 'match_to_profile_bottleneck' : 'low_visibility');
        candidates.push(psi);
    }

    // Busca sinais reais em lote só para os candidatos filtrados
    const candidateIds = candidates.map(c => c.id);
    const reviewsMap = {};
    const reviewsAvgMap = {};
    const blogsMap = {};
    const forumMap = {};
    const answersMap = {};
    const futureSlotsMap = {};

    if (candidateIds.length > 0) {
        const [revRows] = await db.sequelize.query(
            `SELECT "psychologistId" as id, COUNT(*)::int as cnt, COALESCE(AVG(rating), 0)::float as avg FROM "Reviews" WHERE "psychologistId" IN (:ids) GROUP BY 1`,
            { replacements: { ids: candidateIds } }
        ).catch(() => [[], null]);
        (revRows || []).forEach(r => {
            reviewsMap[r.id] = parseInt(r.cnt, 10) || 0;
            reviewsAvgMap[r.id] = parseFloat(r.avg) || 0;
        });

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

        const [answerRows] = await db.sequelize.query(
            `SELECT "psychologistId" as id, COUNT(*)::int as cnt FROM answers WHERE "psychologistId" IN (:ids) GROUP BY 1`,
            { replacements: { ids: candidateIds } }
        ).catch(() => [[], null]);
        (answerRows || []).forEach(r => { answersMap[r.id] = parseInt(r.cnt, 10) || 0; });

        const [slotRows] = await db.sequelize.query(
            `SELECT "psychologistId" as id, COUNT(*)::int as cnt FROM "Appointments" WHERE "psychologistId" IN (:ids) AND status = 'available' AND ("start" >= NOW() OR (recurrence IS NOT NULL AND ("recurrenceUntil" IS NULL OR "recurrenceUntil" >= NOW()))) GROUP BY 1`,
            { replacements: { ids: candidateIds } }
        ).catch(() => [[], null]);
        (slotRows || []).forEach(r => { futureSlotsMap[r.id] = parseInt(r.cnt, 10) || 0; });
    }

    const lowPerformance = candidates.map(psi => {
        const liveGoogle = getLiveGoogleReviewsStats(psi);
        const diag = diagnoseLowPerformanceProfile(psi, {
            matches: psi.matches_14d,
            views: psi.views_14d,
            clicks: psi.clicks_14d,
            yeloReviewsCount: reviewsMap[psi.id] || 0,
            yeloAvgRating: reviewsAvgMap[psi.id] || 0,
            googleReviewsCount: liveGoogle.count,
            googleRating: liveGoogle.rating,
            blogCount: blogsMap[psi.id] || 0,
            forumCount: forumMap[psi.id] || 0,
            answersCount: answersMap[psi.id] || 0,
            futureSlotsCount: futureSlotsMap[psi.id] || 0,
            bottleneckType: psi._bottleneckType
        });

        psi.low_performance_reason = diag.bottleneckType;
        psi.bottleneckType = diag.bottleneckType;
        psi.bottleneckLabel = diag.bottleneckLabel;
        psi.possibleCause = diag.possibleCause;
        psi.suggestedActions = diag.suggestedActions;
        psi.strengths = diag.strengths;

        psi.reason = `Assinatura ativa (14d): ${psi.matches_14d} match(es), ${psi.views_14d} visita(s) e ${psi.clicks_14d} clique(s) no WPP · Possível motivo: ${diag.possibleCause}`;
        delete psi._bottleneckType;
        return psi;
    });

    // Prioriza gargalo de conversão na página pública (visitas sem clique), depois match sem visita, depois menor alcance
    lowPerformance.sort((a, b) => {
        const rank = { page_conversion_bottleneck: 0, match_to_profile_bottleneck: 1, low_visibility: 2 };
        const ra = rank[a.bottleneckType] ?? 2;
        const rb = rank[b.bottleneckType] ?? 2;
        if (ra !== rb) return ra - rb;
        if (a.bottleneckType === 'page_conversion_bottleneck') {
            return (b.views_14d || 0) - (a.views_14d || 0);
        }
        if (a.bottleneckType === 'match_to_profile_bottleneck') {
            return (b.matches_14d || 0) - (a.matches_14d || 0);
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

        let psi, blogPosts, forumAnswers, reviews, qaAnswers, futureSlotsCount, matchesCount, clicksCount, viewsCount, matches14d, views14d, clicks14d, unansweredLogs, talkingLogs, closedLogs, latestFeedbackToken, magicLink, history;

        if (psiId === 99999) {
            psi = { nome: 'Dr. Local', slug: 'dr-local', bio: 'Formado há 10 anos.', abordagens_tecnicas: ['TCC'], temas_atuacao: ['Ansiedade'], publico_alvo: ['Adultos'], valor_sessao_numero: 150, fotoUrl: 'url_foto', status: 'active', subscriptionId: 'sub_local', planExpiresAt: new Date(Date.now() + 86400000) };
            blogPosts = [];
            forumAnswers = [];
            reviews = [];
            qaAnswers = [];
            futureSlotsCount = 0;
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

            if (!isPayingSubscriber(psi, new Date())) {
                return res.status(403).json({
                    error: 'A consultoria de baixa performance está disponível apenas para assinantes pagantes ativos. Usuários em Trial já recebem a primeira sugestão.'
                });
            }

            // Coletar Métricas Padronizadas (histórico completo + janela 14d)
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

            // Coletar Dados Completos do Dossiê e Página Pública para a IA
            const [
                blogRes,
                forumRes,
                reviewsRes,
                answersRes,
                slotsRes,
                recentLogsRes
            ] = await Promise.all([
                db.sequelize.query(`SELECT id, titulo FROM posts WHERE psychologist_id = :id`, { replacements: { id: psiId } }).catch(() => [[], null]),
                db.sequelize.query(`SELECT id FROM "ForumComments" WHERE "PsychologistId" = :id`, { replacements: { id: psiId } }).catch(() => [[], null]),
                db.sequelize.query(`SELECT id, rating FROM "Reviews" WHERE "psychologistId" = :id`, { replacements: { id: psiId } }).catch(() => [[], null]),
                db.sequelize.query(`SELECT id FROM answers WHERE "psychologistId" = :id`, { replacements: { id: psiId } }).catch(() => [[], null]),
                db.sequelize.query(
                    `SELECT COUNT(*)::int as cnt FROM "Appointments" WHERE "psychologistId" = :id AND status = 'available' AND ("start" >= NOW() OR (recurrence IS NOT NULL AND ("recurrenceUntil" IS NULL OR "recurrenceUntil" >= NOW())))`,
                    { replacements: { id: psiId } }
                ).catch(() => [[{ cnt: 0 }], null]),
                db.sequelize.query(
                    `SELECT "feedbackToken", "feedbackGiven", "dealClosed", "guestName"
                     FROM "WhatsAppClickLogs"
                     WHERE ("psychologistId" = :id OR "PsychologistId" = :id)
                     ORDER BY "createdAt" DESC LIMIT 15`,
                    { replacements: { id: psiId } }
                ).catch(() => [[], null])
            ]);

            blogPosts = blogRes[0] || [];
            forumAnswers = forumRes[0] || [];
            reviews = reviewsRes[0] || [];
            qaAnswers = answersRes[0] || [];
            futureSlotsCount = parseInt(slotsRes[0]?.[0]?.cnt || 0, 10);
            const recentLogs = recentLogsRes[0] || [];

            unansweredLogs = recentLogs.filter(l => l.feedbackGiven === false || l.feedbackGiven === null);
            talkingLogs = recentLogs.filter(l => l.feedbackGiven === true && l.dealClosed === 'talking');
            closedLogs = recentLogs.filter(l => l.feedbackGiven === true && (l.dealClosed === 'yes' || l.dealClosed === 'started'));
            latestFeedbackToken = unansweredLogs[0]?.feedbackToken || talkingLogs[0]?.feedbackToken || recentLogs[0]?.feedbackToken || '';
            magicLink = latestFeedbackToken ? `https://www.yelopsi.com.br/magic-feedback?token=${latestFeedbackToken}` : `https://www.yelopsi.com.br/psi/dashboard`;

            history = psi.aiOptimizationHistory || [];
        }

        const yeloAvgRating = Array.isArray(reviews) && reviews.length > 0
            ? reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / reviews.length
            : 0;
        const liveGoogle = getLiveGoogleReviewsStats(psi);

        const diag = diagnoseLowPerformanceProfile(psi, {
            matches: matches14d,
            views: views14d,
            clicks: clicks14d,
            yeloReviewsCount: Array.isArray(reviews) ? reviews.length : 0,
            yeloAvgRating,
            googleReviewsCount: liveGoogle.count,
            googleRating: liveGoogle.rating,
            blogCount: Array.isArray(blogPosts) ? blogPosts.length : 0,
            forumCount: Array.isArray(forumAnswers) ? forumAnswers.length : 0,
            answersCount: Array.isArray(qaAnswers) ? qaAnswers.length : 0,
            futureSlotsCount
        });

        const matchToViewRate = matches14d > 0 ? ((views14d / matches14d) * 100).toFixed(0) : '0';
        const priceDisplay = resolveEffectivePrice(psi);
        const expDisplay = psi?.ano_inicio_experiencia
            ? `${Math.max(0, new Date().getFullYear() - parseInt(psi.ano_inicio_experiencia, 10))} ano(s) (desde ${psi.ano_inicio_experiencia})`
            : 'Não informado';

        const prompt = `
Atue como Anderson, gerente de Customer Success da plataforma de saúde mental Yelo.
Você vai redigir uma mensagem de WhatsApp para o psicólogo(a) ${psi.nome.split(' ')[0]}, oferecendo uma consultoria estratégica e acolhedora para destravar contatos na assinatura ativa.
Aja em tom amigável, direto, consultivo e de parceria. Sem introduções longas nem gírias.

[DADOS DO DESEMPENHO NA PLATAFORMA]
- Momento na Yelo: Assinatura Ativa (Pagante)
- Últimos 14 dias: ${matches14d} aparições em matches, ${views14d} visitas no perfil público (${matchToViewRate}% foram do Match ao perfil) e ${clicks14d} cliques no WhatsApp
- Total acumulado do perfil: ${matchesCount} matches, ${viewsCount} visitas no perfil e ${clicksCount} cliques no WhatsApp

[AUDITORIA AUTOMÁTICA DO PERFIL E PÁGINA PÚBLICA]
- Gargalo principal: ${diag.bottleneckLabel}
- Principais motivos detectados: ${diag.possibleCause}
- Pontos fortes já presentes no perfil (ELOGIE ESTES):
${diag.strengths.length > 0 ? diag.strengths.map(s => `  • ${s}`).join('\n') : '  • Perfil ativo na plataforma'}
- Oportunidades priorizadas de ajuste (EXPLIQUE DE FORMA CIRÚRGICA):
${diag.findings.slice(0, 5).map((f, i) => `  ${i + 1}. [Problema] ${f.issue} → [Ação] ${f.action}`).join('\n')}

[RAIO-X COMPLETO DO PERFIL (psi_meu_perfil & psi_perfil_publico)]
- Foto de perfil: ${psi.fotoUrl ? 'Sim' : 'Não'}
- Vídeo de apresentação (Reels): ${psi.video_url ? `Sim (Título: "${psi.video_title || 'SEM TÍTULO'}")` : 'Não cadastrado'}
- 1ª conversa breve gratuita: ${psi.free_session_active ? (psi.free_session_time && String(psi.free_session_time).trim() ? `Ativa (${String(psi.free_session_time).trim()})` : 'Ativada MAS SEM DURAÇÃO DEFINIDA (selo oculto na página pública!)') : 'Desativada'}
- Agenda pública ("Próximo horário"): ${psi.show_public_availability !== false ? `Ativada (${futureSlotsCount} horário(s) futuro(s) cadastrado(s))` : 'Desativada'}
- Avaliações: ${reviews.length} na Yelo + ${liveGoogle.count} ao vivo no Google Meu Negócio
- Valor da sessão: ${priceDisplay > 0 ? 'R$ ' + Math.round(priceDisplay) : 'A combinar'} (Referência: ~84% das buscas na Yelo filtram até R$ 90)
- Formação e experiência: ${psi.formacao_nivel || 'Não informado'} | Tempo de experiência: ${expDisplay} | Descrição: ${stripHtmlText(psi.formacao_desc) ? 'Preenchida' : 'Vazia'}
- Público-Alvo (dropdown): ${toStringArray(psi.publico_alvo).join(', ') || 'Não preenchido'}
- Abordagens (dropdown): ${toStringArray(psi.abordagens_tecnicas).join(', ') || 'Não preenchido'}
- Temas de atuação (dropdown): ${toStringArray(psi.temas_atuacao).join(', ') || 'Não preenchido'}
- Práticas inclusivas (dropdown): ${toStringArray(psi.praticas_inclusivas).join(', ') || 'Não preenchido'}
- Turnos disponíveis (dropdown): ${toStringArray(psi.disponibilidade_periodo).join(', ') || 'Não informado'}
- Gênero/Identidade: ${psi.genero_identidade || 'Não informado'}
- Redes sociais vinculadas: ${hasAnySocialLink(psi) ? 'Sim' : 'Nenhuma'}
- Conteúdo e Autoridade: ${blogPosts.length} artigo(s) no Blog | ${qaAnswers.length} resposta(s) no Pergunte ao Psi | ${forumAnswers.length} interação(ões) no Fórum
- Bio atual: "${stripHtmlText(psi.bio) || 'Não preenchida'}"

[FEEDBACKS DE CONTATOS VIA WHATSAPP]
- Há feedbacks pendentes (sem resposta)? ${unansweredLogs.length > 0 ? `Sim (${unansweredLogs.length} paciente(s) sem resposta de status)` : 'Não, todos os contatos recentes foram respondidos!'}
- Em negociação ativa? ${talkingLogs.length > 0 ? `Sim (${talkingLogs.length} em negociação)` : 'Não'}
- Pacientes fechados (agendados): ${closedLogs.length}
- Link rápido de feedback: ${magicLink}

ATENÇÃO: Use formatação nativa do WhatsApp (*negrito*, _itálico_) e quebras de linha (\\n\\n) para ficar leve e escaneável.

REGRAS DA CONSULTORIA:
1. CAMPOS DE EDIÇÃO: Os campos "Temas de Atuação", "Público-Alvo", "Abordagens Técnicas", "Turnos" e "Práticas Inclusivas" SÃO SELEÇÕES FECHADAS (dropdowns) em *Ajustes > Meu Perfil*. Para nichar em texto livre e falar da dor do paciente, o campo é a *Bio*.
2. SEJA ULTRA ESPECÍFICO COM BASE NO RAIO-X:
   - Se houver contradição entre Bio e Público-Alvo/Modalidade (ex: cita adolescentes ou casais na bio mas não marcou o filtro), destaque isso primeiro pois é ajuste de 1 minuto que muda o algoritmo.
   - Se já tiver Vídeo (Reels) ou 1ª conversa gratuita ativa, ELOGIE e sugira melhorar apenas o que falta (ex: título do vídeo ou citar a 1ª conversa gratuita logo no início da Bio). Se NÃO tiver vídeo e tiver visitas sem clique, sugira gravar um vídeo curto.
   - Se tiver 0 avaliações no Google e na Yelo, lembre dos dois caminhos: *Evolução > Solicitar Avaliações* ou sincronizar o *Google Meu Negócio* em *Ajustes > Meu Perfil*. (Se já tiver avaliações do Google ou Yelo, NÃO diga que está sem avaliações).
   - Se o valor for > R$ 90 sem avaliações ou início recente, explique com tato que boa parte das buscas atuais está até R$ 90, então o perfil precisa compensar com prova social forte (vídeo, avaliações, abertura acolhedora ou triagem grátis) ou testar uma faixa mais competitiva.
   - Se Agenda Pública estiver sem horários futuros, sugira cadastrar horários em *Clínica > Agenda* para ativar o aviso de "Próximo horário livre".
3. ESTRUTURA: Divida claramente em "*O que já está ótimo ✅*" (2-3 pontos reais do Raio-X) e "*O que recomendo ajustar agora 🔧*" (3 ajustes práticos de maior impacto com o caminho exato no painel).
4. FEEDBACKS WHATSAPP: só peça atualização via ${magicLink} se "Há feedbacks pendentes?" for SIM.
5. INÍCIO E FECHAMENTO:
   - Inicie direto com: "Olá, ${psi.nome.split(' ')[0]}! Tudo bem? Fiz uma análise completa do seu desempenho nos últimos 14 dias na Yelo e você teve *${matches14d} aparições em matches*, *${views14d} visitas no perfil* e *${clicks14d} cliques no WhatsApp*."
   - Finalize com: "Esses ajustes pontuais costumam destravar novos contatos rapidamente. Se quiser revisar comigo por aqui, é só responder! Estamos juntos. 🌿"

Retorne SOMENTE um JSON puro (sem blocos markdown):
{
  "diagnosis": "Resumo objetivo de 1 a 2 linhas para o admin com o gargalo e os 2-3 principais achados",
  "whatsappCopy": "Texto completo pronto para enviar no WhatsApp"
}
`;

        const strengthsBlock = diag.strengths.length > 0
            ? `*O que já está ótimo ✅*\n${diag.strengths.slice(0, 3).map(s => `• ${s}`).join('\n')}\n\n`
            : '';
        const fallbackActionsList = diag.suggestedActions
            .slice(0, 4)
            .map((act, idx) => `*${idx + 1}.* ${act}`)
            .join('\n');
        const bottleneckNoteText = diag.bottleneckType === 'page_conversion_bottleneck'
            ? `O seu perfil já está atraindo visitas na página, mas os pacientes ainda não estão avançando para o clique no WhatsApp. *Principais pontos observados:* ${diag.possibleCause}.`
            : diag.bottleneckType === 'match_to_profile_bottleneck'
                ? `Você apareceu em *${matches14d} matches*, mas poucos pacientes clicaram para abrir seu perfil completo. *Principais pontos observados:* ${diag.possibleCause}.`
                : `Notei que o seu perfil ainda está com pouca visibilidade de alcance nas buscas. *Principais pontos observados:* ${diag.possibleCause}.`;

        const fallbackLowPerfCopy = `Olá, ${psi.nome.split(' ')[0]}! Tudo bem? 🌿\n\nAcompanhei o desempenho da sua assinatura nos últimos 14 dias na Yelo (*${matches14d} aparições em matches*, *${views14d} visitas no perfil* e *${clicks14d} cliques no WhatsApp*).\n\n${bottleneckNoteText}\n\n${strengthsBlock}*O que recomendo ajustar agora 🔧*\n${fallbackActionsList}\n\nSe quiser revisar esses pontos comigo agora, é só me responder por aqui! Estamos juntos. 🌿`;

        if (psiId === 99999 || !process.env.GEMINI_API_KEY) {
            console.warn("⚠️ MOCK: Utilizando texto gerado localmente para o Diagnóstico IA.");
            return res.status(200).json({ 
                diagnosis: diag.diagnosisSummary,
                possibleCause: diag.possibleCause,
                bottleneckType: diag.bottleneckType,
                bottleneckLabel: diag.bottleneckLabel,
                strengths: diag.strengths,
                suggestedActions: diag.suggestedActions,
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
                        maxOutputTokens: 950
                    }
                });
                const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout de IA (10s)')), 10000));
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
            bottleneckLabel: diag.bottleneckLabel,
            strengths: diag.strengths,
            suggestedActions: diag.suggestedActions,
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

exports._test = {
    diagnoseLowPerformanceProfile,
    isPayingSubscriber,
    detectBioFilterMismatches,
    getLiveGoogleReviewsStats,
    resolveBottleneckType
};
