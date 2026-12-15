import Papa from "papaparse";
import { detectMapping, type Mapping } from "../parse/headers";
import { toRows } from "../parse/rows";
import { propose, sellable } from "../quality";
import { catalogCsv, patched, change } from "../repairs";
import { observe, review, start, record } from "../verification";
import type { Row } from "@samalbanese/catalog-rules";
export { catalogCsv, review, observe, start, record };
export type Case = {
  row: Row;
  base: string;
  extra: string;
  support: Row[];
  reason: string;
  others: number[];
};
export type Decision = { after?: string; reason?: string };
export type Decisions = Record<number, Decision>;
export function parse(text: string, check = false) {
  if (text.length > 5000000 || text.includes("\0")) throw Error("Use a UTF-8 CSV smaller than 5 MB.");
  const { data, errors } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {
    delimiter: ",",
    skipEmptyLines: false,
  });
  if (errors.length || data.length < 2)
    throw Error("Use a comma-separated file with headers on the first line and closed quotes.");
  if (data.at(-1)?.length === 1 && data.at(-1)?.[0] === "") data.pop();
  if (data.length > 5001) throw Error("Choose a file with up to 5,000 data rows.");
  const { mapping, ambiguous } = detectMapping(data[0]);
  if (ambiguous.length)
    throw Error("Choose one column for each field. Multiple matches for " + ambiguous.join(", ") + ".");
  const required: Array<keyof Mapping> = check
    ? ["item_sku", "item_name"]
    : ["item_sku", "item_name", "parent_sku", "brand_name", "color_name", "size_name"];
  const missing = required.filter((k) => mapping[k] == null);
  if (missing.length) throw Error("Missing columns: " + missing.join(", ") + ".");
  if (data.slice(1).some((line) => line.some((s) => s.trim()) && line.length !== data[0].length))
    throw Error(
      "Some rows have a different number of columns. Enclose titles containing commas in double quotes.",
    );
  const rows = toRows(data, 0, mapping);
  if (!rows.length) throw Error("No product rows found.");
  return { rows, mapping, table: data };
}
export type FileData = ReturnType<typeof parse>;
export function scan({ rows }: FileData) {
  const ids = new Map<string, number>(),
    index = new Map(rows.map((r) => [r.rowNumber, r]));
  for (const { fields: f } of rows) ids.set(f.item_sku, 1 + (ids.get(f.item_sku) || 0));
  const cases: Case[] = [];
  // Work within one product family for the vote. Exclude duplicate SKUs even
  // if the second occurrence is in a different family elsewhere in the file.
  const families = new Map<string, Row[]>();
  for (const r of rows) {
    const key = r.fields.parent_sku;
    if (key && ids.get(r.fields.item_sku) === 1) {
      if (!families.has(key)) families.set(key, []);
      families.get(key)!.push(r);
    }
  }
  const byTail = new Map<string, number[]>();
  for (const row of rows) {
    const f = row.fields,
      title = f.item_name,
      end = ", " + f.color_name + ", " + f.size_name;
    if (!sellable(row) || !f.color_name || !f.size_name) continue;
    const cut = title.lastIndexOf(end + " ");
    if (cut < 1) continue;
    const base = title.slice(0, cut + end.length),
      extra = title.slice(base.length);
    if (Array.from(extra.trim()).length < 20) continue;
    const reason = !f.item_sku
      ? "Missing SKU"
      : ids.get(f.item_sku) !== 1
        ? "Duplicate SKU"
        : !f.parent_sku
          ? "No parent listed"
          : !f.brand_name
            ? "Missing brand"
            : "";
    const p = reason ? undefined : propose(row, families.get(f.parent_sku) ?? [], "Amazon");
    const support = p && p.next === base ? p.support.map((n) => index.get(n)!) : [];
    if (!byTail.has(extra)) byTail.set(extra, []);
    const others = byTail.get(extra)!;
    others.push(row.rowNumber);
    cases.push({
      row,
      base,
      extra,
      support,
      reason: reason || (support.length < 2 ? "No clear family pattern" : ""),
      others,
    });
  }
  return cases.sort(
    (a, b) =>
      b.others.length - a.others.length ||
      Number(!!a.reason) - Number(!!b.reason) ||
      a.row.rowNumber - b.row.rowNumber,
  );
}
export function edits(file: FileData, cases: Case[], decisions: Decisions) {
  return cases.flatMap((c) => {
    const after = decisions[c.row.rowNumber]?.after;
    return !c.reason && after && after.trim() !== c.row.fields.item_name
      ? [change(c.row, "item_name", file.mapping.item_name!, after)]
      : [];
  });
}
export function exportFile(file: FileData, cases: Case[], decisions: Decisions) {
  return catalogCsv(patched(file.table, edits(file, cases, decisions)));
}
export function exportLog(cases: Case[], decisions: Decisions) {
  return catalogCsv([
    ["row", "sku", "decision", "original_title", "approved_title", "supporting_rows", "hold_reason"],
    ...cases
      .filter((c) => decisions[c.row.rowNumber])
      .map((c) => {
        const d = decisions[c.row.rowNumber];
        return [
          String(c.row.rowNumber),
          c.row.fields.item_sku,
          d.after ? "Approved" : "On hold",
          c.row.fields.item_name,
          d.after || "",
          c.support.map((r) => r.rowNumber).join(" "),
          d.reason || "",
        ];
      }),
  ]);
}
