'use client';

import { getDesignDict, type DesignDict } from '@/i18n/design';
import { useSite } from '../../site-context';

/** Textes du design (allergènes, états, fiche) dans la langue du visiteur. */
export function useDesign(): DesignDict {
  return getDesignDict(useSite().locale);
}
