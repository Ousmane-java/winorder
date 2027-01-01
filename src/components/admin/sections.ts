import { LayoutDashboard, Palette, ReceiptText, Settings, UtensilsCrossed, type LucideIcon } from 'lucide-react';

export type AdminTab = { href: string; label: string; also?: string[] };
export type AdminSection = { key: string; label: string; icon: LucideIcon; href: string; tabs: AdminTab[]; also?: string[] };

/**
 * L’espace d’un snack tient en cinq entrées de menu ; les autres pages sont des onglets à l’intérieur.
 * Le menu et les onglets lisent cette seule liste : une page ajoutée ici apparaît au bon endroit.
 */
export function adminSections(slug: string, operator: boolean): AdminSection[] {
  const base = `/admin/${slug}`;
  return [
    // « mise en ligne » n’est plus une entrée : on y arrive depuis l’accueil, tant que le site n’est pas en ligne
    { key: 'home', label: operator ? 'Vue d’ensemble' : 'Accueil', icon: LayoutDashboard, href: base, tabs: [], also: [`${base}/mise-en-ligne`] },
    {
      key: 'orders',
      label: 'Commandes',
      icon: ReceiptText,
      href: `${base}/orders`,
      tabs: [
        { href: `${base}/orders`, label: 'Liste' },
        { href: `${base}/service-report`, label: 'Chiffres', also: [`${base}/reports`] },
      ],
    },
    {
      key: 'menu',
      label: operator ? 'La carte' : 'Ma carte',
      icon: UtensilsCrossed,
      href: `${base}/catalog`,
      tabs: [
        { href: `${base}/catalog`, label: 'Produits et choix' },
        { href: `${base}/promos`, label: 'Codes promo' },
      ],
    },
    {
      key: 'site',
      label: operator ? 'Le site' : 'Mon site',
      icon: Palette,
      href: `${base}/site`,
      tabs: [
        { href: `${base}/site`, label: 'Apparence' },
        { href: `${base}/announcements`, label: 'Annonces' },
        { href: `${base}/share`, label: 'QR code' },
      ],
    },
    {
      key: 'settings',
      label: 'Réglages',
      icon: Settings,
      href: `${base}/settings`,
      tabs: [
        { href: `${base}/settings`, label: 'Horaires et commandes' },
        { href: `${base}/team`, label: 'Équipe' },
        { href: `${base}/connections`, label: 'Paiement et domaine' },
        { href: `${base}/legal`, label: 'Infos légales' },
      ],
    },
  ];
}

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export const isTabActive = (pathname: string, tab: AdminTab) => [tab.href, ...(tab.also ?? [])].some((h) => under(pathname, h));

export function isSectionActive(pathname: string, section: AdminSection) {
  if (section.tabs.length === 0) return pathname === section.href || (section.also ?? []).some((h) => under(pathname, h));
  return section.tabs.some((t) => isTabActive(pathname, t));
}
