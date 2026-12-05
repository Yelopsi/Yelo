const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const PRIMARY_CHANGELOG_PATH = path.resolve(__dirname, '../.data/system_changelog.json');
const FALLBACK_CHANGELOG_PATH = path.resolve(__dirname, '../data/system_changelog.json');

// Garante que o diretório .data existe
const DATA_DIR = path.resolve(__dirname, '../.data');
if (!fs.existsSync(DATA_DIR)) {
    try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}
}

// Se o arquivo em .data ainda não existe, inicializa a partir de ../data/system_changelog.json
if (!fs.existsSync(PRIMARY_CHANGELOG_PATH) && fs.existsSync(FALLBACK_CHANGELOG_PATH)) {
    try {
        fs.copyFileSync(FALLBACK_CHANGELOG_PATH, PRIMARY_CHANGELOG_PATH);
    } catch (e) {}
}

// Em desenvolvimento, o arquivo em .data evita reinicializações indesejadas pelo nodemon
const CHANGELOG_PATH = PRIMARY_CHANGELOG_PATH;
const REPO_ROOT = path.resolve(__dirname, '../../');

function saveChangelogFile(changes) {
    try {
        const serialized = JSON.stringify(changes, null, 2);
        fs.writeFileSync(PRIMARY_CHANGELOG_PATH, serialized, 'utf8');
        try {
            fs.writeFileSync(FALLBACK_CHANGELOG_PATH, serialized, 'utf8');
        } catch (e) {}
    } catch (err) {
        console.error('Erro ao salvar system_changelog.json:', err);
        throw err;
    }

    // Persiste também no PostgreSQL (garante sobrevivência a redeploys e resets no Render)
    try {
        const db = require('../models');
        if (db && db.SystemSetting) {
            db.SystemSetting.findOne().then(setting => {
                if (setting) {
                    setting.update({ system_changelog_data: JSON.stringify(changes) }).catch(() => {});
                }
            }).catch(() => {});
        }
    } catch (e) {}
}

let dbSyncAttempted = false;
function syncFromDatabaseIfAvailable() {
    if (dbSyncAttempted) return;
    try {
        const db = require('../models');
        if (db && db.SystemSetting) {
            dbSyncAttempted = true;
            db.SystemSetting.findOne().then(setting => {
                if (setting && setting.system_changelog_data) {
                    try {
                        const dbChanges = JSON.parse(setting.system_changelog_data);
                        if (Array.isArray(dbChanges) && dbChanges.length > 0) {
                            let localChanges = [];
                            if (fs.existsSync(CHANGELOG_PATH)) {
                                try { localChanges = JSON.parse(fs.readFileSync(CHANGELOG_PATH, 'utf8')); } catch (e) {}
                            }
                            const dbMap = new Map(dbChanges.map(c => [String(c.id), c]));
                            let modified = false;
                            localChanges.forEach(item => {
                                const dbItem = dbMap.get(String(item.id));
                                const dbIsNewer = dbItem?.updatedAt && (!item.updatedAt || new Date(dbItem.updatedAt) > new Date(item.updatedAt));
                                const hasSyncDiff = dbItem && (
                                    (dbItem.publishedToPsi !== undefined && dbItem.publishedToPsi !== item.publishedToPsi) ||
                                    (dbItem.autoPublishBlocked !== undefined && dbItem.autoPublishBlocked !== item.autoPublishBlocked)
                                );
                                if (hasSyncDiff && (dbIsNewer || item.publishedToPsi === undefined)) {
                                    if (dbItem.publishedToPsi !== undefined) item.publishedToPsi = dbItem.publishedToPsi;
                                    if (dbItem.autoPublishBlocked !== undefined) item.autoPublishBlocked = dbItem.autoPublishBlocked;
                                    if (dbItem.psiCurated !== undefined) item.psiCurated = dbItem.psiCurated;
                                    if (dbItem.scheduledMonday) item.scheduledMonday = dbItem.scheduledMonday;
                                    if (dbItem.scheduledFriday) item.scheduledFriday = dbItem.scheduledFriday;
                                    if (dbItem.psiTitle) item.psiTitle = dbItem.psiTitle;
                                    if (dbItem.psiSummary) item.psiSummary = dbItem.psiSummary;
                                    if (dbItem.psiCategory) item.psiCategory = dbItem.psiCategory;
                                    if (dbItem.impactBadge) item.impactBadge = dbItem.impactBadge;
                                    modified = true;
                                }
                            });
                            if (modified) {
                                fs.writeFileSync(PRIMARY_CHANGELOG_PATH, JSON.stringify(localChanges, null, 2), 'utf8');
                                cachedData = null;
                                cachedETag = null;
                            }
                        }
                    } catch (parseErr) {}
                }
            }).catch(() => {});
        }
    } catch (e) {}
}

// Cache em memória para evitar I/O repetitivo e execuções desnecessárias de processos no Render
let cachedData = null;
let cachedETag = null;
let lastSyncTimestamp = 0;
const SYNC_THROTTLE_MS = 15 * 60 * 1000; // 15 minutos de throttle

function getChangelogETag() {
    try {
        if (fs.existsSync(CHANGELOG_PATH)) {
            const stat = fs.statSync(CHANGELOG_PATH);
            return `W/"${stat.size}-${Math.round(stat.mtimeMs)}"`;
        }
    } catch (e) {}
    return null;
}

function parseGitCommitMessage(rawMessage) {
    let clean = rawMessage.trim();
    let type = 'feat';
    let scope = '';
    let description = clean;

    const match = clean.match(/^([a-zA-Z]+)(?:\(([^)]+)\))?:\s*(.+)$/);
    if (match) {
        type = match[1].toLowerCase();
        scope = match[2] ? match[2].trim() : '';
        description = match[3].trim();
    }

    return { type, scope, description, raw: rawMessage };
}

function stripFileAssetsFromText(files = []) {
    return (Array.isArray(files) ? files : [])
        .filter(f => !/\.(png|jpg|jpeg|webp|svg|gif)$/i.test(String(f)))
        .join(' ');
}

