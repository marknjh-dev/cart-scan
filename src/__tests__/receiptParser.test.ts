import { describe, expect, it } from 'vitest';
import {
  buildReceiptData,
  detectReceiptTotal,
  mergeReceiptPagesText,
  parseReceiptLines,
} from '../services/receiptParser';

describe('receiptParser', () => {
  it('merges overlapping lines across multiple long-receipt pages', () => {
    const page1 = [
      'COSTCO WHOLESALE',
      '1492831 GREEK YOGURT 6.99',
      '554120 ALMOND MILK 8.49',
      '881023 AVOCADOS 5.99',
    ].join('\n');

    const page2 = [
      '554120 ALMOND MILK 8.49',
      '881023 AVOCADOS 5.99',
      'SUBTOTAL 21.47',
      'TAX 1.77',
      'TOTAL 23.24',
    ].join('\n');

    const merged = mergeReceiptPagesText([page1, page2]);
    expect(merged.match(/881023/g)?.length).toBe(1);
    expect(merged.match(/554120/g)?.length).toBe(1);
    expect(merged).toContain('TOTAL 23.24');
  });

  it('detects final total ignoring subtotal, tax, and item count', () => {
    const text = `
      SUBTOTAL 18.00
      TAX 1.50
      TOTAL 19.50
      ITEMS SOLD 3
      CHANGE 0.00
    `;
    expect(detectReceiptTotal(text, 'USD')).toBe(19.5);
  });

  it('parses line items with Costco item # and Target DPCI', () => {
    const text = `
      COSTCO WHOLESALE
      E 1492831 GREEK YOGURT 6.99
      071-08-1234 TARGET PAPER TOWELS 12.49 T
      2 x BANANAS 1.98
      SUBTOTAL 21.46
      TAX 1.00
      TOTAL 22.46
    `;
    const lines = parseReceiptLines(text, 'USD');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatchObject({ itemNumber: '1492831', name: 'GREEK YOGURT', price: 6.99 });
    expect(lines[1]).toMatchObject({
      itemNumber: '071-08-1234',
      name: 'TARGET PAPER TOWELS',
      price: 12.49,
    });
    expect(lines[2]).toMatchObject({ quantity: 2, name: 'BANANAS', price: 1.98 });

    const receipt = buildReceiptData(
      [{ id: 'r1', width: 800, height: 1200, capturedAt: 1, rawText: text }],
      'USD',
    );
    expect(receipt.detectedTotal).toBe(22.46);
    expect(receipt.parsedLines).toHaveLength(3);
  });
});
