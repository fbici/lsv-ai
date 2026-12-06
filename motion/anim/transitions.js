/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Transitions de scène (Sprint 3)
   ───────────────────────────────────────────────────────────────────────────
   Passages entre deux emplacements de scène (divs empilés) : coupe, fondu,
   glissements, zoom. `describe()` est pur (testable sans GSAP) ; `apply()`
   pose le tween via GSAP vendorisé, sinon état final instantané.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const META = {
        'fade': { label: 'Fondu', duration: 0.6 },
        'slide-left': { label: 'Glissement gauche', duration: 0.6 },
        'slide-right': { label: 'Glissement droite', duration: 0.6 },
        'zoom': { label: 'Zoom', duration: 0.5 },
        'cut': { label: 'Coupe', duration: 0 }
    };

    function has(name) {
        return Object.prototype.hasOwnProperty.call(META, String(name));
    }

    /* Description pure d'une transition : { from, to, duration, ease } ou null
       (coupe = changement d'état immédiat, aucun tween). */
    function describe(name, dir) {
        const key = String(name);
        if (!has(key) || key === 'cut') return null;
        const d = META[key].duration;
        const inn = dir !== 'out';
        switch (key) {
            case 'fade':
                return inn
                    ? { from: { opacity: 0 }, to: { opacity: 1 }, duration: d, ease: 'power1.inOut' }
                    : { from: { opacity: 1 }, to: { opacity: 0 }, duration: d, ease: 'power1.inOut' };
            case 'slide-left':
                return inn
                    ? { from: { xPercent: 100, opacity: 0.6 }, to: { xPercent: 0, opacity: 1 }, duration: d, ease: 'power2.out' }
                    : { from: { xPercent: 0, opacity: 1 }, to: { xPercent: -100, opacity: 0.6 }, duration: d, ease: 'power2.in' };
            case 'slide-right':
                return inn
                    ? { from: { xPercent: -100, opacity: 0.6 }, to: { xPercent: 0, opacity: 1 }, duration: d, ease: 'power2.out' }
                    : { from: { xPercent: 0, opacity: 1 }, to: { xPercent: 100, opacity: 0.6 }, duration: d, ease: 'power2.in' };
            case 'zoom':
                return inn
                    ? { from: { scale: 1.14, opacity: 0 }, to: { scale: 1, opacity: 1 }, duration: d, ease: 'power2.out' }
                    : { from: { scale: 1, opacity: 1 }, to: { scale: 0.9, opacity: 0 }, duration: d, ease: 'power2.in' };
            default:
                return null;
        }
    }

    function instant(el, dir) {
        if (!el || !el.style) return;
        if (dir === 'out') el.style.opacity = '0';
        else {
            el.style.opacity = '1';
            el.style.transform = '';
        }
    }

    /* Applique une transition sur un nœud. Retourne le tween GSAP ou null
       (coupe / GSAP absent). `opts.paused` pour les tests déterministes. */
    function apply(name, el, dir, opts) {
        const spec = describe(name, dir);
        if (!el) return null;
        if (!spec) {
            instant(el, dir);
            return null;
        }
        const gsap = window.gsap;
        if (!gsap) {
            instant(el, dir);
            return null;
        }
        const vars = Object.assign({}, spec.to, {
            duration: spec.duration,
            ease: spec.ease,
            overwrite: true,
            paused: !!(opts && opts.paused)
        });
        if (opts && opts.onComplete) vars.onComplete = opts.onComplete;
        return gsap.fromTo(el, spec.from, vars);
    }

    M.Transitions = { META, has, describe, apply };
})();
