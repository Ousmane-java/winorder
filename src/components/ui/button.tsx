import type { ButtonHTMLAttributes, ReactNode } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft' | 'dark';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:brightness-95 shadow-sm',
  secondary: 'bg-surface text-ink border border-line hover:bg-ink/[0.04]',
  ghost: 'text-ink hover:bg-ink/[0.06]',
  danger: 'bg-danger text-white hover:brightness-95',
  soft: 'bg-accent-soft text-accent hover:brightness-95',
  dark: 'bg-ink text-bg hover:opacity-90',
};

const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-sm gap-1.5',
  md: 'h-11 px-5 text-[15px] gap-2',
  lg: 'h-14 px-6 text-base gap-2.5',
};

export function buttonClasses(variant: Variant = 'primary', size: Size = 'md', full = false) {
  return cn(
    'inline-flex select-none items-center justify-center rounded-btn font-semibold transition',
    'active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45',
    VARIANTS[variant],
    SIZES[size],
    full && 'w-full',
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  full?: boolean;
  loading?: boolean;
};

export function Button({ variant, size, full, loading, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cn(buttonClasses(variant, size, full), className)}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant,
  size,
  full,
  className,
  children,
  prefetch,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  full?: boolean;
  className?: string;
  children: ReactNode;
  prefetch?: boolean;
}) {
  return (
    <Link href={href} prefetch={prefetch} className={cn(buttonClasses(variant, size, full), className)}>
      {children}
    </Link>
  );
}
