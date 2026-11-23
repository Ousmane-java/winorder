import { richParts } from '@/lib/marketing/dictionary';

/** Affiche un texte du dictionnaire avec ses **gras** et *italiques* (bronze dans les titres). */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {richParts(text).map((p, i) =>
        p.k === 'b' ? (
          <strong key={i} className="font-semibold text-mk-ink">
            {p.t}
          </strong>
        ) : p.k === 'i' ? (
          <em key={i}>{p.t}</em>
        ) : (
          <span key={i}>{p.t}</span>
        ),
      )}
    </>
  );
}
