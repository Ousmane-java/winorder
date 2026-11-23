import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { requireOperator } from '@/lib/auth';
import { loadUsers } from '@/lib/data/platform';
import { Badge } from '@/components/ui/field';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { UserActions } from '@/components/console/user-actions';
import { ago } from '@/components/console/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Utilisateurs' };

export default function UsersPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Users />
    </Suspense>
  );
}

async function Users() {
  const [me, users] = await Promise.all([requireOperator(), loadUsers()]);
  return (
    <>
      <PageHeader title="Utilisateurs" description="Tous les comptes de la plateforme : qui a accès à quoi, dernière connexion, et ce que tu peux faire." />
      <Card padded={false}>
        <ul className="divide-y divide-line">
          {users.map((u) => (
            <li key={u.id} className="space-y-2 px-5 py-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{u.email}</span>
                  <span className="text-xs text-muted">créé {ago(u.createdAt)} · dernière connexion {u.lastSignInAt ? ago(u.lastSignInAt) : 'jamais'}</span>
                </span>
                {u.isOperator && <Badge tone="accent">Opérateur</Badge>}
                {u.banned && <Badge tone="danger">Suspendu</Badge>}
              </div>
              {u.memberships.length > 0 && (
                <p className="flex flex-wrap gap-1.5 text-sm">
                  {u.memberships.map((m) => (
                    <Link key={m.slug + m.role} href={'/console/snacks/' + m.slug} className="rounded-full bg-ink/[0.06] px-2.5 py-1 text-xs font-semibold hover:bg-ink/[0.1]">
                      {m.tenant} · {m.role === 'manager' ? 'gérant' : 'équipe'}
                    </Link>
                  ))}
                </p>
              )}
              <UserActions id={u.id} email={u.email} isOperator={u.isOperator} banned={u.banned} isSelf={u.id === me.id} />
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
