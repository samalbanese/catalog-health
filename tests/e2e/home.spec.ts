import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import Papa from "papaparse";

for (const width of [390, 1440]) {
  test("title review is the front door at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("146 extra characters");
    await expect(page.getByRole("button", { name: "Compare titles" })).toBeInViewport({ ratio: 1 });
    expect((await new AxeBuilder({ page }).analyze()).violations.map((x) => x.id)).toEqual([]);
    await page.getByRole("link", { name: "Full workspace" }).click();
    await expect(page.getByRole("button", { name: "Try the sample catalog" })).toBeVisible();
    await page.getByRole("link", { name: "Title review", exact: true }).click();
    await expect(page.getByRole("button", { name: "Watch demo" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
test("the guided tour never changes the review or discloses a private title", async ({ page }) => {
  await page.goto("/?utm_source=test");
  await page.getByRole("button", { name: "Open CSV" }).click();
  await page.locator("#fileIn").setInputFiles({
    name: "myprivate.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      'sku,title,brand,parent,color,size\na,"Private jacket, Blue, S with enough extra words to cause review",Shop,f,Blue,S\nb,"Private jacket, Blue, M",Shop,f,Blue,M\nc,"Private jacket, Blue, L",Shop,f,Blue,L',
    ),
  });
  await page.getByText("Preview edit").click();
  await page.getByText("Edit title manually").click();
  await page.getByLabel("Edit proposed title").fill("Secret test value");
  await page.getByRole("button", { name: "Watch demo" }).click();
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator("body")).not.toContainText("Private jacket");
  await expect(page.locator("body")).not.toContainText("myprivate.csv");
  await page.getByRole("button", { name: "Exit" }).click();
  await expect(page.getByLabel("Edit proposed title")).toHaveValue("Secret test value");
});
test("approval carries a separate copy into the workspace and keeps undo in review", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Compare titles").click();
  await expect(page.locator(".peers>div")).toHaveCount(3);
  await page.getByText("Preview edit").click();
  await page.getByRole("button", { name: "Side Pockets" }).click();
  await page.getByText("Approve locally").click();
  await page.getByText("Review remaining titles").click();
  await page.getByRole("button", { name: /Alder Camp Shirt/ }).click();
  await expect(page.getByText("Preview edit")).toHaveCount(0);
  await page.getByText("Hold for review").click();
  await page.getByText("Confirm hold").click();
  await page.getByRole("button", { name: "Changes (2)" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Reviewed CSV" }).click();
  const table = Papa.parse<string[]>(readFileSync(await (await download).path(), "utf8")).data;
  expect(table[63][5]).toBe("Westbrook & Co. Kestrel Field Jacket, Cobalt, S with Side Pockets");
  expect(table[284][5]).toHaveLength(194);
  await page.getByText("Open reviewed copy in full workspace").click();
  await expect(page.getByText("title-review-copy.csv", { exact: true }).first()).toBeVisible();
  await expect(page.locator("#summary-title")).toContainText("65 problems");
  await page.getByText("Back to title review").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1 approved. 1 on hold.");
  await page.getByRole("button", { name: /Kestrel Field Jacket/ }).click();
  await page.getByText("Undo").click();
  await expect(page.locator(".titleBox mark")).toContainText("Adjustable Waist Tie");
});
