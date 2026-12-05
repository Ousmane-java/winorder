'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, MailPlus, RefreshCw } from 'lucide-react';
import { checkSlugAvailability, getGoLiveResults, inviteSnackManager, resendSnackManagerInvitation, saveSnackStep, startSnack } from '@/app/actions/console-onboarding';
import { DAY_KEYS, type DayKey } from '@/lib/service';
import { MENU_TEMPLATES, THEME_TEMPLATES } from '@/lib/onboarding/templates';
import { validateSlug } from '@/lib/onboarding/slug';
import { STEP_INFO, WIZARD_STEPS, type ContactInput, type WizardStep } from '@/lib/onboarding/wizard';
import type { GoLiveResult } from '@/lib/golive/types';
import { cn, slugify } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Switch } from '@/components/ui/field';
import { Card } from '@/components/admin/ui';
import { useToast } from '@/components/admin/toast';
import { GoLivePanel } from '@/components/golive/golive-panel';

export type WizardInit = {
  slug: string | null;
  name: string;
  step: WizardStep;
  completed: string[];
  contact: ContactInput;
  menuTemplate: 'snack' | 'empty';
  themeTemplate: string;
  hours: Record<string, [string, string][]>;
  accept: { takeaway: boolean; dineIn: boolean; counter: boolean; online: boolean; prepMinutes: number };
  managerEmail: string;
  hasProducts: boolean;
};

const DAY_FR: Record<DayKey, string> = { mon: 'Lundi', tue: 'Mardi', wed: 'Mercredi', thu: 'Jeudi', fri: 'Vendredi', sat: 'Samedi', sun: 'Dimanche' };
const ZONES = ['Europe/Paris', 'Europe/Brussels', 'Europe/Zurich', 'Europe/Luxembourg', 'Africa/Dakar', 'Africa/Casablanca', 'America/Montreal', 'Indian/Reunion', 'America/Martinique'];

