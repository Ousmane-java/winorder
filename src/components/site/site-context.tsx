'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { siteBasePath } from '@/lib/domains/paths';
import type { Locale, Localized } from '@/i18n/config';
import type { DeliveryLink } from '@/lib/data/delivery';
import type { TemplateKey } from '@/lib/design/templates';
import type { ServiceInfo } from '@/lib/data/service-info';
import { useServiceInfo } from './use-service-info';
import type { Dict } from '@/i18n/dictionaries';
import { defaultSelections, findProduct, priceLine } from '@/lib/catalog/pricing';
import type { Catalog, CatalogProduct, LineConfig, PricedLine } from '@/lib/catalog/types';
import { cartStore, modeStore, proposedStore, type CartLine, type OrderMode } from '@/lib/cart-store';
import { classifyReorder, tableStore } from '@/lib/order-history';

export type ClientTenant = {
  slug: string;
  name: string;
  /** gabarit d'affichage du site (voir src/lib/design/templates.ts) */
  template: TemplateKey;
  timezone: string;
  phone: string | null;
  address: string | null;
  mapsUrl: string | null;
  instagram: string | null;
  logoUrl: string | null;
  minOrderCents: number;
  acceptTakeaway: boolean;
  acceptDineIn: boolean;
  payCounterEnabled: boolean;
  payOnlineEnabled: boolean;
  preorderCounterAllowed: boolean;
  isDemo: boolean;
  deliveryLinks: DeliveryLink[];
  cartMessage: Localized | null;
  /** commander pour plus tard (créneaux) */
  scheduleEnabled: boolean;
  /** numéro de table pour « sur place » */
  tableMode: 'off' | 'optional' | 'required';
};

export type { CartLine, OrderMode };

export type PricedCartLine = CartLine & { priced: PricedLine; product: CatalogProduct; /** ne respecte plus les règles de la carte (changées depuis l'ajout) : à corriger avant de commander */ invalid: boolean };

export type UpsellOrigin = { productId: string; isMenu: boolean };

type ProductView = { productId: string; lineId?: string; /** ouvert depuis les suggestions : à l'ajout, on revient aux suggestions restantes du produit d'origine */ fromUpsell?: UpsellOrigin } | null;

type SiteContextValue = {
  locale: Locale;
  dict: Dict;
  tenant: ClientTenant;
  catalog: Catalog;
  lines: PricedCartLine[];
  count: number;
  /** nombre d'articles du panier qui ne respectent plus les règles de la carte */
  invalidCount: number;
  subtotalCents: number;
  hydrated: boolean;
  notice: 'removed' | null;
  bump: number;
  toast: string | null;
  addLine: (config: LineConfig) => string;
  /** Remet les lignes d'une ancienne commande dans le panier ; compte ce qui est ajouté, à corriger ou disparu de la carte. */
  reorderLines: (configs: LineConfig[]) => { added: number; fix: number; missing: number };
  updateLine: (id: string, config: LineConfig) => void;
  removeLine: (id: string) => void;
  setQuantity: (id: string, quantity: number) => void;
  quickAdd: (product: CatalogProduct) => void;
  clearCart: () => void;
  dismissNotice: () => void;
  productView: ProductView;
  openProduct: (productId: string, lineId?: string, fromUpsell?: UpsellOrigin) => void;
  closeProduct: () => void;
  cartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  /** Mode choisi (sur place / à emporter) ; null tant que le client n'a pas choisi. */
  mode: OrderMode | null;
  setMode: (mode: OrderMode) => void;
  chooserOpen: boolean;
  openChooser: () => void;
  closeChooser: () => void;
  /** Le client a choisi sur place / à emporter : on l'enregistre, puis on poursuit ce qu'il voulait faire (ouvrir un produit…). */
  chooseMode: (mode: OrderMode) => void;
  /** État du snack (ouvert / fermé / pause + raison), connu dès l'arrivée sur le site ; null le temps de le charger. */
  service: ServiceInfo | null;
  /** Vrai quand on ne peut pas commander (pause ou fermeture) : on le dit au client avant qu'il remplisse un panier. */
  orderingBlocked: boolean;
  blockedOpen: boolean;
  closeBlocked: () => void;
  /** Clic sur « Je passe ma commande » : propose sur place / à emporter / livraison. */
  startOrder: () => void;
  goToMenu: () => void;
  href: (path?: string) => string;
};