function inferCategoryAndBadge(parsed, files) {
    const cleanFiles = stripFileAssetsFromText(files);
    const titleScopeText = `${parsed.type} ${parsed.scope} ${parsed.description}`.toLowerCase();
    const fullText = `${titleScopeText} ${cleanFiles}`.toLowerCase();

    if (fullText.includes('billing') || fullText.includes('asaas') || fullText.includes('payment') || fullText.includes('fatura') || fullText.includes('pagamento')) {
        return { category: 'Billing & Asaas', badgeColor: '#10b981' };
    }
    if (fullText.includes('crm') || fullText.includes('whatsapp') || fullText.includes('mensageria') || fullText.includes('follow-up')) {
        return { category: 'CRM & Mensageria', badgeColor: '#8b5cf6' };
    }
    if (/\bmatch\b|matchengine|matchservice|demandcontroller/i.test(titleScopeText) || fullText.includes('matchservice') || fullText.includes('matchengine')) {
        return { category: 'Motor de Match', badgeColor: '#3b82f6' };
    }
    if (fullText.includes('trial') || fullText.includes('plano') || fullText.includes('subscription')) {
        return { category: 'Planos & Trial', badgeColor: '#f59e0b' };
    }
    if (fullText.includes('refund') || fullText.includes('estorno') || fullText.includes('financeiro')) {
        return { category: 'Financeiro & Estornos', badgeColor: '#ef4444' };
    }
    if (fullText.includes('security') || fullText.includes('gate') || fullText.includes('sast') || fullText.includes('idor') || fullText.includes('bola')) {
        return { category: 'Segurança & Infra', badgeColor: '#64748b' };
    }
    if (fullText.includes('auth') || fullText.includes('jwt') || fullText.includes('login') || fullText.includes('token')) {
        return { category: 'Segurança & Autenticação', badgeColor: '#0ea5e9' };
    }
    if (fullText.includes('cache') || fullText.includes('perf') || fullText.includes('performance')) {
        return { category: 'Performance & Cache', badgeColor: '#059669' };
    }
    if (fullText.includes('analytics') || fullText.includes('cmo') || fullText.includes('grafico') || fullText.includes('chart') || fullText.includes('metas')) {
        return { category: 'Analytics & Métricas', badgeColor: '#6366f1' };
    }
    if (titleScopeText.includes('admin') || (files || []).some(f => f.startsWith('admin/'))) {
        return { category: 'Admin & Plataforma', badgeColor: '#0284c7' };
    }

    return { category: 'Melhorias do Sistema', badgeColor: '#1B4332' };
}

function formatTitle(parsed) {
    let prefix = '';
    switch (parsed.type) {
        case 'fix': prefix = 'Correção: '; break;
        case 'feat': prefix = 'Novo: '; break;
        case 'perf': prefix = 'Otimização: '; break;
        case 'refactor': prefix = 'Refatoração: '; break;
        case 'style': prefix = 'Interface: '; break;
        case 'chore': prefix = 'Manutenção: '; break;
        default: prefix = ''; break;
    }

    let desc = parsed.description;
    if (desc) {
        desc = desc.charAt(0).toUpperCase() + desc.slice(1);
    }
    if (parsed.scope && !desc.toLowerCase().includes(parsed.scope.toLowerCase())) {
        return `${prefix}${desc} (${parsed.scope})`;
    }
    return `${prefix}${desc}`;
}

/**
 * Sincroniza commits recentes do Git diretamente para o system_changelog.json
 * Preserva itens cadastrados manualmente e evita qualquer duplicidade.
 */
function syncGitToChangelog(options = { maxCommits: 30, force: false }) {
    const now = Date.now();
    if (!options.force && (now - lastSyncTimestamp < SYNC_THROTTLE_MS) && cachedData) {
        return { success: true, addedCount: 0, totalChanges: cachedData.changes.length, throttled: true };
    }
    lastSyncTimestamp = now;

    let existingChanges = [];
    if (fs.existsSync(CHANGELOG_PATH)) {
        try {
            existingChanges = JSON.parse(fs.readFileSync(CHANGELOG_PATH, 'utf8'));
        } catch (e) {
            console.error('Erro ao ler system_changelog.json para sync:', e);
            existingChanges = [];
        }
    }

    const catalogedCommits = new Set();
    existingChanges.forEach(item => {
        if (item.commit && item.commit !== 'manual') {
            catalogedCommits.add(item.commit.toLowerCase().trim());
        }
        if (item.id && item.id.startsWith('change-git-')) {
            catalogedCommits.add(item.id.replace('change-git-', '').toLowerCase().trim());
        }
    });

    let rawLog = '';
    try {
        rawLog = execSync(`git log -n ${options.maxCommits || 30} --pretty=format:"%h||%an||%ad||%s" --date=iso`, {
            cwd: REPO_ROOT,
            encoding: 'utf8',
            timeout: 4000
        });
    } catch (gitErr) {
        // Em ambiente Render/container sem .git, utiliza os dados já pré-compilados do JSON
        return { success: true, addedCount: 0, totalChanges: existingChanges.length, note: 'Ambiente de container isolado' };
    }

    const commitLines = rawLog.split('\n').filter(Boolean);
    const newEntries = [];

    for (const line of commitLines) {
        const [hash, author, dateStr, message] = line.split('||');
        if (!hash || !message) continue;

        const cleanHash = hash.trim().toLowerCase();
        if (catalogedCommits.has(cleanHash)) {
            continue;
        }

        if (message.startsWith('Merge branch') || message.startsWith('Merge pull request')) {
            continue;
        }

        let files = [];
        try {
            const filesRaw = execSync(`git show --name-only --format="" ${cleanHash}`, {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 2500
            });
            files = filesRaw.split('\n').map(s => s.trim()).filter(Boolean);
        } catch (e) {
            files = [];
        }

        if (files.length > 0 && files.every(f => f.includes('system_changelog.json'))) {
            continue;
        }

        const parsed = parseGitCommitMessage(message);
        const { category, badgeColor } = inferCategoryAndBadge(parsed, files);
        const title = formatTitle(parsed);

        let isoDate = new Date().toISOString();
        try {
            const d = new Date(dateStr);
            if (!isNaN(d.getTime())) isoDate = d.toISOString();
        } catch (e) {}

        const entry = {
            id: `change-git-${cleanHash}`,
            date: isoDate,
            commit: cleanHash,
            author: author || 'Anderson',
            title: title,
            category: category,
            badgeColor: badgeColor,
            status: 'Em Produção',
            summary: parsed.description || message,
            description: `Commit registrado no repositório: "${message}". Arquivos modificados: ${files.slice(0, 5).join(', ')}${files.length > 5 ? ` (+${files.length - 5} arquivos)` : ''}.`,
            rationale: `Atualização contínua implementada na branch principal para evolução e estabilidade da plataforma.`,
            before: {
                "estado_anterior": `Versão anterior ao commit #${cleanHash}`
            },
            after: {
                "nova_versao": parsed.description || message
            },
            metricsToCompare: [],
            filesChanged: files
        };

        newEntries.push(entry);
        catalogedCommits.add(cleanHash);
    }

    let finalChanges = existingChanges;
    if (newEntries.length > 0) {
        finalChanges = [...existingChanges, ...newEntries];
        finalChanges.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

        try {
            saveChangelogFile(finalChanges);
        } catch (writeErr) {
            console.error('Erro ao salvar system_changelog.json após sync:', writeErr);
        }
    }

    // Invalida cache de dados
    cachedData = null;
    cachedETag = null;

    return {
        success: true,
        addedCount: newEntries.length,
        totalChanges: finalChanges.length
    };
}

/**
 * Retorna os dados em memória do changelog com commits recentes
 * Usado pelo controller com ETag para economizar 100% de banda de egress no Render
 */
