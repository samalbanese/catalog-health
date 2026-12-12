// Five disjoint folds of known cells from the invented sample, keeping the rest of each listing intact.
import { readFileSync } from "node:fs";
import Papa from "papaparse";
import { parentage } from "@samalbanese/catalog-rules";
import { toRows } from "../src/parse/rows.ts";
import { detectMapping } from "../src/parse/headers.ts";
import { predict, targets } from "../src/intelligence.ts";
const table = Papa.parse<string[]>(
  readFileSync(new URL("../samples/westbrook-catalog.csv", import.meta.url), "utf8"),
).data;
const { mapping } = detectMapping(table[0]);
const rows = toRows(table, 0, mapping);
const counts = new Map<string, number>();
for (const r of rows) counts.set(r.fields.item_sku, (counts.get(r.fields.item_sku) ?? 0) + 1);
for (const field of targets) {
  let known = 0,
    correct = 0,
    wrong = 0;
  for (let fold = 0; fold < 5; fold++) {
    const answers = new Map<number, string>();
    const masked = rows.map((r) => {
      const sku = r.fields.item_sku;
      if (
        r.rowNumber % 5 !== fold ||
        !sku ||
        counts.get(sku) !== 1 ||
        parentage(r) === "parent" ||
        !r.fields[field]
      )
        return r;
      answers.set(r.rowNumber, r.fields[field]);
      return { ...r, fields: { ...r.fields, [field]: "" } };
    });
    known += answers.size;
    for (const { edit } of predict(masked, mapping).predictions) {
      if (edit.field !== field || !answers.has(edit.row)) continue;
      if (answers.get(edit.row) === edit.after) correct++;
      else wrong++;
    }
  }
  console.log({ field, known, correct, wrong, abstained: known - correct - wrong });
}
