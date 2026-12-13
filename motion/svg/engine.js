/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — SVG Scene Engine
   ───────────────────────────────────────────────────────────────────────────
   Transforme une scène du plan en `SVGSVGElement` autonome :
   - coordonnées du canvas virtuel = résolution du projet (viewBox complet) ;
   - calques triés par zIndex (stable), ids uniques `g-<scene>-<couche>` ;
   - couches indépendantes (visibilité, verrouillage UI, transform) ;
   - personnages via Characters, objets/formes/textes via Components,
     décor de fond via Decorators.
   Aucune animation ici (Sprint 3) : la scène est statique et modifiable.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});
    const NS = 'http://www.w3.org/2000/svg';

    /* Création d'élément SVG : `el('rect', { x: 0, width: 10 }, [enfants]) */
    function el(tag, attrs, children) {
        const node = document.createElementNS(NS, tag);
        if (attrs) {
            Object.keys(attrs).forEach(k => {
                const v = attrs[k];
                if (v === null || v === undefined || v === false) return;
                node.setAttribute(k, String(v));
            });
        }
        if (children) {
            (Array.isArray(children) ? children : [children]).forEach(c => {
                if (c) node.appendChild(c);
            });
        }
        return node;
    }

    function transformOf(t) {
        const x = Number(t && t.x) || 0;
        const y = Number(t && t.y) || 0;
        const rot = Number(t && t.rotation) || 0;
        const sc = t && Number(t.scale) != null && isFinite(Number(t.scale)) ? Number(t.scale) : 1;
        return 'translate(' + x + ',' + y + ')' +
            (rot ? ' rotate(' + rot + ')' : '') +
            (sc !== 1 ? ' scale(' + sc + ')' : '');
    }

    /* Résolution du cadre : direction.resolution, sinon FORMATS[format]. */
    function frame(plan) {
        const Sch = M.Schema;
        const d = (plan && plan.direction) || {};
        if (d.resolution && Number(d.resolution.w) > 0 && Number(d.resolution.h) > 0) {
            return { w: Number(d.resolution.w), h: Number(d.resolution.h) };
        }
        return Sch.FORMATS[d.format] || Sch.FORMATS['9:16'];
    }

    function findCharacter(plan, refId) {
        if (!refId || !plan || !Array.isArray(plan.characters)) return null;
        return plan.characters.find(c => c && c.id === refId) || null;
    }

    /* Couche indépendante → élément <g> positionné. */
    function renderLayer(plan, scene, layer, frameSize) {
        const anchor = layer.transform && layer.transform.anchor
            ? layer.transform.anchor
            : (layer.type === 'character' ? 'bottom-center' : 'center');
        let group = null;

        if (layer.type === 'character') {
            const character = findCharacter(plan, layer.refId);
            if (character) {
                group = M.Characters.render(character, layer);
            } else {
                /* Personnage référencé mais absent : silhouette de repli
                   visible (jamais de trou silencieux dans la scène). */
                group = M.Components.fallback('personnage ?');
            }
        } else if (layer.type === 'text') {
            const t = layer.text || {};
            const fs = Number(t.fontSize) || 64;
            const txt = el('text', {
                x: 0, y: 0,
                'font-family': t.fontFamily || 'Inter, sans-serif',
                'font-size': fs,
                'font-weight': t.fontWeight || 600,
                fill: (layer.style && layer.style.fill) || t.color || '#ffffff',
                'text-anchor': t.align === 'middle' ? 'middle' : (t.align === 'end' ? 'end' : 'start'),
                'dominant-baseline': anchor === 'center' ? 'middle' : 'auto'
            }, document.createTextNode(String(t.content || '')));
            group = el('g', {}, [txt]);
        } else if (layer.type === 'image' && layer.src) {
            const w = (layer.size && layer.size.w) || 400;
            const h = (layer.size && layer.size.h) || 400;
            group = el('g', {}, [
                el('image', {
                    href: layer.src, x: -w / 2, y: -h / 2, width: w, height: h,
                    preserveAspectRatio: 'xMidYMid slice'
                })
            ]);
        } else {
            group = M.Components.render(layer);
        }

        /* Ancrage : les composants dessinent « centrés en (0,0) » ; pour un
           ancrage bas, on remonte le groupe de la moitié de sa hauteur.
           Les personnages se dessinent DÉJÀ pieds à l'origine (Characters) :
           aucun décalage ne leur est appliqué. */
        if (anchor === 'bottom-center' && layer.type !== 'character') {
            const h = (layer.size && Number(layer.size.h)) || 0;
            if (h) group.setAttribute('transform', 'translate(0,' + (-h / 2) + ')');
        }

        const wrap = el('g', {
            'data-layer': layer.id,
            'data-type': layer.type,
            transform: transformOf(layer.transform)
        });
        /* Ancre d'animation : les gestes/transitions (Sprint 3) ciblent ce
           groupe interne, le transform d'position de la couche reste intact. */
        const anchorG = el('g', { class: 'mo-anim' });
        anchorG.appendChild(group);
        wrap.appendChild(anchorG);

        const id = 'g-' + String(scene.id).replace(/[^a-zA-Z0-9_-]/g, '') +
            '-' + String(layer.id).replace(/[^a-zA-Z0-9_-]/g, '');
        wrap.setAttribute('id', id);
        if (layer.visible === false) wrap.setAttribute('display', 'none');
        if (layer.locked) wrap.setAttribute('data-locked', '1');
        const op = layer.transform && Number(layer.transform.opacity);
        if (isFinite(op) && op !== 1) wrap.setAttribute('opacity', op);
        return wrap;
    }

    /* Plan + scène → SVGSVGElement complet (canvas virtuel). */
    function renderScene(plan, sceneRef) {
        const Sch = M.Schema;
        if (!plan || !Array.isArray(plan.scenes)) throw new Error('Plan invalide');
        let scene = null;
        if (typeof sceneRef === 'number') scene = plan.scenes[sceneRef];
        else if (typeof sceneRef === 'string') scene = plan.scenes.find(s => s.id === sceneRef);
        else scene = sceneRef;
        if (!scene) throw new Error('Scène introuvable');

        const size = frame(plan);
        const svg = el('svg', {
            viewBox: '0 0 ' + size.w + ' ' + size.h,
            preserveAspectRatio: 'xMidYMid meet',
            role: 'img',
            'aria-label': scene.title || 'Scène',
            'data-scene': scene.id
        });
        svg.classList.add('lsv-motion-scene');

        /* Décor de fond : image IA si fournie, sinon décor procédural.
           L'image remplace le décor ; personnages/objets restent au-dessus. */
        const decorKey = scene.background && scene.background.decor
            ? scene.background.decor : 'abstract';
        const imgSrc = scene.background && scene.background.imageSrc;
        if (imgSrc && /^(https?:\/\/|data:image\/)/i.test(String(imgSrc))) {
            const bgImg = el('image', {
                href: String(imgSrc),
                x: 0, y: 0, width: size.w, height: size.h,
                preserveAspectRatio: 'xMidYMid slice',
                'data-layer': 'background',
                'data-bg-image': '1'
            });
            bgImg.classList.add('mo-bg-image');
            svg.appendChild(bgImg);
        } else {
            const bg = M.Decorators.render(decorKey, scene.background && scene.background.params,
                size.w, size.h, 'bg-' + scene.id);
            bg.setAttribute('data-layer', 'background');
            svg.appendChild(bg);
        }

        /* Calques : tri stable par zIndex croissant. */
        const layers = (Array.isArray(scene.layers) ? scene.layers : []).slice();
        layers.forEach((l, i) => { if (!Number.isFinite(Number(l.zIndex))) l.zIndex = i; });
        layers.sort((a, b) => Number(a.zIndex) - Number(b.zIndex));
        layers.forEach(layer => {
            try {
                svg.appendChild(renderLayer(plan, scene, layer, size));
            } catch (e) {
                /* Couche en erreur : repli visible, la scène reste jouable. */
                const bad = M.Components.fallback('⚠ ' + (layer.name || layer.type));
                bad.setAttribute('data-layer', layer.id);
                bad.setAttribute('data-error', '1');
                svg.appendChild(bad);
            }
        });
        return svg;
    }

    /* Construit une couche prête à être ajoutée à une scène (utilisé par le
       générateur de scènes à partir des `elements` du Directeur).
       v3.34 : `size` = cadre réel du plan (les ratios x,y 0..1 sont projetés
       sur le viewBox, plus de 1080×1920 codé en dur en 16:9). */
    function layerFromElement(elSpec, index, characters, size) {
        const Sch = M.Schema;
        const kind = String(elSpec.kind || 'shape');
        const fw = (size && Number(size.w) > 0) ? Number(size.w) : 1080;
        const fh = (size && Number(size.h) > 0) ? Number(size.h) : 1920;
        const x = Math.round((Number(elSpec.x) || 0.5) * fw);
        const y = Math.round((Number(elSpec.y) || 0.8) * fh);
        const base = {
            id: Sch.uid('lay'),
            name: String(elSpec.key || elSpec.note || kind).slice(0, 60),
            type: kind === 'character' ? 'character' : (kind === 'decor' ? 'decor' :
                (kind === 'text' ? 'text' : (kind === 'object' ? 'object' : 'shape'))),
            refId: null,
            visible: true,
            locked: false,
            zIndex: 10 + index,
            transform: {
                x: x, y: y,
                scale: num2(elSpec.scale, 1),
                rotation: 0, opacity: 1,
                anchor: kind === 'character' ? 'bottom-center' : 'center'
            },
            size: { w: 300, h: 300 },
            style: {},
            text: null,
            svgKey: String(elSpec.key || 'generic'),
            expression: null,
            pose: 'idle'
        };
        if (kind === 'character') {
            const byName = (characters || []).find(c => c && c.name === elSpec.key) ||
                (characters || [])[0] || null;
            if (byName) {
                base.refId = byName.id;
                base.name = byName.name;
                base.svgKey = 'character';
                base.size = { w: 260, h: 520 };
            } else {
                base.type = 'shape';
                base.svgKey = 'generic';
            }
        }
        if (kind === 'text') {
            /* note = contenu du texte, MAIS le prompt illustre avec « libre » :
               jamais ce placeholder à l'écran. Texte vide → couche ignorée. */
            let content = String(elSpec.text || elSpec.note || elSpec.key || '').trim();
            if (/^libre$/i.test(content)) content = String(elSpec.key || '').trim();
            if (!content) return null;
            base.text = {
                content: content.slice(0, 200),
                fontSize: 56, fontFamily: 'Inter, sans-serif', align: 'middle'
            };
            base.name = base.text.content.slice(0, 40);
        }
        return base;
    }

    function num2(v, fb) {
        const n = Number(v);
        return isFinite(n) && n > 0 ? n : fb;
    }

    /* Construit les couches d'UNE scène à partir des métadonnées du
       Directeur (`scene.elements`) + les dialogues en couches personnages.
       v3.34 : le décor (kind:'decor') est déjà peint par le fond de scène →
       jamais de boîte grise « city-day » par-dessus ; clé de composant
       inconnue → élément ignoré (le storyboard reste propre, sans replis
       disgracieux sur les erreurs de l'IA). */
    function buildSceneLayers(plan, scene) {
        const Sch = M.Schema;
        const layers = [];
        const sz = frame(plan);
        (scene.elements || []).forEach((e, i) => {
            if (!e || typeof e !== 'object') return;
            const kind = String(e.kind || '');
            const key = String(e.key || '');
            if (kind === 'decor') return; /* déjà dans le fond de scène */
            if ((kind === 'object' || kind === 'shape') &&
                M.Components && !M.Components.has(key)) return;
            const layer = layerFromElement(e, i, plan.characters, sz);
            if (layer) layers.push(layer);
        });
        /* Chaque personnage en dialogue devient une couche (s'il n'y est
           pas déjà via elements) ; s'il y est déjà, la réplique pilote
           son expression et son geste (celui qui parle s'exprime). */
        (scene.dialogue || []).forEach(line => {
            if (!line.characterId) return;
            const existing = layers.find(l => l.refId === line.characterId);
            if (existing) {
                if (line.expression) existing.expression = line.expression;
                if (line.gesture && line.gesture !== 'idle') existing.pose = line.gesture;
                return;
            }
            layers.push({
                id: Sch.uid('lay'),
                name: (plan.characters.find(c => c.id === line.characterId) || {}).name || 'Personnage',
                type: 'character',
                refId: line.characterId,
                visible: true, locked: false,
                zIndex: 30 + layers.length,
                transform: {
                    x: 540, y: 1500, scale: 1, rotation: 0, opacity: 1,
                    anchor: 'bottom-center'
                },
                size: { w: 260, h: 520 },
                style: {},
                text: null,
                svgKey: 'character',
                expression: line.expression || null,
                pose: line.gesture || 'idle'
            });
        });
        /* Un narrateur sans personnages : pas de couche forcée. */
        scene.layers = layers;
        return layers;
    }

    /* Reconstruit les couches d'une scène (édition Sprint 4 : un dialogue
       ou un élément change → la scène est régénérée à neuf). */
    function rebuildScene(plan, sceneRef) {
        let scene = null;
        if (typeof sceneRef === 'number') scene = plan.scenes[sceneRef];
        else if (typeof sceneRef === 'string') scene = plan.scenes.find(s => s.id === sceneRef);
        else scene = sceneRef;
        if (!scene) return null;
        buildSceneLayers(plan, scene);
        return scene;
    }

    /* Construit les couches de toutes les scènes (idempotent). */
    function buildLayers(plan) {
        plan.scenes.forEach(scene => {
            if (Array.isArray(scene.layers) && scene.layers.length) return;
            buildSceneLayers(plan, scene);
        });
        return plan;
    }

    M.SVGEngine = {
        NS, el, transformOf, frame, renderScene, renderLayer,
        layerFromElement, buildLayers, buildSceneLayers, rebuildScene, findCharacter
    };
})();
