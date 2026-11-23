import Link from 'next/link';
import { Camera } from 'lucide-react';
import type { AdminCatalog } from '@/lib/data/admin-catalog';

/**
 * Avancement des photos de la carte : chaque produit, sauce, supplément et catégorie doit avoir sa vraie photo.
 * En attendant, le site affiche une illustration à la place (jamais de case vide).
 */
export function PhotoProgress({ slug, catalog }: { slug: string; catalog: AdminCatalog }) {
  const options = catalog.groups.flatMap((g) => g.options.map((o) => ({ ...o, group: g.name.fr })));
  const parts = [
    { key: 'products', label: 'Produits', total: catalog.products.length, missing: catalog.products.filter((p) => !p.imageUrl).length, href: `/admin/${slug}/catalog` },
    { key: 'options', label: 'Sauces, viandes, suppléments, boissons', total: options.length, missing: options.filter((o) => !o.imageUrl).length, href: `/admin/${slug}/catalog/groups` },
    { key: 'categories', label: 'Catégories', total: catalog.categories.length, missing: catalog.categories.filter((c) => !c.imageUrl).length, href: `/admin/${slug}/catalog/categories` },
  ];
  const total = parts.reduce((n, p) => n + p.total, 0);
  const missing = parts.reduce((n, p) => n + p.missing, 0);
  const done = total - missing;
  const pct = total === 0 ? 100 : Math.round((done / total) * 100);

  return (
    <section className="mb-6 rounded-card border border-line bg-surface p-5" aria-label="Avancement des photos">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[16px] font-bold">
          <Camera className="size-4 text-accent" aria-hidden />
          Photos de la carte : {done}/{total}
        </h2>
        <span className="text-sm font-semibold text-muted">{missing === 0 ? 'Tout est en photo' : `${missing} à envoyer`}</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${pct}%` }} />
      </div>
      {missing > 0 && (
        <>
          <ul className="mt-4 grid gap-2 sm:grid-cols-3">
            {parts.map((p) => (
              <li key={p.key}>
                <Link href={p.href} className="block rounded-[10px] border border-line bg-bg px-3.5 py-2.5 transition hover:border-accent">
                  <span className="block text-sm font-bold">{p.label}</span>
                  <span className={p.missing === 0 ? 'text-sm font-semibold text-ok' : 'text-sm font-semibold text-warn'}>
                    {p.missing === 0 ? 'Complet' : `${p.missing} sans photo sur ${p.total}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted">
            Sans photo, une illustration est affichée sur le site. Pour une sauce, une viande ou une catégorie : clique sur sa vignette pour envoyer la photo.
          </p>
        </>
      )}
    </section>
  );
}
