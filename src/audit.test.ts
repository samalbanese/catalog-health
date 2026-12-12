import { test, expect } from "vitest";
import { netChanges, baseline, auditHtml } from "./audit";
import { exampleRules, runChecks } from "@samalbanese/catalog-rules";
import type { Change } from "./repairs";
const edit: Change = { row: 2, column: 3, field: "color_name", before: "red", after: "blue", sku: "a" };
test("collapse repeated edits to net changes by physical cell", () => {
  const next = { ...edit, before: "blue", after: "green" };
  expect(netChanges([[edit], [next]])).toEqual([{ ...edit, after: "green" }]);
  expect(netChanges([[edit], [{ ...next, after: "red" }]])).toEqual([]);
});
test("downloaded audit treats filenames, rules and edited values as plain text", () => {
  const report = runChecks([], exampleRules);
  const unsafe = "<script>alert(1)</script>";
  const html = auditHtml({
    report,
    original: baseline(report),
    fileName: unsafe,
    ruleLabel: unsafe,
    edits: [{ ...edit, after: unsafe }],
  });
  expect(html).not.toContain("<script>");
  expect(html.match(/&lt;script&gt;/g)).toHaveLength(3);
});
