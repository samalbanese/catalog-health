import { FIELDS, parentage, type FieldKey, type Row, type Report } from "@samalbanese/catalog-rules";
import { detectMapping } from "./parse/headers";
import { catalogCsv } from "./repairs";

export interface OutputRow {
  source: Row;
  values: string[];
  flags: string[];
}
export interface Output {
  headers: string[];
  lines: OutputRow[];
}
const unsafe = (value: string) => /^[\s]*[+@=-]/.test(value);
export function tabular(table: string[][]) {
  return (
    table
      .map((row) =>
        row
          .map((cell) => {
            const plain = cell.replace(/[\t\r\n]+/g, " ");
            return unsafe(plain) ? "'" + plain : plain;
          })
          .join("\t"),
      )
      .join("\r\n") + "\r\n"
  );
}
export function profileCsv(output: Output, tab: boolean) {
  const table = [output.headers, ...output.lines.map((r) => r.values)];
  return tab ? tabular(table) : catalogCsv(table);
}
function flagsFor(report: Report) {
  const blocks = new Map<number, Set<string>>();
  for (const i of report.issues)
    if (i.severity === "blocking") {
      const flags = blocks.get(i.rowNumber) ?? new Set<string>();
      flags.add(i.code);
      blocks.set(i.rowNumber, flags);
    }
  return (row: Row) => [...(blocks.get(row.rowNumber) ?? [])];
}
const money = (v: string) => /^\d+(?:\.\d{1,2})?$/.test(v) && Number.isFinite(+v) && +v > 0;
function pricing(row: Row, flags: string[]) {
  const { standard_price: price, sale_price: sale } = row.fields;
  if (!money(price)) flags.push("Missing or invalid price");
  if (sale && (!money(sale) || +sale >= +price)) flags.push("Invalid sale price");
  return { price, sale };
}
export function shopify(report: Report): Output {
  const headers = [
    "Title",
    "URL handle",
    "Vendor",
    "Published on online store",
    "Status",
    "SKU",
    "Option1 name",
    "Option1 value",
    "Option2 name",
    "Option2 value",
    "Price",
    "Compare-at price",
    "Variant image URL",
  ];
  const lines: OutputRow[] = [];
  const flagsForRow = flagsFor(report);
  const handles = new Map<string, number>();
  const handle = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  for (const family of report.families) {
    const slug = handle(family.key);
    handles.set(slug, (handles.get(slug) ?? 0) + 1);
  }
  for (const f of report.families) {
    const first = f.parent ?? f.children[0];
    if (!first || !f.children.length) continue;
    const slug = handle(f.key);
    const flags = f.parent ? flagsForRow(f.parent) : [];
    if (!slug || handles.get(slug) !== 1) flags.push("Handle collision or empty handle");
    if (f.kind === "orphans") flags.push("Missing parent");
    if (!first.fields.item_name) flags.push("Missing product title");
    const dims = (["color_name", "size_name"] as const).filter(
      (k) => f.kind !== "standalone" && f.children.some((r) => r.fields[k]),
    );
    const seen = new Set<string>();
    const group = f.children.map((r, i) => {
      const rowFlags = flagsForRow(r);
      const { price, sale } = pricing(r, rowFlags);
      const options = dims.flatMap((k) => [k === "color_name" ? "Color" : "Size", r.fields[k]]);
      if (!options.length) options.push("Title", "Default Title");
      if (options.some((v) => !v)) rowFlags.push("Incomplete variant options");
      const key = JSON.stringify(options).toLowerCase();
      if (seen.has(key)) rowFlags.push("Duplicate variant options");
      seen.add(key);
      const values = [
        i ? "" : first.fields.item_name,
        slug,
        i ? "" : first.fields.brand_name,
        i ? "" : "false",
        i ? "" : "draft",
        r.fields.item_sku,
        options[0],
        options[1],
        options[2] ?? "",
        options[3] ?? "",
        sale || price,
        sale ? price : "",
        r.fields.main_image_url,
      ];
      if (values.some(unsafe)) rowFlags.push("Spreadsheet escape required");
      return { source: r, values, flags: rowFlags };
    });
    const hold = group.some((r) => r.flags.length);
    for (const line of group) {
      line.flags.push(...flags);
      if (hold && !line.flags.length) line.flags.push("Another variant needs review");
      lines.push(line);
    }
  }
  return { headers, lines };
}
export function google(rows: Row[], report: Report, currency: string): Output {
  const headers = [
    "id",
    "title",
    "description",
    "link",
    "image_link",
    "availability",
    "price",
    "sale_price",
    "brand",
    "item_group_id",
    "color",
    "size",
    "material",
  ];
  const flagsForRow = flagsFor(report);
  const lines = rows
    .filter((r) => parentage(r) !== "parent")
    .map((source) => {
      const f = source.fields,
        flags = flagsForRow(source);
      const link = f.link || f.product_url || f.landing_page_url || "";
      const availability = (f.availability || "").toLowerCase().replaceAll(" ", "_");
      const description =
        f.description ||
        f.product_description ||
        [1, 2, 3, 4, 5]
          .map((i) => f["bullet_point" + i])
          .filter(Boolean)
          .join(" ");
      const { price, sale } = pricing(source, flags);
      if (!f.item_name || !description) flags.push("Missing title or description");
      if (!/^https?:\/\/[^\s]+$/i.test(link)) flags.push("Needs product URL");
      if (!/^https?:\/\/[^\s]+$/i.test(f.main_image_url)) flags.push("Needs image URL");
      if (!["in_stock", "out_of_stock"].includes(availability)) flags.push("Verify availability");
      const values = [
        f.item_sku,
        f.item_name,
        description,
        link,
        f.main_image_url,
        availability,
        price ? price + " " + currency : "",
        sale ? sale + " " + currency : "",
        f.brand_name,
        f.parent_sku,
        f.color_name,
        f.size_name,
        f.material_type,
      ];
      if (values.some(unsafe)) flags.push("Spreadsheet escape required");
      return { source, flags, values };
    });
  return { headers, lines };
}
export function templateFields(headers: string[]) {
  const { mapping, ambiguous } = detectMapping(headers);
  const fields: (FieldKey | null)[] = headers.map(() => null);
  for (const key of FIELDS) {
    const col = mapping[key];
    if (col != null && !ambiguous.includes(key)) fields[col] = key;
  }
  return fields;
}
export function amazon(rows: Row[], report: Report, headers: string[], fields: (FieldKey | null)[]): Output {
  const flagsForRow = flagsFor(report);
  return {
    headers,
    lines: rows.map((source) => ({
      source,
      flags: flagsForRow(source),
      values: fields.map((k) => (k ? source.fields[k] : "")),
    })),
  };
}
