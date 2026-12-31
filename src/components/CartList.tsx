import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Hash,
  Minus,
  Plus,
  ScanBarcode,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { formatCartAsPlainText } from '../services/backup';
import { useAppState } from '../state/useAppState';
import type { CartItem } from '../types/models';
import { formatCurrency, getCurrencyMeta, parsePriceInput } from '../utils/currency';

interface CartListProps {
  onFinishTrip: () => void;
}

export function CartList({ onFinishTrip }: CartListProps) {
  const {
    cartItems,
    settings,
    stores,
    updateCartItem,
    removeCartItem,
    clearCart,
    showToast,
  } = useAppState();
  const [editingMetaId, setEditingMetaId] = useState<string | null>(null);
  const meta = getCurrencyMeta(settings.currency);

  const activeStoreName =
    stores.find((s) => s.id === settings.activeStoreId)?.name ?? 'Any Store';

  const handleCopyCart = async () => {
    const text = formatCartAsPlainText(
      cartItems,
      activeStoreName,
      settings.taxRate,
      settings.currency,
    );
    try {
      await navigator.clipboard.writeText(text);
      showToast({ message: 'Copied cart summary' });
    } catch {
      showToast({ message: 'Clipboard unavailable' });
    }
  };

  const handleClear = () => {
    if (cartItems.length === 0) return;
    if (window.confirm('Clear all items from the current cart?')) {
      clearCart();
    }
  };

  return (
    <section className="panel" aria-label="Shopping cart">
      <div className="panel-header">
        <h2 className="panel-title">
          <ShoppingCart size={15} />
          Cart
          <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }} className="tabular">
            ({cartItems.length})
          </span>
        </h2>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {cartItems.length > 0 && (
            <>
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                onClick={() => void handleCopyCart()}
                aria-label="Copy cart summary"
                title="Copy summary"
              >
                <Copy size={15} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                onClick={handleClear}
                aria-label="Clear cart"
                title="Clear cart"
              >
                <Trash2 size={15} />
              </button>
              <button
                id="finish-trip-btn"
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onFinishTrip}
              >
                <CheckCircle2 size={14} />
                Finish Trip
              </button>
            </>
          )}
        </div>
      </div>

      {cartItems.length === 0 ? (
        <div className="empty-state">
          <strong>Your cart is empty</strong>
          <p>Scan a shelf tag, snap a photo, decode a barcode, or type a price above to start tracking.</p>
        </div>
      ) : (
        <div className="dense-list" id="cart-items-list">
          {cartItems.map((item) => (
            <CartRow
              key={item.id}
              item={item}
              currencySymbol={meta.symbol}
              currencyDecimals={meta.decimals}
              currency={settings.currency}
              editingMeta={editingMetaId === item.id}
              onToggleMeta={() =>
                setEditingMetaId((prev) => (prev === item.id ? null : item.id))
              }
              onUpdate={(patch) => updateCartItem(item.id, patch)}
              onRemove={() => removeCartItem(item.id)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

interface CartRowProps {
  item: CartItem;
  currency: 'USD' | 'EUR' | 'GBP' | 'JPY';
  currencySymbol: string;
  currencyDecimals: number;
  editingMeta: boolean;
  onToggleMeta: () => void;
  onUpdate: (
    patch: Partial<
      Pick<CartItem, 'name' | 'unitPrice' | 'quantity' | 'barcode' | 'storeItemNumber'>
    >,
  ) => void;
  onRemove: () => void;
}

function CartRow({
  item,
  currency,
  currencySymbol,
  currencyDecimals,
  editingMeta,
  onToggleMeta,
  onUpdate,
  onRemove,
}: CartRowProps) {
  const [priceDraft, setPriceDraft] = useState(item.unitPrice.toFixed(currencyDecimals));
  const [barcodeDraft, setBarcodeDraft] = useState(item.barcode ?? '');
  const [skuDraft, setSkuDraft] = useState(item.storeItemNumber ?? '');

  const commitPrice = () => {
    const parsed = parsePriceInput(priceDraft, currency);
    if (parsed !== null) {
      onUpdate({ unitPrice: parsed });
      setPriceDraft(parsed.toFixed(currencyDecimals));
    } else {
      setPriceDraft(item.unitPrice.toFixed(currencyDecimals));
    }
  };

  const saveMeta = () => {
    onUpdate({
      barcode: barcodeDraft,
      storeItemNumber: skuDraft,
    });
    onToggleMeta();
  };

  return (
    <div className="cart-row" data-cart-item-id={item.id}>
      <div className="cart-row-main">
        <div className="cart-row-info">
          <input
            type="text"
            className="inline-text-input"
            value={item.name}
            aria-label={`Item name for ${item.name}`}
            onChange={(e) => onUpdate({ name: e.target.value })}
          />
          <div className="cart-row-meta">
            <label className="cart-price-unit">
              <span>{currencySymbol}</span>
              <input
                type="text"
                inputMode="decimal"
                className="inline-price-input"
                value={priceDraft}
                aria-label={`Unit price for ${item.name}`}
                onChange={(e) => setPriceDraft(e.target.value)}
                onBlur={commitPrice}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
              />
              <span>ea</span>
            </label>

            {item.storeItemNumber && (
              <button type="button" className="meta-badge" onClick={onToggleMeta}>
                <Hash size={10} />
                {item.storeItemNumber}
              </button>
            )}
            {item.barcode && (
              <button type="button" className="meta-badge" onClick={onToggleMeta}>
                <ScanBarcode size={10} />
                {item.barcode.slice(-6)}
              </button>
            )}
            {!item.storeItemNumber && !item.barcode && (
              <button
                type="button"
                className="meta-badge"
                style={{ opacity: 0.75 }}
                onClick={onToggleMeta}
              >
                + ID
              </button>
            )}
          </div>
        </div>

        <div className="qty-stepper">
          <button
            type="button"
            aria-label={`Decrease quantity for ${item.name}`}
            onClick={() => onUpdate({ quantity: Math.max(1, item.quantity - 1) })}
          >
            <Minus size={12} />
          </button>
          <span>{item.quantity}</span>
          <button
            type="button"
            aria-label={`Increase quantity for ${item.name}`}
            onClick={() => onUpdate({ quantity: item.quantity + 1 })}
          >
            <Plus size={12} />
          </button>
        </div>

        <div className="cart-line-total">
          {formatCurrency(item.unitPrice * item.quantity, currency)}
        </div>

        <button
          type="button"
          className="icon-btn icon-btn-sm"
          onClick={onRemove}
          aria-label={`Remove ${item.name}`}
          title={item.sourceListItemId ? 'Remove (returns to List)' : 'Remove'}
        >
          <X size={15} />
        </button>
      </div>

      {editingMeta && (
        <div className="cart-meta-edit-grid">
          <input
            type="text"
            placeholder="Item # / SKU"
            value={skuDraft}
            onChange={(e) => setSkuDraft(e.target.value)}
            aria-label="Edit item number"
          />
          <input
            type="text"
            placeholder="Barcode / UPC"
            value={barcodeDraft}
            onChange={(e) => setBarcodeDraft(e.target.value)}
            aria-label="Edit barcode"
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={saveMeta}>
            Save
          </button>
        </div>
      )}
    </div>
  );
}
