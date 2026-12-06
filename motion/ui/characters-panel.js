/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Panneau des personnages (Sprint 4)
   ───────────────────────────────────────────────────────────────────────────
   Édition des personnages : nom, palette (couleurs), voix, suppression,
   ajout. Toute mutation passe par ctx.onChange(libellé, fonctionDeMutation).
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const VOICES = [
        { v: 'female', t: 'Voix féminine' },
        { v: 'male', t: 'Voix masculine' },
        { v: 'neutral', t: 'Voix neutre' }
    ];

    function el(tag, attrs, children) {
        const node = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(k => {
            if (k === 'class') node.className = attrs[k];
            else if (k === 'text') node.textContent = attrs[k];
            else node.setAttribute(k, attrs[k]);
        });
        (children || []).forEach(c => { if (c) node.appendChild(c); });
        return node;
    }

    function templateCharacter(name) {
        return {
            id: M.Schema.uid('mo_chr'),
            name: name || 'Personnage',
            description: '',
            palette: { skin: '#c68642', hair: '#141414', primary: '#0d9488', secondary: '#0f172a' },
            outfit: { type: 'casual', colors: { shirt: '#0d9488', pants: '#0f172a' } },
            voice: { gender: 'female' },
            defaultExpression: 'determination',
            defaultPose: 'idle'
        };
    }

    /* ctx : { plan, onChange(label, fn) } */
    function render(ctx) {
        const list = document.getElementById('mo-chars-list');
        if (!list) return;
        const plan = ctx.plan;
        list.innerHTML = '';
        const count = document.getElementById('mo-chars-count');
        if (count) count.textContent = String(plan.characters.length);

        if (!plan.characters.length) {
            list.appendChild(el('div', { class: 'mo-empty', text: 'Aucun personnage.' }));
            return;
        }

        plan.characters.forEach((c, i) => {
            const row = el('div', { class: 'pr-char-row' });
            row.setAttribute('data-char-index', String(i));

            const dot = el('span', { class: 'mo-char-dot' });
            dot.style.background = c.palette.primary;
            row.appendChild(dot);

            const name = el('input', { type: 'text', class: 'pr-char-name', maxlength: '60' });
            name.value = c.name;
            name.addEventListener('change', () => change(ctx, 'nom de personnage', p => {
                p.characters[i].name = String(name.value).slice(0, 60) || 'Personnage';
                /* Les couches portent le nom : on régénère les scènes. */
                p.scenes.forEach(s => M.SVGEngine.rebuildScene(p, s));
            }));
            row.appendChild(name);

            const colors = el('div', { class: 'pr-char-colors' });
            [['skin', 'Peau'], ['hair', 'Cheveux'], ['primary', 'Primaire'], ['secondary', 'Secondaire']]
                .forEach(([key, label]) => {
                    const ci = el('input', { type: 'color', title: label });
                    ci.value = c.palette[key] || '#888888';
                    ci.addEventListener('change', () => change(ctx, 'couleur ' + label, p => {
                        p.characters[i].palette[key] = ci.value;
                    }));
                    colors.appendChild(ci);
                });
            row.appendChild(colors);

            const voice = el('select', { class: 'pr-char-voice' });
            VOICES.forEach(o => {
                const opt = el('option', { value: o.v, text: o.t });
                if (o.v === ((c.voice && c.voice.gender) || 'female')) opt.selected = true;
                voice.appendChild(opt);
            });
            voice.addEventListener('change', () => change(ctx, 'voix de personnage', p => {
                p.characters[i].voice = p.characters[i].voice || {};
                p.characters[i].voice.gender = voice.value;
            }));
            row.appendChild(voice);

            const del = el('button', { type: 'button', class: 'mo-tbtn pr-char-del', title: 'Supprimer' });
            del.appendChild(el('span', { class: 'ms', text: 'delete' }));
            del.addEventListener('click', () => change(ctx, 'suppression de personnage', p => {
                if (p.characters.length <= 1) return; /* garder au moins un */
                const gone = p.characters[i].id;
                p.characters.splice(i, 1);
                /* Les répliques et couches pointant vers lui sont purgées. */
                p.scenes.forEach(s => {
                    (s.dialogue || []).forEach(line => {
                        if (line.characterId === gone) line.characterId = null;
                    });
                    M.SVGEngine.rebuildScene(p, s);
                });
            }));
            row.appendChild(del);
            list.appendChild(row);
        });
    }

    function change(ctx, label, fn) {
        ctx.onChange(label, fn);
    }

    /* ctx : { plan, onChange } — bouton d'ajout (branché par main.js) */
    function wireAdd(getCtx) {
        const btn = document.getElementById('mo-char-add');
        if (!btn) return;
        btn.addEventListener('click', () => {
            const ctx = getCtx();
            if (!ctx || !ctx.plan) return;
            ctx.onChange('ajout de personnage', p => {
                if (p.characters.length >= M.Schema.LIMITS.CHARACTERS_MAX) return;
                p.characters.push(templateCharacter('Personnage ' + (p.characters.length + 1)));
                p.scenes.forEach(s => M.SVGEngine.rebuildScene(p, s));
            });
        });
    }

    M.CharactersPanel = { render, wireAdd, templateCharacter, VOICES };
})();
