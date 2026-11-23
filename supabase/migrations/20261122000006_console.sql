-- Console de la plateforme (opérateur) : journal d'activité, interrupteur global, statistiques toutes boutiques.
-- Tout est réservé au serveur (service_role) : aucune policy, aucun accès depuis un navigateur.

-- ---------- journal d'activité ----------
create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  tenant_id uuid references public.tenants (id) on delete set null,
  tenant_slug text,
  action text not null check (char_length(action) between 1 and 80),
  details jsonb not null default '{}'::jsonb
);
create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_tenant_idx on public.audit_log (tenant_id, created_at desc);
create index audit_log_action_idx on public.audit_log (action, created_at desc);
alter table public.audit_log enable row level security;
grant all on public.audit_log to service_role;

-- ---------- réglages de la plateforme (une seule ligne) ----------
create table public.platform_settings (
  id boolean primary key default true check (id),
  -- interrupteur général : coupe toutes les prises de commande en ligne de la plateforme
  ordering_paused boolean not null default false,
  pause_message text check (char_length(pause_message) <= 200),
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.platform_settings (id) values (true) on conflict do nothing;
alter table public.platform_settings enable row level security;
grant all on public.platform_settings to service_role;

-- ---------- statistiques de toutes les boutiques ----------
-- Une commande compte dans le chiffre d'affaires quand elle est PAYÉE et pas annulée (même règle que stats_*).
create or replace function public.platform_tenant_stats(p_from date, p_to date)
returns table (
  tenant_id uuid,
  orders bigint,
  revenue bigint,
  online_orders bigint,
  online_revenue bigint,
  counter_revenue bigint,
  refunded_orders bigint,
  last_order_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select
    t.id,
    count(o.id) filter (where o.payment_status = 'paid' and o.status in ('preparing', 'ready', 'completed')),
    coalesce(sum(o.total_cents) filter (where o.payment_status = 'paid' and o.status in ('preparing', 'ready', 'completed')), 0)::bigint,
    count(o.id) filter (where o.payment_method = 'online' and o.payment_status = 'paid' and o.status in ('preparing', 'ready', 'completed')),
    coalesce(sum(o.total_cents) filter (where o.payment_method = 'online' and o.payment_status = 'paid' and o.status in ('preparing', 'ready', 'completed')), 0)::bigint,
    coalesce(sum(o.total_cents) filter (where o.payment_method = 'counter' and o.payment_status = 'paid' and o.status in ('preparing', 'ready', 'completed')), 0)::bigint,
    count(o.id) filter (where o.payment_status = 'refunded'),
    (select max(x.created_at) from public.orders x where x.tenant_id = t.id)
  from public.tenants t
  left join public.orders o on o.tenant_id = t.id and o.business_date between p_from and p_to
  group by t.id;
$$;

create or replace function public.platform_daily(p_from date, p_to date)
returns table (day date, revenue bigint, orders bigint, online_revenue bigint)
language sql stable security definer set search_path = '' as $$
  select
    o.business_date,
    coalesce(sum(o.total_cents), 0)::bigint,
    count(*)::bigint,
    coalesce(sum(o.total_cents) filter (where o.payment_method = 'online'), 0)::bigint
  from public.orders o
  where o.business_date between p_from and p_to
    and o.payment_status = 'paid'
    and o.status in ('preparing', 'ready', 'completed')
  group by o.business_date
  order by o.business_date;
$$;

revoke all on function public.platform_tenant_stats(date, date) from public, anon, authenticated;
revoke all on function public.platform_daily(date, date) from public, anon, authenticated;
grant execute on function public.platform_tenant_stats(date, date) to service_role;
grant execute on function public.platform_daily(date, date) to service_role;
