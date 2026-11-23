-- =====================================================================
-- Plateforme de commande en ligne pour snacks — schéma initial
-- Principe : tout est multi-tenant (tenant_id), RLS activé partout.
-- Les écritures passent TOUTES par des Server Actions côté serveur
-- (clé service_role + contrôle des droits dans le code). Le navigateur
-- n'a que des droits de LECTURE, filtrés par RLS.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- utilitaires ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------- tables de droits ----------
create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  name text not null check (char_length(name) between 1 and 80),
  status text not null default 'draft' check (status in ('draft', 'pending_review', 'live', 'suspended')),
  is_demo boolean not null default false,
  default_locale text not null default 'fr' check (default_locale in ('fr', 'en')),
  timezone text not null default 'Europe/Paris',

  -- apparence (réservé à l'opérateur) : couleurs, polices, variantes...
  theme jsonb not null default '{}'::jsonb,
  -- textes du site, bilingues : { hero: {...}, engagements: [...] }
  content jsonb not null default '{}'::jsonb,

  phone text,
  address text,
  instagram text,
  maps_url text,
  -- horaires : { "mon": [["11:00","23:00"]], "tue": [], ... }
  opening_hours jsonb not null default '{}'::jsonb,

  -- réglages de prise de commande
  ordering_enabled boolean not null default true,
  accept_takeaway boolean not null default true,
  accept_dine_in boolean not null default true,
  pay_counter_enabled boolean not null default true,
  pay_online_enabled boolean not null default false,
  prep_minutes int not null default 12 check (prep_minutes between 1 and 180),
  extra_minutes_per_order int not null default 2 check (extra_minutes_per_order between 0 and 30),
  rush_extra_minutes int not null default 0 check (rush_extra_minutes between 0 and 120),
  counter_expiry_minutes int not null default 45 check (counter_expiry_minutes between 5 and 480),
  min_order_cents int not null default 0 check (min_order_cents >= 0),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger tenants_updated_at before update on public.tenants
  for each row execute function public.set_updated_at();

create table public.tenant_members (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('manager', 'staff')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
create index tenant_members_user_idx on public.tenant_members (user_id);

-- ---------- catalogue ----------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name jsonb not null,                       -- {"fr": "...", "en": "..."}
  sort_order int not null default 0,
  is_active boolean not null default true,
  -- suggestion avant paiement : jamais / toujours / seulement si le produit est pris "seul"
  upsell_mode text not null default 'none' check (upsell_mode in ('none', 'always', 'alone_only')),
  created_at timestamptz not null default now()
);
create index categories_tenant_idx on public.categories (tenant_id, sort_order);

-- Groupes d'options réutilisables (Viandes, Sauces, Crudités, Extras, Frites, Boisson...)
create table public.option_groups (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name jsonb not null,
  min_select int not null default 0 check (min_select >= 0),
  max_select int not null default 1 check (max_select >= 1),
  -- nombre de choix gratuits ; au-delà, le prix de chaque option s'applique
  free_count int not null default 0 check (free_count >= 0),
  -- peut-on choisir deux fois la même option (ex. 2x kebab) ?
  allow_repeat boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  check (min_select <= max_select)
);
create index option_groups_tenant_idx on public.option_groups (tenant_id, sort_order);

create table public.options (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  group_id uuid not null references public.option_groups (id) on delete cascade,
  name jsonb not null,
  price_cents int not null default 0 check (price_cents >= 0),
  is_default boolean not null default false,
  is_available boolean not null default true,
  sort_order int not null default 0
);
create index options_group_idx on public.options (group_id, sort_order);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  name jsonb not null,
  description jsonb not null default '{}'::jsonb,
  -- ingrédients retirables : [{"key": "oignon", "fr": "Oignon", "en": "Onion"}]
  ingredients jsonb not null default '[]'::jsonb,
  price_cents int not null check (price_cents >= 0),
  -- null = pas de menu ; sinon supplément pour passer "en menu" (frites + boisson)
  menu_extra_cents int check (menu_extra_cents is null or menu_extra_cents >= 0),
  image_url text,
  allergens text[] not null default '{}',
  is_available boolean not null default true,
  is_featured boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();
create index products_tenant_idx on public.products (tenant_id, category_id, sort_order);

-- Lien produit <-> groupe d'options, avec règles personnalisées (null = hérite du groupe)
create table public.product_option_groups (
  product_id uuid not null references public.products (id) on delete cascade,
  group_id uuid not null references public.option_groups (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  sort_order int not null default 0,
  menu_only boolean not null default false,
  min_select int check (min_select is null or min_select >= 0),
  max_select int check (max_select is null or max_select >= 1),
  free_count int check (free_count is null or free_count >= 0),
  primary key (product_id, group_id)
);
create index pog_tenant_idx on public.product_option_groups (tenant_id);

-- ---------- commandes ----------
create table public.order_counters (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  business_date date not null,
  last_number int not null default 0,
  primary key (tenant_id, business_date)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  business_date date not null,
  number int not null,
  public_token uuid not null unique default gen_random_uuid(),
  customer_name text not null check (char_length(customer_name) between 1 and 60),
  customer_phone text,
  dining_mode text not null check (dining_mode in ('takeaway', 'dine_in')),
  payment_method text not null check (payment_method in ('counter', 'online')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'refunded')),
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'preparing', 'ready', 'completed', 'cancelled', 'expired')),
  subtotal_cents int not null check (subtotal_cents >= 0),
  total_cents int not null check (total_cents >= 0),
  locale text not null default 'fr',
  note text,
  estimated_ready_at timestamptz,
  ip_hash text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  unique (tenant_id, business_date, number)
);
create index orders_tenant_created_idx on public.orders (tenant_id, created_at desc);
create index orders_tenant_status_idx on public.orders (tenant_id, status);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  -- instantanés : l'historique ne bouge pas si le catalogue change ensuite
  product_name jsonb not null,
  is_menu boolean not null default false,
  quantity int not null check (quantity between 1 and 50),
  unit_price_cents int not null check (unit_price_cents >= 0),
  line_total_cents int not null check (line_total_cents >= 0),
  note text,
  selections jsonb not null default '[]'::jsonb,
  removed jsonb not null default '[]'::jsonb
);
create index order_items_order_idx on public.order_items (order_id);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  type text not null,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id, created_at);