function getCachedOrFreshChangelog() {
    syncFromDatabaseIfAvailable();
    const currentETag = getChangelogETag();
    if (cachedData && cachedETag === currentETag) {
        return cachedData;
    }

    let changes = [];
    if (fs.existsSync(CHANGELOG_PATH)) {
        try {
            changes = JSON.parse(fs.readFileSync(CHANGELOG_PATH, 'utf8'));
        } catch (e) {
            changes = [];
        }
    }

    // Lista enxuta de commits recentes (máximo 15)
    let recentCommits = [];
    try {
        const rawGitLog = execSync('git log -n 15 --pretty=format:"%h||%an||%ad||%s" --date=iso', {
            cwd: REPO_ROOT,
            encoding: 'utf8',
            timeout: 2500
        });
        recentCommits = rawGitLog.split('\n').filter(Boolean).map(line => {
            const [hash, author, date, message] = line.split('||');
            return { hash, author, date, message };
        });
    } catch (e) {}

    const enrichedChanges = enrichChangelogList(changes);
    const psiEditions = getPsychologistPreviewEditions(enrichedChanges);

    cachedData = {
        success: true,
        changes: enrichedChanges,
        psiEditions,
        recentCommits
    };
    cachedETag = currentETag;

    return cachedData;
}

/**
 * Atualiza um item do changelog existente pelo ID
 */
function updateChangelogEntry(id, updates = {}) {
    if (!id) throw new Error('ID do item de changelog é obrigatório.');

    let changes = [];
    if (fs.existsSync(CHANGELOG_PATH)) {
        try {
            changes = JSON.parse(fs.readFileSync(CHANGELOG_PATH, 'utf8'));
        } catch (e) {
            changes = [];
        }
    }

    const index = changes.findIndex(item => String(item.id) === String(id));
    if (index === -1) {
        return null;
    }

    const current = changes[index];
    const nextPublishedToPsi = updates.publishedToPsi !== undefined ? Boolean(updates.publishedToPsi) : Boolean(current.publishedToPsi);
    const updated = {
        ...current,
        title: updates.title !== undefined ? String(updates.title).trim() : current.title,
        category: updates.category !== undefined ? String(updates.category).trim() : current.category,
        summary: updates.summary !== undefined ? String(updates.summary).trim() : current.summary,
        description: updates.description !== undefined ? String(updates.description).trim() : current.description,
        rationale: updates.rationale !== undefined ? String(updates.rationale).trim() : current.rationale,
        before: updates.before !== undefined ? updates.before : current.before,
        after: updates.after !== undefined ? updates.after : current.after,
        badgeColor: updates.badgeColor || current.badgeColor || '#1B4332',
        // Campos de exibição pública para Psicólogos
        publishedToPsi: nextPublishedToPsi,
        autoPublishBlocked: nextPublishedToPsi ? false : (current.publishedToPsi && updates.publishedToPsi === false ? true : Boolean(current.autoPublishBlocked)),
        psiCurated: nextPublishedToPsi ? current.psiCurated : (current.publishedToPsi && updates.publishedToPsi === false ? true : current.psiCurated),
        scheduledMonday: nextPublishedToPsi ? (current.scheduledMonday || current.scheduledFriday || getWeeklyMondayReleaseDate()) : current.scheduledMonday,
        psiTitle: updates.psiTitle !== undefined ? (updates.psiTitle ? String(updates.psiTitle).trim() : null) : (current.psiTitle || null),
        psiSummary: updates.psiSummary !== undefined ? (updates.psiSummary ? String(updates.psiSummary).trim() : null) : (current.psiSummary || null),
        psiCategory: updates.psiCategory !== undefined ? (updates.psiCategory ? String(updates.psiCategory).trim() : null) : (current.psiCategory || null),
        impactBadge: updates.impactBadge !== undefined ? (updates.impactBadge ? String(updates.impactBadge).trim() : null) : (current.impactBadge || null),
        updatedAt: new Date().toISOString()
    };

    changes[index] = updated;

    try {
        saveChangelogFile(changes);
    } catch (err) {
        console.error('Erro ao salvar system_changelog.json na atualização:', err);
        throw err;
    }

    // Invalida cache em memória
    cachedData = null;
    cachedETag = null;

    return enrichChangelogList(changes).find(c => String(c.id) === String(id)) || updated;
}

/**
 * Remove um item do changelog existente
 */
function deleteChangelogEntry(id) {
    if (!id) throw new Error('ID do item de changelog é obrigatório.');

    let changes = [];
    if (fs.existsSync(CHANGELOG_PATH)) {
        try {
            changes = JSON.parse(fs.readFileSync(CHANGELOG_PATH, 'utf8'));
        } catch (e) {
            changes = [];
        }
    }

    const initialLength = changes.length;
    changes = changes.filter(item => String(item.id) !== String(id));

    if (changes.length === initialLength) {
        return false;
    }

    try {
        saveChangelogFile(changes);
    } catch (err) {
        console.error('Erro ao salvar system_changelog.json na exclusão:', err);
        throw err;
    }

    cachedData = null;
    cachedETag = null;

    return true;
}

/**
 * Alterna ou define explicitamente a publicação/envio de segunda-feira do item para os psicólogos.
 * @param {string} id
 * @param {boolean|string|null} actionOrForce - 'authorize' | 'cancel' | boolean | null
 */
function togglePsiVisibility(id, actionOrForce = null) {
    let changes = [];
    if (fs.existsSync(CHANGELOG_PATH)) {
        try {
            changes = JSON.parse(fs.readFileSync(CHANGELOG_PATH, 'utf8'));
        } catch (e) {
            changes = [];
        }
    }

    const item = changes.find(c => String(c.id) === String(id));
    if (!item) return null;

    let action = null;
    if (actionOrForce === 'authorize' || actionOrForce === true) {
        action = 'authorize';
    } else if (actionOrForce === 'cancel' || actionOrForce === false) {
        action = 'cancel';
    } else {
        const enrichedCurrent = enrichChangelogList(changes).find(c => String(c.id) === String(id));
        const currentlyPublishedOrAuto = Boolean(item.publishedToPsi) || Boolean(enrichedCurrent && enrichedCurrent.willAutoPublishMonday);
        action = currentlyPublishedOrAuto ? 'cancel' : 'authorize';
    }

    item.updatedAt = new Date().toISOString();

    if (action === 'authorize') {
        item.publishedToPsi = true;
        item.autoPublishBlocked = false;
        const mondayRelease = getWeeklyMondayReleaseDate();
        if (!item.scheduledMonday && !item.scheduledFriday) {
            item.scheduledMonday = mondayRelease;
            item.scheduledFriday = mondayRelease;
        }
        item.authorizedAt = new Date().toISOString();

        // Garante que tenha título amigável de melhoria se ainda for cru/técnico
        if (!item.psiTitle || item.psiTitle.toLowerCase().startsWith('correção:') || item.psiTitle.toLowerCase().startsWith('fix:')) {
            const friendly = getFriendlyPsiCopyForFix(item);
            item.psiTitle = friendly.psiTitle;
            item.psiSummary = item.psiSummary || friendly.psiSummary;
            item.psiCategory = item.psiCategory || friendly.psiCategory;
            item.impactBadge = item.impactBadge || friendly.impactBadge;
        }
    } else {
        item.publishedToPsi = false;
        item.autoPublishBlocked = true;
        item.psiCurated = true;
        delete item.scheduledMonday;
        delete item.scheduledFriday;
    }

    try {
        saveChangelogFile(changes);
    } catch (err) {
        console.error('Erro ao alternar visibilidade no changelog:', err);
        throw err;
    }

    cachedData = null;
    cachedETag = null;

    return enrichChangelogList(changes).find(c => String(c.id) === String(id)) || item;
}

