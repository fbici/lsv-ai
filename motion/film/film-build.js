/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — construction DOM du film (phase 3)
   ───────────────────────────────────────────────────────────────────────────
   Construit le conteneur 1080×1920 (div.layer empilés) :
     .mo-film > .mo-film-layer[data-layout] > .mo-film-bg / .mo-film-content
              / .mo-film-subs (.cw mot à mot) / .mo-film-hud
   `fitSize` mesure (canvas 2D si présent, sinon estimation) pour coller le
   texte au cadre sans débordement. Palette stricte Obsidienne & Or.
   Modèle exposé : window.LSVMotion.FilmBuild.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const W = 1080;
    const H = 1920;

    const THEME = {
        bg: '#08080D',
        panel: '#141414',
        border: '#292938',
        gold: '#D4AF37',
        goldLight: '#F4E4BC',
        goldDeep: '#B8860B',
        ink: '#FFFFFF',
        dim: 'rgba(255,255,255,0.52)'
    };

    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = String(text);
        return e;
    }

    function wordsOf(text) {
        return String(text == null ? '' : text).trim().split(/\s+/).filter(Boolean);
    }

    /* Taille de police qui fait tenir `text` dans `maxWidth`.
       ctx présent → mesure réelle (boucle de réduction) ; sinon estimation
       par ratio de caractères (jsdom / avant rendu). */
    function fitSize(ctx, text, family, weight, maxWidth, startSize) {
        const t = String(text == null ? '' : text);
        if (!t) return startSize;
        const max = Number(maxWidth) > 0 ? Number(maxWidth) : W;
        const start = Number(startSize) > 0 ? Number(startSize) : 64;
        if (ctx && typeof ctx.measureText === 'function') {
            let size = start;
            while (size > 16) {
                try {
                    ctx.font = (weight || '700') + ' ' + size + 'px ' +
                        (family || 'Inter') + ', sans-serif';
                    const w = ctx.measureText(t).width;
                    if (w <= max) break;
                } catch (e) { break; }
                size -= 4;
            }
            return size;
        }
        const est = max / Math.max(1, t.length) * 1.85;
        return Math.max(16, Math.min(start, Math.floor(est)));
    }

    /* Dégradé de fond déterministe (pas d'image → toujours le thème). */
    function gradientFor(index) {
        const i = Number(index) || 0;
        const x = 30 + (i * 17) % 40;
        const y = 18 + (i * 11) % 30;
        return 'radial-gradient(ellipse at ' + x + '% ' + y + '%,' +
            ' rgba(212,175,55,0.22), rgba(212,175,55,0.05) 42%, transparent 66%),' +
            ' linear-gradient(180deg, #0A0A10 0%, #141414 55%, #08080D 100%)';
    }

    /* ── Contenu par layout ─────────────────────────────────────────────── */
    function buildContent(host, sc, film) {
        const layout = sc.layout || 'hero';

        if (layout === 'chiffre') {
            const wrap = el('div', 'mnum-wrap');
            const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            ring.setAttribute('class', 'mring');
            ring.setAttribute('viewBox', '0 0 100 100');
            const track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            track.setAttribute('class', 'mring-track');
            track.setAttribute('cx', '50'); track.setAttribute('cy', '50');
            track.setAttribute('r', '45');
            const fill = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            fill.setAttribute('class', 'mring-fill');
            fill.setAttribute('cx', '50'); fill.setAttribute('cy', '50');
            fill.setAttribute('r', '45');
            ring.appendChild(track);
            ring.appendChild(fill);
            const num = el('div', 'mnum', sc.chiffre != null ? sc.chiffre : '—');
            wrap.appendChild(ring);
            wrap.appendChild(num);
            host.appendChild(wrap);
            if (sc.titre) host.appendChild(el('div', 'mnum-label', sc.titre));
            if (sc.sousTitre && sc.sousTitre !== sc.titre) {
                host.appendChild(el('div', 'msub', sc.sousTitre));
            }
            return;
        }

        if (layout === 'citation') {
            const quote = el('blockquote', 'mquote');
            wordsOf(sc.titre || sc.sousTitre).forEach(w => {
                quote.appendChild(el('span', 'mw', w));
            });
            host.appendChild(quote);
            if (sc.auteur) host.appendChild(el('div', 'mauteur', '— ' + sc.auteur));
            return;
        }

        if (layout === 'liste') {
            if (sc.titre) host.appendChild(el('div', 'mtitle', sc.titre));
            const ul = el('ul', 'mlist');
            (sc.items.length ? sc.items : ['—']).forEach((item, i) => {
                const li = el('li', 'mitem');
                li.appendChild(el('span', 'midx', String(i + 1)));
                li.appendChild(el('span', 'mtext', item));
                ul.appendChild(li);
            });
            host.appendChild(ul);
            if (sc.sousTitre) host.appendChild(el('div', 'msub', sc.sousTitre));
            return;
        }

        if (layout === 'versus') {
            if (sc.titre) host.appendChild(el('div', 'mtitle', sc.titre));
            const row = el('div', 'mvs');
            const left = el('div', 'mvs-side mvs-left', sc.gauche || 'Avant');
            const vs = el('div', 'mvs-vs', 'VS');
            const right = el('div', 'mvs-side mvs-right', sc.droite || 'Après');
            row.appendChild(left);
            row.appendChild(vs);
            row.appendChild(right);
            host.appendChild(row);
            if (sc.sousTitre) host.appendChild(el('div', 'msub', sc.sousTitre));
            return;
        }

        if (layout === 'icone') {
            const img = el('img', 'micon');
            img.setAttribute('alt', '');
            if (sc.iconData) img.src = sc.iconData;
            host.appendChild(img);
            if (sc.titre) host.appendChild(el('div', 'mtitle', sc.titre));
            if (sc.sousTitre) host.appendChild(el('div', 'msub', sc.sousTitre));
            return;
        }

        /* hero (défaut) */
        if (sc.kicker) host.appendChild(el('div', 'mkicker', sc.kicker));
        const h = el('h2', 'mtitle');
        wordsOf(sc.titre || sc.sousTitre).forEach(w => {
            h.appendChild(el('span', 'mw', w));
        });
        host.appendChild(h);
        const sub = sc.sousTitre && sc.sousTitre !== sc.titre ? sc.sousTitre : '';
        if (sub) host.appendChild(el('div', 'msub', sub));
        if (sc.icone && !sc.iconData) {
            /* Icône optionnelle sur hero si le champ est renseigné. */
            const img = el('img', 'micon micon-hero');
            img.setAttribute('alt', '');
            host.appendChild(img);
        }
    }

    /* ── Une scène ──────────────────────────────────────────────────────── */
    function buildScene(film, sc, index) {
        const layer = el('div', 'mo-film-layer');
        layer.setAttribute('data-layout', sc.layout || 'hero');
        layer.setAttribute('data-scene', String(index));

        const bg = el('div', 'mo-film-bg');
        if (sc.img && (sc.img.src || sc.imageUrl)) {
            const im = el('img', 'mo-film-bgimg');
            im.setAttribute('alt', '');
            im.src = sc.img.src || sc.imageUrl;
            bg.appendChild(im);
        } else {
            bg.style.background = gradientFor(index);
        }
        bg.appendChild(el('div', 'mo-film-glow'));
        layer.appendChild(bg);

        const content = el('div', 'mo-film-content');
        buildContent(content, sc, film);
        layer.appendChild(content);

        /* Sous-titres : un span .cw par mot (dialogue dit à voix haute). */
        const subs = el('div', 'mo-film-subs');
        const subWords = wordsOf(sc.audioText || sc.dialogue || '');
        subWords.forEach(w => subs.appendChild(el('span', 'cw', w)));
        layer.appendChild(subs);

        const hud = el('div', 'mo-film-hud');
        hud.appendChild(el('div', 'mbar'));
        hud.appendChild(el('div', 'mhud-num',
            (index + 1) + ' / ' + film.scenes.length));
        layer.appendChild(hud);

        return layer;
    }

    /* ── Film complet ───────────────────────────────────────────────────── */
    function buildFilm(film) {
        if (!film || !Array.isArray(film.scenes)) {
            throw new Error('Film vide : construction impossible.');
        }
        const root = el('div', 'mo-film');
        root.id = 'mo-film';
        root.setAttribute('data-film', film.titre || 'film');
        root.style.width = W + 'px';
        root.style.height = H + 'px';
        film.scenes.forEach((sc, i) => {
            root.appendChild(buildScene(film, sc, i));
        });
        return root;
    }

    /* Segments de lecture : durée cumulée par scène (défaut 6 s). */
    function segmentsOf(film) {
        const out = [];
        if (!film || !Array.isArray(film.scenes)) return out;
        let cursor = 0;
        film.scenes.forEach((s, i) => {
            let d = Number(s && s.dur);
            if (!isFinite(d) || d <= 0) d = 6;
            d = Math.max(0.5, d);
            out.push({ index: i, start: cursor, end: cursor + d, duration: d });
            cursor += d;
        });
        return out;
    }

    function durationOf(film) {
        const segs = segmentsOf(film);
        return segs.length ? segs[segs.length - 1].end : 0;
    }

    function sceneAt(film, t) {
        const segs = segmentsOf(film);
        if (!segs.length) return -1;
        const time = Math.max(0, Math.min(Number(t) || 0, durationOf(film)));
        for (let i = segs.length - 1; i >= 0; i--) {
            if (time >= segs[i].start) return i;
        }
        return 0;
    }

    M.FilmBuild = {
        W, H, THEME,
        el, wordsOf, fitSize, gradientFor,
        buildScene, buildFilm, segmentsOf, durationOf, sceneAt
    };
})();
