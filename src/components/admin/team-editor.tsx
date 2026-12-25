'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, KeyRound, Trash2, UserPlus } from 'lucide-react';
import { addMember, removeMember, resetMemberPassword, setMemberRole } from '@/app/actions/admin/team';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Card } from './ui';
import { useToast } from './toast';

export type Member = { userId: string; email: string; role: 'manager' | 'staff' };

const ROLE_LABEL = { manager: 'Gérant', staff: 'Équipe (écran de service)' } as const;

function generatePassword(): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint32Array(14));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export function TeamEditor({ slug, members, viewerRole, selfId }: { slug: string; members: Member[]; viewerRole: 'operator' | 'manager' | 'staff'; selfId: string }) {
  const isOperator = viewerRole === 'operator';
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'manager' | 'staff'>('staff');
  const [show, setShow] = useState(false);
  const [issued, setIssued] = useState<{ email: string; password: string } | null>(null);

  const add = () =>
    start(async () => {
      const res = await addMember(slug, { email, password, role: isOperator ? role : 'staff' });
      if (!res.ok) return toast(res.error, 'error');
      toast('Membre ajouté — transmets-lui son mot de passe');
      setEmail('');
      setPassword('');
      router.refresh();
    });

  return (
    <div className="space-y-6">
      {issued && (
        <div role="status" className="rounded-card border border-ok/30 bg-ok-soft p-5">
          <p className="font-bold">Nouveau mot de passe pour {issued.email}</p>
          <p className="mt-1 text-sm text-muted">Transmets-le à la personne : il ne sera plus affichable. Elle devra le changer à sa prochaine connexion.</p>
          <p className="mt-3 select-all rounded-[10px] bg-surface px-4 py-3 font-mono text-lg font-bold tracking-wide">{issued.password}</p>
          <button type="button" onClick={() => setIssued(null)} className="mt-3 text-sm font-bold text-accent hover:underline">J’ai noté le mot de passe</button>
        </div>
      )}
      <Card title="Comptes du snack" description="Le gérant gère produits, prix et horaires. L’équipe n’a accès qu’à l’écran de service." padded={false}>
        {members.length === 0 ? (
          <p className="p-5 text-sm text-muted">Aucun compte rattaché à ce snack pour l’instant.</p>
        ) : (
          <ul className="divide-y divide-line">
            {members.map((m) => (
              <li key={m.userId} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <span className="min-w-0 flex-1 basis-full break-all font-semibold sm:basis-0">{m.email}</span>
                {isOperator ? (
                  <Select
                    aria-label={`Rôle de ${m.email}`}
                    value={m.role}
                    disabled={pending}
                    onChange={(e) =>
                      start(async () => {
                        const res = await setMemberRole(slug, m.userId, e.target.value as 'manager' | 'staff');
                        if (!res.ok) return toast(res.error, 'error');
                        toast('Rôle modifié');
                        router.refresh();
                      })
                    }
                    className="w-56"
                  >
                    <option value="manager">{ROLE_LABEL.manager}</option>
                    <option value="staff">{ROLE_LABEL.staff}</option>
                  </Select>
                ) : (
                  <span className="rounded-full bg-ink/[0.06] px-3 py-1 text-sm font-semibold">{m.userId === selfId ? 'Toi · ' : ''}{ROLE_LABEL[m.role]}</span>
                )}
                {(isOperator || (m.role === 'staff' && m.userId !== selfId)) && (
                  <>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        if (!window.confirm(`Générer un nouveau mot de passe pour ${m.email} ? L’ancien ne fonctionnera plus.`)) return;
                        start(async () => {
                          const res = await resetMemberPassword(slug, m.userId);
                          if (!res.ok) return toast(res.error, 'error');
                          setIssued({ email: m.email, password: res.password });
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-bold transition hover:border-ink/30"
                    >
                      <KeyRound className="size-3.5" aria-hidden />
                      Nouveau mot de passe
                    </button>
                    <button
                      type="button"
                      aria-label={`Retirer ${m.email}`}
                      onClick={() => {
                        if (!window.confirm(`Retirer l’accès de ${m.email} ?`)) return;
                        start(async () => {
                          const res = await removeMember(slug, m.userId);
                          if (!res.ok) return toast(res.error, 'error');
                          toast('Accès retiré');
                          router.refresh();
                        });
                      }}
                      className="grid size-10 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Ajouter un compte" description="Crée l’accès, puis transmets l’adresse e-mail et le mot de passe à la personne.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Adresse e-mail" htmlFor="m-email">
            <Input id="m-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Rôle" htmlFor="m-role">
            <Select id="m-role" value={isOperator ? role : 'staff'} disabled={!isOperator} onChange={(e) => setRole(e.target.value as 'manager' | 'staff')}>
              <option value="staff">{ROLE_LABEL.staff}</option>
              {isOperator && <option value="manager">{ROLE_LABEL.manager}</option>}
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Mot de passe" hint="10 caractères minimum" htmlFor="m-pass">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input id="m-pass" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className="pr-11" />
                  <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Masquer' : 'Afficher'} className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-ink">
                    {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                  </button>
                </div>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setPassword(generatePassword());
                    setShow(true);
                  }}
                >
                  <KeyRound className="size-4" aria-hidden />
                  Générer
                </Button>
              </div>
            </Field>
          </div>
        </div>
        <div className="mt-5">
          <Button onClick={add} loading={pending} disabled={!email || password.length < 10}>
            <UserPlus className="size-4" aria-hidden />
            Ajouter le compte
          </Button>
        </div>
      </Card>
    </div>
  );
}
