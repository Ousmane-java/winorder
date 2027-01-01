'use client';

import { useMemo, useState, useTransition } from 'react';
import { CalendarClock, Hourglass, Timer, Utensils } from 'lucide-react';
import { saveOrderFlow, type OrderFlowInput } from '@/app/actions/admin/order-flow';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Switch } from '@/components/ui/field';
import { Card } from './ui';
import { useToast } from './toast';

const SLOT_CHOICES = [5, 10, 15, 20, 30, 60];

/**
 * Réglages du parcours de commande, en mots simples : commander pour plus tard (créneaux et capacité),
 * numéro de table, annulation par le client, couleurs d'alerte de l'écran de cuisine.
 */
export function OrderFlowSettings({ slug, initial }: { slug: string; initial: OrderFlowInput }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [v, setV] = useState(initial);
  const dirty = useMemo(() => JSON.stringify(v) !== JSON.stringify(initial), [v, initial]);
  const set = <K extends keyof OrderFlowInput>(key: K, value: OrderFlowInput[K]) => setV((p) => ({ ...p, [key]: value }));
  const num = (key: keyof OrderFlowInput, min = 0, max = 240) => ({
    type: 'number' as const,
    inputMode: 'numeric' as const,
    min,
    max,
    value: v[key] as number,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, Math.min(max, Math.max(min, Math.floor(Number(e.target.value) || 0))) as never),
    className: 'w-28',
  });

  const save = () =>
    start(async () => {
      const res = await saveOrderFlow(slug, v);
      toast(res.ok ? 'Réglages enregistrés' : res.error, res.ok ? 'ok' : 'error');
    });

  return (
    <Card title="Parcours de commande" description="Commander pour plus tard, numéro de table, annulation par le client et alertes de la cuisine.">
      <div className="space-y-7">
        <section aria-labelledby="of-later" className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 id="of-later" className="flex items-center gap-2 font-bold">
                <CalendarClock className="size-4 text-accent" aria-hidden />
                Commander pour plus tard
              </h3>
              <p className="text-sm text-muted">Le client choisit une heure aujourd’hui (dans tes horaires). Chaque créneau a un nombre de places : quand il est plein, il se grise.</p>
            </div>
            <Switch label="Commander pour plus tard" checked={v.scheduleEnabled} onChange={(c) => set('scheduleEnabled', c)} />
          </div>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h4 className="font-bold">Commander quand c’est fermé</h4>
              <p className="text-sm text-muted">Le client choisit une heure de ton prochain jour d’ouverture. Paiement en ligne obligatoire : sans paiement en ligne activé, cette option reste sans effet (sauf si tu autorises le comptoir).</p>
            </div>
            <Switch label="Commander quand c’est fermé" checked={v.preorderEnabled} onChange={(c) => set('preorderEnabled', c)} />
          </div>
          {v.preorderEnabled && (
            <div className="flex items-start justify-between gap-4 rounded-[10px] bg-bg px-3.5 py-3">
              <p className="text-sm">
                <span className="font-bold">Accepter aussi le paiement au comptoir</span>
                <span className="block text-muted">Attention : un client qui ne vient pas n’aura rien payé.</span>
              </p>
              <Switch label="Comptoir pour les commandes à l’avance" checked={v.preorderCounterAllowed} onChange={(c) => set('preorderCounterAllowed', c)} />
            </div>
          )}
          {(v.scheduleEnabled || v.preorderEnabled) && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Durée d’un créneau" htmlFor="of-slot">
                <Select id="of-slot" value={v.scheduleSlotMinutes} onChange={(e) => set('scheduleSlotMinutes', Number(e.target.value))}>
                  {SLOT_CHOICES.map((m) => (
                    <option key={m} value={m}>{m} minutes</option>
                  ))}
                </Select>
              </Field>
              <Field label="Délai minimum (min)" hint="Entre maintenant et le premier créneau">
                <Input {...num('scheduleMinLeadMinutes')} />
              </Field>
              <Field label="Commandes par créneau" hint="0 = pas de limite">
                <Input {...num('scheduleCapacity', 0, 200)} />
              </Field>
              <Field label="Passe en préparation (min avant)" hint="Avant, elle reste « À venir »">
                <Input {...num('scheduleReleaseMinutes', 0, 120)} />
              </Field>
            </div>
          )}
        </section>

        <section aria-labelledby="of-table" className="space-y-4 border-t border-line pt-6">
          <div>
            <h3 id="of-table" className="flex items-center gap-2 font-bold">
              <Utensils className="size-4 text-accent" aria-hidden />
              Numéro de table
            </h3>
            <p className="text-sm text-muted">Pour la consommation sur place : affiché sur l’écran de service et sur le suivi du client. Les QR codes par table sont sur la page « Partager ».</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Demander le numéro de table" htmlFor="of-tablemode">
              <Select id="of-tablemode" value={v.tableMode} onChange={(e) => set('tableMode', e.target.value as OrderFlowInput['tableMode'])}>
                <option value="off">Non</option>
                <option value="optional">Oui, facultatif</option>
                <option value="required">Oui, obligatoire</option>
              </Select>
            </Field>
            {v.tableMode !== 'off' && (
              <Field label="Nombre de tables" hint="Pour les QR codes">
                <Input {...num('tableCount', 0, 99)} />
              </Field>
            )}
          </div>
        </section>

        <section aria-labelledby="of-cancel" className="space-y-4 border-t border-line pt-6">
          <div>
            <h3 id="of-cancel" className="flex items-center gap-2 font-bold">
              <Hourglass className="size-4 text-accent" aria-hidden />
              Annulation par le client
            </h3>
            <p className="text-sm text-muted">
              Une commande pas encore réglée peut toujours être annulée par le client. Une commande payée en ligne peut l’être pendant ce court délai, et elle est remboursée automatiquement ; une commande « à venir » peut l’être jusqu’à son passage en préparation. Jamais une fois prête.
            </p>
          </div>
          <Field label="Délai après paiement en ligne (min)" hint="0 = le client ne peut pas annuler">
            <Input {...num('customerCancelWindowMinutes', 0, 30)} />
          </Field>
        </section>

        <section aria-labelledby="of-alert" className="space-y-4 border-t border-line pt-6">
          <div>
            <h3 id="of-alert" className="flex items-center gap-2 font-bold">
              <Timer className="size-4 text-accent" aria-hidden />
              Chronomètre de la cuisine
            </h3>
            <p className="text-sm text-muted">Sur l’écran de service, une commande en préparation passe à l’orange puis au rouge après ces durées.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Orange après (min)">
              <Input {...num('alertOrangeMinutes', 1, 120)} />
            </Field>
            <Field label="Rouge après (min)" hint="Doit être plus grand que l’orange">
              <Input {...num('alertRedMinutes', 1, 240)} />
            </Field>
          </div>
        </section>

        <div className="flex justify-end border-t border-line pt-5">
          <Button onClick={save} loading={pending} disabled={!dirty || v.alertRedMinutes <= v.alertOrangeMinutes}>
            Enregistrer ce parcours
          </Button>
        </div>
      </div>
    </Card>
  );
}
