// Deciding when two pieces of text are the same thing written differently.

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();

/** Case and extra spacing removed, nothing else. */
export const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Spaces, hyphens and underscores go, except between digits: "8-10" is not "810". */
function join(s: string): string {
  return fold(s)
    .replace(/&/g, "and")
    .trim()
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

export function listed(items: string[], limit = 2): string {
  const shown = items.slice(0, limit);
  const rest = items.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest.toLocaleString("en-US")} more`;
  return shown.length > 1
    ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`
    : (shown[0] ?? "");
}
