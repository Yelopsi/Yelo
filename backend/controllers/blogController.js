// controllers/blogController.js
const db = require('../models');
const Post = db.Post; 
// Precisamos do modelo Psychologist para saber quem escreveu
// Tenta carregar com maiúscula ou minúscula para evitar erro no Linux/Render
const Psychologist = db.Psychologist || db.psychologist || db.Sequelize.models.Psychologist;
const gamificationService = require('../services/gamificationService');
const seoService = require('../services/seoService'); // Importa o serviço de IA
const { findRelatedSpecialtyPages } = require('../utils/specialtyLinkMatcher');
const fs = require('fs').promises;

const cloudinary = require('cloudinary').v2;
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

// Função auxiliar para formatar URL da imagem (mesma lógica do frontend)
const formatImageUrl = (path) => {
    if (!path) return null;
    if (path.startsWith('http')) return path;
    let cleanPath = path.replace(/\\/g, '/');
    if (cleanPath.includes('uploads/')) cleanPath = cleanPath.substring(cleanPath.lastIndexOf('uploads/'));
    if (!cleanPath.startsWith('/')) cleanPath = '/' + cleanPath;
    return cleanPath;
};

const generateSlug = (text) => {
    if (!text) return '';
    return text.toString().toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '') // remove acentos
        .replace(/\s+/g, '-') // espaços por hífen
        .replace(/[^\w\-]+/g, '') // remove não alfanuméricos
        .replace(/\-\-+/g, '-') // hifens múltiplos
        .replace(/^-+/, '') // trim início
        .replace(/-+$/, ''); // trim fim
};

const getOp = () => (db.Sequelize && db.Sequelize.Op) || require('sequelize').Op;

const UNPUBLISHED_STATUSES = ['draft', 'scheduled'];
const isUnpublishedStatus = (status) => UNPUBLISHED_STATUSES.includes(status);

const getBrtDateYmd = (date = new Date()) => {
    const d = date instanceof Date ? date : new Date(date);
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Sao_Paulo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(d);
    } catch (_) {
        return d.toISOString().slice(0, 10);
    }
};

