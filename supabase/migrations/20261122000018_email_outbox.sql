-- E-mails automatiques (gérants et équipes) : journal d'envoi + file d'attente + adresses à ne plus utiliser.
-- Tout est réservé au serveur (service_role) : RLS activée, aucune politique.
-- Aucun mot de passe ni jeton n'est jamais stocké ici (les données des modèles sont filtrées avant l'enregistrement).

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants (id) on delete set null,
  kind text not null check (char_length(kind) between 1 and 60),
  recipient text not null check (char_length(recipient) between 3 and 254),
  locale text not null default 'fr' check (locale in ('fr', 'en')),
  subject text not null check (char_length(subject) <= 300),
  -- début de la version texte, pour relire ce qui a été envoyé (ou enregistré en mode « log »)
  preview text,
  -- données du modèle (jamais de secret) ; l'e-mail est refabriqué à l'envoi
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'logged', 'failed', 'bounced', 'complained', 'cancelled', 'suppressed')),
  attempts int not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  last_error text check (last_error is null or char_length(last_error) <= 400),
  provider_id text,
  -- un même incident / un même jour ne donne jamais deux fois le même e-mail
  dedupe_key text check (dedupe_key is null or char_length(dedupe_key) <= 200),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);

create unique index email_outbox_dedupe_idx on public.email_outbox (dedupe_key) where dedupe_key is not null;
create index email_outbox_due_idx on public.email_outbox (next_attempt_at) where status in ('queued', 'sending');
create index email_outbox_tenant_idx on public.email_outbox (tenant_id, created_at desc);
create index email_outbox_status_idx on public.email_outbox (status, created_at desc);
create index email_outbox_recipient_idx on public.email_outbox (recipient, created_at desc);
create index email_outbox_provider_idx on public.email_outbox (provider_id) where provider_id is not null;

alter table public.email_outbox enable row level security;
grant all on public.email_outbox to service_role;

-- adresses qui ont rebondi ou signalé un abus : on n'y écrit plus
create table public.email_suppressions (
  email text primary key check (email = lower(email) and char_length(email) <= 254),
  reason text not null check (reason in ('bounced', 'complained')),
  created_at timestamptz not null default now()
);
alter table public.email_suppressions enable row level security;
grant all on public.email_suppressions to service_role;

-- Réserve des e-mails à envoyer, sans jamais en prendre deux fois même si deux planificateurs tournent en même temps.
-- Un envoi resté « en cours » plus de 10 minutes (plantage) est repris.
create or replace function public.claim_email_outbox(p_limit int default 20)
returns setof public.email_outbox
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select id
    from public.email_outbox
    where (status = 'queued' and next_attempt_at <= now())
       or (status = 'sending' and updated_at < now() - interval '10 minutes')
    order by next_attempt_at
    limit greatest(1, least(coalesce(p_limit, 20), 100))
    for update skip locked
  )
  update public.email_outbox o
  set status = 'sending', attempts = o.attempts + 1, updated_at = now()
  from due
  where o.id = due.id
  returning o.*;
end;
$$;
revoke all on function public.claim_email_outbox(int) from public, anon, authenticated;
grant execute on function public.claim_email_outbox(int) to service_role;
