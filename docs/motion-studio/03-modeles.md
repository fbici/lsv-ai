# LSV Motion Studio — Modèles de données & contrats API (Sprint 1)

Tous les objets sont du JSON sérialisable (pas de fonctions, pas de refs).
Identifiants : `Utils.uid`-style (`mo_*` pour Motion) générés côté client.
UTF-8, clés en anglais (interopérabilité), libellés affichés en français.

## 1. MotionProject (format de projet)

```json
{
  "id": "mo_prj_xxx",
  "version": 1,
  "name": "Le jeune entrepreneur",
  "idea": "Crée une vidéo animée racontant l'histoire d'un jeune entrepreneur béninois…",
  "createdAt": 1730000000000,
  "updatedAt": 1730000000000,
  "direction": {
    "style": "flat",              // flat | line | clay | comic | paper
    "format": "9:16",             // 9:16 | 16:9 | 1:1
    "narration": "dialogue",      // narrator | dialogue
    "tone": "inspirant",          // libre, tronqué à 60 car.
    "animationStyle": "doux",     // doux | dynamique | cinématique
    "language": "fr",
    "fps": 30,                    // 24 | 25 | 30 | 60
    "resolution": { "w": 1080, "h": 1920 }
  },
  "scenario": { "title": "…", "logline": "…" },
  "characters": [ /* Character, §2 */ ],
  "scenes": [ /* MotionScene, §3 */ ],
  "audio": {
    "tracks": [ /* AudioTrack, §5 */ ],
    "music": { "trackId": null, "volume": 0.25, "fadeInSeconds": 1.5, "fadeOutSeconds": 2 },
    "masterVolume": 1
  },
  "subtitles": {
    "enabled": true,
    "style": "social",            // classic | social
    "fontFamily": "Inter", "fontSize": 42, "color": "#ffffff",
    "background": "rgba(0,0,0,0.55)", "position": "bottom",
    "burnIn": true                // incrustés à l'export
  },
  "assets": { "audio": ["mo_aud_xxx"] }
}
```

Limites (`core/schema.js`) : 40 scènes max, 20 personnages, scène 2 s–30 s,
texte de réplique ≤ 500 car., narration de scène ≤ 1200 car.

## 2. Character

```json
{
  "id": "mo_chr_1",
  "name": "Kofi",
  "description": "Jeune entrepreneur béninois, 28 ans, déterminé.",
  "palette": { "skin": "#8d5524", "hair": "#1a1a1a", "primary": "#0d9488", "secondary": "#0f172a" },
  "outfit": { "type": "casual", "colors": { "shirt": "#0d9488", "pants": "#0f172a" } },
  "proportions": { "headRatio": 0.34, "height": 1.0 },
  "voice": { "provider": "default", "voiceId": "fr-male-1", "gender": "male", "language": "fr", "rate": 1, "pitch": 1 },
  "defaultExpression": "determination",
  "defaultPose": "idle"
}
```

Expressions (enum exact) : `joy | sadness | anger | surprise | fear |
reflection | determination`.
Poses/gestes (enum) : `idle | walk | run | jump | rotate | point | talk |
react`.
L'**identité visuelle est stable** : le même `palette`/`outfit`/`proportions`
est rendu scène par scène (le moteur ne « réinvente » jamais un personnage).

## 3. MotionScene

```json
{
  "id": "mo_scn_1",
  "number": 1,
  "title": "L'étincelle",
  "duration": 6.4,                 // secondes ; recalée sur l'audio réel
  "durationSource": "audio",       // audio | manual
  "background": { "decor": "city-day", "params": { "time": "day", "palette": "warm" } },
  "layers": [ /* Layer, §4 */ ],
  "narration": "Kofi marche vers le marché, plein d'idées en tête.",
  "dialogue": [
    { "characterId": "mo_chr_1", "text": "Aujourd'hui, je lance mon entreprise.",
      "expression": "determination", "gesture": "point",
      "start": 1.2, "duration": 2.1 }   // start/duration = audio mesuré
  ],
  "camera": { "zoom": 1.0, "pan": { "x": 0, "y": 0 }, "moves": [] },
  "transition": { "in": "fade", "out": "slide-left" },
  "animation": [                    // événements temporels locaux
    { "layerId": "mo_lay_2", "kind": "enter", "at": 0.3, "effect": "fade-up" },
    { "layerId": "mo_lay_2", "kind": "gesture", "at": 1.5, "effect": "talk" }
  ],
  "sound": [ { "kind": "sfx", "name": "crowd", "at": 0.5, "volume": 0.6 } ],
  "subtitleCues": [ /* §6, dérivées mais éditables */ ]
}
```

