const express = require('express');
const router = express.Router();
const patientController = require('../controllers/patientController');
const { protect, admin } = require('../middlewares/authMiddleware'); // Importa o Middleware e Admin
const { uploadProfilePhoto, magicBytesValidator } = require('../middlewares/upload'); // Importa o multer configurado
const db = require('../models'); // Necessário para as queries diretas de favoritos
const { authLimiter, emailSpamLimiter, registerLimiter } = require('../middlewares/rateLimiters');

// Rota de Registro: /api/patients/register (Acesso Público)
router.post('/register', registerLimiter, patientController.registerPatient);

// Rota de Login: /api/patients/login (Acesso Público)
router.post('/login', authLimiter, patientController.loginPatient);

// Rota de Login com Google: /api/patients/google (Acesso Público)
router.post('/google', authLimiter, patientController.googleLogin);

// Rota de Recuperação de Senha: /api/patients/forgot-password (Acesso Público)
router.post('/forgot-password', emailSpamLimiter, patientController.requestPasswordReset);

// Rota de Redefinição de Senha: /api/patients/reset-password/:token (Acesso Público)
router.post('/reset-password/:token', patientController.resetPassword);

// Rota de Dados do Paciente Logado: /api/patients/me (Acesso PRIVADO)
// O middleware 'protect' é executado ANTES do controller. 
// Ele garante que o token JWT seja válido.
router.get('/me', protect, patientController.getPatientData);

// Rota de Upload da Foto do Paciente: /api/patients/me/foto (Acesso PRIVADO)
router.post('/me/foto', protect, uploadProfilePhoto.single('foto'), magicBytesValidator, patientController.updateProfilePhoto);

// Rota para vincular conta do Google: /api/patients/me/link-google (Acesso PRIVADO)
router.post('/me/link-google', protect, patientController.linkGoogleAccount);

// Rota para SALVAR as respostas do questionário (Acesso PRIVADO)
router.put('/answers', protect, patientController.updatePatientAnswers);

// Rota para ATUALIZAR os dados do paciente (Acesso PRIVADO)
router.put('/me', protect, patientController.updatePatientDetails);

// Rota para buscar as avaliações do paciente logado (Acesso PRIVADO)
router.get('/me/reviews', protect, patientController.getPatientReviews);

