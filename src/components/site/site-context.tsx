'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import type { Locale, Localized } from '@/i18n/config';
import type { DeliveryLink } from '@/lib/data/delivery';
import type { ServiceInfo } from '@/lib/data/service-info';
import { useServiceInfo } from './use-service-info';
import type { Dict } from '@/i18n/dictionaries';
import { defaultSelections, findProduct, priceLine } from '@/lib/catalog/pricing';
import type { Catalog, CatalogProduct, LineConfig, PricedLine } from '@/lib/catalog/types';

export type ClientTenant = {
  slug: string;
  name: string;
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
  isDemo: boolean;
  deliveryLinks: DeliveryLink[];
  cartMessage: Localized | null;
};

export type OrderMode = 'dine_in' | 'takeaway';

export type CartLine = { id: string; config: LineConfig };
export type PricedCartLine = CartLine & { priced: PricedLine; product: CatalogProduct };

type ProductView = { productId: string; lineId?: string } | null;

type SiteContextValue = {
  locale: Locale;
  dict: Dict;
  tenant: ClientTenant;
  catalog: Catalog;
  lines: PricedCartLine[];
  count: number;
  subtotalCents: number;
  hydrated: boolean;
  notice: 'removed' | null;
  bump: number;
  toast: string | null;
  addLine: (config: LineConfig) => string;
  updateLine: (id: string, config: LineConfig) => void;
  removeLine: (id: string) => void;
  setQuantity: (id: string, quantity: number) => void;
  quickAdd: (product: CatalogProduct) => void;
  clearCart: () => void;
  dismissNotice: () => void;
  productView: ProductView;
  openProduct: (productId: string, lineId?: string) => void;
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

const storageKey = (slug: string) => `winorder:cart:${slug}:v1`;
const modeKey = (slug: string) => `winorder:mode:${slug}`;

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
  const [cart, setCart] = useState<CartLine[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState<'removed' | null>(null);
  const [bump, setBump] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [productView, setProductView] = useState<ProductView>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [mode, setModeState] = useState<OrderMode | null>(null);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [blockedOpen, setBlockedOpen] = useState(false);
  const pendingRef = useRef<(() => void) | null>(null);
  const service = useServiceInfo(tenant.slug);
  const orderingBlocked = service !== null && service.state !== 'open';
  const router = useRouter();
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Chargement du panier enregistré sur cet appareil (et nettoyage de ce qui n'existe plus à la carte)
  useEffect(() => {
    let loaded: CartLine[] = [];
    try {
      const raw = window.localStorage.getItem(storageKey(tenant.slug));
      if (raw) loaded = JSON.parse(raw) as CartLine[];
    } catch {
      loaded = [];
    }
    const valid = loaded.filter(
      (l) => l && l.config && priceLine(catalog, l.config).errors.length === 0,
    );
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture unique du stockage local au montage
    setCart(valid);
    try {
      const saved = window.localStorage.getItem(modeKey(tenant.slug));
      if ((saved === 'dine_in' && tenant.acceptDineIn) || (saved === 'takeaway' && tenant.acceptTakeaway)) setModeState(saved);
    } catch {
      /* ignoré */
    }
    if (valid.length < loaded.length) setNotice('removed');
    setHydrated(true);
  }, [catalog, tenant.slug, tenant.acceptDineIn, tenant.acceptTakeaway]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(storageKey(tenant.slug), JSON.stringify(cart));
    } catch {
      // stockage indisponible (navigation privée) : le panier reste en mémoire
    }
  }, [cart, hydrated, tenant.slug]);

  const lines = useMemo<PricedCartLine[]>(
    () =>
      cart.flatMap((l) => {
        const product = findProduct(catalog, l.config.productId);
        return product ? [{ ...l, product, priced: priceLine(catalog, l.config) }] : [];
      }),
    [cart, catalog],
  );

  const count = lines.reduce((n, l) => n + l.config.quantity, 0);
  const subtotalCents = lines.reduce((n, l) => n + l.priced.lineCents, 0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const addLine = useCallback((config: LineConfig): string => {
    const key = configKey(config);
    let resultId = '';
    setCart((prev) => {
      const existing = prev.find((l) => configKey(l.config) === key);
      if (existing) {
        resultId = existing.id;
        return prev.map((l) =>
          l.id === existing.id
            ? { ...l, config: { ...l.config, quantity: Math.min(50, l.config.quantity + config.quantity) } }
            : l,
        );
      }
      resultId = crypto.randomUUID();
      return [...prev, { id: resultId, config }];
    });
    setBump((b) => b + 1);
    return resultId;
  }, []);

  const updateLine = useCallback((id: string, config: LineConfig) => {
    setCart((prev) => prev.map((l) => (l.id === id ? { ...l, config } : l)));
  }, []);

  const removeLine = useCallback((id: string) => {
    setCart((prev) => prev.filter((l) => l.id !== id));
  }, []);

  const setQuantity = useCallback((id: string, quantity: number) => {
    setCart((prev) =>
      quantity < 1
        ? prev.filter((l) => l.id !== id)
        : prev.map((l) => (l.id === id ? { ...l, config: { ...l.config, quantity: Math.min(50, quantity) } } : l)),
    );
  }, []);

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
      setModeState(next);
      try {
        window.localStorage.setItem(modeKey(tenant.slug), next);
      } catch {
        /* ignoré */
      }
    },
    [tenant.slug],
  );

  const goToMenu = useCallback(() => {
    const el = document.getElementById('menu');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else router.push(`/${locale}/${tenant.slug}#menu`);
  }, [router, locale, tenant.slug]);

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
      subtotalCents,
      hydrated,
      notice,
      bump,
      toast,
      addLine,
      updateLine,
      removeLine,
      setQuantity,
      quickAdd: (product) => runGated(() => quickAddRaw(product)),
      clearCart: () => setCart([]),
      dismissNotice: () => setNotice(null),
      productView,
      openProduct: (productId, lineId) => {
        const open = () => {
          setCartOpen(false);
          setProductView({ productId, lineId });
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
      href: (path = '') => `/${locale}/${tenant.slug}${path}`,
    }),
    [locale, dict, tenant, catalog, lines, count, subtotalCents, hydrated, notice, bump, toast, addLine, updateLine, removeLine, setQuantity, quickAddRaw, runGated, productView, cartOpen, mode, setMode, chooserOpen, chooseMode, service, orderingBlocked, blockedOpen, startOrder, goToMenu],
  );

  return <SiteContext value={value}>{children}</SiteContext>;
}
