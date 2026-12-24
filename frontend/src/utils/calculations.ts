import type { EntryType, OpeningBalance, ShopEntry } from '../types';

export const ENTRY_LABELS: Record<EntryType, string> = {
  purchase: 'شراء بضاعة',
  sale: 'بيع بضاعة',
  supplierPay: 'دفع نقدي لتاجر',
  issued: 'إصدار شيك لتاجر',
  received: 'استلام شيك وارد',
  collect: 'تحصيل شيك وارد',
  clearIssued: 'صرف شيك صادر',
  cashIn: 'نقدية داخلة',
  cashOut: 'مصروف / نقدية خارجة',
};

export interface TotalsSummary {
  sales: number;
  purchases: number;
  cash: number;
  stock: number;
  debt: number;
  recv: number;
  issued: number;
  profit: number;
  net: number;
}

export function todayStr(): string {
  return new Date().toLocaleDateString('en-CA');
}

export function fmtCurrency(n: number): string {
  return (Number(n) || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 }) + ' ج';
}

export function calculateTotals(opening: OpeningBalance, entries: ShopEntry[]): TotalsSummary {
  const t = {
    sales: 0,
    purchases: 0,
    cash: opening.cash || 0,
    stock: opening.stock || 0,
    debt: opening.debt || 0,
    recv: opening.recv || 0,
    issued: opening.issued || 0,
    profit: 0,
  };

  for (const e of entries) {
    if (e.isDeleted) continue;
    const a = e.amount || 0;
    if (e.type === 'purchase') {
      t.purchases += a;
      t.stock += a;
      t.cash -= e.paid || 0;
      t.debt += a - (e.paid || 0);
    } else if (e.type === 'sale') {
      t.sales += a;
      t.stock -= e.cost || 0;
      t.cash += e.saleCash ?? a;
      t.profit += a - (e.cost || 0);
    } else if (e.type === 'supplierPay') {
      t.cash -= a;
      t.debt -= a;
    } else if (e.type === 'issued') {
      t.issued += a;
      if (e.reduceDebt) t.debt -= a;
    } else if (e.type === 'received') {
      t.recv += a;
    } else if (e.type === 'collect') {
      t.recv -= a;
      t.cash += a;
    } else if (e.type === 'clearIssued') {
      t.issued -= a;
      t.cash -= a;
    } else if (e.type === 'cashIn') {
      t.cash += a;
    } else if (e.type === 'cashOut') {
      t.cash -= a;
    }
  }

  return {
    ...t,
    net: t.stock + t.cash + t.recv - t.debt - t.issued,
  };
}
