import { test, expect, vi } from "vitest";
import { FIELDS, type Row } from "@samalbanese/catalog-rules";
import { detectMapping } from "./parse/headers";
import { grade, propose, sellable } from "./quality";
import { rewrite } from "./rewrite";
import { exampleAudit } from "./ui/Consulting";
const { mapping } = detectMapping([...FIELDS]);
function row(i: number, extra: Record<string, string> = {}): Row {
  return {
    rowNumber: i,
    fields: {
      ...Object.fromEntries(FIELDS.map((k) => [k, ""])),
      item_sku: "A" + i,
      parent_sku: "A",
      brand_name: "Atlas",
      item_name: "Atlas Everyday Shirt, Red, " + i,
      size_name: String(i),
      color_name: "Red",
      main_image_url: "https://example.com/image.jpg",
      standard_price: "45",
      ...extra,
    },
  };
}
test("synthetic case study replays real edits and leaves other issues open", () => {
  const a = exampleAudit();
  expect(a.original.total).toBe(66);
  expect(a.edits).toHaveLength(3);
  expect([a.start, a.finish]).toEqual([60, 80]);
  expect(a.edits.map((e) => e.sku)).not.toContain("WB-1041-ROS-XS");
  expect(a.report.issues.length).toBeLessThan(a.original.total);
  expect(a.report.issues.length).toBeGreaterThan(0);
});
test("title checks ignore highlights and point to actual mapped bullet slot", () => {
  const a = row(2, { bullet_point4: "Guaranteed refund $49" });
  const s = grade(a, { ...mapping, bullet_point2: null }, "Amazon");
  expect(s.findings.some((f) => f.label.startsWith("Bullet 4"))).toBe(true);
  expect(s.findings.some((f) => /highlight|five bullet/i.test(f.label))).toBe(false);
  expect(grade(a, mapping, "Amazon", "x".repeat(90)).score).toBeLessThan(grade(a, mapping, "Amazon").score);
});
test("Google matches whole size tokens and Shopify checks product copy", () => {
  const a = row(2, { item_name: "Atlas Shirt, Red", size_name: "S" });
  expect(grade(a, mapping, "Google Shopping").findings.some((x) => x.label.includes("visibility"))).toBe(
    true,
  );
  expect(propose(a, [], "Google Shopping").next).toBe("Atlas Shirt, Red, S");
  expect(grade(a, mapping, "Shopify").findings.some((x) => x.label.includes("copy"))).toBe(true);
  expect(sellable(row(2, { parent_child: "Parent" }))).toBe(false);
});
test("title suggestions require corroboration and never borrow another size", () => {
  const a = row(2, { item_name: "Atlas Everyday Shirt, Red, 2 with many extras" });
  expect(propose(a, [a, row(3), row(4, { parent_sku: "B" })], "Amazon").support).toEqual([]);
  const p = propose(a, [row(3), row(4), a], "Amazon");
  expect(propose(a, [row(3), row(4, { item_sku: "A3" })], "Amazon").support).toEqual([]);
  expect(p.support).toEqual([3, 4]);
  expect(p.next).toBe("Atlas Everyday Shirt, Red, 2");
  expect(propose(a, [row(3), row(4, { brand_name: "Other" })], "Amazon").next).toBe(a.fields.item_name);
});
test("AI drafts release model and reject unsupported terms", async () => {
  const destroy = vi.fn(),
    prompt = vi.fn().mockResolvedValueOnce("Atlas Red Shirt 2").mockResolvedValueOnce("Atlas Wool Shirt 2");
  const engine = { availability: async () => "available", create: async () => ({ prompt, destroy }) };
  await expect(rewrite(row(2), "Amazon", engine)).resolves.toBe("Atlas Red Shirt 2");
  await expect(rewrite(row(2), "Amazon", engine)).rejects.toThrow("withheld");
  expect(destroy).toHaveBeenCalledTimes(2);
  expect(prompt.mock.calls[0][0]).not.toContain("example.com");
});
test("downloadable models are never installed", async () => {
  const create = vi.fn();
  await expect(
    rewrite(row(2), "Amazon", { availability: async () => "downloadable", create }),
  ).rejects.toThrow("No ready");
  expect(create).not.toHaveBeenCalled();
});
