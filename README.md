# LSV.ai — Studio Viral v3.26.0

Application créative web : **Images · Vidéos · Chat IA · Scénarios IA · Motion · Projects · Library · LSV Studio (montage vidéo)**.

Le public n'utilise que **LSV.ai** : ni clé API à saisir, ni nom de fournisseur,
ni endpoint, ni console de debug. L'application parle à **sa propre passerelle**,
qui appelle le fournisseur de génération côté serveur avec un secret.

**Création = compte** : toute génération (images, vidéos, chat, enhancer,
scénarios, batch)
exige un **compte connecté** (inscription gratuite, page de connexion plein
écran ouverte depuis la section « Compte »). Un
visiteur non connecté conserve l'accès à la consultation, mais rien n'est envoyé
ni consommé.

```text
Navigateur LSV.ai  →  LSV API Gateway (Supabase Edge)  →  Fournisseur de génération
   (aucun secret)        (clé injectée ici)                 (infra invisible)
```

Extensions en place autour de l'application (non refaite) :

- **LSV API Gateway** — proxy sécurisé + quotas configurables ;
- **Comptes utilisateurs** — inscription/connexion dans l'app (Supabase Auth) ;
- **Analytics** anonymes et non bloquants ;
- **Back-office admin** (`/admin`) avec authentification réelle **et liste blanche** ;
- **Contact** (`/contact/` + formulaire du créateur sur `/a-propos/`) via la
  Edge Function `lsv-contact` (§2.14) ;
- **Architecture GitHub-ready** (front statique + service serverless).

```text
LSV.ai
│
├── Application créative existante (design et workflows inchangés)
│   Images · Vidéos · Chat IA · Motion · Projects · Library
│   + section « Compte » (page de connexion plein écran : inscription / connexion / déconnexion)
│
├── LSV API Gateway     → supabase/functions/lsv-gateway
│   Clé fournisseur côté serveur · rate limit · quotas · erreurs sanitizées
│   Image de référence (§2.15) : URL de bibliothèque → image encodée amont
│
├── Contact             → supabase/functions/lsv-contact
│   /contact/ (marque) + /a-propos/ (créateur) · 2 canaux · e-mails Brevo/Resend
│
├── Analytics           → analytics/analytics.js
│
└── Back-office Admin   → /admin
    Connexion · Inscription · Liste blanche · Dashboard · Visiteurs
    Images · Vidéos · Chat · Motion · Activité · Erreurs · Paramètres
```

---

## 1. Architecture

```text
Navigateur (GitHub Pages — statique, aucun secret)
   │
   ├── index.html            application LSV.ai (publique)
   │      ├── génération      → LSV API Gateway   (POST /v1/…)
   │      └── analytics/analytics.js → POST asynchrone (non bloquant)
   │
   └── admin/                back-office (page publique, données protégées)
          └── Supabase JS SDK
                 │
                 ▼
        Supabase (service externe)
        ├── Edge Function : LSV API Gateway  →  clé fournisseur (secret serveur)
        ├── Auth          : e-mail + mot de passe → JWT (vérifié côté serveur)
        └── Postgres      : table analytics_events + Row Level Security
                 │
                 ▼
        Dashboard admin (lecture = compte authentifié uniquement)
```

### Arborescence

```text
lsv-ai/
│
├── index.html                 # SQUELETTE HTML uniquement (~1 200 lignes) :
│                              #   head (SEO) + markup accueil/dashboard + liens
│                              #   vers styles/ et scripts/ — aucun CSS ni JS
│                              #   applicatif en dur dedans
│
├── styles/                    # Feuilles de style (une responsabilité chacune)
│   ├── base.css               #   reset, variables CSS, barre haute
│   ├── sidebar.css            #   navigation latérale + responsive
│   ├── studio.css             #   dashboard de création (chat, cards, fields…)
│   ├── account.css            #   modale de connexion / inscription
│   ├── welcome.css            #   page d'accueil des visiteurs + footer
│   ├── contact.css            #   pages Contact / À propos (créateur, formulaires, footer)
│   └── views.css              #   projets, bibliothèque, historique, mobile-nav
│
├── scripts/                   # Application JS (scripts classiques, dans l'ordre)
│   ├── constants.js           #   GATEWAY_URL, styles d'enhancer, modes de scénario
│   ├── core.js                #   Utils, Storage, Projects, Assets, History,
│   │                          #   Conversation, Lock, Debug, Timing, WakeLock
│   ├── account.js             #   Gateway, AccountService, AccountView, WelcomeView
│   ├── media.js               #   Provider, Prompt, Image, Video, File, Runtime,
│   │                          #   UIState, Enhancer, Scénarios, Amélioration
│   ├── ui.js                  #   contrôleur UI (toasts, panneaux, rendu global)
│   ├── chat.js                #   ChatService, ChatActions, ChatView
│   ├── views.js               #   Dashboard, Projets, Bibliothèque, Historique,
│   │                          #   Avancé, Enhancer, Scénarios, Amélioration,
│   │                          #   Storyboard, Workflows, Verrous, Batch
│   └── handlers.js            #   Handlers + restauration + init + window.LSV
│
├── analytics/
│   └── analytics.js           # Module Analytics indépendant et tolérant aux pannes
│
├── shared/
│   ├── config.js              # URL Supabase + clé anon + URL LSV Gateway
│   └── contact.js             # envoi des formulaires → Edge Function lsv-contact
│
├── admin/
│   ├── index.html             # Back-office (connexion + dashboard)
│   ├── admin.css              # Design admin (identité LSV.ai)
│   └── admin.js               # Auth, chargement, agrégats, graphiques
│
├── studio/                   # LSV Studio — montage vidéo 100 % local (§12)
│   ├── index.html            #   UI de l'éditeur
│   ├── main.js               #   bootstrap
│   ├── studio.css            #   design de l'éditeur
│   ├── core/ render/ storage/ ui/   # modules (16 fichiers)
│
├── a-propos/                 # Page « À propos » (URL propre : /a-propos/)
│   └── index.html            #   LeStudioViral · Salaou Souleyman · section
│                             #   créateur · formulaire personnel · boutiques
├── contact/                  # Page Contact de la marque (URL propre : /contact/)
│   └── index.html            #   Formulaire → canal « site », footer 4 colonnes
├── assets/showcase/          # 1.jpg…6.jpg + v3.mp4, V1.mp4, v4.mp4, V2.mp4 (carrousels) + replis SVG
├── logo-lsv.png              # Logo néon 3D officiel (512×512, fond transparent)
├── favicon.png               # Favicon (64×64) — onglet du navigateur
├── apple-touch-icon.png      # Icône iOS (180×180)
├── robots.txt               # SEO : robots autorisés, /admin/ interdit, sitemap
├── sitemap.xml              # SEO : plan du site (studio + à propos)
│
├── supabase/
│   ├── schema.sql             # Tables + RLS + indexes (à exécuter une fois)
│   ├── upgrade-admin-whitelist.sql  # Migration : liste blanche admin
│   ├── upgrade-profiles.sql   # Migration : noms des comptes (profiles)
│   ├── upgrade-activity-logs.sql    # Migration : user_id + admin_logs
│   ├── upgrade-quotas.sql     # Migration : quotas journaliers + usage_counters
│   ├── upgrade-multi-key.sql  # Migration : clés du fournisseur par outil
│   ├── upgrade-mistral.sql    # Migration : clé Mistral du chat (§2.28)
│   ├── upgrade-contact.sql    # Migration : contact_messages + RPC submit_contact
│   ├── upgrade-delete-account.sql  # Migration : refroidissement 30 jours (§2.30)
│   ├── upgrade-rls.sql        # Migration : RLS 8 tables + lignes propres (§2.50)
│   ├── email-confirm-signup.html    # Modèle d'e-mail « confirme ton compte »
│   ├── email-reset-password.html    # Modèle d'e-mail « mot de passe oublié »
│   ├── functions/lsv-gateway/
│   │   ├── index.ts           # Point d'entrée Edge Function (Deno)
│   │   └── core.mjs           # Cœur de la passerelle (testable sous Node)
│   ├── functions/lsv-contact/
│   │   ├── index.ts           # Point d'entrée (env + dépendances injectables)
│   │   ├── core.mjs           # Validation, anti-spam, routage des 2 canaux
│   │   └── templates.mjs      # Modèles d'e-mail (notification + accusé)
│   └── functions/delete-account/
│       └── index.ts           # Suppression de compte (purge + refroidissement)
│
├── tests/
│   ├── nonreg.test.js         # Non-régression LSV.ai + unités Analytics
│   ├── public.test.js         # Interface publique + sécurité (§25-§26)
│   ├── gateway.test.mjs       # Passerelle : routage, quotas, sanitisation
│   ├── admin.test.js          # Scénarios d'accès admin
│   ├── studio.test.js         # LSV Studio (montage vidéo local)
│   └── contact.test.mjs       # Formulaires + Edge Function lsv-contact
│
├── package.json               # Scripts de test (devDependency : jsdom)
├── .env.example               # Modèle de variables (aucun secret réel)
├── .gitignore
└── README.md
```

---

## 2. Changements de version

Chaque §x.y documente une vague de travail. §2.13 = v3.13.0, §2.14 = v3.14.0,
§2.15 = v3.15.0, §2.16 = v3.16.0 à v3.16.5, §2.17 = v3.16.6, §2.18 = v3.16.7, §2.19 = v3.16.8, §2.20 = v3.16.9, §2.21 = v3.16.10, §2.22 = v3.16.11, §2.23 = v3.16.12, §2.24 = v3.16.13, §2.25 = v3.16.14, §2.26 = v3.16.15, §2.27 = v3.16.16, §2.28 = v3.17.0, §2.29 = v3.17.1, §2.30 = v3.17.2, §2.31 = v3.17.3, §2.32 = v3.17.4, §2.33 = v3.17.5, §2.34 = v3.17.6, §2.35 = v3.17.7, §2.36 = v3.17.8, §2.37 = v3.17.9, §2.38 = v3.17.10, §2.39 = v3.18.0 (LSV Motion Studio, sprints), §2.40 = v3.19.0, §2.41 = v3.20.0, §2.42 = v3.21.0, §2.43 = v3.22.0, §2.44 = v3.23.0 (correctifs v3.23.1), §2.45 = v3.24.0, §2.46 = v3.25.0, §2.47 = v3.26.0, §2.48 = v3.27.0,
§2.49 = v3.28.0, §2.50 = v3.28.1, §2.51 = v3.29.0.

### 2.1 Supprimé de l'interface publique