## 4. Layer (élément SVG)

```json
{
  "id": "mo_lay_2",
  "name": "Kofi",
  "type": "character",             // decor | character | object | shape | text | image
  "refId": "mo_chr_1",             // si character
  "visible": true, "locked": false,
  "zIndex": 20,
  "transform": { "x": 540, "y": 980, "scale": 1, "rotation": 0, "opacity": 1, "anchor": "bottom-center" },
  "size": { "w": 260, "h": 520 },
  "style": { "fill": "#0d9488", "stroke": "none" },
  "text": null,                    // si type=text : { content, fontSize, fontFamily, align }
  "svgKey": "char-urban-m",        // clé de composant réutilisable (svg/components)
  "expression": "determination",   // si character
  "pose": "idle"
}
```

Système de calques : `zIndex` unique dans la scène ; coordonnées **canvas
virtuel** = résolution `direction.resolution` (centre 0,0 au centre du
canvas, y vers le bas — conversion gérée par `svg/engine.js`). Chaque couche
reçoit un `id` SVG unique `g-<sceneId>-<layerId>` (jamais d'attribut `id`
brut pouvant collisionner).

## 5. AudioTrack

```json
{
  "id": "mo_aud_1",
  "kind": "narration",             // narration | dialogue | music | sfx | ambience
  "sceneId": "mo_scn_1",           // null pour musique globale
  "dialogueIndex": null,           // index dans scene.dialogue si kind=dialogue
  "characterId": null,
  "blobKey": "mo_aud_1",           // clé IndexedDB
  "duration": 2.1,                 // RÉELLE (mesurée après chargement)
  "start": 0,                      // position locale dans la scène
  "volume": 1, "fadeIn": 0.1, "fadeOut": 0.1,
  "status": "ready"                // pending | ready | error
}
```

## 6. SubtitleCue

```json
{ "id": "mo_sub_1", "start": 1.2, "end": 3.3,
  "text": "Aujourd'hui, je lance mon entreprise.",
  "speakerId": "mo_chr_1",         // null = narrateur
  "sceneId": "mo_scn_1" }
```

Règles : dérivées de `narration` + `dialogue` (découpage phrase ≤ 42
car./cue en classique, ≤ 3 mots en `social`), recalées sur les durées
audio réelles, éditables manuellement.

## 7. Contrat API — Directeur IA (`core/director.js`)

Appel **existant** : `POST <gateway>/v1/chat/completions` (quota `chat`,
`AccountView.ensure()` requis), `response_format: {type:"json_object"}`,
`max_tokens` adaptés, température ~0.8.

Prompt système : directeur de création LSV Motion Studio. Prompt utilisateur :
idée + direction artistique + **schéma JSON exact**. Réponse normalisée puis
validée — réponse illisible ⇒ erreur visible, jamais de plan approximatif.

Schéma de sortie attendu (contrat strict) :

