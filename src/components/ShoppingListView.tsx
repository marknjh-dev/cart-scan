import { useMemo, useState, type FormEvent } from 'react';
import {
  ClipboardPaste,
  Copy,
  Layers,
  Minus,
  Plus,
  ScanLine,
  Trash2,
  X,
} from 'lucide-react';
import { formatListAsPlainText } from '../services/backup';
import { parseBulkListText } from '../services/listParser';
import { useAppState } from '../state/useAppState';
import type { ShoppingListItem } from '../types/models';

export function ShoppingListView() {
  const {
    settings,
    stores,
    listItems,
    addListItem,
    addListItemsBulk,
    updateListItem,
    deleteListItem,
    startScanningListItem,
    showToast,
  } = useAppState();

  const [showAllStores, setShowAllStores] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [qtyInput, setQtyInput] = useState(1);
  const [storeInput, setStoreInput] = useState<string>(settings.activeStoreId ?? '__any__');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkStore, setBulkStore] = useState<string>(settings.activeStoreId ?? '__any__');

  const storeMap = useMemo(() => new Map(stores.map((s) => [s.id, s.name])), [stores]);
  const activeStoreName = settings.activeStoreId
    ? (storeMap.get(settings.activeStoreId) ?? 'Active Store')
    : 'Any Store';

  const visibleItems = useMemo(() => {
    if (showAllStores || settings.activeStoreId === null) {
      return listItems;
    }
    return listItems.filter(
      (item) => item.storeId === settings.activeStoreId || item.storeId === null,
    );
  }, [listItems, settings.activeStoreId, showAllStores]);

  const hiddenOtherCount = listItems.length - visibleItems.length;

  const groupedItems = useMemo(() => {
    const groups = new Map<string, { label: string; storeId: string | null; items: ShoppingListItem[] }>();
    for (const item of visibleItems) {
      const key = item.storeId ?? '__any__';
      const label = item.storeId ? (storeMap.get(item.storeId) ?? 'Other Store') : 'Any Store';
      const bucket = groups.get(key) ?? { label, storeId: item.storeId, items: [] };
      bucket.items.push(item);
      groups.set(key, bucket);
    }

    const ordered = Array.from(groups.values());
    ordered.sort((a, b) => {
      // Active store first, Any Store second, others alphabetically
      if (a.storeId === settings.activeStoreId && b.storeId !== settings.activeStoreId) return -1;
      if (b.storeId === settings.activeStoreId && a.storeId !== settings.activeStoreId) return 1;
      if (a.storeId === null) return -1;
      if (b.storeId === null) return 1;
      return a.label.localeCompare(b.label);
    });
    return ordered;
  }, [settings.activeStoreId, storeMap, visibleItems]);

  const handleQuickAdd = (e: FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    addListItem(
      nameInput.trim(),
      qtyInput,
      storeInput === '__any__' ? null : storeInput,
    );
    setNameInput('');
    setQtyInput(1);
  };

  const parsedBulkPreview = useMemo(() => parseBulkListText(bulkText), [bulkText]);

  const handleBulkImport = () => {
    if (parsedBulkPreview.length === 0) return;
    addListItemsBulk(
      parsedBulkPreview,
      bulkStore === '__any__' ? null : bulkStore,
    );
    showToast({
      message: `Added ${parsedBulkPreview.length} item${parsedBulkPreview.length === 1 ? '' : 's'} to list`,
      tone: 'success',
    });
    setBulkText('');
    setBulkOpen(false);
  };

  const handleCopyList = async () => {
    const text = formatListAsPlainText(listItems, stores);
    try {
      await navigator.clipboard.writeText(text);
      showToast({ message: 'Copied shopping list' });
    } catch {
      showToast({ message: 'Clipboard unavailable' });
    }
  };

  return (
    <>
      <section className="panel" aria-label="Add shopping list item">
        <div className="panel-body">
          <form className="quick-add-form" onSubmit={handleQuickAdd}>
            <div className="quick-add-row">
              <input
                id="list-quick-add-input"
                type="text"
                placeholder="Add item to master list…"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                aria-label="New list item name"
              />
              <button
                id="list-quick-add-btn"
                type="submit"
                className="btn btn-primary"
                disabled={!nameInput.trim()}
              >
                <Plus size={16} />
                Add
              </button>
            </div>

            <div className="quick-add-meta-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div className="qty-stepper">
                  <button
                    type="button"
                    aria-label="Decrease new item quantity"
                    onClick={() => setQtyInput((q) => Math.max(1, q - 1))}
                  >
                    <Minus size={13} />
                  </button>
                  <span>{qtyInput}</span>
                  <button
                    type="button"
                    aria-label="Increase new item quantity"
                    onClick={() => setQtyInput((q) => q + 1)}
                  >
                    <Plus size={13} />
                  </button>
                </div>

                <select
                  aria-label="Store for new item"
                  value={storeInput}
                  onChange={(e) => setStoreInput(e.target.value)}
                  style={{ height: 30, padding: '0 8px', fontSize: 12 }}
                >
                  <option value="__any__">Any Store</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  id="open-bulk-paste-btn"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setBulkStore(settings.activeStoreId ?? '__any__');
                    setBulkOpen(true);
                  }}
                >
                  <ClipboardPaste size={13} />
                  Paste List
                </button>
                {listItems.length > 0 && (
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    onClick={() => void handleCopyList()}
                    aria-label="Copy list as text"
                    title="Copy list"
                  >
                    <Copy size={15} />
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </section>

      <div className="filter-strip">
        <span className="muted-note">
          {showAllStores || settings.activeStoreId === null
            ? `Showing all ${listItems.length} item${listItems.length === 1 ? '' : 's'}`
            : `Filtered: ${activeStoreName} + Any Store`}
        </span>
        {settings.activeStoreId !== null && (
          <button
            id="show-all-stores-toggle"
            type="button"
            className={`filter-toggle-pill ${showAllStores ? 'active' : ''}`}
            onClick={() => setShowAllStores((v) => !v)}
          >
            <Layers size={13} />
            {showAllStores
              ? 'Active Store Only'
              : `Show All Stores${hiddenOtherCount > 0 ? ` (+${hiddenOtherCount})` : ''}`}
          </button>
        )}
      </div>

      <section className="panel" aria-label="Master shopping list">
        {visibleItems.length === 0 ? (
          <div className="empty-state">
            <strong>
              {listItems.length === 0 ? 'No list items yet' : 'Nothing left for this store'}
            </strong>
            <p>
              {listItems.length === 0
                ? 'Lists are completely optional—you can shop directly in Scan & Cart or add items here anytime.'
                : 'Tap "Show All Stores" above to browse items saved for other stores.'}
            </p>
          </div>
        ) : (
          <div className="dense-list" id="master-list-items">
            {groupedItems.map((group) => (
              <div key={group.storeId ?? '__any__'}>
                <div className="store-group-header">
                  <span>{group.label}</span>
                  <span className="tabular">{group.items.length}</span>
                </div>
                {group.items.map((item) => (
                  <div className="list-row" key={item.id} data-list-item-id={item.id}>
                    <button
                      type="button"
                      className="list-scan-trigger"
                      onClick={() => startScanningListItem(item)}
                      title={`Scan price for ${item.name}`}
                    >
                      <span className="list-item-circle" aria-hidden="true">
                        <ScanLine size={12} />
                      </span>
                      <span className="list-item-name">{item.name}</span>
                    </button>

                    <select
                      className="list-store-select"
                      aria-label={`Store for ${item.name}`}
                      value={item.storeId ?? '__any__'}
                      onChange={(e) =>
                        updateListItem(item.id, {
                          storeId: e.target.value === '__any__' ? null : e.target.value,
                        })
                      }
                    >
                      <option value="__any__">Any Store</option>
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>

                    <div className="qty-stepper">
                      <button
                        type="button"
                        aria-label={`Decrease quantity for ${item.name}`}
                        onClick={() =>
                          updateListItem(item.id, { quantity: Math.max(1, item.quantity - 1) })
                        }
                      >
                        <Minus size={12} />
                      </button>
                      <span>{item.quantity}</span>
                      <button
                        type="button"
                        aria-label={`Increase quantity for ${item.name}`}
                        onClick={() => updateListItem(item.id, { quantity: item.quantity + 1 })}
                      >
                        <Plus size={12} />
                      </button>
                    </div>

                    <button
                      type="button"
                      className="icon-btn icon-btn-sm"
                      onClick={() => deleteListItem(item.id)}
                      aria-label={`Delete ${item.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      {bulkOpen && (
        <div className="modal-backdrop" onClick={() => setBulkOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Paste Shopping List</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setBulkOpen(false)}
                aria-label="Close bulk paste dialog"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="field-group">
                <label htmlFor="bulk-list-textarea">One item per line (supports bullets, checkboxes, quantities)</label>
                <textarea
                  id="bulk-list-textarea"
                  rows={6}
                  placeholder={`- [ ] 2x Milk\nEggs (2)\n• 3 Apples\nBananas`}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label htmlFor="bulk-store-select">Assign imported items to</label>
                <select
                  id="bulk-store-select"
                  value={bulkStore}
                  onChange={(e) => setBulkStore(e.target.value)}
                >
                  <option value="__any__">Any Store</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              {parsedBulkPreview.length > 0 && (
                <div>
                  <div className="chips-label">
                    Preview ({parsedBulkPreview.length} items)
                  </div>
                  <div className="meta-pill-row">
                    {parsedBulkPreview.slice(0, 12).map((p, i) => (
                      <span key={i} className="meta-badge">
                        {p.quantity > 1 ? `${p.quantity}× ` : ''}
                        {p.name}
                      </span>
                    ))}
                    {parsedBulkPreview.length > 12 && (
                      <span className="meta-badge">+{parsedBulkPreview.length - 12} more</span>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setBulkOpen(false)}>
                Cancel
              </button>
              <button
                id="bulk-import-confirm-btn"
                type="button"
                className="btn btn-primary"
                disabled={parsedBulkPreview.length === 0}
                onClick={handleBulkImport}
              >
                Import {parsedBulkPreview.length || ''} Items
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
