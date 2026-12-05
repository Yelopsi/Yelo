// Arquivo: backend/routes/psychologistRoutes.js (VERSÃO FINAL CORRIGIDA)

const express = require('express');
const db = require('../models'); // Adicionado para acesso ao banco
const { Op } = require('sequelize'); // Adicionado para queries complexas
const jwt = require('jsonwebtoken'); // Adicionado para validação segura do modal
const router = express.Router();
const psychologistController = require('../controllers/psychologistController');
const psiAuthController = require('../controllers/psiAuthController');
const psiWaitlistController = require('../controllers/psiWaitlistController');
const matchController = require('../controllers/matchController');
const psiDashboardController = require('../controllers/psiDashboardController');
const whatsappClickController = require('../controllers/whatsappClickController');
const { protect, admin } = require('../middlewares/authMiddleware');
const { uploadProfilePhoto, uploadCrpDocument, magicBytesValidator, uploadPresentationVideo, videoMagicBytesValidator } = require('../middlewares/upload');
const { authLimiter, emailSpamLimiter, registerLimiter, matchLimiter, clickLimiter } = require('../middlewares/rateLimiters');
const PaymentStateService = require('../services/paymentStateService');

// ===============================================
// ROTAS PÚBLICAS (Não exigem login)
// ===============================================
router.post('/register', registerLimiter, psiAuthController.registerPsychologist);
router.post('/login', authLimiter, psiAuthController.loginPsychologist);
router.post('/check-demand', psiWaitlistController.checkDemand);
router.post('/add-to-waitlist', emailSpamLimiter, psiWaitlistController.addToWaitlist);
router.get('/showcase', matchController.getShowcasePsychologists);
router.get('/slug/:slug', matchController.getProfileBySlug);
router.post('/match', matchLimiter, matchController.getAnonymousMatches); 
router.get('/:id/reviews', matchController.getPsychologistReviews);
router.get('/platform-updates', (req, res) => {
    try {
        const { getPsychologistGroupedEditions, getPsychologistChangelog, getChangelogETag } = require('../services/changelogSyncService');
        const etag = getChangelogETag();
        if (etag) {
            res.setHeader('ETag', etag);
            res.setHeader('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
            if (req.headers['if-none-match'] === etag) {
                return res.status(304).end();
            }
        }
        const editions = getPsychologistGroupedEditions();
        const updates = getPsychologistChangelog();
        res.json({ success: true, editions, updates });
    } catch (err) {
        console.error("Erro ao carregar novidades da plataforma:", err);
        res.status(500).json({ error: 'Erro ao carregar novidades.' });
    }
});

// Rota para SOLICITAR o envio do e-mail de redefinição (PÚBLICA)
router.post('/forgot-password', emailSpamLimiter, psiAuthController.requestPasswordReset);

// Rota para o usuário ENVIAR a nova senha com o token (PÚBLICA)
router.post('/reset-password/:token', psiAuthController.resetPassword); 

// Rotas de Tracking/Analytics de Conversão (PÚBLICAS)
router.post('/:slug/whatsapp-click', clickLimiter, psiDashboardController.incrementWhatsappClick);
router.post('/:id/appearance', psiDashboardController.incrementProfileAppearance);
router.post('/public/whatsapp-click-log', clickLimiter, whatsappClickController.registerClick);

// ===============================================
// ROTAS PROTEGIDAS (Exigem login)
// ===============================================

// Interceptor: Escudo de Titânio - Remove qualquer token estruturalmente inválido
// forçando o middleware 'protect' a usar o Cookie HttpOnly de verdade.
router.use((req, res, next) => {
    const isValidJWT = (t) => typeof t === 'string' && t.split('.').length === 3;

    // 1. Limpa cabeçalho Authorization
    if (req.headers.authorization) {
        const tokenStr = req.headers.authorization.replace('Bearer ', '').trim();
        if (!isValidJWT(tokenStr)) {
            delete req.headers.authorization;
        }
    }
    
    // 2. Limpa query param (Se o frontend enviou na URL ?token=null)
    if (req.query && req.query.token) {
        if (!isValidJWT(String(req.query.token))) delete req.query.token;
    }

    // 3. Limpa body param (Se o frontend enviou no corpo do POST)
    if (req.body && req.body.token) {
        if (!isValidJWT(String(req.body.token))) delete req.body.token;
    }

    next();
});

// ===============================================
// BYPASS SEGURO: Modal do WhatsApp
// ===============================================
// Middleware exclusivo que não crasha o servidor (evita o Erro 500 jwt malformed)
// garantindo que o frontend carregue normalmente mesmo com tokens corrompidos.
const safeProtect = async (req, res, next) => {
    try {
        const isMobileClient = req.headers['x-yelo-client'] === 'mobile';
        let bearerToken = null;
        if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
            const candidate = req.headers.authorization.split(' ')[1];
            if (candidate && candidate !== 'cookie_auth_active' && candidate !== 'null' && candidate !== 'undefined') {
                bearerToken = candidate;
            }
        }
        const cookieToken = (req.cookies && req.cookies.token && req.cookies.token !== 'cookie_auth_active')
            ? req.cookies.token
            : null;

        const tokenCandidates = isMobileClient
            ? [bearerToken, cookieToken].filter(Boolean)
            : [cookieToken, bearerToken].filter(Boolean);

        if (tokenCandidates.length === 0) {
            return res.status(401).json({ error: 'Token ausente ou inválido.' });
        }

        let decoded = null;
        for (const candidateToken of tokenCandidates) {
            try {
                decoded = jwt.verify(candidateToken, process.env.JWT_SECRET);
                if (decoded) break;
            } catch (verifyErr) {}
        }

        if (!decoded) {
            return res.status(401).json({ error: 'Token inválido ou expirado.' });
        }

        // Busca dados completos do psicólogo no banco (necessário para os controllers)
        let user = null;
        const userType = decoded.type || decoded.role;

        if (userType === 'admin') {
            // Admin: tenta na tabela de Psicólogos primeiro
            try {
                user = await db.Psychologist.findByPk(decoded.id, { attributes: { exclude: ['senha'] } });
            } catch(e) {}
            if (!user || !user.isAdmin) {
                try {
                    const [adminResults] = await db.sequelize.query('SELECT * FROM "Admins" WHERE id = :id', { replacements: { id: decoded.id } });
                    if (adminResults[0]) user = { id: adminResults[0].id, nome: adminResults[0].nome, email: adminResults[0].email, isAdmin: true };
                } catch(e) {}
            }
        } else {
            user = await db.Psychologist.findByPk(decoded.id, { attributes: { exclude: ['senha'] } });

            // Verifica e atualiza expiração do plano (espelhando o protect original)
            if (user && userType === 'psychologist') {
                await PaymentStateService.expirePsychologistIfNeeded(user);
            }
        }

        if (!user) {
            return res.status(401).json({ error: 'Usuário não encontrado.' });
        }

        req.psychologist = user;
        req.user = user;
        req.user.type = userType;
        req.userDecoded = decoded;
        next();
    } catch (error) {
        return res.status(401).json({ error: 'Falha de autenticação. Faça login novamente.' });
    }
};

