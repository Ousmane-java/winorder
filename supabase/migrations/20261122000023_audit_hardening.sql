-- Journal d'activité : empreinte (hachée, non réversible) de l'adresse du client pour les événements sensibles,
-- et index pour retrouver vite « tout ce qu'a fait ce compte ».
-- Ne jamais y stocker d'adresse IP en clair : c'est une donnée personnelle (voir docs/SECURITE.md).
alter table public.audit_log add column if not exists ip_hash text;
create index if not exists audit_log_actor_idx on public.audit_log (actor_id, created_at desc);
