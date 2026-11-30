const db = require('../models');
const seoService = require('../services/seoService');

let isRunning = false;

exports.run = async () => {
    if (isRunning) {
        console.log("⏳ [SEO BATCH] Execução já em andamento, ignorando chamada duplicada.");
        return;
    }
    isRunning = true;
    try {
        console.log("🚀 [SEO BATCH] Iniciando varredura de posts sem SEO gerado...");
        
        // FIX: Aumenta o tamanho da coluna 'tags' no banco para caber o JSON array (evita o erro 'value too long for type character varying(255)')
        try {
            await db.sequelize.query('ALTER TABLE "posts" ALTER COLUMN "tags" TYPE TEXT;');
            console.log("✅ [SEO BATCH] Coluna 'tags' redimensionada para TEXT com sucesso.");
        } catch (e) {
            console.log("⚠️ [SEO BATCH] Erro ao alterar coluna (já pode estar como TEXT):", e.message);
        }

        const { Op } = require('sequelize');
        const posts = await db.Post.findAll({
            where: {
                status: 'published',
                [Op.or]: [
                    { seo_title: null },
                    { seo_title: '' },
                    { meta_description: null },
                    { meta_description: '' },
                    { tags: null },
                    { tags: '' },
                    { tags: '[]' }
                ]
            }
        });

        if (posts.length === 0) {
            console.log("✅ [SEO BATCH] Nenhum post pendente de SEO encontrado.");
            return;
        }

        console.log(`⏳ [SEO BATCH] Encontrados ${posts.length} posts pendentes. Iniciando processamento em background...`);

        // Processa sequencialmente para não estourar os limites de quota do Gemini API (Rate Limiting)
        for (const post of posts) {
            console.log(`🤖 [SEO BATCH] Gerando SEO para o post ID ${post.id}: "${post.titulo}"...`);
            try {
                const seoData = await seoService.generateSEO(post.conteudo, post.titulo);
                const updates = {};
                if ((!post.seo_title || !post.seo_title.trim()) && seoData && seoData.seo_title && seoData.seo_title.trim()) {
                    updates.seo_title = seoData.seo_title.trim().substring(0, 60);
                }
                if ((!post.meta_description || !post.meta_description.trim()) && seoData && seoData.meta_description && seoData.meta_description.trim()) {
                    updates.meta_description = seoData.meta_description.trim().substring(0, 160);
                }
                let currentTagsEmpty = !post.tags || post.tags === '' || post.tags === '[]';
                if (currentTagsEmpty && seoData && Array.isArray(seoData.tags) && seoData.tags.length > 0) {
                    updates.tags = JSON.stringify(seoData.tags);
                }

                if (Object.keys(updates).length > 0) {
                    await post.update(updates);
                    console.log(`✅ [SEO BATCH] SEO salvo com sucesso para o post ID ${post.id}:`, Object.keys(updates).join(', '));
                } else {
                    console.warn(`⚠️ [SEO BATCH] Fallback retornado vazio para o post ID ${post.id}. Conteúdo muito curto?`);
                }
            } catch (err) {
                console.error(`❌ [SEO BATCH] Erro ao gerar SEO para o post ID ${post.id}:`, err.message);
            }

            // Aguarda 4 segundos entre cada chamada para evitar block de rate limit (Google Gemini free tier max 15 RPM)
            await new Promise(resolve => setTimeout(resolve, 4000));
        }

        console.log("🎉 [SEO BATCH] Varredura e atualização de SEO concluída com sucesso!");
    } catch (error) {
        console.error("❌ [SEO BATCH] Erro crítico na execução do batch:", error);
    } finally {
        isRunning = false;
    }
};
