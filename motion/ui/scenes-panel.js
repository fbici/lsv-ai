/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Panneau des scènes (Sprint 4)
   ───────────────────────────────────────────────────────────────────────────
   Opérations du modèle (ajouter / supprimer / réordonner) + rendu de la
   liste (mêmes classes que Sprint 2 : .mo-scene-item / .active).
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    /* Scène vierge valide (schéma strict : titre, durée, décor…). */
    function templateScene() {
        const Sch = M.Schema;
        return {
            id: Sch.uid('mo_scn'),
            title: 'Nouvelle scène',
            duration: 4,
            background: { decor: 'abstract', params: {} },
            narration: '',
            direction: '',
            dialogue: [],
            elements: [],
            animation: [],
            sound: [],
            subtitleCues: [],
            camera: { zoom: 1, pan: { x: 0, y: 0 }, moves: [] },
            transition: { in: 'fade', out: 'fade' },
            layers: []
        };
    }

    /* Insère une scène APRÈS `index` (ou en tête si index négatif). */
    function addAfter(plan, index) {
        const Sch = M.Schema;
        if (!plan || !Array.isArray(plan.scenes)) throw new Error('Plan invalide');
        if (plan.scenes.length >= Sch.LIMITS.SCENES_MAX) {
            throw new Error('Limite de scènes atteinte (' + Sch.LIMITS.SCENES_MAX + ')');
        }
        const scene = templateScene();
        const raw = Number(index);
        const base = isFinite(raw) ? raw : -1;
        const at = Math.min(Math.max(base, -1) + 1, plan.scenes.length);
        plan.scenes.splice(at, 0, scene);
        M.SVGEngine.buildSceneLayers(plan, scene);
        return scene;
    }

    /* Supprime la scène `index` (refuse si dernière scène). */
    function removeAt(plan, index) {
        if (!plan || !Array.isArray(plan.scenes)) return false;
        if (plan.scenes.length <= 1) return false;
        if (index < 0 || index >= plan.scenes.length) return false;
        plan.scenes.splice(index, 1);
        return true;
    }

    /* Déplace la scène `from` vers la position `to`. */
    function move(plan, from, to) {
        if (!plan || !Array.isArray(plan.scenes)) return false;
        const n = plan.scenes.length;
        if (from < 0 || from >= n || to < 0 || to >= n || from === to) return false;
        const [s] = plan.scenes.splice(from, 1);
        plan.scenes.splice(to, 0, s);
        return true;
    }

    /* Rend la liste des scènes. ctx : { plan, sceneIndex, onSelect(i) } */
    function render(ctx) {
        const list = document.getElementById('mo-scene-list');
        if (!list) return;
        const plan = ctx.plan;
        const count = document.getElementById('mo-scene-count');
        if (count) count.textContent = String(plan.scenes.length);
        list.innerHTML = '';
        plan.scenes.forEach((s, i) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'mo-scene-item' + (i === ctx.sceneIndex ? ' active' : '');
            btn.setAttribute('data-scene-index', String(i));

            const num = document.createElement('span');
            num.className = 'mo-scene-num';
            num.textContent = String(i + 1);

            const body = document.createElement('div');
            body.className = 'mo-scene-body';
            const name = document.createElement('div');
            name.className = 'mo-scene-name';
            name.textContent = s.title;
            const sub = document.createElement('div');
            sub.className = 'mo-scene-sub';
            const bits = [s.background.decor, Math.round(M.Schema.sceneDuration(s)) + ' s'];
            if (s.dialogue.length) bits.push(s.dialogue.length + ' réplique' + (s.dialogue.length > 1 ? 's' : ''));
            else if (s.narration) bits.push('narration');
            sub.textContent = bits.join(' · ');
            body.appendChild(name);
            body.appendChild(sub);

            btn.appendChild(num);
            btn.appendChild(body);
            btn.addEventListener('click', () => {
                if (ctx.onSelect) ctx.onSelect(i);
            });
            list.appendChild(btn);
        });
        if (!plan.scenes.length) {
            list.innerHTML = '<div class="mo-empty">Aucune scène pour l\'instant.</div>';
        }
    }

    M.ScenesPanel = { templateScene, addAfter, removeAt, move, render };
})();
