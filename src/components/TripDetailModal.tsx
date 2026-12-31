import { useEffect, useState } from 'react';
import {
  Copy,
  Hash,
  ListPlus,
  ScanBarcode,
  Trash2,
  X,
} from 'lucide-react';
import { getReceiptBlob } from '../db/database';
import { formatCartAsPlainText } from '../services/backup';
import { useAppState } from '../state/useAppState';
import type { CompletedTrip, ReceiptData } from '../types/models';
import {
  formatCurrency,
  formatSignedVariance,
  getCurrencyMeta,
  parsePriceInput,
} from '../utils/currency';
import {
  ReceiptScannerSection,
  type PendingReceiptPhoto,
} from './ReceiptScannerSection';

interface TripDetailModalProps {
  trip: CompletedTrip;
  onClose: () => void;
}

export function TripDetailModal({ trip, onClose }: TripDetailModalProps) {
  const { updateTrip, deleteTrip, reAddTripItemsToList, showToast } = useAppState();
  const meta = getCurrencyMeta(trip.currency);

  const [actualDraft, setActualDraft] = useState(
    trip.actualReceiptTotal !== null
      ? trip.actualReceiptTotal.toFixed(meta.decimals)
      : '',
  );
  const [savedBlobUrls, setSavedBlobUrls] = useState<string[]>([]);
  const [showRawText, setShowRawText] = useState(false);
  const [pendingPhotos, setPendingPhotos] = useState<PendingReceiptPhoto[]>([]);
  const [showAddReceipt, setShowAddReceipt] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [barcodeDraft, setBarcodeDraft] = useState('');
  const [skuDraft, setSkuDraft] = useState('');

  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];

    async function loadBlobs() {
      if (!trip.receipt) {
        setSavedBlobUrls([]);
        return;
      }
      for (const p of trip.receipt.photos) {
        const blob = await getReceiptBlob(p.id);
        if (blob && active) {
          createdUrls.push(URL.createObjectURL(blob));
        }
      }
      if (active) setSavedBlobUrls(createdUrls);
    }
    void loadBlobs();

    return () => {
      active = false;
      for (const url of createdUrls) URL.revokeObjectURL(url);
    };
  }, [trip.receipt]);

  const dateLabel = new Date(trip.finishedAt).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  const handleSaveActual = async () => {
    const parsed = actualDraft.trim() ? parsePriceInput(actualDraft, trip.currency) : null;
    await updateTrip({ ...trip, actualReceiptTotal: parsed });
    showToast({ message: 'Updated actual receipt total' });
  };

  const handleAttachReceipt = async (receipt: ReceiptData) => {
    const newBlobs = new Map<string, Blob>();
    for (const p of pendingPhotos) newBlobs.set(p.id, p.blob);
    const nextActual =
      trip.actualReceiptTotal !== null
        ? trip.actualReceiptTotal
        : receipt.detectedTotal;
    await updateTrip(
      { ...trip, receipt, actualReceiptTotal: nextActual },
      newBlobs,
    );
    if (nextActual !== null && nextActual !== undefined) {
      setActualDraft(nextActual.toFixed(meta.decimals));
    }
    setPendingPhotos([]);
    setShowAddReceipt(false);
    showToast({ message: 'Attached receipt to trip', tone: 'success' });
  };

  const handleCopySummary = async () => {
    const text = formatCartAsPlainText(
      trip.items,
      trip.storeName,
      trip.taxRate,
      trip.currency,
      trip.actualReceiptTotal,
      dateLabel,
    );
    try {
      await navigator.clipboard.writeText(text);
      showToast({ message: 'Copied trip summary' });
    } catch {
      showToast({ message: 'Clipboard unavailable' });
    }
  };

  const handleDelete = async () => {
    if (window.confirm(`Delete trip at ${trip.storeName}? This cannot be undone.`)) {
      await deleteTrip(trip);
      onClose();
    }
  };

  const handleSaveItemIds = async (itemId: string) => {
    const nextItems = trip.items.map((ci) =>
      ci.id === itemId
        ? {
            ...ci,
            barcode: barcodeDraft.trim() || undefined,
            storeItemNumber: skuDraft.trim().toUpperCase() || undefined,
          }
        : ci,
    );
    await updateTrip({ ...trip, items: nextItems });
    setEditingItemId(null);
    showToast({ message: 'Saved item IDs' });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>{trip.storeName}</h2>
            <div className="muted-note">{dateLabel}</div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close trip details">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="panel" style={{ boxShadow: 'none', background: 'var(--bg-subtle)', padding: '10px 12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
              <span>Subtotal</span>
              <strong className="tabular">{formatCurrency(trip.subtotal, trip.currency)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginTop: 2 }}>
              <span>Tax ({trip.taxRate}%)</span>
              <strong className="tabular">{formatCurrency(trip.taxAmount, trip.currency)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 700, marginTop: 4 }}>
              <span>Estimated Total</span>
              <span className="tabular">{formatCurrency(trip.estimatedTotal, trip.currency)}</span>
            </div>
            {trip.actualReceiptTotal !== null && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginTop: 4 }}>
                <span>Variance</span>
                <strong className="tabular">
                  {formatSignedVariance(
                    trip.actualReceiptTotal,
                    trip.estimatedTotal,
                    trip.currency,
                  )}
                </strong>
              </div>
            )}
          </div>

          <div className="field-group">
            <label htmlFor="trip-detail-actual">Actual Receipt Total</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="trip-detail-actual"
                type="text"
                inputMode="decimal"
                placeholder="Not entered"
                value={actualDraft}
                onChange={(e) => setActualDraft(e.target.value)}
                style={{ flex: 1 }}
              />
              <button type="button" className="btn btn-secondary" onClick={() => void handleSaveActual()}>
                Update
              </button>
            </div>
          </div>

          <div className="settings-section">
            <h3 className="settings-section-title">Items ({trip.items.length})</h3>
            <div className="panel" style={{ boxShadow: 'none' }}>
              {trip.items.map((item) => (
                <div className="cart-row" key={item.id}>
                  <div className="cart-row-main">
                    <div className="cart-row-info">
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{item.name}</div>
                      <div className="cart-row-meta">
                        <span className="muted-note tabular">
                          {item.quantity} × {formatCurrency(item.unitPrice, trip.currency)}
                        </span>
                        {item.storeItemNumber && (
                          <button
                            type="button"
                            className="meta-badge"
                            onClick={() => {
                              setEditingItemId(item.id);
                              setSkuDraft(item.storeItemNumber ?? '');
                              setBarcodeDraft(item.barcode ?? '');
                            }}
                          >
                            <Hash size={10} /> {item.storeItemNumber}
                          </button>
                        )}
                        {item.barcode && (
                          <button
                            type="button"
                            className="meta-badge"
                            onClick={() => {
                              setEditingItemId(item.id);
                              setSkuDraft(item.storeItemNumber ?? '');
                              setBarcodeDraft(item.barcode ?? '');
                            }}
                          >
                            <ScanBarcode size={10} /> {item.barcode}
                          </button>
                        )}
                        {!item.storeItemNumber && !item.barcode && (
                          <button
                            type="button"
                            className="meta-badge"
                            onClick={() => {
                              setEditingItemId(item.id);
                              setSkuDraft('');
                              setBarcodeDraft('');
                            }}
                          >
                            + ID
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="cart-line-total">
                      {formatCurrency(item.unitPrice * item.quantity, trip.currency)}
                    </div>
                  </div>
                  {editingItemId === item.id && (
                    <div className="cart-meta-edit-grid">
                      <input
                        type="text"
                        placeholder="Item # / SKU"
                        value={skuDraft}
                        onChange={(e) => setSkuDraft(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="Barcode / UPC"
                        value={barcodeDraft}
                        onChange={(e) => setBarcodeDraft(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void handleSaveItemIds(item.id)}
                      >
                        Save
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {trip.receipt ? (
            <div className="settings-section">
              <h3 className="settings-section-title">
                Receipt ({trip.receipt.photos.length}{' '}
                {trip.receipt.photos.length === 1 ? 'page' : 'pages'})
              </h3>

              {savedBlobUrls.length > 0 && (
                <div className="receipt-thumbs">
                  {savedBlobUrls.map((url, idx) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="receipt-thumb"
                    >
                      <img src={url} alt={`Receipt page ${idx + 1}`} />
                    </a>
                  ))}
                </div>
              )}

              {trip.receipt.parsedLines.length > 0 && (
                <table className="receipt-table">
                  <thead>
                    <tr>
                      <th>Item #</th>
                      <th>Description</th>
                      <th>Price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trip.receipt.parsedLines.map((line, i) => (
                      <tr key={i}>
                        <td className="mono">{line.itemNumber ?? '—'}</td>
                        <td>
                          {line.quantity > 1 ? `${line.quantity}× ` : ''}
                          {line.name}
                        </td>
                        <td>{formatCurrency(line.price, trip.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowRawText((v) => !v)}
              >
                {showRawText ? 'Hide Raw OCR Text' : 'Show Raw OCR Text'}
              </button>
              {showRawText && (
                <pre className="ocr-raw-pre">
                  {trip.receipt.combinedText || '(No text extracted)'}
                </pre>
              )}
            </div>
          ) : (
            <div className="settings-section">
              {showAddReceipt ? (
                <ReceiptScannerSection
                  currency={trip.currency}
                  photos={pendingPhotos}
                  onPhotosChange={setPendingPhotos}
                  onReceiptProcessed={(r) => void handleAttachReceipt(r)}
                />
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowAddReceipt(true)}
                >
                  Scan / Attach Receipt
                </button>
              )}
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 6 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleCopySummary()}
            >
              <Copy size={14} /> Copy Summary
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                reAddTripItemsToList(trip);
                onClose();
              }}
            >
              <ListPlus size={14} /> Re-add to List
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => void handleDelete()}
            >
              <Trash2 size={14} /> Delete Trip
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