/**
 * Calcula a data da próxima (ou atual) segunda-feira para o lote de lançamentos da semana
 */
function getWeeklyMondayReleaseDate(baseDate = new Date()) {
    const d = new Date(baseDate);
    const day = d.getDay(); // 0: Dom, 1: Seg, 2: Ter, 3: Qua, 4: Qui, 5: Sex, 6: Sab
    let diffDays = 0;
    if (day === 1) {
        diffDays = 0; // Se hoje é segunda, o lote é hoje!
    } else if (day === 0) {
        diffDays = 1; // Domingo: amanhã é segunda
    } else {
        diffDays = 8 - day; // Terça a sábado: próxima segunda
    }
    d.setDate(d.getDate() + diffDays);
    d.setHours(12, 0, 0, 0);
    return d.toISOString();
}

function getWeeklyFridayReleaseDate(baseDate = new Date()) {
    return getWeeklyMondayReleaseDate(baseDate);
}

/**
 * Classifica uma alteração do changelog em:
 * - psi_feature: nova funcionalidade entregue diretamente para o psicólogo usar
 * - platform_improvement: ajuste geral de plataforma (Match, visual/cores, performance, site público)
 * - skip: apenas manutenção de dev/admin/comercial que não deve aparecer ao psicólogo
 */
function classifyChangelogEntryForPsi(entry) {
    if (!entry) return { include: false, track: 'skip', bucket: 'geral' };

    const titleRaw = String(entry.title || '');
    const summaryRaw = String(entry.summary || '');
    const rawText = `${titleRaw} ${summaryRaw}`.toLowerCase();
    const files = Array.isArray(entry.filesChanged) ? entry.filesChanged.map(f => String(f).toLowerCase()) : [];

    const strictlyExcluded = [
        /\([^)]*\b(admin|cmo|changelog|security|black-friday)\b[^)]*\)/i,
        /black.?friday/i, /black2x1/i,
        /google\s*ads/i, /meta\s*ads/i, /tr[aá]fego\s*pago/i,
        /ltv\b/i, /cac\b/i, /gate\s*report/i, /sincronizar\s*changelog/i,
        /eas\s*update/i, /security\s*gate/i
    ];
    if (strictlyExcluded.some(rx => rx.test(rawText))) {
        return { include: false, track: 'skip', bucket: 'interno' };
    }

    const nonMetaFiles = files.filter(f => !f.includes('system_changelog.json') && !f.includes('gate_report.json'));
    const isAdminOrSecurityOnly = nonMetaFiles.length > 0 && nonMetaFiles.every(f =>
        f.startsWith('admin/') ||
        f.startsWith('security/') ||
        f.startsWith('scripts/') ||
        f.startsWith('.agent/') ||
        f.startsWith('.github/')
    );
    if (isAdminOrSecurityOnly) {
        return { include: false, track: 'skip', bucket: 'interno' };
    }

    const isFeatTitle = /^(novo:|feat\b)/i.test(titleRaw.trim());
    const touchesPsiUi = files.some(f =>
        f.startsWith('public/psi/') ||
        f.startsWith('mobile/src/app/(tabs)/') ||
        f.startsWith('mobile/src/app/ferramentas/') ||
        /forumcontroller|blogcontroller|reviewscontroller|gamificationservice|psidashboardcontroller/.test(f)
    );
    const looksLikeMaintenanceOrInternalFeat = /\b(alinhar|align|paridade|parity|equipa[r]?|remover|limp|cron|log|cota|brevo|bot|prefetch|fix|correç|corrig|store\s*companion|roadmap|virada\s*2027|legacy|finalize|prepare|banco\s*de\s*talentos|indicadores\s*reais)\b/i.test(rawText);
    const isConcretePsiFeatureSubject = /\b(grade\s*semanal|reels|video|v[ií]deo|parcelado|agendamento\s*automatico|central\s*de\s*seguran[cç]a|calculadora|gerador|busca\s*r[aá]pida|plano\s*comunidade)\b/i.test(rawText);

    const bucket = inferPsiTopicBucket(entry);

    // Track 1: Nova funcionalidade real inserida para o psicólogo
    if (isFeatTitle && touchesPsiUi && !looksLikeMaintenanceOrInternalFeat && isConcretePsiFeatureSubject) {
        return { include: true, track: 'psi_feature', bucket };
    }

    // Track 2: Melhoria de plataforma (Match, visual/cores, site público, mobile, performance, ajustes no painel psi)
    const touchesPlatformExperience = files.some(f =>
        f.startsWith('public/psi/') ||
        f.startsWith('public/js/') ||
        f.startsWith('public/css/') ||
        f.startsWith('views/') ||
        f.startsWith('mobile/src/app/(tabs)/') ||
        f.startsWith('mobile/src/app/') ||
        /matchservice|matchengine|demandcontroller|trackingcontroller|psychologistcontroller|subscriptioncontroller/.test(f)
    );

    if (touchesPsiUi || touchesPlatformExperience) {
        return { include: true, track: 'platform_improvement', bucket };
    }

    return { include: false, track: 'skip', bucket: 'interno' };
}

/**
 * Gera texto acolhedor para psicólogos separando:
 * - psi_feature: mostra claramente a nova funcionalidade inserida
 * - platform_improvement: mantém genérico no padrão "Melhorias em X para melhorar Y"
 */
