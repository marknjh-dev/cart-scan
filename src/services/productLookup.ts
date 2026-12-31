import type { ProductCatalogEntry } from '../types/models';

export interface ProductLookupResult {
  name: string;
  lastPrice: number | null;
  source: 'local-catalog' | 'open-food-facts';
}

export function makeUpcCatalogKey(barcode: string): string {
  return `upc:${barcode.trim()}`;
}

export function makeSkuCatalogKey(storeId: string | null, itemNumber: string): string {
  return `sku:${storeId ?? 'any'}:${itemNumber.trim().toUpperCase()}`;
}

export function lookupLocalByBarcode(
  barcode: string,
  catalog: ProductCatalogEntry[],
): ProductCatalogEntry | null {
  const key = makeUpcCatalogKey(barcode);
  return catalog.find((entry) => entry.key === key) ?? null;
}

export function lookupLocalBySku(
  itemNumber: string,
  storeId: string | null,
  catalog: ProductCatalogEntry[],
): ProductCatalogEntry | null {
  const normalized = itemNumber.trim().toUpperCase();
  const exactKey = makeSkuCatalogKey(storeId, normalized);
  const exact = catalog.find((entry) => entry.key === exactKey);
  if (exact) return exact;

  // Fallback to any store matching that same SKU
  return (
    catalog.find(
      (entry) => entry.storeItemNumber?.toUpperCase() === normalized,
    ) ?? null
  );
}

export async function lookupOpenFoodFacts(
  barcode: string,
  timeoutMs = 3500,
): Promise<string | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }
  const clean = barcode.replace(/[^0-9]/g, '');
  if (clean.length < 8) return null;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json?fields=product_name,brands,quantity`,
      { signal: controller.signal },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: number;
      product?: { product_name?: string; brands?: string; quantity?: string };
    };
    if (data.status !== 1 || !data.product) return null;

    const name = data.product.product_name?.trim() ?? '';
    const brand = data.product.brands?.split(',')[0]?.trim() ?? '';
    const quantity = data.product.quantity?.trim() ?? '';
    if (!name) return null;

    const parts: string[] = [];
    if (brand && !name.toLowerCase().includes(brand.toLowerCase())) {
      parts.push(brand);
    }
    parts.push(name);
    if (quantity && !name.toLowerCase().includes(quantity.toLowerCase())) {
      parts.push(quantity);
    }
    return parts.join(' ').trim();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function lookupProductByBarcode(
  barcode: string,
  catalog: ProductCatalogEntry[],
  onlineEnabled: boolean,
): Promise<ProductLookupResult | null> {
  const local = lookupLocalByBarcode(barcode, catalog);
  if (local) {
    return {
      name: local.name,
      lastPrice: local.lastPrice,
      source: 'local-catalog',
    };
  }

  if (!onlineEnabled) return null;
  const offName = await lookupOpenFoodFacts(barcode);
  if (!offName) return null;

  return {
    name: offName,
    lastPrice: null,
    source: 'open-food-facts',
  };
}
