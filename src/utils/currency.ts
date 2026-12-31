import type { CartItem, CartTotals, CurrencyCode } from '../types/models';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  decimals: number;
  label: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  USD: { code: 'USD', symbol: '$', decimals: 2, label: 'US Dollar ($)' },
  EUR: { code: 'EUR', symbol: '€', decimals: 2, label: 'Euro (€)' },
  GBP: { code: 'GBP', symbol: '£', decimals: 2, label: 'British Pound (£)' },
  JPY: { code: 'JPY', symbol: '¥', decimals: 0, label: 'Japanese Yen (¥)' },
};

export function getCurrencyMeta(currency: CurrencyCode): CurrencyMeta {
  return CURRENCIES[currency] ?? CURRENCIES.USD;
}

export function roundCurrency(amount: number, currency: CurrencyCode): number {
  const { decimals } = getCurrencyMeta(currency);
  if (!Number.isFinite(amount)) return 0;
  const factor = 10 ** decimals;
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const meta = getCurrencyMeta(currency);
  const rounded = roundCurrency(amount, currency);
  const isNegative = rounded < 0;
  const abs = Math.abs(rounded);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  });
  return `${isNegative ? '-' : ''}${meta.symbol}${formatted}`;
}

export function formatSignedVariance(actual: number, estimated: number, currency: CurrencyCode): string {
  const diff = roundCurrency(actual - estimated, currency);
  if (diff === 0) return `${formatCurrency(0, currency)} (exact)`;
  const prefix = diff > 0 ? '+' : '';
  return `${prefix}${formatCurrency(diff, currency)}`;
}

export function parsePriceInput(raw: string, currency: CurrencyCode): number | null {
  const cleaned = raw.trim().replace(/[^0-9.,]/g, '');
  if (!cleaned) return null;
  let normalized = cleaned;
  // Support European comma decimal when no dot is present (e.g., "12,50")
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      normalized = `${parts[0]}.${parts[1]}`;
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else {
    normalized = cleaned.replace(/,/g, '');
  }
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return roundCurrency(value, currency);
}

export function calcCartTotals(
  items: Pick<CartItem, 'unitPrice' | 'quantity'>[],
  taxRate: number,
  budget: number | null,
  currency: CurrencyCode,
): CartTotals {
  const rawSubtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * Math.max(0, item.quantity),
    0,
  );
  const subtotal = roundCurrency(rawSubtotal, currency);
  const safeTaxRate = Number.isFinite(taxRate) && taxRate > 0 ? taxRate : 0;
  const taxAmount = roundCurrency(subtotal * (safeTaxRate / 100), currency);
  const estimatedTotal = roundCurrency(subtotal + taxAmount, currency);
  const totalUnits = items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0);
  const lineCount = items.length;

  let budgetRatio = 0;
  let budgetStatus: CartTotals['budgetStatus'] = 'none';
  let budgetRemaining: number | null = null;

  if (budget !== null && Number.isFinite(budget) && budget > 0) {
    budgetRatio = estimatedTotal / budget;
    budgetRemaining = roundCurrency(budget - estimatedTotal, currency);
    if (estimatedTotal > budget) {
      budgetStatus = 'over';
    } else if (budgetRatio >= 0.8) {
      budgetStatus = 'warning';
    } else {
      budgetStatus = 'ok';
    }
  }

  return {
    subtotal,
    taxAmount,
    estimatedTotal,
    totalUnits,
    lineCount,
    budgetRatio,
    budgetStatus,
    budgetRemaining,
  };
}