| Supprimé | Détail |
|---|---|
| Section / champ **clé API** | carte « Clé API Agnes », `api-input`, `api-save`, `api-status`, `api-mini`, boutons Enregistrer / Supprimer, statut de clé |
| **Stockage de clé** | `localStorage.lsv4_api_key`, `StorageService.get/set/clearApiKey`, gating des boutons sur la présence d'une clé |
| **Infos techniques visibles** | carte « État du système » : endpoint amont + noms de modèles, lien « Obtenir une clé API » |
| **Console LSV** | panneau de debug en bas de page, boutons Copier / Effacer / Collapse, logs visibles |
| **Appels directs au fournisseur** | `API_BASE` / `POLL_BASE` pointent désormais vers la Gateway |
| **En-têtes `Bearer sk-…`** | 6 en-têtes `Authorization` supprimés (le navigateur n'a plus aucune clé de génération) |
| **Erreurs brutes** | les toasts n'affichent plus `e.message` : uniquement `Utils.friendlyError()` |

Les logs internes restent en mémoire (`window.LSV.debug.entries`, bornés à 500) :
visibles pour le développeur, jamais pour l'utilisateur.

### 2.2 Conservé strictement

Design, couleurs, typographie, animations, structure, 14 onglets, galerie,
prompts, paramètres de génération, modèles, retries, batching, storyboards,
workflows, verrous, projets, bibliothèque, analytics et back-office : **inchangés**
(vérifié par `tests/nonreg.test.js` : structure + `body.innerHTML` identiques à
l'original, hors blocs volontairement supprimés).

### 2.3 Migration front → Gateway

Aucun service n'a été réécrit : `ImageService`, `VideoService`, `ChatService`,
`EnhancerService`, `BatchView` appellent les mêmes chemins, seule l'origine a
changé.

```js
// shared/config.js
LSV_GATEWAY_URL: 'https://<ref>.supabase.co/functions/v1/lsv-gateway'

// index.html
API_BASE  = LSV_GATEWAY_URL + '/v1'
POLL_BASE = LSV_GATEWAY_URL + '/agnesapi'
```

La Gateway rejoue la requête vers le fournisseur en ajoutant **côté serveur** :
`Authorization: Bearer <AGNES_API_KEY>` (secret), et retire tout `Authorization`
venu du client.

### 2.4 Déployer la Gateway

```bash
npm install -g supabase      # ou : npx supabase …
supabase login
supabase link --project-ref <votre-ref>

# 1) déployer la fonction
supabase functions deploy lsv-gateway --no-verify-jwt

# 2) donner la clé du fournisseur à la passerelle — 2 possibilités :
#    a) RECOMMANDÉ : back-office → Paramètres (§5.3) — un POOL d'au moins
#       4 clés interchangeables (§2.47) + une clé dédiée par outil
#       (images / vidéos / chat) + une clé partagée de secours (§2.12)
#    b) secret de la fonction (secours / usage CLI) :
supabase secrets set AGNES_API_KEY=sk-…
```

> `--no-verify-jwt` : la Gateway s'appuie sur ses propres contrôles (CORS par
> origine, rate limit, quotas, secret côté serveur). Si vous préférez imposer
> un JWT de projet valide **au niveau de la plateforme**, redéployez sans ce
> drapeau : le front envoie déjà le JWT `anon` Supabase dans `Authorization`.

Ensuite, `shared/config.js` → `LSV_GATEWAY_URL` = `https://<ref>.supabase.co/functions/v1/lsv-gateway`.

Tests locaux de la passerelle :

```bash
npm run serve                 # http://localhost:4173
npx supabase functions serve  # gateway en local (optionnel)
```

### 2.5 Quotas et anti-abus (§15-§16)

Variables d'environnement de la fonction (Supabase → **Edge Functions → Secrets**) :

| Variable | Rôle | Défaut |
|---|---|---|
| *(table `app_settings`)* | **clé du fournisseur + quotas journaliers, saisis dans le back-office** — prioritaires, relus toutes les 30 s | voir §2.11 |
| `AGNES_API_KEY` | **secret serveur de secours**, utilisé si la table est vide | — (recommandé) |
| `AGNES_API_BASE` | base amont (secret de configuration) | valeur interne |
| `ALLOWED_ORIGINS` | origines CORS autorisées | GitHub Pages + Cloudflare Workers (localhost seulement si ajouté explicitement pour le dev local) |
| `RATE_LIMIT_PER_MIN` | requêtes / minute / IP + / visiteur | `10` |
| `MAX_CONCURRENT_PER_USER` | générations **simultanées** max par compte | `3` |
| `IMAGE_LIMIT` / `VIDEO_LIMIT` / `CHAT_LIMIT` / `MOTION_LIMIT` | **secours uniquement** si `app_settings` est injoignable — les quotas par compte de la base priment | `0` = illimité |
| `QUOTA_GLOBAL_DAILY` | **secours** : limite globale journalière | `0` = illimitée |
| `MAX_BODY_BYTES` | taille max d'une requête | `20` Mo |

Ordre de résolution de la clé côté serveur : **`app_settings` (saisie dans le
back-office — clé dédiée de l'outil, puis **pool en rotation**, puis clé
partagée)** → sinon **`AGNES_API_KEY` (secret)**. Une lecture groupée de la
table au plus toutes les 30 s et par isolate ; la valeur n'est jamais renvoyée
au navigateur. Les quotas journaliers suivent exactement le même chemin et se
règlent depuis **/admin → Limites et quotas**.

Le polling vidéo n'est pas compté comme une génération. Atteindre une limite
renvoie `429` avec un message générique :

> Vous avez atteint la limite temporaire de génération. Veuillez patienter avant
> de réessayer.

Les limites **Agnes** restent celles du compte fournisseur ; les limites **LSV**
ne protègent que notre passerelle.

### 2.6 Comptes utilisateurs + liste blanche admin (nouveau)

| Ajout | Détail |
|---|---|
| **Section « Compte »** | panneau de droite : `Se connecter / S'inscrire` → **page de connexion plein écran** (carte centrée, champs icônes + libellés, œil afficher/masquer, fermeture par le fond / `Échap`), formulaire **nom complet + e-mail + mot de passe**, `Se déconnecter` |
| **Inscription** | Supabase Auth (`/auth/v1/signup`) — le nom complet part dans `user_metadata`, le mot de passe va uniquement à Supabase |
| **Session** | jeton d'accès + rafraîchissement stockés sur l'appareil (`localStorage.lsv4_account`), jamais le mot de passe |
| **Liste blanche admin** | table `admin_emails` + fonction SQL `is_admin()` : seul un e-mail listé voit les statistiques |
| **Nom en base** | table `profiles` (`full_name`, `email`, `last_sign_in_at`) remplie par trigger à chaque inscription/connexion, affichée dans la page **Utilisateurs** du back-office |
| **Création = compte** | `AgnesProvider.fetch` + `ChatService.send` appellent `AccountView.ensure()` : sans compte, **aucune requête** de génération n'est émise (image, vidéo, chat, enhancer, batch) — le formulaire Compte s'ouvre avec le message « Connecte-toi à ton compte pour créer. » |
| **Bouton back-office** | affiché dans l'app **uniquement** si l'e-mail connecté est dans la liste blanche |
| **Clés du fournisseur** | back-office → **Paramètres** : une clé dédiée par outil (images / vidéos / chat) **plus** une clé partagée de secours → table `app_settings` (RLS : **liste blanche uniquement**, aucun droit pour `anon`) ; la Gateway choisit la bonne par requête, avec priorité sur le secret `AGNES_API_KEY` (§2.12) |
| **Événements** | `account_created`, `account_signed_in` (sans e-mail, sans donnée personnelle) |

Un compte créé **n'ouvre rien par lui-même** : sans figure dans `admin_emails`,
le back-office affiche « Compte non autorisé » et le tableau de bord reste vide.

### 2.7 Marque, page « À propos » & SEO (nouveau)

| Ajout | Détail |
|---|---|
| **`a-propos/`** | page publique de la marque **LeStudioViral** (URL propre `…/a-propos/`) : le fondateur **Salaou Souleyman** (développeur d'applications web & mobile, créateur de contenu), ses savoir-faire, ses boutiques et le studio LSV.ai — design cohérent avec l'app, responsive |
| **Lien dans le studio** | sidebar → pied de page : « À propos · LeStudioViral » → `a-propos/` |
| **SEO de l'app** | `index.html` : `meta description` / `keywords` / `author` / `canonical` + Open Graph + Twitter Card + **JSON-LD** (`WebSite` → `Organization` LeStudioViral → `Person` Salaou Souleyman) |
| **SEO de la page** | titre + description + canonical + `og:profile` + **JSON-LD** `Person` / `Organization` / `WebSite` (le fondateur est ainsi exposé aux moteurs de recherche) |
| **`robots.txt` + `sitemap.xml`** | indexés par Google/Bing sur GitHub Pages ; le back-office `/admin/` est interdit aux robots |
| **Site officiel de la marque** | 2 liens `https://lestudioviral.com` dans `a-propos/`, repérables par le commentaire `SITE_OFFICIEL` : les remplacer par l'URL réelle du site officiel quand il sera en ligne |

### 2.8 Page d'accueil, URL propres & boutiques (nouveau)

| Ajout | Détail |
|---|---|
| **Page d'accueil** | premier écran à l'ouverture de l'app (première visite), inspiré des grandes plateformes : barre de marque, héros avec logo officiel `logo-lsv.png`, titre géant, double CTA (Commencer / J'ai déjà un compte) |
| **Galerie « Créé avec LSV.ai »** | 2 **carrousels vidéo** en grand (v3 → V1 en haut, v4 → V2 en bas, rotation automatique à la fin de chaque vidéo) + 6 images — visuels réels `assets/showcase/1.jpg`…`6.jpg`, `v3.mp4`, `V1.mp4`, `v4.mp4`, `V2.mp4`, SVG de repli inclus |
| **Sections complètes** | fonctionnalités (6 cartes), « Comment ça marche » (3 étapes), bandeau de stats, **boutiques**, CTA final, pied de marque |
| **Première visite → compte** | « Commencer » sans compte ouvre l'inscription ; le dashboard de création n'apparaît qu'une fois le compte créé (drapeau `localStorage.lsv4_welcome`) |
| **Déconnexion → accueil** | à la déconnexion, renvoi automatique vers la page d'accueil |
| **Visiteur déconnecté** | l'accueil s'affiche à chaque visite sans compte (le drapeau `lsv4_welcome` ne masque plus l'accueil aux visiteurs) |
| **Galerie épurée** | plus de badges ni de légendes sur les visuels : seuls les visuels et leurs `alt` SEO restent |
| **Boutiques en ligne** | liens réels sur l'accueil **et** sur la page À propos : [Boutique LeStudioViral](https://rxorzera.mychariow.shop) (`SHOP_1_URL`) et [Académie Digital](https://blgbiwds.mychariow.shop) (`SHOP_2_URL`) |
| **URL propres** | plus aucun lien interne vers `index.html` : accueil `…/lsv-ai/`, à propos `…/a-propos/`, back-office `…/admin/` |
| **Page À propos épurée** | seul le logo du header reste visible ; logos héros/avatar supprimés |
| **SEO renforcé** | `og:image` + `twitter:image` (carte large) sur les 2 pages, `robots` (index/follow, large images), `apple-touch-icon`, `preload` du logo, JSON-LD enrichi (`SoftwareApplication` + logo de l'Organization), `llms.txt` (index IA), `sitemap.xml` daté (`lastmod`), images avec `alt`, `loading="lazy"`, `width`/`height` (anti-CLS) |
| **Onglets du navigateur** | titres de pages explicites + favicon `favicon.png` |
| **Texte sous les formulaires retiré** | la mention « Les mots de passe sont vérifiés… » sous la page de connexion a été supprimée |
| **Erreurs d'inscription plus claires** | échec d'envoi de la confirmation ou limite d'inscription : messages **génériques** pour l'utilisateur (« réessaie dans quelques instants ») — aucun détail de configuration n'est jamais affiché |

### 2.9 Architecture modulaire (refonte du code)

`index.html` n'est plus un fichier monolithique : c'est un **squelette HTML**
(~1 200 lignes au lieu de ~7 000) qui ne contient que le `head` SEO, le markup
de l'accueil et du dashboard, et des liens vers des fichiers dédiés.

| avant | après |
|---|---|
| tout le CSS dans un `<style>` de 2 470 lignes | 6 feuilles dans `styles/`, une responsabilité chacune |
| tout le JS dans un `<script>` de 3 300 lignes | 8 modules dans `scripts/`, chargés dans un ordre fixe |
| `index.html` : 6 995 lignes / ~250 Ko | `index.html` : ~1 230 lignes / 62 Ko |

**Découpage des modules** (`scripts/`, scripts classiques dans cet ordre — les
`const` de niveau supérieur partagent le scope global, comme avant) :

1. `constants.js` — `GATEWAY_URL`, styles d'enhancer
2. `core.js` — `Utils`, `StorageService`, `ProjectService`, `AssetService`,
   `HistoryService`, `ConversationService`, `LockService`, `DebugService`,
   `TimingService`, `WakeLockService`
3. `account.js` — `Gateway`, `AccountService`, `AccountView`, `WelcomeView`
4. `media.js` — provider, prompts, images, vidéos, fichiers, `Runtime`,
   `UIState`, `EnhancerService`, `ScenarioService`, `PromptImproveService`
5. `ui.js` — contrôleur UI (toasts, panneaux, rendu global)
6. `chat.js` — `ChatService`, `ChatActions`, `ChatView`
7. `views.js` — dashboard, projets, bibliothèque, historique, avancé,
   enhancer, scénarios, amélioration de prompt, storyboard, workflows,
   verrous, batch
8. `handlers.js` — `Handlers`, restauration des résultats, `init()`, `window.LSV`

Le shim de sécurité Analytics (`window.LSVAnalytics = … || {track: inerte}`)
reste **inline** dans `index.html` : c'est le filet de sécurité qui doit
toujours être présent, même si `analytics.js` ne se charge pas.

**Ce qui ne bouge pas** : `window.LSV` expose exactement les mêmes propriétés
(`config`, `services`, `views`, `actions`, `utils`), l'API publique est
identique, et aucun test n'a eu besoin d'être adapté sur le plan fonctionnel.

**Garde-fous ajoutés aux tests** : `public.test.js` §12 vérifie que
`index.html` reste léger, qu'aucun `<style>` ni script volumineux n'y revient,
que les 14 modules existent, sont tous référencés et dans le bon ordre.
Les scans de sécurité (§5) portent désormais sur **tout le bundle**
(`index.html` + `scripts/` + `styles/` + `shared/` + `analytics/`), pas
seulement sur le HTML — la couverture sécurité n'a donc pas été réduite par la
modularisation.

### 2.10 Actions par utilisateur & Journal d'audit (nouveau)

Deux pages s'ajoutent au back-office, côté section **Système** :

| page | objectif |
|---|---|
| **Actions** | Détail de l'activité **de chaque compte** (images, vidéos, chat, projets, autres, erreurs, dernière action) pour la période sélectionnée |
| **Journal** | Qui a fait quoi et quand dans le back-office lui-même — trace d'audit **écriture seule** |

**Actions** lit la table `analytics_events` en ne gardant que les événements
portés par un `user_id` (donc émis par un compte connecté), les agrège par
compte et croise les identifiants avec `profiles` (e-mail + nom complet). Les
piles horaires (jour / 7 j / 30 j / tout) fonctionnent comme ailleurs.

**Journal** lit et écrit la table `admin_logs`. Chaque action sensible du
back-office (modification / retrait de la clé fournisseur, etc.) y dépose une
ligne : `action`, `cible`, `détail` (JSON, **jamais la valeur de la clé**) et
l'auteur. L'auteur est **forcé côté serveur** par un trigger PostgreSQL à
partir du jeton JWT — un administrateur ne peut donc pas se faire passer pour
un autre. La table est en **insert + select uniquement** (pas d'update, pas de
delete) via les policies RLS.

**Migration à exécuter** (une seule fois, dans le SQL Editor Supabase) :

```bash
# Dashboard Supabase → SQL Editor → New query → coller le contenu de :
supabase/upgrade-activity-logs.sql
supabase/upgrade-quotas.sql
supabase/upgrade-multi-key.sql   # clés du fournisseur par outil (§2.12)
```

Ce fichier est idempotent : il ajoute la colonne `user_id` à
`analytics_events` (si absente), crée la table `admin_logs`, le trigger
`set_log_actor()`, les policies RLS et les grants. Le schéma complet de
référence reste `supabase/schema.sql`.

### 2.11 Quotas journaliers par compte (nouveau)

Chaque **compte connecté** dispose de ses propres limites quotidiennes,
remises à zéro **automatiquement à minuit UTC** :

| Outil | Quota par défaut | Pondération |
|---|---|---|
| **Images** | **20 unités** | 1K = 1 unité · 2K = 2 · 3K = 3 |
| **Vidéos** | **8** | 1 vidéo = 1 unité |
| **Chat IA** | **30 messages** | 1 message = 1 unité |

Un quota de 20 images autorise donc 20 images en 1K, **10 en 2K**, ou
**6 en 3K** (+ 2 en 1K). Le poids est calculé côté **serveur** à partir du
champ `size` de la requête — le client ne peut pas le modifier.

**Les 5 règles appliquées**

1. **Quota individuel** — la passerelle vérifie le jeton Supabase du compte
   (`/auth/v1/user`) : chaque compte a ses propres compteurs, stockés dans
   `public.usage_counters`. Un visiteur non connecté ne peut rien générer.
2. **Remise à zéro à minuit UTC** — les compteurs sont indexés sur la date
   UTC ; aucun compteur ne survit au jour.
3. **Contrôle côté serveur** — tout se passe dans la fonction Supabase Edge
   `lsv-gateway`. L'interface n'affiche que le résultat : impossible de
   contourner le compteur en modifiant le navigateur.
4. **Compteur visible** — la sidebar affiche « Quota du jour »
   (`Images 4/20 · Vidéos 2/8 · Chat 11/30`) et un toast prévient quand une
   réserve est épuisée. Chaque réponse de la passerelle renvoie les restants
   dans des en-têtes, donc le compteur est toujours exact.
5. **Protections globales** — en plus du quota par compte : une **limite
   globale journalière** (0 = illimitée), un **débit** par IP/visiteur, et un
   plafond de **générations simultanées** par compte. Tout est réglable.

**Gestion des échecs et de la concurrence**

- Une génération **refusée ou échouée** chez le fournisseur est
  **remboursée** (`refund_quota`) : seul un lancement réel consomme.
- La consommation est **atomique** (`select … for update` dans
  `consume_quota`) : deux requêtes simultanées ne peuvent pas dépasser le
  quota. Le plafond de concurrence par compte évite en plus les
  enchaînements parallèles entre deux verrous.
- Le **polling vidéo** (`/agnesapi`) n'est **pas** compté : il appartient à
  la même génération.
- Un quota épuisé renvoie un `429` marqué `x-lsv-quota` : le client **cesse
  immédiatement** de réessayer au lieu d'attendre inutilement.

**Back-office → « Limites et quotas »** permet de :

- modifier les quotas journaliers par outil (images / vidéos / chat / motion) ;
- définir une **limite globale** journalière ;
- consulter la **consommation du jour** par compte (du plus grand
  consommateur au moins grand) ;
- **suspendre / réactiver** toutes les générations en un clic (urgence) ;
- fixer des **quotas différents pour les administrateurs** (vide = quota
  standard).

Chaque modification est tracée dans le **journal d'audit** (`admin_logs`).
Les valeurs sont lues par la passerelle avec un cache de 30 s : un changement
est effectif en moins d'une minute, sans redéploiement.

#### Concurrence multi-utilisateurs

Rien n'est partagé côté client : `localStorage` est **par navigateur**, donc
deux utilisateurs ne peuvent pas se marcher dessus. Le seul point partagé est
la table `usage_counters`, et elle est protégée côté serveur.

`consume_quota` est une fonction `SECURITY DEFINER` qui, **en une seule
transaction** :

1. verrouille la ligne du compteur avec `SELECT … FOR UPDATE`
   (Postgres sérialise alors les requêtes simultanées) ;
2. vérifie la limite (par compte + éventuelle limite globale) ;
3. incrémente par `UPDATE … SET units = units + n`, avec un repli
   `ON CONFLICT DO UPDATE` si la ligne n'existe pas encore.

Deux appels simultanés ne peuvent donc pas faire dépasser la limite :
le second attend le verrou du premier. Le compteur global (plafond partagé)
est verrouillé séparément, dans le même ordre, pour éviter tout interblocage.

Enfin, la fonction n'est **invoquable que par la Gateway** (`service_role`) :
`revoke … from public, anon, authenticated`. Un client ne peut ni consommer
son quota deux fois, ni le consommer sans passer par la Gateway. Vérifié par
`tests/gateway.test.mjs` §20 (store mémoire) et §22 (schéma SQL).

---

### 2.12 Clés du fournisseur par outil (nouveau)

Un **pool de clés interchangeables** (au moins 4, rotation automatique) + trois
clés **dédiées**, une par outil, saisies dans le back-office, plus une clé
**Mistral** réservée aux requêtes de chat routées vers ce modèle (§2.28) :

| Clé `app_settings` | Utilisée pour |
|---|---|
| `provider_api_key_pool` | **pool de ≥ 4 clés Agnes interchangeables** (JSON `[{key,label,active}]`) — rotation automatique côté passerelle : 429 → bascule 60 s, 401/403 → pause 15 min (§2.47) |
| `provider_api_key_image` | toutes les générations d'images |
| `provider_api_key_video` | les générations de vidéo **et** leur polling |
| `provider_api_key_chat` | le chat IA et l'amélioration de prompts |
| `provider_api_key_mistral` | **uniquement** les requêtes de chat envoyées à Mistral — **aucun repli** sur les clés ci-dessus (§2.28) |
| `provider_api_key` | **clé partagée de secours** : si le pool est vide, et le module Motion |

**Résolution** (par requête, côté serveur uniquement) :

```
clé dédiée de l'outil  →  pool (rotation entre les clés actives)  →  clé partagée  →  secret serveur AGNES_API_KEY
```

**Exception Mistral** : cette clé sort de la chaîne. Elle se résout en
`provider_api_key_mistral` → secret serveur `MISTRAL_API_KEY`, **et rien
d'autre** — jamais la clé du fournisseur principal. Sans elle, la requête
échoue en 503 **avant** tout prélèvement de quota.

**Intérêt.** Chaque outil a alors son propre **budget** et son propre
**rate limit** chez le fournisseur : un lot de 50 images n'épuise **pas** la
clé vidéo, et la panne ou la révocation d'une clé n'arrête **qu'un seul outil**.
Le débit total devient la somme des débits des trois clés.

**Inconvénients à garder en tête.** Trois clés = trois postes chez le
fournisseur (suivi du coût, de la facturation, des plafonds). Sans cela, il
vaut mieux ne renseigner que la clé partagée.

**Sécurité.** Les trois clés vivent dans `app_settings` (RLS : **liste blanche
uniquement**, aucun droit pour `anon`), sont lues par la passerelle avec la clé
de **service** du projet, **jamais** renvoyées au navigateur, et le back-office
n'affiche que les **4 derniers caractères**. Le journal d'audit enregistre
l'opération **sans les valeurs**.

Interface : `/admin → Paramètres → « Clés du fournisseur par outil »` —
un champ par outil, `Enregistrer les 3 clés` (champ vide ignoré) et
`Tout retirer`. Migration : `supabase/upgrade-multi-key.sql`.

> Rien ne casse si seule l'ancienne clé partagée est renseignée : c'est le
> comportement par défaut, et le repli automatique.

### 2.13 Sélecteur de ratio visuel (nouveau) — v3.13.0

Les deux `<select>` de ratio (image et vidéo) sont remplacés par une grille de
boutons, chacun représenté par **un rectangle aux proportions réelles** — comme
sur les plateformes d'IA grand public. Plus rapide à lire qu'une liste
`16:9 / 9:16 / 1:1`.

| | Image | Vidéo |
|---|---|---|
| Ratios | 16:9, **9:16**, 1:1, 4:3, 3:4 | 16:9, **9:16**, 1:1 |
| Défaut | **9:16** | **9:16** |

Implémentation : `UI.renderRatioGrid()` (`scripts/ui.js`) auto-remplit des
`<div class="ratio-grid" id="image-ratio">` vides — `index.html` ne contient
donc plus de `<select>` de ratio, et la table `RATIOS` (`scripts/constants.js`)
décrit chaque format. Accessible : `role="radiogroup"` + `aria-checked`.
Vérifié par `tests/public.test.js` §13 (11 assertions).

### 2.14 Espace créateur, page Contact & formulaires (nouveau) — v3.14.0

Deux pages de contact distinctes, un auteur identifiable, et une passerelle
d'envoi qui ne laisse aucun message se perdre.

| | `/a-propos/` | `/contact/` |
|---|---|---|
| Canal | `founder` | `site` |
| Destinataire | Salaou Souleyman | LeStudioViral |
| Formulaire | dans la section « Créateur » | objet de la page |

**Espace créateur** (`#createur` dans `a-propos/index.html`) : portrait
(`assets/showcase/pdg.png`), le texte officiel « Un créateur. Plusieurs
disciplines. Un univers. », les deux paragraphes de présentation et la ligne de
disciplines `SOFTWARE · AI · 3D · CONTENT · DIGITAL PRODUCTS`. L'ancienne carte
`.founder` (texte + avatar) est remplacée par cette section, dont le style vit
dans `styles/contact.css` (`.creator`, `.creator-photo`, `.disciplines`).

**Visionneuse du portrait** : la vignette est un vrai `<button class="photo-zoom">`
(atteignable au clavier, `aria-haspopup="dialog"`) et ouvre un
`<dialog class="lightbox">` plein écran. La source fait **1672×941** et la
vignette l'affiche recadrée en 4:5 (`object-fit: cover`) ; la visionneuse
montre donc le cliché **complet**, sans recadrage. Fermeture par le bouton,
le clic sur le fond, ou `Échap` — ces deux derniers sont assurés par
`<dialog>` lui-même ; le focus revient ensuite sur la vignette. Le repli
`setAttribute('open')` couvre les moteurs sans `showModal` (et jsdom, utilisé
par les tests).

**Formulaire personnel du créateur** : champ honeypot `website` invisible,
4 champs (`nom`, `e-mail`, `objet`, `message`), et `data-contact="founder"` qui
choisit le destinataire **côté serveur** — le client n'envoie jamais d'adresse
de destination, donc personne ne peut faire écrire au formulaire.

**Page `/contact/`** : même structure, plus un `aside` avec les deux adresses
officielles, un JSON-LD `ContactPage`, et un footer à 4 colonnes partagé avec
`/a-propos/` (`.site-footer`, `styles/contact.css`). `/sitemap.xml` et `llms.txt`
listent la nouvelle page ; la sidebar de l'app gagne le lien « Contact ».

**Footer de l'accueil** : le `.w-foot` en `<div>` devient un vrai
`<footer class="w-foot">` à 4 colonnes (marque + 2 `<nav>` + contact), avec
`.w-foot-bottom` (mentions) et `.w-foot-seo` (phrases pour l'indexation).
Le mot « clé API » disparaît du pied de page public.

**Edge Function `lsv-contact`** — `supabase/functions/lsv-contact/` :

- `core.mjs` (testable sous Node) : validation (bornes 2/120, 5/200, 3/160,
  10/4000), honeypot, anti-bot temporel (< 3 s = robot), rate limit mémoire
  (3/min, 20/j par IP) **puis** rate limit persistant en SQL ;
- `templates.mjs` : notification (HTML + texte) et accusé de réception, thème
  `#0d9488`, tout le contenu utilisateur échappé ;
- `index.ts` : simple câblage d'env, logique testable séparément.

Ordre de traitement, qui est le point important :

```text
validation → honeypot/anti-bot → rate limit mémoire
    → INSERT en base (rate limit SQL)     ← PORTE D'ENTRÉE : rien ne passe avant
    → notification au destinataire du canal
    → mise à jour du statut (sent / stored / unconfigured)
    → accusé de réception à l'expéditeur
```

Aucun e-mail ne part avant que la base ait accepté le message : un bot ne peut
donc pas faire consommer des envois puis se voir refuser. Si le fournisseur
d'e-mail n'est pas configuré, la réponse reste `200 {ok:true, reason:'stored'}` —
le message est journalisé, rien n'est perdu et rien n'est simulé. Ni base ni
e-mail → `502`, jamais de faux acquittement.

**Canaux** : `founder` → `salaousouleyman@gmail.com`, `site` →
`lestudioviral@gmail.com`. Fournisseurs **`brevo`** ou **`resend`** (HTTP API,
sans dépendance) ; `EMAIL_FROM` au format `Nom <adresse@domaine>`.

**Déploiement** (une fois) :

```bash
# 1) migration (table contact_messages + RPC submit_contact)
#    Dashboard Supabase → SQL Editor → coller supabase/upgrade-contact.sql

# 2) déployer la fonction
npx supabase functions deploy lsv-contact

# 3) secrets du fournisseur d'e-mail
npx supabase secrets set \
  EMAIL_PROVIDER=brevo \
  EMAIL_API_KEY=... \
  EMAIL_FROM="LeStudioViral <no-reply@ton-domaine>"

# optionnel
npx supabase secrets set CONTACT_AUTO_REPLY=1 CONTACT_RATE_PER_MIN=3 CONTACT_RATE_PER_DAY=20
```

La RPC `submit_contact` est `SECURITY DEFINER` mais **retirée de `anon` et
`authenticated`** : la fonction n'y accède qu'avec la clé de service, comme le
vérifie `tests/contact.test.mjs` §8.

Vérifié par `tests/contact.test.mjs` (154 assertions) : validation, canaux,
CORS, honeypot, double rate limit, pannes et replis, modèles d'e-mail,
migration SQL, **et le rendu réel des deux pages sous jsdom** (chargement sans
erreur, auto-initialisation, parcours de soumission, footer, portrait).

**Checklist manuelle** (l'envoi réel d'e-mail n'est pas automatisable) :

1. `/contact/` → soumettre un message → « Message bien reçu. Je te réponds
   sous 48 h. » → `lestudioviral@gmail.com` reçoit la notification **et**
   l'expéditeur son accusé de réception.
2. `/a-propos/` → même parcours, mais la notification arrive sur
   `salaousouleyman@gmail.com`.
3. Soumettre 4 fois en 2 minutes → la 4ᵉ affiche « Trop de messages en peu de
   temps ». Vérifier aussi `contact_messages` dans Supabase : le 4ᵉ n'y est pas.
4. Vide `EMAIL_API_KEY` puis resoumettre → le visiteur est acquitté, la ligne
   apparaît avec `status = 'unconfigured'`. Rien n'est perdu.

### 2.15 Image de référence depuis la bibliothèque — v3.15.0

Une image d'image-en-vidéo ne vient plus seulement du disque de l'utilisateur :
elle peut être **une création déjà générée sur LSV.ai**. Le sélecteur de la
carte « Images sources » comporte désormais deux onglets.

| Onglet | Contenu | Plafond |
|---|---|---|
| Mon appareil | zone d'upload historique (inchangée) | 1 en Image→Vidéo, 2 en Keyframes |
| Bibliothèque | grille des créations `type: image` | identique |

**Le navigateur ne télécharge jamais l'image.** Une création est stockée comme
`{id, type, url, …}` (`AssetService`, `scripts/core.js`) : l'URL seule ne peut
pas être lue depuis une autre origine (CORS) ni convertie en `File`. Le client
pousse donc dans `UIState.videoRefs` une référence `{assetId, source:'library',
name, dataUri: <url>, preview: <url>}` et laisse la conversion à la passerelle,
qui a le droit de faire ce téléchargement.

Côté passerelle (`supabase/functions/lsv-gateway/core.mjs`) :

- `resolveMediaRef(value)` — renvoie un `data:` tel quel, sinon télécharge
  l'URL (`image/*` uniquement, 20 Mo max) et la renvoie en `data:<mime>;base64,…` ;
- `resolveVideoRefs(bodyText)` — applique `resolveMediaRef` aux champs **`first_frame`
  et `last_frame` seulement** (un seul générateur d'image à la fois, deux
  keyframes), en préservant tous les autres champs du corps. (Ces champs ont
  porté le nom `image`/`last_frame` jusqu'à la §2.16 : le fournisseur n'a jamais
  connu que `first_frame`.) ;
- étape **« 6. Image de référence »** du handler : pour `type === 'video'` uniquement,
  juste avant l'appel fournisseur. URL morte → `400` avec un message lisible
  (`MSG_MEDIA`), **remboursement du quota**, libération du verrou d'inflight,
  et aucun détail technique ni URL de CDN dans la réponse. `/v1/images/generations`
  n'est pas touché.

Le fichier de l'appareil continue de circuler **en base64 depuis le navigateur**,
sans modification ni téléchargement supplémentaire.

Vérifié par `tests/gateway.test.mjs` §23 (23 assertions) et
`tests/public.test.js` §14 (26 assertions : rendu des onglets, état vide de la
bibliothèque, sélection, dédup, plafond par mode, parcours fichier intact).

### 2.16 Vidéo réparée + diagnostic d'échec traçable — v3.16.0 à v3.16.5

**L'incident.** Toute génération de vidéo échouait avec
`HTTP 503 — {"error":{"message":"Impossible de générer le contenu pour le
moment…"}}`, alors que les images et le chat fonctionnaient.

**La cause.** `MODEL_VIDEO` valait `agnes-video-v2.0`, un modèle **qui n'existe
plus** chez le fournisseur. Le diagnostic définitif tient en une commande :

```bash
curl -s https://<ref>.supabase.co/functions/v1/lsv-gateway/v1/models \
  -H 'origin: https://<vous>.github.io' | python -m json.tool
```

La liste réelle ne contenait ni `agnes-video-v2.0`, ni aucun `*-v2.*` : les
modèles vidéo s'appellent `agnes-video-2.5-flash` et `agnes-video-2.5`. Le
fournisseur répond **503 pour tout modèle inconnu** — d'où un « service
indisponible » qui ne disait rien de la vraie faute.

| Outil | Modèle | État vérifié |
|---|---|---|
| Image | `agnes-image-2.1-flash` | 200 |
| Chat | `agnes-2.5-flash` | 200 |
| Vidéo | `agnes-video-2.5-flash` | **corrigé** (`scripts/constants.js`) |

> **Règle** : un nom de modèle n'est jamais deviné. `GET /v1/models` fait foi,
> et le test de non-régression le verrouille.

**Pourquoi on n'avait rien pu voir.** Le détail réel (statut amont + extrait de
sa réponse) partait **uniquement** dans les journaux de la fonction Edge, sans
aucun lien avec ce que le navigateur enregistrait. Quatre correctifs, du plus
large au plus fin :

1. **`Access-Control-Expose-Headers` manquant** (`core.mjs`). En cross-origin,
   le navigateur masque tous les en-têtes non listés : les compteurs
   `x-lsv-quota-*` envoyés par la passerelle étaient donc **invisibles** pour
   `QuotaService.applyHeaders` — le « il te reste N images » ne se mettait
   jamais à jour. Corrigé pour `x-lsv-*` et `retry-after`.
2. **Identifiant de requête** : chaque réponse porte `x-lsv-request-id`, et la
   même valeur est écrite dans les journaux à côté du **vrai** statut amont et
   d'un extrait de 300 caractères — `amont-status 503 /v1/videos <id> <extrait>`.
   Un échec du back-office devient retrouvable ligne à ligne.
3. **Le client transmet le détail** (`AgnesProvider.fail`) : les messages
   d'erreur portent maintenant `HTTP <code> [<id>] — <message>`, pour l'image,
   la vidéo, le chat et l'enhancer. Le texte affiché à l'utilisateur reste
   strictement générique (`Utils.friendlyError`, §11) — seul le journal
   d'analyse reçoit le détail.
4. **Le back-office affiche le détail en entier** (`admin.js`). La signature
   était tronquée à 70 caractères, ce qui coupait le message exactement là où
   il devenait intéressant. Colonnes ajoutées **HTTP** (badge) et signature qui
   se replie ; identifiant de requête isolé dessous ; renvoi explicite vers la
   ligne `amont-status` des journaux. Surtout : les **503 et 502 sont désormais
   regroupés séparément** — la normalisation les fusionnait en une signature
   unique indistincte.

Par ailleurs, un sondage (`poll`) qui échoue ne détruit plus une génération
déjà acceptée : il est journalisé et retenté à l'itération suivante, et la
raison d'un échec renvoyée par le fournisseur est conservée dans le message.

Vérifié par `tests/gateway.test.mjs` §24 (21 assertions), `tests/admin.test.js`
§E2 (8 assertions) et `tests/nonreg.test.js` (verrouillage du modèle).

**Deuxième cause : `num_frames` est un champ interdit.** Le 503 parti, le
fournisseur a répondu `400` — et le journal a livré la phrase exacte :

```json
{"code":"invalid_request",
 "message":"num_frames is a forbidden field (request id: 2026…4VDlQFDZL)",
 "data":{"param":"num_frames"}}
```

`VideoService.createTask` envoyait `{model, prompt, num_frames, frame_rate}`.
Les deux derniers champs sont **interdits** par l'API vidéo : la durée ne se
régle pas en nombre d'images. Ils ont été retirés. Aucune estimation de durée
n'est envoyée pour l'instant — `frames` ne sert plus qu'à caler le temps du
sondage.

**Troisième cause : `mode` est obligatoire.** Une fois `num_frames` retiré, le
refus suivant fut `{"message":"invalid mode","data":{"param":"mode"}}` — et
`mode` n'était envoyé nulle part. Il est **exigé** par le fournisseur, qui ne
daigne pas lister les valeurs admises.

Les valeurs ont donc été déterminées par élimination, **sans jamais lancer une
génération** : chaque candidat était associé à `n:-1`, un champ contrôlé *après*
`mode`. Le verdict se lit alors dans le paramètre signalé — `param: mode` signifie
« candidat refusé », `param: n` signifie « candidat accepté, le contrôle a passé
au champ suivant ». Aucun risque de création : `n:-1` est invalide dans tous les
cas.

| Valeur testée | Verdict |
|---|---|
| `t2v`, `i2v`, `image`, `img`, `img2vid`, `image_url`, `first_frame` | refusé |
| `text-to-video`, `image-to-video`, `text2video`, `text_to_video` | refusé |
| `openai`, `Zz-probe` | refusé |
| **`text`** | **accepté** |

`text` n'est pourtant **pas** universel : le fournisseur refuse tout champ média
en mode `text` — « text mode cannot include media fields ». Une seconde valeur,
`keyframe`, porte au contraire les images : c'est elle qui accepte `first_frame`
et `last_frame`. **Le champ `image` n'existe pas** côté fournisseur — il était
pourtant celui que l'application envoyait depuis sa première version.

Le corps de création est donc, selon le cas :

```jsonc
// prompt seul
{ "model": "agnes-video-2.5-flash", "mode": "text", "prompt": "…" }

// avec image de départ (et éventuellement d'arrivée)
{ "model": "agnes-video-2.5-flash", "mode": "keyframe", "prompt": "…",
  "first_frame": "data:image/png;base64,…", "last_frame": "data:image/png;base64,…" }
```

| Situation | `mode` | Champs média |
|---|---|---|
| prompt seul | `text` | **aucun** — leur simple présence est refusée |
| image de départ | `keyframe` | `first_frame` (+ `last_frame` si fin) |
| image d'arrivée seule | `text` | aucun (une fin sans début n'a pas de sens) |

Valeurs refusées en `mode` : `t2v`, `i2v`, `image`, `img`, `img2vid`,
`image_url`, `first_frame`, `media`, `frame`, `frames`, `picture`,
`source_image`, `text-to-video`, `image-to-video`, `text2video`,
`text_to_video`, `openai`. Champs interdits : `num_frames`, `frame_rate`, `n`.

> **Résolution.** Une fois la forme exacte obtenue, la validation passe — plus
> aucun `x-lsv-upstream-param` — et le 503 restant s'est révélé n'être **pas**
> un défaut de payload :
>
> ```json
> {"code":"video_queue_full",
>  "message":"video queue is full, please retry later (request id: 2026…m)"}
> ```
>
> Le contrat est donc correct et l'application envoie désormais le bon corps ;
> ce qui reste tient à la **capacité du fournisseur**, pas au code. (La même
> réponse de 503, vue avec un modèle retiré du catalogue, porte `model_not_found`
> — « no available channel for model … » : deux causes très différentes sous un
> même statut.) Le code amont est désormais remonté aussi sur le **503**, ce
> qui rend la distinction lisible dans le back-office sans ouvrir les journaux.

> **Piège relevé au passage** : l'événement d'analytique `video_generated`
> transporte une propriété `mode: "text-to-video"` depuis l'origine du projet.
> Ce libellé **n'a aucun rapport** avec le champ `mode` du fournisseur — l'un
> va dans Supabase, l'autre part vers l'API vidéo. Ne jamais les confondre.

Le corps de création est verrouillé par `tests/nonreg.test.js` : `mode` `text`
sans aucun média, `mode` `keyframe` avec `first_frame` / `last_frame`, et
**aucun** champ interdit. Chaque écart est un 400 silencieux côté utilisateur.

**La passerelle est maintenant auto-diagnostiquante.** Renvoyer un simple
« Impossible de générer » rendait chaque integration cassée indiagnostiquable :
il fallait ouvrir les journaux à la main, à chaque erreur. La passerelle extrait
donc quelques informations **structurées** du corps amont et les renvoie en
en-têtes, exposés au navigateur :

| En-tête | Quand | Contenu | Exemple |
|---|---|---|---|
| `x-lsv-upstream-status` | **toute** erreur amont | vrai statut amont, 3 chiffres | `404` |
| `x-lsv-upstream-code` | 400, 429, **503** | `code`, filtré `[A-Za-z0-9_-]`, 40 max | `video_queue_full` |
| `x-lsv-upstream-param` | 400 | `data.param`, filtré `[A-Za-z0-9_.-]`, 60 max | `num_frames` |
| `x-lsv-upstream-reason` | 400 | nature du refus, énuméré fermé | `forbidden` |
| `x-lsv-upstream-allowed` | 400 | valeurs admises, 8 × 16 max | `720x1280,1080x1920` |

**`x-lsv-upstream-status` est ajouté en v3.16.8** et c'est le seul qui ne dépend
d'aucune lecture du corps amont. Il existe parce que `safeStatus` ramène tout
statut hors {400, 429, 503} en `502` : le client voyait donc « 502 » — aussi
creux que le message générique — sans savoir si l'amont avait répondu `401`
(clé refusée), `404` (chemin disparu) ou `500` (panne). Le journal en avait la
réponse, mais seulement si on ouvrait le dashboard. Chiffres seuls, aucun texte,
et il est rappelé dans la signature d'erreur **uniquement s'il diffère** du
statut affiché.

Le **`code` seul** circule aussi sur un 503 parce que c'est lui qui distingue
deux causes totalement différentes sous un même statut : `video_queue_full`
(« attendez, la file est pleine ») et `model_not_found` (« ce modèle n'a aucun
canal ») appellent des réactions opposées. C'est un unique jeton filtré —
pas de modèle, pas de message, pas d'identifiant.

`reason` et `allowed` sortent de `classifyValidation` (`core.mjs`) : un
**énuméré fermé** (`forbidden` / `required` / `invalid`) et, **uniquement si le
message l'énonce explicitement**, la liste des valeurs admises. Le nom du champ
lui-même en est exclu — « "size" must be one of ["720x1280","1080x1920"] »
donne `allowed=720x1280,1080x1920`, jamais `size`. Pas d'énumération dans le
message : pas de liste inventée. Aucune phrase n'est jamais reprise telle quelle.

Le message affiché à l'utilisateur reste strictement générique ; seul le
journal d'analyse reçoit
`HTTP 400 [<id>] (invalid_request · num_frames · forbidden) — …` ou
`HTTP 503 [<id>] (video_queue_full) — …`. Le corps amont n'est jamais transmis,
ni aucun détail de modèle, d'identifiant ou de phrase.

Vérifié par `tests/gateway.test.mjs` §25 (38 assertions) : remontée des quatre
champs, filtrage, exclusion du nom du champ, absence de liste inventée, plafond
de 8 valeurs, `code` sur 503 avec et sans corps exploitable, absence sur un
corps non JSON, sur un tableau et sur un 401, et **aucun texte libre du
fournisseur dans la réponse**.

> **Déploiement** : les v3.16.0 à v3.16.5 touchent `core.mjs` et doivent être
> redéployées (`§7.3`) —
> `npx supabase functions deploy lsv-gateway --no-verify-jwt`. Tant que
> l'ancienne version tourne, ni l'id de requête, ni l'exposition des en-têtes,
> ni le remontage du paramètre refusé, ni la résolution de `first_frame` côté
> serveur n'existent côté navigateur.

---

### 2.17 Quotas : remboursement aligné sur la consommation - v3.16.6

**Symptôme** (visible dans Supabase → Edge Functions → `lsv-gateway` → Logs,
avant cette version) :

```
quota-rpc-status 400
```

`dbConsume` appelle `POST {supaUrl}/rest/v1/rpc/consume_quota` avec la clé de
service. Un statut `400` renvoie `null`, ce qui bascule silencieusement sur le
compteur mémoire (`store.consumeDaily`) : l'utilisateur continue de générer,
sans le savoir, dans une base qui **ne compte plus rien**.

**Le bug corrigé ici n'était pas cette bascule — c'était son pendant.**
Tous les chemins d'échec (image de référence injoignable, panne réseau amont,
erreur amont) appelaient :

```js
if (consumed && user) await dbRefund(user, type, units);
```

c'est-à-dire **toujours** `refund_quota` en base, alors que l'unité venait
d'être prélevée **en mémoire**. Le remboursement SQL était donc sans effet :
chaque tentative qui n'aboutit pas à une génération coûtait définitivement une
unité — et précisément quand la base était indisponible, donc en permanence.
Un compte bloqué à `x/1` ne pouvait plus rien faire jusqu'au prochain redémarrage
de l'instance.

**Correctif**

| Élément | Rôle |
|---|---|
| `createMemoryStore().refundDaily(key, now)` | Rend une unité prélevée en mémoire, même fenêtre UTC |
| `dbConsumed` / `memoryRefunds` | Mémorise **où** l'unité a été prélevée (base ou mémoire) |
| `refundQuota()` | Restitue au même endroit, sur les 3 chemins d'échec |
| `store.leave` des visiteurs | Les non connectés sont remboursés eux aussi (clé par IP/visiteur) |
| `refund-rpc-status` (journal) | `refund_quota` échouait aussi en silence — désormais tracé |
| `quota-rpc-status 400 <corps>` | Le corps PostgREST (PGRST202, privilège, syntaxe) était jeté ; il est maintenant journalisé sur 200 caractères |

Les requêtes **réussies** ne sont pas affectées : `dbConsumed` reste `true` et
le remboursement reste SQL, comme avant.

**Ce qui reste ouvert**

La **cause racine** du `400` n'est pas identifiée. Le schéma local est
conforme (`supabase/schema.sql` l.369 et `supabase/upgrade-quotas.sql` l.78
déclarent `consume_quota(p_user, p_email, p_kind, p_units, p_global)`, grant
`service_role`), les arguments envoyés correspondent. Pour lever le doute il
faut le corps de la réponse : déclencher **une seule** génération authentifiée,
puis recopier la ligne `quota-rpc-status 400 …` des logs.

Hypothèses restantes : fonction absente de la base live (migration non
appliquée), cache de schéma PostgREST, privilège manquant.

**Vérifié par** `tests/gateway.test.mjs` §26 (5 assertions) : RPC SQL en échec →
repli mémoire actif, tentative suivante **acceptée** après échec (elle serait
refusée sans remboursement mémoire), et mêmes garanties pour un visiteur non
connecté. Gateway : **220/220**.

> **Déploiement** : `core.mjs` est modifié → `§7.3`
> (`npx supabase functions deploy lsv-gateway --no-verify-jwt`). Sans ce
> déploiement, les générations échouées continuent de consommer le quota.

---

### 2.18 Droits PostgREST : vérification avant le 30/10 - v3.16.7

Supabase ne confère plus automatiquement les droits des tables du schéma
`public` aux **nouvelles** tables (à compter du 30 octobre). Les tables
existantes conservent leurs droits : le projet actuel n'est pas impacté, ni
l'application, ni les clés. Ce qui change concerne :

- toute table créée **après** cette date ;
- les migrations qui **recréent** le schéma (`supabase db reset`, branches de
  prévisualisation, nouveau projet).

Sans `GRANT` explicite, `supabase-js` / PostgREST renvoient
`permission denied` (le message contient la requête à exécuter).

**Ce que fait le dépôt**

| Élément | État |
|---|---|
| `admin_emails` | `revoke` volontaire lu **via `SECURITY DEFINER` uniquement** — aucun accès client souhaité |
| `analytics_events` | `grant insert` à anon + authenticated, `grant select` à authenticated |
| `app_settings` | `grant select, insert, update, delete` à authenticated, `all` à service_role |
| `admin_logs`, `profiles`, `usage_counters` | grants explicites présents |
| `contact_messages` | accès par `submit_contact` (`SECURITY DEFINER`), pas d'accès client direct |
| `consume_quota`, `refund_quota`, `get_quota` | `grant execute … to service_role` |

Tous les droits dont l'application a besoin sont donc **déjà explicites** dans
`supabase/schema.sql` et les `supabase/upgrade-*.sql`.

**Le fichier de vérification** : `supabase/check-grants.sql` (lecture seule, à
coller dans le SQL Editor) — deux blocs :

1. **A. Fonctions de quota** — existe-t-elles et `service_role` peut-il les
   appeler ? C'est directement lié à l'anomalie ouverte
   `quota-rpc-status 400` : si PostgREST ne trouve pas la fonction (absente ou
   sans `GRANT EXECUTE`), il répond `PGRST202` et la passerelle bascule en
   silence sur le compteur mémoire. Un résultat vide = `upgrade-quotas.sql` n'a
   jamais été exécuté sur la base live.
2. **B. Tables publiques** — droits `anon` / `authenticated` / `service_role`
   table par table.

**Règle à appliquer** dès la prochaine table (modèle prêt à copier dans le
fichier) : poser les trois `GRANT` **dans la même migration qui crée la
table**.

> Aucun redéploiement nécessaire : ce changement n'ajoute que de la
> documentation et un script de contrôle.

---

### 2.19 Statut amont exposé : fin du « 502 » opaque - v3.16.8

**Constat repris sur la passerelle en production**, en conditions réelles, avec
le corps exact que produit l'application :

| Heure | Corps envoyé | Réponse client | Statut amont réel | Détail |
|---|---|---|---|---|
| 19:29 → 21:12 (**1 h 43**, 7 tentatives) | `{model:"agnes-video-2.5-flash", mode:"text", prompt:…}` | 503 | 503 | `x-lsv-upstream-code: video_queue_full` |
| avant le correctif | `{model:"agnes-video-2.5", mode:"text", prompt:…}` | 502 | **masqué** | — |
| après le correctif (id. `ilx4qq-pv4vd5`) | idem | 502 | **403** | aucun `code` |

**Ce que ces tentatives ont prouvé côté sain** (donc écarté d'emblée) :

- la clé du fournisseur est valide : `{model,mode}` sans `prompt` remonte
  `400 · invalid_request · prompt · required` — authentification et contrat OK ;
- les deux modèles vidéo existent et ont un canal (là où un modèle inconnu
  donne `404`) ;
- réseau, route, quota et sanitisation OK.

**Le problème à l'origine du correctif** : `agnes-video-2.5` répondait 502,
donc un statut amont hors {400, 429, 503}, et `safeStatus` l'a **réduit en
502**. Le client, le back-office et l'en-tête `x-lsv-upstream-code` ne donnaient
plus rien : la seule source d'information redevenait le dashboard des journaux.
Exactement le problème que §2.16 avait résolu pour les 400 et les 503.

**Bilan obtenu une fois le statut démasqué** — les deux modèles vidéo sont
inutilisables, pour deux raisons **différentes** :

| Modèle | Statut | Lecture |
|---|---|---|
| `agnes-video-2.5-flash` | 503 `video_queue_full` | file saturée en continu sur 1 h 43 → capacité/compte chez le fournisseur, pas un bug de payload |
| `agnes-video-2.5` | **403** | **accès refusé** : ce modèle n'est pas autorisé pour ce compte (plan, option ou crédit) |

Rien dans cette liste relève du code de LSV.ai. Les investigations restantes
sont côté console du fournisseur (offre active, consommation, éventuelle
incident vidéo) et non plus dans le dépôt.

**Correctif** : `x-lsv-upstream-status`, posé sur **toute** erreur amont, ne
dépendant ni du corps ni du statut retenu — trois chiffres `[1-5][0-9]{2}`.
Ajouté à `Access-Control-Expose-Headers`, lu par `AgnesProvider.fail` et
inséré en tête des parenthèses de la signature **uniquement s'il diffère** du
statut affiché :

```
HTTP 502 [ikezcv-tnvbzf] (amont 404) — {…}
```

Rien n'est transmis du texte amont : `code`, `param`, `reason` et `allowed`
gardent leurs règles (§2.16), et le test `401 → aucun code ni paramètre`
reste verrouillé.

**Vérifié par** `tests/gateway.test.mjs` §25 (+8 assertions) : vrai statut
exposé sur un 401 masqué en 502, sur un 500 masqué en 502, sur un 400 et un
503 (statut identique), sur un corps non JSON, présence dans
`Access-Control-Expose-Headers`, forme à trois chiffres, et aucun code ni phrase
du fournisseur en plus. Gateway : **220/220**.

> **Déploiement** : `core.mjs` et `media.js` modifiés → `§7.3`
> (`npx supabase functions deploy lsv-gateway --no-verify-jwt`) + rafraîchir
> le navigateur pour `media.js`.

---

### 2.20 Quotas : lecture sûre de app_settings - v3.16.9

Le journal de la passerelle remontait, avant même l'erreur vidéo :

```
quota-rpc-status 400 {"code":"22P02","details":null,"hint":null,
                      "message":"invalid input syntax for type integer: \"\""}
```

**Cause** : `consume_quota` et `get_quota` lisaient `app_settings.value`
(TEXT) **directement dans une variable ENTIERE** :

```sql
select value into v_limit from public.app_settings where key = v_key;
                                       -- ^^^^^^^^ integer
```

Postgres convertit **au moment de l'affectation**. Dès que la valeur est la
chaîne vide, toute la fonction échoue — et cela **avant** la garde qui
semblait la protéger :

```sql
v_limit := coalesce(nullif(v_limit, '')::integer, 0);
                -- jamais atteinte : la ligne précédente a déjà planté
```

Ce `nullif` était donc du code mort. Un simple `quota_video_daily = ''`
suffisait à rendre les quotas inopérants.

**Portée** : 10 lectures `select value into v_limit` (3 + 2 par fichier),
dans `supabase/schema.sql` **et** `supabase/upgrade-quotas.sql`.

**Conséquence en production** : chaque appel échoue en RPC, la passerelle
retombe sur son compteur **mémoire** — quotas non comptés, non persistants,
remboursement également en échec (§2.17). Les unités n'étaient donc pas
retirées à personne, mais elles ne comptaient pour personne non plus.

**Correctif** : lecture dans une variable **TEXT** (`v_raw`), puis conversion
en deux temps, avec rejet des valeurs non numériques avant le cast :

```sql
v_limit := case when coalesce(btrim(v_raw), '') ~ '^[0-9]+$'
                then btrim(v_raw)::integer else 0 end;
```

Une clé vide n'est plus une erreur : elle signifie « non renseignée » →
repli sur la clé générale, puis `0` (= illimité), ce que l'interface faisait
déjà de son côté via `parseInt`.

> **Ne pas relancer `supabase/upgrade-quotas.sql` pour corriger cela** : il
> réécrit `app_settings_key_check` avec une liste **plus courte** que
> `supabase/upgrade-multi-key.sql` (sans `provider_api_key_image` /
> `_video` / `_chat`). Les futures mises à jour de ces clés échoueraient.

**Migration dédiée** : `supabase/upgrade-quota-empty-value.sql` — idempotent,
et **sans** la contrainte d'`app_settings` (donc sans effet de bord). Elle
contient, dans l'ordre :

1. le diagnostic — `select key, value, length(value) from app_settings
   where key like 'quota_%'` ;
2. la normalisation facultative des valeurs vides ou non numériques en `'0'` ;
3. les deux fonctions `create or replace` corrigées ;
4. une vérification **lecture seule** (`get_quota`).

**Vérifié par** `tests/public.test.js` §6ter (+5 assertions) : aucune lecture
`app_settings` dans une variable entière, récepteur TEXT déclaré dans les
deux fichiers, `nullif(v_limit` banni, rejet non numérique présent deux fois
par fichier, migration de correction présente. Interface : **241/241**.

> **Déploiement** : exécuter `supabase/upgrade-quota-empty-value.sql` dans le
> SQL Editor du Dashboard Supabase. Aucun redéploiement de la passerelle
> n'est nécessaire (`core.mjs` inchangé).

---

### 2.21 Catalogue du fournisseur : aucune alternative vidéo - v3.16.10

Le `video_queue_full` est revenu le 22/10 à 15:14 UTC (`jolqw0-vwhvik`). On
savait déjà que **deux** modèles échouaient ; on ne savait pas s'il en
existait d'autres. `scripts/constants.js` indique depuis toujours que « la
liste réelle se lit via `GET /v1/models` » — et la passerelle proxifie les
chemins `/v1/` (`core.mjs:606`), donc ce catalogue est consultable directement.

**Sonde en lecture seule** (aucune unité consommée : `classifyRequest` renvoie
`null` sur ce chemin, donc `units = 0`) :

```bash
curl -s "https://umhsxebemspyyqrecsuq.supabase.co/functions/v1/lsv-gateway/v1/models" \
  -H "Authorization: Bearer <clé anon du dashboard>" \
  -H "apikey: <clé anon du dashboard>"
```

**Résultat — 9 modèles au total** :

| Modèle | Usage | État constaté |
|---|---|---|
| `agnes-video-2.5-flash` | vidéo (`MODEL_VIDEO`) | **503 `video_queue_full`** — 1 h 43 le 21/10, encore le 22/10 à 15:14 |
| `agnes-video-2.5` | vidéo | **403** — accès refusé pour ce compte |
| `agnes-image-2.1-flash` | image (`MODEL_IMAGE`) | OK |
| `agnes-image-2.0-flash` | image | inutilisé |
| `agnes-image-2.5-flash` | image | inutilisé |
| `agnes-2.5-flash` | chat (`MODEL_CHAT`) | OK |
| `agnes-2.5-pro-alpha` | chat | inutilisé |
| `agnes-2.5-pro-beta` | chat | inutilisé |
| `agnes-3.0-flash` | chat | inutilisé |

**Conclusion : il n'existe aucun modèle vidéo de repli.** Les deux présents
dans le catalogue sont exactement les deux déjà éprouvés (§2.19), pour deux
raisons différentes. Aucune modification de `MODEL_VIDEO` ne peut rien
améliorer — le blocage est intégralement côté fournisseur.

Les trois modèles inutilisés (un chat et deux images) restent **volontairement
non adoptés** : la règle de `constants.js` interdit de renommer un modèle sans
l'avoir vérifié, et changer `MODEL_IMAGE` ou `MODEL_CHAT` hors d'un incident
n'apporterait rien de démontré.

**Message utilisateur** : jusqu'ici la saturation tombait dans le message
générique (« réessayez dans quelques instants »), alors que la file était
pleine pendant des heures. `AgnesProvider.fail` pose désormais le jeton
amont (déjà filtré par la passerelle, aucun texte du fournisseur) sur
`err.code`, et `Utils.friendlyError` lui donne un mot à part :

> Le service vidéo est saturé pour l'instant. Veuillez réessayer dans
> quelques minutes.

Pendant les six tentatives automatiques (§2.16), le statut affiché devient
« File vidéo saturée — nouvel essai dans Ns » au lieu de « Service
indisponible… ». Aucun détail technique (code, modèle, fournisseur) n'apparaît
dans les deux cas.

**Vérifié par** `tests/public.test.js` §11bis (+8 assertions) : le jeton est
bien porté par l'erreur, la trace technique reste complète pour le journal,
le message affiché est honnête, exempt de détail technique, le message
générique est inchangé pour tout autre 503, et le statut de saturation n'est
posé que sur ce code-là. Interface : **241/241**.

> **Déploiement** : `scripts/core.js` et `scripts/media.js` modifiés → pas de
> redéploiement de la passerelle, mais **rafraîchir le navigateur** (v3.16.10).

---

### 2.22 Aperçu et téléchargement des images - v3.16.11

Chat et images marchent, la vidéo reste hors service : on traite donc le
parcours image de bout en bout. Trois défauts distincts.

**1. « Ouvrir » quittait LSV.** La carte de résultat portait
`<a href="URL distante" target="_blank">` : le clic emmenait l'utilisateur sur
la page de l'hébergeur (adresses `agnes` visibles en barre d'adresse) au lieu
d'afficher l'image. La bibliothèque n'avait d'ailleurs **aucune** ouverture.

**2. « Télécharger » n'enregistrait rien.** Même défaut ailleurs : l'attribut
`download` d'une ancre n'est **ignoré** par les navigateurs dès que l'URL est
d'une autre origine (il ne vaut que même-origine ou `blob:`). Le clic ouvrait
donc l'image dans un onglet — « ça s'ouvre mais ça ne se télécharge pas » —
sans jamais produire de fichier. `Utils.triggerDownload` aggravait le défaut
avec `target="_blank"`, qui ouvrait un onglet **même en cas d'échec** et
faisait perdre l'application.

**3. L'auto-téléchargement ne visait pas les images.** `runImageGeneration`
n'appelait jamais `triggerDownload` : le réglage, libellé « Auto-télécharger
les vidéos », ne concernait que la vidéo.

**Correctifs**

- **Aperçu sur la même page** : `UI.openPreview / closePreview / savePreview`,
  surcouché `#preview-backdrop` dans `index.html`, styles en fin de
  `styles/studio.css`. Fermeture par le bouton, par un clic en dehors du cadre
  et par `Échap`. Le même chemin sert les vidéos.
- **Délégation unique** sur `document` (les cartes sont reconstruites à chaque
  rafraîchissement : un écouteur par élément serait perdu) pour
  `[data-preview]`, `[data-download]`, `#preview-close` et `#preview-save`.
- **Cartes en `<button>`** au lieu d'`<a href>` : plus d'ancre cross-origin,
  plus de `target="_blank"`, icône `zoom_in` au lieu de `open_in_new`.
  Les vignettes de la bibliothèque deviennent cliquables.
- **`Utils.triggerDownload`** récupère les octets (`fetch` en CORS) puis repasse
  par un **blob** — un blob est toujours traité en téléchargement. `data:` et
  `blob:` vont en direct. La fonction ne pose **plus jamais**
  `target="_blank"` et renvoie `false` quand les octets sont inaccessibles ;
  `Handlers.downloadAsset` ouvre alors l'aperçu et explique, **au lieu
  d'ouvrir un onglet**.
- **Auto-téléchargement branché sur les images**, libellés des deux réglages
  passés à « Auto-télécharger images et vidéos ».

> **Résolu au §2.23.** La vérification en conditions réelles a donné un
> résultat net : le CDN du fournisseur ne renvoie **aucun** en-tête CORS.
> Voir « Dépôt média » ci-dessous.

**Vérifié par** `tests/nonreg.test.js` §4bis (+16 assertions) : carte sans
`target=` ni `<a href>`, ouverture de l'aperçu par le bouton puis par un clic
direct sur l'image, fermeture par le bouton et par `Échap`, `aria-hidden`,
présence réelle de l'image, téléchargement par récupération des octets (et non
par ancre cross-origin), bascule vers l'aperçu quand les octets sont refusés,
auto-téléchargement effectivement déclenché pour une image, réglage refermé,
libellé promettant images **et** vidéos. Non-régression : **78/78**
(le §4ter est apporté par la §2.23 qui suit).

> **Déploiement** : `index.html`, `scripts/{core,ui,handlers,views}.js` et
> `styles/studio.css` modifiés → **rafraîchir le navigateur** (v3.16.11).
> Aucun redéploiement de la passerelle.

---

### 2.23 Dépôt média : l'image se télécharge enfin - v3.16.12

La §2.22 restait ouverte sur un point décisif : est-ce que le CDN du
fournisseur autorise le CORS ? Il ne fallait pas le supposer, il fallait le
mesurer sur une **image réelle**.

#### Le constat (22 octobre, image fournie)

`GET https://platform-outputs.agnes-ai.space/images/t2i/task_…/output_….png`
— réponse **200**, `content-type: image/png`, `content-length: 4510554`
(4,3 Mo), `cache-control: public,max-age=3600`. Et surtout, **le reste est
vide** :

- `access-control-allow-origin` : **absent** ;
- `content-disposition` : **absent** ;
- `vary` : **absent**.

Un second essai en envoyant `Origin: https://fbici.github.io` donne exactement
le même résultat. Conséquences, toutes deux bloquantes :

1. **`fetch(url, {mode:'cors'})` côté navigateur est rejeté** — un appel
   cross-origin sans `Access-Control-Allow-Origin` échoue dès la lecture des
   en-têtes. Les octets ne sont jamais accessibles au JavaScript.
2. **L'attribut `download` d'une ancre ne s'applique jamais en cross-origin**,
   et sans `Content-Disposition: attachment` le navigateur affiche l'image au
   lieu de l'enregistrer.

Autrement dit : le repli mis en place en v3.16.11 (aperçu + message « clique
droit → Enregistrer sous… ») **empêchait le pire** — perdre la page — **mais
ne téléchargeait toujours rien tout seul**. C'est exactement le symptôme
raconté. L'**aperçu**, lui, marche dans tous les cas : un `<img>` n'a besoin
d'aucun CORS.

#### Le correctif : `GET /v1/media?u=<url>`

La passerelle récupère l'image **côté serveur** — là où aucun CORS ne
s'applique — et la renvoie **en téléchargement**. C'est le même mécanisme, et
la même justification écrite, que `resolveMediaRef` (`core.mjs`) qui sert déjà
les images de référence d'une création vidéo.

Réponse : `Content-Disposition: attachment; filename="lsv-output_….png"`,
`Content-Type` d'origine, et l'`Access-Control-Allow-Origin` de la passerelle —
le navigateur peut donc lire les octets et les sauvegarder.

**Périmètre, délibérément étroit** (les journaux citent `media-rejete`,
`media-type`, `media-redirection`, `media-non-connecte`, …) :

| Garde-fou | Effet |
|---|---|
| `GET` **uniquement** | 404 sur une méthode non autorisée |
| **Compte connecté exigé** | 401 sinon ; un jeton anonyme ne donne rien — une image ne peut être produite que par un compte |
| **Liste blanche d'hôtes fermée** | `MEDIA_HOSTS` = `platform-outputs.agnes-ai.space` ; autre hôte → 400 |
| **HTTPS seulement** | `http:` → 400 |
| **Toute redirection ré-examinée** | `res.url` repassée dans la liste : on ne quitte pas l'hôte autorisé au passage → 400 |
| **`image/*` uniquement** | une réponse JSON/HTML → 400 |
| **Corps vide refusé**, **20 Mo max** | 502 / 413 (`MAX_MEDIA_BYTES`) |
| Fenêtre de débit | même `ratePerMin` que le reste, par IP et par visiteur → 429 |
| **Aucun texte amont** | message générique (`MSG_DOWNLOAD`), aucun détail de réponse |
| **Aucune unité de quota** | `classifyRequest('/v1/media')` → `null` |

> **SSRF.** `resolveMediaRef` récupérait **déjà**, sans liste blanche, n'importe
> quelle URL `https://` envoyée dans une création vidéo authentifiée. Cette
> route est donc **plus étroite** que l'existant : hôte unique, type image,
> taille bornée, compte requis, débit limité. Un nouvel hôte s'ajoute en une
> ligne dans `MEDIA_HOSTS`, puis redéploiement.

#### Côté application : trois essais, dans cet ordre

`Utils.triggerDownload` (`scripts/core.js`) devient une chaîne :

1. `data:` / `blob:` → enregistrement direct, **sans réseau** ;
2. `fetch(URL du CDN)` en CORS → si les octets sont accessibles (autres
   hébergeurs, peut-être un jour), aucun coût passerelle ;
3. `GATEWAY_URL + '/v1/media?u=' + encodeURIComponent(url)`, **authentifié**
   par le jeton du compte (`Gateway.withHeaders`) ;
4. sinon `false` → `Handlers.downloadAsset` ouvre l'**aperçu** et explique,
   **jamais un nouvel onglet**.

Chaque échec est mangé au niveau de son essai : un échec du 2 n'empêche pas
le 3, et le 4 n'arrive que si tout a échoué.

**Vérifié par** `tests/gateway.test.mjs` §27 (+25 assertions) : validation
d'URL (HTTPS, hôte, longueur, chaîne illisible), nom de fichier sûr sans
traversée de chemin ni guillemet, 401 sans compte et sur jeton anonyme, 400
sur hôte étranger et sur `http:`, 404 en POST, octets intacts, `attachment`
exact, CORS présent sur la réponse binaire, aucune unité de quota consommée,
appel réseau sortant confirmé côté serveur, aucun secret du fournisseur dans
la requête, réponse non-image refusée, **redirection hors liste blanche
refusée** — et `tests/nonreg.test.js` §4ter (+8) : repli bien déclenché,
paramètre `u` encodé, requête authentifiée par le compte et sans clé secrète,
téléchargement réussi quand la passerelle répond, boucle absente, `data:`
sans aucun appel réseau.

**Nouveaux totaux : non-régression 78/78 · gateway 245/245 · suite 1031.**

> **Déploiement — cette fois la passerelle change.**
> `supabase functions deploy lsv-gateway` **puis** rafraîchir le navigateur
> (v3.16.12). Sans redéploiement, le 3ᵉ essai renvoie 404 et on retombe
> proprement sur l'aperçu — rien ne casse, mais rien ne se télécharge.

---

### 2.24 Montage vidéo : import depuis la bibliothèque - v3.16.13

Deux blocages signalés côté montage, **deux causes distinctes** — le second
n'était pas ce que le message disait.

#### 1. « Image · Luxe » est hébergé chez le fournisseur : le navigateur refuse »

`LibraryImport.fetchBlob` faisait **uniquement** `fetch(url, { mode:'cors' })`.
Or la §2.23 vient de mesurer que le CDN du fournisseur n'a **aucun** en-tête
CORS : cet appel échoue **systématiquement** sur toutes les images, donc
l'import depuis LSV.ai était toujours refusé avec « retourne le télécharger à
la main ». Le repli proposé contournait le problème au lieu de le résoudre.

**Correctif** — `fetchBlob` devient une chaîne, identique à celle de
`Utils.triggerDownload` :

1. `fetch` direct (d'autres hébergeurs, ou ce CDN un jour) ;
2. **`/v1/media?u=…`** de la passerelle : l'image est récupérée côté serveur,
   là où aucun CORS ne s'applique, et revient en octets.

Pour cela, `studio/index.html` charge désormais `../shared/config.js`
(URL de la passerelle + identifiants **publics** uniquement) et le jeton du
compte est lu dans `lsv4_account` — la **même** clé `localStorage` que la
bibliothèque, le Studio étant de même origine. Aucun secret n'entre en jeu.

Un **401** de la passerelle renvoie une raison `session` distincte de `cors`,
avec son propre libellé (« rouvre LSV.ai pour rafraîchir ta connexion ») :
un jeton expiré et un CDN bloqué ne sont pas le même problème et ne
demandent pas la même action.

#### 2. « Import impossible — … : stockage local plein ou bloqué »

Le message mélangeait deux causes **mutuellement exclusives** et ne disait
pas laquelle. Pire : l'erreur du navigateur était **jetée** —
`MediaManager.importFiles` ne conservait que le motif,
`MediaStorage.import` la connaissait mais ne la transmettait pas.

**Correctifs**

- `MediaStorage.explainWriteFailure(err)` : `QuotaExceededError` →
  « stockage local plein **(X Mo utilisés sur Y Mo)** » — l'occupation réelle
  vient de `IDB.estimateUsage()` ; autre nom d'erreur → « écriture refusée
  (nom réel) » ; aucune cause lisible → « indisponible (navigation privée ?) ».
- L'erreur **traverse** maintenant `MediaStorage` → `MediaManager` →
  l'UI : `rejected[].error` est conservé jusqu'au toast.
- Les trois chemins d'import (disque, un par un, « Tout importer ») passent
  par le même libellé.

C'est volontairement un **diagnostic**, pas une suppression de symptôme :
le message affiche maintenant ce que le navigateur sait. Si c'est bien le
quota, l'occupation affichée dira s'il faut libérer des médias.

**Vérifié par** `tests/studio.test.js` §15bis (+10) et §15ter (+6) : config
partagée chargée **avant** `main.js`, import réussi **via** le dépôt média
alors que le CDN direct rejette, URL encodée dans `u`, jeton du compte
présent (et aucun `sk-`), URL de provenance conservée, passerelle absente →
`cors`, 401 → `session` avec libellé non technique, et pour l'écriture :
quota → « plein » sans « ou bloqué », cause nommée affichée, cause absente
sans crash, propagation de `error.name` jusqu'à l'UI.

**Nouveaux totaux : studio 171/171 · suite 1047.**

> **Déploiement** : fichiers statiques uniquement
> (`studio/index.html`, `studio/core/library-import.js`,
> `studio/core/media-manager.js`, `studio/storage/media-storage.js`,
> `studio/ui/media-panel.js`) → **rafraîchir le navigateur** (v3.16.13).
> La passerelle est **inchangée** : le dépôt média de la §2.23 sert déjà.

---

### 2.25 Cause réelle de « écriture refusée (Error) » : IndexedDB n'ouvre jamais - v3.16.14

Le diagnostic de la §2.24 a fait exactement ce qu'on lui demandait : le
navigateur rendait un `Error` **générique** — pas un `QuotaExceededError`.
Le stockage n'était donc **pas plein**. On cherchait dans la mauvaise
direction ; le symptôme désignait un autre défaut, là où personne ne le
regardait.

#### La racine : `S.Storage`, un module qui n'existe pas

`studio/storage/idb.js`, depuis le **premier commit Studio** (`acc30ea`),
gardait l'ouverture de la base derrière :

```js
if (!S.Storage || !S.Storage.supported()) reject(new Error('IndexedDB indisponible'));
```

`S.Storage` **n'a jamais existé** : le symbole n'apparaît dans toute
l'historique git que dans cette ligne, et nulle définition ne l'assigne.
`!undefined` → `true` → `open()` rejetait **à chaque appel**, alors que le
vrai test `IDB.supported()` (« y a-t-il IndexedDB ? ») renvoie `true` : le
navigateur est sain, c'est le code qui refuse avant même d'essayer.

`supported()` des couches applicatives renvoyait donc `true` (IndexedDB
existe bien), l'application décidait d'écrire, puis `open()` échouait
systématiquement. **Aucune écriture locale n'a jamais réussi depuis M1** :

- médias → `MediaStorage.import` → `write-failed` → « écriture refusée
  (Error) » (l'`Error` : c'était son `name`, sa cause « IndexedDB
  indisponible » vivait dans `message`, que le libellé n'affichait pas) ;
- projets → `ProjectStorage.save` → échec : l'autosave s'arrêtait sur
  l'état « erreur », et la création de projet affichait « enregistré »
  malgré l'échec — le projet n'apparaissait pas à l'ouverture suivante.

**Correctifs**

- `open()` vérifie `!IDB.supported()` : la **même** source de vérité que
  `MediaStorage.supported()` et `ProjectStorage.supported()`.
- `explainWriteFailure` affiche maintenant `message` quand `name` est un
  générique `Error` — d'où « écriture refusée (IndexedDB indisponible) » au
  lieu de « (Error) », sanitizé et borné à 60 caractères.
- la création de projet n'affiche plus « enregistré » après un échec.

**Vérifié par** `tests/studio.test.js` §15quater (+8) : garde statique
`S.Storage` interdit, puis comportement avec un faux IndexedDB injecté —
`putMedia` écrit, `ProjectStorage.save` renvoie `ok`, le projet se relit,
et la cause portée par `message` est affichée. **Contrôlé par réintroduction
temporaire du bug** : ces tests tombent alors avec exactement
`IndexedDB indisponible` / `write-failed` — la fuite de non-régression est
bien armée.

**Nouveaux totaux : studio 179/179 · suite 1055.**

> **⚠️ Données avant correction.** IndexedDB n'a jamais rien écrit : à
> l'ouverture, la liste des projets était **vide**. Si un projet était à
> l'écran en mémoire, **exporte-le en JSON** (bouton d'export) avant de
> recharger — seul import/export le préserve.
>
> **Déploiement** : fichiers statiques uniquement
> (`studio/storage/idb.js`, `studio/storage/media-storage.js`,
> `studio/main.js`) → **rafraîchir le navigateur** (v3.16.14). Rien à
> redéployer côté passerelle.

---

### 2.26 L'outil de montage devient réellement utilisable - v3.16.15

Le Studio s'affichait, mais chaque parcours concret s'arrêtait : déposer un
fichier, ajouter une piste, importer depuis LSV.ai, poser une musique,
exporter. Relevé complet sur les sources, puis correction — 11 fichiers,
chaque correctif couvert par des tests.

#### Ce qui bloquait (P0)

- **Boutons « Piste » et « Texte »** : `S.ProjectModel.addTrack` **n'a jamais
  existé** (même famille de fantôme que `S.Storage`, §2.25) → TypeError au
  premier clic. `timeline-view.js` appelle maintenant `TM().addTrack`.
- **Dépôt en timeline** : la position lâchée était calculée puis **écrasée**
  (`appendClip` systématique) → le clip arrivait toujours en bout de piste.
  Maintenant `addClip` à l'endroit lâché, repli en fin de piste si
  l'emplacement est pris, et **création de la piste** (audio notamment)
  lorsqu'aucune n'accepte le média : le dépôt aboutit toujours (§7.2).
- **Bouton « Dupliquer »** : son gestionnaire existait, le bouton était
  **absent** de `index.html` (ajouté).
- **Import depuis LSV.ai** : `HistoryManager.run(project,
  'import-bibliothèque')` passait une **chaîne** là où `run` attend une
  fonction → TypeError : `render()`, `syncButtons()` et
  `setSaveState('dirty')` n'étaient jamais atteints, et le média importé
  **disparaissait au rechargement**. Passage à `begin()` / `commit()`
  explicites dans les trois entrées d'import.
- **La musique n'existait nulle part** : `Compositor.elementFor` ne créait
  rien pour un média sonore, `_elementsForPlayback` ne renvoyait que des
  `<video>`, et `AudioMixer.attach` **refusait** tout ce qui n'était pas
  `VIDEO` → un fichier son ne faisait rien, ni en aperçu ni en export.
  Élément `<audio>` créé et mis en cache, pilotage lecture/son complet,
  `AUDIO` accepté par le mixeur.
- **Export muet** : `_prepareAudio` — qui raccorde chaque média sonore à la
  destination d'enregistrement — **n'était jamais appelé**, et les éléments
  étaient raccordés *après* la construction du flux. Maintenant `await
  _prepareAudio(project)` **avant** `new MediaStream(...)` : le fichier
  produit contient enfin le son.
- **Annulation d'export qui fige** : `cancel()` posait un drapeau, mais la
  boucle s'appuyait sur `requestAnimationFrame` (gelé dès que l'onglet passe
  en arrière-plan) et **rien ne coupait l'enregistreur** → promesse jamais
  résolue, `_running` restait `true` : « Un export est déjà en cours » pour
  le reste de la session. Boucle en `setTimeout`, `recorder.stop()` immédiat
  à l'annulation, session libérée.

#### Ce qui nuisait (P1)

- **Dropzone** : disparaissait dès le premier import → plus de cible de
  dépôt. Elle reste visible et le dépôt de fichiers est écouté sur **tout le
  panneau** médias.
- **Déplacement de clip** : possible uniquement dans la même piste (le drag
  vers une autre piste était perdu). `moveClip` reçoit la piste visée
  (`_trackIdAt`) et le DOM du clip est transposé.
- **Historique inondé** : chaque `input` d'un curseur empilait une entrée →
  un seul réglage consumait les 60 niveaux. `touchHistory()` /
  `closeHistory()` n'ouvrent qu'**une entrée par interaction**, refermée
  après 350 ms ou à la relâche.
- **Qualité d'export ignorée** : `exportSettings.quality` n'était jamais lu.
  `bitrateFor(sequence, quality)` est désormais alimenté par le réglage.
- **Aperçu pouvant se figer** : `elementFor` attendait `loadeddata` **sans
  limite** — un média qui ne se déclenche plus gelait `drawFrame` à vie.
  Attente bornée à 2,5 s ; vignettes d'import bornées aussi (6 s).
- **Vignettes jamais stockées** : `putMedia` recevait `thumbBlob`, variable
  **jamais alimentée** → `getThumb()` retournait toujours `null`. On
  transmet le `thumbData` réellement produit.
- **Clip « muet » invisible** : `drawFrame` sautait le dessin d'un clip dont
  `muted` était vrai — couper le son effaçait l'image. Le muet ne concerne
  plus que le volume, et un média sonore compte comme frame remplie.
- **Bibliothèque LSV.ai** : `list()` écartait tout type hors image/vidéo →
  aucune musique importable depuis le site. Désormais image / vidéo / audio
  (les types non média restent écartés).

**Vérifié par** `tests/studio.test.js` §15quinquies (+23, et §15 adapté à
l'audio) : création de piste, dépôt à la position lâchée et repli en fin de
piste, scission → historique + bouton Annuler actif, import depuis LSV.ai
sans exception avec fin de fonction atteinte, dropzone toujours visible,
élément `<audio>` pilotable, mixeur qui accepte la musique,
`connectToExport` appelé pour chaque média sonore, qualité lue,
**annulation résolue et session libérée**, export complet avec blob et
progression.

**Nouveaux totaux : studio 203/203 · suite 1079.**

> **Déploiement** : fichiers statiques uniquement (`studio/**`) →
> **rafraîchir le navigateur** (v3.16.15). Rien à redéployer côté passerelle.

---

### 2.27 Image géante après import + clip impossible à contrôler - v3.16.16

Deux signalements faits après la §2.26 — qui a réparé l'écriture locale, donc
l'apparition des vignettes et le vrai parcours d'import.

#### 1. « L'élément importé s'affiche en grand, il faut actualiser la page »

Deux causes enchaînées :

- **La vignette existe enfin** (§2.25 : `thumbData` transmis à `putMedia`)
  mais **aucune règle CSS** ne dimensionnait l'`<img>` de `.sv-media-thumb`.
  La vignette fait 320 px de large : l'image s'affichait donc à sa taille
  réelle **dans une boîte de 42 px** — elle sortait du panneau dédié.
- **`migrate()` tronquait `thumb` à 200 caractères** : dès le
  rechargement, la source dataURL était illisible, l'image disparaissait —
  d'où « F5 et tout redevient normal ».

**Correctifs** : `.sv-media-thumb img` en 100 % × 100 % + `object-fit: cover`
(boîte en `overflow: hidden`), `migrate` accepte 120 000 caractères,
`ProjectStorage.serialize()` retire les vignettes du fichier exporté (qui
reste léger et « sans les médias »), et le panneau n'affiche une image que si
la source est un `data:image` complet de plus de 300 caractères — sinon
l'icône de remplacement.

#### 2. « Je clique sur le clip : il prend toute la timeline et déborde »

Cause exacte : `_clipPointerDown` appelait `render()` **avant** de mesurer
l'élément. `render()` vide `#sv-tl-tracks`, donc `getBoundingClientRect()`
portait sur un nœud **détaché** → rectangle `(0,0)` → la condition
`(rect.right - e.clientX) < 6` était **toujours vraie** → le mode était
« recadrer à droite » **à chaque clic**. Impossible de déplacer un clip :
chaque glisser l'allongeait, il finissait par couvrir toute la piste, et
l'annulation ne pouvait pas le replacer.

Trois défauts voisins corrigés en même temps :

- la sélection ne déclenchait **pas** `PropertiesPanel.onSelection` → le
  clip sélectionné n'avait **aucun contrôle** ;
- `HistoryManager.begin()` était appelé dès le clic : un simple clic
  consommait un niveau d'annulation **et** effaçait la pile « rétablir » ;
- **aucun raccourci Ctrl+Z / Ctrl+Y** (seule la barre d'outils annulait) ;
- la piste n'était jamais allongée : un clip plus loin que la largeur calée
  sortait du cadre.

**Correctifs** : zone de saisie mesurée **avant** toute mutation du DOM,
sélection sans reconstruction du DOM (`_markSelection`, l'élément reste
attaché sous le pointeur), ouverture d'historique **au premier mouvement
seulement**, poignées de 8 px visibles au survol/sélection (style CapCut) +
`.sv-clip.dragging`, piste s'allongeant de 4 s de marge dès que le clip la
dépasse (`_ensureLane`), garde `isFinite` sur position/largeur, raccourcis
**Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z**, et un réglage **Cadrage**
(« Remplir » / « Adapter ») ajouté aux propriétés image/vidéo — c'est ce
réglage qui décide si une image en 16:9 est recadrée dans une séquence
9:16 (« l'export n'est pas normal »).

**Vérifié par** `tests/studio.test.js` §15sexies (+15) : règles CSS vignette
et poignées, `migrate` conserve une vignette complète, export JSON sans
vignette, `<img>` seulement si la source est valide, **clic → sélection +
Propriétés sans consommer d'historique**, glisser le centre **déplace** le
clip (durée inchangée), la piste s'allonge avec lui, poignée droite →
recadrage, Ctrl+Z restaure l'état antérieur.

**Nouveaux totaux : studio 218/218 · suite 1094.**

> **Reste à faire** pour une timeline « niveau CapCut » : multi-sélection,
> défilement horizontal à la molette, recadrage au zoom de la timeline,
> keyframes, pistes redimensionnables en hauteur, et alignement magnétique
> réglable. Rien de tout cela n'est cassé aujourd'hui : ce sont des
> ajouts, pas des correctifs.
>
> **Déploiement** : fichiers statiques uniquement (`studio/**`) →
> **rafraîchir le navigateur** (v3.16.16).

---

### 2.28 Disponibilité vidéo, alternatives, Mistral, studio de scénarios — v3.17.0

Cinq demandes menées ensemble. Chaque bloc dit ce qui a été ajouté, ce que les
tests en vérifient, et — en fin de section — ce qui **reste à faire** côté
configuration.

#### 1. « File vidéo pleine » : un état affiché, pas une erreur muette

Le signalement de départ : `503 video_queue_full` retourné au mauvais moment
et traduit en message générique, sans que l'utilisateur sache si la panne est
passagère, durable, ou seulement saturée.

**Ajouts :**

- **`GET /v1/video-availability`** (passerelle) : sonde `GET /v1/models` à
  **coût 0** — aucun média n'est généré — avec cache 60 s et saturation
  `video_queue_full` mémorisée 120 s pour ne pas marteler un amont déjà
  saturé. Sept réponses distinctes : `ok`, `queue_full`, `amont_injoignable`,
  `auth_error`, `amont_erreur`, `unknown` (plus le refus sans compte).
- **Bandeau `#video-availability`** en tête de l'onglet Vidéo
  (`VideoAvailabilityService`) : il affiche ce que la passerelle a **réellement
  observé**, avec l'heure de la mesure — jamais une promesse de délai.
- **Chaînage depuis l'application** : quand `AgnesProvider` reçoit lui-même un
  `video_queue_full`, il appelle `markSaturated()` → le bandeau bascule en
  « file pleine » sans nouvelle sonde inutile. À l'inverse, un échec **mesuré**
  (délai dépassé, 500) ne l'y fait **pas** basculer : on ne prend pas une panne
  pour une saturation.
- **Quotas distincts** : le quota **web** de l'application et le quota **API**
  du fournisseur ne sont jamais confondus. Aucune boucle de reprise cachée,
  aucune promotion silencieuse d'un modèle de repli, et **aucun endpoint de
  santé inventé** — le fournisseur n'en expose pas, la sonde `GET /v1/models`
  est la seule chose à coût nul.

**Vérifié par** `tests/gateway.test.mjs` §28 (20) et
`tests/public.test.js` §11ter (20).

#### 2. Centre « Alternatives vidéo » (onglet Vidéo)

- Six centres gratuits : quota **annoncé sur la page officielle** indiquée
  (champ `source`), vérification du **25 octobre 2026**, et champs
  `i2v` / `filigrane` / `licence` bornés à `oui`, `non`, `non vérifié` —
  **aucune valeur inventée**. **Google Flow** (Veo) est en tête : ses
  « 50 crédits par jour, avec ou sans abonnement » sont écrits sur la page
  officielle des crédits (`support.google.com/flow/answer/16526234`), avec la
  restriction horaire des heures de pointe pour les non-abonnés. Les services
  sans offre gratuite réelle restent écartés (Pika, Luma), de même que Sora
  (service arrêté).
- Panneau repliable avec la mention « Aucune donnée LSV.ai n'est envoyée » :
  ce sont des **sites web** ouverts dans un nouvel onglet de son côté — l'app
  n'appelle jamais leur API, n'ouvre aucun de leurs comptes.
- Dépliage **automatique après un refus de génération vidéo réel**, **jamais**
  après un échec de mesure, et **jamais** de refermeture automatique : l'état
  reste lisible jusqu'à ce que l'utilisateur le ferme.

**Vérifié par** `tests/public.test.js` §11quater (17).

#### 3. Mistral dans le Chat IA

- **Sélecteur dans l'en-tête du chat** (`#chat-model-select`) : modèle intégré
  **et** Mistral Small 4 (`mistral-small-2603` pour l'API). La valeur de chaque
  `<option>` est un **index** : aucun identifiant de modèle ne figure dans le
  DOM public, le libellé affiché reste « Mistral Small 4 », et le choix est
  persisté — une valeur retirée entre deux versions retombe sur le modèle
  intégré au lieu d'être envoyée telle quelle.
- **Routage côté passerelle** (`requestsMistral`) : `/v1/chat*` **et** un
  modèle `mistral-*` → `https://api.mistral.ai`, sinon le fournisseur
  habituel ; un corps illisible retombe sur ce dernier. La **base et la clé
  changent ensemble**, jamais l'une sans l'autre. Le flux SSE est relais tel
  quel.
- **Clé dédiée sans repli** : `provider_api_key_mistral` (back-office) →
  secret serveur `MISTRAL_API_KEY` — **jamais** la clé du fournisseur
  principal. Sans elle : 503 **avant** tout prélèvement de quota, le compteur
  de quota chat reste intact.
- **`GET /v1/providers`** : réservé aux comptes (401 sinon, 404 sur POST),
  renvoie `{chat:{agnes,mistral}}` = « clé configurée ou non » — **jamais** un
  état de service, jamais une valeur. Côté client, l'option sans clé est
  **grisée** avec la mention « non configuré » et le chat annonce le retour au
  modèle intégré par un toast.
- **Back-office** : carte « Clé Mistral (chat IA) » (`renderMistralKey` /
  `initMistralKey`), refus sous 8 caractères, journal d'audit **sans la
  valeur**, `••••4455` affiché.
- **SQL** : `provider_api_key_mistral` ajouté à la contrainte
  `app_settings_key_check` dans `supabase/schema.sql`, plus
  **`supabase/upgrade-mistral.sql`** (drop/add idempotent) pour les bases déjà
  en place. Sans cette migration, l'écriture échoue en base **même si**
  l'interface envoie la clé.
- **Passerelle** : `index.ts` relaie `MISTRAL_API_KEY` / `MISTRAL_API_BASE`
  depuis `Deno.env` ; `.env.example` les documente en commentaire ; le
  classement de quota reste `chat` quel que soit le fournisseur.
- Les scénarios et l'amélioration de prompt (ci-dessous) passent par **le même
  sélecteur** : avec Mistral choisi, ils voyagent aussi par Mistral.

**Vérifié par** `tests/gateway.test.mjs` §29 (21),
`tests/public.test.js` §15 (23) et `tests/admin.test.js` §L3 (21).

#### 4. Studio de scénarios IA — 3 formats

- Nouvel onglet **« Scénarios »** : une idée → un scénario tournable, dans
  trois formats — **Format court** (synopsis + 3 à 5 scènes), **Format long**
  (trois actes, arc narratif, 8 à 12 scènes) et **Storyboard** (champ,
  mouvement de caméra, son ou dialogue).
- **Sortie structurée** en JSON `{title, logline, scenes[]}` pour les trois
  formats : le résultat est rendu champ par champ (titre, accroche, scènes,
  prompt de scène) **sans jamais interpréter du texte libre** — c'est la même
  raison pour laquelle l'Enhancer y a recours.
- **« Ajouter au Storyboard »** : chaque scène devient une scène éditable du
  projet courant (titre, description, prompt, statut `pending`). **Sans projet
  actif, rien n'est écrit** : l'onglet Storyboard s'ouvre pour en créer un.
- **Compte obligatoire** : comme toute génération — sans compte, aucune requête
  ne quitte la page, la saisie est conservée et le message invite à se
  connecter.
- Le format choisi change la **consigne** envoyée (longueur, structure), pas
  le contrat de sortie ni la route : tout passe par `/v1/chat/completions` et
  le quota chat.

**Vérifié par** `tests/public.test.js` §16 (35).

#### 5. Améliorer un prompt existant (avant / après)

- Nouvelle carte **« Améliorer un prompt existant »** dans l'onglet Enhancer :
  deux panneaux **Avant** (le prompt collé, intact) et **Après** (la version
  améliorée), puis copie, « Utiliser pour image » et « Utiliser pour vidéo ».
- **L'Enhancer d'origine reste intact** : il part toujours d'une idée **brute**
  pour produire un prompt structuré ; ce nouvel outil part d'un prompt
  **existant** et ne réécrit rien de la saisie.
- La consigne impose de renvoyer **le seul prompt** (sans titre, sans
  commentaire, sans bloc markdown) — sinon on ne pourrait plus distinguer le
  prompt de ses explications.

**Vérifié par** `tests/public.test.js` §17 (17).

**Nouveaux totaux : non-régression 78 · interface 354 · gateway 286 · admin 179
· studio 218 · contact 154 · suite 1269.**

> **Reste à faire — configuration, pas de code.** Aucune clé Mistral n'existe
> dans ce dépôt ni dans Supabase. Avant d'utiliser le routage Mistral :
> exécuter
> `supabase/upgrade-mistral.sql` (ou un `schema.sql` à jour) → redéployer la
> passerelle → saisir la clé dans `/admin/` → Paramètres, ou injecter le secret
> `MISTRAL_API_KEY`. Tant qu'elle est absente, toute requête vers un modèle
> Mistral est refusée (503) et le chat reste sur le modèle intégré — le
> sélecteur du chat ayant été retiré en v3.17.5 (§2.33), plus aucun écran
> n'envoie une telle demande : un état affiché, **jamais une intégration
> présentée comme terminée**.
>
> **Déploiement** : `supabase/functions/lsv-gateway/**` est à redéployer,
> `supabase/**` à exécuter dans Supabase, le reste est statique → rafraîchir
> le navigateur (v3.17.0).

### 2.29 Corrections d'affichage et Google Flow — v3.17.1

Retours d'utilisation après v3.17.0 : trois corrections, aucun changement de
promesse fonctionnelle — Agnes reste le modèle par défaut pour tout (chat,
Scénarios, Améliorateur) et Mistral reste une option facultative, jamais
requise.

- **Icône « Storyboard » affichée en toutes lettres** : la ligature
  `view_storyboard` n'existe pas dans Material Symbols — la troisième tuile
  du Studio de scénarios affichait le nom de l'icône en texte brut, qui
  débordait et cassait la mise en page de la tuile. Remplacée par
  `splitscreen` (`index.html` et `SCENARIO_MODES`). **Garde ajoutée** : §12
  de `public.test.js` refuse désormais toute icône absente de `MS_LIGATURES`
  (95 noms, chacun vérifié dans le dépôt officiel `google/material-design-icons`
  **et** sur le chemin de production `fonts.gstatic.com`) : un nom inventé
  échoue les tests au lieu de s'afficher cassé chez l'utilisateur.
- **Sélecteur de modèle et bouton d'envoi (onglet Chat)** : le sélecteur est
  une pastille lisible — icône en couleur d'accent, chevron dessiné,
  survol, texte en gras — et le bouton d'envoi un disque qui se relève au
  survol, s'enfonce au clic et porte un anneau de focus clavier. Plus aucun
  contrôle natif brut ; aucun libellé, aucune valeur d'index ni comportement
  de choix modifié (tests §15 inchangés).
- **Google Flow en tête du centre « Alternatives vidéo »** : 6ᵉ entrée, quota
  lu sur la page officielle des crédits Google
  (`support.google.com/flow/answer/16526234`) : « With or without a
  subscription, you receive 50 Google Flow credits per day » — non reportés,
  recharge au premier usage, vidéo sans abonnement indisponible aux heures de
  pointe (14 h-17 h UTC), filigrane invisible SynthID toujours présent.
  Meilleure qualité gratuite actuellement disponible (Veo) ; champs bornés
  comme les autres (`i2v` et `licence` en « non vérifié »). §11quater passe
  de 5 à 6 services, la page officielle des crédits remplace la mention
  « Veo écarté » de §2.28.

**Vérifié par** `tests/public.test.js` §12 (icônes), §11quater (6 services) ·
**totaux : interface 354 · suite 1269.**

### 2.30 Suppression de compte, refroidissement 30 jours, libellé du bouton — v3.17.2

Retours d'utilisation après v3.17.1 : l'utilisateur n'avait **nulle part où
supprimer son compte**, et après une inscription par e-mail non confirmé le
bouton du formulaire restait figé sur « Créer le compte » alors que le
formulaire était passé en connexion.

- **Suppression de compte (panneau Compte)** : nouveau bouton « Supprimer mon
  compte » sous « Se déconnecter ». Deux clics pour agir — le premier arme le
  bouton (rouge franc) avec la mention explicite que compte **et** créations
  locales sont effacés, le second exécute. La suppression passe par la
  **fonction d'environnement `delete-account`** (jamais le navigateur, qui n'a
  pas la clé de service) : elle inscrit l'e-mail dans `public.deleted_emails`,
  purge les événements et compteurs du compte, puis supprime le compte via
  l'API admin GoTrue (`auth.admin.deleteUser`). Le profil part en cascade
  (clé étrangère → `auth.users`). Sur l'appareil, toutes les données locales
  `lsv4_*` (projets, bibliothèque, historique, conversations) sont purgées et
  l'écran d'accueil s'ouvre à nouveau.
- **Refroidissement de 30 jours** : la table `public.deleted_emails` conserve
  l'e-mail supprimé 30 jours. **Sans policy** : ni anon ni authenticated n'y
  touchent — seule la fonction `delete-account` (clé de service) y écrit. La
  fonction SQL `public.email_cooling_down()` (SECURITY DEFINER, exposée à anon
  et authenticated) ne renvoie **que** la date de fin de refroidissement, ce
  qui permet au formulaire d'afficher « Compte supprimé récemment : réessaie
  après le 29 novembre 2026. » **avant** même d'appeler l'inscription — sans
  requête inutile, sans fuite de qui a supprimé quoi. Garde-fou serveur en
  bonus : un trigger `BEFORE INSERT` sur `auth.users` refuse la création d'un
  e-mail en refroidissement, même si le client était contourné. Sans serveur
  (projet non configuré), aucune décision n'est prise et l'inscription tente
  sa chance.
- **Libellé du bouton après inscription** : `submit()` restaurait dans son
  `finally` le libellé capturé **avant** le basculement de mode (« Créer le
  compte » restait affiché sur le formulaire de connexion). Le libellé est
  désormais recalculé depuis le mode courant à chaque fin d'envoi.
- **Événement analytics `account_deleted`** ajouté à la liste blanche
  (`analytics_events`) : les suppressions restent visibles dans les
  statistiques du back-office.

**Déploiement** (obligatoire pour activer la suppression) :

```bash
# 1. Migration (idempotente) — Dashboard Supabase → SQL Editor → Run
#    sur supabase/upgrade-delete-account.sql
# 2. Fonction d'environnement
npx supabase functions deploy delete-account
```

Le front suit le dépôt (GitHub Pages) : après le push, recharger la page.

**Vérifié par** `tests/public.test.js` §7ter (fichiers SQL/fonction, armement
en deux clics, jeton envoyé, purge locale, refroidissement avant inscription,
libellé « Se connecter » après inscription non confirmée) ·
**totaux : interface 384 · suite 1299.**

### 2.31 Isolement des comptes, CORS Cloudflare, mobile — v3.17.3

Retours après v3.17.2, dont un **bug de sécurité** : deux comptes sur le même
navigateur partageaient projets, bibliothèque, historique et conversations —
toutes les données créatives vivaient sur des clés localStorage fixes.

- **Isolement des données par compte (sécurité)** : les clés créatives
  (`lsv4_projects`, `lsv4_assets`, `lsv4_history`, `lsv4_conversations`,
  `lsv4_locks`, `lsv4_counters`, `lsv4_timing`) sont désormais suffixées par
  l'identifiant du compte (`…__u<uid>`) via `StorageService.setOwner()`,
  appelé au démarrage et à chaque connexion/déconnexion. Deux comptes sur le
  même appareil ne partagent plus rien ; au retour du compte A, ses données
  sont intactes. Les données créées **avant** toute connexion sont adoptées
  par le **premier** compte connecté (jamais par le suivant). Les
  préférences d'appareil (thème, auto-download, modèle de chat…) restent
  globales. Les caches mémoire des services et les compteurs sont vidés à
  chaque changement de compte. Le Studio (`library-import.js`) lit la
  bibliothèque du compte connecté.
- **CORS Cloudflare** : `https://lsv-ai.lestudioviral.workers.dev` rejoint la
  liste des origines autorisées par défaut des trois fonctions
  (`lsv-gateway`, `lsv-contact`, `delete-account`) — le second miroir du site
  appelle donc désormais les API comme GitHub Pages. **Redéployer les trois
  fonctions** ; si `ALLOWED_ORIGINS` est défini comme secret dans Supabase,
  y ajouter le domaine workers.dev.
- **Mobile — bouton Paramètres** : sur téléphone, le panneau de droite
  (réglages, compte, conseils) n'est plus empilé en bas de chaque page : un
  sixième bouton « Paramètres » dans la barre de navigation du bas
  l'affiche ou le masque à la demande (état `panel-open`, refermeture
  automatique au changement d'onglet).
- **Mobile — remontée en haut** : `switchTab()` remet la page en haut
  (fenêtre + conteneur principal) : cliquer « Chat » depuis le bas de
  l'accueil affiche bien le haut de la page Chat, plus un écran vide.
- **Responsive des pages statiques** : en-têtes de `/a-propos/` et
  `/contact/` adaptés aux petits écrans (liens texte masqués, marque +
  bouton studio conservés, héros resserré).
- **Fichier de vérification Google** `google830a692cd2d78a2e.html` ajouté au
  dépôt (Search Console).

**Déploiement** :

```bash
npx supabase functions deploy lsv-gateway --no-verify-jwt
npx supabase functions deploy lsv-contact
npx supabase functions deploy delete-account
```

Le front suit le dépôt (GitHub Pages **et** Cloudflare Workers) : recharger
les deux sites après le push.

**Vérifié par** `tests/public.test.js` §7quater (suffixe `__u`, adoption,
invisible pour un autre compte, CORS des trois fonctions, bouton Paramètres,
remontée en haut, fichier Google) ·
**totaux : interface 410 · suite 1325.**

### 2.32 Chat : standard par défaut, échec rapide, réponses copiables — v3.17.4

Retours après v3.17.3 sur le chat IA.

- **Standard par défaut, à chaque chargement** : le choix de modèle
  (Standard / Mistral Small 4) vit désormais **en mémoire pour la session** —
  plus rien n'est écrit en stockage local. À chaque ouverture de l'app, le
  modèle est **Standard (intégré)** : un modèle défaillant ne survit pas à la
  session qui l'a révélé. Une valeur inconnue reste refusée et le sélecteur
  annonce toujours le modèle actif.
- **Échec rapide, plus de faux compteur** : le repli du chat réutilisait la
  file de rejeu des générations image/vidéo — en cas de 429, l'écran restait
  bloqué plusieurs minutes sur ses points de suspension pendant que le bandeau
  d'état affichait « Génération en cours… », sans rapport avec une demande de
  chat, et aucune réponse n'arrivait. Le chat tente désormais **stream + un
  seul repli non fluide**, échoue en moins d'une seconde, affiche un toast
  honnête (jamais de détail technique), retire l'indicateur de saisie et
  libère le flux. Le bandeau d'état n'est **plus jamais** touché par le chat.
- **Réponses façon chatbot** : chaque bloc — question **et** réponse — porte
  sa petite icône de copie en bas (presse-papiers + toast de confirmation ;
  avertissement honnête si la copie est impossible). Les listes à puces et
  numérotées de la réponse sont rendues en vraies listes HTML, en plus du
  gras, de l'italique et du code déjà soutenus.

**Déploiement** : front uniquement — aucune fonction Edge ni migration.
Recharger GitHub Pages **et** Cloudflare Workers.

**Vérifié par** `tests/public.test.js` §15 (23, choix de session sans
persistance) et §15bis (13 : défaut standard au chargement, deux essais
maximum sur 429, aucune mention « Génération en cours », échec en moins de
3 s, listes structurées, copie des deux blocs) ·
**totaux : interface 423 · suite 1338.**

### 2.33 Résultats d'images par compte, sélecteur Mistral retiré — v3.17.5

Retours après v3.17.4, deux corrections :

- **Résultats d'images suivent le compte** : les cartes affichées en bas de
  l'onglet Image (et Vidéo) n'étaient rechargées qu'au démarrage de la page —
  après un changement de compte (connexion, déconnexion) dans la même session,
  les résultats du compte précédent restaient affichés alors que la
  bibliothèque, elle, était déjà isolée. Les grilles sont désormais **toujours
  vidées puis relues à chaque changement de propriétaire**
  (`StorageService._invalidate` → `restoreResultsFromLibrary`) : un compte ne
  voit **jamais** les résultats d'un autre, même quand il n'a rien.
- **Sélecteur de modèle retiré du chat** : l'option Mistral (choix de session
  en mémoire depuis v3.17.4) ne fonctionnait pas — un choix qui ne marche pas
  n'est pas présenté comme marchant. Le chat n'offre plus qu'**un seul
  modèle, le standard intégré** ; `#chat-model-select`, `CHAT_MODELS`,
  `setModel` / `refreshAvailability` disparaissent du front, ainsi que leur
  pastille CSS. **Rien côté serveur** : le routage `requestsMistral` de la
  passerelle et la clé du back-office sont conservés (aucun redéploiement),
  mais plus aucun écran n'envoie de demande Mistral. Le back-office annonçait
  une « option grisée côté client » : il annonce désormais honnêtement
  « requêtes Mistral refusées (503) », ce qui est réel.

**Déploiement** : front uniquement — GitHub Pages et Cloudflare Workers ;
aucune fonction Edge ni migration.

**Vérifié par** `tests/public.test.js` §15 (12 : sélecteur absent, en-tête
sans identifiant de fournisseur, modèle unique, code de choix retiré, requête
vers la passerelle portant le modèle standard) et §7quater (+2 : grilles de
résultats restaurées puis vidées au changement de compte) ·
**totaux : interface 414 · suite 1329.**

### 2.34 Référence d'image réellement envoyée + bibliothèque en Image — v3.17.6

Retours après v3.17.5, deux défauts sur l'onglet Image :

- **La référence n'était jamais prise en compte** : la carte « Image de
  référence » collectait les fichiers dans `UIState.imageRefs`, mais
  `ImageService.generate` ne recevait que `(prompt, size)` — le corps de la
  requête ne contenait strictement aucun champ d'image : la génération
  « Image + Prompt » envoyait donc le prompt seul. Le client envoie
  désormais les références dans `extra_body.image` (contrat documenté
  Agnes Image 2.1 Flash : tableau d'URLs publiques ou de data-URIs), et
  **aucun champ n'est ajouté** sans référence — le corps de la génération
  simple reste strictement inchangé.
- **Bibliothèque en Image, comme en Vidéo** : l'onglet Image ne proposait
  que « Mon appareil ». La carte a désormais les mêmes deux onglets que la
  vidéo (appareil / bibliothèque) : on réutilise une création déjà
  générée (jusqu'à 4 — le fournisseur accepte la composition
  multi-images), avec doublon refusé, compteur d'usage et vignette ; la
  nouvelle image générée apparaît immédiatement dans la grille de
  référence.
- **Passerelle : `extra_body.image` résolu côté serveur** (nouveau
  `resolveImageRefs`) — mêmes garanties que la vidéo : URL de
  bibliothèque téléchargée ici puis encodée (le navigateur ne peut pas :
  CORS), data-URI d'appareil transmis **tel quel**, URL morte ou réponse
  non-image → 400 **avant** tout appel au fournisseur, avec remboursement
  du quota et aucun détail technique dans la réponse. Le reste du corps
  (prompt, taille, `response_format`) est préservé à l'identique.

**Déploiement** : **redéployer la Gateway** — `core.mjs` a changé :
`npx supabase functions deploy lsv-gateway --no-verify-jwt` — puis
rafraîchir GitHub Pages **et** Cloudflare Workers. Tant que l'ancienne
version tourne, les URLs de bibliothèque partent vers l'amont telles
quelles, sans borne ni vérification : le correctif complet (bornes,
400 propre, remboursement) exige le redéploiement.

**Vérifié par** `tests/public.test.js` §14bis (22 : onglets, sélection
depuis la bibliothèque, doublon, `extra_body.image` portant les URLs,
corps sans référence inchangé, aucun fetch côté client) et
`tests/gateway.test.mjs` §23bis (18 : data: intact, URL encodée, champs
préservés, 400 avant l'amont, aucune fuite) ·
**totaux : interface 436 · suite 1369.**

---

### 2.35 Bibliothèque : format réel de chaque création - v3.17.7

**Constat** : toutes les vignettes de la bibliothèque étaient forcées
dans un cadre unique `aspect-ratio: 9/16` avec `object-fit: cover` —
un paysage 3:2 était recadré en portrait et toutes les créations
s'affichaient sous la même forme, quel que soit leur format réel.

**Ce qui change** :

- `LibraryView._item` pose un `aspect-ratio` **inline calculé à partir
  des métadonnées** de l'asset : `metadata.size` (« 1536x1024 ») d'abord,
  puis `metadata.ratio` (« 16:9 » — la voie des vidéos, dont
  `metadata.size` porte une définition comme « 1080P »). Sans
  métadonnée, l'image reçoit la classe `natural` : la boîte épouse le
  fichier, **aucun recadrage imposé** ; une vidéo sans ratio déclaré
  garde le portrait historique 9/16.
- `.library-grid` passe en **mosaïque en colonnes** (`columns: 190px`,
  `break-inside: avoid`, `margin-bottom` par tuile) : les rangées
  n'alignent plus toutes les tuiles à la même hauteur, chaque
  vignette garde la sienne ; la requête mobile passe à `columns: 140px`.
- Le cadre unique 9/16 disparaît de `.lib-item-media` ; le mode naturel
  (`.natural`, `height: auto`, `object-fit: contain`) est verrouillé
  par les tests.

**Déploiement** : fronts uniquement — rafraîchir GitHub Pages **et**
Cloudflare Workers ; **aucun redéploiement de Gateway** (aucun fichier
serveur modifié).

**Vérifié par** `tests/public.test.js` §14ter (12 : ratio exact par
vignette, mode naturel sans métadonnée, vidéo 16:9, mosaïque, tuiles
entières entre colonnes, aperçu/actions/badge conservés) ·
**totaux : interface 448 · suite 1381.**

---

### 2.36 Logo néon officiel partout + vidéos de résultats dans leur ratio - v3.17.8

**Constat (retour utilisateur)** : le nouveau logo « Logo néon 3D
LSV.ai » devait devenir LE logo de LSV.ai sur tout le site, favicon
compris ; et les cartes de résultats vidéo étaient encore recadrées
dans un cadre unique 9/16 (`object-fit: cover`) — le même défaut que
celui corrigé pour la bibliothèque en v3.17.7.

**Ce qui change** :

- **Logo** : `Logo néon 3D LSV.ai.png` (1254², 2,3 Mo) est déposé à la
  racine sous le nom web **`logo-lsv.png`** (redimensionné 512×512,
  fond transparent), décliné en **`favicon.png`** (64×64, 13 Ko) et
  **`apple-touch-icon.png`** (180×180). L'ancien `lsv.jpg` (276 Ko) est
  retiré du dépôt : plus aucune page ne le référence.
- **Remplacements partout** : favicon + apple-touch des 5 pages
  (accueil, à propos, contact, studio, back-office), `og:image` /
  `twitter:image` / JSON-LD de l'accueil, `preload`, logo de la page
  d'accueil (`#welcome-logo`), marques de pied de page (à propos,
  contact) et **logo de la barre latérale** — le `div` « LSV » devient
  `<img class="sidebar-logo" src="./logo-lsv.png" alt="LSV.ai">` sur
  fond sombre `#0d1220` (les coins transparents du PNG s'y fondent).
- **Résultats vidéo** : `.result-media video { aspect-ratio: 9/16 }`
  disparaît de `styles/studio.css` ; `UI.createVideoCard` pose le ratio
  de la génération (`UIState.videoRatio`) en inline et
  `restoreResultsFromLibrary` celui de l'asset (`metadata.ratio`) — sans
  ratio valide, la carte épouse le fichier (format réel, aucun
  recadrage).

**Déploiement** : fronts uniquement — rafraîchir GitHub Pages **et**
Cloudflare Workers ; aucune redéploiement de Gateway (aucun fichier
serveur modifié).

**Vérifié par** `tests/public.test.js` §14quater (19 : signatures PNG
des 3 actifs, zéro référence à `lsv.jpg` sur les 5 pages, favicon,
`og:image`/`twitter:image`/JSON-LD au nouveau nom, barre latérale en
image, cadre 9/16 disparu du CSS, ratio en direct et à la restauration,
format naturel sans métadonnée) + §10 et SEO réalignés,
`tests/admin.test.js` K2, `tests/studio.test.js`,
`tests/contact.test.mjs` · **totaux : interface 467 · suite 1400.**

---

### 2.37 Carrousels vidéo de l'accueil (v3 → V1 en haut, v4 → V2 en bas) - v3.17.9

**Constat (retour utilisateur)** : deux nouvelles vidéos (`v3.mp4`,
`v4.mp4`) devaient rejoindre l'accueil **sans créer d'emplacement
supplémentaire** — chacune des deux places vidéo existantes devient un
carrousel : en haut, la nouvelle v3 est montrée **d'abord**, puis
l'ancienne V1 ; en bas, v4 d'abord, puis V2.

**Ce qui change** :

- Les deux emplacements gardent **un seul `<video>`** (mêmes cadres,
  mêmes posters `4.jpg` / `5.jpg`) avec une playlist dans
  `data-carousel` (`v3.mp4|V1.mp4` en haut, `v4.mp4|V2.mp4` en bas) —
  le premier fichier de la liste est celui affiché en premier.
- L'attribut `loop` disparaît : `WelcomeView.initVideoCarousels()`
  (appelé à l'init de l'accueil) écoute `ended` et bascule sur la
  vidéo suivante, en boucle infinie, avec `play()` protégé (autoplay
  refusé = poster inchangé, jamais d'erreur).
- `assets/showcase/v3.mp4` (3,6 Mo) et `assets/showcase/v4.mp4`
  (8,9 Mo) ajoutés au dépôt ; `sitemap.xml` : `lastmod` des 3 URL
  porté au 2026-11-01.

**Déploiement** : fronts uniquement — rafraîchir GitHub Pages **et**
Cloudflare Workers ; aucune redéploiement de Gateway.

**Vérifié par** `tests/public.test.js` §10 (4 nouvelles assertions :
têtes de playlist v3/v4, playlist `data-carousel` + gestionnaire
`ended` sans `loop`, présence des fichiers) ·
**totaux : interface 469 · suite 1402.**

---

### 2.38 Domaine public unique : le Workers - v3.17.10

**Constat (retour utilisateur)** : le site est en ligne publiquement sur
**deux** hébergeurs — GitHub Pages (`fbici.github.io/lsv-ai`) **et**
Cloudflare Workers (`lsv-ai.lestudioviral.workers.dev`) — mais sitemap,
`canonical` et `og` pointaient tous vers Pages, alors que le lien public
de référence est le Workers.

**Ce qui change** :

- **SEO basculé sur `https://lsv-ai.lestudioviral.workers.dev/`** :
  `sitemap.xml` (les 3 `<loc>`), `Sitemap:` de `robots.txt`, `canonical` +
  `og:url` + `og:image` + `twitter:image` + JSON-LD des 3 pages
  (accueil, à propos, contact), lien « Ouvrir LSV.ai » d'à propos et
  toutes les URLs de `llms.txt`. Les URL Workers n'ont pas de segment
  `/lsv-ai/` : la racine du domaine remplace exactement ce préfixe.
- **E-mails de contact** (`lsv-contact/templates.mjs`) : liens du pied
  et de la réponse automatique (URL et texte du lien) vers le Workers.
- **Côtes serveur inchangés** : les listes CORS (`ALLOWED_ORIGINS`) des
  3 fonctions incluaient **déjà** `https://lsv-ai.lestudioviral.workers.dev`
  — aucun impact sur la génération, le contact ni la suppression.
- La copie GitHub Pages reste en ligne (mêmes fronts) mais le
  `canonical` désigne désormais le Workers comme origine à indexer.

**Déploiement** : fronts (GitHub Pages **et** Cloudflare Workers) +
`npx supabase functions deploy lsv-contact --no-verify-jwt` (liens
d'e-mails à jour).

**Vérifié par** `tests/public.test.js` (sitemap/robots sans aucun reste
`github.io`, `canonical` + `og:url` de l'accueil sur le domaine public)
et `tests/contact.test.mjs` (canonical Contact) ·
**totaux : interface 471 · suite 1404.**

---

### 2.39 LSV Motion Studio — Sprint 1 : audit et architecture - v3.18.0

**Objectif du module** : nouveau moteur professionnel de vidéos animées
SVG (scénario IA → scènes vectorielles → personnages → animation → voix /
dialogues / sous-titres → musique → **export MP4**), en complément sans
remplacement de l'existant.

**Sprint 1 (livrables documentaires, aucun code applicatif touché)** :

- **Rapport d'audit** (`docs/motion-studio/01-audit.md`) : stack complète,
  services réutilisables (`AgnesProvider`, `ScenarioService`, `QuotaService`,
  passerelle + quotas), systèmes vidéo existants (génération IA, montage
  `studio/` avec export `MediaRecorder` déjà validé), écarts (pas de GSAP,
  pas de TTS, pas de moteur SVG/sous-titres), points d'intégration sûrs.
- **Architecture** (`02-architecture.md`) : sous-application **`motion/`**
  autonome (patron `studio/`), arborescence des 6 familles de modules
  (`core`, `svg`, `anim`, `audio`, `render`, `storage`, `ui`), schéma des
  flux, stratégie d'export **alignée sur le Studio** (canvas →
  `captureStream` → `MediaRecorder`, MP4 sinon WebM, pas de FFmpeg.wasm —
  Pages sans COOP/COEP), unique ajout au frontend : lien sidebar
  `.nav-ext` (neutre pour `nonreg` qui retire `.nav-ext`).
- **Modèles & contrats** (`03-modeles.md`) : `MotionProject`, `Character`,
  `MotionScene`, `Layer`, `AudioTrack`, `SubtitleCue` ; schéma **strict** du
  Directeur IA (JSON validé/normalisé, jamais de texte libre) réutilisant
  l'appel chat existant (quota `chat`, compte connecté) ; abstraction
  `VoiceService` (durées **mesurées**, jamais estimées).
- **Tests & risques** (`04-tests-risques.md`) : 7ᵉ suite `motion.test.js`
  (patron jsdom/`check()`), 9 critères de validation finaux mappés sur
  preuves auto + manuelles, 10 risques (fournisseur TTS, export temps
  réel, perf SVG→canvas, GSAP/jsdom, quota chat, sync audio…) avec
  mitigations, limites assumées (pas de labiale réaliste en v1).

**Vérifié** : `npm test` **1404/1404** (aucune modification de code
applicatif) · encodage conforme.

---

### 2.40 LSV Motion Studio — Sprint 2 : générateur de scènes SVG - v3.19.0

**Objectif du sprint** : premier code applicatif du Motion Studio — un
générateur complet de scènes SVG à partir d'une idée, sans animation (Sprint
3) ni interface avancée (Sprint 4).

**Ce qui a été construit** :

- **`motion/core/schema.js`** — le modèle `MotionProject` : constantes
  (formats 16:9/9:16/1:1, 7 expressions, 8 gestes, 8 décors, transitions,
  30 FPS, limites de longueur), `validatePlan` (erreurs listées, plan
  rejeté proprement), `sceneDuration` / `totalDuration`, `uid`.
- **`motion/core/director.js`** — le Directeur IA : prompt strict pour un
  **seul** objet JSON (jamais de texte libre), `extractJson` réparable
  (blocs markdown + équilibrage des accolades manquantes), `normalize`
  (replis, troncatures, enums, ids `mo_chr_`/`mo_scn_`), `generate`
  (session requise → « Connexion requise », idée ≥ 8 caractères, passerelle
  `/v1/chat/completions` avec quota `chat`, échec → `HTTP <status>`),
  `fromScenario` (réutilise un scénario existant), `sessionToken`.
- **`motion/svg/engine.js`** — le moteur de rendu : `renderScene` (viewBox,
  décor de fond, tri `zIndex` stable, ids `g-<scène>-<couche>`,
  `display:none` pour les couches masquées, repli visible en cas d'erreur),
  `renderLayer` (personnages **pieds à l'origine** — pas de décalage), la
  réplique pilote l'expression et le geste du personnage qui parle,
  `layerFromElement`, `buildLayers` (éléments IA + dialogues → couches,
  idempotent).
- **`motion/svg/components.js`** — 23 composants vectoriels (rect arrondi,
  étoile, flèche, téléphone, ordinateur, tasse, livre, ampoule, horloge,
  chaise, table, boîte, sac, voiture, porte, enseigne, plante, argent,
  balle, commerces, immeubles, générique), chaque nœud porte `data-comp`.
- **`motion/svg/characters.js`** — personnages SVG : géométrie pieds
  exactement à `y=0`, 7 expressions du visage, 8 poses (membres), coiffure
  stable déterministe (4 styles), palettes par personnage, pose/expression
  inconnues **ramenées aux valeurs par défaut**.
- **`motion/svg/decorators.js`** — 8 décors sans aléatoire (city-day,
  market, abstract…) ; ids de dégradés préfixés par l'id de scène.
- **`motion/index.html` + `motion/motion.css` + `motion/main.js`** — la
  sous-application autonome (patron `studio/`) : idée → sélecteurs
  (format, narration, style, animation) → bouton **Générer** → scène SVG,
  liste des scènes, journal ; plan de démonstration 3 scènes / 2
  personnages chargé au démarrage ; namespace `window.LSVMotion`.
- **Lien sidebar** `index.html` — « Motion » (`.nav-ext`, badge NEW) sous
  « Montage » : neutre pour `nonreg` qui retire `.nav-ext`.
- **`tests/motion.test.js`** — **7ᵉ suite** (117 assertions) : intégration
  de la page réelle en jsdom (démo rendue, clic scène 2, recharge),
  schéma (`validatePlan`), directeur (extraction/normalisation/génération
  sans réseau), `fromScenario`, moteur SVG (ordre des couches, ids uniques,
  masquage, repli personnage absent), personnages (expressions, poses,
  palettes), décors, composants.

**Limites assumées** : pas encore d'animation (Sprint 3), pas de voix ni
sous-titres (Sprint 5), pas d'export (Sprint 6), le Directeur IA exige un
compte connecté (quota `chat`).

**Vérifié** : `npm test` **1521/1521** (7 suites : 78 + 471 + 304 + 179 +
218 + 154 + 117) · encodage conforme · aucun secret côté client.

---

### 2.41 LSV Motion Studio — Sprint 3 : animation et timeline - v3.20.0

**Objectif du sprint** : donner vie aux scènes — horloge de lecture,
transitions entre scènes, gestes/entrées des couches et transport de
lecture, avec GSAP **vendorisé localement** (aucun CDN).

**Ce qui a été construit** :

- **`motion/vendor/gsap.min.js`** — GSAP **3.13.0** téléchargé une fois et
  commité (72 Ko, en-tête de licence inclus) ; la page ne charge aucun
  script externe d'animation.
- **`motion/anim/timeline.js`** — `Timeline.create(plan)` : segments par
  scène (durées éditoriales), `play/pause/stop/toggle`, `seek` borné,
  `tick(dt)` **déterministe** (avance manuelle, utilisable sans rAF —
  c'est ce que testent les suites), `sceneAt`, `progress`, boucle,
  événements `tick/scene/state/end`, pilote rAF démarré seulement par
  `play()` ; `formatTime` (mm:ss).
- **`motion/anim/transitions.js`** — les 5 transitions du schéma (fondu,
  glissements gauche/droite, zoom, coupe) : `describe()` **pur** (sans
  GSAP) + `apply()` qui pose le tween (`fromTo`) ou bascule
  instantanément si GSAP est absent.
- **`motion/anim/gestures.js`** — 11 presets (entrées `fade-up`,
  `fade-in`, `pop`, `bounce`, `slide-*`, `spin` ; gestes `talk`, `point`,
  `react` ; respiration `idle`) ciblant l'**ancre `.mo-anim`** ajoutée
  dans chaque couche par `engine.js` (le transform d'position de la couche
  reste intact) ; `presetFor` mappe les entrées du plan (les deux clés
  `element` (contrat IA) et `target` (forme normalisée) sont acceptées),
  `playScene` joue les entrées avec leur `at`, `killScene` nettoie.
- **`motion/main.js`** — toutes les scènes sont rendues en **emplacements
  empilés** (`.mo-scene-slot`, un seul `.active`) ; `showSlot` gère la
  transition d'entrée, la sortie en classe `.leaving`, les gestes à chaque
  passage et la barre de scène ; la timeline est branchée au transport.
- **Transport** (`motion/index.html` + CSS) — lecture/pause, arrêt,
  scrubber borné à la durée, compteur `mm:ss / mm:ss`, case boucle ;
  l'icône suit l'état ; scrubbing → changement de scène en direct ;
  clic sur une scène = seek au début de son segment.
- **`tests/motion.test.js`** — section 10 (**173 assertions** au total) :
  GSAP chargé, segments/durée/bornes/`seek`/`tick`/boucle/fin de course/
  événements, transitions (describe pur + tween GSAP + coupe instantanée),
  gestes (presets, `presetFor`, ancre `.mo-anim`, cibles, `playScene`),
  transport réel (contrôles, bornes, lecture/pause, scrub → scène 2,
  stop → début), zéro erreur console.

**Limites assumées** : voix/sous-titres (Sprint 5), export (Sprint 6) ;
sans GSAP tout fonctionne en coupe instantanée (repli gracieux).

**Vérifié** : `npm test` **1577/1577** (7 suites : 78 + 471 + 304 + 179 +
218 + 154 + **173**) · encodage conforme · aucun secret côté client ·
aucun CDN d'animation.

---

### 2.42 LSV Motion Studio — Sprint 4 : studio d'édition - v3.21.0

**Objectif du sprint** : transformer la prévisualisation en studio
d'édition — manipuler les scènes, les couches, les répliques et les
personnages, avec annuler/rétablir et sauvegarde des projets.

**Ce qui a été construit** :

- **`motion/core/history-manager.js`** — annuler/rétablir par snapshots
  JSON du plan (`seed/record/undo/redo`), pile bornée à 50, état courant
  consultable ; boutons ↶ ↷ dans le transport (disabled tant que vide).
- **`motion/storage/project-storage.js`** — sauvegarde localStorage
  (`lsv4_motion_projects`, 20 projets max) : `save/load/list/remove` en
  **copie JSON intégrale (aller-retour sans perte de champs)**,
  `exportJson` (fichier) / `importJson` (parse + `validatePlan` strict,
  jamais de plan cassé) ; les blobs audio viendront en IndexedDB au
  Sprint 5.
- **`motion/ui/scenes-panel.js`** — opérations du modèle `addAfter`
  (scène vierge valide : titre, durée 4 s, décor abstract, ids
  `mo_scn_`), `removeAt` (refuse la dernière scène), `move`
  (réordonner) + rendu de la liste (mêmes classes que Sprint 2).
- **`motion/ui/properties-panel.js`** — édition de la scène courante
  (titre, durée 2–30 s, décor, transitions, narration), des **répliques**
  (texte ≤ 500, personnage, expression, geste, ajout/suppression ;
  changement de personnage → `rebuildScene`), et de la **couche
  sélectionnée** (X, Y, échelle, opacité, visibilité).
- **`motion/ui/characters-panel.js`** — personnages : nom, 4 couleurs de
  palette (peau/cheveux/primaire/secondaire), voix, suppression (purge
  des répliques pointant vers lui + régénération des couches), ajout
  (`mo_chr_`), plancher d'un personnage minimum.
- **`motion/ui/timeline-view.js`** — bande des scènes sous le transport :
  segments **proportionnels aux durées**, scène active surlignée, tête de
  lecture au temps réel, clic = seek.
- **Sélection par clic** dans la scène (`closest('[data-layer]')`, fond
  exclu) → panneau de propriétés ; toute mutation passe par
  `App.mutate(libellé, fn)` : historique + reconstruction complète des
  emplacements + panneaux, sans perdre la scène active.
- **Barre d'outils** : Enregistrer, sélecteur « Mes projets… »
  (ouverture), Exporter (JSON + téléchargement), Importer (fichier,
  validé avant application) ; outils scène (ajouter / monter / descendre /
  supprimer).
- **`motion/svg/engine.js`** — extraction de `buildSceneLayers` +
  `rebuildScene(plan, scène)` : régénère les couches d'une scène après
  édition (dialogue → pose/expression, personnage renommé, etc.).
- **`tests/motion.test.js`** — section 11 (**230 assertions** au
  total) : history (bornes, pile, redo à vide), storage (aller-retour
  intégral, export/import, refus), opérations de scènes, `rebuildScene`,
  structure des panneaux, segments de timeline, clic-couche → édition X
  → undo/redo, édition de réplique + undo, outils scène, personnages
  (renommage/ajout/suppression + undo), sauvegarde bouton, état propre
  après recharge, zéro erreur console.

**Limites assumées** : sauvegarde locale (pas de sync cloud), export
fichier manuel (pas d'auto-save), IndexedDB audio différé au Sprint 5.

**Vérifié** : `npm test` **1634/1634** (7 suites : 78 + 471 + 304 + 179 +
218 + 154 + **230**) · encodage conforme · aucun secret côté client.

---

### 2.43 LSV Motion Studio — Sprint 5 : voix, dialogues & sous-titres - v3.22.0

**Objectif du sprint** : la parole — synthèse vocale réelle segment par
segment, durées **mesurées**, scènes recalées sur l'audio et sous-titres
synchronisés éditables, sans jamais simuler un fichier son.

**Choix du fournisseur TTS (décision définitive — risque R1)** : Piper
TTS local via `@mintplex-labs/piper-tts-web` (MIT, vendorisé dans
`motion/vendor/piper/`) — synthèse WebAssembly **dans le navigateur**,
sans clé ni secret, voix françaises (siwis / tom / gilles), sortie WAV
réelle dont la durée se mesure à l'entête. Candidats écartés et
motivés : **Agnes** (fournisseur de la passerelle : aucun endpoint TTS
documenté — chat / image / vidéo seulement), **Web Speech API** (aucun
blob → ni mesure ni export MP4), **OpenAI / ElevenLabs / Google TTS**
(clé absente du projet → non activable ; règle : aucun secret côté
client), **Edge TTS non officielle** (fragile, conditions incertaines),
**StreamElements** (réponse 401 fermée), **Google TTS** (pas d'en-tête
CORS). Modèles et binaires wasm sont téléchargés une fois à la première
génération (CDN publics + cache OPFS), sans effet sur le reste de l'app.

**Ce qui a été construit** :

- **`motion/audio/voice-service.js`** — abstraction du contrat §8
  (`available()` / `generate({text, voice, style}) → {blob, duration,
  words}`) avec fournisseurs interchangeables (`register` / `useProvider`) ;
  mesure de durée à trois étages : entête **RIFF/WAV exacte** →
  `AudioContext.decodeAudioData` → `<audio>`, sinon erreur honnête (jamais
  une durée inventée) ; cache mémoire des blobs + persistance IndexedDB
  best-effort ; écoute d'aperçu.
- **`motion/storage/idb.js`** — base `lsv-motion`, store `blobs`
  (patron Studio) : `put/get/delete/prune` ; `supported()` faux sous
  jsdom → repli mémoire sans plantage. Le JSON du projet reste en
  localStorage (API synchrone du Sprint 4 préservée).
- **`motion/audio/narrator.js` / `dialogue.js`** — génération **par
  segment** (narration par scène, réplique par réplique) : statuts
  `pending | ready | error` + message affiché, **régénération
  indépendante** (un échec ne bloque ni les autres segments ni le reste du
  projet), voix du personnage rattaché, jamais de simulation.
- **`motion/audio/audio-mixer.js`** — mise en page des pistes (narration
  en 0, répliques dans l'ordre, écart 0,25 s **sans aucun recouvrement**,
  durées = mesures réelles, scène recalée dans les bornes 2–30 s,
  `durationSource: audio`, `scene.dialogue[i].start/duration` synchronisés,
  une piste en erreur ne décale pas les autres) + niveaux (volume, fondus
  d'entrée/sortie linéaires, master) en **logique pure testable** ; graphe
  Web Audio réel (`supported()` false sous jsdom, patron Studio).
- **`motion/audio/subtitles.js`** — découpage classique **≤ 42
  caractères** et social **≤ 3 mots** ; cues issues des textes mais
  **bornées par les fenêtres audio mesurées** (répartition
  proportionnelle, fin exacte sur la piste) ; **éditée à la main =
  conservée** (`manual: true` survit aux rebâtissages et régénérations).
- **Interface « Voix & sous-titres »** : génération de la scène active /
  de toutes les voix, liste des pistes (écouter · régénérer · supprimer,
  statut coloré + durée mesurée), sélecteur de style et case
  « Affichés », édition des cues avec badge « mani » ; journal honnête
  des erreurs (fournisseur, panne, décodeur absent).
- **`motion/core/schema.js`** — `defaultAudio` / `defaultSubtitles` /
  `ensureProject` : les plans sauvés avant le Sprint 5 se chargent sans
  cassure.
- **`tests/motion.test.js`** — section 12 (**317 assertions** au total) :
  contrat VoiceService + mesure WAV exacte, mock de test (double, jamais
  en production) + erreurs propagées, niveaux/fondus, mise en page sans
  recouvrement (clamp 30 s, piste en erreur sans effet), narrator /
  dialogue (régénération, échec indépendant, durée conservée),
  découpage 42 car. / 3 mots + conservation de l'édition, structure et
  scripts de l'interface, génération réelle via l'UI, zéro erreur
  console.

**Limites assumées** : première génération = téléchargement du modèle de
voix (dizaines de Mo, caché en OPFS) ; pas de synthèse hors ligne sans
ce cache ; rythme/intonation non pilotables (Piper n'expose ni `rate` ni
`pitch`) ; test navigateur manuel restant : génération Piper réelle sur
Chrome (modèle téléchargé, WAV mesuré, écoute).

**Vérifié** : `npm test` **1721/1721** (7 suites : 78 + 471 + 304 + 179 +
218 + 154 + **317**) · encodage conforme · aucun secret côté client.

---

### 2.44 LSV Motion Studio — Sprint 6 : export vidéo & non-régression - v3.23.0

**Objectif du sprint** : exporter le plan en **vrai fichier vidéo** (MP4 ou
WebM), en temps réel, avec les voix mixées et les sous-titres incrustés —
puis prouver qu'aucune des 6 suites historiques n'a cassé.

**Choix d'export (déjà validés par l'audit §5-7, jamais de FFmpeg.wasm)** :
`canvas.captureStream(fps)` + `MediaRecorder`, la timeline de l'aperçu
rejouée en temps réel (un seul moteur de temps aperçu/export),
rasterisation du SVG vivant à chaque frame. MP4/H.264+AAC si le navigateur
le sait, sinon WebM — l'extension suit **toujours le conteneur réel**
(jamais de faux renommage). 30 s de vidéo ≈ 30 s d'export : prix assumé de
zéro dépendance (GitHub Pages sans COOP/COEP → pas de SharedArrayBuffer).

**Ce qui a été construit** :

- **`motion/render/capability.js`** — détection honnête (patron Studio) :
  capture canvas, MediaRecorder, codecs, `bestMime/bestExt/bestLabel`,
  messages français sans jargon sous jsdom ; `summary()` affiche le format
  **réellement** produit (ou « export indisponible »).
- **`motion/render/svg-to-canvas.js`** — sélection de scène à l'instant t,
  encodage de la transform GSAP du slot, boîte « meet » (letterbox), cue de
  sous-titre actif : **logique pure testée sous jsdom** ; rasterisation
  réelle (SVG sérialisé → image → `drawFrame`) réservée au navigateur.
- **`motion/render/exporter.js`** — contrats `preflight(plan, stage) →
  message|null` et `export(plan, onProgress, stage) → {blob, ext, mime,
  duration}` (mêmes noms que le Studio) ; boucle **timer** (pas de rAF gelé
  en arrière-plan), annulation propre, résolution bornée au Full HD, débit
  ~0,12 bit/pixel/image (qualité élevée/standard), pool d'`<audio>`
  réutilisé (`createMediaElementSource` n'appelle qu'une fois par élément),
  synchro audio par **fenêtres mesurées** + niveaux/fondus du mixer,
  sous-titres dessinés dans le canvas, une seule session à la fois, échecs
  en messages honnêtes (aucune exception propagée).
- **`motion/audio/audio-mixer.js`** — bus d'export `connectExport()` /
  `disconnectExport()` : les mêmes gains que l'aperçu alimentent la
  `MediaStreamDestination` (sans quoi le fichier serait silencieux).
- **`motion/ui/export-dialog.js`** — boîte modale : résumé honnête
  (format/résolution/fps/durée), preflight **bloquant le démarrage** si le
  navigateur ne peut pas exporter, qualité, barre de progression,
  annulation, téléchargement automatique + lien manuel, événement
  `motion_export_completed` via `LSVAnalytics` (no-op si absent).
- **Interface** : bouton « Exporter la vidéo » dans la barre haute,
  transport neutralisé pendant l'export (l'horloge appartient à
  l'exporteur), badge Sprint 6.
- **`tests/motion.test.js`** — section 13 (**366 assertions** au total) :
  capability sous jsdom + faux navigateur (MP4 / WebM / aucun mime),
  preflight (plan absent, sans scène, aperçu absent, navigateur incapable),
  refus d'export sans exception, résolution/débit bornés, svg-to-canvas
  (scènes, matrice, letterbox, `cueAt`, `drawFrame` sur ctx mock), mixeur
  sans AudioContext, structure scripts/bouton, boîte d'export (ouverture,
  message, démarrage désactivé, double ouverture, fermeture, réouverture),
  zéro erreur console.

**Limites assumées** : export temps réel uniquement (pas d'accélération) ;
l'onglet doit rester visible pour que gestes et transitions GSAP
s'animent (rAF de l'aperçu) — la boucle d'encodage, elle, est un timer et
ne s'interrompt pas ; police Inter des SVG remplacée par la sans-serif
système à la rasterisation (Google Fonts hors contexte image) ; test
navigateur manuel restant : export MP4 réel sur Chrome (fichier lisible,
AV sync).

**Vérifié** : `npm test` **1770/1770** (7 suites : 78 + 471 + 304 + 179 +
218 + 154 + **366**) · encodage conforme · aucun secret côté client.

**Correctifs de production (v3.23.1)** : en production, l'import dynamique
de Piper se résolvait depuis l'URL du script (`motion/audio/…`) et non du
document → 404 sur le worker ; le journal affichait des détails techniques
(URL, chemins internes). Import désormais résolu via
`new URL('./vendor/piper/…', document.baseURI)`, détails réservés à
`console.warn`, journal et infobulles de piste passent par
`sanitizeErrorText()` (fallback « Erreur technique » quand il ne reste que
du résidu). `npm test` **1777/1777** (Motion : **373** assertions, +7).

---

### 2.45 LSV Motion Studio — Sprint 7a : atelier de création - v3.24.0

**Objectif** : que l'utilisateur cadre entièrement sa vidéo AVANT la
génération — idée, direction artistique complète (style, ton, nombre de
scènes), voix — dans un parcours unique, sans quitter la page.

**Ce qui a été construit** :

- **Champs Ton & Scènes** (carte « Ton idée ») : `tone` existait déjà dans
  le prompt du Directeur mais sans contrôle dans l'interface ;
  `scenesTarget` (0 = libre 3-6, sinon cible exacte) est nouveau —
  `directionFromForm` → `promptFor` (« - nombre de scènes : 8 (respecte ce
  nombre) » + règle adaptée) → `normalize` (borné à `SCENES_MAX`).
- **Sélecteur de voix** `#mo-voice-pick` : options alimentées par
  `VoiceService.available().voices` (source unique : les 3 voix Piper
  locales), valeur `auto` par défaut. Le choix vit dans
  `plan.audio.voiceDefault` — rétrocompatible (`ensureProject` le rajoute
  aux projets anciens), porté sur tout plan créé (génération ou démo) et
  restauré à l'ouverture d'un projet sauvé.
- **Résolution vocale** : `Narrator.narratorVoice` et
  `Dialogue.voiceOfCharacter` honorent la voix choisie — priorité :
  voix explicite du personnage > voix de l'atelier > genre du personnage.
- **Prompt IA** : le champ ton (déjà present côté Directeur) est maintenant
  piloté depuis l'UI ; le nombre de scènes est transmis et la règle « 3 à 6
  scènes » devient « N scènes (exactement) » quand une cible est choisie.
- **Badge** : « Sprint 7 · atelier ».

**Tests** — section 14 (**391 assertions** Motion, +18) : champs présents,
options de voix (auto + 3), lecture du formulaire, contenu du prompt,
propagation `normalize`, rétrocompatibilité `ensureProject`, priorités de
résolution vocale (personnage > atelier > genre), aller-retour
sélecteur ↔ plan via `change`, conservation à rechargement, zéro erreur
console.

**Vérifié** : `npm test` **1795/1795** (7 suites : 78 + 471 + 304 + 179 +
218 + 154 + **391**) · encodage conforme · aucun secret côté client.

---

### 2.46 LSV Motion Studio — Sprint 7b : rendu hors du commun - v3.25.0

**Objectif** : que l'outil ait une présence visuelle digne de ses
capacités — parcours guidé, mode théâtre, compte à rebours — sans jamais
mentir sur les capacités du navigateur.

**Ce qui a été construit** :

- **Stepper de création** `#mo-stepper` : Idée → Plan → Voix → Export,
  états `is-done` / `is-active` recalculés à chaque rendu de panneaux,
  saisie de l'idée (`input`), génération vocale et événement
  `motion_export_done` (dispatché par la boîte d'export au succès).
- **Mode théâtre** : bouton `#mo-theater` sur la scène → `requestFullscreen`
  avec détection honnête (sous jsdom : « Plein écran indisponible » dans le
  journal, zéro exception), icône suivant `fullscreenchange`, CSS
  `:fullscreen` dédié (scène pleine hauteur, fond noir, sans vignette).
- **Compte à rebours 3-2-1** (case « Rebours », hors par défaut) : overlay
  chiffre animé sur la scène, lecture différée de 3 s, annulation propre
  par Stop / second clic / scrub / changement de plan.
- **Habillage premium** : fond ambiant multicouche, topbar translucide
  floutée, cartes en entrée décalée + survol relevé, bouton principal en
  dégradé lumineux, scène à lueur teal + vignette, transport en pilule,
  playhead lumineux, journal à liseré coloré, barres de défilement du
  thème, `prefers-reduced-motion` respecté.
- **Tests** — section 15 (**407 assertions** Motion, +16) : structure de
  la page, stepper (transitions d'états sur saisie/voix/export), théâtre
  honnête, cycle complet du rebours (3 affiché → Stop annule → 3 s puis
  lecture réelle), styles et mouvement réduit, zéro erreur console.

**Vérifié** : `npm test` **1811/1811** (7 suites : 78 + 471 + 304 + 179 +
218 + 154 + **407**) · encodage conforme · aucun secret côté client.

---

### 2.47 Sécurité back-office + pool de 4 clés API - v3.26.0

**Objectif** : refermer le trou de sécurité de l'écran admin (aucune
inscription depuis `/admin/`) et mettre en place, comme dans le code source
Studio Film, un **pool d'au moins 4 clés API** ajoutées depuis le back-office
et enregistrées directement dans Supabase, avec rotation automatique côté
serveur.

**Sécurité — plus aucune création de compte depuis `/admin/`** :

- `admin/index.html` : suppression du bouton `#signup-toggle` (« Créer un
  compte »), de l'indice `#signup-hint` et du champ `#login-name-field`.
- `admin/admin.js` : suppression du mode inscription entier (`State.mode`,
  `setMode`, `buttonLabel` à deux états, branche `auth.signUp`, messages
  associés) — l'écran n'émet **que** `signInWithPassword`.
- `admin/admin.css` : retrait des styles `.auth-switch` / `.auth-hint`.
- L'inscription publique légitime (section « Compte » de l'app) est
  **inchangée**. Recommandation : désactiver aussi *Enable Sign Ups* dans
  Supabase Dashboard si vous ne voulez plus aucune autre voie.
- Tests **adaptés** (jamais supprimés) : `tests/admin.test.js` §I →
  vérifications négatives (éléments absents, `admin.js` sans `auth.signUp`,
  soumission qui n'appelle que `signInWithPassword`) ; `tests/public.test.js`
  → `admin.js` **sans** `signUp`.

**Pool de clés API (≥ 4, rotation serveur)** :

- **Stockage** : `app_settings.provider_api_key_pool` au format JSON
  `[{"key":"sk-…","label":"Clé 1","active":true}, …]`.
  - `supabase/schema.sql` : clé ajoutée à la contrainte
    `app_settings_key_check` (17 clés) ;
  - migration **`supabase/upgrade-key-pool.sql`** (idempotente, à exécuter
    une fois dans le SQL Editor **avant** d'utiliser la carte).
- **Passerelle** (`lsv-gateway/core.mjs`) :
  - `resolveKeyCandidates` : clé dédiée de l'outil → **pool actif** → clé
    partagée → secret serveur `AGNES_API_KEY` (mistral exclus) ;
  - `fetchWithKeyPool` : tente les candidats dans l'ordre — **429 → cooldown
    60 s + clé suivante**, **401/403 → pause 15 min + clé suivante**, autres
    réponses sans retry, toutes en échec → dernier statut renvoyé tel quel ;
  - état de cooldown en mémoire d'isolate (jamais en base) ; quota prélevé
    **une seule fois** avant la boucle (aucun double prélèvement) ;
  - `SETTINGS_KEYS` enrichi **à la fin** (verrou du premier élément
    `provider_api_key` préservé).
- **Back-office** : carte « **Pool de clés (4 minimum)** » dans Paramètres —
  ajout une à une (8 car. min., doublons refusés, libellé optionnel), liste
  `••••derniers4` + libellé + badge actif/inactif + retrait unitaire, compteur
  « n clés » avec alerte sous 4, bouton « Vider le pool ». Écriture via le
  client anon + RLS `is_admin()` ; le journal d'audit enregistre l'opération
  **sans jamais la valeur** de clé.
- **Tests** : `tests/admin.test.js` §L4 (+23) et `tests/gateway.test.mjs`
  §21B (+17) — rotation 429, toutes les clés tentées, cooldown sauté à la
  requête suivante, pause après 401, cascade dédiée/pool/partagée/secret,
  JSON corrompu sans plantage, clé inactive ignorée, migration fournie.

**Vérifié** : `npm test` **1848/1848** (7 suites : 78 + 471 + 321 + 199 +
218 + 154 + **407**) · encodage conforme · aucun secret côté client.

---

### 2.48 LSV Motion Studio - Sprint 8a : voix off en aperçu + sous-titres - v3.27.0

- **Voix off pendant l'aperçu** : nouveau `motion/audio/preview-player.js`
  (`M.PreviewAudio`), mécanisme repris du rendu (`exporter.js`) —
  pool d'éléments `<audio>` **un par piste `ready`** (réutilisés entre
  lectures, recréés seulement si le `blobKey` change), fenêtre de piste en
  **temps de scène** (starts relatifs à la scène), niveau
  `AudioMixer.levelFor(track, local, {masterVolume})` (volume × fondus ×
  master) posé **directement sur l'élément** — pas de graphe Web Audio en
  aperçu, l'exporteur détacherait les gains à la fin de l'export ;
  rejeu/seek/pause automatiques à chaque tick, scène changeante,
  pause/arrêt/fin de lecture → coupure immédiate.
- **Contrats honnêtes** : silencieux pendant un export
  (`Exporter.isRunning()`), no-op sous jsdom (garde `URL.createObjectURL` +
  `play().catch()` — aucune erreur console), zéro requête réseau.
- **Sous-titres synchronisés façon Studio Film** : `#mo-sub-overlay` enfant
  de `#mo-stage` (bandeau bas, `z-index` 4 sous le rebours théâtre),
  cue active via `SVGToCanvas.cueAt`, **surlignage mot à mot**
  (`.mo-sub-word` / `.is-on`, réécriture du DOM uniquement au changement de
  mot), masqué hors cue et si `plan.subtitles.enabled === false`.
- **Survie aux rebuilds** : `buildSlots()` réinsère l'overlay (nœud
  permanent capturé avant le `innerHTML = ''`) ; `wireTimeline()` rebind
  `M.PreviewAudio` à chaque nouvelle horloge (nouveau plan ou édition).
- **Tests** : `tests/motion.test.js` **§16** (+21) — intégration page
  (overlay + script dans l'ordre), cue affichée, mot surligné qui progresse
  (début → fin), désactivation/réactivation, pool + volume `levelFor`,
  scène sans voix en pause puis reprise, export muet, réinsertion après
  édition (`mutate`), stop à 0, zéro erreur console.

**Vérifié** : `npm test` **1869/1869** (7 suites : 78 + 471 + 321 + 199 +
218 + 154 + **428**) · encodage conforme · aucun secret côté client.

---

### 2.49 LSV Motion Studio - Sprint 8b : interface repliable - v3.28.0

- **Topbar repliable** : « Exporter la vidéo » reste **toujours visible** ;
  Enregistrer, Mes projets…, Exporter (JSON) et Importer regroupés dans
  `#mo-topbar-extra`, repliés derrière la bascule `#mo-topbar-toggle`
  (`aria-expanded`, icône `unfold_less`/`unfold_more`, état persisté en
  `localStorage` « lsv-motion-topbar », défaut **ouvert**). Badge à
  « Sprint 8 · studio ».
- **Cartes repliables** : bouton de repli (`.mo-card-fold`) injecté dans
  chaque `.mo-card-title` sauf Plan de production (affichage conditionnel
  existant `mo-card-hidden`) ; repli = classe `.mo-card-collapsed` (seul le
  titre reste visible, chevron pivotant, `prefers-reduced-motion` respecté),
  état persisté **par carte** en `localStorage` « lsv-motion-folds ».
  Défaut : **secondaires repliés** (Propriétés, Journal, Personnages),
  essentiels dépliés (Ton idée, Scènes, Voix & sous-titres).
  Nouveaux ids : `mo-idea-card`, `mo-scenes-card`, `mo-chars-card`,
  `mo-log-card` ; compteurs/boutons Scènes regroupés dans
  `.mo-card-title-right` (alignement préservé).
- **Propriétés auto-ouvertes** au clic sur une couche du stage
  (`selectLayerFromEvent`) : dépliage transitoire qui n'écrase pas le choix
  enregistré.
- **Tests** : `tests/motion.test.js` **§17** (+17) — structure topbar
  (export vidéo hors groupe, actions regroupées), bascule + persistance,
  un repli par carte, défauts secondaires, repli manuel Scènes mémorisé,
  auto-ouverture Propriétés au clic couche, habillage, zéro erreur
  console. Adaptations : badges « Sprint 7 » → « Sprint 8 » (§5 et §13).

**Vérifié** : `npm test` **1886/1886** (7 suites : 78 + 471 + 321 + 199 +
218 + 154 + **445**) · encodage conforme · aucun secret côté client.

---

### 2.50 Sécurité Supabase - RLS complet et lignes propres - v3.28.1

Audit de sécurité exigé avant le push des sprints 8 :

- **RLS sur les 8 tables** du projet, aucune oubli : `analytics_events`,
  `admin_emails`, `app_settings`, `admin_logs`, `profiles`, `usage_counters`,
  `deleted_emails`, `contact_messages` — ré-affirmée par la migration
  **`supabase/upgrade-rls.sql`** (idempotente, à exécuter dans le Dashboard →
  SQL Editor, rappelée en §4.2).
- **Règle « chaque utilisateur ne voit que ses propres lignes »** : deux
  nouvelles policies de lecture — `authenticated_select_own_events`
  (`analytics_events.user_id = auth.uid()`) et `usage_select_own`
  (`usage_counters.user_id = auth.uid()`) — en plus de `profiles_select_own`
  déjà en place. Les lignes des autres comptes et le compteur global
  (uuid zéro) restent réservés à la liste blanche `is_admin()` ; `anon`
  n'a toujours qu'un INSERT strictement contrôlé sur `analytics_events`.
- **`service_role` jamais dans le navigateur** : nouvelle vérification
  automatisée (`tests/public.test.js`) parcourant tout le front
  (js/html/css, hors `tests/` et `supabase/`) et échouant sur `service_role`
  ou `sb_secret_`. La seule clé côté client reste la clé **anon** publique,
  elle-même neutralisée par les RLS ; `service_role` n'existe que dans
  `supabase/functions/` (Edge Functions, serveur).
- **Tests** : `tests/public.test.js` **+5** (migration idempotente,
  2 policies lignes propres, 8 tables sous RLS, zéro clé service_role
  dans le front).

**Vérifié** : `npm test` **1891/1891** (7 suites : 78 + 476 + 321 + 199 +
218 + 154 + 445) · encodage conforme · aucun secret côté client.

---

### 2.51 Motion Studio - refonte UI « Obsidienne & Or » - v3.29.0

Refonte visuelle complète du studio selon le design system « Obsidienne & Or »
(Art Déco, cinématographique, mécanique) : l'interface ne doit plus ressembler
à un panneau d'administration.

- **Badge de sprint supprimé** : plus aucune information de développement
  interne affichée (test d'absence `.mo-badge` en place).
- **Palette stricte** : Noir Obsidienne `#08080D`, Charbon `#141414` /
  `#0A0A0A`, bordures `#292938`, Or Métallique `#D4AF37` (dégradé
  `#F4E4BC → #D4AF37 → #B8860B`), blanc, gris. **Tous les accents
  verts/teal supprimés du CSS** ; seules les couleurs illustratives des
  scènes SVG (le « vidéo » produit) sont conservées — c'est du contenu,
  pas de l'habillage. Le rouge reste uniquement en sémantique d'erreur.
- **Topbar** : fond obsidienne translucide + flou 20px, logo
  « LSV Motion Studio » en serif doré Playfair Display, **ligne de
  progression Art Déco Idée → Plan → Voix → Export** déplacée dans
  l'en-tête (point doré pulsant sur l'étape active, gris foncé sinon),
  « Exporter la vidéo » en dégradé Or texte noir avec **effet brillance**
  au survol (shine), « Enregistrer » en bouton fantôme doré.
- **Panneaux latéraux** : fond Charbon translucide + flou, bordure
  `#292938`, coins 16px, lueur dorée subtile ; titres de cartes en serif.
- **Formulaires** : selects natifs remplacés par des selects customisés
  (chevron doré, hover bordure Or/50, focus Or), textarea obsidienne à
  focus Or, cases à cocher custom dorées, « Générer le plan (IA) » en
  dégradé Or + icône sparkles + lueur au survol.
- **Canvas central** : lueur d'ambiance dorée derrière l'écran, transport
  et contrôles en Or, barre de progression dorée (thumb doré luisant),
  blocs de timeline en cartes Charbon — scène active bordée et lavisée
  d'or, playhead doré.
- **Scènes & voix** : cartes Charbon, scène active bord Or + lueur,
  flèches de réorganisation Or, boutons voix fond Charbon texte Or,
  transitions `all .3s ease-in-out` partout, focus `ring` Or.
- **Icônes** : Material Symbols (vecteurs fins) conservés, **zéro emoji**,
  zéro composant natif non stylé.
- **Tests** : `tests/motion.test.js` **+4** (palette sans vert, palette
  Or/Obsidienne, stepper dans l'en-tête, titres serif) ; les 2 checks
  « badge Sprint 8 » adaptés en checks d'absence.

**Vérifié** : `npm test` **1895/1895** (7 suites : 78 + 476 + 321 + 199 +
218 + 154 + **449**) · encodage conforme · aucun secret côté client.

---

### 2.52 LSV Motion Studio - Sprint 9 : images IA, Ken Burns & « Générer la vidéo » - v3.30.0

Mécanisme des 2 codes de référence « Studio Film » : une idée → un plan →
lecture → **bouton « Générer la vidéo »** qui produit une vraie vidéo animée
(images IA par scène + voix off + Ken Burns). Correction du bug « image
figée unique » et nettoyage UI (stage vide au chargement, topbar fermée,
carte Personnages retirée, démo neutre).

- **Bouton « Générer la vidéo »** (`#mo-generate-video`, movie_creation) dans
  la carte Plan de production : pour chaque scène sans `background.imageSrc`,
  appelle `M.ImageService.generateSceneImage` (passerelle
  `POST /v1/images/generations`, modèle `agnes-image-2.1-flash`, JWT de
  session uniquement — **zéro clé côté client**), puis `generateVoiceAll()`,
  reconstruction + lecture automatique. Échec partiel = repli décor + journal
  honnête ; quota images N par compte côté Gateway.
- **`motion/core/image-service.js`** (nouveau) : `promptOf` (imagePrompt sinon
  direction), `sizeFor` selon format (1024x576 / 1024x1024 / 576x1024),
  `extractUrl` (url ou b64 → data-URI), erreurs 401/429/500 lisibles.
- **Schéma & Directeur** : `imagePrompt` validé (string, clamp 300) ;
  `background.imageSrc` (https/data:image) normalisé — le Directeur envoie le
  champ `imagePrompt` dans le contrat IA.
- **Fond image → SVG** : `engine.js` rend un `<image class="mo-bg-image"
  data-bg-image>` plein cadre (`preserveAspectRatio slice`) **à la place** du
  décor procédural ; personnages/objets restent au-dessus ; repli décor si
  pas d'image.
- **Ken Burns** : presets `ken-burns-in` / `ken-burns-out` dans `gestures.js`
  (durée surchargeable) ; `playScene` applique un Ken Burns lent **auto** sur
  tout fond image sans `scene.animation` — fini l’image figée.
- **UI Sprint 9** : topbar secondaire **fermée par défaut** (toggle juste
  avant « Exporter la vidéo », `aria-expanded` + icône `unfold_more`) ;
  placeholder idée neutre (sans Bénin) ; **stage vide au chargement** (plus de
  `#mo-stage-empty`, plus de démo auto — clic `#mo-demo` pour charger) ;
  **carte Personnages supprimée** du HTML (modèle `plan.characters` conservé
  pour dialogues/voix/chips) ; `FOLD_DEFAULT = ['mo-props-card', 'mo-log-card']`.
- **Démo renommée** : Noah / Léa, « Noah lance son studio », villes génériques
  (aucun Kofi / Cotonou / Bénin dans `main.js`).
- **Tests** : `tests/motion.test.js` **449 → 476** (+27) — §9 chargement vide
  puis clic démo, §11 modèle persos sans UI carte, §17 topbar fermée + toggle
  adjacent, **nouvelle §18** (imagePrompt schéma/directeur, `<image>` fond,
  Ken Burns durée + auto, image-service sans clé, bouton générer vidéo).

**Vérifié** : `npm test` **1922/1922** (7 suites : 78 + 476 + 321 + 199 +
218 + 154 + **476**) · encodage conforme · aucun secret côté client.

---

### 2.53 LSV Motion Studio — v3.31.0 : voix navigateur, export robuste, sans démo, topbar en menu

Retours utilisateur : l'export vidéo « ne sort pas » (échecs silencieux), le
plan de démonstration doit disparaître complètement, la voix doit basculer
automatiquement sur la voix du navigateur quand la connexion au modèle échoue,
et l'en-tête doit suivre la maquette (Exporter → plein écran → bascule, actions
en menu déroulant).

- **Repli voix automatique** (`motion/audio/voice-service.js`) : fournisseur
  `browser` (Web Speech API) — si Piper échoue (réseau / module absent),
  `generate()` bascule **sans erreur** sur la voix du navigateur :
  `{blob: null, provider: 'browser', duration: ESTIMÉE ≈15 car./s bornée à
  0,6–120 s, fallback: <cause>}` ; nouveaux `speak()`, `stopSpeak()`,
  `trackText()`, `estimateBrowserDuration()` — la durée n'est **jamais**
  présentée comme mesurée.
- **Pistes en voix navigateur** (`narrator.js`, `dialogue.js`) : `tts:'browser'`,
  `blobKey:null`, ancien blob purgé ; aperçu via `preview-player.js` (synthèse
  une fois par fenêtre de piste, coupée hors fenêtre et à l'arrêt) ; bouton
  Écouter → `VS.speak()` ; journal « durée estimée » ; à l'**export**, message
  honnête : ces pistes sont *silencieuses dans le fichier* (aucun audio
  exportable depuis la Web Speech API).
- **Export robuste** : `recorder.start(250)` protégé (try/catch + nettoyage +
  `_running = false`), boucle `tick` rattrapée (erreur → arrêt propre au lieu
  d'un export fantôme), `videoExport()` **refuse visiblement** quand un export
  tourne (plus de clic muet), appel `Exporter.export` encapsulé dans
  `export-dialog.js` (message + bouton réarmé).
- **Démo supprimée** : `DEMO_RAW`, `loadDemo`, `#mo-demo` et le hint associé
  retirés — le stage reste vide jusqu'à une **génération IA** ou un **import
  JSON** ; les tests chargent un plan de test 3 scènes via
  `App.setPlan(App.applyVoicePick(normalize(...)))`.
- **Topbar (maquette)** : ordre « Exporter la vidéo » → plein écran → bascule ;
  groupe de droite sans retour à la ligne ; actions secondaires en **menu en
  surimpression** (`position:absolute`, aligné à droite sous l'en-tête,
  refermé au clic extérieur, état mémorisé) ; `#mo-export-video` en largeur
  auto (fini le `width:100%` hérité).
- **Tests** : `tests/motion.test.js` **476 → 505** (+29) — absence totale de
  démo (page + sources), ordre topbar / menu surimpression / clic extérieur,
  repli browser (Piper en panne → voix navigateur, `speak`, `trackText`,
  narrateur `tts:'browser'` sans blob, échec propagé sans Web Speech),
  robustesse export (sources protégées + refus visible si déjà en cours).

**Vérifié** : `npm test` **1951/1951** (7 suites : 78 + 476 + 321 + 199 +
218 + 154 + **505**) · encodage conforme · aucun secret côté client.

---

### 2.54 LSV Motion Studio — v3.32.0 : moteur vidéo film (plan LLM → lecture GSAP → export)

Nouveau parcours « Générer la vidéo » (carte Idée) : le Directeur rend un
plan JSON strict (6 layouts), les médias sont préchargés, le film est un DOM
1080×1920 animé **exclusivement par GSAP** avec lecteur intégré — l'export
reste le MediaRecorder existant (exception demandée, dialogue + MP4/WebM
temps réel conservés).

- **Plan** (`motion/film/film-plan.js`) : `promptFor` décrit les 6 layouts
  (hero, chiffre, citation, liste, versus, icône) en JSON strict ;
  `sanitizeJSON` (blocs markdown, guillemets intelligents, quotes simples
  ciblées, virgules finales), `balanceJSON`, repli scène par scène
  (`extractScenesManually` — lecture arrière de bloc : démarre avant le
  guillemet ouvrant, sinon l'accolade n'était jamais trouvée), puis
  `normalizeFilm` (ids `mo_film_N`, clamps par champ, layout inconnu →
  hero, chiffre arrondi borné, dur 6 s, scènes vides écartées) ;
  `generate()` exige la session et n'émet aucune requête sans JWT.
- **Médias** (`film-assets.js`) : icônes Iconify résolues en data-URI
  (repli étoile dorée, cache partagé, timeout 8 s), images Agnes via
  `ImageService` (échec → fond dégradé), voix via `VoiceService.generate` →
  `sc.dur = clamp(duréeAudio + 1.2, 6, 40)` (aucun audio → 6 s),
  `sc.tts = 'piper' | 'browser'`, `sc.blobKey` en cache — tout en
  best-effort (une scène ratée ne bloque jamais le film).
- **Construction** (`film-build.js`) : thème Obsidienne & Or strict
  (`#08080D` / `#D4AF37`), conteneur `#mo-film` 1080×1920, une couche par
  scène avec `data-layout` (kicker + titre mot à mot, compteur + anneau
  stroke, citation + auteur, items numérotés, gauche/VS/droite, icône),
  sous-titres `.cw` un par mot du dialogue, HUD barre + numéro de scène,
  `fitSize` sans contexte, segments cumulés + `sceneAt`.
- **Animation** (`film-anim.js`) : cycle de transitions fade → slide →
  zoom → wipe, entrées de mots (stagger 0,06 s), Ken Burns sur le fond,
  compteur animé, révélation des sous-titres, barre HUD sur toute la
  scène ; master GSAP avec `onUpdate` / `onComplete` / `onScene` —
  **correctif GSAP** : un enfant `paused` (`_ts = 0`) est exclu du calcul
  de durée du parent, ce qui coupait la dernière scène à la lecture
  (master à 30 s au lieu de 36) ; chaque scène est repassée en marche
  après son ajout (le master, en pause, reste le seul pilote).
- **Rendu export** (`film-canvas.js`) : dessin canvas synchrone de la
  scène à l'instant t (mêmes règles d'alpha, transitions, sous-titres et
  HUD que la lecture) ; `render/exporter.js` appelle
  `stage.drawFrame(ctx, t, res)` quand l'adaptateur le fournit, sinon
  l'ancien chemin slots + cues.
- **Lecteur** (`film-player.js`) : horloge unique `activeTl()` (le film
  remplace la timeline du plan — transport, scrub, recherche et compte à
  rebours suivent), voix par scène coupée à l'export, `fit()` (ResizeObserver)
  en `translate(-50%,-50%) scale(k)`, `exportPlan()` (plan 9:16
  1080×1920 30 i/s, pistes audio réelles, `burnIn: false`),
  `stageAdapter()` (`tl/slots/show/drawFrame`) pour l'exportateur,
  fermeture propre par ✕ (`destroyFilm`).
- **Page** : bouton « Générer la vidéo » dans la carte Idée, classe
  `.mo-film-on` qui masque le storyboard SVG et les sous-titres aperçu
  (fin de l'« image bizarre » au démarrage de la génération),
  `videoExport()` branché sur le film (sinon chemin plan inchangé),
  journal en français (« Plan vidéo (IA)… / Préparation des médias… /
  Construction du film… / Vidéo prête : lecture automatique. »).
- **Tests** : `tests/motion.test.js` **505 → 587** (+82, section 19) —
  modules exposés + ordre des scripts, sanitize/balance/extract/normalize/
  prompt + erreurs françaises, assets (`clampDur`, `prepare` stubé sans
  réseau), build (6 layouts, segments, scèneAt), anim (durées 6 s / 36 s,
  master en pause), canvas (FakeCtx, `transitionState`, `wordAlpha`),
  player (API d'horloge, `exportPlan`, `stageAdapter`, `destroy`),
  de bout en bout `generateVideo` → boîte d'export → `destroyFilm`,
  zéro erreur console.

**Vérifié** : `npm test` **2033/2033** (7 suites : 78 + 476 + 321 + 199 +
218 + 154 + **587**) · encodage conforme · aucun secret côté client.

---

### 2.55 LSV Motion Studio — v3.33.0 : quota 3 vidéos/jour, films enregistrés, chargement & UX

Réponse aux 5 points de la capture : visuel, storyboard pendant la
génération, sélecteur de scènes, quota serveur réel, bibliothèque de
vidéos.

- **Quota Motion 3/jour (serveur, anti-contournement)** :
  `FilmPlan.generate` poste désormais sur **`/v1/motion`** (classé
  `motion` par `classifyRequest`, `requestUnits = 1`) ; la passerelle
  **réécrit le chemin amont** vers `/v1/chat/completions` (le corps est un
  corps chat, Agnes n'expose pas `/v1/motion`) — `core.mjs` :
  `upPath = path.startsWith('/v1/motion') ? '/v1/chat/completions' : path`.
  En-tête `x-lsv-quota-motion` déjà exposé par `quotaHeaders` ; 429 →
  message FR dédié « Quota vidéo atteint : réessaie demain (3 par jour). » ;
  le restant est re-dispatché en `CustomEvent('motion_quota')`.
  Migration **`supabase/upgrade-quota-motion-3.sql`** (idempotent : ne
  passe `'0'` → `'3'` que si la valeur est encore le défaut ; un réglage
  admin personnalisé est préservé). Champs images de scène : inchangé
  (quota images 20/jour en parallèle, repli décor si épuisé).
- **Bibliothèque « Mes vidéos »** (`motion/storage/film-library.js`,
  clé `lsv4_motion_films`, max 20) : après chaque génération réussie, le
  film est sauvegardé (champs DOM `img/iconImg/accentImg` stripés ;
  `imageUrl`, `iconData`, `blobKey`, `audioDuration` conservés).
  Sélecteur **« Mes vidéos… »** dans le menu topbar (à côté de « Mes
  projets… ») : rechargement via **`FilmAssets.hydrate`** —
  **zéro appel** `ImageService`/`VoiceService` (reprise des images déjà
  générées + blobs audio IndexedDB), donc **aucun quota reconsommé** ;
  réexport avec le bouton « Exporter la vidéo » existant.
- **Chargement propre** : dès le clic « Générer la vidéo », le storyboard
  SVG est masqué (`.mo-loading` sur le stage) et un overlay centré
  (spinner doré + étape : plan → médias → construction) apparaît — hors
  `#stage` (dans `.mo-stage-wrap`) pour survivre au montage du film ;
  retiré au succès (`.mo-film-on` prend le relais) ou à l'échec
  (storyboard restauré).
- **Sélecteur Scènes** : options **0 (auto), 2, 4, 6, 8, 10, 12** ;
  `generateVideo` transmet `{ scenes }` à `FilmPlan.generate`
  (`promptFor` demande « N scènes (exactement) », `normalizeFilm` trim si
  le modèle dérive).
- **Admin** : colonne **Motion** + KPI dans la table Limites
  (`renderUsage` agrège déjà `kind='motion'`).
- **Corrections visuelles** : titre de carte en `flex-wrap` + outils
  scènes repliés (les boutons ajouter/monter/descendre/supprimer ne
  débordent plus sous le bouton de repli) ; selects en
  `color-scheme: dark` + options survol doré (fin du survol bleu
  système).
- **Tests** : `motion.test.js` **587 → 611** (§20 : options scènes,
  transmission `scenes`, état chargement succès/échec, FilmLibrary
  roundtrip strip DOM, hydrate sans ImageService, CSS, endpoint/migration
  en source) ; `gateway.test.mjs` **321 → 331** (§30 : classify motion,
  quota 3 puis 429, compteur kind `motion` pas `chat`, en-tête restant,
  réécriture amont, reset lendemain) ; admin inchangé (199).

**Vérifié** : `npm test` **2067/2067** (7 suites : 78 + 476 + 331 + 199 +
218 + 154 + **611**) · encodage conforme · aucun secret côté client.

**Déploiement** : exécuter `supabase/upgrade-quota-motion-3.sql` dans
l'éditeur SQL · `supabase functions deploy lsv-gateway` (réécriture) ·
redéployer Pages.

---

### 2.56 LSV Motion Studio — v3.34.0 : export honnête, scènes respectées, storyboard propre, Propriétés « Idées », rendu lisible, voix FR

Réponse aux 6 points signalés après la v3.33.0 (fichier de 184 Ko,
scènes non respectées, storyboard bizarre, panneau de réglages qui gâche
le design, rendu/sous-titres, voix « bizarre du navigateur »).

- **Export réellement lisible (le 184 Ko du passé)** :
  `captureStream(0)` + `requestFrame()` après **chaque dessin réussi** —
  la capture suit le dessin, pas les étapes de rendu de la page (repli
  `captureStream(fps)` si `requestFrame` absent) ; les échecs de dessin
  ne sont plus avalés en silence (`framesFailed` journalisé) ;
  `recorder.onerror` propage une erreur au lieu de `resolve()` muet ;
  `audioBitsPerSecond: 128000` explicite. **Garde-fous d'honnêteté** :
  export lancé avec l'onglet masqué → refus (`visibilityState === 'hidden'`,
  pas de faux positif jsdom `prerender`) ; ticks sautés en arrière-plan ;
  **zéro frame capturée ou fichier dérisoire (`< max(50 Ko, 8 Ko/s)`) →
  erreur FR** demandant de garder l'onglet visible, jamais un faux
  succès ; durée renvoyée = frames réellement encodées (`frames / fps`).
  `film-canvas.js` : `clearRect` **avant** tout retour prématuré (un
  film/scène manquant laisse un canvas peint, jamais transparent).
- **Nombre de scènes respecté (les 2 pipelines)** : `Director.normalize`
  tronque à `scenesTarget` (10 → 6, ids/nombres resequencés) et signale
  honnêtement un modèle en dessous de la cible (jamais de scène
  artificielle) ; `FilmPlan` : `max_tokens` **4000 → 6000** (JSON de 12
  scènes non tronqué) + avertissement FR sous-cible.
- **Storyboard SVG propre après génération du plan IA** :
  `generate()` (plan) pilote désormais l'overlay de chargement
  (`setLoading(true, 'Plan (IA)…')`) comme la vidéo ; coordonnées des
  éléments **projectées sur le cadre réel** (fin du 1080×1920 codé en
  dur en 16:9) ; `kind:'decor'` ignoré (le fond de scène le peint déjà —
  fin des boîtes grises « city-day ») ; clés de composant inconnues
  ignorées ; texte placeholder « libre » jamais affiché ; vignette
  `.mo-stage::after` en `z-index: 0` + slots en `1` (le storyboard
  n'est plus assombri).
- **Panneau Propriétés → vue « Idées de la scène »** : badge durée
  (« calé sur l'audio » si `durationSource='audio'`), narration
  éditable, **direction visuelle** et **prompt d'image** en lecture,
  résumé éléments/sons, répliques éditables ; les réglages techniques
  (titre, durée, décor, transitions, couche X/Y/échelle/opacité) partent
  dans **« Réglages avancés »** replié (déplié auto si couche
  sélectionnée). Correctifs : édition de durée → `durationSource =
  'manual'` (fin du « ça revient tout seul ») ; changement de décor
  **préserve l'image générée** (`imageSrc`/prompt) ; carte dépliée au
  `setPlan`.
- **Rendu : images visibles + sous-titres lisibles** (les visuels
  portent des textes incrustés) : voile uniforme 42 % → **16 %** +
  dégradés haut (titre/HUD) et bas (sous-titres) uniquement ;
  sous-titres canvas avec **ombre portée** ; bandeau DOM
  `.mo-film-subs` pleine largeur en dégradé (image visible au centre),
  `:empty` masqué (pas de bande fantôme) ; export `_drawCue` idem.
- **Voix navigateur améliorée** : `speak()` choisit **explicitement une
  voix FR** (`pickBrowserVoice` : locale + par défaut, repli `fr-*`) au
  lieu de la voix système souvent anglaise ; **repli visible** : cause
  conservée (`track.ttsFallback`), statut honnête « Voix navigateur
  (repli : …) » au lieu du faux « Piper TTS », badge « · voix
  navigateur » sur les concernées. (Piper reste le fournisseur par
  défaut ; TTS serveur hors périmètre.)
- **Tests** : `motion.test.js` **611 → 653** (§21 : capture/pieds
  d'export, garde-fous onglet/fichier vide, trim Director 10→6,
  max_tokens, overlay plan IA, éléments storyboard (décor/inconnu/
  « libre »/coordonnées 16:9), vue Idées + décor qui préserve l'image +
  durée manuelle + avancés repliés, voile 16 %/dégradés/ombre,
  CSS vignette/bandeau, voix FR `pickBrowserVoice`/`speak`, statut
  honnête).

**Vérifié** : `npm test` **2109/2109** (7 suites : 78 + 476 + 331 + 199 +
218 + 154 + **653**) · encodage conforme · aucun secret côté client.

**Déploiement** : redéployer Pages (tout est côté client ; rappel :
`upgrade-quota-motion-3.sql` + `deploy lsv-gateway` restent à faire pour
la v3.33.0).

---

### 2.57 LSV Motion Studio — v3.34.1 : export vidéo qui produit un vrai fichier, fin de l'export/import JSON

Suite du rapport après la v3.34.0 (« Aucune donnée produite », aucun
bouton de téléchargement, export JSON de la vidéo jugé risqué pour le
système).

- **Capture vidéo rétablie** : la capture « manuelle » (compteur de
  frames) ajoutée en v3.34 laissait l'enregistreur sans aucune frame
  dans certains navigateurs → MediaRecorder rendait **zéro donnée** («
  Aucune donnée produite » et donc aucun bouton de téléchargement).
  Retour à **`captureStream(fps)` automatique** (la voie qui produisait
  déjà des fichiers) + `requestFrame()` après chaque dessin réussi en
  supplément de synchro quand le navigateur l'expose.
- **Erreurs qui expliquent vraiment** : fini « format non supporté ? » —
  deux diagnostics distincts : « aucun cadre n'a été dessiné (détails
  dans la console, F12) » (rasterisation du storyboard échoue : échec
  journalisé par scène dans la console) ou « Aucune donnée produite par
  le navigateur (N cadres dessinés) » ; les garde-fous onglet masqué /
  fichier dérisoire restent en place.
- **Sécurité : export/import JSON du plan retirés** — les boutons
  « Exporter » / « Importer » de la topbar téléchargeaient/chargeaient
  le JSON complet du plan (structure interne, prompts, idées) : supprimés
  de l'UI et de `main.js` (`exportProject` + câblage du fichier), la
  mention « Tu peux aussi importer un plan JSON existant » disparaît.
  `ProjectStorage.exportJson/importJson` restent en couche stockage
  (testés, **aucune commande dans l'interface**). Les sauvegardes
  « Enregistrer » / « Mes projets… » (localStorage) sont inchangées.
- **Tests** : `motion.test.js` **653 → 658** (§21 mis à jour : capture
  `captureStream(fps)` sans compteur manuel, diagnostics F12/compteur,
  journal rasterisation ; nouveaux : boutons JSON absents du DOM, aucun
  câblage export/import JSON dans `main.js`).

**Vérifié** : `npm test` **2114/2114** (7 suites : 78 + 476 + 331 + 199 +
218 + 154 + **658**) · encodage conforme · aucun secret côté client.

**Déploiement** : redéployer Pages (tout est côté client).

---

### 2.58 LSV Motion Studio — v3.34.2 : sonde d'enregistrement (« 2140 cadres dessinés, zéro donnée »)

Le rapport suivant la v3.34.1 donnait la cause exacte : **2140 cadres
dessinés** (le rendu marche) mais MediaRecorder ne produisait toujours
**aucun octet** → pas de fichier, pas de bouton de téléchargement.
Restaient trois suspects : le conteneur choisi, la piste audio du
mixeur, l'appel `requestFrame` — impossibles à départager à distance.

- **Sonde d'enregistrement (`Exporter._probeConfig`)** : avant les
  minutes d'encodage, on enregistre ~300 ms d'un canvas minimal avec
  chaque combinaison (conteneur MP4/WebM candidats × piste audio
  présente/absente × `requestFrame` oui/non — 5 essais max, < 1,5 s) et
  on garde **la première qui produit réellement des données**. La
  config gagnante pilote le vrai export (mime, piste audio,
  `requestFrame`) ; elle est journalisée en console
  (« sonde — <mime> · audio=… · requestFrame=… ») pour diagnostic.
  Aucune sonde concluante → repli configuration v3.33 (qui produisait
  déjà un fichier) ; les garde-fous de fin restent juge.
- **Piste audio assainie** : reprise explicite de l'`AudioContext`
  suspendu **avant** la sonde (une piste muette peut vider le fichier
  entier) ; **`audioBitsPerSecond: 128000` retiré** (seul écart d'options
  par rapport à la v3.33 qui produisait un fichier) ; si la sonde
  tranche que la piste audio bloque tout, l'export continue **vidéo
  seule** avec avertissement visible dans le dialog + journal
  (« Audio non enregistré … vidéo seule, sans voix ») — un fichier
  silencieux vaut mieux qu'aucun fichier.
- **Tests** : `motion.test.js` **658 → 665** (§21 : présence de la
  sonde/`attempts`, reprise du contexte audio, config gagnante
  appliquée `outMime`/`audioSkipped`/`warning`, plus 4 tests runtime de
  `_probeConfig` avec enregistreur fictif qui émet / muet / mime
  refusé / piste audio + requestFrame ; `audioBitsPerSecond` désormais
  absent vérifié).

**Vérifié** : `npm test` **2121/2121** (7 suites : 78 + 476 + 331 + 199 +
218 + 154 + **665**) · encodage conforme · aucun secret côté client.

**Déploiement** : redéployer Pages (tout est côté client).

---

### 2.59 LSV Motion Studio — v3.34.3 : plan IA relancé, export auto-reprise, repli voix journalisé

Trois retours après la v3.34.2 :

**1. Plan IA → « Réponse illisible » (la génération vidéo, elle,
marchait).** Le Directeur (`/v1/chat/completions`) recevait parfois une
réponse sans JSON exploitable et s'arrêtait là, sans dire ce qui était
arrivé. v3.34.3 :

- **Diagnostic** : chaque réponse illisible est journalisée en console
  avec son `finish_reason` et un **aperçu du contenu réel** (120
  caractères) — on voit enfin CE QUE le modèle a répondu ;
- **Relance automatique** : une seule reprise immédiate (un échantillon
  raté en rate souvent un second) ; `finish_reason=length` (troncature)
  → relance avec `max_tokens: 8000` au lieu de 6000 ;
- **Corps `{error}` en 200** (passerelle/fournisseur) → message du
  fournisseur affiché tel quel (« Passerelle : … »), jamais déguisé en
  « illisible » ;
- **Formats acceptés** : contenu en tableau de parties
  (`[{type:'text',text:…}]`) joints en texte via `contentOf` ;
- Si les deux tentatives échouent, l'erreur finale **montre ce qui est
  venu** (« … (« Désolé, je ne peux pas… »). Réessaie suffit souvent.

**2. Export : toujours « Aucune donnée produite (1969 cadres
dessinés) ».** La sonde existait mais n'était pas une répétition fidèle
(64 px / 500 kbit contre 1080×1920 / 7,4 Mbit) et ne testait pas son
propre effet. v3.34.3 :

- **Sonde alignée** : le canvas de sonde prend la **vraie résolution**,
  le **vrai débit** (`bitrateFor`) et le **même découpage** (250 ms) que
  la session réelle — elle répète ce qui va se passer ;
- **Chaque échec de sonde est journalisé** avec sa cause
  (« sonde KO — <mime> audio=… rf=… : aucune donnée produite ») ;
- **Auto-reprise sans sonde** : si la session réelle rend zéro octet,
  une **deuxième session démarre automatiquement, SANS sonde, en config
  v3.33** (canvas neuf) — si elle produit un fichier, la sonde était le
  problème ; si elle échoue aussi, le message final porte
  « … cadres dessinés · sans sonde » ;
- **Diagnostic complet au zéro octet** (console) : état de la piste
  vidéo, état de l'enregistreur, contexte 2D perdu ou non, résultat de
  la sonde ;
- **Contexte 2D perdu détecté** en boucle (les dessins deviennent des
  no-ops silencieux) → erreur expliquée « Canvas de rendu perdu
  (mémoire graphique) » au lieu d'un mystère ;
- **Alerte précoce** : « aucun fragment après 2 s » en console, sans
  attendre la fin de l'export.

**3. Voix off : quelle IA ? pourquoi la voix féminine du navigateur ?**
Réponse au rapport : la voix off utilise **Piper TTS — un modèle local
qui tourne DANS le navigateur** (WebAssembly, voix françaises
téléchargées une fois depuis HuggingFace puis mises en cache) : aucune
IA cloud, aucun quota, aucune clé. Si tu entends la voix féminine du
système (Amélie), c'est que **Piper a échoué et que le repli
automatique a pris la voix du navigateur**. v3.34.3 écrit **la cause du
repli au journal** (« Voix off : repli sur la voix du navigateur —
<raison> ») en plus du badge de la carte Voix : la raison exacte
(chargement du module, modèle, réseau) est désormais visible sans
ouvrir la console. Les voix masculines Piper (Tom, Gilles) restent
choisissables dans l'atelier de voix.

- **Tests** : `motion.test.js` **665 → 682** (contrôles sonde adaptés à
  `{ok, why}` + canvas aligné 1080×1920 ; contrôles source v3.34.3
  reprise/sonde fidèle/diagnostic ; 4 tests runtime du plan IA avec
  fetch simulé : relance après troncature (max_tokens 8000), échec
  double → 2 appels exactement, corps `{error}` affiché en 1 tentative,
  contenu en tableau de parties → plan valide).

**Vérifié** : `npm test` **2138/2138** (7 suites : 78 + 476 + 331 + 199 +
218 + 154 + **682**) · encodage conforme · aucun secret côté client.

**Déploiement** : redéployer Pages (tout est côté client).

---

### 2.60 LSV Motion Studio — v3.34.4 : reprise sans audio, diagnostic embarqué

Retour après la v3.34.3 : l'export échoue **encore** — « Aucune donnée
produite par le navigateur (2353 cadres dessinés · sans sonde) ». Les
deux sessions (avec sonde puis sans sonde, config v3.33) ont rendu zéro
octet : **la sonde n'est donc pas la cause** — le pipeline
MediaRecorder s'enraye dans les deux cas, et la console (F12) manque
pour trancher. Nouveau suspect identifié en revue de code : avec une
voix off « navigateur » (aucun `blobKey`), **aucun élément `<audio>`
n'est branché sur le mixeur** — `AudioMixer.connectExport()` crée
quand même une `MediaStreamDestination` **sans aucune entrée**, et sa
piste audio part dans le même `MediaStream` que la vidéo. Un encodeur
qui reçoit une piste muette peut ne produire **aucun octet du tout** —
et la sonde (300 ms, éléments en pause) ne le voit pas toujours.
v3.34.4 :

- **Reprise SANS AUDIO automatique** : à 3 s, si l'enregistreur émet
  des événements `dataavailable` mais **zéro octet** (état que la
  sonde ne détecte pas), l'export s'arrête proprement et **relance une
  session en vidéo seule** (`noAudio`) — le fichier sort muet mais il
  sort ;
- **Compteur de fragments** : `frag N×M` (N événements reçus × M
  fragments retenus) — on voit enfin si l'enregistreur ne reçoit rien
  (N=0) ou reçoit des zéros (N>0, M=0) ;
- **Première peinture avant la capture** : le canvas reçoit un pixel
  (noir + premier cadre) **avant** `captureStream()` — certaines
  versions de navigateur n'émettent rien tant que le canvas n'a jamais
  été peint (la sonde le faisait, la vraie session non) ;
- **Piste de capture morte → arrêt rapide** : `readyState === 'ended'`
  après 3 s → erreur expliquée « Piste de capture vidéo terminée
  (…) change de navigateur » au lieu d'un export de 78 s voué à
  l'échec ;
- **Journal de démarrage** : une ligne console (« Export : session
  avec/sonde [SANS AUDIO] — mime · résolution@fps · audio=… ·
  piste=… · réglages ») contient la moitié du diagnostic ;
- **État figé à l'arrêt** : l'état de l'enregistreur est relevé
  **avant** `rec.stop()` (après, le navigateur répond « inactive » et
  l'information est perdue) ;
- **Message d'erreur autonome** : le message final porte désormais
  fragments, piste, enregistreur, contexte perdu et résultat de la
  sonde — **colle tel quel, sans ouvrir la console** ;
- **Erreur enregistreur nommée** : `e.error.name` (ex. `NotSupportedError`)
  journalisée et intégrée au message.

- **Tests** : `motion.test.js` **682 → 689** (contrôles source
  v3.34.4 : compteur fragments, première peinture, reprise sans audio,
  piste morte, état figé, journal de démarrage, erreur nommée).

**Vérifié** : `npm test` **2145/2145** (7 suites : 78 + 476 + 331 + 199 +
218 + 154 + **689**) · encodage conforme · aucun secret côté client.

**Déploiement** : redéployer Pages (tout est côté client).

**À l'utilisateur** : coller le message d'erreur exact (il contient
désormais tout le diagnostic) + dire **quel navigateur et quelle
version**.

---

### 2.61 LSV Motion Studio — v3.34.5 : cause racine — image cross-origin = canvas verrouillé

Message reçu après la v3.34.4 : « Capture du canvas impossible » ( juste
après « Export vidéo lancé (MP4…) » et l'avertissement des 7 pistes
navigateur). **Cause racine identifiée, et elle explique toute la saga
des fichiers de zéro octet** — spec W3C `mediacapture-fromelement` :

> *« This method throws a `SecurityError` if the canvas is not
> origin-clean. »* et surtout :
> *« A captured stream **MUST immediately cease to capture content** if
> the origin-clean flag becomes false after the stream is created. The
> track **MUST become muted, producing no new content**. »*

Le circuit : `ImageService.extractUrl` renvoie **d'abord une URL
distante du fournisseur** (pas un data-URI) → l'image est chargée sans
`crossOrigin` → dessiner la **contamine le canvas (« taint »)** :

- **v3.34.4** : la peinture initiale (nouveauté) dessinait le film
  **avant** `captureStream()` → canvas déjà contaminé → **`SecurityError`
  immédiat** → « Capture du canvas impossible » ;
- **v3.34.3** (« 2353 cadres dessinés, zéro octet ») : la capture
  démarrait sur un canvas propre → **premier cadre avec l'image → le
  flux devient muet sur-le-champ** → l'enregistreur n'a jamais reçu une
  seule frame vidéo (le 184 Ko de v3.33 était probablement **audio
  seul**) ;
- la **sonde**, elle, ne dessine que des couleurs : jamais contaminée →
  « X/Y OK » à chaque fois, pendant que la vraie session mourait.

v3.34.5 (définitif) :

- **`FilmCanvas.isOriginClean(img)`** : chaque image est testée **une
  fois** sur un canvas jetable 1×1 (la réassignation de `width` remet
  `origin-clean` à true, spec HTML), résultat en cache par URL — image
  non propre → **jamais dessinée sur le canvas d'export** (repli décor /
  étoile existant) + journal « image cross-origin sans autorisation —
  décor utilisé à sa place » ;
- **`preloadImage` charge AVEC CORS d'abord** (`crossOrigin =
  'anonymous'`) : un serveur qui envoie `Access-Control-Allow-Origin`
  → image **propre** → **elle apparaît dans l'export** ; sinon repli
  sans CORS (aperçu intact, export au décor). `data:`/`blob:` : sans
  tentative CORS (même origine par construction) ;
- **peinture initiale sans image** : uniquement un aplat noir avant
  `captureStream()` — le premier vrai cadre (avec les gardes) arrive au
  premier tick ;
- **message d'erreur nommé** : `captureStream` en échec affiche le nom
  et le message de l'exception (`SecurityError` → explication
  « image non autorisée a verrouillé le dessin ») ;
- **détection en boucle** : au **premier cadre**, test `getImageData` —
  contamination → arrêt immédiat expliqué (pas 78 s de zéro octet) ;
  à 3 s, piste `muted` (contamination après capture) → arrêt avec la
  même explication ;
- **audio honnête** : aucune piste exportable (voix navigateur sans
  fichier) → le bus d'export n'est **pas** alimenté, la session est en
  vidéo seule — plus de piste silencieuse inutile dans le flux.

- **Tests** : `motion.test.js` **689 → 703** (contrôles source :
  garde d'origine fond + icône, test jetable remis à zéro, seul
  `  SecurityError` conclut, peinture sans image, message SecurityError,
  bus audio sans piste, détection `getImageData`/`muted`, chargement
  CORS d'abord ; runtime : `isOriginClean` null/sans source/jsdom).

**Vérifié** : `npm test` **2159/2159** (7 suites : 78 + 476 + 331 + 199 +
218 + 154 + **703**) · encodage conforme · aucun secret côté client.

**Déploiement** : redéployer Pages (tout est côté client).

**Effet visible** : si une image de fond vient d'un serveur sans CORS,
l'export montre le **décor** à la place (aperçu inchangé) — et l'export
**sort enfin**. Avec un serveur qui envoie `Access-Control-Allow-Origin`,
l'image est conservée dans le fichier.

---

### 2.62 LSV Motion Studio — v3.34.6 : images dans l'export (dépôt média) + audio qui dit la vérité

Rapport après la v3.34.5 : « l'export marche, la vidéo est téléchargée
et jouable » — mais **les images générées sont absentes** (texte seul à
l'écran) et **il n'y a pas de son**.

**Images** — même cause que §2.61 : le CDN du fournisseur
(`platform-outputs.agnes-ai.space`) ne renvoie **aucun en-tête CORS** ;
v3.34.5 écartait donc l'image du canvas d'export (décor à la place) pour
ne pas le verrouiller. Correctif : l'image arrive par le **dépôt média**
`GET /v1/media` (déjà en place pour la bibliothèque, §2.15) — le serveur
la télécharge, là où aucun CORS ne s'applique, et la renvoie en octets :

- **`ImageService.fetchClean(url)`** : appel `/v1/media?u=` (JWT du
  compte + clé `anon` + identifiant visiteur) → `blob:` **même origine**
  → canvas « origin-clean » → **l'image est dessinée dans l'export** ;
  cache par URL (un seul appel réseau), échec **non** mis en cache
  (récupération possible après déploiement de la passerelle) ;
- **`preloadImage` enchaîne** : `data:`/`blob:` direct → **CORS** →
  **dépôt média** → sans CORS (dernier repli : aperçu intact, export au
  décor) ;
- **passerelle** : `/v1/media` gagne un **compteur de débit dédié**
  (`media:ip:` / `media:vis:`, env `MEDIA_RATE_LIMIT_PER_MIN`, défaut
  60/min) — les images d'un film ne mangent plus le budget partagé des
  générations (et réciproquement : plus de 429 injustifié).

**Audio** — un fichier sonore exige Piper (TTS local WASM) ; la voix du
navigateur (Web Speech) **ne produit aucun octet** et n'est pas
capturable. v3.34.6 pour que le message dise enfin la vérité :

- **avertissement honnête** : « Voix non exportées : elles viennent de la
  voix du navigateur (Piper indisponible : *<raison exacte>*) — aucun
  fichier audio n'existe, la vidéo est muette. » — la raison est
  `track.ttsFallback`, recopiée telle quelle ; plus de « piste sonore
  refusée par ce navigateur » mensongère quand il n'y a rien à enregistrer ;
  **plan muet → aucun avertissement** (le silence est attendu) ;
- **causes Piper détaillées** : les trois messages d'erreur (chargement
  du module, initialisation de la voix, synthèse) recopient la cause
  sous-jacente (`causeOf`, 110 car. max) → la raison exacte est lisible
  sur la piste et au journal (« Voix off : repli… — HTTP 404 for … ») ;
- **Piper résilient** (2 correctifs dans le vendor) : une réponse
  d'erreur HTTP n'est **plus écrite en cache OPFS** (une page 404
  empoisonnait le modèle pour toujours, même après le retour du réseau) ;
  une initialisation en échec **jette l'instance** (`_instance = null`)
  au lieu de réutiliser à vie un `waitReady` rejeté — un échec
  transitoire ne condamnait plus Piper jusqu'au rechargement de l'onglet.

Vérification des dépendances Piper : `voices.json` (307 → redirection),
modèle `fr_FR-siwis-medium.onnx` (206), `onnxruntime-web` jsdelivr (200),
`piper_phonemize.wasm`/`.data` (200) — **toutes les URL résolvent** ; un
échec vient donc du réseau du moment, désormais relançable (instance
jetée, causes visibles).

- **Tests** : `motion.test.js` **703 → 721** (source : chaîne
  CORS → dépôt média → sans CORS, `fetchClean` exposé/encodé/authentifié,
  avert. audio + plan muet, vendor `res.ok` + instance jetée, `causeOf` ;
  runtime : replis `fetchClean`, appel simulé + cache + échec non caché,
  `preloadImage` résout sans réseau). `gateway.test.mjs` **331 → 335**
  (isolation du compteur `media:` : 2 images OK → 429 média, budget
  partagé intact, partagé toujours borné).

**Vérifié** : `npm test` **2181/2181** (7 suites : 78 + 476 + 335 + 199 +
218 + 154 + **721**) · encodage conforme · aucun secret côté client.

**Déploiement** : `supabase functions deploy lsv-gateway` (compteur
média dédié) + redéployer Pages.

**Effet visible** : l'export contient enfin **les images générées** (et
plus seulement le texte) quand la passerelle est déployée ; l'avertissement
audio dit **exactement** pourquoi la vidéo est muette (et comment
réessayer).

---

### 2.63 LSV Motion Studio — v3.34.7 : raison Piper transportée + images diagnostiquées

Retour de la v3.34.6 : l'avertissement s'affiche mais **sans la raison**
(« Piper indisponible » entre parenthèses vides) et **les images ne viennent
toujours pas**, sans aucune trace dans le journal (diagnostic impossible
sans F12).

**Audio — la raison était perdue en route** :

- `exportPlan()` (film-player) **reconstruit** `plan.audio.tracks` à partir
  des scènes : il recopiait `blobKey`/`tts` mais **jamais `ttsFallback`** →
  l'avertissement n'avait plus la cause même quand elle existait ;
- `prepare()` (film-assets) ne stockait **pas** `res.fallback` sur la scène :
  la cause naissait dans VoiceService puis disparaissait au premier
  enregistrement (FilmLibrary sérialise la scène, pas le plan) ;
- correctif : `sc.ttsFallback = res.fallback || null` au repli (`null` au
  succès piper), `exportPlan` la recopie sur les deux branches de piste →
  l'avertissement cite enfin **pourquoi** Piper a cédé. *(Les films sauvés
  avant cette version n'ont pas la cause : elle se remplit à la prochaine
  génération de voix.)*

**Images — chaque échec devient une ligne du journal** :

- `fetchClean` journalise le motif exact, **une ligne par cause** (pas de
  spam) : passerelle absente, connexion requise, session expirée, **hôte
  hors liste blanche**, débit saturé, réseau injoignable ;
- `hydrate` distingue « image demandée mais **jamais générée** » (création
  en échec : quota/clé/réseau) de « image introuvable (délai dépassé) » ;
- `isOriginClean` (image chargée sans autorisation CORS) part **dans le
  journal in-app** et plus seulement en `console.warn` (invisible sans F12) ;
- `IMAGE_TIMEOUT` **8 → 12 s** : la chaîne CORS → dépôt média (démarrage à
  froid de la fonction Edge) → `blob:` doit tenir dedans.

- **Tests** : `motion.test.js` **721 → 732** (source : cause transportée de
  bout en bout, timeout 12 s, motifs de refus journalisés ; runtime : refus
  HTTP 400 dans le journal via spy, `hydrate` signale l'imagePrompt orphelin).

**Vérifié** : `npm test` **2192/2192** (7 suites : 78 + 476 + 335 + 199 +
218 + 154 + **732**) · encodage conforme · aucun secret côté client.

**Déploiement** : redéployer Pages (et `supabase functions deploy
lsv-gateway` si pas fait : compteur média dédié §2.62).

**Effet visible** : l'avertissement audio dit **pourquoi** Piper est
indisponible ; le journal Motion dit, image par image, **où la chaîne
s'arrête** (jamais générée / hors liste blanche / sans CORS / délai) —
on sait enfin quoi corriger au lieu de deviner.

---

## 3. Installation locale

```bash
git clone <url-du-repo> lsv-ai
cd lsv-ai
npm install        # uniquement pour les tests (jsdom)
npm test           # 7 suites : non-régression, interface, gateway, admin, studio, contact, motion
```

Ouvrir simplement `index.html` (double-clic) : l'application s'affiche et
navigue telle quelle. **La génération nécessite la Gateway déployée** (§2.4) ;
sans elle, les boutons de génération restent inactifs. **Sans configuration
Supabase, Analytics est inactif** et le back-office affiche la page de connexion
avec un message d'explication.

Pour servir en local :

```bash
npm run serve      # http://localhost:4173
```

---

## 4. Configuration Supabase (obligatoire pour Analytics + Admin)

### 4.1 Créer le projet

1. Aller sur <https://supabase.com> → **New project** (free tier suffit).
2. Choisir une région, noter le **database password** (jamais commité).

### 4.2 Créer la table et la sécurité

1. Dashboard → **SQL Editor** → **New query**.
2. Coller le contenu de `supabase/schema.sql` → **Run**.
   *(Base déjà créée ? exécuter, dans cet ordre : `upgrade-admin-whitelist.sql`,
   `upgrade-profiles.sql`, `upgrade-activity-logs.sql`, `upgrade-quotas.sql`,
   `upgrade-multi-key.sql`, `upgrade-mistral.sql`, `upgrade-key-pool.sql`,
   `upgrade-delete-account.sql`, `upgrade-rls.sql` — toutes idempotentes.)*
3. **Ajouter son e-mail administrateur** (décommenter la dernière ligne du
   script, ou SQL direct) :

```sql
insert into public.admin_emails (email) values ('toi@exemple.com')
    on conflict (email) do nothing;
```

Ce script crée :

- la table `analytics_events` (insert anonyme autorisé, **lecture réservée aux
  comptes authentifiés et listés**, pas de UPDATE/DELETE anon) ;
- la table `admin_emails` (liste blanche, **invisible côté client** : RLS sans
   policy + droits révoqués sur `anon` et `authenticated`) ;
- la table `app_settings` (clés du fournisseur saisies dans le back-office :
   une dédiée par outil + une clé partagée de secours, et les quotas
   journaliers ; RLS activée, **aucun droit pour `anon`**, lecture/écriture
   réservées à `is_admin()`) ;
- la table `profiles` (**nom complet, e-mail et dernière connexion de chaque
  compte**, recopiés de `auth.users` par un trigger à chaque inscription et
  chaque connexion — aucun secret, aucun mot de passe ; lecture : soi-même ou
  liste blanche ; `anon` n'y accède pas ; source de la page **Utilisateurs**
  du back-office) ;
- la fonction SQL `is_admin()` (légitimée par le JWT de session) ;
- une **liste blanche d'événements** (un inconnu ne peut pas injecter de n'importe
  quel événement) ;
- un contrôle de taille de payload (< 4 Ko) ;
- les index nécessaires.

Voir les noms enregistrés :

```sql
select u.email, p.full_name, p.created_at
from public.profiles p join auth.users u on u.id = p.id
order by p.created_at desc;
```

> ⚠️ **Sans e-mail dans `admin_emails`, personne — tien compris — n'accède aux
> statistiques.** Le back-office affiche « Compte non autorisé ».

### 4.3 Autoriser les inscriptions (comptes utilisateurs)

1. Dashboard → **Authentication** → **Sign In / Providers** → **Email** :
   provider **activé**, et **Enable Sign Ups activé** (le public peut créer un
   compte depuis la section « Compte » de l'app).
2. **Confirm email** :
   - *ON* (défaut) : l'inscrit doit cliquer le lien reçu par e-mail avant de se
     connecter — recommandé ;
   - *OFF* : connexion immédiate (utile pour tester rapidement).
3. Créer ton compte **uniquement depuis l'app** (section « Compte »), puis
   **ajouter son e-mail dans `admin_emails`** (§4.2). L'écran `/admin/` ne
   propose **aucune** création de compte (sécurité du back-office : ni bouton,
   ni appel `signUp`).
4. Pour ouvrir l'accès à quelqu'un d'autre : même procédure (compte + ligne SQL).
   Pour le retirer : `delete from public.admin_emails where email = '…';`

Les comptes et leurs e-mails restent visibles uniquement dans
**Authentication → Users** (Supabase) et dans la table `public.profiles`
(nom + e-mail, page **Utilisateurs** du back-office) : jamais dans l'app
publique ni dans Git.

> ⚠️ **E-mail de confirmation jamais reçu** (message « confirme ton e-mail »
> puis « Identifiants incorrects ») : le serveur d'e-mail **intégré** de
> Supabase n'envoie **qu'aux membres de l'équipe du projet** (2 e-mails/heure) —
> un visiteur ne reçoit donc jamais rien, et son compte reste non confirmé.
> Vraie solution : **brancher un SMTP gratuit** (Brevo / Resend) et coller les
> modèles aux couleurs de LSV.ai → voir **§4.6** (cela déverrouille aussi
> l'édition des modèles).
>
> En attendant, débloquer un compte déjà bloqué : **Authentication → Sign In /
> Providers → Email → Confirm email = OFF**, puis confirmer à la main :
>
> ```sql
> update auth.users set email_confirmed_at = now(), confirmation_token = null
> where email_confirmed_at is null;
> ```
>
> Vérifier ensuite dans **Utilisateurs** (back-office) que le compte y apparaît,
> puis **réactiver** *Confirm email* une fois le SMTP en place.

### 4.4 Récupérer les identifiants publics

Dashboard → **Project Settings** → **API** :

- **Project URL** → `SUPABASE_URL`
- **anon / public** key → `SUPABASE_ANON_KEY`

### 4.5 Les renseigner

Éditer `shared/config.js` :

```js
window.LSV_CONFIG = {
    SUPABASE_URL: 'https://xxxxxxxx.supabase.co',
    SUPABASE_ANON_KEY: 'eyJhbGciOi...',
    LSV_GATEWAY_URL: 'https://xxxxxxxx.supabase.co/functions/v1/lsv-gateway'
};
```

> Ces deux valeurs sont **publiques par conception** (clé `anon` destinée à être
> embarquée dans le navigateur). Ce ne sont **pas** des secrets : toute la
> sécurité repose sur les politiques RLS et sur Supabase Auth.
> La `service_role` key et le mot de passe base de données ne doivent **jamais**
> apparaître dans le dépôt (`.env.example` le rappelle).

### 4.6 E-mails de confirmation & lien de retour

Deux réglages Supabase (une seule fois) pour que l'e-mail de confirmation
porte le nom **LSV.ai** et que le lien de confirmation revienne sur l'app
en ligne (et non sur `localhost`) :

> ⚙️ **Prérequis : SMTP personnalisé.** L'édition des modèles est **verrouillée**
> par Supabase tant qu'aucun SMTP n'est configuré (« Set up custom SMTP to edit
> templates »). C'est aussi la cause des e-mails jamais reçus : le serveur
> intégré de Supabase n'envoie **qu'aux membres de l'équipe du projet**
> (2 e-mails/heure). Solution gratuite sans domaine à acheter :
> [Brevo](https://www.brevo.com) (300 e-mails/jour) ou
> [Resend](https://resend.com/docs/send-with-supabase-smtp).
>
> 1. Brevo → *Settings → Senders & IP → Add* : valider ton adresse d'expéditeur
>    (un lien de confirmation t'est envoyé).
> 2. Brevo → *Settings → SMTP & API → onglet SMTP* → *Generate a new SMTP key*
>    (le mot de passe, **pas** l'API key).
> 3. Supabase → [Authentication → SMTP settings](https://supabase.com/dashboard/project/_/auth/smtp)
>    → *Enable custom SMTP* puis remplir **champ par champ** :
>
>    | Champ Supabase | Valeur |
>    |---|---|
>    | Sender Email | l'adresse d'expéditeur **validée** dans Brevo (étape 1) |
>    | Sender Name | `LSV.ai` |
>    | Host | `smtp-relay.brevo.com` |
>    | Port | `587` (secours `2525`, ou `465` + SSL) |
>    | User | le **SMTP login** affiché sur la page SMTP de Brevo |
>    | Password | la **SMTP key** générée dans Brevo — c'est elle qui va dans « Password » (ni le mot de passe du compte Brevo, ni l'API key) |
>    | Admin Email | ton adresse (alertes Supabase) |
>
>    → Save.
> 4. Optionnel : *Authentication → Rate Limits → Email sending* (départ à
>    30 e-mails/heure) → relever si besoin.
> 5. Puis **réactiver** *Confirm email* (Authentication → Sign In / Providers)
>    : les e-mails arrivent maintenant réellement.

1. **Modèles d'e-mails** — Dashboard → **Authentication → Emails** :
   - *Confirm signup* → coller le contenu de `supabase/email-confirm-signup.html`
     → **Save** ;
   - *Reset Password* (bouton « Mot de passe oublié ? » de l'app) → coller
     `supabase/email-reset-password.html` → **Save**.
   Le lien `{{ .ConfirmationURL }}` est généré par Supabase ; les modèles
   mentionnent déjà LSV.ai et le studio (images / vidéos / chat IA).
2. **Adresse de retour** — Dashboard → **Authentication → URL Configuration** :
   - **Site URL** → `https://lsv-ai.lestudioviral.workers.dev/` (domaine
     public de production — sitemap, `canonical` et og y pointent, §2.38) ;
   - **Redirect URLs** → `https://lsv-ai.lestudioviral.workers.dev/*`
     (garder aussi `https://fbici.github.io/lsv-ai/*` tant que la copie
     Pages reste en ligne, et `http://localhost:4173/*` pour le local).

Après le clic sur le lien, l'app affiche « E-mail confirmé : connecte-toi »
(et « Lien invalide ou expiré » si le lien est expiré), puis nettoie l'URL.

---

## 5. Comptes & back-office `/admin`

### 5.1 S'inscrire / se connecter (application publique)

Dans le panneau de droite → section **Compte** : le bouton ouvre la
**page de connexion plein écran** (`#auth-modal`, `role="dialog"`, overlay
flouté) qui reste affichée tant qu'elle n'est pas fermée (bouton ✕, clic
sur le fond, `Échap` ou `Annuler`) :

| Situation | Résultat |
|---|---|
| Non connecté | bouton `Se connecter / S'inscrire` (page fermée par défaut) |
| Non connecté **+ création** | ❌ aucune requête envoyée : toast « Connecte-toi à ton compte pour créer. » + page de connexion ouverte automatiquement (le champ de saisie est conservé) |
| `Créer un compte` | **nom complet** (obligatoire) + e-mail + mot de passe (6 car. min.) → `signUp` ; le champ nom n'apparaît qu'en mode inscription (titre, badge et texte changent avec le mode) |
| `Mot de passe oublié ?` | e-mail saisi → `POST /auth/v1/recover` ; réponse générique (aucune révélation d'existence de compte) |
| Confirmation e-mail activée | message « confirme ton e-mail puis connecte-toi » |
| Connexion réussie | la page se referme + toast « Connexion réussie. » |
| Connecté | `nom complet · e-mail` affichés + `Se déconnecter` |
| E-mail **dans** `admin_emails` | bouton `Ouvrir le back-office` en plus |
| E-mail **hors** liste blanche | aucun accès au back-office proposé |

Le mot de passe ne va **que** vers Supabase Auth ; l'app garde seulement une
session courte (jeton d'accès + rafraîchissement) dans `localStorage`.
Aucune donnée personnelle (ni e-mail, ni mot de passe) n'est envoyée aux
Analytics.

### 5.2 Back-office `/admin`

URL : `https://<votre-site>/admin/`

```text
/admin
   ↓
Page de connexion  (connexion SEULE — aucune inscription depuis /admin)
   ↓
Supabase Auth (vérification côté serveur — hachage du mot de passe)
   ↓
is_admin()  →  e-mail présent dans public.admin_emails ?
   ↓ oui                                    ↓ non
JWT de session                       « Compte non autorisé »
   ↓                                      (aucune donnée)
Dashboard (lectures soumises à la RLS)
```

Comportements attendus :

| Situation | Résultat |
|---|---|
| Non authentifié | ❌ dashboard inaccessible, page de connexion |
| **« Créer un compte » depuis `/admin/`** | ❌ introuvable : l'écran n'expose ni bouton, ni champ nom, ni appel `signUp` (l'inscription n'existe que depuis l'app publique) |
| Mauvais identifiants | ❌ « Identifiants incorrects » |
| Compte créé mais **hors liste blanche** | ❌ « Compte non autorisé : cet accès est réservé aux e-mails de la liste blanche. » |
| Script SQL non exécuté (`is_admin` absent) | ❌ message « exécuter supabase/upgrade-admin-whitelist.sql » |
| Session expirée | ❌ retour automatique à la connexion |
| URL connue sans compte | ❌ aucune donnée affichée (RLS refuse) |
| Supabase/CDN indisponible | ❌ message d'erreur, aucun crash |

### 5.3 Pages du dashboard

- **Mode clair / sombre** — bouton en haut à droite du dashboard **et** sur
  l'écran de connexion. Le choix est mémorisé dans `localStorage`
  (`lsv_admin_theme`), appliqué **avant le premier rendu** (script inline en
  `<head>`, aucun clignotement blanc) et, à la première visite, on suit la
  préférence du système (`prefers-color-scheme`). Palette alignée sur celle de
  l'application principale (`styles/base.css`).
- **Favicon** — le logo `logo-lsv.png` est désormais affiché aussi dans l'onglet du
  back-office (il manquait le `<link rel="icon">`).
- **Vue d'ensemble** — visiteurs, sessions, images, vidéos, chat, erreurs ;
  graphique d'activité quotidienne ; utilisation par fonctionnalité ;
  activité récente ; détail visiteurs (nouveaux / récurrents).
- **Images / Vidéos / Chat / Motion** — compteurs, taux de succès, répartitions
  (modèle, résolution, ratio, style, mode, durée, segments), graphiques,
  tables de détail.
- **Activité** — flux chronologique filtrable (images / vidéos / chat / erreurs),
  sans aucune donnée privée.
- **Erreurs** — agrégation par fonctionnalité + type + signature, occurrences,
  dernière occurrence, graphique journalier.
- **Utilisateurs** — table des comptes créés (`public.profiles`) : nom complet,
  e-mail, date d'inscription, dernière connexion + compteurs (total, avec nom,
  déjà connectés, créés cette semaine). Source = trigger Supabase ; lecture
  réservée à la liste blanche, aucun mot de passe ni secret affiché.
- **Actions** — activité **par compte** : agrège `analytics_events` (images,
  vidéos, chat, projets, enhancer, batch, erreurs) pour chaque `user_id`,
  croise avec `profiles` pour afficher nom et e-mail, indique la dernière
  action. Ne voit que les événements produits par un compte connecté.
- **Limites et quotas** — quotas journaliers par outil (images pondérées par
  résolution : 1K = 1, 2K = 2, 3K = 3), quotas distincts pour les
  administrateurs, **limite globale** journalière, **interruption d'urgence**
  (suspend / réactiver toutes les générations), et **consommation du jour**
  par compte. Toute modification est journalisée.
- **Journal** — trace d'audit du back-office (`public.admin_logs`) : date,
  administrateur (auteur forcé côté serveur par trigger), action, cible,
  détail. Insert + select uniquement ; la modification / retrait de clé
  y laisse automatiquement une entrée, **jamais la valeur de la clé**.
- **Paramètres** — état de la connexion, session, fréquence d'actualisation,
  déconnexion, et les **clés du fournisseur** :
  - *« Pool de clés (4 minimum) »* — au moins 4 clés Agnes interchangeables
    ajoutées une à une (8 car. min., doublons refusés, libellé optionnel),
    liste `••••1234` + badge actif/inactif + retrait unitaire, compteur
    « n clés » avec alerte sous 4, `Vider le pool`. Rotation côté passerelle
    (429 → 60 s, 401/403 → 15 min) ; migration
    `supabase/upgrade-key-pool.sql` rappelée dans la carte ;
  - *« Clés du fournisseur par outil »* — 3 champs (images / vidéos / chat),
    compteur `n / 3 actives`, aperçu `••••1234` uniquement,
    `Enregistrer les 3 clés` (champ vide = on garde la clé partagée) et
    `Tout retirer` ;
  - *« Clé partagée (secours) »* — état « aucune clé / configurée » masquée
    `••••1234`, champ pour enregistrer une nouvelle clé, bouton
    `Retirer la clé`.

  Les clés sont stockées dans `app_settings` : visibles et modifiables
  **uniquement** par les comptes de la liste blanche, jamais renvoyées aux
  visiteurs ; effective côté passerelle sous ~30 s.

Périodes : **Aujourd'hui · 7 jours · 30 jours · Tout**.

---

## 6. Analytics

### 6.1 Événements collectés

| Événement | Déclencheur | Propriétés |
|---|---|---|
| `page_view` | chargement de LSV.ai | path, lang, mobile |
| `tab_view` | changement d'onglet | tab |
| `image_generated` | image générée | model, size, ratio, style, mode, source, duration_s |
| `video_generated` | vidéo générée | model, duration, mode, segments, frames, ratio, size, source |
| `chat_used` | message envoyé | status (success/error) |
| `project_created` | projet créé | type |
| `enhancer_used` | prompt amélioré | status, type, style |
| `generation_error` | échec de génération | feature, detail |
| `motion_generated` | réservé (module à venir) | — |
| `account_created` | compte créé (app ou `/admin`) | — |
| `account_signed_in` | connexion d'un compte | — |

### 6.2 Ce qui n'est **jamais** envoyé

- prompts, contenus de conversation ;
- URLs d'images / vidéos ;
- clés API, tokens, Authorization ;
- noms de fichiers, data-URI ;
- **e-mails, mots de passe, identifiants de compte** : les événements
  `account_*` ne portent aucune propriété (les comptes restent dans Supabase).

Un assainisseur (`cleanProps`) filtre les clés interdites, tronque les chaînes à
200 caractères et masque les motifs `sk-…`, `Bearer …`, `eyJ…`.

### 6.3 Identifiants

- `visitor_id` : identifiant aléatoire stocké en `localStorage`
  (non lié à une personne, non réversible).
- `session_id` : identifiant de session `sessionStorage`, expirant après
  30 min d'inactivité.

Le dashboard parle de **visiteurs / appareils / sessions**, pas d'utilisateurs.

### 6.4 Tolérance aux pannes

```js
try { LSVAnalytics.track('image_generated', {...}); } catch (e) { /* inert */ }
```

- envoi **asynchrone** (3 s de regroupement, file d'attente locale limitée) ;
- aucun `await` bloquant dans les workflows ;
- en cas d'échec réseau : 3 tentatives puis abandon silencieux ;
- si `analytics.js` est absent : un shim rend `track()` inerte ;
- **si Supabase tombe, LSV.ai continue de fonctionner normalement.**

---

## 7. Déploiement GitHub

### 7.1 Pousser le code

```bash
git init
git add .
git commit -m "v3.16.6 : remboursement de quota aligne sur la consommation (memoire ou base)"
git branch -M main
git remote add origin https://github.com/<vous>/lsv-ai.git
git push -u origin main
```

Vérifier avant commit :

```bash
git status                    # aucun .env, aucun node_modules
npm test                      # 2192 assertions, 7 suites
git grep -n "service_role" -- scripts shared analytics admin studio *.html
                              # ne doit rien trouver : `service_role` n'existe
                              # que dans supabase/ et tests/ (SQL + Edge Functions)
```

### 7.2 Activer GitHub Pages

1. Repository → **Settings → Pages**.
2. **Source** : `Deploy from a branch`.
3. **Branch** : `main` / `(root)` → **Save**.
4. Le site est disponible sur `https://<vous>.github.io/lsv-ai/`.

> GitHub Pages est **strictement statique** : il ne peut ni stocker des
> statistiques ni vérifier un mot de passe. C'est pour cela que l'authentification
> et le stockage sont délégués à Supabase — aucune tentative de contour en
> JavaScript côté client.

### 7.3 Après le déploiement

1. **Déployer la LSV API Gateway** (§2.4), puis saisir la **clé du
   fournisseur** dans `/admin/` → **Paramètres** (ou injecter `AGNES_API_KEY`).
2. **Déployer `lsv-contact`** (§2.14) : migration SQL + fonction + secrets du
   fournisseur d'e-mail.
3. Remplir `shared/config.js` avec les vraies valeurs, committer, push.
4. **Exécuter le SQL** (§4.2) puis **ajouter son e-mail dans `admin_emails`**.
5. Ouvrir `https://<vous>.github.io/lsv-ai/` → générer une image (doit passer
   par `…/functions/v1/lsv-gateway/v1/images/generations`) et soumettre un
   message depuis `/contact/` (§2.14).
6. Ouvrir `https://<vous>.github.io/lsv-ai/admin/` → se connecter, vérifier
   que le dashboard se remplit (sinon : « Compte non autorisé » → §4.2).
7. **Redéployer la Gateway** après toute modification de
   `supabase/functions/lsv-gateway/` — §2.15 (image de référence depuis la
   bibliothèque) en fait partie : sans redéploiement, une URL de création
   transmise à l'amont reste une URL et n'est pas encodée.
8. **Mistral côté serveur (optionnel)** : exécuter
   `supabase/upgrade-mistral.sql` (§2.28), redéployer la Gateway, puis saisir
   la clé dans `/admin/` → **Paramètres** → « Clé Mistral » — ou injecter le
   secret `MISTRAL_API_KEY`. Le sélecteur du chat ayant été retiré (§2.33),
   cette clé ne sert plus qu'aux requêtes API portant un modèle `mistral-*` ;
   sans clé, ces requêtes sont refusées (503) : un état affiché, pas une panne.

**Note sur les chemins** : tous les liens sont **relatifs** (`./admin/`,
`../shared/config.js`) → le site fonctionne aussi bien à la racine que dans
un sous-dossier GitHub Pages (`/lsv-ai/`).

---

## 8. Variables et secrets

| Fichier | Contenu | Commité ? |
|---|---|---|
| `shared/config.js` | URL Supabase + clé `anon` + URL Gateway (publics) | ✅ oui |
| `.env.example` | modèle commenté | ✅ oui |
| `.env` | éventuel, hors dépôt | ❌ non (`.gitignore`) |
| `AGNES_API_KEY` | **secret serveur de secours** de la Gateway (Supabase Secrets) | ❌ non |
| `MISTRAL_API_KEY` / `MISTRAL_API_BASE` | secrets serveur **optionnels** de la Gateway : chat Mistral uniquement (§2.28) | ❌ non |
| Clés du fournisseur | saisies dans `/admin` → Paramètres → table `app_settings` (RLS liste blanche) : une dédiée par outil + une clé partagée | ❌ non |
| `EMAIL_PROVIDER` / `EMAIL_API_KEY` / `EMAIL_FROM` | fournisseur d'e-mail de `lsv-contact` (Brevo ou Resend) — la clé ne quitte jamais le serveur | ❌ non |
| `CONTACT_AUTO_REPLY` / `CONTACT_RATE_PER_*` | réglages optionnels de `lsv-contact` | ❌ non |
| `service_role` key | **jamais** utilisée par le front | ❌ non |
| Mot de passe base | uniquement dans Supabase | ❌ non |
| Mot de passe admin | uniquement dans Supabase Auth (haché) | ❌ non |

Les clés du fournisseur de génération n'existent **que** côté serveur : secret
de la fonction ou table `app_settings` (protégée par RLS, lue par la passerelle
avec la clé de service) — une dédiée par outil **plus** une clé partagée de
secours (§2.12). Jamais dans `index.html`, `admin/`, `analytics/`, `shared/`,
`localStorage` ni dans Git (`tests/public.test.js` le vérifie) — dans le
back-office elles n'apparaissent masquées que sous forme `••••1234`.

---

## 9. Tests

```bash
npm test        # 2192 assertions (7 suites, hors ORIG=… voir plus bas)
```

**`tests/nonreg.test.js`** (78 assertions, **90 avec `ORIG`**) — non-régression

- structure HTML et `body.innerHTML` identiques à l'original, hors blocs
  volontairement supprimés (clé API, console, infos fournisseur) **et hors
  section « Compte » + page de connexion ajoutées** —
  `ORIG=/chemin/index.original.html npm test` ;
- navigation sur les 15 onglets sans exception ;
- génération d'image simulée **sans aucune clé** : succès + échec, requête
  envoyée à la Gateway, `Authorization` = JWT anon LSV, aucun `sk-` ;
- génération de vidéo simulée (création de tâche + polling) : succès ;
- Chat IA simulé (repli JSON) : conversation, réponse rendue ;
- sanitisation Analytics, config absente, panne réseau, module absent.

**`tests/public.test.js`** (476 assertions) — interface publique + sécurité

- éléments techniques absents (champ/statut/bouton de clé, console LSV) ;
- scan du contenu public contre `Agnes`, `agnes-*`, `apihub`, `Bearer`, `sk-`,
  `Authorization`, `Console LSV`, `Endpoint`, `Polling`, `Token`… ;
- génération sans clé : rien en `localStorage`, requête vers la Gateway ;
- erreur amont → toast générique (aucun code HTTP, endpoint, jeton) ;
- aucun `sk-` dans `index.html` ni dans les fichiers publics ;
- admin : pas de lien public, pas de mot de passe en dur, RLS en lecture
  authentifiée **et listée** uniquement (`is_admin`), table `app_settings`
  sans aucun droit pour `anon` ;
- comptes : section fermée par défaut, échec de connexion → message générique,
  connexion OK → e-mail affiché, back-office masqué hors liste blanche,
  aucune donnée secrète en `localStorage`, grilles de résultats (bas des
  onglets Image/Vidéo) restaurées puis vidées à chaque changement de
  compte ;
- **inscription avec nom complet** : champ masqué en mode connexion, visible
  en inscription, refus sans nom (zéro requête), `full_name` bien transmis,
  nom affiché avec l'e-mail ;
- **page de connexion plein écran** : fermée par défaut, ouverte par le bouton
  et par « création sans compte », fermée après connexion / par le fond /
  `Échap`, titres et champs suivent le mode, œil afficher-masquer,
  mot de passe oublié (refus sans e-mail, `POST /recover` simulé) ;
- **création bloquée sans compte** : aucune requête image/chat émise, toast
  d'invitation, page de connexion ouverte, champ de saisie conservé ;
- **profils (noms)** : table `profiles` liée à `auth.users` (nom, e-mail, dernière
  connexion), RLS sans aucun droit `anon`, lecture « soi-même ou liste blanche »,
  remplissage automatique par trigger, aucune colonne secrète ;
- **messages d'erreur** : codes GoTrue (`email_not_confirmed`, `weak_password`…)
  traduits en messages clairs, sans détail technique ;
- **retour des liens Supabase** : confirmation (`?code=`) → toast « E-mail
  confirmé », lien expiré → « Lien invalide ou expiré », URL nettoyée, modale
  fermée, aucune fuite de détail technique ;
- **marque & SEO** : lien « À propos » dans le studio, `a-propos/` (LeStudioViral,
  Salaou Souleyman, métiers, boutiques, JSON-LD Person/Organization), meta/canonical/OG de
  l'app, `robots.txt` (admin interdit) et `sitemap.xml` ;
- **page d'accueil & boutiques** : accueil de première visite (héros, galerie
  carrousel v3 → V1 + 6 images + carrousel v4 → V2 en bas de page,
  fonctionnalités, étapes, stats, boutiques,
  CTA), visiteur toujours renvoyé à l'accueil, déconnexion renvoyant à
  l'accueil, galerie sans badges ni légendes, liens réels des boutiques
  (`rxorzera` / `blgbiwds`), aucun lien interne `index.html`, page À propos
  épurée, erreurs d'inscription génériques.
- **SEO renforcé** (recherche Google 2026 appliquée) : `og:image` +
  `twitter:image` (carte large) sur les 2 pages, `robots` (index, follow,
  max-image-preview:large), `apple-touch-icon`, `preload` logo (LCP), JSON-LD
  `WebSite` + `Organization` (avec logo) + `SoftwareApplication`, `llms.txt`
  (indexation IA), `sitemap.xml` avec `lastmod`, images avec `alt` descriptifs,
  `loading="lazy"` + `decoding="async"` + `width`/`height` (anti-CLS).
- **image de référence depuis la bibliothèque** (§2.15) : onglets
  appareil/bibliothèque avec `role="tab"` + `aria-selected`, état vide
  orientant vers l'onglet Image, grille limitée aux créations d'image,
  sélection unique en Image→Vidéo et double en Keyframes, dédup, refus
  annoncé par toast, parcours fichier historique intact — et **aucun `fetch`
  de l'URL côté client**.
- **référence de génération d'image** (§14bis, v3.17.6) : mêmes deux
  onglets sur l'onglet Image (appareil / bibliothèque, 4 images max),
  carte affichée seulement en mode « Image + Prompt », sélection depuis la
  bibliothèque avec dédup et compteur, `extra_body.image` portant les URLs
  telles quelles dans la requête, **corps strictement inchangé sans
  référence** (aucun `extra_body`, `response_format` et `n` intacts), et
  retour au parcours fichier intact.
- **format réel en bibliothèque** (§14ter, v3.17.7) : `aspect-ratio`
  inline tiré de `metadata.size` puis `metadata.ratio` pour chaque
  vignette, classe `natural` sans métadonnée (la boîte épouse le fichier,
  aucun recadrage), mosaïque en colonnes (`columns: 190px`,
  `break-inside: avoid`), **plus de cadre 9/16 unique**, aperçu /
  actions / badge intacts.
- **logo néon officiel + vidéos de résultats** (§14quater, v3.17.8) :
  signatures PNG de `logo-lsv.png` / `favicon.png` /
  `apple-touch-icon.png`, **zéro référence à l'ancien `lsv.jpg`** sur
  les 5 pages, favicon/`og:image`/`twitter:image`/JSON-LD au nouveau
  nom, barre latérale en `<img>` du logo — et cartes de résultats vidéo
  **sans cadre 9/16 imposé** (ratio de la génération en direct, ratio
  stocké à la restauration, format naturel sans métadonnée).
- **domaine public unique** (§2.38, v3.17.10) : sitemap, `robots.txt`,
  `canonical`, `og:url`/`og:image`, `twitter:image`, JSON-LD des 3
  pages et URLs de `llms.txt` pointent tous vers
  `https://lsv-ai.lestudioviral.workers.dev/` — plus aucune URL
  `fbici.github.io` dans le SEO (la copie Pages reste en ligne mais
  canonicalisée vers le Workers).
- **architecture modulaire** : `index.html` réduit à un squelette HTML
  (~1 470 lignes au lieu de ~7 000) ; CSS en 6 fichiers `styles/`, JS en 8
  modules `scripts/` chargés dans un ordre fixe ; `window.LSV` et toute l'API
  publique inchangés ; scans de sécurité étendus à tout le bundle ; §12 de
  `public.test.js` verrouille la structure (pas de `<style>` ni de gros script
  inline, 14 modules présents et ordonnés, icônes = ligatures Material
  Symbols réelles tirées d'une liste vérifiée de 95 noms).
- **disponibilité vidéo** (§11ter) : bandeau d'état rendu sans aucune requête
  au chargement, sept états servis distinctement, saturation venue du client
  non prise pour une mesure, aucun état « inconnu » présenté comme une panne.
- **centre « Alternatives vidéo »** (§11quater) : six entrées exactement,
  champs `i2v` / `filigrane` / `licence` bornés à `oui`, `non`, `non vérifié`,
  date de vérification affichée, note d'usage lu hors ligne, dépliage sur un
  refus réel **et jamais sur un échec de mesure**.
- **modèle de chat : standard unique** (§15) : aucun sélecteur de modèle dans
  le DOM, en-tête sans identifiant de modèle ni mention de fournisseur,
  modèle = standard intégré, rien en stockage, code de choix et de
  disponibilité retirés (`setModel` / `refreshAvailability` / `CHAT_MODELS`
  inexistants), requête vers la passerelle portant le modèle standard et
  aucune clé.
- **studio de scénarios** (§16) : trois formats annoncés, sortie masquée avant
  génération, aucune requête sans compte, consigne variant avec le format,
  corps en JSON vers la passerelle, scènes rendues puis transférées au
  Storyboard (aucune écriture sans projet actif).
- **amélioration de prompt** (§17) : panneaux Avant / Après, original intact
  dans les deux sens (ni réécrit, ni remplacé), résultat envoyable vers
  l'image ou la vidéo, Enhancer d'origine inchangé.

**`tests/gateway.test.mjs`** (321 assertions) — passerelle

- routage (y compris préfixe `/functions/v1/lsv-gateway`), injection de la clé
  serveur, rejet de l'authorization client ;
- CORS (origine autorisée / interdite / preflight) ;
- rate limit 60 s avec `Retry-After`, quotas journaliers + réinitialisation ;
- erreurs amont sanitisées (401/500/réseau → message générique, aucun détail) ;
- clé absente → 503, aucun secret dans aucune réponse ;
- **clé du back-office** : lue dans `app_settings` (une lecture par minute —
  cache), injectée dans l'en-tête amont, jamais renvoyée au client ; table
  vide ou lecture en échec → repli sur le secret serveur ; ni l'un ni l'autre
  → 503 ; clé de service lue dans `SUPABASE_SERVICE_ROLE_KEY` ou
  `SUPABASE_SECRET_KEYS` ;
- **image de référence** (§2.15) : `data:` transmis tel quel, URL http(s)
  téléchargée une seule fois, borne de 20 Mo, refus d'un corps non image ou
  vide, échec réseau/HTTP signalé ; `resolveVideoRefs` ne convertit que
  `first_frame` et `last_frame`, JSON illisible sans effet de bord ; dans le handler,
  fichier d'appareil inchangé, URL morte → 400 **avant** tout appel au
  fournisseur et sans fuite de détail ;
- **image-to-image** (§2.34) : `resolveImageRefs` ne convertit que le
  tableau `extra_body.image` (URL de bibliothèque → data-URI encodé ici,
  data-URI d'appareil intact, mélange des deux préservé), reste du corps
  inchangé (prompt, taille, `response_format`), tableau absent ou non
  valide → corps strictement préservé, un champ en échec → requête
  refusée, et à travers le handler : référence relayée encodée vers
  l'amont, génération sans référence sans aucun champ ajouté, URL
  injoignable → 400 avant l'amont avec quota remboursé et aucune fuite ;
- **identifiant de requête** (§2.16) : `x-lsv-request-id` présent sur chaque
  réponse, `Access-Control-Expose-Headers` couvrant tous les en-têtes `x-lsv-*`
  (les compteurs de quota étaient auparavant invisibles du navigateur),
  identifiant repris dans les journaux `amont-status` / `amont-reseau` avec le
  vrai statut amont et son extrait, les trois 503 (pas de clé / suspendu /
  amont) distinguables, et **aucun détail technique dans la réponse** ;
- **remboursement de quota** (§2.17) : la RPC `consume_quota` en échec (400)
  bascule sur le compteur mémoire, et une génération qui n'aboutit pas rend
  l'unité **en mémoire** — l'endroit exact d'où elle vient ; même garantie pour
  un visiteur non connecté, et `refund_quota` en échec désormais journalisé
  (`refund-rpc-status`) au lieu d'échouer en silence.
- **disponibilité vidéo** (§28) : `GET /v1/video-availability` — sonde
  `GET /v1/models` à coût 0 (aucun média), cache 60 s, saturation
  `video_queue_full` mémorisée 120 s, sept états renvoyés distinctement,
  401 sans compte, aucun détail amont dans la réponse.
- **routage Mistral** (§29) : `requestsMistral` ne déclenche que sur
  `/v1/chat*` **et** un modèle `mistral-*` (corps illisible → fournisseur
  principal), base **et** clé changent ensemble, clé absente → 503 **avant**
  tout prélèvement de quota, `GET /v1/providers` réservé aux comptes (401
  sinon, 404 sur POST) qui ne dit que ce qu'elle sait sans jamais renvoyer de
  valeur de clé, flux SSE relais tel quel, erreur amont sanitisée en 502 avec
  statut amont structuré.

**`tests/admin.test.js`** (199 assertions)

- configuration absente / non authentifié → dashboard inaccessible ;
- mauvais identifiants → accès refusé ;
- identifiants valides → dashboard + KPI + graphiques rendus ;
- 9 pages + 4 plages temporelles sans exception ;
- session expirée (RLS) → retour connexion ; déconnexion → données effacées ;
- **inscription** depuis l'écran de connexion : champ **nom complet** requis
  (masqué en mode connexion), refus sans nom, `full_name` transmis, création →
  dashboard si listé, confirmation e-mail si requise ;
- **compte hors liste blanche** → « Compte non autorisé », zéro donnée ;
- **clé du fournisseur** dans Paramètres : refus (< 8 caractères), enregistre,
  affiche `••••1234` (jamais la valeur), retrait → état initial ;
- **clés par outil** (§2.12) : 3 champs, refus d'une clé trop courte,
  enregistrement des 3 en une seule écriture, persistance `app_settings`,
  compteur `n / 3`, valeurs masquées, retrait global, et journal d'audit
  **sans** la valeur des clés ;
- **clé Mistral** (§2.28) : carte « Clé Mistral (chat IA) » avec son statut,
  refus d'une clé trop courte (< 8 caractères), enregistrement sous
  `provider_api_key_mistral` **sans toucher à la clé partagée**, valeur
  masquée `••••4455`, rappel de `upgrade-mistral.sql` en cas d'échec de la
  contrainte, retrait → état initial, journal d'audit sans la valeur, et
  contrainte `app_settings_key_check` vérifiée à la fois dans `schema.sql`
  et dans `upgrade-mistral.sql` (16 clés admises) ;
- **page Utilisateurs** : nav + titre + table des comptes (`profiles`) avec nom,
  e-mail, inscription, dernière connexion, KPI (comptes, avec nom, déjà
  connectés), aucun secret affiché, actualisation sans erreur ;
- **favicon + mode sombre** : `<link rel="icon">` et `apple-touch-icon`
  présents dans `admin/index.html`, palette `html.dark` dans `admin.css`,
  bouton de bascule sur le dashboard **et** sur l'écran de connexion,
  synchronisation des icônes, mémorisation `localStorage`, aucun flash au
  démarrage ;
- **détail des erreurs lisible** (§2.16) : signature affichée **en entier**
  (elle était coupée à 70 caractères), colonne **HTTP** avec badge, identifiant
  de requête isolé sous la signature, renvoi vers la ligne `amont-status` des
  journaux de la passerelle, 503 et 502 regroupés **séparément** (la
  normalisation les fusionnait), et le texte complet au survol du fil
  d'activité ;
- aucun mot de passe codé en dur, aucune `service_role`.

**`tests/studio.test.js`** (218 assertions) — LSV Studio (`/studio/`, §12)

- ouverture, rendu des panneaux, import de média, timeline ;
- ratios visuels (`RATIOS`, grille rendue par `UI.renderRatioGrid`) ;
- import depuis la bibliothèque LSV.ai (`studio/core/library-import.js`) :
  dédup `media.sourceUrl`, signalement CORS, IndexedDB ;
- aucune clé, aucun `sk-`, aucune `service_role` dans le bundle Studio.

**`tests/contact.test.mjs`** (154 assertions) — formulaires + `lsv-contact`

- validation (bornes, e-mail, CRLF, canal inconnu, troncatures) ;
- canaux `founder` / `site` et leur destinataire respectif ;
- CORS (origine autorisée vs refusée), OPTIONS, 405, corps trop volumineux ;
- honeypot + anti-bot temporel (réponse identique à un succès) ;
- double rate limit : mémoire (3/min, 20/j) et SQL (`submit_contact`) ;
- ordre garanti : **base d'abord**, puis notification, puis diagnostic, puis
  accusé — un bot ne peut pas faire consommer des envois puis être refusé ;
- pannes : fournisseur absent → `stored`, fournisseur en panne → message en
  base, ni base ni e-mail → `502`, rate limit SQL → 429 sans aucun e-mail ;
- modèles d'e-mail : HTML complet, contenu utilisateur échappé, mailto codé,
  aucun jeton, thème de la marque ;
- migration `upgrade-contact.sql` : RLS, `revoke` de `anon`/`authenticated`,
  bornes de longueur, canal contraint ;
- **rendu réel sous jsdom** : `contact/` et `a-propos/` chargent sans erreur JS,
  auto-initialisent le formulaire, soumettent et réinitialisent, footer rendu,
  portrait `pdg.png` à la bonne source ;
- **visionneuse du portrait** : vignette en `<button>` avec `aria-haspopup`,
  ouverture au clic, fermeture par le bouton et par le clic sur le fond,
  focus restitué à la vignette, clic sur l'image (hors fond) sans fermeture.

**`tests/motion.test.js`** (587 assertions) — LSV Motion Studio (`/motion/`, 7ᵉ suite)

- schéma, directeur IA (sans réseau), moteur SVG, personnages, décors,
  composants ;
- page Motion rendue sous jsdom : **chargement vide** (aucune démo, zéro trace
  `#mo-demo` / `loadDemo` / `DEMO_RAW` dans les sources) puis plan de test
  3 scènes chargé par `App.setPlan` (aucun Kofi / Cotonou / Bénin) ;
- timeline & animation, édition & sauvegarde, voix/audio/sous-titres,
  export vidéo, atelier de création, rendu ;
- **repli voix navigateur** : Piper en panne → `provider:'browser'` sans blob,
  durée estimée bornée, `speak` / `stopSpeak` / `trackText`, narrateur
  `tts:'browser'` sans cache, échec propagé honnêtement sans Web Speech ;
- **export robuste** : démarrage enregistreur et boucle protégés, refus
  visible quand un export tourne, appel encapsulé dans la boîte d'export ;
- interface repliable : topbar **ordre maquette** (Exporter → plein écran →
  bascule), actions secondaires en menu surimpression refermé au clic
  extérieur, `FOLD_DEFAULT`, carte Personnages absente du HTML ;
- images IA & Ken Burns (§18) : `imagePrompt` clamp 300, `<image>` de fond
  avec repli décor, presets `ken-burns-*` appliqués auto par `playScene`,
  `image-service` sans clé côté client (JWT + Gateway), bouton
  « Générer la vidéo » ;
- zéro erreur console après chaque section, aucun secret dans le bundle.

---

## 10. Limites connues (volontaires)

- **Comptes « légers »** : inscription/connexion obligatoire pour **créer**
  (image, vidéo, chat, enhancer, batch) + liste blanche pour le back-office,
  mais pas encore d'espace personnel de synchronisation (projets / historique
  dans le cloud), pas de rôles multiples, pas d'abonnement ni de paiement.
  Les données locales (projets, bibliothèque, historique) restent consultables
  sans compte — elles ne consomment rien.
- **Motion Control** n'est pas encore implémenté dans LSV.ai : le dashboard
  compte les ouvertures de l'onglet ; `motion_generated` est prêt à l'emploi.
- Le volume est pensé pour quelques milliers d'événements/jour (limite de 20 000
  lignes lues par requête). Au-delà, ajouter une agrégation serveur (vue SQL).
- L'insertion anonyme est ouverte (nécessaire pour un site public) : liste
  blanche d'événements + quotas Gateway en place ; en cas d'abus, ajouter un
  rate-limit Cloudflare devant Pages.
- **Rate limit / quotas Gateway en mémoire** : efficaces contre les rafales,
  mais remis à zéro à chaque redémarrage de l'isolate Edge (plusieurs isolate
  = quota par isolate). Si LSV.ai grandit, brancher un store Supabase
  (table + service role) dans `core.mjs`.
- **Clé du fournisseur en base** : la passerelle la relit au plus une fois par
  minute (cache) → un changement depuis le back-office prend effet sous ~30 s
  et par isolate. Si la base est injoignable, le secret serveur reprend la main.
- **Noms de modèles encore présents dans `index.html`** (constantes `MODEL_*`) :
  ils ne sont jamais affichés à l'écran (testé), mais restent lisibles dans le
  source. Pour les retirer aussi, les faire injecter par la Gateway.
- CSS des blocs supprimés (`.api-mini`, `.debug*`) conservé mais inutilisé :
  aucun rendu, purge possible ultérieurement.

---

## 11. LSV.ai — accès rapide

L'application est prête pour le public : ouvrir `index.html`, **créer un compte**
(section Compte, une fois) et utiliser Images, Vidéos, Chat IA, Motion,
Storyboard, Workflows, Cohérence, Batch, Projets et Bibliothèque **sans saisir
aucune clé**. Sans compte, la consultation reste ouverte mais toute génération
est refusée. Deux autres conditions : la Gateway (§2.4) doit être déployée,
sinon les boutons de génération restent inactifs (et non pas « cassés »), et
ton e-mail doit être dans `admin_emails` pour ouvrir `/admin/` (§4.2).

---

## 12. LSV Studio — montage vidéo local (`/studio/`)

Éditeur vidéo **100 % local** dans le navigateur, accessible depuis le lien
« Studio vidéo » de la sidebar. Aucune requête réseau, aucun compte requis,
aucun quota consommé : le montage n'utilise jamais la Gateway ni les modèles
IA. Tout (projets, médias, export) reste sur l'appareil.

### 12.1 Ce qu'il fait

- **Projets locaux** en IndexedDB : création, ouverture, suppression, export /
  import d'un fichier `.lsvstudio.json` (sans les médias).
- **Import** de vidéos (MP4, MOV, WEBM), images (PNG, JPG, WEBP) et sons
  (MP3, WAV, M4A) par glisser-déposer ou sélecteur de fichiers.
- **Import direct depuis LSV.ai** (v3.13.0) : le panneau Médias affiche une
  section « Depuis LSV.ai » listant les créations déjà générées sur le site
  (même origine → lecture du `localStorage` du site, aucun compte requis).
  Un clic ou `Tout importer` récupère le média **en Blob** et le stocke dans
  IndexedDB : plus besoin de télécharger puis re-téléverser, et une URL
  signée qui expirerait chez le fournisseur n'entraîne plus la perte du média.
  Si le navigateur refuse la récupération (CORS), un message explicite propose
  le repli « télécharger depuis la Bibliothèque, puis déposer » — l'import
  n'est jamais simulé. Déduplication sur l'URL source (`media.sourceUrl`).
- **Timeline multipiste** (vidéo, overlay, texte, audio) : déplacement,
  recadrage aux poignées, scission à la tête de lecture (touche `S`),
  duplication (`Ctrl+D`), suppression (`Suppr`), aimantation sur les bords.
- **Panneau Propriétés** : vitesse, volume, opacité, texte (taille, couleur,
  contour, alignement), effets (luminosité, contraste, saturation, flou),
  transitions d'entrée/sortie (fondu, glissement, zoom).
- **Annuler / rétablir** (60 niveaux, `Ctrl+Z` / `Ctrl+Maj+Z`).
- **Export vidéo** en temps réel via `MediaRecorder` + `canvas.captureStream` :
  MP4/H.264 quand le navigateur le sait, sinon WebM. L'extension suit
  toujours le conteneur réel — aucun renommage de fichier.
- **Mode sombre** partagé avec LSV.ai (même clé `lsv4_theme`).

### 12.2 Comment l'export fonctionne (et ses limites)

L'export est **en temps réel** : une vidéo de 30 s met ~30 s à se produire.
C'est le prix d'une absence totale de dépendance native — pas de FFmpeg.wasm
(GitHub Pages n'offre pas COOP/COEP, donc pas de `SharedArrayBuffer`), pas de
transcodage serveur. Le mixage audio passe par Web Audio ; si le navigateur
ne l'expose pas, l'export est muet mais reste utilisable.

Le choix du conteneur (MP4 vs WebM) est détecté à l'ouverture de la page via
`MediaRecorder.isTypeSupported` et affiché dans l'écran d'accueil ainsi que
dans le panneau Propriétés (aucun réglage à faire).

### 12.3 Stockage et sauvegarde

Les projets vivent dans IndexedDB, **sur cet appareil uniquement** : une
sauvegarde locale n'est pas une sauvegarde cloud. Le bouton « Projet »
exporte la structure au format JSON (sans les binaires) ; à réimporter
ailleurs, les médias sont marqués « manquant » et doivent être re-reliés un
par un. Un projet dont le schéma provient d'une version plus récente est
refusé proprement (jamais corrompu à l'ouverture).

### 12.4 Tests

`npm run test:studio` (inclus dans `npm test`) vérifie : intégration sidebar,
structure des 5 zones, détection des capacités, thème partagé, absence
d'appel réseau et de clé secrète, ordre de chargement des modules, modèle de
projet (validations d'imports hostiles), modèle de timeline (chevauchements,
scission, recadrage, aimantation), historique, effets/transitions, export
(preflight), mixage audio et **import depuis la bibliothèque LSV.ai** (lecture
du `localStorage` du site, déduplication, échec CORS signalé, `importMany`).
L'export réel et le rendu canvas ne sont pas automatisables sous jsdom : voir
la checklist manuelle du dépôt.

### 12.5 Checklist manuelle (avant une release)

1. Ouvrir `/studio/` → l'écran d'accueil s'affiche sans erreur console.
2. Créer un projet → le format de séquence proposé est bien 1080×1920.
3. Importer 2 images + 1 vidéo → vignettes présentes, durées affichées.
4. Déposer les 3 médias sur la timeline → 3 clips, ordre chronologique.
5. Ajouter un texte (`Texte`) → le clip apparaît, le panneau Propriétés
   s'ouvre sur le texte.
6. Déplacer un clip, en recadrer un, scinder à la tête de lecture.
7. `Ctrl+Z` trois fois puis `Ctrl+Maj+Z` deux fois → l'état suit.
8. Exporter 5 s → un fichier est téléchargé, l'extension correspond au
   conteneur annoncé à l'accueil, la vidéo est lisible.
9. Recharger la page → le projet est toujours dans la liste, état intact.
10. Basculer le mode sombre → l'application principale suit au retour.
11. **Ratio** : sur l'onglet Image, vérifier que 5 rectangles aux proportions
    réelles s'affichent (9:16 sélectionné par défaut) ; en cliquant sur 16:9,
    la génération produit bien 2624×1472. Même chose en Vidéo (3 ratios).
12. **Bibliothèque** : générer au moins une image sur LSV.ai, ouvrir
    `/studio/` → la section « Depuis LSV.ai » liste la création ; un clic
    l'importe sans téléchargement. Un déjà-importé affiche une coche.
