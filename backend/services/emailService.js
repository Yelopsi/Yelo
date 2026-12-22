// backend/services/emailService.js
const db = require('../models');
const nodemailer = require('nodemailer');

// Mapeamento de variáveis (Suporta tanto EMAIL_ quanto SMTP_)
const host = process.env.EMAIL_HOST || process.env.SMTP_HOST || 'smtp.gmail.com';
const port = process.env.EMAIL_PORT || process.env.SMTP_PORT || 587;
const user = process.env.EMAIL_USER || process.env.SMTP_USER;
const pass = process.env.EMAIL_PASS || process.env.SMTP_PASS;

if (!user || !pass) {
    console.error("⚠️ [EMAIL] ATENÇÃO: Credenciais de e-mail (SMTP_USER/PASS) não estão definidas no .env");
}

const transporter = nodemailer.createTransport({
    host: host,
    port: port,
    secure: parseInt(port) === 465, // true para 465, false para outras portas
    auth: {
        user: user || '',
        pass: pass || ''
    },
    debug: process.env.NODE_ENV !== 'production', // Desativa em produção
    logger: process.env.NODE_ENV !== 'production' // Desativa em produção
});

// ============================================================================
// O SEGREDO: TEMPLATE BASE MODERNO YELO (Design Editorial & Acolhedor 2026)
// ============================================================================
const getBaseTemplate = (title, content, options = {}) => {
    const frontendUrl = process.env.FRONTEND_URL || 'https://www.yelopsi.com.br';
    const tagText = options.tagText || '';
    const tagColor = options.tagColor || '#F0FDF4';
    const preheader = options.preheader || title;
    const year = new Date().getFullYear();
    const toEmail = options.toEmail || '';
    const unsubUrl = toEmail ? `${frontendUrl}/unsubscribe?email=${encodeURIComponent(toEmail)}` : `${frontendUrl}/unsubscribe`;
    const subUrl = toEmail ? `${frontendUrl}/subscribe?email=${encodeURIComponent(toEmail)}` : `${frontendUrl}/subscribe`;

    return `<!DOCTYPE html>
<html lang="pt-BR" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <title>${title}</title>
    <!--[if mso]>
    <style>
        table {border-collapse:collapse;border-spacing:0;margin:0;}
        div, td {padding:0;}
        div {margin:0 !important;}
    </style>
    <noscript>
        <xml>
            <o:OfficeDocumentSettings>
            <o:PixelsPerInch>96</o:PixelsPerInch>
            </o:OfficeDocumentSettings>
        </xml>
    </noscript>
    <![endif]-->
    <style>
        html, body {
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            background-color: #FAF8F5 !important;
            -webkit-text-size-adjust: 100%;
            -ms-text-size-adjust: 100%;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
        }
        table, td {
            mso-table-lspace: 0pt;
            mso-table-rspace: 0pt;
        }
        img {
            border: 0;
            height: auto;
            line-height: 100%;
            outline: none;
            text-decoration: none;
            -ms-interpolation-mode: bicubic;
        }
        .email-title {
            font-family: Georgia, 'New Kansas', 'Times New Roman', serif !important;
            color: #1B4332 !important;
            font-size: 25px !important;
            line-height: 1.3 !important;
            font-weight: 700 !important;
            margin: 0 0 18px 0 !important;
            letter-spacing: -0.3px !important;
        }
        .email-body p, .content p, p {
            color: #4A5568 !important;
            font-size: 15px !important;
            line-height: 1.68 !important;
            margin: 0 0 16px 0 !important;
        }
        .tag-pill {
            display: inline-block;
            background-color: #F0FDF4;
            color: #166534;
            border: 1px solid #BBF7D0;
            padding: 5px 14px;
            border-radius: 50px;
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.4px;
            text-transform: uppercase;
            margin-bottom: 16px;
        }
        .btn, .btn-yelo {
            display: inline-block !important;
            padding: 14px 34px !important;
            background-color: #1B4332 !important;
            color: #FFFFFF !important;
            text-decoration: none !important;
            border-radius: 50px !important;
            font-weight: 600 !important;
            font-size: 15px !important;
            text-align: center !important;
            box-shadow: 0 4px 14px rgba(27, 67, 50, 0.18) !important;
            mso-padding-alt: 0;
        }
        .btn:hover, .btn-yelo:hover {
            background-color: #2D6A4F !important;
        }
        .btn-container {
            text-align: center;
            margin: 28px 0 16px 0;
        }
        .highlight-box {
            background-color: #F8FAF7;
            border: 1px solid #E2EADF;
            border-radius: 16px;
            padding: 20px;
            margin: 24px 0;
        }
        .highlight-code {
            font-family: monospace;
            font-size: 13px;
            color: #1B4332;
            word-break: break-all;
            margin-top: 10px;
            font-weight: bold;
            background: #FFFFFF;
            padding: 12px 14px;
            border-radius: 8px;
            border: 1px solid #CBD5E1;
        }
        .outer-cell {
            padding: 28px 12px 28px 12px;
        }
        @media only screen and (max-width: 600px) {
            .outer-cell {
                padding: 16px 8px 16px 8px !important;
            }
            .email-container {
                width: 100% !important;
                max-width: 100% !important;
                border-radius: 16px !important;
            }
            .content-padding {
                padding: 24px 16px !important;
            }
            .email-title {
                font-size: 22px !important;
            }
            .kpi-table, .kpi-table tbody, .kpi-row {
                display: block !important;
                width: 100% !important;
            }
            .kpi-col {
                display: block !important;
                width: 100% !important;
                box-sizing: border-box !important;
                margin-bottom: 12px !important;
            }
            .kpi-spacer {
                display: none !important;
                width: 0 !important;
                height: 0 !important;
                font-size: 0 !important;
                line-height: 0 !important;
            }
            .btn, .btn-yelo {
                display: block !important;
                width: 100% !important;
                box-sizing: border-box !important;
                padding: 14px 18px !important;
            }
        }
    </style>
</head>
<body style="margin: 0; padding: 0; background-color: #FAF8F5;">

    <div style="display: none; font-size: 1px; color: #FAF8F5; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden;">
        ${preheader}
    </div>

    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #FAF8F5; table-layout: fixed;">
        <tr>
            <td align="center" class="outer-cell">
                
                <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" class="email-container" style="max-width: 600px; background-color: #FFFFFF; border-radius: 20px; overflow: hidden; border: 1px solid #EAE5DC; box-shadow: 0 10px 30px rgba(27, 67, 50, 0.04);">
                    
                    <tr>
                        <td style="height: 5px; background: linear-gradient(90deg, #1B4332 0%, #2D6A4F 65%, #FFEE8C 100%); font-size: 0; line-height: 0;">&nbsp;</td>
                    </tr>

                    <tr>
                        <td align="center" style="padding: 30px 35px 18px 35px; border-bottom: 1px solid #F5F1EB;">
                            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                                <tr>
                                    <td align="left">
                                        <img src="${frontendUrl}/assets/logos/logo-escura.png" alt="Yelo" width="112" style="display: block; max-width: 112px; height: auto;" />
                                    </td>
                                    <td align="right">
                                        <span style="font-size: 11px; font-weight: 600; color: #8C8275; letter-spacing: 0.5px; text-transform: uppercase;">Apoio Psicológico</span>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    <tr>
                        <td class="content-padding" style="padding: 34px 35px 28px 35px;">
                            ${tagText ? `<div><span class="tag-pill" style="background-color: ${tagColor}; border-color: ${tagColor === '#FEF3C7' ? '#FDE68A' : '#BBF7D0'}; color: ${tagColor === '#FEF3C7' ? '#92400E' : '#166534'};">${tagText}</span></div>` : ''}
                            <h1 class="email-title">${title}</h1>
                            <div class="email-body" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
                                ${content}
                            </div>

                            <div style="margin-top: 32px; padding-top: 22px; border-top: 1px solid #F5F1EB;">
                                <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                                    <tr>
                                        <td>
                                            <p style="margin: 0; font-size: 14px; color: #1B4332; font-weight: 600;">Com carinho,</p>
                                            <p style="margin: 2px 0 0 0; font-size: 13px; color: #718096;">Equipe Yelo • Apoio ao Psicólogo</p>
                                        </td>
                                        <td align="right">
                                            <span style="font-size: 20px;">💛</span>
                                        </td>
                                    </tr>
                                </table>
                            </div>
                        </td>
                    </tr>

                    <tr>
                        <td style="background-color: #FAF8F5; padding: 22px 28px; text-align: center; border-top: 1px solid #EAE5DC;">
                            <p style="margin: 0 0 12px 0; font-size: 12px; color: #718096; font-weight: 500;">
                                <a href="${frontendUrl}/login" target="_blank" rel="noopener noreferrer" style="color: #1B4332; text-decoration: underline; font-weight: 600;">Meu Consultório</a> &nbsp;&bull;&nbsp;
                                <a href="${frontendUrl}/psi/psi_dashboard?page=psi_forum.html" target="_blank" rel="noopener noreferrer" style="color: #1B4332; text-decoration: underline; font-weight: 600;">Fórum de Psicólogos</a> &nbsp;&bull;&nbsp;
                                <a href="${frontendUrl}/ajuda" target="_blank" rel="noopener noreferrer" style="color: #1B4332; text-decoration: underline; font-weight: 600;">Central de Ajuda</a>
                            </p>
                            <p style="margin: 0 0 6px 0; font-size: 12px; color: #A0AEC0; line-height: 1.5;">
                                Você está recebendo este e-mail porque possui cadastro profissional na plataforma Yelo.
                            </p>
                            <p style="margin: 0 0 12px 0; font-size: 11px; color: #718096; line-height: 1.5;">
                                Deseja pausar notificações ou cancelar o recebimento? 
                                <a href="${unsubUrl}" target="_blank" rel="noopener noreferrer" style="color: #1B4332; text-decoration: underline; font-weight: 600;">Cancelar inscrição (Unsubscribe)</a>
                                &nbsp;&bull;&nbsp;
                                <a href="${subUrl}" target="_blank" rel="noopener noreferrer" style="color: #1B4332; text-decoration: underline; font-weight: 600;">Gerenciar Inscrição (Subscribe)</a>
                            </p>
                            <p style="margin: 0; font-size: 11px; color: #CBD5E1;">
                                &copy; ${year} Yelo &bull; Apoio Psicológico e Saúde Mental. Todos os direitos reservados.
                            </p>
                        </td>
                    </tr>

                </table>

            </td>
        </tr>
    </table>
</body>
</html>`;
};

// Controle inteligente da cota diária Brevo (300/dia no plano gratuito)
// Reserva sempre uma margem para e-mails críticos (cobrança, senha, confirmação, boas-vindas)
const BREVO_DAILY_LIMIT = parseInt(process.env.BREVO_DAILY_LIMIT || '290', 10);
const BREVO_CRITICAL_RESERVE = parseInt(process.env.BREVO_CRITICAL_RESERVE || '70', 10);
let dailyQuotaCounter = { dayBrt: null, count: 0 };

const getTodayBrtStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

