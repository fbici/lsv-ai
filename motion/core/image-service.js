/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — service d'images IA (Sprint 9)
   ───────────────────────────────────────────────────────────────────────────
   Génère l'image de fond d'une scène via la passerelle LSV
   (`POST /v1/images/generations`, quota images, clé côté serveur).
   Aucune clé côté client : uniquement le JWT de session + LSV_GATEWAY_URL.
   Retourne une URL (ou data-URI) exploitable par le moteur SVG.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    function sessionToken() {
        try {
            const a = JSON.parse(localStorage.getItem('lsv4_account') || 'null');
            return a && a.access_token ? String(a.access_token) : '';
        } catch (e) { return ''; }
    }
    /* Jeton à jour (renouvelé si proche de l'expiration) — v3.34.10. */
    async function sessionReady() {
        if (M.Session && typeof M.Session.token === 'function') {
            return M.Session.token();
        }
        return sessionToken();
    }

    function config() {
        return window.LSV_CONFIG || {};
    }

    /* Prompt d'image : imagePrompt de la scène, sinon direction visuelle. */
    function promptOf(scene) {
        const raw = (scene && (scene.imagePrompt || scene.direction)) || '';
        return String(raw).trim().slice(0, 300);
    }

    function sizeFor(direction) {
        const fmt = direction && direction.format;
        if (fmt === '16:9') return '1024x576';
        if (fmt === '1:1') return '1024x1024';
        return '576x1024';
    }

    /* Extrait l'URL d'image de la réponse fournisseur (b64 ou url). */
    function extractUrl(body) {
        if (!body || typeof body !== 'object') return '';
        const data = Array.isArray(body.data) ? body.data : null;
        const item = data && data.length ? data[0] : body;
        if (!item) return '';
        if (typeof item.url === 'string' && item.url) return item.url;
        if (typeof item.b64_json === 'string' && item.b64_json) {
            return 'data:image/png;base64,' + item.b64_json;
        }
        if (typeof item.image === 'string' && item.image) return item.image;
        return '';
    }

    /* ── Récupération « propre » d'une image distante (v3.34.6) ─────────────
       Le CDN du fournisseur ne renvoie AUCUN en-tête CORS (mesuré, idem
       §bibliothèque v3.16.12) : dessinée telle quelle, l'image contamine le
       canvas d'export (« origin-clean » requis par captureStream) et
       l'export n'ose plus l'afficher. On repasse par le DÉPÔT MÉDIA de la
       passerelle (`GET /v1/media?u=`) : les octets sont récupérés côté
       serveur (liste blanche d'hôtes + HTTPS + `image/*` + taille bornée)
       puis renvoyés ici — l'objectURL `blob:` est MÊME ORIGINE, le canvas
       reste propre et l'export dessine l'image. Échec → '' (l'appelant
       reploie). Un échec n'est PAS mis en cache (récupération possible
       après déploiement de la passerelle). */
    const proxyCache = new Map();
    const proxyLog = new Set();

    /* Journal in-app (v3.34.7) : chaque refus du dépôt média est EXPLICITE
       dans le journal Motion (et pas seulement en console) pour que l'utilisateur
       voie OÙ la chaîne d'image s'arrête : passerelle absente, session, hôte
       hors liste blanche, débit, réseau… Une ligne par motif (pas de spam). */
    function jlog(msg) {
        try {
            if (M.App && typeof M.App.log === 'function') M.App.log(msg, 'error');
        } catch (e) { /* journal facultatif */ }
    }
    function logProxyFailure(why) {
        if (proxyLog.has(why)) return;
        proxyLog.add(why);
        jlog('Image : dépôt média refusé (' + why +
            ') — repli sans CORS (aperçu seul, export au décor).');
    }

    async function fetchClean(url) {
        const s = String(url || '');
        if (!/^https:/i.test(s)) return '';
        if (proxyCache.has(s)) return proxyCache.get(s) || '';
        const base = String(config().LSV_GATEWAY_URL || '').replace(/\/+$/, '');
        if (!base) { logProxyFailure('passerelle non configurée'); return ''; }
        let token = await sessionReady();
        if (!token) { logProxyFailure('connexion requise'); return ''; }
        const extra = {};
        try {
            const anon = config().SUPABASE_ANON_KEY || '';
            if (anon) extra.apikey = anon;
            if (window.LSVAnalytics && typeof window.LSVAnalytics.visitorId === 'function') {
                const v = window.LSVAnalytics.visitorId();
                if (v) extra['x-lsv-visitor'] = String(v).slice(0, 40);
            }
        } catch (e) { /* en-têtes d'accompagnement facultatifs */ }
        const get = (tok) => fetch(base + '/v1/media?u=' + encodeURIComponent(s), {
            method: 'GET',
            headers: Object.assign({ Authorization: 'Bearer ' + tok }, extra)
        });
        try {
            let res = await get(token);
            /* v3.34.10 : 401 = jeton refusé (expiré côté serveur) → on le
               renouvelle et on réessaie UNE fois avant de renoncer. */
            if (res && res.status === 401) {
                const fresh = await M.Session.refresh();
                if (fresh) { token = fresh; res = await get(fresh); }
            }
            if (!res || !res.ok) {
                const st = res ? Number(res.status) || 0 : 0;
                let why = 'HTTP ' + st;
                if (st === 401 || st === 403) why = 'session expirée ou accès refusé';
                else if (st === 400) why = 'HTTP 400, hôte peut-être hors liste blanche';
                else if (st === 429) why = 'débit saturé (réessaie dans une minute)';
                logProxyFailure(why);
                return '';
            }
            const blob = await res.blob();
            if (!blob || !blob.size) { logProxyFailure('réponse vide'); return ''; }
            if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return '';
            const obj = URL.createObjectURL(blob);
            if (!obj) return '';
            proxyCache.set(s, obj);
            return obj;
        } catch (e) {
            logProxyFailure('réseau injoignable (passerelle absente ?)');
            return '';
        }
    }

    /* Génère l'image de fond d'une scène. Retourne '' si échec (repli décor). */
    async function generateSceneImage(scene, direction) {
        const token = await sessionReady();
        if (!token) throw new Error('Connexion requise : connecte-toi pour générer des images.');
        const prompt = promptOf(scene);
        if (!prompt) return '';
        const cfg = config();
        const base = String(cfg.LSV_GATEWAY_URL || '').replace(/\/+$/, '');
        if (!base) throw new Error('Passerelle non configurée.');

        const res = await fetch(base + '/v1/images/generations', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({
                prompt: prompt,
                model: 'agnes-image-2.1-flash',
                size: sizeFor(direction),
                n: 1
            })
        });
        if (!res.ok) {
            let detail = '';
            try {
                const errBody = await res.json();
                detail = errBody && (errBody.error && errBody.error.message || errBody.message) || '';
            } catch (e) { /* corps non JSON */ }
            if (res.status === 401 || res.status === 403) {
                throw new Error('Connexion requise : session expirée ou accès refusé.');
            }
            if (res.status === 429) {
                throw new Error('Quota images atteint pour aujourd\'hui. Réessaie demain.');
            }
            throw new Error(detail || 'Génération d\'image refusée (' + res.status + ').');
        }
        const body = await res.json();
        return extractUrl(body);
    }

    M.ImageService = { generateSceneImage, promptOf, sizeFor, extractUrl, fetchClean };
})();
