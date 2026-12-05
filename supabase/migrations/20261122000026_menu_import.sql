-- Import de la carte d'un snack par fichier tableur (CSV) : tout ou rien.
-- Le serveur valide le fichier ligne par ligne AVANT d'appeler cette fonction ; elle écrit tout dans UNE transaction :
-- si une seule insertion échoue, rien n'est enregistré.

-- Origine de la viande (obligation d'affichage en restauration) : texte bilingue {"fr": "...", "en": "..."}.
-- Créée ici pour que l'import l'accepte ; l'affichage sur le site et la saisie dans l'admin viennent avec la conformité.
alter table public.products add column if not exists origin jsonb not null default '{}'::jsonb
  check (jsonb_typeof(origin) = 'object');

-- Journal des imports (qui, quand, quelle taille)
create table if not exists public.menu_imports (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  actor_email text,
  mode text not null check (mode in ('append', 'replace')),
  file_name text check (file_name is null or char_length(file_name) <= 120),
  file_bytes int check (file_bytes is null or file_bytes >= 0),
  categories int not null default 0,
  products int not null default 0,
  groups int not null default 0,
  options int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists menu_imports_tenant_idx on public.menu_imports (tenant_id, created_at desc);
alter table public.menu_imports enable row level security;
grant all on public.menu_imports to service_role;

create or replace function public.import_menu_catalog(p_tenant uuid, p_payload jsonb, p_replace boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cat jsonb;
  grp jsonb;
  opt jsonb;
  prod jsonb;
  lnk jsonb;
  cat_ids jsonb := '{}'::jsonb;
  grp_ids jsonb := '{}'::jsonb;
  new_id uuid;
  found_id uuid;
  next_order int;
  link_order int;
  opt_order int;
  product_id uuid;
  n_cat int := 0;
  n_grp int := 0;
  n_opt int := 0;
  n_prod int := 0;
  reused_groups int := 0;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'payload_invalid';
  end if;
  if jsonb_array_length(coalesce(p_payload -> 'products', '[]'::jsonb)) > 400 then raise exception 'too_many_products'; end if;
  if jsonb_array_length(coalesce(p_payload -> 'categories', '[]'::jsonb)) > 40 then raise exception 'too_many_categories'; end if;
  if jsonb_array_length(coalesce(p_payload -> 'groups', '[]'::jsonb)) > 60 then raise exception 'too_many_groups'; end if;

  -- verrou : deux imports simultanés sur le même snack passent l'un après l'autre
  perform 1 from public.tenants where id = p_tenant for update;
  if not found then raise exception 'tenant_not_found'; end if;

  if p_replace then
    -- on ne remplace jamais une carte qui a déjà servi à prendre des commandes
    if exists (select 1 from public.orders where tenant_id = p_tenant) then raise exception 'replace_refused_orders'; end if;
    delete from public.categories where tenant_id = p_tenant;
    delete from public.option_groups where tenant_id = p_tenant;
  end if;

  -- catégories : une catégorie du même nom (français) est réutilisée
  for cat in select * from jsonb_array_elements(coalesce(p_payload -> 'categories', '[]'::jsonb)) loop
    found_id := null;
    select id into found_id from public.categories
      where tenant_id = p_tenant and lower(name ->> 'fr') = lower(cat -> 'name' ->> 'fr') limit 1;
    if found_id is null then
      select coalesce(max(sort_order), -1) + 1 into next_order from public.categories where tenant_id = p_tenant;
      insert into public.categories (tenant_id, name, sort_order, upsell_mode, is_active)
      values (p_tenant, cat -> 'name', next_order, coalesce(cat ->> 'upsell_mode', 'none'), true)
      returning id into new_id;
      n_cat := n_cat + 1;
    else
      new_id := found_id;
    end if;
    cat_ids := cat_ids || jsonb_build_object(cat ->> 'key', new_id);
  end loop;

  -- groupes d'options : un groupe du même nom est réutilisé tel quel (ses options existantes ne sont pas modifiées)
  for grp in select * from jsonb_array_elements(coalesce(p_payload -> 'groups', '[]'::jsonb)) loop
    found_id := null;
    select id into found_id from public.option_groups
      where tenant_id = p_tenant and lower(name ->> 'fr') = lower(grp -> 'name' ->> 'fr') limit 1;
    if found_id is null then
      select coalesce(max(sort_order), -1) + 1 into next_order from public.option_groups where tenant_id = p_tenant;
      insert into public.option_groups (tenant_id, name, min_select, max_select, free_count, allow_repeat, sort_order)
      values (
        p_tenant,
        grp -> 'name',
        coalesce((grp ->> 'min')::int, 0),
        coalesce((grp ->> 'max')::int, 1),
        coalesce((grp ->> 'free')::int, 0),
        coalesce((grp ->> 'repeat')::boolean, false),
        next_order
      )
      returning id into new_id;
      n_grp := n_grp + 1;
      opt_order := 0;
      for opt in select * from jsonb_array_elements(coalesce(grp -> 'options', '[]'::jsonb)) loop
        insert into public.options (tenant_id, group_id, name, price_cents, is_default, is_available, sort_order)
        values (
          p_tenant,
          new_id,
          opt -> 'name',
          coalesce((opt ->> 'price_cents')::int, 0),
          coalesce((opt ->> 'is_default')::boolean, false),
          coalesce((opt ->> 'is_available')::boolean, true),
          opt_order
        );
        opt_order := opt_order + 1;
        n_opt := n_opt + 1;
      end loop;
    else
      new_id := found_id;
      reused_groups := reused_groups + 1;
    end if;
    grp_ids := grp_ids || jsonb_build_object(grp ->> 'key', new_id);
  end loop;

  -- produits et liens avec leurs groupes de choix
  for prod in select * from jsonb_array_elements(coalesce(p_payload -> 'products', '[]'::jsonb)) loop
    select coalesce(max(sort_order), -1) + 1 into next_order from public.products
      where tenant_id = p_tenant and category_id = (cat_ids ->> (prod ->> 'category_key'))::uuid;
    insert into public.products (
      tenant_id, category_id, name, description, ingredients, price_cents, menu_extra_cents,
      allergens, origin, is_available, is_featured, sort_order
    )
    values (
      p_tenant,
      (cat_ids ->> (prod ->> 'category_key'))::uuid,
      prod -> 'name',
      coalesce(prod -> 'description', '{}'::jsonb),
      coalesce(prod -> 'ingredients', '[]'::jsonb),
      (prod ->> 'price_cents')::int,
      (prod ->> 'menu_extra_cents')::int,
      coalesce(array(select jsonb_array_elements_text(coalesce(prod -> 'allergens', '[]'::jsonb))), '{}'::text[]),
      coalesce(prod -> 'origin', '{}'::jsonb),
      coalesce((prod ->> 'is_available')::boolean, true),
      coalesce((prod ->> 'is_featured')::boolean, false),
      next_order
    )
    returning id into product_id;
    n_prod := n_prod + 1;

    link_order := 0;
    for lnk in select * from jsonb_array_elements(coalesce(prod -> 'links', '[]'::jsonb)) loop
      insert into public.product_option_groups (
        product_id, group_id, tenant_id, sort_order, menu_only, min_select, max_select, free_count, allow_repeat
      )
      values (
        product_id,
        (grp_ids ->> (lnk ->> 'group_key'))::uuid,
        p_tenant,
        link_order,
        coalesce((lnk ->> 'menu_only')::boolean, false),
        (lnk ->> 'min')::int,
        (lnk ->> 'max')::int,
        (lnk ->> 'free')::int,
        (lnk ->> 'repeat')::boolean
      );
      link_order := link_order + 1;
    end loop;
  end loop;

  return jsonb_build_object('categories', n_cat, 'groups', n_grp, 'options', n_opt, 'products', n_prod, 'reusedGroups', reused_groups);
end;
$$;

revoke all on function public.import_menu_catalog(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.import_menu_catalog(uuid, jsonb, boolean) to service_role;
