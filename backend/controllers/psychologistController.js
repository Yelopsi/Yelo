const db = require('../models');
const matchService = require('../services/matchService');
const { Op } = require('sequelize');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs').promises;
const gamificationService = require('../services/gamificationService'); // Importa o serviço
const subscriptionController = require('./subscriptionController');
const seoService = require('../services/seoService'); // Importa a Inteligência Artificial
const GoogleBusinessService = require('../services/googleBusinessService');
const { isValidDocument } = require('../utils/documentValidator');
const pricingLaunch = require('../utils/pricingLaunch');
const PaymentStateService = require('../services/paymentStateService');

// --- CONFIGURAÇÃO DO CLOUDINARY ---
const cloudinary = require('cloudinary').v2;
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

// ----------------------------------------------------------------------
// Rota: GET /api/psychologists/me (Rota Protegida)
// ----------------------------------------------------------------------
exports.getAuthenticatedPsychologistProfile = async (req, res) => {
    try {
        // 'req.psychologist' é anexado pelo seu middleware 'protect'
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(401).json({ error: 'Psicólogo não autenticado.' });
        }

        const psychologistId = req.psychologist.id;

        const psychologist = await db.Psychologist.findByPk(psychologistId, {
            // Agora permitimos o CPF, pois é o próprio usuário vendo seus dados
            attributes: { 
                    exclude: ['senha', 'resetPasswordToken', 'resetPasswordExpires']
            }
        });

        if (!psychologist) {
            return res.status(404).json({ error: 'Perfil do psicólogo não encontrado.' });
        }

        // --- CORREÇÃO V2: Busca contagens com Fallback Duplo do ORM ---
        let blogPostCount = 0, forumPostCount = 0, forumCommentCount = 0, answerCount = 0, reviewCount = 0;
        
        if (db.Post) {
            blogPostCount = await db.Post.count({ where: { psychologistId, status: 'published' } })
                .catch(async () => await db.Post.count({ where: { psychologist_id: psychologistId } }).catch(() => 0));
        }
        
        if (db.ForumPost) forumPostCount = await db.ForumPost.count({ where: { PsychologistId: psychologistId } }).catch(async () => await db.ForumPost.count({ where: { psychologistId } }).catch(() => 0));
        
        if (db.ForumComment) forumCommentCount = await db.ForumComment.count({ where: { PsychologistId: psychologistId } }).catch(async () => await db.ForumComment.count({ where: { psychologistId } }).catch(() => 0));
        
        if (db.Answer) answerCount = await db.Answer.count({ where: { psychologistId } }).catch(() => 0);

        if (db.Review) {
            reviewCount = await db.Review.count({
                where: {
                    psychologistId,
                    [db.Sequelize.Op.or]: [
                        { status: { [db.Sequelize.Op.ne]: 'rejected' } },
                        { status: null }
                    ]
                }
            }).catch(async () => await db.Review.count({ where: { psychologistId } }).catch(() => 0));
        }

        // --- VERIFICA AVALIAÇÃO DA PLATAFORMA (NPS) ---
        const platformReviewsResult = await db.sequelize.query(
            `SELECT rating, "createdAt" FROM "PlatformReviews" WHERE "psychologistId" = :id ORDER BY "createdAt" DESC LIMIT 1`,
            { replacements: { id: psychologistId }, type: db.sequelize.QueryTypes.SELECT }
        ).catch(() => []);
        
        const lastPlatformReview = (platformReviewsResult && platformReviewsResult.length > 0) ? {
            rating: parseInt(platformReviewsResult[0].rating, 10),
            createdAt: platformReviewsResult[0].createdAt
        } : null;
        const hasPlatformReview = !!lastPlatformReview;

        // --- DADOS REAIS DE DEMANDA NA PLATAFORMA (7d e 30d) ---
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        const [
            globalMatches30Res,
            globalMatches7Res,
            globalClicks30Res,
            globalClicks7Res
        ] = await Promise.all([
            db.sequelize.query(
                `SELECT COUNT(*) as count FROM "MatchEvents" WHERE "createdAt" >= :thirtyDaysAgo`,
                { replacements: { thirtyDaysAgo }, type: db.sequelize.QueryTypes.SELECT }
            ).catch(() => [{ count: 0 }]),
            db.sequelize.query(
                `SELECT COUNT(*) as count FROM "MatchEvents" WHERE "createdAt" >= :sevenDaysAgo`,
                { replacements: { sevenDaysAgo }, type: db.sequelize.QueryTypes.SELECT }
            ).catch(() => [{ count: 0 }]),
            db.sequelize.query(
                `SELECT COUNT(*) as count FROM "WhatsAppClickLogs" WHERE "createdAt" >= :thirtyDaysAgo`,
                { replacements: { thirtyDaysAgo }, type: db.sequelize.QueryTypes.SELECT }
            ).catch(() => [{ count: 0 }]),
            db.sequelize.query(
                `SELECT COUNT(*) as count FROM "WhatsAppClickLogs" WHERE "createdAt" >= :sevenDaysAgo`,
                { replacements: { sevenDaysAgo }, type: db.sequelize.QueryTypes.SELECT }
            ).catch(() => [{ count: 0 }])
        ]);

        const realMatches30d = parseInt(globalMatches30Res[0]?.count || 0, 10);
        const realMatches7d = parseInt(globalMatches7Res[0]?.count || 0, 10);
        const realClicks30d = parseInt(globalClicks30Res[0]?.count || 0, 10);
        const realClicks7d = parseInt(globalClicks7Res[0]?.count || 0, 10);

        // Monta o objeto de resposta
        const responseData = psychologist.toJSON();
        responseData.hasPlatformReview = hasPlatformReview;
        responseData.lastPlatformReview = lastPlatformReview;
        responseData.serverNow = new Date().toISOString();

        // --- DADOS REAIS DA ASSINATURA ATUAL (PARA PRESERVAR PREÇO LEGADO NA UI E EXIBIR AVISO) ---
        const launchDate = pricingLaunch.getNewPricingLaunchDate();
        const newPricingActive = pricingLaunch.isNewPricingActive();
        responseData.isNewPricingActive = newPricingActive;
        responseData.newPricingLaunchDate = launchDate.toISOString();

        let activeSubscriptionPrice = null;
        let activeSubscriptionBillingType = null;
        let isLegacySubscriber = false;
        let subscriptionCycle = null;
        let isInstallmentPlan = false;
        let isAutoRenewInstallment = false;
        try {
            const currentSubId = psychologist.subscriptionId ? String(psychologist.subscriptionId) : null;
            const activeSub = (currentSubId && !currentSubId.startsWith('trial_tok_'))
                ? await db.Subscription.findOne({
                    where: { psychologistId, id: currentSubId }
                }).catch(() => null)
                : await db.Subscription.findOne({
                    where: {
                        psychologistId,
                        id: { [Op.notLike]: 'trial_tok_%' },
                        status: { [Op.in]: ['ACTIVE', 'CONFIRMED'] }
                    },
                    order: [['createdAt', 'DESC']]
                }).catch(() => null);

            const currentSubRow = currentSubId
                ? (activeSub && activeSub.id === currentSubId
                    ? activeSub
                    : await db.Subscription.findOne({ where: { psychologistId, id: currentSubId } }).catch(() => null))
                : null;
            const subMeta = PaymentStateService.parseSubscriptionPlanMeta(currentSubRow ? currentSubRow.plan : null);
            const isTokTrialSub = Boolean(currentSubId && currentSubId.startsWith('trial_tok_'));
            if (subMeta) {
                subscriptionCycle = subMeta.cycle;
                isInstallmentPlan = subMeta.cycle === 'QUARTERLY' || subMeta.cycle === 'SEMIANNUAL';
                isAutoRenewInstallment = Boolean(isInstallmentPlan && !isTokTrialSub && subMeta.token);
            } else if (currentSubId && currentSubId.startsWith('sub_')) {
                subscriptionCycle = 'MONTHLY';
            }

            const latestPayment = await db.Payment.findOne({
                where: {
                    psychologistId,
                    status: { [Op.in]: ['CONFIRMED', 'RECEIVED', 'PENDING'] }
                },
                order: [['paymentDate', 'DESC'], ['createdAt', 'DESC']]
            }).catch(() => null);

            if (subMeta && (subMeta.cycle === 'QUARTERLY' || subMeta.cycle === 'SEMIANNUAL')) {
                const cycleMonths = subMeta.cycle === 'SEMIANNUAL' ? 6 : 3;
                const cycleTotal = Number(subMeta.totalValue || (cycleMonths === 6 ? 594 : 387));
                activeSubscriptionPrice = Number((cycleTotal / cycleMonths).toFixed(2));
                activeSubscriptionBillingType = 'CREDIT_CARD';
            } else if (latestPayment && latestPayment.value != null) {
                activeSubscriptionPrice = parseFloat(latestPayment.value);
                activeSubscriptionBillingType = latestPayment.billingType || null;
            }

            const hasActivePaidSub = !psychologist.is_exempt
                && psychologist.plano
                && psychologist.plano !== 'Comunidade'
                && psychologist.status === 'active'
                && !!(psychologist.subscriptionId || psychologist.stripeSubscriptionId)
                && !String(psychologist.subscriptionId || '').startsWith('trial_tok_')
                && !(psychologist.planExpiresAt && !psychologist.firstPaidAt && !latestPayment);

            if (hasActivePaidSub && newPricingActive) {
                const subRefDate = (activeSub && activeSub.createdAt)
                    ? new Date(activeSub.createdAt)
                    : (psychologist.subscribedAt ? new Date(psychologist.subscribedAt) : (psychologist.firstPaidAt ? new Date(psychologist.firstPaidAt) : null));
                isLegacySubscriber = subRefDate
                    ? subRefDate < launchDate
                    : true;
            }
        } catch (subInfoErr) {
            console.warn('Aviso ao consultar assinatura atual:', subInfoErr.message);
        }
        responseData.activeSubscriptionPrice = activeSubscriptionPrice;
        responseData.activeSubscriptionBillingType = activeSubscriptionBillingType;
        responseData.isLegacySubscriber = isLegacySubscriber;
        responseData.subscriptionCycle = subscriptionCycle;
        responseData.isInstallmentPlan = isInstallmentPlan;
        responseData.isAutoRenewInstallment = isAutoRenewInstallment;
        
        // Verifica se vinculou google (raw query)
        const [rawRecord] = await db.sequelize.query(`SELECT "googleId" FROM "Psychologists" WHERE id = :id`, { replacements: { id: psychologistId }, type: db.sequelize.QueryTypes.SELECT });
        if (rawRecord && rawRecord.googleId) {
            responseData.googleId = rawRecord.googleId;
        }

        // --- AVISO DE QUALIDADE (PERFIL EM BRANCO) ---
        const hasPhoto = !!psychologist.fotoUrl;
        const hasBio = !!(psychologist.bio && psychologist.bio.trim().length >= 150);
        responseData.isProfileComplete = hasPhoto && hasBio;
        responseData.profileWarning = responseData.isProfileComplete 
            ? null 
            : "⚠️ Atenção: Seu perfil não aparecerá nos Matches para os pacientes enquanto não tiver uma Foto de Perfil e uma Biografia detalhada (mínimo 150 caracteres). Complete seus dados para receber contatos.";

        // Banner de Trial: pre-launch usa CPF; pos-launch (01/01/2027+) exige inclusao de cartao na Assinatura
        if (!newPricingActive) {
            const hasValidCpf = !!(psychologist.cpf && isValidDocument(psychologist.cpf));
            responseData.showTrialBanner = (psychologist.status === 'pending' && !hasValidCpf);
            responseData.trialBannerMessage = responseData.showTrialBanner
                ? "Complete seu CPF no perfil para liberar seus 7 dias Premium grátis."
                : null;
        } else {
            responseData.showTrialBanner = false;
            responseData.trialBannerMessage = null;
        }

        responseData.globalStats = {
            matches7d: realMatches7d,
            clicks7d: realClicks7d,
            matches30d: realMatches30d,
            clicks30d: realClicks30d
        };

        const baseProgress = {
            blogPostCount, // Para Semeador
            forumActivityCount: forumPostCount + forumCommentCount, // Para Voz Ativa
            answerCount, // Para Conselheiro
            reviewCount,
            // Fallbacks de segurança para garantir que o front leia a chave certa
            semeador: blogPostCount,
            vozAtiva: forumPostCount + forumCommentCount,
            conselheiro: answerCount
        };
        const journeyOverride = gamificationService.applyFounderFullJourneyOverrides(psychologist, baseProgress);
        responseData.xp = journeyOverride.xp;
        responseData.authority_level = journeyOverride.authority_level;
        responseData.badges = journeyOverride.badges;
        responseData.gamificationProgress = journeyOverride.gamificationProgress;
        if (gamificationService.isFounderFullJourneyProfile(psychologist)) {
            responseData.isProfileComplete = true;
            responseData.profileWarning = null;
        }
        
        // Fallback direto na raiz (se o frontend ler solto)
        responseData.blogPostCount = journeyOverride.gamificationProgress.blogPostCount;
        responseData.forumActivityCount = journeyOverride.gamificationProgress.forumActivityCount;
        responseData.answerCount = journeyOverride.gamificationProgress.answerCount;
        responseData.reviewCount = reviewCount;
        
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.status(200).json(responseData);

    } catch (error) {
        res.status(500).json({ error: 'Erro interno do servidor.' });
    }
};

