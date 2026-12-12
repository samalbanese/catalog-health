// Build a self-contained client walkthrough from the offline build and a supplied MP4.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const film = process.argv[2];
if (!film) throw Error("Pass the path to the Studio film.");
const html = readFileSync("artifacts/Marketplace-Operations-Studio.html", "utf8");
const target = "artifacts/Catalog-Audit-Demo.html";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 960 } });
  page.setDefaultTimeout(12000);
  await page.context().setOffline(true);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(pathToFileURL("artifacts/Marketplace-Operations-Studio.html").href);
  const event = page.waitForEvent("download");
  await page.getByText("Download example audit").click();
  await (await event).saveAs("artifacts/Westbrook-example-audit.html");
  const video = readFileSync(film).toString("base64");
  writeFileSync(
    target,
    html.replace(
      "<head>",
      () => '<head><meta name="studio-film" content="data:video/mp4;base64,' + video + '">',
    ),
  );
  await page.goto(pathToFileURL(target).href);
  await page.evaluate(() => document.fonts.ready);
  const player = page.locator("video");
  await player.evaluate(async (v) => {
    v.muted = true;
    await v.play();
    v.pause();
    v.currentTime = 2;
  });
  assert.equal(await player.evaluate((v) => Math.round(v.duration)), 44);
  await player.evaluate((v) =>
    v.seeking ? new Promise((resolve) => v.addEventListener("seeked", resolve, { once: true })) : undefined,
  );
  const poster = await player.evaluate((v) => {
    const c = document.createElement("canvas");
    c.width = 1280;
    c.height = 720;
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.91);
  });
  writeFileSync(
    target,
    readFileSync(target, "utf8").replace(
      "<head>",
      () => '<head><meta name="studio-poster" content="' + poster + '">',
    ),
  );
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  console.log(
    "On-device AI:",
    await page.evaluate(async () =>
      globalThis.LanguageModel ? await LanguageModel.availability() : "unsupported",
    ),
  );
  await page.screenshot({ path: "artifacts/Showcase.png" });
  await page.getByText("Review this jacket").click();
  await page.getByText("Preview suggestion").click();
  assert.match(await page.locator(".qCard").innerText(), /60.*80/);
  await page.locator(".quality").screenshot({ path: "artifacts/Scores.png" });
  await page.getByText("Approve title").click();
  await page.getByText(/1 edit applied/).waitFor();
  assert.deepEqual(errors, []);
  console.log("Verified film, example audit, preview and approval offline.");
} finally {
  await browser.close();
}
