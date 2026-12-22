const express = require('express');
const router = express.Router();
const db = require('../models'); // Importa o banco de dados para operações diretas
const adminController = require('../controllers/adminController');
const adminDashboardController = require('../controllers/adminDashboardController');
const adminCommunityController = require('../controllers/adminCommunityController');
const adminAnalyticsController = require('../controllers/adminAnalyticsController');
const adminGrowthController = require('../controllers/adminGrowthController');
const adminExpenseController = require('../controllers/adminExpenseController');
const reviewController = require('../controllers/reviewController');
const qnaController = require('../controllers/qnaController'); // Importa o controlador de Q&A
const settingsController = require('../controllers/settingsController');
const adminPerformanceController = require('../controllers/adminPerformanceController');
const adminCopilotController = require('../controllers/adminCopilotController');
const adminAdjustmentController = require('../controllers/adminAdjustmentController');
const talentPoolController = require('../controllers/talentPoolController');
const { protect, admin } = require('../middlewares/authMiddleware'); // Corrigido para importar ambos
const { uploadProfilePhoto, magicBytesValidator } = require('../middlewares/upload'); // Importa o Multer unificado
const { adminLimiter } = require('../middlewares/rateLimiters');
const { copilotIdentifyLimiter, copilotRespondLimiter } = require('../middlewares/rateLimiter');

// Rota pública para login do admin
router.post('/login', adminLimiter, adminController.loginAdmin);

// Aplica proteção para garantir que apenas admins logados acessem
router.use(protect);

// >>> ADICIONE ESTE BLOCO AQUI (ANTES DE router.use(admin)) <<<
// Permite que Psicólogos e Admins LEIAM os dados
router.get('/community-event', adminCommunityController.getCommunityEvent);
router.get('/community-resources', adminCommunityController.getCommunityResources);
// >>> FIM DO BLOCO <<<

router.use(admin);

// --- Rotas de Configuração do Sistema (Yelo v2.1) ---
router.get('/settings', settingsController.getSettings);
router.post('/settings', settingsController.updateSettings);
router.get('/roadmap', settingsController.getRoadmapState);
router.put('/roadmap', settingsController.updateRoadmapState);

// --- NOVAS ROTAS DE VERIFICAÇÃO ---
// Busca psicólogos com documentos pendentes de verificação
router.get('/verifications', adminController.getPendingVerifications);
// Modera (aprova/rejeita) um psicólogo
router.put('/psychologists/:id/moderate', adminController.moderatePsychologist);

// Rota para buscar as estatísticas da Visão Geral
router.get('/stats', adminDashboardController.getDashboardStats);

// Rota para liberar 7 dias de teste para todos os usuários inativos/pendentes
router.post('/psychologists/grant-trial-all', adminController.grantTrialToAll);

// Rota para buscar e atualizar os dados do admin logado
router.get('/me', adminController.getAdminData);
router.put('/me', adminController.updateAdminData);

router.put('/me/password', adminController.updateAdminPassword);
router.put('/me/photo', uploadProfilePhoto.single('profilePhoto'), magicBytesValidator, adminController.updateAdminPhoto);

// Rota para buscar todos os psicólogos para a página de gerenciamento
router.get('/psychologists', adminController.getAllPsychologists);
router.get('/psychologists/low-performance', adminPerformanceController.getLowPerformancePsychologists);
router.post('/psychologists/:id/ai-diagnosis', adminPerformanceController.generateAiDiagnosis);
router.post('/psychologists/:id/ai-churn-message', adminPerformanceController.generateAiChurnMessage);
router.post('/psychologists/:id/ai-paid-churn-message', adminPerformanceController.generateAiPaidChurnMessage);
router.post('/psychologists/:id/ai-expiring-trial-message', adminPerformanceController.generateAiExpiringTrialMessage);
router.post('/psychologists/:id/ai-conversion-failure', adminController.generateAiConversionFailure);
// Novas rotas para gerenciar psicólogos
router.get('/psychologists/:id/full-details', adminController.getPsychologistFullDetails); // <--- NOVA ROTA
router.get('/psychologists/:id/analyze', adminController.analyzeProfile);
// --- ROTA PARA SALVAR A MARCAÇÃO DA ANÁLISE NA NUVEM ---
router.put('/psychologists/:id/analyzed', async (req, res) => {
    try {
        const { id } = req.params;
        await db.Psychologist.update(
            { isProfileAnalyzed: true },
            { where: { id } }
        );
        res.json({ success: true, message: 'Status de análise salvo na nuvem.' });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao salvar marcação.' });
    }
});
router.put('/psychologists/:id/status', adminController.updatePsychologistStatus);
router.post('/psychologists/:id/extend-trial', adminController.extendTrialPeriod);
// Rota para ativar/desativar isenção (VIP)
router.patch('/psychologists/:id/vip', adminController.updateVipStatus);
router.delete('/psychologists/:id', adminController.deletePsychologist);
// Rota para EXCLUIR PERMANENTEMENTE um psicólogo (Hard Delete)
router.delete('/psychologists/:id/force', adminController.forceDeletePsychologist);