const canDispatchEmailByQuota = async (priority = 'critical') => {
    const todayBrt = getTodayBrtStr();
    if (dailyQuotaCounter.dayBrt !== todayBrt) {
        dailyQuotaCounter = { dayBrt: todayBrt, count: 0 };
        // Sincroniza contagem do dia em SystemLogs ao virar o dia/reiniciar servidor
        if (db.SystemLog && db.Sequelize?.Op) {
            try {
                const startBrt = new Date(`${todayBrt}T00:00:00.000-03:00`);
                const loggedToday = await db.SystemLog.count({
                    where: {
                        message: { [db.Sequelize.Op.like]: '[YELO_EMAIL_QUOTA]%' },
                        createdAt: { [db.Sequelize.Op.gte]: startBrt }
                    }
                });
                dailyQuotaCounter.count = loggedToday || 0;
            } catch (_) {}
        }
    }

    if (priority === 'bulk') {
        const bulkCap = Math.max(0, BREVO_DAILY_LIMIT - BREVO_CRITICAL_RESERVE);
        if (dailyQuotaCounter.count >= bulkCap) {
            console.warn(`⚠️ [BREVO QUOTA] Disparo em massa bloqueado para preservar cota crítica (${dailyQuotaCounter.count}/${BREVO_DAILY_LIMIT} no dia ${todayBrt}).`);
            return false;
        }
    }
    return true;
};

const recordBrevoQuotaUsage = async (to, subject, priority = 'critical') => {
    const todayBrt = getTodayBrtStr();
    if (dailyQuotaCounter.dayBrt !== todayBrt) {
        dailyQuotaCounter = { dayBrt: todayBrt, count: 0 };
    }
    dailyQuotaCounter.count += 1;
    // Persiste amostra leve em SystemLog para manter proteção entre restarts
    if (db.SystemLog && process.env.NODE_ENV !== 'test') {
        db.SystemLog.create({
            level: 'info',
            message: `[YELO_EMAIL_QUOTA] ${priority}`,
            meta: { toDomain: String(to || '').split('@')[1] || null, subject: String(subject || '').slice(0, 60), dayBrt: todayBrt }
        }).catch(() => {});
    }
};

exports.canDispatchEmailByQuota = canDispatchEmailByQuota;
exports.recordBrevoQuotaUsage = recordBrevoQuotaUsage;
exports.getBrevoDailyQuotaStatus = () => ({
    dayBrt: dailyQuotaCounter.dayBrt || getTodayBrtStr(),
    usedToday: dailyQuotaCounter.count,
    dailyLimit: BREVO_DAILY_LIMIT,
    criticalReserve: BREVO_CRITICAL_RESERVE
});

// Função genérica de envio
const sendEmail = async (to, subject, html, options = {}) => {
    const priority = options.priority === 'bulk' ? 'bulk' : 'critical';
    const allowed = await canDispatchEmailByQuota(priority);
    if (!allowed) {
        return { skippedByQuota: true };
    }

    try {
        const frontendUrl = process.env.FRONTEND_URL || 'https://www.yelopsi.com.br';
        const unsubUrl = `${frontendUrl}/unsubscribe?email=${encodeURIComponent(to)}`;
        const mailPayload = {
            from: process.env.EMAIL_FROM || '"Yelo Saúde Mental" <contato@yelopsi.com.br>', 
            to,
            subject,
            html,
            headers: {
                'List-Unsubscribe': `<${unsubUrl}>`,
                'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
            }
        };
        if (Array.isArray(options.attachments) && options.attachments.length > 0) {
            mailPayload.attachments = options.attachments;
        }
        await transporter.sendMail(mailPayload);
        await recordBrevoQuotaUsage(to, subject, priority);
        console.log(`📧 E-mail enviado para ${to}: ${subject}`);
    } catch (error) {
        console.error(`❌ Erro ao enviar e-mail para ${to}:`, error.message);
        try {
            if (db.SystemLog) {
                await db.SystemLog.create({
                    level: 'error',
                    message: `[EMAIL_FAIL] Falha ao enviar para ${to}: ${error.message}`,
                    meta: { subject, error: error.stack }
                });
            }
        } catch (e) { console.error("Falha ao salvar log de email:", e.message); }

        throw error;
    }
};

exports.sendEmail = sendEmail;
exports.getBaseTemplate = getBaseTemplate;

const emailCtaBtn = (url, label) => `
        <div class="btn-container">
            <a href="${url}" target="_blank" rel="noopener noreferrer" class="btn" style="display: inline-block; padding: 14px 34px; background-color: #1B4332; color: #FFFFFF !important; text-decoration: none; border-radius: 50px; font-weight: 600; font-size: 15px;">${label} &rarr;</a>
        </div>
`;
exports.emailCtaBtn = emailCtaBtn;

const escapeHtml = (str) => String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const getPsiFirstName = (userOrName) => {
    const raw = typeof userOrName === 'string' ? userOrName : (userOrName?.nome || '');
    if (!raw) return 'Profissional';
    const cleaned = raw.trim().replace(/^(dr\(a\)\.?|dra?\.?)\s+/i, '');
    return cleaned.split(' ')[0] || 'Profissional';
};

const formatBillingDueDateBR = (dueDate, fallback = 'Em aberto') => {
    if (!dueDate) return fallback;
    const raw = String(dueDate).trim();
    if (!raw) return fallback;
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
        const [y, m, d] = raw.slice(0, 10).split('-');
        return `${d}/${m}/${y}`;
    }
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return fallback;
    try {
        return parsed.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    } catch (_) {
        return parsed.toISOString().slice(0, 10).split('-').reverse().join('/');
    }
};

const resolvePixCopyPasteCode = async (payment = {}) => {
    if (payment.pixTransaction || payment.payload) {
        return payment.pixTransaction || payment.payload;
    }
    if (String(payment.billingType || '').toUpperCase() !== 'PIX' || !payment.id) {
        return null;
    }
    const asaasKey = process.env.ASAAS_API_KEY ? process.env.ASAAS_API_KEY.trim() : '';
    if (!asaasKey) return null;
    try {
        let asaasUrl = (process.env.ASAAS_API_URL || 'https://sandbox.asaas.com/api/v3').trim().replace(/\/+$/, '');
        if (asaasUrl.includes('sandbox.asaas.com') && !asaasUrl.includes('/api')) {
            asaasUrl = asaasUrl.replace('sandbox.asaas.com', 'sandbox.asaas.com/api');
        }
        const fetchFn = typeof global.fetch === 'function' ? global.fetch : require('node-fetch');
        const qrRes = await fetchFn(`${asaasUrl}/payments/${payment.id}/pixQrCode`, {
            headers: { 'access_token': asaasKey }
        });
        if (!qrRes.ok) return null;
        const qrData = await qrRes.json().catch(() => null);
        return qrData?.payload || null;
    } catch (_) {
        return null;
    }
};

const buildPixCopyPasteHtml = (pixCode) => {
    const cleanCode = String(pixCode || '').replace(/[\r\n\t]+/g, '').trim();
    if (!cleanCode) return '';

    return `
        <div style="margin-top: 18px; padding-top: 16px; border-top: 1px dashed #CBD5E1;">
            <p style="margin: 0 0 8px 0; font-size: 12px; color: #475569; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px;">Código PIX Copia e Cola</p>
            <div style="background-color: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 10px; padding: 12px 14px; font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; font-size: 12px; line-height: 1.5; color: #1B4332; word-break: break-all; -webkit-user-select: all; user-select: all;"><a name="pix" style="color: #1B4332 !important; text-decoration: none !important; cursor: text !important; -webkit-user-select: all; user-select: all;">${cleanCode}</a></div>
            <p style="margin: 8px 0 0 0; font-size: 11px; color: #64748B;">Toque e segure no código acima para selecionar tudo e copiar, ou clique no botão abaixo para abrir sua fatura e copiar em 1 toque.</p>
        </div>
    `;
};

exports.sendBillCreatedEmail = async (user, payment = {}) => {
    const valor = parseFloat(payment.value || 99).toFixed(2).replace('.', ',');
    const vencimento = formatBillingDueDateBR(payment.dueDate, 'Em aberto');
    const title = 'Sua fatura da Yelo está disponível 💳';
    const psiName = getPsiFirstName(user);
    const assinaturasUrl = `${(process.env.FRONTEND_URL || 'https://www.yelopsi.com.br').replace(/\/+$/, '')}/assinatura`;
    const invoiceUrl = payment.invoiceUrl || assinaturasUrl;
    const pixCode = await resolvePixCopyPasteCode(payment);
    const pixBlock = buildPixCopyPasteHtml(pixCode, invoiceUrl);

    const content = `
        <p>Olá, <strong>${psiName}</strong>!</p>
        <p>Sua nova fatura mensal referente à assinatura na Yelo já está disponível para pagamento seguro.</p>
        <p>Com a assinatura em dia, seu perfil segue visível nas buscas de novos pacientes e com acesso completo à comunidade.</p>
        
        <div style="background-color: #FAF8F5; border: 1px solid #EAE5DC; border-radius: 16px; padding: 22px; margin: 24px 0;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                    <td>
                        <span style="font-size: 12px; font-weight: 600; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px;">Valor da Mensalidade</span>
                        <div style="font-size: 32px; font-weight: 800; color: #1B4332; margin: 4px 0;">R$ ${valor}</div>
                    </td>
                    <td align="right" style="vertical-align: middle;">
                        <span style="background-color: #FEF3C7; color: #92400E; font-size: 12px; font-weight: 700; padding: 6px 14px; border-radius: 50px; display: inline-block; white-space: nowrap;">
                            Vence em ${vencimento}
                        </span>
                    </td>
                </tr>
            </table>
            ${pixBlock}
        </div>

        ${emailCtaBtn(invoiceUrl, 'Visualizar e Pagar Fatura')}
    `;
    await sendEmail(user.email, '💳 Sua fatura da Yelo está disponível', getBaseTemplate(title, content, {
        tagText: '● Fatura Disponível',
        tagColor: '#F1F5F9',
        toEmail: user.email
    }));
};

