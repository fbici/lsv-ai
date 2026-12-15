/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — rendu canvas du film (export MediaRecorder)
   ───────────────────────────────────────────────────────────────────────────
   Dessine SYNCHRONEMENT une frame du film sur le canvas d'export (même
   horloge que l'aperçu, 1080×1920 en espace de conception) :
     fond (image Agnes ou dégradé Obsidienne & Or), contenu par layout avec
     révélation mot à mot MIROIR des constantes GSAP, transitions
     (alpha / dx / scale / clip), sous-titres et HUD.
   Aucun DOM requis : fonctionne sur un canvas 2D nu (export temps réel).
   Modèle exposé : window.LSVMotion.FilmCanvas.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const DESIGN_W = 1080;
    const DESIGN_H = 1920;
    const IN_T = 0.5;   /* entrée (miroir de applySceneTransition) */
    const OUT_T = 0.4;  /* sortie de fin de scène */

    function theme() {
        return (M.FilmBuild && M.FilmBuild.THEME) || {
            bg: '#08080D', panel: '#141414', border: '#292938',
            gold: '#D4AF37', goldLight: '#F4E4BC', goldDeep: '#B8860B',
            ink: '#FFFFFF', dim: 'rgba(255,255,255,0.52)'
        };
    }

    function setFont(ctx, weight, size, family) {
        ctx.font = weight + ' ' + Math.round(size) + 'px ' +
            (family || 'Inter') + ', system-ui, sans-serif';
    }

    function measure(ctx, text) {
        try {
            if (typeof ctx.measureText === 'function') {
                const m = ctx.measureText(text);
                if (m && isFinite(m.width)) return m.width;
            }
        } catch (e) { /* repli estimation */ }
        return String(text).length * 10;
    }

    /* Mot à mot : alpha 0→1 par mot, même cadence que wordsIn (stagger 0.06
       après un décalage de départ). */
    function wordAlpha(i, local, startAt, stagger) {
        const t0 = (Number(startAt) || 0) + i * (Number(stagger) || 0.06);
        const a = (local - t0) / 0.35;
        return a <= 0 ? 0 : (a >= 1 ? 1 : a);
    }

    /* État de transition de l'entrée (cycle fade → slide → zoom → wipe). */
    function transitionState(index, local, dur) {
        const kinds = ['fade', 'slide', 'zoom', 'wipe'];
        const kind = kinds[((Number(index) || 0) % kinds.length + kinds.length) % kinds.length];
        let a = Math.min(1, Math.max(0, local / IN_T));
        let dx = 0;
        let scale = 1;
        let clip = 1;
        if (kind === 'slide') dx = (1 - a) * 0.14;
        else if (kind === 'zoom') scale = 1 + (1 - a) * 0.14;
        else if (kind === 'wipe') clip = Math.max(0.04, a);
        const outLeft = (Number(dur) || 0) - local;
        if (outLeft < OUT_T) a *= Math.max(0, outLeft / OUT_T);
        return { alpha: a, dx: dx, scale: scale, clip: clip };
    }

    /* ── Propreté d'origine (v3.34.5) ──────────────────────────────────────
       Dessiner une image cross-origin SANS autorisation CORS rend le canvas
       « tainted » : captureStream() lève SecurityError, et un flux déjà créé
       devient IMMÉDIATEMENT muet (spec mediacapture-fromelement) → fichier
       de zéro octet malgré des milliers de cadres dessinés. Chaque image est
       testée UNE FOIS sur un canvas jetable 1×1 (la réassignation de width
       remet origin-clean à true, spec HTML) puis mise en cache : image sale
       → jamais dessinée ici (repli décor/étoile). */
    const cleanCache = new Map();
    let cleanProbe = null;
    function isOriginClean(img) {
        if (!img) return false;
        const key = img.currentSrc || img.src || '';
        if (!key) return true; /* sans source : rien à contaminer */
        if (cleanCache.has(key)) return cleanCache.get(key);
        let clean = true;
        try {
            if (!cleanProbe) cleanProbe = document.createElement('canvas');
            cleanProbe.width = 1;
            cleanProbe.height = 1;
            const pctx = cleanProbe.getContext ? cleanProbe.getContext('2d') : null;
            if (!pctx) return true; /* sans contexte de test (jsdom) : on dessine */
            pctx.drawImage(img, 0, 0, 1, 1);
            pctx.getImageData(0, 0, 1, 1);
        } catch (e) {
            /* Seul SecurityError prouve la contamination ; une image non
               décodable en environnement de test reste non concluante. */
            if (e && e.name === 'SecurityError') clean = false;
        }
        cleanCache.set(key, clean);
        if (!clean) {
            console.warn('[Motion] Rendu : image cross-origin sans ' +
                'autorisation — décor utilisé à sa place (' +
                String(key).slice(0, 90) + ')');
            /* v3.34.7 : le même message part dans le JOURNAL in-app (une
               fois par URL, le cache ci-dessus limite à un tour) — l'utilisateur
               voit sans F12 que l'image existe bien mais que le dépôt média
               n'a pas pu la rendre propre. */
            try {
                if (M.App && typeof M.App.log === 'function') {
                    M.App.log('Image chargée mais sans autorisation CORS : ' +
                        'décor utilisé à sa place (l\u2019export reste propre).', 'error');
                }
            } catch (e) { /* journal facultatif */ }
        }
        return clean;
    }

    /* ── Fond ───────────────────────────────────────────────────────────── */
    function drawBg(ctx, sc, index, W, H) {
        const T = theme();
        const img = sc && sc.img;
        const ready = img && (img.complete !== false) &&
            (img.naturalWidth > 0 || img.width > 0);
        if (ready && isOriginClean(img)) {
            try {
                const iw = img.naturalWidth || img.width;
                const ih = img.naturalHeight || img.height;
                const k = Math.max(W / iw, H / ih);
                const dw = iw * k;
                const dh = ih * k;
                ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
                /* v3.34 : l'image générée reste VISIBLE (certaines portent
                   des textes incrustés) — plus de voile noir uniforme à 42 %.
                   On assombrit seulement les zones de texte : léger voile
                   global16 %, bandeau haut (titre/HUD) et bandeau bas
                   (sous-titres) en dégradés. */
                ctx.fillStyle = 'rgba(8,8,13,0.16)';
                ctx.fillRect(0, 0, W, H);
                try {
                    const top = ctx.createLinearGradient(0, 0, 0, H * 0.24);
                    top.addColorStop(0, 'rgba(8,8,13,0.45)');
                    top.addColorStop(1, 'rgba(8,8,13,0)');
                    ctx.fillStyle = top;
                    ctx.fillRect(0, 0, W, H * 0.24);
                } catch (e) { /* sans gradient haut */ }
                try {
                    const bot = ctx.createLinearGradient(0, H * 0.55, 0, H);
                    bot.addColorStop(0, 'rgba(8,8,13,0)');
                    bot.addColorStop(0.55, 'rgba(8,8,13,0.42)');
                    bot.addColorStop(1, 'rgba(8,8,13,0.82)');
                    ctx.fillStyle = bot;
                    ctx.fillRect(0, H * 0.55, W, H * 0.45);
                } catch (e) { /* sans gradient bas */ }
                return;
            } catch (e) { /* image indisponible → dégradé */ }
        }
        const i = Number(index) || 0;
        try {
            const g = ctx.createRadialGradient(
                W * (0.3 + (i * 0.17) % 0.4), H * (0.18 + (i * 0.11) % 0.3), 0,
                W * 0.5, H * 0.35, H * 0.7);
            g.addColorStop(0, 'rgba(212,175,55,0.22)');
            g.addColorStop(0.45, 'rgba(212,175,55,0.05)');
            g.addColorStop(1, 'rgba(8,8,13,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, H);
        } catch (e) { /* sans gradient : fond plat */ }
        try {
            const lg = ctx.createLinearGradient(0, 0, 0, H);
            lg.addColorStop(0, '#0A0A10');
            lg.addColorStop(0.55, '#141414');
            lg.addColorStop(1, T.bg);
            ctx.fillStyle = lg;
            ctx.globalAlpha = 0.85;
            ctx.fillRect(0, 0, W, H);
            ctx.globalAlpha = 1;
        } catch (e) {
            ctx.fillStyle = T.bg;
            ctx.fillRect(0, 0, W, H);
        }
    }

    /* Titre multi-lignes centré (retour à la ligne par mots). */
    function drawTitle(ctx, text, cx, y, maxW, startSize, weight, family, color) {
        const words = M.FilmBuild.wordsOf(text);
        if (!words.length) return y;
        let size = M.FilmBuild.fitSize(ctx, text, family, weight, maxW, startSize);
        setFont(ctx, weight, size, family);
        const space = measure(ctx, ' ');
        const lines = [];
        let line = '';
        words.forEach(w => {
            const next = line ? line + ' ' + w : w;
            if (measure(ctx, next) > maxW && line) {
                lines.push(line);
                line = w;
            } else {
                line = next;
            }
        });
        if (line) lines.push(line);
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        const lh = size * 1.12;
        lines.forEach((ln, i) => {
            ctx.fillText(ln, cx, y + i * lh);
        });
        return y + lines.length * lh;
    }

    function drawWordsInline(ctx, words, cx, y, size, weight, family, color, local, startAt, stagger) {
        setFont(ctx, weight, size, family);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const space = measure(ctx, ' ');
        const widths = words.map(w => measure(ctx, w));
        let total = widths.reduce((a, b) => a + b, 0) + space * Math.max(0, words.length - 1);
        let x = cx - total / 2;
        words.forEach((w, i) => {
            const a = wordAlpha(i, local, startAt, stagger);
            if (a > 0) {
                ctx.globalAlpha = a;
                ctx.fillStyle = color;
                ctx.textAlign = 'left';
                ctx.fillText(w, x, y);
                ctx.globalAlpha = 1;
            }
            x += widths[i] + space;
        });
        return total;
    }

    /* ── Contenu par layout (espace 1080×1920) ─────────────────────────── */
    function drawContent(ctx, sc, index, local, W, H) {
        const T = theme();
        const layout = (sc && sc.layout) || 'hero';
        const cx = W / 2;
        ctx.textAlign = 'center';

        if (layout === 'chiffre') {
            const label = sc.titre || sc.sousTitre || '';
            let size = 300;
            const text = sc.chiffre != null ? String(sc.chiffre) : '—';
            setFont(ctx, '800', size, 'Inter');
            while (size > 60 && measure(ctx, text) > W * 0.8) {
                size -= 10;
                setFont(ctx, '800', size, 'Inter');
            }
            const objV = (() => {
                const target = Number(sc.chiffre);
                if (!isFinite(target)) return text;
                const t = Math.min(1, Math.max(0, (local - 0.3) / Math.max(0.4, Math.min(1.6, (sc.dur || 6) * 0.4))));
                const eased = 1 - Math.pow(1 - t, 3);
                return String(Math.round(target * eased));
            })();
            /* Anneau (stroke-dashoffset miroir GSAP). */
            const r = Math.min(W, H) * 0.26;
            const cxx = cx;
            const cyy = H * 0.42;
            try {
                const circ = Math.PI * 2 * r;
                const prog = Math.min(1, Math.max(0, (local - 0.3) / Math.max(0.5, Math.min(1.8, (sc.dur || 6) * 0.45))));
                const eased = 1 - Math.pow(1 - prog, 2);
                ctx.lineWidth = Math.max(4, W * 0.012);
                ctx.strokeStyle = T.border;
                ctx.beginPath();
                ctx.arc(cxx, cyy, r, 0, Math.PI * 2);
                ctx.stroke();
                ctx.strokeStyle = T.gold;
                ctx.beginPath();
                ctx.arc(cxx, cyy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * eased);
                ctx.stroke();
            } catch (e) { /* sans arcs */ }
            ctx.fillStyle = T.gold;
            ctx.textBaseline = 'middle';
            ctx.fillText(objV, cx, cyy);
            if (label) {
                setFont(ctx, '700', M.FilmBuild.fitSize(ctx, label, 'Inter', '700', W * 0.8, 64), 'Inter');
                ctx.fillStyle = T.ink;
                ctx.fillText(label, cx, H * 0.62);
            }
            return;
        }

        if (layout === 'citation') {
            const quote = sc.titre || sc.sousTitre || '';
            const words = M.FilmBuild.wordsOf(quote);
            const size = M.FilmBuild.fitSize(ctx, quote, 'Playfair Display', '700', W * 0.82, 76);
            drawWordsInline(ctx, words, cx, H * 0.44, size, '700',
                'Playfair Display', T.goldLight, local, 0.3, 0.045);
            if (sc.auteur && local > 1) {
                setFont(ctx, '600', 34, 'Inter');
                ctx.fillStyle = T.gold;
                ctx.globalAlpha = Math.min(1, (local - 1) / 0.5);
                ctx.fillText('— ' + sc.auteur, cx, H * 0.6);
                ctx.globalAlpha = 1;
            }
            return;
        }

        if (layout === 'liste') {
            let y = H * 0.24;
            if (sc.titre) {
                y = drawTitle(ctx, sc.titre, cx, y, W * 0.84, 84, '700', 'Playfair Display', T.ink) + 40;
            }
            const items = (sc.items && sc.items.length) ? sc.items : ['—'];
            const rowH = Math.min(160, (H * 0.5) / items.length);
            setFont(ctx, '600', 44, 'Inter');
            items.forEach((item, i) => {
                const a = wordAlpha(i, local, 0.4, 0.12);
                if (a <= 0) return;
                ctx.globalAlpha = a;
                const boxW = W * 0.84;
                const boxX = (W - boxW) / 2;
                try {
                    ctx.fillStyle = 'rgba(20,20,20,0.85)';
                    if (typeof ctx.roundRect === 'function') {
                        ctx.beginPath();
                        ctx.roundRect(boxX, y, boxW, rowH - 18, 18);
                        ctx.fill();
                    } else {
                        ctx.fillRect(boxX, y, boxW, rowH - 18);
                    }
                    ctx.strokeStyle = T.border;
                    ctx.lineWidth = 2;
                    ctx.strokeRect(boxX, y, boxW, rowH - 18);
                } catch (e) { /* sans rect */ }
                ctx.textBaseline = 'middle';
                ctx.textAlign = 'left';
                ctx.fillStyle = T.gold;
                ctx.fillText(String(i + 1), boxX + 28, y + (rowH - 18) / 2);
                ctx.fillStyle = T.ink;
                let fs = 44;
                setFont(ctx, '600', fs, 'Inter');
                while (fs > 22 && measure(ctx, item) > boxW - 130) {
                    fs -= 2;
                    setFont(ctx, '600', fs, 'Inter');
                }
                ctx.fillText(item, boxX + 100, y + (rowH - 18) / 2);
                ctx.globalAlpha = 1;
                ctx.textAlign = 'center';
                y += rowH;
            });
            return;
        }

        if (layout === 'versus') {
            let y = H * 0.3;
            if (sc.titre) {
                y = drawTitle(ctx, sc.titre, cx, y, W * 0.84, 84, '700', 'Playfair Display', T.ink) + 60;
            }
            const a = Math.min(1, Math.max(0, (local - 0.35) / 0.55));
            const boxW = W * 0.4;
            const boxH = H * 0.24;
            const gap = W * 0.06;
            const leftX = cx - gap / 2 - boxW + (1 - a) * -70;
            const rightX = cx + gap / 2 + (1 - a) * 70;
            const drawSide = (x, text, dir) => {
                ctx.globalAlpha = a;
                try {
                    ctx.fillStyle = 'rgba(20,20,20,0.88)';
                    if (typeof ctx.roundRect === 'function') {
                        ctx.beginPath();
                        ctx.roundRect(x, y, boxW, boxH, 22);
                        ctx.fill();
                    } else ctx.fillRect(x, y, boxW, boxH);
                    ctx.strokeStyle = T.border;
                    ctx.lineWidth = 3;
                    ctx.strokeRect(x, y, boxW, boxH);
                } catch (e) { /* sans rect */ }
                let fs = 52;
                setFont(ctx, '700', fs, 'Inter');
                while (fs > 20 && measure(ctx, text) > boxW - 40) {
                    fs -= 2;
                    setFont(ctx, '700', fs, 'Inter');
                }
                ctx.fillStyle = T.ink;
                ctx.textBaseline = 'middle';
                ctx.fillText(text, x + boxW / 2, y + boxH / 2);
                ctx.globalAlpha = 1;
            };
            drawSide(leftX, sc.gauche || 'Avant', -1);
            drawSide(rightX, sc.droite || 'Après', 1);
            const va = Math.min(1, Math.max(0, (local - 0.7) / 0.5));
            if (va > 0) {
                ctx.globalAlpha = va;
                setFont(ctx, '800', 64, 'Inter');
                ctx.fillStyle = T.gold;
                ctx.textBaseline = 'middle';
                ctx.fillText('VS', cx, y + boxH / 2);
                ctx.globalAlpha = 1;
            }
            return;
        }

        if (layout === 'icone') {
            const ia = Math.min(1, Math.max(0, (local - 0.25) / 0.65));
            const isz = Math.min(W, H) * 0.3;
            const iy = H * 0.36;
            const img = sc.iconImg;
            const ready = img && (img.complete !== false) && (img.naturalWidth > 0 || img.width > 0);
            ctx.globalAlpha = ia;
            if (ready && isOriginClean(img)) {
                try {
                    const s = isz * (0.55 + 0.45 * ia);
                    ctx.drawImage(img, cx - s / 2, iy - s / 2, s, s);
                } catch (e) { /* dessin impossible → étoile */ }
            } else {
                /* Repli : étoile dorée vectorielle. */
                try {
                    const s = isz * 0.42 * (0.55 + 0.45 * ia);
                    ctx.fillStyle = T.gold;
                    ctx.beginPath();
                    for (let p = 0; p < 5; p++) {
                        const ang = -Math.PI / 2 + p * Math.PI * 2 / 5;
                        const x = cx + Math.cos(ang) * s;
                        const y = iy + Math.sin(ang) * s;
                        if (p === 0) ctx.moveTo(x, y);
                        else ctx.lineTo(x, y);
                        const ang2 = ang + Math.PI / 5;
                        ctx.lineTo(cx + Math.cos(ang2) * s * 0.45,
                            iy + Math.sin(ang2) * s * 0.45);
                    }
                    ctx.closePath();
                    ctx.fill();
                } catch (e) { /* sans étoile */ }
            }
            ctx.globalAlpha = 1;
            let y = iy + isz * 0.75;
            if (sc.titre) {
                y = drawTitle(ctx, sc.titre, cx, y, W * 0.84, 84, '700', 'Playfair Display', T.ink) + 30;
            }
            if (sc.sousTitre) {
                const subA = Math.min(1, Math.max(0, (local - 0.55) / 0.5));
                ctx.globalAlpha = subA;
                setFont(ctx, '500', M.FilmBuild.fitSize(ctx, sc.sousTitre, 'Inter', '500', W * 0.8, 44), 'Inter');
                ctx.fillStyle = 'rgba(255,255,255,0.78)';
                ctx.textBaseline = 'top';
                ctx.fillText(sc.sousTitre, cx, y);
                ctx.globalAlpha = 1;
            }
            return;
        }

        /* hero (défaut) */
        let y = H * 0.36;
        if (sc.kicker) {
            const ka = Math.min(1, Math.max(0, (local - 0.1) / 0.5));
            ctx.globalAlpha = ka;
            setFont(ctx, '600', 30, 'Inter');
            ctx.fillStyle = T.gold;
            ctx.textBaseline = 'alphabetic';
            const k = String(sc.kicker).toUpperCase();
            ctx.fillText(k, cx, y);
            ctx.globalAlpha = 1;
            y += 70;
        }
        const title = sc.titre || sc.sousTitre || '';
        const words = M.FilmBuild.wordsOf(title);
        const size = M.FilmBuild.fitSize(ctx, title, 'Playfair Display', '700', W * 0.86, 96);
        drawWordsInline(ctx, words, cx, y + size * 0.6, size, '700',
            'Playfair Display', T.ink, local, 0.25, 0.06);
        if (sc.sousTitre && sc.sousTitre !== sc.titre) {
            const sa = Math.min(1, Math.max(0, (local - 0.55) / 0.55));
            if (sa > 0) {
                ctx.globalAlpha = sa;
                setFont(ctx, '500', M.FilmBuild.fitSize(ctx, sc.sousTitre, 'Inter', '500', W * 0.8, 44), 'Inter');
                ctx.fillStyle = 'rgba(255,255,255,0.78)';
                ctx.textBaseline = 'top';
                ctx.fillText(sc.sousTitre, cx, y + size * 1.6);
                ctx.globalAlpha = 1;
            }
        }
    }

    /* ── Sous-titres + HUD ──────────────────────────────────────────────── */
    function drawSubs(ctx, sc, local, W, H) {
        const text = String((sc && (sc.audioText || sc.dialogue)) || '').trim();
        if (!text) return;
        const words = M.FilmBuild.wordsOf(text);
        if (!words.length) return;
        const reveal = Math.max(0.5, (sc.dur || 6) * 0.6);
        const size = Math.round(W * 0.045);
        setFont(ctx, '600', size, 'Inter');
        ctx.textBaseline = 'middle';
        const space = measure(ctx, ' ');
        const widths = words.map(w => measure(ctx, w));
        /* Découpe en lignes (largeur max 86 %). */
        const maxW = W * 0.86;
        const lines = [];
        let line = [];
        let lineW = 0;
        words.forEach((w, i) => {
            const ww = widths[i] + (line.length ? space : 0);
            if (lineW + ww > maxW && line.length) {
                lines.push({ words: line, widths: widths.slice(i - line.length, i) });
                line = [w];
                lineW = widths[i];
            } else {
                lineW += ww;
                line.push(w);
            }
        });
        if (line.length) {
            lines.push({ words: line, widths: widths.slice(words.length - line.length) });
        }
        const lh = size * 1.3;
        const baseY = H * 0.87 - (lines.length - 1) * lh;
        let idxGlobal = 0;
        /* Ombre portée : sous-titre lisible SUR l'image (le dégradé bas de
           drawBg n'écrase pas l'image, l'ombre termine le travail). */
        try {
            ctx.shadowColor = 'rgba(0,0,0,0.9)';
            ctx.shadowBlur = Math.round(size * 0.35);
            ctx.shadowOffsetY = Math.round(size * 0.08);
        } catch (e) { /* sans ombre */ }
        lines.forEach((ln, li) => {
            const total = ln.widths.reduce((a, b) => a + b, 0) + space * Math.max(0, ln.words.length - 1);
            let x = (W - total) / 2;
            const y = baseY + li * lh;
            ln.words.forEach((w, wi) => {
                const a = wordAlpha(idxGlobal, local, 0.45, reveal / Math.max(1, words.length));
                idxGlobal++;
                if (a > 0.02) {
                    ctx.globalAlpha = Math.max(0.3, a);
                    ctx.fillStyle = '#FFFFFF';
                    ctx.textAlign = 'left';
                    ctx.fillText(w, x, y);
                    ctx.globalAlpha = 1;
                }
                x += ln.widths[wi] + space;
            });
        });
        try {
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
        } catch (e) { /* sans ombre */ }
        ctx.textAlign = 'center';
    }

    function drawHud(ctx, index, count, progress, W, H) {
        const T = theme();
        const p = Math.min(1, Math.max(0, Number(progress) || 0));
        try {
            ctx.fillStyle = T.border;
            ctx.fillRect(0, H - Math.max(4, H * 0.005), W, Math.max(4, H * 0.005));
            const grad = (typeof ctx.createLinearGradient === 'function')
                ? ctx.createLinearGradient(0, 0, W, 0) : null;
            if (grad) {
                grad.addColorStop(0, T.goldLight);
                grad.addColorStop(0.52, T.gold);
                grad.addColorStop(1, T.goldDeep);
                ctx.fillStyle = grad;
            } else {
                ctx.fillStyle = T.gold;
            }
            ctx.fillRect(0, H - Math.max(4, H * 0.005), W * p, Math.max(4, H * 0.005));
        } catch (e) { /* sans barre */ }
        try {
            setFont(ctx, '600', Math.round(W * 0.028), 'Inter');
            ctx.fillStyle = 'rgba(255,255,255,0.55)';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            ctx.fillText((index + 1) + ' / ' + count, W - W * 0.05, H * 0.03);
            ctx.textAlign = 'center';
        } catch (e) { /* sans numéro */ }
    }

    /* ── Frame complète ─────────────────────────────────────────────────── */
    function draw(ctx, film, t, res) {
        if (!ctx) return;
        const W = (res && Number(res.w) > 0) ? Number(res.w) : DESIGN_W;
        const H = (res && Number(res.h) > 0) ? Number(res.h) : DESIGN_H;
        /* v3.34 : clearRect TOUJOURS d'abord — un film/scène manquant laisse
           un canvas peint (fond), jamais transparent (fichier d'export vide). */
        try { ctx.clearRect(0, 0, W, H); } catch (e) { /* sans clear */ }
        if (!film || !Array.isArray(film.scenes) || !film.scenes.length) return;
        const k = W / DESIGN_W;
        const segs = M.FilmBuild.segmentsOf(film);
        const idx = M.FilmBuild.sceneAt(film, t);
        const sc = film.scenes[idx];
        const seg = segs[idx];
        if (!sc || !seg) return;
        const local = Math.max(0, (Number(t) || 0) - seg.start);
        const dur = seg.duration;
        const tr = transitionState(idx, local, dur);

        ctx.save();
        drawBg(ctx, sc, idx, W, H);

        ctx.save();
        ctx.globalAlpha = tr.alpha;
        if (tr.clip < 1) {
            try {
                ctx.beginPath();
                ctx.rect(0, 0, W, H * tr.clip);
                ctx.clip();
            } catch (e) { /* sans clip */ }
        }
        ctx.translate(W / 2 + tr.dx * W, H / 2);
        ctx.scale(tr.scale, tr.scale);
        ctx.translate(-W / 2, -H / 2);
        /* Espace de conception 1080×1920 → résolution réelle. */
        ctx.scale(k, k);
        drawContent(ctx, sc, idx, local, DESIGN_W, DESIGN_H);
        drawSubs(ctx, sc, local, DESIGN_W, DESIGN_H);
        ctx.restore();

        ctx.save();
        ctx.scale(k, k);
        drawHud(ctx, idx, film.scenes.length,
            local / Math.max(0.001, dur), DESIGN_W, DESIGN_H);
        ctx.restore();

        ctx.restore();
    }

    M.FilmCanvas = {
        draw, transitionState, wordAlpha, drawBg, drawContent, drawSubs, drawHud,
        isOriginClean
    };
})();
