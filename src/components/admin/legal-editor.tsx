'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Check, ExternalLink } from 'lucide-react';
import { saveLegal, type LegalInput } from '@/app/actions/admin/legal';
import type { PublicLegal } from '@/lib/legal/types';
import { Button } from '@/components/ui/button';
import { Badge, Field, Input, Switch, Textarea } from '@/components/ui/field';
import { Card } from './ui';
import { useToast } from './toast';

type CheckView = { id: string; label: string; level: 'blocking' | 'warning'; ok: boolean; hint: string; href: string };

function toInput(l: PublicLegal): LegalInput {
  return {
    companyName: l.companyName,
    legalForm: l.legalForm,
    siret: l.siret,
    vatNumber: l.vatNumber,
    headOfficeAddress: l.headOfficeAddress,
    phone: l.phone,
    contactEmail: l.contactEmail,
    publicationDirector: l.publicationDirector,
    mediatorName: l.mediatorName,
    mediatorAddress: l.mediatorAddress,
    mediatorWebsite: l.mediatorWebsite,
    hostName: l.hostName,
    hostDetails: l.hostDetails,
    privacyEmail: l.privacyEmail,
    cgvCustom: { fr: l.cgvCustom.fr, en: l.cgvCustom.en ?? '' },
    reviewConfirmed: l.reviewConfirmedAt !== null,
    allergensConfirmed: l.allergensConfirmedAt !== null,
  };
}

