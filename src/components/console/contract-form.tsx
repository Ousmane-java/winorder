'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveCompanyInfo, saveContractDraft } from '@/app/actions/contracts';
import type { Company, ContractData, Party, Terms, VatMode } from '@/lib/contracts/types';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Card } from '@/components/admin/ui';
import { useToast } from '@/components/admin/toast';

const euros = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
const toCents = (v: string) => Math.round(Number(v.replace(',', '.').replace(/\s/g, '') || 0) * 100);
const toInt = (v: string) => Math.round(Number(v.replace(',', '.') || 0));

const PARTY_FIELDS: [keyof Party, string, string?][] = [
  ['companyName', 'Nom ou raison sociale'],
  ['tradeName', 'Enseigne'],
  ['legalForm', 'Forme juridique', 'SASU, SARL, micro-entreprise…'],
  ['capital', 'Capital', 'si société'],
  ['registration', 'SIRET et ville du RCS'],
  ['vatNumber', 'N° de TVA', 'facultatif'],
  ['address', 'Adresse du siège'],
  ['representative', 'Représentant', 'prénom et nom'],
  ['role', 'Qualité', 'président, gérant…'],
  ['email', 'E-mail'],
  ['phone', 'Téléphone'],
];

function PartyFields<T extends Party>({ prefix, value, onChange }: { prefix: string; value: T; onChange: (v: T) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {PARTY_FIELDS.map(([key, label, hint]) => (
        <div key={key} className={key === 'address' || key === 'companyName' ? 'sm:col-span-2' : undefined}>
          <Field label={label} hint={hint} htmlFor={`${prefix}-${key}`}>
            <Input id={`${prefix}-${key}`} value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value })} />
          </Field>
        </div>
      ))}
    </div>
  );
}

