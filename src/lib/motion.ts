/**
 * Petits utilitaires de mouvement (Web Animations API, aucune dépendance).
 * Tout est désactivé quand l'appareil demande « moins d'animations ».
 */

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Fait « voler » une copie d'un élément vers un autre (ex. la vignette d'une sauce vers l'assiette,
 * puis l'assiette vers le panier). La copie vit dans le conteneur du snack pour garder ses couleurs.
 */
export function flyClone(
  from: HTMLElement,
  to: HTMLElement,
  opts: { duration?: number; scaleTo?: number; arc?: number; fadeOut?: boolean } = {},
): Promise<void> {
  if (prefersReducedMotion()) return Promise.resolve();
  const root = from.closest<HTMLElement>('[data-site-root]');
  if (!root) return Promise.resolve();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  if (a.width === 0 || b.width === 0) return Promise.resolve();

  const clone = from.cloneNode(true) as HTMLElement;
  const radius = getComputedStyle(from).borderRadius;
  Object.assign(clone.style, {
    position: 'fixed',
    left: `${a.left}px`,
    top: `${a.top}px`,
    width: `${a.width}px`,
    height: `${a.height}px`,
    margin: '0',
    zIndex: '9999',
    pointerEvents: 'none',
    borderRadius: radius,
    transformOrigin: 'center',
    willChange: 'transform, opacity',
    boxShadow: '0 12px 30px rgba(0,0,0,.28)',
  } satisfies Partial<CSSStyleDeclaration>);
  clone.setAttribute('aria-hidden', 'true');
  clone.removeAttribute('id');
  root.appendChild(clone);

  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const end = opts.scaleTo ?? Math.max(0.12, Math.min(1, b.width / a.width));
  const arc = opts.arc ?? Math.min(120, Math.abs(dy) * 0.35 + 30);

  const animation = clone.animate(
    [
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - arc}px) scale(${(1 + end) / 2 + 0.1})`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(${end})`, opacity: opts.fadeOut === false ? 1 : 0.15 },
    ],
    { duration: opts.duration ?? 650, easing: 'cubic-bezier(0.45, 0, 0.2, 1)', fill: 'forwards' },
  );
  return animation.finished.then(
    () => clone.remove(),
    () => clone.remove(),
  );
}

/** Petite vibration (téléphones) : un retour physique discret quand on touche un ingrédient. */
export function haptic(pattern: number | number[] = 12) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* non supporté */
  }
}
