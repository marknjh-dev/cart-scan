export interface ParsedListLine {
  name: string;
  quantity: number;
}

const BULLET_PREFIX_RE = /^(?:[-*•·‣▪▸►+]\s*|\[\s*[xX ]?\s*\]\s*|\d+[.)]\s*)/;

export function parseBulkListText(input: string): ParsedListLine[] {
  const lines = input.split(/\r?\n/);
  const results: ParsedListLine[] = [];

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;

    // Strip leading bullets, checkboxes, numbered prefixes (may appear twice e.g. "- [ ] ")
    for (let i = 0; i < 2; i++) {
      const next = line.replace(BULLET_PREFIX_RE, '').trim();
      if (next === line) break;
      line = next;
    }
    if (!line) continue;

    let quantity = 1;
    let name = line;

    // Pattern 1: "2x Milk" or "2 x Milk" or "2X Milk"
    const leadX = line.match(/^(\d{1,3})\s*[xX×]\s+(.+)$/);
    if (leadX) {
      quantity = clampQty(leadX[1]);
      name = leadX[2].trim();
    } else {
      // Pattern 2: "Milk x2" or "Milk × 2"
      const trailX = line.match(/^(.+?)\s+[xX×]\s*(\d{1,3})$/);
      if (trailX) {
        name = trailX[1].trim();
        quantity = clampQty(trailX[2]);
      } else {
        // Pattern 3: "Eggs (2)" or "Eggs [2]"
        const trailParen = line.match(/^(.+?)\s*[([×](\d{1,3})[)\]]$/);
        if (trailParen) {
          name = trailParen[1].trim();
          quantity = clampQty(trailParen[2]);
        } else {
          // Pattern 4: "3 Apples" (only when 1..99 and followed by a letter so "2% Milk" isn't split)
          const leadNum = line.match(/^(\d{1,2})\s+([A-Za-z].*)$/);
          if (leadNum) {
            quantity = clampQty(leadNum[1]);
            name = leadNum[2].trim();
          }
        }
      }
    }

    name = name.replace(/\s+/g, ' ').trim();
    if (!name) continue;
    results.push({ name, quantity });
  }

  return results;
}

function clampQty(raw: string): number {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, 999);
}
