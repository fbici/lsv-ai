/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Vue timeline (Sprint 4)
   ───────────────────────────────────────────────────────────────────────────
   Bande horizontale des scènes : segments proportionnels aux durées,
   scène active surlignée, tête de lecture au temps réel, clic = seek.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    function el(tag, attrs) {
        const node = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(k => {
            if (k === 'class') node.className = attrs[k];
            else if (k === 'text') node.textContent = attrs[k];
            else node.setAttribute(k, attrs[k]);
        });
        return node;
    }

    /* ctx : { plan, sceneIndex, onSeek(i) } */
    function render(ctx) {
        const track = document.getElementById('mo-tl-track');
        if (!track) return;
        track.innerHTML = '';
        if (!ctx.plan) return;
        const total = M.Schema.totalDuration(ctx.plan) || 1;
        ctx.plan.scenes.forEach((s, i) => {
            const seg = el('div', { class: 'mo-tl-seg' + (i === ctx.sceneIndex ? ' active' : '') });
            seg.setAttribute('data-tl-index', String(i));
            const d = M.Schema.sceneDuration(s) || 1;
            seg.style.flexBasis = ((d / total) * 100).toFixed(3) + '%';
            seg.title = s.title + ' · ' + Math.round(d) + ' s';
            seg.appendChild(el('span', { class: 'mo-tl-num', text: String(i + 1) }));
            seg.appendChild(el('span', { class: 'mo-tl-dur', text: Math.round(d) + 's' }));
            seg.addEventListener('click', () => { if (ctx.onSeek) ctx.onSeek(i); });
            track.appendChild(seg);
        });
        update(ctx);
    }

    /* Mise à jour légère (tête de lecture + active) à chaque tick. */
    function update(ctx) {
        const head = document.getElementById('mo-tl-playhead');
        if (head && ctx.plan) {
            const total = M.Schema.totalDuration(ctx.plan) || 1;
            const time = ctx.tl ? ctx.tl.time : 0;
            head.style.left = Math.min(100, Math.max(0, (time / total) * 100)).toFixed(2) + '%';
        }
        const track = document.getElementById('mo-tl-track');
        if (track) {
            track.querySelectorAll('.mo-tl-seg').forEach(seg => {
                const idx = Number(seg.getAttribute('data-tl-index'));
                seg.classList.toggle('active', idx === ctx.sceneIndex);
            });
        }
    }

    M.TimelineView = { render, update };
})();
