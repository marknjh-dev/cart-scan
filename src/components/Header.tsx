import { ChevronDown, Settings, Store as StoreIcon } from 'lucide-react';
import { useAppState } from '../state/useAppState';
import { BUILD_LABELS } from '../utils/buildInfo';

interface HeaderProps {
  onReturnHome: () => void;
  onOpenSettings: () => void;
}

export function Header({ onReturnHome, onOpenSettings }: HeaderProps) {
  const { settings, stores, selectActiveStore, addStore } = useAppState();
  const logoSrc = `${import.meta.env.BASE_URL}favicon.svg`;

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
    <header className="app-header">
      <button
        id="header-home-btn"
        type="button"
        className="app-brand-btn"
        onClick={onReturnHome}
        title={`Return to Start Screen · ${BUILD_LABELS.tooltip}`}
        aria-label={`CartScan ${BUILD_LABELS.bannerBadge} — return to Start Screen`}
      >
        <img src={logoSrc} alt="" className="app-brand-mark" />
        <h1>CartScan</h1>
        <span id="header-version-badge" className="version-badge tabular">
          {BUILD_LABELS.bannerBadge}
        </span>
      </button>

      <div className="header-actions">
        <div className="store-pill-select-wrap">
          <StoreIcon size={14} className="store-pill-icon" aria-hidden="true" />
          <select
            id="active-store-select"
            aria-label="Active store"
            className="store-pill-select"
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
          <ChevronDown size={13} className="store-pill-chevron" aria-hidden="true" />
        </div>

        <button
          id="open-settings-btn"
          type="button"
          className="icon-btn"
          onClick={onOpenSettings}
          aria-label="Trip settings"
          title="Trip settings"
        >
          <Settings size={20} />
        </button>
      </div>
    </header>
  );
}
