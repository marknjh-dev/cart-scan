import { useState } from 'react';
import { ChevronDown, ChevronUp, ShoppingBag } from 'lucide-react';
import { useAppState } from '../state/useAppState';
import { calcCartTotals, formatCurrency } from '../utils/currency';

export function StickyTotalBar() {
  const { cartItems, settings } = useAppState();
  const [expanded, setExpanded] = useState(false);

  const totals = calcCartTotals(
    cartItems,
    settings.taxRate,
    settings.budget,
    settings.currency,
  );

  const fillWidth = Math.min(100, Math.max(0, totals.budgetRatio * 100));
  const statusClass =
    totals.budgetStatus === 'over'
      ? 'over'
      : totals.budgetStatus === 'warning'
        ? 'warning'
        : '';

  return (
    <div className="sticky-total-bar" role="region" aria-label="Running cart total">
      <button
        id="sticky-total-toggle"
        type="button"
        className="sticky-total-main"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
      >
        <div className="sticky-total-left">
          <span className="sticky-total-count">
            <ShoppingBag size={14} aria-hidden="true" />
            <span className="tabular">
              {totals.totalUnits} {totals.totalUnits === 1 ? 'item' : 'items'}
            </span>
          </span>
          {expanded ? (
            <ChevronDown size={15} color="var(--text-secondary)" aria-hidden="true" />
          ) : (
            <ChevronUp size={15} color="var(--text-secondary)" aria-hidden="true" />
          )}
        </div>

        <div className="sticky-total-right">
          <span className="sticky-total-label">
            Est. Total
            {settings.taxRate > 0 ? <br /> : null}
            {settings.taxRate > 0 ? `incl. ${settings.taxRate}% tax` : null}
          </span>
          <span
            id="sticky-total-value"
            className={`sticky-total-value ${totals.budgetStatus === 'over' ? 'over' : ''}`}
          >
            {formatCurrency(totals.estimatedTotal, settings.currency)}
          </span>
        </div>
      </button>

      {totals.budgetStatus !== 'none' && settings.budget !== null && (
        <div className="budget-bar-wrap">
          <div className="budget-track" role="progressbar" aria-valuenow={Math.round(totals.budgetRatio * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div
              className={`budget-fill ${statusClass}`}
              style={{ width: `${fillWidth}%` }}
            />
          </div>
          <div className="budget-meta">
            <span className={statusClass}>
              {totals.budgetStatus === 'over'
                ? `Over budget by ${formatCurrency(Math.abs(totals.budgetRemaining ?? 0), settings.currency)}`
                : totals.budgetStatus === 'warning'
                  ? `${Math.round(totals.budgetRatio * 100)}% of budget · ${formatCurrency(totals.budgetRemaining ?? 0, settings.currency)} left`
                  : `${formatCurrency(totals.budgetRemaining ?? 0, settings.currency)} left`}
            </span>
            <span>Budget {formatCurrency(settings.budget, settings.currency)}</span>
          </div>
        </div>
      )}

      {expanded && (
        <div className="sticky-breakdown" id="sticky-total-breakdown">
          <span>
            Subtotal: <strong>{formatCurrency(totals.subtotal, settings.currency)}</strong>
          </span>
          <span>
            Tax ({settings.taxRate}%):{' '}
            <strong>{formatCurrency(totals.taxAmount, settings.currency)}</strong>
          </span>
          <span>
            Total: <strong>{formatCurrency(totals.estimatedTotal, settings.currency)}</strong>
          </span>
        </div>
      )}
    </div>
  );
}
