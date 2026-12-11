const db = require('../models');
const { Op } = require('sequelize');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const https = require('https'); // Módulo nativo para verificar token do Google
const { sendPasswordResetEmail, sendWelcomeEmail } = require('../services/emailService');
const metaService = require('../services/metaService'); // Importa o rastreador

// ----------------------------------------------------------------------
// Função Auxiliar: Gera o Token JWT para Paciente
// ----------------------------------------------------------------------
const generateToken = (id) => {
    return jwt.sign({ id, type: 'patient' }, process.env.JWT_SECRET, {
        expiresIn: '30d',
    });
};

// ----------------------------------------------------------------------
// Rota: POST /api/patients/register
// DESCRIÇÃO: Registra um novo paciente.
// ----------------------------------------------------------------------
exports.registerPatient = async (req, res) => {
    try {
        const { nome, email, senha, termos, marketing, utm_source, utm_medium, utm_campaign, utm_content, first_utm_source, first_utm_medium, first_utm_campaign, first_utm_content } = req.body;

        // --- 1. Validação de Campos Obrigatórios ---
        if (!nome) return res.status(400).json({ error: 'O nome é obrigatório.' });
        if (!email) return res.status(400).json({ error: 'O e-mail é obrigatório.' });
        if (!senha) return res.status(400).json({ error: 'A senha é obrigatória.' });
        // --- 2. Validação de Formato e Comprimento ---
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) return res.status(400).json({ error: 'Formato de e-mail inválido.' });
        if (senha.length < 6) return res.status(400).json({ error: 'A senha deve ter no mínimo 6 caracteres.' });

        const existingPatient = await db.Patient.findOne({ where: { email } });
        if (existingPatient) {
            return res.status(409).json({ error: 'Este email já está cadastrado.' });
        }

        // [RESTRIÇÃO] Verifica se já existe como Psicólogo
        const existingPsychologist = await db.Psychologist.findOne({ where: { email } });
        if (existingPsychologist) {
            return res.status(409).json({ error: 'Este email já está cadastrado como Profissional.' });
        }

        const hashedPassword = await bcrypt.hash(senha, 10);

        // [AUDITORIA] Captura dados de segurança
        const forwardedIp = req.headers['x-forwarded-for'];
        const rawIp = forwardedIp ? forwardedIp.split(',')[0].trim() : (req.socket.remoteAddress || req.ip || '0.0.0.0');
        const ip = rawIp.substring(0, 45);
        const userAgent = req.headers['user-agent'] || 'Unknown';

        const newPatient = await db.Patient.create({
            nome,
            email,
            senha: hashedPassword,
            // Tenta salvar nas colunas se elas existirem (criadas pelo fix no server.js)
            ip_registro: ip,
            termos_aceitos: !!termos,
            marketing_aceito: !!marketing,
            utm_source: utm_source || 'organico',
            utm_medium: utm_medium || 'organico',
            utm_campaign: utm_campaign || 'organico',
            utm_content: utm_content || null,
            first_utm_source: first_utm_source || utm_source || 'organico',
            first_utm_medium: first_utm_medium || utm_medium || 'organico',
            first_utm_campaign: first_utm_campaign || utm_campaign || 'organico',
            first_utm_content: first_utm_content || utm_content || null
        });

        // [AUDITORIA] Log de Sucesso Estratégico
        await db.SystemLog.create({
            level: 'info',
            message: `Novo Paciente Cadastrado: ${email}`,
            meta: {
                patientId: newPatient.id,
                ip: ip,
                userAgent: userAgent,
                consents: { terms: !!termos, marketing: !!marketing }
            }
        });

        // [EMAIL] Envia boas-vindas
        // FIX: Envio assíncrono para não bloquear o cadastro
        sendWelcomeEmail(newPatient, 'patient').catch(err => {});

        // [CAPI] Avisa o Facebook sobre o novo cadastro de Paciente
        metaService.sendCAPIEvent('CompleteRegistration', newPatient, req, { user_type: 'patient' });

        const token = generateToken(newPatient.id);
        
        // --- MIGRAÇÃO GRADUAL: Definindo Cookie HttpOnly ---
        res.cookie('token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            maxAge: 30 * 24 * 60 * 60 * 1000
        , sameSite: 'lax' 
        });

        res.status(201).json({
            id: newPatient.id,
            nome: newPatient.nome,
            email: newPatient.email,
            token: token,
            message: 'Cadastro realizado com sucesso!',
        });
    } catch (error) {
        await db.SystemLog.create({
            level: 'error',
            message: `Erro no registro de Paciente: ${error.message}`
        });
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/patients/forgot-password
// DESCRIÇÃO: Inicia o processo de redefinição de senha.
// ----------------------------------------------------------------------
exports.requestPasswordReset = async (req, res) => {
    try {
        const { email } = req.body;
        
        if (!email) {
            return res.status(400).json({ error: 'E-mail é obrigatório.' });
        }

        // FIX: Adicionado paranoid: false
        const patient = await db.Patient.findOne({ 
            where: { email: { [Op.iLike]: email.trim() } },
            paranoid: false 
        });

        if (!patient) {
            // Resposta genérica para não confirmar se um e-mail existe ou não
            return res.status(200).json({ message: 'Se um usuário com este e-mail existir, um link de redefinição foi enviado.' });
        }

        const resetToken = crypto.randomBytes(32).toString('hex');
        patient.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
        patient.resetPasswordExpires = Date.now() + 3600000; // 1 hora

        await patient.save();

        // --- FIX: URL Dinâmica para Produção ---
        const frontendUrl = process.env.FRONTEND_URL || req.headers.origin || 'https://www.yelopsi.com.br';
        const resetLink = `${frontendUrl}/redefinir-senha?token=${resetToken}&type=patient`;
        await sendPasswordResetEmail(patient, resetLink);

        res.status(200).json({ message: 'Se um usuário com este e-mail existir, um link de redefinição foi enviado.' });

    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/patients/reset-password/:token
// DESCRIÇÃO: Efetivamente redefine a senha.
// ----------------------------------------------------------------------
exports.resetPassword = async (req, res) => {
    try {
        const hashedToken = crypto.createHash('sha256').update(req.params.token).digest('hex');

        const patient = await db.Patient.findOne({
            where: {
                resetPasswordToken: hashedToken,
                resetPasswordExpires: { [Op.gt]: Date.now() } // FIX: Usa Op importado diretamente
            },
            paranoid: false // FIX: Permite redefinir senha de conta deletada
        });

        if (!patient) {
            return res.status(400).json({ error: 'Token de redefinição inválido ou expirado.' });
        }

        patient.senha = await bcrypt.hash(req.body.senha, 10);
        patient.resetPasswordToken = null;
        patient.resetPasswordExpires = null;
        await patient.save();

        res.status(200).json({ message: 'Senha redefinida com sucesso!' });

    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/patients/login
// DESCRIÇÃO: Autentica um paciente e retorna um token.
// ----------------------------------------------------------------------
exports.loginPatient = async (req, res) => {
    try {
        const email = req.body.email;
        const senha = req.body.senha || req.body.password || req.body['senha-login'];

        if (!email || !senha) {
            return res.status(400).json({ error: 'Email e senha são obrigatórios.' });
        }

        const patient = await db.Patient.findOne({ where: { email }, paranoid: false });

        if (!patient) {
            return res.status(401).json({ error: 'Email ou senha inválidos.' });
        }

        if (patient.is_ghost_profile) {
            return res.status(403).json({ error: 'Esta é uma conta de gestão do prontuário do seu psicólogo e não possui acesso web' });
        }

        const isPasswordMatch = await bcrypt.compare(senha, patient.senha);

        if (isPasswordMatch) {
            let accountRestored = false;
            if (patient.deletedAt) {
                await patient.restore();
                accountRestored = true;
            }

            // [LOG DE SUCESSO PARA RASTREAMENTO NO DASHBOARD]
            try {
                if (db.SystemLog) {
                    await db.SystemLog.create({
                        level: 'info',
                        message: `Login de Paciente bem-sucedido: ${email}`
                    });
                }
            } catch(e) {}

            const token = generateToken(patient.id);
            
            // --- MIGRAÇÃO GRADUAL: Definindo Cookie HttpOnly ---
            res.cookie('token', token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                maxAge: 30 * 24 * 60 * 60 * 1000
            , sameSite: 'lax' 
        });

            res.status(200).json({
                id: patient.id,
                nome: patient.nome,
                email: patient.email,
                fotoUrl: patient.fotoUrl,
                token: token,
                accountRestored: accountRestored // Flag para o frontend
            });
        } else {
            await db.SystemLog.create({
                level: 'error',
                message: `Falha de login Paciente (Credenciais inválidas): ${email}`
            });
            res.status(401).json({ error: 'Email ou senha inválidos.' });
        }
    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/patients/google
// DESCRIÇÃO: Login ou Cadastro via Google
// ----------------------------------------------------------------------
exports.googleLogin = async (req, res) => {
    try {
        const { token, isReviewValidation } = req.body;
        if (!token) return res.status(400).json({ error: 'Token do Google obrigatório.' });

        const { verifyGoogleToken } = require('./authController');
        const googleUser = await verifyGoogleToken(token);
        const { email, name, sub: googleId } = googleUser;

        const nome = name || googleUser.given_name || (email ? email.split('@')[0] : 'Usuário');

        // [RESTRIÇÃO] Verifica se é Psicólogo antes de criar paciente
        const existingPsychologist = await db.Psychologist.findOne({ 
            where: { email: { [Op.iLike]: email } },
            paranoid: false
        });
        if (existingPsychologist && !isReviewValidation) {
             return res.status(400).json({ error: 'Este e-mail pertence a um Psicólogo. Faça login na área de profissionais.' });
        }

        // 2. Verifica se o usuário já existe
        let patient = await db.Patient.findOne({ 
            where: { email: { [Op.iLike]: email } },
            paranoid: false
        });

        if (patient) {
            if (patient.deletedAt) {
                await patient.restore();
            }
            if (googleId) {
                await db.sequelize.query(`UPDATE "Patients" SET "googleId" = :googleId WHERE id = :id`, { 
                    replacements: { googleId, id: patient.id } 
                }).catch(() => {});
            }
        } else {
            // 3. Se não existe, CRIA um novo paciente
            // Gera uma senha aleatória forte pois o usuário vai logar via Google
            const randomPassword = crypto.randomBytes(16).toString('hex');
            const hashedPassword = await bcrypt.hash(randomPassword, 10);

            const forwardedIp = req.headers['x-forwarded-for'];
            const rawIp = forwardedIp ? forwardedIp.split(',')[0].trim() : (req.socket.remoteAddress || req.ip || '0.0.0.0');
            const ip = rawIp.substring(0, 45);

            patient = await db.Patient.create({
                nome: nome,
                email: email,
                senha: hashedPassword,
                ip_registro: ip,
                termos_aceitos: true, // Assume aceite ao usar social login
                marketing_aceito: false
            });

            if (googleId) {
                await db.sequelize.query(`UPDATE "Patients" SET "googleId" = :googleId WHERE id = :id`, { 
                    replacements: { googleId, id: patient.id } 
                }).catch(() => {});
            }

            if (db.SystemLog) {
                db.SystemLog.create({
                    level: 'info',
                    message: `Novo Paciente via Google: ${email}`,
                    meta: { patientId: patient.id, googleId }
                }).catch(() => {});
            }

            // [EMAIL] Envia boas-vindas APENAS se NÃO for uma validação simples de review
            if (!isReviewValidation) {
                sendWelcomeEmail(patient, 'patient')
                    .catch(err => {});
            }
        }

        // 4. Retorna o token da Yelo (JWT)
        const jwtToken = generateToken(patient.id);
        
        // Seta o cookie HttpOnly para compatibilidade com o authMiddleware LGPD-2
        res.cookie('token', jwtToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            maxAge: 30 * 24 * 60 * 60 * 1000,
            sameSite: 'lax'
        });

        res.status(200).json({
            id: patient.id,
            nome: patient.nome,
            email: patient.email,
            fotoUrl: patient.fotoUrl,
            token: jwtToken,
            redirect: '/patient/patient_dashboard'
        });

    } catch (error) {
        console.error('[Google Login Patient Error]:', error);
        res.status(401).json({ error: error.message || 'Falha na autenticação com Google.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/patients/me/link-google
// DESCRIÇÃO: Vincula o Google ID ao Paciente
// ----------------------------------------------------------------------
exports.linkGoogleAccount = async (req, res) => {
    try {
        const { token } = req.body;
        if (!token) return res.status(400).json({ error: 'Token do Google obrigatório.' });

        // Usa a função do authController
        const { verifyGoogleToken } = require('./authController');
        const googleUser = await verifyGoogleToken(token);
        const { sub: googleId } = googleUser;

        // Usar raw query pois as models podem não ter o googleId mapeado
        const [existingPatient] = await db.sequelize.query(
            `SELECT id FROM "Patients" WHERE "googleId" = :googleId LIMIT 1`,
            { replacements: { googleId }, type: db.sequelize.QueryTypes.SELECT }
        );
        
        if (existingPatient && existingPatient.id !== req.patient.id) {
            return res.status(400).json({ error: 'Esta conta do Google já está vinculada a outro perfil.' });
        }

        await db.sequelize.query(`UPDATE "Patients" SET "googleId" = :googleId WHERE id = :id`, { replacements: { googleId, id: req.patient.id } });
        res.status(200).json({ message: 'Conta do Google vinculada com sucesso!', googleId });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao vincular conta do Google.' });
    }
};

// ----------------------------------------------------------------------
// Rota: GET /api/patients/me
// DESCRIÇÃO: Busca os dados do paciente logado.
// ----------------------------------------------------------------------
exports.getPatientData = async (req, res) => {
    // O middleware `protect` já anexa `req.patient`
    if (req.patient) {
        let responseData = req.patient.toJSON ? req.patient.toJSON() : { ...req.patient };
        
        // Verifica googleId via SQL direto
        try {
            const [rawPatient] = await db.sequelize.query(
                `SELECT "googleId" FROM "Patients" WHERE id = :id LIMIT 1`,
                { replacements: { id: req.patient.id }, type: db.sequelize.QueryTypes.SELECT }
            );
            if (rawPatient && rawPatient.googleId) responseData.googleId = rawPatient.googleId;
        } catch (e) { console.error(e); }

        res.status(200).json(responseData);
    } else {
        res.status(404).json({ error: 'Paciente não encontrado.' });
    }
};

// ----------------------------------------------------------------------
// Rota: PUT /api/patients/answers
// DESCRIÇÃO: Atualiza o perfil do paciente com as respostas do questionário.
// ----------------------------------------------------------------------
exports.updatePatientAnswers = async (req, res) => {
    try {
        const patient = req.patient;
        if (!patient) {
            return res.status(401).json({ error: 'Paciente não autenticado.' });
        }

        const toStringArray = (val) => {
            if (Array.isArray(val)) return val.map(v => String(v || '').trim()).filter(Boolean);
            if (typeof val === 'string' && val.trim()) {
                return val.split(',').map(v => v.trim()).filter(Boolean);
            }
            return undefined;
        };

        const body = req.body || {};
        const resolvedFaixa = body.faixa_valor ?? body.valor_sessao_faixa;
        const resolvedTemas = toStringArray(body.temas !== undefined ? body.temas : body.temas_buscados);
        const resolvedAbordagem = toStringArray(
            body.abordagem_ideal !== undefined
                ? body.abordagem_ideal
                : (body.experiencia_desejada !== undefined ? body.experiencia_desejada : body.abordagem_desejada)
        );
        const resolvedPraticas = toStringArray(body.caracteristicas_prof !== undefined ? body.caracteristicas_prof : body.praticas_afirmativas);
        const resolvedModalidade = body.modalidade_atendimento ?? body.modalidade_preferida;
        const resolvedGeneroPref = body.pref_genero_prof ?? body.genero_profissional;
        const resolvedIdade = body.idade ?? body.faixa_etaria;

        const updates = {};
        if (body.nome) updates.nome = String(body.nome).trim();
        if (resolvedIdade !== undefined) {
            updates.faixa_etaria = resolvedIdade ? String(resolvedIdade).trim() : null;
            updates.idade = resolvedIdade ? String(resolvedIdade).trim() : null;
        }
        if (body.identidade_genero !== undefined) updates.identidade_genero = body.identidade_genero;
        if (resolvedGeneroPref !== undefined) updates.genero_profissional = resolvedGeneroPref;
        if (resolvedTemas !== undefined) updates.temas_buscados = resolvedTemas;
        if (resolvedAbordagem !== undefined) updates.abordagem_desejada = resolvedAbordagem;
        if (resolvedPraticas !== undefined) updates.praticas_afirmativas = resolvedPraticas;
        if (resolvedModalidade !== undefined) updates.modalidade_preferida = resolvedModalidade;
        if (resolvedFaixa !== undefined) updates.valor_sessao_faixa = resolvedFaixa;

        if (Object.keys(updates).length > 0) {
            await patient.update(updates);
        }

        res.status(200).json({ message: 'Preferências de match salvas com sucesso!', patient });
    } catch (error) {
        console.error('Erro ao salvar respostas do paciente:', error);
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.updatePatientDetails = async (req, res) => {
    try {
        const patient = req.patient;
        const { nome, email, telefone } = req.body;

        const cleanNome = String(nome || patient.nome || '').trim();
        const targetEmail = String(email !== undefined ? email : (patient.email || '')).trim();

        if (!cleanNome) {
            return res.status(400).json({ error: 'O nome é obrigatório.' });
        }
        if (!targetEmail) {
            return res.status(400).json({ error: 'O e-mail é obrigatório.' });
        }

        // Verifica se o novo email já está em uso por outro paciente
        if (patient.email && targetEmail.toLowerCase() !== patient.email.toLowerCase()) {
            const existingEmail = await db.Patient.findOne({ where: { email: targetEmail } });
            if (existingEmail) {
                return res.status(409).json({ error: 'Este email já está em uso por outra conta.' });
            }
        }

        // Atualiza os dados no banco
        patient.nome = cleanNome;
        patient.email = targetEmail;
        if (telefone !== undefined) {
            patient.telefone = telefone ? String(telefone).trim() : null;
        }
        await patient.save();

        res.status(200).json({ 
            message: 'Dados atualizados com sucesso!',
            patient: {
                id: patient.id,
                nome: patient.nome,
                email: patient.email,
                telefone: patient.telefone,
                fotoUrl: patient.fotoUrl
            }
        });

    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.getPatientReviews = async (req, res) => {
    try {
        const reviews = await db.Review.findAll({
            where: { patientId: req.patient.id },
            include: {
                model: db.Psychologist,
                as: 'psychologist',
                attributes: ['id', 'nome', 'fotoUrl', 'slug', 'crp']
            },
            order: [['createdAt', 'DESC']]
        });
        res.status(200).json(reviews);
    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.getFavorites = async (req, res) => {
    try {
        const patient = await db.Patient.findByPk(req.patient.id, {
            include: {
                model: db.Psychologist,
                as: 'favorites',
                attributes: ['id', 'nome', 'crp', 'fotoUrl'],
                through: { attributes: [] } // Não traz a tabela de junção
            }
        });
        res.status(200).json(patient.favorites);
    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.toggleFavorite = async (req, res) => {
    try {
        const { psychologistId } = req.body;
        const patient = req.patient;
        const psychologist = await db.Psychologist.findByPk(psychologistId);

        if (!psychologist) {
            return res.status(404).json({ error: 'Psicólogo não encontrado.' });
        }

        const isFavorited = await patient.hasFavorite(psychologist);

        if (isFavorited) {
            await patient.removeFavorite(psychologist);
            res.status(200).json({ message: 'Profissional removido dos favoritos.', favorited: false });
        } else {
            await patient.addFavorite(psychologist);
            res.status(200).json({ message: 'Profissional adicionado aos favoritos!', favorited: true });
        }
    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.updatePatientPassword = async (req, res) => {
    try {
        const { senha_atual, nova_senha } = req.body;

        if (!senha_atual || !nova_senha) {
            return res.status(400).json({ error: 'Todos os campos de senha são obrigatórios.' });
        }

        // Busca o paciente novamente para ter acesso ao hash da senha
        const patientWithPassword = await db.Patient.findByPk(req.patient.id);

        const isMatch = await bcrypt.compare(senha_atual, patientWithPassword.senha);
        if (!isMatch) {
            return res.status(401).json({ error: 'A senha atual está incorreta.' });
        }

        patientWithPassword.senha = await bcrypt.hash(nova_senha, 10);
        await patientWithPassword.save();

        res.status(200).json({ message: 'Senha alterada com sucesso!' });
    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

exports.deletePatientAccount = async (req, res) => {
    try {
        const { senha } = req.body;

        if (!senha) {
            return res.status(400).json({ error: 'A senha é obrigatória para excluir a conta.' });
        }

        const patientWithPassword = await db.Patient.findByPk(req.patient.id);
        
        // Verifica googleId via SQL direto
        const [rawPatient] = await db.sequelize.query(
            `SELECT "googleId" FROM "Patients" WHERE id = :id LIMIT 1`,
            { replacements: { id: req.patient.id }, type: db.sequelize.QueryTypes.SELECT }
        );
        const isGoogleBypass = rawPatient && rawPatient.googleId && senha.trim().toUpperCase() === 'EXCLUIR';

        if (!isGoogleBypass) {
            const isMatch = await bcrypt.compare(senha, patientWithPassword.senha);
            if (!isMatch) {
                return res.status(401).json({ error: 'Senha ou confirmação incorreta. A conta não foi excluída.' });
            }
        }

        // Lógica de Exclusão Híbrida (Hard Delete vs Soft Delete)
        const appointmentsCount = await db.Appointment.count({ where: { patientId: req.patient.id } });
        const messagesCount = await db.Message.count({
            where: {
                [db.Sequelize.Op.or]: [
                    { senderId: req.patient.id, senderType: 'patient' },
                    { recipientId: req.patient.id, recipientType: 'patient' }
                ]
            }
        });

        if (appointmentsCount === 0 && messagesCount === 0) {
            await patientWithPassword.destroy({ force: true }); // Hard Delete
            res.status(200).json({ message: 'Sua conta foi excluída permanentemente com sucesso.' });
        } else {
            await patientWithPassword.update({
                nome: 'Paciente Excluído',
                email: `deleted_${patientWithPassword.id}@yelopsi.com.br`,
                telefone: null,
                fotoUrl: null
            });
            await patientWithPassword.destroy(); // Soft delete
            res.status(200).json({ message: 'Sua conta foi desativada e anonimizada com sucesso.' });
        }
    } catch (error) {
        res.status(500).json({ error: 'Erro interno no servidor.' });
    }
};

// ----------------------------------------------------------------------
// Rota: POST /api/patients/me/foto
// DESCRIÇÃO: Faz upload e atualiza a foto de perfil do paciente.
// ----------------------------------------------------------------------
exports.updateProfilePhoto = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'Nenhuma imagem foi enviada.' });
        }

        const patient = req.patient;
        if (!patient) {
            return res.status(401).json({ error: 'Paciente não autenticado.' });
        }

        // Integração com Cloudinary
        const cloudinary = require('cloudinary').v2;
        cloudinary.config({
            cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
            api_key: process.env.CLOUDINARY_API_KEY,
            api_secret: process.env.CLOUDINARY_API_SECRET
        });

        // 2. Upload para o Cloudinary via Stream
        const fotoUrl = await new Promise((resolve, reject) => {
            const uploadStream = cloudinary.uploader.upload_stream(
                {
                    folder: 'yelo/profiles', // Pasta no Cloudinary
                    public_id: `patient-profile-${patient.id}`, // ID fixo para substituir a foto antiga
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

        patient.fotoUrl = fotoUrl;
        await patient.save();
        res.status(200).json({ message: 'Foto atualizada com sucesso!', fotoUrl });
    } catch (error) {
        if (error && error.message && (error.message.includes('format') || error.message.includes('invalid') || error.message.includes('supported') || error.message.includes('corrupt') || error.message.includes('image'))) {
            return res.status(400).json({ error: 'Formato ou conteúdo de arquivo de imagem inválido.' });
        }
        res.status(500).json({ error: 'Erro interno ao salvar a imagem.' });
    }
};

