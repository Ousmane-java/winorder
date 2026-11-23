'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Pause, Play, Plus, Tag, Trash2 } from 'lucide-react';
import { createPromo, deletePromo, setPromoActive } from '@/app/actions/admin/promos';
import { normalizeCode, judgePromo } from '@/lib/promo';
import { formatPrice, parseEuroToCents } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge, Field, Input, Select } from '@/components/ui/field';
import { Card } from './ui';
import { useToast } from './toast';

export type PromoItem = {
  id: string;
  code: string;
  kind: 'percent' | 'amount';
  value: number;
  minOrderCents: number;
  startsOn: string | null;
  endsOn: string | null;
  maxUses: number | null;
  usesCount: number;
  active: boolean;
};

const day = (ymd: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${ymd}T00:00:00Z`));

function describe(p: PromoItem): string {
  const what = p.kind === 'percent' ? `−${p.value} %` : `−${formatPrice(p.value, 'fr')}`;
  const parts = [what];
  if (p.minOrderCents > 0) parts.push(`dès ${formatPrice(p.minOrderCents, 'fr')}`);
  if (p.startsOn || p.endsOn) parts.push(p.startsOn && p.endsOn ? `du ${day(p.startsOn)} au ${day(p.endsOn)}` : p.endsOn ? `jusqu’au ${day(p.endsOn)}` : `à partir du ${day(p.startsOn!)}`);
  return parts.join(' · ');
}

function randomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint32Array(6));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/** Codes promo du snack : créer, mettre en pause, supprimer. */
export function PromosEditor({ slug, items, today }: { slug: string; items: PromoItem[]; today: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [code, setCode] = useState('');
  const [kind, setKind] = useState<'percent' | 'amount'>('percent');
  const [value, setValue] = useState('10');
  const [min, setMin] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [maxUses, setMaxUses] = useState('');

  const create = () => {
    const amount = kind === 'amount' ? parseEuroToCents(value) : Number(value);
    const minCents = min.trim() ? parseEuroToCents(min) : 0;
    if (amount === null || !Number.isFinite(amount) || amount < 1) return toast('Valeur de la réduction invalide.', 'error');
    if (minCents === null) return toast('Montant minimum invalide.', 'error');
    const uses = maxUses.trim() ? Math.floor(Number(maxUses)) : null;
    if (uses !== null && (!Number.isFinite(uses) || uses < 1)) return toast('Nombre d’utilisations invalide.', 'error');
    start(async () => {
      const res = await createPromo(slug, { code, kind, value: Math.round(amount), minOrderCents: minCents, startsOn, endsOn, maxUses: uses });
      if (!res.ok) return toast(res.error, 'error');
      toast('Code créé — tes clients peuvent l’utiliser tout de suite');
      setCode('');
      setMin('');
      setStartsOn('');
      setEndsOn('');
      setMaxUses('');
      router.refresh();
    });
  };

  const state = (p: PromoItem) => {
    if (!p.active) return { label: 'En pause', tone: 'neutral' as const };
    const v = judgePromo({ ...p, minOrderCents: 0 }, 0, today);
    if (v.ok) return { label: 'Actif', tone: 'ok' as const };
    return { label: { inactive: 'En pause', not_started: 'À venir', expired: 'Expiré', exhausted: 'Épuisé', min_order: 'Actif' }[v.reason], tone: 'warn' as const };
  };

  return (
    <div className="space-y-6">
      <Card title="Mes codes" padded={false}>
        {items.length === 0 ? (
          <p className="p-5 text-sm text-muted">Aucun code pour l’instant. Crée-en un ci-dessous : « BIENVENUE10 », « MIDI », « ETE2026 »…</p>
        ) : (
          <ul className="divide-y divide-line">
            {items.map((p) => {
              const st = state(p);
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
                    <Tag className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 font-extrabold tracking-wide">
                      {p.code}
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </p>
                    <p className="text-sm text-muted">{describe(p)}</p>
                    <p className="text-xs text-muted">
                      {p.usesCount} utilisation{p.usesCount > 1 ? 's' : ''}
                      {p.maxUses !== null ? ` sur ${p.maxUses}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const res = await setPromoActive(slug, p.id, !p.active);
                        if (!res.ok) return toast(res.error, 'error');
                        toast(p.active ? 'Code mis en pause' : 'Code réactivé');
                        router.refresh();
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-bold transition hover:border-ink/30"
                  >
                    {p.active ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
                    {p.active ? 'Mettre en pause' : 'Réactiver'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Supprimer ${p.code}`}
                    disabled={pending}
                    onClick={() => {
                      if (!window.confirm(`Supprimer le code ${p.code} ? Les commandes déjà passées avec ce code ne changent pas.`)) return;
                      start(async () => {
                        const res = await deletePromo(slug, p.id);
                        if (!res.ok) return toast(res.error, 'error');
                        toast('Code supprimé');
                        router.refresh();
                      });
                    }}
                    className="grid size-10 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title="Créer un code" description="Le client le tape dans son panier, avant de payer. Tu peux le mettre en pause à tout moment.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Code" hint="3 à 20 lettres ou chiffres" htmlFor="p-code">
            <div className="flex gap-2">
              <Input id="p-code" value={code} maxLength={24} autoComplete="off" onChange={(e) => setCode(normalizeCode(e.target.value))} className="uppercase" placeholder="BIENVENUE10" />
              <Button variant="secondary" onClick={() => setCode(randomCode())}>
                Générer
              </Button>
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type" htmlFor="p-kind">
              <Select id="p-kind" value={kind} onChange={(e) => { const k = e.target.value as 'percent' | 'amount'; setKind(k); setValue(k === 'percent' ? '10' : '2'); }}>
                <option value="percent">Pourcentage</option>
                <option value="amount">Montant en €</option>
              </Select>
            </Field>
            <Field label={kind === 'percent' ? 'Réduction (%)' : 'Réduction (€)'} htmlFor="p-value">
              <Input id="p-value" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
            </Field>
          </div>
          <Field label="Commande minimum (€)" hint="Facultatif" htmlFor="p-min">
            <Input id="p-min" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder="Aucun" />
          </Field>
          <Field label="Nombre d’utilisations max" hint="Facultatif" htmlFor="p-max">
            <Input id="p-max" inputMode="numeric" value={maxUses} onChange={(e) => setMaxUses(e.target.value.replace(/\D/g, ''))} placeholder="Illimité" />
          </Field>
          <Field label="Valable à partir du" hint="Facultatif" htmlFor="p-from">
            <Input id="p-from" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          </Field>
          <Field label="Valable jusqu’au (inclus)" hint="Facultatif" htmlFor="p-to">
            <Input id="p-to" type="date" min={startsOn || undefined} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          </Field>
        </div>
        <div className="mt-5">
          <Button onClick={create} loading={pending} disabled={code.length < 3}>
            <Plus className="size-4" aria-hidden />
            Créer le code
          </Button>
        </div>
      </Card>
    </div>
  );
}
