import type { CurrencyCode, ReceiptData, ReceiptLineItem, ReceiptPhotoMeta } from '../types/models';
import { roundCurrency } from '../utils/currency';

const TOTAL_LABEL_RE =
  /\b(grand\s*total|balance\s*due|amount\s*due|total\s*due|total\s*sales|net\s*total|total)\b/i;
const IGNORE_TOTAL_RE =
  /\b(sub[\s-]*total|tax|savings|saved|discount|change|cash|visa|mastercard|amex|debit|credit|tender|items?\s*sold|item\s*count|number\s*of\s*items|points|reward)\b/i;

const SKIP_LINE_RE =
  /\b(sub[\s-]*total|total|tax|balance|amount\s*due|change|cash|visa|mastercard|amex|discover|debit|credit|approved|auth|ref|store|phone|thank|welcome|member|receipt|cashier|register|lane|date|time|savings|you\s*saved)\b/i;

function normalizeLineForDedup(line: string): string {
  return line
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export function mergeReceiptPagesText(pageTexts: string[]): string {
  if (pageTexts.length === 0) return '';
  if (pageTexts.length === 1) return pageTexts[0].trim();

  const mergedLines: string[] = [];

  for (const pageText of pageTexts) {
    const lines = pageText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (mergedLines.length === 0) {
      mergedLines.push(...lines);
      continue;
    }

    // Check overlap of last up to 6 lines of mergedLines with first up to 6 lines of next page
    const maxOverlap = Math.min(6, mergedLines.length, lines.length);
    let overlapCount = 0;

    for (let k = maxOverlap; k >= 1; k--) {
      let allMatch = true;
      for (let i = 0; i < k; i++) {
        const a = normalizeLineForDedup(mergedLines[mergedLines.length - k + i]);
        const b = normalizeLineForDedup(lines[i]);
        if (!a || a !== b) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        overlapCount = k;
        break;
      }
    }

    mergedLines.push(...lines.slice(overlapCount));
  }

  return mergedLines.join('\n');
}

function parseAmount(raw: string, currency: CurrencyCode): number | null {
  const cleaned = raw.replace(/[^0-9.,]/g, '');
  if (!cleaned) return null;
  let normalized = cleaned;
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    const parts = cleaned.split(',');
    normalized = parts.length === 2 && parts[1].length <= 2 ? `${parts[0]}.${parts[1]}` : cleaned.replace(/,/g, '');
  } else {
    normalized = cleaned.replace(/,/g, '');
  }
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return roundCurrency(value, currency);
}

export function detectReceiptTotal(text: string, currency: CurrencyCode): number | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const isJpy = currency === 'JPY';
  const amountPattern = isJpy
    ? /([$€£¥￥])?\s*(\d{1,3}(?:,\d{3})+|\d{2,6})/g
    : /([$€£¥])?\s*(\d{1,4}(?:,\d{3})*[.,]\d{2})/g;

  // Search bottom-up since grand total appears near the bottom
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!TOTAL_LABEL_RE.test(line)) continue;
    if (IGNORE_TOTAL_RE.test(line) && !/\bgrand\s*total\b/i.test(line)) continue;

    const matches = Array.from(line.matchAll(amountPattern));
    if (matches.length > 0) {
      const last = matches[matches.length - 1];
      const val = parseAmount(last[2], currency);
      if (val !== null && val > 0) return val;
    }

    // Sometimes total amount wraps onto the immediately following line
    if (i + 1 < lines.length) {
      const nextMatches = Array.from(lines[i + 1].matchAll(amountPattern));
      if (nextMatches.length > 0) {
        const val = parseAmount(nextMatches[nextMatches.length - 1][2], currency);
        if (val !== null && val > 0) return val;
      }
    }
  }

  return null;
}

export function parseReceiptLines(
  text: string,
  currency: CurrencyCode,
): ReceiptLineItem[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const isJpy = currency === 'JPY';
  const linePriceRe = isJpy
    ? /^(.*?)\s+[¥￥]?(\d{1,3}(?:,\d{3})+|\d{2,6})\s*[A-Z]?$/
    : /^(.*?)\s+([$€£¥]?\d{1,4}(?:,\d{3})*[.,]\d{2})(?:\s+[A-Z]{1,2})?$/;

  const items: ReceiptLineItem[] = [];

  for (const rawLine of lines) {
    if (SKIP_LINE_RE.test(rawLine)) continue;
    if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(rawLine)) continue;

    const match = rawLine.match(linePriceRe);
    if (!match) continue;

    const price = parseAmount(match[2], currency);
    if (price === null || price <= 0) continue;

    let rest = match[1].trim();
    if (!rest || rest.length < 2) continue;

    let itemNumber: string | undefined;
    let quantity = 1;

    // Extract leading Target DPCI (e.g., 001-02-1234)
    const dpciMatch = rest.match(/^(?:[A-Z]\s+)?(\d{3}-\d{2}-\d{4})\s+(.*)$/);
    if (dpciMatch) {
      itemNumber = dpciMatch[1];
      rest = dpciMatch[2].trim();
    } else {
      // Extract leading Costco / warehouse 5–8 digit item number (optionally preceded by taxable marker E/A/T)
      const skuMatch = rest.match(/^(?:[A-Z*]\s+)?(\d{5,8})\s+(.*)$/);
      if (skuMatch) {
        itemNumber = skuMatch[1];
        rest = skuMatch[2].trim();
      } else {
        // Or trailing SKU/UPC token
        const trailSkuMatch = rest.match(/^(.*?)\s+(\d{5,8})$/);
        if (trailSkuMatch && /[A-Za-z]{2,}/.test(trailSkuMatch[1])) {
          itemNumber = trailSkuMatch[2];
          rest = trailSkuMatch[1].trim();
        }
      }
    }

    // Extract simple quantity prefix like "2 x " or "2 @"
    const qtyMatch = rest.match(/^(\d{1,2})\s*[xX×@]\s+(.+)$/);
    if (qtyMatch) {
      quantity = Math.max(1, Number.parseInt(qtyMatch[1], 10));
      rest = qtyMatch[2].trim();
    }

    // Must contain at least two letters to qualify as an item description
    if ((rest.match(/[A-Za-z]/g) ?? []).length < 2) continue;

    items.push({
      itemNumber,
      name: rest.replace(/\s+/g, ' ').trim(),
      quantity,
      price,
      rawLine,
    });
  }

  return items;
}

export function buildReceiptData(
  photos: ReceiptPhotoMeta[],
  currency: CurrencyCode,
): ReceiptData {
  const combinedText = mergeReceiptPagesText(photos.map((p) => p.rawText));
  return {
    photos,
    combinedText,
    detectedTotal: detectReceiptTotal(combinedText, currency),
    parsedLines: parseReceiptLines(combinedText, currency),
    processedAt: Date.now(),
  };
}
