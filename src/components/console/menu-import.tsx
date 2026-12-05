'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { CircleAlert, Download, FileUp, TriangleAlert } from 'lucide-react';
import { previewMenuImport, runMenuImport, type ImportActionResult } from '@/app/actions/console-onboarding';
import { MAX_CSV_BYTES } from '@/lib/import/csv';
import type { ImportIssue, ImportSummary } from '@/lib/import/menu';
import { cn, formatPrice } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/admin/ui';
import { useToast } from '@/components/admin/toast';

type Mode = 'append' | 'replace';

export function MenuImport({ slug, status, productCount }: { slug: string; status: string; productCount: number }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [mode, setMode] = useState<Mode>('append');
  const [result, setResult] = useState<ImportActionResult | null>(null);
  const [done, setDone] = useState<{ categories: number; products: number; groups: number; options: number } | null>(null);
  const [readError, setReadError] = useState<string | null>(null);

  const pick = async (f: File | undefined) => {
    setResult(null);
    setDone(null);
    setReadError(null);
    if (!f) return;
    if (f.size > MAX_CSV_BYTES) return setReadError(`Fichier trop lourd (${MAX_CSV_BYTES / 1024 / 1024} Mo maximum).`);
    setFile({ name: f.name, text: await f.text() });
  };

  const check = () =>
    start(async () => {
      setDone(null);
      setResult(await previewMenuImport(slug, file!.text, mode));
    });

  const run = () => {
    if (mode === 'replace' && !window.confirm(`Remplacer TOUTE la carte actuelle (${productCount} produit(s)) par celle du fichier ? Cette action est définitive.`)) return;
    start(async () => {
      const res = await runMenuImport(slug, file!.text, mode, file!.name);
      if (!res.ok) return setResult(res);
      setDone(res.created ?? null);
      setResult(null);
      toast('Carte importée');
    });
  };

  const okPreview = result && result.ok && result.dryRun ? result : null;
  const failed = result && !result.ok ? result : null;

  return (
    <div className="space-y-6">
      <Card title="1. Le fichier" description="Exporte ta feuille en CSV (Excel : « Enregistrer sous… » → CSV UTF-8). Le séparateur « ; » ou « , » est détecté tout seul.">
        <div className="flex flex-wrap items-center gap-3">
          <a href={`/console/snacks/${slug}/import/modele`} download className="inline-flex h-11 items-center gap-2 rounded-btn border border-line bg-surface px-5 text-[15px] font-semibold transition hover:bg-ink/[0.04]">
            <Download className="size-4" aria-hidden />
            Télécharger le modèle
          </a>
          <input ref={input} type="file" accept=".csv,.txt,text/csv,text/plain" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          <Button variant="secondary" onClick={() => input.current?.click()}>
            <FileUp className="size-4" aria-hidden />
            {file ? 'Choisir un autre fichier' : 'Choisir mon fichier'}
          </Button>
          {file && <span className="text-sm font-semibold">{file.name}</span>}
        </div>
        {readError && <p role="alert" className="mt-3 text-sm font-bold text-danger">{readError}</p>}
      </Card>

      <Card title="2. Que faire de la carte actuelle ?" description={productCount > 0 ? `Ce snack a déjà ${productCount} produit(s).` : 'La carte est vide.'}>
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Mode d’import">
          {([
            ['append', 'Ajouter à la carte', 'Les produits du fichier s’ajoutent. Une catégorie ou un groupe du même nom est réutilisé.'],
            ['replace', 'Remplacer la carte', status === 'live' ? 'Indisponible : le snack est en ligne.' : 'Efface la carte actuelle puis importe le fichier. Refusé si le snack a déjà pris des commandes.'],
          ] as const).map(([key, title, text]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={mode === key}
              disabled={key === 'replace' && status === 'live'}
              onClick={() => (setMode(key), setResult(null))}
              className={cn('rounded-card border-2 p-4 text-left transition disabled:opacity-50', mode === key ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-ink/30')}
            >
              <span className="block font-extrabold">{title}</span>
              <span className="mt-1 block text-sm leading-snug text-muted">{text}</span>
            </button>
          ))}
        </div>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Button size="lg" onClick={check} loading={pending && !okPreview} disabled={!file}>Vérifier le fichier</Button>
        {okPreview && (
          <Button size="lg" variant="dark" onClick={run} loading={pending}>
            Importer la carte
          </Button>
        )}
      </div>

      {failed && (
        <Card title="Le fichier contient des erreurs : rien n’a été importé" description="Corrige-les dans ton tableur puis reprends le fichier.">
          <p role="alert" className="mb-4 text-sm font-bold text-danger">{failed.error}</p>
          <IssueTable issues={'issues' in failed && Array.isArray(failed.issues) ? (failed.issues as ImportIssue[]) : []} />
        </Card>
      )}

      {okPreview && (
        <Card title="Aperçu : tout est valide" description="Rien n’est encore enregistré. Si ça te convient, clique sur « Importer la carte ».">
          <SummaryView summary={okPreview.summary} />
          {okPreview.issues.length > 0 && <div className="mt-5"><IssueTable issues={okPreview.issues} /></div>}
        </Card>
      )}

      {done && (
        <Card title="Carte importée">
          <p className="text-[15px]">
            {done.products} produit(s), {done.categories} nouvelle(s) catégorie(s), {done.groups} nouveau(x) groupe(s), {done.options} option(s) ajoutés.
          </p>
          <div className="mt-4 flex flex-wrap gap-3 text-sm font-bold">
            <Link href={`/admin/${slug}/catalog`} className="text-accent hover:underline">Voir la carte</Link>
            <Link href={`/console/snacks/${slug}`} className="text-accent hover:underline">Retour à la fiche du snack</Link>
          </div>
        </Card>
      )}
    </div>
  );
}

function SummaryView({ summary }: { summary: ImportSummary }) {
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([['Produits', summary.products], ['Catégories', summary.categories], ['Groupes de choix', summary.groups], ['Options', summary.options]] as const).map(([label, n]) => (
          <div key={label} className="rounded-card border border-line bg-bg px-4 py-3">
            <dt className="text-xs font-bold uppercase tracking-wide text-muted">{label}</dt>
            <dd className="text-2xl font-extrabold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <ul className="flex flex-wrap gap-2 text-sm">
        {summary.byCategory.map((c) => (
          <li key={c.name} className="rounded-full border border-line bg-surface px-3 py-1 font-semibold">{c.name} · {c.products}</li>
        ))}
      </ul>
      <table className="w-full text-left text-[14.5px]">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-muted"><th className="py-2">Catégorie</th><th>Produit</th><th className="text-right">Prix</th><th className="text-right">Choix</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {summary.sample.map((p, i) => (
            <tr key={i}><td className="py-2 text-muted">{p.category}</td><td className="font-semibold">{p.name}</td><td className="text-right tabular-nums">{formatPrice(p.priceCents, 'fr')}</td><td className="text-right tabular-nums">{p.choices}</td></tr>
          ))}
        </tbody>
      </table>
      {summary.products > summary.sample.length && <p className="text-sm text-muted">… et {summary.products - summary.sample.length} autre(s) produit(s).</p>}
    </div>
  );
}

function IssueTable({ issues }: { issues: ImportIssue[] }) {
  if (issues.length === 0) return null;
  const shown = issues.slice(0, 100);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-left text-[14.5px]">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-muted"><th className="w-16 py-2">Ligne</th><th className="w-40">Colonne</th><th>Message</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {shown.map((i, n) => (
            <tr key={n} className="align-top">
              <td className="py-2 tabular-nums">{i.line ?? '—'}</td>
              <td className="text-muted">{i.column ?? '—'}</td>
              <td className="flex items-start gap-2">
                {i.level === 'error' ? <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-label="Erreur" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-label="Avertissement" />}
                <span>{i.message}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {issues.length > shown.length && <p className="mt-2 text-sm text-muted">… et {issues.length - shown.length} autre(s) message(s).</p>}
    </div>
  );
}
