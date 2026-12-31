import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  clearCartRecords,
  deleteCartItemRecord,
  deleteListItemRecord,
  deleteStoreRecord,
  deleteTripRecord,
  getAllReceiptBlobs,
  importBackupToDb,
  loadInitialData,
  putCartItem,
  putCatalogEntriesBatch,
  putListItem,
  putListItemsBatch,
  putReceiptBlob,
  putStore,
  putTrip,
  saveSettings,
} from '../db/database';
import { DEFAULT_SETTINGS } from '../db/schema';
import { makeSkuCatalogKey, makeUpcCatalogKey } from '../services/productLookup';
import type {
  AddedVia,
  AppTab,
  BackupPayload,
  CartItem,
  CompletedTrip,
  ProductCatalogEntry,
  ReceiptData,
  ShoppingListItem,
  Store,
  ToastMessage,
  TripSettings,
} from '../types/models';
import { calcCartTotals, roundCurrency } from '../utils/currency';
import { createId } from '../utils/id';

export interface AddCartItemInput {
  name: string;
  unitPrice: number;
  quantity: number;
  barcode?: string;
  storeItemNumber?: string;
  sourceListItemId?: string;
  sourceListStoreId?: string | null;
  addedVia: AddedVia;
}

export interface FinishTripInput {
  storeId: string | null;
  actualReceiptTotal: number | null;
  receipt?: ReceiptData;
  receiptBlobs?: Map<string, Blob>;
}

