-- LSV.ai — migration POOL DE CLÉS API (rotation fournisseur)
-- ───────────────────────────────────────────────────────────────────────────
-- À exécuter UNE FOIS dans : Supabase Dashboard → SQL Editor → New query → Run
-- Idempotent : relancer ce fichier ne casse rien.
--
-- Ce qu'elle apporte :
--   provider_api_key_pool → pool de clés interchangeables du fournisseur
--       Agnes, stocké dans app_settings au format JSON :
--       [{"key":"sk-…","label":"Clé 1","active":true}, …]
--       Ajoutée / gérée depuis /admin → Paramètres → « Pool de clés ».
--       La passerelle tourne entre les clés actives : en cas de 429 elle
--       bascule sur la clé suivante (cooldown 60 s), en cas de 401/403 la
--       clé fautive est mise en cooldown 15 min — même mécanisme que le
--       code source Studio Film, appliqué côté serveur.
--
-- OBLIGATOIRE avant d'enregistrer un pool depuis /admin : la table
-- app_settings est fermée par la contrainte app_settings_key_check, qui
-- refuse toute clé non listée. Sans cette migration, l'enregistrement échoue
-- avec un refus de contrainte et la passerelle ne voit jamais le pool.
--
-- Ce qu'elle ne change PAS :
--   - Aucune clé existante n'est modifiée, aucun quota n'est touché ;
--   - SANS pool, tout continue de fonctionner : cascade inchangée
--     (clé dédiée de l'outil → clé partagée → secret serveur AGNES_API_KEY) ;
--   - La clé Mistral reste isolée (aucun repli sur Agnes).
--
-- Après l'exécution : /admin → Paramètres → « Pool de clés (4 minimum) » →
-- coller au moins 4 clés. La passerelle relit la table toutes les 30 s.

alter table public.app_settings
    drop constraint if exists app_settings_key_check;

alter table public.app_settings
    add constraint app_settings_key_check check (key in (
        'provider_api_key',
        'provider_api_key_image',
        'provider_api_key_video',
        'provider_api_key_chat',
        'provider_api_key_mistral',
        'provider_api_key_pool',
        'quota_enabled',
        'quota_suspended',
        'quota_image_daily',
        'quota_video_daily',
        'quota_chat_daily',
        'quota_motion_daily',
        'quota_global_daily',
        'quota_admin_image_daily',
        'quota_admin_video_daily',
        'quota_admin_chat_daily',
        'quota_admin_motion_daily'
    ));
