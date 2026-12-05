# LSV Motion Studio — Plan de tests & risques (Sprint 1)

## 1. Principes de test

- Nouvelle suite **`tests/motion.test.js`** (7ᵉ suite), même convention
  `check(label, cond, extra)` + jsdom, ajoutée **à la fin** de `npm test`
  (jamais à la place d'une suite existante).
- **Aucun test existant ne peut être supprimé ni affaibli.** Les 6 suites
  actuelles doivent rester **1404/1404** avant l'ajout de la suite motion,
  et à chaque sprint.
- Réseau **jamais** appelé dans les tests : le Directeur IA est testé sur
  **fixtures JSON** ; les appels passerelle sont simulés comme dans
  `gateway.test.mjs`/`nonreg.test.js`.
- Les modules browser (GSAP, AudioContext, MediaRecorder) sont testés par
  **logique pure** sous jsdom + mocks (patron : `studio.test.js:747-865`).
- Tests navigateur manuels réels documentés par sprint (Chrome), car jsdom
  ne prouve ni le rendu visuel ni l'export réel.

## 2. Plan par sprint

### Sprint 1 (audit) — vérifications
- `npm test` → **1404/1404** (aucune régression, aucun code applicatif touché).
- `node enc.js` → `ENCODAGE CONFORME` (docs ajoutés à la liste).
- Présence des 4 livrables dans `docs/motion-studio/`.

### Sprint 2 — Moteur de scènes SVG
- `Schema` : validation du `ProductionPlan` (limites, enums, scènes vides rejetées).
- `Director` : normalisation de fixtures valides/invalides (markdown, champs
  manquants, personnages inconnus, débordements tronqués) — sans réseau.
- `SVGEngine` : rendu d'un plan → `SVGSVGElement` jsdom ; ids uniques ; calques
  triés par `zIndex` ; coordonnées de transformation ; visibilité/verrouillage.
- `components/decorators` : présence des clés de composants du contrat ;
  repli sur composant générique si clé inconnue.
- `characters` : personnage identique entre deux rendus (mêmes couleurs,
  proportions) ; expressions enum appliquées.
- `fromScenario` : conversion d'un scénario de test existant.
- Non-régression : 6 suites intactes.

### Sprint 3 — Animation & timeline
- `Timeline` : durée totale = somme des scènes ; `seek(t)` place la bonne
  scène ; événements locaux planifiés aux bons instants (logique testable
  sans rafraîchir GSAP réel ; GSAP vendorisé chargé en navigateur).
- Transitions : paramètres valides, aucun chevauchement illégal.
- Contrôles : lecture/pause/reprise/seek sur une timeline mockée.
- Aucun `console.error` au chargement (patron `load()` jsdom).

### Sprint 4 — Studio UI
- Rendu de l'arbre d'édition sous jsdom (panneaux présents, ordre des scripts
  de `motion/index.html` stable).
- Opérations du modèle : ajouter/réordonner/supprimer une scène, éditer un
  texte de réplique, annuler/rétablir (history-manager).
- Sauvegarde : aller-retour `project-storage` (JSON) sans perte de champs.
- `index.html` principal : présence du lien `.nav-ext` Motion Studio ;
  nonreg neutre (retrait `.nav-ext`).

### Sprint 5 — Voix, dialogues, audio
- `VoiceService` : interface testée sur un **mock** (blob + durée réelle) ;
  statut `error` géré ; régénération indépendante d'un segment.
- Synchronisation : durées audio mesurées → `duration` de scène recalée ;
  aucun recouvrement de répliques dans une scène ; cues de sous-titres
  alignées sur les bornes audio réelles.
- Sous-titres : découpage classique ≤ 42 car. / social ≤ 3 mots ; édition
  manuelle conservée.
- Mixer : volumes/fondus appliqués (logique), `supported()` false sous
  jsdom sans AudioContext (déjà le cas au Studio).

### Sprint 6 — Export & intégration
- `capability` : détection honnête sous jsdom (patron Studio : capture false,
  mime null, messages sans jargon).
- `preflight` : projet vide / timeline nulle / navigateur incapable → messages
  français, aucun jargon technique.
- `svg-to-canvas` : dessin d'un instant figé (logique de sélection de scène +
  application de transform) sans dépendre du vrai canvas 2D sous jsdom.
