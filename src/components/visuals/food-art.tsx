import type { ReactNode } from 'react';
import type { Visual } from '@/lib/visuals';

/**
 * Illustrations vectorielles des plats, sauces, garnitures et boissons.
 * Dessin plat, ombre au sol, une couleur principale (`tone`) : elles servent de photo de secours
 * tant que le snack n'a pas envoyé les siennes, et restent nettes à toutes les tailles.
 */

/** Éclaircit (amt > 0) ou fonce (amt < 0) une couleur hex ou hsl(). */
export function shade(color: string, amt: number): string {
  const hsl = color.match(/^hsl\((\d+(?:\.\d+)?) (\d+)% (\d+)%\)$/);
  if (hsl) return `hsl(${hsl[1]} ${hsl[2]}% ${Math.max(6, Math.min(94, Number(hsl[3]) + amt * 40))}%)`;
  let h = color.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (h.length < 6) return color;
  const ch = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const out = ch.map((v) => Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt)));
  return `#${out.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
}

const INK = '#2B1D14';

function Shadow({ rx = 32, y = 88 }: { rx?: number; y?: number }) {
  return <ellipse cx="50" cy={y} rx={rx} ry="4.5" fill="#000" opacity=".16" />;
}

function Svg({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <svg viewBox="0 0 100 100" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} className="absolute inset-0 size-full">
      {children}
    </svg>
  );
}

/* ---------- plats ---------- */

function Tacos({ tone }: Visual) {
  const dark = shade(tone, -0.22);
  return (
    <g transform="rotate(-7 50 56)">
      <Shadow rx={36} y={86} />
      {/* frites qui dépassent */}
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={74 + i * 2.2} y={36 + i * 5 - (i % 2) * 3} width="5" height="19" rx="1.6" fill="#F4C84E" transform={`rotate(${-20 + i * 11} ${77 + i * 2} ${55})`} />
      ))}
      <rect x="12" y="38" width="74" height="40" rx="19" fill={tone} />
      <rect x="12" y="38" width="74" height="14" rx="7" fill={shade(tone, 0.28)} opacity=".55" />
      {/* grill */}
      {[24, 38, 52, 66].map((x) => (
        <path key={x} d={`M${x} 42 l9 32`} stroke={dark} strokeWidth="3.4" strokeLinecap="round" opacity=".55" />
      ))}
      {/* ouverture fourrée */}
      <ellipse cx="80" cy="58" rx="9" ry="19" fill={shade(tone, -0.45)} />
      <path d="M79 42 q-11 6-9 15 q2 9 9 12 q-3-8 1-14 q4-6-1-13z" fill="#F2B823" />
      <path d="M80 56 q10-3 9 8 q-1 9-8 8 q-3-8-1-16z" fill="#F7CF4B" />
      <circle cx="72" cy="66" r="4" fill="#C03A2B" />
      <circle cx="76" cy="47" r="3.4" fill="#59A13F" />
      <path d="M82 70 q-1 9 2 13 q3-5 1-12z" fill="#F2B823" />
      <path d="M17 44 q22-9 44-5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".45" fill="none" />
    </g>
  );
}

function Burger({ tone, n = 1 }: Visual) {
  const scale = n >= 3 ? 0.8 : n === 2 ? 0.9 : 1;
  const patties = Math.min(3, Math.max(1, n));
  const bun = tone;
  let y = 76;
  const parts: ReactNode[] = [];
  parts.push(<path key="bb" d={`M17 ${y} h66 q0 12-12 12 h-42 q-12 0-12-12z`} fill={shade(bun, -0.08)} />);
  for (let i = 0; i < patties; i++) {
    y -= 10;
    parts.push(<rect key={`p${i}`} x="14" y={y} width="72" height="11" rx="5.5" fill="#5B3320" />);
    parts.push(<rect key={`ph${i}`} x="20" y={y + 1.5} width="40" height="2.4" rx="1.2" fill="#8A5636" opacity=".8" />);
    if (i === patties - 1) {
      parts.push(<path key="ch" d={`M15 ${y} h70 l-8 9 l-8-5 l-10 8 l-10-8 l-10 5 l-8-9z`} fill="#F5A623" />);
      y -= 1;
    }
  }
  y -= 4;
  parts.push(<path key="le" d={`M13 ${y + 6} q5-9 10-3 q5-8 10-1 q5-8 10-1 q5-7 10 0 q5-7 10 0 q5-6 9 2 q2 8-6 7 h-48 q-12 1-5-4z`} fill="#58A83F" />);
  parts.push(<rect key="to" x="19" y={y + 6} width="62" height="7" rx="3.5" fill="#D8412C" />);
  y += 6;
  const top = y - 4;
  parts.push(<path key="tb" d={`M15 ${top} q0-27 35-27 q35 0 35 27z`} fill={bun} />);
  parts.push(<path key="th" d={`M24 ${top - 8} q8-12 26-12`} stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".4" />);
  [[34, -17], [50, -22], [66, -17], [42, -10], [58, -10]].forEach(([x, dy], i) =>
    parts.push(<ellipse key={`s${i}`} cx={x} cy={top + (dy ?? 0)} rx="3" ry="1.7" fill="#FFF3D6" transform={`rotate(${i * 25 - 40} ${x} ${top + (dy ?? 0)})`} />),
  );
  return (
    <>
      <Shadow rx={34} />
      <g transform={`translate(50 88) scale(${scale}) translate(-50 -88)`}>{parts}</g>
    </>
  );
}

function Sandwich({ tone }: Visual) {
  return (
    <g transform="rotate(-8 50 55)">
      <Shadow rx={36} y={85} />
      {/* pain ouvert */}
      <path d="M10 56 q0 22 20 22 h40 q20 0 20-22z" fill={shade(tone, -0.1)} />
      <path d="M12 54 h76" stroke={shade(tone, -0.3)} strokeWidth="2" />
      {/* garniture */}
      <path d="M11 52 q6-9 12-3 q6-9 12-1 q6-9 12-1 q6-8 12 0 q6-8 12 0 q6-6 14 3 q1 8-8 8 h-62 q-14 1-12-6z" fill="#58A83F" />
      <rect x="14" y="52" width="72" height="8" rx="4" fill="#9A5A32" />
      <circle cx="26" cy="49" r="5" fill="#D8412C" /><circle cx="48" cy="48" r="5" fill="#D8412C" /><circle cx="70" cy="49" r="5" fill="#D8412C" />
      <path d="M20 58 q30 6 60 0" stroke="#F3EBD6" strokeWidth="3.4" strokeLinecap="round" fill="none" />
      {/* dessus soulevé */}
      <path d="M8 46 q2-26 42-26 q40 0 42 26 q-10-7-42-7 q-32 0-42 7z" fill={tone} transform="rotate(-2 50 40)" />
      <path d="M22 34 q10-9 26-9" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".4" />
    </g>
  );
}

function Wrap({ tone }: Visual) {
  return (
    <g transform="rotate(-12 50 54)">
      <Shadow rx={38} y={84} />
      {/* papier alu, côté droit */}
      <rect x="36" y="34" width="54" height="42" rx="15" fill="#D9DEE3" />
      <path d="M46 38 l-2 34 M57 37 l-1 38 M68 37 l1 38 M79 38 l2 34" stroke="#fff" strokeWidth="2.2" opacity=".75" />
      <path d="M36 44 q6 10 0 24" stroke="#B4BCC4" strokeWidth="1.8" fill="none" />
      {/* galette roulée, côté gauche */}
      <rect x="10" y="32" width="56" height="46" rx="17" fill={tone} />
      <rect x="14" y="35" width="48" height="12" rx="6" fill={shade(tone, 0.3)} opacity=".55" />
      <path d="M22 70 q22 6 42 0" stroke={shade(tone, -0.22)} strokeWidth="2.2" strokeLinecap="round" fill="none" opacity=".6" />
      {/* garniture qui dépasse à gauche */}
      <ellipse cx="14" cy="55" rx="8" ry="20" fill={shade(tone, -0.5)} />
      <path d="M12 36 q-9 4-8 13 q-7 3-4 10 q-6 6 2 11 q6 5 12 0 q-4-17-2-34z" fill="#58A83F" />
      <circle cx="9" cy="48" r="5" fill="#D8412C" />
      <path d="M6 60 q6-4 10 2 q2 7-6 8 q-6-1-4-10z" fill="#9A5A32" />
      <path d="M15 40 q7 8 6 20" stroke="#F3EBD6" strokeWidth="3.2" strokeLinecap="round" fill="none" />
    </g>
  );
}

function Salad({ tone }: Visual) {
  return (
    <>
      <Shadow rx={32} y={86} />
      <path d="M14 52 h72 q-2 28-36 28 q-34 0-36-28z" fill="#F4F1EA" />
      <path d="M14 52 h72" stroke="#D9D4C8" strokeWidth="3" />
      <path d="M14 52 q2-14 14-12 q4-14 18-8 q10-10 22 0 q14-4 18 10 q4 6-2 10z" fill={tone} />
      <path d="M26 46 q6-8 14-2 q8-8 16-2 q8-6 14 2" stroke={shade(tone, 0.3)} strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx="34" cy="44" r="6" fill="#D8412C" /><circle cx="60" cy="40" r="6" fill="#D8412C" />
      {[[46, 46], [52, 43], [70, 46], [28, 40], [66, 50]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="2.8" fill="#F5C518" />
      ))}
      <path d="M44 38 l12 4 -4 8z" fill="#F7F3E8" />
    </>
  );
}

function Fries({ tone, variant }: Visual) {
  const heights = [34, 28, 38, 26, 36, 30, 34];
  return (
    <>
      <Shadow rx={26} y={88} />
      {heights.map((h, i) => (
        <rect key={i} x={24 + i * 8.8} y={78 - h - 22} width="7.4" height={h + 6} rx="2" fill={shade(tone, i % 2 ? 0 : 0.12)} transform={`rotate(${(i - 3) * 4} ${28 + i * 8.8} 70)`} />
      ))}
      {variant === 'cheese' && (
        <>
          <path d="M26 50 q12-8 26-2 q14-8 24 2 q2 8-6 10 q-4 8-10 2 q-8 8-14 0 q-12 4-18-4 q-8-2-2-8z" fill="#F2A71B" />
          <path d="M34 50 q8-4 14-1" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".5" fill="none" />
        </>
      )}
      {variant === 'onion' && [38, 52, 64].map((x, i) => <circle key={x} cx={x} cy={52 + (i % 2) * 5} r="6" fill="none" stroke="#E3A33F" strokeWidth="3.4" />)}
      <path d="M20 56 h60 l-6 32 q-1 4-5 4 h-38 q-4 0-5-4z" fill="#D8352A" />
      <path d="M20 56 h60 l-1 6 h-58z" fill="#B82A21" />
      <path d="M38 66 q12 8 24 0" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" fill="none" opacity=".92" />
    </>
  );
}

function Drink({ tone, variant }: Visual) {
  const dark = shade(tone, -0.25);
  if (variant === 'bottle') {
    return (
      <>
        <Shadow rx={20} y={90} />
        <rect x="42" y="8" width="16" height="9" rx="3" fill={shade(tone, -0.1)} />
        <path d="M44 17 h12 v10 q10 6 10 18 v38 q0 7-8 7 h-16 q-8 0-8-7 v-38 q0-12 10-18z" fill={tone} opacity=".28" />
        <path d="M44 17 h12 v10 q10 6 10 18 v38 q0 7-8 7 h-16 q-8 0-8-7 v-38 q0-12 10-18z" fill="none" stroke={tone} strokeWidth="2.4" />
        <path d="M34 62 h32 v26 q0 4-5 4 h-22 q-5 0-5-4z" fill={tone} opacity=".85" />
        <rect x="34" y="46" width="32" height="14" fill={dark} />
        <text x="50" y="57" textAnchor="middle" fontSize="9" fontWeight="800" fill="#fff">H₂O</text>
        <path d="M40 34 q0 10 0 18" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" opacity=".7" />
      </>
    );
  }
  return (
    <>
      <Shadow rx={20} y={90} />
      <rect x="28" y="12" width="44" height="78" rx="9" fill={tone} />
      <rect x="28" y="12" width="44" height="12" rx="6" fill="#D5DADF" />
      <rect x="28" y="78" width="44" height="12" rx="6" fill="#D5DADF" />
      <ellipse cx="50" cy="18" rx="12" ry="2.6" fill="#9AA3AB" />
      <rect x="28" y="38" width="44" height="26" fill={dark} />
      <path d="M50 42 q-8 10-8 14 a8 8 0 0 0 16 0 q0-4-8-14z" fill="#fff" opacity=".95" />
      <path d="M36 26 v58" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" opacity=".38" />
    </>
  );
}

function Dessert({ tone, variant }: Visual) {
  if (variant === 'tiramisu') {
    return (
      <>
        <Shadow rx={32} y={84} />
        <path d="M16 46 l62 -10 12 12 v28 q0 6-6 6 h-62 q-6 0-6-6z" fill="#F4E3BD" />
        <path d="M16 46 h74 v10 h-74z" fill="#5A3420" />
        <path d="M16 60 h74 v6 h-74z" fill="#7A4A2B" />
        <path d="M16 70 h74 v4 h-74z" fill="#F7F0DC" />
        <path d="M16 46 l62 -10 12 12z" fill="#3E2415" />
        <circle cx="38" cy="43" r="1.6" fill="#7A4A2B" /><circle cx="56" cy="40" r="1.6" fill="#7A4A2B" /><circle cx="70" cy="42" r="1.6" fill="#7A4A2B" />
      </>
    );
  }
  if (variant === 'tart') {
    return (
      <>
        <Shadow rx={34} y={80} />
        <path d="M10 70 L48 22 q8-4 14 4 L92 70 q2 10-8 10 H18 q-10 0-8-10z" fill={tone} />
        <path d="M18 66 L50 28 L84 66z" fill="#5A3420" />
        <path d="M30 62 L50 38 L70 62z" fill="#7A4A2B" />
        {[[44, 54], [56, 56], [50, 46], [62, 62], [38, 62]].map(([x, y], i) => <path key={i} d={`M${x} ${y} l5 -3 l3 5 l-5 3z`} fill="#E6B24B" />)}
      </>
    );
  }
  return (
    <>
      <Shadow rx={30} y={86} />
      <path d="M18 44 q32-18 64 0 v34 q-32 12-64 0z" fill="#F3D9B1" />
      <path d="M18 44 q32-18 64 0 q-32 12-64 0z" fill={tone} />
      <path d="M18 60 q32 12 64 0" stroke={shade(tone, -0.3)} strokeWidth="5" fill="none" />
      <circle cx="50" cy="30" r="7" fill="#D8352A" /><path d="M50 24 q4-8 8-8" stroke="#3E7B2B" strokeWidth="2.4" fill="none" />
    </>
  );
}

/* ---------- viandes ---------- */

function Meat({ tone, variant }: Visual) {
  const dark = shade(tone, -0.3);
  const light = shade(tone, 0.25);
  if (variant === 'sausage') {
    return (
      <>
        <Shadow rx={32} y={82} />
        {[[24, 36, -6], [18, 58, 4]].map(([x, y, r], i) => (
          <g key={i} transform={`rotate(${r} 50 ${y})`}>
            <rect x={x} y={y! - 10} width="64" height="20" rx="10" fill={tone} />
            <rect x={x! + 6} y={y! - 7} width="52" height="5" rx="2.5" fill={light} opacity=".55" />
            {[18, 32, 46].map((dx) => <path key={dx} d={`M${x! + dx} ${y! - 9} l6 18`} stroke={dark} strokeWidth="2.4" strokeLinecap="round" opacity=".5" />)}
          </g>
        ))}
      </>
    );
  }
  if (variant === 'breaded' || variant === 'cordon') {
    return (
      <>
        <Shadow rx={32} y={84} />
        {[[30, 52, -12], [62, 44, 10], [50, 68, -4]].map(([x, y, r], i) => (
          <g key={i} transform={`rotate(${r} ${x} ${y})`}>
            <path d={`M${x! - 20} ${y} q0-15 14-16 q16-2 26 4 q8 8 2 18 q-10 12-26 8 q-16-2-16-14z`} fill={tone} />
            <path d={`M${x! - 14} ${y! - 8} q10-6 22-2`} stroke={light} strokeWidth="3" strokeLinecap="round" fill="none" opacity=".7" />
            {[[-6, 2], [4, -4], [8, 8], [-12, 6]].map(([dx, dy], j) => <circle key={j} cx={x! + dx!} cy={y! + dy!} r="1.3" fill={dark} opacity=".5" />)}
          </g>
        ))}
        {variant === 'cordon' && <path d="M52 62 q6-2 10 4 q-4 6-10 4z" fill="#F7CF4B" />}
      </>
    );
  }
  if (variant === 'patty') {
    return (
      <>
        <Shadow rx={30} y={78} />
        <ellipse cx="50" cy="58" rx="36" ry="22" fill={dark} />
        <ellipse cx="50" cy="52" rx="36" ry="22" fill={tone} />
        {[30, 44, 58, 72].map((x) => <path key={x} d={`M${x} 38 l12 28`} stroke={dark} strokeWidth="4" strokeLinecap="round" opacity=".5" />)}
        <ellipse cx="38" cy="42" rx="12" ry="4" fill={light} opacity=".35" />
      </>
    );
  }
  // morceaux (kebab, brochette, haché)
  return (
    <>
      <Shadow rx={34} y={82} />
      {[[26, 58, 24, 16, -15], [50, 62, 26, 17, 8], [70, 54, 22, 15, 20], [38, 42, 24, 16, 6], [60, 38, 22, 15, -10]].map(([x, y, w, h, r], i) => (
        <g key={i} transform={`rotate(${r} ${x} ${y})`}>
          <rect x={x! - w! / 2} y={y! - h! / 2} width={w} height={h} rx="7" fill={i % 2 ? shade(tone, 0.08) : tone} />
          <rect x={x! - w! / 2 + 3} y={y! - h! / 2 + 2} width={w! - 8} height="3" rx="1.5" fill={light} opacity=".5" />
          <path d={`M${x! - 4} ${y! - h! / 2 + 2} l5 ${h! - 4}`} stroke={dark} strokeWidth="2" strokeLinecap="round" opacity=".35" />
        </g>
      ))}
    </>
  );
}

/* ---------- sauces, crudités, fromages ---------- */

function Sauce({ tone }: Visual) {
  const dark = shade(tone, -0.22);
  return (
    <>
      <Shadow rx={34} y={84} />
      <path d="M14 52 q0 30 36 30 q36 0 36-30z" fill="#F7F5F0" />
      <path d="M14 52 q0 30 36 30 q36 0 36-30" fill="none" stroke="#DAD5C9" strokeWidth="2" />
      <ellipse cx="50" cy="52" rx="36" ry="14" fill="#FFFFFF" />
      <ellipse cx="50" cy="52" rx="29" ry="10.5" fill={dark} />
      <ellipse cx="50" cy="50.5" rx="29" ry="10" fill={tone} stroke={shade(tone, -0.3)} strokeWidth="1.2" />
      <path d="M30 51 q9-7 20-3 q11 4 20-2" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".55" />
      <path d="M38 55 q12 5 26 0" stroke={dark} strokeWidth="2.4" strokeLinecap="round" fill="none" opacity=".5" />
      <path d="M70 24 q8 12 0 20 q-8-8 0-20z" fill={tone} />
      <path d="M68 30 q0 5 2 8" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".6" fill="none" />
    </>
  );
}

function Veg({ variant, tone }: Visual) {
  if (variant === 'tomato') {
    return (
      <>
        <Shadow rx={26} y={84} />
        <circle cx="50" cy="52" r="30" fill="#D8352A" />
        <ellipse cx="40" cy="38" rx="9" ry="5.5" fill="#fff" opacity=".35" transform="rotate(-25 40 38)" />
        <path d="M50 22 l5 8 8-2-4 8 7 4-9 1-1 8-6-6-6 6-1-8-9-1 7-4-4-8 8 2z" fill="#4E9A3A" />
      </>
    );
  }
  if (variant === 'onion') {
    return (
      <>
        <Shadow rx={30} y={84} />
        {[30, 22, 14].map((r, i) => (
          <circle key={r} cx="50" cy="52" r={r} fill="none" stroke={['#C86BB2', '#E0A4D0', '#F4D7EC'][i]} strokeWidth="6" />
        ))}
        <circle cx="50" cy="52" r="5" fill="#F7E3F1" />
      </>
    );
  }
  if (variant === 'corn') {
    return (
      <>
        <Shadow rx={28} y={86} />
        <g transform="rotate(-18 50 54)">
          <path d="M18 54 q0-16 14-16 h36 q14 0 14 16 q0 16-14 16 h-36 q-14 0-14-16z" fill="#F4C21F" />
          {[0, 1, 2, 3, 4, 5].flatMap((c) => [0, 1, 2].map((r) => <circle key={`${c}${r}`} cx={28 + c * 9} cy={44 + r * 10} r="3.2" fill="#FBE26A" />))}
          <path d="M12 54 q-8-10 0-20 q10 6 12 20 q-2 12-12 20 q-8-10 0-20z" fill="#5FA845" />
        </g>
      </>
    );
  }
  return (
    <>
      <Shadow rx={32} y={84} />
      <path d="M12 62 q-4-20 14-24 q4-14 20-10 q14-10 26 4 q16 2 14 22 q4 12-8 16 h-56 q-12-2-10-8z" fill={tone} />
      <path d="M22 62 q6-16 18-14 M46 66 q4-18 16-16 M70 60 q2-12 10-14" stroke={shade(tone, 0.35)} strokeWidth="3.2" strokeLinecap="round" fill="none" />
      <path d="M30 46 q8-8 16-2 q8-8 18-2" stroke={shade(tone, -0.2)} strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </>
  );
}

function Cheese({ variant, tone }: Visual) {
  const dark = shade(tone, -0.2);
  if (variant === 'dollop') {
    return (
      <>
        <Shadow rx={28} y={84} />
        <path d="M18 72 q-4-14 8-18 q-2-14 14-16 q4-12 18-6 q12-6 20 6 q14 4 8 20 q6 10-6 14 h-50 q-10-2-12-0z" fill={tone} stroke="#D8D0B8" strokeWidth="1.6" />
        <path d="M34 50 q10-8 22-2" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M30 70 q20 6 40 0" stroke="#E0D9C4" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      </>
    );
  }
  if (variant === 'wedge') {
    return (
      <>
        <Shadow rx={34} y={80} />
        <path d="M10 70 L56 28 L92 52 V76 H10z" fill={tone} />
        <path d="M10 70 L56 28 L92 52 L52 62z" fill={shade(tone, 0.22)} />
        <path d="M10 70 L52 62 L92 52 V76 H10z" fill={tone} />
        {[[30, 70, 4], [52, 72, 5.4], [74, 66, 4.2], [44, 68, 2.4]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={dark} opacity=".6" />)}
      </>
    );
  }
  return (
    <>
      <Shadow rx={34} y={84} />
      <g transform="rotate(-6 50 54)">
        <path d="M14 30 h72 v30 q-4 4-6 12 q-3 8-9 2 q-3-7-8 0 q-5 8-10 0 q-4-6-8 2 q-5 8-10 0 q-3-8-9 0 q-8-4-12-12z" fill={tone} />
        <path d="M14 30 h72 v8 h-72z" fill={shade(tone, 0.28)} />
        <path d="M22 46 q12-5 24 0 M54 44 q10-4 20 0" stroke={dark} strokeWidth="2.4" strokeLinecap="round" fill="none" opacity=".4" />
      </g>
    </>
  );
}

function Plate({ tone }: Visual) {
  return (
    <>
      <Shadow rx={36} y={78} />
      <ellipse cx="50" cy="56" rx="38" ry="22" fill="#F4F1EA" />
      <ellipse cx="50" cy="54" rx="26" ry="14" fill={tone} opacity=".85" />
      <path d="M36 50 q14-8 28 0" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".5" />
    </>
  );
}

export function FoodArt({ visual, title }: { visual: Visual; title?: string }) {
  const v = visual;
  const art =
    v.kind === 'tacos' ? <Tacos {...v} />
    : v.kind === 'burger' ? <Burger {...v} />
    : v.kind === 'sandwich' ? <Sandwich {...v} />
    : v.kind === 'wrap' ? <Wrap {...v} />
    : v.kind === 'salad' ? <Salad {...v} />
    : v.kind === 'fries' ? <Fries {...v} />
    : v.kind === 'drink' ? <Drink {...v} />
    : v.kind === 'dessert' ? <Dessert {...v} />
    : v.kind === 'meat' ? <Meat {...v} />
    : v.kind === 'sauce' ? <Sauce {...v} />
    : v.kind === 'veg' ? <Veg {...v} />
    : v.kind === 'cheese' ? <Cheese {...v} />
    : <Plate {...v} />;
  return <Svg title={title}>{art}</Svg>;
}

export { INK as ART_INK };