export function CreationWizard({ init }: { init: WizardInit }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const slug = init.slug;
  const [step, setStep] = useState<WizardStep>(init.step);
  const [completed, setCompleted] = useState(init.completed);
  const [error, setError] = useState<string | null>(null);

  // 1. identité
  const [name, setName] = useState(init.name);
  const [slugInput, setSlugInput] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugState, setSlugState] = useState<{ state: 'idle' | 'checking' | 'ok' | 'bad'; message?: string }>({ state: 'idle' });
  const effectiveSlug = slugTouched ? slugInput : slugify(name);

  // 2. contact
  const [contact, setContact] = useState(init.contact);
  // 3. modèle
  const [menuTemplate, setMenuTemplate] = useState(init.menuTemplate);
  const [themeTemplate, setThemeTemplate] = useState(init.themeTemplate);
  // 4. horaires
  const [days, setDays] = useState(() =>
    Object.fromEntries(DAY_KEYS.map((d) => [d, { open: (init.hours[d] ?? []).length > 0, from: init.hours[d]?.[0]?.[0] ?? '11:00', to: init.hours[d]?.[0]?.[1] ?? '22:00' }])) as Record<DayKey, { open: boolean; from: string; to: string }>,
  );
  const [accept, setAccept] = useState(init.accept);
  // 5. gérant
  const [email, setEmail] = useState(init.managerEmail);
  const [invite, setInvite] = useState<{ email: string; link: string | null; existing: boolean } | null>(null);
  // 6. vérification
  const [results, setResults] = useState<GoLiveResult[] | null>(null);

  // vérification en direct de l'adresse
  useEffect(() => {
    if (slug || !effectiveSlug) return;
    const v = validateSlug(effectiveSlug);
    if (!v.ok) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- retour immédiat sur la forme de l'adresse
      setSlugState({ state: 'bad', message: v.error });
      return;
    }
    setSlugState({ state: 'checking' });
    const t = setTimeout(async () => {
      const r = await checkSlugAvailability(effectiveSlug);
      setSlugState(r.ok ? { state: 'ok' } : { state: 'bad', message: r.error });
    }, 350);
    return () => clearTimeout(t);
  }, [effectiveSlug, slug]);

  useEffect(() => {
    if (step !== 'review' || !slug) return;
    let alive = true;
    getGoLiveResults(slug).then((r) => alive && r.ok && setResults(r.results));
    return () => {
      alive = false;
    };
  }, [step, slug]);

  const markDone = (s: WizardStep) => setCompleted((c) => (c.includes(s) ? c : [...c, s]));
  const goTo = (s: WizardStep) => {
    setError(null);
    setStep(s);
  };

  const submitStep = (s: WizardStep, payload: unknown, next: WizardStep | 'done') =>
    start(async () => {
      setError(null);
      const res = await saveSnackStep(slug!, s, payload);
      if (!res.ok) return setError(res.error);
      if (res.warning) toast(res.warning);
      markDone(s);
      if (next === 'done') {
        toast('Snack créé : il est maintenant « en configuration ».');
        router.push(`/console/snacks/${slug}`);
      } else setStep(next);
    });

  const create = () =>
    start(async () => {
      setError(null);
      const res = await startSnack({ name, slug: effectiveSlug });
      if (!res.ok) return setError(res.error);
      toast('Brouillon créé : il est enregistré, tu peux le reprendre à tout moment.');
      router.replace(`/console/snacks/new?slug=${res.slug}`);
    });

  const sendInvite = (resend: boolean) =>
    start(async () => {
      setError(null);
      const res = resend ? await resendSnackManagerInvitation(slug!) : await inviteSnackManager(slug!, { email });
      if (!res.ok) return setError(res.error);
      markDone('manager');
      setInvite({ email: res.email, link: res.link, existing: res.existingAccount });
      toast(res.existingAccount ? 'Compte existant rattaché au snack.' : 'Invitation créée.');
    });

  const stepIndex = WIZARD_STEPS.indexOf(step);
  const reachable = (s: WizardStep) => Boolean(slug) && (completed.includes(s) || s === step || WIZARD_STEPS.indexOf(s) <= stepIndex);

  return (
    <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
      <ol className="flex gap-2 overflow-x-auto lg:flex-col lg:gap-1" aria-label="Étapes de la création">
        {WIZARD_STEPS.map((s, i) => {
          const done = completed.includes(s);
          const on = s === step;
          return (
            <li key={s}>
              <button
                type="button"
                disabled={!reachable(s)}
                onClick={() => goTo(s)}
                aria-current={on ? 'step' : undefined}
                className={cn('flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left transition', on ? 'bg-accent-soft text-accent' : 'hover:bg-ink/[0.05] disabled:opacity-50 disabled:hover:bg-transparent')}
              >
                <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-xs font-extrabold', done ? 'bg-ok text-white' : on ? 'bg-accent text-accent-fg' : 'bg-ink/10 text-muted')}>
                  {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : i + 1}
                </span>
                <span className="whitespace-nowrap text-[15px] font-bold">{STEP_INFO[s].title}</span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="space-y-6">
        <p className="text-sm text-muted">{STEP_INFO[step].hint}</p>

        {step === 'identity' && (
          <Card title="Le snack">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nom du snack" htmlFor="w-name">
                <Input id="w-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus disabled={Boolean(slug)} />
              </Field>
              <Field label="Adresse du site" hint={slug ? 'non modifiable' : '/fr/…'} htmlFor="w-slug" error={!slug && slugState.state === 'bad' ? slugState.message : null}>
                <Input id="w-slug" value={slug ?? effectiveSlug} onChange={(e) => (setSlugTouched(true), setSlugInput(slugify(e.target.value)))} maxLength={41} disabled={Boolean(slug)} />
              </Field>
            </div>
            {!slug && effectiveSlug && slugState.state === 'ok' && <p className="mt-3 text-sm font-semibold text-ok">Adresse disponible : /fr/{effectiveSlug}</p>}
            {!slug && slugState.state === 'checking' && <p className="mt-3 text-sm text-muted">Vérification…</p>}
          </Card>
        )}

        {step === 'contact' && (
          <Card title="Contact et langue">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Téléphone" htmlFor="w-phone"><Input id="w-phone" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} maxLength={30} inputMode="tel" /></Field>
              <Field label="Instagram" hint="@monsnack" htmlFor="w-insta"><Input id="w-insta" value={contact.instagram} onChange={(e) => setContact({ ...contact, instagram: e.target.value })} maxLength={40} /></Field>
              <Field label="Adresse du snack" htmlFor="w-addr"><Input id="w-addr" value={contact.address} onChange={(e) => setContact({ ...contact, address: e.target.value })} maxLength={160} /></Field>
              <Field label="Lien du plan (Google Maps)" hint="https://…" htmlFor="w-maps"><Input id="w-maps" value={contact.mapsUrl} onChange={(e) => setContact({ ...contact, mapsUrl: e.target.value })} maxLength={300} /></Field>
              <Field label="Langue par défaut" htmlFor="w-lang">
                <Select id="w-lang" value={contact.defaultLocale} onChange={(e) => setContact({ ...contact, defaultLocale: e.target.value === 'en' ? 'en' : 'fr' })}>
                  <option value="fr">Français</option>
                  <option value="en">Anglais</option>
                </Select>
              </Field>
              <Field label="Fuseau horaire" htmlFor="w-zone">
                <Select id="w-zone" value={contact.timezone} onChange={(e) => setContact({ ...contact, timezone: e.target.value })}>
                  {(ZONES.includes(contact.timezone) ? ZONES : [contact.timezone, ...ZONES]).map((z) => (
                    <option key={z} value={z}>{z}</option>
                  ))}
                </Select>
              </Field>
            </div>
          </Card>
        )}

        {step === 'template' && (
          <>
            <Card title="Point de départ de la carte" description={init.hasProducts ? 'La carte contient déjà des produits : le modèle ne sera pas appliqué une seconde fois.' : undefined}>
              <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Modèle de carte">
                {MENU_TEMPLATES.map((t) => (
                  <Choice key={t.key} active={menuTemplate === t.key} onClick={() => setMenuTemplate(t.key)} title={t.title} text={t.text} />
                ))}
              </div>
            </Card>
            <Card title="Gabarit de design" description="D’autres gabarits arrivent avec la refonte du design : le choix est déjà enregistré pour chaque snack.">
              <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Gabarit de design">
                {THEME_TEMPLATES.map((t) => (
                  <Choice key={t.key} active={themeTemplate === t.key} onClick={() => setThemeTemplate(t.key)} title={t.title} text={t.text} />
                ))}
              </div>
            </Card>
          </>
        )}

        {step === 'hours' && (
          <>
            <Card title="Horaires d’ouverture" description="Une plage par jour pour commencer (le gérant pourra en ajouter ensuite).">
              <ul className="space-y-2">
                {DAY_KEYS.map((d) => (
                  <li key={d} className="flex flex-wrap items-center gap-3">
                    <span className="w-24 font-semibold">{DAY_FR[d]}</span>
                    <Switch label={`Ouvert le ${DAY_FR[d]}`} checked={days[d].open} onChange={(v) => setDays({ ...days, [d]: { ...days[d], open: v } })} />
                    {days[d].open ? (
                      <span className="flex items-center gap-2">
                        <Input aria-label={`${DAY_FR[d]} ouverture`} type="time" value={days[d].from} onChange={(e) => setDays({ ...days, [d]: { ...days[d], from: e.target.value } })} className="w-32" />
                        <span aria-hidden>→</span>
                        <Input aria-label={`${DAY_FR[d]} fermeture`} type="time" value={days[d].to} onChange={(e) => setDays({ ...days, [d]: { ...days[d], to: e.target.value } })} className="w-32" />
                      </span>
                    ) : (
                      <span className="text-sm text-muted">Fermé</span>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Services et paiements">
              <div className="grid gap-4 sm:grid-cols-2">
                {([
                  ['takeaway', 'Commande à emporter'],
                  ['dineIn', 'Consommation sur place'],
                  ['counter', 'Paiement au comptoir'],
                  ['online', 'Paiement en ligne (Stripe)'],
                ] as const).map(([k, label]) => (
                  <label key={k} className="flex items-center justify-between gap-4 rounded-card border border-line bg-surface px-4 py-3 text-[15px] font-semibold">
                    {label}
                    <Switch label={label} checked={accept[k]} onChange={(v) => setAccept({ ...accept, [k]: v })} />
                  </label>
                ))}
                <Field label="Temps de préparation (minutes)" htmlFor="w-prep">
                  <Input id="w-prep" type="number" min={1} max={180} value={accept.prepMinutes} onChange={(e) => setAccept({ ...accept, prepMinutes: Math.max(1, Math.min(180, Math.floor(Number(e.target.value) || 1))) })} className="w-32" />
                </Field>
              </div>
              {accept.online && <p className="mt-3 text-sm text-muted">Le paiement en ligne nécessite que le snack connecte son compte Stripe avant la mise en ligne : le contrôle final le vérifie.</p>}
            </Card>
          </>
        )}

        {step === 'manager' && (
          <Card title="Gérant principal" description="Il reçoit un lien à usage unique pour choisir lui-même son mot de passe : aucun mot de passe n’est jamais créé ni affiché ici.">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-64 flex-1">
                <Field label="Adresse e-mail du gérant" htmlFor="w-mgr">
                  <Input id="w-mgr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} autoComplete="off" />
                </Field>
              </div>
              <Button onClick={() => sendInvite(false)} loading={pending} disabled={!email.includes('@')}>
                <MailPlus className="size-4" aria-hidden />
                {completed.includes('manager') ? 'Inviter à nouveau' : 'Inviter le gérant'}
              </Button>
              {completed.includes('manager') && !invite?.existing && (
                <Button variant="secondary" onClick={() => sendInvite(true)} loading={pending}>
                  <RefreshCw className="size-4" aria-hidden />
                  Renvoyer l’invitation
                </Button>
              )}
            </div>
            {invite && <InviteBox invite={invite} />}
            {!invite && completed.includes('manager') && <p className="mt-4 text-sm font-semibold text-ok">Un gérant est déjà rattaché à ce snack{email ? ` (${email})` : ''}.</p>}
          </Card>
        )}

        {step === 'review' && (
          <Card title="Vérification avant mise en ligne" description="Ces points se règlent ensuite depuis la fiche du snack. La mise en ligne reste ta décision.">
            {results ? <GoLivePanel results={results} /> : <p className="text-sm text-muted">Vérification en cours…</p>}
          </Card>
        )}

        {error && <p role="alert" className="rounded-card bg-danger-soft px-4 py-3 text-sm font-bold text-danger">{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>{stepIndex > 0 && slug && <Button variant="ghost" onClick={() => goTo(WIZARD_STEPS[stepIndex - 1]!)}>Retour</Button>}</div>
          {step === 'identity' && !slug && (
            <Button size="lg" loading={pending} disabled={!name.trim() || slugState.state !== 'ok'} onClick={create}>Créer le brouillon</Button>
          )}
          {step === 'identity' && slug && <Button size="lg" onClick={() => goTo('contact')}>Continuer</Button>}
          {step === 'contact' && <Button size="lg" loading={pending} onClick={() => submitStep('contact', contact, 'template')}>Enregistrer et continuer</Button>}
          {step === 'template' && <Button size="lg" loading={pending} onClick={() => submitStep('template', { menuTemplate, themeTemplate }, 'hours')}>Enregistrer et continuer</Button>}
          {step === 'hours' && (
            <Button
              size="lg"
              loading={pending}
              onClick={() =>
                submitStep(
                  'hours',
                  {
                    openingHours: Object.fromEntries(DAY_KEYS.map((d) => [d, days[d].open ? [[days[d].from, days[d].to]] : []])),
                    acceptTakeaway: accept.takeaway,
                    acceptDineIn: accept.dineIn,
                    payCounterEnabled: accept.counter,
                    payOnlineEnabled: accept.online,
                    prepMinutes: accept.prepMinutes,
                  },
                  'manager',
                )
              }
            >
              Enregistrer et continuer
            </Button>
          )}
          {step === 'manager' && <Button size="lg" loading={pending} disabled={!completed.includes('manager')} onClick={() => submitStep('manager', {}, 'review')}>Continuer</Button>}
          {step === 'review' && <Button size="lg" loading={pending} onClick={() => submitStep('review', {}, 'done')}>Terminer la création</Button>}
        </div>
      </div>
    </div>
  );
}

function Choice({ active, onClick, title, text }: { active: boolean; onClick: () => void; title: string; text: string }) {
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onClick} className={cn('relative rounded-card border-2 p-4 text-left transition', active ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-ink/30')}>
      <span className="block font-extrabold">{title}</span>
      <span className="mt-1 block text-sm leading-snug text-muted">{text}</span>
      {active && (
        <span className="absolute right-3 top-3 grid size-6 place-items-center rounded-full bg-accent text-accent-fg">
          <Check className="size-3.5" strokeWidth={3} aria-hidden />
        </span>
      )}
    </button>
  );
}

function InviteBox({ invite }: { invite: { email: string; link: string | null; existing: boolean } }) {
  const toast = useToast();
  if (invite.existing) return <p className="mt-4 rounded-card bg-ok-soft px-4 py-3 text-sm font-semibold text-ok">{invite.email} avait déjà un compte : il est rattaché à ce snack comme gérant, son mot de passe n’a pas changé.</p>;
  return (
    <div className="mt-4 space-y-2 rounded-card border border-line bg-bg p-4">
      <p className="text-sm font-bold">Lien d’invitation pour {invite.email}</p>
      <p className="text-sm text-muted">Valable 1 heure, utilisable une seule fois. L’envoi automatique par e-mail arrive : en attendant, transmets-le par un canal sûr (message privé, pas un groupe).</p>
      <div className="flex gap-2">
        <Input readOnly aria-label="Lien d’invitation" value={invite.link ?? ''} onFocus={(e) => e.currentTarget.select()} />
        <Button
          variant="secondary"
          onClick={async () => {
            if (!invite.link) return;
            try {
              await navigator.clipboard.writeText(invite.link);
              toast('Lien copié');
            } catch {
              toast('Copie impossible : sélectionne le lien et copie-le à la main.', 'error');
            }
          }}
        >
          <Copy className="size-4" aria-hidden />
          Copier
        </Button>
      </div>
    </div>
  );
}
