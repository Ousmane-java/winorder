import { csvCell, csvEuros } from '@/lib/csv';
import type { DayRow, Report } from '@/lib/stats-report';

/** Colonnes de l'export comptable : une ligne par jour (ou par mois) + une ligne « Total ». */
const HEADER = [
  'Commandes encaissées',
  'Encaissé en ligne (€)',
  'Encaissé comptoir (€)',
  'Total encaissé (€)',
  'Remises (€)',
  'Annulations (nombre)',
  'Annulations (€)',
  'Commandé (€)',
];

type Row = {
  label: string;
  orders: number;
  onlineCents: number;
  counterCents: number;
  collectedCents: number;
  discountCents: number;
  cancelledOrders: number;
  cancelledCents: number;
  orderedCents: number;
};

const fromDay = (d: DayRow): Row => ({
  label: d.date,
  orders: d.orders,
  onlineCents: d.onlineCents,
  counterCents: d.counterCents,
  collectedCents: d.collectedCents,
  discountCents: d.discountCents,
  cancelledOrders: d.cancelled.orders,
  cancelledCents: d.cancelled.cents,
  orderedCents: d.orderedCents,
});

function sum(label: string, rows: Row[]): Row {
  const zero: Row = { label, orders: 0, onlineCents: 0, counterCents: 0, collectedCents: 0, discountCents: 0, cancelledOrders: 0, cancelledCents: 0, orderedCents: 0 };
  return rows.reduce<Row>(
    (t, r) => ({
      label,
      orders: t.orders + r.orders,
      onlineCents: t.onlineCents + r.onlineCents,
      counterCents: t.counterCents + r.counterCents,
      collectedCents: t.collectedCents + r.collectedCents,
      discountCents: t.discountCents + r.discountCents,
      cancelledOrders: t.cancelledOrders + r.cancelledOrders,
      cancelledCents: t.cancelledCents + r.cancelledCents,
      orderedCents: t.orderedCents + r.orderedCents,
    }),
    zero,
  );
}

const line = (r: Row) =>
  [r.label, r.orders, csvEuros(r.onlineCents), csvEuros(r.counterCents), csvEuros(r.collectedCents), csvEuros(r.discountCents), r.cancelledOrders, csvEuros(r.cancelledCents), csvEuros(r.orderedCents)]
    .map((v) => csvCell(v))
    .join(';');

/** Une ligne par jour de la période (jusqu'à aujourd'hui) + total. Le total encaissé est exactement celui du Bilan. */
export function daysCsv(report: Report, today: string): string {
  const rows = report.days.filter((d) => d.date <= today).map(fromDay);
  return [['Date', ...HEADER].map((v) => csvCell(v)).join(';'), ...rows.map(line), line(sum('Total', rows))].join('\r\n');
}

/** Une ligne par mois d'une année (jusqu'au mois en cours) + total. */
export function monthsCsv(report: Report, year: number, today: string): string {
  const months = Array.from({ length: 12 }, (_, i) => {
    const ym = `${year}-${String(i + 1).padStart(2, '0')}`;
    return sum(ym, report.days.filter((d) => d.date.startsWith(ym)).map(fromDay));
  }).filter((m) => `${m.label}-01` <= today);
  return [['Mois', ...HEADER].map((v) => csvCell(v)).join(';'), ...months.map(line), line(sum('Total', months))].join('\r\n');
}