// Rota para buscar todos os pacientes
router.get('/patients', adminController.getAllPatients);
// Rota para compilar o Dossiê 360º do paciente
router.get('/patients/:id/360', adminController.getPatient360);
// Rota para atualizar status do paciente (suspender/ativar)
router.put('/patients/:id/status', adminController.updatePatientStatus);
// Rota para deletar um paciente específico
router.delete('/patients/:id', adminController.deletePatient);
// Rota para EXCLUIR PERMANENTEMENTE um paciente (Hard Delete)
router.delete('/patients/:id/force', adminController.forceDeletePatient);
// Rota para RESTAURAR um paciente da lixeira
router.put('/patients/:id/restore', adminController.restorePatient);

// Rota para buscar todas as avaliações (reviews)
router.get('/reviews', adminController.getAllReviews);
// Novas rotas para moderação de avaliações
router.get('/reviews/pending', adminController.getPendingReviews);
// CORREÇÃO: Adiciona a rota que faltava para ATUALIZAR o status da avaliação
router.put('/reviews/:id/moderate', adminController.moderateReview);
router.delete('/reviews/:id', adminController.deleteReview);

// --- ROTAS AVALIAÇÕES DA PLATAFORMA (NPS) ---
router.get('/platform-reviews', adminController.getPlatformReviews);
router.put('/platform-reviews/:id/testimonial', adminController.togglePlatformReviewTestimonial);
router.delete('/platform-reviews/:id', adminController.deletePlatformReview);

// --- ROTA DE RETENÇÃO E CHURN (EXIT SURVEYS) ---
router.get('/exit-surveys', adminController.getExitSurveys);



// Rota para buscar os logs do sistema
router.get('/logs', adminDashboardController.getSystemLogs);

// Rotas do Histórico de Alterações do Sistema (Changelog)
router.get('/system-changelog', adminController.getSystemChangelog);
router.post('/system-changelog', adminController.addSystemChangelogEntry);
router.put('/system-changelog/:id', adminController.updateSystemChangelogEntry);
router.delete('/system-changelog/:id', adminController.deleteSystemChangelogEntry);
router.post('/system-changelog/:id/toggle-psi', adminController.togglePsiChangelogVisibility);
router.post('/system-changelog/:id/ai-suggest', adminController.generateAiChangelogPsiCopy);
router.post('/system-changelog/sync', adminController.syncSystemChangelogWithGit);

// Rotas do Copilot de Atendimento WhatsApp AI
router.post('/copilot/identify', copilotIdentifyLimiter, adminCopilotController.identifyFromChat);
router.post('/copilot/respond', copilotRespondLimiter, adminCopilotController.generateResponse);
router.get('/copilot/history', adminCopilotController.getHistory);
router.get('/copilot/conversations/:id', adminCopilotController.getConversationById);
router.post('/copilot/feedback', adminCopilotController.submitFeedback);
router.post('/copilot/diagnose', copilotIdentifyLimiter, adminCopilotController.runDiagnosis);
router.post('/copilot/backlog-draft', adminCopilotController.createBacklogDraft);
router.get('/copilot/collective-insights', adminCopilotController.getCollectiveInsights);
router.get('/copilot/search-psychologists', copilotIdentifyLimiter, adminCopilotController.searchPsychologists);
router.get('/copilot/followups', adminCopilotController.listFollowUps);
router.post('/copilot/followups', adminCopilotController.createFollowUp);
router.patch('/copilot/followups/:id', adminCopilotController.updateFollowUp);
router.post('/copilot/followups/:id/ai-message', copilotRespondLimiter, adminCopilotController.generateFollowUpMessage);

// Rotas da Central de Ajustes & Backlog Inteligente (Notion Flow)
router.get('/adjustments', adminAdjustmentController.getAdjustments);
router.post('/adjustments', adminAdjustmentController.createAdjustment);
router.post('/adjustments/upload-screenshot', uploadProfilePhoto.single('screenshot'), magicBytesValidator, adminAdjustmentController.uploadScreenshot);
router.post('/adjustments/preview', adminAdjustmentController.previewCategorization);
router.put('/adjustments/:id', adminAdjustmentController.updateAdjustment);
router.patch('/adjustments/:id/status', adminAdjustmentController.toggleStatus);
router.delete('/adjustments/:id', adminAdjustmentController.deleteAdjustment);

