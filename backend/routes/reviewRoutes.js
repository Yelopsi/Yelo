// Arquivo: backend/routes/reviewRoutes.js

const express = require('express');
const router = express.Router();
const { createReview, getMyReviewForPsychologist, updateReview } = require('../controllers/reviewController');
const { protect } = require('../middlewares/authMiddleware');

// Busca avaliação do paciente autenticado para este psicólogo (sem 401 para visitantes)
router.get('/my/:psychologistId', getMyReviewForPsychologist);

// Define a rota POST /api/reviews
// Ela é protegida pelo 'protect' (que anexa req.patient)
router.post('/', protect, createReview);

// Atualiza avaliação existente do próprio paciente
router.put('/:id', protect, updateReview);

module.exports = router;