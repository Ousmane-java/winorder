'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Minus, Plus } from 'lucide-react';
import { fmt } from '@/i18n/dictionaries';
import { loc } from '@/i18n/config';
import { activeLinks, defaultSelections, priceLine, ruleKind, selectedCount } from '@/lib/catalog/pricing';
import { upsellCandidates } from '@/lib/catalog/upsell';
import type { CatalogOption, CatalogProduct, GroupSelection, LineConfig, LineSelections, ProductGroupLink } from '@/lib/catalog/types';
import { flyClone, haptic, prefersReducedMotion } from '@/lib/motion';
import { resolveVisual, type Visual } from '@/lib/visuals';
import { cn, formatPrice, formatSurcharge } from '@/lib/utils';
import { Sheet } from '@/components/ui/sheet';
import { Stepper } from '@/components/ui/stepper';
import { useTween } from './animated-number';
import { ItemImage } from './item-image';
import { proposedStore } from '@/lib/cart-store';
import { useSite, type UpsellOrigin } from './site-context';

type StepKey = 'formula' | 'finish' | `g:${string}`;
type Token = { key: string; option: CatalogOption; qty: number };

export function ProductSheet() {
  const { productView, closeProduct, catalog, dict } = useSite();
  if (!productView) return null;
  const product = catalog.products.find((p) => p.id === productView.productId);
  if (!product) return null;
  return (
    <Sheet open onClose={closeProduct} label={product.name.fr} closeLabel={dict.product.close} variant="builder">
      <Builder key={`${productView.productId}:${productView.lineId ?? 'new'}`} product={product} lineId={productView.lineId} origin={productView.fromUpsell} />
    </Sheet>
  );
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function Builder({ product, lineId, origin }: { product: CatalogProduct; lineId?: string; origin?: UpsellOrigin }) {
  const { catalog, locale, dict, tenant, lines, addLine, updateLine, closeProduct, openCart } = useSite();
  const editing = lineId ? lines.find((l) => l.id === lineId) : undefined;

  const [phase, setPhase] = useState<'build' | 'upsell'>('build');
  const [isMenu, setIsMenu] = useState(editing?.config.isMenu ?? false);
  const [selections, setSelections] = useState<LineSelections>(() => editing?.config.selections ?? defaultSelections(catalog, product, false));
  const [removed, setRemoved] = useState<string[]>(editing?.config.removed ?? []);
  const [note, setNote] = useState(editing?.config.note ?? '');
  const [quantity, setQuantity] = useState(editing?.config.quantity ?? 1);
  const [stepKey, setStepKey] = useState<StepKey | null>(null);
  const [direction, setDirection] = useState<'next' | 'prev'>('next');
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState<'sealing' | 'flying' | null>(null);
  // suggestions figées à l'ouverture de l'écran « petit plus » : une catégorie ajoutée reste visible (cochée) au lieu de disparaître
  const [suggestions, setSuggestions] = useState<ReturnType<typeof upsellCandidates>>([]);

  const plateRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const config: LineConfig = { productId: product.id, isMenu, quantity, selections, removed, note };
  const priced = priceLine(catalog, config);
  const links = activeLinks(product, isMenu);
  const hasFormula = product.menuExtraCents != null && product.menuOrderable;

  const steps = useMemo<StepKey[]>(
    () => [...(hasFormula ? (['formula'] as StepKey[]) : []), ...links.map((l) => `g:${l.groupId}` as StepKey), 'finish'],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `links` est recalculé à chaque rendu depuis (product, isMenu)
    [hasFormula, product, isMenu],
  );
  const linkFor = (key: StepKey): ProductGroupLink | undefined => (key.startsWith('g:') ? links.find((l) => `g:${l.groupId}` === key) : undefined);
  const missingCount = (key: StepKey) => {
    const link = linkFor(key);
    return link ? Math.max(0, link.rules.min - selectedCount(selections[link.groupId])) : 0;
  };
  const firstIncomplete = steps.findIndex((k) => missingCount(k) > 0);
  // un article à corriger (règle changée depuis l'ajout) s'ouvre directement sur l'étape qui manque
  const startKey: StepKey = editing && firstIncomplete > 0 ? steps[firstIncomplete]! : steps[0]!;
  const current: StepKey = stepKey && steps.includes(stepKey) ? stepKey : startKey;
  const index = steps.indexOf(current);
  const isLast = index === steps.length - 1;
  const reachable = firstIncomplete === -1 ? steps.length - 1 : firstIncomplete;

  const tokens: Token[] = links.flatMap((link) =>
    (selections[link.groupId] ?? []).flatMap((s) => {
      const option = catalog.groups[link.groupId]?.options.find((o) => o.id === s.optionId);
      return option ? [{ key: `${link.groupId}:${option.id}`, option, qty: s.qty }] : [];
    }),
  );

  const clearAuto = () => {
    if (autoTimer.current) clearTimeout(autoTimer.current);
    autoTimer.current = null;
  };
  useEffect(() => clearAuto, []);

  const go = useCallback(
    (to: StepKey, dir: 'next' | 'prev') => {
      clearAuto();
      setDirection(dir);
      setStepKey(to);
      setShowErrors(false);
      bodyRef.current?.scrollTo({ top: 0 });
      requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
    },
    [],
  );

  const next = () => {
    const miss = missingCount(current);
    if (miss > 0) {
      setShowErrors(true);
      haptic([30, 40, 30]);
      return;
    }
    if (isLast) void submit();
    else go(steps[index + 1]!, 'next');
  };
  const prev = () => index > 0 && go(steps[index - 1]!, 'prev');

  /** Quand un choix obligatoire est complet, on passe à l'étape suivante tout seul (sans empêcher de revenir). */
  const maybeAutoAdvance = (link: ProductGroupLink, nextSel: LineSelections) => {
    clearAuto();
    const count = selectedCount(nextSel[link.groupId]);
    if (link.rules.min === 0 || count < link.rules.max) return;
    const target = steps[index + 1];
    if (!target) return;
    autoTimer.current = setTimeout(() => go(target, 'next'), 650);
  };

  const flyToPlate = (el: HTMLElement | null) => {
    const plate = plateRef.current;
    if (!el || !plate) return;
    void flyClone(el, plate, { duration: 520, scaleTo: 0.25, arc: 50 });
  };

  const toggleOption = (link: ProductGroupLink, optionId: string, imageEl: HTMLElement | null) => {
    const cur = selections[link.groupId] ?? [];
    const idx = cur.findIndex((s) => s.optionId === optionId);
    let nextSel: GroupSelection;
    if (link.rules.max === 1) {
      if (idx >= 0) nextSel = link.rules.min === 0 ? [] : cur;
      else nextSel = [{ optionId, qty: 1 }];
    } else if (idx >= 0) {
      nextSel = cur.filter((s) => s.optionId !== optionId);
    } else {
      if (selectedCount(cur) >= link.rules.max) {
        haptic([20, 30, 20]);
        return;
      }
      nextSel = [...cur, { optionId, qty: 1 }];
    }
    const nextAll = { ...selections, [link.groupId]: nextSel };
    setSelections(nextAll);
    if (nextSel.some((s) => s.optionId === optionId)) {
      haptic(10);
      flyToPlate(imageEl);
    }
    maybeAutoAdvance(link, nextAll);
  };

  const changeQty = (link: ProductGroupLink, optionId: string, delta: number, imageEl: HTMLElement | null) => {
    const cur = selections[link.groupId] ?? [];
    const existing = cur.find((s) => s.optionId === optionId);
    const total = selectedCount(cur);
    let nextSel: GroupSelection;
    if (!existing) {
      if (delta < 0 || total >= link.rules.max) return;
      nextSel = [...cur, { optionId, qty: 1 }];
    } else {
      const qty = existing.qty + delta;
      if (qty <= 0) nextSel = cur.filter((s) => s.optionId !== optionId);
      else if (delta > 0 && total >= link.rules.max) return;
      else nextSel = cur.map((s) => (s.optionId === optionId ? { ...s, qty } : s));
    }
    const nextAll = { ...selections, [link.groupId]: nextSel };
    setSelections(nextAll);
    if (delta > 0) {
      haptic(10);
      flyToPlate(imageEl);
    }
    maybeAutoAdvance(link, nextAll);
  };

  const switchMenu = (menu: boolean) => {
    if (menu === isMenu) return;
    const nextLinks = activeLinks(product, menu);
    const defaults = defaultSelections(catalog, product, menu);
    const nextSel: LineSelections = {};
    for (const link of nextLinks) nextSel[link.groupId] = selections[link.groupId] ?? defaults[link.groupId] ?? [];
    setIsMenu(menu);
    setSelections(nextSel);
    haptic(10);
  };

  async function submit() {
    if (busy) return;
    if (priced.errors.length > 0) {
      const bad = steps.find((k) => missingCount(k) > 0);
      if (bad) {
        go(bad, 'prev');
        setShowErrors(true);
      }
      return;
    }
    if (editing) {
      updateLine(editing.id, config);
      closeProduct();
      openCart();
      return;
    }
    setBusy('sealing');
    haptic([14, 30, 14]);
    await wait(prefersReducedMotion() ? 0 : 620);
    const plate = plateRef.current;
    const target = document.querySelector<HTMLElement>('[data-cart-target]');
    setBusy('flying');
    if (plate && target) await flyClone(plate, target, { duration: 760, arc: 90 });
    addLine(config);
    // ce que le client n'a pas encore pris (dessert, suppléments, frites, boisson…), seul ou en menu.
    // Un produit choisi DANS les suggestions (ex. « sauce en plus ») ramène aux suggestions restantes du produit d'origine.
    const root = (origin && catalog.products.find((p) => p.id === origin.productId)) || product;
    let candidates = upsellCandidates(catalog, root, origin ? origin.isMenu : isMenu, [...lines.map((l) => l.product.categoryId), product.categoryId]);
    if (!origin) {
      // une seule fois par commande : ce qui a déjà été proposé (dessert, suppléments…) ne revient pas au plat suivant
      const already = new Set(proposedStore.get(tenant.slug));
      candidates = candidates.filter((g) => !already.has(g.category.id));
      if (candidates.length > 0) proposedStore.update(tenant.slug, (prev) => [...prev, ...candidates.map((g) => g.category.id)]);
    }
    if (candidates.length > 0) {
      setSuggestions(candidates);
      setPhase('upsell');
      setBusy(null);
    } else {
      closeProduct();
    }
  }

  const price = useTween(priced.lineCents);
  const progress = steps.length > 1 ? index / (steps.length - 1) : 1;
  const sealing = busy !== null;

  if (phase === 'upsell') return <UpsellStage groups={suggestions} origin={origin ?? { productId: product.id, isMenu }} />;

  const link = linkFor(current);
  const miss = missingCount(current);
  const optionalEmpty = link && link.rules.min === 0 && selectedCount(selections[link.groupId]) === 0;
  const cta = isLast
    ? ''
    : miss > 0
      ? fmt(dict.build.moreToPick, { n: miss })
      : optionalEmpty
        ? dict.build.skip
        : dict.build.next;

  return (
    <div className="grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:grid-rows-1">
      {/* ---------- scène : l'assiette se compose en direct ---------- */}
      <div
        className="relative flex flex-col items-center justify-center gap-2 overflow-hidden px-5 pb-3 pt-5 md:p-8"
        style={{ background: `radial-gradient(90% 80% at 50% 28%, color-mix(in srgb, ${product.visual.tone} 22%, var(--c-surface)), color-mix(in srgb, ${product.visual.tone} 8%, var(--c-bg)))` }}
      >
        <Stage
          product={product}
          tokens={tokens}
          progress={progress}
          sealing={sealing}
          flying={busy === 'flying'}
          plateRef={plateRef}
        />
        <div className="text-center">
          <h2 className="heading text-2xl leading-none md:text-3xl">{loc(product.name, locale)}</h2>
          <p className="heading mt-1.5 text-3xl tabular-nums text-accent md:text-4xl" aria-live="polite">
            {formatPrice(price, locale)}
          </p>
          {loc(product.description, locale) && <p className="mx-auto mt-2 hidden max-w-xs text-sm leading-snug text-muted md:block">{loc(product.description, locale)}</p>}
          {product.allergens.length > 0 && (
            <p className="mt-1.5 hidden text-xs text-muted md:block">
              {dict.product.allergens} : {product.allergens.map((a) => dict.allergens[a] ?? a).join(', ')}
            </p>
          )}
        </div>
      </div>

      {/* ---------- étapes ---------- */}
      <div className="flex min-h-0 flex-col bg-bg">
        <nav className="flex items-center gap-3 border-b border-line px-5 py-3.5 md:pr-16" aria-label={fmt(dict.build.step, { n: index + 1, total: steps.length })}>
          <ol className="flex flex-1 items-center gap-1.5">
            {steps.map((key, i) => {
              const canJump = i <= reachable;
              return (
                <li key={key} className="flex-1">
                  <button
                    type="button"
                    disabled={!canJump || sealing}
                    onClick={() => go(key, i > index ? 'next' : 'prev')}
                    aria-label={fmt(dict.build.step, { n: i + 1, total: steps.length })}
                    aria-current={i === index ? 'step' : undefined}
                    className="group block h-6 w-full"
                  >
                    <span
                      className={cn(
                        'block h-1.5 rounded-full transition-all duration-500',
                        i < index ? 'bg-accent' : i === index ? 'bg-accent' : 'bg-ink/15',
                        i === index && 'scale-y-150',
                        canJump && i !== index && 'group-hover:bg-accent/70',
                      )}
                    />
                  </button>
                </li>
              );
            })}
          </ol>
          <span className="shrink-0 text-xs font-bold tabular-nums text-muted">{index + 1}/{steps.length}</span>
        </nav>

        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-5">
          <div key={current} className={direction === 'next' ? 'anim-step-next' : 'anim-step-prev'}>
            {current === 'formula' && <FormulaStep product={product} isMenu={isMenu} onPick={switchMenu} headingRef={headingRef} />}
            {link && (
              <GroupStep
                link={link}
                selection={selections[link.groupId] ?? []}
                invalid={showErrors && miss > 0}
                onToggle={toggleOption}
                onQty={changeQty}
                headingRef={headingRef}
              />
            )}
            {current === 'finish' && (
              <FinishStep product={product} removed={removed} setRemoved={setRemoved} note={note} setNote={setNote} headingRef={headingRef} />
            )}
          </div>
        </div>

        <footer className="flex items-center gap-2.5 border-t border-line bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-5">
          {index > 0 && (
            <button
              type="button"
              onClick={prev}
              disabled={sealing}
              aria-label={dict.build.back}
              className="grid size-12 shrink-0 place-items-center rounded-full border border-line bg-surface transition hover:bg-ink/[0.05] active:scale-95 disabled:opacity-40"
            >
              <ArrowLeft className="size-5" aria-hidden />
            </button>
          )}
          {isLast && <Stepper value={quantity} onChange={setQuantity} label={dict.product.quantity} />}
          <button
            type="button"
            onClick={next}
            disabled={sealing}
            aria-disabled={miss > 0}
            className={cn(
              'relative h-12 min-w-0 flex-1 overflow-hidden rounded-btn px-5 text-[15px] font-bold transition active:scale-[0.98]',
              miss > 0 ? 'bg-ink/10 text-ink/60' : 'bg-accent text-accent-fg shadow-sm hover:brightness-95',
              showErrors && miss > 0 && 'ring-2 ring-danger',
            )}
          >
            {isLast ? (
              // le prix reste toujours visible : c'est le libellé qui se raccourcit sur un petit écran
              <span className="flex min-w-0 items-center justify-center gap-1.5">
                <span className="truncate">{editing ? dict.product.save : dict.product.addToCart}</span>
                <span className="shrink-0 tabular-nums">· {formatPrice(priced.lineCents, locale)}</span>
              </span>
            ) : (
              <span className="block truncate">{cta}</span>
            )}
          </button>
        </footer>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ scène */

function Stage({
  product,
  tokens,
  progress,
  sealing,
  flying,
  plateRef,
}: {
  product: CatalogProduct;
  tokens: Token[];
  progress: number;
  sealing: boolean;
  flying: boolean;
  plateRef: React.RefObject<HTMLDivElement | null>;
}) {
  const shown = tokens.slice(0, 12);
  const slots = Math.max(8, shown.length);
  const size = shown.length > 8 ? 15 : 18;
  const C = 2 * Math.PI * 47;

  return (
    <div className="relative mx-auto aspect-square h-[23dvh] max-h-72 min-h-36 md:h-auto md:w-full md:max-w-[22rem]">
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth="1.6" className="text-ink" />
        <circle
          cx="50"
          cy="50"
          r="47"
          fill="none"
          stroke="var(--c-accent)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - Math.max(0.04, progress))}
          style={{ transition: 'stroke-dashoffset .7s var(--ease-out)' }}
        />
      </svg>

      <div
        ref={plateRef}
        className={cn('absolute inset-[17%] rounded-full shadow-2xl ring-[5px] ring-surface', sealing ? 'anim-seal' : 'anim-bob')}
        style={flying ? { visibility: 'hidden' } : undefined}
      >
        <ItemImage src={product.imageUrl} visual={product.visual} className="size-full rounded-full" art="bleed" />
      </div>

      {shown.map((t, i) => {
        const angle = -90 + (i * 360) / slots;
        const r = 41;
        const x = sealing ? 50 : 50 + r * Math.cos((angle * Math.PI) / 180);
        const y = sealing ? 50 : 50 + r * Math.sin((angle * Math.PI) / 180);
        return (
          <div
            key={t.key}
            className="absolute"
            style={{
              left: `${x}%`,
              top: `${y}%`,
              width: `${size}%`,
              aspectRatio: '1',
              transform: `translate(-50%, -50%) scale(${sealing ? 0.3 : 1})`,
              opacity: sealing ? 0 : 1,
              transition: 'left .55s var(--ease-spring), top .55s var(--ease-spring), transform .5s var(--ease-out), opacity .45s',
            }}
          >
            <div className="anim-token-in size-full" style={{ animationDelay: '120ms' }}>
              <ItemImage src={t.option.imageUrl} visual={t.option.visual} alt={t.option.name.fr} className="size-full rounded-full shadow-lg ring-[3px] ring-surface" />
              {t.qty > 1 && (
                <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-ink px-1 text-[11px] font-extrabold leading-5 text-bg">×{t.qty}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ étapes */

type HeadingRef = React.RefObject<HTMLHeadingElement | null>;

function StepTitle({ title, hint, headingRef, right }: { title: string; hint?: string; headingRef: HeadingRef; right?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 ref={headingRef} tabIndex={-1} className="heading text-2xl leading-tight outline-none md:text-[1.7rem]">
          {title}
        </h3>
        {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      </div>
      {right}
    </div>
  );
}

function FormulaStep({ product, isMenu, onPick, headingRef }: { product: CatalogProduct; isMenu: boolean; onPick: (menu: boolean) => void; headingRef: HeadingRef }) {
  const { locale, dict } = useSite();
  const fries: Visual = { kind: 'fries', tone: '#F2C14E', variant: 'plain' };
  const drink: Visual = { kind: 'drink', tone: '#F59E0B', variant: 'can' };
  return (
    <>
      <StepTitle title={dict.build.formula} hint={dict.build.formulaHint} headingRef={headingRef} />
      <div role="radiogroup" aria-label={dict.build.formula} className="grid gap-3 sm:grid-cols-2">
        {[false, true].map((menu) => {
          const active = isMenu === menu;
          const total = product.priceCents + (menu ? product.menuExtraCents! : 0);
          return (
            <button
              key={String(menu)}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onPick(menu)}
              className={cn(
                'relative overflow-hidden rounded-card border-2 text-left transition active:scale-[0.98]',
                active ? 'border-accent bg-accent-soft shadow-md' : 'border-line bg-surface hover:border-ink/30',
              )}
            >
              <div className="relative flex h-28 items-center justify-center gap-2 px-4 pt-3 sm:aspect-[16/9] sm:h-auto">
                <ItemImage src={product.imageUrl} visual={product.visual} className={cn('shrink-0 rounded-full shadow-md transition-all duration-500', menu ? 'size-16 sm:size-20' : 'size-20 sm:size-24')} art="bleed" />
                {menu && (
                  <div className="anim-rise flex flex-col gap-1.5">
                    <ItemImage visual={fries} className="size-11 rounded-full" />
                    <ItemImage visual={drink} className="size-11 rounded-full" />
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 p-4 pt-1">
                <div>
                  <p className="text-[16px] font-bold leading-tight">{menu ? dict.product.asMenu : dict.product.alone}</p>
                  <p className="text-sm text-muted">{menu ? dict.build.menuIncludes : loc(product.name, locale)}</p>
                </div>
                <p className="heading text-xl tabular-nums">{formatPrice(total, locale)}</p>
              </div>
              {active && (
                <span className="anim-check absolute right-3 top-3 grid size-7 place-items-center rounded-full bg-accent text-accent-fg shadow">
                  <Check className="size-4" strokeWidth={3} aria-hidden />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}

function GroupStep({
  link,
  selection,
  invalid,
  onToggle,
  onQty,
  headingRef,
}: {
  link: ProductGroupLink;
  selection: GroupSelection;
  invalid: boolean;
  onToggle: (link: ProductGroupLink, optionId: string, imageEl: HTMLElement | null) => void;
  onQty: (link: ProductGroupLink, optionId: string, delta: number, imageEl: HTMLElement | null) => void;
  headingRef: HeadingRef;
}) {
  const { catalog, locale, dict } = useSite();
  const group = catalog.groups[link.groupId];
  if (!group) return null;
  const { rules } = link;
  const count = selectedCount(selection);
  const single = rules.max === 1;
  const repeat = rules.allowRepeat && rules.max > 1;
  const full = !single && count >= rules.max;

  const kind = ruleKind(rules);
  const ruleText =
    kind === 'exact'
      ? rules.max === 1
        ? dict.product.chooseOne
        : fmt(dict.product.chooseExact, { n: rules.max })
      : kind === 'range'
        ? fmt(dict.product.chooseRange, { min: rules.min, max: rules.max })
        : kind === 'upto'
          ? fmt(dict.product.chooseUpTo, { n: rules.max })
          : dict.product.optional;

  const costOf = (optionId: string, priceCents: number) => {
    const idx = selection.findIndex((s) => s.optionId === optionId);
    let slot = 0;
    if (idx >= 0) for (let i = 0; i < idx; i++) slot += selection[i]!.qty;
    else slot = count;
    return slot >= rules.freeCount ? priceCents : 0;
  };

  const available = group.options.filter((o) => o.isAvailable);

  // ce que le client paie EN PLUS pour ce choix (au-delà des choix inclus), mis à jour à chaque tap
  let extraCents = 0;
  {
    let slot = 0;
    for (const s of selection) {
      const option = group.options.find((o) => o.id === s.optionId);
      for (let i = 0; i < s.qty; i++) {
        if (option && slot >= rules.freeCount) extraCents += option.priceCents;
        slot++;
      }
    }
  }
  /** Pour un choix déjà pris : combien sont inclus, combien sont facturés (et à quel prix). */
  const statusOf = (optionId: string): string | null => {
    if (!group.options.some((o) => o.priceCents > 0)) return null;
    let slot = 0;
    for (const s of selection) {
      const option = group.options.find((o) => o.id === s.optionId);
      let paid = 0;
      let cents = 0;
      for (let i = 0; i < s.qty; i++) {
        if (option && slot >= rules.freeCount) {
          paid++;
          cents += option.priceCents;
        }
        slot++;
      }
      if (s.optionId !== optionId) continue;
      const included = s.qty - paid;
      if (paid === 0) return rules.freeCount > 0 ? dict.product.included : null;
      return included > 0 ? `${fmt(dict.product.includedCount, { n: included })} · ${fmt(dict.product.extraCost, { price: formatPrice(cents, locale) })}` : fmt(dict.product.extraCost, { price: formatPrice(cents, locale) });
    }
    return null;
  };
  const canPayMore = rules.max > rules.freeCount && group.options.some((o) => o.isAvailable && o.priceCents > 0);

  return (
    <>
      <StepTitle
        title={loc(group.name, locale)}
        hint={`${ruleText}${rules.freeCount > 0 && rules.freeCount < rules.max ? ` · ${fmt(dict.product.freeUpTo, { n: rules.freeCount })}` : ''}`}
        headingRef={headingRef}
        right={
          (rules.max > 1 || rules.min > 0) && (
            <span
              aria-live="polite"
              className={cn(
                'inline-flex min-w-14 shrink-0 items-center justify-center gap-1 rounded-full px-3 py-1.5 text-sm font-extrabold tabular-nums transition-colors',
                count >= rules.min && rules.min > 0 ? 'bg-ok-soft text-ok' : invalid ? 'bg-danger-soft text-danger' : 'bg-ink/[0.07] text-muted',
              )}
            >
              {count >= rules.min && rules.min > 0 && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
              {count}/{rules.max}
            </span>
          )
        }
      />
      {canPayMore && (
        <p className="-mt-1 mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
          <span>{fmt(dict.product.extraInfo, { n: rules.freeCount })}</span>
          {extraCents > 0 && (
            <span className="anim-check rounded-full bg-accent-soft px-2.5 py-0.5 font-bold text-accent">{fmt(dict.product.extraCost, { price: formatPrice(extraCents, locale) })}</span>
          )}
        </p>
      )}
      <div role={single ? 'radiogroup' : 'group'} aria-label={loc(group.name, locale)} className={cn('grid grid-cols-2 gap-3 lg:grid-cols-3', invalid && 'rounded-card ring-4 ring-danger/15')}>
        {available.map((option) => {
          const sel = selection.find((s) => s.optionId === option.id);
          return (
            <OptionTile
              key={option.id}
              option={option}
              selected={Boolean(sel)}
              qty={sel?.qty ?? 0}
              cost={costOf(option.id, option.priceCents)}
              status={sel ? statusOf(option.id) : null}
              disabled={!sel && full}
              repeat={repeat}
              single={single}
              max={rules.max}
              onToggle={(el) => onToggle(link, option.id, el)}
              onQty={(delta, el) => onQty(link, option.id, delta, el)}
            />
          );
        })}
      </div>
    </>
  );
}

function OptionTile({
  option,
  selected,
  qty,
  cost,
  status,
  disabled,
  repeat,
  single,
  max,
  onToggle,
  onQty,
}: {
  option: CatalogOption;
  selected: boolean;
  qty: number;
  cost: number;
  /** pour un choix déjà pris : « inclus » ou « +0,50 € » */
  status: string | null;
  disabled: boolean;
  repeat: boolean;
  single: boolean;
  max: number;
  onToggle: (imageEl: HTMLElement | null) => void;
  onQty: (delta: number, imageEl: HTMLElement | null) => void;
}) {
  const { locale } = useSite();
  const imageRef = useRef<HTMLDivElement>(null);
  const label = loc(option.name, locale);

  const body = (
    <>
      <div ref={imageRef} className={cn('relative aspect-[4/3] w-full overflow-hidden transition-transform duration-500', selected && 'scale-[1.04]')}>
        <ItemImage src={option.imageUrl} visual={option.visual} alt="" className="size-full" art="bleed" />
        {selected && (
          <span className="anim-check absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-accent text-accent-fg shadow-md">
            {repeat ? <span className="text-xs font-extrabold tabular-nums">{qty}</span> : <Check className="size-4" strokeWidth={3} aria-hidden />}
          </span>
        )}
      </div>
      <div className="flex min-h-[3.25rem] flex-col justify-center px-3 py-2">
        <span className="text-[15px] font-bold leading-tight">{label}</span>
        {selected && status ? (
          <span className="text-sm font-semibold text-ok">{status}</span>
        ) : cost > 0 ? (
          <span className="text-sm font-semibold text-accent">{formatSurcharge(cost, locale)}</span>
        ) : (
          <span className="h-5" aria-hidden />
        )}
      </div>
    </>
  );

  const shell = cn(
    'relative flex flex-col overflow-hidden rounded-card border-2 bg-surface text-left transition duration-300',
    selected ? 'border-accent shadow-lg shadow-accent/15' : 'border-line hover:border-ink/30',
    disabled && 'opacity-40',
  );

  if (repeat) {
    return (
      <div className={shell}>
        <button type="button" disabled={disabled && qty === 0} onClick={() => onQty(1, imageRef.current)} aria-label={`${label} +1`} className="block text-left active:scale-[0.98]">
          {body}
        </button>
        {selected && (
          <div className="anim-rise absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-surface/95 p-1.5 backdrop-blur">
            <button type="button" onClick={() => onQty(-1, null)} aria-label={`${label} −1`} className="grid size-9 place-items-center rounded-full bg-ink/[0.07] hover:bg-ink/[0.12]">
              <Minus className="size-4" aria-hidden />
            </button>
            <span className="min-w-8 text-center text-[15px] font-extrabold tabular-nums">{qty}</span>
            <button type="button" disabled={qty >= max} onClick={() => onQty(1, imageRef.current)} aria-label={`${label} +1`} className="grid size-9 place-items-center rounded-full bg-accent text-accent-fg disabled:opacity-40">
              <Plus className="size-4" aria-hidden />
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      role={single ? 'radio' : 'checkbox'}
      aria-checked={selected}
      disabled={disabled}
      onClick={() => onToggle(imageRef.current)}
      className={cn(shell, 'active:scale-[0.97]')}
    >
      {body}
    </button>
  );
}

function FinishStep({
  product,
  removed,
  setRemoved,
  note,
  setNote,
  headingRef,
}: {
  product: CatalogProduct;
  removed: string[];
  setRemoved: React.Dispatch<React.SetStateAction<string[]>>;
  note: string;
  setNote: (v: string) => void;
  headingRef: HeadingRef;
}) {
  const { locale, dict } = useSite();
  return (
    <>
      <StepTitle title={dict.build.finish} hint={dict.build.finishHint} headingRef={headingRef} />
      {product.ingredients.length > 0 && (
        <section className="mb-5">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h4 className="text-[15px] font-bold">{dict.product.removeTitle}</h4>
            <span className="text-xs text-muted">{dict.product.removeHint}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {product.ingredients.map((ing) => {
              const off = removed.includes(ing.key);
              const name = locale === 'en' ? ing.en || ing.fr : ing.fr;
              const visual = resolveVisual({ name: { fr: ing.fr }, of: 'option' });
              return (
                <button
                  key={ing.key}
                  type="button"
                  aria-pressed={off}
                  onClick={() => setRemoved((r) => (off ? r.filter((k) => k !== ing.key) : [...r, ing.key]))}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-full border-2 py-1.5 pl-1.5 pr-4 text-sm font-semibold transition active:scale-95',
                    off ? 'border-danger/40 bg-danger-soft text-danger' : 'border-line bg-surface hover:border-ink/30',
                  )}
                >
                  <ItemImage visual={visual} className={cn('size-8 rounded-full transition', off && 'opacity-40 grayscale')} />
                  <span className={off ? 'line-through' : ''}>{off ? fmt(dict.product.without, { name }) : name}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      <section>
        <label htmlFor="line-note" className="mb-2 block text-[15px] font-bold">
          {dict.product.note}
        </label>
        <textarea
          id="line-note"
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          placeholder={dict.product.notePlaceholder}
          rows={3}
          className="w-full resize-none rounded-card border-2 border-line bg-surface px-3.5 py-3 text-[15px] placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
        />
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ suggestions */

function UpsellStage({ groups, origin }: { groups: ReturnType<typeof upsellCandidates>; origin: UpsellOrigin }) {
  const { locale, dict, quickAdd, openProduct, setQuantity, lines, count, subtotalCents, closeProduct, openCart } = useSite();

  const goCart = () => {
    closeProduct();
    openCart();
  };

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 pt-6 md:px-7">
        <div className="anim-rise mb-5 flex items-center gap-3 pr-14">
          <span className="anim-check grid size-11 shrink-0 place-items-center rounded-full bg-ok-soft text-ok">
            <Check className="size-5" strokeWidth={3} aria-hidden />
          </span>
          <div>
            <h2 className="heading text-2xl leading-none">{dict.upsell.title}</h2>
            <p className="mt-1 text-sm text-muted">{dict.upsell.subtitle}</p>
          </div>
        </div>

        {groups.length > 1 && (
          // raccourcis : on voit tout de suite tout ce qui est proposé, sans avoir à faire défiler
          <nav aria-label={dict.upsell.title} className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
            {groups.map(({ category }) => (
              <button
                key={category.id}
                type="button"
                onClick={() => document.getElementById(`upsell-${category.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="shrink-0 rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-bold transition hover:border-accent hover:text-accent"
              >
                {loc(category.name, locale)}
              </button>
            ))}
          </nav>
        )}

        <div className="space-y-6">
          {groups.map(({ category, products }) => (
            <section key={category.id} id={`upsell-${category.id}`} className="scroll-mt-2">
              <h3 className="heading mb-2.5 text-xl">{category.visual.kind === 'dessert' ? dict.upsell.dessert : category.visual.kind === 'drink' ? dict.upsell.drink : category.visual.kind === 'fries' ? dict.upsell.side : loc(category.name, locale)}</h3>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {products.map((p, i) => {
                  // un choix est obligatoire (ex. la sauce des frites) : on ouvre la fiche au lieu d'ajouter à l'aveugle
                  const needsChoice = p.groups.some((g) => !g.menuOnly && g.rules.min > 0);
                  const mine = lines.filter((l) => l.product.id === p.id && !l.config.isMenu);
                  const qty = mine.reduce((n, l) => n + l.config.quantity, 0);
                  const simple = !needsChoice && mine.length === 1 ? mine[0]! : null;
                  const add = () => {
                    haptic(12);
                    if (needsChoice) openProduct(p.id, undefined, origin);
                    else quickAdd(p);
                  };
                  return (
                    <li key={p.id} className="anim-rise" style={{ animationDelay: `${i * 50}ms` }}>
                      <div
                        className={cn(
                          'relative flex w-full flex-col overflow-hidden rounded-card border-2 text-left transition',
                          qty > 0 ? 'border-ok/50 bg-ok-soft' : 'border-line bg-surface hover:border-accent',
                        )}
                      >
                        <button type="button" onClick={add} aria-label={`${loc(p.name, locale)} +1`} className="block w-full text-left active:scale-[0.98]">
                          <ItemImage src={p.imageUrl} visual={p.visual} className="aspect-[4/3] w-full" art="bleed" />
                          <span className="block px-3 pb-2.5 pt-2.5">
                            <span className="line-clamp-2 min-h-[2.4em] text-[15px] font-bold leading-tight">{loc(p.name, locale)}</span>
                            <span className="text-sm text-muted">{formatPrice(p.priceCents, locale)}</span>
                          </span>
                        </button>
                        <span className={cn('pointer-events-none absolute right-2 top-2 grid size-8 min-w-8 place-items-center rounded-full px-1 shadow', qty > 0 ? 'anim-check bg-ok text-xs font-extrabold text-white' : 'bg-accent text-accent-fg')}>
                          {qty > 0 ? <span className="tabular-nums">{qty}</span> : <Plus className="size-4" aria-hidden />}
                        </span>
                        {qty > 0 && (
                          <div className="anim-rise flex items-center justify-center gap-1 border-t border-ok/30 bg-surface/90 p-1.5">
                            {simple ? (
                              <>
                                <button type="button" onClick={() => setQuantity(simple.id, simple.config.quantity - 1)} aria-label={`${loc(p.name, locale)} −1`} className="grid size-9 place-items-center rounded-full bg-ink/[0.07] hover:bg-ink/[0.12]">
                                  <Minus className="size-4" aria-hidden />
                                </button>
                                <span className="min-w-8 text-center text-[15px] font-extrabold tabular-nums">{qty}</span>
                                <button type="button" onClick={add} aria-label={`${loc(p.name, locale)} +1`} className="grid size-9 place-items-center rounded-full bg-accent text-accent-fg">
                                  <Plus className="size-4" aria-hidden />
                                </button>
                              </>
                            ) : (
                              <button type="button" onClick={add} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-accent hover:bg-accent-soft">
                                <Plus className="size-4" aria-hidden />
                                {dict.upsell.again}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>

      <footer className="space-y-2 border-t border-line bg-surface px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] md:px-7">
        <button type="button" onClick={goCart} className="flex h-14 w-full items-center justify-center gap-2.5 rounded-btn bg-accent px-6 text-base font-bold text-accent-fg shadow-sm transition hover:brightness-95 active:scale-[0.98]">
          {dict.upsell.viewCart} · {formatPrice(subtotalCents, locale)}
          <span className="rounded-full bg-accent-fg/20 px-2 py-0.5 text-sm tabular-nums">{count}</span>
        </button>
        <button type="button" onClick={closeProduct} className="w-full py-1.5 text-center text-sm font-semibold text-muted underline-offset-4 hover:underline">
          {dict.upsell.no}
        </button>
      </footer>
    </div>
  );
}
