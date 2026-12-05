-- Domaines des snacks : chaque snack peut avoir
--   · une adresse générique (monsnack.<domaine de la plateforme>), sans rien à configurer ;
--   · un ou plusieurs domaines personnalisés (commande.monsnack.fr), vérifiés par DNS avant d'être servis.
--
-- Sécurité :
--   · RLS activée, aucune politique : seule la clé serveur lit et écrit cette table ;
--   · un domaine n'est SERVI que s'il est « vérifié » (preuve de contrôle du DNS par un enregistrement TXT secret) ;
--   · un domaine vérifié appartient à un seul snack. Les demandes « en attente » ne bloquent personne :
--     celui qui prouve le contrôle du DNS gagne (pas de squat possible).

create table public.tenant_domains (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  -- nom de domaine normalisé : minuscules, sans protocole ni chemin ni point final, IDN en punycode
  domain text not null check (
    char_length(domain) between 4 and 253
    and domain = lower(domain)
    and domain ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
  ),
  kind text not null check (kind in ('generic', 'custom')),
  -- pending = en attente de preuve DNS · verified = servi · error = la dernière vérification a échoué
  status text not null default 'pending' check (status in ('pending', 'verified', 'error')),
  -- secret à publier dans le DNS (enregistrement TXT) pour prouver que le domaine appartient au demandeur
  verification_token text not null default substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 32),
  is_primary boolean not null default false,
  -- hébergeur : manual = à ajouter à la main par l'opérateur · pending = ajouté, en attente de DNS · ok = actif · error
  hosting_state text not null default 'manual' check (hosting_state in ('manual', 'pending', 'ok', 'error')),
  hosting_error text check (hosting_error is null or char_length(hosting_error) <= 500),
  -- Apple Pay (enregistrement du domaine chez Stripe) : manual = à faire à la main · registered · error
  apple_pay_state text not null default 'manual' check (apple_pay_state in ('manual', 'registered', 'error')),
  apple_pay_error text check (apple_pay_error is null or char_length(apple_pay_error) <= 500),
  last_checked_at timestamptz,
  verified_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, domain)
);

-- Un domaine VÉRIFIÉ appartient à un seul snack (les demandes en attente ne bloquent personne).
create unique index tenant_domains_verified_unique on public.tenant_domains (domain) where status = 'verified';
-- Un seul domaine principal par snack.
create unique index tenant_domains_one_primary on public.tenant_domains (tenant_id) where is_primary;
create index tenant_domains_tenant_idx on public.tenant_domains (tenant_id);
create index tenant_domains_domain_idx on public.tenant_domains (domain);

create trigger tenant_domains_updated_at before update on public.tenant_domains
  for each row execute function public.set_updated_at();

alter table public.tenant_domains enable row level security;
grant all on public.tenant_domains to service_role;

-- ---------------------------------------------------------------------------------------------
-- Résolution d'un nom d'hôte → snack. Appelée par le proxy avec la clé publique : ne renvoie que ce qui est
-- déjà public (le lien entre une adresse et un snack), jamais un jeton, un état ou un domaine en attente.
-- ---------------------------------------------------------------------------------------------
create or replace function public.resolve_host(p_host text, p_root text default null)
returns table (slug text, kind text, status text, default_locale text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_host text := lower(trim(both '.' from coalesce(p_host, '')));
  v_root text := lower(trim(both '.' from coalesce(p_root, '')));
  v_label text;
begin
  if v_host = '' or char_length(v_host) > 253 then
    return;
  end if;

  -- 1. domaine enregistré ET vérifié (générique ou personnalisé)
  return query
    select t.slug, d.kind, t.status, t.default_locale
    from public.tenant_domains d
    join public.tenants t on t.id = d.tenant_id
    where d.domain = v_host and d.status = 'verified'
    limit 1;
  if found then
    return;
  end if;

  -- 2. adresse générique <slug>.<domaine de la plateforme> : le snack existe, rien d'autre à configurer
  if v_root <> '' and right(v_host, char_length(v_root) + 1) = '.' || v_root then
    v_label := left(v_host, char_length(v_host) - char_length(v_root) - 1);
    if v_label ~ '^[a-z0-9][a-z0-9-]{1,40}$' then
      return query
        select t.slug, 'generic'::text, t.status, t.default_locale
        from public.tenants t
        where t.slug = v_label
        limit 1;
    end if;
  end if;
end;
$$;

revoke all on function public.resolve_host(text, text) from public;
grant execute on function public.resolve_host(text, text) to anon, authenticated, service_role;

-- Adresse à privilégier pour un snack (balise canonique, plan du site) : son domaine principal vérifié, sinon n'importe quel
-- domaine personnalisé vérifié, sinon rien (la plateforme utilise alors l'adresse générique ou /fr/<slug>).
create or replace function public.primary_domain(p_slug text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select d.domain
  from public.tenant_domains d
  join public.tenants t on t.id = d.tenant_id
  where t.slug = p_slug and d.status = 'verified' and d.kind = 'custom'
  order by d.is_primary desc, d.verified_at asc nulls last
  limit 1;
$$;

revoke all on function public.primary_domain(text) from public;
grant execute on function public.primary_domain(text) to anon, authenticated, service_role;
