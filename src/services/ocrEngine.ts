import { createWorker, OEM, PSM, type Block, type Worker } from 'tesseract.js';
import type { OcrLineBox, OcrRecognitionResult, OcrWordBox } from '../types/models';

export type OcrEngineState = 'idle' | 'loading' | 'ready' | 'error';

export interface OcrStatus {
  state: OcrEngineState;
  progress: number;
  message: string;
  engineName: string;
}

/**
 * Pluggable OCR / Vision interface.
 * v1 ships with TesseractOfflineEngine (100% local WASM + eng model).
 * Future updates can add a Google Gemini / Cloud Vision backend proxy
 * implementing this exact interface (see docs/GOOGLE_AI_OCR_ARCHITECTURE.md).
 */
export interface OcrEngine {
  readonly name: string;
  getStatus(): OcrStatus;
  subscribe(listener: (status: OcrStatus) => void): () => void;
  init(): Promise<void>;
  recognizeShelfTag(canvas: HTMLCanvasElement): Promise<OcrRecognitionResult>;
  recognizeReceiptPage(canvas: HTMLCanvasElement): Promise<OcrRecognitionResult>;
  terminate(): Promise<void>;
}

function resolveOcrBaseUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  const absoluteBase = new URL(base, window.location.origin).href;
  return `${absoluteBase.endsWith('/') ? absoluteBase : `${absoluteBase}/`}ocr/`;
}

function extractLinesAndWords(blocks: Block[] | null): {
  lines: OcrLineBox[];
  words: OcrWordBox[];
} {
  const lines: OcrLineBox[] = [];
  const words: OcrWordBox[] = [];
  if (!blocks) return { lines, words };

  for (const block of blocks) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        const lineWords: OcrWordBox[] = (line.words ?? []).map((w) => {
          const wb: OcrWordBox = {
            text: w.text,
            confidence: w.confidence,
            bbox: {
              x0: w.bbox.x0,
              y0: w.bbox.y0,
              x1: w.bbox.x1,
              y1: w.bbox.y1,
            },
          };
          words.push(wb);
          return wb;
        });

        lines.push({
          text: line.text,
          confidence: line.confidence,
          bbox: {
            x0: line.bbox.x0,
            y0: line.bbox.y0,
            x1: line.bbox.x1,
            y1: line.bbox.y1,
          },
          words: lineWords,
        });
      }
    }
  }

  return { lines, words };
}

class TesseractOfflineEngine implements OcrEngine {
  readonly name = 'Tesseract.js (Offline)';
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private listeners = new Set<(status: OcrStatus) => void>();
  private status: OcrStatus = {
    state: 'idle',
    progress: 0,
    message: 'Not warmed up yet',
    engineName: this.name,
  };

  getStatus(): OcrStatus {
    return this.status;
  }

  subscribe(listener: (status: OcrStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.status);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setStatus(next: Partial<OcrStatus>): void {
    this.status = { ...this.status, ...next, engineName: this.name };
    for (const listener of this.listeners) {
      listener(this.status);
    }
  }

  async init(): Promise<void> {
    if (this.worker) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      this.setStatus({ state: 'loading', progress: 0.05, message: 'Loading local OCR worker…' });
      try {
        const ocrBase = resolveOcrBaseUrl();
        const worker = await createWorker('eng', OEM.LSTM_ONLY, {
          workerPath: `${ocrBase}worker.min.js`,
          corePath: `${ocrBase}core/tesseract-core-lstm.wasm.js`,
          langPath: `${ocrBase}lang`,
          workerBlobURL: false,
          gzip: true,
          cacheMethod: 'write',
          logger: (m) => {
            if (typeof m.progress === 'number') {
              const label =
                m.status === 'recognizing text'
                  ? 'Reading text…'
                  : m.status === 'loading language traineddata'
                    ? 'Loading English model…'
                    : m.status === 'initializing api'
                      ? 'Starting OCR engine…'
                      : 'Preparing offline OCR…';
              this.setStatus({
                state: this.worker ? 'ready' : 'loading',
                progress: m.progress,
                message: label,
              });
            }
          },
        });

        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SPARSE_TEXT,
          preserve_interword_spaces: '1',
        });

        this.worker = worker;
        this.setStatus({
          state: 'ready',
          progress: 1,
          message: 'Offline OCR ready',
        });
      } catch (err) {
        this.initPromise = null;
        const msg = err instanceof Error ? err.message : 'Failed to load offline OCR';
        this.setStatus({ state: 'error', progress: 0, message: msg });
        throw err;
      }
    })();

    return this.initPromise;
  }

  private async runWithMode(
    canvas: HTMLCanvasElement,
    psm: PSM,
  ): Promise<OcrRecognitionResult> {
    await this.init();
    if (!this.worker) throw new Error('OCR worker unavailable');

    const start = performance.now();
    await this.worker.setParameters({
      tessedit_pageseg_mode: psm,
      preserve_interword_spaces: '1',
    });

    const result = await this.worker.recognize(
      canvas,
      {},
      { text: true, blocks: true },
    );

    const { lines, words } = extractLinesAndWords(result.data.blocks);
    const durationMs = Math.round(performance.now() - start);

    return {
      text: result.data.text ?? '',
      lines,
      words,
      imageWidth: canvas.width,
      imageHeight: canvas.height,
      durationMs,
    };
  }

  recognizeShelfTag(canvas: HTMLCanvasElement): Promise<OcrRecognitionResult> {
    return this.runWithMode(canvas, PSM.SPARSE_TEXT);
  }

  recognizeReceiptPage(canvas: HTMLCanvasElement): Promise<OcrRecognitionResult> {
    return this.runWithMode(canvas, PSM.SINGLE_BLOCK);
  }

  async terminate(): Promise<void> {
    if (this.worker) {
      await this.worker.terminate();
      this.worker = null;
      this.initPromise = null;
      this.setStatus({ state: 'idle', progress: 0, message: 'Stopped' });
    }
  }
}

export const ocrEngine: OcrEngine = new TesseractOfflineEngine();
