/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Panneau de propriétés (Sprint 4)
   ───────────────────────────────────────────────────────────────────────────
   Édition de la scène courante (titre, durée, décor, transitions,
   narration), des répliques (texte, personnage, expression, geste) et de la
   couche sélectionnée (position, échelle, opacité, visibilité).
   Toute mutation passe par ctx.onChange(libellé, fonctionDeMutation).
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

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

    function field(labelText, input) {
        const lab = el('label', { class: 'mo-field' });
        lab.appendChild(el('span', { text: labelText }));
        lab.appendChild(input);
        return lab;
    }

    function select(options, value) {
        const s = el('select');
        options.forEach(o => {
            const opt = el('option', { value: o.v, text: o.t });
            if (String(o.v) === String(value)) opt.selected = true;
            s.appendChild(opt);
        });
        return s;
    }

    function numberInput(value, min, max, step) {
        const i = el('input', { type: 'number', min: String(min), max: String(max) });
        if (step) i.setAttribute('step', String(step));
        i.value = String(value);
        return i;
    }

    /* ctx : { plan, sceneIndex, selectedLayerId, onChange(label, fn),
              onClearSelection() } */
    function render(ctx) {
        const body = document.getElementById('mo-props-body');
        if (!body) return;
        body.innerHTML = '';
        if (!ctx.plan) {
            body.appendChild(el('div', { class: 'mo-empty', text: 'Charge un plan pour éditer.' }));
            return;
        }
        const plan = ctx.plan;
        const scene = plan.scenes[ctx.sceneIndex];
        if (!scene) return;
        const change = ctx.onChange;

        /* ── Scène ── */
        const sceneBox = el('div', { class: 'pr-section' });
        sceneBox.appendChild(el('div', { class: 'pr-title', text: 'Scène ' + (ctx.sceneIndex + 1) }));

        const title = el('input', { type: 'text', maxlength: '120' });
        title.value = scene.title;
        title.addEventListener('change', () => change('titre de scène', p => {
            p.scenes[ctx.sceneIndex].title = String(title.value).slice(0, 120) || 'Scène';
        }));
        sceneBox.appendChild(field('Titre', title));

        const row1 = el('div', { class: 'mo-field-row' });
        const dur = numberInput(scene.duration || 4, M.Schema.LIMITS.SCENE_MIN, M.Schema.LIMITS.SCENE_MAX, 0.5);
        dur.id = 'pr-duration';
        dur.addEventListener('change', () => change('durée de scène', p => {
            let v = Number(dur.value);
            if (!isFinite(v)) v = 4;
            p.scenes[ctx.sceneIndex].duration = Math.min(Math.max(v, M.Schema.LIMITS.SCENE_MIN), M.Schema.LIMITS.SCENE_MAX);
        }));
        row1.appendChild(field('Durée (s)', dur));

        const decor = select(M.Schema.DECORS.map(d => ({ v: d, t: d })),
            (scene.background && scene.background.decor) || 'abstract');
        decor.addEventListener('change', () => change('décor', p => {
            p.scenes[ctx.sceneIndex].background = { decor: decor.value, params: {} };
        }));
        row1.appendChild(field('Décor', decor));
        sceneBox.appendChild(row1);

        const row2 = el('div', { class: 'mo-field-row' });
        const tin = select(M.Schema.TRANSITIONS.map(t => ({ v: t, t: t })),
            (scene.transition && scene.transition.in) || 'cut');
        tin.addEventListener('change', () => change('transition d\'entrée', p => {
            p.scenes[ctx.sceneIndex].transition = p.scenes[ctx.sceneIndex].transition || {};
            p.scenes[ctx.sceneIndex].transition.in = tin.value;
        }));
        row2.appendChild(field('Entrée', tin));
        const tout = select(M.Schema.TRANSITIONS.map(t => ({ v: t, t: t })),
            (scene.transition && scene.transition.out) || 'cut');
        tout.addEventListener('change', () => change('transition de sortie', p => {
            p.scenes[ctx.sceneIndex].transition = p.scenes[ctx.sceneIndex].transition || {};
            p.scenes[ctx.sceneIndex].transition.out = tout.value;
        }));
        row2.appendChild(field('Sortie', tout));
        sceneBox.appendChild(row2);

        const narr = el('textarea', { rows: '2' });
        narr.value = scene.narration || '';
        narr.addEventListener('change', () => change('narration', p => {
            p.scenes[ctx.sceneIndex].narration = String(narr.value).slice(0, M.Schema.LIMITS.NARRATION_MAX);
        }));
        sceneBox.appendChild(field('Narration', narr));
        body.appendChild(sceneBox);

        /* ── Répliques ── */
        const dlgBox = el('div', { class: 'pr-section' });
        dlgBox.appendChild(el('div', { class: 'pr-title', text: 'Répliques (' + scene.dialogue.length + ')' }));
        scene.dialogue.forEach((line, j) => {
            const row = el('div', { class: 'pr-dlg-row' });
            const txt = el('input', { type: 'text', class: 'pr-dlg-text', maxlength: '500' });
            txt.value = line.text;
            txt.addEventListener('change', () => change('réplique ' + (j + 1), p => {
                p.scenes[ctx.sceneIndex].dialogue[j].text = String(txt.value).slice(0, 500);
            }));
            row.appendChild(txt);

            const charOpts = [{ v: '', t: '— narrateur' }].concat(
                plan.characters.map(c => ({ v: c.id, t: c.name })));
            const cs = select(charOpts, line.characterId || '');
            cs.addEventListener('change', () => change('personnage de la réplique ' + (j + 1), p => {
                p.scenes[ctx.sceneIndex].dialogue[j].characterId = cs.value || null;
                M.SVGEngine.rebuildScene(p, ctx.sceneIndex);
            }));
            row.appendChild(cs);

            const ex = select(M.Schema.EXPRESSIONS.map(x => ({ v: x, t: x })), line.expression);
            ex.addEventListener('change', () => change('expression de la réplique ' + (j + 1), p => {
                p.scenes[ctx.sceneIndex].dialogue[j].expression = ex.value;
                M.SVGEngine.rebuildScene(p, ctx.sceneIndex);
            }));
            row.appendChild(ex);

            const del = el('button', { type: 'button', class: 'mo-tbtn pr-dlg-del', title: 'Supprimer' });
            del.appendChild(el('span', { class: 'ms', text: 'delete' }));
            del.addEventListener('click', () => change('suppression de réplique', p => {
                p.scenes[ctx.sceneIndex].dialogue.splice(j, 1);
            }));
            row.appendChild(del);
            dlgBox.appendChild(row);
        });
        const add = el('button', { type: 'button', class: 'mo-btn mo-btn-ghost mo-btn-sm' });
        add.appendChild(el('span', { class: 'ms', text: 'add' }));
        add.appendChild(document.createTextNode(' Ajouter une réplique'));
        add.addEventListener('click', () => change('ajout de réplique', p => {
            p.scenes[ctx.sceneIndex].dialogue.push({
                characterId: p.characters.length ? p.characters[0].id : null,
                text: '…',
                expression: 'determination',
                gesture: 'idle',
                start: null,
                duration: null
            });
        }));
        dlgBox.appendChild(add);
        body.appendChild(dlgBox);

        /* ── Couche sélectionnée ── */
        const layerBox = el('div', { class: 'pr-section' });
        layerBox.appendChild(el('div', { class: 'pr-title', text: 'Couche' }));
        const layer = scene.layers.find(l => l.id === ctx.selectedLayerId);
        if (!layer) {
            layerBox.appendChild(el('div', {
                class: 'mo-empty',
                text: 'Clique un élément de la scène pour l\'éditer.'
            }));
        } else {
            layerBox.appendChild(el('div', { class: 'pr-layer-name', text: layer.name || layer.type }));
            layerBox.appendChild(el('div', { class: 'pr-layer-meta', text: layer.type + ' · id ' + layer.id }));

            const rowA = el('div', { class: 'mo-field-row' });
            const px = numberInput(layer.transform.x, -2000, 4000, 1);
            px.id = 'pr-x';
            px.addEventListener('change', () => change('position X', p => {
                const l = findLayer(p, layer.id);
                if (l) l.transform.x = Number(px.value) || 0;
            }));
            rowA.appendChild(field('X', px));
            const py = numberInput(layer.transform.y, -2000, 5000, 1);
            py.id = 'pr-y';
            py.addEventListener('change', () => change('position Y', p => {
                const l = findLayer(p, layer.id);
                if (l) l.transform.y = Number(py.value) || 0;
            }));
            rowA.appendChild(field('Y', py));
            layerBox.appendChild(rowA);

            const rowB = el('div', { class: 'mo-field-row' });
            const sc = numberInput(layer.transform.scale, 0.05, 10, 0.05);
            sc.id = 'pr-scale';
            sc.addEventListener('change', () => change('échelle', p => {
                const l = findLayer(p, layer.id);
                const v = Number(sc.value);
                if (l && isFinite(v) && v > 0) l.transform.scale = v;
            }));
            rowB.appendChild(field('Échelle', sc));
            const op = numberInput(
                layer.transform.opacity == null ? 1 : layer.transform.opacity, 0, 1, 0.05);
            op.id = 'pr-opacity';
            op.addEventListener('change', () => change('opacité', p => {
                const l = findLayer(p, layer.id);
                let v = Number(op.value);
                if (l && isFinite(v)) l.transform.opacity = Math.min(Math.max(v, 0), 1);
            }));
            rowB.appendChild(field('Opacité', op));
            layerBox.appendChild(rowB);

            const vis = el('input', { type: 'checkbox' });
            vis.checked = layer.visible !== false;
            vis.addEventListener('change', () => change('visibilité', p => {
                const l = findLayer(p, layer.id);
                if (l) l.visible = vis.checked;
            }));
            const visLab = el('label', { class: 'mo-loop' });
            visLab.appendChild(vis);
            visLab.appendChild(document.createTextNode(' Visible'));
            layerBox.appendChild(visLab);
        }
        body.appendChild(layerBox);
    }

    function findLayer(plan, layerId) {
        for (const s of plan.scenes) {
            const l = (s.layers || []).find(x => x.id === layerId);
            if (l) return l;
        }
        return null;
    }

    M.PropertiesPanel = { render, findLayer };
})();
