import type { Metadata } from 'next';
import { ForgotForm } from '@/components/auth-forms';
import { AuthShell } from '@/components/auth-shell';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Mot de passe oublié' };

export default function ForgotPage() {
  return (
    <AuthShell title="Mot de passe oublié ?">
      <ForgotForm />
    </AuthShell>
  );
}
