import { expect, test } from "vitest";
import { brandFirst, catalogCsv, patched, type Change } from "./repairs";

test("replays edits without changing the source, including template and custom columns", () => {
  const source = [["note"], ["sku", "brand", "extra"], [], ["a", "old", "red, blue"]];
  const first: Change = { row: 4, column: 1, sku: "a", field: "brand_name", before: "old", after: "new" };
  const second = { ...first, before: "new", after: "other" };
  expect(patched(source, [first, second])[3]).toEqual(["a", "other", "red, blue"]);
  expect(catalogCsv(patched(source, [first]))).toBe(
    '\uFEFFnote\r\nsku,brand,extra\r\n\r\na,new,"red, blue"\r\n',
  );
  expect(source[3][1]).toBe("old");
});
test("escapes spreadsheet expressions in untouched columns too", () => {
  expect(catalogCsv([["  =1+1", "@SUM", "00123"]])).toBe("\uFEFF'  =1+1,'@SUM,00123\r\n");
});

test("moves an existing brand without duplicating it or guessing ambiguous placements", () => {
  expect(brandFirst("A & B", "Shirt by A & B, Navy, M")).toBe("A & B Shirt, Navy, M");
  expect(brandFirst("A & B", "Shirt made for A & B")).toBeNull();
  expect(brandFirst("A & B", "Shirt")).toBe("A & B Shirt");
});
