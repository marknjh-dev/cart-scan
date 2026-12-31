import type { DBSchema } from 'idb';
import type {
  CartItem,
  CompletedTrip,
  ProductCatalogEntry,
  ShoppingListItem,
  Store,
  TripSettings,
} from '../types/models';

export const DB_NAME = 'cartscan-db';
export const DB_VERSION = 1;

export interface CartScanDB extends DBSchema {
  meta: {
    key: string;
    value: {
      key: string;
      value: TripSettings;
    };
  };
  stores: {
    key: string;
    value: Store;
  };
  listItems: {
    key: string;
    value: ShoppingListItem;
  };
  cartItems: {
    key: string;
    value: CartItem;
  };
  trips: {
    key: string;
    value: CompletedTrip;
  };
  receiptBlobs: {
    key: string;
    value: {
      id: string;
      blob: Blob;
    };
  };
  productCatalog: {
    key: string;
    value: ProductCatalogEntry;
  };
}

export const DEFAULT_SETTINGS: TripSettings = {
  activeStoreId: null,
  taxRate: 0,
  budget: null,
  currency: 'USD',
  theme: 'light',
  lastActiveTab: 'scan-cart',
  openFoodFactsEnabled: true,
};

export function createStarterStores(now = Date.now()): Store[] {
  return [
    { id: 'store_grocery', name: 'Grocery', defaultTaxRate: 0, createdAt: now },
    { id: 'store_target', name: 'Target', defaultTaxRate: null, createdAt: now + 1 },
    { id: 'store_costco', name: 'Costco', defaultTaxRate: null, createdAt: now + 2 },
  ];
}
