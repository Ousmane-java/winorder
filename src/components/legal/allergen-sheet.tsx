import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { Locale } from '@/i18n/config';
import { getDict } from '@/i18n/dictionaries';
import type { AllergenSheet } from '@/lib/legal/allergens';
import { ALLERGEN_KEYS } from '@/lib/legal/platform';
import { LEGAL_LABELS } from '@/lib/legal/texts';
import { LegalNav } from './legal-nav';

const T = {
  fr: {
    intro: 'Les 14 allergènes à déclaration obligatoire sont indiqués pour chaque produit de la carte. Un point ● signifie que le produit en contient. En cas d’allergie sévère ou de doute, demandez conseil au restaurant avant de commander.',
    product: 'Produit',
    contains: 'Contient',
    none: 'Aucun allergène déclaré',
    unknown: 'Non renseigné : demandez au restaurant',
    incomplete: 'Certains produits n’ont pas encore d’information sur les allergènes : demandez au restaurant avant de les commander.',
    options: 'Les sauces, suppléments et autres options peuvent eux aussi contenir des allergènes ou des traces : demandez au restaurant avant de commander.',
    cross: 'Les plats sont préparés dans une même cuisine : des traces d’allergènes ne peuvent pas être exclues.',
    confirmed: 'Informations vérifiées par le restaurant le',
    notConfirmed: 'Le restaurant n’a pas encore confirmé la vérification de ces informations : en cas de doute, demandez-lui directement.',
    originTitle: 'Origine des viandes',
    originIntro: 'Origine des viandes servies, quand elle est renseignée par le restaurant.',
    unavailable: '(indisponible)',
  },
  en: {
    intro: 'The 14 regulated allergens are listed for every product on the menu. A ● means the product contains it. If you have a severe allergy or any doubt, ask the restaurant before ordering.',
    product: 'Product',
    contains: 'Contains',
    none: 'No allergen declared',
    unknown: 'Not provided: ask the restaurant',
    incomplete: 'Some products have no allergen information yet: ask the restaurant before ordering them.',
    options: 'Sauces, extras and other options may also contain allergens or traces: ask the restaurant before ordering.',
    cross: 'All dishes are prepared in the same kitchen: traces of allergens cannot be ruled out.',
    confirmed: 'Information checked by the restaurant on',
    notConfirmed: 'The restaurant has not yet confirmed that this information has been checked: if in doubt, ask them directly.',
    originTitle: 'Meat origin',
    originIntro: 'Origin of the meats served, where provided by the restaurant.',
    unavailable: '(unavailable)',
  },
} as const;

/** Page « Allergènes et origine des viandes » : tableau lisible au clavier et au lecteur d'écran, liste simple sur téléphone. */
export function AllergenSheetView({
  sheet,
  locale,
  slug,
  homeHref,
  confirmedAt,
}: {
  sheet: AllergenSheet;
  locale: Locale;
  slug: string;
  homeHref: string;
  confirmedAt: string | null;
}) {
  const t = T[locale];
  const labels = LEGAL_LABELS[locale];
  const dict = getDict(locale);
  const name = (k: string) => dict.allergens[k] ?? k;
  const date = confirmedAt ? new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { dateStyle: 'long' }).format(new Date(confirmedAt)) : null;

  return (
    <article className="mx-auto max-w-5xl px-4 py-10 md:px-6 md:py-16">
      <Link href={homeHref} className="mb-6 inline-flex items-center gap-2 text-sm font-bold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        {labels.backHome}
      </Link>
      <h1 className="heading text-4xl md:text-5xl">{labels.allergens}</h1>
      <p className="mt-4 max-w-3xl text-[15px] leading-relaxed">{t.intro}</p>
      <p role="note" className="mt-4 max-w-3xl rounded-card border border-line bg-surface px-4 py-3 text-sm text-muted">
        {sheet.undeclared > 0 ? t.incomplete : date ? `${t.confirmed} ${date}.` : t.notConfirmed}
      </p>

      {sheet.categories.map((c) => (
        <section key={c.id} className="mt-10" aria-labelledby={`cat-${c.id}`}>
          <h2 id={`cat-${c.id}`} className="heading text-2xl">
            {c.name}
          </h2>

          {/* téléphone : une fiche par produit */}
          <ul className="mt-3 space-y-2 md:hidden">
            {c.products.map((p) => (
              <li key={p.id} className="rounded-card border border-line bg-surface p-4">
                <p className="font-bold">
                  {p.name} {!p.available && <span className="text-xs font-semibold text-muted">{t.unavailable}</span>}
                </p>
                <p className="mt-1 text-sm text-muted">{p.allergens.length ? `${t.contains} : ${p.allergens.map(name).join(', ')}` : p.declared ? t.none : t.unknown}</p>
              </li>
            ))}
          </ul>

          {/* ordinateur : tableau produits × 14 allergènes */}
          <div className="mt-3 hidden overflow-x-auto rounded-card border border-line bg-surface md:block">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">
                {labels.allergens} — {c.name}
              </caption>
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className="sticky left-0 bg-surface px-4 py-3 text-left font-bold">
                    {t.product}
                  </th>
                  {ALLERGEN_KEYS.map((k) => (
                    <th key={k} scope="col" className="h-28 w-9 px-0 align-bottom font-semibold text-muted">
                      <span className="mx-auto block whitespace-nowrap pb-2 [writing-mode:vertical-rl] rotate-180">{name(k)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {c.products.map((p) => (
                  <tr key={p.id} className="border-b border-line/70 last:border-0">
                    <th scope="row" className="sticky left-0 bg-surface px-4 py-2.5 text-left font-semibold">
                      {p.name} {!p.available && <span className="text-xs font-normal text-muted">{t.unavailable}</span>}
                    </th>
                    {!p.declared ? (
                      <td colSpan={ALLERGEN_KEYS.length} className="px-3 py-2.5 text-center text-xs font-semibold text-warn">
                        {t.unknown}
                      </td>
                    ) : (
                      ALLERGEN_KEYS.map((k) => {
                        const has = p.allergens.includes(k);
                        return (
                          <td key={k} className="px-0 py-2.5 text-center">
                            {has ? (
                              <>
                                <span aria-hidden className="text-accent">●</span>
                                <span className="sr-only">{`${t.contains} : ${name(k)}`}</span>
                              </>
                            ) : (
                              <span className="sr-only">—</span>
                            )}
                          </td>
                        );
                      })
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted">{t.options}</p>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">{t.cross}</p>

      {sheet.origins.length > 0 && (
        <section className="mt-10" aria-labelledby="origins">
          <h2 id="origins" className="heading text-2xl">
            {t.originTitle}
          </h2>
          <p className="mt-2 text-[15px] text-muted">{t.originIntro}</p>
          <ul className="mt-3 divide-y divide-line rounded-card border border-line bg-surface">
            {sheet.origins.map((o, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-[15px]">
                <span className="font-semibold">
                  {o.name}
                  {o.group && <span className="ml-2 text-xs font-normal text-muted">{o.group}</span>}
                </span>
                <span>{o.origin}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <LegalNav slug={slug} locale={locale} current="allergenes" />
    </article>
  );
}
