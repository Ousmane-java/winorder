'use client';

import { useState } from 'react';
import { Check, Copy, Download, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Copier le lien, télécharger le QR code en SVG (imprimable en grand sans perte), imprimer l'affiche. */
export function ShareActions({ url, svg, filename }: { url: string; svg: string; filename: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <Button
        variant="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          } catch {
            window.prompt('Copiez ce lien :', url);
          }
        }}
      >
        {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        {copied ? 'Lien copié' : 'Copier le lien'}
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          const blob = new Blob([svg], { type: 'image/svg+xml' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = filename;
          a.click();
          URL.revokeObjectURL(a.href);
        }}
      >
        <Download className="size-4" aria-hidden />
        Télécharger le QR code
      </Button>
      <Button variant="secondary" onClick={() => window.print()}>
        <Printer className="size-4" aria-hidden />
        Imprimer l’affiche
      </Button>
    </div>
  );
}
