import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

test("freeze a real jacket repair, reopen without the source, trace a regression and redact it", async ({
  page,
  context,
}) => {
  await page.goto("/?audit");
  await page.getByText("Review this jacket").click();
  await page.getByText("Preview suggestion").click();
  await page.getByText("Approve title").click();
  await expect(page.locator(".notice")).toContainText("1 edit applied");
  await page.getByRole("button", { name: "Verify repairs" }).click();
  await page.getByLabel("Client, channel and locale").fill("Private client US");
  const saved = page.waitForEvent("download");
  await page.getByText("Save repair file").click();
  const data = readFileSync(await (await saved).path());
  const {
    repairs: [r],
  } = JSON.parse(data.toString());
  const next = await context.newPage();
  await next.setViewportSize({ width: 390, height: 844 });
  await next.clock.setFixedTime(new Date("2035-04-03T00:00:00Z"));
  await next.goto("/");
  await next.getByText("Resume a saved repair check").click();
  await expect(next.getByRole("banner")).toBeVisible();
  expect((await new AxeBuilder({ page: next }).analyze()).violations.map((x) => x.id)).toEqual([]);
  await next
    .getByLabel("Repair file", { exact: true })
    .setInputFiles({ name: "record.json", mimeType: "application/json", buffer: data });
  const feed = (value: string) => ({
    name: "private.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "item_sku,external_product_id,item_name\n" + r.sku + "," + r.id + "," + JSON.stringify(value),
    ),
  });
  await next.getByLabel("Channel export (required)").setInputFiles(feed(r.after));
  await next.getByLabel("Channel capture time").fill("2035-04-01T12:00");
  await next.getByText("Check export", { exact: true }).click();
  await expect(next.locator(".verdict")).toHaveText("Matched");
  await next.getByLabel("Supplier (optional)").setInputFiles(feed(r.after));
  await next.getByLabel("Transformation (optional)").setInputFiles(feed("Overwritten"));
  await next.getByLabel("Channel export (required)").setInputFiles(feed("Overwritten"));
  await next.getByLabel("Channel capture time").fill("2035-04-02T12:00");
  await next.getByText("Check export", { exact: true }).click();
  await expect(next.locator(".verifyQueue summary")).toContainText("Reopened");
  await next.locator(".verifyQueue summary").click();
  await expect(next.locator(".verifyQueue details")).toContainText("Mapping owner");
  expect(await next.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const summary = next.waitForEvent("download");
  await next.getByText("Download counts only").click();
  const text = readFileSync(await (await summary).path(), "utf8");
  expect(text).toContain("Conflict: 1");
  expect(text).not.toMatch(/private|WB-|Overwritten|Jacket/i);
  const history = next.waitForEvent("download");
  await next.getByText("Save updated history").click();
  expect(JSON.parse(readFileSync(await (await history).path(), "utf8")).runs).toHaveLength(2);
});
