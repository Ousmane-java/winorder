-- Un projet Supabase en ligne ne donne aucun droit automatique sur les nouvelles tables
-- (la base locale, si) : les droits du serveur doivent être écrits explicitement.
grant all on public.promo_codes to service_role;

-- Évite le même oubli pour les prochaines tables (serveur uniquement ;
-- anon et authenticated restent autorisés table par table).
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
