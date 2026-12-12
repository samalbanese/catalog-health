import type { FieldKey, Report, Row } from "@samalbanese/catalog-rules";
import type { Mapping } from "./parse/headers";
import { encode } from "./export.ts";

export interface Change {
  row: number;
  column: number;
  field: FieldKey;
  sku: string;
  before: string;
  after: string;
}

// Always replay the approved edits over the untouched input, including template headers and unmapped cells.
export function patched(source: string[][], changes: Change[]) {
  if (!changes.length) return source;
  const copy = source.slice();
  for (const { row, column, after } of changes) {
    const i = row - 1;
    if (copy[i] === source[i]) copy[i] = source[i].slice();
    copy[i][column] = after;
  }
  return copy;
}
export function catalogCsv(table: string[][]) {
  return (
    "\uFEFF" +
    table
      .map((line) => Array.from({ length: line.length }, (_, i) => encode(line[i] ?? "")).join(","))
      .join("\r\n") +
    "\r\n"
  );
}
export function change(row: Row, field: FieldKey, column: number, after: string): Change {
  return {
    row: row.rowNumber,
    column,
    field,
    sku: row.fields.item_sku,
    before: row.fields[field],
    after: after.trim(),
  };
}
export function brandFirst(brand: string, title: string) {
  if (!brand || !title) return null;
  const label = brand.toLowerCase(),
    lower = title.toLowerCase();
  const pos = lower.indexOf(label);
  if (pos === -1) return brand + " " + title;
  // Move only an unambiguous trailing attribution, keeping size/color suffixes.
  const end = pos + brand.length;
  if (
    pos <= 4 ||
    lower.slice(pos - 4, pos) !== " by " ||
    (end !== title.length && title[end] !== ",") ||
    lower.indexOf(label, end) !== -1
  )
    return null;
  return brand + " " + title.slice(0, pos - 4).trimEnd() + title.slice(end);
}
export function proposals(report: Report, rows: Map<number, Row>, mapping: Mapping) {
  const parents = new Map(report.families.map((f) => [f.key, f.parent]));
  const result: Change[] = [];
  for (const issue of report.issues) {
    const row = rows.get(issue.rowNumber);
    if (!row) continue;
    if (issue.code === "theme-mismatch" && mapping.variation_theme !== null) {
      const parent = parents.get(issue.family);
      const theme = parent?.fields.variation_theme;
      if (theme && parent?.fields.item_sku === row.fields.parent_sku && theme !== row.fields.variation_theme)
        result.push(change(row, "variation_theme", mapping.variation_theme, theme));
    }
    if (issue.code === "title-brand-prefix" && mapping.item_name !== null) {
      const { brand_name: brand, item_name: title } = row.fields;
      const next = brandFirst(brand, title);
      if (next) result.push(change(row, "item_name", mapping.item_name, next));
    }
  }
  return result;
}
