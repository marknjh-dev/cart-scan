import { useCallback, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Keyboard,
  X,
} from 'lucide-react';
import { lookupProductByBarcode } from '../services/productLookup';
import { useAppState } from '../state/useAppState';
import type {
  BarcodeResult,
  CameraSubMode,
  CaptureMode,
  ScanCaptureResult,
} from '../types/models';
import { CameraScanner } from './CameraScanner';
import { CartList } from './CartList';
import { ManualEntry } from './ManualEntry';
import { PhotoScanner } from './PhotoScanner';
import { ScanResultTray } from './ScanResultTray';

interface ScanCartViewProps {
  onFinishTrip: () => void;
}

export function ScanCartView({ onFinishTrip }: ScanCartViewProps) {
  const {
    settings,
    listItems,
    productCatalog,
    boundListItem,
    setBoundListItem,
    addCartItem,
    showToast,
  } = useAppState();

  const [mode, setMode] = useState<CaptureMode>('camera');
  const [cameraSubMode, setCameraSubMode] = useState<CameraSubMode>('tag');
  const [collapsed, setCollapsed] = useState(false);
  const [scanResult, setScanResult] = useState<ScanCaptureResult | null>(null);
  const [barcodeState, setBarcodeState] = useState<{
    barcode: string;
    format: string;
    name: string;
    lastPrice: number | null;
    source?: 'local-catalog' | 'open-food-facts';
  } | null>(null);

  const handleBarcodeDetected = useCallback(
    async (detected: BarcodeResult) => {
      setBarcodeState({
        barcode: detected.rawValue,
        format: detected.format,
        name: '',
        lastPrice: null,
      });
      setScanResult(null);

      const lookup = await lookupProductByBarcode(
        detected.rawValue,
        productCatalog,
        settings.openFoodFactsEnabled,
      );

      if (lookup) {
        setBarcodeState((prev) =>
          prev && prev.barcode === detected.rawValue
            ? {
                ...prev,
                name: lookup.name,
                lastPrice: lookup.lastPrice,
                source: lookup.source,
              }
            : prev,
        );
      } else {
        showToast({ message: `Scanned barcode ${detected.rawValue}` });
      }
    },
    [productCatalog, settings.openFoodFactsEnabled, showToast],
  );

  const handleScanComplete = useCallback((result: ScanCaptureResult) => {
    setScanResult(result);
    if (result.barcode?.rawValue) {
      void lookupProductByBarcode(
        result.barcode.rawValue,
        productCatalog,
        settings.openFoodFactsEnabled,
      ).then((lookup) => {
        if (!lookup) return;
        setBarcodeState({
          barcode: result.barcode!.rawValue,
          format: result.barcode!.format,
          name: lookup.name,
          lastPrice: lookup.lastPrice,
          source: lookup.source,
        });
      });
    }
  }, [productCatalog, settings.openFoodFactsEnabled]);

  const dismissTray = () => {
    setScanResult(null);
    setBarcodeState(null);
  };

  return (
    <>
      {boundListItem && (
        <div className="binding-banner" id="list-binding-banner">
          <span>
            Scanning for: <strong>{boundListItem.name}</strong>
            {boundListItem.quantity > 1 ? ` (×${boundListItem.quantity})` : ''}
          </span>
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={() => setBoundListItem(null)}
            aria-label="Cancel scanning for list item"
          >
            <X size={15} />
          </button>
        </div>
      )}

      <section className="panel" aria-label="Price and barcode scanner">
        <div className="capture-collapse-bar">
          <div className="segmented" role="tablist" aria-label="Capture mode">
            <button
              id="mode-tab-camera"
              type="button"
              role="tab"
              aria-selected={mode === 'camera'}
              className={mode === 'camera' ? 'active' : ''}
              onClick={() => {
                setMode('camera');
                setCollapsed(false);
              }}
            >
              <Camera size={14} />
              Camera
            </button>
            <button
              id="mode-tab-photo"
              type="button"
              role="tab"
              aria-selected={mode === 'photo'}
              className={mode === 'photo' ? 'active' : ''}
              onClick={() => {
                setMode('photo');
                setCollapsed(false);
              }}
            >
              <ImagePlus size={14} />
              Photo
            </button>
            <button
              id="mode-tab-manual"
              type="button"
              role="tab"
              aria-selected={mode === 'manual'}
              className={mode === 'manual' ? 'active' : ''}
              onClick={() => {
                setMode('manual');
                setCollapsed(false);
              }}
            >
              <Keyboard size={14} />
              Type Price
            </button>
          </div>

          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Expand scanner' : 'Collapse scanner'}
            title={collapsed ? 'Expand scanner' : 'Collapse scanner'}
          >
            {collapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
          </button>
        </div>

        {!collapsed && mode === 'camera' && (
          <CameraScanner
            currency={settings.currency}
            subMode={cameraSubMode}
            onSubModeChange={setCameraSubMode}
            onScanComplete={handleScanComplete}
            onBarcodeDetected={(b) => void handleBarcodeDetected(b)}
            onSwitchToPhoto={() => setMode('photo')}
            onSwitchToManual={() => setMode('manual')}
            attachedBarcode={barcodeState?.barcode}
          />
        )}

        {!collapsed && mode === 'photo' && (
          <PhotoScanner
            currency={settings.currency}
            onScanComplete={handleScanComplete}
            onBarcodeDetected={(b) => void handleBarcodeDetected(b)}
          />
        )}

        {!collapsed && mode === 'manual' && (
          <ManualEntry
            currency={settings.currency}
            boundListItem={boundListItem}
            attachedBarcode={barcodeState?.barcode}
            onAdd={(opts) => {
              addCartItem({ ...opts, addedVia: 'manual' });
              dismissTray();
            }}
          />
        )}

        {(scanResult || barcodeState) && (
          <ScanResultTray
            currency={settings.currency}
            activeStoreId={settings.activeStoreId}
            listItems={listItems}
            productCatalog={productCatalog}
            boundListItem={boundListItem}
            scanResult={scanResult}
            barcodeState={barcodeState}
            onDismiss={dismissTray}
            onQuickAddPrice={(opts) => addCartItem(opts)}
            onSwitchToTagWithBarcode={() => {
              setMode('camera');
              setCameraSubMode('tag');
              setCollapsed(false);
            }}
          />
        )}
      </section>

      <CartList onFinishTrip={onFinishTrip} />
    </>
  );
}
