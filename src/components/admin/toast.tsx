'use client';

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

type ToastKind = 'ok' | 'error';
type ToastFn = (message: string, kind?: ToastKind) => void;

const ToastContext = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; kind: ToastKind; id: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback<ToastFn>((message, kind = 'ok') => {
    setToast({ message, kind, id: Date.now() });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), kind === 'error' ? 5000 : 2400);
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      {toast && (
        <div
          key={toast.id}
          role="status"
          className={cn(
            'anim-sheet fixed bottom-5 left-1/2 z-[60] flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-full px-5 py-3 text-sm font-bold shadow-xl',
            toast.kind === 'ok' ? 'bg-ink text-bg' : 'bg-danger text-white',
          )}
        >
          {toast.kind === 'ok' ? <Check className="size-4" aria-hidden /> : <AlertCircle className="size-4" aria-hidden />}
          {toast.message}
        </div>
      )}
    </ToastContext>
  );
}
