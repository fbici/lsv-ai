# LSV Motion Studio — Rapport d'audit (Sprint 1)

> Établi avant toute modification, conformément à la mission (PARTIE 1.1).
> Aucune ligne de code applicative n'a été changée pour cet audit.

## 1. Méthode

- Inventaire complet du dépôt (racine, `scripts/`, `studio/`, `admin/`,
  `supabase/functions/`, `tests/`, `styles/`, `shared/`).
- Lecture des flux frontend → passerelle → fournisseur IA.
- Analyse du système de génération vidéo existant, de l'éditeur et de l'export.
- Recherche des composants réutilisables et des points d'intégration sûrs.

## 2. Stack et organisation

| Couche | Technologie | Remarque |
|---|---|---|
| Frontend principal | HTML + CSS + JavaScript vanilla (aucun framework, aucun bundler) | `index.html` unique (78 Ko) + 8 scripts globaux |
| Sous-application montage | `studio/` — HTML/JS/CSS propres, namespace `window.LSVStudio` | préexistant, testé par `studio.test.js` |
| Back-office | `admin/` (page séparée, Supabase Auth + liste blanche) | |
| Backend | Supabase Edge Functions (Deno) : `lsv-gateway`, `lsv-contact`, `delete-account` | |
| Base | Supabase Postgres : `app_settings`, `usage_counters`, RLS stricte | |
| Domaine public | Cloudflare Workers `lsv-ai.lestudioviral.workers.dev` + GitHub Pages | front statique identique |
| Tests | `node` + `jsdom`, 6 suites, convention `check()` | **1404 assertions** |
| Dépendances | `jsdom` (dev uniquement) | **zéro dépendance runtime npm** |

### 2.1 Scripts du frontend principal (ordre verrouillé par les tests)

```
shared/config.js → analytics/analytics.js → scripts/constants.js → core.js
→ account.js → media.js → ui.js → chat.js → views.js → handlers.js
```

`public.test.js` exige cet ordre exact. **Tout nouveau script dans
`index.html` casserait cette vérification** → décision d'architecture (§6).

### 2.2 Navigation

- Sidebar : boutons `.nav-item[data-tab="…"]` → panneaux `.tab-content#tab-…`
  (`UI.switchTab`, `scripts/ui.js:25`).
- Liens externes vers les sous-apps : `<a class="nav-item nav-ext" href="./studio/">`
  (préexistant). **`nonreg.test.js:99` retire tous les `.nav-ext` avant la
  comparaison structurelle avec l'original** → ajouter un lien `.nav-ext` est
  automatiquement neutre pour la non-régression.

## 3. Services frontend réutilisables tels quels

| Service | Fichier | Usage pour Motion Studio |
|---|---|---|
| `AgnesProvider.fetch/fail/header` | `scripts/media.js:1` | Appels IA via passerelle (erreurs structurées `x-lsv-upstream-*`, quota appliqué) |
| `Gateway.withHeaders` | `scripts/account.js:7` | En-têtes `Authorization` + `apikey` + `x-lsv-visitor` |
| `AccountView.ensure()` | `scripts/account.js` | Génération réservée aux comptes connectés |
| `ScenarioService.generate` | `scripts/media.js:722` | **Précédent direct** : idée → JSON strict `{title, logline, scenes[]}` (mode `json_object` + `_extractJson` + `_normalize`) |
| `EnhancerService._extractJson` | `scripts/media.js:701` | Extraction JSON robuste (markdown, accolades) |
| `QuotaService` | `scripts/account.js:272` | Lecture `x-lsv-quota-*` + `/v1/quota` (affichage restant) |
| `ProjectService` / `AssetService` / `HistoryService` | `scripts/core.js:296+` | Persistance localStorage (projets, assets, historique) |
| `Utils.escapeHtml/uid`, `UI.showToast` | `scripts/core.js`, `ui.js` | Utilitaires (à redéclarer localement dans motion/, cf. §6) |
| `LSVAnalytics.track` | `analytics/analytics.js` | Événements produit |

## 4. Backend : passerelle `lsv-gateway`

Routes (`supabase/functions/lsv-gateway/core.mjs`) :

- `POST /v1/chat/completions` → chat (quota `chat`) — **scénarios, enhancer,
  et futur Directeur IA passent par là** ;
- `POST /v1/images`, `POST /v1/videos` (quota `image`/`video`, poids image
  selon résolution 1K/2K/3K) ;
- `POST /v1/motion` (quota `motion`) — utilisé par le prompt « mouvement »
  image→vidéo existant ;
- `GET /agnesapi` → polling vidéo (non compté) ;
- `GET /v1/media?u=` → proxy de téléchargement (CORS) — réutilisable pour les
  médias distants ;
- `GET /v1/quota`, `GET /v1/providers`, `GET /v1/video-availability`.

