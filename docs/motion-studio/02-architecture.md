# LSV Motion Studio — Architecture technique (Sprint 1)

## 1. Principes

1. **Module indépendant** : sous-application `motion/` (patron éprouvé de
   `studio/`). Aucun script du frontend principal n'est modifié, l'ordre
   verrouillé est préservé, la non-régression est neutre.
2. **Réutiliser, ne pas reconstruire** : passerelle IA, quotas, auth,
   scénarios/Storyboard, détection de capacités, AudioMixer, export
   MediaRecorder (cf. `01-audit.md` §5-7).
3. **Contrats de données stricts** : le Directeur IA répond un JSON validé
   et normalisé (jamais de texte libre exploité à la volée).
4. **Le temps vient de l'audio** : les durées de scènes sont fixées par les
   durées **réelles** des pistes vocales mesurées au chargement — jamais
   estimées à partir du nombre de caractères.
5. **Zéro secret côté client** ; toutes les générations passent par
   `lsv-gateway` avec les en-têtes d'auth existants.

## 2. Arborescence des nouveaux modules

```
motion/
├── index.html              # Entrée (scripts locaux, ordre défini ci-dessous)
├── main.js                 # Amorçage : état global, vues, raccourcis
├── motion.css              # Identité LSV.ai (variables partagées + styles motion)
├── vendor/
│   └── gsap.min.js         # GSAP 3 vendorisé (UMD, licence libre, aucune CDN)
├── core/
│   ├── schema.js           # Modèles + validation du plan de production
│   ├── director.js         # Directeur IA (appel passerelle, JSON strict)
│   ├── project-model.js    # MotionProject : CRUD, durations, sérialisation
│   └── history-manager.js  # Annuler/rétablir (patron studio)
├── svg/
│   ├── engine.js           # Rendu plan → DOM SVG (calques, coordonnées, ids)
│   ├── components.js       # Formes réutilisables (bâtiments, objets, textes…)
│   ├── characters.js       # Squelettes, expressions, poses, gestes
│   └── decorators.js       # Décors : intérieur, ville, nature, studio…
├── anim/
│   ├── timeline.js         # Timeline maître + timelines par scène (GSAP)
│   ├── transitions.js      # Fondu, glissement, zoom, coupe…
│   └── gestures.js         # Marche, parole, réaction, gestuelle…
├── audio/
│   ├── voice-service.js    # ABSTRACTION TTS (fournisseur interchangeable)
│   ├── narrator.js         # Mode A : voix off unique
│   ├── dialogue.js         # Mode B : répliques multi-personnages
│   ├── audio-mixer.js      # Pistes, volumes, fondus, mixage (patron studio)
│   └── subtitles.js        # Sous-titres synchronisés (classiques + réseaux sociaux)
├── render/
│   ├── capability.js       # Détection honnête (MediaRecorder, codecs, capture)
│   ├── svg-to-canvas.js    # Rendu déterministe d'un instant t sur canvas
│   └── exporter.js         # Export MP4/WebM (captureStream + MediaRecorder)
├── storage/
│   ├── idb.js              # Minimal IndexedDB (patron studio)
│   └── project-storage.js  # Sauvegarde/chargement MotionProject + blobs audio
└── ui/
    ├── preview.js          # Zone de prévisualisation (SVG live + contrôles)
    ├── scenes-panel.js     # Liste des scènes (ajout, réordonner, supprimer)
    ├── timeline-view.js    # Timeline globale (scenes + audio + sous-titres)
    ├── properties-panel.js # Éditeur de propriétés de l'élément sélectionné
    ├── characters-panel.js # Gestion des personnages (voix, expressions)
    └── export-dialog.js    # Formats, qualité, progression, téléchargement
```

Ordre des scripts dans `motion/index.html` (dépendances en premier) :

```
../shared/config.js → vendor/gsap.min.js → core/schema.js → core/director.js
→ core/project-model.js → core/history-manager.js → svg/engine.js
→ svg/components.js → svg/characters.js → svg/decorators.js → anim/timeline.js
→ anim/transitions.js → anim/gestures.js → audio/voice-service.js
→ audio/narrator.js → audio/dialogue.js → audio/audio-mixer.js
→ audio/subtitles.js → render/capability.js → render/svg-to-canvas.js
→ render/exporter.js → storage/idb.js → storage/project-storage.js
→ ui/preview.js → ui/scenes-panel.js → ui/timeline-view.js
→ ui/properties-panel.js → ui/characters-panel.js → ui/export-dialog.js
→ main.js
```

Namespace unique `window.LSVMotion` (patron `window.LSVStudio`) : chaque
module y attache sa partie (`LSVMotion.Schema`, `LSVMotion.Director`, …).

## 3. Interfaces entre modules