exports.sendDueDateWarningEmail = async (user, payment = {}) => {
    const valor = parseFloat(payment.value || 99).toFixed(2).replace('.', ',');
    const vencimento = formatBillingDueDateBR(payment.dueDate, 'Hoje');
    const daysUntilDue = typeof payment.daysUntilDue === 'number' ? payment.daysUntilDue : 0;
    const isDueToday = daysUntilDue <= 0;
    const psiName = getPsiFirstName(user);
    const assinaturasUrl = `${(process.env.FRONTEND_URL || 'https://www.yelopsi.com.br').replace(/\/+$/, '')}/assinatura`;
    const invoiceUrl = payment.invoiceUrl || assinaturasUrl;
    const pixCode = await resolvePixCopyPasteCode(payment);
    const pixBlock = buildPixCopyPasteHtml(pixCode, invoiceUrl);

    const dueBadgeText = isDueToday
        ? `Vence Hoje (${vencimento})`
        : (daysUntilDue === 1 ? `Vence Amanhã (${vencimento})` : `Vence em ${daysUntilDue} dias (${vencimento})`);

    const title = isDueToday
        ? 'Sua fatura da Yelo vence hoje ⚠️'
        : `Sua renovação na Yelo está chegando 🔔`;

    const subject = isDueToday
        ? `⚠️ Sua fatura da Yelo vence hoje (${vencimento})`
        : `🔔 Sua fatura da Yelo vence em ${vencimento}`;

    const introParagraph = isDueToday
        ? `A mensalidade da sua assinatura na Yelo vence <strong>hoje</strong> (${vencimento}). Para evitar qualquer interrupção na visibilidade do seu consultório, você pode concluir o pagamento em poucos segundos abaixo.`
        : `Passando para avisar que a sua mensalidade da Yelo vence em <strong>${daysUntilDue} ${daysUntilDue === 1 ? 'dia' : 'dias'}</strong> (${vencimento}). Já deixamos o link da fatura e o código PIX prontos abaixo caso prefira adiantar.`;

    const content = `
        <p>Olá, <strong>${psiName}</strong>!</p>
        <p>${introParagraph}</p>

        <div style="background-color: #FAF8F5; border: 1px solid #EAE5DC; border-radius: 16px; padding: 22px; margin: 24px 0;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                    <td>
                        <span style="font-size: 12px; font-weight: 600; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px;">Valor da Mensalidade</span>
                        <div style="font-size: 32px; font-weight: 800; color: #1B4332; margin: 4px 0;">R$ ${valor}</div>
                    </td>
                    <td align="right" style="vertical-align: middle;">
                        <span style="background-color: #FEF3C7; color: #92400E; font-size: 12px; font-weight: 700; padding: 6px 14px; border-radius: 50px; display: inline-block; white-space: nowrap;">
                            ${dueBadgeText}
                        </span>
                    </td>
                </tr>
            </table>
            ${pixBlock}
        </div>

        ${emailCtaBtn(invoiceUrl, 'Visualizar e Pagar Fatura')}
    `;
    await sendEmail(user.email, subject, getBaseTemplate(title, content, {
        tagText: isDueToday ? '● Vence Hoje' : '● Aviso de Vencimento',
        tagColor: '#FEF3C7',
        toEmail: user.email
    }));
};

exports.sendDigitableLineEmail = async (user, payment) => {
    let linha = payment.pixTransaction || payment.nossoNumero || "Acesse sua fatura para ver o código de pagamento";
    const valor = parseFloat(payment.value || 99).toFixed(2).replace('.', ',');
    const vencimento = payment.dueDate ? payment.dueDate.split('-').reverse().join('/') : 'Hoje';
    const title = 'Código para pagamento da sua fatura Yelo 💳';
    const psiName = getPsiFirstName(user);
    const invoiceUrl = payment.invoiceUrl || `${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/login`;
    
    if (payment.billingType === 'PIX') {
        try {
            const fetch = require('node-fetch');
            let ASAAS_API_URL = process.env.ASAAS_API_URL || 'https://sandbox.asaas.com/v3';
            ASAAS_API_URL = ASAAS_API_URL.trim().replace(/\/+$/, '');
            if (ASAAS_API_URL.includes('sandbox.asaas.com') && !ASAAS_API_URL.includes('/api')) {
                ASAAS_API_URL = ASAAS_API_URL.replace('sandbox.asaas.com', 'sandbox.asaas.com/api');
            }
            const ASAAS_API_KEY = process.env.ASAAS_API_KEY ? process.env.ASAAS_API_KEY.trim() : '';
            const qrRes = await fetch(`${ASAAS_API_URL}/payments/${payment.id}/pixQrCode`, { headers: { 'access_token': ASAAS_API_KEY } });
            const qrData = await qrRes.json();
            if (qrData.payload) linha = qrData.payload;
        } catch(e) {}
    }

    const isPix = payment.billingType === 'PIX';
    const codeLabel = isPix ? 'Código PIX Copia e Cola' : 'Linha Digitável do Boleto';

    const content = `
        <p>Olá, <strong>${psiName}</strong>!</p>
        <p>Para facilitar o seu dia a dia, preparamos o código direto para pagamento da sua fatura que vence <strong>hoje</strong>.</p>
        
        <div style="background-color: #FAF8F5; border: 1px solid #EAE5DC; border-radius: 16px; padding: 22px; margin: 24px 0;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                    <td>
                        <span style="font-size: 12px; font-weight: 600; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px;">Valor a Pagar</span>
                        <div style="font-size: 32px; font-weight: 800; color: #1B4332; margin: 4px 0;">R$ ${valor}</div>
                    </td>
                    <td align="right" style="vertical-align: middle;">
                        <span style="background-color: #FEF3C7; color: #92400E; font-size: 12px; font-weight: 700; padding: 6px 14px; border-radius: 50px; display: inline-block; white-space: nowrap;">
                            Vence Hoje (${vencimento})
                        </span>
                    </td>
                </tr>
            </table>

            <div style="margin-top: 18px; padding-top: 16px; border-top: 1px dashed #CBD5E1;">
                <p style="margin: 0 0 8px 0; font-size: 12px; color: #475569; font-weight: 600;">${codeLabel}:</p>
                <div class="highlight-code">
                    ${linha}
                </div>
            </div>
        </div>

        <p style="font-size: 13px; color: #64748B; text-align: center;">Copie o código acima e cole diretamente no aplicativo do seu banco.</p>

        ${emailCtaBtn(invoiceUrl, 'Abrir Fatura Completa')}
    `;
    await sendEmail(user.email, '💳 Código de Pagamento: Sua fatura Yelo vence hoje', getBaseTemplate(title, content, {
        tagText: isPix ? '● PIX Vence Hoje' : '● Boleto Vence Hoje',
        tagColor: '#FEF3C7',
        toEmail: user.email
    }));
};

exports.sendOverdueEmail = async (user, payment = {}) => {
    const valor = parseFloat(payment.value || 99).toFixed(2).replace('.', ',');
    const vencimento = formatBillingDueDateBR(payment.dueDate, 'Em atraso');
    const title = 'Não identificamos o pagamento da sua fatura ⚠️';
    const psiName = getPsiFirstName(user);
    const assinaturasUrl = `${(process.env.FRONTEND_URL || 'https://www.yelopsi.com.br').replace(/\/+$/, '')}/assinatura`;
    const invoiceUrl = payment.invoiceUrl || assinaturasUrl;
    const pixCode = await resolvePixCopyPasteCode(payment);
    const pixBlock = buildPixCopyPasteHtml(pixCode, invoiceUrl);

    const content = `
        <p>Olá, <strong>${psiName}</strong>.</p>
        <p>Ainda não identificamos a compensação da sua mensalidade na Yelo referente ao vencimento em <strong>${vencimento}</strong>.</p>
        
        <div style="background-color: #FEF2F2; border: 1px solid #FECACA; border-radius: 16px; padding: 22px; margin: 24px 0;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                    <td>
                        <span style="font-size: 12px; font-weight: 600; color: #991B1B; text-transform: uppercase; letter-spacing: 0.5px;">Fatura Pendente</span>
                        <div style="font-size: 32px; font-weight: 800; color: #7F1D1D; margin: 4px 0;">R$ ${valor}</div>
                    </td>
                    <td align="right" style="vertical-align: middle;">
                        <span style="background-color: #FEE2E2; color: #991B1B; font-size: 12px; font-weight: 700; padding: 6px 14px; border-radius: 50px; display: inline-block; white-space: nowrap;">
                            Venceu em ${vencimento}
                        </span>
                    </td>
                </tr>
            </table>
            <p style="margin: 14px 0 0 0; font-size: 13px; color: #991B1B; line-height: 1.5;">
                Para manter seu perfil ativo nas buscas de pacientes sem pausa no atendimento, regularize sua assinatura pelo botão abaixo ou pague usando o código PIX.
            </p>
            ${pixBlock}
        </div>

        <p style="font-size: 13px; color: #64748B;"><em>Se o código anterior estiver expirado, acesse sua área de assinatura ou abra a fatura para gerar um novo PIX na hora.</em></p>

        ${emailCtaBtn(invoiceUrl, 'Regularizar Assinatura Agora')}
    `;
    await sendEmail(user.email, '⚠️ Pendência na sua assinatura Yelo', getBaseTemplate(title, content, {
        tagText: '● Regularização Pendente',
        tagColor: '#FEF2F2',
        toEmail: user.email
    }));
};

exports.sendBillUpdatedEmail = async (user, payment) => {
    const valor = parseFloat(payment.value || 99).toFixed(2).replace('.', ',');
    const vencimento = payment.dueDate ? payment.dueDate.split('-').reverse().join('/') : 'Atualizado';
    const title = 'Atualização na sua fatura da Yelo ✨';
    const psiName = getPsiFirstName(user);
    const invoiceUrl = payment.invoiceUrl || `${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/login`;

    const content = `
        <p>Olá, <strong>${psiName}</strong>.</p>
        <p>Informamos que os dados da sua fatura foram atualizados no sistema (novo vencimento ou ajuste de valor).</p>
        
        <div style="background-color: #FAF8F5; border: 1px solid #EAE5DC; border-radius: 16px; padding: 22px; margin: 24px 0;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                    <td>
                        <span style="font-size: 12px; font-weight: 600; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px;">Novo Valor</span>
                        <div style="font-size: 32px; font-weight: 800; color: #1B4332; margin: 4px 0;">R$ ${valor}</div>
                    </td>
                    <td align="right" style="vertical-align: middle;">
                        <span style="background-color: #F1F5F9; color: #334155; font-size: 12px; font-weight: 700; padding: 6px 14px; border-radius: 50px; display: inline-block; white-space: nowrap;">
                            Novo Vencimento: ${vencimento}
                        </span>
                    </td>
                </tr>
            </table>
        </div>

        <p>Acesse o link seguro abaixo para conferir os detalhes e efetuar o pagamento atualizado:</p>

        ${emailCtaBtn(invoiceUrl, 'Visualizar Fatura Atualizada')}
    `;
    await sendEmail(user.email, 'Atualização na sua fatura da Yelo', getBaseTemplate(title, content, {
        tagText: '● Fatura Atualizada',
        tagColor: '#F1F5F9',
        toEmail: user.email
    }));
};

exports.sendInvitationEmail = async (candidate, invitationLink) => {
    const title = 'Uma vaga foi liberada para o seu consultório 🎉';
    const candidateName = candidate.nome ? candidate.nome.split(' ')[0] : 'Profissional';

    const content = `
        <p>Olá, <strong>${candidateName}</strong>!</p>
        <p>Temos uma excelente notícia para você: uma vaga foi aberta para a sua especialidade clínica no ecossistema da Yelo Psi.</p>
        <p>Nossa plataforma conecta você a pacientes qualificados através de um algoritmo ético de afinidade terapêutica, além de dar acesso ao Fórum exclusivo de psicólogos.</p>
        
        <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 22px; margin: 24px 0;">
            <strong style="color: #1B4332; font-size: 14px; display: block; margin-bottom: 8px;">O que te espera na Yelo:</strong>
            <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.6;">
                • Perfil público otimizado com biografia, abordagem e horários.<br>
                • Contatos diretos de pacientes sem comissões intermediárias.<br>
                • Comunidade exclusiva de discussão e troca clínica.
            </p>
        </div>

        <p>O seu link de acesso exclusivo é válido por 7 dias. Clique abaixo para concluir o seu cadastro:</p>

        ${emailCtaBtn(invitationLink, 'Concluir Meu Cadastro')}
    `;
    await sendEmail(candidate.email, '🎉 Seu convite para a Yelo chegou!', getBaseTemplate(title, content, {
        tagText: '🎉 Convite Exclusivo',
        tagColor: '#F0FDF4',
        toEmail: candidate.email
    }));
};

