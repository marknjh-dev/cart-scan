# CartScan

Offline-first mobile Progressive Web App (PWA) for shopping lists, shelf-tag price & barcode scanning, running cart totals, and receipt archiving.

**Live PWA (GitHub Pages):** `https://marknjh-dev.github.io/cart-scan/`

## Features

- **Start Screen & Build Version:** Opens to a lightweight Start Screen (never launching the camera automatically) with store selection, active cart resume summary, shortcuts, and a build version stamp (`v1.1.0 · Build #N · <sha> · <timestamp>`). A compact version badge also sits next to **CartScan** in the top banner (tap to return to the Start Screen).
- **Offline-First Storage:** All lists, active carts, stores, product memory (UPC/SKU → name & last price), trip history, and compressed receipt photos live locally in IndexedDB.
- **Bundled Offline OCR:** Uses Tesseract.js v7 with locally precached WASM runtime (`tesseract-core-lstm.wasm.js`) and compact English model (`eng.traineddata.gz`, ~2.9 MB) so scanning works in store dead zones with zero external CDN calls.
- **Capture Modes (`Camera` | `Photo` | `Type Price`):**
  - **Camera — Price Tag:** Opt-in single-shot capture — stays off until you tap **Start Capture**, and automatically closes the camera right after snapping the price (plus a manual **Close Camera** button). Includes resizable viewfinder box height, flashlight toggle & zoom slider (when supported), contrast-boosted cropping, debug preview thumbnail, tappable price chips with **superscript-cent recovery** (e.g., `$499` → `$4.99`), unit-price labeling, and in-store item # chips (Costco 5–8 digit #, Target DPCI, SKU, PLU).
  - **Camera — Barcode:** Live UPC/EAN/Code-128 scanning (starts only after **Start Capture** and closes automatically on lock) using native `BarcodeDetector` with bundled ZXing fallback, local catalog memory, and optional online Open Food Facts lookup when signal is available.
  - **Photo Fallback:** Native camera capture or image picker with an interactive adjustable crop box before running OCR or barcode decode.
  - **Type Price:** Fast manual price/name/quantity entry with optional UPC and Store Item # fields.
- **Optional Master List & Active Store Filtering:** Group items by store (`Grocery`, `Target`, `Costco`, plus `Any Store`), quick-add or bulk-paste multi-line lists, filter to active store + `Any Store` with a one-tap **Show All Stores** toggle.
- **Hybrid Add Flow:** Tapping a list item binds it for **1-tap add** when you tap a price chip. Ad-hoc scans open a fast inline confirmation bar with auto-suggested list item matching.
- **Sticky Running Total & Budget Bar:** Visible on both **Scan & Cart** and **List** tabs with expandable subtotal/tax breakdown and a live budget bar (amber ≥ 80%, red > 100%).
- **Trip History & Receipt Printout OCR:** Finish a trip to archive items, compare against the actual receipt total, and optionally capture multi-page receipt photos with offline OCR (saving compressed images, raw OCR text, detected total, and parsed item #/line items).
- **Backup & Export:** Full JSON backup/restore (Merge or Replace) with an optional **Include receipt images** toggle, plus clean plain-text copy for lists and trip summaries.

## Install on Your Phone

1. Open `https://marknjh-dev.github.io/cart-scan/` in **Safari (iOS)** or **Chrome (Android)**.
2. **iOS:** Tap **Share** → **Add to Home Screen**.
3. **Android:** Tap the browser menu (**⋮**) → **Install app** / **Add to Home screen**.
4. Wait a moment on first load (or open **⚙️ → Pre-warm**) so the service worker precaches the local OCR engine for offline aisles.

## Local Development

```bash
npm install
npm run dev        # runs predev script to copy local Tesseract OCR assets into public/ocr/
npm run typecheck
npm test
npm run build      # builds production PWA into dist/
```

To build with a subpath (e.g., GitHub Pages):

```bash
VITE_BASE_PATH=/cart-scan/ npm run build
```

## Future AI Vision / Google API Integration

v1 keeps scanning strictly offline using Tesseract.js. See [`docs/GOOGLE_AI_OCR_ARCHITECTURE.md`](./docs/GOOGLE_AI_OCR_ARCHITECTURE.md) for the clean proxy-backed adapter design behind the `OcrEngine` interface (`src/services/ocrEngine.ts`).