```
┌─────────────┐  idée / scénario   ┌──────────────────┐
│     UI      │ ─────────────────► │  Director (IA)   │  POST /v1/chat/completions
│ (motion/ui) │ ◄───────────────── │  core/director   │  (quota chat, JSON strict)
└──────┬──────┘   ProductionPlan   └──────────────────┘
       │ validation (core/schema)
       ▼
┌─────────────────┐   scenes[]   ┌──────────────────┐
│  ProjectModel   │ ───────────► │   SVG Engine     │  plan → DOM SVG
│ core/project    │              │   svg/*          │  (calques, ids uniques)
└──────┬──────────┘              └────────┬─────────┘
       │                                  │
       │         ┌────────────────────────┤
       │         ▼                        ▼
       │  ┌──────────────┐        ┌──────────────┐
       │  │ Anim Engine  │        │ Character    │  identité stable +
       │  │ anim/* (GSAP)│        │ System       │  expressions/poses
       │  └──────┬───────┘        └──────────────┘
       │         │ timelines locales + maître (temps global)
       ▼         ▼
┌──────────────────────────────────────────────────┐
│                 Preview (ui/preview)              │
│  lecture / pause / reprise / seek / transitions   │
└──────┬───────────────────────────────────────────┘
       │ audio réel
       ▼
┌──────────────────┐  durées mesurées  ┌──────────────────┐
│  Voice Service   │ ────────────────► │ Narrator/Dialogue│
│ audio/voice-     │  {blob, duration} │ + subtitles      │
│ service (TTS)    │                   └────────┬─────────┘
└──────────────────┘                           │
       ▼                                       ▼
┌──────────────────┐   mixage final   ┌──────────────────┐
│  Audio Mixer     │ ◄─────────────── │ timeline ajustée │
│ audio/audio-mixer│                  │ (durées = audio) │
└──────┬───────────┘                  └──────────────────┘
       │ flux vidéo (canvas) + flux audio
       ▼
┌──────────────────┐   blob MP4/WebM  ┌──────────────────┐
│ Exporter         │ ───────────────► │ Téléchargement + │
│ render/exporter  │                  │ sauvegarde projet│
└──────────────────┘                  └──────────────────┘
```

### Contrats d'interface (résumé — détail dans `03-modeles.md`)

- `Director.generate(idea, options) → ProductionPlan` (validé par
  `Schema.validatePlan`).
- `Schema.validatePlan(plan) → {ok, errors[]}`.
- `SVGEngine.renderScene(plan, scene, characters) → SVGSVGElement`.
- `Timeline.build(project) → {master, perScene[]}` (GSAP).
- `VoiceService.generate(text, voice) → {blob, duration, words?}`.
- `AudioMixer.addTrack/ setVolume / renderStream()`.
- `Exporter.preflight(project) → message|null`, `Exporter.export(project,
  onProgress) → {blob, ext, mime, duration}` (mêmes noms que le Studio pour
  l'interopérabilité des tests).

## 4. Schéma des flux (parcours utilisateur — PARTIE 5)

| Étape | Écran | Flux technique |
|---|---|---|
| 1. Création | Champ « décris ton idée » | texte → `Director.generate` |
| 2. Scénario | Écran de validation (titre, résumé, personnages, scènes, dialogues, narration) | `ProductionPlan` éditable avant génération |
| 3. Direction artistique | Style graphique, format (9:16 / 16:9 / 1:1), type de narration (off / dialoguée), ton, style d'animation | `plan.direction` |
| 4. Génération | Barre de progression par phase : SVG → animations → voix → sync | pipeline asynchrone avec états |
| 5. Édition | Studio (prévisualisation + scènes + timeline + propriétés + personnages) | projet muté, preview live |
| 6. Export | Dialogue formats/qualité → progression → téléchargement | `Exporter.export` |

## 5. Stratégie de rendu et d'export

Choix aligné sur les décisions **déjà validées** par le Studio
(`studio/render/exporter.js`) :

| Sujet | Décision | Justification |
|---|---|---|
| Conteneur | **MP4/H.264+AAC** si `MediaRecorder.isTypeSupported`, sinon WebM | le Studio prouve le fonctionnement ; jamais de faux renommage |
| Encodage | `canvas.captureStream(fps)` + `MediaRecorder` | zéro dépendance, pas de FFmpeg.wasm (Pages sans COOP/COEP → pas de SharedArrayBuffer) |
| Cadence | Temps réel (une vidéo de 60 s ≈ 60 s d'export) | prix assumé de l'absence de dépendance native |
| Aperçu | SVG animé **directement dans le DOM** (crisp, GPU) | pas de canvas en édition |
| Export | même timeline GSAP jouée en temps réel, dessin SVG→canvas à chaque frame (`render/svg-to-canvas.js`) | un seul moteur de temps pour aperçu et export |
| Audio | `AudioMixer` (patron Studio) → `MediaStreamAudioDestinationNode` fusionné au flux vidéo | mixage narration + dialogues + musique + SFX |
| Progression | `onProgress(ratio, texte)` + annulation propre | même contrat que le Studio |
| Capacités | `render/capability.js` : messages honnêtes sous jsdom et navigateurs limités | conformité aux tests existants |

Formats d'export : MP4 (ou WebM de repli), 9:16 / 16:9 / 1:1, résolution
jusqu'au Full HD selon les capacités, FPS configurable (24/25/30/60),
sous-titres incrustés si demandé (dessinés dans le canvas avant capture).

## 6. Intégration dans LSV.ai

- Sidebar (unique ajout `index.html`) :

```html
<a class="nav-item nav-ext" href="./motion/" title="LSV Motion Studio — vidéo animée SVG">
    <span class="ms">animation</span> Motion Studio
</a>
```

- `nonreg.test.js` retire `.nav-ext` avant comparaison → neutre.
- Aucun changement : scripts principaux, passerelle, quotas, Studio,
  admin, pages publiques.
- Événements analytics : `motion_project_created`, `motion_scene_generated`,
  `motion_export_completed` (via `LSVAnalytics` si présent, sinon no-op).

## 7. Stratégie de test (résumé — détail `04-tests-risques.md`)

- Nouvelle suite `tests/motion.test.js` (7ᵉ suite, ajoutée en fin de
  `npm test` en Sprint 2) : schema, moteur SVG, personnages, timeline,
  sous-titres, storage, preflight export (patron des mocks Studio),
  director (fixtures JSON, aucun réseau).
- Les 6 suites existantes doivent rester **1404/1404** à chaque sprint.
- Tests navigateur manuels documentés par sprint (playback réel, export MP4
  réel sur Chrome).
