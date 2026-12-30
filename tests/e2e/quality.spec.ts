import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
test("client example audit and author section work on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?workspace");
  await page.locator(".serviceLink").click();
  const section = page.locator(".consulting");
  await expect(section.getByRole("link", { name: /About Sam/ })).toHaveAttribute(
    "href",
    "https://samalbanese.com/",
  );
  await expect(section.getByRole("link", { name: /Email Sam/ })).toHaveAttribute(
    "href",
    /^mailto:hello@samalbanese.com/,
  );
  const event = page.waitForEvent("download");
  await page.getByText("Download example audit").click();
  expect(readFileSync(await (await event).path(), "utf8")).toContain("Changes by source row");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(
    (await new AxeBuilder({ page }).include(".consulting").analyze()).violations.map((x) => x.id),
  ).toEqual([]);
});
test("filter, score, preview, approve, undo and export a title", async ({ page }) => {
  await page.goto("/?workspace");
  await page.getByText("Review this jacket").click();
  await expect(page.getByLabel("Find listing")).toHaveValue("WB-1009-CBL-S");
  await page.getByLabel("Find listing").fill("WB-1009-CBL-S");
  await expect(page.locator(".qCard")).toContainText("Supporting rows");
  await page.getByText("Preview suggestion").click();
  await expect(page.locator(".qCard textarea")).toHaveValue(
    "Westbrook & Co. Kestrel Field Jacket, Cobalt, S",
  );
  await expect(page.getByLabel("Scoring profile")).toBeDisabled();
  await expect(page.locator(".notice")).toContainText("0 edits");
  await page.getByText("Approve title").click();
  await expect(page.locator(".notice")).toContainText("1 edit applied");
  await expect(page.locator(".qCard h4")).not.toContainText("Waist Tie");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".qCard h4")).toContainText("Waist Tie");
  await page.getByLabel("Scoring profile").selectOption("Shopify");
  const event = page.waitForEvent("download");
  await page.getByText("Export scores (1)").click();
  expect(readFileSync(await (await event).path(), "utf8")).toContain("WB-1009-CBL-S,Shopify");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect((await new AxeBuilder({ page }).include(".quality").analyze()).violations.map((x) => x.id)).toEqual(
    [],
  );
});
