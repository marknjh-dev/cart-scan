import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Cpu,
  Download,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  downloadJsonFile,
  formatListAsPlainText,
  serializeBackup,
  validateBackupPayload,
} from '../services/backup';
import { ocrEngine, type OcrStatus } from '../services/ocrEngine';
import { useAppState } from '../state/useAppState';
import type { CurrencyCode, ThemeMode } from '../types/models';
import { CURRENCIES } from '../utils/currency';

interface SettingsModalProps {
  onClose: () => void;
}

export function SettingsModal({ onClose }: SettingsModalProps) {
  const {
    settings,
    stores,
    listItems,
    cartItems,
    trips,
    productCatalog,
    updateSettings,
    addStore,
    updateStore,
    deleteStore,
    exportReceiptBlobs,
    importBackup,
    showToast,
  } = useAppState();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [taxDraft, setTaxDraft] = useState(String(settings.taxRate));
  const [budgetDraft, setBudgetDraft] = useState(
    settings.budget !== null ? String(settings.budget) : '',
  );
  const [newStoreName, setNewStoreName] = useState('');
  const [newStoreTax, setNewStoreTax] = useState('');
  const [includeReceiptImages, setIncludeReceiptImages] = useState(true);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [ocrStatus, setOcrStatus] = useState<OcrStatus>(() => ocrEngine.getStatus());

  useEffect(() => ocrEngine.subscribe(setOcrStatus), []);

  const commitTax = () => {
    const val = Number.parseFloat(taxDraft);
    updateSettings({
      taxRate: Number.isFinite(val) && val >= 0 ? Math.min(50, val) : 0,
    });
  };

  const commitBudget = () => {
    if (!budgetDraft.trim()) {
      updateSettings({ budget: null });
      return;
    }
    const val = Number.parseFloat(budgetDraft);
    updateSettings({
      budget: Number.isFinite(val) && val > 0 ? val : null,
    });
  };

  const handleAddStore = () => {
    if (!newStoreName.trim()) return;
    const taxVal = newStoreTax.trim() ? Number.parseFloat(newStoreTax) : null;
    addStore(
      newStoreName.trim(),
      taxVal !== null && Number.isFinite(taxVal) && taxVal >= 0 ? taxVal : null,
    );
    setNewStoreName('');
    setNewStoreTax('');
  };

  const handleExport = async () => {
    const receiptBlobs = includeReceiptImages ? await exportReceiptBlobs() : undefined;
    const payload = await serializeBackup({
      settings,
      stores,
      listItems,
      cartItems,
      trips,
      productCatalog,
      receiptBlobs,
      includeReceiptImages,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadJsonFile(`cartscan-backup-${stamp}.json`, payload);
    showToast({ message: 'Exported CartScan backup JSON', tone: 'success' });
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text) as unknown;
      const validated = validateBackupPayload(json);
      await importBackup(validated, importMode);
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Invalid backup file',
        tone: 'danger',
      });
    }
  };

  const handleCopyList = async () => {
    try {
      await navigator.clipboard.writeText(formatListAsPlainText(listItems, stores));
      showToast({ message: 'Copied shopping list text' });
    } catch {
      showToast({ message: 'Clipboard unavailable' });
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Trip Settings</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field-grid-2">
            <div className="field-group">
              <label htmlFor="settings-tax-input">Sales Tax %</label>
              <input
                id="settings-tax-input"
                type="number"
                step="0.01"
                min="0"
                max="50"
                value={taxDraft}
                onChange={(e) => {
                  setTaxDraft(e.target.value);
                  const val = Number.parseFloat(e.target.value);
                  if (Number.isFinite(val) && val >= 0) {
                    updateSettings({ taxRate: Math.min(50, val) });
                  } else if (e.target.value === '') {
                    updateSettings({ taxRate: 0 });
                  }
                }}
                onBlur={commitTax}
              />
            </div>

            <div className="field-group">
              <label htmlFor="settings-budget-input">Optional Budget</label>
              <input
                id="settings-budget-input"
                type="number"
                step="0.01"
                min="0"
                placeholder="No limit"
                value={budgetDraft}
                onChange={(e) => {
                  setBudgetDraft(e.target.value);
                  const val = Number.parseFloat(e.target.value);
                  if (e.target.value.trim() === '') {
                    updateSettings({ budget: null });
                  } else if (Number.isFinite(val) && val > 0) {
                    updateSettings({ budget: val });
                  }
                }}
                onBlur={commitBudget}
              />
            </div>
          </div>

          <div className="field-grid-2">
            <div className="field-group">
              <label htmlFor="settings-currency-select">Currency</label>
              <select
                id="settings-currency-select"
                value={settings.currency}
                onChange={(e) => updateSettings({ currency: e.target.value as CurrencyCode })}
              >
                {Object.values(CURRENCIES).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="settings-theme-select">Theme</label>
              <select
                id="settings-theme-select"
                value={settings.theme}
                onChange={(e) => updateSettings({ theme: e.target.value as ThemeMode })}
              >
                <option value="light">Light (store glare)</option>
                <option value="dark">Dark</option>
                <option value="system">System</option>
              </select>
            </div>
          </div>

          <div className="settings-section">
            <h3 className="settings-section-title">Stores &amp; Default Tax %</h3>
            {stores.map((s) => (
              <div className="store-manage-row" key={s.id}>
                <input
                  type="text"
                  value={s.name}
                  aria-label={`Store name ${s.name}`}
                  onChange={(e) => updateStore(s.id, { name: e.target.value })}
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="50"
                  placeholder="Tax %"
                  aria-label={`Default tax for ${s.name}`}
                  value={s.defaultTaxRate ?? ''}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    updateStore(s.id, {
                      defaultTaxRate: v === '' ? null : Number.parseFloat(v),
                    });
                  }}
                />
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  aria-label={`Delete store ${s.name}`}
                  onClick={() => deleteStore(s.id)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}

            <div className="store-manage-row">
              <input
                type="text"
                placeholder="Add store name…"
                value={newStoreName}
                onChange={(e) => setNewStoreName(e.target.value)}
              />
              <input
                type="number"
                step="0.01"
                min="0"
                max="50"
                placeholder="Tax %"
                value={newStoreTax}
                onChange={(e) => setNewStoreTax(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleAddStore}
                disabled={!newStoreName.trim()}
              >
                <Plus size={14} /> Add
              </button>
            </div>
          </div>

          <div className="settings-section">
            <h3 className="settings-section-title">Scanning &amp; Offline OCR</h3>
            <label className="toggle-row">
              <span>
                Open Food Facts barcode lookup
                <small>Optional online name lookup for unknown barcodes when signal is available.</small>
              </span>
              <input
                type="checkbox"
                checked={settings.openFoodFactsEnabled}
                onChange={(e) => updateSettings({ openFoodFactsEnabled: e.target.checked })}
              />
            </label>

            <div className="toggle-row">
              <span>
                {ocrStatus.engineName}: <strong>{ocrStatus.message}</strong>
                <small>Bundled locally for zero-signal store aisles.</small>
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={ocrStatus.state === 'loading' || ocrStatus.state === 'ready'}
                onClick={() => void ocrEngine.init().catch(() => {})}
              >
                <Cpu size={14} />
                {ocrStatus.state === 'ready'
                  ? 'Ready'
                  : ocrStatus.state === 'loading'
                    ? `${Math.round(ocrStatus.progress * 100)}%`
                    : 'Pre-warm'}
              </button>
            </div>
            {ocrStatus.state === 'loading' && (
              <div className="progress-inline">
                <div
                  className="progress-inline-fill"
                  style={{ width: `${Math.round(ocrStatus.progress * 100)}%` }}
                />
              </div>
            )}
          </div>

          <div className="settings-section">
            <h3 className="settings-section-title">Backup &amp; Export</h3>
            <label className="toggle-row">
              <span>
                Include receipt images in JSON export
                <small>Uncheck for a tiny data-only backup file.</small>
              </span>
              <input
                type="checkbox"
                checked={includeReceiptImages}
                onChange={(e) => setIncludeReceiptImages(e.target.checked)}
              />
            </label>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleExport()}>
                <Download size={14} /> Export JSON
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleCopyList()}>
                <Copy size={14} /> Copy List Text
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <select
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
                aria-label="Import mode"
                style={{ height: 32, padding: '0 8px', fontSize: 12 }}
              >
                <option value="merge">Merge with existing</option>
                <option value="replace">Replace all data</option>
              </select>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                className="sr-only"
                onChange={(e) => {
                  void handleImportFile(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} /> Import JSON
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
