// Arquivo: backend/controllers/reviewController.js

const jwt = require('jsonwebtoken');
const db = require('../models');

function serializeOwnReview(review) {
    if (!review) return null;
    return {
        id: review.id,
        psychologistId: review.psychologistId,
        rating: review.rating,
        comment: (review.comment === 'null' || review.comment === null) ? '' : String(review.comment || '').trim(),
        createdAt: review.createdAt,
        updatedAt: review.updatedAt
    };
}

async function extractOptionalPatient(req) {
    try {
        const isMobileClient = req.headers['x-yelo-client'] === 'mobile';
        let bearerToken = null;
        if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
            const candidateToken = req.headers.authorization.split(' ')[1];
            if (candidateToken && candidateToken !== 'cookie_auth_active' && candidateToken !== 'null' && candidateToken !== 'undefined') {
                bearerToken = candidateToken;
            }
        }

        const token = (isMobileClient && bearerToken)
            ? bearerToken
            : ((req.cookies && req.cookies.token) ? req.cookies.token : bearerToken);

        if (!token || !process.env.JWT_SECRET) return null;

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const userType = decoded?.type || decoded?.role;
        if (userType !== 'patient' || !decoded?.id) return null;

        const patient = await db.Patient.findByPk(decoded.id, { attributes: ['id'] });
        return patient || null;
    } catch (e) {
        return null;
    }
}

/**
 * @desc    Buscar avaliação do paciente autenticado para um psicólogo
 * @route   GET /api/reviews/my/:psychologistId
 * @access  Público (retorna null se não autenticado como paciente)
 */
exports.getMyReviewForPsychologist = async (req, res) => {
    try {
        const psychologistId = parseInt(req.params.psychologistId, 10);
        if (!Number.isInteger(psychologistId) || psychologistId <= 0) {
            return res.status(400).json({ error: 'ID do psicólogo inválido.' });
        }

        const patient = await extractOptionalPatient(req);
        if (!patient) {
            return res.status(200).json({ authenticated: false, review: null });
        }

        const review = await db.Review.findOne({
            where: {
                patientId: patient.id,
                psychologistId
            },
            attributes: ['id', 'psychologistId', 'rating', 'comment', 'createdAt', 'updatedAt']
        });

        return res.status(200).json({
            authenticated: true,
            review: serializeOwnReview(review)
        });
    } catch (error) {
        console.error('Erro ao buscar avaliação do paciente:', error);
        return res.status(500).json({ error: 'Erro interno no servidor ao buscar avaliação.' });
    }
};

/**
 * @desc    Criar uma nova avaliação
 * @route   POST /api/reviews
 * @access  Privado (Apenas Pacientes)
 */
exports.createReview = async (req, res) => {
    try {
        const patient = req.patient;

        if (!patient) {
            return res.status(401).json({ error: 'Apenas pacientes logados podem deixar avaliações.' });
        }

        const { psychologistId, rating, comment } = req.body;
        const parsedPsiId = parseInt(psychologistId, 10);
        const parsedRating = parseInt(rating, 10);

        if (!Number.isInteger(parsedPsiId) || parsedPsiId <= 0 || !Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
            return res.status(400).json({ error: 'ID do psicólogo válido e nota entre 1 e 5 são obrigatórios.' });
        }

        const cleanComment = typeof comment === 'string'
            ? (comment.trim().slice(0, 2000) || null)
            : null;

        const existingReview = await db.Review.findOne({
            where: {
                patientId: patient.id,
                psychologistId: parsedPsiId
            },
            attributes: ['id', 'psychologistId', 'rating', 'comment', 'createdAt', 'updatedAt']
        });

        if (existingReview) {
            return res.status(409).json({
                error: 'Você já avaliou este profissional.',
                existingReview: serializeOwnReview(existingReview)
            });
        }

        const newReview = await db.Review.create({
            patientId: patient.id,
            psychologistId: parsedPsiId,
            rating: parsedRating,
            comment: cleanComment
        });

        res.status(201).json({
            message: 'Avaliação criada com sucesso!',
            review: serializeOwnReview(newReview)
        });

    } catch (error) {
        console.error('Erro ao criar avaliação:', error);
        res.status(500).json({ error: 'Erro interno no servidor ao salvar avaliação.' });
    }
};

/**
 * @desc    Atualizar avaliação do próprio paciente
 * @route   PUT /api/reviews/:id
 * @access  Privado (Apenas Pacientes donos da avaliação)
 */
exports.updateReview = async (req, res) => {
    try {
        const patient = req.patient;
        if (!patient) {
            return res.status(401).json({ error: 'Apenas pacientes logados podem editar avaliações.' });
        }

        const reviewId = parseInt(req.params.id, 10);
        if (!Number.isInteger(reviewId) || reviewId <= 0) {
            return res.status(400).json({ error: 'ID da avaliação inválido.' });
        }

        const parsedRating = parseInt(req.body?.rating, 10);
        if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
            return res.status(400).json({ error: 'Informe uma nota válida entre 1 e 5.' });
        }

        const cleanComment = typeof req.body?.comment === 'string'
            ? (req.body.comment.trim().slice(0, 2000) || null)
            : null;

        const review = await db.Review.findByPk(reviewId);
        if (!review) {
            return res.status(404).json({ error: 'Avaliação não encontrada.' });
        }

        if (Number(review.patientId) !== Number(patient.id)) {
            return res.status(403).json({ error: 'Você só pode editar a sua própria avaliação.' });
        }

        review.rating = parsedRating;
        review.comment = cleanComment;
        if (review.status === 'rejected') {
            review.status = 'pending';
        }
        await review.save();

        return res.status(200).json({
            message: 'Avaliação atualizada com sucesso!',
            review: serializeOwnReview(review)
        });
    } catch (error) {
        console.error('Erro ao atualizar avaliação:', error);
        return res.status(500).json({ error: 'Erro interno no servidor ao atualizar avaliação.' });
    }
};