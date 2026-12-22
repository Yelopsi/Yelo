const { Op } = require('sequelize');
const db = require('../models');

const ALLOWED_STATUSES = ['novo', 'em_analise', 'contatado', 'arquivado'];

const escapeHtml = (str) => String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

let tableReadyPromise = null;

async function ensureTableExists() {
    if (tableReadyPromise) return tableReadyPromise;
    tableReadyPromise = (async () => {
        try {
            await db.sequelize.query(`
                CREATE TABLE IF NOT EXISTS "TalentPoolEntries" (
                    "id" SERIAL PRIMARY KEY,
                    "nome" VARCHAR(180) NOT NULL,
                    "email" VARCHAR(180) NOT NULL,
                    "telefone" VARCHAR(60),
                    "area" VARCHAR(120) NOT NULL,
                    "perfilUrl" TEXT NOT NULL,
                    "resumo" TEXT,
                    "consent" BOOLEAN NOT NULL DEFAULT TRUE,
                    "source" VARCHAR(30) NOT NULL DEFAULT 'web',
                    "status" VARCHAR(30) NOT NULL DEFAULT 'novo',
                    "adminNotes" TEXT,
                    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
            `);
            await db.sequelize.query(`
                CREATE INDEX IF NOT EXISTS "idx_talent_pool_entries_status"
                ON "TalentPoolEntries" ("status");
            `);
            await db.sequelize.query(`
                CREATE INDEX IF NOT EXISTS "idx_talent_pool_entries_created_at"
                ON "TalentPoolEntries" ("createdAt" DESC);
            `);
        } catch (err) {
            tableReadyPromise = null;
            console.warn('[TalentPool] Aviso ao garantir tabela TalentPoolEntries:', err.message);
            throw err;
        }
    })();
    return tableReadyPromise;
}

// Inicialização silenciosa no carregamento do módulo
ensureTableExists().catch(() => {});

exports.createEntry = async (req, res) => {
    try {
        await ensureTableExists();

        const nome = String(req.body?.nome || '').trim().slice(0, 180);
        const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 180);
        const telefone = String(req.body?.telefone || '').trim().slice(0, 60);
        const area = String(req.body?.area || '').trim().slice(0, 120);
        const perfilUrl = String(req.body?.perfilUrl || '').trim().slice(0, 1000);
        const resumo = String(req.body?.resumo || '').trim().slice(0, 5000);
        const consent = req.body?.consent === true || req.body?.consent === 'true';
        const rawSource = String(req.body?.source || '').trim().toLowerCase();
        const source = rawSource === 'app' ? 'app' : 'web';

        if (!nome || !email || !area || !perfilUrl || !consent) {
            return res.status(400).json({
                success: false,
                error: 'Preencha todos os campos obrigatórios e aceite o termo de contato.'
            });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ success: false, error: 'Informe um e-mail válido.' });
        }
        if (!/^https?:\/\//i.test(perfilUrl)) {
            return res.status(400).json({
                success: false,
                error: 'Informe uma URL válida começando com http:// ou https://'
            });
        }

        const entry = await db.TalentPoolEntry.create({
            nome,
            email,
            telefone: telefone || null,
            area,
            perfilUrl,
            resumo: resumo || null,
            consent: true,
            source,
            status: 'novo'
        });

        // Notificação por e-mail em modo best-effort (não perde o cadastro se o e-mail falhar)
        try {
            const emailService = require('../services/emailService');
            const emailDestino = process.env.EMAIL_SUPPORT || 'oi@yelopsi.com.br';
            const conteudoHtml = [
                `<p><strong>Nome:</strong> ${escapeHtml(nome)}</p>`,
                `<p><strong>E-mail:</strong> ${escapeHtml(email)}</p>`,
                `<p><strong>WhatsApp:</strong> ${escapeHtml(telefone || 'Não informado')}</p>`,
                `<p><strong>Área de interesse:</strong> ${escapeHtml(area)}</p>`,
                `<p><strong>Origem:</strong> ${escapeHtml(source === 'app' ? 'App Mobile' : 'Site Web')}</p>`,
                `<p><strong>LinkedIn / Portfólio:</strong> <a href="${escapeHtml(perfilUrl)}">${escapeHtml(perfilUrl)}</a></p>`,
                `<hr>`,
                `<p><strong>Apresentação:</strong><br>${escapeHtml(resumo || 'Não informada').replace(/\n/g, '<br>')}</p>`
            ].join('');

            await emailService.sendEmail(
                emailDestino,
                `Banco de Talentos Yelo: ${area} | ${nome}`,
                conteudoHtml
            );
        } catch (emailErr) {
            console.warn('[TalentPool] Cadastro salvo, mas falha ao enviar notificação por e-mail:', emailErr.message);
        }

        return res.json({
            success: true,
            message: 'Cadastro enviado para o Banco de Talentos!',
            id: entry.id
        });
    } catch (error) {
        console.error('[TalentPool] Erro ao registrar cadastro no banco de talentos:', error);
        return res.status(500).json({ success: false, error: 'Erro interno ao enviar cadastro.' });
    }
};

