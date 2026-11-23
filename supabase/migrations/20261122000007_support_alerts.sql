-- Support (les snacks écrivent à l'opérateur), annonces (l'opérateur écrit aux snacks),
-- présence de l'écran de service (détection de panne en direct) et chiffres par jour et par boutique.
-- Tout est réservé au serveur : aucune policy, aucun accès depuis un navigateur.

-- ---------- présence de l'écran de service ----------
alter table public.tenants add column service_last_seen_at timestamptz;

-- ---------- messagerie support ----------
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  created_by uuid,
  created_by_email text,
  category text not null check (category in ('outage', 'payment', 'orders', 'menu', 'other')),
  priority text not null default 'normal' check (priority in ('normal', 'urgent')),
  subject text not null check (char_length(subject) between 1 and 120),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  -- messages non lus : côté opérateur (le snack a écrit) / côté snack (l'opérateur a répondu)
  operator_unread boolean not null default true,
  tenant_unread boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_tenant_idx on public.support_tickets (tenant_id, updated_at desc);
create index support_tickets_status_idx on public.support_tickets (status, priority, updated_at desc);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  author_role text not null check (author_role in ('tenant', 'operator')),
  author_email text,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index support_messages_ticket_idx on public.support_messages (ticket_id, created_at);

-- ---------- annonces de l'opérateur vers les snacks ----------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  -- null = tous les snacks
  tenant_id uuid references public.tenants (id) on delete cascade,
  level text not null default 'info' check (level in ('info', 'warning', 'critical')),
  title text not null check (char_length(title) between 1 and 100),
  body text check (char_length(body) <= 600),
  active boolean not null default true,
  expires_at timestamptz,
  created_by text,
  created_at timestamptz not null default now()
);
create index announcements_active_idx on public.announcements (active, created_at desc);

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.announcements enable row level security;
grant all on public.support_tickets, public.support_messages, public.announcements to service_role;

-- ---------- chiffres par jour ET par boutique ----------
create or replace function public.platform_tenant_daily(p_from date, p_to date)
returns table (tenant_id uuid, day date, orders bigint, revenue bigint)
language sql stable security definer set search_path = '' as $$
  select o.tenant_id, o.business_date, count(*)::bigint, coalesce(sum(o.total_cents), 0)::bigint
  from public.orders o
  where o.business_date between p_from and p_to
    and o.payment_status = 'paid'
    and o.status in ('preparing', 'ready', 'completed')
  group by o.tenant_id, o.business_date;
$$;
revoke all on function public.platform_tenant_daily(date, date) from public, anon, authenticated;
grant execute on function public.platform_tenant_daily(date, date) to service_role;
