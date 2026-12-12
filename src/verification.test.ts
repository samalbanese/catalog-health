import { describe, it, expect } from "vitest";
import { start, record, parseLedger, observe, review, summary, type Run } from "./verification";
import { detectMapping } from "./parse/headers";
import { change } from "./repairs";

const row = { rowNumber: 2, fields: { item_sku: "WB-1", color_name: "Blue", external_product_id: "002" } };
const book = start("Private label", [change(row, "color_name", 1, "Navy")], [row]);
book.created -= 10000;
const mapping = detectMapping(Object.keys(row.fields)).mapping;
const check = (feeds: Run["feeds"]) => review(record(book, { at: book.created + 100, feeds }))[0];
describe("field verification", () => {
  it("matches reordered rows and distinguishes blank, absent and ambiguous evidence", () => {
    const read = (value: string) =>
      observe(
        book,
        [
          { ...row, fields: { ...row.fields, item_sku: "Other" } },
          { rowNumber: 9, fields: { ...row.fields, color_name: value } },
        ],
        mapping,
      );
    expect(check({ Channel: read("Navy") }).status).toBe("Matched");
    expect(check({ Channel: read("") }).status).toBe("Conflict");
    expect(check({ Channel: read("Blue") }).status).toBe("Original");
    for (const Channel of [
      observe(book, [], mapping),
      observe(book, [row, row], mapping),
      observe(book, [row], { ...mapping, color_name: null }),
      ...["", "02"].map((id) =>
        observe(book, [{ ...row, fields: { ...row.fields, external_product_id: id } }], mapping),
      ),
    ])
      expect(check({ Channel }).status).toBe("Unverified");
  });
  it("routes only with contiguous evidence", () => {
    expect(check({ Supplier: ["Navy"], Transformation: ["Black"], Channel: ["Black"] })).toMatchObject({
      first: "Transformation",
      owner: "Mapping owner",
    });
    expect(check({ Supplier: ["Navy"], Channel: ["Black"] })).toMatchObject({
      gap: true,
      owner: "Catalog operator",
    });
  });
  it("reopens after a match without double counting a replay", () => {
    const first = record(book, { at: book.created + 1, feeds: { Channel: ["Navy"] } });
    const run = { at: book.created + 2, feeds: { Channel: ["Blue"] } };
    const next = record(parseLedger(JSON.stringify(first)), run);
    expect(record(next, run)).toBe(next);
    expect(review(next)[0].reopened).toBe(true);
    expect(review(next, 0)[0].status).toBe("Matched");
    expect(summary(review(next))).not.toMatch(/Private|Navy|Blue|WB-1/);
    expect(() => record(next, { ...run, at: book.created })).toThrow(/Stale/);
    expect(() => record(next, { ...run, feeds: { Channel: ["Other"] } })).toThrow(/different/);
  });
  it("rejects malformed histories and unsafe identities", () => {
    for (const b of [
      { ...book, version: 2 },
      { ...book, repairs: [...book.repairs, ...book.repairs] },
      { ...book, runs: [{ at: book.created, feeds: { Channel: [] } }] },
    ])
      expect(() => parseLedger(JSON.stringify(b))).toThrow();
    expect(() => start("Scope", [change(row, "color_name", 1, "Navy")], [row, row])).toThrow();
    expect(() => start("Scope", [change(row, "item_sku", 0, "New")], [row])).toThrow();
  });
});
