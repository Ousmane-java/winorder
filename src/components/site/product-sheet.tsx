'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, Info, Minus, Plus } from 'lucide-react';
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
import { AllergenChips, OriginBadge, allergenText } from './templates/shared/compliance';
import { useDesign } from './templates/shared/use-design';

type StepKey = 'formula' | 'finish' | `g:${string}`;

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
  const d = useDesign();
  const allergenSummary = allergenText(product, dict.allergens, d.allergens.containsLabel);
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
      {/* ---------- photo, nom, prix, allergènes, origine ---------- */}
      <div className="flex min-h-0 flex-col md:overflow-y-auto md:border-r md:border-line md:bg-surface md:p-6">
        <div
          ref={plateRef}
          className={cn('relative h-36 shrink-0 overflow-hidden sm:h-44 md:aspect-[4/3] md:h-auto md:rounded-[20px]', sealing && 'anim-seal')}
          style={busy === 'flying' ? { visibility: 'hidden' } : undefined}
        >
          <ItemImage src={product.imageUrl} visual={product.visual} alt={loc(product.name, locale)} className="size-full" art="bleed" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-4 pb-3 pt-14 text-white md:hidden">
            <p className="heading min-w-0 text-xl leading-tight [text-shadow:0_1px_8px_rgb(0_0_0/0.4)]">{loc(product.name, locale)}</p>
            <p className="heading shrink-0 text-xl tabular-nums" aria-live="polite">
              {formatPrice(price, locale)}
            </p>
          </div>
        </div>

        <div className="hidden pt-5 md:block">
          <h2 className="heading text-2xl leading-tight lg:text-3xl">{loc(product.name, locale)}</h2>
          <p className="heading mt-1 text-2xl tabular-nums text-accent-ink" aria-live="polite">
            {formatPrice(price, locale)}
          </p>
          <p className="mt-0.5 text-xs font-semibold text-muted">{d.identity.allPricesTtc}</p>
          {loc(product.description, locale) && <p className="mt-3 text-[15px] leading-snug text-ink/80">{loc(product.description, locale)}</p>}
          <OriginBadge origin={product.origin} className="mt-3" />
          <AllergenChips product={product} className="mt-4 rounded-card border border-line bg-bg p-3.5" />
        </div>

        {(allergenSummary || loc(product.description, locale) || product.origin) && (
          <details className="group border-b border-line bg-surface md:hidden">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
              <Info className="size-4 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{allergenSummary ?? d.allergens.contains + ' : ' + d.allergens.noneDeclared.toLowerCase()}</span>
              <ChevronDown className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="space-y-3 px-4 pb-4">
              {loc(product.description, locale) && <p className="text-sm leading-snug text-ink/80">{loc(product.description, locale)}</p>}
              <OriginBadge origin={product.origin} />
              <AllergenChips product={product} />
            </div>
          </details>
        )}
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
              'relative h-12 min-w-0 flex-1 overflow-hidden rounded-btn px-2.5 sm:px-5 text-[15px] font-bold transition active:scale-[0.98]',
              miss > 0 ? 'bg-ink/10 text-ink/60' : 'bg-accent text-accent-fg shadow-sm hover:brightness-95',
              showErrors && miss > 0 && 'ring-2 ring-danger',
            )}
          >
            {isLast ? (
              // le prix reste toujours visible : c'est le libellé qui se raccourcit sur un petit écran
              <span className="flex min-w-0 items-center justify-center gap-1.5">
                <span className="truncate">
                  {editing ? (
                    dict.product.save
                  ) : (
                    <>
                      <span className="sm:hidden">{dict.hero.add}</span>
                      <span className="hidden sm:inline">{dict.product.addToCart}</span>
                    </>
                  )}
                </span>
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

/* ------------------------------------------------------------------ étapes */

type HeadingRef = React.RefObject<HTMLHeadingElement | null>;

function StepTitle({ title, hint, headingRef, right, badge }: { title: string; hint?: string; headingRef: HeadingRef; right?: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 ref={headingRef} tabIndex={-1} className="heading flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[1.35rem] leading-tight outline-none md:text-[1.6rem]">
          {title}
          {badge}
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
  const d = useDesign();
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
  const statusOf = (optionId: string): { text: string; paid: boolean } | null => {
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
      if (paid === 0) return rules.freeCount > 0 ? { text: dict.product.included, paid: false } : null;
      return included > 0
        ? { text: `${fmt(dict.product.includedCount, { n: included })} · ${fmt(dict.product.extraCost, { price: formatPrice(cents, locale) })}`, paid: false }
        : { text: fmt(dict.product.extraCost, { price: formatPrice(cents, locale) }), paid: true };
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
        badge={
          rules.min > 0 ? (
            <span className="rounded-md bg-accent-soft px-2 py-1 text-[11px] font-extrabold uppercase tracking-wide text-accent-ink">
              {d.sheet.required} · {rules.min}
            </span>
          ) : (
            <span className="rounded-md bg-ink/[0.07] px-2 py-1 text-[11px] font-extrabold uppercase tracking-wide text-muted">{d.sheet.optional}</span>
          )
        }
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
        <p className="-mt-2 mb-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-ink/75">
          <span>{fmt(dict.product.extraInfo, { n: rules.freeCount })}</span>
          {extraCents > 0 && (
            <span className="anim-check rounded-full bg-warn-soft px-2.5 py-0.5 font-bold text-warn">{fmt(dict.product.extraCost, { price: formatPrice(extraCents, locale) })}</span>
          )}
        </p>
      )}
      <div role={single ? 'radiogroup' : 'group'} aria-label={loc(group.name, locale)} className={cn('grid grid-cols-2 gap-3 md:gap-3.5 lg:grid-cols-3', invalid && 'rounded-card ring-4 ring-danger/15')}>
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
  status: { text: string; paid: boolean } | null;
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
      <div ref={imageRef} className="relative aspect-[16/10] w-full overflow-hidden">
        <ItemImage src={option.imageUrl} visual={option.visual} alt="" className="size-full" art="bleed" />
        {selected && (
          <span className="anim-check absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-accent text-accent-fg shadow-md ring-2 ring-surface">
            {repeat ? <span className="text-xs font-extrabold tabular-nums">{qty}</span> : <Check className="size-4" strokeWidth={3} aria-hidden />}
          </span>
        )}
      </div>
      <div className="flex min-h-[3.5rem] flex-col justify-center gap-0.5 px-3 py-2.5">
        <span className="text-[15px] font-bold leading-tight">{label}</span>
        {selected && status ? (
          <span className={cn('text-[13px] font-bold', status.paid ? 'text-warn' : 'text-ok')}>{status.text}</span>
        ) : cost > 0 ? (
          <span className="text-[13px] font-bold text-warn">{formatSurcharge(cost, locale)}</span>
        ) : null}
        {option.origin && <OriginBadge origin={option.origin} className="mt-0.5 w-fit max-w-full" />}
      </div>
    </>
  );

  const shell = cn(
    'relative flex flex-col overflow-hidden rounded-card border-2 bg-surface text-left transition duration-200',
    selected ? 'border-accent bg-accent-soft shadow-card' : 'border-line hover:border-ink/30',
    disabled && 'opacity-45',
  );

  if (repeat) {
    return (
      <div className={shell}>
        <button type="button" disabled={disabled && qty === 0} onClick={() => onQty(1, imageRef.current)} aria-label={`${label} +1`} className="block flex-1 text-left active:scale-[0.99]">
          {body}
        </button>
        {selected && (
          <div className="anim-rise flex items-center justify-center gap-2 border-t border-accent/25 bg-surface p-1.5">
            <button type="button" onClick={() => onQty(-1, null)} aria-label={`${label} −1`} className="grid size-11 place-items-center rounded-full bg-ink/[0.07] hover:bg-ink/[0.12]">
              <Minus className="size-4" aria-hidden />
            </button>
            <span className="min-w-8 text-center text-[16px] font-extrabold tabular-nums">{qty}</span>
            <button type="button" disabled={qty >= max} onClick={() => onQty(1, imageRef.current)} aria-label={`${label} +1`} className="grid size-11 place-items-center rounded-full bg-accent text-accent-fg disabled:opacity-40">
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
      className={cn(shell, 'active:scale-[0.98]')}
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
                className="shrink-0 min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-bold transition hover:border-accent hover:text-accent-ink"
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
                                <button type="button" onClick={() => setQuantity(simple.id, simple.config.quantity - 1)} aria-label={`${loc(p.name, locale)} −1`} className="grid size-11 place-items-center rounded-full bg-ink/[0.07] hover:bg-ink/[0.12]">
                                  <Minus className="size-4" aria-hidden />
                                </button>
                                <span className="min-w-8 text-center text-[15px] font-extrabold tabular-nums">{qty}</span>
                                <button type="button" onClick={add} aria-label={`${loc(p.name, locale)} +1`} className="grid size-11 place-items-center rounded-full bg-accent text-accent-fg">
                                  <Plus className="size-4" aria-hidden />
                                </button>
                              </>
                            ) : (
                              <button type="button" onClick={add} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-accent-ink hover:bg-accent-soft">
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
        <button type="button" onClick={closeProduct} className="min-h-11 w-full text-center text-sm font-semibold text-muted underline-offset-4 hover:underline">
          {dict.upsell.no}
        </button>
      </footer>
    </div>
  );
}
