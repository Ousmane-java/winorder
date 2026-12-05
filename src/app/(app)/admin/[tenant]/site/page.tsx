import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireAccess } from '@/lib/auth';
import { toPublicTenant } from '@/lib/data/tenant';
import type { ContentInput } from '@/app/actions/admin/site';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { SiteEditor } from '@/components/admin/site-editor';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Site & apparence' };

export default function SitePage(props: PageProps<'/admin/[tenant]/site'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Site params={props.params} />
    </Suspense>
  );
}

async function Site({ params }: Pick<PageProps<'/admin/[tenant]/site'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireAccess(slug, 'manager');
  const t = toPublicTenant(access.tenant);
  const content: ContentInput = {
    hero: {
      eyebrow: { fr: t.content.hero.eyebrow.fr, en: t.content.hero.eyebrow.en },
      title: { fr: t.content.hero.title.fr, en: t.content.hero.title.en },
      subtitle: { fr: t.content.hero.subtitle.fr, en: t.content.hero.subtitle.en },
    },
    engagementsTitle: { fr: t.content.engagementsTitle.fr, en: t.content.engagementsTitle.en },
    engagements: t.content.engagements.map((e) => ({
      icon: e.icon,
      title: { fr: e.title.fr, en: e.title.en },
      text: { fr: e.text.fr, en: e.text.en },
    })),
  };
  return (
    <>
      <PageHeader
        title={access.role === 'operator' ? 'Site & apparence' : 'Mon site'}
        description="Couleurs, polices, logo, images et textes : le site de ton snack est à ton image, et chaque changement est visible tout de suite."
      />
      <SiteEditor slug={slug} name={t.name} status={t.status} theme={t.theme} template={t.template} content={content} isOperator={access.role === 'operator'} />
    </>
  );
}
