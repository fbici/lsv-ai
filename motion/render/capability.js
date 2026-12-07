/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — détection des capacités d'export (Sprint 6)
   ───────────────────────────────────────────────────────────────────────────
   Patron : studio/render/capability.js. L'export dépend entièrement de ce que
   le navigateur expose réellement (capture canvas, MediaRecorder, codecs).
   Ce module répond UNE fois, sans jamais lever d'exception — il tourne aussi
   sous jsdom, où MediaRecorder et captureStream sont absents.

   Règle du projet : on signale ce qui est impossible plutôt que de simuler.
   L'extension produite suit TOUJOURS le conteneur réel (jamais de faux
   renommage d'un WebM en .mp4).
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const Capability = {
        _cache: null,

        /* Candidats, du meilleur au plus large. Le premier accepté est retenu :
           MP4/H.264+AAC d'abord (publiable tel quel sur les réseaux sociaux),
           puis WebM VP9, puis VP8 qui reste le plus universel. */
        MIME_CANDIDATES: [
            { mime: 'video/mp4;codecs="avc1.42E01E,mp4a.40.2"', ext: 'mp4', label: 'MP4 (H.264 + AAC)' },
            { mime: 'video/mp4;codecs="avc1.640028,mp4a.40.2"', ext: 'mp4', label: 'MP4 (H.264 Haute profil + AAC)' },
            { mime: 'video/webm;codecs="vp9,opus"', ext: 'webm', label: 'WebM (VP9 + Opus)' },
            { mime: 'video/webm;codecs="vp8,opus"', ext: 'webm', label: 'WebM (VP8 + Opus)' },
            { mime: 'video/webm', ext: 'webm', label: 'WebM' }
        ],

        /* Recalcule (ou renvoie le cache). force = ignore le cache. */
        detect(force) {
            if (this._cache && !force) return this._cache;

            const g = (typeof window !== 'undefined') ? window : {};

            const caps = {
                mediaRecorder: typeof g.MediaRecorder === 'function',
                canvasCapture: false,
                webAudio: !!(g.AudioContext || g.webkitAudioContext),
                objectURL: !!(g.URL && typeof g.URL.createObjectURL === 'function'),
                recordingMimes: [],
                bestMime: null,
                bestExt: null,
                bestLabel: null,
                supported: false,
                blockers: [],
                warnings: []
            };

            /* captureStream sur un canvas : requis pour l'export. */
            try {
                const c = document.createElement('canvas');
                c.width = 2; c.height = 2;
                caps.canvasCapture = typeof c.captureStream === 'function';
            } catch (e) { caps.canvasCapture = false; }

            /* Quels conteneurs/codecs MediaRecorder accepte-t-il réellement ? */
            if (caps.mediaRecorder && typeof g.MediaRecorder.isTypeSupported === 'function') {
                for (const cand of this.MIME_CANDIDATES) {
                    let ok = false;
                    try { ok = g.MediaRecorder.isTypeSupported(cand.mime); } catch (e) { ok = false; }
                    if (ok) {
                        caps.recordingMimes.push(cand);
                        if (!caps.bestMime) {
                            caps.bestMime = cand.mime;
                            caps.bestExt = cand.ext;
                            caps.bestLabel = cand.label;
                        }
                    }
                }
            }

            /* Bloquants : sans quoi l'export est impossible. Messages
               français, sans jargon technique (contrat Sprint 6). */
            if (!caps.canvasCapture) {
                caps.blockers.push(
                    'Ce navigateur ne sait pas capturer un dessin de canvas : ' +
                    'l’export vidéo est impossible ici. L’aperçu reste utilisable.'
                );
            }

            /* Avertissements : on peut faire autre chose, mais pas (ou moins
               bien) exporter. */
            if (!caps.mediaRecorder || !caps.bestMime) {
                caps.warnings.push(
                    'Aucun format d’enregistrement vidéo n’est disponible ici : ' +
                    'tu peux éditer et prévisualiser, mais l’export est désactivé.'
                );
            }
            if (!caps.webAudio) {
                caps.warnings.push(
                    'Web Audio indisponible : l’export sera silencieux ' +
                    '(aucune voix ni musique dans le fichier).'
                );
            }
            if (caps.bestExt === 'webm') {
                caps.warnings.push(
                    'Ce navigateur produit du WebM, pas du MP4. Le WebM est lisible ' +
                    'partout sur ordinateur et accepté par la plupart des plateformes, ' +
                    'mais vérifie le rendu final.'
                );
            }

            caps.supported = caps.canvasCapture && !!caps.bestMime;
            this._cache = caps;
            return caps;
        },

        /* Raccourci : le meilleur mime d'enregistrement, ou null. */
        bestMime() { return this.detect().bestMime; },

        /* Raccourci : l'extension réellement produite ('mp4' | 'webm' | null).
           On ne renomme JAMAIS un fichier : l'extension suit le conteneur. */
        bestExt() { return this.detect().bestExt; },

        /* Résumé compact pour l'affichage. */
        summary() {
            const c = this.detect();
            return {
                format: c.bestLabel || 'export indisponible',
                exportable: c.supported
            };
        },

        /* Remet à zéro le cache (utile dans les tests). */
        reset() { this._cache = null; }
    };

    M.Capability = Capability;
})();