function getFriendlyPsiCopyForFix(entry) {
    const classification = classifyChangelogEntryForPsi(entry);
    const text = `${entry.title || ''} ${entry.summary || ''} ${stripFileAssetsFromText(entry.filesChanged || [])}`.toLowerCase();
    const bucket = classification.bucket;

    if (classification.track === 'psi_feature') {
        if (bucket === 'agenda' || text.includes('grade semanal')) {
            return {
                psiTitle: "Novidade na Agenda: Grade semanal e lista de pacientes",
                psiCategory: "Consultório & Gestão",
                impactBadge: "Novo Recurso ✨",
                psiSummary: "Inserimos uma nova visualização em grade semanal com resumo lateral e grade de pacientes para deixar a organização dos seus atendimentos mais rápida e visual."
            };
        }
        if (bucket === 'perfil' || text.includes('reels')) {
            return {
                psiTitle: "Novidade no Perfil Público: Vídeo (Reels) e Agenda Online",
                psiCategory: "Perfil & Pacientes",
                impactBadge: "Novo Recurso ✨",
                psiSummary: "Inserimos espaço para você enviar um vídeo curto de apresentação (Reels) e exibir horários livres da sua agenda diretamente no seu perfil público."
            };
        }
        if (bucket === 'financeiro' || text.includes('parcelado')) {
            return {
                psiTitle: "Novidade nos Planos: Mais opções de pagamento no cartão",
                psiCategory: "Consultório & Gestão",
                impactBadge: "Novo Recurso ✨",
                psiSummary: "Adicionamos a opção de escolher entre pagamento à vista (1x) ou parcelado no cartão para assinaturas trimestrais e semestrais."
            };
        }
        if (bucket === 'forum') {
            return {
                psiTitle: "Novo recurso no Fórum da Comunidade",
                psiCategory: "Fórum & Comunidade",
                impactBadge: "Novo Recurso ✨",
                psiSummary: "Inserimos novas opções de interação e navegação no Fórum para ampliar as trocas clínicas entre colegas na Yelo."
            };
        }
        if (bucket === 'blog') {
            return {
                psiTitle: "Novidade no Blog: Agendamento de publicações",
                psiCategory: "Consultório & Gestão",
                impactBadge: "Novo Recurso ✨",
                psiSummary: "Adicionamos o agendamento automático de conteúdos no Blog para dar mais regularidade e alcance às publicações da comunidade."
            };
        }
        return {
            psiTitle: "Novo recurso disponível no seu painel",
            psiCategory: "Novidades da Plataforma",
            impactBadge: "Novo Recurso ✨",
            psiSummary: "Inserimos uma nova funcionalidade no seu painel profissional para facilitar o acompanhamento da sua rotina clínica."
        };
    }

    // Track 2: Melhorias genéricas no padrão "Melhorias em X para melhorar Y"
    if (bucket === 'match') {
        return {
            psiTitle: "Melhorias no Match para conexões mais compatíveis",
            psiCategory: "Match & Pacientes",
            impactBadge: "Otimização ⚡",
            psiSummary: "Realizamos melhorias no algoritmo de Match e no direcionamento de buscas para conectar você a pacientes com ainda mais afinidade clínica."
        };
    }
    if (bucket === 'funil') {
        return {
            psiTitle: "Melhorias na captação para gerar contatos mais qualificados",
            psiCategory: "Match & Pacientes",
            impactBadge: "Otimização ⚡",
            psiSummary: "Aprimoramos a filtragem e o fluxo do questionário inicial para melhorar a qualidade dos pacientes direcionados ao seu perfil."
        };
    }
    if (bucket === 'site_vitrine') {
        return {
            psiTitle: "Melhorias nas páginas públicas para atrair mais pacientes",
            psiCategory: "Perfil & Pacientes",
            impactBadge: "Aprimoramento 🚀",
            psiSummary: "Atualizamos páginas públicas da Yelo no site e no app para melhorar a clareza, a confiança e a conversão de novos pacientes."
        };
    }
    if (bucket === 'agenda') {
        return {
            psiTitle: "Melhorias na Agenda para facilitar o controle de horários",
            psiCategory: "Consultório & Gestão",
            impactBadge: "Aprimoramento 🚀",
            psiSummary: "Refinamos a organização da sua agenda e exibição de horários para tornar o gerenciamento de sessões mais rápido e prático."
        };
    }
    if (bucket === 'forum') {
        return {
            psiTitle: "Melhorias no Fórum para agilizar a troca entre colegas",
            psiCategory: "Fórum & Comunidade",
            impactBadge: "Aprimoramento 🚀",
            psiSummary: "Fizemos ajustes de leitura e interação no Fórum da Comunidade para melhorar sua experiência ao participar das discussões."
        };
    }
    if (bucket === 'reviews') {
        return {
            psiTitle: "Melhorias nas avaliações para destacar sua credibilidade",
            psiCategory: "Perfil & Pacientes",
            impactBadge: "Aprimoramento 🚀",
            psiSummary: "Aprimoramos o fluxo e a exibição de avaliações no perfil público para melhorar a confiança de quem busca atendimento."
        };
    }
    if (bucket === 'perfil') {
        return {
            psiTitle: "Melhorias no perfil profissional para valorizar seu trabalho",
            psiCategory: "Perfil & Pacientes",
            impactBadge: "Aprimoramento 🚀",
            psiSummary: "Ajustamos elementos visuais e de navegação do seu perfil público para melhorar a apresentação aos pacientes."
        };
    }
    if (bucket === 'visual_mobile' || text.includes('cor') || text.includes('style') || text.includes('layout') || text.includes('ui') || text.includes('mobile')) {
        return {
            psiTitle: "Melhorias visuais e mobile para deixar a navegação mais fluida",
            psiCategory: "Usabilidade & Plataforma",
            impactBadge: "Melhoria de Usabilidade 📱",
            psiSummary: "Realizamos ajustes visuais, de cores e responsividade no site e no app para melhorar o conforto e a fluidez de uso."
        };
    }
    if (bucket === 'financeiro') {
        return {
            psiTitle: "Melhorias no fluxo de assinatura para trazer mais clareza",
            psiCategory: "Consultório & Gestão",
            impactBadge: "Aprimoramento 🚀",
            psiSummary: "Aprimoramos a visualização e as opções da área financeira/assinatura para melhorar sua autonomia e transparência."
        };
    }

    return {
        psiTitle: "Melhorias gerais para manter a plataforma rápida e estável",
        psiCategory: "Novidades da Plataforma",
        impactBadge: "Melhoria Contínua 🌟",
        psiSummary: "Aplicamos melhorias contínuas de desempenho e usabilidade na plataforma para melhorar sua experiência diária na Yelo."
    };
}

/**
 * Gera texto acolhedor e atrativo para psicólogos a partir de dados técnicos usando IA
 */
