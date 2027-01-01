import { connection } from 'next/server';
import { assertOperator } from '@/lib/auth';
import { buildMenuTemplateCsv } from '@/lib/import/menu';

/** Modèle de fichier de carte à remplir (CSV avec séparateur « ; », ouvert directement par Excel). Réservé à l'opérateur. */
export async function GET() {
  await connection();
  try {
    await assertOperator();
  } catch {
    return new Response('Introuvable', { status: 404 });
  }
  return new Response(buildMenuTemplateCsv(), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="modele-carte-winorder.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
