/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — composants SVG réutilisables
   ───────────────────────────────────────────────────────────────────────────
   Registre de clés connues (contrat du Directeur IA) → dessin centré en
   (0,0). Chaque composant déclare sa taille naturelle ; un clé inconnue
   tombe sur un repli honnête (rect arrondi + libellé), jamais sur un trou.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});
    const el = () => M.SVGEngine.el;

    const R = (x, y, w, h, r, fill, extra) => el()('rect', Object.assign({
        x: x, y: y, width: w, height: h, rx: r == null ? 8 : r, fill: fill
    }, extra || {}));
    const C = (cx, cy, r, fill, extra) => el()('circle', Object.assign({
        cx: cx, cy: cy, r: r, fill: fill
    }, extra || {}));
    const G = (attrs, children) => el()('g', attrs, children);

    const registry = {
        /* ── Formes ─────────────────────────────────────────────────────── */
        'rect-soft': {
            size: { w: 320, h: 220 },
            draw: p => G({}, [R(-160, -110, 320, 220, 28, p.fill || '#2563eb')])
        },
        'circle': {
            size: { w: 240, h: 240 },
            draw: p => G({}, [C(0, 0, 120, p.fill || '#0d9488')])
        },
        'star': {
            size: { w: 220, h: 220 },
            draw: p => {
                const pts = [];
                for (let i = 0; i < 10; i++) {
                    const ang = -Math.PI / 2 + i * Math.PI / 5;
                    const r = i % 2 === 0 ? 105 : 46;
                    pts.push((Math.cos(ang) * r).toFixed(1) + ',' + (Math.sin(ang) * r).toFixed(1));
                }
                return G({}, [el()('polygon', { points: pts.join(' '), fill: p.fill || '#f59e0b' })]);
            }
        },
        'arrow': {
            size: { w: 260, h: 140 },
            draw: p => G({}, [
                R(-110, -22, 150, 44, 10, p.fill || '#0d9488'),
                el()('polygon', { points: '40,-52 120,0 40,52', fill: p.fill || '#0d9488' })
            ])
        },
        /* ── Objets ─────────────────────────────────────────────────────── */
        'phone': {
            size: { w: 120, h: 240 },
            draw: p => G({}, [
                R(-55, -120, 110, 240, 16, '#0f172a'),
                R(-46, -108, 92, 200, 6, p.fill || '#38bdf8'),
                C(0, 96, 9, '#334155')
            ])
        },
        'laptop': {
            size: { w: 320, h: 220 },
            draw: p => G({}, [
                R(-130, -150, 260, 150, 10, '#334155'),
                R(-120, -140, 240, 130, 6, p.fill || '#0ea5e9'),
                R(-160, 0, 320, 22, 8, '#475569')
            ])
        },
        'cup': {
            size: { w: 140, h: 160 },
            draw: p => G({}, [
                el()('path', { d: 'M -50,-60 L -40,60 Q 0,74 40,60 L 50,-60 Z', fill: p.fill || '#f8fafc' }),
                el()('path', { d: 'M 50,-30 Q 86,-20 76,14 Q 68,40 46,34', fill: 'none', stroke: p.fill || '#f8fafc', 'stroke-width': 12 }),
                R(-50, -74, 100, 22, 8, '#cbd5e1')
            ])
        },
        'book': {
            size: { w: 220, h: 160 },
            draw: p => G({}, [
                R(-100, -70, 200, 140, 8, p.fill || '#dc2626'),
                R(-100, -70, 24, 140, 6, '#991b1b'),
                R(-60, -40, 130, 12, 4, '#fecaca')
            ])
        },
        'bulb': {
            size: { w: 160, h: 220 },
            draw: p => G({}, [
                C(0, -30, 62, p.fill || '#fde047'),
                R(-26, 30, 52, 40, 8, '#94a3b8'),
                R(-20, 74, 40, 16, 6, '#64748b'),
                el()('path', { d: 'M -26,-30 Q 0,-64 26,-30', fill: 'none', stroke: '#f59e0b', 'stroke-width': 8 })
            ])
        },
        'clock': {
            size: { w: 200, h: 200 },
            draw: p => G({}, [
                C(0, 0, 92, p.fill || '#f8fafc', { stroke: '#334155', 'stroke-width': 10 }),
                el()('path', { d: 'M 0,0 L 0,-54 M 0,0 L 38,14', stroke: '#0f172a', 'stroke-width': 9, 'stroke-linecap': 'round' }),
                C(0, 0, 8, '#0f172a')
            ])
        },
        'chair': {
            size: { w: 180, h: 300 },
            draw: p => G({}, [
                R(-70, -160, 140, 30, 8, p.fill || '#8b5a2b'),
                R(-70, -140, 26, 140, 8, p.fill || '#8b5a2b'),
                R(-70, -10, 140, 24, 8, p.fill || '#8b5a2b'),
                R(44, -140, 26, 140, 8, p.fill || '#8b5a2b'),
                R(-70, 14, 22, 110, 8, '#6b4423'),
                R(48, 14, 22, 110, 8, '#6b4423')
            ])
        },
        'table': {
            size: { w: 420, h: 240 },
            draw: p => G({}, [
                R(-200, -60, 400, 34, 10, p.fill || '#a16207'),
                R(-170, -26, 26, 140, 6, '#7c4a03'),
                R(144, -26, 26, 140, 6, '#7c4a03')
            ])
        },
        'box': {
            size: { w: 220, h: 200 },
            draw: p => G({}, [
                R(-100, -80, 200, 160, 8, p.fill || '#d97706'),
                R(-100, -80, 200, 34, 0, '#b45309'),
                R(-16, -80, 32, 160, 0, '#f59e0b')
            ])
        },
        'bag': {
            size: { w: 200, h: 240 },
            draw: p => G({}, [
                el()('path', { d: 'M -80,-30 L -60,90 Q 0,108 60,90 L 80,-30 Z', fill: p.fill || '#7c3aed' }),
                el()('path', { d: 'M -44,-30 Q -40,-96 0,-96 Q 40,-96 44,-30', fill: 'none', stroke: '#5b21b6', 'stroke-width': 14 })
            ])
        },
        'car': {
            size: { w: 460, h: 220 },
            draw: p => G({}, [
                el()('path', { d: 'M -200,20 L -170,-40 Q -150,-70 -100,-70 L 90,-70 Q 140,-70 170,-36 L 210,10 L 210,50 L -200,50 Z', fill: p.fill || '#dc2626' }),
                R(-110, -60, 140, 44, 10, '#bae6fd'),
                C(-120, 54, 36, '#0f172a'), C(130, 54, 36, '#0f172a'),
                C(-120, 54, 15, '#94a3b8'), C(130, 54, 15, '#94a3b8')
            ])
        },
        'door': {
            size: { w: 200, h: 380 },
            draw: p => G({}, [
                R(-90, -190, 180, 380, 10, p.fill || '#92400e'),
                R(-70, -170, 140, 340, 6, '#b45309'),
                C(50, 10, 10, '#fbbf24')
            ])
        },
        'sign': {
            size: { w: 300, h: 260 },
            draw: p => G({}, [
                R(-130, -110, 260, 130, 14, p.fill || '#0d9488'),
                R(-10, 20, 20, 120, 6, '#64748b'),
                R(-60, -70, 120, 16, 6, '#ecfdf5'),
                R(-60, -40, 160, 12, 6, '#a7f3d0')
            ])
        },
        'plant': {
            size: { w: 200, h: 280 },
            draw: p => G({}, [
                el()('path', { d: 'M -60,60 L -44,140 Q 0,156 44,140 L 60,60 Z', fill: '#b45309' }),
                el()('path', { d: 'M 0,60 Q -70,10 -54,-70 Q -6,-40 0,60', fill: '#22c55e' }),
                el()('path', { d: 'M 0,60 Q 70,0 56,-80 Q 10,-44 0,60', fill: '#16a34a' }),
                el()('path', { d: 'M 0,60 Q 6,-30 0,-96 Q -8,-30 0,60', fill: '#4ade80' })
            ])
        },
        'money': {
            size: { w: 240, h: 140 },
            draw: p => G({}, [
                R(-110, -55, 220, 110, 12, p.fill || '#16a34a'),
                C(0, 0, 36, '#dcfce7'),
                el()('text', {
                    x: 0, y: 14, 'text-anchor': 'middle',
                    'font-size': 44, 'font-weight': 700, fill: '#16a34a'
                }, document.createTextNode('$'))
            ])
        },
        'ball': {
            size: { w: 180, h: 180 },
            draw: p => G({}, [
                C(0, 0, 84, p.fill || '#f8fafc', { stroke: '#0f172a', 'stroke-width': 6 }),
                el()('path', { d: 'M -84,0 L 84,0 M 0,-84 L 0,84', stroke: '#0f172a', 'stroke-width': 5 }),
                C(0, 0, 26, '#0f172a')
            ])
        },
        /* ── Bâtiments (éléments de décor avancés) ──────────────────────── */
        'building-shop': {
            size: { w: 460, h: 620 },
            draw: p => G({}, [
                R(-210, -310, 420, 620, 10, p.fill || '#e2e8f0'),
                R(-210, -310, 420, 90, 10, '#0d9488'),
                R(-160, -280, 130, 34, 6, '#ecfdf5'),
                R(-150, -140, 130, 160, 8, '#bae6fd', { stroke: '#94a3b8', 'stroke-width': 6 }),
                R(40, -140, 130, 160, 8, '#bae6fd', { stroke: '#94a3b8', 'stroke-width': 6 }),
                R(-60, 60, 120, 250, 8, '#334155'),
                C(36, 190, 8, '#fbbf24')
            ])
        },
        'building-tall': {
            size: { w: 400, h: 900 },
            draw: p => {
                const kids = [R(-160, -450, 320, 900, 8, p.fill || '#475569')];
                for (let row = 0; row < 7; row++) {
                    for (let col = 0; col < 3; col++) {
                        kids.push(R(-130 + col * 96, -410 + row * 116, 64, 74, 4,
                            (row + col) % 3 === 0 ? '#fde047' : '#1e293b'));
                    }
                }
                return G({}, kids);
            }
        },
        /* ── Repli honnête pour clé inconnue ────────────────────────────── */
        'generic': {
            size: { w: 300, h: 200 },
            draw: p => G({}, [
                R(-140, -90, 280, 180, 18, p.fill || '#64748b'),
                el()('text', {
                    x: 0, y: 12, 'text-anchor': 'middle',
                    'font-size': 34, fill: '#f1f5f9', 'font-family': 'Inter, sans-serif'
                }, document.createTextNode(p.label || '…'))
            ])
        }
    };

    function has(key) { return !!registry[String(key)]; }

    function sizeOf(key) {
        const c = registry[String(key)];
        return c ? { w: c.size.w, h: c.size.h } : { w: 300, h: 200 };
    }

    /* Couche → élément dessiné (centré en 0,0). */
    function render(layer) {
        const key = String(layer.svgKey || 'generic');
        const comp = registry[key] || registry.generic;
        const params = Object.assign({}, layer.style || {}, {
            label: layer.name || key
        });
        const node = comp.draw(params);
        node.setAttribute('data-comp', registry[key] ? key : 'generic');
        node.__size = { w: comp.size.w, h: comp.size.h };
        return node;
    }

    /* Dessin direct par clé (décors, tests, aperçus). */
    function draw(key, params) {
        const k = String(key);
        const comp = registry[k] || registry.generic;
        const node = comp.draw(params || {});
        node.setAttribute('data-comp', registry[k] ? k : 'generic');
        return node;
    }

    function fallback(label) {
        return draw('generic', { label: label, fill: '#64748b' });
    }

    function keys() { return Object.keys(registry); }

    M.Components = { registry, has, sizeOf, render, draw, fallback, keys };
})();
