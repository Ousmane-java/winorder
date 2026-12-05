import { esc, oneLine, safeUrl } from './escape';

/**
 * Un e-mail est décrit par une liste de « blocs » ; ce fichier fabrique à partir d'eux, de façon identique,
 * la version HTML (compatible messageries, adaptée au mobile) et la version texte.
 * Toute valeur passe par `esc` : impossible d'injecter du HTML par un nom de snack ou de produit.
 */
export type Block =
  | { t: 'h'; text: string }
  | { t: 'p'; text: string }
  | { t: 'button'; label: string; url: string }
  | { t: 'kv'; rows: [string, string][] }
  | { t: 'list'; items: string[] }
  | { t: 'note'; text: string }
  | { t: 'alert'; text: string };

export type Rendered = { subject: string; html: string; text: string };

export type LayoutOptions = {
  locale: 'fr' | 'en';
  subject: string;
  preheader: string;
  blocks: Block[];
  tenantName: string | null;
  /** lien « gérer mes e-mails » (e-mails facultatifs seulement) */
  settingsUrl?: string | null;
  /** phrase de bas de page (pourquoi je reçois ceci) */
  reason: string;
};

const COLORS = { ink: '#18181b', muted: '#71717a', line: '#e4e4e7', bg: '#f4f4f5', accent: '#E4572E', danger: '#b42318', dangerBg: '#fef3f2' };
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function htmlBlock(b: Block): string {
  switch (b.t) {
    case 'h':
      return `<h1 style="margin:0 0 12px;font:700 22px/1.25 ${FONT};color:${COLORS.ink};">${esc(b.text)}</h1>`;
    case 'p':
      return `<p style="margin:0 0 14px;font:400 16px/1.55 ${FONT};color:${COLORS.ink};">${esc(b.text)}</p>`;
    case 'note':
      return `<p style="margin:0 0 14px;font:400 13px/1.5 ${FONT};color:${COLORS.muted};">${esc(b.text)}</p>`;
    case 'alert':
      return `<div style="margin:0 0 16px;padding:12px 14px;border-radius:10px;background:${COLORS.dangerBg};color:${COLORS.danger};font:600 15px/1.45 ${FONT};">${esc(b.text)}</div>`;
    case 'button': {
      const url = safeUrl(b.url);
      if (!url) return '';
      return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;"><tr><td style="border-radius:10px;background:${COLORS.accent};"><a href="${esc(url)}" style="display:inline-block;padding:13px 22px;font:700 16px/1 ${FONT};color:#ffffff;text-decoration:none;border-radius:10px;">${esc(b.label)}</a></td></tr></table>`;
    }
    case 'kv':
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border:1px solid ${COLORS.line};border-radius:10px;border-collapse:separate;">${b.rows
        .map(
          ([k, v], i) =>
            `<tr><td style="padding:10px 14px;font:400 14px/1.4 ${FONT};color:${COLORS.muted};${i > 0 ? `border-top:1px solid ${COLORS.line};` : ''}">${esc(k)}</td><td align="right" style="padding:10px 14px;font:700 15px/1.4 ${FONT};color:${COLORS.ink};${i > 0 ? `border-top:1px solid ${COLORS.line};` : ''}">${esc(v)}</td></tr>`,
        )
        .join('')}</table>`;
    case 'list':
      return `<ul style="margin:0 0 16px;padding:0 0 0 20px;font:400 16px/1.6 ${FONT};color:${COLORS.ink};">${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
  }
}

function textBlock(b: Block): string {
  switch (b.t) {
    case 'h':
      return b.text.toUpperCase();
    case 'p':
    case 'note':
    case 'alert':
      return b.text;
    case 'button': {
      const url = safeUrl(b.url);
      return url ? `${b.label} : ${url}` : '';
    }
    case 'kv':
      return b.rows.map(([k, v]) => `${k} : ${v}`).join('\n');
    case 'list':
      return b.items.map((i) => `- ${i}`).join('\n');
  }
}

export function renderBlocks(o: LayoutOptions): Rendered {
  const subject = oneLine(o.subject, 200) || 'Winorder';
  const brand = o.tenantName ? `${oneLine(o.tenantName, 60)} · Winorder` : 'Winorder';
  const prefs = safeUrl(o.settingsUrl ?? '');
  const prefsLabel = o.locale === 'en' ? 'Manage my emails' : 'Gérer mes e-mails';
  const html = `<!doctype html>
<html lang="${o.locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${COLORS.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(oneLine(o.preheader, 140))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.bg};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${COLORS.line};border-radius:16px;">
<tr><td style="padding:18px 28px;border-bottom:1px solid ${COLORS.line};font:700 14px/1 ${FONT};color:${COLORS.accent};letter-spacing:.02em;">${esc(brand)}</td></tr>
<tr><td style="padding:26px 28px 8px;">${o.blocks.map(htmlBlock).join('\n')}</td></tr>
<tr><td style="padding:14px 28px 24px;border-top:1px solid ${COLORS.line};font:400 12px/1.5 ${FONT};color:${COLORS.muted};">${esc(o.reason)}${prefs ? ` <a href="${esc(prefs)}" style="color:${COLORS.muted};">${esc(prefsLabel)}</a>` : ''}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [o.blocks.map(textBlock).filter(Boolean).join('\n\n'), `--\n${o.reason}${prefs ? `\n${prefsLabel} : ${prefs}` : ''}`].join('\n\n');
  return { subject, html, text };
}