exports.sendPaymentConfirmationEmail = async (user, planType, value) => {
    const valor = parseFloat(value || 99).toFixed(2).replace('.', ',');
    const plano = planType || 'Ecossistema Yelo';
    const title = 'Pagamento Confirmado com Sucesso! ✅';
    const psiName = getPsiFirstName(user);
    const loginUrl = `${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/login`;

    const content = `
        <p>Olá, <strong>${psiName}</strong>!</p>
        <p>Confirmamos o recebimento do pagamento da sua assinatura. Muito obrigado pela confiança e por fazer parte da comunidade Yelo.</p>
        
        <div style="background-color: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 16px; padding: 22px; margin: 24px 0;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                    <td>
                        <span style="font-size: 12px; font-weight: 600; color: #166534; text-transform: uppercase; letter-spacing: 0.5px;">Assinatura Ativa</span>
                        <div style="font-size: 30px; font-weight: 800; color: #1B4332; margin: 4px 0;">R$ ${valor}</div>
                        <p style="margin: 4px 0 0 0; font-size: 13px; color: #166534; font-weight: 600;">Plano ${plano}</p>
                    </td>
                    <td align="right" style="vertical-align: middle;">
                        <span style="background-color: #DCFCE7; color: #15803D; font-size: 12px; font-weight: 700; padding: 6px 14px; border-radius: 50px; display: inline-block;">
                            ● Perfil Ativo
                        </span>
                    </td>
                </tr>
            </table>
        </div>

        <p>O seu perfil segue 100% ativo e visível nas buscas de pacientes, e suas ferramentas de gestão de consultório estão liberadas.</p>

        ${emailCtaBtn(loginUrl, 'Acessar Meu Consultório')}
    `;
    await sendEmail(user.email, '✅ Pagamento Confirmado - Yelo', getBaseTemplate(title, content, {
        tagText: '✅ Assinatura Confirmada',
        tagColor: '#F0FDF4',
        toEmail: user.email
    }));
};

exports.sendPaymentFailedEmail = async (user, invoiceUrlOrPayment) => {
    const isPaymentObj = invoiceUrlOrPayment && typeof invoiceUrlOrPayment === 'object';
    const payment = isPaymentObj ? invoiceUrlOrPayment : {};
    const rawUrl = isPaymentObj ? payment.invoiceUrl : invoiceUrlOrPayment;
    const assinaturasUrl = `${(process.env.FRONTEND_URL || 'https://www.yelopsi.com.br').replace(/\/+$/, '')}/assinatura`;
    const link = (rawUrl && !String(rawUrl).endsWith('/login')) ? rawUrl : assinaturasUrl;
    const valor = payment.value ? `R$ ${parseFloat(payment.value).toFixed(2).replace('.', ',')}` : null;
    const failReason = payment.creditCard?.returnMessage || null;
    const title = 'Ação Necessária: Falha no processamento da assinatura ⚠️';
    const psiName = getPsiFirstName(user);

    const content = `
        <p>Olá, <strong>${psiName}</strong>.</p>
        <p>Houve uma falha ao tentar processar a cobrança${valor ? ` de <strong>${valor}</strong>` : ''} da sua mensalidade no cartão de crédito cadastrado.</p>
        
        <div style="background-color: #FEF2F2; border: 1px solid #FECACA; border-radius: 16px; padding: 22px; margin: 24px 0;">
            <p style="margin: 0; font-size: 14px; color: #991B1B; font-weight: 600;">
                O que acontece agora?
            </p>
            ${failReason ? `<p style="margin: 8px 0 0 0; font-size: 13px; color: #991B1B;"><strong>Motivo informado:</strong> ${failReason}</p>` : ''}
            <p style="margin: 8px 0 0 0; font-size: 13px; color: #7F1D1D; line-height: 1.5;">
                Para que sua visibilidade para novos pacientes não seja interrompida, por favor acesse o link abaixo para atualizar os dados do cartão ou efetuar o pagamento via PIX.
            </p>
        </div>

        ${emailCtaBtn(link, 'Atualizar Cartão ou Pagar')}
    `;
    await sendEmail(user.email, 'Ação Necessária: Falha no Pagamento da Assinatura', getBaseTemplate(title, content, {
        tagText: '⚠️ Falha no Pagamento',
        tagColor: '#FEF2F2',
        toEmail: user.email
    }));
};

exports.sendSubscriptionCancelledEmail = async (user) => {
    const title = 'Sua assinatura foi pausada 💛';
    const psiName = getPsiFirstName(user);
    const feedbackUrl = `${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/feedback?psiId=${user.id}`;
    const reactivateUrl = `${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/login`;

    const content = `
        <p>Olá, <strong>${psiName}</strong>,</p>
        <p>Confirmamos o cancelamento da renovação automática da sua assinatura. Seu perfil deixará de ser exibido nas buscas ao término do período vigente já pago.</p>
        
        <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 22px; margin: 24px 0;">
            <strong style="color: #1B4332; font-size: 14px; display: block; margin-bottom: 6px;">Como foi sua experiência?</strong>
            <p style="margin: 0 0 14px 0; font-size: 13px; color: #475569; line-height: 1.5;">
                Sua percepção é muito valiosa para continuarmos aprimorando a Yelo para toda a comunidade. Leva menos de 1 minuto para nos contar o que podemos melhorar:
            </p>
            <a href="${feedbackUrl}" target="_blank" rel="noopener noreferrer" style="color: #166534; font-weight: 700; text-decoration: underline; font-size: 13px;">👉 Deixar meu Feedback Rápido</a>
        </div>

        <p>Se em qualquer momento você desejar voltar a expandir seus atendimentos conosco, nossas portas estarão sempre abertas.</p>

        ${emailCtaBtn(reactivateUrl, 'Reativar Meu Consultório')}
    `;
    await sendEmail(user.email, 'Sua Assinatura na Yelo foi Cancelada', getBaseTemplate(title, content, {
        tagText: '● Assinatura Pausada',
        tagColor: '#F1F5F9',
        toEmail: user.email
    }));
};

