import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, Minus, Plus } from 'lucide-react';
import type { CurrencyCode, ShoppingListItem } from '../types/models';
import { getCurrencyMeta, parsePriceInput } from '../utils/currency';

interface ManualEntryProps {
  currency: CurrencyCode;
  boundListItem: ShoppingListItem | null;
  attachedBarcode?: string;
  onAdd: (opts: {
    unitPrice: number;
    name: string;
    quantity: number;
    barcode?: string;
    storeItemNumber?: string;
    sourceListItemId?: string;
    sourceListStoreId?: string | null;
  }) => void;
}

export function ManualEntry({
  currency,
  boundListItem,
  attachedBarcode,
  onAdd,
}: ManualEntryProps) {
  const meta = getCurrencyMeta(currency);
  const [priceStr, setPriceStr] = useState('');
  const [name, setName] = useState('');
  const [qty, setQty] = useState(1);
  const [showMeta, setShowMeta] = useState(false);
  const [barcode, setBarcode] = useState('');
  const [storeItemNumber, setStoreItemNumber] = useState('');

  useEffect(() => {
    if (boundListItem) {
      setName(boundListItem.name);
      setQty(boundListItem.quantity);
    }
  }, [boundListItem]);

  useEffect(() => {
    if (attachedBarcode) {
      setBarcode(attachedBarcode);
      setShowMeta(true);
    }
  }, [attachedBarcode]);

  const parsedPrice = parsePriceInput(priceStr, currency);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (parsedPrice === null) return;
    onAdd({
      unitPrice: parsedPrice,
      name: name.trim() || boundListItem?.name || 'Item',
      quantity: qty,
      barcode: barcode.trim() || undefined,
      storeItemNumber: storeItemNumber.trim().toUpperCase() || undefined,
      sourceListItemId: boundListItem?.id,
      sourceListStoreId: boundListItem?.storeId,
    });
    setPriceStr('');
    if (!boundListItem) setName('');
    setQty(1);
    setBarcode('');
    setStoreItemNumber('');
  };

  return (
    <form className="panel-body manual-form" onSubmit={handleSubmit}>
      <div className="manual-primary-row">
        <div className="manual-price-wrap">
          <span className="manual-price-symbol">{meta.symbol}</span>
          <input
            id="manual-price-input"
            type="text"
            inputMode="decimal"
            placeholder={meta.decimals > 0 ? '0.00' : '0'}
            value={priceStr}
            onChange={(e) => setPriceStr(e.target.value)}
            aria-label="Unit price"
            required
          />
        </div>
        <input
          id="manual-name-input"
          type="text"
          placeholder="Item name (optional)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Item name"
        />
      </div>

      <div className="manual-bottom-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="qty-stepper">
            <button
              type="button"
              aria-label="Decrease quantity"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
            >
              <Minus size={14} />
            </button>
            <span>{qty}</span>
            <button
              type="button"
              aria-label="Increase quantity"
              onClick={() => setQty((q) => q + 1)}
            >
              <Plus size={14} />
            </button>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowMeta((v) => !v)}
          >
            UPC / SKU
            {showMeta ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>

        <button
          id="manual-add-btn"
          type="submit"
          className="btn btn-primary"
          disabled={parsedPrice === null}
        >
          <Plus size={16} />
          Add to Cart
        </button>
      </div>

      {showMeta && (
        <div className="manual-meta-grid">
          <input
            type="text"
            placeholder="Barcode / UPC"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            aria-label="Barcode or UPC"
            style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
          />
          <input
            type="text"
            placeholder="Store Item # / SKU"
            value={storeItemNumber}
            onChange={(e) => setStoreItemNumber(e.target.value)}
            aria-label="Store item number or SKU"
            style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
          />
        </div>
      )}
    </form>
  );
}