Garanties confirmées : quotas journaliers **consommés avant appel fournisseur**,
**remboursés en cas d'échec**, suspenseur d'urgence, CORS déjà ouvert sur le
domaine Workers. Aucun changement serveur n'est requis pour Sprint 1-4.

## 5. Systèmes vidéo existants (à préserver, à ne pas reconstruire)

### 5.1 Génération vidéo IA (onglet Vidéo)

Texte→vidéo / image→vidéo via passerelle → Agnes (`/v1/videos` + polling
`/agnesapi`), file d'attente, alternatives, retry, quota. **Rien à changer.**

### 5.2 LSV Studio — montage local (`studio/`)

Sous-application complète et testée (218 assertions) :

- `core/project-model.js`, `core/timeline-model.js` — modèle projet/timeline ;
- `render/compositor.js` — dessin canvas des clips + transitions + texte ;
- `render/exporter.js` — **export temps réel : `canvas.captureStream()` +
  `AudioMixer` + `MediaRecorder`**, MP4/H.264+AAC si le navigateur le
  supporte, sinon WebM (jamais de faux renommage) ;
- `render/capability.js` — détection honnête (y compris sous jsdom) ;
- `render/audio-mixer.js` — un seul `AudioContext`, gain par piste, flux pour
  l'enregistreur ;
- `storage/idb.js` + `project-storage.js` + `media-storage.js` — IndexedDB ;
- `ui/*` — timeline multipiste, propriétés, aperçu, panneau médias.

**Décisions d'export déjà validées par le Studio et documentées dans
`exporter.js:1-16`** : pas de FFmpeg.wasm (GitHub Pages sans COOP/COEP → pas
de SharedArrayBuffer), pas de dépendance externe, export temps réel assumé.
**Motion Studio réutilisera cette stratégie éprouvée** (adaptée au rendu
SVG→canvas), sans la dupliquer à l'identique : le module `motion/render/`
s'appuie sur les mêmes primitives prouvées par `studio.test.js`.

### 5.3 Scénarios & Storyboard (à réutiliser, pas à remplacer)

- `ScenarioService` : idée → `{title, logline, scenes[{act,title,description,prompt}]}`
  (3 formats : court / long / storyboard), appel chat via passerelle.
- `StoryboardView` : projets à scènes éditables (localStorage),
  action chat « Structurer en scènes ».
- **Motion Studio consomme ce flux** : l'utilisateur peut partir d'une idée
  (Directeur IA dédié, §6.2) ou d'un scénario/storyboard existant.

## 6. Ce qui manque (écarts constatés)

| Manque | État | Impact |
|---|---|---|
| Moteur d'animation | **GSAP absent** du dépôt | Sprint 3 : vendoriser UMD (aucun bundler n'existe, compatibilité script tag confirmée) |
| Moteur SVG de scènes | absent | Sprint 2 (nouveau) |
| Système de personnages | absent (Storyboard = texte seul) | Sprint 2 |
| Voix / TTS | **aucun TTS dans le projet** | Sprint 5 : décision fournisseur + abstraction |
| Sous-titres | absent | Sprint 5 |
| Rendu déterministe SVG→canvas pour export | absent (Studio exporte des clips média, pas du DOM SVG) | Sprint 6 : nouveau `motion/render/` sur le pattern prouvé |
| Studio Motion (UI) | absent | Sprint 4 |

## 7. Points d'intégration retenus (sans toucher au cœur)

1. **Nouvelle sous-application `motion/`** (même patron que `studio/`) :
   HTML/JS/CSS propres, scripts locaux, `../shared/config.js` pour la config,
   session lue dans `localStorage.lsv4_account` (même origine que l'app).
2. **Un seul ajout dans `index.html`** : un lien
   `<a class="nav-item nav-ext" href="./motion/">` dans la sidebar — neutre
   pour `nonreg` (`.nav-ext` retirés avant comparaison).
3. **IA via la passerelle existante** : même contrat `/v1/chat/completions`,
   même quota `chat`, même exigence `AccountView.ensure()` (le Directeur IA
   est un appel chat structuré — cf. `ScenarioService`).
4. **Aucune modification** des scripts principaux, de la passerelle, des
   quotas, de l'éditeur Studio ou des tests existants en Sprint 1.
5. **Persistance** : projets Motion en IndexedDB (patron `studio/storage/`),
   pas de greffe dans `StorageService` localStorage (limite de taille).

## 8. Conventions à respecter (contraintes non négociables)

- Commentaires et libellés **français**, UTF-8 sans BOM.
- Aucun secret côté client (`shared/config.js` = valeurs publiques uniquement).
- Ordre des scripts principal verrouillé — non concerné (sous-app propre).
- Tests : convention `check(label, cond, extra)` ; **ne jamais supprimer un
  test existant** ; `npm test` doit rester vert à chaque sprint.
- Commits `vX.Y.Z : message sans accents`.
- Identité visuelle LSV.ai (CSS variables, Material Symbols `class="ms"`).