// Rotas do Feedback do WhatsApp puxadas para cima (Bypass do middleware global)
router.get('/me/pending-whatsapp-feedback', safeProtect, whatsappClickController.getPendingFeedback);
router.get('/me/pending-negotiation-feedback', safeProtect, whatsappClickController.getPendingNegotiations);
router.patch('/me/postpone-negotiation', safeProtect, whatsappClickController.postponeNegotiation);
router.post('/me/whatsapp-feedback', safeProtect, whatsappClickController.submitFeedback);
router.get('/me/contact-history', safeProtect, whatsappClickController.getContactHistory);

// ===============================================
// ROTAS MOBILE-SAFE: Usam safeProtect para aceitar Bearer token
// Essas rotas precisam funcionar tanto com Cookie (web) quanto com Bearer (app)
// ===============================================
router.post('/ai-message-assistant', safeProtect, psychologistController.generateAiMessageAssistant);
router.get('/me/stats', safeProtect, psiDashboardController.getStats);
router.get('/me', safeProtect, psychologistController.getAuthenticatedPsychologistProfile);
router.get('/me/analytics', safeProtect, psiDashboardController.getAnalyticsData);
router.get('/me/announcements', safeProtect, psiDashboardController.getAnnouncements);
router.post('/me/announcements/read-all', safeProtect, psiDashboardController.markAllAnnouncementsAsRead);
router.post('/me/announcements/:avisoId/read', safeProtect, psiDashboardController.markAnnouncementAsRead);
router.get('/me/qna-unanswered-count', safeProtect, psychologistController.getUnansweredQuestionsCount);
router.post('/me/sync-google-reviews', safeProtect, psychologistController.syncGoogleReviews);
router.get('/me/favorites-profile', safeProtect, psiDashboardController.getFavoritesProfile);
router.post('/me/pricing-notice-status', safeProtect, psychologistController.savePricingNoticeStatus);

