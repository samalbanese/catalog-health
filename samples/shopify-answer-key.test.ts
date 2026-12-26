import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import Papa from "papaparse";
import { examine } from "../packages/shopify/src/index.ts";
import { SHOP_OPTIONS, generateShop, shopCsv, type ShopAnswer } from "./shopify-generate.ts";

const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
const key = (a: ShopAnswer) => [a.code, a.handle, a.variant, a.field, JSON.stringify(a.value)].join(" | ");

/** Every cell the checker reports for a CSV, in the answer key's own terms. */
function found(csv: string): string[] {
  const report = examine([{ name: "export.csv", table: Papa.parse<string[]>(csv).data }]);
  return report.findings
    .flatMap((f) =>
      f.cells.map(({ variant, field, value }) =>
        key({ code: f.code, handle: report.products[f.product].handle, variant, field, value }),
      ),
    )
    .sort();
}

it("finds exactly the problems planted in the sample shop, under both sets of column names", () => {
  const answers = (JSON.parse(read("./shopify-answer-key.json")) as ShopAnswer[]).map(key).sort();
  const sample = read("./shopify-export.csv");
  const made = generateShop(SHOP_OPTIONS);

  expect(shopCsv(made.products, "current")).toBe(sample);
  expect(new Set(answers.map((a) => a.split(" | ")[0])).size).toBe(17);
  expect(found(sample)).toEqual(answers);
  expect(found(shopCsv(made.products, "classic"))).toEqual(answers);
});
