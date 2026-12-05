// Découpage du grand titre de l'accueil (fonction pure, testée par scripts/check-design.ts).

/**
 * Coupe un titre libre en « début » + « mot en italique ». Le gérant peut choisir le mot en l'entourant d'étoiles (*mot*) ;
 * sinon, c'est le dernier mot (ponctuation comprise). Un titre d'un seul mot est entièrement en italique.
 */
export function splitTitle(raw: string): { pre: string; em: string; post: string } {
  const text = raw.replace(/\s+/g, ' ').trim();
  const marked = text.match(/^(.*?)\*([^*]+)\*(.*)$/);
  if (marked) return { pre: marked[1]!, em: marked[2]!.trim(), post: marked[3]! };
  const parts = text.split(' ');
  if (parts.length === 1) return { pre: '', em: text, post: '' };
  const n = parts.length >= 5 ? 2 : 1;
  return { pre: parts.slice(0, -n).join(' ') + ' ', em: parts.slice(-n).join(' '), post: '' };
}