const getBrtHm = (date = new Date()) => {
    const d = date instanceof Date ? date : new Date(date);
    try {
        return new Intl.DateTimeFormat('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(d);
    } catch (_) {
        return '09:00';
    }
};

const addDaysBrtYmd = (baseDate = new Date(), days = 1) => {
    const baseYmd = getBrtDateYmd(baseDate);
    const [y, m, d] = baseYmd.split('-').map(Number);
    // Usa 12:00 UTC para evitar qualquer virada de fuso ao somar dias no calendário BRT
    const target = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
    return getBrtDateYmd(target);
};

const buildBrtPublishDate = (ymd) => new Date(`${ymd}T03:00:00.000Z`);

const formatDateBrFromYmd = (ymd) => {
    if (!ymd || !String(ymd).includes('-')) return '';
    const [y, m, d] = String(ymd).split('-');
    return `${d}/${m}/${y}`;
};

const formatDateBrFromDate = (dateInput) => {
    if (!dateInput) return null;
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return null;
    try {
        return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    } catch (_) {
        return formatDateBrFromYmd(getBrtDateYmd(d));
    }
};

async function findScheduledConflictOnBrtDate(userId, targetYmd, excludePostId = null) {
    const Op = getOp();
    const where = {
        psychologistId: userId,
        status: 'scheduled'
    };
    if (excludePostId) {
        where.id = { [Op.ne]: excludePostId };
    }
    const scheduledPosts = await Post.findAll({
        where,
        attributes: ['id', 'titulo', 'scheduledFor']
    });
    return scheduledPosts.find((p) => p.scheduledFor && getBrtDateYmd(p.scheduledFor) === targetYmd) || null;
}

async function getDailyPublishQuota(userId, isEditorialExempt = false, now = new Date()) {
    const Op = getOp();
    const startOfDayBRT = gamificationService.getStartOfDayBRT(now);

    const [postsPublishedToday, publishedCount, draftCount, scheduledPosts] = await Promise.all([
        isEditorialExempt
            ? Promise.resolve(0)
            : Post.count({
                where: {
                    psychologistId: userId,
                    status: 'published',
                    createdAt: { [Op.gte]: startOfDayBRT }
                }
            }),
        Post.count({
            where: {
                psychologistId: userId,
                status: 'published'
            }
        }),
        Post.count({
            where: {
                psychologistId: userId,
                status: 'draft'
            }
        }),
        Post.findAll({
            where: {
                psychologistId: userId,
                status: 'scheduled'
            },
            attributes: ['id', 'titulo', 'scheduledFor'],
            order: [['scheduledFor', 'ASC']]
        })
    ]);

    const scheduledCount = scheduledPosts.length;
    const scheduledDates = Array.from(
        new Set(scheduledPosts.map((p) => (p.scheduledFor ? getBrtDateYmd(p.scheduledFor) : null)).filter(Boolean))
    );
    const totalCount = publishedCount + draftCount + scheduledCount;

    if (isEditorialExempt || postsPublishedToday === 0) {
        return {
            canPublishToday: true,
            isEditorialExempt: Boolean(isEditorialExempt),
            postsPublishedToday: 0,
            publishedCount,
            draftCount,
            scheduledCount,
            totalCount,
            scheduledDates,
            nextPublishDate: null,
            nextPublishDateIso: null,
            nextPublishDateBr: null
        };
    }

    const tomorrowYmd = addDaysBrtYmd(now, 1);
    const nextPublishDate = buildBrtPublishDate(tomorrowYmd);
    return {
        canPublishToday: false,
        isEditorialExempt: false,
        postsPublishedToday,
        publishedCount,
        draftCount,
        scheduledCount,
        totalCount,
        scheduledDates,
        nextPublishDate,
        nextPublishDateIso: tomorrowYmd,
        nextPublishDateBr: formatDateBrFromDate(nextPublishDate)
    };
}

function parseRequestedSchedule(rawVal) {
    if (!rawVal) return null;
    const d = new Date(rawVal);
    if (Number.isNaN(d.getTime())) return null;
    return d;
}

function serializePostForOwner(post) {
    const pData = post.toJSON ? post.toJSON() : { ...post };
    if (typeof pData.tags === 'string') {
        try { pData.tags = JSON.parse(pData.tags); } catch (e) { pData.tags = []; }
    }
    if (!Array.isArray(pData.tags)) pData.tags = [];
    pData.status = pData.status || 'published';
    const sched = pData.scheduledFor || pData.scheduled_for || null;
    pData.scheduledFor = sched;
    pData.scheduled_for = sched;
    return pData;
}

let isPublishingScheduledPosts = false;
async function publishDueScheduledPosts(now = new Date()) {
    if (isPublishingScheduledPosts) return { processed: 0, published: 0 };
    isPublishingScheduledPosts = true;
    let published = 0;
    let rescheduled = 0;

    try {
        const Op = getOp();
        const duePosts = await Post.findAll({
            where: {
                status: 'scheduled',
                scheduledFor: { [Op.lte]: now }
            },
            order: [['scheduledFor', 'ASC']],
            limit: 50
        });

        for (const post of duePosts) {
            try {
                const psi = Psychologist
                    ? await Psychologist.findByPk(post.psychologistId, { attributes: ['id', 'status', 'isAdmin'] }).catch(() => null)
                    : null;
                if (psi && psi.status === 'pending') {
                    continue;
                }

                const isEditorialExempt = Boolean(psi?.isAdmin || psi?.status === 'content_creator');
                const quota = await getDailyPublishQuota(post.psychologistId, isEditorialExempt, now);

                if (!quota.canPublishToday) {
                    // Cota de hoje já foi usada manualmente; reprograma para o próximo dia livre no mesmo horário BRT
                    const occupied = new Set(quota.scheduledDates || []);
                    let daysAhead = 1;
                    let candidateYmd = addDaysBrtYmd(now, daysAhead);
                    while (occupied.has(candidateYmd) && daysAhead < 60) {
                        daysAhead++;
                        candidateYmd = addDaysBrtYmd(now, daysAhead);
                    }
                    const hm = getBrtHm(post.scheduledFor || now);
                    const nextDate = new Date(`${candidateYmd}T${hm}:00-03:00`);
                    await Post.update(
                        { scheduledFor: nextDate, updatedAt: now },
                        { where: { id: post.id, status: 'scheduled' } }
                    );
                    rescheduled++;
                    continue;
                }

                const [affectedCount] = await Post.update(
                    { status: 'published', scheduledFor: null, createdAt: now, updatedAt: now },
                    { where: { id: post.id, status: 'scheduled' } }
                );

                if (affectedCount === 1) {
                    published++;
                    try {
                        const notificationService = require('../services/notificationService');
                        notificationService.notifyNewPost(post, 'blog').catch((err) => {
                            console.error('Notification hook error (scheduled publish):', err);
                        });
                    } catch (_) {}
                    gamificationService.processAction(post.psychologistId, 'blog_post', { postId: post.id }).catch((err) => {
                        console.error('Gamification hook error (scheduled publish):', err);
                    });
                    console.log(`✅ [CRON BLOG] Post agendado ID ${post.id} (Psi ${post.psychologistId}) publicado automaticamente.`);
                }
            } catch (postErr) {
                console.error(`⚠️ [CRON BLOG] Falha ao processar post agendado ID ${post.id}:`, postErr.message);
            }
        }

        return { processed: duePosts.length, published, rescheduled };
    } catch (error) {
        console.error('❌ [CRON BLOG] Erro em publishDueScheduledPosts:', error.message);
        return { processed: 0, published, rescheduled, error: error.message };
    } finally {
        isPublishingScheduledPosts = false;
    }
}

module.exports = {
    // --- ÁREA RESTRITA (DASHBOARD) ---
    obterCotaPublicacao: async (req, res) => {
        try {
            const userId = req.psychologist?.id || req.user?.id || req.userId;
            if (!userId) {
                return res.status(401).json({ error: 'Usuário não autenticado.' });
            }
            const isEditorialExempt = Boolean(
                req.psychologist?.isAdmin ||
                req.user?.isAdmin ||
                req.psychologist?.status === 'content_creator'
            );
            const quota = await getDailyPublishQuota(userId, isEditorialExempt, new Date());
            return res.json(quota);
        } catch (error) {
            console.error('Erro ao consultar cota editorial do blog:', error);
            return res.status(500).json({ error: 'Erro ao consultar cota de publicação.' });
        }
    },

    listarMeusPosts: async (req, res) => {
        try {
            const { page = 1, limit = 10, status: statusFilter } = req.query;
            const parsedLimit = Math.max(1, parseInt(limit, 10) || 10);
            const parsedPage = Math.max(1, parseInt(page, 10) || 1);
            const offset = (parsedPage - 1) * parsedLimit;
            
            const userId = req.psychologist?.id || req.user?.id || req.userId;

            const where = { psychologistId: userId };
            if (statusFilter && ['published', 'scheduled', 'draft'].includes(String(statusFilter))) {
                where.status = String(statusFilter);
            }

            const order = (db.sequelize && typeof db.sequelize.literal === 'function')
                ? [
                    [db.sequelize.literal("CASE WHEN status = 'scheduled' THEN 0 WHEN status = 'draft' THEN 1 ELSE 2 END"), 'ASC'],
                    ['scheduledFor', 'ASC'],
                    ['createdAt', 'DESC']
                ]
                : [['createdAt', 'DESC']];

            const posts = await Post.findAll({
                where,
                order,
                limit: parsedLimit,
                offset
            });
            
            const formattedPosts = posts.map(serializePostForOwner);
            return res.json(formattedPosts);
        } catch (error) {
            console.error("Erro ao listar posts:", error);
            res.status(500).json({ error: "Erro interno ao listar posts." });
        }
    },

    criarPost: async (req, res) => {
        try {
            let { titulo, conteudo, imagem_url, desired_mode, scheduled_for, scheduledFor, scheduled_at } = req.body;
            if (!titulo || !conteudo) {
                if (req.file) try { await fs.unlink(req.file.path); } catch(e){}
                return res.status(400).json({ error: "Título/Conteúdo obrigatórios." });
            }

            if (req.psychologist?.status === 'pending' || req.user?.status === 'pending') {
                if (req.file) try { await fs.unlink(req.file.path); } catch(e){}
                return res.status(403).json({ error: "Você precisa preencher seu CPF no perfil para publicar no blog." });
            }

            const plainContent = String(conteudo)
                .replace(/<[^>]*>?/gm, ' ')
                .replace(/&nbsp;/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim();
            if (plainContent.length < 300) {
                if (req.file) try { await fs.unlink(req.file.path); } catch(e){}
                return res.status(400).json({ error: "Escreva um artigo com pelo menos 300 caracteres de conteúdo para publicar no blog." });
            }

            const userId = req.psychologist?.id || req.user?.id || req.userId;
            const isEditorialExempt = Boolean(req.psychologist?.isAdmin || req.user?.isAdmin || req.psychologist?.status === 'content_creator');
            const quota = await getDailyPublishQuota(userId, isEditorialExempt, new Date());

            const rawScheduled = scheduled_for || scheduledFor || scheduled_at;
            const wantsScheduled = desired_mode === 'scheduled' || (!quota.canPublishToday);
            let postStatus = 'published';
            let scheduledDate = null;

            if (wantsScheduled) {
                scheduledDate = parseRequestedSchedule(rawScheduled);
                if (!scheduledDate || scheduledDate.getTime() <= Date.now()) {
                    if (req.file) try { await fs.unlink(req.file.path); } catch(e){}
                    const msg = !quota.canPublishToday
                        ? `Você já publicou seu post de hoje (limite de 1 por dia). Escolha uma data futura a partir de ${quota.nextPublishDateBr || 'amanhã'} para agendamento automático.`
                        : 'Escolha uma data e horário futuros para agendar a publicação.';
                    return res.status(400).json({ error: msg });
                }

                const todayYmd = getBrtDateYmd(new Date());
                const scheduledYmd = getBrtDateYmd(scheduledDate);

                if (!quota.canPublishToday && !isEditorialExempt && scheduledYmd <= todayYmd) {
                    if (req.file) try { await fs.unlink(req.file.path); } catch(e){}
                    return res.status(400).json({
                        error: `Você já publicou seu post de hoje. Agende a partir de ${quota.nextPublishDateBr || 'amanhã'}.`
                    });
                }

                if (!isEditorialExempt) {
                    const conflict = await findScheduledConflictOnBrtDate(userId, scheduledYmd);
                    if (conflict) {
                        if (req.file) try { await fs.unlink(req.file.path); } catch(e){}
                        return res.status(409).json({
                            error: `Você já tem o post "${conflict.titulo}" agendado para ${formatDateBrFromYmd(scheduledYmd)}. Como o limite é 1 post por dia, escolha outra data.`
                        });
                    }
                }

                postStatus = 'scheduled';
            }

            let finalImageUrl = imagem_url;

            if (req.file) {
                // --- VALIDAÇÃO MAGIC BYTES ---
                const buffer = await fs.readFile(req.file.path, { encoding: null, length: 12 });
                const hex = buffer.toString('hex').toUpperCase();
                const isJpeg = hex.startsWith('FFD8FF');
                const isPng = hex.startsWith('89504E47');
                const isWebp = hex.startsWith('52494646') && hex.substring(16, 24) === '57454250'; // RIFF....WEBP

                if (!isJpeg && !isPng && !isWebp) {
                    try { await fs.unlink(req.file.path); } catch(e){}
                    return res.status(400).json({ error: "Arquivo com assinatura inválida (Magic Bytes)." });
                }

                // --- UPLOAD CLOUDINARY ---
                try {
                    const result = await cloudinary.uploader.upload(req.file.path, {
                        folder: 'yelo/blog',
                        transformation: [{ width: 1000, crop: 'limit' }, { quality: 'auto' }, { fetch_format: 'auto' }]
                    });
                    finalImageUrl = result.secure_url;
                } catch (cloudErr) {
                    throw new Error("Erro no upload da imagem");
                } finally {
                    try { await fs.unlink(req.file.path); } catch (e) {} // Limpa temp
                }
            }

            let baseSlug = generateSlug(titulo);
            let finalSlug = baseSlug;
            let counter = 1;
            while(await Post.findOne({ where: { slug: finalSlug } })) {
                finalSlug = `${baseSlug}-${counter}`;
                counter++;
            }

            const novoPost = await Post.create({
                titulo,
                conteudo,
                imagem_url: finalImageUrl,
                slug: finalSlug,
                psychologistId: userId,
                status: postStatus,
                scheduledFor: scheduledDate
            });

            // --- GERAÇÃO AUTOMÁTICA DE SEO COM IA (Gemini) ---
            seoService.generateSEO(conteudo, titulo).then(async (seoData) => {
                try {
                    await Post.update(
                        { 
                            seo_title: seoData.seo_title,
                            meta_description: seoData.meta_description,
                            tags: JSON.stringify(seoData.tags)
                        },
                        { where: { id: novoPost.id } }
                    );
                } catch (seoErr) { 
                    console.error(`Erro ao persistir SEO gerado para o post ${novoPost.id}:`, seoErr.message); 
                }
            }).catch(err => {
                console.error("Falha ao contatar seoService.generateSEO:", err.message);
            });

            const novoPostJson = serializePostForOwner(novoPost);

            if (postStatus === 'scheduled') {
                return res.status(201).json({
                    ...novoPostJson,
                    status: 'scheduled',
                    savedAsDraft: false,
                    scheduled: true,
                    scheduledFor: scheduledDate,
                    scheduled_for: scheduledDate,
                    message: `Post agendado para ${formatDateBrFromDate(scheduledDate)}!`
                });
            }

            // --- NOTIFICATION HOOK & GAMIFICATION (somente quando publicado imediatamente) ---
            const notificationService = require('../services/notificationService');
            notificationService.notifyNewPost(novoPost, 'blog').catch(err => console.error("Notification hook error (blog create):", err));

            gamificationService.processAction(userId, 'blog_post', { postId: novoPost.id }).catch(err => console.error("Gamification hook error:", err));

            return res.status(201).json({
                ...novoPostJson,
                status: 'published',
                savedAsDraft: false,
                scheduled: false
            });
        } catch (error) {
            console.error("Erro criarPost:", error);
            if (req.file) try { await fs.unlink(req.file.path); } catch(e){}
            res.status(500).json({ error: "Erro ao salvar." });
        }
    },

    atualizarPost: async (req, res) => {
        try {
            const { id } = req.params;
            const { titulo, conteudo, imagem_url, desired_mode, scheduled_for, scheduledFor, scheduled_at } = req.body;
            const userId = req.psychologist?.id || req.user?.id || req.userId;
            
            const post = await Post.findOne({ where: { id, psychologistId: userId } });

            if (!post) {
                try { if (req.file) await fs.unlink(req.file.path); } catch (e) {}
                return res.status(404).json({ error: "Não encontrado ou sem permissão." });
            }

            if (!titulo || !conteudo) {
                try { if (req.file) await fs.unlink(req.file.path); } catch (e) {}
                return res.status(400).json({ error: "Título/Conteúdo obrigatórios." });
            }

            const isEditorialExempt = Boolean(req.psychologist?.isAdmin || req.user?.isAdmin || req.psychologist?.status === 'content_creator');
            const wasUnpublished = isUnpublishedStatus(post.status);
            let nextStatus = post.status || 'published';
            let nextScheduledFor = post.scheduledFor || null;
            let publishedNowFromUnpublished = false;

            if (wasUnpublished) {
                const rawScheduled = scheduled_for || scheduledFor || scheduled_at;
                const mode = desired_mode || (post.status === 'scheduled' ? 'scheduled' : 'draft');
                const quota = await getDailyPublishQuota(userId, isEditorialExempt, new Date());

                if (mode === 'now') {
                    const plainContent = String(conteudo)
                        .replace(/<[^>]*>?/gm, ' ')
                        .replace(/&nbsp;/gi, ' ')
                        .replace(/\s+/g, ' ')
                        .trim();
                    if (plainContent.length < 300) {
                        try { if (req.file) await fs.unlink(req.file.path); } catch (e) {}
                        return res.status(400).json({ error: "Escreva um artigo com pelo menos 300 caracteres de conteúdo para publicar no blog." });
                    }
                    if (!quota.canPublishToday) {
                        try { if (req.file) await fs.unlink(req.file.path); } catch (e) {}
                        return res.status(429).json({
                            error: `Você já publicou seu post de hoje. Agende para a partir de ${quota.nextPublishDateBr || 'amanhã'}.`
                        });
                    }
                    nextStatus = 'published';
                    nextScheduledFor = null;
                    publishedNowFromUnpublished = true;
                } else if (mode === 'scheduled') {
                    const scheduledDate = parseRequestedSchedule(rawScheduled || post.scheduledFor);
                    if (!scheduledDate || scheduledDate.getTime() <= Date.now()) {
                        try { if (req.file) await fs.unlink(req.file.path); } catch (e) {}
                        return res.status(400).json({ error: 'Escolha uma data e horário futuros para agendar a publicação.' });
                    }
                    const todayYmd = getBrtDateYmd(new Date());
                    const scheduledYmd = getBrtDateYmd(scheduledDate);
                    if (!quota.canPublishToday && !isEditorialExempt && scheduledYmd <= todayYmd) {
                        try { if (req.file) await fs.unlink(req.file.path); } catch (e) {}
                        return res.status(400).json({
                            error: `Você já publicou seu post de hoje. Agende a partir de ${quota.nextPublishDateBr || 'amanhã'}.`
                        });
                    }
                    if (!isEditorialExempt) {
                        const conflict = await findScheduledConflictOnBrtDate(userId, scheduledYmd, post.id);
                        if (conflict) {
                            try { if (req.file) await fs.unlink(req.file.path); } catch (e) {}
                            return res.status(409).json({
                                error: `Você já tem o post "${conflict.titulo}" agendado para ${formatDateBrFromYmd(scheduledYmd)}. Como o limite é 1 post por dia, escolha outra data.`
                            });
                        }
                    }
                    nextStatus = 'scheduled';
                    nextScheduledFor = scheduledDate;
                } else if (post.status === 'draft') {
                    // Preserva edição em rascunhos legados existentes
                    nextStatus = 'draft';
                    nextScheduledFor = null;
                }
            }

            let finalImageUrl = imagem_url;

            if (req.file) {
                // --- VALIDAÇÃO MAGIC BYTES ---
                const buffer = await fs.readFile(req.file.path, { encoding: null, length: 12 });
                const hex = buffer.toString('hex').toUpperCase();
                const isJpeg = hex.startsWith('FFD8FF');
                const isPng = hex.startsWith('89504E47');
                const isWebp = hex.startsWith('52494646') && hex.substring(16, 24) === '57454250'; // RIFF....WEBP

                if (!isJpeg && !isPng && !isWebp) {
                    try { await fs.unlink(req.file.path); } catch(e){}
                    return res.status(400).json({ error: "Arquivo com assinatura inválida (Magic Bytes)." });
                }

                // --- UPLOAD CLOUDINARY ---
                try {
                    const result = await cloudinary.uploader.upload(req.file.path, {
                        folder: 'yelo/blog',
                        transformation: [{ width: 1000, crop: 'limit' }, { quality: 'auto' }, { fetch_format: 'auto' }]
                    });
                    finalImageUrl = result.secure_url;
                } catch (cloudErr) {
                    throw new Error("Erro no upload da imagem");
                } finally {
                    try { await fs.unlink(req.file.path); } catch (e) {} // Limpa temp
                }
            }

            let baseSlug = generateSlug(titulo);
            let finalSlug = baseSlug;
            let counter = 1;
            const Op = db.Sequelize.Op;
            while(await Post.findOne({ where: { slug: finalSlug, id: { [Op.ne]: id } } })) {
                finalSlug = `${baseSlug}-${counter}`;
                counter++;
            }

            const updateData = {
                titulo,
                conteudo,
                imagem_url: finalImageUrl,
                slug: finalSlug,
                status: nextStatus,
                scheduledFor: nextScheduledFor
            };
            if (publishedNowFromUnpublished) {
                const now = new Date();
                updateData.createdAt = now;
                updateData.updatedAt = now;
            }
            await post.update(updateData);

            // --- REGERA O SEO COM IA (Em segundo plano) ---
            seoService.generateSEO(conteudo, titulo).then(async (seoData) => {
                try {
                    await Post.update(
                        { 
                            seo_title: seoData.seo_title,
                            meta_description: seoData.meta_description,
                            tags: JSON.stringify(seoData.tags)
                        },
                        { where: { id: post.id } }
                    );
                } catch (seoErr) { 
                    console.error(`Erro ao persistir SEO gerado para o post ${post.id}:`, seoErr.message); 
                }
            }).catch(err => {
                console.error("Falha ao contatar seoService.generateSEO (update):", err.message);
            });

            if (publishedNowFromUnpublished) {
                const notificationService = require('../services/notificationService');
                notificationService.notifyNewPost(post, 'blog').catch(err => console.error("Notification hook error (blog update->publish):", err));
                gamificationService.processAction(userId, 'blog_post', { postId: post.id }).catch(err => console.error("Gamification hook error (blog update->publish):", err));
            }
            
            res.json({ message: "Atualizado!", post: serializePostForOwner(post) });
        } catch (error) {
            try { if (req.file) await fs.unlink(req.file.path); } catch (e) {}
            res.status(500).json({ error: "Erro ao atualizar." });
        }
    },

    deletarPost: async (req, res) => {
        try {
            const { id } = req.params;
            const userId = req.psychologist?.id || req.user?.id || req.userId;

            const existingPost = await Post.findOne({ where: { id, psychologistId: userId } });
            if (!existingPost) return res.status(404).json({ error: "Post não encontrado ou não excluído." });

            const wasUnpublished = isUnpublishedStatus(existingPost.status);
            const deleted = await Post.destroy({ where: { id, psychologistId: userId } });
            if (!deleted) return res.status(404).json({ error: "Post não encontrado ou não excluído." });
            
            // --- GAMIFICATION ROLLBACK (apenas posts publicados geraram XP) ---
            let pointsDeducted = 0;
            if (!wasUnpublished) {
                try {
                    const rollbackResult = await gamificationService.rollbackAction(userId, 'blog_post', id);
                    if (rollbackResult && rollbackResult.pointsDeducted) {
                        pointsDeducted = rollbackResult.pointsDeducted;
                    }
                } catch (err) {
                    console.error("Gamification rollback error:", err);
                }
            }

            res.json({ message: "Excluído.", pointsDeducted });
        } catch (error) {
            res.status(500).json({ error: "Erro ao excluir." });
        }
    },

    /**
     * Publica manualmente um post salvo como rascunho quando o psicólogo retorna com cota diária disponível.
     */
    publicarPostSalvo: async (req, res) => {
        try {
            const { id } = req.params;
            const userId = req.psychologist?.id || req.user?.id || req.userId;
            if (!userId) {
                return res.status(401).json({ error: 'Usuário não autenticado.' });
            }

            if (req.psychologist?.status === 'pending' || req.user?.status === 'pending') {
                return res.status(403).json({ error: 'Você precisa preencher seu CPF no perfil para publicar no blog.' });
            }

            const post = await Post.findOne({ where: { id, psychologistId: userId } });
            if (!post) {
                return res.status(404).json({ error: 'Post não encontrado ou sem permissão.' });
            }

            if (!isUnpublishedStatus(post.status)) {
                return res.status(400).json({ error: 'Este post já está publicado no Blog.' });
            }

            const plainContent = String(post.conteudo || '')
                .replace(/<[^>]*>?/gm, ' ')
                .replace(/&nbsp;/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim();
            if (plainContent.length < 300) {
                return res.status(400).json({ error: 'Escreva um artigo com pelo menos 300 caracteres de conteúdo para publicar no blog.' });
            }

            const isEditorialExempt = Boolean(
                req.psychologist?.isAdmin ||
                req.user?.isAdmin ||
                req.psychologist?.status === 'content_creator'
            );
            const quota = await getDailyPublishQuota(userId, isEditorialExempt, new Date());
            if (!quota.canPublishToday) {
                return res.status(429).json({
                    error: `Você já publicou seu artigo de hoje. Acesse novamente a partir de ${quota.nextPublishDateBr || 'amanhã'} para publicar este post.`,
                    nextPublishDateBr: quota.nextPublishDateBr
                });
            }

            const now = new Date();
            const Op = getOp();
            const [affectedCount] = await Post.update(
                { status: 'published', scheduledFor: null, createdAt: now, updatedAt: now },
                {
                    where: {
                        id: post.id,
                        psychologistId: userId,
                        status: { [Op.in]: UNPUBLISHED_STATUSES }
                    }
                }
            );
            if (affectedCount === 0) {
                return res.status(409).json({ error: 'Este post já foi publicado.' });
            }

            const notificationService = require('../services/notificationService');
            notificationService.notifyNewPost(post, 'blog').catch(err => console.error('Notification hook error (manual draft publish):', err));
            gamificationService.processAction(userId, 'blog_post', { postId: post.id }).catch(err => console.error('Gamification hook error (manual draft publish):', err));

            const postJson = post.toJSON ? post.toJSON() : { ...post };
            return res.json({
                ...postJson,
                status: 'published',
                scheduledFor: null,
                createdAt: now,
                updatedAt: now,
                message: 'Post publicado com sucesso no Blog!'
            });
        } catch (error) {
            console.error('Erro ao publicar post salvo:', error);
            return res.status(500).json({ error: 'Erro ao publicar post salvo.' });
        }
    },

    // ÁREA PÚBLICA: Lista do Blog
    exibirBlogPublico: async (req, res) => {
        try {
            // Ordenação estritamente cronológica para respeitar a flag "MAIS RECENTE"
            let queryOptions = { 
                where: { status: 'published' },
                order: [
                    ['createdAt', 'DESC']
                ] 
            };
            if (Psychologist) {
                queryOptions.include = [{ model: Psychologist, as: 'autor', attributes: ['nome', 'fotoUrl', 'slug', 'status', 'planExpiresAt', 'is_exempt'] }];
            }

            // CORREÇÃO: Usa .scope(null) para remover qualquer escopo padrão que possa estar
            // ocultando o campo 'conteudo' da consulta.
            const postModel = typeof Post.scope === 'function' ? Post.scope(null) : Post;
            let posts = await postModel.findAll(queryOptions);
            
            const agora = new Date();
            posts = posts.map(post => {
                const postData = post.toJSON ? post.toJSON() : { ...post };
                
                // FIX: Garante que as tags sejam um array válido (Resolve o erro 500 do EJS)
                if (typeof postData.tags === 'string') {
                    try { postData.tags = JSON.parse(postData.tags); } catch(e) { postData.tags = []; }
                }
                if (!Array.isArray(postData.tags)) postData.tags = [];

                if (postData.autor) {
                    let isActive = postData.autor.status === 'active';
                    const isVip = postData.autor.is_exempt === true || String(postData.autor.is_exempt).toLowerCase() === 'true' || postData.autor.is_exempt === 1;
                    
                    if (!isVip && (!postData.autor.planExpiresAt || new Date(postData.autor.planExpiresAt) <= agora)) {
                        isActive = false;
                    }
                    
                    if (!isActive) postData.autor.slug = null;
                }
                return postData;
            });

            res.render('blog', { 
                posts: posts, 
                formatImageUrl: formatImageUrl
            });
        } catch (error) {
            console.error("Erro blog público:", error);
            res.render('blog', { posts: [], formatImageUrl: formatImageUrl, error: "Erro." });
        }
    },

    // ÁREA PÚBLICA: Post Único (Com Sidebar)
    exibirPostUnico: async (req, res) => {
        try {
            const { id } = req.params;
            
            // --- PREVENÇÃO DE CACHE DE NAVEGADOR ---
            // Garante que ao editar um post e clicar para ver, o navegador busque a versão fresca do servidor
            res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.set('Pragma', 'no-cache');
            res.set('Expires', '0');
            res.set('Surrogate-Control', 'no-store');

            let queryOptions = {};
            if (Psychologist) {
                queryOptions.include = [{
                    model: Psychologist,
                    as: 'autor',
                    attributes: ['nome', 'fotoUrl', 'slug', 'status', 'planExpiresAt', 'is_exempt']
                }];
            }
            // CORREÇÃO: Usa .scope(null) para garantir que o campo 'conteudo' seja incluído,
            // ignorando qualquer escopo padrão do modelo que possa o estar excluindo.
            const isNumeric = /^\d+$/.test(id);
            const postModel = typeof Post.scope === 'function' ? Post.scope(null) : Post;
            let post = await postModel.findOne({
                where: isNumeric ? { id, status: 'published' } : { slug: id, status: 'published' },
                ...queryOptions
            });

            // REDIRECT 301: Se a busca foi por ID numérico e o post possui slug válido,
            // força o redirecionamento permanente para consolidar a URL (SEO).
            if (post && isNumeric && post.slug) {
                return res.redirect(301, `/blog/post/${post.slug}`);
            }

            if (!post) {
                // CORREÇÃO DE SOFT 404: Renderizar a página oficial 404 em vez de redirecionar para a home do blog
                res.status(404);
                return res.render('404', { url: req.originalUrl });
            }
            
            const agora = new Date();
            const postData = post.toJSON ? post.toJSON() : { ...post };
            if (postData.autor) {
                let isActive = postData.autor.status === 'active';
                const isVip = postData.autor.is_exempt === true || String(postData.autor.is_exempt).toLowerCase() === 'true' || postData.autor.is_exempt === 1;
                
                if (!isVip && (!postData.autor.planExpiresAt || new Date(postData.autor.planExpiresAt) <= agora)) {
                    isActive = false;
                }
                
                if (!isActive) postData.autor.slug = null;
            }

            // 2. Busca posts recentes para a Sidebar (excluindo o atual)
            // Usamos db.Sequelize.Op para fazer a exclusão "Not Equal" (ne)
            const Op = getOp(); 
            const recentes = await Post.findAll({
                where: { id: { [Op.ne]: post.id }, status: 'published' }, // Exclui o ID atual e posts agendados
                limit: 3, // Traz 3 sugestões
                order: [['createdAt', 'DESC']]
            });

            // Garante o parse das tags também para as sugestões da sidebar
            const recentesData = recentes.map(r => {
                const rData = r.toJSON ? r.toJSON() : { ...r };
                if (typeof rData.tags === 'string') {
                    try { rData.tags = JSON.parse(rData.tags); } catch(e) { rData.tags = []; }
                }
                if (!Array.isArray(rData.tags)) rData.tags = [];
                return rData;
            });

            const relatedSpecialties = findRelatedSpecialtyPages({
                title: postData.titulo,
                tags: postData.tags,
                content: postData.conteudo,
                limit: 3
            });

            res.render('post_completo', { 
                post: postData, 
                recentes: recentesData, // Enviamos a lista para a lateral
                formatImageUrl: formatImageUrl,
                relatedSpecialties
            });

        } catch (error) {
            console.error("Erro ao abrir post único:", error);
            res.redirect('/blog');
        }
    },

    // Dar Like ou Deslike (Toggle)
    curtirPost: async (req, res) => {
        try {
            const { id } = req.params;
            const { action } = req.body; // Recebe 'like' ou 'unlike' do frontend

            if (action === 'unlike') {
                // Se for descurtir, subtrai 1 (mas não deixa ficar negativo)
                await Post.decrement('curtidas', { where: { id: id } });
                // Garante que não ficou negativo (segurança extra)
                await db.sequelize.query('UPDATE posts SET curtidas = 0 WHERE curtidas < 0 AND id = :id', { replacements: { id } });
            } else {
                // Padrão: Soma 1
                await Post.increment('curtidas', { where: { id: id } });
            }
            
            const postAtualizado = await Post.findByPk(id, { attributes: ['curtidas'] });
            res.json({ success: true, curtidas: postAtualizado.curtidas });
        } catch (error) {
            console.error("Erro ao dar like:", error);
            res.status(500).json({ error: "Erro ao processar like." });
        }
    },

    publishDueScheduledPosts
};