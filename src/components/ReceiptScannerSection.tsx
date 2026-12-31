import { useRef, useState } from 'react';
import { Camera, FileText, ImagePlus, Trash2 } from 'lucide-react';
import {
  compressReceiptImage,
  preprocessReceiptForOcr,
} from '../services/imagePreprocess';
import { ocrEngine } from '../services/ocrEngine';
import { buildReceiptData } from '../services/receiptParser';
import type { CurrencyCode, ReceiptData, ReceiptPhotoMeta } from '../types/models';
import { createId } from '../utils/id';

export interface PendingReceiptPhoto {
  id: string;
  blob: Blob;
  width: number;
  height: number;
  previewUrl: string;
  rawText: string;
  capturedAt: number;
}

interface ReceiptScannerSectionProps {
  currency: CurrencyCode;
  photos: PendingReceiptPhoto[];
  onPhotosChange: (photos: PendingReceiptPhoto[]) => void;
  onReceiptProcessed: (receipt: ReceiptData) => void;
  existingReceipt?: ReceiptData | null;
}

export function ReceiptScannerSection({
  currency,
  photos,
  onPhotosChange,
  onReceiptProcessed,
  existingReceipt,
}: ReceiptScannerSectionProps) {
  const camRef = useRef<HTMLInputElement | null>(null);
  const pickRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const added: PendingReceiptPhoto[] = [];
    for (const file of Array.from(fileList)) {
      try {
        const compressed = await compressReceiptImage(file, 1400, 0.78);
        added.push({
          id: createId('rcpt'),
          blob: compressed.blob,
          width: compressed.width,
          height: compressed.height,
          previewUrl: compressed.previewUrl,
          rawText: '',
          capturedAt: Date.now(),
        });
      } catch {
        setError('Could not process one of the selected receipt photos.');
      }
    }
    if (added.length > 0) {
      onPhotosChange([...photos, ...added]);
    }
  };

  const handleRemove = (id: string) => {
    const target = photos.find((p) => p.id === id);
    if (target) URL.revokeObjectURL(target.previewUrl);
    onPhotosChange(photos.filter((p) => p.id !== id));
  };

  const handleRunReceiptOcr = async () => {
    if (photos.length === 0 || processing) return;
    setProcessing(true);
    setError(null);

    try {
      const updated: PendingReceiptPhoto[] = [];
      for (let i = 0; i < photos.length; i++) {
        const p = photos[i];
        setProgressLabel(`Reading page ${i + 1} of ${photos.length}…`);
        if (p.rawText.trim()) {
          updated.push(p);
          continue;
        }
        const ocrCanvas = await preprocessReceiptForOcr(p.blob);
        const res = await ocrEngine.recognizeReceiptPage(ocrCanvas);
        updated.push({ ...p, rawText: res.text });
      }
      onPhotosChange(updated);

      const metas: ReceiptPhotoMeta[] = updated.map((p) => ({
        id: p.id,
        width: p.width,
        height: p.height,
        capturedAt: p.capturedAt,
        rawText: p.rawText,
      }));
      const receipt = buildReceiptData(metas, currency);
      onReceiptProcessed(receipt);
      setProgressLabel('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Receipt OCR failed.');
      setProgressLabel('');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="settings-section">
      <h3 className="settings-section-title">Scan Final Receipt Printout (Optional)</h3>
      <p className="muted-note">
        Capture 1 or more photos for long receipts. Images, OCR text, total, and parsed item numbers are saved locally for future analysis.
      </p>

      <input
        ref={camRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={pickRef}
        id="receipt-photo-input"
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="photo-actions-row">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => camRef.current?.click()}
        >
          <Camera size={14} /> Add Photo
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => pickRef.current?.click()}
        >
          <ImagePlus size={14} /> Pick Images
        </button>
      </div>

      {photos.length > 0 && (
        <>
          <div className="receipt-thumbs">
            {photos.map((p, idx) => (
              <div className="receipt-thumb" key={p.id}>
                <img src={p.previewUrl} alt={`Receipt page ${idx + 1}`} />
                <button
                  type="button"
                  className="receipt-thumb-del"
                  aria-label={`Remove receipt page ${idx + 1}`}
                  onClick={() => handleRemove(p.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>

          <button
            id="run-receipt-ocr-btn"
            type="button"
            className="btn btn-secondary"
            disabled={processing}
            onClick={() => void handleRunReceiptOcr()}
          >
            {processing ? <span className="spinner" /> : <FileText size={15} />}
            {processing ? progressLabel || 'Processing…' : `Run Receipt OCR (${photos.length} ${photos.length === 1 ? 'page' : 'pages'})`}
          </button>
        </>
      )}

      {existingReceipt && (
        <div className="muted-note" id="receipt-ocr-summary">
          Parsed {existingReceipt.parsedLines.length} line
          {existingReceipt.parsedLines.length === 1 ? '' : 's'}
          {existingReceipt.detectedTotal !== null
            ? ` · Detected total: ${existingReceipt.detectedTotal}`
            : ' · No total detected'}
        </div>
      )}

      {error && <p className="error-text">{error}</p>}
    </div>
  );
}
