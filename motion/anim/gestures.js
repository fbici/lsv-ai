/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Gestes & entrées de scène (Sprint 3)
   ───────────────────────────────────────────────────────────────────────────
   Presets d'animation des couches (entrées, gestes de personnage, boucles)
   ciblant l'ancre `.mo-anim` à l'intérieur de chaque couche (le transform
   d'position de la couche reste intact). `describe()` est pur ; `apply()`
   crée le tween GSAP (paused possible pour les tests).
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const PRESETS = {
        'fade-up': { from: { y: 56, opacity: 0 }, to: { y: 0, opacity: 1, duration: 0.6, ease: 'power2.out' } },
        'fade-in': { from: { opacity: 0 }, to: { opacity: 1, duration: 0.5, ease: 'power1.out' } },
        'pop': { from: { scale: 0.45, opacity: 0 }, to: { scale: 1, opacity: 1, duration: 0.55, ease: 'back.out(1.9)' } },
        'bounce': { from: { y: -90, opacity: 0 }, to: { y: 0, opacity: 1, duration: 0.75, ease: 'bounce.out' } },
        'slide-left': { from: { x: -140, opacity: 0 }, to: { x: 0, opacity: 1, duration: 0.6, ease: 'power2.out' } },
        'slide-right': { from: { x: 140, opacity: 0 }, to: { x: 0, opacity: 1, duration: 0.6, ease: 'power2.out' } },
        'spin': { from: { rotation: -170, scale: 0.5, opacity: 0 }, to: { rotation: 0, scale: 1, opacity: 1, duration: 0.7, ease: 'power2.out' } },
        /* Gestes de personnage (boucles bornées) */
        'talk': { from: null, to: { y: -7, duration: 0.26, yoyo: true, repeat: 5, ease: 'sine.inOut' } },
        'point': { from: null, to: { rotation: -5, duration: 0.3, yoyo: true, repeat: 3, ease: 'sine.inOut' } },
        'react': { from: null, to: { scale: 1.07, duration: 0.2, yoyo: true, repeat: 3, ease: 'power1.inOut' } },
        /* Respiration de fond (infinie — à kill() à l'arrêt) */
        'idle': { from: null, to: { y: -5, duration: 1.2, yoyo: true, repeat: -1, ease: 'sine.inOut' } },
        /* Ken Burns sur fonds image (durée pilotée par opts.duration) */
        'ken-burns-in': { from: { scale: 1, x: 0, y: 0 }, to: { scale: 1.12, x: 0, y: 0, duration: 6, ease: 'none' } },
        'ken-burns-out': { from: { scale: 1.12, x: 0, y: 0 }, to: { scale: 1, x: 0, y: 0, duration: 6, ease: 'none' } }
    };

    function has(name) {
        return Object.prototype.hasOwnProperty.call(PRESETS, String(name));
    }

    function describe(name) {
        return has(name) ? PRESETS[String(name)] : null;
    }

    /* Entrée du plan → preset : l'effet explicite prime, sinon repli par type. */
    function presetFor(entry) {
        const e = entry || {};
        if (has(e.effect)) return String(e.effect);
        if (e.kind === 'gesture') return 'talk';
        if (e.kind === 'enter') return 'fade-up';
        return 'fade-in';
    }

    /* Cible : l'ancre .mo-anim de la couche portant ce nom dans la scène. */
    function resolveTarget(svg, scene, elementName) {
        if (!svg || !scene || !elementName) return null;
        const layers = Array.isArray(scene.layers) ? scene.layers : [];
        const layer = layers.find(l => l && l.name === elementName);
        if (!layer) return null;
        const wrap = svg.querySelector('[data-layer="' + layer.id + '"]');
        if (!wrap) return null;
        return wrap.querySelector('.mo-anim') || wrap;
    }

    /* Applique un preset sur une cible. Retourne le tween (ou null si GSAP
       absent / preset inconnu). `opts.paused` + `opts.delay` pour tests. */
    function apply(target, name, opts) {
        const spec = describe(name);
        const gsap = window.gsap;
        if (!target || !spec || !gsap) return null;
        const to = Object.assign({}, spec.to, {
            overwrite: true,
            paused: !!(opts && opts.paused),
            delay: (opts && Number(opts.delay)) || 0
        });
        if (opts && Number(opts.duration) > 0 && (name === 'ken-burns-in' || name === 'ken-burns-out')) {
            to.duration = Number(opts.duration);
        }
        if (opts && opts.onComplete) to.onComplete = opts.onComplete;
        if (spec.from) return gsap.fromTo(target, spec.from, to);
        return gsap.to(target, to);
    }

    /* Joue les entrées `scene.animation` dans un emplacement de scène.
       Le Directeur normalise `element` → `target` : les deux clés sont
       acceptées (contrat IA et forme normalisée). */
    function playScene(svg, scene, opts) {
        const tweens = [];
        if (!svg || !scene || !Array.isArray(scene.animation)) return tweens;
        scene.animation.forEach(entry => {
            if (!entry) return;
            const name = entry.element || entry.target;
            const target = resolveTarget(svg, scene, name);
            if (!target) return;
            const preset = presetFor(entry);
            const tw = apply(target, preset, {
                paused: !!(opts && opts.paused),
                delay: (Number(entry.at) || 0) + ((opts && Number(opts.delay)) || 0),
                duration: (opts && Number(opts.duration)) || 0
            });
            if (tw) tweens.push(tw);
        });
        /* Fonds image sans animation déclarée : Ken Burns lent automatique. */
        if (scene.background && scene.background.imageSrc && !scene.animation.length) {
            const bg = svg.querySelector('.mo-bg-image') ||
                svg.querySelector('[data-bg-image]');
            if (bg) {
                const dur = (opts && Number(opts.duration)) ||
                    (Number(scene.duration) > 0 ? Number(scene.duration) : 6);
                const tw = apply(bg, 'ken-burns-in', {
                    paused: !!(opts && opts.paused),
                    duration: dur
                });
                if (tw) tweens.push(tw);
            }
        }
        return tweens;
    }

    /* Tue les tweens d'un emplacement (avant un nouveau passage de scène). */
    function killScene(svg) {
        const gsap = window.gsap;
        if (!svg || !gsap) return;
        const anchors = svg.querySelectorAll('.mo-anim');
        anchors.forEach(a => gsap.killTweensOf(a));
        gsap.killTweensOf(svg);
    }

    M.Gestures = { PRESETS, has, describe, presetFor, resolveTarget, apply, playScene, killScene };
})();
