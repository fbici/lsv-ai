/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — animation GSAP du film (phase 4)
   ───────────────────────────────────────────────────────────────────────────
   GSAP EXCLUSIF (aucune animation CSS pilotée en JS) :
     • wordsIn : apparition mot à mot (yPercent 118 → 0, rotate 7 → 0).
     • applySceneTransition : cycle fade → slide → zoom → wipe par index.
     • sceneTimeline : une timeline `paused` par scène (titres, items,
       compteur + anneau stroke-dashoffset, sous-titres, barre HUD).
     • buildMaster : master.add(tl, startTime) + master.call(playAudio…)
       + onUpdate/onComplete → horloge d'aperçu.
   Modèle exposé : window.LSVMotion.FilmAnim.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const TRANSITIONS = ['fade', 'slide', 'zoom', 'wipe'];

    function gsapOf() {
        return (typeof window !== 'undefined' && window.gsap) ? window.gsap : null;
    }

    /* Apparition mot à mot (masque débordant géré par le CSS des .mw). */
    function wordsIn(tl, targets, at, opts) {
        const g = gsapOf();
        if (!tl || !g || !targets || !targets.length) return null;
        const o = opts || {};
        return tl.fromTo(targets,
            { yPercent: 118, rotate: 7, opacity: 0 },
            {
                yPercent: 0, rotate: 0, opacity: 1,
                duration: o.duration != null ? o.duration : 0.55,
                ease: o.ease || 'power3.out',
                stagger: o.stagger != null ? o.stagger : 0.06
            },
            at != null ? at : 0);
    }

    /* Entrée d'une scène : cycle déterministe par index. */
    function applySceneTransition(tl, layer, index, dur) {
        const g = gsapOf();
        if (!tl || !g || !layer) return null;
        const kind = TRANSITIONS[((Number(index) || 0) % TRANSITIONS.length +
            TRANSITIONS.length) % TRANSITIONS.length];
        const d = Number(dur) > 0 ? Number(dur) : 0.5;
        if (kind === 'slide') {
            return tl.fromTo(layer,
                { autoAlpha: 0, xPercent: 14 },
                { autoAlpha: 1, xPercent: 0, duration: d, ease: 'power3.out' }, 0);
        }
        if (kind === 'zoom') {
            return tl.fromTo(layer,
                { autoAlpha: 0, scale: 1.14 },
                { autoAlpha: 1, scale: 1, duration: d, ease: 'power2.out' }, 0);
        }
        if (kind === 'wipe') {
            return tl.fromTo(layer,
                { autoAlpha: 0, scaleY: 0.04, transformOrigin: '50% 0%' },
                { autoAlpha: 1, scaleY: 1, duration: d, ease: 'power3.inOut' }, 0);
        }
        return tl.fromTo(layer,
            { autoAlpha: 0 },
            { autoAlpha: 1, duration: d, ease: 'power2.out' }, 0);
    }

    /* Sortie de la scène précédente (même famille inversée, en chevauchement). */
    function applyExit(tl, layer, index, dur) {
        const g = gsapOf();
        if (!tl || !g || !layer) return null;
        const kind = TRANSITIONS[((Number(index) || 0) % TRANSITIONS.length +
            TRANSITIONS.length) % TRANSITIONS.length];
        const d = Number(dur) > 0 ? Number(dur) : 0.5;
        if (kind === 'slide') {
            return tl.to(layer, { autoAlpha: 0, xPercent: -14, duration: d, ease: 'power2.in' }, 0);
        }
        if (kind === 'zoom') {
            return tl.to(layer, { autoAlpha: 0, scale: 0.94, duration: d, ease: 'power2.in' }, 0);
        }
        if (kind === 'wipe') {
            return tl.to(layer, {
                autoAlpha: 0, scaleY: 0.04, transformOrigin: '50% 100%',
                duration: d, ease: 'power3.in'
            }, 0);
        }
        return tl.to(layer, { autoAlpha: 0, duration: d, ease: 'power2.in' }, 0);
    }

    /* ── Timeline d'une scène ───────────────────────────────────────────── */
    function sceneTimeline(film, sc, index, layer, prevLayer) {
        const g = gsapOf();
        if (!g) return null;
        const dur = Math.max(0.5, Number(sc && sc.dur) || 6);
        const tl = g.timeline({ paused: true });

        if (prevLayer) applyExit(tl, prevLayer, index - 1, Math.min(0.5, dur * 0.25));
        applySceneTransition(tl, layer, index, Math.min(0.6, dur * 0.3));

        /* Fond : léger recadrage type Ken Burns sur toute la scène. */
        const bg = layer.querySelector('.mo-film-bgimg') || layer.querySelector('.mo-film-bg');
        if (bg) tl.fromTo(bg, { scale: 1.08 }, { scale: 1, duration: dur, ease: 'none' }, 0);

        const kicker = layer.querySelector('.mkicker');
        if (kicker) {
            tl.fromTo(kicker, { autoAlpha: 0, y: 20 },
                { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power2.out' }, 0.1);
        }

        const titleWords = layer.querySelectorAll('.mtitle .mw');
        if (titleWords.length) wordsIn(tl, titleWords, 0.25);

        const plainTitle = layer.querySelector('.mtitle');
        if (plainTitle && !titleWords.length) {
            tl.fromTo(plainTitle, { autoAlpha: 0, y: 40 },
                { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' }, 0.2);
        }

        const sub = layer.querySelector('.msub');
        if (sub) {
            tl.fromTo(sub, { autoAlpha: 0, y: 26 },
                { autoAlpha: 1, y: 0, duration: 0.55, ease: 'power2.out' }, 0.55);
        }

        /* Liste */
        const items = layer.querySelectorAll('.mitem');
        if (items.length) {
            tl.fromTo(items, { autoAlpha: 0, x: -30 },
                { autoAlpha: 1, x: 0, duration: 0.45, stagger: 0.12, ease: 'power2.out' }, 0.4);
        }

        /* Versus */
        const vsL = layer.querySelector('.mvs-left');
        const vsR = layer.querySelector('.mvs-right');
        const vsC = layer.querySelector('.mvs-vs');
        if (vsL) {
            tl.fromTo(vsL, { autoAlpha: 0, x: -70 },
                { autoAlpha: 1, x: 0, duration: 0.55, ease: 'power3.out' }, 0.35);
        }
        if (vsR) {
            tl.fromTo(vsR, { autoAlpha: 0, x: 70 },
                { autoAlpha: 1, x: 0, duration: 0.55, ease: 'power3.out' }, 0.35);
        }
        if (vsC) {
            tl.fromTo(vsC, { autoAlpha: 0, scale: 1.7 },
                { autoAlpha: 1, scale: 1, duration: 0.5, ease: 'back.out(1.7)' }, 0.7);
        }

        /* Icône */
        const icon = layer.querySelector('.micon');
        if (icon) {
            tl.fromTo(icon, { autoAlpha: 0, scale: 0.55, rotate: -8 },
                { autoAlpha: 1, scale: 1, rotate: 0, duration: 0.65, ease: 'back.out(1.5)' }, 0.25);
        }

        /* Citation */
        const quoteWords = layer.querySelectorAll('.mquote .mw');
        if (quoteWords.length) wordsIn(tl, quoteWords, 0.3, { stagger: 0.045 });
        const auteur = layer.querySelector('.mauteur');
        if (auteur) {
            tl.fromTo(auteur, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, 1);
        }

        /* Compteur de chiffre + anneau (stroke-dashoffset). */
        const numEl = layer.querySelector('.mnum');
        if (numEl) {
            const target = Number(sc && sc.chiffre);
            if (isFinite(target)) {
                const obj = { v: 0 };
                tl.to(obj, {
                    v: target,
                    duration: Math.min(1.6, dur * 0.4),
                    ease: 'power1.out',
                    onUpdate: function () {
                        numEl.textContent = String(Math.round(obj.v));
                    }
                }, 0.3);
            }
            const ring = layer.querySelector('.mring-fill');
            if (ring && g.set) {
                const len = 2 * Math.PI * 45;
                g.set(ring, { strokeDasharray: len, strokeDashoffset: len });
                tl.to(ring, {
                    strokeDashoffset: 0,
                    duration: Math.min(1.8, dur * 0.45),
                    ease: 'power2.out'
                }, 0.3);
            }
        }

        /* Sous-titres : révélation progressive des mots .cw. */
        const cws = layer.querySelectorAll('.mo-film-subs .cw');
        if (cws.length) {
            const reveal = Math.max(0.5, dur * 0.6);
            tl.fromTo(cws, { autoAlpha: 0.25 },
                {
                    autoAlpha: 1, duration: 0.18,
                    stagger: reveal / Math.max(1, cws.length),
                    ease: 'none'
                }, 0.45);
        }

        /* HUD : barre de progression sur toute la durée. */
        const bar = layer.querySelector('.mbar');
        if (bar) tl.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: dur, ease: 'none' }, 0);

        /* Ancre de durée : un call à la position exacte fin (le recadrage
           du fond dure déjà `dur`, ceci garantit l'égalité pour tout layout). */
        tl.call(function () { /* fin de scène */ }, null, dur);
        return tl;
    }

    /* ── Master timeline ────────────────────────────────────────────────── */
    function buildMaster(film, layers, opts) {
        const g = gsapOf();
        const o = opts || {};
        if (!g) return null;
        const master = g.timeline({ paused: true });
        const segs = M.FilmBuild.segmentsOf(film);
        segs.forEach((seg, i) => {
            const tl = sceneTimeline(film, film.scenes[i], i,
                layers[i], i > 0 ? layers[i - 1] : null);
            if (tl) {
                master.add(tl, seg.start);
                /* GSAP n'inclut pas les enfants en pause (_ts = 0) dans le
                   calcul de durée du parent : on repasse la scène en marche.
                   Le master reste le seul pilote (paused) — la scène n'avance
                   que lorsque le master rend, jamais seul. */
                if (typeof tl.paused === 'function' && tl.paused()) tl.paused(false);
            }
            master.call(function () {
                if (typeof o.onScene === 'function') o.onScene(i);
            }, null, seg.start);
        });
        master.eventCallback('onUpdate', function () {
            if (typeof o.onTick === 'function') o.onTick(master.time());
        });
        master.eventCallback('onComplete', function () {
            if (typeof o.onComplete === 'function') o.onComplete();
        });
        return master;
    }

    M.FilmAnim = {
        TRANSITIONS, wordsIn, applySceneTransition, applyExit,
        sceneTimeline, buildMaster
    };
})();
