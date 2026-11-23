-- Demandes de démo reçues depuis le site marketing Winorder.
-- Table réservée au serveur : aucune policy, donc illisible et inscriptible uniquement via service_role.

create table public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 80),
  snack_name text not null check (char_length(snack_name) between 1 and 100),
  city text check (char_length(city) <= 80),
  phone text check (char_length(phone) <= 30),
  email text check (char_length(email) <= 120),
  current_method text check (current_method in ('phone', 'messages', 'platform', 'website', 'none', 'other')),
  message text check (char_length(message) <= 600),
  source text check (char_length(source) <= 60),
  status text not null default 'new' check (status in ('new', 'contacted', 'demo_done', 'won', 'lost')),
  operator_note text check (char_length(operator_note) <= 1000),
  ip_hash text,
  -- preuve du consentement RGPD au moment de l'envoi
  consent_at timestamptz not null,
  check (phone is not null or email is not null)
);

create index demo_requests_created_idx on public.demo_requests (created_at desc);
create index demo_requests_ip_idx on public.demo_requests (ip_hash, created_at desc);

alter table public.demo_requests enable row level security;
grant all on public.demo_requests to service_role;
