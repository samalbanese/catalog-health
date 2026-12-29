import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import Papa from "papaparse";

for (const width of [320, 390, 820, 1440]) {
  test("title review is the front door at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width <= 390 ? 844 : 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("146 extra characters");
    await expect(page.getByRole("button", { name: "Compare titles" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("link", { name: "Source on GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/samalbanese/catalog-health",
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    for (const link of await page.locator("header nav > *").all()) {
      expect((await link.boundingBox())!.height).toBeLessThanOrEqual(48);
    }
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
test("the shared link has a real preview image and readable metadata without JavaScript", async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  try {
    await page.goto("/?utm_source=linkedin");
    const canonical = "https://catalog.samalbanese.com/";
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", canonical);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /jacket|catalog/i);
    const url = new URL((await page.locator('meta[property="og:image"]').getAttribute("content"))!);
    expect(url.origin + "/").toBe(canonical);
    const image = await page.request.get(url.pathname);
    expect(image.headers()["content-type"]).toContain("image/png");
    const bytes = await image.body();
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
  } finally {
    await page.close();
  }
});

test("the sample traces a returning title and distinguishes missing evidence from a clean run", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?utm_source=linkedin");
  await page.getByText("Compare titles").click();
  await page.getByText("Preview edit").click();
  await page.getByText("Approve locally").click();
  await page.getByRole("button", { name: /next sample export/ }).click();
  await expect(page.getByText(/Simulated follow-up/)).toBeVisible();
  await expect(page.getByText("Reopened")).toBeVisible();
  await expect(page.locator(".flow b")).toHaveText(["47 characters", "193 characters", "193 characters"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByText("Channel only").click();
  await expect(page.getByText("No file")).toHaveCount(2);
  await expect(page.getByText(/cannot tell where/)).toBeVisible();
  await page.getByText("Clean run").click();
  await expect(page.locator(".flow b")).toHaveText(Array(3).fill("47 characters"));
  await page.getByRole("button", { name: "Changes", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1 approved.");
});

test("follow-up tracks the selected approval and fits a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.getByText("Preview edit").click();
  await page.getByText("Approve locally").click();
  await page.getByText("Review remaining titles").click();
  await page.getByRole("button", { name: /Maple Sundress/ }).click();
  await page.getByText("Preview edit").click();
  await page.getByText("Approve locally").click();
  await page.getByRole("button", { name: /next sample export/ }).click();
  const reopened = page.locator(".observation").filter({ hasText: "Reopened" });
  await expect(reopened).toContainText("WB-1036-NVY-L");
  await expect(page.locator(".observation").filter({ hasText: "Matched" })).toContainText("WB-1009-CBL-S");
  expect(
    await page
      .locator(".flow b")
      .evaluateAll((counts) => counts.every((el) => el.scrollWidth <= el.clientWidth)),
  ).toBe(true);
});

test("a real catalog only offers file comparison, even when the evidence is in other colors", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText("Open CSV").click();
  await page.locator("#fileIn").setInputFiles({
    name: "different-colors.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      'sku,title,brand,parent,color,size\na,"Jacket, Blue, S with an unusually long description",Shop,f,Blue,S\nb,"Jacket, Red, M",Shop,f,Red,M\nc,"Jacket, Green, L",Shop,f,Green,L',
    ),
  });
  await expect(page.getByText(/2 other titles in this family/)).toBeVisible();
  await page.getByText("Preview edit").click();
  await page.getByText("Approve locally").click();
  await expect(page.getByText(/next sample export/)).toHaveCount(0);
  await page.getByText("Compare with another export").click();
  await page.locator("#fileIn").setInputFiles({
    name: "new.csv",
    mimeType: "text/csv",
    buffer: Buffer.from('sku,title\na,"Jacket, Blue, S"'),
  });
  await expect(page.locator(".observation .pill")).toHaveText("Matched");
  await expect(page.locator(".flow")).toHaveCount(0);
  await expect(page.getByText(/Simulated follow-up/)).toHaveCount(0);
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