exports.listEntries = async (req, res) => {
    try {
        await ensureTableExists();

        const rawStatus = String(req.query?.status || '').trim().toLowerCase();
        const rawArea = String(req.query?.area || '').trim();
        const rawSearch = String(req.query?.search || '').trim();

        const allEntries = await db.TalentPoolEntry.findAll({
            order: [['createdAt', 'DESC']]
        });

        const summary = {
            total: allEntries.length,
            novo: 0,
            em_analise: 0,
            contatado: 0,
            arquivado: 0
        };
        const areaSet = new Set();

        allEntries.forEach((row) => {
            if (Object.prototype.hasOwnProperty.call(summary, row.status)) {
                summary[row.status] += 1;
            }
            if (row.area) areaSet.add(row.area);
        });

        const where = {};
        if (rawStatus && rawStatus !== 'all' && ALLOWED_STATUSES.includes(rawStatus)) {
            where.status = rawStatus;
        }
        if (rawArea && rawArea !== 'all') {
            where.area = rawArea;
        }
        if (rawSearch) {
            const likeVal = `%${rawSearch}%`;
            where[Op.or] = [
                { nome: { [Op.iLike]: likeVal } },
                { email: { [Op.iLike]: likeVal } },
                { telefone: { [Op.iLike]: likeVal } },
                { area: { [Op.iLike]: likeVal } },
                { resumo: { [Op.iLike]: likeVal } }
            ];
        }

        const entries = Object.keys(where).length === 0
            ? allEntries
            : await db.TalentPoolEntry.findAll({
                where,
                order: [['createdAt', 'DESC']]
            });

        return res.json({
            entries,
            summary,
            areas: Array.from(areaSet).sort((a, b) => a.localeCompare(b, 'pt-BR'))
        });
    } catch (error) {
        console.error('[TalentPool] Erro ao listar Banco de Talentos:', error);
        return res.status(500).json({ error: 'Erro ao carregar o Banco de Talentos.' });
    }
};

exports.updateEntry = async (req, res) => {
    try {
        await ensureTableExists();

        const id = parseInt(req.params.id, 10);
        if (!Number.isFinite(id) || id <= 0) {
            return res.status(400).json({ error: 'ID inválido.' });
        }

        const entry = await db.TalentPoolEntry.findByPk(id);
        if (!entry) {
            return res.status(404).json({ error: 'Cadastro não encontrado.' });
        }

        const updates = {};
        if (Object.prototype.hasOwnProperty.call(req.body || {}, 'status')) {
            const status = String(req.body.status || '').trim().toLowerCase();
            if (!ALLOWED_STATUSES.includes(status)) {
                return res.status(400).json({ error: 'Status inválido.' });
            }
            updates.status = status;
        }
        if (Object.prototype.hasOwnProperty.call(req.body || {}, 'adminNotes')) {
            const notes = req.body.adminNotes == null ? '' : String(req.body.adminNotes).trim().slice(0, 5000);
            updates.adminNotes = notes || null;
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ error: 'Nenhum campo válido informado para atualização.' });
        }

        await entry.update(updates);
        return res.json({ success: true, entry });
    } catch (error) {
        console.error('[TalentPool] Erro ao atualizar cadastro:', error);
        return res.status(500).json({ error: 'Erro ao atualizar cadastro.' });
    }
};

exports.deleteEntry = async (req, res) => {
    try {
        await ensureTableExists();

        const id = parseInt(req.params.id, 10);
        if (!Number.isFinite(id) || id <= 0) {
            return res.status(400).json({ error: 'ID inválido.' });
        }

        const deleted = await db.TalentPoolEntry.destroy({ where: { id } });
        if (!deleted) {
            return res.status(404).json({ error: 'Cadastro não encontrado.' });
        }

        return res.json({ success: true });
    } catch (error) {
        console.error('[TalentPool] Erro ao excluir cadastro:', error);
        return res.status(500).json({ error: 'Erro ao excluir cadastro.' });
    }
};