// Rota para dados de gráficos
router.get('/charts/new-users', adminDashboardController.getNewUsersPerMonth);
router.get('/charts/clicks-growth', adminDashboardController.getClicksGrowthChart);

// Rota de Relatórios
router.get('/reports/charts', protect, admin, adminDashboardController.getDetailedReports);

// Rota para dados financeiros
router.get('/financials', adminDashboardController.getFinancials);
router.get('/founder-metrics', adminDashboardController.getFounderMetrics);
router.post('/founder-metrics/billing-sent/:id', adminDashboardController.markBillingSent);
router.post('/founder-goals', adminDashboardController.saveFounderGoals);

// Rota para indicadores dos questionários
// router.get('/questionnaire-analytics', adminDashboardController.getQuestionnaireAnalytics);

// --- FIX: ROTA INLINE PARA INDICADORES (Evita erro 500 se controller falhar) ---
router.get('/questionnaire-analytics', adminAnalyticsController.getQuestionnaireAnalytics);
router.get('/analytics/growth', adminGrowthController.getGrowthData);
router.get('/analytics/growth/pmf', adminGrowthController.getPMFDetails);
router.get('/analytics/growth/ads-expenses', adminGrowthController.getAdsExpenses);
router.post('/analytics/growth/ads-expenses', adminGrowthController.saveAdsExpense);
router.delete('/analytics/growth/ads-expenses/:monthYear', adminGrowthController.deleteAdsExpense);

router.post('/analytics/growth/ai-insights', adminGrowthController.getAIInsights);
router.get('/growth/overview', adminGrowthController.getOverview);
router.get('/growth/upcoming-trials', adminGrowthController.getUpcomingTrials);
router.get('/growth/acquisition', adminGrowthController.getAcquisition);
router.get('/growth/demand', adminGrowthController.getDemand);
router.get('/growth/marketing', adminGrowthController.getMarketing);
router.get('/growth/cohorts', adminGrowthController.getCohorts);
router.get('/growth/audit', adminGrowthController.getAudit);
router.get('/growth/pmf', adminGrowthController.getPMFReport);
router.get('/growth/pmf/details', adminGrowthController.getPMFDetails);
router.get('/growth/payments-evolution', adminGrowthController.getPaymentsEvolution);
router.get('/growth/clicks-evolution', adminGrowthController.getClicksEvolution);
// --- ROTAS FINANCEIRAS E DESPESAS ---
router.get('/expenses', adminExpenseController.getExpenses);
router.post('/expenses', adminExpenseController.createExpense);
router.delete('/expenses/:id', adminExpenseController.deleteExpense);
router.get('/cash-flow', adminExpenseController.getCashFlow);

// --- ROTAS DE FOLLOW-UP (AÇÕES MANUAIS NO CRM) ---
router.get('/pending-actions', adminController.getPendingActions);
router.get('/reset-crm', adminController.resetCrm);
router.get('/debug-crm', adminController.debugCrm);
router.patch('/psychologists/:id/action-sent', adminController.markActionSent);

// --- ROTAS DE FOLLOW-UP (VISITANTES WHATSAPP) ---
router.get('/followups', adminController.getFollowUps);
router.put('/followups/:id', adminController.updateFollowUpStatus);
router.delete('/followups/:id', adminController.deleteFollowUp);

// ROTAS DE NOTIFICAÇÕES (PUSH)
router.post('/push', adminController.sendPushNotification);

// ROTAS DE ESPERA
router.get('/waitlist', adminController.exportWaitlist);

// --- ROTAS DE EXPORTAÇÃO DE DADOS (NOVO) ---
router.get('/export/patients', adminController.exportPatients);
router.get('/export/psychologists', adminController.exportPsychologists);

// --- ROTA DE FEEDBACK DO WHATSAPP (CONVERSÃO PLG) ---
router.get('/whatsapp-feedbacks', adminDashboardController.getWhatsappFeedbacks);
router.post('/whatsapp-feedbacks/remind/:psiId', adminDashboardController.markWhatsappReminder);
router.post('/whatsapp-feedbacks/:id/force-response', adminDashboardController.forceWhatsappResponse);

// --- ROTA DE RANKING DE PSICÓLOGOS (NOVO CRM) ---
router.get('/analytics/ranking', adminController.getPsiRanking);

// --- ROTAS DE MODERAÇÃO DE PERGUNTAS (Q&A) ---

// Rota para listar TODAS as perguntas na aba de remoção
router.get('/content/qna', qnaController.getAllQuestions);

// Rota para deletar uma pergunta específica (Remoção de Conteúdo)
router.delete('/content/qna/:id', qnaController.deleteQuestion);

