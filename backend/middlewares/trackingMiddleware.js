const crypto = require('crypto');
const db = require('../models');
const { isProOrAdminPath, setKnownProCookie, resolveActor } = require('../utils/actorClassifier');

const staticFileRegex = /\.(css|js|json|ico|png|jpg|jpeg|webp|svg|woff|woff2|ttf|eot)$/i;

const sessionMiddleware = async (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.includes('.')) {
        return next();
    }

    let sessionId = req.cookies?.yelo_session;
    if (!sessionId) {
        sessionId = crypto.randomBytes(16).toString('hex');
        res.cookie('yelo_session', sessionId, { maxAge: 365 * 24 * 60 * 60 * 1000, httpOnly: true, sameSite: 'lax' });
    }

    // Marca dispositivo/navegador como profissional/admin (persiste mesmo após logout)
    const actor = resolveActor(req, { page: req.path });
    if (!actor.isPatient && (actor.isLogged || isProOrAdminPath(req.path) || (req.path === '/login' && req.query?.bf === '1'))) {
        setKnownProCookie(res, actor.category);
    }

    db.sequelize.query(
        `INSERT INTO "ActiveSessions" ("sessionId", "lastSeen") VALUES (:sessionId, NOW()) ON CONFLICT ("sessionId") DO UPDATE SET "lastSeen" = NOW();`,
        { replacements: { sessionId }, type: db.sequelize.QueryTypes.INSERT }
    ).catch(() => {}); 
    next();
};

// Visitas são registradas pelo tracker client-side (public/js/site-visit-tracker.js -> POST /api/demand/visit)
// para evitar duplicidade com crawlers/estáticos e manter compatibilidade com o schema de SiteVisits.
const visitMiddleware = (req, res, next) => next();

module.exports = { sessionMiddleware, visitMiddleware };