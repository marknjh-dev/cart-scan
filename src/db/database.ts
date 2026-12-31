import { openDB, type IDBPDatabase } from 'idb';
import type {
  BackupPayload,
  CartItem,
  CompletedTrip,
  ProductCatalogEntry,
  ShoppingListItem,
  Store,
  TripSettings,
} from '../types/models';
import { dataUrlToBlob } from '../services/backup';
import {
  createStarterStores,
  DB_NAME,
  DB_VERSION,
  DEFAULT_SETTINGS,
  type CartScanDB,
} from './schema';

let dbPromise: Promise<IDBPDatabase<CartScanDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<CartScanDB>> {
  if (!dbPromise) {
    dbPromise = openDB<CartScanDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('stores')) {
          db.createObjectStore('stores', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('listItems')) {
          db.createObjectStore('listItems', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('cartItems')) {
          db.createObjectStore('cartItems', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('trips')) {
          db.createObjectStore('trips', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('receiptBlobs')) {
          db.createObjectStore('receiptBlobs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('productCatalog')) {
          db.createObjectStore('productCatalog', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export interface HydratedState {
  settings: TripSettings;
  stores: Store[];
  listItems: ShoppingListItem[];
  cartItems: CartItem[];
  trips: CompletedTrip[];
  productCatalog: ProductCatalogEntry[];
}

export async function loadInitialData(): Promise<HydratedState> {
  const db = await getDb();
  let settingsRecord = await db.get('meta', 'settings');
  let stores = await db.getAll('stores');

  if (!settingsRecord) {
    settingsRecord = { key: 'settings', value: { ...DEFAULT_SETTINGS } };
    await db.put('meta', settingsRecord);
    if (stores.length === 0) {
      const starters = createStarterStores();
      const tx = db.transaction('stores', 'readwrite');
      for (const s of starters) {
        await tx.store.put(s);
      }
      await tx.done;
      stores = starters;
    }
  }

  const [listItems, cartItems, trips, productCatalog] = await Promise.all([
    db.getAll('listItems'),
    db.getAll('cartItems'),
    db.getAll('trips'),
    db.getAll('productCatalog'),
  ]);

  stores.sort((a, b) => a.createdAt - b.createdAt);
  listItems.sort((a, b) => a.createdAt - b.createdAt);
  cartItems.sort((a, b) => a.createdAt - b.createdAt);
  trips.sort((a, b) => b.finishedAt - a.finishedAt);

  return {
    settings: { ...DEFAULT_SETTINGS, ...settingsRecord.value },
    stores,
    listItems,
    cartItems,
    trips,
    productCatalog,
  };
}

export async function saveSettings(settings: TripSettings): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: 'settings', value: settings });
  try {
    localStorage.setItem('cartscan-theme', settings.theme);
  } catch {
    // ignore storage errors
  }
}

export async function putStore(store: Store): Promise<void> {
  const db = await getDb();
  await db.put('stores', store);
}

export async function deleteStoreRecord(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('stores', id);
}

export async function putListItem(item: ShoppingListItem): Promise<void> {
  const db = await getDb();
  await db.put('listItems', item);
}

export async function putListItemsBatch(items: ShoppingListItem[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('listItems', 'readwrite');
  for (const item of items) await tx.store.put(item);
  await tx.done;
}

export async function deleteListItemRecord(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('listItems', id);
}

export async function putCartItem(item: CartItem): Promise<void> {
  const db = await getDb();
  await db.put('cartItems', item);
}

export async function deleteCartItemRecord(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('cartItems', id);
}

export async function clearCartRecords(): Promise<void> {
  const db = await getDb();
  await db.clear('cartItems');
}

export async function putTrip(trip: CompletedTrip): Promise<void> {
  const db = await getDb();
  await db.put('trips', trip);
}

export async function deleteTripRecord(trip: CompletedTrip): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['trips', 'receiptBlobs'], 'readwrite');
  await tx.objectStore('trips').delete(trip.id);
  if (trip.receipt) {
    const blobStore = tx.objectStore('receiptBlobs');
    for (const photo of trip.receipt.photos) {
      await blobStore.delete(photo.id);
    }
  }
  await tx.done;
}

export async function putReceiptBlob(id: string, blob: Blob): Promise<void> {
  const db = await getDb();
  await db.put('receiptBlobs', { id, blob });
}

export async function getReceiptBlob(id: string): Promise<Blob | null> {
  const db = await getDb();
  const rec = await db.get('receiptBlobs', id);
  return rec?.blob ?? null;
}

export async function getAllReceiptBlobs(): Promise<Map<string, Blob>> {
  const db = await getDb();
  const all = await db.getAll('receiptBlobs');
  return new Map(all.map((entry) => [entry.id, entry.blob]));
}

export async function putCatalogEntriesBatch(
  entries: ProductCatalogEntry[],
): Promise<void> {
  if (entries.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('productCatalog', 'readwrite');
  for (const e of entries) await tx.store.put(e);
  await tx.done;
}

export async function importBackupToDb(
  payload: BackupPayload,
  mode: 'merge' | 'replace',
): Promise<void> {
  const db = await getDb();

  if (mode === 'replace') {
    const tx = db.transaction(
      ['meta', 'stores', 'listItems', 'cartItems', 'trips', 'receiptBlobs', 'productCatalog'],
      'readwrite',
    );
    await Promise.all([
      tx.objectStore('stores').clear(),
      tx.objectStore('listItems').clear(),
      tx.objectStore('cartItems').clear(),
      tx.objectStore('trips').clear(),
      tx.objectStore('receiptBlobs').clear(),
      tx.objectStore('productCatalog').clear(),
    ]);
    await tx.objectStore('meta').put({
      key: 'settings',
      value: { ...DEFAULT_SETTINGS, ...payload.settings },
    });
    for (const s of payload.stores) await tx.objectStore('stores').put(s);
    for (const li of payload.listItems) await tx.objectStore('listItems').put(li);
    for (const ci of payload.cartItems) await tx.objectStore('cartItems').put(ci);
    for (const t of payload.trips) await tx.objectStore('trips').put(t);
    for (const pc of payload.productCatalog) await tx.objectStore('productCatalog').put(pc);
    await tx.done;
  } else {
    const tx = db.transaction(
      ['meta', 'stores', 'listItems', 'cartItems', 'trips', 'productCatalog'],
      'readwrite',
    );
    await tx.objectStore('meta').put({
      key: 'settings',
      value: { ...DEFAULT_SETTINGS, ...payload.settings },
    });
    for (const s of payload.stores) await tx.objectStore('stores').put(s);
    for (const li of payload.listItems) await tx.objectStore('listItems').put(li);
    for (const ci of payload.cartItems) await tx.objectStore('cartItems').put(ci);
    for (const t of payload.trips) await tx.objectStore('trips').put(t);
    for (const pc of payload.productCatalog) await tx.objectStore('productCatalog').put(pc);
    await tx.done;
  }

  if (payload.receiptImages) {
    const entries = Object.entries(payload.receiptImages);
    for (const [id, dataUrl] of entries) {
      const blob = await dataUrlToBlob(dataUrl);
      await putReceiptBlob(id, blob);
    }
  }
}
