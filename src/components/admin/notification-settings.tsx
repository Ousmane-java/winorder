'use client';

import { useState, useTransition } from 'react';
import { Mail, Send } from 'lucide-react';
import { saveContactEmail, saveNotificationPreferences, sendTestEmail } from '@/app/actions/admin/notifications';
import { Button } from '@/components/ui/button';
import { Field, Input, Switch } from '@/components/ui/field';
import { Card } from './ui';
import { useToast } from './toast';

export type NotificationItem = { kind: string; group: 'alert' | 'report'; label: string; description: string; enabled: boolean };

const GROUPS: Record<NotificationItem['group'], string> = {
  alert: 'Alertes en direct',
  report: 'Résumés et rappels',
};

/**
 * Les e-mails que Winorder t'envoie : chaque gérant choisit les siens.
 * Les e-mails de compte et de sécurité (invitation, mot de passe) sont toujours envoyés.
 */
export function NotificationSettings({
  slug,
  items,
  contactEmail,
  canChoose,
  realSending,
}: {
  slug: string;
  items: NotificationItem[];
  contactEmail: string;
  /** faux pour l'opérateur de la plateforme : il n'a pas de préférences personnelles sur un snack */
  canChoose: boolean;
  realSending: boolean;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [values, setValues] = useState<Record<string, boolean>>(() => Object.fromEntries(items.map((i) => [i.kind, i.enabled])));
  const [contact, setContact] = useState(contactEmail);

  const toggle = (kind: string, enabled: boolean) => {
    setValues((v) => ({ ...v, [kind]: enabled }));
    start(async () => {
      const res = await saveNotificationPreferences(slug, { [kind]: enabled });
      if (!res.ok) {
        setValues((v) => ({ ...v, [kind]: !enabled }));
        return toast(res.error, 'error');
      }
      toast(enabled ? 'E-mail activé' : 'E-mail désactivé');
    });
  };

  const saveContact = () =>
    start(async () => {
      const res = await saveContactEmail(slug, contact);
      toast(res.ok ? (contact.trim() ? 'Adresse de contact enregistrée' : 'Adresse de contact retirée') : res.error, res.ok ? undefined : 'error');
    });

  const test = () =>
    start(async () => {
      const res = await sendTestEmail(slug);
      toast(res.ok ? res.message : res.error, res.ok ? undefined : 'error');
    });

  return (
    <Card
      title="E-mails automatiques"
      description="Les alertes et résumés que Winorder t’envoie pour suivre ton snack sans rester devant l’écran."
      className="mb-6"
      actions={
        canChoose ? (
          <Button variant="secondary" size="sm" onClick={test} loading={pending}>
            <Send className="size-4" aria-hidden />
            M’envoyer un e-mail de test
          </Button>
        ) : undefined
      }
    >
      {!realSending && (
        <p className="mb-4 rounded-[10px] bg-warn-soft px-3 py-2.5 text-sm font-medium text-warn">
          L’envoi réel n’est pas encore activé sur cette installation : les e-mails sont seulement enregistrés dans le journal de Winorder. Tes choix ci-dessous seront pris en compte dès l’activation.
        </p>
      )}

      {canChoose ? (
        <div className="space-y-6">
          {(Object.keys(GROUPS) as NotificationItem['group'][]).map((group) => (
            <section key={group} aria-label={GROUPS[group]}>
              <h3 className="mb-1 text-sm font-bold uppercase tracking-wide text-muted">{GROUPS[group]}</h3>
              <ul className="divide-y divide-line">
                {items
                  .filter((i) => i.group === group)
                  .map((i) => (
                    <li key={i.kind} className="flex items-start justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <p className="font-bold">{i.label}</p>
                        <p className="text-sm text-muted">{i.description}</p>
                      </div>
                      <Switch label={i.label} checked={values[i.kind] ?? i.enabled} onChange={(v) => toggle(i.kind, v)} disabled={pending} />
                    </li>
                  ))}
              </ul>
            </section>
          ))}
          <p className="flex items-start gap-2 text-sm text-muted">
            <Mail className="mt-0.5 size-4 shrink-0" aria-hidden />
            Les e-mails de compte et de sécurité (bienvenue, mot de passe réinitialisé) sont toujours envoyés : ils ne peuvent pas être désactivés. Winorder n’envoie aucun e-mail publicitaire.
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted">Chaque membre du snack choisit ses propres e-mails depuis son compte.</p>
      )}

      <div className="mt-6 border-t border-line pt-5">
        <Field label="Adresse de contact du snack" hint="Les réponses aux e-mails envoyés au nom de ton snack arrivent ici. Facultatif." htmlFor="contact-email">
          <div className="flex flex-wrap gap-2">
            <Input id="contact-email" type="email" inputMode="email" autoComplete="off" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="contact@monsnack.fr" maxLength={254} className="min-w-64 flex-1" />
            <Button variant="secondary" onClick={saveContact} loading={pending}>
              Enregistrer
            </Button>
          </div>
        </Field>
      </div>
    </Card>
  );
}
