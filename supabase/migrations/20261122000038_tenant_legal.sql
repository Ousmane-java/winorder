-- Fiche légale d'un snack : l'identité du VENDEUR, qui alimente ses mentions légales, ses CGV et sa politique de confidentialité.
-- Tout ce qui est stocké ici est destiné à être PUBLIÉ sur le site du snack (mentions légales obligatoires) :
-- la lecture publique est donc autorisée pour un snack en ligne, comme pour la carte. L'écriture passe uniquement par le serveur (service_role).
create table public.tenant_legal (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  company_name text not null default '' check (char_length(company_name) <= 160),
  legal_form text not null default '' check (char_length(legal_form) <= 80),
  siret text not null default '' check (siret = '' or siret ~ '^[0-9]{14}$'),
  vat_number text not null default '' check (char_length(vat_number) <= 20),
  head_office_address text not null default '' check (char_length(head_office_address) <= 300),
  phone text not null default '' check (char_length(phone) <= 30),
  contact_email text not null default '' check (char_length(contact_email) <= 200),
  publication_director text not null default '' check (char_length(publication_director) <= 120),
  mediator_name text not null default '' check (char_length(mediator_name) <= 160),
  mediator_address text not null default '' check (char_length(mediator_address) <= 300),
  mediator_website text not null default '' check (char_length(mediator_website) <= 300),
  host_name text not null default 'Winorder' check (char_length(host_name) <= 160),
  host_details text not null default '' check (char_length(host_details) <= 400),
  -- contact pour exercer les droits sur les données personnelles (par défaut : l'e-mail de contact)
  privacy_email text not null default '' check (char_length(privacy_email) <= 200),
  -- texte de CGV propre au snack ({ "fr": "...", "en": "..." }) ; vide = modèle fourni
  cgv_custom jsonb not null default '{}'::jsonb,
  -- le gérant a relu et validé lui-même les textes (retire l'avertissement « modèle à faire valider »)
  review_confirmed_at timestamptz,
  -- le gérant certifie avoir vérifié les allergènes de TOUS ses produits
  allergens_confirmed_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

alter table public.tenant_legal enable row level security;

create policy "legal read" on public.tenant_legal
  for select to anon, authenticated using (public.tenant_is_live(tenant_id) or public.can_read_tenant(tenant_id));

grant select on public.tenant_legal to anon, authenticated;
grant all on public.tenant_legal to service_role;
