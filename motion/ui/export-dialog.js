/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — boîte d'export vidéo (Sprint 6)
   ───────────────────────────────────────────────────────────────────────────
   Formats/qualité, préflight honnête, progression, annulation, téléchargement.
   Mêmes noms que le Studio pour l'interopérabilité des tests.
   Sous jsdom : la boîte s'ouvre, affiche le message de préflight français et
   laisse le démarrage désactivé — jamais de faux export.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const ExportDialog = {
        _el: null,

        isOpen() { return !!this._el; },

        /* opts : { plan, stage, log, track } — track(event, props) best-effort
           (analytics motion_export_completed via LSVAnalytics si présent). */
        open(opts) {
            if (this._el) return false;
            const plan = opts && opts.plan;
            const stage = opts && opts.stage;
            const log = (opts && typeof opts.log === 'function') ? opts.log : function () {};
            const track = (opts && typeof opts.track === 'function') ? opts.track : null;

            const caps = (M.Capability && M.Capability.detect()) || null;
            const pre = M.Exporter ? M.Exporter.preflight(plan, stage) : 'Module d’export indisponible.';
            const res = (M.Exporter && plan) ? M.Exporter.resolutionOf(plan) : { w: 0, h: 0 };
            const fps = (plan && plan.direction && plan.direction.fps) || 30;
            const duration = M.Exporter ? M.Exporter.durationOf(plan) : 0;

            const overlay = document.createElement('div');
            overlay.className = 'mo-export-overlay';
            overlay.id = 'mo-export-dialog';
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-modal', 'true');
            overlay.setAttribute('aria-label', 'Exporter la vidéo');

            const box = document.createElement('div');
            box.className = 'mo-export-box';

            const head = document.createElement('div');
            head.className = 'mo-export-head';
            const title = document.createElement('div');
            title.className = 'mo-export-title';
            title.innerHTML = '<span class="ms">movie</span> Exporter la vidéo';
            const close = document.createElement('button');
            close.type = 'button';
            close.className = 'mo-tbtn';
            close.id = 'mo-export-close';
            close.title = 'Fermer';
            close.setAttribute('aria-label', 'Fermer');
            close.innerHTML = '<span class="ms">close</span>';
            head.appendChild(title);
            head.appendChild(close);

            const body = document.createElement('div');
            body.className = 'mo-export-body';

            /* Résumé honnête : le format RÉELLEMENT produit (ou l'indispo). */
            const summary = document.createElement('div');
            summary.className = 'mo-export-summary';
            summary.id = 'mo-export-summary';
            summary.textContent = (caps && caps.bestExt)
                ? ((caps.bestLabel || caps.bestExt) + ' · ' + res.w + '×' + res.h +
                    ' · ' + fps + ' i/s · ' + Math.round(duration) + ' s' +
                    ' · export temps réel')
                : 'Export vidéo indisponible sur ce navigateur.';

            const msg = document.createElement('div');
            msg.className = pre ? 'mo-export-msg error' : 'mo-export-msg';
            msg.id = 'mo-export-message';
            msg.textContent = pre || 'Prêt à exporter. La vidéo est encodée en temps réel : ' +
                'ferme cet onglet le moins possible pendant l’export.';

            /* Qualité (bitrate) */
            const qualityField = document.createElement('label');
            qualityField.className = 'mo-field';
            qualityField.innerHTML = '<span>Qualité</span>' +
                '<select id="mo-export-quality">' +
                '<option value="high" selected>Élevée (débit maximal)</option>' +
                '<option value="low">Standard (débit réduit)</option>' +
                '</select>';

            /* Progression */
            const progress = document.createElement('div');
            progress.className = 'mo-export-progress';
            progress.id = 'mo-export-progress';
            const fill = document.createElement('div');
            fill.className = 'mo-export-progress-fill';
            fill.id = 'mo-export-progress-fill';
            progress.appendChild(fill);
            const status = document.createElement('div');
            status.className = 'mo-export-status';
            status.id = 'mo-export-status';
            status.textContent = pre ? 'En attente…' : 'Prêt.';

            const actions = document.createElement('div');
            actions.className = 'mo-export-actions';
            const start = document.createElement('button');
            start.type = 'button';
            start.className = 'mo-btn mo-btn-primary';
            start.id = 'mo-export-start';
            start.innerHTML = '<span class="ms">movie_creation</span> Démarrer l’export';
            start.disabled = !!pre;
            const cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.className = 'mo-btn mo-btn-ghost';
            cancel.id = 'mo-export-cancel';
            cancel.textContent = 'Fermer';
            actions.appendChild(start);
            actions.appendChild(cancel);

            const download = document.createElement('a');
            download.className = 'mo-btn mo-btn-ghost mo-export-download';
            download.id = 'mo-export-download';
            download.hidden = true;

            body.appendChild(summary);
            body.appendChild(msg);
            body.appendChild(qualityField);
            body.appendChild(progress);
            body.appendChild(status);
            body.appendChild(actions);
            body.appendChild(download);
            box.appendChild(head);
            box.appendChild(body);
            overlay.appendChild(box);
            document.body.appendChild(overlay);
            this._el = overlay;

            const self = this;
            const finishUi = (text, kind) => {
                status.textContent = text;
                status.className = 'mo-export-status' + (kind ? ' ' + kind : '');
                start.disabled = !!pre;
                cancel.textContent = 'Fermer';
            };

            close.addEventListener('click', () => {
                if (M.Exporter && M.Exporter.isRunning()) M.Exporter.cancel();
                self.close();
            });
            cancel.addEventListener('click', () => {
                if (M.Exporter && M.Exporter.isRunning()) M.Exporter.cancel();
                self.close();
            });
            overlay.addEventListener('click', e => {
                if (e.target === overlay) {
                    if (M.Exporter && M.Exporter.isRunning()) M.Exporter.cancel();
                    self.close();
                }
            });

            if (!pre) {
                start.addEventListener('click', async () => {
                    if (!M.Exporter || M.Exporter.isRunning()) return;
                    start.disabled = true;
                    cancel.textContent = 'Annuler';
                    fill.style.width = '0%';
                    log('Export vidéo lancé (' + (caps ? caps.bestLabel : '') + ')…');
                    /* Voix navigateur : aucun fichier audio possible → avertissement
                       honnête AVANT l'encodage (la vidéo sortira silencieuse dessus). */
                    const tracksAll = (plan && plan.audio && Array.isArray(plan.audio.tracks))
                        ? plan.audio.tracks : [];
                    const browserVoices = tracksAll.filter(t =>
                        t && t.status === 'ready' && t.tts === 'browser').length;
                    if (browserVoices) {
                        log(browserVoices + ' piste(s) en voix du navigateur : ' +
                            'silencieuses dans le fichier (aucun audio exportable).');
                    }
                    const quality = (document.getElementById('mo-export-quality') || {}).value || 'high';
                    if (plan) plan.exportSettings = { quality: quality };
                    let result;
                    try {
                        result = await M.Exporter.export(plan, (ratio, text) => {
                            fill.style.width = Math.round(ratio * 100) + '%';
                            status.textContent = text;
                        }, stage);
                    } catch (e) {
                        /* Jamais d'exception muette : message visible + bouton réarmé. */
                        console.warn('[Motion] Export : échec inattendu', e);
                        finishUi('Export impossible : erreur inattendue. Réessaie.', 'error');
                        log('Export impossible : erreur inattendue. Réessaie.', 'error');
                        start.disabled = false;
                        cancel.textContent = 'Fermer';
                        return;
                    }

                    if (result && result.ok) {
                        fill.style.width = '100%';
                        let url = null;
                        try { url = URL.createObjectURL(result.blob); } catch (e) { /* rien */ }
                        const name = ((plan && plan.name) || 'video') + '.' + result.ext;
                        if (url) {
                            download.href = url;
                            download.download = name;
                            download.hidden = false;
                            download.innerHTML = '<span class="ms">download</span> Télécharger ' +
                                result.ext.toUpperCase();
                            try {
                                const auto = document.createElement('a');
                                auto.href = url;
                                auto.download = name;
                                document.body.appendChild(auto);
                                auto.click();
                                document.body.removeChild(auto);
                            } catch (e) { /* lien manuel dispo */ }
                        }
                        finishUi('Export terminé — ' + Math.round(result.duration) +
                            ' s en ' + (result.label || result.ext) + '.' +
                            (result.warning ? ' ' + result.warning : ''), 'ok');
                        log('Vidéo exportée : ' + name + ' (' +
                            Math.round(result.blob.size / 1024) + ' Ko).', 'ok');
                        if (result.warning) log(result.warning, 'error');
                        if (track) track('motion_export_completed', {
                            ext: result.ext,
                            duration: Math.round(result.duration)
                        });
                        /* Signal au stepper de l'atelier (Sprint 7). */
                        document.dispatchEvent(new CustomEvent('motion_export_done'));
                    } else if (result && result.cancelled) {
                        finishUi('Export annulé.', '');
                        log('Export vidéo annulé.', 'error');
                    } else {
                        finishUi((result && result.error) || 'Export impossible.', 'error');
                        log((result && result.error) || 'Export impossible.', 'error');
                        start.disabled = false;
                        cancel.textContent = 'Fermer';
                    }
                });
            }

            return true;
        },

        close() {
            if (!this._el) return false;
            if (M.Exporter && M.Exporter.isRunning()) M.Exporter.cancel();
            try { document.body.removeChild(this._el); } catch (e) { /* déjà parti */ }
            this._el = null;
            return true;
        }
    };

    M.ExportDialog = ExportDialog;
})();
