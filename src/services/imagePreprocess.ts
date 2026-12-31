import type { NormalizedCropRect } from '../types/models';

export interface PreprocessedImageResult {
  ocrCanvas: HTMLCanvasElement;
  previewDataUrl: string;
}

export interface CompressedReceiptResult {
  blob: Blob;
  width: number;
  height: number;
  previewUrl: string;
}

function getSourceDimensions(source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement): {
  width: number;
  height: number;
} {
  if (source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  if (source instanceof HTMLImageElement) {
    return { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height };
  }
  return { width: source.width, height: source.height };
}

function applyGrayscaleContrastAndSharpen(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sharpenAmount = 0.25,
): void {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const totalPixels = width * height;
  const gray = new Uint8Array(totalPixels);
  const hist = new Uint32Array(256);

  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const lum = Math.round(data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114);
    gray[i] = lum;
    hist[lum] += 1;
  }

  // Percentile contrast stretch (2nd to 98th) handles glare and shadow tags cleanly
  const lowTarget = Math.floor(totalPixels * 0.02);
  const highTarget = Math.floor(totalPixels * 0.98);
  let cumulative = 0;
  let low = 0;
  let high = 255;

  for (let v = 0; v < 256; v++) {
    cumulative += hist[v];
    if (cumulative >= lowTarget) {
      low = v;
      break;
    }
  }
  cumulative = 0;
  for (let v = 0; v < 256; v++) {
    cumulative += hist[v];
    if (cumulative >= highTarget) {
      high = v;
      break;
    }
  }

  const range = Math.max(20, high - low);
  const stretched = new Uint8Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    let val = ((gray[i] - low) * 255) / range;
    if (val < 0) val = 0;
    else if (val > 255) val = 255;
    // Slight S-curve boost around midtones to separate print from off-white/yellow tags
    const norm = val / 255;
    const boosted = norm < 0.5 ? Math.pow(norm * 2, 1.18) / 2 : 1 - Math.pow((1 - norm) * 2, 1.18) / 2;
    stretched[i] = Math.round(boosted * 255);
  }

  // Mild unsharp filter using 4-neighbor Laplacian
  if (sharpenAmount > 0 && width > 2 && height > 2) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const center = stretched[i];
        const neighbors =
          stretched[i - 1] + stretched[i + 1] + stretched[i - width] + stretched[i + width];
        const sharp = center + sharpenAmount * (4 * center - neighbors);
        const clamped = Math.max(0, Math.min(255, Math.round(sharp)));
        const p = i * 4;
        data[p] = clamped;
        data[p + 1] = clamped;
        data[p + 2] = clamped;
        data[p + 3] = 255;
      }
    }
  } else {
    for (let i = 0; i < totalPixels; i++) {
      const p = i * 4;
      const v = stretched[i];
      data[p] = v;
      data[p + 1] = v;
      data[p + 2] = v;
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

export function cropSourceToCanvas(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  cropRect: NormalizedCropRect,
  targetMaxWidth = 1280,
): HTMLCanvasElement {
  const { width: srcW, height: srcH } = getSourceDimensions(source);
  if (srcW <= 0 || srcH <= 0) {
    throw new Error('Image source has zero dimensions.');
  }

  const sx = Math.max(0, Math.min(srcW - 1, Math.round(cropRect.x * srcW)));
  const sy = Math.max(0, Math.min(srcH - 1, Math.round(cropRect.y * srcH)));
  const sw = Math.max(1, Math.min(srcW - sx, Math.round(cropRect.width * srcW)));
  const sh = Math.max(1, Math.min(srcH - sy, Math.round(cropRect.height * srcH)));

  let outW = sw;
  let outH = sh;
  if (outW > targetMaxWidth) {
    const scale = targetMaxWidth / outW;
    outW = Math.round(outW * scale);
    outH = Math.round(outH * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not acquire 2D canvas context.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH);
  return canvas;
}

export function preprocessShelfTag(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  cropRect: NormalizedCropRect,
): PreprocessedImageResult {
  const { width: srcW, height: srcH } = getSourceDimensions(source);
  if (srcW <= 0 || srcH <= 0) {
    throw new Error('Camera or image is not ready yet.');
  }

  const sx = Math.max(0, Math.min(srcW - 1, Math.round(cropRect.x * srcW)));
  const sy = Math.max(0, Math.min(srcH - 1, Math.round(cropRect.y * srcH)));
  const sw = Math.max(1, Math.min(srcW - sx, Math.round(cropRect.width * srcW)));
  const sh = Math.max(1, Math.min(srcH - sy, Math.round(cropRect.height * srcH)));

  // Upscale narrow shelf-tag crops toward ~1000px wide for sharper Tesseract recognition
  let outW = sw;
  let outH = sh;
  if (outW < 1000) {
    const scale = Math.min(3, 1000 / outW);
    outW = Math.round(outW * scale);
    outH = Math.round(outH * scale);
  } else if (outW > 1400) {
    const scale = 1400 / outW;
    outW = Math.round(outW * scale);
    outH = Math.round(outH * scale);
  }

  const ocrCanvas = document.createElement('canvas');
  ocrCanvas.width = outW;
  ocrCanvas.height = outH;
  const ctx = ocrCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not acquire 2D canvas context.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // White quiet border around crop helps Tesseract avoid clipped edge characters
  const pad = Math.round(Math.min(outW, outH) * 0.04);
  ocrCanvas.width = outW + pad * 2;
  ocrCanvas.height = outH + pad * 2;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, ocrCanvas.width, ocrCanvas.height);
  ctx.drawImage(source, sx, sy, sw, sh, pad, pad, outW, outH);

  applyGrayscaleContrastAndSharpen(ctx, ocrCanvas.width, ocrCanvas.height, 0.22);

  // Small debug preview thumbnail
  const thumbMax = 360;
  const thumbScale = Math.min(1, thumbMax / ocrCanvas.width);
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.max(1, Math.round(ocrCanvas.width * thumbScale));
  thumbCanvas.height = Math.max(1, Math.round(ocrCanvas.height * thumbScale));
  const tctx = thumbCanvas.getContext('2d');
  tctx?.drawImage(ocrCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);

  return {
    ocrCanvas,
    previewDataUrl: thumbCanvas.toDataURL('image/jpeg', 0.8),
  };
}

export async function loadImageElementFromFile(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not load image file.'));
      img.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function compressReceiptImage(
  fileOrCanvas: Blob | HTMLCanvasElement,
  maxWidth = 1400,
  quality = 0.78,
): Promise<CompressedReceiptResult> {
  let sourceCanvas: HTMLCanvasElement;
  if (fileOrCanvas instanceof HTMLCanvasElement) {
    sourceCanvas = fileOrCanvas;
  } else {
    const img = await loadImageElementFromFile(fileOrCanvas);
    const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    sourceCanvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = sourceCanvas.getContext('2d');
    if (!ctx) throw new Error('Could not create receipt canvas.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, sourceCanvas.width, sourceCanvas.height);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    sourceCanvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode compressed receipt JPEG.'));
      },
      'image/jpeg',
      quality,
    );
  });

  return {
    blob,
    width: sourceCanvas.width,
    height: sourceCanvas.height,
    previewUrl: URL.createObjectURL(blob),
  };
}

export async function preprocessReceiptForOcr(blob: Blob): Promise<HTMLCanvasElement> {
  const img = await loadImageElementFromFile(blob);
  const maxWidth = 1500;
  const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : img.naturalWidth < 900 ? Math.min(2, 1100 / img.naturalWidth) : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not prepare receipt OCR canvas.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  applyGrayscaleContrastAndSharpen(ctx, canvas.width, canvas.height, 0.16);
  return canvas;
}