// ==============================================================================
// 2. ATUALIZAÇÃO (Permite personalizar o Link e corrige dados faltantes)
// ==============================================================================
exports.updatePsychologistProfile = async (req, res) => {
    try {
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(401).json({ error: 'Não autorizado.' });
        }

        const psychologist = await db.Psychologist.findByPk(req.psychologist.id);
        if (!psychologist) {
            return res.status(404).json({ error: 'Psicólogo não encontrado' });
        }

        // Extrai os dados enviados pelo Dashboard
        let {
            nome, telefone, bio, crp, cep, cidade, estado,
            rua, numero, bairro, complemento,
            temas_atuacao, abordagens_tecnicas, modalidade,
            publico_alvo, estilo_terapia, praticas_inclusivas, // NOVOS CAMPOS
            valor_sessao_numero, disponibilidade_periodo, genero_identidade,
            dailySummaryTime, reminderHoursBefore, appReminderMinutesBefore, notificationPreferences, // NOVOS CAMPOS DE NOTIFICAÇÃO
            linkedin_url, instagram_url, facebook_url, tiktok_url, x_url,
            slug, // <--- AGORA ESTAMOS LENDO O CAMPO SLUG QUE VEM DO FORMULÁRIO
            cpf, // <--- ADICIONADO: Extraindo o CPF enviado pelo frontend
            formacao_nivel, formacao_desc,
            tipo_cobranca, valor_mensal_numero,
            ano_inicio_experiencia,
            razao_social,
            data_nascimento,
            free_session_active, free_session_time, profile_paused, // NOVOS CAMPOS
            show_public_availability,
            google_business_url, google_place_id, google_reviews_data,
            video_title
        } = req.body;

        // --- FALLBACK PARA CAMPOS LEGADOS (Especialidades/Temas) ---
        if (!temas_atuacao) {
            if (req.body.temas) temas_atuacao = req.body.temas;
            else if (req.body.especialidades) temas_atuacao = req.body.especialidades;
        }

        // --- VALIDAÇÃO SEMÂNTICA (Defesa contra XSS Cross-Account e Payload Injection) ---
        if (nome !== undefined) {
            if (typeof nome !== 'string') return res.status(400).json({ error: 'Nome inválido.' });
            nome = nome.replace(/[\x00-\x1F\x7F]/g, '').trim().replace(/\s+/g, ' ');
            if (nome.length < 2 || nome.length > 100) return res.status(400).json({ error: 'O nome deve ter entre 2 e 100 caracteres.' });
            if (!/^[\p{L}\s\-'.,]+$/u.test(nome)) return res.status(400).json({ error: 'O nome contém caracteres inválidos. Use apenas letras, espaços, hifens, apóstrofos, pontos ou vírgulas.' });
        }

        if (crp !== undefined) {
            if (typeof crp !== 'string') return res.status(400).json({ error: 'CRP inválido.' });
            crp = crp.replace(/[\x00-\x1F\x7F]/g, '').trim();
            if (crp.length < 4 || crp.length > 20) return res.status(400).json({ error: 'O CRP deve ter entre 4 e 20 caracteres.' });
            if (!/^[A-Za-z0-9\/\-\s]+$/.test(crp)) return res.status(400).json({ error: 'Formato de CRP inválido. Use apenas números, letras, barras e hifens.' });
        }

        // --- CORREÇÃO ROBUSTA DE ARRAYS ---
        // Garante que qualquer campo que deva ser array, SEJA array, mesmo se vier como string JSON.
        const parseArrayField = (fieldValue) => {
            if (fieldValue === undefined) return undefined; // IGNORA se não foi enviado (não apaga o banco)
            if (!fieldValue) return [];
            
            // Se já for array, verifica se os itens dentro não são strings JSON (ex: ['["Online"]'])
            if (Array.isArray(fieldValue)) {
                return fieldValue.map(item => {
                    if (typeof item === 'string' && item.trim().startsWith('[')) {
                        try { 
                            const parsed = JSON.parse(item);
                            return Array.isArray(parsed) ? parsed[0] : parsed; 
                        } catch(e) { return item; }
                    }
                    return item;
                });
            }

            // Se for string, tenta parsear
            if (typeof fieldValue === 'string') {
                try {
                    if (fieldValue.trim().startsWith('[')) return JSON.parse(fieldValue);
                    return [fieldValue]; // Se for string solta, encapsula
                } catch (e) { return []; }
            }
            return [fieldValue];
        };

        // Aplica a correção em TODOS os campos de lista
        modalidade = parseArrayField(modalidade);
        temas_atuacao = parseArrayField(temas_atuacao);
        abordagens_tecnicas = parseArrayField(abordagens_tecnicas);
        publico_alvo = parseArrayField(publico_alvo);
        estilo_terapia = parseArrayField(estilo_terapia);
        praticas_inclusivas = parseArrayField(praticas_inclusivas);
        disponibilidade_periodo = parseArrayField(disponibilidade_periodo);
        
        // --- VALIDAÇÃO DE LIMITE DE TEMAS (NOVO) ---
        if (temas_atuacao && temas_atuacao.length > 4) {
            return res.status(400).json({ error: 'Você só pode selecionar até 4 Temas de Atuação. Por favor, remova alguns para focar na sua verdadeira especialidade.' });
        }


        // --- LÓGICA DE PERSONALIZAÇÃO DO LINK (SLUG) ---
        let finalSlug = psychologist.slug; // Padrão: Mantém o atual

        // Cenário A: Usuário quer mudar o link (digitou algo novo no input 'slug')
        if (slug && slug.trim() !== '' && slug !== psychologist.slug) {
            // Sanitiza o que o usuário digitou (para não quebrar a URL)
            finalSlug = slug
                .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
                .toLowerCase()
                .replace(/[^a-z0-9\s-]/g, '') // Remove tudo que não for letra, número ou traço
                .replace(/\s+/g, '-');
            
            // Verifica se esse link já existe (para evitar duplicidade)
            const slugExiste = await db.Psychologist.findOne({ 
                where: { 
                    slug: finalSlug, 
                    id: { [Op.ne]: psychologist.id } // Ignora o próprio usuário
                } 
            });

            if (slugExiste) {
                return res.status(400).json({ error: 'Este link personalizado já está em uso. Escolha outro.' });
            }
        }
        
        // Cenário B: Usuário não tem link (Correção de legado) e não enviou um novo
        else if (!finalSlug && nome) {
            finalSlug = nome.toLowerCase().replace(/\s+/g, '-') + `-${Math.floor(Math.random()*1000)}`;
        }

        // --- ATUALIZAÇÃO VIA ORM (MODERNA E DEFINITIVA) ---
        // Graças ao patch no server.js, o Sequelize agora trata esses campos como JSONB nativo.
        const updatePayload = {};
        if (finalSlug !== undefined) updatePayload.slug = finalSlug;
        if (nome !== undefined) updatePayload.nome = nome;
        if (telefone !== undefined) updatePayload.telefone = telefone;
        if (bio !== undefined) updatePayload.bio = bio;
        if (crp !== undefined) updatePayload.crp = crp;
        if (cep !== undefined) updatePayload.cep = cep;
        if (cidade !== undefined) updatePayload.cidade = cidade;
        if (estado !== undefined) updatePayload.estado = estado;
        if (rua !== undefined) updatePayload.rua = rua;
        if (numero !== undefined) updatePayload.numero = numero;
        if (bairro !== undefined) updatePayload.bairro = bairro;
        if (complemento !== undefined) updatePayload.complemento = complemento;
        if (formacao_nivel !== undefined) updatePayload.formacao_nivel = formacao_nivel;
        if (formacao_desc !== undefined) updatePayload.formacao_desc = formacao_desc;
        if (tipo_cobranca !== undefined) updatePayload.tipo_cobranca = tipo_cobranca;
        if (valor_mensal_numero !== undefined) updatePayload.valor_mensal_numero = valor_mensal_numero ? parseFloat(valor_mensal_numero) : null;
        if (valor_sessao_numero !== undefined) updatePayload.valor_sessao_numero = valor_sessao_numero ? parseFloat(valor_sessao_numero) : null;
        if (genero_identidade !== undefined) updatePayload.genero_identidade = genero_identidade;
        if (cpf !== undefined && cpf !== null) {
            const cleanDoc = String(cpf).replace(/\D/g, '');
            if (cleanDoc.length > 0) {
                if (!isValidDocument(cleanDoc)) {
                    return res.status(400).json({ error: 'O CPF ou CNPJ informado é inválido. Por favor, confira os números digitados.' });
                }
                updatePayload.cpf = cleanDoc;
            } else {
                updatePayload.cpf = null;
            }
        }
        if (razao_social !== undefined) updatePayload.razao_social = razao_social;
        if (ano_inicio_experiencia !== undefined) updatePayload.ano_inicio_experiencia = ano_inicio_experiencia ? parseInt(ano_inicio_experiencia, 10) : null;
        if (data_nascimento !== undefined) updatePayload.data_nascimento = data_nascimento || null;
        if (dailySummaryTime !== undefined) updatePayload.dailySummaryTime = dailySummaryTime || '08:00';
        if (reminderHoursBefore !== undefined) updatePayload.reminderHoursBefore = reminderHoursBefore ? parseInt(reminderHoursBefore) : 24;
        if (appReminderMinutesBefore !== undefined) {
            updatePayload.appReminderMinutesBefore = appReminderMinutesBefore === null ? -1 : parseInt(appReminderMinutesBefore, 10);
        }
        if (notificationPreferences !== undefined) {
            let parsed = notificationPreferences;
            if (typeof parsed === 'string') {
                try { parsed = JSON.parse(parsed); } catch (e) { parsed = {}; }
            }
            updatePayload.notificationPreferences = {
                new_blog_post: parsed?.new_blog_post !== false,
                new_forum_post: parsed?.new_forum_post !== false,
                post_comment: parsed?.post_comment !== false,
                comment_reply: parsed?.comment_reply !== false,
                community_questions: parsed?.community_questions !== false,
                payments: parsed?.payments !== false,
            };
        }
        if (linkedin_url !== undefined) updatePayload.linkedin_url = linkedin_url;
        if (instagram_url !== undefined) updatePayload.instagram_url = instagram_url;
        if (facebook_url !== undefined) updatePayload.facebook_url = facebook_url;
        if (tiktok_url !== undefined) updatePayload.tiktok_url = tiktok_url;
        if (x_url !== undefined) updatePayload.x_url = x_url;
        if (free_session_active !== undefined) updatePayload.free_session_active = free_session_active === 'true' || free_session_active === true;
        if (free_session_time !== undefined) updatePayload.free_session_time = free_session_time;
        if (profile_paused !== undefined) updatePayload.profile_paused = profile_paused === 'true' || profile_paused === true;
        if (show_public_availability !== undefined) {
            updatePayload.show_public_availability = !(show_public_availability === false || show_public_availability === 'false');
        }
        if (video_title !== undefined) {
            const cleanVideoTitle = typeof video_title === 'string' ? video_title.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 140) : '';
            updatePayload.video_title = cleanVideoTitle || null;
        }

        // Passamos os Arrays JS diretamente. O Sequelize fará a serialização correta para JSONB.
        if (temas_atuacao !== undefined) updatePayload.temas_atuacao = temas_atuacao;
        if (abordagens_tecnicas !== undefined) updatePayload.abordagens_tecnicas = abordagens_tecnicas;
        if (modalidade !== undefined) updatePayload.modalidade = modalidade;
        if (publico_alvo !== undefined) updatePayload.publico_alvo = publico_alvo;
        if (estilo_terapia !== undefined) updatePayload.estilo_terapia = estilo_terapia;
        if (praticas_inclusivas !== undefined) {
            updatePayload.praticas_inclusivas = praticas_inclusivas;
            updatePayload.praticas_vivencias = praticas_inclusivas; // Fallback que sobrescreve rastros legados
        }
        if (disponibilidade_periodo !== undefined) updatePayload.disponibilidade_periodo = disponibilidade_periodo;
        if (google_business_url !== undefined) {
            const cleanUrl = google_business_url ? google_business_url.trim() : null;
            updatePayload.google_business_url = cleanUrl;
        }
        if (google_place_id !== undefined) {
            const cleanPlaceId = google_place_id ? google_place_id.trim() : null;
            updatePayload.google_place_id = cleanPlaceId;
        }
        const finalUrl = updatePayload.google_business_url !== undefined ? updatePayload.google_business_url : psychologist.google_business_url;
        const finalPlaceId = updatePayload.google_place_id !== undefined ? updatePayload.google_place_id : psychologist.google_place_id;
        if (!finalUrl && !finalPlaceId) {
            updatePayload.google_business_url = null;
            updatePayload.google_place_id = null;
            updatePayload.google_reviews_data = null;
        } else if (google_reviews_data !== undefined) {
            updatePayload.google_reviews_data = google_reviews_data;
        }

        // Captura o estado antes do update
        const wasEligible = matchService.isEligibleForMatch(psychologist);

        await psychologist.update(updatePayload);

        // --- ATIVAÇÃO DO TRIAL PÓS-CADASTRO (PRE-2027) ---
        if (!pricingLaunch.isNewPricingActive() && psychologist.status === 'pending' && cpf && cpf.replace(/\D/g, '').length >= 11) {
            const trialEndDate = new Date();
            trialEndDate.setDate(trialEndDate.getDate() + 7);
            await psychologist.update({
                status: 'active',
                plano: 'Essencial',
                planExpiresAt: trialEndDate
            });
        }

        // --- TRANSIÇÃO DE ELEGIBILIDADE (PROFILE ACTIVATED AT) ---
        const isEligible = matchService.isEligibleForMatch(psychologist);
        if (!psychologist.profileActivatedAt && !wasEligible && isEligible) {
            await psychologist.update({ profileActivatedAt: new Date() });
        }

        // --- GAMIFICATION HOOK (BADGE AUTÊNTICO) ---
        await gamificationService.checkProfileCompletion(psychologist.id);

        // --- GERAÇÃO AUTOMÁTICA DE SEO PARA O PERFIL (Em segundo plano) ---
        if (updatePayload.bio && updatePayload.bio.length > 30) {
            const especialidades = [...(updatePayload.temas_atuacao || []), ...(updatePayload.abordagens_tecnicas || [])].join(', ');
            seoService.generateProfileSEO(updatePayload.nome || psychologist.nome, updatePayload.bio, especialidades).then(async (seoData) => {
                if (seoData && seoData.meta_description) {
                    try {
                        await db.sequelize.query(
                            `UPDATE "Psychologists" SET "meta_description" = :meta WHERE "id" = :id`,
                            { replacements: { meta: seoData.meta_description, id: psychologist.id } }
                        );
                    } catch (err) { console.error("Erro SEO Perfil:", err.message); }
                }
            });
        }

        res.json({
            id: psychologist.id,
            slug: finalSlug, // Retorna o novo slug para atualizar a tela
            nome: psychologist.nome,
            email: psychologist.email,
            status: psychologist.status, // Adicionado
            modalidade: psychologist.modalidade,
            plano: psychologist.plano, // Adicionado
            fotoUrl: psychologist.fotoUrl,
            google_business_url: psychologist.google_business_url,
            google_place_id: psychologist.google_place_id,
            google_reviews_data: psychologist.google_reviews_data,
            video_url: psychologist.video_url,
            video_poster_url: psychologist.video_poster_url,
            video_duration: psychologist.video_duration,
            video_title: psychologist.video_title,
            show_public_availability: psychologist.show_public_availability !== false
        });

    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            // Mapeia o campo técnico para uma mensagem amigável
            const field = error.fields ? Object.keys(error.fields)[0] : 'desconhecido';
            let userMessage = 'Este dado já está em uso por outra conta.';
            if (field === 'slug') {
                userMessage = 'Este link personalizado já está em uso. Por favor, escolha outro.';
            } else if (field === 'crp') {
                userMessage = 'Este CRP já está cadastrado em outra conta.';
            } else if (field === 'cpf') {
                userMessage = 'Este CPF já está cadastrado em outra conta.';
            } else if (field === 'email') {
                userMessage = 'Este e-mail já está em uso por outra conta.';
            }
            return res.status(400).json({ error: userMessage });
        }
        if (error.name === 'SequelizeValidationError') {
            const userMessage = error.errors.map(e => e.message).join(', ');
            return res.status(400).json({ error: userMessage });
        }
        res.status(500).json({ error: 'Erro ao atualizar perfil' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/psychologists/me/optimize-bio
// Descrição: Reescreve a biografia usando IA
// ----------------------------------------------------------------------
exports.optimizeBio = async (req, res) => {
    try {
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(401).json({ error: 'Não autorizado.' });
        }
        
        const { bio, temas_atuacao, abordagens_tecnicas } = req.body;
        
        if (!bio || bio.trim().length < 15) {
            return res.status(400).json({ error: 'Escreva pelo menos um rascunho de 15 caracteres para a IA poder trabalhar.' });
        }
        
        const psychologist = await db.Psychologist.findByPk(req.psychologist.id);
        if (!psychologist) return res.status(404).json({ error: 'Psicólogo não encontrado.' });

        // Junta as especialidades para dar contexto à IA
        const especialidadesArr = [];
        if (Array.isArray(temas_atuacao)) especialidadesArr.push(...temas_atuacao);
        if (Array.isArray(abordagens_tecnicas)) especialidadesArr.push(...abordagens_tecnicas);
        const especialidadesStr = especialidadesArr.join(', ');

        const optimizedBio = await seoService.optimizeBio(bio, psychologist.nome, especialidadesStr);
        
        res.status(200).json({ optimizedBio });
    } catch (error) {
        console.error('Erro ao otimizar bio com IA:', error);
        res.status(500).json({ error: 'Erro interno ao gerar biografia otimizada.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/psychologists/me/welcome-seen
// Descrição: Marca que o psicólogo já viu o modal de boas vindas
// ----------------------------------------------------------------------
exports.markWelcomeAsSeen = async (req, res) => {
    try {
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(401).json({ error: 'Não autorizado.' });
        }
        await db.Psychologist.update({ hasSeenWelcome: true }, { where: { id: req.psychologist.id } });
        res.status(200).json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Erro interno ao marcar boas-vindas.' });
    }
};

exports.markConfettiAsSeen = async (req, res) => {
    try {
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(401).json({ error: 'Não autorizado.' });
        }
        const psi = await db.Psychologist.findByPk(req.psychologist.id);
        if (psi) {
            const badges = psi.badges || {};
            badges.hasSeenConfetti = true;
            await db.Psychologist.update({ badges }, { where: { id: req.psychologist.id } });
        }
        res.status(200).json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Erro interno.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/psychologists/me/gmb-modal-seen
// Descrição: Marca que o psicólogo já viu/recebeu o modal de novidade do Google Meu Negócio
// ----------------------------------------------------------------------
exports.markGmbModalAsSeen = async (req, res) => {
    try {
        const psychologistId = req.psychologist?.id || req.user?.id;
        if (!psychologistId) {
            return res.status(401).json({ error: 'Não autorizado.' });
        }
        await db.Psychologist.update({ has_seen_gmb_modal: true }, { where: { id: psychologistId } });
        res.status(200).json({ success: true });
    } catch (error) {
        console.error('Erro ao marcar modal GMB como visto:', error);
        res.status(500).json({ error: 'Erro interno ao salvar status do modal.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/psychologists/me/pricing-notice-status
// Descrição: Registra "Ok, entendi" (não mostrar mais) ou "Ver depois" (adiar 24h)
//            para o modal agendado de 01/12 a 31/12 sobre os valores de janeiro/2027.
// ----------------------------------------------------------------------
exports.savePricingNoticeStatus = async (req, res) => {
    try {
        const psychologistId = req.psychologist?.id || req.user?.id;
        if (!psychologistId) {
            return res.status(401).json({ error: 'Não autorizado.' });
        }

        const { action } = req.body || {};
        if (!['acknowledged', 'later'].includes(action)) {
            return res.status(400).json({ error: 'Ação inválida. Use "acknowledged" ou "later".' });
        }

        await db.sequelize.query('ALTER TABLE "Psychologists" ADD COLUMN IF NOT EXISTS "pricing_notice_jan27_status" VARCHAR(32);').catch(() => {});
        await db.sequelize.query('ALTER TABLE "Psychologists" ADD COLUMN IF NOT EXISTS "pricing_notice_jan27_snooze_until" TIMESTAMPTZ;').catch(() => {});

        const snoozeUntil = action === 'later'
            ? new Date(Date.now() + 24 * 60 * 60 * 1000)
            : null;

        const updatedRows = await db.sequelize.query(
            `UPDATE "Psychologists"
             SET "pricing_notice_jan27_status" = :action,
                 "pricing_notice_jan27_snooze_until" = :snoozeUntil,
                 "updatedAt" = NOW()
             WHERE "id" = :id AND "deletedAt" IS NULL
             RETURNING "id", "pricing_notice_jan27_status", "pricing_notice_jan27_snooze_until"`,
            {
                replacements: {
                    action,
                    snoozeUntil,
                    id: psychologistId
                },
                type: db.sequelize.QueryTypes.SELECT
            }
        );

        if (!updatedRows || updatedRows.length === 0) {
            return res.status(404).json({ error: 'Psicólogo não encontrado para salvar preferência do comunicado.' });
        }

        const saved = updatedRows[0];
        return res.status(200).json({
            success: true,
            pricing_notice_jan27_status: saved.pricing_notice_jan27_status,
            pricing_notice_jan27_snooze_until: saved.pricing_notice_jan27_snooze_until
                ? new Date(saved.pricing_notice_jan27_snooze_until).toISOString()
                : null
        });
    } catch (error) {
        console.error('Erro ao salvar status do modal de aviso de valores:', error);
        return res.status(500).json({ error: 'Erro interno ao salvar preferência do aviso.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/psychologists/me/optimize-article
// Descrição: Otimiza um rascunho de artigo do psicólogo
// ----------------------------------------------------------------------
exports.optimizeArticle = async (req, res) => {
    try {
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(401).json({ error: 'Não autorizado.' });
        }
        
        const { title, content } = req.body;
        
        if (!content || content.replace(/<[^>]*>?/gm, '').trim().length < 30) {
            return res.status(400).json({ error: 'Escreva um rascunho maior para a IA otimizar.' });
        }
        
        const psychologist = await db.Psychologist.findByPk(req.psychologist.id);
        if (!psychologist) return res.status(404).json({ error: 'Psicólogo não encontrado.' });

        const especialidadesStr = [...(psychologist.temas_atuacao || []), ...(psychologist.abordagens_tecnicas || [])].join(', ');

        const optimized = await seoService.optimizeArticle(psychologist.nome, especialidadesStr, title, content);
        
        res.status(200).json(optimized);
    } catch (error) {
        console.error('Erro ao otimizar artigo:', error);
        res.status(500).json({ error: 'Erro interno ao otimizar artigo.' });
    }
};

// ----------------------------------------------------------------------
// Rota: PUT /api/psychologists/me/password
// ----------------------------------------------------------------------
exports.updatePsychologistPassword = async (req, res) => {
    try {
        const { senha_atual, nova_senha } = req.body;

        if (!senha_atual || !nova_senha) {
            return res.status(400).json({ error: 'Todos os campos de senha são obrigatórios.' });
        }

        const psychologistWithPassword = await db.Psychologist.findByPk(req.psychologist.id);

        const isMatch = await bcrypt.compare(senha_atual, psychologistWithPassword.senha);
        if (!isMatch) {
            return res.status(401).json({ error: 'A senha atual está incorreta.' });
        }

        psychologistWithPassword.senha = await bcrypt.hash(nova_senha, 10);
        await psychologistWithPassword.save();

        res.status(200).json({ message: 'Senha alterada com sucesso!' });
    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

// ----------------------------------------------------------------------
// Rota: PUT /api/psychologists/me/complete-profile
// ----------------------------------------------------------------------
exports.completeSocialProfile = async (req, res) => {
    try {
        const psychologist = req.psychologist;

        if (!psychologist) {
            return res.status(404).json({ error: 'Psicólogo não encontrado ou não autenticado.' });
        }

        if (psychologist.crp) {
            return res.status(400).json({ error: 'Este perfil já está completo.' });
        }

        const { crp, telefone } = req.body;

        if (!crp) {
            return res.status(400).json({ error: 'O número do CRP é obrigatório.' });
        }

        await psychologist.update({
            crp,
            telefone,
            status: 'active' 
        });

        res.status(200).json({ message: 'Perfil completado com sucesso!' });
    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

// ----------------------------------------------------------------------
// Rota: GET /api/psychologists/me/unread-count
// ----------------------------------------------------------------------
exports.getUnreadMessageCount = async (req, res) => {
    try {
        const psychologistId = req.psychologist.id;

        const count = await db.Message.count({
            where: { 
                recipientId: psychologistId, 
                recipientType: 'psychologist',
                isRead: false 
            }
        });
        res.status(200).json({ count });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao buscar contagem de mensagens.' });
    }
};

exports.updateProfilePhoto = async (req, res) => {
    try {
        // 1. Validação
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(401).json({ error: 'Não autorizado, psicólogo não identificado.' });
        }
        if (!req.file) {
            return res.status(400).json({ error: 'Nenhum arquivo de imagem foi enviado.' });
        }

        const psychologistToUpdate = await db.Psychologist.findByPk(req.psychologist.id);
        if (!psychologistToUpdate) {
            return res.status(404).json({ error: 'Psicólogo não encontrado no banco de dados.' });
        }

        // 2. Upload para o Cloudinary via Stream
        const fotoUrl = await new Promise((resolve, reject) => {
            const uploadStream = cloudinary.uploader.upload_stream(
                {
                    folder: 'yelo/profiles', // Pasta no Cloudinary
                    public_id: `profile-${psychologistToUpdate.id}`, // ID fixo para substituir a foto antiga
                    overwrite: true,
                    transformation: [
                        { width: 800, height: 800, crop: 'fill', gravity: 'face' }, // Resolução maior para evitar embaçamento
                        { quality: 'auto:best' }, // Prioriza qualidade da imagem em vez de máxima compressão
                        { fetch_format: 'auto' } // Converte para WebP/AVIF se o navegador suportar
                    ]
                },
                (error, result) => {
                    if (error) reject(error);
                    else resolve(result.secure_url);
                }
            );
            uploadStream.end(req.file.buffer);
        });

        // 3. Atualiza o banco com a URL segura do Cloudinary
        await psychologistToUpdate.update({ fotoUrl });

        // --- GAMIFICATION HOOK (BADGE AUTÊNTICO) ---
        await gamificationService.checkProfileCompletion(psychologistToUpdate.id);

        // 5. Resposta
        res.status(200).json({
            message: 'Foto atualizada com sucesso!',
            fotoUrl: fotoUrl
        });

    } catch (error) {
        if (error && error.message && (error.message.includes('format') || error.message.includes('invalid') || error.message.includes('supported') || error.message.includes('corrupt') || error.message.includes('image'))) {
            return res.status(400).json({ error: 'Formato ou conteúdo de arquivo de imagem inválido.' });
        }
        res.status(500).json({ error: 'Erro interno no servidor ao fazer upload da foto.' });
    }
};

// ----------------------------------------------------------------------
// Rota: GET /api/psychologists/me/video-signature (Upload Direto Assinado Cloudinary)
// ----------------------------------------------------------------------
exports.getPresentationVideoSignature = async (req, res) => {
    try {
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(401).json({ error: 'Não autorizado.' });
        }
        const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
        const apiKey = process.env.CLOUDINARY_API_KEY;
        const apiSecret = process.env.CLOUDINARY_API_SECRET;
        if (!cloudName || !apiKey || !apiSecret) {
            return res.status(500).json({ error: 'Serviço de mídia não configurado.' });
        }

        const timestamp = Math.round(Date.now() / 1000);
        const folder = 'yelo/reels';
        const publicId = `reel-${req.psychologist.id}`;

        const paramsToSign = {
            folder,
            invalidate: 'true',
            overwrite: 'true',
            public_id: publicId,
            timestamp
        };
        const signature = cloudinary.utils.api_sign_request(paramsToSign, apiSecret);

        return res.status(200).json({
            cloudName,
            apiKey,
            signature,
            timestamp,
            folder,
            publicId,
            overwrite: 'true',
            invalidate: 'true'
        });
    } catch (error) {
        console.error('Erro ao gerar assinatura de vídeo:', error);
        return res.status(500).json({ error: 'Erro ao preparar upload do vídeo.' });
    }
};

// ----------------------------------------------------------------------
// Rota: PUT /api/psychologists/me/video (Confirma metadados pós-upload direto)
// ----------------------------------------------------------------------
exports.savePresentationVideoMetadata = async (req, res) => {
    try {
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(401).json({ error: 'Não autorizado.' });
        }

        const psychologistToUpdate = await db.Psychologist.findByPk(req.psychologist.id);
        if (!psychologistToUpdate) {
            return res.status(404).json({ error: 'Psicólogo não encontrado.' });
        }

        const { public_id, video_url, duration, video_title } = req.body || {};
        const expectedPublicId = `yelo/reels/reel-${psychologistToUpdate.id}`;
        const cloudName = process.env.CLOUDINARY_CLOUD_NAME;

        if (public_id !== expectedPublicId) {
            return res.status(400).json({ error: 'Identificador de vídeo inválido para esta conta.' });
        }
        if (typeof video_url !== 'string' || !video_url.startsWith(`https://res.cloudinary.com/${cloudName}/video/upload/`)) {
            return res.status(400).json({ error: 'URL de vídeo inválida.' });
        }

        const parsedDuration = Number(duration) || null;
        if (parsedDuration && parsedDuration > 95) {
            await cloudinary.uploader.destroy(expectedPublicId, { resource_type: 'video', invalidate: true }).catch(() => {});
            return res.status(400).json({ error: 'O vídeo deve ter no máximo 90 segundos (ideal para conversão: 30s a 60s).' });
        }

        const optimizedDeliveryUrl = cloudinary.url(expectedPublicId, {
            resource_type: 'video',
            format: 'mp4',
            secure: true,
            transformation: [
                { width: 720, height: 1280, crop: 'limit' },
                { quality: 'auto:good' },
                { video_codec: 'auto' }
            ]
        });

        const posterUrl = cloudinary.url(expectedPublicId, {
            resource_type: 'video',
            format: 'jpg',
            secure: true,
            transformation: [
                { start_offset: parsedDuration && parsedDuration >= 2 ? '1' : '0', width: 720, height: 1280, crop: 'limit', quality: 'auto:good' }
            ]
        });

        const cleanTitle = typeof video_title === 'string'
            ? video_title.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 140)
            : psychologistToUpdate.video_title;

        await psychologistToUpdate.update({
            video_url: optimizedDeliveryUrl || video_url,
            video_poster_url: posterUrl,
            video_duration: parsedDuration ? Math.round(parsedDuration) : null,
            video_public_id: expectedPublicId,
            video_title: cleanTitle || null
        });

        return res.status(200).json({
            message: 'Vídeo de apresentação salvo com sucesso!',
            video_url: optimizedDeliveryUrl || video_url,
            video_poster_url: posterUrl,
            video_duration: parsedDuration ? Math.round(parsedDuration) : null,
            video_title: cleanTitle || null
        });
    } catch (error) {
        console.error('Erro ao salvar metadados do vídeo:', error);
        return res.status(500).json({ error: 'Erro interno ao finalizar publicação do vídeo.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/psychologists/me/video (Apresentação estilo Reels - Fallback Server)
// ----------------------------------------------------------------------
exports.uploadPresentationVideo = async (req, res) => {
    const tempPath = req.file?.path;
    try {
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(401).json({ error: 'Não autorizado, psicólogo não identificado.' });
        }
        if (!tempPath) {
            return res.status(400).json({ error: 'Nenhum arquivo de vídeo foi enviado.' });
        }

        const psychologistToUpdate = await db.Psychologist.findByPk(req.psychologist.id);
        if (!psychologistToUpdate) {
            return res.status(404).json({ error: 'Psicólogo não encontrado no banco de dados.' });
        }

        const publicId = `reel-${psychologistToUpdate.id}`;
        const uploadResult = await cloudinary.uploader.upload(tempPath, {
            resource_type: 'video',
            folder: 'yelo/reels',
            public_id: publicId,
            overwrite: true,
            invalidate: true,
            transformation: [
                { width: 720, height: 1280, crop: 'limit' },
                { quality: 'auto:good' },
                { fetch_format: 'mp4' }
            ]
        });

        const parsedDuration = Number(uploadResult.duration) || Number(req.body?.duration) || null;
        if (parsedDuration && parsedDuration > 95) {
            await cloudinary.uploader.destroy(uploadResult.public_id, { resource_type: 'video', invalidate: true }).catch(() => {});
            return res.status(400).json({ error: 'O vídeo deve ter no máximo 90 segundos. O ideal para conversão é entre 30s e 60s.' });
        }

        const posterUrl = cloudinary.url(uploadResult.public_id, {
            resource_type: 'video',
            format: 'jpg',
            secure: true,
            transformation: [
                { start_offset: parsedDuration && parsedDuration >= 2 ? '1' : '0', width: 720, height: 1280, crop: 'limit', quality: 'auto:good' }
            ]
        });

        const cleanTitle = typeof req.body?.video_title === 'string'
            ? req.body.video_title.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 140)
            : psychologistToUpdate.video_title;

        await psychologistToUpdate.update({
            video_url: uploadResult.secure_url,
            video_poster_url: posterUrl,
            video_duration: parsedDuration ? Math.round(parsedDuration) : null,
            video_public_id: uploadResult.public_id,
            video_title: cleanTitle || null
        });

        return res.status(200).json({
            message: 'Vídeo de apresentação salvo com sucesso!',
            video_url: uploadResult.secure_url,
            video_poster_url: posterUrl,
            video_duration: parsedDuration ? Math.round(parsedDuration) : null,
            video_title: cleanTitle || null
        });
    } catch (error) {
        console.error('Erro no upload de vídeo de apresentação:', error);
        return res.status(500).json({ error: 'Erro interno ao processar o vídeo. Tente um arquivo MP4/MOV menor.' });
    } finally {
        if (tempPath) {
            await fs.unlink(tempPath).catch(() => {});
        }
    }
};

// ----------------------------------------------------------------------
// Rota: DELETE /api/psychologists/me/video
// ----------------------------------------------------------------------
exports.deletePresentationVideo = async (req, res) => {
    try {
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(401).json({ error: 'Não autorizado.' });
        }

        const psychologistToUpdate = await db.Psychologist.findByPk(req.psychologist.id);
        if (!psychologistToUpdate) {
            return res.status(404).json({ error: 'Psicólogo não encontrado.' });
        }

        const publicId = psychologistToUpdate.video_public_id || `yelo/reels/reel-${psychologistToUpdate.id}`;
        await cloudinary.uploader.destroy(publicId, { resource_type: 'video', invalidate: true }).catch((err) => {
            console.warn('Aviso ao remover vídeo no Cloudinary:', err?.message);
        });

        await psychologistToUpdate.update({
            video_url: null,
            video_poster_url: null,
            video_duration: null,
            video_public_id: null,
            video_title: null
        });

        return res.status(200).json({
            success: true,
            message: 'Vídeo de apresentação removido com sucesso.',
            video_url: null,
            video_poster_url: null,
            video_duration: null,
            video_title: null
        });
    } catch (error) {
        console.error('Erro ao excluir vídeo de apresentação:', error);
        return res.status(500).json({ error: 'Erro interno ao remover o vídeo.' });
    }
};


// ----------------------------------------------------------------------
// Rota: DELETE /api/psychologists/me (BLINDADA CONTRA COBRANÇA INDEVIDA)
// ----------------------------------------------------------------------
exports.deletePsychologistAccount = subscriptionController.deletePsychologistAccount;

// ----------------------------------------------------------------------
// Rota: GET /api/psychologists/me/qna-unanswered-count (NOVA ROTA)
// Descrição: Busca a contagem de perguntas da comunidade que o psicólogo logado ainda não respondeu.
// ----------------------------------------------------------------------
exports.getUnansweredQuestionsCount = async (req, res) => {
    try {
        if (!req.psychologist || !req.psychologist.id) return res.status(200).json({ count: 0 });
        
        const psychologistId = req.psychologist.id;

        // Prevenção: Garante que as tabelas existem antes de buscar
        if (!db.Question || !db.Answer || !db.Answer.findAll || !db.Question.count) {
            return res.status(200).json({ count: 0 });
        }

        // 1. Pega os IDs de todas as perguntas que este psicólogo JÁ respondeu
        const answeredQuestionIds = await db.Answer.findAll({
            where: { psychologistId: psychologistId },
            attributes: ['questionId'],
            raw: true
        }).catch(() => []);
        
        const answeredIds = answeredQuestionIds.map(a => a.questionId);

        // 1.5. Pega os IDs de todas as perguntas que este psicólogo IGNOROU
        const ignoredQuestionIds = await db.QuestionIgnore ? await db.QuestionIgnore.findAll({
            where: { psychologistId: psychologistId },
            attributes: ['questionId'],
            raw: true
        }).catch(() => []) : [];
        
        const ignoredIds = ignoredQuestionIds.map(a => a.questionId);
        
        const excludedIds = [...new Set([...answeredIds, ...ignoredIds])];

        // 2. Conta todas as perguntas que estão 'approved' ou 'answered'
        //    E que NÃO ESTÃO na lista de perguntas já respondidas ou ignoradas por este psicólogo
        const whereClause = {
            status: { [Op.in]: ['approved', 'answered'] }
        };

        if (excludedIds.length > 0) {
            whereClause.id = { [Op.notIn]: excludedIds };
        }

        const count = await db.Question.count({
            where: whereClause
        }).catch(() => 0);

        res.status(200).json({ count });

    } catch (error) {
        // Em vez de retornar 500 e poluir o console, retorna 0 silenciosamente
        res.status(200).json({ count: 0 });
    }
};

// ----------------------------------------------------------------------
// Rota: GET /api/my-patients (Para evitar erro 500 no dashboard)
// ----------------------------------------------------------------------
exports.getMyPatients = async (req, res) => {
    try {
        if (!req.psychologist || !req.psychologist.id) {
            return res.status(200).json([]);
        }
        // Como os modelos variam, garantimos um retorno vazio e seguro
        // se a lógica de consultas do psicólogo não estiver finalizada.
        if (!db.Appointment) {
            return res.status(200).json([]);
        }
        // Pode implementar a busca real de pacientes aqui no futuro.
        res.status(200).json([]);
    } catch (error) {
        res.status(200).json([]);
    }
};
// ... (código existente) ...

/**
 * Salva a pesquisa de saída do Psicólogo
 */
exports.saveExitSurvey = async (req, res) => {
    try {
        const { motivo, avaliacao, sugestao, psiId } = req.body;
        // Tenta pegar o ID do psi logado (se o middleware de auth estiver ativo)
        let psychologistId = null;
        if (req.user && req.user.id) psychologistId = req.user.id;
        else if (req.psychologist && req.psychologist.id) psychologistId = req.psychologist.id;
        else if (psiId) psychologistId = psiId; // Fallback para a página pública

        await db.sequelize.query(`
            INSERT INTO "ExitSurveys" ("psychologistId", "motivo", "avaliacao", "sugestao", "createdAt", "updatedAt")
            VALUES (:uid, :mot, :aval, :sug, NOW(), NOW())
        `, {
            replacements: { 
                uid: psychologistId, 
                mot: motivo, 
                aval: avaliacao ? parseInt(avaliacao) : null, 
                sug: sugestao 
            },
            type: db.sequelize.QueryTypes.INSERT
        });

        // --- NOVO: NOTIFICA O ADMIN POR E-MAIL ---
        try {
            let psiName = 'Anônimo ou Desconhecido';
            if (psychologistId) {
                const psi = await db.Psychologist.findByPk(psychologistId, { attributes: ['nome'] });
                if (psi) psiName = psi.nome;
            }
            
            const emailService = require('../services/emailService');
            const adminEmail = process.env.EMAIL_SUPPORT || 'oi@yelopsi.com.br';
            const notifHtml = `
                <h3 style="color: #1B4332;">🚨 Novo Feedback de Churn/Saída</h3>
                <p><strong>Profissional:</strong> ${psiName} (ID: ${psychologistId || 'Não rastreado'})</p>
                <p><strong>Nota:</strong> ${avaliacao ? avaliacao + ' estrelas' : 'Não informada'}</p>
                <p><strong>Motivo Principal:</strong> ${motivo || 'Não informado'}</p>
                <div style="background-color: #f3f4f6; padding: 15px; border-left: 4px solid #f59e0b; margin-top: 10px;">
                    <strong>Mensagem/Sugestão:</strong><br/>
                    ${sugestao ? sugestao.replace(/\n/g, '<br>') : '<em>Nenhum comentário adicional escrito.</em>'}
                </div>
            `;
            await emailService.sendEmail(adminEmail, `Feedback Recebido (${psiName})`, notifHtml);
        } catch (notifErr) { console.error("Erro ao notificar admin sobre feedback:", notifErr); }

        res.json({ message: "Feedback salvo." });
    } catch (error) {
        // Não retorna erro 500 para não travar a exclusão da conta
        res.json({ message: "Seguindo..." }); 
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/psychologists/me/cancel-subscription (CORRIGIDO V2)
// ----------------------------------------------------------------------
exports.cancelSubscription = subscriptionController.cancelSubscription;

// ----------------------------------------------------------------------
// Rota: POST /api/psychologists/me/reactivate-subscription
// Descrição: Remove o agendamento de cancelamento no Asaas e mantém o plano ativo.
// ----------------------------------------------------------------------
exports.reactivateSubscription = subscriptionController.reactivateSubscription;

/**
 * Rota: POST /api/psychologists/ai-message-assistant
 * Descrição: Gera uma resposta acolhedora baseada no prompt do psicólogo
 */
exports.generateAiMessageAssistant = async (req, res) => {
    try {
        const { prompt } = req.body;
        if (!prompt) {
            return res.status(400).json({ error: 'O prompt é obrigatório.' });
        }

        const psychologist = req.psychologist;
        if (!psychologist) {
            return res.status(401).json({ error: 'Usuário não autenticado.' });
        }

        const { GoogleGenerativeAI } = require("@google/generative-ai");
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({ model: "gemini-3.1-flash-lite" });

        const systemPrompt = `
Você é um assistente especializado em ajudar psicólogos clínicos a converterem contatos de WhatsApp em pacientes, mantendo uma postura ética, acolhedora e não-vendedora.

DADOS DO SEU PERFIL (PARA PERSONALIZAR A RESPOSTA):
- Nome: ${psychologist.nome}
- Abordagem Técnica: ${psychologist.abordagens_tecnicas ? psychologist.abordagens_tecnicas.join(', ') : 'Não informada'}
- Valor da Sessão: R$ ${psychologist.valor_sessao_numero || 'Não informado'}
- Especialidades: ${psychologist.temas_atuacao ? psychologist.temas_atuacao.join(', ') : 'Clínica Geral'}
- Público Alvo: ${psychologist.publico_alvo ? psychologist.publico_alvo.join(', ') : 'Público Geral'}
- Modalidade: ${psychologist.modalidade ? psychologist.modalidade.join(', ') : 'Online'}
- Resumo da Bio: ${psychologist.bio ? psychologist.bio.substring(0, 300) : 'Não informada'}

O psicólogo enviará um contexto sobre a conversa com um possível paciente.
Sua tarefa é gerar APENAS o texto da mensagem exata que o psicólogo deve copiar e colar no WhatsApp.

REGRAS RIGOROSAS:
1. TRAVA CLÍNICA (MUITO IMPORTANTE): Você é uma ferramenta de conversão e marketing, NÃO um supervisor clínico. Se o psicólogo pedir orientações sobre condução de caso, diagnóstico, testes psicológicos, ou como tratar um transtorno, você DEVE RECUSAR a resposta educadamente. Responda algo como: "Olá! Como assistente de conversão, sou focado em ajudar com vendas e quebra-gelo. Para discussões sobre condução de casos clínicos e diagnósticos, recomendo buscar a sua supervisão técnica."
2. Seja humano, acolhedor e empático no processo de vendas.
3. Não tente ser excessivamente vendedor; o objetivo é reduzir a insegurança do paciente e abrir espaço para o diálogo inicial.
4. Se o assunto for preço, ancore o valor ao cuidado oferecido. Não esconda o preço, mas também não justifique demais.
5. Mantenha a mensagem curta (no máximo 3 parágrafos curtos).
6. Use linguagem natural para o WhatsApp (pode usar 1 ou 2 emojis leves).
7. Não adicione textos de explicação tipo "Aqui está a sua mensagem:" antes ou depois. Responda APENAS o texto que será copiado.

Situação relatada pelo psicólogo: "${prompt}"
`;

        const result = await model.generateContent(systemPrompt);
        const suggestedMessage = result.response.text().trim().replace(/^"|"$/g, '');

        res.status(200).json({ suggestedMessage });

    } catch (error) {
        console.error('Erro em generateAiMessageAssistant:', error);
        res.status(500).json({ error: 'Erro ao gerar mensagem com IA.', details: error.message });
    }
};

/**
 * Sincroniza avaliações do Google Meu Negócio / Google Maps
 */
exports.syncGoogleReviews = async (req, res) => {
    try {
        const psychologistId = req.psychologist?.id || req.user?.id;
        const psychologist = await db.Psychologist.findByPk(psychologistId);
        if (!psychologist) {
            return res.status(404).json({ error: 'Psicólogo não encontrado.' });
        }

        const { google_business_url, google_place_id } = req.body;
        const targetUrl = google_business_url !== undefined ? (google_business_url ? google_business_url.trim() : '') : (psychologist.google_business_url || '');
        const targetPlaceId = google_place_id !== undefined ? (google_place_id ? google_place_id.trim() : '') : (psychologist.google_place_id || '');

        // Se ambos estiverem vazios, desconecta e limpa as avaliações no banco
        if (!targetUrl && !targetPlaceId) {
            await psychologist.update({
                google_business_url: null,
                google_place_id: null,
                google_reviews_data: null
            });
            return res.json({
                success: true,
                disconnected: true,
                message: 'Google Meu Negócio desconectado com sucesso.',
                google_reviews_data: null,
                google_business_url: null,
                google_place_id: null
            });
        }

        const syncResult = await GoogleBusinessService.syncReviews({
            googleUrl: targetUrl,
            placeId: targetPlaceId,
            psychologistName: psychologist.nome,
            psychologistCity: psychologist.cidade,
            psychologistRazaoSocial: psychologist.razao_social
        });

        if (!syncResult || !syncResult.success) {
            return res.status(400).json({ error: syncResult?.error || 'Não foi possível sincronizar as avaliações do Google.' });
        }

        // Atualiza os campos no banco com os dados oficiais validados
        await psychologist.update({
            google_business_url: targetUrl || syncResult.place_url,
            google_place_id: syncResult.place_id || targetPlaceId,
            google_reviews_data: syncResult,
            has_seen_gmb_modal: true
        });

        const hasReviews = syncResult.reviews && syncResult.reviews.length > 0;
        const successMsg = hasReviews
            ? `Perfil verificado! ${syncResult.reviews.length} avaliação(ões) sincronizada(s) com sucesso.`
            : 'Perfil verificado com sucesso! (Ainda não há avaliações cadastradas no Google para este local).';

        return res.json({
            success: true,
            message: successMsg,
            google_reviews_data: syncResult,
            google_business_url: targetUrl || syncResult.place_url,
            google_place_id: syncResult.place_id || targetPlaceId
        });
    } catch (err) {
        console.error('Erro ao sincronizar avaliações do Google:', err);
        return res.status(500).json({ error: 'Erro interno ao sincronizar avaliações.' });
    }
};