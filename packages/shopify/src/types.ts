// Shared contract for the Shopify export checks. Framework-free: no DOM, no React,
// so the page's Web Worker, Node scripts and tests can all run it.

/** One parsed file from Shopify admin > Products > Export. A large shop can hand over several. */
export interface SourceFile {
  name: string;
  /** Every row as strings, header included, so row numbers match what a spreadsheet shows. */
  table: string[][];
}

export const FIELDS = [
  "handle",
  "title",
  "description",
  "vendor",
  "type",
  "published",
  "status",
  "option1Name",
  "option1Value",
  "option2Name",
  "option2Value",
  "option3Name",
  "option3Value",
  "sku",
  "grams",
  "price",
  "compareAt",
  "barcode",
  "ships",
  "imageSrc",
  "imageAlt",
  "variantImage",
  "giftCard",
  "seoTitle",
  "seoDescription",
] as const;
export type Field = (typeof FIELDS)[number];

/** By consequence: it loses money on an order, it loses the order, or it is housekeeping. */
export type Severity = "money" | "sales" | "tidy";
export const SEVERITIES: readonly Severity[] = ["money", "sales", "tidy"];

export type Code =
  | "zero-price"
  | "price-outlier"
  | "price-gap"
  | "unreadable-price"
  | "shared-sku"
  | "zero-weight"
  | "compare-at"
  | "no-image"
  | "leftover"
  | "identical-variants"
  | "option-spelling"
  | "short-description"
  | "missing-barcode"
  | "duplicate-title"
  | "missing-sku"
  | "type-spelling"
  | "vendor-spelling"
  | "missing-alt"
  | "missing-seo";

export interface Variant {
  /** Index into `Report.files`. */
  file: number;
  row: number;
  /** Option values exactly as exported, stray spaces included. */
  options: string[];
  /** "Black / M", or "" when the product has no options. */
  label: string;
  sku: string;
  barcode: string;
  /** null when the cell is blank or unreadable; the raw text sits next to it. */
  price: number | null;
  priceText: string;
  compareAt: number | null;
  compareAtText: string;
  grams: number | null;
  gramsText: string;
  ships: boolean;
}

export interface Product {
  /** Position in `Report.products`. */
  index: number;
  file: number;
  row: number;
  handle: string;
  title: string;
  vendor: string;
  type: string;
  /** False when the product is active but unpublished from the online store. */
  onStore: boolean;
  giftCard: boolean;
  optionNames: string[];
  variants: Variant[];
  images: { file: number; row: number; alt: string }[];
  hasImage: boolean;
  /** Visible characters in the description once the HTML is removed. */
  descriptionLength: number;
  /** True when the description holds a picture, video, embed or table. */
  richDescription: boolean;
  loremIpsum: boolean;
  seoTitle: string;
  seoDescription: string;
}

/** What `readExports` hands to `examine`: active products only, the rest counted. */
export interface Shop {
  files: { name: string; headers: Partial<Record<Field, string>> }[];
  products: Product[];
  rowCount: number;
  draft: number;
  archived: number;
  /** Any other status that is not "active", such as "unlisted". */
  otherStatus: number;
  /** Handles whose title row is in none of the files, so most of the product is missing. */
  cutOff: number;
  /** Products that turned up again in a later file. The first copy is the one checked. */
  repeated: number;
  /** Rows identical to a row of an earlier file from the same export, left out so a part dropped in twice isn't counted twice. */
  repeatedRows: number;
}

/** One exact spreadsheet cell to change. */
export interface Cell {
  /** Index into `Report.files`. */
  file: number;
  row: number;
  /** Which variant, or "" for the product itself. */
  variant: string;
  sku: string;
  field: Field;
  /** The value in the file, untouched. "" means blank. */
  value: string;
}

export interface Finding {
  /** Stable within a report: code, product index and an optional group key. */
  id: string;
  code: Code;
  severity: Severity;
  /** Index into `Report.products`. */
  product: number;
  /** One plain sentence naming the bad value. */
  problem: string;
  /** One plain sentence saying what to change. */
  fix: string;
  cells: Cell[];
  /** The first few other products involved, by index. `problem` says how many there are. */
  related: number[];
}

/** One value written several ways. The suggested spelling comes first, then the most used. */
export interface SpellingGroup {
  label: string;
  spellings: { value: string; products: number }[];
}

export interface CheckInfo {
  title: string;
  severity: Severity;
  /** Left out of the tile colors and the problem count. */
  optional?: boolean;
  why: string;
  fix: string;
  /** When it is fine to leave alone. */
  fine: string;
}

export interface Problem extends CheckInfo {
  code: Code;
  products: number;
  cells: number;
  spellings: SpellingGroup[];
}

export interface Report {
  files: Shop["files"];
  products: Product[];
  findings: Finding[];
  /** Worst first. Only checks that found something. */
  problems: Problem[];
  /** Things that look odd but were left alone on purpose. */
  notes: string[];
  /** What could not be checked in full, because a file has no column for it. */
  unchecked: string[];
  summary: {
    rows: number;
    variants: number;
    active: number;
    draft: number;
    archived: number;
    otherStatus: number;
    cutOff: number;
    /** Rows left out because an earlier file from the same export already had them. */
    repeatedRows: number;
    /** Products by their worst problem. Optional items do not count. */
    worst: Record<Severity, number>;
    clean: number;
  };
}
