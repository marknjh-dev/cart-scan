import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useAppState } from '../state/useAppState';
import type { ReceiptData } from '../types/models';
import {
  calcCartTotals,
  formatCurrency,
  formatSignedVariance,
  getCurrencyMeta,
  parsePriceInput,
} from '../utils/currency';
import {
  ReceiptScannerSection,
  type PendingReceiptPhoto,
} from './ReceiptScannerSection';

interface FinishTripModalProps {
  onClose: () => void;
}

export function FinishTripModal({ onClose }: FinishTripModalProps) {
  const { settings, stores, cartItems, finishTrip } = useAppState();
  const [storeId, setStoreId] = useState<string>(settings.activeStoreId ?? '__any__');
  const [actualStr, setActualStr] = useState('');
  const [photos, setPhotos] = useState<PendingReceiptPhoto[]>([]);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [saving, setSaving] = useState(false);

  const meta = getCurrencyMeta(settings.currency);
  const totals = calcCartTotals(
    cartItems,
    settings.taxRate,
    settings.budget,
    settings.currency,
  );
  const parsedActual = parsePriceInput(actualStr, settings.currency);

  useEffect(() => {
    return () => {
      for (const p of photos) URL.revokeObjectURL(p.previewUrl);
    };
    // Only revoke on unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleReceiptProcessed = (nextReceipt: ReceiptData) => {
    setReceipt(nextReceipt);
    if (nextReceipt.detectedTotal !== null && !actualStr.trim()) {
      setActualStr(nextReceipt.detectedTotal.toFixed(meta.decimals));
    }
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const blobs = new Map<string, Blob>();
      for (const p of photos) blobs.set(p.id, p.blob);
      await finishTrip({
        storeId: storeId === '__any__' ? null : storeId,
        actualReceiptTotal: parsedActual,
        receipt: receipt ?? undefined,
        receiptBlobs: blobs.size > 0 ? blobs : undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Finish Trip</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close Finish Trip">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field-group">
            <label htmlFor="finish-store-select">Store</label>
            <select
              id="finish-store-select"
              value={storeId}
              onChange={(e) => setStoreId(e.target.value)}
            >
              <option value="__any__">Any Store</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div
            className="panel"
            style={{ background: 'var(--bg-subtle)', boxShadow: 'none', padding: '10px 12px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
              <span>{totals.totalUnits} items · Subtotal</span>
              <strong className="tabular">{formatCurrency(totals.subtotal, settings.currency)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginTop: 3 }}>
              <span>Tax ({settings.taxRate}%)</span>
              <strong className="tabular">{formatCurrency(totals.taxAmount, settings.currency)}</strong>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 15,
                fontWeight: 800,
                marginTop: 6,
                paddingTop: 6,
                borderTop: '1px solid var(--border-color)',
              }}
            >
              <span>Estimated Total</span>
              <span className="tabular">{formatCurrency(totals.estimatedTotal, settings.currency)}</span>
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="actual-receipt-total-input">Actual Receipt Total (optional)</label>
            <input
              id="actual-receipt-total-input"
              type="text"
              inputMode="decimal"
              placeholder={`${meta.symbol}${totals.estimatedTotal.toFixed(meta.decimals)}`}
              value={actualStr}
              onChange={(e) => setActualStr(e.target.value)}
            />
            {parsedActual !== null && (
              <span
                className={`variance-chip ${
                  parsedActual > totals.estimatedTotal
                    ? 'over'
                    : parsedActual < totals.estimatedTotal
                      ? 'under'
                      : ''
                }`}
              >
                Variance vs. estimate:{' '}
                {formatSignedVariance(parsedActual, totals.estimatedTotal, settings.currency)}
              </span>
            )}
          </div>

          <ReceiptScannerSection
            currency={settings.currency}
            photos={photos}
            onPhotosChange={setPhotos}
            onReceiptProcessed={handleReceiptProcessed}
            existingReceipt={receipt}
          />
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            id="save-trip-confirm-btn"
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? 'Saving…' : 'Save Trip & Clear Cart'}
          </button>
        </div>
      </div>
    </div>
  );
}
