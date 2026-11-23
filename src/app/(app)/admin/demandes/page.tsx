import { redirect } from 'next/navigation';

/** Les demandes de démo vivent maintenant dans la console de la plateforme. */
/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export default function OldLeadsPage() {
  redirect('/console/demandes');
}
