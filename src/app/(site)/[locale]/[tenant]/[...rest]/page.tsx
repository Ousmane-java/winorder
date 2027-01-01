import { notFound } from 'next/navigation';

/** Toute adresse inconnue sous un snack affiche SA page « introuvable » (avec son nom et son icône d'onglet). */
export default function UnknownTenantPath(): never {
  notFound();
}
