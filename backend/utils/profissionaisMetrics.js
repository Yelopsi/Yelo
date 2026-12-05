const db = require('../models');
const { LOGGED_NON_PATIENT_TYPES, UNLOGGED_NON_PATIENT_TYPES } = require('./actorClassifier');

/**
 * Calcula os indicadores reais exibidos na página /profissionais (Web e App).
 * - pacientesImpactados: total de questionários concluídos no Match desde sempre (espelho de kpi-completaram).
 * - totalPsisCadastrados: total de psicólogos cadastrados desde sempre (todos os status, exceto soft-delete).
 * - taxaConversao: taxa de Troca de Mensagens (recebidas / validados) dos últimos 30 dias em WhatsAppClickLogs.
 */
async function getProfissionaisHeroMetrics() {
    let pacientesImpactados = 2851;
    let totalPsisCadastrados = 523;
    let taxaConversao = 64;

    try {
        const nonPatientActorsSql = Array.from(new Set([...LOGGED_NON_PATIENT_TYPES, ...UNLOGGED_NON_PATIENT_TYPES]))
            .map((v) => `'${v}'`)
            .join(', ');

        const [completedRows, psiCount, wpp30Rows] = await Promise.all([
            db.sequelize.query(`
                SELECT COUNT(*)::int AS total
                FROM "DemandSearches"
                WHERE "deletedAt" IS NULL
                  AND status IN ('completed', 'matched')
                  AND COALESCE("searchParams"->>'respondent_type', 'patient') NOT IN (${nonPatientActorsSql})
                  AND NOT ((CAST("searchParams" AS JSONB)->>'avaliacao_ux') IS NOT NULL AND (CAST("searchParams" AS JSONB)->>'temas') IS NULL AND (CAST("searchParams" AS JSONB)->>'idade') IS NULL)
            `, { type: db.sequelize.QueryTypes.SELECT }),
            db.Psychologist.count(),
            db.sequelize.query(`
                SELECT
                    COUNT(*) FILTER (WHERE "feedbackGiven" = true AND "contactReceived" = true)::int AS recebidas,
                    COUNT(*) FILTER (WHERE "feedbackGiven" = true AND "contactReceived" = false)::int AS fantasmas
                FROM "WhatsAppClickLogs"
                WHERE "createdAt" >= NOW() - INTERVAL '30 days'
            `, { type: db.sequelize.QueryTypes.SELECT })
        ]);

        const totalCompletaram = parseInt(completedRows?.[0]?.total || 0, 10);
        if (totalCompletaram > 0) {
            pacientesImpactados = totalCompletaram;
        }

        if (typeof psiCount === 'number' && psiCount > 0) {
            totalPsisCadastrados = psiCount;
        }

        let rec = parseInt(wpp30Rows?.[0]?.recebidas || 0, 10);
        let fant = parseInt(wpp30Rows?.[0]?.fantasmas || 0, 10);
        if (rec + fant === 0) {
            const [wppAllRows] = await db.sequelize.query(`
                SELECT
                    COUNT(*) FILTER (WHERE "feedbackGiven" = true AND "contactReceived" = true)::int AS recebidas,
                    COUNT(*) FILTER (WHERE "feedbackGiven" = true AND "contactReceived" = false)::int AS fantasmas
                FROM "WhatsAppClickLogs"
            `, { type: db.sequelize.QueryTypes.SELECT });
            rec = parseInt(wppAllRows?.recebidas || 0, 10);
            fant = parseInt(wppAllRows?.fantasmas || 0, 10);
        }

        const totalValidados = rec + fant;
        if (totalValidados > 0) {
            taxaConversao = Number(((rec / totalValidados) * 100).toFixed(1));
        }
    } catch (err) {
        console.error('Erro ao calcular métricas da página /profissionais:', err.message);
    }

    return {
        pacientesImpactados,
        totalPsisCadastrados,
        taxaConversao
    };
}

module.exports = {
    getProfissionaisHeroMetrics
};
