/* ═══════════════════════════════════════════════════════════════════════════
   LSV API Gateway — cœur de la passerelle (indépendant de la plateforme)
   ───────────────────────────────────────────────────────────────────────────
   Rôle :
     - reçoit les requêtes du frontend LSV.ai (GitHub Pages) ;
     - injecte la clé du fournisseur lue UNIQUEMENT côté serveur : clé saisie
       dans le back-office (table app_settings), sinon secret AGNES_API_KEY ;
     - retire toute authorization envoyée par le client ;
     - identifie le COMPTE (jeton Supabase vérifié côté serveur) et applique
       des QUOTAS JOURNALIERS PAR UTILISATEUR (images / vidéos / chat),
       remis à zéro à minuit UTC, gérés depuis le back-office ;
     - pondère les images selon la RÉSOLUTION (1K = 1, 2K = 2, 3K = 3) ;
     - consomme de façon ATOMIQUE (deux requêtes simultanées ne dépassent pas
       le quota) et REMBOURSE si la génération échoue côté fournisseur ;
     - applique en plus une limite GLOBALE journalière et un rate limit par IP ;
     - ne transmet JAMAIS le détail des erreurs amont au navigateur.

   Exécuté par Supabase Edge Functions (Deno) via index.ts.
   Testable sous Node : tests/gateway.test.mjs
   ═══════════════════════════════════════════════════════════════════════════ */

const MSG_UPSTREAM = 'Impossible de g\u00e9n\u00e9rer le contenu pour le moment. Veuillez r\u00e9essayer dans quelques instants.';
const MSG_LIMIT = 'Vous avez atteint la limite temporaire de g\u00e9n\u00e9ration. Veuillez patienter avant de r\u00e9essayer.';
const MSG_NOT_FOUND = 'Ressource indisponible.';
const MSG_FORBIDDEN = 'Acc\u00e8s non autoris\u00e9.';
const MSG_NO_KEY = 'Service momentan\u00e9ment indisponible.';
const MSG_QUOTA = 'Quota du jour atteint. Reviens demain — ton compteur se r\u00e9initialise \u00e0 minuit.';
const MSG_QUOTA_DB = 'Les g\u00e9n\u00e9rations sont momentan\u00e9ment indisponibles (contr\u00f4le des quotas). R\u00e9essaie dans quelques instants.';
const MSG_SUSPENDED = 'Les g\u00e9n\u00e9rations sont momentan\u00e9ment suspendues. R\u00e9essaie dans quelques instants.';
const MSG_MEDIA = 'Impossible de r\u00e9cup\u00e9rer l\u2019image de r\u00e9f\u00e9rence. V\u00e9rifie qu\u2019elle existe toujours dans ta biblioth\u00e8que.';
const MSG_DOWNLOAD = 'T\u00e9l\u00e9chargement indisponible pour le moment. Ouvre le fichier en aper\u00e7u et enregistre-le toi-m\u00eame.';

const DEFAULT_AGNES_BASE = 'https://apihub.agnes-ai.com';
/* Le chat peut aussi être servi par Mistral : la passerelle relaie alors
   vers api.mistral.ai avec la CLÉ Mistral (jamais celle d'Agnes). */
const DEFAULT_MISTRAL_BASE = 'https://api.mistral.ai';
const FUNCTION_MOUNT = '/functions/v1/lsv-gateway';
const SHORT_MOUNT = '/lsv-gateway';
const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

/* Une image de bibliothèque peut être lourde ; on borne la récupération. */
const MAX_MEDIA_BYTES = 20 * 1024 * 1024;
const MEDIA_CHUNK = 0x8000;

/* ── Dépôt média : hôtes dont une IMAGE peut être servie ──────────────────
   Vérifié sur une image réelle du fournisseur : le CDN de sortie ne renvoie
   NI `Access-Control-Allow-Origin` NI `Content-Disposition`. Côté navigateur,
   `fetch()` est donc bloqué et l'attribut `download` d'une ancre cross-origin
   est IGNORÉ — le fichier ne se télécharge jamais, il s'ouvre dans un onglet.
   On sert donc l'image ICI, où aucun CORS ne s'applique (même raison, même
   résolution que `resolveMediaRef` plus bas). La liste est volontairement
   FERMÉE : au-delà, ce serait un dépôt d'images ouvert. */
const MEDIA_HOSTS = ['platform-outputs.agnes-ai.space'];

/** Valide l'URL demandée à `/v1/media`. HTTPS obligatoire, hôte dans la
    liste blanche. Renvoie une RAISON neutre (jamais d'URL, jamais de texte
    amont) pour les journaux. */
export function mediaAllowed(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return { ok: false, reason: 'vide' };
    if (s.length > 2000) return { ok: false, reason: 'longueur' };
    let u;
    try { u = new URL(s); } catch (e) { return { ok: false, reason: 'url' }; }
    if (u.protocol !== 'https:') return { ok: false, reason: 'protocole' };
    if (MEDIA_HOSTS.indexOf(u.hostname) === -1) return { ok: false, reason: 'hote' };
    return { ok: true, url: u.href };
}

/** Nom de fichier sûr pour `Content-Disposition` : aucun `/`, aucun `\`,
    aucun `..`, aucun guillemet — seule une extension image admise. */
export function mediaFilename(href, contentType) {
    let base = '';
    try {
        base = decodeURIComponent(String(new URL(String(href)).pathname).split('/').pop() || '');
    } catch (e) { base = ''; }
    base = String(base).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^[._-]+/, '').slice(0, 60);
    const ct = String(contentType || '').split(';')[0].trim().toLowerCase();
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' })[ct] || 'png';
    if (!new RegExp('\\.' + ext + '$', 'i').test(base)) base = (base || 'image') + '.' + ext;
    return 'lsv-' + base;
}

function bytesToBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += MEDIA_CHUNK) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + MEDIA_CHUNK));
    }
    return btoa(bin);
}

/** Résout une référence d'image :
    - `data:…` / tout ce qui n'est pas une URL → renvoyé tel quel (le cas
      d'un fichier choisi sur l'appareil est STRICTEMENT inchangé) ;
    - `https://…` → récupéré ICI, côté serveur, où aucun CORS ne s'applique,
      puis encodé en data-URI, seul format accepté en aval. */
