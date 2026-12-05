-- Incidents d'alerte : une alerte « écran de cuisine éteint » = UN incident, avec ses rappels, jusqu'à ce qu'il soit résolu.
-- Sert à ne jamais envoyer en boucle le même e-mail.
create table public.alert_incidents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  kind text not null check (kind in ('screen_offline', 'payment_blocked', 'refund_failed')),
  detail jsonb not null default '{}'::jsonb,
  opened_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  notified_count int not null default 0 check (notified_count >= 0),
  last_notified_at timestamptz,
  resolved_at timestamptz
);
-- au plus un incident ouvert par snack et par type
create unique index alert_incidents_open_idx on public.alert_incidents (tenant_id, kind) where resolved_at is null;
create index alert_incidents_tenant_idx on public.alert_incidents (tenant_id, opened_at desc);

alter table public.alert_incidents enable row level security;
grant all on public.alert_incidents to service_role;
