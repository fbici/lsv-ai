/* Tests LSV Motion Studio (Sprints 2-3) — schéma, Directeur IA, moteur SVG,
   personnages, décors, composants, timeline/transitions/gestes, intégration
   sidebar + page motion/. Convention : check(label, cond, extra) — aucun
   réseau, fixtures JSON. */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const PROJECT = path.resolve(__dirname, '..');
const MOTION_DIR = path.join(PROJECT, 'motion');
const MOTION_HTML = path.join(MOTION_DIR, 'index.html');

/* ── Harness (patron studio.test.js) ─────────────────────────────────────── */
function prepare(html) {
    return html.replace(/<link[^>]*fonts\.(googleapis|gstatic)[^>]*>/g, '')
        .replace(/<link[^>]*Material\+Symbols[^>]*>/g, '')
        .replace(/<link rel="stylesheet"[^>]*>/g, '')
        .replace(/<link rel="icon"[^>]*>/g, '')
        .replace(/<link rel="apple-touch-icon"[^>]*>/g, '')
        .replace(/<link rel="preconnect"[^>]*>/g, '')
        .replace(/<script src="\.\.\/([^"]+)"[^>]*><\/script>/g, (m, rel) => {
            const p = path.join(PROJECT, rel);
            return fs.existsSync(p) ? '<script>' + fs.readFileSync(p, 'utf8') + '</script>' : '';
        })
        .replace(/<script src="\.\/([^"]+)"[^>]*><\/script>/g, (m, rel) => {
            const p = path.join(MOTION_DIR, rel);
            return fs.existsSync(p) ? '<script>' + fs.readFileSync(p, 'utf8') + '</script>' : '';
        });
}

async function load(html, url) {
    const vc = new VirtualConsole();
    const errors = [];
    vc.on('jsdomError', e => { if (!/Not implemented/.test(e.message)) errors.push('jsdomError: ' + e.message); });
    vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
    vc.on('warn', () => {});
    const dom = new JSDOM(html, {
        url: url || 'https://lsv.test/motion/',
        runScripts: 'dangerously',
        pretendToBeVisual: true,
        virtualConsole: vc
    });
    await new Promise(r => { if (dom.window.document.readyState === 'complete') return r(); dom.window.addEventListener('load', r); setTimeout(r, 4000); });
    await new Promise(r => setTimeout(r, 250));
    return { dom, errors };
}

const results = [];
function check(label, cond, extra) {
    results.push({ label, ok: !!cond });
    console.log((cond ? '  OK   ' : '  FAIL ') + label + (extra !== undefined ? '  [' + extra + ']' : ''));
}

/* Plan de démonstration minimal pour les tests unitaires (hors page). */
function fixtureRaw() {
    return {
        title: 'Plan test',
        logline: 'Une ligne.',
        characters: [
            { name: 'Kofi', description: 'test', palette: { skin: '#8d5524', hair: '#111111', primary: '#0d9488', secondary: '#0f172a' }, outfit: { type: 'casual', colors: { shirt: '#0d9488', pants: '#0f172a' } }, voiceGender: 'male' },
            { name: 'Awa', description: 'test', palette: { skin: '#c68642', hair: '#222222', primary: '#7c3aed', secondary: '#1e1b4b' }, outfit: { type: 'casual', colors: { shirt: '#a78bfa', pants: '#1e1b4b' } }, voiceGender: 'female' }
        ],
        scenes: [
            {
                title: 'Scène 1', durationHint: 6,
                background: { decor: 'city-day', params: {} },
                narration: 'Bonjour le monde.',
                dialogue: [{ character: 'Kofi', text: 'Je commence.', expression: 'determination', gesture: 'point' }],
                direction: 'rue',
                elements: [
                    { kind: 'character', key: 'Kofi', x: 0.5, y: 0.8, scale: 1 },
                    { kind: 'object', key: 'phone', x: 0.7, y: 0.6, scale: 1 },
                    { kind: 'shape', key: 'star', x: 0.3, y: 0.3, scale: 1 }
                ],
                animation: [], sound: [],
                transition: { in: 'fade', out: 'fade' }
            },
            {
                title: 'Scène 2', durationHint: 5,
                background: { decor: 'abstract', params: {} },
                narration: 'Fin.',
                dialogue: [],
                direction: 'abstract',
                elements: [{ kind: 'object', key: 'money', x: 0.5, y: 0.5, scale: 1 }],
                animation: [], sound: [],
                transition: { in: 'zoom', out: 'fade' }
            }
        ]
    };
}

