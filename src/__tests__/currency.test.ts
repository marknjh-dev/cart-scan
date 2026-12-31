import { describe, expect, it } from 'vitest';
import {
  calcCartTotals,
  formatCurrency,
  formatSignedVariance,
  parsePriceInput,
} from '../utils/currency';

describe('currency utilities', () => {
  it('formats USD, EUR, GBP, and 0-decimal JPY accurately', () => {
    expect(formatCurrency(12.5, 'USD')).toBe('$12.50');
    expect(formatCurrency(12.5, 'EUR')).toBe('€12.50');
    expect(formatCurrency(3.2, 'GBP')).toBe('£3.20');
    expect(formatCurrency(480.7, 'JPY')).toBe('¥481');
  });

  it('parses decimal and European comma price inputs', () => {
    expect(parsePriceInput('$12.99', 'USD')).toBe(12.99);
    expect(parsePriceInput('12,50', 'EUR')).toBe(12.5);
    expect(parsePriceInput('¥1,280', 'JPY')).toBe(1280);
    expect(parsePriceInput('abc', 'USD')).toBeNull();
  });

  it('calculates totals and budget thresholds (ok, warning >=80%, over >100%)', () => {
    const ok = calcCartTotals([{ unitPrice: 10, quantity: 2 }], 10, 50, 'USD');
    expect(ok.subtotal).toBe(20);
    expect(ok.taxAmount).toBe(2);
    expect(ok.estimatedTotal).toBe(22);
    expect(ok.totalUnits).toBe(2);
    expect(ok.budgetStatus).toBe('ok');
    expect(ok.budgetRemaining).toBe(28);

    const warn = calcCartTotals([{ unitPrice: 40, quantity: 1 }], 0, 50, 'USD');
    expect(warn.budgetStatus).toBe('warning');

    const over = calcCartTotals([{ unitPrice: 48, quantity: 1 }], 10, 50, 'USD');
    expect(over.estimatedTotal).toBe(52.8);
    expect(over.budgetStatus).toBe('over');
    expect(over.budgetRemaining).toBe(-2.8);
  });

  it('formats signed variance', () => {
    expect(formatSignedVariance(10.5, 10, 'USD')).toBe('+$0.50');
    expect(formatSignedVariance(9.25, 10, 'USD')).toBe('-$0.75');
    expect(formatSignedVariance(10, 10, 'USD')).toBe('$0.00 (exact)');
  });
});
