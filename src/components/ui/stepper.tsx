'use client';

import { Minus, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Stepper({
  value,
  onChange,
  min = 1,
  max = 50,
  label,
  compact,
  removeAtMin,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label: string;
  compact?: boolean;
  /** au minimum, le bouton "moins" devient une corbeille (supprime la ligne) */
  removeAtMin?: boolean;
}) {
  const size = compact ? 'size-8' : 'size-10';
  const atMin = value <= min;
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-line bg-surface p-0.5" role="group" aria-label={label}>
      <button
        type="button"
        onClick={() => onChange(value - 1)}
        disabled={atMin && !removeAtMin}
        aria-label="−"
        className={cn(size, 'grid place-items-center rounded-full text-ink transition hover:bg-ink/[0.07] disabled:opacity-35')}
      >
        {atMin && removeAtMin ? <Trash2 className="size-4 text-danger" aria-hidden /> : <Minus className="size-4" aria-hidden />}
      </button>
      <span className="min-w-6 text-center text-[15px] font-bold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
        aria-label="+"
        className={cn(size, 'grid place-items-center rounded-full text-ink transition hover:bg-ink/[0.07] disabled:opacity-35')}
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
