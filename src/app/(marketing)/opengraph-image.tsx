import { ImageResponse } from 'next/og';

export const alt = 'Le site, la commande, le paiement et le marketing de votre restaurant, au même endroit.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Aperçu affiché quand le site est partagé (WhatsApp, LinkedIn, Instagram…). */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#f2efe9', padding: 72, color: '#171512' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 40, fontWeight: 700 }}>
          <svg width="64" height="56" viewBox="0 0 32 28" fill="none">
            <path d="M2 4 L9 24 L16 9 L23 24 L28 10" stroke="#171512" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="29" cy="5" r="2.6" fill="#e4572e" />
          </svg>
          Winorder
          <span style={{ fontSize: 24, fontWeight: 500, color: '#6b665e', letterSpacing: 4, marginLeft: 8, textTransform: 'uppercase' }}>by Wincom</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', fontSize: 112, lineHeight: 1.02, fontFamily: 'serif' }}>
          <span style={{ color: '#6b665e' }}>Vos clients commandent.</span>
          <span>
            Vous <span style={{ color: '#a8895a', fontStyle: 'italic', marginLeft: 24 }}>cuisinez.</span>
          </span>
        </div>
        <div style={{ display: 'flex', fontSize: 30, color: '#6b665e' }}>Le site, la commande, le paiement et le marketing de votre restaurant, au même endroit.</div>
      </div>
    ),
    size,
  );
}
