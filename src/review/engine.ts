import Papa from "papaparse";
import type { Row } from "@samalbanese/catalog-rules";
import { detectMapping, type Mapping } from "../parse/headers";
import { toRows } from "../parse/rows";
import { propose, sellable } from "../quality";
import { catalogCsv, change, patched } from "../repairs";
import { observe, record, review, start, type Ledger } from "../verification";

export { catalogCsv, observe, record, review, start };
export type { Ledger };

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

const MAX_BYTES = 5_000_000;
const MAX_LINES = 5001;

export function parse(text: string, isComparison = false) {
  if (text.length > MAX_BYTES || text.includes("\0")) {
    throw Error("Use a UTF-8 CSV smaller than 5 MB.");
  }
  const { data, errors } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {
    delimiter: ",",
    skipEmptyLines: false,
  });
  if (errors.length || data.length < 2) {
    throw Error("Use a comma-separated file with headers on the first line and closed quotes.");
  }
  if (data.at(-1)?.length === 1 && data.at(-1)?.[0] === "") {
    data.pop();
  }
  if (data.length > MAX_LINES) {
    throw Error("Choose a file with up to 5,000 data rows.");
  }
  const { mapping, ambiguous } = detectMapping(data[0]);
  if (ambiguous.length) {
    throw Error(`Choose one column for each field. Multiple matches for ${ambiguous.join(", ")}.`);
  }
  const required: Array<keyof Mapping> = isComparison
    ? ["item_sku", "item_name"]
    : ["item_sku", "item_name", "parent_sku", "brand_name", "color_name", "size_name"];
  const missing = required.filter((key) => mapping[key] == null);
  if (missing.length) {
    throw Error(`Missing columns: ${missing.join(", ")}.`);
  }
  if (data.slice(1).some((line) => line.some((cell) => cell.trim()) && line.length !== data[0].length)) {
    throw Error(
      "Some rows have a different number of columns. Enclose titles containing commas in double quotes.",
    );
  }
  const rows = toRows(data, 0, mapping);
  if (!rows.length) {
    throw Error("No product rows found.");
  }
  return { rows, mapping, table: data };
}

export type FileData = ReturnType<typeof parse>;

export function scan({ rows }: FileData): Case[] {
  const skuCounts = new Map<string, number>();
  const rowByNumber = new Map(rows.map((row) => [row.rowNumber, row]));
  for (const { fields } of rows) {
    skuCounts.set(fields.item_sku, 1 + (skuCounts.get(fields.item_sku) || 0));
  }

  // Group siblings by parent SKU for corroboration. Exclude duplicate SKUs even
  // if the second occurrence sits in another family elsewhere in the file.
  const families = new Map<string, Row[]>();
  for (const row of rows) {
    const parentSku = row.fields.parent_sku;
    if (parentSku && skuCounts.get(row.fields.item_sku) === 1) {
      if (!families.has(parentSku)) families.set(parentSku, []);
      families.get(parentSku)!.push(row);
    }
  }

  const rowsByExtra = new Map<string, number[]>();
  const cases: Case[] = [];

  for (const row of rows) {
    const fields = row.fields;
    const title = fields.item_name;
    const suffix = ", " + fields.color_name + ", " + fields.size_name;
    if (!sellable(row) || !fields.color_name || !fields.size_name) continue;
    const cut = title.lastIndexOf(suffix + " ");
    if (cut < 1) continue;
    const base = title.slice(0, cut + suffix.length);
    const extra = title.slice(base.length);
    if (Array.from(extra.trim()).length < 20) continue;

    const reason = !fields.item_sku
      ? "Missing SKU"
      : skuCounts.get(fields.item_sku) !== 1
        ? "Duplicate SKU"
        : !fields.parent_sku
          ? "No parent listed"
          : !fields.brand_name
            ? "Missing brand"
            : "";

    const proposal = reason ? undefined : propose(row, families.get(fields.parent_sku) ?? [], "Amazon");
    const support =
      proposal && proposal.next === base ? proposal.support.map((n) => rowByNumber.get(n)!) : [];

    if (!rowsByExtra.has(extra)) rowsByExtra.set(extra, []);
    const others = rowsByExtra.get(extra)!;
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
  return cases.flatMap((item) => {
    const after = decisions[item.row.rowNumber]?.after;
    return !item.reason && after && after.trim() !== item.row.fields.item_name
      ? [change(item.row, "item_name", file.mapping.item_name!, after)]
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
      .filter((item) => decisions[item.row.rowNumber])
      .map((item) => {
        const decision = decisions[item.row.rowNumber];
        return [
          String(item.row.rowNumber),
          item.row.fields.item_sku,
          decision.after ? "Approved" : "On hold",
          item.row.fields.item_name,
          decision.after || "",
          item.support.map((row) => row.rowNumber).join(" "),
          decision.reason || "",
        ];
      }),
  ]);
}