// --- ROTAS DE GESTÃO DE CONTEÚDO (BLOG) ---
router.get('/content/blog', async (req, res) => {
    try {
        const PsiModel = db.Psychologist || db.psychologist;
        const posts = await db.Post.findAll({
            include: PsiModel ? [{
                model: PsiModel,
                as: 'autor',
                attributes: ['id', 'nome']
            }] : [],
            order: [['createdAt', 'DESC']]
        });
        res.json(posts);
    } catch (error) {
        console.error("Erro ao listar posts do blog para admin:", error);
        res.status(500).json({ error: "Erro ao buscar posts do blog" });
    }
});

router.delete('/content/blog/:id', async (req, res) => {
    try {
        const deleted = await db.Post.destroy({ where: { id: req.params.id } });
        if (!deleted) return res.status(404).json({ error: "Post não encontrado" });
        res.json({ success: true, message: "Post removido com sucesso" });
    } catch (error) {
        console.error("Erro ao deletar post do blog:", error);
        res.status(500).json({ error: "Erro ao deletar post" });
    }
});

// Rota para buscar todas as perguntas com status 'pending_review'
router.get('/qna/pending', qnaController.getPendingQuestions);

// Rota para moderar (aprova/rejeita) uma pergunta específica
router.put('/qna/:questionId/moderate', qnaController.moderateQuestion);

// --- Rotas da IA (Drafts) ---
const aiQnaController = require('../controllers/aiQnaController');
router.get('/qna/ai-drafts', aiQnaController.getAiDrafts);
router.post('/qna/ai-drafts/generate-now', aiQnaController.generateNow);
router.put('/qna/ai-drafts/:id/approve', aiQnaController.approveDraft);
router.delete('/qna/ai-drafts/:id', aiQnaController.rejectDraft);


// --- ROTAS DE MODERAÇÃO DE DENÚNCIAS DO FÓRUM (NOVO) ---
router.get('/forum/reports', adminCommunityController.getForumReports);
router.put('/forum/moderate', adminCommunityController.moderateForumContent);
// Rota para fixar/desfixar um post do fórum (NOVO)
router.put('/forum/posts/:id/pin', adminCommunityController.pinForumPost);
// Rota para fixar/desfixar um comentário do fórum (NOVO)
router.put('/forum/comments/:id/pin', adminCommunityController.pinForumComment);
// Rota para listar todos os posts do fórum para o admin (NOVO)
router.get('/forum/posts', adminCommunityController.getAllForumPosts);
// Rota para buscar detalhes completos de um post para admin (NOVO)
router.get('/forum/posts/:id', adminCommunityController.getForumPostDetailsForAdmin);
// Rota para excluir permanentemente um post do fórum pelo admin (NOVO)
router.delete('/forum/posts/:id', adminCommunityController.deleteForumPost);

// --- ROTAS DE PROSPECÇÃO DE LEADS (OUTBOUND) ---
router.get('/leads', adminController.getLeads);
router.put('/leads/:id/contato', adminController.registrarContatoLead);
router.put('/leads/:id/status', adminController.atualizarStatusLead);
router.delete('/leads/:id', adminController.excluirLead);
router.post('/leads/scrape', adminController.runScraper);
router.post('/whatsapp/test', adminController.testWhatsAppMessage);
router.post('/whatsapp/test-batch', adminController.testOutboundBatch);

// --- ROTAS DO BANCO DE TALENTOS ---
router.get('/banco-talentos', talentPoolController.listEntries);
router.get('/banco-talentos/:id/curriculo', talentPoolController.downloadResume);
router.put('/banco-talentos/:id', talentPoolController.updateEntry);
router.delete('/banco-talentos/:id', talentPoolController.deleteEntry);

// --- ROTAS DE EDIÇÃO DA COMUNIDADE (Apenas Admin pode alterar) ---
router.put('/community-event', adminCommunityController.updateCommunityEvent);
router.put('/community-resources', adminCommunityController.updateCommunityResources);

// --- ROTA DE ESTATÍSTICAS PWA (NOVO) ---
router.get('/stats/pwa', adminAnalyticsController.getPwaStats);

// --- ROTA DO TERMÔMETRO DE ESCALA (TRÁFEGO) ---
router.get('/termometro', adminAnalyticsController.getTermometroEscala);

// --- ROTA DE AUDITORIA DE LEADS RECENTES ---
router.get('/leads-recentes', adminAnalyticsController.getLeadsRecentes);

// --- ROTA RÁPIDA: RAIO-X DO REMARKETING (FUNIL EM TEMPO REAL) ---
router.get('/remarketing-status', adminAnalyticsController.getRemarketingStatus);

// --- ROTA DO PAINEL DE EFICIÊNCIA (STOP-LOSS) ---

module.exports = router;