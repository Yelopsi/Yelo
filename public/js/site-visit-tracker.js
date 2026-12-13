(function () {
    'use strict';

    var SESSION_KEY = 'yelo_visit_tracked_v1';
    var EXACT_EXCLUDED = {
        '/resultados': true,
        '/paciente_resultados': true,
        '/menor_de_idade': true,
        '/obrigado_lista_espera': true,
        '/login': true,
        '/cadastro': true,
        '/registro': true,
        '/esqueci_senha': true,
        '/redefinir_senha': true,
        '/auth_callback': true,
        '/logout': true,
        '/unsubscribe': true,
        '/subscribe': true,
        '/preferencias-email': true,
        '/feedback': true,
        '/magic-feedback': true,
        '/copiar-pix': true,
        '/404': true
    };

    function normalizePath(rawPath) {
        var clean = String(rawPath || '/').split('?')[0].split('#')[0].trim();
        clean = clean.replace(/\.html$/i, '').replace(/\/+$/, '');
        return clean || '/';
    }

    function isExcludedPath(path) {
        var lower = path.toLowerCase();
        if (EXACT_EXCLUDED[lower]) return true;
        if (lower === '/admin' || lower.indexOf('/admin/') === 0 || lower.indexOf('/admin_') === 0) return true;
        if (lower === '/psi' || lower.indexOf('/psi/') === 0 || lower.indexOf('/psi_') === 0) return true;
        if (lower === '/patient' || lower.indexOf('/patient/') === 0 || lower.indexOf('/patient_') === 0) return true;
        return false;
    }

    function trackSiteVisit() {
        try {
            if (typeof navigator !== 'undefined' && navigator.webdriver) return;

            var pathname = normalizePath(window.location.pathname);
            if (isExcludedPath(pathname)) return;

            try {
                if (window.sessionStorage && window.sessionStorage.getItem(SESSION_KEY) === '1') {
                    return;
                }
                if (window.sessionStorage) {
                    window.sessionStorage.setItem(SESSION_KEY, '1');
                }
            } catch (_) {}

            var userType = '';
            var knownPro = '';
            try {
                if (window.localStorage) {
                    userType = window.localStorage.getItem('Yelo_user_type') || '';
                    knownPro = window.localStorage.getItem('yelo_known_pro') || '';
                }
            } catch (_) {}

            var headers = { 'Content-Type': 'application/json' };
            if (userType) headers['X-Yelo-User-Type'] = userType;
            if (knownPro) headers['X-Yelo-Known-Pro'] = knownPro;

            var payload = { page: pathname };
            if (userType) payload.user_type = userType;
            if (knownPro) payload.known_pro = knownPro;

            fetch('/api/demand/visit', {
                method: 'POST',
                credentials: 'include',
                keepalive: true,
                headers: headers,
                body: JSON.stringify(payload)
            }).catch(function () {});
        } catch (_) {}
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', trackSiteVisit);
    } else {
        trackSiteVisit();
    }
})();
