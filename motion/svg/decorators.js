/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — décors (arrière-plans vectoriels plein cadre)
   ───────────────────────────────────────────────────────────────────────────
   8 décors du contrat : city-day, city-night, home, office, nature, studio,
   market, abstract. Chaque décor renvoie un <g> couvrant le canvas (W×H),
   sans aléatoire (rendu stable et testable), avec des ids de dégradés
   préfixés par l'uid fourni (jamais de collision entre scènes).
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});
    const el = () => M.SVGEngine.el;

    const R = (x, y, w, h, fill, rx, extra) => el()('rect', Object.assign({
        x: x, y: y, width: w, height: h, rx: rx || 0, fill: fill
    }, extra || {}));
    const C = (cx, cy, r, fill, extra) => el()('circle', Object.assign({
        cx: cx, cy: cy, r: r, fill: fill
    }, extra || {}));
    const G = (attrs, kids) => el()('g', attrs, kids);
    const T = (x, y, size, fill, text, anchor) => el()('text', {
        x: x, y: y, 'font-size': size, fill: fill,
        'text-anchor': anchor || 'middle', 'font-family': 'Inter, sans-serif',
        'font-weight': 700
    }, document.createTextNode(text));

    /* Fenêtres d'immeuble : motif fixe (pas d'aléatoire). */
    function windows(x, y, w, h, cols, rows, on, off) {
        const kids = [];
        const cw = w / cols, chh = h / rows;
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                kids.push(R(x + c * cw + cw * 0.18, y + r * chh + chh * 0.18,
                    cw * 0.64, chh * 0.56, (r + c) % 3 === 0 ? on : off, 3));
            }
        }
        return kids;
    }

    function sky(uid, id, top, bottom) {
        const gid = uid + '-' + id;
        return {
            gid: gid,
            node: el()('defs', {}, [
                el()('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, [
                    el()('stop', { offset: '0%', 'stop-color': top }),
                    el()('stop', { offset: '100%', 'stop-color': bottom })
                ])
            ])
        };
    }

    const decor = {
        'city-day': (W, H, uid) => {
            const s = sky(uid, 'sky', '#38bdf8', '#e0f2fe');
            const kids = [s.node, R(0, 0, W, H, 'url(#' + s.gid + ')', 0, { 'data-fill': 'sky' })];
            /* soleil + nuages */
            kids.push(C(W * 0.82, H * 0.12, W * 0.055, '#fde047'));
            kids.push(G({}, [
                C(W * 0.2, H * 0.14, W * 0.04, '#ffffff'),
                C(W * 0.26, H * 0.14, W * 0.05, '#ffffff'),
                C(W * 0.32, H * 0.14, W * 0.035, '#ffffff')
            ]));
            /* skyline */
            const base = H * 0.72;
            const specs = [
                [0.02, 0.30, '#94a3b8'], [0.16, 0.44, '#64748b'], [0.32, 0.36, '#cbd5e1'],
                [0.46, 0.52, '#64748b'], [0.62, 0.40, '#94a3b8'], [0.76, 0.48, '#475569'],
                [0.90, 0.34, '#94a3b8']
            ];
            specs.forEach(sp => {
                const bw = W * 0.13, bh = H * sp[1];
                const bx = W * sp[0], by = base - bh;
                kids.push(R(bx, by, bw, bh, sp[2], 6));
                kids.push(G({}, windows(bx, by, bw, bh, 3, Math.max(2, Math.round(bh / (H * 0.07))), '#e0f2fe', '#334155')));
            });
            /* rue */
            kids.push(R(0, base, W, H - base, '#334155', 0, { 'data-fill': 'road' }));
            kids.push(R(0, base, W, H * 0.012, '#f8fafc', 0));
            for (let i = 0; i < 7; i++) {
                kids.push(R(W * (0.05 + i * 0.14), H * 0.86, W * 0.07, H * 0.012, '#fde047', 4));
            }
            return G({ 'data-decor': 'city-day' }, kids);
        },

        'city-night': (W, H, uid) => {
            const s = sky(uid, 'sky', '#020617', '#1e293b');
            const kids = [s.node, R(0, 0, W, H, 'url(#' + s.gid + ')', 0, { 'data-fill': 'sky' })];
            /* étoiles (positions fixes) */
            const stars = [[0.1, 0.08], [0.2, 0.15], [0.33, 0.06], [0.45, 0.12], [0.58, 0.07],
                [0.68, 0.16], [0.78, 0.09], [0.88, 0.14], [0.15, 0.22], [0.5, 0.2], [0.72, 0.24], [0.93, 0.2]];
            stars.forEach(st => kids.push(C(W * st[0], H * st[1], 4, '#f8fafc')));
            /* lune */
            kids.push(C(W * 0.84, H * 0.1, W * 0.05, '#fde68a'));
            kids.push(C(W * 0.86, H * 0.09, W * 0.045, '#020617'));
            /* immeubles + fenêtres allumées */
            const base = H * 0.74;
            const specs = [
                [0.0, 0.34, '#0f172a'], [0.14, 0.5, '#111c33'], [0.3, 0.4, '#0f172a'],
                [0.44, 0.56, '#111c33'], [0.6, 0.42, '#0f172a'], [0.74, 0.5, '#111c33'],
                [0.88, 0.36, '#0f172a']
            ];
            specs.forEach(sp => {
                const bw = W * 0.13, bh = H * sp[1];
                const bx = W * sp[0], by = base - bh;
                kids.push(R(bx, by, bw, bh, sp[2], 6));
                kids.push(G({}, windows(bx, by, bw, bh, 3, Math.max(2, Math.round(bh / (H * 0.07))), '#fde047', '#1e293b')));
            });
            kids.push(R(0, base, W, H - base, '#020617', 0, { 'data-fill': 'road' }));
            for (let i = 0; i < 7; i++) {
                kids.push(R(W * (0.05 + i * 0.14), H * 0.87, W * 0.07, H * 0.012, '#fbbf24', 4));
            }
            return G({ 'data-decor': 'city-night' }, kids);
        },

        'home': (W, H) => {
            const kids = [R(0, 0, W, H, '#f5efe6', 0, { 'data-fill': 'wall' })];
            kids.push(R(0, H * 0.74, W, H * 0.26, '#d6c3a5', 0, { 'data-fill': 'floor' }));
            kids.push(R(0, H * 0.73, W, H * 0.014, '#b89b72', 0));
            /* fenêtre + vue */
            kids.push(R(W * 0.08, H * 0.14, W * 0.34, H * 0.3, '#bae6fd', 14, { stroke: '#92400e', 'stroke-width': 12 }));
            kids.push(R(W * 0.245, H * 0.14, W * 0.014, H * 0.3, '#92400e', 0));
            kids.push(R(W * 0.08, H * 0.285, W * 0.34, H * 0.014, '#92400e', 0));
            /* tableau */
            kids.push(R(W * 0.55, H * 0.16, W * 0.26, H * 0.18, '#0d9488', 10));
            kids.push(R(W * 0.58, H * 0.19, W * 0.2, H * 0.12, '#ccfbf1', 6));
            /* étagère + livres */
            kids.push(R(W * 0.55, H * 0.46, W * 0.3, H * 0.02, '#a16207', 4));
            ['#dc2626', '#2563eb', '#16a34a', '#f59e0b'].forEach((c, i) => {
                kids.push(R(W * (0.57 + i * 0.06), H * 0.38, W * 0.045, H * 0.08, c, 4));
            });
            /* tapis */
            kids.push(el()('ellipse', {
                cx: W * 0.5, cy: H * 0.88, rx: W * 0.3, ry: H * 0.07,
                fill: '#e2e8f0', stroke: '#cbd5e1', 'stroke-width': 6
            }));
            /* plante */
            kids.push(R(W * 0.9, H * 0.6, W * 0.06, H * 0.09, '#b45309', 8));
            kids.push(C(W * 0.93, H * 0.56, W * 0.05, '#22c55e'));
            kids.push(C(W * 0.9, H * 0.53, W * 0.038, '#16a34a'));
            return G({ 'data-decor': 'home' }, kids);
        },

        'office': (W, H) => {
            const kids = [R(0, 0, W, H, '#eef2f7', 0, { 'data-fill': 'wall' })];
            kids.push(R(0, H * 0.76, W, H * 0.24, '#cbd5e1', 0, { 'data-fill': 'floor' }));
            kids.push(R(0, H * 0.75, W, H * 0.012, '#94a3b8', 0));
            /* fenêtre de bureau */
            kids.push(R(W * 0.06, H * 0.12, W * 0.3, H * 0.3, '#dbeafe', 10, { stroke: '#64748b', 'stroke-width': 10 }));
            kids.push(R(W * 0.205, H * 0.12, W * 0.01, H * 0.3, '#64748b', 0));
            /* tableau blanc */
            kids.push(R(W * 0.46, H * 0.14, W * 0.34, H * 0.22, '#f8fafc', 8, { stroke: '#94a3b8', 'stroke-width': 6 }));
            kids.push(el()('path', {
                d: 'M ' + (W * 0.5) + ',' + (H * 0.3) + ' L ' + (W * 0.58) + ',' + (H * 0.2) +
                    ' L ' + (W * 0.66) + ',' + (H * 0.26) + ' L ' + (W * 0.75) + ',' + (H * 0.18),
                stroke: '#2563eb', 'stroke-width': 8, fill: 'none', 'stroke-linecap': 'round'
            }));
            /* bureau + écran */
            kids.push(R(W * 0.16, H * 0.58, W * 0.5, H * 0.026, '#a16207', 6));
            kids.push(R(W * 0.19, H * 0.606, W * 0.02, H * 0.15, '#7c4a03', 0));
            kids.push(R(W * 0.61, H * 0.606, W * 0.02, H * 0.15, '#7c4a03', 0));
            kids.push(R(W * 0.3, H * 0.44, W * 0.2, H * 0.14, '#0f172a', 8));
            kids.push(R(W * 0.315, H * 0.455, W * 0.17, H * 0.11, '#38bdf8', 4));
            kids.push(R(W * 0.38, H * 0.58, W * 0.04, H * 0.02, '#334155', 0));
            /* arrière-plan : étagère */
            kids.push(R(W * 0.84, H * 0.3, W * 0.12, H * 0.44, '#94a3b8', 8));
            for (let i = 0; i < 3; i++) {
                kids.push(R(W * 0.855, H * (0.33 + i * 0.13), W * 0.09, H * 0.1, '#e2e8f0', 4));
            }
            return G({ 'data-decor': 'office' }, kids);
        },

        'nature': (W, H, uid) => {
            const s = sky(uid, 'sky', '#7dd3fc', '#ecfeff');
            const kids = [s.node, R(0, 0, W, H, 'url(#' + s.gid + ')', 0, { 'data-fill': 'sky' })];
            kids.push(C(W * 0.8, H * 0.12, W * 0.06, '#fde047'));
            kids.push(G({}, [
                C(W * 0.18, H * 0.12, W * 0.045, '#ffffff'),
                C(W * 0.25, H * 0.12, W * 0.055, '#ffffff'),
                C(W * 0.32, H * 0.12, W * 0.04, '#ffffff')
            ]));
            /* collines */
            kids.push(el()('path', {
                d: 'M 0,' + (H * 0.72) + ' Q ' + (W * 0.25) + ',' + (H * 0.52) + ' ' + (W * 0.5) + ',' + (H * 0.7) +
                    ' Q ' + (W * 0.75) + ',' + (H * 0.86) + ' ' + W + ',' + (H * 0.66) + ' L ' + W + ',' + H + ' L 0,' + H + ' Z',
                fill: '#86efac'
            }));
            kids.push(el()('path', {
                d: 'M 0,' + (H * 0.82) + ' Q ' + (W * 0.3) + ',' + (H * 0.68) + ' ' + (W * 0.62) + ',' + (H * 0.84) +
                    ' Q ' + (W * 0.85) + ',' + (H * 0.94) + ' ' + W + ',' + (H * 0.82) + ' L ' + W + ',' + H + ' L 0,' + H + ' Z',
                fill: '#4ade80'
            }));
            /* arbres */
            const tree = (x, y, sc) => G({ transform: 'translate(' + x + ',' + y + ') scale(' + sc + ')' }, [
                R(-14, -70, 28, 90, '#92400e', 8),
                C(0, -110, 66, '#22c55e'),
                C(-46, -74, 42, '#16a34a'),
                C(46, -74, 42, '#16a34a')
            ]);
            kids.push(tree(W * 0.16, H * 0.84, W / 1080 * 1.4));
            kids.push(tree(W * 0.86, H * 0.8, W / 1080 * 1.1));
            /* fleurs */
            ['#f472b6', '#fbbf24', '#c084fc'].forEach((c, i) => {
                const x = W * (0.4 + i * 0.09), y = H * (0.92 - (i % 2) * 0.04);
                kids.push(R(x - 3, y - 34, 6, 34, '#16a34a', 3));
                kids.push(C(x, y - 42, 16, c));
                kids.push(C(x, y - 42, 6, '#fde047'));
            });
            return G({ 'data-decor': 'nature' }, kids);
        },

        'studio': (W, H, uid) => {
            const s = sky(uid, 'sky', '#f1f5f9', '#e2e8f0');
            const kids = [s.node, R(0, 0, W, H, 'url(#' + s.gid + ')', 0, { 'data-fill': 'backdrop' })];
            /* sol cyclo */
            kids.push(el()('path', {
                d: 'M 0,' + (H * 0.62) + ' Q ' + (W * 0.5) + ',' + (H * 0.52) + ' ' + W + ',' + (H * 0.62) +
                    ' L ' + W + ',' + H + ' L 0,' + H + ' Z',
                fill: '#f8fafc'
            }));
            /* projecteurs */
            const light = (x, y, flip) => G({
                transform: 'translate(' + x + ',' + y + ')' + (flip ? ' scale(-1,1)' : '')
            }, [
                R(-10, 0, 20, H * 0.3, '#334155', 6),
                el()('path', {
                    d: 'M -60,-10 L 60,-10 L 96,-96 L -96,-96 Z', fill: '#fde047', opacity: 0.85
                }),
                R(-70, -110, 140, 24, '#0f172a', 8)
            ]);
            kids.push(light(W * 0.12, H * 0.66, false));
            kids.push(light(W * 0.88, H * 0.66, true));
            /* trépied + caméra */
            kids.push(G({ transform: 'translate(' + (W * 0.5) + ',' + (H * 0.6) + ')' }, [
                R(-130, -80, 260, 130, '#0f172a', 14),
                R(-104, -56, 150, 78, '#38bdf8', 8),
                C(96, -16, 34, '#334155'),
                C(96, -16, 18, '#0ea5e9'),
                el()('path', { d: 'M 0,50 L -70,240 M 0,50 L 70,240 M 0,50 L 0,250', stroke: '#475569', 'stroke-width': 16, 'stroke-linecap': 'round' })
            ]));
            /* pastille REC */
            kids.push(C(W * 0.9, H * 0.1, 22, '#ef4444'));
            kids.push(T(W * 0.9, H * 0.1 + 14, 30, '#ffffff', '●', 'middle'));
            return G({ 'data-decor': 'studio' }, kids);
        },

        'market': (W, H) => {
            let kids = [R(0, 0, W, H, '#fef3c7', 0, { 'data-fill': 'wall' })];
            kids.push(R(0, H * 0.78, W, H * 0.22, '#d6c3a5', 0, { 'data-fill': 'floor' }));
            /* auvents rayés */
            const stall = (x, w, c1, c2) => {
                const g = [];
                const awnY = H * 0.3;
                for (let i = 0; i < 6; i++) {
                    g.push(R(x + (w / 6) * i, awnY, w / 6 + 1, H * 0.07, i % 2 ? c1 : c2, 0));
                }
                g.push(el()('path', {
                    d: 'M ' + x + ',' + (awnY + H * 0.07) + ' l ' + (w / 12) + ',' + (H * 0.035) +
                        ' l ' + (w / 12) + ',' + (-H * 0.035) + ' l ' + (w / 12) + ',' + (H * 0.035) +
                        ' l ' + (w / 12) + ',' + (-H * 0.035) + ' l ' + (w / 12) + ',' + (H * 0.035) +
                        ' l ' + (w / 12) + ',' + (-H * 0.035) + ' Z', fill: c2
                }));
                /* étal + marchandises */
                g.push(R(x, H * 0.56, w, H * 0.03, '#a16207', 6));
                g.push(R(x + w * 0.05, H * 0.59, w * 0.9, H * 0.16, '#b45309', 6));
                ['#ef4444', '#f59e0b', '#22c55e', '#a855f7'].forEach((c, i) => {
                    g.push(C(x + w * (0.15 + i * 0.23), H * 0.545, w * 0.07, c));
                });
                return g;
            };
            kids = kids.concat(stall(W * 0.04, W * 0.42, '#ef4444', '#fef9c3'));
            kids = kids.concat(stall(W * 0.52, W * 0.44, '#0d9488', '#f0fdfa'));
            /* enseigne */
            kids.push(R(W * 0.3, H * 0.1, W * 0.4, H * 0.1, '#0d9488', 14));
            kids.push(T(W * 0.5, H * 0.1 + H * 0.068, Math.round(W * 0.05), '#ecfdf5', 'MARCHÉ', 'middle'));
            return G({ 'data-decor': 'market' }, kids);
        },

        'abstract': (W, H, uid) => {
            const s = sky(uid, 'bg', '#312e81', '#0f172a');
            const kids = [s.node, R(0, 0, W, H, 'url(#' + s.gid + ')', 0, { 'data-fill': 'bg' })];
            /* cercles décoratifs fixes */
            const orbs = [
                [0.15, 0.2, 0.14, '#0d9488', 0.5], [0.85, 0.16, 0.1, '#2563eb', 0.55],
                [0.75, 0.7, 0.18, '#7c3aed', 0.4], [0.2, 0.8, 0.12, '#db2777', 0.45],
                [0.5, 0.45, 0.08, '#f59e0b', 0.5]
            ];
            orbs.forEach(o => kids.push(C(W * o[0], H * o[1], W * o[2], o[3], { opacity: o[4] })));
            /* lignes */
            kids.push(el()('path', {
                d: 'M 0,' + (H * 0.6) + ' Q ' + (W * 0.5) + ',' + (H * 0.5) + ' ' + W + ',' + (H * 0.64),
                stroke: '#38bdf8', 'stroke-width': 8, fill: 'none', opacity: 0.5
            }));
            kids.push(el()('path', {
                d: 'M 0,' + (H * 0.68) + ' Q ' + (W * 0.5) + ',' + (H * 0.58) + ' ' + W + ',' + (H * 0.72),
                stroke: '#818cf8', 'stroke-width': 6, fill: 'none', opacity: 0.4
            }));
            /* étoiles filantes */
            kids.push(el()('path', {
                d: 'M ' + (W * 0.6) + ',' + (H * 0.1) + ' l 60,26 M ' + (W * 0.66) + ',' + (H * 0.12) + ' l -40,10',
                stroke: '#e2e8f0', 'stroke-width': 5, 'stroke-linecap': 'round'
            }));
            return G({ 'data-decor': 'abstract' }, kids);
        }
    };

    function render(key, params, W, H, uid) {
        const fn = decor[String(key)] || decor['abstract'];
        const node = fn(W || 1080, H || 1920, uid || 'bg');
        if (!decor[String(key)]) node.setAttribute('data-decor-fallback', '1');
        return node;
    }

    function keys() { return Object.keys(decor); }

    M.Decorators = { render, keys, list: decor };
})();
