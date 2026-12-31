import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Hash,
  Minus,
  Plus,
  ScanBarcode,
  Sparkles,
  X,
} from 'lucide-react';
import { findBestListMatch } from '../services/listMatcher';
import { lookupLocalBySku } from '../services/productLookup';
import type {
  CurrencyCode,
  ItemNumberCandidate,
  PriceCandidate,
  ProductCatalogEntry,
  ScanCaptureResult,
  ShoppingListItem,
} from '../types/models';
import { formatCurrency, getCurrencyMeta, parsePriceInput } from '../utils/currency';

interface BarcodeContextState {
  barcode: string;
  format: string;
  name: string;
  lastPrice: number | null;
  source?: 'local-catalog' | 'open-food-facts';
}

interface ScanResultTrayProps {
  currency: CurrencyCode;
  activeStoreId: string | null;
  listItems: ShoppingListItem[];
  productCatalog: ProductCatalogEntry[];
  boundListItem: ShoppingListItem | null;
  scanResult: ScanCaptureResult | null;
  barcodeState: BarcodeContextState | null;
  onDismiss: () => void;
  onQuickAddPrice: (opts: {
    unitPrice: number;
    name: string;
    quantity: number;
    barcode?: string;
    storeItemNumber?: string;
    sourceListItemId?: string;
    sourceListStoreId?: string | null;
    addedVia: 'camera-ocr' | 'photo-ocr' | 'barcode';
  }) => void;
  onSwitchToTagWithBarcode: () => void;
}

