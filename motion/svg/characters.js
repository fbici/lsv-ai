/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Character System
   ───────────────────────────────────────────────────────────────────────────
   Un personnage garde la MÊME identité visuelle d'une scène à l'autre :
   palette, tenue et proportions viennent du modèle (jamais du hasard).
   - expressions : joy, sadness, anger, surprise, fear, reflection,
     determination (visage reconstruit à chaque rendu) ;
   - poses/gestes : idle, walk, run, jump, rotate, point, talk, react
     (inconnu → idle) ;
   - dessin « pieds à l'origine » : y ∈ [−H, 0], centré en x = 0.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});
    const el = () => M.SVGEngine.el;

    const H = 520;           /* hauteur naturelle du personnage */
    const HEAD_R = 74;
    /* Géométrie (pieds à y = 0, tête en haut) :
       hanche −150 · épaules −320 · torse −344→−134 · tête −430 · sol 0 */
    const HIP_Y = -150;
    const SHOULDER_Y = -320;
    const TORSO_TOP = -344;
    const TORSO_H = 210;
    const HEAD_CY = -430;

    /* ── Visage ──────────────────────────────────────────────────────────── */
    /* Chaque expression redéfinit yeux, sourcils et bouche. Chemins tracés
       dans le repère de la tête (centre à l'origine du groupe tête). */
    function faceParts(expression, skin) {
        const e = String(expression || 'determination');
        const eyeWhite = '#ffffff';
        const pupil = '#0f172a';
        let eyes, brows, mouth;

        const openEye = (dx, r) => [
            el()('circle', { cx: dx, cy: -6, r: r, fill: eyeWhite }),
            el()('circle', { cx: dx, cy: -5, r: r * 0.45, fill: pupil })
        ];
        const happyEye = dx => [
            el()('path', {
                d: 'M ' + (dx - 14) + ',0 Q ' + dx + ',-16 ' + (dx + 14) + ',0',
                fill: 'none', stroke: pupil, 'stroke-width': 7, 'stroke-linecap': 'round'
            })
        ];
        const brow = (dx, dy, rot) => el()('rect', {
            x: dx - 15, y: dy, width: 30, height: 8, rx: 4, fill: '#1a1a1a',
            transform: 'rotate(' + rot + ',' + dx + ',' + (dy + 4) + ')'
        });

        switch (e) {
            case 'joy':
                eyes = openEye(-26, 13).concat(openEye(26, 13));
                brows = [brow(-26, -34, -6), brow(26, -34, 6)];
                mouth = el()('path', {
                    d: 'M -22,26 Q 0,48 22,26 Q 0,34 -22,26 Z', fill: '#7f1d1d'
                });
                break;
            case 'sadness':
                eyes = openEye(-26, 12).concat(openEye(26, 12));
                brows = [brow(-26, -30, 14), brow(26, -30, -14)];
                mouth = el()('path', {
                    d: 'M -18,40 Q 0,24 18,40', fill: 'none',
                    stroke: '#7f1d1d', 'stroke-width': 7, 'stroke-linecap': 'round'
                });
                break;
            case 'anger':
                eyes = openEye(-26, 11).concat(openEye(26, 11));
                brows = [brow(-26, -28, 22), brow(26, -28, -22)];
                mouth = el()('path', {
                    d: 'M -20,38 L 20,34', fill: 'none',
                    stroke: '#7f1d1d', 'stroke-width': 8, 'stroke-linecap': 'round'
                });
                break;
            case 'surprise':
                eyes = openEye(-26, 16).concat(openEye(26, 16));
                brows = [brow(-26, -42, -4), brow(26, -42, 4)];
                mouth = el()('ellipse', { cx: 0, cy: 34, rx: 13, ry: 17, fill: '#7f1d1d' });
                break;
            case 'fear':
                eyes = openEye(-26, 14).concat(openEye(26, 14));
                brows = [brow(-26, -40, 10), brow(26, -40, -10)];
                mouth = el()('path', {
                    d: 'M -20,36 Q -10,28 0,36 Q 10,44 20,36', fill: 'none',
                    stroke: '#7f1d1d', 'stroke-width': 7, 'stroke-linecap': 'round'
                });
                break;
            case 'reflection':
                eyes = [
                    el()('circle', { cx: -26, cy: -6, r: 12, fill: eyeWhite }),
                    el()('circle', { cx: -20, cy: -5, r: 5, fill: pupil }),
                    el()('circle', { cx: 26, cy: -6, r: 12, fill: eyeWhite }),
                    el()('circle', { cx: 32, cy: -5, r: 5, fill: pupil })
                ];
                brows = [brow(-26, -32, -12), brow(26, -34, 4)];
                mouth = el()('path', {
                    d: 'M -16,34 L 16,34', fill: 'none',
                    stroke: '#7f1d1d', 'stroke-width': 7, 'stroke-linecap': 'round'
                });
                break;
            case 'determination':
            default:
                eyes = openEye(-26, 12).concat(openEye(26, 12));
                brows = [brow(-26, -30, 10), brow(26, -30, -10)];
                mouth = el()('path', {
                    d: 'M -18,34 Q 0,44 20,32', fill: 'none',
                    stroke: '#7f1d1d', 'stroke-width': 7, 'stroke-linecap': 'round'
                });
        }
        return { eyes, brows, mouth };
    }

    /* ── Membres selon la pose ───────────────────────────────────────────── */
    function limbPose(pose) {
        switch (String(pose || 'idle')) {
            case 'walk': return { armL: -18, armR: 20, legL: 16, legR: -14, lift: 0 };
            case 'run': return { armL: -46, armR: 52, legL: 34, legR: -30, lift: 6 };
            case 'jump': return { armL: -140, armR: 140, legL: 24, legR: -24, lift: 18 };
            case 'point': return { armL: -8, armR: -96, legL: 0, legR: 0, lift: 0 };
            case 'talk': return { armL: -12, armR: -58, legL: 0, legR: 0, lift: 0 };
            case 'react': return { armL: -150, armR: 150, legL: 8, legR: -8, lift: 6 };
            case 'rotate': return { armL: -30, armR: 30, legL: 6, legR: -6, lift: 0 };
            case 'idle':
            default: return { armL: -6, armR: 6, legL: 0, legR: 0, lift: 0 };
        }
    }

    /* ── Personnage complet ──────────────────────────────────────────────── */
    /* layer (optionnel) : expression / pose / scale de la couche. */
    function render(character, layer) {
        const ch = character || {};
        const pal = ch.palette || {};
        const outfit = ch.outfit || {};
        const oc = outfit.colors || {};
        const skin = pal.skin || '#e8b88a';
        const hair = pal.hair || '#1a1a1a';
        const shirt = oc.shirt || pal.primary || '#0d9488';
        const pants = oc.pants || pal.secondary || '#0f172a';

        const exprRaw = (layer && layer.expression) || ch.defaultExpression || 'determination';
        const poseRaw = (layer && layer.pose) || ch.defaultPose || 'idle';
        const exprs = ['joy', 'sadness', 'anger', 'surprise', 'fear', 'reflection', 'determination'];
        const poses = ['idle', 'walk', 'run', 'jump', 'rotate', 'point', 'talk', 'react'];
        const expr = exprs.indexOf(exprRaw) >= 0 ? exprRaw : 'determination';
        const pose = poses.indexOf(poseRaw) >= 0 ? poseRaw : 'idle';
        const P = limbPose(pose);

        const g = el()('g', { 'data-character': ch.id || 'anon', 'data-pose': pose, 'data-expression': expr });

        /* Jambes (pivot à la hanche, pied à y = 0) */
        const leg = (side, rot) => el()('g', {
            transform: 'rotate(' + rot + ',' + (side * 28) + ',' + HIP_Y + ')'
        }, [
            el()('rect', { x: side * 28 - 21, y: HIP_Y, width: 42, height: 135, rx: 18, fill: pants }),
            el()('rect', {
                x: side * 28 - 25, y: -30, width: 52, height: 30, rx: 12, fill: '#1e293b'
            })
        ]);

        /* Bras (pivot à l'épaule) */
        const arm = (side, rot) => el()('g', {
            transform: 'rotate(' + rot + ',' + (side * 70) + ',' + SHOULDER_Y + ')'
        }, [
            el()('rect', {
                x: side * 70 - 16, y: -330, width: 32, height: 140, rx: 15,
                fill: shirt
            }),
            el()('circle', { cx: side * 70, cy: -182, r: 16, fill: skin })
        ]);

        /* Tête */
        const face = faceParts(expr, skin);
        const hairStyle = hairStyleFor(ch.id || ch.name || 'x');
        const head = el()('g', { transform: 'translate(0,' + HEAD_CY + ')' }, [
            /* cou */
            el()('rect', { x: -17, y: 50, width: 34, height: 44, fill: skin }),
            /* crâne */
            el()('circle', { cx: 0, cy: 0, r: HEAD_R, fill: skin }),
            /* cheveux (style stable dérivé de l'id) */
            hairNode(hairStyle, hair),
            /* oreilles */
            el()('circle', { cx: -HEAD_R, cy: 6, r: 13, fill: skin }),
            el()('circle', { cx: HEAD_R, cy: 6, r: 13, fill: skin }),
            /* visage */
            el()('g', { 'data-face': expr }, face.eyes.concat(face.brows, [face.mouth]))
        ]);

        /* Corps */
        const body = el()('g', {}, [
            /* jambes */
            leg(-1, P.legL), leg(1, P.legR),
            /* torse */
            el()('rect', {
                x: -64, y: TORSO_TOP, width: 128, height: TORSO_H, rx: 30,
                fill: shirt
            }),
            /* détail tenue */
            el()('rect', { x: -14, y: -320, width: 28, height: 110, rx: 8, fill: 'rgba(255,255,255,0.18)' }),
            /* bras */
            arm(-1, P.armL), arm(1, P.armR)
        ]);

        g.appendChild(body);
        g.appendChild(head);
        if (P.lift) g.setAttribute('transform', 'translate(0,' + (-P.lift) + ')');
        return g;
    }

    /* Coiffure stable : index dérivé du nom/id (mêmes cheveux partout). */
    function hairStyleFor(key) {
        let h = 0;
        const s = String(key);
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        return h % 4;
    }

    function hairNode(style, color) {
        const R = HEAD_R;
        switch (style) {
            case 1: /* afro */
                return el()('circle', { cx: 0, cy: -14, r: R + 14, fill: color });
            case 2: /* coupe courte + ligne */
                return el()('path', {
                    d: 'M ' + (-R) + ',-4 A ' + R + ',' + R + ' 0 0 1 ' + R + ',-4 L ' + R + ',-16 A ' + R + ',' + R + ' 0 0 0 ' + (-R) + ',-16 Z',
                    fill: color
                });
            case 3: /* tresses / dreadlocks */
                return el()('g', { fill: color }, [
                    el()('path', {
                        d: 'M ' + (-R) + ',-6 A ' + R + ',' + R + ' 0 0 1 ' + R + ',-6 L ' + (R - 6) + ',-20 A ' + R + ',' + R + ' 0 0 0 ' + (-R + 6) + ',-20 Z'
                    }),
                    el()('rect', { x: -R - 6, y: -10, width: 16, height: 74, rx: 8 }),
                    el()('rect', { x: R - 10, y: -10, width: 16, height: 74, rx: 8 })
                ]);
            case 0:
            default: /* frange lisse */
                return el()('path', {
                    d: 'M ' + (-R) + ',-2 A ' + R + ',' + R + ' 0 0 1 ' + R + ',-2 L ' + (R - 4) + ',-22 Q 0,-46 ' + (-R + 4) + ',-22 Z',
                    fill: color
                });
        }
    }

    /* Hauteur naturelle (pour ancrages et tailles de couches). */
    function naturalHeight() { return H; }

    M.Characters = { render, faceParts, limbPose, hairStyleFor, naturalHeight, H };
})();
