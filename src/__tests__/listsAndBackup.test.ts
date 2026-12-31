import { describe, expect, it } from 'vitest';
import {
  formatCartAsPlainText,
  formatListAsPlainText,
  validateBackupPayload,
} from '../services/backup';
import { findBestListMatch } from '../services/listMatcher';
import { parseBulkListText } from '../services/listParser';
import { DEFAULT_SETTINGS } from '../db/schema';
import type { ShoppingListItem } from '../types/models';

describe('listParser', () => {
  it('parses bullets, checkboxes, and quantities', () => {
    const input = `
      - [ ] 2x Milk
      • Eggs (2)
      3 Apples
      Bread x2
      2% Milk
      1. Bananas
    `;
    const parsed = parseBulkListText(input);
    expect(parsed).toEqual([
      { name: 'Milk', quantity: 2 },
      { name: 'Eggs', quantity: 2 },
      { name: 'Apples', quantity: 3 },
      { name: 'Bread', quantity: 2 },
      { name: '2% Milk', quantity: 1 },
      { name: 'Bananas', quantity: 1 },
    ]);
  });
});

describe('listMatcher', () => {
  const list: ShoppingListItem[] = [
    { id: '1', name: 'Greek Yogurt', quantity: 1, storeId: 'store_costco', createdAt: 1, updatedAt: 1 },
    { id: '2', name: 'Whole Milk', quantity: 2, storeId: null, createdAt: 2, updatedAt: 2 },
    { id: '3', name: 'Paper Towels', quantity: 1, storeId: 'store_target', createdAt: 3, updatedAt: 3 },
  ];

  it('matches noisy shelf tag product names to open list items', () => {
    const match = findBestListMatch('Kirkland Greek Yogurt 48oz', list, 'store_costco');
    expect(match?.item.id).toBe('1');
  });

  it('returns null when similarity is below threshold', () => {
    const match = findBestListMatch('Bluetooth Headphones', list, 'store_target');
    expect(match).toBeNull();
  });
});

describe('backup helpers', () => {
  it('validates backup payload and formats plain-text list/cart summaries', () => {
    const validated = validateBackupPayload({
      schemaVersion: 1,
      app: 'cart-scan',
      settings: DEFAULT_SETTINGS,
      stores: [{ id: 's1', name: 'Costco', defaultTaxRate: 8, createdAt: 1 }],
      listItems: [{ id: 'l1', name: 'Eggs', quantity: 2, storeId: 's1', createdAt: 1, updatedAt: 1 }],
      cartItems: [],
      trips: [],
    });
    expect(validated.stores).toHaveLength(1);

    const listText = formatListAsPlainText(validated.listItems, validated.stores);
    expect(listText).toContain('## Costco');
    expect(listText).toContain('Eggs ×2');

    const cartText = formatCartAsPlainText(
      [
        {
          id: 'c1',
          name: 'Yogurt',
          unitPrice: 6.99,
          quantity: 2,
          storeItemNumber: '1492831',
          addedVia: 'photo-ocr',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      'Costco',
      10,
      'USD',
      15.38,
    );
    expect(cartText).toContain('#1492831');
    expect(cartText).toContain('Estimated Total: $15.38');
    expect(cartText).toContain('Variance: $0.00 (exact)');
  });
});
