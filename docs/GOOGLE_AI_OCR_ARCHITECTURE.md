# Future Update: Google AI Vision / Gemini OCR Architecture

CartScan v1 ships strictly with **offline in-browser OCR (`TesseractOfflineEngine`)** so it runs reliably in store dead zones with zero API keys, zero backend infrastructure, and full privacy.

Because offline Tesseract struggles with wrinkled receipts, glare, curved bottles, and dense warehouse price tags, the OCR layer is intentionally abstracted behind the `OcrEngine` interface in [`src/services/ocrEngine.ts`](../src/services/ocrEngine.ts):

```ts
export interface OcrEngine {
  readonly name: string;
  getStatus(): OcrStatus;
  subscribe(listener: (status: OcrStatus) => void): () => void;
  init(): Promise<void>;
  recognizeShelfTag(canvas: HTMLCanvasElement): Promise<OcrRecognitionResult>;
  recognizeReceiptPage(canvas: HTMLCanvasElement): Promise<OcrRecognitionResult>;
  terminate(): Promise<void>;
}
```

## Why a Proxy Backend Is Required

CartScan is hosted as a **public static site on GitHub Pages**. Never embed a Google Cloud or Gemini API key directly in client-side code or commit it to this repository—anyone inspecting the bundle could abuse it and drain quota.

## Recommended Future Architecture (Gemini 2.5 Flash or Cloud Vision)

1. **Lightweight Serverless Proxy (e.g., Google Cloud Run or Cloudflare Worker):**
   - Stores `GEMINI_API_KEY` (or Vision service-account credentials) securely in server-side secrets.
   - Verifies requests (e.g., Firebase Auth / simple shared passkey / origin allowlist + rate limit).
   - Exposes two narrow endpoints:
     - `POST /api/ocr/shelf-tag` — accepts a compressed JPEG blob and asks Gemini to return structured JSON: `{ prices: [...], itemNumbers: [...], productName: string }`.
     - `POST /api/ocr/receipt` — accepts 1–N compressed receipt page JPEGs and asks Gemini to return structured JSON: `{ storeName, date, subtotal, tax, total, lineItems: [{ itemNumber, name, quantity, price }] }`.
2. **Client Adapter (`GeminiProxyEngine implements OcrEngine`):**
   - Checks `navigator.onLine` and a user-controlled toggle in Trip Settings (`Offline OCR` vs. `Hybrid AI + Offline fallback`).
   - Sends the cropped/compressed JPEG canvas to the proxy with a short timeout (e.g., `6s`).
   - On network failure, timeout, or offline status, automatically falls back to `TesseractOfflineEngine` so checkout tracking never stalls in a basement store aisle.
3. **Optional Structured Bypass:**
   - Because Gemini returns semantic fields directly (rather than raw word bounding boxes), you can add an optional `parseShelfTagStructured?()` or `parseReceiptStructured?()` method alongside `OcrEngine` to skip regex heuristics when the cloud engine responds, while keeping `tagParser.ts` and `receiptParser.ts` intact for offline fallback.

## Privacy Considerations

- Only send the cropped price tag or receipt image (never full camera background frames) when the user explicitly taps **Scan Price** or **Run Receipt OCR**.
- Continue saving raw receipt blobs and parsed line items locally in IndexedDB unless the user intentionally enables cloud sync.
