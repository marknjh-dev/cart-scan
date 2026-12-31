import type { ShoppingListItem } from '../types/models';

export interface ListMatchResult {
  item: ShoppingListItem;
  score: number;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'org',
  'organic',
  'fresh',
  'new',
  'pack',
  'size',
  'oz',
  'fl',
  'lb',
  'lbs',
  'kg',
  'ct',
  'ea',
  'each',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stemLight(word: string): string {
  if (word.length > 4 && word.endsWith('es')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s')) return word.slice(0, -1);
  return word;
}

export function computeNameSimilarity(query: string, candidate: string): number {
  const nq = normalizePhrase(query);
  const nc = normalizePhrase(candidate);
  if (!nq || !nc) return 0;
  if (nq === nc) return 1;

  // Substring bonus for short list entries like "Milk" inside "Organic Whole Milk 64oz"
  if (nc.length >= 3 && nq.includes(nc)) {
    return 0.82;
  }
  if (nq.length >= 3 && nc.includes(nq)) {
    return 0.78;
  }

  const qTokens = tokenize(nq).map(stemLight);
  const cTokens = tokenize(nc).map(stemLight);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  const qSet = new Set(qTokens);
  const cSet = new Set(cTokens);
  let matched = 0;

  for (const ct of cSet) {
    if (qSet.has(ct)) {
      matched += 1;
      continue;
    }
    // Partial prefix match for truncated shelf tags (e.g., "yog" / "yogurt")
    for (const qt of qSet) {
      if (ct.length >= 4 && qt.length >= 4 && (qt.startsWith(ct) || ct.startsWith(qt))) {
        matched += 0.75;
        break;
      }
    }
  }

  const recall = matched / cSet.size;
  const precision = matched / qSet.size;
  if (recall === 0) return 0;

  // Weight recall higher because shelf tags have brand/size words while list items are terse
  return Math.min(0.99, recall * 0.72 + precision * 0.28);
}

export function findBestListMatch(
  queryName: string,
  listItems: ShoppingListItem[],
  activeStoreId: string | null,
  threshold = 0.45,
): ListMatchResult | null {
  if (!queryName.trim() || listItems.length === 0) return null;

  let best: ListMatchResult | null = null;
  let bestEffectiveScore = 0;

  for (const item of listItems) {
    const score = computeNameSimilarity(queryName, item.name);
    if (score < threshold) continue;

    // Slight boost for active store items, then Any Store items
    let storeBonus = 0;
    if (activeStoreId !== null && item.storeId === activeStoreId) {
      storeBonus = 0.08;
    } else if (item.storeId === null) {
      storeBonus = 0.04;
    }
    const effective = score + storeBonus;
    if (effective > bestEffectiveScore) {
      bestEffectiveScore = effective;
      best = { item, score };
    }
  }

  return best;
}