-- ---------- impression (préparé pour la phase imprimante) ----------
create table public.printers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  label text not null,
  device_key text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  kind text not null check (kind in ('to_collect', 'paid')),
  status text not null default 'pending' check (status in ('pending', 'printed', 'failed', 'expired')),
  created_at timestamptz not null default now(),
  printed_at timestamptz
);
create index print_jobs_pending_idx on public.print_jobs (tenant_id, status, created_at);

-- ---------- fonctions de droits (utilisées par RLS) ----------
create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()));
$$;

create or replace function public.can_read_tenant(tid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin()
      or exists (
        select 1 from public.tenant_members
        where tenant_id = tid and user_id = (select auth.uid())
      );
$$;

create or replace function public.tenant_is_live(tid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenants where id = tid and status = 'live');
$$;

-- ---------- création atomique d'une commande ----------
create or replace function public.create_order(
  p_tenant uuid,
  p_business_date date,
  p_order jsonb,
  p_items jsonb
)
returns table (order_id uuid, order_number int, token uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_number int;
  v_id uuid;
  v_token uuid;
begin
  insert into public.order_counters (tenant_id, business_date, last_number)
  values (p_tenant, p_business_date, 1)
  on conflict (tenant_id, business_date)
  do update set last_number = public.order_counters.last_number + 1
  returning last_number into v_number;

  insert into public.orders (
    tenant_id, business_date, number, customer_name, customer_phone, dining_mode,
    payment_method, subtotal_cents, total_cents, locale, note, estimated_ready_at, ip_hash
  ) values (
    p_tenant, p_business_date, v_number,
    p_order ->> 'customer_name',
    nullif(p_order ->> 'customer_phone', ''),
    p_order ->> 'dining_mode',
    p_order ->> 'payment_method',
    (p_order ->> 'subtotal_cents')::int,
    (p_order ->> 'total_cents')::int,
    coalesce(p_order ->> 'locale', 'fr'),
    nullif(p_order ->> 'note', ''),
    (p_order ->> 'estimated_ready_at')::timestamptz,
    p_order ->> 'ip_hash'
  )
  returning id, public_token into v_id, v_token;

  insert into public.order_items (
    order_id, tenant_id, product_id, product_name, is_menu, quantity,
    unit_price_cents, line_total_cents, note, selections, removed
  )
  select
    v_id, p_tenant,
    nullif(i ->> 'product_id', '')::uuid,
    i -> 'product_name',
    coalesce((i ->> 'is_menu')::boolean, false),
    (i ->> 'quantity')::int,
    (i ->> 'unit_price_cents')::int,
    (i ->> 'line_total_cents')::int,
    nullif(i ->> 'note', ''),
    coalesce(i -> 'selections', '[]'::jsonb),
    coalesce(i -> 'removed', '[]'::jsonb)
  from jsonb_array_elements(p_items) as i;

  insert into public.order_events (order_id, tenant_id, type) values (v_id, p_tenant, 'created');

  return query select v_id, v_number, v_token;
end $$;

revoke all on function public.create_order(uuid, date, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.create_order(uuid, date, jsonb, jsonb) to service_role;

-- ---------- sécurité (RLS) ----------
alter table public.platform_admins enable row level security;
alter table public.tenants enable row level security;
alter table public.tenant_members enable row level security;
alter table public.categories enable row level security;
alter table public.option_groups enable row level security;
alter table public.options enable row level security;
alter table public.products enable row level security;
alter table public.product_option_groups enable row level security;
alter table public.order_counters enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
alter table public.printers enable row level security;
alter table public.print_jobs enable row level security;

create policy "own admin row" on public.platform_admins
  for select to authenticated using (user_id = (select auth.uid()));

create policy "public live tenants, members their tenants" on public.tenants
  for select to anon, authenticated using (status = 'live' or public.can_read_tenant(id));

create policy "own memberships" on public.tenant_members
  for select to authenticated using (user_id = (select auth.uid()) or public.is_platform_admin());

-- catalogue : lisible par tout le monde pour un snack en ligne, et par ses membres
create policy "catalog read" on public.categories
  for select to anon, authenticated using (public.tenant_is_live(tenant_id) or public.can_read_tenant(tenant_id));
create policy "catalog read" on public.option_groups
  for select to anon, authenticated using (public.tenant_is_live(tenant_id) or public.can_read_tenant(tenant_id));
create policy "catalog read" on public.options
  for select to anon, authenticated using (public.tenant_is_live(tenant_id) or public.can_read_tenant(tenant_id));
create policy "catalog read" on public.products
  for select to anon, authenticated using (public.tenant_is_live(tenant_id) or public.can_read_tenant(tenant_id));
create policy "catalog read" on public.product_option_groups
  for select to anon, authenticated using (public.tenant_is_live(tenant_id) or public.can_read_tenant(tenant_id));

-- commandes : uniquement les membres du snack (les clients passent par le serveur avec leur jeton)
create policy "members read orders" on public.orders
  for select to authenticated using (public.can_read_tenant(tenant_id));
create policy "members read order items" on public.order_items
  for select to authenticated using (public.can_read_tenant(tenant_id));
create policy "members read order events" on public.order_events
  for select to authenticated using (public.can_read_tenant(tenant_id));
create policy "members read printers" on public.printers
  for select to authenticated using (public.can_read_tenant(tenant_id));
create policy "members read print jobs" on public.print_jobs
  for select to authenticated using (public.can_read_tenant(tenant_id));
-- order_counters : aucune policy => inaccessible hors service_role

-- ---------- droits d'accès aux tables ----------
grant usage on schema public to anon, authenticated, service_role;

grant select on public.tenants, public.categories, public.option_groups, public.options,
  public.products, public.product_option_groups to anon, authenticated;
grant select on public.platform_admins, public.tenant_members, public.orders, public.order_items,
  public.order_events, public.printers, public.print_jobs to authenticated;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on function public.is_platform_admin(), public.can_read_tenant(uuid), public.tenant_is_live(uuid)
  to anon, authenticated, service_role;

-- ---------- temps réel : l'écran de service reçoit les commandes en direct ----------
alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.order_items;

-- ---------- stockage des images (logos, photos produits) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tenant-assets', 'tenant-assets', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
