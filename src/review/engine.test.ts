import { expect, it } from "vitest";
import { parse, scan, edits, exportFile } from "./engine";
import sample from "../../samples/westbrook-catalog.csv?raw";
const header = "sku,title,brand,parent,color,size";
const data =
  header +
  '\na,"Field Jacket, Blue, S with an unusually long description",House,P,Blue,S\nb,"Field Jacket, Blue, M",House,P,Blue,M\nc,"Field Jacket, Blue, L",House,P,Blue,L';
it("excludes duplicate evidence across the entire file and blocks unsafe approvals", () => {
  const [item] = scan(parse(data));
  expect(item.support.map((r) => r.rowNumber)).toEqual([3, 4]);
  for (const id of ["a", "b"]) {
    const file = parse(data + "\n" + id + ",Other,Shop,Q,Red,M");
    const cases = scan(file);
    expect(cases[0].reason).toBeTruthy();
    expect(edits(file, cases, { 2: { after: "invalid" } })).toEqual([]);
  }
});
it("holds an unlinked row even when the same text is used by related products", () => {
  const file = parse(sample),
    cases = scan(file);
  expect(cases.map((c) => c.row.rowNumber)).toEqual([64, 259, 285]);
  expect(cases[0].others).toEqual([64, 259, 285]);
  expect(cases.map((c) => c.support.length)).toEqual([3, 7, 0]);
  const output = parse(exportFile(file, cases, { 64: { after: cases[0].base }, 285: { after: "invalid" } }));
  expect(output.table[63][5]).toHaveLength(47);
  expect(output.table[284][5]).toHaveLength(194);
});
it("rejects ambiguous or shifted CSV data and neutralizes spreadsheet expressions", () => {
  expect(() => parse(data.replace("brand", "title"))).toThrow();
  expect(() => parse(data + ",extra")).toThrow();
  const file = parse(data);
  expect(exportFile(file, scan(file), { 2: { after: "=1+1" } })).toContain("'=1+1");
});
