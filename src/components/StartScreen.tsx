import {
  ChevronDown,
  ChevronRight,
  History,
  ListChecks,
  ScanLine,
  Settings,
  ShoppingBag,
  Store as StoreIcon,
} from 'lucide-react';
import { useAppState } from '../state/useAppState';
import type { AppTab } from '../types/models';
import { BUILD_LABELS } from '../utils/buildInfo';
import { calcCartTotals, formatCurrency } from '../utils/currency';

interface StartScreenProps {
  onEnterApp: (tab: AppTab) => void;
  onOpenSettings: () => void;
}

export function StartScreen({ onEnterApp, onOpenSettings }: StartScreenProps) {
  const {
    settings,
    stores,
    listItems,
    cartItems,
    trips,
    selectActiveStore,
    addStore,
  } = useAppState();

  const logoSrc = `${import.meta.env.BASE_URL}favicon.svg`;
  const activeStoreName =
    stores.find((s) => s.id === settings.activeStoreId)?.name ?? 'Any Store';
  const totals = calcCartTotals(
    cartItems,
    settings.taxRate,
    settings.budget,
    settings.currency,
  );
  const hasCartItems = cartItems.length > 0;

  const handleStoreChange = (value: string) => {
    if (value === '__new__') {
      const name = window.prompt('New store name:');
      if (name && name.trim()) {
        const created = addStore(name.trim(), null);
        selectActiveStore(created.id);
      }
      return;
    }
    selectActiveStore(value === '__any__' ? null : value);
  };

  return (
    <div className="start-screen" id="start-screen">
      <div className="start-hero">
        <img src={logoSrc} alt="" className="start-hero-mark" />
        <h1>CartScan</h1>
        <p className="start-subtitle">
          Offline shopping list, shelf-tag scanner &amp; cart tracker
        </p>
        <div
          id="start-screen-version"
          className="start-version-pill tabular"
          title={BUILD_LABELS.tooltip}
        >
          {BUILD_LABELS.startScreenLabel}
        </div>
      </div>

      <div className="panel start-card">
        <label htmlFor="start-store-select" className="start-card-label">
          Shopping at
        </label>
        <div className="start-store-select-wrap">
          <StoreIcon size={16} className="start-store-icon" aria-hidden="true" />
          <select
            id="start-store-select"
            className="start-store-select"
            aria-label="Select store"
            value={settings.activeStoreId ?? '__any__'}
            onChange={(e) => handleStoreChange(e.target.value)}
          >
            <option value="__any__">Any Store</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value="__new__">+ New Store…</option>
          </select>
          <ChevronDown size={15} className="start-store-chevron" aria-hidden="true" />
        </div>
      </div>

      {hasCartItems && (
        <section
          className="panel start-resume-card"
          id="start-resume-card"
          aria-label="Active cart in progress"
        >
          <div className="start-resume-top">
            <div>
              <div className="start-resume-eyebrow">Cart in progress · {activeStoreName}</div>
              <div className="start-resume-meta tabular">
                <ShoppingBag size={14} aria-hidden="true" />
                {totals.totalUnits} {totals.totalUnits === 1 ? 'item' : 'items'}
              </div>
            </div>
            <div className="start-resume-total tabular">
              {formatCurrency(totals.estimatedTotal, settings.currency)}
            </div>
          </div>

          <button
            id="start-resume-btn"
            type="button"
            className="btn btn-primary btn-lg"
            style={{ width: '100%' }}
            onClick={() => onEnterApp('scan-cart')}
          >
            <ScanLine size={18} />
            Resume Shopping
          </button>
        </section>
      )}

      {!hasCartItems && (
        <button
          id="start-shopping-btn"
          type="button"
          className="btn btn-primary btn-lg start-primary-btn"
          onClick={() => onEnterApp('scan-cart')}
        >
          <ScanLine size={19} />
          Start Shopping
        </button>
      )}

      <nav className="panel start-actions" aria-label="Start screen shortcuts">
        <button
          id="start-list-btn"
          type="button"
          className="start-action-row"
          onClick={() => onEnterApp('list')}
        >
          <span className="start-action-icon">
            <ListChecks size={18} />
          </span>
          <span className="start-action-text">
            <strong>Master List</strong>
            <small className="tabular">
              {listItems.length > 0
                ? `${listItems.length} ${listItems.length === 1 ? 'item' : 'items'}`
                : 'Optional'}
            </small>
          </span>
          <ChevronRight size={17} className="start-action-chevron" aria-hidden="true" />
        </button>

        <button
          id="start-history-btn"
          type="button"
          className="start-action-row"
          onClick={() => onEnterApp('history')}
        >
          <span className="start-action-icon">
            <History size={18} />
          </span>
          <span className="start-action-text">
            <strong>Trip History</strong>
            <small className="tabular">
              {trips.length} {trips.length === 1 ? 'trip' : 'trips'}
            </small>
          </span>
          <ChevronRight size={17} className="start-action-chevron" aria-hidden="true" />
        </button>

        <button
          id="start-settings-btn"
          type="button"
          className="start-action-row"
          onClick={onOpenSettings}
        >
          <span className="start-action-icon">
            <Settings size={18} />
          </span>
          <span className="start-action-text">
            <strong>Trip Settings</strong>
            <small className="tabular">
              {settings.currency} · {settings.taxRate}% tax
            </small>
          </span>
          <ChevronRight size={17} className="start-action-chevron" aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
