'use client';

import { useMemo, useState, useTransition } from 'react';
import { Bike, Clock, Copy, Plus, Trash2 } from 'lucide-react';
import { saveSettings, type SettingsInput } from '@/app/actions/admin/settings';
import { DAY_KEYS, type DayKey, type OpeningHours } from '@/lib/service';
import { centsToInput, cn, parseEuroToCents } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { PLATFORMS, PLATFORM_NAMES } from '@/lib/data/delivery';
import { Field, Input, Select, Switch } from '@/components/ui/field';
import { Card } from './ui';
import { useToast } from './toast';

const DAY_LABEL: Record<DayKey, string> = {
  mon: 'Lundi', tue: 'Mardi', wed: 'Mercredi', thu: 'Jeudi', fri: 'Vendredi', sat: 'Samedi', sun: 'Dimanche',
};

type Initial = Omit<SettingsInput, 'minOrderCents' | 'openingHours'> & { minOrderCents: number; openingHours: OpeningHours };

export function SettingsForm({ slug, initial, onlineReady }: { slug: string; initial: Initial; onlineReady: boolean }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [v, setV] = useState<Initial>(initial);
  const [minOrder, setMinOrder] = useState(centsToInput(initial.minOrderCents));
  const dirty = useMemo(() => JSON.stringify(v) !== JSON.stringify(initial) || minOrder !== centsToInput(initial.minOrderCents), [v, initial, minOrder]);

  const set = <K extends keyof Initial>(key: K, value: Initial[K]) => setV((prev) => ({ ...prev, [key]: value }));

  const setDay = (day: DayKey, ranges: [string, string][]) => set('openingHours', { ...v.openingHours, [day]: ranges });

  const submit = () => {
    const cents = parseEuroToCents(minOrder || '0');
    if (cents === null) {
      toast('Montant minimum invalide.', 'error');
      return;
    }
    const hours = Object.fromEntries(DAY_KEYS.map((d) => [d, v.openingHours[d] ?? []])) as SettingsInput['openingHours'];
    start(async () => {
      const res = await saveSettings(slug, { ...v, minOrderCents: cents, openingHours: hours });
      toast(res.ok ? 'Réglages enregistrés' : res.error, res.ok ? 'ok' : 'error');
    });
  };

  const number = (key: 'prepMinutes' | 'extraMinutesPerOrder' | 'rushExtraMinutes' | 'counterExpiryMinutes') => ({
    type: 'number' as const,
    inputMode: 'numeric' as const,
    value: v[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, Math.max(0, Math.floor(Number(e.target.value) || 0))),
    className: 'w-28',
  });

  return (
    <div className="space-y-6">
      <div id="horaires" className="scroll-mt-32">
      <Card title="Horaires d’ouverture" description="Hors de ces horaires, le site affiche « Fermé » et bloque les commandes. Une plage peut passer minuit (ex. 18:00 → 02:00).">
        <div className="divide-y divide-line">
          {DAY_KEYS.map((day) => {
            const ranges = v.openingHours[day] ?? [];
            const open = ranges.length > 0;
            return (
              <div key={day} className="flex flex-wrap items-center gap-x-5 gap-y-2 py-3">
                <div className="flex w-40 items-center gap-3">
                  <Switch label={DAY_LABEL[day]} checked={open} onChange={(c) => setDay(day, c ? [['11:00', '22:00']] : [])} />
                  <span className={cn('font-semibold', !open && 'text-muted')}>{DAY_LABEL[day]}</span>
                </div>
                {open ? (
                  <div className="flex flex-1 flex-wrap items-center gap-3">
                    {ranges.map((range, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <Input
                          type="time"
                          aria-label={`${DAY_LABEL[day]} ouverture`}
                          value={range[0]}
                          onChange={(e) => setDay(day, ranges.map((r, j) => (j === i ? [e.target.value, r[1]] : r)) as [string, string][])}
                          className="w-32"
                        />
                        <span className="text-muted">→</span>
                        <Input
                          type="time"
                          aria-label={`${DAY_LABEL[day]} fermeture`}
                          value={range[1]}
                          onChange={(e) => setDay(day, ranges.map((r, j) => (j === i ? [r[0], e.target.value] : r)) as [string, string][])}
                          className="w-32"
                        />
                        {ranges.length > 1 && (
                          <button type="button" onClick={() => setDay(day, ranges.filter((_, j) => j !== i))} aria-label="Supprimer la plage" className="grid size-9 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger">
                            <Trash2 className="size-4" aria-hidden />
                          </button>
                        )}
                      </div>
                    ))}
                    {ranges.length < 3 && (
                      <button type="button" onClick={() => setDay(day, [...ranges, ['18:00', '22:00']])} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-accent hover:bg-accent-soft">
                        <Plus className="size-4" aria-hidden />
                        Ajouter une plage
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="text-sm text-muted">Fermé</span>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            const monday = v.openingHours.mon ?? [];
            set('openingHours', Object.fromEntries(DAY_KEYS.map((d) => [d, monday.map((r) => [...r])])) as OpeningHours);
          }}
          className="mt-4 inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm font-bold transition hover:border-ink/30"
        >
          <Copy className="size-4" aria-hidden />
          Copier les horaires du lundi sur tous les jours
        </button>
      </Card>
      </div>

      <div id="commandes" className="scroll-mt-32">
      <Card title="Prise de commande" description="Comment tes clients peuvent commander.">
        <div className="space-y-5">
          <Row title="À emporter" hint="Le client vient chercher sa commande.">
            <Switch label="À emporter" checked={v.acceptTakeaway} onChange={(c) => set('acceptTakeaway', c)} />
          </Row>
          <Row title="Sur place" hint="Le client mange au snack.">
            <Switch label="Sur place" checked={v.acceptDineIn} onChange={(c) => set('acceptDineIn', c)} />
          </Row>
          <Row title="Paiement au comptoir" hint="Le client paie en arrivant ; la préparation démarre à l’encaissement.">
            <Switch label="Paiement au comptoir" checked={v.payCounterEnabled} onChange={(c) => set('payCounterEnabled', c)} />
          </Row>
          <Row
            title="Paiement en ligne"
            hint={
              onlineReady
                ? 'Carte, Apple Pay, Google Pay. L’argent arrive directement sur le compte du snack ; la commande part en cuisine dès que le paiement est validé.'
                : 'Pas encore disponible : le compte Stripe de ce snack doit d’abord être configuré (voir « Paiements » ci-dessus).'
            }
          >
            <Switch label="Paiement en ligne" checked={v.payOnlineEnabled && onlineReady} onChange={(c) => set('payOnlineEnabled', c)} disabled={!onlineReady} />
          </Row>
          <div className="grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
            <Field label="Montant minimum de commande (€)" hint="0 = aucun minimum">
              <Input inputMode="decimal" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} className="w-32" />
            </Field>
            <Field label="Expiration d’une commande non réglée (min)" hint="Au-delà, elle disparaît toute seule">
              <Input {...number('counterExpiryMinutes')} />
            </Field>
          </div>
        </div>
      </Card>
      </div>

      <Card
        title="Livraison"
        description="Pour être livrés, tes clients passent par ta plateforme : ton site les y renvoie. Ajoute-en une ou plusieurs. Sans lien, l’option « Livraison » n’apparaît pas."
      >
        <div className="space-y-3">
          {v.deliveryLinks.map((link, i) => (
            <div key={i} className="grid items-center gap-3 sm:grid-cols-[11rem_1fr_auto]">
              <Select
                aria-label="Plateforme"
                value={link.platform}
                onChange={(e) => set('deliveryLinks', v.deliveryLinks.map((l, j) => (j === i ? { ...l, platform: e.target.value as (typeof PLATFORMS)[number] } : l)))}
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p === 'other' ? 'Autre plateforme' : PLATFORM_NAMES[p]}
                  </option>
                ))}
              </Select>
              <div className="flex gap-3">
                {link.platform === 'other' && (
                  <Input
                    aria-label="Nom de la plateforme"
                    placeholder="Nom"
                    maxLength={40}
                    value={link.label ?? ''}
                    onChange={(e) => set('deliveryLinks', v.deliveryLinks.map((l, j) => (j === i ? { ...l, label: e.target.value } : l)))}
                    className="w-40"
                  />
                )}
                <Input
                  aria-label="Adresse de ta page sur la plateforme"
                  placeholder="https://… (lien de ton snack sur la plateforme)"
                  inputMode="url"
                  maxLength={500}
                  value={link.url}
                  onChange={(e) => set('deliveryLinks', v.deliveryLinks.map((l, j) => (j === i ? { ...l, url: e.target.value } : l)))}
                />
              </div>
              <button type="button" aria-label="Retirer cette plateforme" onClick={() => set('deliveryLinks', v.deliveryLinks.filter((_, j) => j !== i))} className="grid size-10 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger">
                <Trash2 className="size-4" aria-hidden />
              </button>
            </div>
          ))}
          {v.deliveryLinks.length === 0 && (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Bike className="size-4" aria-hidden />
              Aucune plateforme : le client ne voit que « Sur place » et « À emporter ».
            </p>
          )}
          {v.deliveryLinks.length < 6 && (
            <button type="button" onClick={() => set('deliveryLinks', [...v.deliveryLinks, { platform: 'uber_eats', url: '' }])} className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-bold text-accent hover:bg-accent-soft">
              <Plus className="size-4" aria-hidden />
              Ajouter une plateforme
            </button>
          )}
        </div>
      </Card>

      <Card title="Délai de retrait annoncé" description="Le site affiche « retrait vers 12h40 » grâce à ces trois réglages.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Préparation de base (min)" hint="Une commande seule">
            <Input {...number('prepMinutes')} />
          </Field>
          <Field label="Ajouté par commande en cours (min)">
            <Input {...number('extraMinutesPerOrder')} />
          </Field>
          <Field label="Coup de feu par défaut (min)" hint="Ajouté à tout">
            <Input {...number('rushExtraMinutes')} />
          </Field>
        </div>
        <p className="mt-4 flex items-start gap-2 rounded-[10px] bg-bg px-3.5 py-3 text-sm text-muted">
          <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
          Exemple : avec 3 commandes en préparation, le client voit environ{' '}
          <strong className="text-ink">{v.prepMinutes + v.extraMinutesPerOrder * 3 + v.rushExtraMinutes} min</strong> (arrondi aux 5 minutes
          supérieures). L’écran de service permet d’ajouter du « coup de feu » en un clic.
        </p>
      </Card>

      <div id="contact" className="scroll-mt-32">
      <Card title="Contact" description="Affichés sur le site (téléphone cliquable, itinéraire, Instagram).">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Téléphone">
            <Input value={v.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" maxLength={30} />
          </Field>
          <Field label="Instagram" hint="Sans le @">
            <Input value={v.instagram} onChange={(e) => set('instagram', e.target.value.replace(/^@/, ''))} maxLength={40} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Adresse">
              <Input value={v.address} onChange={(e) => set('address', e.target.value)} maxLength={160} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Lien Google Maps" hint="Facultatif : sinon généré depuis l’adresse">
              <Input value={v.mapsUrl} onChange={(e) => set('mapsUrl', e.target.value)} placeholder="https://maps.google.com/…" />
            </Field>
          </div>
        </div>
      </Card>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <p className="text-sm font-semibold text-muted">{dirty ? 'Modifications non enregistrées' : 'Tout est enregistré'}</p>
          <Button onClick={submit} loading={pending} disabled={!dirty}>
            Enregistrer
          </Button>
        </div>
      </div>
    </div>
  );
}

function Row({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <p className="font-bold">{title}</p>
        <p className="text-sm text-muted">{hint}</p>
      </div>
      {children}
    </div>
  );
}
