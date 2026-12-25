import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { CreationWizard, type WizardInit } from '@/components/console/creation-wizard';
import { getOnboarding } from '@/lib/onboarding/service';
import { parseHours } from '@/lib/data/tenant';
import { DEFAULT_HOURS, isWizardStep } from '@/lib/onboarding/wizard';
import { resolveTemplate } from '@/lib/design/templates';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Nouveau snack' };

export default function NewSnackPage(props: PageProps<'/console/snacks/new'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Wizard searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Wizard({ searchParams }: Pick<PageProps<'/console/snacks/new'>, 'searchParams'>) {
  await connection();
  const sp = await searchParams;
  const slug = typeof sp.slug === 'string' && /^[a-z0-9-]{2,60}$/.test(sp.slug) ? sp.slug : null;
  let init: WizardInit = { slug: null, name: '', step: 'identity', completed: [], contact: { phone: '', address: '', instagram: '', mapsUrl: '', defaultLocale: 'fr', timezone: 'Europe/Paris' }, menuTemplate: 'snack', themeTemplate: 'maison', hours: DEFAULT_HOURS, accept: { takeaway: true, dineIn: true, counter: true, online: false, prepMinutes: 12 }, managerEmail: '', hasProducts: false };

  if (slug) {
    const admin = createSupabaseAdminClient();
    const { data: t } = await admin.from('tenants').select('*').eq('slug', slug).maybeSingle();
    if (!t) redirect('/console/snacks/new');
    // la création n'est reprise que pour un snack encore en préparation ; sinon, sa fiche
    if (t.status !== 'draft' && t.status !== 'configuring') redirect(`/console/snacks/${slug}`);
    const ob = await getOnboarding(admin, t.id);
    const { count } = await admin.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', t.id);
    const parsedHours = parseHours(t.opening_hours);
    const step = ob?.currentStep && isWizardStep(ob.currentStep) ? ob.currentStep : ob?.currentStep === 'done' ? 'review' : 'contact';
    init = {
      slug,
      name: t.name,
      step,
      completed: ob?.completed ?? ['identity'],
      contact: { phone: t.phone ?? '', address: t.address ?? '', instagram: t.instagram ?? '', mapsUrl: t.maps_url ?? '', defaultLocale: t.default_locale === 'en' ? 'en' : 'fr', timezone: t.timezone },
      menuTemplate: ob?.menuTemplate ?? 'snack',
      themeTemplate: resolveTemplate(t.theme_template),
      hours: { ...DEFAULT_HOURS, ...Object.fromEntries(Object.entries(parsedHours).filter(([, v]) => v && v.length > 0)) },
      accept: { takeaway: t.accept_takeaway, dineIn: t.accept_dine_in, counter: t.pay_counter_enabled, online: t.pay_online_enabled, prepMinutes: t.prep_minutes },
      managerEmail: ob?.managerEmail ?? '',
      hasProducts: (count ?? 0) > 0,
    };
  }

  return (
    <>
      <PageHeader title="Nouveau snack" description="Crée le snack étape par étape. Tout est enregistré au fur et à mesure : tu peux quitter et reprendre quand tu veux." />
      <CreationWizard key={init.slug ?? 'new'} init={init} />
    </>
  );
}
