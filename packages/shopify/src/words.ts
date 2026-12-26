// Deciding when two pieces of text are the same thing written differently.

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();

/** Case and extra spacing removed, nothing else. */
export const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** The same text with stray spaces taken out, which is how it should have been typed. */
export const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Spaces, hyphens and underscores go, except between digits: "8-10" is not "810". A minus stays,
 * before a number or at the end: "-1.00" is not "1.00", and "A-" is not "A".
 */
function join(s: string): string {
  return fold(s)
    .replace(/&/g, "and")
    .trim()
    .replace(/(^|\s)-(?=\.?\d)|-$/g, "$1−")
    .replace(/(\d)[\s_-]+(?=\d)/g, "$1~")
    .replace(/[\s_-]+/g, "");
}

const SIZES: Record<string, readonly string[]> = {
  xs: ["xs", "xsmall", "extrasmall"],
  s: ["s", "sm", "small"],
  m: ["m", "med", "medium"],
  l: ["l", "lg", "large"],
  xl: ["xl", "xlarge", "extralarge"],
  "2xl": ["2xl", "xxl", "2xlarge", "xxlarge"],
  "3xl": ["3xl", "xxxl", "3xlarge", "xxxlarge"],
  onesize: ["onesize", "os", "o/s"],
};
const SIZE_OF = new Map(Object.entries(SIZES).flatMap(([key, all]) => all.map((s) => [s, key] as const)));

/** "Colour", "color " and "Colors" are one kind of option. */
export function optionKind(name: string): string {
  const key = join(name);
  if (/^colou?rs?$/.test(key)) return "Color";
  if (/^sizes?$/.test(key)) return "Size";
  return key;
}

export function optionKey(kind: string, value: string): string {
  const key = join(value);
  if (kind === "Size") return SIZE_OF.get(key) ?? key;
  if (kind === "Color") return key.replace(/grey/g, "gray");
  return key;
}

const letters = (s: string) => fold(s).replace(/&/g, " and ").replace(/['’]/g, "");
const singular = (word: string) =>
  /(ss|sh|ch|x)es$/.test(word) ? word.slice(0, -2) : /[^s]s$/.test(word) ? word.slice(0, -1) : word;

/** "T-Shirts", "t shirt" and "Tshirt" are one product type. */
export const typeKey = (s: string) =>
  letters(s)
    .split(/[^\p{L}\p{N}]+/u)
    .map(singular)
    .join("");

/** "Pell & Otter", "pell and otter" and "Pell & Otter, LLC" are one vendor. */
export const vendorKey = (s: string) =>
  letters(s)
    .replace(/[\s,]+(inc|llc|ltd)\.?\s*$/, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");

const PLACEHOLDER = /^(n\/?a|none|null|nil|tbd|tba|0+|[-.]+|does not apply|no (sku|barcode|upc))$/i;
/** A real identifier, or "" for a blank cell or a stand-in such as "N/A". */
export const identifier = (s: string) => (PLACEHOLDER.test(s) ? "" : s);

/** "1.23457E+11": a spreadsheet rounded a long number, so different codes can look the same. */
export const roundedNumber = (s: string) => /^\d(\.\d+)?E\+\d+$/i.test(s);

const UNITS: Record<string, readonly [kind: string, size: number]> = {
  mg: ["weight", 0.001],
  g: ["weight", 1],
  kg: ["weight", 1000],
  oz: ["weight", 28.35],
  lb: ["weight", 453.6],
  lbs: ["weight", 453.6],
  ml: ["volume", 1],
  cl: ["volume", 10],
  l: ["volume", 1000],
  gal: ["volume", 3785],
  mm: ["length", 1],
  cm: ["length", 10],
  m: ["length", 1000],
  in: ["length", 25.4],
  ft: ["length", 304.8],
};
const UNIT = new RegExp(`(?<!\\d)(\\d+(?:\\.\\d+)?)\\s*(${Object.keys(UNITS).join("|")})\\b`, "i");
const SIDES = /(?<!\d)(\d+(?:\.\d+)?)\s*(?:["”″']|cm|mm|in|ft|m)?\s*[x×]\s*(\d+(?:\.\d+)?)/i;

/** How big an option says it is: "24x36", "1 lb" or "50 ml". Only sizes of one kind compare. */
export function measure(option: string): { kind: string; size: number } | null {
  const sides = SIDES.exec(option);
  if (sides) return { kind: "area", size: Number(sides[1]) * Number(sides[2]) };
  const amount = UNIT.exec(option);
  if (!amount) return null;
  const [kind, size] = UNITS[amount[2].toLowerCase()];
  return { kind, size: Number(amount[1]) * size };
}

/** Text in quotes, with otherwise invisible stray spaces spelled out. */
export function quoted(value: string): string {
  const notes = [
    /^\s/.test(value) ? "a space before it" : "",
    /\s$/.test(value) ? "a space after it" : "",
    /\S\s{2,}\S/.test(value) ? "a double space" : "",
  ].filter(Boolean);
  return `“${value.trim()}”${notes.length ? ` with ${notes.join(" and ")}` : ""}`;
}

export const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Pass `total` when `items` is only the start of a longer list. */
export function listed(items: string[], limit = 2, total = items.length): string {
  const shown = items.slice(0, limit);
  const rest = total - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest.toLocaleString("en-US")} more`;
  return shown.length > 1
    ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`
    : (shown[0] ?? "");
}
