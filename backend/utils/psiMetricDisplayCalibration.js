// Arquivo: backend/utils/psiMetricDisplayCalibration.js

/**
 * Calibração interna de exibição para métricas de alcance e visualização do psicólogo.
 *
 * MOTIVO (USO ESTRITAMENTE INTERNO — NÃO EXPOR EM RESPOSTAS DE API, TOOLTIPS, E-MAILS OU UI):
 * - Compensação de tráfego e exibições não rastreadas causados por bloqueadores de script,
 *   navegação anônima/privada, restrições de cookies/telemetria e ajuste pós-limpeza de ruído
 *   de eventos (remoção de acessos internos/bots).
 * - Aplicado apenas a métricas de alcance/visualização (`Aparições no Match` e
 *   `Visualizações de Perfil`) de perfis ativos e visíveis nas buscas (nunca em perfis
 *   ocultos no Plano Comunidade gratuito, pausados ou inativos).
 * - `Cliques no WhatsApp` permanece 100% bruto (sem acréscimo), pois o psicólogo confere
 *   diretamente as mensagens recebidas no aparelho.
 * - No gráfico diário de 7 dias ("Visibilidade na Busca"), o deslocamento de +7 é dividido
 *   em +1 por dia para que a soma das barras bata com o total semanal; o mesmo +7 também é
 *   aplicado em `previousWeekTotal` e `peerAverage7d` para manter comparativos proporcionais.
 */
const PSI_REACH_DISPLAY_OFFSET = 7;
const PSI_WEEKLY_DAILY_APPEARANCE_OFFSET = 1;

/**
 * Indica se o perfil está ativo e elegível para receber a calibração de exibição.
 * Perfis no Plano Comunidade bloqueado, pausados ou inativos retornam sempre valores reais/nulos.
 */
function shouldApplyPsiReachDisplayOffset(psychologist, { isRestrictedComunidade = false } = {}) {
    if (!psychologist || isRestrictedComunidade) return false;
    return psychologist.status === 'active' && psychologist.profile_paused !== true;
}

module.exports = {
    PSI_REACH_DISPLAY_OFFSET,
    PSI_WEEKLY_DAILY_APPEARANCE_OFFSET,
    shouldApplyPsiReachDisplayOffset
};
