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

    /* Génère l'image de fond d'une scène. Retourne '' si échec (repli décor). */
    async function generateSceneImage(scene, direction) {
        const token = sessionToken();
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

    M.ImageService = { generateSceneImage, promptOf, sizeFor, extractUrl };
})();
