import { test, expect } from "vitest";
import { FIELDS, runChecks, exampleRules, type Row } from "@samalbanese/catalog-rules";
import { compare, predict } from "./intelligence";
import { detectMapping } from "./parse/headers";
import { google, amazon, shopify, templateFields, tabular } from "./channels";

const { mapping } = detectMapping([...FIELDS]);
function product(rowNumber: number, sku: string, fields: Record<string, string> = {}): Row {
  return {
    rowNumber,
    fields: {
      ...Object.fromEntries(FIELDS.map((k) => [k, ""])),
      item_name: "A tee",
      item_sku: sku,
      standard_price: "12.00",
      ...fields,
    },
  };
}
test("diff by exact SKU, preserve blanks and duplicates, ignore one-sided columns", () => {
  const past = [product(2, "a"), product(3, "b"), product(4, "d"), product(5, "d"), product(6, "")];
  const now = [
    product(2, "b", { item_name: "Other", brand_name: "Brand" }),
    product(3, "A"),
    product(4, "d"),
    product(5, ""),
  ];
  const result = compare(past, now, { ...mapping, brand_name: null }, mapping);
  expect(result.groups.map((g) => g.status)).toEqual([
    "Removed",
    "Changed",
    "Ambiguous",
    "Ambiguous",
    "Added",
  ]);
  expect(result.groups[1].fields).toEqual(["item_name"]);
  expect(result.oneSided).toEqual(["brand_name"]);
  expect(
    compare(past.slice(0, 2), past.slice(0, 2).reverse(), mapping, mapping).groups.every(
      (g) => g.status === "Unchanged",
    ),
  ).toBe(true);
});
test("learn a material from two siblings but abstain on conflicts, absent columns and duplicate SKUs", () => {
  const parent = product(1, "p", { parent_child: "Parent" });
  const a = product(2, "a", { material_type: "Wool", parent_sku: "p" });
  const b = product(3, "b", { material_type: "Wool", parent_sku: "p" });
  const c = product(4, "c", { parent_sku: "p" });
  expect(predict([a, b, c], mapping).predictions).toHaveLength(0);
  expect(predict([parent, a, b, c], mapping).predictions[0]).toMatchObject({
    edit: { after: "Wool", row: 4 },
    support: [2, 3],
  });
  expect(predict([parent, a, c], mapping).predictions).toHaveLength(0);
  expect(predict([parent, a, b, c], { ...mapping, material_type: null }).predictions).toHaveLength(0);
  expect(predict([parent, a, b, c, b], mapping).predictions).toHaveLength(0);
  expect(
    predict([parent, a, b, c, product(5, "d", { parent_sku: "p", material_type: "Cotton" })], mapping)
      .predictions,
  ).toHaveLength(0);
});
test("size S cannot match arbitrary words in a title", () => {
  const rows = ["A-NV-S", "B-NV-S", "C-NV-S"].map((sku, i) =>
    product(i + 2, sku, { size_name: i === 2 ? "" : "S", item_name: "Soft shirts" }),
  );
  expect(predict(rows, mapping).predictions).toHaveLength(0);
});
test("Shopify preserves product groups, drafts and sale prices", () => {
  const rows = [
    product(2, "A", { parent_child: "Parent" }),
    product(3, "a1", { parent_sku: "A", color_name: "Red", size_name: "M", sale_price: "10.00" }),
    product(4, "a2", { parent_sku: "A", color_name: "Blue", size_name: "M" }),
  ];
  const out = shopify(runChecks(rows, exampleRules));
  expect(out.lines).toHaveLength(2);
  expect(out.lines[0].values.slice(1, 6)).toEqual(["a", "", "false", "draft", "a1"]);
  expect(out.lines[1].values[1]).toBe("a");
  expect(out.lines[0].values.slice(6, 12)).toEqual(["Color", "Red", "Size", "M", "10.00", "12.00"]);
});
test("Google never invents product links or availability and sanitizes embedded tabs", () => {
  const rows = [product(2, "a", { description: "soft\tshirt" })];
  const out = google(rows, runChecks(rows, exampleRules), "USD");
  expect(out.lines[0].flags).toEqual(expect.arrayContaining(["Needs product URL", "Verify availability"]));
  expect(out.lines[0].values[6]).toBe("12.00 USD");
  expect(tabular([out.lines[0].values]).split("\t")).toHaveLength(out.headers.length);
  expect(tabular([["=1+2", "a\nb"]])).toBe("'=1+2\ta b\r\n");
});
test("category template preserves order and leaves unrecognized and ambiguous columns blank", () => {
  const headers = ["Title", "seller_sku", "custom", "brand", "brand"];
  const rows = [product(2, "0001", { brand_name: "Sample" })];
  const output = amazon(rows, runChecks(rows, exampleRules), headers, templateFields(headers));
  expect(output.lines[0].values).toEqual(["A tee", "0001", "", "", ""]);
});
