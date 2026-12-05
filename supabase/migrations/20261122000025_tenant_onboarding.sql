-- Avancement de la mise en place d'un nouveau snack (assistant de création, avec reprise possible).
-- Le snack lui-même est créé dès la première étape, en « brouillon » : rien n'est perdu si on quitte l'assistant.

create table if not exists public.tenant_onboarding (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  current_step text not null default 'identity'
    check (current_step in ('identity', 'contact', 'template', 'hours', 'manager', 'review', 'done')),
  completed_steps text[] not null default '{}',
  -- gérant principal invité (jamais de mot de passe ici)
  manager_email text check (manager_email is null or char_length(manager_email) <= 120),
  invited_at timestamptz,
  invitation_count int not null default 0 check (invitation_count >= 0),
  menu_template text check (menu_template is null or menu_template in ('snack', 'empty')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists tenant_onboarding_updated_at on public.tenant_onboarding;
create trigger tenant_onboarding_updated_at before update on public.tenant_onboarding
  for each row execute function public.set_updated_at();

alter table public.tenant_onboarding enable row level security;
grant all on public.tenant_onboarding to service_role;
