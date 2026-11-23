-- Suivi des échéances : ce que chaque snack doit à Winorder, ce qu'il a payé, et les rappels envoyés.
-- Réservé au serveur (service_role) : aucune policy.

alter table public.tenant_billing add column last_reminder_at timestamptz;

create table public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  kind text not null default 'subscription' check (kind in ('setup', 'subscription', 'marketing', 'other')),
  amount_cents int not null check (amount_cents >= 0),
  due_date date not null,
  paid_at timestamptz,
  method text check (method in ('transfer', 'card', 'cash', 'other')),
  note text check (char_length(note) <= 300),
  recorded_by text,
  created_at timestamptz not null default now()
);
create index billing_payments_tenant_idx on public.billing_payments (tenant_id, due_date desc);
create index billing_payments_paid_idx on public.billing_payments (paid_at desc);
alter table public.billing_payments enable row level security;
grant all on public.billing_payments to service_role;
