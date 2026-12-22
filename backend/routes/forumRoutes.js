const express = require('express');
const router = express.Router();
const forumController = require('../controllers/forumController');
const { protect, admin } = require('../middlewares/authMiddleware'); // Corrigido o caminho e o import

// Todas as rotas são protegidas
router.use(protect);

router.get('/my-awaiting-replies', forumController.getMyAwaitingReplies); // Tópicos do usuário com colegas aguardando resposta
router.get('/posts', forumController.getAllPosts);
router.post('/posts', forumController.createPost);
router.get('/posts/search-similar', forumController.searchSimilarPosts); // Busca instantânea de duplicados
router.post('/posts/check-duplicate-ai', forumController.checkDuplicateAi); // Checagem semântica com Gemini
router.get('/posts/:id/snippet', forumController.getPostSnippet); // Dados rápidos para Card de citação
router.put('/posts/:id/pin', forumController.togglePinPost); // Fixar/desfixar tópico (exclusivo pix@yelopsi.com.br)
router.put('/posts/:id/redirect', forumController.setPostRedirect); // Redirecionamento oficial de tópico
router.put('/posts/:id', forumController.updatePost); // Rota de edição de post
router.get('/posts/:id', forumController.getPostDetails);
router.get('/posts/:id/comments', forumController.getComments);
router.post('/posts/:id/comments', forumController.createComment);
router.put('/comments/:id', forumController.updateComment); // Rota de edição de comentário
router.post('/posts/:id/vote', forumController.toggleVote);
router.post('/report', forumController.reportContent);
router.delete('/posts/:id', forumController.deletePost); // Nova rota de exclusão
router.delete('/comments/:id', forumController.deleteComment); // Rota para excluir comentários
router.put('/comments/:id/pin', forumController.togglePinComment); // Rota para fixar/desafixar comentário (Admin)
router.post('/comments/:id/vote', forumController.toggleCommentVote); // <-- NOVA ROTA
router.post('/ai/generate-comment', forumController.generateAiComment); // Rota para gerar comentario com IA

// Rotas de Admin (Protegidas corretamente com BOLA mitigado)
router.get('/admin/reports', admin, forumController.getReports);
router.post('/admin/reports/:id/resolve', admin, forumController.resolveReport);

module.exports = router;