const SiteContext = createContext<SiteContextValue | null>(null);

export function useSite(): SiteContextValue {
  const ctx = useContext(SiteContext);
  if (!ctx) throw new Error('useSite doit être utilisé dans <SiteProvider>');
  return ctx;
}

const NO_LINES: CartLine[] = [];
const subscribeNothing = () => () => {};

function configKey(c: LineConfig): string {
  const sel = Object.keys(c.selections)
    .sort()
    .map((g) => [g, (c.selections[g] ?? []).map((s) => `${s.optionId}x${s.qty}`).join(',')]);
  return JSON.stringify([c.productId, c.isMenu, sel, [...c.removed].sort(), c.note.trim()]);
}

export function SiteProvider({
  locale,
  dict,
  tenant,
  catalog,
  children,
}: {
  locale: Locale;
  dict: Dict;
  tenant: ClientTenant;
  catalog: Catalog;
  children: ReactNode;
}) {
  // Le panier et le mode vivent dans un magasin unique (voir persisted-store.ts) : toutes les pages ouvertes
  // (accueil, caisse, suivi…) lisent et modifient la même copie, jamais une copie périmée gardée en mémoire.
  const slug = tenant.slug;
  const cart = useSyncExternalStore(
    cartStore.subscribe,
    () => cartStore.get(slug),
    () => NO_LINES,
  );
  const savedMode = useSyncExternalStore(
    modeStore.subscribe,
    () => modeStore.get(slug),
    () => null,
  );
  const hydrated = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const [bump, setBump] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [productView, setProductView] = useState<ProductView>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [blockedOpen, setBlockedOpen] = useState(false);
  const pendingRef = useRef<(() => void) | null>(null);
  const service = useServiceInfo(tenant.slug);
  // fermé mais commande à l'avance possible : on laisse commander
  const orderingBlocked = service !== null && service.state !== 'open' && !service.preorder;
  const router = useRouter();
  // Sur le domaine du snack, l'adresse visible est /fr/checkout (sans le nom interne du snack) : les liens gardent cette forme courte.
  const visiblePath = useSyncExternalStore(subscribeNothing, () => window.location.pathname, () => '');
  const siteBase = siteBasePath(locale, tenant.slug, visiblePath);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mode: OrderMode | null =
    (savedMode === 'dine_in' && tenant.acceptDineIn) || (savedMode === 'takeaway' && tenant.acceptTakeaway) ? savedMode : null;

  // Lignes du panier que CETTE page sait afficher. Une ligne qu'elle ne reconnaît pas n'est JAMAIS
  // supprimée automatiquement : la page peut simplement avoir une ancienne copie de la carte (Next garde les pages précédentes
  // en mémoire). Elle est ignorée tant que la carte n'est pas rechargée, et le client choisit de la retirer (bouton « OK »).
  const { lines, hiddenIds } = useMemo(() => {
    const ok: PricedCartLine[] = [];
    const hidden: string[] = [];
    for (const l of cart) {
      const product = l.config ? findProduct(catalog, l.config.productId) : undefined;
      const priced = product ? priceLine(catalog, l.config) : null;
      // un produit connu reste TOUJOURS dans le panier, même si une règle a changé depuis (il est alors marqué « à corriger ») ;
      // seul un produit que cette page ne connaît pas du tout est mis de côté
      if (product && priced) ok.push({ ...l, product, priced, invalid: priced.errors.length > 0 });
      else hidden.push(l.id);
    }
    return { lines: ok, hiddenIds: hidden };
  }, [cart, catalog]);
  const notice: 'removed' | null = hydrated && hiddenIds.length > 0 ? 'removed' : null;

  // Panier vide (commande passée, ou tout retiré) : la prochaine commande repart de zéro, les suggestions seront reproposées une fois
  useEffect(() => {
    if (hydrated && cart.length === 0) proposedStore.update(slug, (prev) => (prev.length === 0 ? prev : []));
  }, [hydrated, cart.length, slug]);

  // Carte probablement périmée (le panier contient des articles que cette page ne connaît pas) : on la recharge une fois.
  const refreshedAt = useRef(0);
  useEffect(() => {
    if (!hydrated || lines.length > 0 || cart.length === 0) return;
    if (Date.now() - refreshedAt.current < 15_000) return;
    refreshedAt.current = Date.now();
    router.refresh();
  }, [hydrated, lines.length, cart.length, router]);

  // Page réaffichée après un moment en arrière-plan : sa copie de la carte (prix, ruptures) peut avoir vieilli, on la recharge.
  const hiddenSince = useRef(0);
  useEffect(() => {
    if (hiddenSince.current && Date.now() - hiddenSince.current > 20_000) router.refresh();
    return () => {
      hiddenSince.current = Date.now();
    };
  }, [router]);

  const count = lines.reduce((n, l) => n + l.config.quantity, 0);
  const invalidCount = lines.filter((l) => l.invalid).length;
  const subtotalCents = lines.reduce((n, l) => n + l.priced.lineCents, 0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const addLine = useCallback(
    (config: LineConfig): string => {
      const key = configKey(config);
      let resultId = '';
      cartStore.update(slug, (prev) => {
        const existing = prev.find((l) => configKey(l.config) === key);
        if (existing) {
          resultId = existing.id;
          return prev.map((l) =>
            l.id === existing.id ? { ...l, config: { ...l.config, quantity: Math.min(50, l.config.quantity + config.quantity) } } : l,
          );
        }
        resultId = crypto.randomUUID();
        return [...prev, { id: resultId, config }];
      });
      setBump((b) => b + 1);
      return resultId;
    },
    [slug],
  );

  const reorderLines = useCallback(
    (configs: LineConfig[]) => {
      const { addable, fix, missing } = classifyReorder(catalog, configs);
      for (const cfg of addable) addLine(cfg);
      return { added: addable.length, fix, missing };
    },
    [catalog, addLine],
  );

  // numéro de table lu dans le lien ou le QR code du snack (?table=12) : gardé pour la commande, et on passe en « sur place »
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get('table');
    const label = raw?.trim().replace(/\s+/g, ' ');
    if (!label || !/^[A-Za-z0-9 -]{1,10}$/.test(label)) return;
    tableStore.update(slug, () => label);
    if (tenant.acceptDineIn) modeStore.update(slug, () => 'dine_in');
  }, [slug, tenant.acceptDineIn]);

  const updateLine = useCallback(
    (id: string, config: LineConfig) => {
      cartStore.update(slug, (prev) => prev.map((l) => (l.id === id ? { ...l, config } : l)));
    },
    [slug],
  );

  const removeLine = useCallback(
    (id: string) => {
      cartStore.update(slug, (prev) => prev.filter((l) => l.id !== id));
    },
    [slug],
  );

  const setQuantity = useCallback(
    (id: string, quantity: number) => {
      cartStore.update(slug, (prev) =>
        quantity < 1
          ? prev.filter((l) => l.id !== id)
          : prev.map((l) => (l.id === id ? { ...l, config: { ...l.config, quantity: Math.min(50, quantity) } } : l)),
      );
    },
    [slug],
  );

  const quickAddRaw = useCallback(
    (product: CatalogProduct) => {
      addLine({
        productId: product.id,
        isMenu: false,
        quantity: 1,
        selections: defaultSelections(catalog, product, false),
        removed: [],
        note: '',
      });
      showToast(`${dict.upsell.added} · ${product.name[locale] || product.name.fr}`);
    },
    [addLine, catalog, dict.upsell.added, locale, showToast],
  );

  const setMode = useCallback(
    (next: OrderMode) => {
      modeStore.update(slug, () => next);
    },
    [slug],
  );

  const goToMenu = useCallback(() => {
    const el = document.getElementById('menu');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else router.push(`${siteBase}#menu`);
  }, [router, siteBase]);

  const availableModes = useMemo(() => [tenant.acceptTakeaway && 'takeaway', tenant.acceptDineIn && 'dine_in'].filter(Boolean) as OrderMode[], [tenant.acceptTakeaway, tenant.acceptDineIn]);

  /**
   * Début de commande, quel que soit le point d'entrée (bouton « Commander », clic direct sur un produit, bouton « + ») :
   * 1. snack en pause ou fermé : on le dit tout de suite, rien n'est ajouté au panier ;
   * 2. mode pas encore choisi : on le demande d'abord, puis on poursuit l'action du client.
   */
  const runGated = useCallback(
    (run: () => void) => {
      if (orderingBlocked) {
        setBlockedOpen(true);
        return;
      }
      if (mode) {
        run();
        return;
      }
      // un seul choix possible et pas de livraison : inutile de poser la question
      if (availableModes.length === 1 && tenant.deliveryLinks.length === 0) {
        setMode(availableModes[0]!);
        run();
        return;
      }
      pendingRef.current = run;
      setChooserOpen(true);
    },
    [orderingBlocked, mode, availableModes, tenant.deliveryLinks.length, setMode],
  );

  const chooseMode = useCallback(
    (next: OrderMode) => {
      setMode(next);
      setChooserOpen(false);
      const pending = pendingRef.current;
      pendingRef.current = null;
      // on laisse la fenêtre se fermer avant de poursuivre
      setTimeout(() => (pending ? pending() : goToMenu()), 120);
    },
    [setMode, goToMenu],
  );

  const startOrder = useCallback(() => {
    if (orderingBlocked) {
      setBlockedOpen(true);
      return;
    }
    // un seul choix possible et pas de livraison : inutile de poser la question
    if (availableModes.length === 1 && tenant.deliveryLinks.length === 0) {
      setMode(availableModes[0]!);
      goToMenu();
      return;
    }
    pendingRef.current = null;
    setChooserOpen(true);
  }, [orderingBlocked, availableModes, tenant.deliveryLinks.length, setMode, goToMenu]);

  const value = useMemo<SiteContextValue>(
    () => ({
      locale,
      dict,
      tenant,
      catalog,
      lines,
      count,
      invalidCount,
      subtotalCents,
      hydrated,
      notice,
      bump,
      toast,
      addLine,
      reorderLines,
      updateLine,
      removeLine,
      setQuantity,
      quickAdd: (product) => runGated(() => quickAddRaw(product)),
      clearCart: () => cartStore.update(slug, (prev) => (prev.length === 0 ? prev : NO_LINES)),
      dismissNotice: () => cartStore.update(slug, (prev) => (hiddenIds.length === 0 ? prev : prev.filter((l) => !hiddenIds.includes(l.id)))),
      productView,
      openProduct: (productId, lineId, fromUpsell) => {
        const open = () => {
          setCartOpen(false);
          setProductView({ productId, lineId, fromUpsell });
        };
        // modifier une ligne déjà au panier ne repasse pas par le choix du mode
        if (lineId) open();
        else runGated(open);
      },
      closeProduct: () => setProductView(null),
      cartOpen,
      openCart: () => {
        setProductView(null);
        setCartOpen(true);
      },
      closeCart: () => setCartOpen(false),
      mode,
      setMode,
      chooserOpen,
      openChooser: () => {
        pendingRef.current = null;
        setChooserOpen(true);
      },
      closeChooser: () => {
        pendingRef.current = null;
        setChooserOpen(false);
      },
      chooseMode,
      service,
      orderingBlocked,
      blockedOpen,
      closeBlocked: () => setBlockedOpen(false),
      startOrder,
      goToMenu,
      href: (path = '') => `${siteBase}${path}`,
    }),
    [locale, dict, tenant, slug, catalog, lines, count, invalidCount, subtotalCents, hydrated, notice, hiddenIds, bump, toast, addLine, reorderLines, updateLine, removeLine, setQuantity, quickAddRaw, runGated, productView, cartOpen, mode, setMode, chooserOpen, chooseMode, service, orderingBlocked, blockedOpen, startOrder, goToMenu, siteBase],
  );

  return <SiteContext value={value}>{children}</SiteContext>;
}
