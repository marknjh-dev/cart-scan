import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, ScanBarcode, ScanText } from 'lucide-react';
import { decodeBarcodeFromCanvas } from '../services/barcodeScanner';
import { cropSourceToCanvas, preprocessShelfTag } from '../services/imagePreprocess';
import { ocrEngine } from '../services/ocrEngine';
import { parseShelfTag } from '../services/tagParser';
import type {
  BarcodeResult,
  CurrencyCode,
  NormalizedCropRect,
  ScanCaptureResult,
} from '../types/models';

interface PhotoScannerProps {
  currency: CurrencyCode;
  onScanComplete: (result: ScanCaptureResult) => void;
  onBarcodeDetected: (barcode: BarcodeResult) => void;
}

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

export function PhotoScanner({
  currency,
  onScanComplete,
  onBarcodeDetected,
}: PhotoScannerProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<'ocr' | 'barcode' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [crop, setCrop] = useState<NormalizedCropRect>({
    x: 0.06,
    y: 0.08,
    width: 0.88,
    height: 0.84,
  });

  const dragRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    init: NormalizedCropRect;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    };
  }, [photoUrl]);

  const handleFileSelected = (file: File | null) => {
    if (!file) return;
    setError(null);
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    const nextUrl = URL.createObjectURL(file);
    setPhotoUrl(nextUrl);
    setCrop({ x: 0.06, y: 0.08, width: 0.88, height: 0.84 });
  };

  const startDrag = (handle: DragHandle, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      init: { ...crop },
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const container = containerRef.current;
    if (!drag || !container) return;

    const rect = container.getBoundingClientRect();
    const dx = (e.clientX - drag.startX) / (rect.width || 1);
    const dy = (e.clientY - drag.startY) / (rect.height || 1);
    const minSize = 0.12;
    let { x, y, width, height } = drag.init;

    if (drag.handle === 'move') {
      x = Math.max(0, Math.min(1 - width, x + dx));
      y = Math.max(0, Math.min(1 - height, y + dy));
    } else {
      const right = x + width;
      const bottom = y + height;
      if (drag.handle.includes('w')) {
        x = Math.max(0, Math.min(right - minSize, x + dx));
        width = right - x;
      }
      if (drag.handle.includes('e')) {
        width = Math.max(minSize, Math.min(1 - x, width + dx));
      }
      if (drag.handle.includes('n')) {
        y = Math.max(0, Math.min(bottom - minSize, y + dy));
        height = bottom - y;
      }
      if (drag.handle.includes('s')) {
        height = Math.max(minSize, Math.min(1 - y, height + dy));
      }
    }

    setCrop({ x, y, width, height });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleRunOcr = async () => {
    const img = imgRef.current;
    if (!img || busy) return;
    setBusy('ocr');
    setError(null);
    try {
      const { ocrCanvas, previewDataUrl } = preprocessShelfTag(img, crop);
      const ocrResult = await ocrEngine.recognizeShelfTag(ocrCanvas);
      const parsed = parseShelfTag(ocrResult, currency);
      // Also opportunistically check for a barcode inside the selected crop or full image
      const fullCanvas = cropSourceToCanvas(img, { x: 0, y: 0, width: 1, height: 1 }, 1280);
      const barcode = await decodeBarcodeFromCanvas(fullCanvas).catch(() => null);
      onScanComplete({
        source: 'photo-ocr',
        parsed,
        previewDataUrl,
        barcode,
        durationMs: ocrResult.durationMs,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read photo.');
    } finally {
      setBusy(null);
    }
  };

  const handleRunBarcode = async () => {
    const img = imgRef.current;
    if (!img || busy) return;
    setBusy('barcode');
    setError(null);
    try {
      const cropCanvas = cropSourceToCanvas(img, crop, 1280);
      let barcode = await decodeBarcodeFromCanvas(cropCanvas);
      if (!barcode) {
        const fullCanvas = cropSourceToCanvas(img, { x: 0, y: 0, width: 1, height: 1 }, 1280);
        barcode = await decodeBarcodeFromCanvas(fullCanvas);
      }
      if (barcode) {
        onBarcodeDetected(barcode);
      } else {
        setError('No barcode found in this photo. Try cropping closer or use Scan Price Tag.');
      }
    } catch {
      setError('Could not decode barcode from image.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="panel-body">
      <input
        ref={cameraInputRef}
        id="photo-camera-input"
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          handleFileSelected(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />
      <input
        ref={galleryInputRef}
        id="photo-gallery-input"
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          handleFileSelected(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />

      <div className="photo-actions-row">
        <button
          id="photo-take-btn"
          type="button"
          className="btn btn-secondary"
          onClick={() => cameraInputRef.current?.click()}
        >
          <Camera size={16} />
          Take Photo
        </button>
        <button
          id="photo-pick-btn"
          type="button"
          className="btn btn-secondary"
          onClick={() => galleryInputRef.current?.click()}
        >
          <ImagePlus size={16} />
          Choose Image
        </button>
      </div>

      {photoUrl && (
        <>
          <div className="photo-crop-stage">
            <div
              className="photo-crop-inner"
              ref={containerRef}
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <img ref={imgRef} src={photoUrl} alt="Shelf tag to crop" />
              <div
                className="photo-crop-rect"
                style={{
                  left: `${crop.x * 100}%`,
                  top: `${crop.y * 100}%`,
                  width: `${crop.width * 100}%`,
                  height: `${crop.height * 100}%`,
                }}
                onPointerDown={(e) => startDrag('move', e)}
              >
                <div className="crop-corner nw" onPointerDown={(e) => startDrag('nw', e)} />
                <div className="crop-corner ne" onPointerDown={(e) => startDrag('ne', e)} />
                <div className="crop-corner sw" onPointerDown={(e) => startDrag('sw', e)} />
                <div className="crop-corner se" onPointerDown={(e) => startDrag('se', e)} />
              </div>
            </div>
          </div>
          <p className="muted-note" style={{ marginTop: 6 }}>
            Drag corners to frame just the price tag for sharper offline OCR.
          </p>

          <div className="photo-scan-buttons">
            <button
              id="photo-scan-ocr-btn"
              type="button"
              className="btn btn-primary btn-lg"
              disabled={busy !== null}
              onClick={() => void handleRunOcr()}
            >
              {busy === 'ocr' ? <span className="spinner" /> : <ScanText size={18} />}
              {busy === 'ocr' ? 'Reading Tag…' : 'Scan Price Tag'}
            </button>
            <button
              id="photo-scan-barcode-btn"
              type="button"
              className="btn btn-secondary btn-lg"
              disabled={busy !== null}
              onClick={() => void handleRunBarcode()}
            >
              {busy === 'barcode' ? <span className="spinner" /> : <ScanBarcode size={18} />}
              {busy === 'barcode' ? 'Finding…' : 'Barcode'}
            </button>
          </div>
        </>
      )}

      {error && (
        <p className="error-text" style={{ marginTop: 8 }}>
          {error}
        </p>
      )}
    </div>
  );
}
