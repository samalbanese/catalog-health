import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
async function load(page: Page) {
  await page.goto("/?workspace");
  await page.getByText("Try the sample catalog").click();
  return (name: RegExp) => page.locator(".studio").getByRole("button", { name }).click();
}
async function file(page: Page, click: () => Promise<void>) {
  const event = page.waitForEvent("download");
  await click();
  return readFileSync(await (await event).path(), "utf8");
}
test("approval is opt-in, editable and reversible across comparison and export", async ({ page }) => {
  const click = await load(page);
  await click(/^Compare/);
  await click(/Use original sample/);
  await expect(page.locator(".stats button").first()).toContainText("0Changed");
  await click(/^Enrich/);
  const checks = page.locator(".deskPanel:visible input[type=checkbox]");
  expect(await checks.count()).toBeGreaterThan(0);
  await expect(page.getByText("Review 0 selected values")).toBeDisabled();
  await checks.first().check();
  await page.getByLabel(/Approved .* row/).fill("Verified fabric");
  await click(/Review 1 selected/);
  await expect(page.locator(".notice")).toContainText("0 edits");
  await click(/Apply approved/);
  await expect(page.locator(".notice")).toContainText("1 edit applied");
  await click(/^Compare/);
  await expect(page.locator(".stats button").first()).toContainText("1Changed");
  expect(await file(page, () => click(/Export comparison CSV/))).toContain("Verified fabric");
  expect(await file(page, () => click(/Export reviewed/))).toContain("Verified fabric");
  await click(/^Undo$/);
  await expect(page.locator(".stats button").first()).toContainText("0Changed");
});
test("second upload with missing columns cannot replace the active worker", async ({ page }) => {
  const click = await load(page);
  await click(/^Compare/);
  await page.getByLabel("Previous catalog").setInputFiles({
    name: "older.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("sku,title,parent_sku\nold,Old shirt,\nWB-1001,Earlier,\n"),
  });
  await expect(page.locator(".stats")).toContainText("1Removed");
  await expect(page.locator(".changeLine").filter({ hasText: "Earlier" })).toHaveCount(1);
  await click(/^Suggested fixes/);
  await click(/Apply 6 selected/);
  await expect(page.locator(".notice")).toContainText("60 open issues");
  const csv = await file(page, () => click(/Export reviewed/));
  expect(csv).toContain("WB-1001-NVY-XS");
  expect(csv).not.toContain("Earlier");
});
test("download three destination formats including a header-only Amazon template", async ({ page }) => {
  const click = await load(page);
  await click(/^Channels/);
  const select = page.getByLabel("Destination");
  const shop = await file(page, () => click(/Download Shopify/));
  expect(shop).toContain("false,draft,");
  await select.selectOption({ label: "Google Merchant Center" });
  await expect(page.getByRole("button", { name: /Download Google/ })).toBeDisabled();
  await page.getByLabel(/Include flagged/).check();
  expect(await file(page, () => click(/Download Google/))).toContain("id\ttitle\tdescription");
  await select.selectOption({ label: "Amazon" });
  await page.getByLabel("Category template").setInputFiles({
    name: "category.tsv",
    mimeType: "text/tab-separated-values",
    buffer: Buffer.from("item_sku\titem_name\tcustom\n"),
  });
  await page.getByLabel(/Include flagged/).check();
  const amazon = await file(page, () => click(/Download Amazon/));
  expect(amazon).toContain("item_sku\titem_name\tcustom\r\nWB-1001\t");
});
test("new operations fit mobile width and pass accessibility checks", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  const click = await load(page);
  for (const name of [/^Compare/, /^Enrich/, /^Channels/]) {
    await click(name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const issues = (await new AxeBuilder({ page }).include(".studio").analyze()).violations;
    expect(issues.map((i) => [i.id, i.nodes[0]?.target])).toEqual([]);
  }
});
