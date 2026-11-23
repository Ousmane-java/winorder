'use client';

import { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { uploadImage } from '@/app/actions/admin/catalog';
import { cn } from '@/lib/utils';
import { ItemImage } from '@/components/site/item-image';
import type { Visual } from '@/lib/visuals';
import { useToast } from './toast';

/** Réduit l'image dans le navigateur (1400 px max, WebP) : envoi rapide et site léger. */
async function shrink(file: File): Promise<File> {
  if (file.type === 'image/png' && file.size < 150_000) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
  return blob ? new File([blob], 'image.webp', { type: 'image/webp' }) : file;
}

export function ImageUpload({
  slug,
  value,
  onChange,
  label,
  hint,
  className,
  aspect = 'aspect-[4/3]',
}: {
  slug: string;
  value: string | null;
  onChange: (url: string | null) => void;
  label: string;
  hint?: string;
  className?: string;
  aspect?: string;
}) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const small = await shrink(file);
      const fd = new FormData();
      fd.set('file', small);
      const res = await uploadImage(slug, fd);
      if (res.ok) onChange(res.url);
      else toast(res.error, 'error');
    } catch {
      toast('Impossible de lire cette image.', 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className={className}>
      <p className="mb-1.5 text-sm font-semibold">
        {label}
        {hint && <span className="ml-2 text-xs font-normal text-muted">{hint}</span>}
      </p>
      <div className={cn('relative overflow-hidden rounded-card border border-dashed border-line bg-bg', aspect)}>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- aperçu d'une image du stockage
          <img src={value} alt="" className="size-full object-cover" />
        ) : (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="flex size-full flex-col items-center justify-center gap-2 text-sm font-semibold text-muted transition hover:text-ink"
          >
            <ImagePlus className="size-6" aria-hidden />
            Ajouter une image
          </button>
        )}
        {busy && (
          <div className="absolute inset-0 grid place-items-center bg-surface/70">
            <Loader2 className="size-6 animate-spin" aria-label="Envoi en cours" />
          </div>
        )}
      </div>
      {value && (
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={() => input.current?.click()} className="rounded-full border border-line px-3.5 py-1.5 text-sm font-bold transition hover:border-ink/30">
            Remplacer
          </button>
          <button type="button" onClick={() => onChange(null)} className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-bold text-muted transition hover:bg-danger-soft hover:text-danger">
            <Trash2 className="size-3.5" aria-hidden />
            Retirer
          </button>
        </div>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

/** Petite vignette cliquable (sauce, supplément, catégorie) : photo envoyée, ou illustration en attendant. */
export function ThumbUpload({
  slug,
  value,
  onChange,
  visual,
  label,
  size = 'size-12',
}: {
  slug: string;
  value: string | null;
  onChange: (url: string | null) => void;
  visual: Visual;
  label: string;
  size?: string;
}) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set('file', await shrink(file));
      const res = await uploadImage(slug, fd);
      if (res.ok) onChange(res.url);
      else toast(res.error, 'error');
    } catch {
      toast('Impossible de lire cette image.', 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className={cn('group relative shrink-0', size)}>
      <button
        type="button"
        onClick={() => input.current?.click()}
        aria-label={value ? `Remplacer la photo : ${label}` : `Ajouter une photo : ${label}`}
        title={value ? 'Remplacer la photo' : 'Ajouter une photo (sinon une illustration est affichée)'}
        className="relative block size-full overflow-hidden rounded-[10px] ring-1 ring-line transition hover:ring-2 hover:ring-accent"
      >
        <ItemImage src={value} visual={visual} className="size-full" />
        <span className="absolute inset-0 grid place-items-center bg-ink/55 text-bg opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100">
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
        </span>
      </button>
      {value && (
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label={`Retirer la photo : ${label}`}
          className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-ink text-bg opacity-0 shadow transition group-hover:opacity-100 focus-visible:opacity-100"
        >
          <Trash2 className="size-3" aria-hidden />
        </button>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
