import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
test("review, undo, redo and reopen the exported file", async ({ page }) => {
  await page.goto("/?workspace");
  await page.getByText("Try the sample catalog").click();
  const desk = page.locator(".studio");
  const button = (name: RegExp) => desk.getByRole("button", { name });
  await button(/Suggested fixes/).click();
  const choices = desk.getByRole("checkbox");
  await expect(choices).toHaveCount(6);
  await desk.getByRole("checkbox", { name: /WB-1019-BLK-M/ }).uncheck();
  await button(/Apply 5 selected/).click();
  await expect(desk).toContainText("5 edits applied · 61 open issues");
  await button(/^Undo$/).click();
  await expect(desk).toContainText("0 edits applied · 66 open issues");
  await button(/^Redo$/).click();
  await expect(desk).toContainText("5 edits applied · 61 open issues");
  await button(/History/).click();
  await expect(desk.locator("ins")).toHaveCount(5);
  const download = page.waitForEvent("download");
  await button(/Export reviewed/).click();
  const file = await (await download).path();
  await page.getByText("Check another file").click();
  await page
    .getByTestId("file-input")
    .setInputFiles({ name: "reopened.csv", mimeType: "text/csv", buffer: readFileSync(file) });
  await expect(desk).toContainText("0 edits applied · 61 open issues");
  await desk.getByRole("searchbox").fill("theme mismatch");
  await desk.getByLabel("New value").fill("SizeColor");
  await button(/Apply and recheck/).click();
  await expect(desk).toContainText("1 edit applied · 60 open issues");
});
