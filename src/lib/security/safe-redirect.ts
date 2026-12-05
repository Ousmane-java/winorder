/**
 * Redirection après connexion : UNIQUEMENT vers une page de ce site.
 * Refuse : adresse absolue, `//autre-site`, `/\autre-site` (certains navigateurs lisent `\` comme `/`), caractères de contrôle,
 * et tout ce qui, une fois interprété, sortirait de notre origine.
 */
export function safeNext(value: unknown, fallback = '/admin'): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 300) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  try {
    const url = new URL(value, 'http://interne.invalid');
    if (url.origin !== 'http://interne.invalid') return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