```json
{
  "title": "string (≤120)",
  "logline": "string (≤300)",
  "characters": [
    { "name": "string", "description": "string",
      "palette": { "skin": "#hex", "hair": "#hex", "primary": "#hex", "secondary": "#hex" },
      "outfit": { "type": "string", "colors": { "shirt": "#hex", "pants": "#hex" } },
      "voiceGender": "male|female" }
  ],
  "scenes": [
    { "title": "string",
      "durationHint": 6,
      "background": { "decor": "city-day|city-night|home|office|nature|studio|market|abstract", "params": {} },
      "narration": "string (texte dit par le narrateur)",
      "dialogue": [ { "character": "nom du personnage", "text": "string",
                      "expression": "enum expressions", "gesture": "enum gestes" } ],
      "direction": "description visuelle concise (ce qui se voit)",
      "elements": [ { "kind": "decor|character|object|shape|text", "key": "clé composant",
                      "x": 0.5, "y": 0.8, "scale": 1, "note": "position relative 0..1" } ],
      "animation": [ { "element": "clé ou personnage", "kind": "enter|move|gesture|exit",
                       "at": 0.3, "effect": "fade-up|slide-in|bounce|talk|…" } ],
      "sound": [ { "kind": "sfx|ambience", "name": "crowd|birds|…", "at": 0.5 } ],
      "transition": { "in": "fade|slide|zoom|cut", "out": "…" }
    }
  ]
}
```

Normalisation (`_normalize`) : troncatures aux limites, `elements` repliés
sur des clés de composants connus (sinon `shape` générique), expressions/poses
ramenées aux enums, scènes vides rejetées, `character` inconnu ⇒ ignoré avec
avertissement log. Validation : `Schema.validatePlan` (erreurs listées).

Réutilisation d'un scénario existant : `Director.fromScenario(scenario,
direction)` convertit `{title, logline, scenes[{title, description, prompt}]`
(Studio de scénarios / Storyboard) en `ProductionPlan` (les descriptions
alimentent `direction`, les `prompt` servent d'ambiance de décor).

## 8. Contrat API — VoiceService (abstraction, Sprint 5)

```js
VoiceService.available() → {ok, provider, voices[]}
VoiceService.generate({ text, voice, style }) → Promise<{ blob, duration, words? }>
```

- `voice` : `{ voiceId, gender, language, rate, pitch }`.
- `duration` : **mesurée** sur le blob chargé (`AudioContext.decodeAudioData`
  ou `<audio>.duration`), jamais calculée.
- `words` : fournie uniquement si le fournisseur renvoie l'alignement mot à
  mot ; sinon `null` ⇒ synchronisation par phrase.
- Implémentations derrière cette interface (choix Sprint 5) : fournisseur
  via passerelle (`/v1/tts` à créer, clé en `app_settings`) **ou** SDK
  externe compatible conditions ; toute implémentation passe par la
  passerelle si elle exige une clé (règle : aucun secret côté client).
- Défaillance : statut `error` sur la piste + message honnête dans l'UI ;
  régénération indépendante par segment (narration par scène, réplique par
  réplique).

## 9. Persistance (IndexedDB)

| Store | Contenu |
|---|---|
| `projects` | `MotionProject` JSON complet (indexé par `id`, `updatedAt`) |
| `blobs` | audios (narration/dialogues), éventuelles images importées, exports récents |

Patron : `storage/idb.js` (une base, stores nommés), écriture à chaque
sauvegarde manuelle + automatique (debounce 800 ms) et à chaque export.
Export MP4 : téléchargement direct + copie optionnelle dans `blobs` (limitée
aux 5 derniers projets pour ne pas saturer le quota navigateur).

## 10. Constantes (`core/schema.js`)

```
FORMATS = { '9:16': {w:1080,h:1920}, '16:9': {w:1920,h:1080}, '1:1': {w:1080,h:1080} }
EXPRESSIONS = [joy, sadness, anger, surprise, fear, reflection, determination]
GESTURES = [idle, walk, run, jump, rotate, point, talk, react]
DECORS = [city-day, city-night, home, office, nature, studio, market, abstract]
TRANSITIONS = [fade, slide-left, slide-right, zoom, cut]
FPS = [24, 25, 30, 60]
LIMITS = { SCENES_MAX: 40, CHARACTERS_MAX: 20, SCENE_MIN: 2, SCENE_MAX: 30,
           DIALOGUE_MAX: 500, NARRATION_MAX: 1200 }
```