export async function resolveMediaRef(value, fetchImpl) {
    if (typeof value !== 'string' || !value) return { ok: true, value: value, converted: false };
    if (!/^https?:\/\//i.test(value)) return { ok: true, value: value, converted: false };

    let res;
    try {
        res = await fetchImpl(value, { method: 'GET', headers: { Accept: 'image/*' } });
    } catch (e) {
        return { ok: false, reason: 'network' };
    }
    if (!res || !res.ok) return { ok: false, reason: 'status', status: res ? res.status : 0 };

    const ct = String((res.headers && res.headers.get && res.headers.get('content-type')) || '').toLowerCase();
    if (ct && ct.indexOf('image/') !== 0) return { ok: false, reason: 'type', detail: ct.split(';')[0] };

    let bytes;
    try {
        bytes = new Uint8Array(await res.arrayBuffer());
    } catch (e) {
        return { ok: false, reason: 'body' };
    }
    if (!bytes.length) return { ok: false, reason: 'empty' };
    if (bytes.length > MAX_MEDIA_BYTES) return { ok: false, reason: 'size', size: bytes.length };

    const mime = (ct.split(';')[0] || '').trim() || 'image/jpeg';
    return { ok: true, value: 'data:' + mime + ';base64,' + bytesToBase64(bytes), converted: true };
}

/** Applique resolveMediaRef aux champs d'image d'une requête vidéo.
    Ne touche qu'à `first_frame` et `last_frame` ; tout le reste du corps est
    préservé à l'identique. */
export async function resolveVideoRefs(bodyText, fetchImpl) {
    let payload;
    try {
        payload = JSON.parse(bodyText || '');
    } catch (e) {
        return { ok: true, body: bodyText, converted: false };
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { ok: true, body: bodyText, converted: false };
    }

    /* Champs média reconnus par l'API vidéo : `first_frame` (image de départ,
       obligatoire en mode `keyframe`) et `last_frame` (image d'arrivée,
       facultative). Le champ `image` n'existe PAS côté fournisseur — l'envoyer
       dans ce nom est refusé, et `mode: 'text'` refuse tout média. */
    const fields = ['first_frame', 'last_frame'];
    let touched = false;
    for (const key of fields) {
        if (typeof payload[key] !== 'string') continue;
        const r = await resolveMediaRef(payload[key], fetchImpl);
        if (!r.ok) return { ok: false, reason: r.reason, detail: r.detail || r.status || '' };
        if (r.converted) { payload[key] = r.value; touched = true; }
    }
    return { ok: true, body: touched ? JSON.stringify(payload) : bodyText, converted: touched };
}

/** Applique resolveMediaRef aux images de référence d'une requête d'image
    (image-to-image). Ne touche qu'au tableau `extra_body.image` (URLs
    publiques ou data-URIs, contrat Agnes Image 2.1) ; tout le reste du
    corps est préservé à l'identique. Un fichier choisi sur l'appareil
    (data:) y traverse sans être touché. */
export async function resolveImageRefs(bodyText, fetchImpl) {
    let payload;
    try {
        payload = JSON.parse(bodyText || '');
    } catch (e) {
        return { ok: true, body: bodyText, converted: false };
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { ok: true, body: bodyText, converted: false };
    }
    const extra = payload.extra_body;
    if (!extra || typeof extra !== 'object' || Array.isArray(extra) || !Array.isArray(extra.image)) {
        return { ok: true, body: bodyText, converted: false };
    }
    let touched = false;
    const out = [];
    for (const value of extra.image) {
        if (typeof value !== 'string') { out.push(value); continue; }
        const r = await resolveMediaRef(value, fetchImpl);
        if (!r.ok) return { ok: false, reason: r.reason, detail: r.detail || r.status || '' };
        if (r.converted) touched = true;
        out.push(r.value);
    }
    extra.image = out;
    return { ok: true, body: touched ? JSON.stringify(payload) : bodyText, converted: touched };
}

function toInt(value, fallback) {
    const n = parseInt(value, 10);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Identifiant de requête, court et sans secret. Il est renvoyé au client
    (en-tête `x-lsv-request-id`) ET écrit dans les logs serveur : un échec
    affiché dans le back-office devient retrouvable ligne à ligne dans les
    journaux de la fonction, où le vrai statut amont et son extrait figurent. */
export function newRequestId() {
    const tail = Math.random().toString(36).slice(2, 8);
    return Date.now().toString(36).slice(-6) + '-' + (tail + '000000').slice(0, 6);
}

/** Traduit le message d'un refus de validation 400 en DEUX informations
    non ambiguës, sans jamais faire transiter de texte libre :
    - `reason` — un énuméré fermé (`forbidden` / `required` / `invalid`) ;
    - `allowed` — la liste de valeurs admises, UNIQUEMENT si le message
      l'énonce explicitement (« must be one of ["720x1280","1080x1920"] »),
      filtrée caractère par caractère, 8 valeurs de 16 caractères maximum, et à
      l'exclusion du nom du champ lui-même (« "size" must be one of … » :
      `size` est le paramètre, pas une valeur).
    Ensemble, `param` + `reason` + `allowed` répondent aux trois questions qui
    comptent : quel réglage est fausse, en quoi, et quoi mettre à la place. */
export function classifyValidation(message, param) {
    const out = { reason: '', allowed: '' };
    if (typeof message !== 'string' || !message) return out;

    if (/is a forbidden field/i.test(message)) out.reason = 'forbidden';
    else if (/\bis required\b|\bis missing\b|\bmissing\b/i.test(message)) out.reason = 'required';
    else if (/must be|invalid|not allowed|unsupported|unknown/i.test(message)) out.reason = 'invalid';

    /* Pas d'énumération dans le message → pas de liste inventée. */
    if (!/one of|one of the following|allowed values|possible values/i.test(message)) return out;

    const self = typeof param === 'string' ? param.toLowerCase() : '';
    const seen = [];
    const quoted = /["'`]([A-Za-z0-9_-]{1,16})["'`]/g;
    let m;
    while ((m = quoted.exec(message)) !== null && seen.length < 8) {
        if (m[1].toLowerCase() === self) continue;
        if (seen.indexOf(m[1]) === -1) seen.push(m[1]);
    }
    if (seen.length) out.allowed = seen.join(',');
    return out;
}

function clientIp(request) {
    const fwd = request.headers.get('x-forwarded-for');
    if (fwd) {
        const first = fwd.split(',')[0].trim();
        if (first) return first;
    }
    return (request.headers.get('cf-connecting-ip') || request.headers.get('x-real-ip') || '').trim();
}

/** Décode le payload d'un JWT SANS le vérifier — uniquement pour savoir si
    c'est un jeton de compte (role=authenticated) ou la clé anonyme publique.
    La vérification réelle se fait côté serveur Supabase (/auth/v1/user). */
export function tokenRole(token) {
    const parts = String(token || '').split('.');
    if (parts.length < 2) return '';
    try {
        const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
        const json = typeof atob === 'function'
            ? atob(padded)
            : Buffer.from(padded, 'base64').toString('utf8');
        const payload = JSON.parse(json);
        return String(payload && payload.role || '');
    } catch (e) { return ''; }
}

/** Sous-chemin réel vu par la gateway (le chemin inclut le préfixe
    /functions/v1/lsv-gateway lorsqu'elle est déployée sur Supabase). */
export function subPath(pathname) {
    let p = pathname || '/';
    const i = p.indexOf(FUNCTION_MOUNT);
    if (i !== -1) return p.slice(i + FUNCTION_MOUNT.length) || '/';
    const j = p.indexOf(SHORT_MOUNT);
    if (j !== -1) return p.slice(j + SHORT_MOUNT.length) || '/';
    return p;
}

/** Classe la requête pour les quotas journaliers.
    Le polling vidéo (GET /agnesapi) n'est PAS compté : il fait partie
    d'une même génération. */
export function classifyRequest(path, method) {
    if (path.startsWith('/v1/images')) return 'image';
    if (path.startsWith('/v1/chat')) return 'chat';
    if (path.startsWith('/v1/motion')) return 'motion';
    if (path.startsWith('/v1/videos')) return method === 'POST' ? 'video' : null;
    if (path.startsWith('/agnesapi')) return null;
    return null;
}

/** Poids d'une image selon sa RÉSOLUTION — base 1K.
    1K (≤ 1500 px de côté max) = 1 unité · 2K (≤ 2800) = 2 · 3K = 3.
    Un appel sans taille lisible vaut 1 unité (le plus restrictif). */
export function imageUnits(size) {
    const m = /^(\d{2,5})\s*x\s*(\d{2,5})$/.exec(String(size || '').trim());
    if (!m) return 1;
    const max = Math.max(parseInt(m[1], 10), parseInt(m[2], 10));
    if (!Number.isFinite(max) || max <= 0) return 1;
    if (max <= 1500) return 1;
    if (max <= 2800) return 2;
    return 3;
}

/** Nombre d'unités consommées par une requête donnée. */
export function requestUnits(type, bodyText) {
    if (type === 'image') {
        let size = '';
        try { size = (JSON.parse(bodyText || '{}') || {}).size || ''; } catch (e) { size = ''; }
        return imageUnits(size);
    }
    return 1;
}

/** Le client demande-t-il un modèle Mistral ? La décision porte sur le
    MODÈLE déclaré dans le corps (et sur le préfixe /v1/chat) : un chemin
    seul ne suffit pas, et l'inverse — un modèle Agnes envoyé sur un autre
    chemin — ne doit jamais partir chez Mistral. Corps illisible = Agnes,
    choix par défaut historique. */
export function requestsMistral(path, bodyText) {
    if (!path.startsWith('/v1/chat')) return false;
    try {
        const body = JSON.parse(bodyText || '{}');
        const model = String((body && body.model) || '');
        return model.startsWith('mistral-');
    } catch (e) { return false; }
}

/** Store mémoire (fenêtre glissante + compteurs journaliers).
    Réinitialisé à chaque froid de l'isolate — protections anti-abus de
    premier niveau. La vérité pour les quotas par compte est en base
    (table usage_counters), donc persistante et partagée entre isolates. */
export function createMemoryStore(maxEntries = 5000) {
    const windows = new Map();
    const counters = new Map();
    const inflight = new Map();
    const prune = map => { if (map.size > maxEntries) map.clear(); };
    return {
        allowWindow(key, limit, windowMs, now) {
            let hits = windows.get(key);
            if (!hits) { hits = []; windows.set(key, hits); prune(windows); }
            const recent = hits.filter(t => now - t < windowMs);
            if (recent.length >= limit) {
                const retryAfter = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
                return { ok: false, retryAfter };
            }
            recent.push(now);
            windows.set(key, recent);
            return { ok: true };
        },
        consumeDaily(key, limit, now) {
            const day = new Date(now).toISOString().slice(0, 10);
            const k = key + ':' + day;
            const used = counters.get(k) || 0;
            if (used >= limit) return { ok: false, used };
            counters.set(k, used + 1);
            prune(counters);
            return { ok: true, used: used + 1 };
        },
        /** Rend une unité prélevée par `consumeDaily`. Indispensable : une
            génération refusée amont (file pleine, modèle sans canal, panne
            réseau) ne doit PAS coûter son quota à l'utilisateur — et c'est
            précisément quand la base est indisponible, donc que la consommation
            est tombée ici, qu'un remboursement SQL serait sans effet. */
        refundDaily(key, now) {
            const day = new Date(now).toISOString().slice(0, 10);
            const k = key + ':' + day;
            const used = counters.get(k) || 0;
            if (used <= 0) return;
            counters.set(k, used - 1);
        },
        /** Générations simultanées en cours pour une clé donnée.
            Empêche qu'un même compte enchaîne assez de requêtes
            parallèles pour dépasser son quota entre deux verrous. */
        enter(key, max) {
            const n = (inflight.get(key) || 0) + 1;
            inflight.set(key, n);
            if (max > 0 && n > max) { inflight.set(key, n - 1); return false; }
            return true;
        },
        leave(key) {
            const n = (inflight.get(key) || 0) - 1;
            if (n <= 0) inflight.delete(key); else inflight.set(key, n);
        },
        reset() { windows.clear(); counters.clear(); inflight.clear(); }
    };
}

export function createHandler(options = {}) {
    const env = options.env || {};
    const doFetch = options.fetchImpl || ((input, init) => globalThis.fetch(input, init));
    const store = options.store || createMemoryStore();
    const now = options.now || (() => Date.now());
    const log = options.log || ((...args) => console.error('[lsv-gateway]', ...args));

    const agnesBase = (env.AGNES_API_BASE || DEFAULT_AGNES_BASE).replace(/\/+$/, '');
    const mistralBase = (env.MISTRAL_API_BASE || DEFAULT_MISTRAL_BASE).replace(/\/+$/, '');
    const allowedOrigins = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const ratePerMin = toInt(env.RATE_LIMIT_PER_MIN, 10);
    /* Débit DÉDIÉ du dépôt média (v3.34.6) : le chargement d'un film peut
       appeler `/v1/media` pour chaque image d'un coup. Avec le compteur
       partagé `ip:`/`vis:`, ces images mangeaient le budget des GÉNÉRATIONS
       (et réciproquement) : une génération tombait en 429 au mauvais
       moment. Compteur à part, toujours borné (compte connecté, liste
       blanche d'hôtes, `image/*`, taille max). */
    const mediaRatePerMin = toInt(env.MEDIA_RATE_LIMIT_PER_MIN, 60);
    const maxConcurrent = toInt(env.MAX_CONCURRENT_PER_USER, 3);
    /* Limites de secours lues dans l'environnement — utilisées uniquement si
       la table app_settings est injoignable. Les valeurs de la base priment. */
    const envLimits = {
        image: toInt(env.IMAGE_LIMIT, 0),
        video: toInt(env.VIDEO_LIMIT, 0),
        chat: toInt(env.CHAT_LIMIT, 0),
        motion: toInt(env.MOTION_LIMIT, 0)
    };
    const envGlobal = toInt(env.QUOTA_GLOBAL_DAILY, 0);
    const maxBodyBytes = toInt(env.MAX_BODY_BYTES, 20 * 1024 * 1024);

    const supaUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
    let secretDict = {};
    try { secretDict = JSON.parse(env.SUPABASE_SECRET_KEYS || '{}') || {}; } catch (e) { secretDict = {}; }
    const svcKey = String(env.SUPABASE_SERVICE_ROLE_KEY || secretDict.service_role || '').trim();

    /* ── Réglages applicatifs (clé fournisseur + quotas) ────────────────────
       Une SEULE lecture groupée par isolate et par 30 s : la clé du
       fournisseur et les quotas viennent de la même table. Tout se règle
       depuis /admin, sans redéployer la fonction. */
    const QUOTA_KEYS = [
        'quota_enabled', 'quota_suspended', 'quota_global_daily',
        'quota_image_daily', 'quota_video_daily', 'quota_chat_daily', 'quota_motion_daily',
        'quota_admin_image_daily', 'quota_admin_video_daily',
        'quota_admin_chat_daily', 'quota_admin_motion_daily'
    ];
    const SETTINGS_KEYS = [
        'provider_api_key', 'provider_api_key_image',
        'provider_api_key_video', 'provider_api_key_chat',
        'provider_api_key_mistral', 'provider_api_key_pool'
    ].concat(QUOTA_KEYS);
    const SETTINGS_CACHE_MS = 30000;
    let settingsCache = { at: -1, map: null };

    /* ── Disponibilité du service vidéo ────────────────────────────────────
       Deux mémoires, toutes deux limitées à l'ISOLAT courant :
         - `videoQueueUntil` : horodatage (ms) jusqu'auquel la file vidéo est
           réputée saturée, positionné quand un POST /v1/videos revient en
           503 `video_queue_full`, effacé au premier POST vidéo accepté.
           Durée de vie 2 min : plus longtemps, et un état ancien mentirait ;
           moins, et le front relancerait des sondes inutiles.
         - `availCache` : réponse complète servie pendant 60 s. Sans ce
           cache, chaque affichage de l'onglet Vidéo provoquerait une sonde
           amont, c'est-à-dire exactement le type de trafic qui sature une
           file déjà limitée à ~1 requête/min sur le plan gratuit. */
    const AVAIL_CACHE_MS = 60000;
    const VIDEO_QUEUE_MEMORY_MS = 120000;
    let videoQueueUntil = 0;
    let availCache = { at: -1, body: null };

    /** Lit un lot de clés de app_settings avec la clé de service du projet. */
    async function readSettings(keys) {
        if (!supaUrl || !svcKey) return {};
        const filter = 'key=in.(' + keys.join(',') + ')';
        try {
            const res = await doFetch(supaUrl + '/rest/v1/app_settings?select=key,value&' + filter, {
                headers: {
                    apikey: svcKey,
                    Authorization: 'Bearer ' + svcKey,
                    Accept: 'application/json'
                }
            });
            if (!res || !res.ok) { log('reglages-status', res && res.status); return {}; }
            const rows = await res.json();
            const out = {};
            (Array.isArray(rows) ? rows : []).forEach(r => {
                if (r && r.key != null) out[String(r.key)] = String(r.value == null ? '' : r.value);
            });
            return out;
        } catch (e) {
            log('reglages-lecture', (e && e.message) || 'erreur');
            return {};
        }
    }

    async function allSettings() {
        const t = now();
        if (settingsCache.map && t - settingsCache.at < SETTINGS_CACHE_MS) return settingsCache.map;
        const map = await readSettings(SETTINGS_KEYS);
        settingsCache = { at: t, map: map };
        return map;
    }

    /* ── Clés du fournisseur ────────────────────────────────────────────────
       Une clé DÉDIÉE par outil (images / vidéos / chat), saisie dans le
       back-office. Chaque outil a ainsi son propre budget et son propre rate
       limit chez le fournisseur : un lot d'images n'épuise pas la clé vidéo.
       Si la clé de l'outil est vide, on retombe sur la CLÉ PARTAGÉE
       (provider_api_key) — également utilisée pour le module Motion.
       Dernier recours : le secret serveur AGNES_API_KEY. La table est lue
       avec la clé de service du projet : les clés ne quittent jamais le
       serveur. Une seule lecture groupée toutes les 30 s (cache). */

    /** Clé utilisée pour un chemin donné : 'image' | 'video' | 'chat' | ''. */
    function keyKind(path, method) {
        /* Le polling vidéo appartient à la même génération que le POST. */
        if (path.startsWith('/agnesapi')) return 'video';
        return classifyRequest(path, method) || '';
    }

    /* ── Pool de clés interchangeables (provider_api_key_pool) ──────────────
       Format JSON dans app_settings : [{"key":"sk-…","label":"…","active":true}]
       (aussi accepté : tableau de chaînes). Ajouté depuis /admin → Paramètres.
       Rotation côté serveur, même mécanisme que le code source Studio Film :
         - 429 (rate limit)  → cooldown 60 s pour cette clé, clé suivante ;
         - 401/403 (refusée) → cooldown 15 min pour cette clé, clé suivante ;
         - autres réponses   → pas de retry (le corps amont est déjà lu).
       L'état de cooldown vit en mémoire d'isolate : il disparaît au
       redéploy, jamais en base (une clé remise à niveau repart propre). */
    const KEY_COOLDOWN_429_MS = 60 * 1000;
    const KEY_COOLDOWN_AUTH_MS = 15 * 60 * 1000;
    const keyCooldowns = new Map();

    function maskKey(k) {
        const s = String(k || '');
        return '••••' + s.slice(-4);
    }

    /** Parse le pool JSON → tableau des clés ACTIVES (ordonnées). */
    function parseKeyPool(raw) {
        const s = String(raw || '').trim();
        if (!s) return [];
        let data;
        try { data = JSON.parse(s); } catch (e) { return []; }
        if (!Array.isArray(data)) return [];
        const out = [];
        data.forEach(item => {
            if (typeof item === 'string') {
                const k = item.trim();
                if (k) out.push(k);
                return;
            }
            if (!item || typeof item !== 'object') return;
            const k = String(item.key || '').trim();
            if (k && item.active !== false) out.push(k);
        });
        return out;
    }

    /* Candidats dans l'ordre de la cascade :
       clé dédiée de l'outil (prioritaire, seul candidat) → pool actif →
       clé partagée (secours) → secret serveur AGNES_API_KEY. */
    async function resolveKeyCandidates(kind) {
        const envKey = (env.AGNES_API_KEY || '').trim();
        const k = String(kind || '');
        if (!supaUrl || !svcKey) return envKey ? [envKey] : [];
        const map = await allSettings();
        if (k) {
            const dedicated = String(map['provider_api_key_' + k] || '').trim();
            if (dedicated) return [dedicated];
        }
        const out = parseKeyPool(map.provider_api_key_pool);
        const shared = String(map.provider_api_key || '').trim();
        if (shared && out.indexOf(shared) === -1) out.push(shared);
        if (envKey && out.indexOf(envKey) === -1) out.push(envKey);
        return out;
    }

    /** Première clé disponible (sondes de disponibilité) : celles en cooldown
        passent après les autres, mais servent toujours si toutes sont en
        cooldown (le cooldown est un avertissement, pas un refus définitif). */
    async function resolveKey(kind) {
        const keys = await resolveKeyCandidates(kind);
        if (!keys.length) return '';
        const t = now();
        const fresh = keys.filter(k => (keyCooldowns.get(k) || 0) <= t);
        return (fresh[0] || keys[0]);
    }

    /* Appel amont avec rotation : `buildRequest(clé)` doit renvoyer la
       Response du fournisseur (exception réseau propagée → 502 comme avant). */
    async function fetchWithKeyPool(keys, buildRequest) {
        const t = now();
        let list = keys.filter(k => (keyCooldowns.get(k) || 0) <= t);
        if (!list.length) list = keys.slice(); /* tout en cooldown : on tente quand même */
        let lastRes = null;
        for (let i = 0; i < list.length; i++) {
            const key = list[i];
            const res = await buildRequest(key);
            lastRes = res;
            if (res.status === 429) {
                keyCooldowns.set(key, now() + KEY_COOLDOWN_429_MS);
                log('pool-cle-429', maskKey(key), (i + 1) + '/' + list.length);
                continue;
            }
            if (res.status === 401 || res.status === 403) {
                keyCooldowns.set(key, now() + KEY_COOLDOWN_AUTH_MS);
                log('pool-cle-refusee', maskKey(key), String(res.status));
                continue;
            }
            return res;
        }
        return lastRes;
    }

    /* ── Clé Mistral ────────────────────────────────────────────────────────
       Clé saisie dans le back-office (provider_api_key_mistral), sinon secret
       serveur MISTRAL_API_KEY. AUCUN repli sur la clé Agnes : les deux
       fournisseurs sont distincts, et envoyer la clé de l'un à l'autre
       produirait un 401 que personne ne pourrait diagnostiquer. */
    async function resolveMistralKey() {
        const envKey = (env.MISTRAL_API_KEY || '').trim();
        if (!supaUrl || !svcKey) return envKey;
        const map = await allSettings();
        return String(map.provider_api_key_mistral || '').trim() || envKey;
    }

    /** Limite effective pour un type donné (admin ou utilisateur standard). */
    function limitFrom(map, kind, isAdmin) {
        if (isAdmin) {
            const raw = map['quota_admin_' + kind + '_daily'];
            if (raw !== undefined && raw !== '') return toInt(raw, 0);
        }
        const raw = map['quota_' + kind + '_daily'];
        if (raw !== undefined && raw !== '') return toInt(raw, 0);
        return toInt(envLimits[kind], 0);
    }

    /* ── Identification du compte ──────────────────────────────────────────
       Le jeton Supabase du compte est VÉRIFIÉ par le serveur d'authentification
       (/auth/v1/user) : le navigateur ne peut pas se faire passer pour un
       autre compte. Résultat mis en cache 60 s par jeton. */
    const USER_CACHE_MS = 60000;
    const userCache = new Map();

    async function verifyUser(request) {
        const auth = request.headers.get('authorization') || '';
        const m = /^Bearer\s+(.+)$/i.exec(auth);
        const token = m ? m[1].trim() : '';
        if (!token) return null;
        /* La clé anonyme publique n'identifie personne : on ne va pas
           interroger le serveur d'auth pour rien. */
        if (tokenRole(token) !== 'authenticated') return null;
        if (!supaUrl || !svcKey) return null;
        const t = now();
        const hit = userCache.get(token);
        if (hit && t - hit.at < USER_CACHE_MS) return hit.user;
        let user = null;
        try {
            const res = await doFetch(supaUrl + '/auth/v1/user', {
                headers: {
                    apikey: svcKey,
                    Authorization: 'Bearer ' + token,
                    Accept: 'application/json'
                }
            });
            if (res && res.ok) {
                const u = await res.json();
                if (u && u.id) user = { id: String(u.id), email: String(u.email || '').toLowerCase() };
            } else {
                log('jwt-status', res && res.status);
            }
        } catch (e) {
            log('jwt-lecture', (e && e.message) || 'erreur');
        }
        userCache.set(token, { user: user, at: t });
        if (userCache.size > 400) userCache.clear();
        return user;
    }

    /** Appelle la fonction SQL de consommation atomique. Renvoie null si la
        base est injoignable (on retombe alors sur le compteur mémoire). */
    async function dbConsume(user, kind, units, globalLimit) {
        if (!supaUrl || !svcKey || !user) return null;
        try {
            const res = await doFetch(supaUrl + '/rest/v1/rpc/consume_quota', {
                method: 'POST',
                headers: {
                    apikey: svcKey,
                    Authorization: 'Bearer ' + svcKey,
                    'Content-Type': 'application/json',
                    Accept: 'application/json'
                },
                body: JSON.stringify({
                    p_user: user.id,
                    p_email: user.email || '',
                    p_kind: kind,
                    p_units: units,
                    p_global: globalLimit || 0
                })
            });
            /* Le corps PostgREST porte la vraie cause (« function does not
               exist », syntaxe invalide, privilège manquant) — sans lui, un
               simple « 400 » est indiagnosticable, et l'application retombe
               silencieusement sur le compteur mémoire, qui ne survit pas à un
               démarrage à froid. On ne le JOURNALISE que : il n'est jamais
               renvoyé au client. */
            if (!res || !res.ok) {
                let detail = '';
                try { detail = (await res.text()).slice(0, 200); } catch (e) {}
                log('quota-rpc-status', res && res.status, detail);
                return null;
            }
            return await res.json();
        } catch (e) {
            log('quota-rpc', (e && e.message) || 'erreur');
            return null;
        }
    }

    async function dbRefund(user, kind, units) {
        if (!supaUrl || !svcKey || !user) return;
        try {
            const res = await doFetch(supaUrl + '/rest/v1/rpc/refund_quota', {
                method: 'POST',
                headers: {
                    apikey: svcKey,
                    Authorization: 'Bearer ' + svcKey,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ p_user: user.id, p_kind: kind, p_units: units })
            });
            /* Même journal que la consommation : si `refund_quota` échoue,
               l'utilisateur perd son unité sans que personne ne s'en aperçoive. */
            if (!res || !res.ok) log('refund-rpc-status', res && res.status);
        } catch (e) { log('quota-remboursement', (e && e.message) || 'erreur'); }
    }

    async function dbQuotaState(user) {
        if (!supaUrl || !svcKey || !user) return null;
        try {
            const res = await doFetch(supaUrl + '/rest/v1/rpc/get_quota', {
                method: 'POST',
                headers: {
                    apikey: svcKey,
                    Authorization: 'Bearer ' + svcKey,
                    'Content-Type': 'application/json',
                    Accept: 'application/json'
                },
                body: JSON.stringify({ p_user: user.id, p_email: user.email || '' })
            });
            if (!res || !res.ok) return null;
            return await res.json();
        } catch (e) { return null; }
    }

    function cors(origin) {
        const allowed = !origin || allowedOrigins.length === 0 || allowedOrigins.indexOf(origin) !== -1;
        const headers = {
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-lsv-visitor',
            'Access-Control-Max-Age': '86400',
            'Vary': 'Origin',
            'Cache-Control': 'no-store'
        };
        if (allowed) headers['Access-Control-Allow-Origin'] = origin || '*';
        /* Sans cette ligne, le navigateur masque TOUS les en-têtes `x-lsv-*`
           d'une réponse cross-origin : les compteurs de quota et l'id de
           requête seraient invisibles côté client alors qu'ils sont bien
           envoyés. */
        if (allowed) {
            headers['Access-Control-Expose-Headers'] =
                'x-lsv-request-id, x-lsv-upstream-status, x-lsv-upstream-code, ' +
                'x-lsv-upstream-param, ' +
                'x-lsv-upstream-reason, x-lsv-upstream-allowed, ' +
                'x-lsv-quota, x-lsv-quota-scope, ' +
                'x-lsv-quota-image, x-lsv-quota-video, x-lsv-quota-chat, ' +
                'x-lsv-quota-motion, x-lsv-quota-global, retry-after';
        }
        return { allowed, headers };
    }

    function json(status, message, headers) {
        return new Response(JSON.stringify({ error: { message } }), {
            status,
            headers: Object.assign({ 'Content-Type': 'application/json' }, headers)
        });
    }

    function okJson(payload, headers) {
        return new Response(JSON.stringify(payload), {
            status: 200,
            headers: Object.assign({ 'Content-Type': 'application/json' }, headers)
        });
    }

    /** En-têtes de quota renvoyés avec CHAQUE réponse : le frontend met à jour
        son compteur « images restantes » sans appel supplémentaire. */
    function quotaHeaders(state) {
        const h = {};
        if (!state) return h;
        const put = (name, val) => { if (val !== undefined && val !== null) h[name] = String(val); };
        put('x-lsv-quota-image', state.image);
        put('x-lsv-quota-video', state.video);
        put('x-lsv-quota-chat', state.chat);
        put('x-lsv-quota-motion', state.motion);
        put('x-lsv-quota-global', state.global);
        if (state.suspended) h['x-lsv-quota'] = 'suspended';
        return h;
    }

    return async function handle(request) {
        const origin = request.headers.get('origin') || '';
        const c = cors(origin);
        /* `h` = en-têtes CORS + identifiant de requête : chaque réponse porte
           le même id que la ligne de journal correspondante. */
        const reqId = newRequestId();
        const h = Object.assign({}, c.headers, { 'x-lsv-request-id': reqId });

        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
        if (!c.allowed) return json(403, MSG_FORBIDDEN, h);

        const url = new URL(request.url);
        const path = subPath(url.pathname);

        /* ── État des quotas du compte (affichage « il te reste 4 images ») ── */
        if (path === '/v1/quota') {
            const user = await verifyUser(request);
            const map = await allSettings();
            const enabled = map.quota_enabled === undefined ? true : map.quota_enabled === '1';
            const suspended = map.quota_suspended === '1';
            if (!user) return okJson({ enabled: enabled, suspended: suspended, anonymous: true }, h);
            const state = await dbQuotaState(user);
            if (!state) return okJson({ enabled: enabled, suspended: suspended }, h);
            return okJson(state, h);
        }

        /* ── Fournisseurs de chat réellement configurés ─────────────────────
           Dit SEULEMENT si une clé est en place pour chaque fournisseur —
           jamais si le service est en ligne (personne ne peut le garantir
           à froid). Le chat refuse un modèle dont la clé manque : sans cet
           état, l'utilisateur choisirait Mistral puis découvrirait une
           erreur générique. Compte connecté requis, comme l'envoi. */
        if (path === '/v1/providers') {
            if (request.method !== 'GET') return json(404, MSG_NOT_FOUND, h);
            const provUser = await verifyUser(request);
            if (!provUser) return json(401, MSG_FORBIDDEN, h);
            const provAgnes = await resolveKey('chat');
            const provMistral = await resolveMistralKey();
            return okJson({
                chat: { agnes: !!provAgnes, mistral: !!provMistral },
                checked_at: now()
            }, h);
        }

        /* ── Disponibilité du service vidéo ──────────────────────────────────
           Agnes n'expose AUCUN endpoint d'état : la seule sonde à coût zéro
           est GET /v1/models (classée `null` par classifyRequest, donc 0
           unité de quota). Elle prouve que le fournisseur répond et que la
           clé du serveur est valide — elle ne garantit JAMAIS qu'une
           génération passera : aucune sonde ne peut le faire. On y associe
           la dernière saturation observée sur POST /v1/videos (503
           `video_queue_full`), gardée 2 min en mémoire.

           Trois règles, pour ne jamais transformer une espérance en fait :
             - `available: true` = « joignable et non saturée à l'instant de
               la mesure », jamais « ta vidéo va passer » ;
             - `probe` sépare l'absence de clé, le réseau, l'authentification
               et le reste : un diagnostic honnête vaut mieux qu'un booléen ;
             - la réponse est cachée 60 s (et l'appel borné à 5 s), parce
               qu'interroger l'amont en boucle est ce qui vide une file. */
        if (path === '/v1/video-availability') {
            if (request.method !== 'GET') return json(404, MSG_NOT_FOUND, h);
            const avKeys = [];
            const avIp = clientIp(request);
            const avVis = (request.headers.get('x-lsv-visitor') || '')
                .replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
            if (avIp) avKeys.push('ip:' + avIp);
            if (avVis) avKeys.push('vis:' + avVis);
            for (const avk of avKeys) {
                const avr = store.allowWindow(avk, ratePerMin, 60000, now());
                if (!avr.ok) {
                    log('rate-limit', avk);
                    return json(429, MSG_LIMIT, Object.assign({ 'Retry-After': String(avr.retryAfter) }, h));
                }
            }
            const avNow = now();
            if (availCache.body && avNow - availCache.at < AVAIL_CACHE_MS) {
                return okJson(Object.assign({}, availCache.body, { cached: true }), h);
            }
            /* Clé dédiée aux vidéos d'abord, puis clé partagée / secret. */
            const avKey = await resolveKey('video');
            const saturated = videoQueueUntil > avNow;
            let probe = 'no_key';
            let status = 'unknown';
            if (!avKey) {
                /* Sans clé, la sonde n'a aucun sens : on le dit tel quel
                   plutôt que de faire croire à un incident fournisseur. */
                probe = 'no_key';
                status = 'unknown';
            } else {
                let pr = null;
                try {
                    pr = await doFetch(agnesBase + '/v1/models', {
                        method: 'GET',
                        headers: { Authorization: 'Bearer ' + avKey, Accept: 'application/json' },
                        signal: (typeof AbortSignal !== 'undefined' && AbortSignal.timeout)
                            ? AbortSignal.timeout(5000) : undefined
                    });
                } catch (e) {
                    probe = 'reseau';
                    status = 'amont_injoignable';
                }
                if (pr) {
                    if (pr.ok) {
                        probe = 'models_ok';
                        status = saturated ? 'queue_full' : 'ok';
                    } else if (pr.status === 401 || pr.status === 403) {
                        probe = 'models_http_' + pr.status;
                        status = 'auth_error';
                    } else {
                        probe = 'models_http_' + pr.status;
                        status = 'amont_erreur';
                    }
                }
            }
            const avBody = {
                available: status === 'ok',
                status: status,
                probe: probe,
                provider: 'agnes',
                checked_at: avNow,
                ttl: AVAIL_CACHE_MS / 1000,
                retry_after: saturated ? Math.max(1, Math.ceil((videoQueueUntil - avNow) / 1000)) : 0
            };
            availCache = { at: avNow, body: avBody };
            log('dispo-video', reqId, status, probe);
            return okJson(avBody, h);
        }

        /* ── Dépôt média : une IMAGE du CDN, récupérée puis servie ICI ─────
              Même diagnostic que le §6 « image de référence » plus bas :
              sans récupération serveur, le navigateur ne peut pas obtenir
              les octets (CDN sans CORS, `download` cross-origin ignoré).
              Périmètre délibérément étroit :
                - GET UNIQUEMENT, fenêtre de débit par IP et par visiteur ;
                - COMPTE CONNECTÉ (une image ne peut être produite que par un
                  compte — un jeton anonyme ne donne rien) ;
                - hôte dans la liste blanche + HTTPS, et TOUTE redirection
                  ré-examinée : on ne quitte pas la liste au passage ;
                - `image/*` UNIQUEMENT, vide refusé, taille bornée ;
                - aucun texte amont ne repart : un message générique. */
        if (path === '/v1/media') {
            const mKeys = [];
            const mIp = clientIp(request);
            const mVis = (request.headers.get('x-lsv-visitor') || '')
                .replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
            /* Namespace dédié (v3.34.6) : ces images ne consomment PAS le
               budget partagé des générations. */
            if (mIp) mKeys.push('media:ip:' + mIp);
            if (mVis) mKeys.push('media:vis:' + mVis);
            for (const mk of mKeys) {
                const mr = store.allowWindow(mk, mediaRatePerMin, 60000, now());
                if (!mr.ok) {
                    log('rate-limit', mk);
                    return json(429, MSG_LIMIT, Object.assign({ 'Retry-After': String(mr.retryAfter) }, h));
                }
            }
            if (request.method !== 'GET') return json(404, MSG_NOT_FOUND, h);
            if (!(await verifyUser(request))) {
                log('media-non-connecte', reqId);
                return json(401, MSG_FORBIDDEN, h);
            }
            const check = mediaAllowed(url.searchParams.get('u'));
            if (!check.ok) {
                log('media-rejete', reqId, check.reason);
                return json(400, MSG_DOWNLOAD, h);
            }

            let res = null;
            try {
                res = await doFetch(check.url, { method: 'GET', headers: { Accept: 'image/*' } });
            } catch (e) {
                log('media-reseau', reqId, (e && e.message) || 'erreur');
                return json(502, MSG_DOWNLOAD, h);
            }
            if (!res || !res.ok) {
                log('media-status', reqId, res ? res.status : 0);
                return json(502, MSG_DOWNLOAD, h);
            }
            /* Une redirection ne doit pas emmener ailleurs qu'en liste. */
            if (res.url && !mediaAllowed(res.url).ok) {
                log('media-redirection', reqId);
                return json(400, MSG_DOWNLOAD, h);
            }
            const ct = String((res.headers && res.headers.get && res.headers.get('content-type')) || '').toLowerCase();
            if (ct && ct.indexOf('image/') !== 0) {
                log('media-type', reqId, ct.split(';')[0]);
                return json(400, MSG_DOWNLOAD, h);
            }
            let bytes = null;
            try { bytes = new Uint8Array(await res.arrayBuffer()); } catch (e) { bytes = null; }
            if (!bytes || !bytes.length) {
                log('media-vide', reqId);
                return json(502, MSG_DOWNLOAD, h);
            }
            if (bytes.length > MAX_MEDIA_BYTES) {
                log('media-trop-lourd', reqId, bytes.length);
                return json(413, MSG_DOWNLOAD, h);
            }
            log('media-servi', reqId, bytes.length);
            return new Response(bytes, {
                status: 200,
                headers: Object.assign({}, h, {
                    'Content-Type': ct || 'application/octet-stream',
                    'Content-Disposition': 'attachment; filename="' + mediaFilename(check.url, ct) + '"',
                    'Content-Length': String(bytes.length)
                })
            });
        }

        const isProxy = path === '/v1' || path.startsWith('/v1/') || path.startsWith('/agnesapi');
        if (!isProxy) return json(404, MSG_NOT_FOUND, h);

        const ip = clientIp(request);
        const visitor = (request.headers.get('x-lsv-visitor') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
        const t = now();

        /* ── 1. Débit (fenêtre glissante par IP et par visiteur) ─────────── */
        const windowKeys = [];
        if (ip) windowKeys.push('ip:' + ip);
        if (visitor) windowKeys.push('vis:' + visitor);
        for (const k of windowKeys) {
            const r = store.allowWindow(k, ratePerMin, 60000, t);
            if (!r.ok) {
                log('rate-limit', k);
                return json(429, MSG_LIMIT, Object.assign({ 'Retry-After': String(r.retryAfter) }, h));
            }
        }

        /* ── 2. Interruption d'urgence (réglée dans le back-office) ──────── */
        const map = await allSettings();
        const enabled = map.quota_enabled === undefined ? true : map.quota_enabled === '1';
        const suspended = map.quota_suspended === '1';
        if (suspended) {
            log('generations-suspendues', reqId);
            return json(503, MSG_SUSPENDED, Object.assign({ 'x-lsv-quota': 'suspended' }, h));
        }

        /* ── 3. Identification du compte ─────────────────────────────────── */
        const user = await verifyUser(request);

        /* ── 4. Corps de la requête (lu avant de classer : la taille d'image
              détermine le nombre d'unités consommées) ───────────────────── */
        let body = null;
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            try {
                body = await request.text();
            } catch (e) {
                log('body-illisible', (e && e.message) || '');
                return json(400, MSG_UPSTREAM, h);
            }
            if (body && body.length > maxBodyBytes) return json(413, MSG_LIMIT, h);
        }

        const type = classifyRequest(path, request.method);
        const units = type ? requestUnits(type, body) : 0;

        /* ── 4bis. Fournisseur + clé correspondante ─────────────────────────
              La clé est résolue APRÈS lecture du corps parce que c'est le
              MODÈLE demandé qui décide de la destination. La clé injectée est
              TOUJOURS celle du fournisseur réellement contacté : ni Agnes chez
              Mistral, ni Mistral chez Agnes. Échec ici = 503 AVANT tout
              prélèvement de quota : aucune unité n'est engagée pour un
              fournisseur qu'on ne peut même pas joindre. */
        const toMistral = requestsMistral(path, body);
        const providerBase = toMistral ? mistralBase : agnesBase;
        /* Candidats (pool compris) résolus APRÈS lecture du corps parce que
           c'est le MODÈLE demandé qui décide de la destination. Les clés
           injectées sont TOUJOURS celles du fournisseur réellement contacté :
           ni Agnes chez Mistral, ni Mistral chez Agnes. Échec ici = 503 AVANT
           tout prélèvement de quota : aucune unité n'est engagée pour un
           fournisseur qu'on ne peut même pas joindre. */
        const providerKeys = toMistral
            ? [await resolveMistralKey()].filter(Boolean)
            : await resolveKeyCandidates(keyKind(path, request.method));
        if (!providerKeys.length) {
            log('clé du fournisseur absente (back-office ou secret serveur)', reqId, toMistral ? 'mistral' : 'agnes');
            return json(503, MSG_NO_KEY, h);
        }
        if (toMistral) log('routage-mistral', reqId);

        /* ── 5. Quotas journaliers par compte ────────────────────────────── */
        let quotaState = null;
        let consumed = false;
        /* Où l'unité a été prélevée. Un remboursement doit revenir EXACTEMENT
           au même endroit : rembourser la base alors que la consommation est
           tombée en mémoire — c'est-à-dire le cas où la base est justement
           indisponible — laisserait l'utilisateur perdre son unité. */
        let dbConsumed = false;
        const memoryRefunds = [];
        const quotaKey = user ? 'usr:' + user.id + ':' + type : 'ip:' + (ip || visitor || 'anon') + ':' + type;

        if (type && enabled) {
            /* Un seul compte ne peut pas avoir plus de N générations en vol :
               sinon il pourrait dépasser son quota entre deux verrous. */
            if (user && !store.enter('inflight:' + user.id, maxConcurrent)) {
                log('concurrence', user.id);
                return json(429, MSG_LIMIT, Object.assign({ 'Retry-After': '5' }, h));
            }

            const globalLimit = toInt(map.quota_global_daily, envGlobal);
            let allowed = true;
            let exhaustedScope = 'user';

            if (user) {
                const r = await dbConsume(user, type, units, globalLimit);
                if (r && r.ok === false) {
                    allowed = false;
                    exhaustedScope = r.scope === 'global' ? 'global' : 'user';
                    log('quota-atteint', type, r.scope, r.used + '/' + r.limit);
                } else if (r && r.ok === true) {
                    consumed = true;
                    dbConsumed = true;
                    quotaState = {
                        image: type === 'image' ? r.remaining : undefined,
                        video: type === 'video' ? r.remaining : undefined,
                        chat: type === 'chat' ? r.remaining : undefined,
                        motion: type === 'motion' ? r.remaining : undefined,
                        global: r.remaining != null && globalLimit > 0 ? r.remaining : undefined
                    };
                } else {
                    /* v3.34.8 : base injoignable pour un COMPTE → refus (fail
                       closed). Le compteur mémoire est propre à chaque instance
                       de fonction : s'en servir laissait un compte dépasser son
                       quota en passant d'une instance à l'autre pendant une
                       panne. Pas de génération sans lecture fiable du quota. */
                    if (type && enabled) store.leave('inflight:' + user.id);
                    log('quota-base-injoignable', reqId, type);
                    return json(503, MSG_QUOTA_DB, Object.assign({ 'x-lsv-quota': 'unavailable' }, h));
                }
            } else {
                /* Visiteur non connecté : quota strictement personnel, mais sans
                   base de données — compteur mémoire par IP/visiteur. */
                /* Clé d'IP d'abord (v3.34.8) : l'en-tête `x-lsv-visitor` est
                   choisi par le client, donc en changer réinitialisait le quota
                   anonyme. L'IP vient de l'infrastructure (cf-connecting-ip /
                   x-forwarded-for) et ne se fabrique pas depuis le navigateur. */
                const anonKey = ip || visitor || 'anon';
                const limit = limitFrom(map, type, false);
                if (limit > 0) {
                    const mr = store.consumeDaily(type + ':' + anonKey, limit, t);
                    if (!mr.ok) { allowed = false; exhaustedScope = 'user'; }
                    else { consumed = true; memoryRefunds.push(type + ':' + anonKey); }
                }
                if (globalLimit > 0) {
                    const gr = store.consumeDaily('global:anon', globalLimit, t);
                    if (!gr.ok) { allowed = false; exhaustedScope = 'global'; }
                    else memoryRefunds.push('global:anon');
                }
            }

            if (!allowed) {
                if (user) store.leave('inflight:' + user.id);
                const hdrs = Object.assign({ 'x-lsv-quota': 'exhausted', 'x-lsv-quota-scope': exhaustedScope }, h);
                return json(429, MSG_QUOTA, hdrs);
            }
        }

        /* Rend l'unité prélevée quand la requête n'aboutit PAS : aucune
           génération n'a été lancée, l'utilisateur ne doit rien perdre.
           L'unité revient à l'endroit exact d'où elle vient — c'est le point
           sensible : rembourser la base alors que la consommation est tombée en
           mémoire laisserait l'utilisateur avec une unité en moins, à chaque
           tentative, tant que la base est indisponible. */
        const refundQuota = async () => {
            if (!consumed) return;
            if (dbConsumed) {
                if (user) await dbRefund(user, type, units);
                return;
            }
            for (const key of memoryRefunds) store.refundDaily(key, t);
        };

        /* ── 6. Images de référence : URL de bibliothèque → image encodée ──
              Vidéo : champs `first_frame` / `last_frame` (§2.15).
              Image : tableau `extra_body.image` (image-to-image, v3.17.6).
              Un fichier choisi sur l'appareil arrive déjà encodé (data:…) et
              traverse ce bloc sans y être touché. Une création reprise de la
              bibliothèque n'est qu'une URL : le navigateur ne pourrait pas la
              récupérer (CORS), donc on la télécharge ici. ───────────────── */
        if (type === 'video' && body) {
            const media = await resolveVideoRefs(body, doFetch);
            if (!media.ok) {
                log('media-injoignable', reqId, media.reason, String(media.detail || ''));
                await refundQuota();
                if (user && type && enabled) store.leave('inflight:' + user.id);
                return json(400, MSG_MEDIA, h);
            }
            if (media.converted) body = media.body;
        }
        /* Image-to-image : mêmes garanties — URL de bibliothèque téléchargée
           ici (le navigateur ne peut pas, CORS), fichier d'appareil (data:)
           transmis tel quel. Seul `extra_body.image` est concerné. */
        if (type === 'image' && body) {
            const media = await resolveImageRefs(body, doFetch);
            if (!media.ok) {
                log('media-injoignable', reqId, media.reason, String(media.detail || ''));
                await refundQuota();
                if (user && type && enabled) store.leave('inflight:' + user.id);
                return json(400, MSG_MEDIA, h);
            }
            if (media.converted) body = media.body;
        }

        const fwdContentType = request.headers.get('content-type') || 'application/json';
        const fwdAccept = request.headers.get('accept') || 'application/json';

        let res;
        try {
            /* La clé du fournisseur est injectée ICI, côté serveur. Aucune
               authorization du client n'est transmise. La rotation tente les
               candidats du pool dans l'ordre (429/401 → clé suivante).
               v3.33 : /v1/motion* est facturé en quota Motion (3/jour) mais
               le corps est un corps chat → on réécrit le chemin amont vers
               /v1/chat/completions (Agnes ne expose pas /v1/motion). */
            const upPath = path.startsWith('/v1/motion')
                ? '/v1/chat/completions' : path;
            res = await fetchWithKeyPool(providerKeys, (key) => doFetch(providerBase + upPath + url.search, {
                method: request.method,
                headers: {
                    'Authorization': 'Bearer ' + key,
                    'Content-Type': fwdContentType,
                    'Accept': fwdAccept
                },
                body: body || undefined
            }));
        } catch (e) {
            log('amont-reseau', reqId, (e && e.message) || 'erreur');
            /* La requête n'a JAMAIS atteint le fournisseur : le quota revient. */
            await refundQuota();
            if (user && type && enabled) store.leave('inflight:' + user.id);
            return json(502, MSG_UPSTREAM, h);
        }

        if (user && type && enabled) store.leave('inflight:' + user.id);

        if (res.ok) {
            /* Un POST vidéo accepté prouve que la file repart : on oublie la
               saturation mémorisée pour que /v1/video-availability redevienne
               « ok » sans attendre les 2 min. */
            if (request.method === 'POST' && path.startsWith('/v1/videos') && videoQueueUntil) {
                videoQueueUntil = 0;
                availCache = { at: -1, body: null };
            }
            const headers = Object.assign({}, h, quotaHeaders(quotaState));
            const ct = res.headers && res.headers.get && res.headers.get('content-type');
            if (ct) headers['Content-Type'] = ct;
            return new Response(res.body, { status: res.status, headers });
        }

        /* Erreur amont : le corps n'est JAMAIS renvoyé au client (il peut
           contenir endpoint, modèles, détails d'authentification). Seul un
           message générique est retourné ; le détail part dans les logs. */
        let snippet = '';
        let upstream = null;
        try {
            const raw = await res.text();
            snippet = raw.slice(0, 300);
            try { upstream = JSON.parse(raw); } catch (e) { upstream = null; }
        } catch (e) {}
        log('amont-status', res.status, path, reqId, snippet);

        /* ── Erreur amont : des champs STRUCTURÉS, jamais de texte ─────────
           Renvoyer uniquement « Impossible de générer » rend l'intégration
           indiagnostiquable : il faut ouvrir les journaux à la main, à chaque
           erreur. On extrait donc UNIQUEMENT :
             - `status` — sur TOUTE erreur amont : les trois chiffres du vrai
               statut. Indispensable dès que `safeStatus` a masqué l'origine :
               un 502 affiché au client peut cacher un 401, un 404 ou un 500.
               Sans ce champ, « 502 » est aussi creux que le message
               générique. Chiffres seulement, aucun texte ;
             - `code` — sur 400, 429 et 503 : un JETON qui distingue une
               saturation (« video_queue_full ») d'un modèle sans canal
               (« model_not_found ») d'un autre incident. C'est ce qui sépare
               « on ne peut rien faire » de « il y a un bug chez nous » ;
             - `param`, `reason`, `allowed` — sur 400 seuls : le réglage fautif,
               la nature du refus, les valeurs admises.
           Tout est filtré caractère par caractère, borné en longueur. Pas
           d'URL, pas de modèle, pas d'identifiant, pas de phrase. */
        const upStatus = String(res.status || '');
        if (/^[1-5][0-9]{2}$/.test(upStatus)) h['x-lsv-upstream-status'] = upStatus;
        const isObj = upstream && typeof upstream === 'object' && !Array.isArray(upstream);
        if (isObj && (res.status === 400 || res.status === 429 || res.status === 503)) {
            const code = String(upstream.code || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
            if (code) h['x-lsv-upstream-code'] = code;
        }
        /* Saturation de la file vidéo : on la mémorise pour que l'onglet
           Vidéo l'affiche immédiatement, sans nouvelle sonde — et on vide le
           cache de disponibilité, sinon l'ancien « ok » survivait 60 s. */
        if (request.method === 'POST' && path.startsWith('/v1/videos') &&
            res.status === 503 && isObj && String(upstream.code || '') === 'video_queue_full') {
            videoQueueUntil = now() + VIDEO_QUEUE_MEMORY_MS;
            availCache = { at: -1, body: null };
            log('file-video-saturee', reqId, Math.round(VIDEO_QUEUE_MEMORY_MS / 1000) + 's');
        }
        if (res.status === 400 && isObj) {
            const param = String((upstream.data && upstream.data.param) || upstream.param || '')
                .replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60);
            const v = classifyValidation(upstream.message, param);
            if (param) h['x-lsv-upstream-param'] = param;
            if (v.reason) h['x-lsv-upstream-reason'] = v.reason;
            if (v.allowed) h['x-lsv-upstream-allowed'] = v.allowed;
        }

        /* Aucune génération n'a été lancée : on rembourse les unités. */
        await refundQuota();

        const safeStatus = (res.status === 400 || res.status === 429 || res.status === 503) ? res.status : 502;
        const message = res.status === 429 ? MSG_LIMIT : MSG_UPSTREAM;
        return json(safeStatus, message, h);
    };
}
