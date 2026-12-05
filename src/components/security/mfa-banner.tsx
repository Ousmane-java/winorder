import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { getAssurance, type Role } from '@/lib/auth';

/**
 * Bandeau du gérant : recommande la double authentification tant qu'elle n'est pas activée.
 * (Les opérateurs y sont obligés, les gérants d'un snack qui l'exige sont redirigés avant même d'arriver ici.)
 */
export async function MfaBanner({ role }: { role: Role }) {
  if (role !== 'manager') return null;
  const a = await getAssurance();
  if (a.hasVerifiedFactor) return null;
  return (
    <div role="note" className="mb-6 flex flex-wrap items-center gap-3 rounded-card border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
      <ShieldAlert className="size-5 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 font-semibold">
        Protège ton snack : active la double authentification. Même si ton mot de passe est volé, personne ne pourra entrer sans ton téléphone.
      </p>
      <Link href="/account" className="rounded-full bg-warn px-4 py-2 font-bold text-white transition hover:brightness-95">
        L’activer (2 minutes)
      </Link>
    </div>
  );
}