exports.sendWelcomeEmail = async (user, type) => {
    if (type === 'psychologist' || !type) {
        const psiName = getPsiFirstName(user);
        const title = 'Seu consultório na Yelo está pronto para nascer ✨';
        const content = `
            <p>Olá, <strong>${psiName}</strong>!</p>
            <p>Estamos muito felizes em receber você no ecossistema Yelo Psi. Nosso compromisso é conectar a sua prática clínica a pacientes que realmente valorizam seu método e abordagem terapêutica.</p>
            <p>Para que o nosso algoritmo de match inteligente comece a direcionar pacientes qualificados para a sua agenda, o primeiro passo é concluir o preenchimento do seu perfil profissional.</p>
            
            <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 22px; margin: 24px 0;">
                <strong style="color: #1B4332; font-size: 14px; display: block; margin-bottom: 12px;">Próximos passos recomendados:</strong>
                <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                    <tr>
                        <td width="26" style="vertical-align: top; font-size: 14px;">1.</td>
                        <td style="font-size: 13px; color: #475569; padding-bottom: 8px;"><strong>Foto acolhedora:</strong> Perfis com fotos humanizadas recebem até 3.2x mais contatos.</td>
                    </tr>
                    <tr>
                        <td width="26" style="vertical-align: top; font-size: 14px;">2.</td>
                        <td style="font-size: 13px; color: #475569; padding-bottom: 8px;"><strong>Biografia clara:</strong> Destaque suas especialidades e como você conduz suas sessões.</td>
                    </tr>
                    <tr>
                        <td width="26" style="vertical-align: top; font-size: 14px;">3.</td>
                        <td style="font-size: 13px; color: #475569;"><strong>Conheça o Fórum:</strong> Interaja com outros profissionais em nossa sala de debates clínicos.</td>
                    </tr>
                </table>
            </div>

            ${emailCtaBtn(`${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/login`, 'Configurar Meu Consultório')}
        `;
        await sendEmail(user.email, '🎉 Seja Muito Bem-vindo(a) à Yelo Psi!', getBaseTemplate(title, content, {
            tagText: '🎉 Seja Muito Bem-vindo(a)',
            tagColor: '#F0FDF4',
            toEmail: user.email
        }));
    } else {
        const title = 'Boas-vindas à Yelo! 💛';
        const patientName = user.nome ? user.nome.split(' ')[0] : '';
        const questionarioUrl = `${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/questionario`;

        const content = `
            <p>Olá, <strong>${patientName}</strong>!</p>
            <p>Criamos a Yelo para ser um espaço seguro, acolhedor e humanizado na sua busca pelo profissional ideal.</p>
            
            <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 22px; margin: 24px 0;">
                <strong style="color: #1B4332; font-size: 14px; display: block; margin-bottom: 8px;">Encontre o psicólogo certo para você:</strong>
                <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.6;">
                    Nosso questionário rápido analisa suas preferências de abordagem, valores de consulta e formato de atendimento para conectar você a quem realmente entende seu momento de vida.
                </p>
            </div>

            ${emailCtaBtn(questionarioUrl, 'Encontrar Meu Psicólogo')}
        `;
        await sendEmail(user.email, '💛 Boas-vindas à Yelo!', getBaseTemplate(title, content, {
            tagText: '💛 Boas-vindas à Yelo',
            tagColor: '#FEF3C7',
            toEmail: user.email
        }));
    }
};

exports.sendPasswordResetEmail = async (user, resetLink) => {
    const title = 'Redefinição de Senha 🔒';
    const userName = user.nome ? user.nome.split(' ')[0] : 'Usuário';

    const content = `
        <p>Olá, <strong>${userName}</strong>!</p>
        <p>Recebemos uma solicitação para redefinir a senha de acesso da sua conta na plataforma Yelo.</p>
        
        <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 20px; margin: 24px 0;">
            <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.5;">
                Por motivos de segurança, este link é temporário. Se você não solicitou a redefinição, nenhuma ação é necessária e sua senha atual continuará válida.
            </p>
        </div>

        ${emailCtaBtn(resetLink, 'Redefinir Minha Senha')}
    `;
    await sendEmail(user.email, '🔒 Redefinição de Senha - Yelo', getBaseTemplate(title, content, {
        tagText: '🔒 Segurança da Conta',
        tagColor: '#F1F5F9',
        toEmail: user.email
    }));
};

exports.sendRemarketingEmail = async (user, step) => {
    let titulo = '';
    let msg = '';
    let tagText = '● Consultório Yelo';
    let tagColor = '#F0FDF4';
    const psiName = getPsiFirstName(user);
    const loginUrl = `${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/login`;
    
    if (step === 1) {
        titulo = 'Seu consultório na Yelo está quase pronto! 🚀';
        tagText = '🚀 Ativação de Consultório';
        tagColor = '#F0FDF4';
        msg = 'Notamos que você realizou seu cadastro profissional, mas ainda não concluiu a ativação da sua assinatura. Pacientes realizam buscas terapêuticas em nossa plataforma todos os dias procurando por abordagens como a sua. Conclua seu perfil agora para não perder nenhuma conexão qualificada.';
    } else if (step === 2) {
        titulo = 'Por que escolher a Yelo? 💛';
        tagText = '💛 Ecossistema Clínico';
        tagColor = '#FEF3C7';
        msg = 'Com a Yelo, conectamos sua abordagem terapêutica a pacientes reais através da nossa inteligência de match e de investimento contínuo em tráfego qualificado. Assine hoje mesmo e apareça nas buscas ativas do nosso ecossistema.';
    } else if (step === 3) {
        titulo = 'Última oportunidade: Faça parte da Yelo ⏰';
        tagText = '⏰ Última Chamada';
        tagColor = '#FEF3C7';
        msg = 'Construímos um espaço com propósito e ética para acolher a sua prática clínica. Queremos muito ver seu perfil em destaque conectando você a novas histórias. Ative sua assinatura para desbloquear todos os recursos da comunidade.';
    } else if (step === 4) {
        const clicks = user.whatsapp_clicks || 1;
        titulo = `Você tem ${clicks} paciente(s) aguardando contato! 💛`;
        tagText = '💛 Pacientes Interessados';
        tagColor = '#FEF3C7';
        msg = `O seu perfil atraiu interessados e você recebeu ${clicks} clique(s) no seu WhatsApp recentemente! Como seu período de teste terminou e sua assinatura está inativa, sua agenda pública foi temporariamente pausada. Ative sua assinatura para desbloquear seu WhatsApp e voltar a receber novos pacientes sem limites.`;
    }

    const content = `
        <p>Olá, <strong>${psiName}</strong>!</p>
        <p>${msg}</p>

        <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 20px; margin: 24px 0;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                    <td width="36" style="vertical-align: top; font-size: 20px;">✨</td>
                    <td style="padding-left: 10px; font-size: 13px; color: #475569; line-height: 1.5;">
                        Acesso completo ao Fórum exclusivo, algoritmo de match inteligente e contatos diretos no seu WhatsApp sem intermediações.
                    </td>
                </tr>
            </table>
        </div>

        ${emailCtaBtn(loginUrl, 'Ativar Meu Consultório')}
    `;
    await sendEmail(user.email, titulo, getBaseTemplate(titulo, content, {
        tagText,
        tagColor,
        toEmail: user.email
    }), { priority: 'bulk' });
};

exports.sendFirstLeadEmail = async (user) => {
    const psiName = getPsiFirstName(user);
    const title = 'Um paciente iniciou contato com você 👋';
    const content = `
        <p>Olá, <strong>${psiName}</strong>!</p>
        <p>Temos ótimas notícias para o seu consultório: um paciente acaba de clicar no seu botão de WhatsApp após ler o seu perfil na Yelo.</p>
        <p>Isso indica que sua abordagem clínica e apresentação ressoaram fortemente com o momento de vida dessa pessoa.</p>
        
        <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 20px 22px; margin: 24px 0;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                    <td width="48" style="vertical-align: top;">
                        <div style="width: 44px; height: 44px; background-color: #E6F4EA; color: #1B4332; border-radius: 50%; font-size: 20px; text-align: center; line-height: 44px;">
                            💬
                        </div>
                    </td>
                    <td style="padding-left: 14px; vertical-align: top;">
                        <strong style="font-size: 15px; color: #1B4332; display: block; margin-bottom: 4px;">Atendimento em Andamento</strong>
                        <p style="margin: 0; font-size: 13px; color: #64748B; line-height: 1.5;">
                            Fique atento às notificações do seu WhatsApp. Assim que conversar com o paciente, você poderá atualizar o status desse atendimento no seu painel para refinarmos suas próximas indicações.
                        </p>
                    </td>
                </tr>
            </table>
        </div>

        ${emailCtaBtn(`${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/psi/psi_dashboard`, 'Acessar Painel do Consultório')}
    `;
    await sendEmail(user.email, '💛 Novo Paciente Interessado: Um paciente iniciou contato com você 👋', getBaseTemplate(title, content, {
        tagText: '💛 Novo Paciente Interessado',
        tagColor: '#FEF3C7',
        toEmail: user.email
    }));
};

exports.sendEvaluationEmail = async (user) => {
    const title = 'Como foi sua experiência na Yelo? 💛';
    const psiName = getPsiFirstName(user);
    const feedbackUrl = `${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/feedback?psiId=${user.id}`;

    const content = `
        <p>Olá, <strong>${psiName}</strong>!</p>
        <p>Notamos que o seu período na Yelo chegou ao fim recentemente. Nosso maior objetivo é construir uma plataforma que realmente faça a diferença na prática clínica dos profissionais de psicologia, e a sua percepção é a parte mais valiosa dessa construção.</p>
        
        <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 22px; margin: 24px 0;">
            <strong style="color: #1B4332; font-size: 14px; display: block; margin-bottom: 6px;">Leva menos de 1 minuto:</strong>
            <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.5;">
                O que funcionou bem na sua jornada? O que poderíamos aprimorar? Seja para compartilhar um elogio, uma crítica ou sugestão de recurso, nós estamos prontos para ouvir.
            </p>
        </div>

        ${emailCtaBtn(feedbackUrl, 'Avaliar Minha Experiência')}

        <p style="font-size: 13px; color: #718096; text-align: center;">E lembre-se: as portas da nossa comunidade estarão sempre abertas para você.</p>
    `;
    await sendEmail(user.email, '💛 Sua opinião é fundamental: Como foi sua experiência na Yelo?', getBaseTemplate(title, content, {
        tagText: '💛 Sua Opinião Importa',
        tagColor: '#FEF3C7',
        toEmail: user.email
    }));
};

exports.sendFeedbackRequestEmail = async (user, guestName) => {
    const title = 'Acompanhe a evolução desse contato 👋';
    const psiName = getPsiFirstName(user);
    const patientText = (guestName === 'um paciente') 
        ? 'Um paciente' 
        : `O paciente <strong>${guestName}</strong>`;
    const dashboardUrl = `${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/psi/psi_dashboard`;

    const content = `
        <p>Olá, <strong>${psiName}</strong>!</p>
        <p>${patientText} iniciou contato com você pelo WhatsApp recentemente através da plataforma Yelo.</p>
        
        <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 20px 22px; margin: 24px 0;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                    <td width="42" style="vertical-align: top;">
                        <div style="width: 38px; height: 38px; background-color: #E6F4EA; color: #1B4332; border-radius: 50%; font-size: 18px; text-align: center; line-height: 38px;">
                            💬
                        </div>
                    </td>
                    <td style="padding-left: 12px; vertical-align: top;">
                        <strong style="font-size: 14px; color: #1B4332; display: block; margin-bottom: 4px;">Atualização Rápida de Atendimento</strong>
                        <p style="margin: 0; font-size: 13px; color: #64748B; line-height: 1.5;">
                            Leva menos de 30 segundos: informar se esse contato evoluiu para consulta ajuda nosso algoritmo a refinar e direcionar indicações cada vez mais precisas.
                        </p>
                    </td>
                </tr>
            </table>
        </div>

        ${emailCtaBtn(dashboardUrl, 'Atualizar Status do Atendimento')}
    `;
    await sendEmail(user.email, 'Um paciente demonstrou interesse no seu perfil 👋', getBaseTemplate(title, content, {
        tagText: '💬 Contato de Paciente',
        tagColor: '#FEF3C7',
        toEmail: user.email
    }));
};

exports.sendWeeklyPerformanceEmail = async (user, matchesCount, profileViewsCount, topTheme, options = {}) => {
    const title = 'Veja como o seu perfil repercutiu nesta semana ✨';
    const frontendUrl = process.env.FRONTEND_URL || 'https://www.yelopsi.com.br';
    const psiName = escapeHtml(getPsiFirstName(user));
    const safeMatches = Math.max(0, parseInt(matchesCount || 0, 10) || 0);
    const safeViews = Math.max(0, parseInt(profileViewsCount || 0, 10) || 0);
    const safeClicks = Math.max(0, parseInt(options.whatsappClicksCount || 0, 10) || 0);
    const prevMatches = Math.max(0, parseInt(options.previousMatchesCount || 0, 10) || 0);
    const matchesDeltaPercent = options.matchesDeltaPercent !== undefined && options.matchesDeltaPercent !== null
        ? Number(options.matchesDeltaPercent)
        : (prevMatches > 0 ? Math.round(((safeMatches - prevMatches) / prevMatches) * 100) : null);
    const peerAverage7d = Number(options.peerAverage7d || 0);
    const topThemes = Array.isArray(options.topThemes) ? options.topThemes.filter(Boolean).slice(0, 3) : [];
    const forumDigest = options.forumDigest || null;

    const hasActivity = safeMatches > 0 || safeViews > 0 || safeClicks > 0;
    const safeTheme = topTheme ? escapeHtml(topTheme) : '';

    let matchDeltaHtml = '';
    if (prevMatches > 0 && matchesDeltaPercent !== null) {
        if (matchesDeltaPercent > 0) {
            matchDeltaHtml = `<div style="display:inline-block; margin-top:4px; margin-bottom:4px; padding:2px 8px; border-radius:999px; background-color:#DCFCE7; color:#15803D; font-size:11px; font-weight:700;">▲ +${matchesDeltaPercent}% vs sem. ant.</div>`;
        } else if (matchesDeltaPercent < 0) {
            matchDeltaHtml = `<div style="display:inline-block; margin-top:4px; margin-bottom:4px; padding:2px 8px; border-radius:999px; background-color:#FEF2F2; color:#B91C1C; font-size:11px; font-weight:700;">▼ ${matchesDeltaPercent}% vs sem. ant.</div>`;
        } else {
            matchDeltaHtml = `<div style="display:inline-block; margin-top:4px; margin-bottom:4px; padding:2px 8px; border-radius:999px; background-color:#F1F5F9; color:#475569; font-size:11px; font-weight:700;">• Estável vs sem. ant.</div>`;
        }
    } else if (safeMatches > 0) {
        matchDeltaHtml = `<div style="display:inline-block; margin-top:4px; margin-bottom:4px; padding:2px 8px; border-radius:999px; background-color:#DCFCE7; color:#15803D; font-size:11px; font-weight:700;">✨ Em destaque</div>`;
    }

    let destaqueText;
    if (topThemes.length > 1) {
        const escapedList = topThemes.map(t => `<strong>${escapeHtml(t)}</strong>`).join(', ');
        destaqueText = `Seu perfil apareceu com mais frequência para buscas por ${escapedList}.`;
    } else if (hasActivity && safeTheme) {
        destaqueText = `Seu consultório esteve em destaque em buscas por <strong>${safeTheme}</strong>.`;
    } else if (hasActivity) {
        destaqueText = `Seu consultório esteve em evidência nas buscas qualificadas da nossa rede nesta semana.`;
    } else {
        destaqueText = `Seu perfil segue ativo nas buscas da plataforma. Manter seus temas e horários atualizados amplia seu alcance nas próximas indicações.`;
    }

    let benchmarkHtml = '';
    if (peerAverage7d > 0) {
        const peerFormatted = peerAverage7d.toLocaleString('pt-BR', {
            minimumFractionDigits: peerAverage7d % 1 === 0 ? 0 : 1,
            maximumFractionDigits: 1
        });
        const benchText = safeMatches >= peerAverage7d
            ? `Suas <strong>${safeMatches} aparições no Match</strong> estão acima ou na média dos perfis ativos nesta semana (<strong>${peerFormatted}</strong>).`
            : `A média dos perfis ativos nesta semana foi de <strong>${peerFormatted} aparições no Match</strong>. Manter perfil completo e presença na Comunidade ajuda a subir no ranking.`;
        benchmarkHtml = `
            <div style="background-color: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 12px; padding: 12px 16px; margin-bottom: 14px;">
                <p style="margin: 0; font-size: 13px; color: #166534; line-height: 1.45;">
                    📊 <strong>Comparativo semanal:</strong> ${benchText}
                </p>
            </div>
        `;
    }

    let forumHtml = '';
    if (forumDigest && forumDigest.mode === 'unanswered_own_topic') {
        const safePostTitle = escapeHtml(forumDigest.postTitle || 'Seu tópico no Fórum');
        const safeCommenter = escapeHtml(forumDigest.latestCommenterName || 'Um(a) colega');
        const safeSnippet = escapeHtml(forumDigest.latestCommentSnippet || '');
        const pendingCount = Math.max(1, parseInt(forumDigest.pendingCommentsCount || 1, 10) || 1);
        const commentQuery = forumDigest.latestCommentId ? `&commentId=${encodeURIComponent(forumDigest.latestCommentId)}` : '';
        const postUrl = `${frontendUrl}/psi/psi_dashboard?page=psi_forum.html&postId=${encodeURIComponent(forumDigest.postId)}${commentQuery}`;

        forumHtml = `
            <div style="background-color: #F8FAF7; border: 1px solid #C7E0D0; border-left: 4px solid #1B4332; border-radius: 14px; padding: 18px 20px; margin: 22px 0;">
                <span style="font-size: 11px; font-weight: 700; color: #166534; text-transform: uppercase; letter-spacing: 0.5px;">💬 No Fórum de Psicólogos</span>
                <p style="margin: 8px 0 6px 0; font-size: 15px; font-weight: 700; color: #1B4332;">
                    ${pendingCount === 1 ? 'Um colega comentou no seu tópico e aguarda sua resposta:' : `${pendingCount} comentários novos no seu tópico:`}
                </p>
                <p style="margin: 0 0 10px 0; font-size: 14px; font-weight: 600; color: #0F172A;">
                    “${safePostTitle}”
                </p>
                ${safeSnippet ? `
                <div style="background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 12px; margin-bottom: 12px;">
                    <p style="margin: 0; font-size: 13px; color: #334155; line-height: 1.5;">
                        <strong>${safeCommenter}:</strong> "${safeSnippet}"
                    </p>
                </div>` : ''}
                <p style="margin: 0 0 14px 0; font-size: 12.5px; color: #475569; line-height: 1.45;">
                    Responder aos colegas mantém a troca viva e soma pontos em <strong>Engajamento &amp; Comunidade</strong> na sua Força do Perfil.
                </p>
                <a href="${postUrl}" style="display: inline-block; background-color: #1B4332; color: #FFEE8C; text-decoration: none; font-weight: 700; font-size: 13px; padding: 10px 18px; border-radius: 999px;">Responder no meu tópico &rarr;</a>
            </div>
        `;
    } else if (forumDigest && forumDigest.mode === 'ongoing_discussion') {
        const safePostTitle = escapeHtml(forumDigest.postTitle || 'Discussão no Fórum');
        const safeCommenter = escapeHtml(forumDigest.latestCommenterName || 'Um(a) colega');
        const safeSnippet = escapeHtml(forumDigest.latestCommentSnippet || '');
        const newReplies = Math.max(1, parseInt(forumDigest.newRepliesCount || 1, 10) || 1);
        const commentQuery = forumDigest.latestCommentId ? `&commentId=${encodeURIComponent(forumDigest.latestCommentId)}` : '';
        const postUrl = `${frontendUrl}/psi/psi_dashboard?page=psi_forum.html&postId=${encodeURIComponent(forumDigest.postId)}${commentQuery}`;

        forumHtml = `
            <div style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-left: 4px solid #0284C7; border-radius: 14px; padding: 18px 20px; margin: 22px 0;">
                <span style="font-size: 11px; font-weight: 700; color: #0369A1; text-transform: uppercase; letter-spacing: 0.5px;">💬 A conversa continuou no Fórum</span>
                <p style="margin: 8px 0 6px 0; font-size: 15px; font-weight: 700; color: #0F172A;">
                    “${safePostTitle}”
                </p>
                <p style="margin: 0 0 10px 0; font-size: 13px; color: #475569;">
                    ${newReplies === 1 ? 'Houve 1 nova resposta após o seu comentário:' : `Foram publicados ${newReplies} novos comentários após a sua participação:`}
                </p>
                ${safeSnippet ? `
                <div style="background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 12px; margin-bottom: 14px;">
                    <p style="margin: 0; font-size: 13px; color: #334155; line-height: 1.5;">
                        <strong>${safeCommenter}:</strong> "${safeSnippet}"
                    </p>
                </div>` : ''}
                <a href="${postUrl}" style="display: inline-block; background-color: #1B4332; color: #FFFFFF; text-decoration: none; font-weight: 700; font-size: 13px; padding: 10px 18px; border-radius: 999px;">Voltar para a discussão &rarr;</a>
            </div>
        `;
    } else if (forumDigest && forumDigest.mode === 'hot_topics' && Array.isArray(forumDigest.topics) && forumDigest.topics.length > 0) {
        const topicsHtml = forumDigest.topics.map(t => {
            const safePostTitle = escapeHtml(t.postTitle || 'Discussão no Fórum');
            const safeCat = escapeHtml(t.category || 'Fórum');
            const count = Math.max(1, parseInt(t.commentCount || 1, 10) || 1);
            const postUrl = `${frontendUrl}/psi/psi_dashboard?page=psi_forum.html&postId=${encodeURIComponent(t.postId)}`;
            return `
                <div style="background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; padding: 11px 14px; margin-bottom: 8px;">
                    <a href="${postUrl}" style="color: #1B4332; text-decoration: none; font-weight: 700; font-size: 13.5px; display: block; margin-bottom: 3px;">${safePostTitle} &rarr;</a>
                    <span style="font-size: 11.5px; color: #64748B;">${safeCat} • ${count} ${count === 1 ? 'comentário' : 'comentários'} recentes</span>
                </div>
            `;
        }).join('');

        forumHtml = `
            <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-left: 4px solid #1B4332; border-radius: 14px; padding: 18px 20px; margin: 22px 0;">
                <span style="font-size: 11px; font-weight: 700; color: #166534; text-transform: uppercase; letter-spacing: 0.5px;">💬 Em alta no Fórum de Psicólogos</span>
                <p style="margin: 8px 0 12px 0; font-size: 14px; color: #1E293B; line-height: 1.45;">
                    Confira as discussões mais comentadas pelos colegas nesta semana e deixe seu olhar clínico (participar também fortalece sua <strong>Força do Perfil</strong>):
                </p>
                ${topicsHtml}
            </div>
        `;
    }

    const tipText = safeClicks > 0
        ? `Você já recebeu ${safeClicks} ${safeClicks === 1 ? 'clique' : 'cliques'} no WhatsApp esta semana. Manter sua agenda pública atualizada e interagir no Fórum ajuda a sustentar esse ritmo de contatos.`
        : safeViews > 0
        ? `Você recebeu visitas no seu perfil nesta semana: revisar as primeiras linhas da bio, ativar horários na Agenda Pública e participar do Fórum ajuda a converter visitas em mensagens no WhatsApp.`
        : `Responder a dúvidas de pacientes na Comunidade, interagir com colegas no Fórum e manter sua bio e agenda atualizadas aumenta a relevância do seu perfil no Match.`;

    const content = `
        <p>Olá, <strong>${psiName}</strong>, tudo bem?</p>
        <p>Acreditamos que a gestão do seu consultório precisa ser transparente e leve. Por isso, reunimos os dados reais de posicionamento do seu perfil na Yelo nos últimos <strong>7 dias</strong>.</p>
        
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" class="kpi-table" style="margin: 22px 0 16px 0;">
            <tr class="kpi-row">
                <td class="kpi-col" width="31%" valign="top" style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 14px; padding: 14px 14px; vertical-align: top; box-sizing: border-box;">
                    <span style="font-size: 10.5px; font-weight: 700; color: #166534; text-transform: uppercase; letter-spacing: 0.4px;">🎯 Aparições no Match</span>
                    <div style="font-size: 26px; font-weight: 800; color: #1B4332; margin: 6px 0 2px 0; font-family: -apple-system, BlinkMacSystemFont, sans-serif;">${safeMatches}</div>
                    ${matchDeltaHtml}
                    <p style="margin: 4px 0 0 0; font-size: 11.5px; color: #64748B; line-height: 1.35;">Exibições nos resultados dos pacientes.</p>
                </td>
                <td class="kpi-spacer" width="3.5%" style="width: 3.5%; font-size: 0; line-height: 0;">&nbsp;</td>
                <td class="kpi-col" width="31%" valign="top" style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 14px; padding: 14px 14px; vertical-align: top; box-sizing: border-box;">
                    <span style="font-size: 10.5px; font-weight: 700; color: #166534; text-transform: uppercase; letter-spacing: 0.4px;">👀 Visitas no Perfil</span>
                    <div style="font-size: 26px; font-weight: 800; color: #1B4332; margin: 6px 0 2px 0; font-family: -apple-system, BlinkMacSystemFont, sans-serif;">${safeViews}</div>
                    <p style="margin: 4px 0 0 0; font-size: 11.5px; color: #64748B; line-height: 1.35;">Pacientes que abriram sua página completa.</p>
                </td>
                <td class="kpi-spacer" width="3.5%" style="width: 3.5%; font-size: 0; line-height: 0;">&nbsp;</td>
                <td class="kpi-col" width="31%" valign="top" style="background-color: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 14px; padding: 14px 14px; vertical-align: top; box-sizing: border-box;">
                    <span style="font-size: 10.5px; font-weight: 700; color: #047857; text-transform: uppercase; letter-spacing: 0.4px;">💬 Cliques WhatsApp</span>
                    <div style="font-size: 26px; font-weight: 800; color: #047857; margin: 6px 0 2px 0; font-family: -apple-system, BlinkMacSystemFont, sans-serif;">${safeClicks}</div>
                    <p style="margin: 4px 0 0 0; font-size: 11.5px; color: #065F46; line-height: 1.35;">Pacientes que clicaram para conversar.</p>
                </td>
            </tr>
        </table>

        ${benchmarkHtml}

        <div style="background-color: #FEF9EE; border: 1px solid #FDE68A; border-radius: 12px; padding: 14px 18px; margin-bottom: 18px;">
            <p style="margin: 0; font-size: 13px; color: #92400E; font-weight: 500; line-height: 1.45;">
                ⭐ <strong>Destaque da semana:</strong> ${destaqueText}
            </p>
        </div>

        ${forumHtml}

        <p style="font-weight: 600; color: #1B4332; margin-bottom: 8px;">Dica para impulsionar suas conexões:</p>
        <p>${tipText}</p>
        
        ${emailCtaBtn(`${frontendUrl}/psi/psi_dashboard?page=psi_analytics.html`, 'Ver Métricas Completas')}
    `;
    return await sendEmail(user.email, '📊 Veja o desempenho do seu perfil na Yelo nesta semana!', getBaseTemplate(title, content, { 
        tagText: '● Relatório Semanal',
        toEmail: user.email
    }), { priority: 'bulk' });
};

exports.sendQuestionAnsweredEmail = async (email, slug) => {
    const title = 'Sua dúvida na Yelo foi respondida! 🎉';
    const linkDaResposta = `${process.env.FRONTEND_URL || 'https://www.yelopsi.com.br'}/perguntas/${slug}`;

    const content = `
        <p>Olá!</p>
        <p>Um dos profissionais de psicologia da rede Yelo acabou de responder à pergunta que você enviou em nossa comunidade pública.</p>
        
        <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 22px; margin: 24px 0;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                    <td width="42" style="vertical-align: top;">
                        <div style="width: 38px; height: 38px; background-color: #FEF3C7; color: #92400E; border-radius: 50%; font-size: 18px; text-align: center; line-height: 38px;">
                            💡
                        </div>
                    </td>
                    <td style="padding-left: 12px; vertical-align: top;">
                        <strong style="font-size: 14px; color: #1B4332; display: block; margin-bottom: 4px;">Orientação Profissional Disponível</strong>
                        <p style="margin: 0; font-size: 13px; color: #64748B; line-height: 1.5;">
                            Você pode conferir a resposta completa, reflexões do especialista e o perfil profissional de quem respondeu.
                        </p>
                    </td>
                </tr>
            </table>
        </div>

        ${emailCtaBtn(linkDaResposta, 'Ver Resposta Completa')}
    `;
    await sendEmail(email, '💡 Sua dúvida foi respondida na Comunidade Yelo!', getBaseTemplate(title, content, {
        tagText: '💡 Dúvida Respondida',
        tagColor: '#FEF3C7',
        toEmail: email
    }));
};

exports.sendForumReplyEmail = async (targetUser, senderName, commentContent, postId, options = {}) => {
    const frontendUrl = process.env.FRONTEND_URL || 'https://www.yelopsi.com.br';
    const { postTitle = '', commentId = null, isDirectReply = false } = options || {};
    const commentQuery = commentId ? `&commentId=${encodeURIComponent(commentId)}` : '';
    const postLink = `${frontendUrl}/psi/psi_dashboard?page=psi_forum.html&postId=${encodeURIComponent(postId)}${commentQuery}`;
    const title = 'Novo comentário na sua discussão ✨';
    const rawSnippet = commentContent && commentContent.length > 180 ? `${commentContent.substring(0, 180)}...` : (commentContent || '');
    const snippet = escapeHtml(rawSnippet);
    const psiName = escapeHtml(getPsiFirstName(targetUser));
    const safeSender = escapeHtml(senderName || 'Um(a) colega');
    const safeTitle = escapeHtml(String(postTitle || '').trim());

    const rawFirstSender = String(senderName || '').trim().split(/\s+/)[0] || '';
    const isAnonSender = !rawFirstSender || /anônimo|anonimo|colega|um/i.test(rawFirstSender);
    const ctaLabel = isAnonSender ? 'Responder no Fórum' : `Responder para ${rawFirstSender}`;

    const introLine = safeTitle
        ? `<strong>${safeSender}</strong> ${isDirectReply ? 'respondeu ao seu comentário no tópico' : 'respondeu ao seu tópico'} <strong>“${safeTitle}”</strong> no Fórum de Psicólogos da Yelo:`
        : `<strong>${safeSender}</strong> respondeu a uma publicação sua no Fórum de Psicólogos da Yelo:`;

    const content = `
        <p>Olá, <strong>${psiName}</strong>!</p>
        <p>${introLine}</p>
        
        <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 20px 22px; margin: 24px 0;">
            <span style="font-size: 11px; font-weight: 700; color: #166534; text-transform: uppercase; letter-spacing: 0.5px;">💬 Resposta da Comunidade</span>
            <p style="margin: 10px 0 0 0; font-size: 14px; color: #1B4332; font-style: italic; line-height: 1.6;">
                "${snippet}"
            </p>
        </div>

        <p>Volte direto para este comentário e continue a conversa com os colegas:</p>
        
        ${emailCtaBtn(postLink, ctaLabel)}
    `;

    await sendEmail(targetUser.email, `💬 ${senderName || 'Um(a) colega'} respondeu no Fórum da Yelo`, getBaseTemplate(title, content, {
        tagText: '● Fórum Yelo Psi',
        tagColor: '#F0FDF4',
        toEmail: targetUser.email
    }));
};

exports.sendForumAwaitingReplyReminderEmail = async (targetUser, { postId, postTitle, commentsCount, latestCommentId = null, commentsPreview = [] } = {}) => {
    const frontendUrl = process.env.FRONTEND_URL || 'https://www.yelopsi.com.br';
    const commentQuery = latestCommentId ? `&commentId=${encodeURIComponent(latestCommentId)}` : '';
    const postLink = `${frontendUrl}/psi/psi_dashboard?page=psi_forum.html&postId=${encodeURIComponent(postId || '')}${commentQuery}`;
    const title = 'Colegas aguardam seu retorno no Fórum 💬';
    const psiName = escapeHtml(getPsiFirstName(targetUser));
    const safeTitle = escapeHtml(postTitle || 'Seu tópico no Fórum');
    const count = Math.max(1, parseInt(commentsCount || commentsPreview.length || 1, 10) || 1);
    const subject = `💬 ${count === 1 ? '1 colega comentou' : `${count} colegas comentaram`} no seu tópico no Fórum da Yelo`;

    const previewItems = (Array.isArray(commentsPreview) ? commentsPreview : []).slice(0, 3);
    const previewsHtml = previewItems.length > 0
        ? previewItems.map(item => {
            const safeAuthor = escapeHtml(item.authorName || 'Um(a) colega');
            const safeSnippet = escapeHtml(item.snippet || '');
            return `
                <div style="background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; padding: 11px 14px; margin-bottom: 8px;">
                    <p style="margin: 0 !important; font-size: 13.5px !important; color: #334155 !important; line-height: 1.55 !important;">
                        <strong>${safeAuthor}:</strong> "${safeSnippet}"
                    </p>
                </div>
            `;
        }).join('')
        : '';

    const content = `
        <p><strong>${psiName}</strong>, toda boa conversa fortalece a nossa profissão.</p>
        <p>${count === 1 ? 'Um colega comentou' : `${count} colegas comentaram`} no seu post <strong>“${safeTitle}”</strong>. Que tal voltar por lá e continuar esse diálogo?</p>

        <div style="background-color: #F8FAF7; border: 1px solid #C7E0D0; border-left: 4px solid #1B4332; border-radius: 14px; padding: 18px 20px; margin: 22px 0;">
            <span style="display: block; font-size: 11px; font-weight: 700; color: #166534; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px;">
                💬 ${count === 1 ? '1 comentário aguardando você' : `${count} comentários aguardando você`}
            </span>
            ${previewsHtml}
            <p style="margin: 8px 0 0 0 !important; font-size: 12.5px !important; color: #475569 !important; line-height: 1.45 !important;">
                Responder aos colegas mantém a troca clínica viva e soma pontos em <strong>Engajamento &amp; Comunidade</strong> na sua Força do Perfil.
            </p>
        </div>

        ${emailCtaBtn(postLink, 'Responder aos colegas no tópico')}
    `;

    return await sendEmail(targetUser.email, subject, getBaseTemplate(title, content, {
        tagText: '● Fórum Yelo Psi',
        tagColor: '#F0FDF4',
        toEmail: targetUser.email
    }), { priority: 'normal' });
};

/**
 * E-mails humanizados e mercadológicos para a Campanha de Recuperação (Black Friday: 2 meses por R$ 99, vinculada ao e-mail)
 * @param {Object} user Objeto do psicólogo ({ nome, email, whatsapp_clicks })
 * @param {'ex_payer'|'trial_with_clicks'|'trial_no_clicks'|'bf_last_call'} variant Caso do destinatário
 * @param {Object} options { recipientEmailOverride, subjectPrefix, deadlineLabel }
 */
exports.sendBlackFridayEmail = async (user, variant = 'ex_payer', options = {}) => {
    const frontendUrl = process.env.FRONTEND_URL || 'https://www.yelopsi.com.br';
    const psiName = getPsiFirstName(user);
    const accountEmail = String(user?.email || options.recipientEmailOverride || '').trim().toLowerCase();
    const deadlineLabel = options.deadlineLabel || '30/11';
    const clicks = parseInt(user?.whatsapp_clicks || 0, 10);
    const toEmail = options.recipientEmailOverride || user.email;
    const prefix = options.subjectPrefix ? `${options.subjectPrefix} ` : '';
    const ctaUrl = `${frontendUrl}/login?email=${encodeURIComponent(accountEmail)}&bf=1`;

    let subject = '';
    let title = '';
    let tagText = '💛 Black Friday Yelo • 2 meses por R$ 99';
    let tagColor = '#FEF3C7';
    let introHtml = '';
    let whyNowHtml = '';

    if (variant === 'ex_payer') {
        subject = `${prefix}Seu consultório na Yelo mudou — volte com 2 meses por R$ 99 💛`;
        title = 'Muita coisa evoluiu por aqui desde a sua última passagem';
        introHtml = `
            <p>Olá, <strong>${psiName}</strong>! Tudo bem por aí?</p>
            <p>Como você já fez parte da Yelo em outro momento, quero te contar de forma direta e transparente o que amadureceu na nossa casa nos últimos meses.</p>
            <p>Ouvimos muito os psicólogos que passaram por aqui e entendemos o que realmente faz diferença no consultório: <strong>constância nas indicações, pacientes alinhados ao seu jeito de atender e equilíbrio real de visibilidade entre quem mantém o perfil ativo.</strong></p>
        `;
        whyNowHtml = `
            <p style="margin: 0 0 8px 0;"><strong>O que muda na prática ao reativar hoje:</strong></p>
            <ul style="margin: 0; padding-left: 18px; color: #4A5568; font-size: 14px; line-height: 1.65;">
                <li><strong>Página e agenda organizadas para quem está ativo:</strong> concentramos a entrega de novos pacientes em quem mantém o consultório ativo, garantindo espaço justo e mais previsibilidade.</li>
                <li><strong>Seu perfil já está pronto:</strong> sua foto, biografia, especialidades e link profissional seguem guardados — você volta ao ar em segundos, sem retrabalho.</li>
                <li><strong>Consultório completo, sem comissão por sessão:</strong> gestão de pacientes, agenda e comunidade clínica, mantendo 100% do valor das suas consultas com você.</li>
            </ul>
        `;
    } else if (variant === 'trial_with_clicks') {
        subject = `${prefix}Pacientes já buscaram seu perfil na Yelo — volte com 2 meses por R$ 99 ✨`;
        title = 'Você já despertou interesse real por aqui — que tal retomar com calma?';
        const clicksMention = clicks > 1
            ? `Durante os dias em que seu consultório esteve no ar conosco, <strong>${clicks} pessoas</strong> chegaram a clicar para conversar com você no WhatsApp.`
            : 'Durante os dias em que seu consultório esteve no ar conosco, você já chegou a atrair interesse real de paciente no seu WhatsApp.';
        introHtml = `
            <p>Olá, <strong>${psiName}</strong>! Tudo bem?</p>
            <p>${clicksMention} Isso mostra que a sua apresentação e abordagem conversam diretamente com quem procura terapia na Yelo.</p>
            <p>Sabemos que 7 dias de teste passam rápido na correria clínica — e, de lá para cá, amadurecemos bastante a forma como conectamos pacientes aos psicólogos parceiros para que quem está ativo colha resultados de forma mais constante.</p>
        `;
        whyNowHtml = `
            <p style="margin: 0 0 8px 0;"><strong>Por que este momento é ideal para voltar:</strong></p>
            <ul style="margin: 0; padding-left: 18px; color: #4A5568; font-size: 14px; line-height: 1.65;">
                <li><strong>Direcionamento mais maduro:</strong> hoje as recomendações dão prioridade e equilíbrio real aos profissionais ativos, evitando dispersão.</li>
                <li><strong>Tempo real para construir vínculo:</strong> com <strong>60 dias completos</strong> por apenas R$ 99, você acompanha dois meses inteiros de agenda com tranquilidade.</li>
                <li><strong>Tudo salvo, zero burocracia:</strong> basta reativar e seu perfil volta imediatamente às buscas com 0% de taxa por sessão.</li>
            </ul>
        `;
    } else if (variant === 'trial_no_clicks') {
        subject = `${prefix}7 dias foi pouco — teste a nova fase da Yelo por 60 dias pagando R$ 99 🌿`;
        title = 'Uma semana passa rápido demais na rotina clínica';
        introHtml = `
            <p>Olá, <strong>${psiName}</strong>! Tudo bem com você?</p>
            <p>Olhando para os profissionais que já preencheram o perfil com carinho na Yelo, percebemos algo importante: <strong>7 dias muitas vezes não dão fôlego suficiente para acompanhar o ritmo natural de quem busca terapia</strong> — especialmente enquanto nossa página e a distribuição de pacientes ainda estavam em amadurecimento.</p>
            <p>Nos últimos meses, reorganizamos nossa casa para gerar mais previsibilidade e constância a quem está ativo: hoje os pacientes passam por um direcionamento mais cuidadoso e os atendimentos são distribuídos com muito mais equilíbrio para cada especialidade.</p>
        `;
        whyNowHtml = `
            <p style="margin: 0 0 8px 0;"><strong>Queremos te dar tempo real para ver funcionando:</strong></p>
            <ul style="margin: 0; padding-left: 18px; color: #4A5568; font-size: 14px; line-height: 1.65;">
                <li><strong>60 dias de consultório no ar pelo preço de 1 mês:</strong> em vez de 7 dias corridos, você garante 2 meses completos por R$ 99,00 (equivalente a R$ 49,50/mês).</li>
                <li><strong>Retorno simples:</strong> com apenas 1 paciente que iniciar acompanhamento com você, o investimento dos dois meses já se paga com folga.</li>
                <li><strong>Seu perfil já está pronto:</strong> é só entrar, ativar e voltar a aparecer para quem busca sua abordagem.</li>
            </ul>
        `;
    } else {
        // 'bf_last_call'
        subject = `${prefix}Últimos dias: 2 meses de consultório na Yelo por R$ 99 ⏳`;
        title = 'Última oportunidade para garantir 2 meses pelo valor de 1';
        tagText = '⏳ Encerrando • 2 meses por R$ 99';
        introHtml = `
            <p>Olá, <strong>${psiName}</strong>!</p>
            <p>Passando apenas para lembrar com carinho que a nossa condição especial de Black Friday vai até <strong>${deadlineLabel}</strong>.</p>
            <p>Se você vem pensando em fortalecer a chegada de novos pacientes particulares sem depender só de redes sociais e sem pagar comissão por sessão, essa é a condição mais leve que já abrimos na Yelo: <strong>você paga R$ 99,00 uma única vez agora e fica 60 dias completos com seu consultório ativo.</strong></p>
        `;
        whyNowHtml = `
            <p style="margin: 0; font-size: 14px; color: #4A5568; line-height: 1.65;">
                Seu perfil continua salvo esperando por você. Basta clicar abaixo e entrar com o seu e-mail cadastrado que a condição especial já estará liberada — a próxima renovação acontece só daqui a 60 dias (e você pode cancelar quando quiser, sem fidelidade).
            </p>
        `;
    }

    const content = `
        ${introHtml}

        <div style="background-color: #1B4332; border-radius: 16px; padding: 22px; margin: 24px 0; color: #FFFFFF; text-align: center;">
            <span style="display: inline-block; background-color: #FFEE8C; color: #1B4332; font-size: 11px; font-weight: 800; padding: 4px 12px; border-radius: 50px; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 10px;">
                Condição Black Friday • 50% OFF
            </span>
            <h2 style="margin: 0 0 6px 0; color: #FFFFFF !important; font-family: Georgia, serif; font-size: 22px;">
                2 meses pelo preço de 1: R$ 99,00
            </h2>
            <p style="margin: 0 0 14px 0; color: rgba(255,255,255,0.9) !important; font-size: 14px !important; line-height: 1.5 !important;">
                Você ativa hoje por R$ 99,00 e garante <strong>60 dias completos</strong> no Plano Essencial.<br>
                Após os 2 meses, a renovação segue no valor normal de R$ 99/mês (cancele quando quiser).
            </p>
            <div style="display: inline-block; background: rgba(255,255,255,0.12); border: 1px solid rgba(255,238,140,0.65); padding: 10px 18px; border-radius: 12px; font-size: 13px; color: #FFEE8C; font-weight: 700; line-height: 1.45;">
                BENEFÍCIO LIBERADO AUTOMATICAMENTE PARA:<br>
                <span style="color: #FFFFFF; font-size: 14px;">${accountEmail}</span><br>
                <span style="color: rgba(255,255,255,0.85); font-weight: 400; font-size: 12px;">Sem necessidade de código ou cupom — exclusivo para este e-mail.</span>
            </div>
        </div>

        <div style="background-color: #F8FAF7; border: 1px solid #E2EADF; border-radius: 16px; padding: 20px 22px; margin: 20px 0;">
            ${whyNowHtml}
        </div>

        ${emailCtaBtn(ctaUrl, 'Reativar por R$ 99 (2 meses)')}

        <p style="font-size: 12px !important; color: #718096 !important; text-align: center; margin-top: 8px !important;">
            Condição pessoal, intransferível e válida até <strong>${deadlineLabel}</strong> exclusivamente para o e-mail ${accountEmail}. Zero comissão por atendimento.
        </p>
    `;

    await sendEmail(toEmail, subject, getBaseTemplate(title, content, {
        tagText,
        tagColor,
        toEmail
    }));
};

exports.sendNfseIssuedEmail = async (psychologist, nfData = {}) => {
    const toEmail = psychologist && psychologist.email ? String(psychologist.email).trim() : '';
    if (!toEmail) {
        throw new Error('Psicólogo sem e-mail cadastrado.');
    }

    const frontendUrl = process.env.FRONTEND_URL || 'https://www.yelopsi.com.br';
    const firstName = escapeHtml(getPsiFirstName(psychologist));
    const nfNumber = nfData.nfNumber ? String(nfData.nfNumber).trim() : '';
    const razaoSocial = escapeHtml(nfData.razaoSocial || psychologist?.razao_social || psychologist?.nome || 'Profissional');
    const cnpjFormatted = escapeHtml(nfData.cnpjFormatted || '');
    const plano = escapeHtml(nfData.plano || psychologist?.plano || 'Assinatura Yelo');
    const valFormatted = Number(nfData.value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const paidDateBr = nfData.paidDate ? formatBillingDueDateBR(nfData.paidDate, '--') : '--';
    const issuedDateBr = nfData.nfIssuedAt ? formatBillingDueDateBR(nfData.nfIssuedAt, 'Hoje') : formatBillingDueDateBR(new Date().toISOString());
    const nfUrl = nfData.nfUrl ? String(nfData.nfUrl).trim() : '';
    const hasAttachment = Boolean(nfData.pdfAttachment && nfData.pdfAttachment.content);

    const subject = nfNumber
        ? `Sua Nota Fiscal (NFS-e nº ${nfNumber}) chegou — Yelo Psi`
        : 'Sua Nota Fiscal de Serviço (NFS-e) está disponível — Yelo Psi';

    const title = 'Sua Nota Fiscal de Serviço foi emitida';
    const content = `
        <p>Olá, <strong>${firstName}</strong>!</p>
        <p>A Nota Fiscal de Serviço Eletrônica (NFS-e) referente à sua assinatura na <strong>Yelo Saúde Mental</strong> já foi emitida para o seu CNPJ.</p>

        <div class="highlight-box">
            <p style="margin: 0 0 10px 0 !important;"><strong>Resumo da NFS-e</strong></p>
            <p style="margin: 0 0 6px 0 !important;"><strong>Tomador:</strong> ${razaoSocial}</p>
            ${cnpjFormatted ? `<p style="margin: 0 0 6px 0 !important;"><strong>CNPJ:</strong> ${cnpjFormatted}</p>` : ''}
            ${nfNumber ? `<p style="margin: 0 0 6px 0 !important;"><strong>Número da NFS-e:</strong> ${escapeHtml(nfNumber)}</p>` : ''}
            <p style="margin: 0 0 6px 0 !important;"><strong>Serviço / Plano:</strong> ${plano}</p>
            <p style="margin: 0 0 6px 0 !important;"><strong>Data do pagamento:</strong> ${escapeHtml(paidDateBr)}</p>
            <p style="margin: 0 0 6px 0 !important;"><strong>Valor:</strong> ${escapeHtml(valFormatted)}</p>
            <p style="margin: 0 !important;"><strong>Emissão:</strong> ${escapeHtml(issuedDateBr)}</p>
        </div>

        ${hasAttachment
            ? '<p>O arquivo PDF oficial da sua Nota Fiscal (DANFSE) segue em anexo neste e-mail para a sua contabilidade.</p>'
            : ''}

        ${nfUrl
            ? emailCtaBtn(nfUrl, 'Visualizar Nota Fiscal')
            : emailCtaBtn(`${frontendUrl}/psi/dashboard`, 'Acessar meu Painel')}

        <p style="font-size: 13px !important; color: #718096 !important;">Caso precise corrigir algum dado cadastral (Razão Social ou endereço do CNPJ) para as próximas notas, basta atualizar em <strong>Ajustes &gt; Meu Perfil</strong> ou responder para <a href="mailto:financeiro@yelopsi.com.br" style="color: #1B4332;">financeiro@yelopsi.com.br</a>.</p>
    `;

    const html = getBaseTemplate(title, content, {
        tagText: 'Nota Fiscal Disponível',
        preheader: subject,
        toEmail
    });

    return sendEmail(toEmail, subject, html, {
        priority: 'critical',
        attachments: hasAttachment ? [nfData.pdfAttachment] : []
    });
};


