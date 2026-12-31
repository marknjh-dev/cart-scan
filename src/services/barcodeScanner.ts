import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  NotFoundException,
  RGBLuminanceSource,
} from '@zxing/library';
import type { BarcodeResult } from '../types/models';

interface NativeBarcodeDetector {
  detect(source: HTMLCanvasElement | HTMLVideoElement | ImageBitmap): Promise<
    Array<{ rawValue?: string; format?: string }>
  >;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

const TARGET_NATIVE_FORMATS = [
  'upc_a',
  'upc_e',
  'ean_13',
  'ean_8',
  'code_128',
  'code_39',
  'itf',
];

let nativeDetectorPromise: Promise<NativeBarcodeDetector | null> | null = null;
let zxingReader: MultiFormatReader | null = null;

async function getNativeDetector(): Promise<NativeBarcodeDetector | null> {
  if (nativeDetectorPromise) return nativeDetectorPromise;

  nativeDetectorPromise = (async () => {
    const win = window as unknown as { BarcodeDetector?: BarcodeDetectorCtor };
    if (!win.BarcodeDetector) return null;
    try {
      if (typeof win.BarcodeDetector.getSupportedFormats === 'function') {
        const supported = await win.BarcodeDetector.getSupportedFormats();
        const formats = TARGET_NATIVE_FORMATS.filter((f) => supported.includes(f));
        if (formats.length === 0) return null;
        return new win.BarcodeDetector({ formats });
      }
      return new win.BarcodeDetector({ formats: TARGET_NATIVE_FORMATS });
    } catch {
      return null;
    }
  })();

  return nativeDetectorPromise;
}

function getZxingReader(): MultiFormatReader {
  if (zxingReader) return zxingReader;
  const reader = new MultiFormatReader();
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.ITF,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  reader.setHints(hints);
  zxingReader = reader;
  return reader;
}

function decodeWithZxing(canvas: HTMLCanvasElement): BarcodeResult | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width < 2 || canvas.height < 2) return null;

  const { width, height } = canvas;
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const luminances = new Uint8ClampedArray(width * height);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    luminances[i] = (rgba[p] + rgba[p + 1] * 2 + rgba[p + 2]) >> 2;
  }

  try {
    const source = new RGBLuminanceSource(luminances, width, height);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    const result = getZxingReader().decode(bitmap);
    const rawValue = result.getText()?.trim();
    if (!rawValue) return null;
    return {
      rawValue,
      format: BarcodeFormat[result.getBarcodeFormat()] ?? 'UNKNOWN',
    };
  } catch (err) {
    if (err instanceof NotFoundException) return null;
    return null;
  }
}

export async function decodeBarcodeFromCanvas(
  canvas: HTMLCanvasElement,
): Promise<BarcodeResult | null> {
  const nativeDetector = await getNativeDetector();
  if (nativeDetector) {
    try {
      const detected = await nativeDetector.detect(canvas);
      const first = detected.find((d) => d.rawValue && d.rawValue.trim().length > 0);
      if (first && first.rawValue) {
        return {
          rawValue: first.rawValue.trim(),
          format: first.format ?? 'barcode',
        };
      }
    } catch {
      // Fall through to ZXing JS decoder
    }
  }

  return decodeWithZxing(canvas);
}
