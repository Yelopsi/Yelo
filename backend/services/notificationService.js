const db = require('../models');
const { Op } = require('sequelize');
const nodemailer = require('nodemailer');
const { getBaseTemplate, canDispatchEmailByQuota, recordBrevoQuotaUsage } = require('./emailService');
require('dotenv').config({ path: '../.env' }); // Certificando-se que pega da raiz

// Configuração do transporter
const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtpout.secureserver.net',
    port: process.env.SMTP_PORT || 587,
    secure: false, 
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
    }
});

/**
 * Envia notificação sobre um novo post para todos os psicólogos ativos.
 * Cria um Aviso no dashboard e dispara e-mail.
 * @param {Object} post Objeto do Post criado
 * @param {String} type Tipo do post: 'forum' ou 'blog'
 */
const notifyNewPost = async (post, type) => {
    try {
        console.log(`[NotificationService] Iniciando notificação de novo post no ${type}. ID: ${post.id}`);

        // Avisos e e-mails de novos artigos do blog foram desativados para evitar ruído no mural do psicólogo
        if (type === 'blog') {
            console.log('[NotificationService] Aviso de novo artigo no blog e e-mail desativados para evitar ruído no mural.');
            return;
        }

        const authorId = post.PsychologistId || post.psychologistId || post.authorId || null;

        // 1. Não criamos mais aviso global no mural para cada novo tópico de terceiros no Fórum;
        //    apenas respostas diretas e orientações da moderação geram aviso pessoal no painel.
        // 2.5 Governança de cota diária Brevo (300/dia):
        // Máximo 1 disparo em massa por dia para novos tópicos do fórum
        const todayBrt = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
        if (db.SystemLog) {
            const alreadyDispatchedForumToday = await db.SystemLog.findOne({
                where: { message: `[FORUM_DAILY_EMAIL_SENT] ${todayBrt}` }
            }).catch(() => null);
            if (alreadyDispatchedForumToday) {
                console.log(`[NotificationService] Cota diária de e-mail de fórum (${todayBrt}) já enviada hoje. Aviso mantido no painel.`);
                return;
            }
        }
        const canSendBulk = await canDispatchEmailByQuota('bulk');
        if (!canSendBulk) {
            console.log('[NotificationService] E-mail em massa do fórum adiado para preservar cota crítica da Brevo.');
            return;
        }

        // 3. Buscar todos os psicólogos ativos (trial ou pago) para envios do fórum
        // Consideramos ativos aqueles com status 'active'
        const activePsis = await db.Psychologist.findAll({
            where: { status: 'active' },
            attributes: ['id', 'email', 'nome']
        });

        if (!activePsis.length) {
            console.log('[NotificationService] Nenhum psicólogo ativo encontrado para envio de e-mail.');
            return;
        }

        console.log(`[NotificationService] Preparando para enviar e-mails para ${activePsis.length} psicólogos ativos.`);

        // 3. Montar e disparar e-mails
        const frontendUrl = process.env.FRONTEND_URL || 'https://www.yelopsi.com.br';
        let link;
        if (type === 'blog') {
            link = `${frontendUrl}/blog/post/${post.slug}`;
        } else {
            link = `${frontendUrl}/psi/psi_dashboard?postId=${post.id}`;
        }
        
        for (const psi of activePsis) {
            // Não envia notificação de novo post para o próprio psicólogo que o publicou
            if (authorId && psi.id === authorId) {
                continue;
            }

            const psiName = psi.nome.split(' ')[0] || 'Psicólogo(a)';
            
            const title = `Novo conteúdo na Comunidade Yelo Psi ✨`;
            const contentTypeLabel = type === 'blog' ? '📄 Artigo Clínico' : '💬 Debate no Fórum';
            const content = `
                <p>Olá, <strong>${psiName}</strong>!</p>
                <p>Temos novidades fresquinhas na nossa rede. Um novo conteúdo acabou de ser publicado na comunidade e achamos que você vai gostar de conferir:</p>
                
                <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 14px; padding: 18px 20px; margin: 22px 0;">
                    <span style="font-size: 11px; font-weight: 700; color: #166534; text-transform: uppercase; letter-spacing: 0.5px;">${contentTypeLabel}</span>
                    <h3 style="color: #1B4332; font-size: 17px; margin: 6px 0 0 0; font-weight: 700;">
                        ${post.titulo || post.title}
                    </h3>
                </div>
                
                <p>Para ler a publicação completa e interagir com outros psicólogos, acesse agora pelo seu painel:</p>
                
                <div class="btn-container">
                    <a href="${link}" target="_blank" rel="noopener noreferrer" class="btn" style="display: inline-block; padding: 14px 34px; background-color: #1B4332; color: #FFFFFF !important; text-decoration: none; border-radius: 50px; font-weight: 600; font-size: 15px;">Acessar Conteúdo &rarr;</a>
                </div>
            `;

            const htmlEmail = getBaseTemplate(title, content, {
                tagText: type === 'blog' ? '● Blog Yelo' : '● Fórum Yelo Psi',
                preheader: `Novo conteúdo na Yelo: ${post.titulo || post.title}`
            });

            const mailOptions = {
                from: process.env.EMAIL_FROM || '"Yelo" <contato@yelopsi.com.br>',
                to: psi.email,
                subject: `Novo conteúdo para você na Yelo: ${post.titulo || post.title}`,
                html: htmlEmail
            };

            // Disparo respeitando reserva crítica da cota Brevo
            const allowedForRecipient = await canDispatchEmailByQuota('bulk');
            if (!allowedForRecipient) break;
            transporter.sendMail(mailOptions)
                .then(() => recordBrevoQuotaUsage(psi.email, mailOptions.subject, 'bulk'))
                .catch(err => {
                    console.error(`[NotificationService] Falha ao enviar e-mail para ${psi.email}:`, err.message);
                });
        }

        if (db.SystemLog) {
            const todayBrt = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
            await db.SystemLog.create({
                level: 'info',
                message: `[FORUM_DAILY_EMAIL_SENT] ${todayBrt}`,
                meta: { postId: post.id, recipientsCount: activePsis.length }
            }).catch(() => {});
        }

        console.log(`[NotificationService] Disparo de e-mails concluído.`);

    } catch (error) {
        console.error('[NotificationService] Erro na notificação de novo post:', error);
    }
};

module.exports = {
    notifyNewPost
};