// --- ROTA DE DEBUG (PROTEGIDA PARA PRODUÇÃO) ---
router.get('/debug/columns', protect, admin, async (req, res) => {
    try {
        const [results] = await db.sequelize.query(`
            SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'Psychologists';
        `);
        res.json(results);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// --- ROTA DE DEBUG/CORREÇÃO (PROTEGIDA PARA PRODUÇÃO) ---
/* DESATIVADO PARA PRODUÇÃO: Risco de perda de dados
router.get('/favorites/fix-schema', protect, admin, async (req, res) => {
    try {
        console.log('[DEBUG] Tentando recriar tabela PatientFavorites...');
        await db.sequelize.query('DROP TABLE IF EXISTS "PatientFavorites";');
        await ensureFavoritesTable();
        res.send('Tabela PatientFavorites recriada com sucesso! Tente favoritar agora.');
    } catch (error) {
        console.error('[DEBUG ERROR] Falha ao recriar tabela:', error);
        res.status(500).send('Erro ao recriar tabela: ' + error.message);
    }
});
*/

// --- ROTAS DE FAVORITOS (CORREÇÃO PARA O DASHBOARD) ---

let isFavoritesTableChecked = false; // Flag de controle

// Helper para garantir tabela e evitar erros 500
const ensureFavoritesTable = async () => {
    if (isFavoritesTableChecked) return; // Evita queries de DDL em todas as requisições
    try {
        // 1. Cria a tabela se não existir
        await db.sequelize.query(`
            CREATE TABLE IF NOT EXISTS "PatientFavorites" (
                "id" SERIAL PRIMARY KEY,
                "PatientId" INTEGER NOT NULL,
                "PsychologistId" INTEGER NOT NULL,
                "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                "deletedAt" TIMESTAMP WITH TIME ZONE -- [ESTRATÉGICO] Coluna para Soft Delete
            );
        `);

        // 2. Garante explicitamente que o índice único existe (Crucial para o ON CONFLICT funcionar)
        await db.sequelize.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "patient_favorites_unique_idx" 
            ON "PatientFavorites" ("PatientId", "PsychologistId");
        `);

        // 3. Garante a coluna deletedAt se a tabela já existia antes
        await db.sequelize.query(`ALTER TABLE "PatientFavorites" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP WITH TIME ZONE;`);
        isFavoritesTableChecked = true; // Marca como verificado na memória do Node
    } catch (e) {
        console.error("Erro ao criar tabela PatientFavorites:", e);
    }
};

// 1. GET /favorites (Lista os favoritos)
router.get('/favorites', protect, async (req, res) => {
    try {
        const patientId = req.patient && req.patient.id;
        if (!patientId) {
            return res.status(403).json({ error: 'Recurso disponível apenas para contas de paciente.' });
        }

        await ensureFavoritesTable();

        const [results] = await db.sequelize.query(`
            SELECT 
                p."id", p."nome", p."crp", p."fotoUrl", p."slug", p."bio",
                p."abordagens_tecnicas", p."valor_sessao_numero", p."valor_mensal_numero",
                p."tipo_cobranca", p."modalidade", p."temas_atuacao"
            FROM "PatientFavorites" pf
            JOIN "Psychologists" p ON pf."PsychologistId" = p."id"
            WHERE pf."PatientId" = :patientId AND pf."deletedAt" IS NULL
            ORDER BY pf."updatedAt" DESC
        `, { replacements: { patientId } });

        res.json(results);
    } catch (error) {
        console.error('[DEBUG ERROR] Erro ao buscar favoritos:', error.original || error);
        res.status(500).json({ error: 'Erro ao carregar seus favoritos.' });
    }
});

// 2. POST /favorites (Adicionar favorito)
router.post('/favorites', protect, async (req, res) => {
    try {
        const patientId = req.patient && req.patient.id;
        const psychologistId = parseInt(req.body && req.body.psychologistId, 10);

        if (!patientId) {
            return res.status(403).json({ error: 'Faça login como paciente para favoritar profissionais.' });
        }
        if (!Number.isInteger(psychologistId) || psychologistId <= 0) {
            return res.status(400).json({ error: 'ID do profissional inválido.' });
        }

        await ensureFavoritesTable();

        const [existing] = await db.sequelize.query(`SELECT 1 FROM "PatientFavorites" WHERE "PatientId" = :patientId AND "PsychologistId" = :psiId`, {
            replacements: { patientId, psiId: psychologistId }
        });

        if (existing.length > 0) {
            await db.sequelize.query(`
                UPDATE "PatientFavorites" 
                SET "deletedAt" = NULL, "updatedAt" = NOW() 
                WHERE "PatientId" = :patientId AND "PsychologistId" = :psiId
            `, { replacements: { patientId, psiId: psychologistId } });
            
            return res.json({ message: 'Adicionado aos favoritos!', favorited: true });
        }

        await db.sequelize.query(`
            INSERT INTO "PatientFavorites" ("PatientId", "PsychologistId") VALUES (:patientId, :psiId);
        `, { replacements: { patientId, psiId: psychologistId } });

        res.json({ message: 'Adicionado aos favoritos!', favorited: true });
    } catch (error) {
        console.error('[DEBUG ERROR] Erro ao adicionar favorito:', error);
        res.status(500).json({ error: 'Erro ao salvar favorito' });
    }
});

// 3. DELETE /favorites/:id (Remover favorito)
router.delete('/favorites/:id', protect, async (req, res) => {
    try {
        const patientId = req.patient && req.patient.id;
        const psychologistId = parseInt(req.params.id, 10);

        if (!patientId) {
            return res.status(403).json({ error: 'Faça login como paciente para gerenciar favoritos.' });
        }
        if (!Number.isInteger(psychologistId) || psychologistId <= 0) {
            return res.status(400).json({ error: 'ID do profissional inválido.' });
        }

        await ensureFavoritesTable();

        await db.sequelize.query(`
            UPDATE "PatientFavorites" SET "deletedAt" = NOW(), "updatedAt" = NOW()
            WHERE "PatientId" = :patientId AND "PsychologistId" = :psiId
        `, { replacements: { patientId, psiId: psychologistId } });

        res.json({ message: 'Removido dos favoritos.', favorited: false });
    } catch (error) {
        console.error('[DEBUG ERROR] Erro ao remover favorito:', error);
        res.status(500).json({ error: 'Erro ao remover favorito' });
    }
});

// 4. CHECK /favorites/check/:id (Verificar se já é favorito)
router.get('/favorites/check/:id', protect, async (req, res) => {
    try {
        const patientId = req.patient && req.patient.id;
        const psychologistId = parseInt(req.params.id, 10);

        if (!patientId) {
            return res.status(403).json({ error: 'Recurso disponível apenas para pacientes.' });
        }
        if (!Number.isInteger(psychologistId) || psychologistId <= 0) {
            return res.status(400).json({ error: 'ID do profissional inválido.' });
        }

        await ensureFavoritesTable();

        const [results] = await db.sequelize.query(`
            SELECT 1 FROM "PatientFavorites" 
            WHERE "PatientId" = :patientId AND "PsychologistId" = :psiId AND "deletedAt" IS NULL LIMIT 1
        `, { replacements: { patientId, psiId: psychologistId } });

        res.json({ isFavorited: results.length > 0 });
    } catch (error) {
        console.error('[DEBUG ERROR] Erro ao verificar favorito:', error);
        res.status(500).json({ error: 'Erro ao verificar favorito' });
    }
});

// --- ROTAS LEGADO (Compatibilidade com patient.js) ---
// Redireciona a lógica para usar a nova tabela PatientFavorites

router.get('/me/favorites', protect, async (req, res) => {
    try {
        const patientId = req.patient && req.patient.id;
        if (!patientId) {
            return res.status(403).json({ error: 'Recurso disponível apenas para contas de paciente.' });
        }
        await ensureFavoritesTable();
        const [results] = await db.sequelize.query(`
            SELECT p."id", p."nome", p."crp", p."fotoUrl", p."slug", p."bio",
                p."abordagens_tecnicas", p."valor_sessao_numero", p."valor_mensal_numero",
                p."tipo_cobranca", p."modalidade", p."temas_atuacao"
            FROM "PatientFavorites" pf
            JOIN "Psychologists" p ON pf."PsychologistId" = p."id"
            WHERE pf."PatientId" = :patientId AND pf."deletedAt" IS NULL
            ORDER BY pf."updatedAt" DESC
        `, { replacements: { patientId } });
        res.json(results);
    } catch (error) {
        console.error('[DEBUG ERROR LEGADO] Erro ao buscar favoritos:', error);
        res.status(500).json({ error: 'Erro ao buscar favoritos' });
    }
});

router.put('/me/favorites', protect, async (req, res) => {
    // Lógica de Toggle (Adicionar/Remover)
    try {
        const patientId = req.patient && req.patient.id;
        const psychologistId = parseInt(req.body && req.body.psychologistId, 10);

        if (!patientId) {
            return res.status(403).json({ error: 'Faça login como paciente para favoritar profissionais.' });
        }
        if (!Number.isInteger(psychologistId) || psychologistId <= 0) {
            return res.status(400).json({ error: 'ID do profissional inválido.' });
        }

        await ensureFavoritesTable();

        const [existing] = await db.sequelize.query(`
            SELECT "deletedAt" FROM "PatientFavorites" WHERE "PatientId" = :pid AND "PsychologistId" = :sid LIMIT 1
        `, { replacements: { pid: patientId, sid: psychologistId } });

        if (existing.length > 0) {
            const isDeleted = existing[0].deletedAt !== null;
            if (isDeleted) {
                await db.sequelize.query(
                    `UPDATE "PatientFavorites" SET "deletedAt" = NULL, "updatedAt" = NOW() WHERE "PatientId" = :pid AND "PsychologistId" = :sid`,
                    { replacements: { pid: patientId, sid: psychologistId } }
                );
                return res.json({ message: 'Adicionado aos favoritos!', favorited: true });
            } else {
                await db.sequelize.query(
                    `UPDATE "PatientFavorites" SET "deletedAt" = NOW(), "updatedAt" = NOW() WHERE "PatientId" = :pid AND "PsychologistId" = :sid`,
                    { replacements: { pid: patientId, sid: psychologistId } }
                );
                return res.json({ message: 'Removido dos favoritos.', favorited: false });
            }
        } else {
            await db.sequelize.query(
                `INSERT INTO "PatientFavorites" ("PatientId", "PsychologistId", "createdAt", "updatedAt") VALUES (:pid, :sid, NOW(), NOW())`,
                { replacements: { pid: patientId, sid: psychologistId } }
            );
            return res.json({ message: 'Adicionado aos favoritos!', favorited: true });
        }
    } catch (error) {
        console.error("Erro toggle favorito:", error);
        res.status(500).json({ error: 'Erro ao atualizar favorito' });
    }
});

// Rota para alterar a senha do paciente (Acesso PRIVADO)
router.put('/me/password', protect, patientController.updatePatientPassword);

// Rota para EXCLUIR a conta do paciente (Acesso PRIVADO)
router.delete('/me', protect, patientController.deletePatientAccount);

module.exports = router;
