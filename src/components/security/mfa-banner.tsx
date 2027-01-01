import { getAssurance, type Role } from '@/lib/auth';
import { MfaBannerCard } from './mfa-banner-card';

/**
 * Bandeau du gérant : recommande la double authentification tant qu'elle n'est pas activée.
 * (Les opérateurs y sont obligés, les gérants d'un snack qui l'exige sont redirigés avant même d'arriver ici.)
 */
export async function MfaBanner({ role, slug }: { role: Role; slug: string }) {
  if (role !== 'manager') return null;
  const a = await getAssurance();
  if (a.hasVerifiedFactor) return null;
  return <MfaBannerCard href={`/account?espace=${slug}`} />;
}