async function generateAiPsiCopy(entry) {
    if (!process.env.GEMINI_API_KEY) {
        // Fallback inteligente sem IA usando o conversor de fixes em melhorias
        return getFriendlyPsiCopyForFix(entry);
    }

    try {
        const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require('@google/generative-ai');
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const safetySettings = [
            { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE }
        ];

        const classification = classifyChangelogEntryForPsi(entry);
        const promptMode = classification.track === 'psi_feature'
            ? `MODO A — NOVA FUNCIONALIDADE PARA O PSICÓLOGO:
- Esta alteração inseriu um recurso novo visível ou útil no dia a dia do psicólogo.
- Deixe claro no título e no texto QUE essa nova funcionalidade foi adicionada e como ela ajuda na rotina do consultório.
- Use "impactBadge": "Novo Recurso ✨".`
            : `MODO B — MELHORIA GERAL DE PLATAFORMA (Match, visual, cores, velocidade, site público, usabilidade):
- NÃO exponha detalhes técnicos de código, nomes de rotas internas, bugs ou correções.
- Resuma de forma positiva e mais genérica exatamente no padrão "Melhorias em [X] para melhorar [Y]" (ex: "Melhorias no algoritmo de Match para conexões mais compatíveis", "Melhorias visuais e de layout para deixar a navegação mais leve", "Melhorias de velocidade e estabilidade para tornar o sistema mais fluido").
- Use "impactBadge": "Aprimoramento 🚀", "Otimização ⚡" ou "Melhoria de Usabilidade 📱" (NUNCA "Novo Recurso ✨").`;

        const prompt = `Você é o Redator de Produto (UX Writer) da Yelo, uma plataforma voltada a psicólogos clínicos.
Sua missão é transformar um commit técnico em uma NOTA DE ATUALIZAÇÃO amigável para os psicólogos assinantes, mostrando que a equipe está sempre trabalhando e evoluindo a plataforma.

${promptMode}

REGRA DE OURO (NUNCA DIGA BUG/CORREÇÃO): NUNCA diga que algo estava quebrado, com erro, bug ou defeito. Se era uma correção técnica, trate sempre como aprimoramento ou melhoria de estabilidade.

DADOS TÉCNICOS DA MODIFICAÇÃO:
- Título técnico: "${entry.title || ''}"
- Categoria técnica: "${entry.category || ''}"
- Resumo técnico: "${entry.summary || ''}"
- Racional / Motivo: "${entry.rationale || ''}"
- Descrição: "${entry.description || ''}"

DIRETRIZES DO TEXTO PARA OS PSICÓLOGOS:
1. "psiTitle": Título claro e simples com até 65 caracteres.
2. "psiSummary": Um parágrafo curto (2 frases claras e acolhedoras) destacando o benefício prático. Sem jargões técnicos.
3. "psiCategory": Escolha entre: "Fórum & Comunidade", "Match & Pacientes", "Perfil & Pacientes", "Consultório & Gestão", "Usabilidade & Plataforma", "Novidades da Plataforma".
4. "impactBadge": "Novo Recurso ✨", "Aprimoramento 🚀", "Otimização ⚡", "Melhoria de Usabilidade 📱" ou "Melhoria Contínua 🌟".

Responda ESTRITAMENTE em formato JSON puro, sem markdown nem crases:
{
  "psiTitle": "...",
  "psiSummary": "...",
  "psiCategory": "...",
  "impactBadge": "..."
}`;

        const candidateModels = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-2.5-flash"];
        let rawText = '';
        for (const modelName of candidateModels) {
            try {
                const model = genAI.getGenerativeModel({ model: modelName, safetySettings });
                const res = await model.generateContent(prompt);
                rawText = res.response.text();
                if (rawText) break;
            } catch (err) {
                console.warn(`[Changelog AI] Modelo ${modelName} falhou: ${err.message}`);
            }
        }

        const cleanJson = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleanJson);
        return {
            psiTitle: parsed.psiTitle || entry.title,
            psiSummary: parsed.psiSummary || entry.summary,
            psiCategory: parsed.psiCategory || 'Novidades da Plataforma',
            impactBadge: parsed.impactBadge || 'Novo Recurso ✨'
        };
    } catch (e) {
        console.warn('Falha na geração com IA do changelog para psicólogos, usando fallback:', e.message);
        return getFriendlyPsiCopyForFix(entry);
    }
}

/**
 * Retorna exclusivamente os registros aprovados para exibição aos psicólogos
 */
function getPsychologistChangelog() {
    syncFromDatabaseIfAvailable();
    let changes = [];
    if (fs.existsSync(CHANGELOG_PATH)) {
        try {
            changes = JSON.parse(fs.readFileSync(CHANGELOG_PATH, 'utf8'));
        } catch (e) {
            changes = [];
        }
    }

    const now = new Date();

    const psiList = changes
        .filter(item => {
            if (!item || !(item.publishedToPsi === true || item.publishedToPsi === 'true')) {
                return false;
            }

            // Regra: Disponibilizado apenas na data agendada com os ajustes da semana
            const scheduledDate = item.scheduledMonday || item.scheduledFriday;
            if (scheduledDate) {
                const releaseDate = new Date(scheduledDate);
                if (releaseDate > now) {
                    return false; // Permanece oculto até a data agendada
                }
            }

            // Regra estrita: nunca exibe com título cru de bugfix técnico não tratado
            const title = (item.psiTitle || item.title || '').toLowerCase();
            if (title.startsWith('correção:') || title.startsWith('fix:') || title.startsWith('chore:') || title.startsWith('manutenção:')) {
                return false;
            }

            return true;
        })
        .map(item => ({
            id: item.id,
            date: item.scheduledMonday || item.scheduledFriday || item.date,
            title: item.psiTitle || item.title,
            summary: item.psiSummary || item.summary,
            category: item.psiCategory || item.category || 'Novidades da Plataforma',
            impactBadge: item.impactBadge || 'Melhoria Contínua 🚀',
            badgeColor: item.badgeColor || '#1B4332',
            ctaLink: item.ctaLink || null,
            ctaText: item.ctaText || null,
            releaseBatch: (item.scheduledMonday || item.scheduledFriday) ? `Ajustes da Semana • Segunda-feira` : 'Melhorias Recentes'
        }))
        .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    return psiList;
}

/**
 * Resolve o título, resumo, categoria e selo exatamente como o psicólogo verá em psi_novidades.
 */
function resolvePsiDisplayFields(item) {
    const fallback = getFriendlyPsiCopyForFix(item);
    const rawPsiTitle = item.psiTitle || '';
    const hasCustomPsiTitle = Boolean(
        rawPsiTitle &&
        !rawPsiTitle.toLowerCase().startsWith('correção:') &&
        !rawPsiTitle.toLowerCase().startsWith('fix:')
    );

    return {
        title: hasCustomPsiTitle ? rawPsiTitle : fallback.psiTitle,
        summary: (hasCustomPsiTitle ? item.psiSummary : null) || fallback.psiSummary || item.summary,
        category: (hasCustomPsiTitle ? item.psiCategory : null) || fallback.psiCategory || 'Novidades da Plataforma',
        impactBadge: (hasCustomPsiTitle ? item.impactBadge : null) || fallback.impactBadge || 'Melhoria Contínua 🚀'
    };
}

/**
 * Agrupa itens no formato de edições semanais de Segunda-feira usado em psi_novidades.
 */
function groupItemsIntoMondayEditions(rawList) {
    if (!rawList || rawList.length === 0) return [];

    const editionsMap = new Map();
    const now = new Date();

    rawList.forEach(item => {
        const baseDateStr = item.scheduledMonday || item.scheduledFriday || item.scheduledMondayDate || item.date;
        let dateObj = new Date(baseDateStr);
        if (isNaN(dateObj.getTime())) dateObj = new Date();

        const dayOfWeek = dateObj.getDay(); // 0 domingo ... 1 segunda ... 6 sabado
        let diffToMonday = 0;
        if (dayOfWeek === 1) {
            diffToMonday = 0;
        } else if (dayOfWeek === 0) {
            diffToMonday = 1;
        } else {
            diffToMonday = 8 - dayOfWeek;
        }

        const mondayDate = new Date(dateObj);
        mondayDate.setDate(dateObj.getDate() + diffToMonday);
        mondayDate.setHours(12, 0, 0, 0);

        const mondayKey = mondayDate.toISOString().slice(0, 10);

        if (!editionsMap.has(mondayKey)) {
            editionsMap.set(mondayKey, {
                mondayKey,
                mondayDate: mondayDate.toISOString(),
                items: []
            });
        }

        editionsMap.get(mondayKey).items.push(item);
    });

    return Array.from(editionsMap.values())
        .sort((a, b) => new Date(b.mondayDate) - new Date(a.mondayDate))
        .map(ed => {
            const dateObj = new Date(ed.mondayDate);
            const formattedDate = dateObj.toLocaleDateString('pt-BR', {
                day: '2-digit',
                month: 'long',
                year: 'numeric'
            });

            const categoriesSet = new Set(ed.items.map(i => i.category || 'Geral'));
            const autoCount = ed.items.filter(i => i.sourceType === 'auto').length;
            const authorizedCount = ed.items.filter(i => i.sourceType === 'authorized').length;

            return {
                id: `edition-${ed.mondayKey}`,
                mondayKey: ed.mondayKey,
                fridayKey: ed.mondayKey, // Compatibilidade com marcadores legados
                date: ed.mondayDate,
                formattedDate,
                isUpcoming: dateObj > now,
                title: `Compilado de Ajustes da Semana 🚀`,
                subtitle: `Lançamentos de Segunda-feira • ${formattedDate}`,
                summary: `Confira todos os aprimoramentos e novos recursos liberados nesta edição para o seu consultório e rotina na Yelo.`,
                totalAdjustments: ed.items.length,
                autoCount,
                authorizedCount,
                categories: Array.from(categoriesSet),
                items: ed.items
            };
        });
}

