/**
 * SECOURS : retire tous les appareils de double authentification d'un compte (téléphone perdu, y compris le tien).
 * À lancer seulement par le propriétaire de la plateforme, avec la clé de service, après avoir vérifié l'identité.
 *
 *   npx tsx --env-file=.env.local scripts/mfa-reset.ts <e-mail> --confirm
 *
 * Contre la base de PRODUCTION : lancer avec les variables de production (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
 * dans l'environnement du terminal, jamais dans un fichier versionné. L'opération est écrite dans le journal d'activité.
 */
import { createClient } from '@supabase/supabase-js';

async function main() {
  const [email, flag] = process.argv.slice(2);
  if (!email || flag !== '--confirm') {
    console.error('Usage : npx tsx --env-file=.env.local scripts/mfa-reset.ts <e-mail> --confirm');
    process.exit(1);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont nécessaires.');
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  console.log(`Base : ${new URL(url).host}`);

  const users = await admin.auth.admin.listUsers({ perPage: 1000 });
  const user = users.data?.users.find((u) => u.email?.toLowerCase() === email.trim().toLowerCase());
  if (!user) throw new Error(`Aucun compte avec l'adresse ${email}.`);
  const { data } = await admin.auth.admin.mfa.listFactors({ userId: user.id });
  let removed = 0;
  for (const f of data?.factors ?? []) {
    const res = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: user.id });
    if (res.error) throw new Error(`Retrait impossible : ${res.error.message}`);
    removed++;
  }
  await admin.from('audit_log').insert({ actor_email: 'script mfa-reset', action: 'auth.mfa_reset_by_operator', details: { target: user.email ?? user.id, removed, via: 'script' } });
  console.log(`${removed} appareil(s) retiré(s) pour ${user.email}. Le compte peut se connecter avec son mot de passe et réactiver la double authentification.`);
}

main().catch((e) => {
  console.error('ÉCHEC :', e instanceof Error ? e.message : e);
  process.exit(1);
});
