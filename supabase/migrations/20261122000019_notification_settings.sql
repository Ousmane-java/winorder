-- Réglages des e-mails d'un snack : adresse de contact (réponses) et choix de chaque membre.
-- Tables réservées au serveur : l'adresse de contact n'est jamais lisible par le public
-- (la table « tenants » l'est pour les snacks en ligne, d'où une table à part).

create table public.tenant_notification_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  -- adresse mise en « Répondre à » des e-mails envoyés au nom du snack
  contact_email text check (contact_email is null or char_length(contact_email) <= 254),
  updated_at timestamptz not null default now()
);
alter table public.tenant_notification_settings enable row level security;
grant all on public.tenant_notification_settings to service_role;

create table public.notification_preferences (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (char_length(kind) between 1 and 60),
  enabled boolean not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, user_id, kind)
);
alter table public.notification_preferences enable row level security;
grant all on public.notification_preferences to service_role;