/**
 * Retorna as melhorias agrupadas por edição semanal (Segunda-feira) para o Painel do Psicólogo.
 */
function getPsychologistGroupedEditions() {
    return groupItemsIntoMondayEditions(getPsychologistChangelog());
}

/**
 * Retorna as edições como aparecerão no Dashboard do Psicólogo (incluindo itens já publicados,
 * autorizados para a próxima segunda e itens que entrarão automaticamente via cron).
 */
function getPsychologistPreviewEditions(enrichedChanges = null) {
    let list = enrichedChanges;
    if (!Array.isArray(list)) {
        let changes = [];
        if (fs.existsSync(CHANGELOG_PATH)) {
            try { changes = JSON.parse(fs.readFileSync(CHANGELOG_PATH, 'utf8')); } catch (e) {}
        }
        list = enrichChangelogList(changes);
    }

    const now = new Date();
    const previewItems = list
        .filter(item => {
            if (!item) return false;
            const isPub = item.publishedToPsi === true || item.publishedToPsi === 'true';
            return isPub || item.willAutoPublishMonday === true;
        })
        .map(item => {
            const isPub = item.publishedToPsi === true || item.publishedToPsi === 'true';
            const display = resolvePsiDisplayFields(item);
            const targetDate = item.scheduledMonday || item.scheduledFriday || item.scheduledMondayDate || item.date;
            return {
                id: item.id,
                commit: item.commit || null,
                date: targetDate,
                title: display.title,
                summary: display.summary,
                category: display.category,
                impactBadge: display.impactBadge,
                badgeColor: item.badgeColor || '#1B4332',
                ctaLink: item.ctaLink || null,
                ctaText: item.ctaText || null,
                sourceType: isPub ? 'authorized' : 'auto',
                isLiveForPsi: isPub && (!targetDate || new Date(targetDate) <= now)
            };
        });

    return groupItemsIntoMondayEditions(previewItems);
}

/**
 * Identifica se um commit técnico deve entrar nas Novidades públicas para psicólogos (psi_novidades).
 * Exclui commits puramente internos (admin, cmo, ads, segurança, black-friday, scripts).
 */
function isUserFacingChangelogEntry(entry) {
    return classifyChangelogEntryForPsi(entry).include;
}

function inferPsiTopicBucket(entry) {
    const cleanFiles = stripFileAssetsFromText(entry.filesChanged || []).toLowerCase();
    const titleSummary = `${entry.title || ''} ${entry.summary || ''}`.toLowerCase();
    const text = `${titleSummary} ${cleanFiles}`;

    if (/\/profissionais|\/faq|banco.?de.?talentos|mapa_site|virada\s*2027/.test(titleSummary)) return 'site_vitrine';
    if (/\bmatch\b|matchservice|matchengine|distribui/.test(titleSummary) || cleanFiles.includes('matchservice') || cleanFiles.includes('matchengine')) return 'match';
    if (text.includes('demandsearch') || text.includes('funil') || text.includes('botdetector') || text.includes('questionario')) return 'funil';
    if (titleSummary.includes('reels') || titleSummary.includes('perfil') || /\bslug\b/.test(titleSummary) || cleanFiles.includes('psi_meu_perfil')) return 'perfil';
    if (/\bagenda\b|psi_pacientes|disponibilidade|pre-reserva|grade semanal/.test(titleSummary) || cleanFiles.includes('psi_pacientes')) return 'agenda';
    if (titleSummary.includes('blog') || cleanFiles.includes('psi_blog') || cleanFiles.includes('blogcontroller')) return 'blog';
    if (titleSummary.includes('forum') || titleSummary.includes('fórum') || titleSummary.includes('comunidade')) return 'forum';
    if (text.includes('jornada') || text.includes('gamification') || text.includes('xp')) return 'jornada';
    if (text.includes('review') || text.includes('avali')) return 'reviews';
    if (text.includes('assinatura') || text.includes('cpf') || text.includes('cnpj') || text.includes('parcelado')) return 'financeiro';
    if (/views\/profissionais|views\/index|views\/faq/.test(cleanFiles)) return 'site_vitrine';
    if (text.includes('cor') || text.includes('style') || text.includes('layout') || text.includes('mobile') || text.includes('safari') || text.includes('scroll')) return 'visual_mobile';
    return 'geral';
}

function sortAutoPublishCandidates(items) {
    return [...items].sort((a, b) => {
        const aIsFeat = classifyChangelogEntryForPsi(a).track === 'psi_feature' ? 0 : 1;
        const bIsFeat = classifyChangelogEntryForPsi(b).track === 'psi_feature' ? 0 : 1;
        if (aIsFeat !== bIsFeat) return aIsFeat - bIsFeat;
        return new Date(b.date || 0) - new Date(a.date || 0);
    });
}

/**
 * Calcula, sem alterar o arquivo, quais itens entrarão automaticamente na próxima segunda-feira
 * e o motivo de elegibilidade/bloqueio de cada alteração no histórico administrativo.
 */
