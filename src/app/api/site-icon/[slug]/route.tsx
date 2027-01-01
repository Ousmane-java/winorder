import { ImageResponse } from 'next/og';
import { connection } from 'next/server';
import sharp from 'sharp';
import { getSiteIdentity, type SiteIdentity } from '@/lib/data/site-identity';
import { ICON_SIZES, initialOf, type IconSize } from '@/lib/site-identity';

const CACHE = 'public, max-age=3600, s-maxage=86400';
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;

/** Seules les images rangées dans NOTRE stockage sont relues par le serveur (jamais une adresse saisie librement). */
async function storedImage(url: string | null): Promise<Buffer | null> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
  if (!url || !base || !url.startsWith(`${base}/storage/v1/object/public/`) || url.includes('..')) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!res.ok) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return bytes.length <= MAX_SOURCE_BYTES ? bytes : null;
  } catch {
    return null;
  }
}

const picture = (body: Buffer, type: string) => new Response(new Uint8Array(body), { headers: { 'Content-Type': type, 'Cache-Control': CACHE } });

async function icon(site: SiteIdentity, size: IconSize): Promise<Response> {
  // l'iPhone arrondit lui-même ses icônes et refuse la transparence
  const radius = size === 180 || size === 512 ? 0 : Math.round(size * 0.22);
  const logo = await storedImage(site.logoUrl);
  if (logo) {
    try {
      const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="#fff"/></svg>`);
      const square = await sharp(logo).resize(size, size, { fit: 'cover' }).flatten({ background: '#ffffff' }).toBuffer();
      return picture(await sharp(square).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer(), 'image/png');
    } catch {
      /* logo illisible : l'initiale prend la place */
    }
  }
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: site.accent, color: site.accentText, borderRadius: radius, fontSize: Math.round(size * 0.62), fontWeight: 700 }}>
        {initialOf(site.name)}
      </div>
    ),
    { width: size, height: size, headers: { 'Cache-Control': CACHE } },
  );
}

/** Grande image affichée quand on envoie le lien du snack (WhatsApp, SMS, réseaux) : sa photo, sinon son nom sur sa couleur. */
async function share(site: SiteIdentity): Promise<Response> {
  const photo = await storedImage(site.heroImageUrl);
  if (photo) {
    try {
      return picture(await sharp(photo).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer(), 'image/jpeg');
    } catch {
      /* photo illisible : le nom prend la place */
    }
  }
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: site.accent, color: site.accentText, fontSize: 96, fontWeight: 700, padding: 60, textAlign: 'center' }}>
        {site.name}
      </div>
    ),
    { width: 1200, height: 630, headers: { 'Cache-Control': CACHE } },
  );
}

export async function GET(request: Request, ctx: RouteContext<'/api/site-icon/[slug]'>) {
  await connection();
  const { slug } = await ctx.params;
  const wanted = new URL(request.url).searchParams.get('s') ?? '32';
  const size = ICON_SIZES.find((s) => String(s) === wanted);
  if (!size && wanted !== 'share') return new Response(null, { status: 400 });
  const site = await getSiteIdentity(slug);
  if (!site) return new Response(null, { status: 404 });
  return size ? icon(site, size) : share(site);
}