export function ScanResultTray({
  currency,
  activeStoreId,
  listItems,
  productCatalog,
  boundListItem,
  scanResult,
  barcodeState,
  onDismiss,
  onQuickAddPrice,
  onSwitchToTagWithBarcode,
}: ScanResultTrayProps) {
  const [selectedPrice, setSelectedPrice] = useState<string>('');
  const [itemName, setItemName] = useState<string>('');
  const [qty, setQty] = useState<number>(1);
  const [itemNumber, setItemNumber] = useState<string>('');
  const [barcode, setBarcode] = useState<string>('');
  const [linkedListItem, setLinkedListItem] = useState<ShoppingListItem | null>(null);
  const [zoomThumb, setZoomThumb] = useState(false);

  const meta = getCurrencyMeta(currency);

  // Sync local confirmation form when a new scan result or barcode arrives
  useEffect(() => {
    if (scanResult) {
      const topPrice =
        scanResult.parsed.prices.find((p) => !p.isUnitPrice) ?? scanResult.parsed.prices[0];
      setSelectedPrice(topPrice ? topPrice.value.toFixed(meta.decimals) : '');

      const topSku = scanResult.parsed.itemNumbers[0];
      setItemNumber(topSku?.value ?? '');

      const detectedBarcode = scanResult.barcode?.rawValue ?? barcodeState?.barcode ?? '';
      setBarcode(detectedBarcode);

      // Prefer remembered catalog name from barcode or SKU, then OCR guessed name
      const skuMatch = topSku
        ? lookupLocalBySku(topSku.value, activeStoreId, productCatalog)
        : null;
      const nextName =
        boundListItem?.name ||
        barcodeState?.name ||
        skuMatch?.name ||
        scanResult.parsed.guessedName ||
        '';
      setItemName(nextName);
      setQty(boundListItem?.quantity ?? 1);
      setLinkedListItem(boundListItem);
    } else if (barcodeState) {
      setBarcode(barcodeState.barcode);
      setItemName(boundListItem?.name || barcodeState.name || '');
      if (barcodeState.lastPrice !== null) {
        setSelectedPrice(barcodeState.lastPrice.toFixed(meta.decimals));
      } else {
        setSelectedPrice('');
      }
      setQty(boundListItem?.quantity ?? 1);
      setLinkedListItem(boundListItem);
    }
  }, [activeStoreId, barcodeState, boundListItem, meta.decimals, productCatalog, scanResult]);

  // Auto-suggest matching unchecked list item for ad-hoc scans
  const suggestedMatch = useMemo(() => {
    if (boundListItem || linkedListItem) return null;
    if (!itemName.trim()) return null;
    return findBestListMatch(itemName, listItems, activeStoreId);
  }, [activeStoreId, boundListItem, itemName, linkedListItem, listItems]);

  if (!scanResult && !barcodeState) return null;

  const prices: PriceCandidate[] = scanResult?.parsed.prices ?? [];
  const itemNumbers: ItemNumberCandidate[] = scanResult?.parsed.itemNumbers ?? [];

  const handlePriceChipTap = (priceValue: number) => {
    // Hybrid flow: 1-tap instant add when scanning a List item!
    if (boundListItem) {
      onQuickAddPrice({
        unitPrice: priceValue,
        name: boundListItem.name,
        quantity: boundListItem.quantity,
        barcode: barcode || undefined,
        storeItemNumber: itemNumber || undefined,
        sourceListItemId: boundListItem.id,
        sourceListStoreId: boundListItem.storeId,
        addedVia: scanResult?.source ?? 'barcode',
      });
      onDismiss();
      return;
    }

    // Ad-hoc scan: populate fast confirmation bar
    setSelectedPrice(priceValue.toFixed(meta.decimals));
  };

  const handleSkuChipTap = (candidate: ItemNumberCandidate) => {
    setItemNumber(candidate.value);
    const localHit = lookupLocalBySku(candidate.value, activeStoreId, productCatalog);
    if (localHit) {
      if (!boundListItem && localHit.name) setItemName(localHit.name);
      if (localHit.lastPrice !== null && !selectedPrice) {
        setSelectedPrice(localHit.lastPrice.toFixed(meta.decimals));
      }
    }
  };

  const handleConfirmAdd = () => {
    const parsedPrice = parsePriceInput(selectedPrice, currency);
    if (parsedPrice === null) return;
    const effectiveList = boundListItem ?? linkedListItem;
    onQuickAddPrice({
      unitPrice: parsedPrice,
      name: itemName.trim() || effectiveList?.name || 'Item',
      quantity: qty,
      barcode: barcode.trim() || undefined,
      storeItemNumber: itemNumber.trim().toUpperCase() || undefined,
      sourceListItemId: effectiveList?.id,
      sourceListStoreId: effectiveList?.storeId,
      addedVia: scanResult?.source ?? 'barcode',
    });
    onDismiss();
  };

  return (
    <div className="scan-result-tray" id="scan-result-tray">
      <div className="scan-tray-top">
        <div style={{ flex: 1, minWidth: 0 }}>
          {scanResult && (
            <>
              <div className="chips-label">
                {boundListItem
                  ? 'Tap a price to add instantly'
                  : `Detected prices (${scanResult.durationMs}ms)`}
              </div>
              {prices.length > 0 ? (
                <div className="chip-row" id="detected-price-chips">
                  {prices.map((p, idx) => (
                    <button
                      key={`${p.label}-${idx}`}
                      type="button"
                      className={`price-chip ${p.isUnitPrice ? 'unit' : ''} ${
                        !boundListItem &&
                        parsePriceInput(selectedPrice, currency) === p.value
                          ? 'selected'
                          : ''
                      }`}
                      onClick={() => handlePriceChipTap(p.value)}
                    >
                      <span>{p.label}</span>
                      {p.isSuperscriptRecovery && (
                        <span className="price-chip-tag">est</span>
                      )}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="muted-note">
                  No price detected—enter it below or re-frame closer.
                </p>
              )}
            </>
          )}

          {barcodeState && !scanResult && (
            <div>
              <div className="chips-label">Barcode detected</div>
              <div className="meta-pill-row">
                <span className="meta-badge">
                  <ScanBarcode size={12} /> {barcodeState.barcode}
                </span>
                {barcodeState.source === 'local-catalog' && (
                  <span className="meta-badge">Remembered locally</span>
                )}
                {barcodeState.source === 'open-food-facts' && (
                  <span className="meta-badge">Open Food Facts</span>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {barcodeState.lastPrice !== null && (
                  <button
                    type="button"
                    className="price-chip"
                    onClick={() => handlePriceChipTap(barcodeState.lastPrice!)}
                  >
                    Last: {formatCurrency(barcodeState.lastPrice, currency)}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onSwitchToTagWithBarcode}
                >
                  Scan Shelf Tag Price
                </button>
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
          {scanResult?.previewDataUrl && (
            <button
              type="button"
              className="ocr-thumb-btn"
              onClick={() => setZoomThumb(true)}
              aria-label="Inspect OCR crop preview"
              title="Tap to enlarge OCR preview"
            >
              <img src={scanResult.previewDataUrl} alt="OCR contrast-boosted crop preview" />
            </button>
          )}
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={onDismiss}
            aria-label="Dismiss scan results"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {itemNumbers.length > 0 && (
        <div>
          <div className="chips-label">In-store item #</div>
          <div className="chip-row" id="detected-sku-chips">
            {itemNumbers.map((cand) => (
              <button
                key={cand.value}
                type="button"
                className={`sku-chip ${itemNumber === cand.value ? 'active' : ''}`}
                onClick={() => handleSkuChipTap(cand)}
              >
                <Hash size={11} />
                {cand.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Fast inline confirmation bar for ad-hoc scans (and fallback manual entry when bound scan missed price) */}
      {(!boundListItem || prices.length === 0) && (
        <div className="confirm-bar" id="scan-confirm-bar">
          {suggestedMatch && (
            <button
              type="button"
              className="match-suggestion-pill"
              onClick={() => {
                setLinkedListItem(suggestedMatch.item);
                setItemName(suggestedMatch.item.name);
                setQty(suggestedMatch.item.quantity);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Sparkles size={13} />
                Match list item: <strong>{suggestedMatch.item.name}</strong>
              </span>
              <span>Link</span>
            </button>
          )}

          {linkedListItem && !boundListItem && (
            <div className="meta-pill-row">
              <span className="meta-badge" style={{ background: 'var(--accent-soft)', color: 'var(--accent-text)' }}>
                Linked to list: {linkedListItem.name}
                <button
                  type="button"
                  aria-label="Unlink list item"
                  onClick={() => setLinkedListItem(null)}
                  style={{ marginLeft: 4, display: 'inline-flex' }}
                >
                  <X size={11} />
                </button>
              </span>
            </div>
          )}

          <div className="confirm-row">
            <input
              id="confirm-price-input"
              type="text"
              inputMode="decimal"
              className="confirm-price-input"
              placeholder={`${meta.symbol}0${meta.decimals > 0 ? '.00' : ''}`}
              value={selectedPrice}
              onChange={(e) => setSelectedPrice(e.target.value)}
              aria-label="Price"
            />
            <input
              id="confirm-name-input"
              type="text"
              className="confirm-name-input"
              placeholder="Item name"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              aria-label="Item name"
            />
            <div className="qty-stepper">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
              >
                <Minus size={13} />
              </button>
              <span>{qty}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                onClick={() => setQty((q) => q + 1)}
              >
                <Plus size={13} />
              </button>
            </div>
          </div>

          <div className="confirm-row" style={{ justifyContent: 'space-between' }}>
            <div className="meta-pill-row" style={{ flex: 1 }}>
              <input
                type="text"
                placeholder="Item # / SKU"
                value={itemNumber}
                onChange={(e) => setItemNumber(e.target.value)}
                aria-label="In-store item number"
                style={{ width: 112, padding: '5px 7px', fontSize: 11.5, fontFamily: 'var(--font-mono)' }}
              />
              <input
                type="text"
                placeholder="UPC / Barcode"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                aria-label="Barcode"
                style={{ width: 120, padding: '5px 7px', fontSize: 11.5, fontFamily: 'var(--font-mono)' }}
              />
            </div>

            <button
              id="confirm-add-to-cart-btn"
              type="button"
              className="btn btn-primary"
              disabled={parsePriceInput(selectedPrice, currency) === null}
              onClick={handleConfirmAdd}
            >
              <Check size={16} />
              Add to Cart
            </button>
          </div>
        </div>
      )}

      {zoomThumb && scanResult?.previewDataUrl && (
        <div className="modal-backdrop" onClick={() => setZoomThumb(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>OCR Preview</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setZoomThumb(false)}
                aria-label="Close preview"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ alignItems: 'center' }}>
              <img
                src={scanResult.previewDataUrl}
                alt="Enlarged OCR crop"
                style={{ maxWidth: '100%', borderRadius: 8, border: '1px solid var(--border-color)' }}
              />
              {scanResult.parsed.rawText && (
                <pre className="ocr-raw-pre" style={{ width: '100%' }}>
                  {scanResult.parsed.rawText}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