/* ── Suite ──────────────────────────────────────────────────────────────── */
(async () => {
    /* jsdom local pour appeler les modules comme le ferait le navigateur. */
    const src = fs.readFileSync(MOTION_HTML, 'utf8');
    const page = await load(prepare(src));
    const w = page.dom.window;
    const M = w.LSVMotion;

    console.log('\n=== 1. INTÉGRATION LSV.ai ===');
    const appHtml = fs.readFileSync(path.join(PROJECT, 'index.html'), 'utf8');
    check('lien « Motion Studio » présent dans la sidebar', /href="\.\/motion\/"/.test(appHtml));
    check('le lien est une balise <a> (pas un onglet)', /<a[^>]*href="\.\/motion\/"/.test(appHtml));
    check('le lien porte la classe nav-ext', /class="nav-item nav-ext"[^>]*href="\.\/motion\/"/.test(appHtml));
    check('charge la config partagée', /<script src="\.\.\/shared\/config\.js">/.test(src));
    check('scripts motion dans l\'ordre déclaré',
        src.indexOf('./core/schema.js') < src.indexOf('./core/director.js') &&
        src.indexOf('./core/director.js') < src.indexOf('./svg/engine.js') &&
        src.indexOf('./svg/engine.js') < src.indexOf('./svg/components.js') &&
        src.indexOf('./svg/components.js') < src.indexOf('./svg/characters.js') &&
        src.indexOf('./svg/characters.js') < src.indexOf('./svg/decorators.js') &&
        src.indexOf('./svg/decorators.js') < src.indexOf('./main.js'));
    const motionFiles = [];
    (function walk(d) {
        fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
            const p = path.join(d, e.name);
            if (e.isDirectory()) walk(p);
            else motionFiles.push(p);
        });
    })(MOTION_DIR);
    check('aucun secret dans motion/', !motionFiles.some(f =>
        /sk-[a-zA-Z0-9]{10,}|eyJhbGciOi|Bearer [a-zA-Z0-9]{10,}/.test(fs.readFileSync(f, 'utf8'))));
    check('zéro erreur au chargement de la page motion/', page.errors.length === 0,
        page.errors.join(' | '));

    console.log('\n=== 2. SCHÉMA ===');
    const Sch = M.Schema;
    check('constantes présentes', Sch.FORMATS['9:16'] && Sch.EXPRESSIONS.length === 7 &&
        Sch.DECORS.length === 8 && Sch.GESTURES.length === 8);
    check('limites conformes au contrat', Sch.LIMITS.SCENES_MAX === 40 &&
        Sch.LIMITS.SCENE_MIN === 2 && Sch.LIMITS.SCENE_MAX === 30 &&
        Sch.LIMITS.DIALOGUE_MAX === 500);

    const planOk = M.Director.normalize(fixtureRaw(), null);
    const v1 = Sch.validatePlan(planOk);
    check('plan valide après normalisation', v1.ok, v1.errors.join(' | '));
    check('direction résolution 9:16 par défaut', planOk.direction.resolution.w === 1080 &&
        planOk.direction.resolution.h === 1920);
    check('ids générés', /^mo_prj_/.test(planOk.id) && planOk.scenes.every(s => /^mo_scn_/.test(s.id)));

    const vNoScene = Sch.validatePlan(Object.assign({}, planOk, { scenes: [] }));
    check('plan sans scène refusé', !vNoScene.ok && vNoScene.errors.some(e => /aucune scène/.test(e)));

    const longScene = JSON.parse(JSON.stringify(planOk));
    longScene.scenes[0].duration = 99;
    const vDur = Sch.validatePlan(longScene);
    check('durée hors limites refusée', !vDur.ok && vDur.errors.some(e => /durée/.test(e)));

    const dup = JSON.parse(JSON.stringify(planOk));
    dup.scenes[1].id = dup.scenes[0].id;
    check('id de scène dupliqué refusé', !Sch.validatePlan(dup).ok);

    const badChar = JSON.parse(JSON.stringify(planOk));
    badChar.scenes[0].dialogue[0].characterId = 'mo_chr_999';
    check('réplique vers personnage inconnu refusée', !Sch.validatePlan(badChar).ok);

    const badDecor = JSON.parse(JSON.stringify(planOk));
    badDecor.scenes[0].background.decor = 'montagne-inconnue';
    check('décor inconnu refusé', !Sch.validatePlan(badDecor).ok);

    const badExpr = JSON.parse(JSON.stringify(planOk));
    badExpr.scenes[0].dialogue[0].expression = 'heureux';
    check('expression hors enum refusée', !Sch.validatePlan(badExpr).ok);

    const emptyText = JSON.parse(JSON.stringify(planOk));
    emptyText.scenes[0].layers = [{ id: 'l1', type: 'text', transform: {} }];
    check('couche texte sans contenu refusée', !Sch.validatePlan(emptyText).ok);

    check('totalDuration = somme des scènes',
        Math.abs(Sch.totalDuration(planOk) - 11) < 0.001, Sch.totalDuration(planOk));

    console.log('\n=== 3. DIRECTEUR IA (normalisation, sans réseau) ===');
    const Dir = M.Director;
    const fenced = '```json\n' + JSON.stringify(fixtureRaw()) + '\n```';
    const parsed = Dir.extractJson(fenced);
    check('extraction JSON depuis un bloc markdown', parsed && parsed.title === 'Plan test');
    check('extraction JSON accolade manquante',
        Dir.extractJson('{"title":"x","scenes":[{"title":"s"}]') != null);

    const norm = Dir.normalize(fixtureRaw(), { format: '16:9', narration: 'narrator' });
    check('direction appliquée (16:9 + voix off)',
        norm.direction.format === '16:9' && norm.direction.narration === 'narrator' &&
        norm.direction.resolution.w === 1920);

    const messy = {
        title: 'X'.repeat(300),
        characters: [
            { name: 'Kofi' },                       /* sans palette → replis */
            { name: 'Kofi' },                       /* doublon de nom → ids distincts */
            { name: '  ' },                          /* sans nom → écarté */
            null
        ],
        scenes: [
            {
                title: 'S', durationHint: 999,       /* tronqué à SCENE_MAX */
                background: { decor: 'plage-inconnue' }, /* → abstract */
                dialogue: [{ character: 'Inconnu', text: 'Y', expression: 'zorglub', gesture: 'danser' }],
                elements: [{ kind: 'object', key: 'phone' }]
            },
            null, { title: '' }
        ]
    };
    const norm2 = Dir.normalize(messy, null);
    check('titre tronqué à la limite', norm2.name.length === Sch.LIMITS.TITLE_MAX);
    check('personnages sans nom écartés, ids uniques', norm2.characters.length === 2 &&
        norm2.characters[0].id !== norm2.characters[1].id);
    check('personnages sans palette → couleurs de repli', /^#/.test(norm2.characters[0].palette.skin));
    check('décor inconnu → abstract', norm2.scenes[0].background.decor === 'abstract');
    check('durationHint tronqué à 30 s', norm2.scenes[0].duration === 30);
    check('réplique sans personnage → characterId null, expression ramenée',
        norm2.scenes[0].dialogue[0].characterId === null &&
        norm2.scenes[0].dialogue[0].expression === 'determination' &&
        norm2.scenes[0].dialogue[0].gesture === 'idle');
    check('scène vide écartée (1 scène sur 3)', norm2.scenes.length === 1);

    let threw = null;
    try { Dir.normalize({ title: 'vide' }, null); } catch (e) { threw = e; }
    check('plan sans scène → exception explicite', threw && /Aucune scène/.test(threw.message));

    let threw2 = null;
    try { Dir.normalize(null, null); } catch (e) { threw2 = e; }
    check('réponse nulle → exception « illisible »', threw2 && /illisible/.test(threw2.message));

    w.localStorage.removeItem('lsv4_account');
    const genNoSession = await Dir.generate('une idée suffisamment longue pour passer', null)
        .then(() => null).catch(e => e);
    check('generate sans compte → erreur « Connexion requise »',
        genNoSession && /Connexion requise/.test(genNoSession.message), genNoSession && genNoSession.message);

    let shortErr = null;
    w.localStorage.setItem('lsv4_account', JSON.stringify({ access_token: 'jwt-test' }));
    await Dir.generate('court', null).catch(e => { shortErr = e; });
    w.localStorage.removeItem('lsv4_account');
    check('generate idée trop courte → erreur avant tout appel',
        shortErr && /8 caractères/.test(shortErr.message), shortErr && shortErr.message);

    console.log('\n=== 4. DEPUIS UN SCÉNARIO EXISTANT ===');
    const scen = {
        title: 'Scénario test',
        logline: 'Un libraire.',
        scenes: [
            { title: 'Découverte', description: 'Le libraire ouvre le livre magique.', prompt: 'librairie, lumière' },
            { title: 'Suite', description: 'Il montre le livre à son ami.', prompt: 'ami, étonnement' }
        ]
    };
    const fromScen = Dir.fromScenario(scen, { format: '1:1' });
    const vFs = Sch.validatePlan(fromScen);
    check('fromScenario → plan valide', vFs.ok, vFs.errors.join(' | '));
    check('fromScenario : 2 scènes, format 1:1, décor abstract',
        fromScen.scenes.length === 2 && fromScen.direction.format === '1:1' &&
        fromScen.scenes[0].background.decor === 'abstract');
    check('fromScenario : narration = description de scène',
        fromScen.scenes[0].narration === 'Le libraire ouvre le livre magique.');
    let fsErr = null;
    try { Dir.fromScenario({ title: 'x', scenes: [] }, null); } catch (e) { fsErr = e; }
    check('fromScenario vide → exception', fsErr && /Scénario vide/.test(fsErr.message));

    console.log('\n=== 5. MOTEUR SVG ===');
    const Eng = M.SVGEngine;
    Eng.buildLayers(planOk);
    const svg1 = Eng.renderScene(planOk, 0);
    check('renderScene renvoie un SVG', svg1 && svg1.namespaceURI === Eng.NS);
    check('viewBox = résolution du projet', svg1.getAttribute('viewBox') === '0 0 1080 1920',
        svg1.getAttribute('viewBox'));
    check('aria-label = titre de scène', svg1.getAttribute('aria-label') === 'Scène 1');
    check('classe lsv-motion-scene', svg1.classList.contains('lsv-motion-scene'));
    check('décor de fond présent', !!svg1.querySelector('[data-decor]'));
    check('couches du plan présentes (3)', svg1.querySelectorAll('[data-layer]').length >= 3,
        svg1.querySelectorAll('[data-layer]').length);

    const ids = Array.from(svg1.querySelectorAll('[id]')).map(n => n.id);
    check('ids uniques dans le SVG', new Set(ids).size === ids.length, ids.length + ' ids');

    const kofiLayer = svg1.querySelector('[data-character]');
    check('personnage rendu avec data-character', !!kofiLayer &&
        kofiLayer.getAttribute('data-character') === planOk.characters[0].id);
    check('personnage : expression et pose exposées',
        kofiLayer && kofiLayer.getAttribute('data-expression') === 'determination' &&
        kofiLayer.getAttribute('data-pose') === 'point');

    const phone = svg1.querySelector('[data-comp="phone"]');
    check('objet phone rendu via composant', !!phone);

    const star = svg1.querySelector('[data-comp="star"]');
    check('forme star rendue', !!star);

    /* Couches : visibilité, zIndex, transform. */
    const withHidden = JSON.parse(JSON.stringify(planOk));
    Eng.buildLayers(withHidden);
    withHidden.scenes[0].layers[0].visible = false;
    const svgH = Eng.renderScene(withHidden, 0);
    check('couche invisible → display:none',
        svgH.querySelector('[data-layer="' + withHidden.scenes[0].layers[0].id + '"]')
            .getAttribute('display') === 'none');

    const reordered = JSON.parse(JSON.stringify(planOk));
    Eng.buildLayers(reordered);
    reordered.scenes[0].layers.forEach((l, i) => { l.zIndex = 100 - i * 10; });
    const svgZ = Eng.renderScene(reordered, 0);
    const layerEls = Array.from(svgZ.querySelectorAll('[data-layer]'))
        .filter(n => n.getAttribute('data-layer') !== 'background');
    const zVals = layerEls.map(n => {
        const id = n.getAttribute('data-layer');
        return reordered.scenes[0].layers.find(l => l.id === id).zIndex;
    });
    check('couches triées par zIndex croissant',
        zVals.every((v, i) => i === 0 || zVals[i - 1] <= v), zVals.join(','));

    const moved = JSON.parse(JSON.stringify(planOk));
    Eng.buildLayers(moved);
    moved.scenes[0].layers[0].transform.x = 123;
    moved.scenes[0].layers[0].transform.y = 456;
    const svgT = Eng.renderScene(moved, 0);
    check('transform de couche appliquée (translate 123,456)',
        /translate\(123,456\)/.test(svgT.querySelector('[data-layer="' +
            moved.scenes[0].layers[0].id + '"]').getAttribute('transform')));

    const txt = JSON.parse(JSON.stringify(planOk));
    Eng.buildLayers(txt);
    txt.scenes[0].layers.push({
        id: 'txt1', type: 'text', visible: true, zIndex: 99,
        transform: { x: 540, y: 300, scale: 1, rotation: 0, opacity: 1, anchor: 'center' },
        text: { content: 'Bonjour !', fontSize: 80, align: 'middle' },
        style: { fill: '#ffffff' }, size: { w: 600, h: 100 }
    });
    const svgTxt = Eng.renderScene(txt, 0);
    const textNode = svgTxt.querySelector('text');
    check('couche texte rendue avec son contenu',
        !!textNode && textNode.textContent === 'Bonjour !');

    const missing = JSON.parse(JSON.stringify(planOk));
    Eng.buildLayers(missing);
    missing.scenes[0].layers[0].refId = 'mo_chr_404';
    const svgMiss = Eng.renderScene(missing, 0);
    check('personnage absent → silhouette de repli visible',
        !!svgMiss.querySelector('[data-comp="generic"]'));

    check('buildLayers : dialogues → couches personnages',
        planOk.scenes[0].layers.some(l => l.type === 'character' && l.refId === 'mo_chr_1'));
    check('buildLayers idempotent (2e appel sans écrasement)',
        (() => {
            const before = planOk.scenes[0].layers.length;
            Eng.buildLayers(planOk);
            return planOk.scenes[0].layers.length === before;
        })());

    let sceneErr = null;
    try { Eng.renderScene(planOk, 42); } catch (e) { sceneErr = e; }
    check('scène inconnue → exception explicite', sceneErr && /introuvable/.test(sceneErr.message));

    console.log('\n=== 6. PERSONNAGES ===');
    const Ch = M.Characters;
    const kofi = planOk.characters[0];
    const gA = Ch.render(kofi, null);
    const gB = Ch.render(kofi, { expression: 'joy', pose: 'walk' });
    check('rendu stable : mêmes couleurs deux fois',
        gA.outerHTML === Ch.render(kofi, null).outerHTML);
    check('couleurs du modèle appliquées (peau, tenue)',
        gA.outerHTML.indexOf('#8d5524') >= 0 && gA.outerHTML.indexOf('#0d9488') >= 0);
    check('expression différente → visage différent',
        gA.getAttribute('data-expression') === 'determination' &&
        gB.getAttribute('data-expression') === 'joy' &&
        gA.querySelector('[data-face]').outerHTML !== gB.querySelector('[data-face]').outerHTML);
    check('pose walk appliquée (data-pose)', gB.getAttribute('data-pose') === 'walk');
    check('pose inconnue → ramenée à idle',
        Ch.render(kofi, { pose: 'danser' }).getAttribute('data-pose') === 'idle');
    check('pose inconnue ramenée à idle (membres identiques)',
        Ch.limbPose('danser').legL === Ch.limbPose('idle').legL);
    check('expressions enum toutes rendables',
        Sch.EXPRESSIONS.every(e => !!Ch.render(kofi, { expression: e }).querySelector('[data-face="' + e + '"]')));
    check('coiffure stable pour un même id (hash)',
        Ch.hairStyleFor('mo_chr_1') === Ch.hairStyleFor('mo_chr_1'));
    check('personnages différents → coiffures possibles différentes (fonction totale)',
        [0, 1, 2, 3].indexOf(Ch.hairStyleFor('mo_chr_2')) >= 0);
    const gAwa = Ch.render(planOk.characters[1], null);
    check('Awa : palette distincte de Kofi',
        gAwa.outerHTML.indexOf('#a78bfa') >= 0 && gAwa.outerHTML.indexOf('#c68642') >= 0 &&
        gAwa.outerHTML.indexOf('#8d5524') < 0);

    console.log('\n=== 7. DÉCORS ===');
    const Dec = M.Decorators;
    check('8 décors du contrat', Dec.keys().length === 8 &&
        Sch.DECORS.every(d => Dec.keys().indexOf(d) >= 0));
    Sch.DECORS.forEach(d => {
        const node = Dec.render(d, {}, 1080, 1920, 'uid-test');
        const kids = node.querySelectorAll('*').length;
        check('décor ' + d + ' non vide (' + kids + ' nœuds)', kids >= 6);
    });
    const d1 = Dec.render('city-day', {}, 1080, 1920, 'scene-a');
    const d2 = Dec.render('city-day', {}, 1080, 1920, 'scene-b');
    check('ids de dégradés préfixés par uid (pas de collision)',
        d1.querySelector('[id]').id !== d2.querySelector('[id]').id &&
        d1.querySelector('[id]').id.indexOf('scene-a') === 0);
    check('décor inconnu → repli abstract',
        Dec.render('plage', {}, 1080, 1920, 'u').getAttribute('data-decor') === 'abstract');

    console.log('\n=== 8. COMPOSANTS ===');
    const Comp = M.Components;
    ['phone', 'laptop', 'cup', 'book', 'bulb', 'clock', 'chair', 'table', 'box',
        'bag', 'car', 'door', 'sign', 'plant', 'money', 'ball',
        'building-shop', 'building-tall', 'rect-soft', 'circle', 'star', 'arrow'
    ].forEach(k => check('composant connu : ' + k, Comp.has(k)));
    const unknown = Comp.render({ svgKey: 'teleporteur', name: 'inconnu' });
    check('clé inconnue → repli generic avec libellé',
        unknown.getAttribute('data-comp') === 'generic' &&
        unknown.textContent.indexOf('inconnu') >= 0);
    check('tailles naturelles positives',
        Comp.sizeOf('phone').w > 0 && Comp.sizeOf('unknown-key').h > 0);
    check('fallback lisible', Comp.fallback('x').querySelector('text').textContent === 'x');

    console.log('\n=== 9. PAGE MOTION (rendu réel) ===');
    check('la page affiche le plan de démonstration',
        !!w.document.querySelector('#mo-stage svg.lsv-motion-scene'));
    check('titre du plan visible', w.document.getElementById('mo-plan-title').textContent.length > 0);
    check('3 scènes listées', w.document.querySelectorAll('.mo-scene-item').length === 3,
        w.document.querySelectorAll('.mo-scene-item').length);
    check('personnages en chips', w.document.querySelectorAll('.mo-char-chip').length === 2);
    check('compteur de scènes à jour', w.document.getElementById('mo-scene-count').textContent === '3');
    check('scène active = scène 1', w.document.querySelector('.mo-scene-item.active') &&
        w.document.querySelector('.mo-scene-item.active').getAttribute('data-scene-index') === '0');
    check('barre de scène renseignée', /Scène 1/.test(w.document.getElementById('mo-stage-label').textContent));
    check('journal : moteur prêt', /Moteur SVG prêt/.test(w.document.getElementById('mo-log').textContent));
    check('journal : plan chargé (ok)', !!w.document.querySelector('.mo-log-line.ok'));

    /* Clic scène 2 → l'emplacement actif bascule */
    const btn2 = w.document.querySelector('.mo-scene-item[data-scene-index="1"]');
    btn2.dispatchEvent(new w.Event('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 50));
    check('clic scène 2 → emplacement actif = scène 2',
        w.document.querySelector('#mo-stage .mo-scene-slot.active svg').getAttribute('data-scene') === 'mo_scn_2');
    check('scène 2 : décor market',
        !!w.document.querySelector('#mo-stage svg [data-decor="market"]'));
    check('active basculée sur scène 2',
        w.document.querySelector('.mo-scene-item.active').getAttribute('data-scene-index') === '1');

    /* Bouton démonstration recharge proprement */
    w.document.getElementById('mo-demo').dispatchEvent(new w.Event('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 50));
    check('recharge démonstration → scène 1 de nouveau',
        w.document.querySelector('#mo-stage .mo-scene-slot.active svg').getAttribute('data-scene') === 'mo_scn_1');

    check('toujours zéro erreur console sur la page', page.errors.length === 0,
        page.errors.join(' | '));

    /* ════════════════════════════════════════════════════════════════════ */
    console.log('\n=== 10. TIMELINE & ANIMATION (Sprint 3) ===');

    /* GSAP vendorisé (fichier local, jamais de CDN) */
    check('GSAP vendorisé et chargé', typeof w.gsap !== 'undefined' &&
        /^3\./.test(String(w.gsap.version)), w.gsap && w.gsap.version);

    /* ── Timeline (logique pure) ── */
    const Tl = M.Timeline;
    const tl = Tl.create(planOk);
    check('segments = une par scène (2)', tl.segments.length === 2, tl.segments.length);
    check('durée = totalDuration du plan',
        Math.abs(tl.duration - Sch.totalDuration(planOk)) < 1e-9, tl.duration);
    check('sceneAt aux bornes',
        tl.sceneAt(0) === 0 &&
        tl.sceneAt(tl.segments[1].start) === 1 &&
        tl.sceneAt(tl.duration) === 1 &&
        tl.sceneAt(-4) === 0 && tl.sceneAt(9999) === 1);
    tl.seek(tl.duration / 2);
    check('progress à mi-parcours', Math.abs(tl.progress() - 0.5) < 1e-9, tl.progress());
    check('seek borné [0 · durée]',
        (tl.seek(-5), tl.time === 0) && (tl.seek(999), tl.time === tl.duration));
    tl.seek(0);
    check('tick n\'avance pas en pause', (tl.tick(2), tl.time === 0));
    tl.play();
    check('lecture → playing', tl.playing === true);
    check('tick(dt) avance le temps', (tl.tick(1.5), Math.abs(tl.time - 1.5) < 1e-9), tl.time);
    const sceneEvents = [];
    tl.on('scene', i => sceneEvents.push(i));
    tl.seek(tl.segments[1].start + 0.5);
    check('événement scene au franchissement', sceneEvents.indexOf(1) >= 0,
        JSON.stringify(sceneEvents));
    tl.pause();
    check('pause → playing false', tl.playing === false);
    tl.loop = true;
    tl.play();
    tl.seek(tl.duration - 0.05);
    tl.tick(0.2);
    check('boucle replie le temps sans arrêter',
        tl.playing === true && tl.time < tl.duration && tl.time >= 0, tl.time);
    tl.pause();
    tl.loop = false;
    tl.play();
    tl.seek(tl.duration - 0.01);
    tl.tick(0.5);
    check('fin de course → arrêt en fin + playing false',
        tl.playing === false && tl.time === tl.duration, tl.time);
    check('formatTime mm:ss', Tl.formatTime(0) === '0:00' && Tl.formatTime(65) === '1:05' &&
        Tl.formatTime(599) === '9:59');
    tl.destroy();
    check('destroy en arrêt', tl.playing === false);

    /* ── Transitions ── */
    const Tr = M.Transitions;
    ['fade', 'slide-left', 'slide-right', 'zoom', 'cut'].forEach(n =>
        check('transition déclarée : ' + n, Tr.has(n)));
    check('transition inconnue refusée', !Tr.has('dissolve-3d'));
    check('cut → aucun tween', Tr.describe('cut', 'in') === null);
    const fadeSpec = Tr.describe('fade', 'in');
    check('fondu d\'entrée : opacité 0 → 1',
        !!fadeSpec && fadeSpec.from.opacity === 0 && fadeSpec.to.opacity === 1);
    const fadeOut = Tr.describe('fade', 'out');
    check('fondu de sortie : opacité → 0', !!fadeOut && fadeOut.to.opacity === 0);
    const slotDiv = w.document.createElement('div');
    check('apply cut = instantané (null + visible)',
        Tr.apply('cut', slotDiv, 'in') === null && slotDiv.style.opacity === '1');
    const fadeTw = Tr.apply('fade', slotDiv, 'in', { paused: true });
    check('apply fade crée un tween GSAP (0,6 s)',
        !!fadeTw && typeof fadeTw.duration === 'function' &&
        Math.abs(fadeTw.duration() - 0.6) < 0.01);
    if (fadeTw) fadeTw.kill();
    slotDiv.style.opacity = '';
    check('apply sans cible → null', Tr.apply('fade', null, 'in') === null);

    /* ── Gestes & entrées ── */
    const Gest = M.Gestures;
    ['fade-up', 'fade-in', 'pop', 'bounce', 'slide-left', 'slide-right', 'spin',
        'talk', 'point', 'react', 'idle'
    ].forEach(n => check('preset de geste : ' + n, Gest.has(n)));
    check('presetFor : effets explicites du plan',
        Gest.presetFor({ kind: 'enter', effect: 'bounce' }) === 'bounce' &&
        Gest.presetFor({ kind: 'gesture', effect: 'talk' }) === 'talk');
    check('presetFor : replis par type',
        Gest.presetFor({ kind: 'enter', effect: 'zzz' }) === 'fade-up' &&
        Gest.presetFor({ kind: 'gesture' }) === 'talk' &&
        Gest.presetFor(null) === 'fade-in');
    const svgSlot0 = w.document.querySelector('.mo-scene-slot[data-scene-slot="0"] svg');
    const scene0 = M.App.state.plan.scenes[0];
    check('ancre .mo-anim dans les couches',
        svgSlot0.querySelectorAll('[data-layer] .mo-anim').length >= 3,
        svgSlot0.querySelectorAll('[data-layer] .mo-anim').length);
    const kofiTarget = Gest.resolveTarget(svgSlot0, scene0, 'Kofi');
    check('cible Kofi résolue (ancre .mo-anim)',
        !!kofiTarget && kofiTarget.classList.contains('mo-anim'));
    check('cible absente → null', Gest.resolveTarget(svgSlot0, scene0, 'Ghost') === null);
    const gTw = Gest.apply(kofiTarget, 'fade-up', { paused: true });
    check('apply geste → tween GSAP', !!gTw && typeof gTw.duration === 'function');
    if (gTw) gTw.kill();
    const sceneTweens = Gest.playScene(svgSlot0, scene0, { paused: true });
    check('playScene joue les entrées de la scène',
        sceneTweens.length === scene0.animation.length && sceneTweens.length >= 1,
        sceneTweens.length + '/' + scene0.animation.length);
    sceneTweens.forEach(t => t.kill());

    /* ── Transport (page réelle) ── */
    const App = M.App;
    check('contrôles de transport présents',
        ['mo-play', 'mo-stop', 'mo-seek', 'mo-time', 'mo-loop'].every(id =>
            !!w.document.getElementById(id)));
    const seekEl = w.document.getElementById('mo-seek');
    check('scrubber borné à la durée du plan',
        Math.abs(Number(seekEl.getAttribute('max')) - App.state.tl.duration) < 0.01,
        seekEl.getAttribute('max'));
    check('compteur au format mm:ss / mm:ss',
        /^\d+:\d{2} \/ \d+:\d{2}$/.test(w.document.getElementById('mo-time').textContent),
        w.document.getElementById('mo-time').textContent);
    check('un seul emplacement de scène actif',
        w.document.querySelectorAll('.mo-scene-slot.active').length === 1);
    check('trois emplacements rendus (scènes empilées)',
        w.document.querySelectorAll('.mo-scene-slot').length === 3,
        w.document.querySelectorAll('.mo-scene-slot').length);
    const playBtn = w.document.getElementById('mo-play');
    playBtn.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('bouton lecture → playing', App.state.tl.playing === true);
    check('icône bascule sur pause',
        w.document.getElementById('mo-play-icon').textContent === 'pause');
    playBtn.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('bouton pause → playing false', App.state.tl.playing === false);
    seekEl.value = String(App.state.tl.segments[1].start + 0.5);
    seekEl.dispatchEvent(new w.Event('input', { bubbles: true }));
    check('scrub → scène 2 active',
        App.state.sceneIndex === 1 &&
        w.document.querySelector('.mo-scene-slot.active').getAttribute('data-scene-slot') === '1',
        App.state.sceneIndex);
    w.document.getElementById('mo-stop').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('stop → temps 0 et scène 1', App.state.tl.time === 0 && App.state.sceneIndex === 0);
    check('zéro erreur console après la section animation', page.errors.length === 0,
        page.errors.join(' | '));

    /* ════════════════════════════════════════════════════════════════════ */
    console.log('\n=== 11. ÉDITION & SAUVEGARDE (Sprint 4) ===');
    const App4 = M.App;

    /* Modules chargés */
    check('modules d\'édition exposés',
        ['HistoryManager', 'ProjectStorage', 'ScenesPanel', 'PropertiesPanel',
            'CharactersPanel', 'TimelineView'
        ].every(k => !!M[k]));

    /* ── History Manager (unit) ── */
    const Hist = M.HistoryManager;
    const hm = Hist.create(3);
    hm.seed({ v: 1 });
    check('seed : ni annuler ni rétablir', !hm.canUndo && !hm.canRedo);
    hm.record({ v: 2 });
    hm.record({ v: 3 });
    check('record : annuler disponible, rétablir non', hm.canUndo && !hm.canRedo);
    const u1 = hm.undo();
    check('undo revient à l\'état précédent', !!u1 && u1.v === 2 && hm.canRedo);
    const u2 = hm.undo();
    check('undo jusqu\'à la racine', !!u2 && u2.v === 1 && !hm.canUndo);
    check('undo à vide → null', hm.undo() === null);
    const r1 = hm.redo();
    check('redo rétablit', !!r1 && r1.v === 2 && hm.canUndo);
    const hm2 = Hist.create(2);
    hm2.seed({ v: 0 });
    [1, 2, 3, 4].forEach(v => hm2.record({ v }));
    check('pile d\'annulation bornée', hm2.depth === 2, hm2.depth);
    hm2.undo();
    hm2.undo();
    const rr = [hm2.redo(), hm2.redo(), hm2.redo()];
    check('redo aboutit puis rend null à vide',
        !!rr[0] && rr[0].v === 3 && !!rr[1] && rr[1].v === 4 && rr[2] === null);

    /* ── Project Storage (unit) ── */
    const St = M.ProjectStorage;
    const basePlan = App4.state.plan;
    St.remove(basePlan.id);
    const saved = St.save(basePlan);
    check('save renvoie une entrée', !!saved.id && saved.scenes === 3,
        JSON.stringify(saved));
    check('list contient le projet', St.list().some(e => e.id === saved.id));
    const roundtrip = St.load(saved.id);
    check('aller-retour JSON sans perte de champs',
        !!roundtrip && JSON.stringify(roundtrip) === JSON.stringify(basePlan));
    check('load inexistant → null', St.load('mo_prj_inexistant') === null);
    const json = St.exportJson(basePlan);
    check('exportJson réimportable', St.importJson(json).id === basePlan.id);
    check('importJson refuse du JSON cassé', (() => {
        try { St.importJson('{oops'); return false; }
        catch (e) { return /illisible/.test(e.message); }
    })());
    check('importJson refuse un plan invalide', (() => {
        try { St.importJson('{"title":"x"}'); return false; }
        catch (e) { return /invalide/.test(e.message); }
    })());
    check('remove supprime l\'entrée',
        St.remove(saved.id) && !St.list().some(e => e.id === saved.id));

    /* ── ScenesPanel (unit) ── */
    const Sp = M.ScenesPanel;
    const p2 = JSON.parse(JSON.stringify(basePlan));
    const added = Sp.addAfter(p2, 0);
    check('addAfter insère après l\'index',
        p2.scenes.length === 4 && p2.scenes[1].id === added.id);
    const vp2 = M.Schema.validatePlan(p2);
    check('plan avec nouvelle scène toujours valide', vp2.ok, vp2.errors.join(' | '));
    check('removeAt refuse la dernière scène', (() => {
        const p3 = JSON.parse(JSON.stringify(p2));
        while (p3.scenes.length > 1) Sp.removeAt(p3, 0);
        return Sp.removeAt(p3, 0) === false && p3.scenes.length === 1;
    })());
    check('move réordonne', (() => {
        const p4 = JSON.parse(JSON.stringify(p2));
        const first = p4.scenes[0].id;
        const ok = Sp.move(p4, 0, 2);
        return ok && p4.scenes[2].id === first && p4.scenes[0].id !== first;
    })());
    check('move hors limites refusé', !Sp.move(JSON.parse(JSON.stringify(p2)), 0, 99));

    /* ── rebuildScene : la réplique pilote la couche ── */
    planOk.scenes[0].dialogue[0].gesture = 'talk';
    M.SVGEngine.rebuildScene(planOk, 0);
    check('rebuildScene applique le geste de la réplique',
        planOk.scenes[0].layers.some(l => l.pose === 'talk'));

    /* ── Structure de la page ── */
    check('panneaux d\'édition présents',
        ['mo-props-body', 'mo-chars-list', 'mo-char-add', 'mo-tl-track',
            'mo-tl-playhead', 'mo-save', 'mo-projects', 'mo-export', 'mo-import',
            'mo-undo', 'mo-redo', 'mo-scene-add', 'mo-scene-up', 'mo-scene-down',
            'mo-scene-del'
        ].every(id => !!w.document.getElementById(id)));
    check('badge du sprint 4', /Sprint 4/.test(w.document.querySelector('.mo-badge').textContent));
    check('scripts d\'édition chargés avant main.js',
        src.indexOf('./core/history-manager.js') < src.indexOf('./main.js') &&
        src.indexOf('./storage/project-storage.js') < src.indexOf('./main.js') &&
        src.indexOf('./ui/scenes-panel.js') < src.indexOf('./main.js') &&
        src.indexOf('./ui/timeline-view.js') < src.indexOf('./main.js'));

    /* ── Timeline (vue) ── */
    check('trois segments de timeline',
        w.document.querySelectorAll('.mo-tl-seg').length === 3,
        w.document.querySelectorAll('.mo-tl-seg').length);
    check('segment actif unique',
        w.document.querySelectorAll('.mo-tl-seg.active').length === 1);
    const segEls = Array.from(w.document.querySelectorAll('.mo-tl-seg'));
    const segSum = segEls.reduce((a, s) => a + parseFloat(s.style.flexBasis || '0'), 0);
    check('segments proportionnels (somme = 100 %)',
        Math.abs(segSum - 100) < 0.5, segSum.toFixed(2));

    /* ── Sélection de couche + édition ── */
    const layerEl = w.document.querySelector(
        '.mo-scene-slot.active svg [data-layer]:not([data-layer="background"])');
    check('couche cliquable présente', !!layerEl);
    layerEl.dispatchEvent(new w.Event('click', { bubbles: true }));
    const propsBody = w.document.getElementById('mo-props-body');
    check('clic couche → section Couche affichée',
        !!propsBody.querySelector('.pr-layer-name') &&
        /Couche/.test(propsBody.textContent));
    const selId = App4.state.selectedLayerId;
    check('sélection mémorisée', !!selId);
    const origX = M.PropertiesPanel.findLayer(App4.state.plan, selId).transform.x;
    const xInput = w.document.getElementById('pr-x');
    check('champ X présent et renseigné', !!xInput && Number(xInput.value) === origX,
        xInput && xInput.value);
    xInput.value = '321';
    xInput.dispatchEvent(new w.Event('change', { bubbles: true }));
    const layerAfter = M.PropertiesPanel.findLayer(App4.state.plan, selId);
    check('position X modifiée dans le plan', layerAfter && layerAfter.transform.x === 321,
        layerAfter && layerAfter.transform.x);
    check('annuler disponible après édition',
        !w.document.getElementById('mo-undo').disabled);
    w.document.getElementById('mo-undo').dispatchEvent(new w.Event('click', { bubbles: true }));
    const layerUndo = M.PropertiesPanel.findLayer(App4.state.plan, selId);
    check('undo restaure la position d\'origine',
        !!layerUndo && layerUndo.transform.x === origX, layerUndo && layerUndo.transform.x);
    w.document.getElementById('mo-redo').dispatchEvent(new w.Event('click', { bubbles: true }));
    const layerRedo = M.PropertiesPanel.findLayer(App4.state.plan, selId);
    check('redo réapplique la modification',
        !!layerRedo && layerRedo.transform.x === 321, layerRedo && layerRedo.transform.x);

    /* ── Édition d'une réplique (scène 2) ── */
    w.document.querySelector('.mo-scene-item[data-scene-index="1"]')
        .dispatchEvent(new w.Event('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 30));
    const dlgTexts = propsBody.querySelectorAll('.pr-dlg-text');
    check('répliques de la scène 2 affichées', dlgTexts.length === 2, dlgTexts.length);
    const originalText = App4.state.plan.scenes[1].dialogue[0].text;
    if (dlgTexts[0]) {
        dlgTexts[0].value = 'Texte modifié par le test.';
        dlgTexts[0].dispatchEvent(new w.Event('change', { bubbles: true }));
    }
    check('réplique éditée dans le plan',
        App4.state.plan.scenes[1].dialogue[0].text === 'Texte modifié par le test.',
        App4.state.plan.scenes[1].dialogue[0].text);
    w.document.getElementById('mo-undo').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('undo restaure le texte de la réplique',
        App4.state.plan.scenes[1].dialogue[0].text === originalText,
        App4.state.plan.scenes[1].dialogue[0].text);

    /* ── Outils scènes ── */
    w.document.getElementById('mo-scene-add').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('ajout → 4 scènes et liste à jour',
        App4.state.plan.scenes.length === 4 &&
        w.document.querySelectorAll('.mo-scene-item').length === 4);
    check('scène insérée après l\'active et sélectionnée',
        App4.state.plan.scenes[App4.state.sceneIndex].title === 'Nouvelle scène' &&
        App4.state.sceneIndex === 2, App4.state.sceneIndex);
    w.document.getElementById('mo-scene-up').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('montée → la nouvelle scène est en index 1',
        App4.state.plan.scenes[1].title === 'Nouvelle scène' &&
        App4.state.sceneIndex === 1, App4.state.sceneIndex);
    w.document.getElementById('mo-scene-down').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('descente → retour en index 2',
        App4.state.plan.scenes[2].title === 'Nouvelle scène' &&
        App4.state.sceneIndex === 2, App4.state.sceneIndex);
    w.document.getElementById('mo-scene-del').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('suppression → 3 scènes', App4.state.plan.scenes.length === 3,
        App4.state.plan.scenes.length);

    /* ── Personnages ── */
    check('deux lignes de personnages',
        w.document.querySelectorAll('.pr-char-row').length === 2,
        w.document.querySelectorAll('.pr-char-row').length);
    const nameInput = w.document.querySelector('.pr-char-name');
    nameInput.value = 'Kofi Édité';
    nameInput.dispatchEvent(new w.Event('change', { bubbles: true }));
    check('renommage appliqué au plan',
        App4.state.plan.characters[0].name === 'Kofi Édité');
    check('chips du plan mise à jour',
        /Kofi Édité/.test(w.document.getElementById('mo-chars').textContent));
    w.document.getElementById('mo-undo').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('undo restaure le nom du personnage',
        App4.state.plan.characters[0].name === 'Kofi');
    w.document.getElementById('mo-char-add').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('ajout de personnage → 3',
        App4.state.plan.characters.length === 3 &&
        w.document.querySelectorAll('.pr-char-row').length === 3);
    w.document.querySelectorAll('.pr-char-del')[2]
        .dispatchEvent(new w.Event('click', { bubbles: true }));
    check('suppression de personnage → 2',
        App4.state.plan.characters.length === 2);

    /* ── Sauvegarde bouton ── */
    St.remove(App4.state.plan.id);
    w.document.getElementById('mo-save').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('bouton Enregistrer → entrée en liste',
        St.list().some(e => e.id === App4.state.plan.id));
    check('selecteur de projets renseigné',
        w.document.getElementById('mo-projects').options.length >= 2);
    check('journal signale la sauvegarde', /enregistré/.test(
        w.document.getElementById('mo-log').textContent));
    St.remove(App4.state.plan.id);

    /* Retour à la démo pour état propre */
    w.document.getElementById('mo-demo').dispatchEvent(new w.Event('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 30));
    check('recharge démo après édition → 3 scènes',
        App4.state.plan.scenes.length === 3);
    check('annuler/rétablir réinitialisés au chargement',
        w.document.getElementById('mo-undo').disabled &&
        w.document.getElementById('mo-redo').disabled);

    check('zéro erreur console après la section édition', page.errors.length === 0,
        page.errors.join(' | '));

    /* ── Bilan ── */
    const fails = results.filter(r => !r.ok);
    console.log('\n' + results.length + ' tests, ' + (results.length - fails.length) +
        ' OK, ' + fails.length + ' ÉCHEC(S)');
    if (fails.length) {
        fails.forEach(f => console.log('  FAIL ' + f.label + '  [' + f.extra + ']'));
        process.exitCode = 1;
    }
})();
