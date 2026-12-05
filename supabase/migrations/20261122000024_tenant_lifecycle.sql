-- Cycle de vie d'un snack : brouillon → en configuration → prêt à vérifier → en ligne → en pause → suspendu → archivé.
-- « pending_review » (déjà en base) devient « prêt à vérifier » : aucune donnée à migrer.
-- Seul « live » rend le site public et accepte des commandes (règles RLS et createOrder inchangées).

alter table public.tenants drop constraint if exists tenants_status_check;
alter table public.tenants
  add constraint tenants_status_check
  check (status in ('draft', 'configuring', 'pending_review', 'live', 'paused', 'suspended', 'archived'));

-- Gabarit de design (le choix des gabarits arrive avec la refonte du design ; « default » = l'apparence actuelle)
alter table public.tenants
  add column if not exists theme_template text not null default 'default'
    check (char_length(theme_template) between 1 and 40 and theme_template ~ '^[a-z0-9-]+$');

-- Dernière raison de changement d'état (interne à Winorder : jamais montrée aux clients) et date du changement
alter table public.tenants add column if not exists status_reason text check (status_reason is null or char_length(status_reason) <= 300);
alter table public.tenants add column if not exists status_changed_at timestamptz not null default now();

-- Historique de tous les changements d'état (qui, quand, pourquoi)
create table if not exists public.tenant_status_history (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  from_status text,
  to_status text not null,
  reason text check (reason is null or char_length(reason) <= 300),
  -- mise en ligne malgré des points bloquants (raison obligatoire)
  forced boolean not null default false,
  actor_id uuid references auth.users (id) on delete set null,
  actor_email text,
  created_at timestamptz not null default now()
);
create index if not exists tenant_status_history_tenant_idx on public.tenant_status_history (tenant_id, created_at desc);

-- accessible au serveur seulement (service_role) : aucune politique
alter table public.tenant_status_history enable row level security;
grant all on public.tenant_status_history to service_role;

-- point de départ de l'historique pour les snacks déjà créés
insert into public.tenant_status_history (tenant_id, from_status, to_status, reason)
select t.id, null, t.status, 'Historique initial'
from public.tenants t
where not exists (select 1 from public.tenant_status_history h where h.tenant_id = t.id);
