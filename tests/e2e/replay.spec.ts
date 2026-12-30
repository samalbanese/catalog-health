import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
test("public replay follows the selected SKU across both feed cycles", async ({ page }) => {
  await page.goto("/?replay");
  const finding = page.locator(".finding");
  await expect(finding).toContainText("Reopened");
  await expect(finding).toContainText("Mapping owner");
  await expect(page.locator(".delta")).toContainText("Midnight");
  await page.getByText("First export", { exact: true }).click();
  await expect(finding).toContainText("Matched");
  await expect(page.locator(".delta")).toHaveCount(0);
  await page.getByText("Next export", { exact: true }).click();
  for (const [size, outcome] of [
    ["M", "Matched"],
    ["L", "Unverified"],
    ["XS", "Original"],
    ["S", "Conflict"],
  ]) {
    await page.getByRole("button", { name: size, exact: true }).click();
    await expect(finding).toContainText(outcome);
  }
  const download = page.waitForEvent("download");
  await page.getByText("Download counts").click();
  const summary = readFileSync(await (await download).path(), "utf8");
  expect(summary).toContain("Conflict: 1");
  expect(summary).not.toMatch(/WB-|Navy|Midnight/);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 390 || width === 1440) {
      expect((await new AxeBuilder({ page }).analyze()).violations.map((x) => x.id)).toEqual([]);
    }
  }
  await expect(page.getByRole("link", { name: /Email Sam/ })).toHaveAttribute(
    "href",
    /^mailto:hello@samalbanese.com/,
  );
  await page.getByText(/Explore the sample audit/).click();
  await expect(page.getByText("Review this jacket")).toBeVisible();
});
