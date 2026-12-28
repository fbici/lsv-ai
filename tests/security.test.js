// Vérifications statiques de sécurité (v3.34.8) — sans navigateur.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const results = [];
function check(label, cond, extra) {
    results.push({ label, ok: !!cond });
    console.log((cond ? '  OK   ' : '  ÉCHEC ') + label + (extra ? '  [' + extra + ']' : ''));
}

console.log('=== SÉCURITÉ : CSP, CORS, quotas, suppression ===');
const pages = ['index.html', 'studio/index.html', 'motion/index.html', 'admin/index.html', 'contact/index.html', 'a-propos/index.html'];
for (const p of pages) {
    const html = read(p);
    const m = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
    check('CSP présente : ' + p, !!m);
    if (!m) continue;
    const csp = m[1];
    check('CSP : object-src none, base-uri self — ' + p, /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp));
    check('CSP : pas de unsafe-eval — ' + p, !/unsafe-eval(?!')/.test(csp.replace(/'wasm-unsafe-eval'/g, '')));
}
const gw = read('supabase/functions/lsv-gateway/core.mjs');
check('quota anonyme lié à l\'IP d\'abord (anonKey)', /const anonKey = ip \|\| visitor \|\| 'anon';/.test(gw));
for (const f of ['supabase/functions/lsv-gateway/index.ts', 'supabase/functions/delete-account/index.ts', 'supabase/functions/lsv-contact/index.ts']) {
    check('pas de localhost dans les origines par défaut : ' + f, !/localhost:4173/.test(read(f)));
}
const del = read('supabase/functions/delete-account/index.ts');
check('suppression : messages de contact effacés', /from\('contact_messages'\)\.delete\(\)/.test(del));
check('suppression : identité retirée du journal admin', /from\('admin_logs'\)\.update\(\{ actor_email: null \}\)/.test(del));
const schema = read('supabase/schema.sql');
check('schéma : table contact_messages intégrée', /create table if not exists public\.contact_messages/.test(schema));
check('schéma : fonction submit_contact intégrée', /function public\.submit_contact/.test(schema));
const constants = read('scripts/constants.js');
check('alternatives vidéo : fonction de péremption présente', /function altCheckStale/.test(constants));

const vs = read('motion/audio/voice-service.js');
check('voix : repli navigateur seulement si demandé (wantsFallback)', /const wantsFallback = !!\(opts && opts\.allowBrowserFallback\)/.test(vs));
check('voix : délai de sécurité sur Piper (init + synthèse)', /VOICE_INIT_TIMEOUT_MS/.test(vs) && /VOICE_TIMEOUT_MS/.test(vs));
const piperVendor = read('motion/vendor/piper/piper-tts-web.js');
check('piper : ONNX Runtime servi par jsdelivr (paquet complet)', /ONNX_BASE = "https:\/\/cdn\.jsdelivr\.net\/npm\/onnxruntime-web@1\.18\.0\/dist\/"/.test(piperVendor));
const fa = read('motion/film/film-assets.js');
check('images : délai 90 s couvre le téléchargement via la passerelle', /IMAGE_TIMEOUT = 90000/.test(fa));
check('gateway : compte + base injoignable → 503 (fail closed)', /quota-base-injoignable/.test(gw) && !/Base injoignable : repli sur le compteur mémoire/.test(gw));

const failed = results.filter(r => !r.ok);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' tests sécurité OK');
process.exit(failed.length ? 1 : 0);
