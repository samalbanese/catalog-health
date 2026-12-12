import { parentage, type Row, type FieldKey } from "@samalbanese/catalog-rules";
import type { Mapping } from "./parse/headers";
import { checkBullets, checkCompliance, checkTitle, findPromoPhrases } from "./scorer/lib/checks.js";
export const channels = ["Amazon", "Google Shopping", "Shopify"] as const;
export type Channel = (typeof channels)[number];
export const bullets = [
  "bullet_point1",
  "bullet_point2",
  "bullet_point3",
  "bullet_point4",
  "bullet_point5",
] as const;
const messages: Record<string, string> = {
  "title-length": "Trim the title to the profile target. Preserve identifying details.",
  "title-too-short": "Consider adding a distinctive attribute from the row.",
  "title-promo": "Remove promotional claims from the title.",
  "title-special-characters": "Review symbols and punctuation in the title.",
  "title-repeated-words": "Reduce repeated title words.",
  "title-all-caps": "Review capitalized words and keep intentional acronyms.",
  "bullet-count": "Complete the five bullet slots with verified details.",
  "bullet-thin": "Add concrete product details to short bullets.",
  "bullet-too-long": "Shorten long bullets.",
  "bullet-symbols": "Review decorative symbols in bullets.",
  "bullet-claims": "Remove promotional, price or guarantee claims from bullets.",
};
export function grade(row: Row, mapping: Mapping, channel: Channel, title = row.fields.item_name) {
  const f = row.fields,
    findings: { label: string; cost: number }[] = [];
  const add = (cost: number, label: string) => findings.push({ cost, label });
  const missing = (key: FieldKey, cost: number, label: string) => {
    if (!f[key]) add(cost, label);
  };
  const copy = bullets.filter((k) => mapping[k] != null && f[k]);
  if (!title.trim()) add(55, "Write a product title.");
  if (channel === "Amazon") {
    const checks = [
      ...(title.trim() ? checkTitle(title, "", f.feed_product_type).findings : []),
      ...checkCompliance(
        title,
        copy.map((k) => f[k]),
      ).findings,
      ...(bullets.every((k) => mapping[k] != null) ? checkBullets(copy.map((k) => f[k])).findings : []),
    ];
    for (const { rule, severity, target } of checks) {
      if (rule.startsWith("highlights-")) continue;
      const bullet = target?.index == null ? null : copy[target.index];
      add(
        severity === "high" ? 20 : severity === "medium" ? 8 : 4,
        (bullet ? "Bullet " + bullet.slice(-1) + " · " : "") + (messages[rule] ?? rule.replaceAll("-", " ")),
      );
    }
    missing("brand_name", 12, "Supply the brand.");
  } else {
    const max = channel === "Shopify" ? 80 : 150;
    if (title.length > max) add(20, "Shorten the title to the " + max + " character target.");
    if (findPromoPhrases(title).length) add(18, "Remove promotional wording.");
    if (channel === "Google Shopping") {
      missing("brand_name", 12, "Supply the brand.");
      missing("external_product_id", 12, "Check whether a product identifier is available.");
      for (const k of ["color_name", "size_name"] as const)
        if (f[k] && !contains(title, f[k])) add(8, "Check variant visibility in the title · " + f[k]);
    } else {
      if (!copy.length && !f.description && !f.product_description)
        add(15, "Add product copy for the storefront.");
      if (f.parent_sku && !f.size_name && !f.color_name) add(12, "Identify a variant option.");
    }
  }
  if (!/^https?:\/\/[^\s]+$/i.test(f.main_image_url || "")) add(12, "Check the main image URL.");
  if (!(Number(f.standard_price) > 0 && Number.isFinite(Number(f.standard_price))))
    add(12, "Verify a positive numeric price.");
  return {
    score: Math.max(0, 100 - findings.reduce((a, b) => a + b.cost, 0)),
    findings: findings.sort((a, b) => b.cost - a.cost),
  };
}
function contains(title: string, value: string) {
  const words = (s: string) =>
    s
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.join(" ") || "";
  return (" " + words(title) + " ").includes(" " + words(value) + " ");
}
export function sellable(row: Row) {
  return parentage(row) !== "parent";
}
// Learn the most common variant suffix within the same family, leaving the target out.
export function propose(row: Row, rows: Row[], channel: Channel) {
  const f = row.fields,
    title = f.item_name;
  const votes = new Map<string, number[]>();
  if (f.parent_sku && f.color_name && f.size_name) {
    const ids = new Map<string, number>();
    for (const peer of rows) ids.set(peer.fields.item_sku, (ids.get(peer.fields.item_sku) ?? 0) + 1);
    for (const peer of rows) {
      const g = peer.fields;
      if (
        peer.rowNumber === row.rowNumber ||
        g.parent_sku !== f.parent_sku ||
        g.brand_name !== f.brand_name ||
        !g.color_name ||
        !g.size_name ||
        !g.item_sku ||
        ids.get(g.item_sku) !== 1 ||
        !sellable(peer) ||
        g.item_sku === f.item_sku
      )
        continue;
      const suffix = ", " + g.color_name + ", " + g.size_name;
      if (!g.item_name.endsWith(suffix)) continue;
      const stem = g.item_name.slice(0, -suffix.length);
      if (!stem || !title.toLowerCase().startsWith(stem.toLowerCase() + ",")) continue;
      const support = votes.get(stem) ?? [];
      support.push(peer.rowNumber);
      votes.set(stem, support);
    }
  }
  const [winner, second] = [...votes].sort((a, b) => b[1].length - a[1].length);
  if (winner && winner[1].length >= 2 && winner[1].length > (second?.[1].length ?? 0)) {
    const next = [winner[0], f.color_name, f.size_name].join(", ");
    if (next !== title)
      return {
        next,
        support: winner[1],
        why: "Sibling titles share this opening. The suffix uses this row’s color and size. Check any omitted features.",
      };
  }
  let next = title;
  for (const phrase of findPromoPhrases(title))
    next = next.replace(new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"), "");
  next = next
    .replace(/[!?]+/g, "")
    .replace(/\s+/g, " ")
    .replace(/(,\s*)+$/, "")
    .trim();
  if (channel === "Google Shopping")
    for (const v of [f.color_name, f.size_name]) if (v && next && !contains(next, v)) next += ", " + v;
  if (!next && !title)
    next = [f.brand_name, f.feed_product_type, f.color_name, f.size_name].filter(Boolean).join(" ");
  return {
    next: next || title,
    support: [] as number[],
    why: "Rule-based cleanup using this row only. Check punctuation, promotional wording and variant details.",
  };
}
