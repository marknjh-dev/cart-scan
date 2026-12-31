export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'JPY';
export type ThemeMode = 'light' | 'dark' | 'system';
export type AppTab = 'scan-cart' | 'list' | 'history';
export type CaptureMode = 'camera' | 'photo' | 'manual';
export type CameraSubMode = 'tag' | 'barcode';
export type AddedVia = 'camera-ocr' | 'photo-ocr' | 'barcode' | 'manual';

export interface Store {
  id: string;
  name: string;
  defaultTaxRate: number | null;
  createdAt: number;
}

export interface ShoppingListItem {
  id: string;
  name: string;
  quantity: number;
  storeId: string | null; // null = "Any Store"
  createdAt: number;
  updatedAt: number;
}

export interface CartItem {
  id: string;
  name: string;
  unitPrice: number;
  quantity: number;
  barcode?: string;
  storeItemNumber?: string;
  sourceListItemId?: string;
  sourceListStoreId?: string | null;
  addedVia: AddedVia;
  createdAt: number;
  updatedAt: number;
}

export interface ReceiptPhotoMeta {
  id: string;
  width: number;
  height: number;
  capturedAt: number;
  rawText: string;
}

export interface ReceiptLineItem {
  itemNumber?: string;
  name: string;
  quantity: number;
  price: number;
  rawLine: string;
}

export interface ReceiptData {
  photos: ReceiptPhotoMeta[];
  combinedText: string;
  detectedTotal: number | null;
  parsedLines: ReceiptLineItem[];
  processedAt: number;
}

export interface CompletedTrip {
  id: string;
  storeId: string | null;
  storeName: string;
  currency: CurrencyCode;
  taxRate: number;
  subtotal: number;
  taxAmount: number;
  estimatedTotal: number;
  budget: number | null;
  actualReceiptTotal: number | null;
  items: CartItem[];
  receipt?: ReceiptData;
  finishedAt: number;
}

export interface ProductCatalogEntry {
  key: string; // "upc:<barcode>" or "sku:<storeId|any>:<itemNumber>"
  name: string;
  lastPrice: number | null;
  barcode?: string;
  storeItemNumber?: string;
  lastStoreId: string | null;
  updatedAt: number;
}

export interface TripSettings {
  activeStoreId: string | null;
  taxRate: number;
  budget: number | null;
  currency: CurrencyCode;
  theme: ThemeMode;
  lastActiveTab: AppTab;
  openFoodFactsEnabled: boolean;
}

export interface NormalizedCropRect {
  x: number; // 0..1
  y: number; // 0..1
  width: number; // 0..1
  height: number; // 0..1
}

export interface OcrWordBox {
  text: string;
  confidence: number;
  bbox: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  };
}

export interface OcrLineBox {
  text: string;
  confidence: number;
  bbox: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  };
  words: OcrWordBox[];
}

export interface OcrRecognitionResult {
  text: string;
  lines: OcrLineBox[];
  words: OcrWordBox[];
  imageWidth: number;
  imageHeight: number;
  durationMs: number;
}

export interface PriceCandidate {
  value: number;
  label: string;
  isUnitPrice: boolean;
  isSuperscriptRecovery: boolean;
  confidence: number;
  score: number;
}

export interface ItemNumberCandidate {
  value: string;
  kind: 'dpci' | 'item' | 'sku' | 'plu';
  label: string;
  confidence: number;
}

export interface ParsedTagResult {
  prices: PriceCandidate[];
  itemNumbers: ItemNumberCandidate[];
  guessedName: string;
  rawText: string;
}

export interface BarcodeResult {
  rawValue: string;
  format: string;
}

export interface ScanCaptureResult {
  source: 'camera-ocr' | 'photo-ocr';
  parsed: ParsedTagResult;
  previewDataUrl: string;
  barcode?: BarcodeResult | null;
  durationMs: number;
}

export interface CartTotals {
  subtotal: number;
  taxAmount: number;
  estimatedTotal: number;
  totalUnits: number;
  lineCount: number;
  budgetRatio: number; // 0..∞
  budgetStatus: 'none' | 'ok' | 'warning' | 'over';
  budgetRemaining: number | null;
}

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: string;
  app: 'cart-scan';
  settings: TripSettings;
  stores: Store[];
  listItems: ShoppingListItem[];
  cartItems: CartItem[];
  trips: CompletedTrip[];
  productCatalog: ProductCatalogEntry[];
  receiptImages?: Record<string, string>; // blobId -> dataURL
}

export interface ToastMessage {
  id: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  tone?: 'default' | 'success' | 'warning' | 'danger';
  durationMs?: number;
}