/** Fiche légale du snack : identité du vendeur, médiateur, hébergement, CGV, confirmations. */
export function LegalEditor({ slug, legal, checks, retentionDays, undeclared }: { slug: string; legal: PublicLegal; checks: CheckView[]; retentionDays: number; undeclared: number }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const initial = useMemo(() => toInput(legal), [legal]);
  const [v, setV] = useState<LegalInput>(initial);
  const [customCgv, setCustomCgv] = useState(initial.cgvCustom.fr.trim() !== '');
  // après un enregistrement, le serveur renvoie les valeurs nettoyées (SIRET sans espaces…) : le formulaire les reprend,
  // sinon il resterait « non enregistré » alors que tout est en base
  const [loaded, setLoaded] = useState(initial);
  if (loaded !== initial) {
    setLoaded(initial);
    setV(initial);
    setCustomCgv(initial.cgvCustom.fr.trim() !== '');
  }
  const dirty = useMemo(() => JSON.stringify({ ...v, cgvCustom: customCgv ? v.cgvCustom : { fr: '', en: '' } }) !== JSON.stringify(initial), [v, initial, customCgv]);
  const set = <K extends keyof LegalInput>(key: K, value: LegalInput[K]) => setV((p) => ({ ...p, [key]: value }));

  const save = () =>
    start(async () => {
      const payload: LegalInput = { ...v, cgvCustom: customCgv ? { fr: v.cgvCustom.fr, en: v.cgvCustom.en || undefined } : { fr: '' } };
      const res = await saveLegal(slug, payload);
      if (!res.ok) return toast(res.error, 'error');
      toast('Infos légales enregistrées — visibles tout de suite sur ton site');
      router.refresh();
    });

  const pages = [
    ['mentions-legales', 'Mentions légales'],
    ['cgv', 'CGV'],
    ['confidentialite', 'Confidentialité'],
    ['allergenes', 'Allergènes'],
  ] as const;

  const row = (id: keyof LegalInput, label: string, props: { hint?: string; placeholder?: string; max?: number; inputMode?: 'tel' | 'email' | 'url' | 'numeric'; className?: string } = {}) => (
    <Field label={label} hint={props.hint} htmlFor={`l-${id}`}>
      <Input
        id={`l-${id}`}
        value={v[id] as string}
        onChange={(e) => set(id, e.target.value as never)}
        maxLength={props.max ?? 160}
        placeholder={props.placeholder}
        inputMode={props.inputMode}
        autoComplete="off"
        className={props.className}
      />
    </Field>
  );

  return (
    <div className="space-y-6 pb-24">
      <Card title="Où en est ta conformité ?" description="Ce que la loi attend d’un commerçant qui vend à des particuliers. Le gérant reste responsable de l’exactitude de ces informations.">
        <ul className="space-y-3">
          {checks.map((c) => (
            <li key={c.id} className="flex items-start gap-3">
              <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${c.ok ? 'bg-ok-soft text-ok' : c.level === 'blocking' ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn'}`}>
                {c.ok ? <Check className="size-4" strokeWidth={3} aria-hidden /> : <AlertTriangle className="size-3.5" aria-hidden />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  {c.label} {!c.ok && <Badge tone={c.level === 'blocking' ? 'danger' : 'warn'}>{c.level === 'blocking' ? 'Obligatoire' : 'À vérifier'}</Badge>}
                </p>
                <p className="text-sm text-muted">{c.hint}</p>
              </div>
              {!c.ok && c.href && !c.href.endsWith('/legal') && (
                <Link href={c.href} className="shrink-0 text-sm font-bold text-accent hover:underline">
                  Corriger
                </Link>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
          <span className="text-sm font-semibold text-muted">Voir les pages publiées :</span>
          {pages.map(([path, label]) => (
            <a key={path} href={`/fr/${slug}/${path}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1 text-sm font-bold transition hover:border-accent hover:text-accent">
              {label}
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          ))}
        </div>
      </Card>

      <Card title="Identité du vendeur" description="Les informations de ton entreprise, telles qu’elles figurent sur ton extrait Kbis ou ton avis de situation INSEE.">
        <div className="grid gap-4 sm:grid-cols-2">
          {row('companyName', 'Raison sociale', { placeholder: 'SARL Chez Karim' })}
          {row('legalForm', 'Forme juridique', { placeholder: 'SARL, SAS, entreprise individuelle…', max: 80 })}
          {row('siret', 'SIRET', { hint: '14 chiffres', placeholder: '123 456 789 00012', inputMode: 'numeric', max: 30 })}
          {row('vatNumber', 'TVA intracommunautaire', { hint: 'Facultatif', placeholder: 'FR12345678901', max: 30 })}
          {row('headOfficeAddress', 'Adresse du siège', { placeholder: '12 rue de la Paix, 75002 Paris', max: 300, className: 'sm:col-span-2' })}
          {row('publicationDirector', 'Directeur de la publication', { placeholder: 'Prénom Nom', max: 120 })}
        </div>
      </Card>

      <Card title="Contact" description="Pour tes clients et pour l’exercice de leurs droits sur leurs données.">
        <div className="grid gap-4 sm:grid-cols-2">
          {row('contactEmail', 'E-mail de contact', { placeholder: 'contact@monsnack.fr', inputMode: 'email', max: 200 })}
          {row('phone', 'Téléphone', { hint: 'Facultatif : sinon celui de ton site', inputMode: 'tel', max: 30 })}
          {row('privacyEmail', 'E-mail pour les données personnelles', { hint: 'Facultatif : sinon l’e-mail de contact', inputMode: 'email', max: 200 })}
        </div>
      </Card>

      <Card title="Médiateur de la consommation" description="Obligatoire pour vendre à des particuliers. Tu peux souvent y adhérer via ta fédération professionnelle ou un organisme de médiation agréé.">
        <div className="grid gap-4 sm:grid-cols-2">
          {row('mediatorName', 'Nom du médiateur', { max: 160 })}
          {row('mediatorWebsite', 'Site internet du médiateur', { hint: 'Doit commencer par https://', placeholder: 'https://…', inputMode: 'url', max: 300 })}
          {row('mediatorAddress', 'Adresse postale du médiateur', { hint: 'Facultative si le site est indiqué', max: 300, className: 'sm:col-span-2' })}
        </div>
      </Card>

      <Card title="Hébergement et données" description="Winorder est par défaut l’hébergeur indiqué. Précise ses coordonnées si tu veux les afficher.">
        <div className="grid gap-4 sm:grid-cols-2">
          {row('hostName', 'Hébergeur', { max: 160 })}
          {row('hostDetails', 'Coordonnées de l’hébergeur', { hint: 'Facultatif', max: 400 })}
        </div>
        <p className="mt-4 rounded-card border border-line bg-bg px-4 py-3 text-sm text-muted">
          <strong className="text-ink">Durée de conservation :</strong> les données qui identifient un client (prénom, téléphone, remarque) sont anonymisées automatiquement après <strong className="text-ink">{retentionDays} jours</strong>. C’est la même durée pour tous les snacks de Winorder ; ta politique de confidentialité l’indique toujours exactement.
        </p>
      </Card>

      <Card title="Conditions générales de vente" description="Par défaut, Winorder génère un modèle adapté à ton snack (modes de retrait, paiements acceptés). Tu peux le remplacer par tes propres conditions.">
        <label className="flex items-center justify-between gap-4">
          <span>
            <span className="block font-bold">Utiliser mes propres CGV</span>
            <span className="text-sm text-muted">La section « Médiation » reste ajoutée automatiquement.</span>
          </span>
          <Switch label="Utiliser mes propres CGV" checked={customCgv} onChange={setCustomCgv} />
        </label>
        {customCgv && (
          <div className="mt-4 grid gap-4">
            <Field label="Mes CGV (français)" hint="Sépare les paragraphes par une ligne vide" htmlFor="l-cgv-fr">
              <Textarea id="l-cgv-fr" rows={10} maxLength={12000} value={v.cgvCustom.fr} onChange={(e) => set('cgvCustom', { ...v.cgvCustom, fr: e.target.value })} />
            </Field>
            <Field label="Mes CGV (anglais)" hint="Facultatif : sinon la version française est affichée" htmlFor="l-cgv-en">
              <Textarea id="l-cgv-en" rows={6} maxLength={12000} value={v.cgvCustom.en ?? ''} onChange={(e) => set('cgvCustom', { ...v.cgvCustom, en: e.target.value })} />
            </Field>
          </div>
        )}
      </Card>

      <Card title="Mes confirmations" description="Deux déclarations de ta part, qui engagent ton snack.">
        <div className="space-y-5">
          <label className="flex items-start justify-between gap-4">
            <span>
              <span className="block font-bold">J’ai vérifié les allergènes de tous mes produits</span>
              <span className="text-sm text-muted">Les 14 allergènes réglementaires sont affichés sur ton site.</span>
              {undeclared > 0 && (
                <span className="mt-1 block text-sm font-semibold text-warn">
                  {undeclared} produit{undeclared > 1 ? 's' : ''} sans allergènes renseignés.{' '}
                  <Link href={`/admin/${slug}/catalog`} className="underline underline-offset-4">
                    Les compléter
                  </Link>
                </span>
              )}
            </span>
            <Switch label="Allergènes vérifiés" checked={v.allergensConfirmed} disabled={undeclared > 0 && !v.allergensConfirmed} onChange={(c) => set('allergensConfirmed', c)} />
          </label>
          <label className="flex items-start justify-between gap-4">
            <span>
              <span className="block font-bold">J’ai relu et validé mes textes légaux</span>
              <span className="text-sm text-muted">Retire l’avertissement « modèle à faire valider » de tes pages. Demande à un professionnel de les relire avant de confirmer.</span>
            </span>
            <Switch label="Textes légaux validés" checked={v.reviewConfirmed} onChange={(c) => set('reviewConfirmed', c)} />
          </label>
        </div>
      </Card>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl items-center justify-end gap-3">
          {dirty && <span className="mr-auto text-sm font-semibold text-warn">Modifications non enregistrées</span>}
          <Button onClick={save} loading={pending} disabled={!dirty}>
            Enregistrer
          </Button>
        </div>
      </div>
    </div>
  );
}