- Intégration : lien sidebar présent ; scripts de `motion/index.html` dans
  l'ordre déclaré ; aucun secret dans les fichiers motion (scan `sk-|Bearer|
  eyJhbGci`).
- Non-régression finale : 6 suites + `motion.test.js` vertes.

## 3. Tests de validation finale (PARTIE 8) → comment ils sont prouvés

| Critère | Preuve automatique | Preuve manuelle (Chrome) |
|---|---|---|
| 1. Génération | `Director` + fixtures → plan validé | Saisir une idée réelle |
| 2. SVG | `SVGEngine` → DOM avec personnages/décors/textes | Rendu visuel |
| 3. Animation | Timeline/logique + contrôles | Lecture réelle |
| 4. Narration | VoiceService mock (durées réelles) | Voix audibles |
| 5. Dialogues | Répliques multi-personnages, voix distinctes | Écoute |
| 6. Synchronisation | Bornes audio réelles → scènes/sous-titres | Lecture |
| 7. Édition | Ops modèle + storage aller-retour | Édition live |
| 8. Export | preflight + mocks ; MP4 réel en manuel | Fichier MP4 lisible, AV sync |
| 9. Non-régression | 6 suites = 1404/1404 à chaque sprint | — |

## 4. Risques techniques & mitigations

| # | Risque | Impact | Mitigation |
|---|---|---|---|
| R1 | **Fournisseur TTS inconnu** (auth, coût, voix, conditions) | Sprint 5 bloqué si mal choisi | Abstraction `VoiceService` dès le départ (Sprint 5) ; candidats évalués avant intégration ; repli : segment non généré → statut `error` + régénération, projet restant éditable ; si aucun fournisseur compatible → rapport de blocage + option retenue expliquée (jamais de simulation) |
| R2 | Export **temps réel** (60 s vidéo ≈ 60 s) | Perçu lent | Choix déjà validé au Studio (pas de FFmpeg.wasm sans COOP/COEP) ; barre de progression + annulation ; export limité aux formats raisonnables |
| R3 | Coût **SVG→canvas/frame** en 1080p | Frames saccadées à l'export | Budget de complexité par scène (nb d'éléments), dessin uniquement des couches visibles, test de performance navigateur au Sprint 6 |
| R4 | **GSAP sous jsdom** (tests) | Suite instable | Vendor UMD chargé seulement en navigateur ; logique de planification testée sans appel GSAP réel ; comportement réel vérifié en manuel |
| R5 | **Quota chat** consommé par le Directeur IA | Épuisement rapide | Un seul appel structuré par génération ; régénérations ciblées (une scène) ; affichage du quota existant (`QuotaService`) |
| R6 | **Sync audio** approximative | Mauvaise AV sync | Règle : durées **toujours mesurées** ; pas d'estimation par caractères ; bornes recalculées après chargement ; tests d'alignement |
| R7 | Quota **IndexedDB** (audios + exports) | Sauvegarde échoue | Blobs audio dédupliqués, exports gardés ×5, messages d'erreur honnêtes, purge auto |
| R8 | Navigateurs **sans MediaRecorder MP4** | Export WebM uniquement | Comportement Studio déjà éprouvé : on n'expose que le conteneur réellement produit (extension suivie) |
| R9 | **Mobile** : capture/encodage limité | Export impossible sur certains | `capability.js` + message honnête (même approche que Studio) ; édition/aperçu restent disponibles |
| R10 | Taille du module / perf UI | Lenteur | Modules chargés uniquement dans `motion/`, pas d'impact sur l'app principale ; SVG optimisés (pas de filtres lourds en boucle) |

## 5. Limites assumées (dès Sprint 1)

- Animation labiale réaliste **non promise** : synchronisation visuelle de la
  parole (bouche/visage au moment des répliques) en premier, évolution
  possible si l'alignement mot-à-mot existe.
- Aucune IA générative d'images/vidéos dans le moteur : tout est vectoriel
  natif (images externes seulement si valeur réelle ajoutée).
- Export limité aux capacités navigateur documentées (voir R2/R8).
- TTS : choix définitif arrêté au Sprint 5 avec justification écrite.
