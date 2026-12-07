/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — dessin SVG → canvas (Sprint 6)
   ───────────────────────────────────────────────────────────────────────────
   Côté export : l'aperçu reste du SVG dans le DOM (crisp, GPU), l'export
   rasterise le nœud vivant (mêmes gestes GSAP, un seul moteur de temps) sur
   un canvas hors éscreen capturé par MediaRecorder.

   Trois rôles :
     1. SÉLECTION d'un instant (logique pure, testable sous jsdom) :
        scène à l'instant t, encodage de la transform CSS du slot, boîte
        de dessin « meet » (letterbox), cue de sous-titre actif.
     2. DESSIN d'un cadre : appels ctx.save/setTransform/drawImage — le ctx
        est un objet quelconque (vrai canvas 2D en navigateur, mock en test).
     3. RASTERISATION réelle (navigateur seulement) : serialization du SVG
        vers une image, jamais appelée sous jsdom.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const IDENTITY = [1, 0, 0, 1, 0, 0];

    /* Scène active à l'instant t (segments de M.Timeline.create) :
       bornes inclusives au début, fin incluse sur la dernière scène. */
    function sceneIndexAt(segments, t) {
        if (!Array.isArray(segments) || !segments.length) return -1;
        const time = Number(t);
        const timeClamped = (!isFinite(time) || time < 0) ? 0 : time;
        for (let i = segments.length - 1; i >= 0; i--) {
            if (timeClamped >= segments[i].start) return i;
        }
        return 0;
    }

    /* Transform CSS → matrice [a,b,c,d,e,f].
       L'aperçu reçoit « matrix(a, b, c, d, e, f) » (GSAP, computed style) ;
       '' / 'none' / chaîne illisible → identité (jamais d'exception). */
    function parseTransform(str) {
        if (typeof str !== 'string' || !str.trim()) return IDENTITY.slice();
        const m = str.match(/matrix\s*\(\s*([^)]+)\)/i);
        if (!m) return IDENTITY.slice();
        const parts = m[1].split(',').map(s => Number(s.trim()));
        if (parts.length !== 6 || parts.some(n => !isFinite(n))) return IDENTITY.slice();
        return parts;
    }

    /* Boîte de dessin « meet » (preserveAspectRatio xMidYMid meet) :
       le SVG entier tient dans le canvas, centré. Pur, testable. */
    function contain(viewW, viewH, canvasW, canvasH) {
        const vw = Number(viewW) > 0 ? Number(viewW) : 1;
        const vh = Number(viewH) > 0 ? Number(viewH) : 1;
        const cw = Number(canvasW) > 0 ? Number(canvasW) : 1;
        const ch = Number(canvasH) > 0 ? Number(canvasH) : 1;
        const scale = Math.min(cw / vw, ch / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        return { dx: (cw - dw) / 2, dy: (ch - dh) / 2, dw: dw, dh: dh };
    }

    /* Dessine `image` dans la boîte `box`, en appliquant la matrice
       `matrix` (transform du slot : transitions de scène). Le ctx est
       quelconque : vrai CanvasRenderingContext2D ou mock d'enregistrement. */
    function drawFrame(ctx, image, box, matrix) {
        if (!ctx || !box) return false;
        const m = Array.isArray(matrix) && matrix.length === 6 ? matrix : IDENTITY;
        try {
            if (typeof ctx.save === 'function') ctx.save();
            if (typeof ctx.setTransform === 'function') {
                ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
            }
            if (typeof ctx.drawImage === 'function') {
                ctx.drawImage(image, box.dx, box.dy, box.dw, box.dh);
            }
            if (typeof ctx.restore === 'function') ctx.restore();
            return true;
        } catch (e) {
            try { if (typeof ctx.restore === 'function') ctx.restore(); } catch (e2) { /* rien */ }
            return false;
        }
    }

    /* Cue de sous-titre active pour un temps LOCAL à la scène (bornes de la
       cue inclusives au début, fin exclusive : à la fin d'une cue, on passe
       à la suivante ou on quitte la scène). */
    function cueAt(scene, localTime) {
        if (!scene || !Array.isArray(scene.subtitleCues)) return null;
        const t = Number(localTime);
        if (!isFinite(t)) return null;
        for (const cue of scene.subtitleCues) {
            if (!cue) continue;
            const s = Number(cue.start) || 0;
            const e = Number(cue.end) || 0;
            if (t >= s && t < e) return cue;
        }
        return null;
    }

    /* Charge une image (data URL SVG) — navigateur uniquement. */
    function loadImage(url) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Image SVG illisible.'));
            img.src = url;
        });
    }

    /* Rasterise le SVG VIVANT d'un slot (aperçu) sur le canvas d'export.
       Le clone reçoit width/height explicites : sans eux, le navigateur
       rasterise avec une taille intrinsèque par défaut. Transition de scène
       reprise via la transform CSS du slot (matrix GSAP). */
    async function drawSlot(ctx, slot, canvasW, canvasH, transformStr) {
        if (!ctx || !slot || typeof slot.querySelector !== 'function') return false;
        const svg = slot.querySelector('svg');
        if (!svg || typeof XMLSerializer === 'undefined') return false;

        const vbRaw = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
        const vb = vbRaw.length === 4 && vbRaw.every(n => isFinite(n)) ? vbRaw : null;
        const viewW = vb ? vb[2] : canvasW;
        const viewH = vb ? vb[3] : canvasH;

        const clone = svg.cloneNode(true);
        clone.setAttribute('width', String(viewW));
        clone.setAttribute('height', String(viewH));
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

        const xml = new XMLSerializer().serializeToString(clone);
        const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);

        let image;
        try {
            image = await loadImage(url);
        } catch (e) {
            return false;
        }

        const box = contain(viewW, viewH, canvasW, canvasH);
        return drawFrame(ctx, image, box, parseTransform(
            (slot.style && slot.style.transform) || transformStr || ''));
    }

    M.SVGToCanvas = {
        sceneIndexAt,
        parseTransform,
        contain,
        drawFrame,
        cueAt,
        drawSlot,
        loadImage,
        IDENTITY
    };
})();
