import { redirect } from 'next/navigation';

/** La création d'un snack se fait maintenant dans l'assistant de la console (reprise possible, gérant invité, contrôle avant mise en ligne). */
export default function NewTenantRedirect() {
  redirect('/console/restaurants/new');
}
