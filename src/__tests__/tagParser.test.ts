import { describe, expect, it } from 'vitest';
import { extractItemNumbersFromText, parseShelfTag } from '../services/tagParser';
import type { OcrRecognitionResult } from '../types/models';

function makeOcr(
  lines: Array<{ text: string; height?: number; confidence?: number }>,
): OcrRecognitionResult {
  let y = 0;
  const builtLines = lines.map((l) => {
    const h = l.height ?? 24;
    const lineObj = {
      text: l.text,
      confidence: l.confidence ?? 90,
      bbox: { x0: 10, y0: y, x1: 400, y1: y + h },
      words: l.text.split(/\s+/).map((w, idx) => ({
        text: w,
        confidence: l.confidence ?? 90,
        bbox: { x0: 10 + idx * 60, y0: y, x1: 60 + idx * 60, y1: y + h },
      })),
    };
    y += h + 10;
    return lineObj;
  });

  return {
    text: lines.map((l) => l.text).join('\n'),
    lines: builtLines,
    words: builtLines.flatMap((l) => l.words),
    imageWidth: 600,
    imageHeight: y + 20,
    durationMs: 120,
  };
}

describe('tagParser', () => {
  it('ranks large shelf price above unit price and extracts Costco item # and name', () => {
    const ocr = makeOcr([
      { text: 'ITEM 1492831', height: 22 },
      { text: 'KIRKLAND GREEK YOGURT', height: 26 },
      { text: '$6.99', height: 80 },
      { text: '$0.22 / OZ', height: 18 },
    ]);

    const parsed = parseShelfTag(ocr, 'USD');
    expect(parsed.prices[0].value).toBe(6.99);
    expect(parsed.prices[0].isUnitPrice).toBe(false);
    expect(parsed.prices.some((p) => p.value === 0.22 && p.isUnitPrice)).toBe(true);
    expect(parsed.itemNumbers.some((i) => i.value === '1492831')).toBe(true);
    expect(parsed.guessedName).toBe('Kirkland Greek Yogurt');
  });

  it('recovers superscript-cent prices like $499 -> $4.99 and split 4 99', () => {
    const ocr = makeOcr([
      { text: 'OAT MILK', height: 24 },
      { text: '$499', height: 76 },
    ]);
    const parsed = parseShelfTag(ocr, 'USD');
    expect(parsed.prices.some((p) => p.value === 4.99 && p.isSuperscriptRecovery)).toBe(true);

    const ocrSplit = makeOcr([
      { text: 'PASTA SAUCE', height: 22 },
      { text: '3 49', height: 80 },
    ]);
    const parsedSplit = parseShelfTag(ocrSplit, 'USD');
    expect(parsedSplit.prices.some((p) => p.value === 3.49 && p.isSuperscriptRecovery)).toBe(true);
  });

  it('extracts Target DPCI, SKU, and PLU while ignoring dates and UPCs', () => {
    const text = `
      DPCI 071-08-1234
      SKU AB12345
      PLU 4011
      012345678905
      12/31/2026
      $1.99
    `;
    const items = extractItemNumbersFromText(text);
    const values = items.map((i) => i.value);
    expect(values).toContain('071-08-1234');
    expect(values).toContain('AB12345');
    expect(values).toContain('4011');
    expect(values).not.toContain('012345678905');
  });

  it('handles JPY whole numbers without superscript-cent division', () => {
    const ocr = makeOcr([
      { text: 'MATCHA TEA', height: 24 },
      { text: '¥480', height: 72 },
    ]);
    const parsed = parseShelfTag(ocr, 'JPY');
    expect(parsed.prices[0].value).toBe(480);
    expect(parsed.prices[0].label).toBe('¥480');
  });
});
