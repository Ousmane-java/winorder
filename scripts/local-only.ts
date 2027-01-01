/**
 * Les scripts de test créent et effacent des données : ils ne doivent jamais
 * tourner sur la base en ligne. À importer en premier dans chacun d’eux.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';

if (url && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  console.error('Arrêt : ce script ne tourne que sur une base locale, pas sur la base en ligne.');
  process.exit(1);
}
