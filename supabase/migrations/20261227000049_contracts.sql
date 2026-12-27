-- Contrats entre Winorder et les snacks. Réservé au serveur (service_role) : aucune policy, donc invisible depuis un navigateur.

-- ---------- les informations de Winorder, reprises dans chaque contrat (une seule ligne) ----------
create table public.platform_company (
  id boolean primary key default true check (id),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.platform_company enable row level security;
grant all on public.platform_company to service_role;

-- ---------- les contrats ----------
create sequence public.contract_number_seq;
grant usage on sequence public.contract_number_seq to service_role;

create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default (
    'WO-' || to_char(now() at time zone 'Europe/Paris', 'YYYY') || '-' || lpad(nextval('public.contract_number_seq')::text, 4, '0')
  ),
  -- un contrat se conserve même si le snack est supprimé
  tenant_id uuid references public.tenants (id) on delete set null,
  client_name text not null check (char_length(client_name) between 1 and 160),
  status text not null default 'draft' check (status in ('draft', 'sent', 'signed', 'terminated', 'cancelled')),
  data jsonb not null,
  -- le texte complet, figé : un futur changement de modèle ne réécrit pas un contrat existant
  document jsonb not null,
  sent_at timestamptz,
  signed_on date,
  ended_on date,
  end_reason text check (char_length(end_reason) <= 500),
  signed_file text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text
);
create index contracts_tenant_idx on public.contracts (tenant_id, created_at desc);
alter table public.contracts enable row level security;
grant all on public.contracts to service_role;

-- Une fois sorti du brouillon, le contenu d'un contrat ne change plus, et il n'y revient jamais.
create function public.freeze_contract()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status <> 'draft' and (
    new.status = 'draft' or new.data is distinct from old.data or new.document is distinct from old.document or new.number is distinct from old.number
  ) then
    raise exception 'contrat figé : son contenu ne peut plus changer';
  end if;
  return new;
end;
$$;
create trigger contracts_freeze before update on public.contracts for each row execute function public.freeze_contract();

-- ---------- exemplaires signés renvoyés par le snack : espace privé (PDF, ou photo / scan) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contracts', 'contracts', false, 8388608, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
