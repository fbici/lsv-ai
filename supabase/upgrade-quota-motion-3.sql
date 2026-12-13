/* ═══════════════════════════════════════════════════════════════════════════
   LSV.ai — upgrade-quota-motion-3.sql (v3.33.0)
   ───────────────────────────────────────────────────────────────────────────
   Passe le quota Motion (génération de vidéos Motion Studio) de '0'
   (illimité, défaut historique) à '3' par jour et par utilisateur.

   Idempotent et non destructeur :
   - si la clé n'existe pas → elle est créée à '3' ;
   - si elle vaut encore '0' (défaut) → mise à jour vers '3' ;
   - si un administrateur a déjà personnalisé la valeur (≠ '0') → inchangé.

   À exécuter une fois dans l'éditeur SQL Supabase (SQL Editor → Run).
   ═══════════════════════════════════════════════════════════════════════════ */

INSERT INTO public.app_settings (key, value, updated_at)
VALUES ('quota_motion_daily', '3', now())
ON CONFLICT (key) DO UPDATE
SET value = '3', updated_at = now()
WHERE public.app_settings.value = '0';