function Num({ id, label, hint, value, onChange }: { id: string; label: string; hint?: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <Input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/** Générer un contrat (ou modifier un brouillon). Tout est pré-rempli ; il reste à vérifier. */
export function ContractForm({ id, tenantId, initial }: { id?: string; tenantId: string | null; initial: ContractData }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [client, setClient] = useState<Party>(initial.client);
  const [provider, setProvider] = useState<Company>(initial.provider);
  const t = initial.terms;
  const [terms, setTerms] = useState({
    startDate: t.startDate,
    durationMonths: String(t.durationMonths),
    noticeDays: String(t.noticeDays),
    monthly: euros(t.monthlyCents),
    setup: euros(t.setupCents),
    marketing: euros(t.marketingCents),
    freeMonths: String(t.freeMonths),
    priceLockMonths: String(t.priceLockMonths),
    feeFixed: euros(t.feeFixedCents),
    feePercent: String(t.feeBps / 100).replace('.', ','),
    specialClauses: t.specialClauses,
  });
  const set = (key: keyof typeof terms) => (v: string) => setTerms({ ...terms, [key]: v });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const values: Terms = {
      startDate: terms.startDate,
      durationMonths: toInt(terms.durationMonths),
      noticeDays: toInt(terms.noticeDays),
      monthlyCents: toCents(terms.monthly),
      setupCents: toCents(terms.setup),
      marketingCents: toCents(terms.marketing),
      freeMonths: toInt(terms.freeMonths),
      priceLockMonths: toInt(terms.priceLockMonths),
      feeFixedCents: toCents(terms.feeFixed),
      feeBps: toCents(terms.feePercent),
      specialClauses: terms.specialClauses,
    };
    start(async () => {
      const res = await saveContractDraft({ id, tenantId, data: { provider, client, terms: values } });
      if (!res.ok) return toast(res.error, 'error');
      toast(id ? 'Contrat mis à jour' : 'Contrat généré');
      router.push(`/console/contracts/${res.id}`);
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card title="Le snack" description="Repris de sa fiche légale. Vérifie avec le patron.">
        <PartyFields prefix="client" value={client} onChange={setClient} />
      </Card>

      <Card title="Les conditions">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Prise d’effet" htmlFor="start">
            <Input id="start" type="date" required value={terms.startDate} onChange={(e) => set('startDate')(e.target.value)} />
          </Field>
          <Field label="Durée" htmlFor="duration">
            <Select id="duration" value={terms.durationMonths} onChange={(e) => set('durationMonths')(e.target.value)}>
              <option value="0">Sans engagement</option>
              <option value="6">6 mois</option>
              <option value="12">12 mois</option>
              <option value="24">24 mois</option>
              {!['0', '6', '12', '24'].includes(terms.durationMonths) && <option value={terms.durationMonths}>{terms.durationMonths} mois</option>}
            </Select>
          </Field>
          <Num id="notice" label="Préavis (jours)" value={terms.noticeDays} onChange={set('noticeDays')} />
          <Num id="monthly" label="Abonnement par mois (€)" value={terms.monthly} onChange={set('monthly')} />
          <Num id="free" label="Mois offerts" value={terms.freeMonths} onChange={set('freeMonths')} />
          <Num id="setup" label="Mise en place (€)" hint="0 = offerte" value={terms.setup} onChange={set('setup')} />
          <Num id="feeFixed" label="Commission fixe (€)" hint="par commande en ligne" value={terms.feeFixed} onChange={set('feeFixed')} />
          <Num id="feePercent" label="Commission (%)" hint="0 si aucune" value={terms.feePercent} onChange={set('feePercent')} />
          <Num id="marketing" label="Option marketing par mois (€)" hint="0 = aucune" value={terms.marketing} onChange={set('marketing')} />
          <Num id="lock" label="Tarifs garantis (mois)" value={terms.priceLockMonths} onChange={set('priceLockMonths')} />
        </div>
        <div className="mt-4">
          <Field label="Clauses particulières" hint="facultatif, ajoutées à la fin du contrat" htmlFor="clauses">
            <Textarea id="clauses" rows={4} maxLength={3000} value={terms.specialClauses} onChange={(e) => set('specialClauses')(e.target.value)} />
          </Field>
        </div>
      </Card>

      <details className="rounded-card border border-line bg-surface px-5 py-4">
        <summary className="cursor-pointer font-bold">Winorder (tes informations) : {provider.companyName || 'à compléter'}</summary>
        <p className="mt-2 text-sm text-muted">Reprises de « Mes informations ». Une modification ici ne vaut que pour ce contrat.</p>
        <div className="mt-4">
          <PartyFields prefix="provider" value={provider} onChange={setProvider} />
        </div>
      </details>

      <Button type="submit" size="lg" loading={pending}>
        {id ? 'Enregistrer les modifications' : 'Générer le contrat'}
      </Button>
    </form>
  );
}

/** « Mes informations » : remplies une fois, reprises dans chaque nouveau contrat. */
export function CompanyForm({ initial }: { initial: Company }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [company, setCompany] = useState<Company>(initial);
  const d = initial.defaults;
  const [defaults, setDefaults] = useState({
    monthly: euros(d.monthlyCents),
    setup: euros(d.setupCents),
    freeMonths: String(d.freeMonths),
    durationMonths: String(d.durationMonths),
    noticeDays: String(d.noticeDays),
    priceLockMonths: String(d.priceLockMonths),
  });
  const set = (key: keyof typeof defaults) => (v: string) => setDefaults({ ...defaults, [key]: v });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await saveCompanyInfo({
        ...company,
        defaults: {
          monthlyCents: toCents(defaults.monthly),
          setupCents: toCents(defaults.setup),
          freeMonths: toInt(defaults.freeMonths),
          durationMonths: toInt(defaults.durationMonths),
          noticeDays: toInt(defaults.noticeDays),
          priceLockMonths: toInt(defaults.priceLockMonths),
        },
      });
      if (!res.ok) return toast(res.error, 'error');
      toast('Informations enregistrées');
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card title="Winorder, côté prestataire">
        <PartyFields prefix="company" value={company} onChange={setCompany} />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Ville du siège" hint="signature et tribunal" htmlFor="city">
            <Input id="city" value={company.city} onChange={(e) => setCompany({ ...company, city: e.target.value })} />
          </Field>
          <Field label="TVA" htmlFor="vat">
            <Select id="vat" value={company.vatMode} onChange={(e) => setCompany({ ...company, vatMode: e.target.value as VatMode })}>
              <option value="ht">Prix HT, TVA en plus</option>
              <option value="franchise">Pas de TVA (article 293 B, micro-entreprise)</option>
              <option value="ttc">Prix TTC</option>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Règlement de l’abonnement" hint="la phrase reprise dans le contrat" htmlFor="pay">
              <Input id="pay" value={company.paymentTerms} onChange={(e) => setCompany({ ...company, paymentTerms: e.target.value })} />
            </Field>
          </div>
        </div>
      </Card>

      <Card title="Tes tarifs habituels" description="Proposés à chaque nouveau contrat, modifiables au cas par cas. La commission vient du réglage de chaque snack.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Num id="d-monthly" label="Abonnement par mois (€)" value={defaults.monthly} onChange={set('monthly')} />
          <Num id="d-free" label="Mois offerts" value={defaults.freeMonths} onChange={set('freeMonths')} />
          <Num id="d-setup" label="Mise en place (€)" value={defaults.setup} onChange={set('setup')} />
          <Num id="d-duration" label="Durée (mois)" hint="0 = sans engagement" value={defaults.durationMonths} onChange={set('durationMonths')} />
          <Num id="d-notice" label="Préavis (jours)" value={defaults.noticeDays} onChange={set('noticeDays')} />
          <Num id="d-lock" label="Tarifs garantis (mois)" value={defaults.priceLockMonths} onChange={set('priceLockMonths')} />
        </div>
      </Card>

      <Button type="submit" size="lg" loading={pending}>
        Enregistrer
      </Button>
    </form>
  );
}