interface AppContextValue {
  hydrated: boolean;
  settings: TripSettings;
  stores: Store[];
  listItems: ShoppingListItem[];
  cartItems: CartItem[];
  trips: CompletedTrip[];
  productCatalog: ProductCatalogEntry[];
  activeTab: AppTab;
  boundListItem: ShoppingListItem | null;
  toast: ToastMessage | null;
  setActiveTab: (tab: AppTab) => void;
  setBoundListItem: (item: ShoppingListItem | null) => void;
  showToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: () => void;
  updateSettings: (patch: Partial<TripSettings>) => void;
  selectActiveStore: (storeId: string | null) => void;
  addStore: (name: string, defaultTaxRate?: number | null) => Store;
  updateStore: (id: string, patch: Partial<Pick<Store, 'name' | 'defaultTaxRate'>>) => void;
  deleteStore: (id: string) => void;
  addListItem: (name: string, quantity: number, storeId: string | null) => ShoppingListItem;
  addListItemsBulk: (items: { name: string; quantity: number }[], storeId: string | null) => void;
  updateListItem: (id: string, patch: Partial<Pick<ShoppingListItem, 'name' | 'quantity' | 'storeId'>>) => void;
  deleteListItem: (id: string) => void;
  startScanningListItem: (item: ShoppingListItem) => void;
  addCartItem: (input: AddCartItemInput) => CartItem;
  updateCartItem: (
    id: string,
    patch: Partial<Pick<CartItem, 'name' | 'unitPrice' | 'quantity' | 'barcode' | 'storeItemNumber'>>,
  ) => void;
  removeCartItem: (id: string) => void;
  clearCart: () => void;
  finishTrip: (input: FinishTripInput) => Promise<CompletedTrip>;
  updateTrip: (trip: CompletedTrip, newBlobs?: Map<string, Blob>) => Promise<void>;
  deleteTrip: (trip: CompletedTrip) => Promise<void>;
  reAddTripItemsToList: (trip: CompletedTrip) => void;
  exportReceiptBlobs: () => Promise<Map<string, Blob>>;
  importBackup: (payload: BackupPayload, mode: 'merge' | 'replace') => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function applyTheme(theme: TripSettings['theme']): void {
  const resolved =
    theme === 'system'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : theme;
  document.documentElement.setAttribute('data-theme', resolved);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [settings, setSettings] = useState<TripSettings>(DEFAULT_SETTINGS);
  const [stores, setStores] = useState<Store[]>([]);
  const [listItems, setListItems] = useState<ShoppingListItem[]>([]);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [trips, setTrips] = useState<CompletedTrip[]>([]);
  const [productCatalog, setProductCatalog] = useState<ProductCatalogEntry[]>([]);
  const [activeTab, setActiveTabState] = useState<AppTab>('scan-cart');
  const [boundListItem, setBoundListItem] = useState<ShoppingListItem | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    let active = true;
    loadInitialData().then((data) => {
      if (!active) return;
      setSettings(data.settings);
      setStores(data.stores);
      setListItems(data.listItems);
      setCartItems(data.cartItems);
      setTrips(data.trips);
      setProductCatalog(data.productCatalog);
      // Open straight to Scan & Cart when list is empty, otherwise restore last active tab
      setActiveTabState(
        data.listItems.length === 0 ? 'scan-cart' : data.settings.lastActiveTab,
      );
      applyTheme(data.settings.theme);
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    applyTheme(settings.theme);
    if (settings.theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings.theme]);

  useEffect(() => {
    if (!toast) return;
    const ms = toast.durationMs ?? 4500;
    const timer = window.setTimeout(() => setToast(null), ms);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((next: Omit<ToastMessage, 'id'>) => {
    setToast({ ...next, id: createId('toast') });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const updateSettings = useCallback((patch: Partial<TripSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);

  const setActiveTab = useCallback(
    (tab: AppTab) => {
      setActiveTabState(tab);
      updateSettings({ lastActiveTab: tab });
    },
    [updateSettings],
  );

  const selectActiveStore = useCallback(
    (storeId: string | null) => {
      setSettings((prev) => {
        const matched = stores.find((s) => s.id === storeId);
        const taxRate =
          matched && matched.defaultTaxRate !== null ? matched.defaultTaxRate : prev.taxRate;
        const next: TripSettings = { ...prev, activeStoreId: storeId, taxRate };
        void saveSettings(next);
        return next;
      });
    },
    [stores],
  );

  const addStore = useCallback((name: string, defaultTaxRate: number | null = null) => {
    const store: Store = {
      id: createId('store'),
      name: name.trim(),
      defaultTaxRate,
      createdAt: Date.now(),
    };
    setStores((prev) => [...prev, store]);
    void putStore(store);
    return store;
  }, []);

  const updateStore = useCallback(
    (id: string, patch: Partial<Pick<Store, 'name' | 'defaultTaxRate'>>) => {
      setStores((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const updated = { ...s, ...patch };
          void putStore(updated);
          return updated;
        }),
      );
    },
    [],
  );

  const deleteStore = useCallback((id: string) => {
    setStores((prev) => prev.filter((s) => s.id !== id));
    void deleteStoreRecord(id);
    setListItems((prev) =>
      prev.map((li) => {
        if (li.storeId !== id) return li;
        const updated = { ...li, storeId: null, updatedAt: Date.now() };
        void putListItem(updated);
        return updated;
      }),
    );
    setSettings((prev) => {
      if (prev.activeStoreId !== id) return prev;
      const next = { ...prev, activeStoreId: null };
      void saveSettings(next);
      return next;
    });
  }, []);

  const addListItem = useCallback(
    (name: string, quantity: number, storeId: string | null) => {
      const now = Date.now();
      const item: ShoppingListItem = {
        id: createId('li'),
        name: name.trim(),
        quantity: Math.max(1, Math.round(quantity)),
        storeId,
        createdAt: now,
        updatedAt: now,
      };
      setListItems((prev) => [...prev, item]);
      void putListItem(item);
      return item;
    },
    [],
  );

  const addListItemsBulk = useCallback(
    (items: { name: string; quantity: number }[], storeId: string | null) => {
      const now = Date.now();
      const created: ShoppingListItem[] = items.map((entry, idx) => ({
        id: createId('li'),
        name: entry.name.trim(),
        quantity: Math.max(1, Math.round(entry.quantity)),
        storeId,
        createdAt: now + idx,
        updatedAt: now + idx,
      }));
      if (created.length === 0) return;
      setListItems((prev) => [...prev, ...created]);
      void putListItemsBatch(created);
    },
    [],
  );

  const updateListItem = useCallback(
    (
      id: string,
      patch: Partial<Pick<ShoppingListItem, 'name' | 'quantity' | 'storeId'>>,
    ) => {
      setListItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const updated: ShoppingListItem = {
            ...item,
            ...patch,
            quantity:
              patch.quantity !== undefined
                ? Math.max(1, Math.round(patch.quantity))
                : item.quantity,
            updatedAt: Date.now(),
          };
          void putListItem(updated);
          return updated;
        }),
      );
    },
    [],
  );

  const deleteListItem = useCallback(
    (id: string) => {
      const existing = listItems.find((item) => item.id === id);
      if (!existing) return;
      setListItems((prev) => prev.filter((item) => item.id !== id));
      if (boundListItem?.id === id) setBoundListItem(null);
      void deleteListItemRecord(id);
      showToast({
        message: `Removed "${existing.name}"`,
        actionLabel: 'Undo',
        onAction: () => {
          setListItems((prev) => [...prev, existing].sort((a, b) => a.createdAt - b.createdAt));
          void putListItem(existing);
        },
      });
    },
    [boundListItem, listItems, showToast],
  );

  const startScanningListItem = useCallback(
    (item: ShoppingListItem) => {
      setBoundListItem(item);
      setActiveTab('scan-cart');
    },
    [setActiveTab],
  );

  const upsertCatalogFromItems = useCallback(
    (items: CartItem[], storeId: string | null) => {
      const now = Date.now();
      const updates: ProductCatalogEntry[] = [];
      for (const item of items) {
        if (!item.name.trim()) continue;
        if (item.barcode?.trim()) {
          updates.push({
            key: makeUpcCatalogKey(item.barcode),
            name: item.name.trim(),
            lastPrice: item.unitPrice > 0 ? item.unitPrice : null,
            barcode: item.barcode.trim(),
            storeItemNumber: item.storeItemNumber?.trim() || undefined,
            lastStoreId: storeId,
            updatedAt: now,
          });
        }
        if (item.storeItemNumber?.trim()) {
          updates.push({
            key: makeSkuCatalogKey(storeId, item.storeItemNumber),
            name: item.name.trim(),
            lastPrice: item.unitPrice > 0 ? item.unitPrice : null,
            barcode: item.barcode?.trim() || undefined,
            storeItemNumber: item.storeItemNumber.trim().toUpperCase(),
            lastStoreId: storeId,
            updatedAt: now,
          });
        }
      }
      if (updates.length === 0) return;

      setProductCatalog((prev) => {
        const map = new Map(prev.map((e) => [e.key, e]));
        for (const u of updates) map.set(u.key, u);
        return Array.from(map.values());
      });
      void putCatalogEntriesBatch(updates);
    },
    [],
  );

  const addCartItem = useCallback(
    (input: AddCartItemInput): CartItem => {
      const now = Date.now();
      const item: CartItem = {
        id: createId('ci'),
        name: input.name.trim() || 'Item',
        unitPrice: roundCurrency(Math.max(0, input.unitPrice), settings.currency),
        quantity: Math.max(1, Math.round(input.quantity)),
        barcode: input.barcode?.trim() || undefined,
        storeItemNumber: input.storeItemNumber?.trim().toUpperCase() || undefined,
        sourceListItemId: input.sourceListItemId,
        sourceListStoreId: input.sourceListStoreId,
        addedVia: input.addedVia,
        createdAt: now,
        updatedAt: now,
      };

      setCartItems((prev) => [...prev, item]);
      void putCartItem(item);
      upsertCatalogFromItems([item], settings.activeStoreId);

      // Remove matched list item from open list
      let removedListItem: ShoppingListItem | undefined;
      if (input.sourceListItemId) {
        removedListItem = listItems.find((li) => li.id === input.sourceListItemId);
        if (removedListItem) {
          setListItems((prev) => prev.filter((li) => li.id !== input.sourceListItemId));
          void deleteListItemRecord(input.sourceListItemId);
        }
        if (boundListItem?.id === input.sourceListItemId) {
          setBoundListItem(null);
        }
      }

      showToast({
        message: `Added ${item.name}`,
        tone: 'success',
        actionLabel: 'Undo',
        onAction: () => {
          setCartItems((prev) => prev.filter((ci) => ci.id !== item.id));
          void deleteCartItemRecord(item.id);
          if (removedListItem) {
            const restored = removedListItem;
            setListItems((prev) =>
              [...prev, restored].sort((a, b) => a.createdAt - b.createdAt),
            );
            void putListItem(restored);
          }
        },
      });

      return item;
    },
    [boundListItem, listItems, settings.activeStoreId, settings.currency, showToast, upsertCatalogFromItems],
  );

  const updateCartItem = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<CartItem, 'name' | 'unitPrice' | 'quantity' | 'barcode' | 'storeItemNumber'>
      >,
    ) => {
      setCartItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const updated: CartItem = {
            ...item,
            ...patch,
            unitPrice:
              patch.unitPrice !== undefined
                ? roundCurrency(Math.max(0, patch.unitPrice), settings.currency)
                : item.unitPrice,
            quantity:
              patch.quantity !== undefined
                ? Math.max(1, Math.round(patch.quantity))
                : item.quantity,
            barcode:
              patch.barcode !== undefined
                ? patch.barcode.trim() || undefined
                : item.barcode,
            storeItemNumber:
              patch.storeItemNumber !== undefined
                ? patch.storeItemNumber.trim().toUpperCase() || undefined
                : item.storeItemNumber,
            updatedAt: Date.now(),
          };
          void putCartItem(updated);
          if (updated.barcode || updated.storeItemNumber) {
            upsertCatalogFromItems([updated], settings.activeStoreId);
          }
          return updated;
        }),
      );
    },
    [settings.activeStoreId, settings.currency, upsertCatalogFromItems],
  );

  const removeCartItem = useCallback(
    (id: string) => {
      const existing = cartItems.find((ci) => ci.id === id);
      if (!existing) return;

      setCartItems((prev) => prev.filter((ci) => ci.id !== id));
      void deleteCartItemRecord(id);

      if (existing.sourceListItemId) {
        const now = Date.now();
        const returnedListItem: ShoppingListItem = {
          id: existing.sourceListItemId,
          name: existing.name,
          quantity: existing.quantity,
          storeId: existing.sourceListStoreId ?? null,
          createdAt: now,
          updatedAt: now,
        };
        setListItems((prev) => [...prev, returnedListItem]);
        void putListItem(returnedListItem);

        showToast({
          message: `Moved "${existing.name}" back to List`,
          actionLabel: 'Delete permanently',
          onAction: () => {
            setListItems((prev) => prev.filter((li) => li.id !== returnedListItem.id));
            void deleteListItemRecord(returnedListItem.id);
          },
          durationMs: 6000,
        });
      } else {
        showToast({
          message: `Removed "${existing.name}"`,
          actionLabel: 'Undo',
          onAction: () => {
            setCartItems((prev) => [...prev, existing].sort((a, b) => a.createdAt - b.createdAt));
            void putCartItem(existing);
          },
        });
      }
    },
    [cartItems, showToast],
  );

  const clearCart = useCallback(() => {
    setCartItems([]);
    void clearCartRecords();
  }, []);

  const finishTrip = useCallback(
    async (input: FinishTripInput): Promise<CompletedTrip> => {
      const totals = calcCartTotals(
        cartItems,
        settings.taxRate,
        settings.budget,
        settings.currency,
      );
      const store = stores.find((s) => s.id === input.storeId);
      const storeName = store?.name ?? 'Any Store';

      if (input.receiptBlobs) {
        for (const [blobId, blob] of input.receiptBlobs.entries()) {
          await putReceiptBlob(blobId, blob);
        }
      }

      const trip: CompletedTrip = {
        id: createId('trip'),
        storeId: input.storeId,
        storeName,
        currency: settings.currency,
        taxRate: settings.taxRate,
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        estimatedTotal: totals.estimatedTotal,
        budget: settings.budget,
        actualReceiptTotal:
          input.actualReceiptTotal !== null
            ? roundCurrency(input.actualReceiptTotal, settings.currency)
            : null,
        items: cartItems.map((ci) => ({ ...ci })),
        receipt: input.receipt,
        finishedAt: Date.now(),
      };

      await putTrip(trip);
      upsertCatalogFromItems(cartItems, input.storeId);
      await clearCartRecords();

      setTrips((prev) => [trip, ...prev]);
      setCartItems([]);
      setBoundListItem(null);
      setActiveTab('history');
      showToast({ message: `Saved trip at ${storeName}`, tone: 'success' });
      return trip;
    },
    [cartItems, setActiveTab, settings.budget, settings.currency, settings.taxRate, showToast, stores, upsertCatalogFromItems],
  );

  const updateTrip = useCallback(
    async (trip: CompletedTrip, newBlobs?: Map<string, Blob>) => {
      if (newBlobs) {
        for (const [id, blob] of newBlobs.entries()) {
          await putReceiptBlob(id, blob);
        }
      }
      await putTrip(trip);
      setTrips((prev) => prev.map((t) => (t.id === trip.id ? trip : t)));
      upsertCatalogFromItems(trip.items, trip.storeId);
    },
    [upsertCatalogFromItems],
  );

  const deleteTrip = useCallback(
    async (trip: CompletedTrip) => {
      await deleteTripRecord(trip);
      setTrips((prev) => prev.filter((t) => t.id !== trip.id));
      showToast({ message: `Deleted trip at ${trip.storeName}` });
    },
    [showToast],
  );

  const reAddTripItemsToList = useCallback(
    (trip: CompletedTrip) => {
      const now = Date.now();
      const added: ShoppingListItem[] = trip.items.map((item, idx) => ({
        id: createId('li'),
        name: item.name,
        quantity: item.quantity,
        storeId: trip.storeId,
        createdAt: now + idx,
        updatedAt: now + idx,
      }));
      setListItems((prev) => [...prev, ...added]);
      void putListItemsBatch(added);
      showToast({
        message: `Added ${added.length} item${added.length === 1 ? '' : 's'} to List`,
        tone: 'success',
      });
    },
    [showToast],
  );

  const exportReceiptBlobs = useCallback(() => getAllReceiptBlobs(), []);

  const importBackup = useCallback(
    async (payload: BackupPayload, mode: 'merge' | 'replace') => {
      await importBackupToDb(payload, mode);
      const data = await loadInitialData();
      setSettings(data.settings);
      setStores(data.stores);
      setListItems(data.listItems);
      setCartItems(data.cartItems);
      setTrips(data.trips);
      setProductCatalog(data.productCatalog);
      applyTheme(data.settings.theme);
      showToast({
        message:
          mode === 'replace' ? 'Backup restored successfully' : 'Backup merged successfully',
        tone: 'success',
      });
    },
    [showToast],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      hydrated,
      settings,
      stores,
      listItems,
      cartItems,
      trips,
      productCatalog,
      activeTab,
      boundListItem,
      toast,
      setActiveTab,
      setBoundListItem,
      showToast,
      dismissToast,
      updateSettings,
      selectActiveStore,
      addStore,
      updateStore,
      deleteStore,
      addListItem,
      addListItemsBulk,
      updateListItem,
      deleteListItem,
      startScanningListItem,
      addCartItem,
      updateCartItem,
      removeCartItem,
      clearCart,
      finishTrip,
      updateTrip,
      deleteTrip,
      reAddTripItemsToList,
      exportReceiptBlobs,
      importBackup,
    }),
    [
      activeTab,
      addCartItem,
      addListItem,
      addListItemsBulk,
      addStore,
      boundListItem,
      cartItems,
      clearCart,
      deleteListItem,
      deleteStore,
      deleteTrip,
      dismissToast,
      exportReceiptBlobs,
      finishTrip,
      hydrated,
      importBackup,
      listItems,
      productCatalog,
      reAddTripItemsToList,
      removeCartItem,
      selectActiveStore,
      setActiveTab,
      settings,
      showToast,
      startScanningListItem,
      stores,
      toast,
      trips,
      updateCartItem,
      updateListItem,
      updateSettings,
      updateStore,
      updateTrip,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppState(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppState must be used inside AppProvider');
  return ctx;
}
