import { useState } from 'react';
import { ReceiptText, Store as StoreIcon } from 'lucide-react';
import { useAppState } from '../state/useAppState';
import type { CompletedTrip } from '../types/models';
import { formatCurrency, formatSignedVariance } from '../utils/currency';
import { TripDetailModal } from './TripDetailModal';

export function HistoryView() {
  const { trips } = useAppState();
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);

  const selectedTrip: CompletedTrip | null =
    trips.find((t) => t.id === selectedTripId) ?? null;

  if (trips.length === 0) {
    return (
      <section className="panel">
        <div className="empty-state">
          <strong>No finished trips yet</strong>
          <p>
            When you finish shopping, tap &ldquo;Finish Trip&rdquo; on your cart to archive the trip, compare against the receipt total, and keep receipt photos for future analysis.
          </p>
        </div>
      </section>
    );
  }

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} id="trip-history-list">
        {trips.map((trip) => {
          const totalUnits = trip.items.reduce((sum, ci) => sum + ci.quantity, 0);
          const dateLabel = new Date(trip.finishedAt).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          });
          const hasVariance = trip.actualReceiptTotal !== null;
          const varianceClass =
            hasVariance && trip.actualReceiptTotal! > trip.estimatedTotal
              ? 'over'
              : hasVariance && trip.actualReceiptTotal! < trip.estimatedTotal
                ? 'under'
                : '';

          return (
            <button
              key={trip.id}
              type="button"
              className="trip-card"
              onClick={() => setSelectedTripId(trip.id)}
            >
              <div className="trip-card-left">
                <div className="trip-card-title">
                  <StoreIcon size={14} color="var(--accent)" />
                  <span>{trip.storeName}</span>
                  {trip.receipt && (
                    <span className="meta-badge" title="Receipt attached">
                      <ReceiptText size={10} />
                      Receipt
                    </span>
                  )}
                </div>
                <div className="trip-card-meta">
                  <span>{dateLabel}</span>
                  <span>·</span>
                  <span>
                    {totalUnits} {totalUnits === 1 ? 'item' : 'items'}
                  </span>
                  {trip.taxRate > 0 && (
                    <>
                      <span>·</span>
                      <span>{trip.taxRate}% tax</span>
                    </>
                  )}
                </div>
              </div>

              <div className="trip-card-right">
                <span className="trip-total">
                  {formatCurrency(
                    trip.actualReceiptTotal ?? trip.estimatedTotal,
                    trip.currency,
                  )}
                </span>
                {hasVariance ? (
                  <span className={`variance-chip ${varianceClass}`}>
                    Est {formatCurrency(trip.estimatedTotal, trip.currency)} (
                    {formatSignedVariance(
                      trip.actualReceiptTotal!,
                      trip.estimatedTotal,
                      trip.currency,
                    )}
                    )
                  </span>
                ) : (
                  <span className="variance-chip">Estimated</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {selectedTrip && (
        <TripDetailModal
          trip={selectedTrip}
          onClose={() => setSelectedTripId(null)}
        />
      )}
    </>
  );
}
