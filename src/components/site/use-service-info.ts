'use client';

import { useEffect, useState } from 'react';
import type { ServiceInfo } from '@/lib/data/service-info';

/** État du snack (ouvert / fermé / pause) et délai de retrait, rafraîchis toutes les 30 secondes. */
export function useServiceInfo(slug: string): ServiceInfo | null {
  const [info, setInfo] = useState<ServiceInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/service/${encodeURIComponent(slug)}`, { cache: 'no-store' });
        if (res.ok && !cancelled) setInfo((await res.json()) as ServiceInfo);
      } catch {
        // hors ligne : on garde la dernière valeur connue
      }
    };
    void load();
    const timer = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [slug]);

  return info;
}
