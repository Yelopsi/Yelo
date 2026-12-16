const db = require('../models');
const { Op } = require('sequelize');
const crypto = require('crypto');
const seoService = require('../services/seoService');

async function releaseAiDraft(options = {}) {
    try {
        const minAgeMinutes = Number(options.minAgeMinutes || 0);
        console.log('🤖 [CRON IA] Procurando rascunhos de IA pendentes para publicação gradual...');

        const where = { status: 'pending' };
        if (minAgeMinutes > 0) {
            where.createdAt = { [Op.lte]: new Date(Date.now() - minAgeMinutes * 60 * 1000) };
        }

        // 1. Encontra o rascunho mais antigo pendente (respeitando janela mínima de moderação se configurada)
        const draft = await db.AiQuestionDraft.findOne({
            where,
            order: [['createdAt', 'ASC']]
        });

        if (!draft) {
            console.log('🤖 [CRON IA] Nenhum rascunho de IA elegível encontrado no momento.');
            return { published: false, reason: 'Nenhum rascunho pendente elegível na fila.' };
        }

        console.log(`🤖 [CRON IA] Aprovando e publicando rascunho ID: ${draft.id}`);

        // 2. Garante o paciente Anônimo
        let patient = await db.Patient.findOne({ where: { email: 'anonimo@yelopsi.com.br' }, paranoid: false });
        if (patient && patient.deletedAt) await patient.restore();
        if (!patient) {
            patient = await db.Patient.create({
                nome: "Anônimo",
                email: "anonimo@yelopsi.com.br",
                senha: "123",
                telefone: "00000000000"
            });
        }

        let finalTitle = draft.title;
        // Nunca expor JSON interno de metadata editorial no campo meta_description público da pergunta
        let finalMeta = null;

        // 3. Se a pergunta tem conteúdo suficiente, gera um título de SEO focado
        if (draft.content && draft.content.length > 10) {
            const seoData = await seoService.generatePatientQuestionSEO(draft.content);
            if (seoData && seoData.title) {
                finalTitle = seoData.title;
                finalMeta = seoData.meta_description || null;
            } else {
                finalTitle = draft.content.substring(0, 60).trim() + (draft.content.length > 60 ? '...' : '');
            }
        }

        // 4. Gera o slug baseado no título gerado
        const baseSlug = (finalTitle || draft.content.substring(0, 30))
            .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
            .replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');

        const hashUnico = crypto.randomBytes(2).toString('hex');
        const slugFinal = `${baseSlug}-${hashUnico}`;

        // 5. Cria a pergunta oficial
        const question = await db.Question.create({
            title: finalTitle,
            content: draft.content,
            PatientId: patient.id,
            status: 'approved',
            meta_description: finalMeta,
            slug: slugFinal
        });

        // 6. Deleta o rascunho
        await draft.destroy();

        console.log(`✅ [CRON IA] Dúvida publicada no Fórum! Slug: ${question.slug}`);
        return { published: true, question };

    } catch (error) {
        console.error('❌ [CRON IA] Erro ao liberar rascunho:', error);
        return { published: false, reason: error?.message || 'Erro ao liberar rascunho.' };
    }
}

module.exports = releaseAiDraft;
