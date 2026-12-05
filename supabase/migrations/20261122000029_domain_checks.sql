-- Historique des vérifications DNS d'un domaine : sert au support (« pourquoi mon domaine n'est pas prêt ? »).
-- Serveur seulement (RLS sans politique). On ne garde que du texte court, jamais de secret.
create table public.domain_checks (
  id bigint generated always as identity primary key,
  domain_id uuid not null references public.tenant_domains (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  at timestamptz not null default now(),
  ok boolean not null,
  txt_state text not null check (txt_state in ('ok', 'missing', 'mismatch', 'error')),
  routing_state text not null check (routing_state in ('ok', 'missing', 'wrong', 'error')),
  detail text check (detail is null or char_length(detail) <= 600)
);
create index domain_checks_domain_idx on public.domain_checks (domain_id, at desc);
alter table public.domain_checks enable row level security;
grant all on public.domain_checks to service_role;