// O middleware 'protect' é aplicado a TODAS as rotas abaixo desta linha
router.use(protect); 

// Rotas "ME" (do usuário logado) - as principais já registradas acima com safeProtect
// router.get('/me', psychologistController.getAuthenticatedPsychologistProfile); // já registrada
router.put('/me', psychologistController.updatePsychologistProfile);

// Rota para otimizar a bio com IA
router.post('/me/optimize-bio', psychologistController.optimizeBio);
router.post('/me/optimize-article', psychologistController.optimizeArticle);

// Rota para marcar modal de boas-vindas como visto
router.post('/me/welcome-seen', psychologistController.markWelcomeAsSeen);
router.post('/me/confetti-seen', psychologistController.markConfettiAsSeen);
router.post('/me/gmb-modal-seen', safeProtect, psychologistController.markGmbModalAsSeen);

// Dados de Dashboards do Psicólogo
router.get('/me/analytics', psiDashboardController.getAnalyticsData);
router.post('/me/ai-insights', psiDashboardController.getAiInsights);

router.get('/me/announcements', psiDashboardController.getAnnouncements);
router.post('/me/announcements/read-all', psiDashboardController.markAllAnnouncementsAsRead);
router.post('/me/announcements/:avisoId/read', psiDashboardController.markAnnouncementAsRead);

// ROTA DE ESTATÍSTICAS REAIS (KPIs) - Já registrada acima com safeProtect
// router.get('/me/stats', psiDashboardController.getStats);

// Nota: O frontend envia para /me/foto via POST com campo 'foto'. 
// Mantive conforme seu código original, mas verifique se o frontend bate com 'profilePhoto'
router.put('/me/photo', uploadProfilePhoto.single('profilePhoto'), magicBytesValidator, psychologistController.updateProfilePhoto);
router.post('/me/foto', uploadProfilePhoto.single('foto'), magicBytesValidator, psychologistController.updateProfilePhoto); // Rota alternativa para compatibilidade

// Upload / remoção de vídeo de apresentação estilo Reels
const handleVideoUploadMiddleware = (req, res, next) => {
    uploadPresentationVideo.single('video')(req, res, (err) => {
        if (!err) return next();
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ error: 'O vídeo excede o limite de 60 MB. Envie um arquivo menor (ideal: 30s a 60s).' });
        }
        return res.status(400).json({ error: err.message || 'Erro ao receber o arquivo de vídeo.' });
    });
};
router.get('/me/video-signature', psychologistController.getPresentationVideoSignature);
router.put('/me/video', psychologistController.savePresentationVideoMetadata);
router.post('/me/video', handleVideoUploadMiddleware, videoMagicBytesValidator, psychologistController.uploadPresentationVideo);
router.delete('/me/video', psychologistController.deletePresentationVideo);

// router.put('/me/crp-document', uploadCrpDocument.single('crpDocument'), psychologistController.uploadCrpDocument); // Função não existe no controller
router.get('/me/qna-unanswered-count', psychologistController.getUnansweredQuestionsCount);
router.put('/me/password', psychologistController.updatePsychologistPassword);
router.delete('/me', psychologistController.deletePsychologistAccount);
 
// Adicione junto com as rotas protegidas "me"
router.post('/me/cancel-subscription', psychologistController.cancelSubscription);

router.post('/me/link-google', psiAuthController.linkGoogleAccount);

// Cole esta linha junto com as outras rotas (geralmente no final da lista)
router.post('/me/reactivate-subscription', psychologistController.reactivateSubscription);
router.post('/me/platform-review', psiDashboardController.savePlatformReview);

// CORREÇÃO AQUI: Removemos 'authMiddleware' pois 'protect' já está aplicado globalmente acima
router.post('/me/exit-survey', psychologistController.saveExitSurvey);

// Outras rotas protegidas
router.get('/matches', matchLimiter, matchController.getPatientMatches);
router.get('/waiting-list', admin, psiWaitlistController.getWaitingList);
router.post('/waiting-list/invite', admin, psiWaitlistController.inviteFromWaitlist);
router.delete('/waiting-list/:id', admin, psiWaitlistController.deleteFromWaitlist);

// ===============================================
// ROTA PÚBLICA GENÉRICA (DEVE SER A ÚLTIMA)
// ===============================================
router.get('/:id', matchController.getPsychologistProfile);

module.exports = router;