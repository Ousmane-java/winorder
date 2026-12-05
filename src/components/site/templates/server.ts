import type { ComponentType } from 'react';
import type { Locale } from '@/i18n/config';
import type { Dict } from '@/i18n/dictionaries';
import type { SiteData } from '@/lib/data/site';
import type { PublicTenant } from '@/lib/data/tenant';
import { resolveTemplate, type TemplateKey } from '@/lib/design/templates';
import { MaisonCartBar } from './maison/cart-bar';
import { MaisonFooter } from './maison/footer';
import { MaisonHeader } from './maison/header';
import { MaisonHome } from './maison/home';

/**
 * Registre des gabarits, côté serveur : ce que chaque gabarit fournit pour composer une page de snack.
 * Un gabarit pas encore construit (ou inconnu) retombe TOUJOURS sur « maison » (voir resolveTemplate).
 * Les gabarits « street » et « bistro » partagent les composants de « maison » et s'en distinguent par leurs
 * jetons et leurs variantes de sections (voir TemplateVariants dans src/lib/design/templates.ts).
 * Pour en ajouter un : voir docs/DESIGN.md.
 */
export type ServerKit = {
  Header: ComponentType<{ tenant: PublicTenant; locale: Locale }>;
  Home: ComponentType<{ data: SiteData; locale: Locale }>;
  Footer: ComponentType<{ tenant: PublicTenant; dict: Dict; locale: Locale }>;
  CartBar: ComponentType;
};

const MAISON: ServerKit = { Header: MaisonHeader, Home: MaisonHome, Footer: MaisonFooter, CartBar: MaisonCartBar };

const KITS: Partial<Record<TemplateKey, ServerKit>> = { maison: MAISON };

export function getServerKit(template: unknown): ServerKit {
  return KITS[resolveTemplate(template)] ?? MAISON;
}
