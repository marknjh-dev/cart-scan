import type {
  CurrencyCode,
  ItemNumberCandidate,
  OcrLineBox,
  OcrRecognitionResult,
  OcrWordBox,
  ParsedTagResult,
  PriceCandidate,
} from '../types/models';
import { formatCurrency, roundCurrency } from '../utils/currency';

const UNIT_CONTEXT_RE =
  /\b(oz|fl\.?\s*oz|lb|lbs|kg|gm?|mg|ml|ltr|l|qt|gal|pt|ct|count|ea|each|per|unit|pack|pk|sq\.?\s*ft|yd|sheet|roll|wipe|tab|cap)\b|\/|¢/i;

const BOILERPLATE_RE =
  /\b(unit price|price per|reg\.?\s*price|you save|save|sale|was|now|member|club|item|itm|sku|dpci|plu|upc|dept|aisle|retail|compare|tax|plus|deposit|crv|total|subtotal|per\s+(?:oz|lb|kg|ct|ea)|exp(?:ires?)?)\b/i;

const DATE_RE = /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/;

function boxHeight(word: Pick<OcrWordBox, 'bbox'>): number {
  return Math.max(1, word.bbox.y1 - word.bbox.y0);
}

function normalizePriceNumber(num: number, currency: CurrencyCode): number | null {
  if (!Number.isFinite(num) || num <= 0) return null;
  const maxVal = currency === 'JPY' ? 500000 : 10000;
  if (num > maxVal) return null;
  return roundCurrency(num, currency);
}

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (['of', 'and', 'in', 'or', 'for', 'to', 'with'].includes(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ')
    .replace(/^./, (c) => c.toUpperCase());
}

function parsePricesFromLines(
  ocr: OcrRecognitionResult,
  currency: CurrencyCode,
): PriceCandidate[] {
  const candidates = new Map<string, PriceCandidate>();
  const isJpy = currency === 'JPY';

  const maxWordHeight = ocr.words.reduce((max, w) => Math.max(max, boxHeight(w)), 1);

  const upsert = (
    value: number,
    isUnitPrice: boolean,
    isSuperscriptRecovery: boolean,
    confidence: number,
    heightRatio: number,
    explicitCurrency: boolean,
  ) => {
    const normalized = normalizePriceNumber(value, currency);
    if (normalized === null) return;
    if (!isJpy && normalized < 0.05) return;

    const key = `${normalized.toFixed(isJpy ? 0 : 2)}:${isUnitPrice ? 'u' : 's'}`;
    let score = 0;
    score += isUnitPrice ? -25 : 40;
    score += heightRatio * 55;
    score += explicitCurrency ? 18 : 0;
    score += (confidence / 100) * 15;
    score += isSuperscriptRecovery ? -4 : 6;
    if (normalized >= 0.5 && normalized <= (isJpy ? 50000 : 500)) {
      score += 5;
    }

    const baseLabel = formatCurrency(normalized, currency);
    const label = isUnitPrice ? `${baseLabel} unit` : baseLabel;

    const existing = candidates.get(key);
    if (!existing || score > existing.score) {
      candidates.set(key, {
        value: normalized,
        label,
        isUnitPrice,
        isSuperscriptRecovery,
        confidence,
        score,
      });
    }
  };

  const lines: OcrLineBox[] =
    ocr.lines.length > 0
      ? ocr.lines
      : ocr.text.split(/\r?\n/).map((text) => ({
          text,
          confidence: 70,
          bbox: { x0: 0, y0: 0, x1: 100, y1: 20 },
          words: [],
        }));

  for (const line of lines) {
    const rawLine = line.text.trim();
    if (!rawLine) continue;

    const lineHeightRatio =
      line.words.length > 0
        ? Math.max(...line.words.map(boxHeight)) / maxWordHeight
        : boxHeight(line) / maxWordHeight;
    const avgConf = line.confidence || 70;

    // Mask out dates and DPCI / item codes so numbers inside them aren't misread as prices
    const sanitized = rawLine
      .replace(DATE_RE, ' ')
      .replace(/\b\d{3}-\d{2}-\d{4}\b/g, ' ')
      .replace(/\b(?:ITEM|ITM|SKU|DPCI|PLU|ART|MODEL|UPC)\s*[:#]?\s*\d{4,14}\b/gi, ' ');

    const isUnitLine = UNIT_CONTEXT_RE.test(rawLine);

    // 1) Check cent prices like "22¢" or "22 ¢/oz"
    if (!isJpy) {
      const centRe = /(?:^|\s)(\d{1,2})\s*[¢c]\b/g;
      let cm: RegExpExecArray | null;
      while ((cm = centRe.exec(sanitized)) !== null) {
        const cents = Number.parseInt(cm[1], 10) / 100;
        if (cents > 0 && cents < 1) {
          upsert(cents, true, false, avgConf, lineHeightRatio * 0.6, true);
        }
      }
    }

    // 2) Standard decimal prices: "$4.99", "4.99", "€12,50", "£3.20"
    const decimalRe =
      /([$€£¥])?\s*(\d{1,4}(?:,\d{3})*[.,]\d{2})(?!\d)/g;
    let dm: RegExpExecArray | null;
    while ((dm = decimalRe.exec(sanitized)) !== null) {
      const hasSymbol = Boolean(dm[1]);
      let numStr = dm[2];
      // Check if comma is decimal separator (e.g., 12,50)
      if (numStr.includes(',') && !numStr.includes('.')) {
        numStr = numStr.replace(',', '.');
      } else {
        numStr = numStr.replace(/,/g, '');
      }
      const value = Number.parseFloat(numStr);
      const afterSlice = sanitized.slice(dm.index + dm[0].length, dm.index + dm[0].length + 12);
      const isUnit = isUnitLine && (/^\s*(?:\/|per|oz|lb|kg|g|ml|ct|ea|fl)/i.test(afterSlice) || /\bunit\s*price\b/i.test(rawLine) || /\/\s*(?:oz|lb|kg|g|ml|ct|ea|unit)/i.test(rawLine));
      const matchedWordHeight = findMatchingWordHeight(line.words, dm[2], maxWordHeight) ?? lineHeightRatio;
      upsert(value, isUnit, false, avgConf, matchedWordHeight, hasSymbol);
    }

    // 3) JPY whole-number prices (e.g., "¥480", "1,280")
    if (isJpy) {
      const jpyRe = /([¥￥])?\s*(\d{1,3}(?:,\d{3})+|\d{2,6})(?!\d)/g;
      let jm: RegExpExecArray | null;
      while ((jm = jpyRe.exec(sanitized)) !== null) {
        const hasSymbol = Boolean(jm[1]);
        const value = Number.parseInt(jm[2].replace(/,/g, ''), 10);
        if (!hasSymbol && value >= 10000 && value < 99999999) continue; // likely item #
        const matchedWordHeight = findMatchingWordHeight(line.words, jm[2], maxWordHeight) ?? lineHeightRatio;
        upsert(value, isUnitLine, false, avgConf, matchedWordHeight, hasSymbol);
      }
    }

    // 4) Smart superscript-cent recovery (e.g., "$499", "$1299", or "4 99" on shelf tags with small cents)
    if (!isJpy) {
      const superWithSymbolRe = /([$€£])\s*(\d{3,5})(?![\d.,])/g;
      let sm: RegExpExecArray | null;
      while ((sm = superWithSymbolRe.exec(sanitized)) !== null) {
        const digits = sm[2];
        const recovered = Number.parseInt(digits, 10) / 100;
        const matchedWordHeight = findMatchingWordHeight(line.words, digits, maxWordHeight) ?? lineHeightRatio;
        upsert(recovered, isUnitLine && /\//.test(rawLine), true, avgConf, matchedWordHeight, true);
      }

      // Split whole + cents separated by space (e.g., "$4 99" or "4 99" on large tags)
      const splitPriceRe = /([$€£])?\s*(\d{1,3})\s+(\d{2})(?!\d)/g;
      let spm: RegExpExecArray | null;
      while ((spm = splitPriceRe.exec(sanitized)) !== null) {
        const hasSymbol = Boolean(spm[1]);
        // Avoid matching random two numbers like "16 OZ" (already prevented by digits) or "12 24" when no symbol and small height
        const whole = Number.parseInt(spm[2], 10);
        const cents = Number.parseInt(spm[3], 10);
        if (whole === 0 && cents === 0) continue;
        const hRatio = findMatchingWordHeight(line.words, spm[2], maxWordHeight) ?? lineHeightRatio;
        if (!hasSymbol && hRatio < 0.55) continue;
        const recovered = whole + cents / 100;
        upsert(recovered, false, true, avgConf, hRatio, hasSymbol);
      }

      // Bare 3-4 digit large-font token without $ symbol (e.g., "499" when "$" was cropped)
      const bareSuperRe = /(?:^|\s)(\d{3,4})(?=\s|$)/g;
      let bm: RegExpExecArray | null;
      while ((bm = bareSuperRe.exec(sanitized)) !== null) {
        const digits = bm[1];
        // Skip likely quantities/years/sizes next to unit words
        const after = sanitized.slice(bm.index + bm[0].length, bm.index + bm[0].length + 6);
        if (/^\s*(?:oz|g|gm|ml|mg|ct|lb|pk|cal)/i.test(after)) continue;
        if (/^(?:19|20)\d{2}$/.test(digits)) continue;
        const hRatio = findMatchingWordHeight(line.words, digits, maxWordHeight) ?? lineHeightRatio;
        if (hRatio < 0.6) continue;
        const recovered = Number.parseInt(digits, 10) / 100;
        upsert(recovered, false, true, avgConf * 0.9, hRatio, false);
      }
    }
  }

  // Sort by score descending, and deduplicate exact same numeric value keeping non-unit preferred if both appeared
  const sorted = Array.from(candidates.values()).sort((a, b) => b.score - a.score);
  const finalPrices: PriceCandidate[] = [];
  const seenShelf = new Set<string>();

  for (const cand of sorted) {
    const valKey = cand.value.toFixed(isJpy ? 0 : 2);
    if (!cand.isUnitPrice) {
      seenShelf.add(valKey);
      finalPrices.push(cand);
    } else if (!seenShelf.has(valKey)) {
      finalPrices.push(cand);
    }
  }

  return finalPrices.slice(0, 6);
}

function findMatchingWordHeight(
  words: OcrWordBox[],
  needle: string,
  maxWordHeight: number,
): number | null {
  if (!words.length || !needle) return null;
  const cleanNeedle = needle.replace(/[^0-9]/g, '');
  if (!cleanNeedle) return null;
  let best = 0;
  for (const w of words) {
    const cleanWord = w.text.replace(/[^0-9]/g, '');
    if (cleanWord && (cleanWord.includes(cleanNeedle) || cleanNeedle.includes(cleanWord))) {
      best = Math.max(best, boxHeight(w) / maxWordHeight);
    }
  }
  return best > 0 ? best : null;
}

export function extractItemNumbersFromText(text: string): ItemNumberCandidate[] {
  const results = new Map<string, ItemNumberCandidate>();

  const add = (
    value: string,
    kind: ItemNumberCandidate['kind'],
    label: string,
    confidence: number,
  ) => {
    const normalized = value.trim().toUpperCase();
    if (!normalized) return;
    const existing = results.get(normalized);
    if (!existing || confidence > existing.confidence) {
      results.set(normalized, { value: normalized, kind, label, confidence });
    }
  };

  // 1) Target DPCI: 000-00-0000
  const dpciRe = /\b(\d{3}-\d{2}-\d{4})\b/g;
  let m: RegExpExecArray | null;
  while ((m = dpciRe.exec(text)) !== null) {
    add(m[1], 'dpci', `DPCI ${m[1]}`, 96);
  }

  // 2) Explicitly labeled item numbers: ITEM #, ITM, SKU, ART #, PLU
  const labeledItemRe = /\b(ITEM|ITM|ART)\s*(?:NO\.?|NUM\.?|#|:)?\s*(\d{5,9})\b/gi;
  while ((m = labeledItemRe.exec(text)) !== null) {
    add(m[2], 'item', `#${m[2]}`, 92);
  }

  const labeledSkuRe = /\bSKU\s*(?:NO\.?|#|:)?\s*([A-Z0-9-]{4,12})\b/gi;
  while ((m = labeledSkuRe.exec(text)) !== null) {
    if (/\d{3,}/.test(m[1])) {
      add(m[1], 'sku', `SKU ${m[1]}`, 90);
    }
  }

  const labeledPluRe = /\bPLU\s*(?:#|:)?\s*(\d{4,5})\b/gi;
  while ((m = labeledPluRe.exec(text)) !== null) {
    add(m[1], 'plu', `PLU ${m[1]}`, 90);
  }

  // 3) Standalone warehouse/Costco-style 5–8 digit numbers (exclude 12-13 digit UPCs, dates, prices)
  const sanitized = text
    .replace(DATE_RE, ' ')
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, ' ')
    .replace(/[$€£¥]\s*\d+(?:[.,]\d{2})?/g, ' ')
    .replace(/\b\d{10,14}\b/g, ' ');

  const standaloneRe = /\b(\d{5,8})\b/g;
  while ((m = standaloneRe.exec(sanitized)) !== null) {
    const val = m[1];
    // Skip repeated zeros or numbers already captured
    if (/^0+$/.test(val)) continue;
    if (results.has(val)) continue;
    // Skip numbers immediately followed by unit words like "10000" mg
    const after = sanitized.slice(m.index + m[0].length, m.index + m[0].length + 6);
    if (/^\s*(?:mg|ml|oz|lb|g|cal|sq|ft)/i.test(after)) continue;
    add(val, 'item', `#${val}`, 70);
  }

  return Array.from(results.values())
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 5);
}

function guessProductName(ocr: OcrRecognitionResult): string {
  const lines = ocr.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const scored: { text: string; score: number }[] = [];

  for (const raw of lines) {
    // Strip leading item numbers / trailing prices
    const cleaned = raw
      .replace(/\b(?:ITEM|ITM|SKU|DPCI|PLU|ART)\s*[:#]?\s*[A-Z0-9-]{4,12}\b/gi, ' ')
      .replace(/[$€£¥]\s*\d+(?:[.,]\d{2})?/g, ' ')
      .replace(/\b\d{3}-\d{2}-\d{4}\b/g, ' ')
      .replace(/\b\d{5,14}\b/g, ' ')
      .replace(/[|_~`^]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (cleaned.length < 3) continue;
    const alphaMatches = cleaned.match(/[A-Za-z]/g) ?? [];
    const alphaRatio = alphaMatches.length / cleaned.length;
    if (alphaRatio < 0.55 || alphaMatches.length < 3) continue;
    if (BOILERPLATE_RE.test(cleaned) && cleaned.split(' ').length <= 3) continue;
    if (/^(?:per\s|unit\s|save\s|reg\s|was\s)/i.test(cleaned)) continue;

    let score = alphaMatches.length;
    if (cleaned.split(' ').length >= 2) score += 6;
    if (UNIT_CONTEXT_RE.test(cleaned)) score -= 3;
    if (BOILERPLATE_RE.test(cleaned)) score -= 8;

    scored.push({ text: cleaned, score });
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) return '';

  const best = scored[0].text.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9)]+$/g, '').trim();
  if (!best) return '';
  return best === best.toUpperCase() ? toTitleCase(best) : best;
}

export function parseShelfTag(
  ocr: OcrRecognitionResult,
  currency: CurrencyCode,
): ParsedTagResult {
  return {
    prices: parsePricesFromLines(ocr, currency),
    itemNumbers: extractItemNumbersFromText(ocr.text),
    guessedName: guessProductName(ocr),
    rawText: ocr.text.trim(),
  };
}
