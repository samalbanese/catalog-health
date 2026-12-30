import type { Case, Decisions } from "./engine";

export const DEMO_SHOTS = [0, 2700, 6600, 10600, 14800, 18500, 22800] as const;

export const DEMO_END_MS = DEMO_SHOTS[DEMO_SHOTS.length - 1];

export const DEMO_LABELS = [
  "The medium jacket has a 47-character title.",
  "Size S has a whole extra paragraph.",
  "Three other sizes agree on the product name.",
  "Decide which details belong in the title.",
  "Approve the shorter title. Only the copy changes.",
  "The shirt has no parent SKU. Leave it for review.",
] as const;

export function charCount(text: string): number {
  return Array.from(text).length;
}

export function productNameOf(item: Case): string {
  const suffix = ", " + item.row.fields.color_name + ", " + item.row.fields.size_name;
  return item.base.slice(0, -suffix.length).replace(/^Westbrook & Co\. /, "");
}

export function extractExtras(extra: string): string[] {
  return extra
    .trim()
    .replace(/^with\s+/i, "")
    .split(/,\s*/)
    .map((phrase) => phrase.replace(/^and\s+/i, ""))
    .filter(Boolean);
}

export function decisionLabel(item: Case, decisions: Decisions): string {
  const decision = decisions[item.row.rowNumber];
  if (decision?.after) return "Approved";
  if (decision) return "On hold";
  return item.reason || `${item.support.length} titles agree`;
}
