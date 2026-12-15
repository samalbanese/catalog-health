import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
test("inspect a family, stage selected values, audit and undo", async ({ page }) => {
  await page.goto("/?workspace");
  await page.getByText("Try the sample catalog").click();
  const desk = page.locator(".studio");
  const click = (name: RegExp) => desk.getByRole("button", { name }).click();
  await click(/Family map/);
  await page.getByLabel("Find a family").fill("WB-1019");
  await expect(page.locator(".rootNode")).toContainText("WB-1019");
  await desk.getByRole("button", { name: /WB-1019-BLK-M/ }).click();
  await expect(page.locator(".detail")).toContainText("WB-1019-BLK-M");
  await click(/Edit group/);
  await page.getByLabel("Editable column").selectOption("material_type");
  const boxes = desk.getByRole("checkbox", { name: /Select row/ });
  await boxes.nth(1).check();
  await boxes.nth(2).check();
  await page.getByLabel("Shared value").fill("Demo cotton");
  await click(/Fill 2 selected/);
  await desk.locator("textarea").nth(2).fill("Demo wool");
  await click(/Review 2 changes/);
  await expect(desk.locator("ins")).toHaveText(["Demo cotton", "Demo wool"]);
  await click(/Apply batch/);
  await expect(desk).toContainText("2 edits applied");
  await click(/Audit/);
  await expect(page.locator(".compare article").last()).toContainText("Demo cotton");
  const download = page.waitForEvent("download");
  await click(/Download audit/);
  const file = await (await download).path();
  const text = readFileSync(file, "utf8");
  expect(text).toContain("Demo wool");
  expect(text).toContain("2 cells changed");
  await click(/^Undo$/);
  await expect(desk.locator(".compare")).toHaveCount(0);
  await click(/^Redo$/);
  await expect(desk.locator(".compare")).toHaveCount(1);
});
test("mobile map, sheet and audit fit and expose accessible controls", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?workspace");
  await page.getByText("Try the sample catalog").click();
  for (const name of [/Family map/, /^Sheet/, /Images/, /Audit/]) {
    await page.locator(".studio").getByRole("button", { name }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const issues = (await new AxeBuilder({ page }).include(".studio").analyze()).violations;
    expect(issues.map((i) => [i.id, i.nodes[0]?.target])).toEqual([]);
  }
});
test("local image matching and adjustable dimensions", async ({ page }) => {
  await page.goto("/?workspace");
  await page.getByText("Try the sample catalog").click();
  const desk = page.locator(".studio");
  await desk.getByRole("button", { name: /Images/ }).click();
  await page.getByLabel("Visual checks").uncheck();
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 120, height: 100 } });
  await page.getByLabel("Product photos").setInputFiles(
    ["WB-1001-NVY-XS.MAIN.png", "unknown.png"].map((name) => ({
      name,
      mimeType: "image/png",
      buffer: png,
    })),
  );
  await expect(desk).toContainText("2 files · 2 flagged");
  await page.getByLabel("Minimum short edge").fill("100");
  await expect(desk).toContainText("2 files · 1 flagged");
  await expect(page.locator(".gallery article").first()).toContainText("Row 3");
  await page.getByLabel("Require square").check();
  await expect(desk).toContainText("2 files · 2 flagged");
  const exported = page.waitForEvent("download");
  await page.getByText("Export image checks").click();
  expect(readFileSync(await (await exported).path(), "utf8")).toContain("No SKU match");
});
test("sample image checks survive export and can be disabled", async ({ page }) => {
  await page.goto("/?workspace");
  await page.getByText("Try the sample catalog").click();
  await page
    .locator(".studio")
    .getByRole("button", { name: /Images/ })
    .click();
  await page.getByText("Try sample images").click();
  await expect(page.locator(".gallery article")).toHaveCount(6, { timeout: 15000 });
  for (const finding of [
    "Excess whitespace",
    "Exact duplicate",
    "Non-white background",
    "Similar appearance",
  ])
    await expect(page.locator(".gallery")).toContainText(finding);
  const event = page.waitForEvent("download");
  await page.getByText("Export image checks").click();
  const content = readFileSync(await (await event).path(), "utf8");
  expect(content).toContain("Inconsistent framing");
  expect(content).toContain("subject_span_pct");
  await page.getByLabel("Visual checks").uncheck();
  await expect(page.locator(".photos")).toContainText("6 passed");
});
