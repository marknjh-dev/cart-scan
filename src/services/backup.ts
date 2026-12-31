import type {
  BackupPayload,
  CartItem,
  CompletedTrip,
  CurrencyCode,
  ProductCatalogEntry,
  ShoppingListItem,
  Store,
  TripSettings,
} from '../types/models';
import { calcCartTotals, formatCurrency, formatSignedVariance } from '../utils/currency';

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export interface BackupDataInput {
  settings: TripSettings;
  stores: Store[];
  listItems: ShoppingListItem[];
  cartItems: CartItem[];
  trips: CompletedTrip[];
  productCatalog: ProductCatalogEntry[];
  receiptBlobs?: Map<string, Blob>;
  includeReceiptImages?: boolean;
}

export async function serializeBackup(input: BackupDataInput): Promise<BackupPayload> {
  const payload: BackupPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    app: 'cart-scan',
    settings: input.settings,
    stores: input.stores,
    listItems: input.listItems,
    cartItems: input.cartItems,
    trips: input.trips,
    productCatalog: input.productCatalog,
  };

  if (input.includeReceiptImages && input.receiptBlobs && input.receiptBlobs.size > 0) {
    const receiptImages: Record<string, string> = {};
    for (const [id, blob] of input.receiptBlobs.entries()) {
      receiptImages[id] = await blobToDataUrl(blob);
    }
    payload.receiptImages = receiptImages;
  }

  return payload;
}

export function validateBackupPayload(raw: unknown): BackupPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Backup file is not a valid JSON object.');
  }
  const obj = raw as Partial<BackupPayload>;
  if (!Array.isArray(obj.stores) || !Array.isArray(obj.listItems) || !Array.isArray(obj.cartItems) || !Array.isArray(obj.trips)) {
    throw new Error('Backup file is missing required CartScan collections.');
  }
  if (!obj.settings || typeof obj.settings !== 'object') {
    throw new Error('Backup file is missing trip settings.');
  }

  return {
    schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    app: 'cart-scan',
    settings: obj.settings,
    stores: obj.stores,
    listItems: obj.listItems,
    cartItems: obj.cartItems,
    trips: obj.trips,
    productCatalog: Array.isArray(obj.productCatalog) ? obj.productCatalog : [],
    receiptImages:
      obj.receiptImages && typeof obj.receiptImages === 'object' ? obj.receiptImages : undefined,
  };
}

export function formatListAsPlainText(
  listItems: ShoppingListItem[],
  stores: Store[],
): string {
  if (listItems.length === 0) return 'Shopping List (empty)';

  const storeMap = new Map(stores.map((s) => [s.id, s.name]));
  const groups = new Map<string, ShoppingListItem[]>();

  for (const item of listItems) {
    const label = item.storeId ? (storeMap.get(item.storeId) ?? 'Other Store') : 'Any Store';
    const arr = groups.get(label) ?? [];
    arr.push(item);
    groups.set(label, arr);
  }

  const lines: string[] = ['CartScan Shopping List'];
  for (const [storeName, items] of groups.entries()) {
    lines.push('', `## ${storeName}`);
    for (const item of items) {
      const qtySuffix = item.quantity > 1 ? ` ×${item.quantity}` : '';
      lines.push(`- [ ] ${item.name}${qtySuffix}`);
    }
  }
  return lines.join('\n');
}

export function formatCartAsPlainText(
  items: CartItem[],
  storeName: string,
  taxRate: number,
  currency: CurrencyCode,
  actualReceiptTotal?: number | null,
  dateLabel?: string,
): string {
  const totals = calcCartTotals(items, taxRate, null, currency);
  const lines: string[] = [
    `CartScan Summary — ${storeName}${dateLabel ? ` (${dateLabel})` : ''}`,
    '---',
  ];

  for (const item of items) {
    const lineTotal = formatCurrency(item.unitPrice * item.quantity, currency);
    const metaParts: string[] = [];
    if (item.storeItemNumber) metaParts.push(`#${item.storeItemNumber}`);
    if (item.barcode) metaParts.push(`UPC ${item.barcode}`);
    const metaSuffix = metaParts.length > 0 ? ` [${metaParts.join(' · ')}]` : '';
    const qtyPart =
      item.quantity > 1
        ? ` (${item.quantity} × ${formatCurrency(item.unitPrice, currency)})`
        : '';
    lines.push(`${item.name}${qtyPart}${metaSuffix}: ${lineTotal}`);
  }

  lines.push('---');
  lines.push(`Subtotal: ${formatCurrency(totals.subtotal, currency)}`);
  if (taxRate > 0) {
    lines.push(`Tax (${taxRate}%): ${formatCurrency(totals.taxAmount, currency)}`);
  }
  lines.push(`Estimated Total: ${formatCurrency(totals.estimatedTotal, currency)}`);
  if (actualReceiptTotal !== null && actualReceiptTotal !== undefined) {
    lines.push(`Actual Receipt: ${formatCurrency(actualReceiptTotal, currency)}`);
    lines.push(
      `Variance: ${formatSignedVariance(actualReceiptTotal, totals.estimatedTotal, currency)}`,
    );
  }
  return lines.join('\n');
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
