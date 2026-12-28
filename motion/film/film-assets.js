/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — médias du film (phase 2 : moteur de génération vidéo)
   ───────────────────────────────────────────────────────────────────────────
   Prépare chaque scène AVANT construction : icônes Iconify (cache + repli
   étoile), images Agnes préchargées, voix (TTS Piper → repli navigateur) et
   durée de scène dérivée de l'audio :
       sc.dur = clamp(dureeAudio + 1.2, 6, 40)
   Tout est BEST-EFFORT : une image ou une voix en échec ne bloque jamais la
   construction du film (repli dégradable, jamais d'exception non attrapée).
   Modèle exposé : window.LSVMotion.FilmAssets.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const ICON_TIMEOUT = 8000;
    /* v3.34.8 : 12 s tronquaient les images générées — le délai couvre aussi le
       téléchargement via le dépôt média de la passerelle (plusieurs secondes
       pour une image de 1 à 3 Mo). Au-delà, l'image est abandonnée et le
       journal le dit. */
    const IMAGE_TIMEOUT = 90000;
    const AUDIO_TIMEOUT = 4000;

    /* Repli : étoile dorée vectorielle (data-URI, zéro réseau). */
    const FALLBACK_ICON = 'data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="200" height="200">' +
        '<path fill="#D4AF37" d="M12 2l2.9 6.26L21 9.27l-4.5 4.39L17.8 20 12 16.77 6.2 20l1.3-6.34L3 9.27l6.1-1.01z"/>' +
        '</svg>');

    /* Cache mémoire : nom d'icône → promesse du data-URI. */
    const iconCache = new Map();

    function fetchFn() {
        if (typeof fetch === 'function') return fetch;
        if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
            return window.fetch.bind(window);
        }
        return null;
    }

    /* Résolution d'une icône Iconify (« prefixe:nom ») → data-URI.
       Hors ligne / API absente / erreur → étoile dorée (jamais de rejet). */
    function resolveIcon(name) {
        const key = String(name || '').trim();
        if (!key) return Promise.resolve(FALLBACK_ICON);
        if (iconCache.has(key)) return iconCache.get(key);
        const job = (async () => {
            const f = fetchFn();
            if (!f) return FALLBACK_ICON;
            let prefix = 'mdi';
            let nm = key;
            const ci = key.indexOf(':');
            if (ci > 0) {
                prefix = key.slice(0, ci);
                nm = key.slice(ci + 1);
            }
            const url = 'https://api.iconify.design/' +
                encodeURIComponent(prefix) + '/' + encodeURIComponent(nm) +
                '.svg?height=240&color=%23D4AF37';
            try {
                const res = await f(url);
                if (!res || !res.ok) return FALLBACK_ICON;
                const svg = await res.text();
                if (!/<svg/i.test(svg)) return FALLBACK_ICON;
                return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
            } catch (e) {
                return FALLBACK_ICON;
            }
        })();
        iconCache.set(key, job);
        return job;
    }

    /* Préchargement d'une image (timeout honnête → null, jamais un hang).
       v3.34.5 : premier essai AVEC CORS (crossOrigin='anonymous') — une
       image servie avec Access-Control-Allow-Origin reste « origin-clean »
       et peut être dessinée sur le canvas d'export.
       v3.34.6 : si le CORS échoue (le CDN du fournisseur n'en renvoie
       pas), on passe par le DÉPÔT MÉDIA de la passerelle (`fetchClean` →
       `blob:` même origine) : l'image reste dessinable à l'export. Dernier
       repli sans CORS : l'image s'affiche en aperçu mais contaminera le
       canvas → l'export utilisera le décor à sa place (film-canvas). */
    function preloadImage(url, timeoutMs) {
        return new Promise(resolve => {
            if (!url || typeof Image !== 'function') { resolve(null); return; }
            let done = false;
            const finish = v => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(v);
            };
            const timer = setTimeout(() => finish(null),
                Number(timeoutMs) > 0 ? Number(timeoutMs) : IMAGE_TIMEOUT);
            /* Un essai de chargement : résout l'Image ou null (erreur). */
            const attempt = (src, useCors) => new Promise(res => {
                let img;
                try {
                    img = new Image();
                    if (useCors) img.crossOrigin = 'anonymous';
                } catch (e) { res(null); return; }
                img.onload = () => res(img);
                img.onerror = () => res(null);
                try { img.src = src; } catch (e) { res(null); }
            });
            (async () => {
                const s = String(url);
                /* data: / blob: : même origine par construction, CORS inutile. */
                if (/^(data:|blob:)/i.test(s)) { finish(await attempt(s, false)); return; }
                /* 1. CORS direct : propre si le serveur l'autorise. */
                const cors = await attempt(s, true);
                if (cors) { finish(cors); return; }
                /* 2. Dépôt média de la passerelle : octets en blob: (propre). */
                if (M.ImageService && typeof M.ImageService.fetchClean === 'function') {
                    const obj = await M.ImageService.fetchClean(s);
                    if (obj) {
                        const proxied = await attempt(obj, false);
                        if (proxied) { finish(proxied); return; }
                    }
                }
                /* 3. Sans CORS : aperçu seulement (l'export fera le décor). */
                finish(await attempt(s, false));
            })();
        });
    }

    /* Durée d'un élément audio (loadedmetadata, repli timeout → 0). */
    function audioDuration(el, timeoutMs) {
        return new Promise(resolve => {
            if (!el || typeof el.addEventListener !== 'function') { resolve(0); return; }
            let done = false;
            const finish = v => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(v);
            };
            const timer = setTimeout(() => finish(0),
                Number(timeoutMs) > 0 ? Number(timeoutMs) : AUDIO_TIMEOUT);
            el.addEventListener('loadedmetadata', () => {
                const d = Number(el.duration);
                finish(isFinite(d) && d > 0 ? d : 0);
            }, { once: true });
            el.addEventListener('error', () => finish(0), { once: true });
            try { if (typeof el.load === 'function') el.load(); } catch (e) { /* rien */ }
        });
    }

    /* Durée réelle d'un blob audio : mesure VoiceService (en-tête WAV /
       AudioContext), puis <audio> + loadedmetadata, puis estimation
       honnête au texte (jamais une durée inventée pour un fichier). */
    async function durationOfBlob(blob, text) {
        if (blob && M.VoiceService && typeof M.VoiceService.measureDuration === 'function') {
            try {
                const d = await M.VoiceService.measureDuration(blob);
                if (Number(d) > 0) return Number(d);
            } catch (e) { /* repli suivant */ }
        }
        if (blob && typeof URL !== 'undefined' &&
            typeof URL.createObjectURL === 'function' && typeof Audio === 'function') {
            let url = null;
            try {
                url = URL.createObjectURL(blob);
                const el = new Audio(url);
                const d = await audioDuration(el);
                if (d > 0) return d;
            } catch (e) { /* repli suivant */ }
            finally {
                if (url) { try { URL.revokeObjectURL(url); } catch (e) { /* rien */ } }
            }
        }
        if (M.VoiceService && typeof M.VoiceService.estimateBrowserDuration === 'function') {
            return M.VoiceService.estimateBrowserDuration(text);
        }
        return 0;
    }

    function clampDur(seconds) {
        const d = Number(seconds);
        if (!isFinite(d) || d <= 0) return 6;
        return Math.max(6, Math.min(40, d + 1.2));
    }

    /* Préparation complète du film (séquentielle, best-effort). */
    async function prepare(film, opts) {
        if (!film || !Array.isArray(film.scenes) || !film.scenes.length) {
            throw new Error('Film vide : rien à préparer.');
        }
        const o = opts || {};
        const log = (typeof o.log === 'function') ? o.log : function () {};
        const voice = o.voice || 'auto';

        for (let i = 0; i < film.scenes.length; i++) {
            const sc = film.scenes[i];
            const n = (i + 1) + '/' + film.scenes.length;

            /* Icône (cache partagé, repli étoile). */
            try {
                sc.iconData = await resolveIcon(sc.icone);
                sc.iconImg = await preloadImage(sc.iconData, ICON_TIMEOUT);
            } catch (e) {
                sc.iconData = FALLBACK_ICON;
                sc.iconImg = null;
            }

            /* Image de fond Agnes (9:16) puis préchargement. */
            if (sc.imagePrompt && M.ImageService &&
                typeof M.ImageService.generateSceneImage === 'function') {
                try {
                    const src = await M.ImageService.generateSceneImage(
                        { imagePrompt: sc.imagePrompt }, { format: '9:16' });
                    if (src) {
                        sc.imageUrl = src;
                        sc.img = await preloadImage(src, IMAGE_TIMEOUT);
                        if (!sc.img) {
                            log('Image ' + n + ' générée mais non chargée (délai ou accès) — décor à l\u2019export.', 'error');
                        }
                    }
                } catch (e) {
                    log('Image ' + n + ' en échec (repli dégradé).', 'error');
                }
            }

            /* Accent visuel optionnel (best-effort). */
            if (sc.imageAccentPrompt && M.ImageService &&
                typeof M.ImageService.generateSceneImage === 'function') {
                try {
                    const src = await M.ImageService.generateSceneImage(
                        { imagePrompt: sc.imageAccentPrompt }, { format: '9:16' });
                    if (src) {
                        sc.accentUrl = src;
                        sc.accentImg = await preloadImage(src, IMAGE_TIMEOUT);
                    }
                } catch (e) { /* accent facultatif : ignoré */ }
            }

            /* Voix : TTS (Piper → repli navigateur), durée mesurée. */
            const text = String(sc.dialogue || '').trim();
            sc.audioText = text;
            sc.audioDuration = 0;
            sc.blobKey = '';
            sc.tts = '';
            if (text && M.VoiceService && typeof M.VoiceService.generate === 'function') {
                try {
                    const res = await M.VoiceService.generate({ text: text, voice: voice });
                    if (res && res.blob) {
                        sc.blobKey = 'film_aud_' + (i + 1);
                        sc.tts = (res.provider === 'browser' || res.browser) ? 'browser'
                            : (res.provider === 'espeak' ? 'espeak' : 'piper');
                        sc.ttsFallback = res.fallback || null;
                        if (M.AudioCache && typeof M.AudioCache.set === 'function') {
                            M.AudioCache.set(sc.blobKey, res.blob);
                            if (typeof M.AudioCache.save === 'function') {
                                M.AudioCache.save(sc.blobKey, res.blob);
                            }
                        }
                        sc.audioDuration = Number(res.duration) > 0
                            ? Number(res.duration)
                            : await durationOfBlob(res.blob, text);
                    } else if (res && res.browser) {
                        /* Repli voix navigateur : aucun fichier, durée estimée.
                           La CAUSE du repli (v3.34.7) est conservée sur la
                           scène : FilmLibrary la sérialise, exportPlan la
                           recopie sur la piste → l'avertissement d'export
                           dit POURQUOI Piper a cédé. */
                        sc.tts = 'browser';
                        sc.ttsFallback = res.fallback || null;
                        sc.audioDuration = Number(res.duration) || 0;
                    }
                } catch (e) {
                    log('Voix ' + n + ' en échec (scène muette).', 'error');
                }
            }

            /* Durée de scène : clamp(dureeAudio + 1.2, 6, 40). */
            sc.dur = clampDur(sc.audioDuration);
            log('Scène ' + n + ' prête (' + Math.round(sc.dur) + ' s).');
        }
        return film;
    }

    /* Hydratation d'un film rechargé depuis FilmLibrary (v3.33) :
       AUCUN appel ImageService/VoiceService (zéro quota). Précharge les
       images déjà générées (URL/data-URI) et recharge les blobs audio
       depuis IndexedDB via les blobKey des scènes. */
    async function hydrate(film, opts) {
        if (!film || !Array.isArray(film.scenes) || !film.scenes.length) {
            throw new Error('Film vide : rien à hydrater.');
        }
        const o = opts || {};
        const log = (typeof o.log === 'function') ? o.log : function () {};
        for (let i = 0; i < film.scenes.length; i++) {
            const sc = film.scenes[i];
            const n = (i + 1) + '/' + film.scenes.length;
            try {
                if (sc.iconData) sc.iconImg = await preloadImage(sc.iconData, ICON_TIMEOUT);
                else { sc.iconData = FALLBACK_ICON; sc.iconImg = null; }
            } catch (e) { sc.iconImg = null; }
            try {
                if (sc.imageUrl) {
                    sc.img = await preloadImage(sc.imageUrl, IMAGE_TIMEOUT);
                    if (!sc.img) {
                        log('Scène ' + n + ' : image introuvable (délai ' +
                            Math.round(IMAGE_TIMEOUT / 1000) + ' s dépassé) — décor.');
                    }
                } else if (sc.imagePrompt) {
                    /* v3.34.7 : une scène dessinée mais sans URL = la
                       génération a échoué à la création (quota/clé/réseau) :
                       rien ne sera jamais affiché — on le dit dans le journal
                       plutôt que de laisser l'utilisateur croire à un bug
                       d'affichage. */
                    log('Scène ' + n + ' : image demandée mais jamais générée — décor.');
                }
            } catch (e) { /* repli décor déjà en place */ }
            try {
                if (sc.accentUrl) sc.accentImg = await preloadImage(sc.accentUrl, IMAGE_TIMEOUT);
            } catch (e) { /* accent facultatif */ }
            if (sc.blobKey && M.AudioCache && typeof M.AudioCache.get === 'function' &&
                !M.AudioCache.get(sc.blobKey) && M.IDB && typeof M.IDB.getBlob === 'function') {
                try {
                    const blob = await M.IDB.getBlob(sc.blobKey);
                    if (blob && typeof M.AudioCache.set === 'function') M.AudioCache.set(sc.blobKey, blob);
                } catch (e) { /* best-effort : scène muette */ }
            }
            log('Scène ' + n + ' restaurée.');
        }
        return film;
    }

    M.FilmAssets = {
        FALLBACK_ICON, ICON_TIMEOUT, IMAGE_TIMEOUT, AUDIO_TIMEOUT,
        resolveIcon, preloadImage, audioDuration, durationOfBlob, clampDur,
        prepare, hydrate
    };
})();
