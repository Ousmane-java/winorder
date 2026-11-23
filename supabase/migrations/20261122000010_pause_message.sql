-- Message de pause : quand un snack met ses commandes en pause (ou que l'opérateur le fait pour lui),
-- le client en est informé dès le départ, avec la raison. { "fr": "…", "en": "…" }
alter table public.tenants
  add column pause_message jsonb
  check (pause_message is null or jsonb_typeof(pause_message) = 'object');