function enrichChangelogList(changes, options = {}) {
    if (!Array.isArray(changes)) return [];
    const sinceDate = options.sinceDate ? new Date(options.sinceDate) : new Date(Date.now() - 21 * 24 * 60 * 60 * 1000);
    const maxNewItems = Number(options.maxNewItems || 10);

    const publishedKeys = new Set();
    const weekBuckets = new Set();

    for (const c of changes) {
        if (c && (c.publishedToPsi === true || c.publishedToPsi === 'true')) {
            const monKey = String(c.scheduledMonday || c.scheduledFriday || c.date || '').slice(0, 10);
            const titleKey = (c.psiTitle || c.title || '').toLowerCase().trim();
            publishedKeys.add(`${monKey}::${titleKey}`);
            weekBuckets.add(`${monKey}::${inferPsiTopicBucket(c)}`);
        }
    }

    const autoWinnerIds = new Set();
    const eligibleForAuto = sortAutoPublishCandidates(
        changes.filter(item => {
            if (!item || item.publishedToPsi === true || item.publishedToPsi === 'true') return false;
            if (item.autoPublishBlocked === true || item.psiCurated === true) return false;
            if (item.date && new Date(item.date) < sinceDate) return false;
            return isUserFacingChangelogEntry(item);
        })
    );

    const simBuckets = new Set(weekBuckets);
    const simKeys = new Set(publishedKeys);
    let autoCount = 0;

    for (const item of eligibleForAuto) {
        if (autoCount >= maxNewItems) break;
        const scheduledMondayDate = item.scheduledMonday || item.scheduledFriday || getWeeklyMondayReleaseDate(new Date(item.date || Date.now()));
        const monKey = scheduledMondayDate.slice(0, 10);
        const bucketKey = `${monKey}::${inferPsiTopicBucket(item)}`;
        const baseCopy = getFriendlyPsiCopyForFix(item);
        const dedupKey = `${monKey}::${String(baseCopy.psiTitle || '').toLowerCase().trim()}`;
        if (simBuckets.has(bucketKey) || simKeys.has(dedupKey)) continue;
        simBuckets.add(bucketKey);
        simKeys.add(dedupKey);
        autoWinnerIds.add(String(item.id));
        autoCount += 1;
    }

    return changes.map(item => {
        if (!item) return item;
        const isPublished = item.publishedToPsi === true || item.publishedToPsi === 'true';
        const scheduledMondayDate = item.scheduledMonday || item.scheduledFriday || getWeeklyMondayReleaseDate(new Date(item.date || Date.now()));

        if (isPublished) {
            return {
                ...item,
                willAutoPublishMonday: false,
                autoPublishReason: 'published',
                scheduledMondayDate
            };
        }

        if (item.autoPublishBlocked === true) {
            return {
                ...item,
                willAutoPublishMonday: false,
                autoPublishReason: 'cancelled',
                scheduledMondayDate
            };
        }

        if (item.psiCurated === true) {
            return {
                ...item,
                willAutoPublishMonday: false,
                autoPublishReason: 'curated_skipped',
                scheduledMondayDate
            };
        }

        if (item.date && new Date(item.date) < sinceDate) {
            return {
                ...item,
                willAutoPublishMonday: false,
                autoPublishReason: 'outside_window',
                scheduledMondayDate
            };
        }

        if (!isUserFacingChangelogEntry(item)) {
            return {
                ...item,
                willAutoPublishMonday: false,
                autoPublishReason: 'internal_or_non_psi',
                scheduledMondayDate
            };
        }

        if (autoWinnerIds.has(String(item.id))) {
            return {
                ...item,
                willAutoPublishMonday: true,
                autoPublishReason: 'auto',
                scheduledMondayDate
            };
        }

        const monKey = scheduledMondayDate.slice(0, 10);
        const bucketKey = `${monKey}::${inferPsiTopicBucket(item)}`;
        return {
            ...item,
            willAutoPublishMonday: false,
            autoPublishReason: weekBuckets.has(bucketKey) || simBuckets.has(bucketKey) ? 'deduped_topic' : 'limit_reached',
            scheduledMondayDate
        };
    });
}

/**
 * Curadoria automática semanal de novidades para psicólogos:
 * - Seleciona melhorias recentes relevantes aos profissionais (sem itens internos/admin)
 * - Agrupa temas repetidos na mesma semana (Segunda-feira)
 * - Gera texto acolhedor em UX Writing e marca publishedToPsi = true
 */
async function autoCuratePsiChangelog(options = {}) {
    const dryRun = options.dryRun === true;
    const useAi = options.useAi !== false && Boolean(process.env.GEMINI_API_KEY);
    const sinceDate = options.sinceDate ? new Date(options.sinceDate) : new Date(Date.now() - 21 * 24 * 60 * 60 * 1000);
    const maxNewItems = Number(options.maxNewItems || 10);

    syncGitToChangelog({ maxCommits: 60, force: true });

    let changes = [];
    if (fs.existsSync(CHANGELOG_PATH)) {
        try {
            changes = JSON.parse(fs.readFileSync(CHANGELOG_PATH, 'utf8'));
        } catch (e) {
            changes = [];
        }
    }

    const publishedKeys = new Set();
    const weekBuckets = new Set();
    for (const c of changes) {
        if (c.publishedToPsi) {
            const monKey = String(c.scheduledMonday || c.scheduledFriday || c.date || '').slice(0, 10);
            const titleKey = (c.psiTitle || c.title || '').toLowerCase().trim();
            publishedKeys.add(`${monKey}::${titleKey}`);
            weekBuckets.add(`${monKey}::${inferPsiTopicBucket(c)}`);
        }
    }

    const candidates = sortAutoPublishCandidates(
        changes.filter(item => {
            if (!item || item.publishedToPsi === true || item.psiCurated === true || item.autoPublishBlocked === true) return false;
            if (item.date && new Date(item.date) < sinceDate) return false;
            return isUserFacingChangelogEntry(item);
        })
    );

    const curated = [];
    for (const item of candidates) {
        if (curated.length >= maxNewItems) break;

        const scheduledMonday = getWeeklyMondayReleaseDate(new Date(item.date || Date.now()));
        const monKey = scheduledMonday.slice(0, 10);
        const bucketKey = `${monKey}::${inferPsiTopicBucket(item)}`;
        if (weekBuckets.has(bucketKey)) {
            if (!dryRun) item.psiCurated = true;
            continue;
        }

        const baseCopy = useAi
            ? await generateAiPsiCopy(item)
            : getFriendlyPsiCopyForFix(item);

        const dedupKey = `${monKey}::${String(baseCopy.psiTitle || '').toLowerCase().trim()}`;

        if (publishedKeys.has(dedupKey)) {
            if (!dryRun) item.psiCurated = true;
            continue;
        }
        publishedKeys.add(dedupKey);
        weekBuckets.add(bucketKey);

        if (!dryRun) {
            item.publishedToPsi = true;
            item.psiCurated = true;
            item.psiTitle = baseCopy.psiTitle;
            item.psiSummary = baseCopy.psiSummary;
            item.psiCategory = baseCopy.psiCategory;
            item.impactBadge = baseCopy.impactBadge;
            item.scheduledMonday = scheduledMonday;
            item.scheduledFriday = scheduledMonday;
            item.updatedAt = new Date().toISOString();
        }

        curated.push({
            id: item.id,
            commit: item.commit,
            scheduledMonday: monKey,
            psiTitle: baseCopy.psiTitle,
            psiCategory: baseCopy.psiCategory,
            impactBadge: baseCopy.impactBadge,
            psiSummary: baseCopy.psiSummary
        });

        if (useAi) {
            await new Promise(r => setTimeout(r, 400));
        }
    }

    if (!dryRun && curated.length > 0) {
        saveChangelogFile(changes);
        cachedData = null;
        cachedETag = null;
    }

    return {
        dryRun,
        curatedCount: curated.length,
        curated
    };
}

module.exports = {
    syncGitToChangelog,
    getCachedOrFreshChangelog,
    getChangelogETag,
    updateChangelogEntry,
    deleteChangelogEntry,
    togglePsiVisibility,
    generateAiPsiCopy,
    getPsychologistChangelog,
    getPsychologistGroupedEditions,
    getPsychologistPreviewEditions,
    classifyChangelogEntryForPsi,
    isUserFacingChangelogEntry,
    enrichChangelogList,
    autoCuratePsiChangelog,
    saveChangelogFile,
    CHANGELOG_PATH
};

