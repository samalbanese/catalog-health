import { expect, test } from "vitest";
import { inspectPixels, photoFindings } from "./photo-analysis";
function scan(left = 10, right = 90, background = 255, hash = "first") {
  const data = new Uint8ClampedArray(40000);
  for (let i = 0; i < 10000; i++) {
    const subject = i % 100 >= left && i % 100 < right && i >= 2000 && i < 8000;
    data.set(subject ? [20, 45, 70, 255] : [background, background, background, 255], 4 * i);
  }
  return inspectPixels({ width: 100, height: 100, data }, hash);
}
test("projection estimates and uncertain backgrounds", () => {
  expect(scan()).toMatchObject({ coverage: 80, offset: 0, background: "White" });
  expect(scan(38, 98, 180)).toMatchObject({ coverage: 60, offset: 18, background: "Tinted" });
  expect(scan(0, 100).plain).toBe(false);
  expect(inspectPixels({ width: 2, height: 2, data: new Uint8ClampedArray(16) })).toMatchObject({
    coverage: 0,
    background: "Transparent",
  });
});
test("separates byte identity from visual similarity and flags unusual framing", () => {
  const results = photoFindings(
    [scan(), scan(), scan(10, 90, 255, "different"), scan(38, 98, 180, "other")].map((scan, i) => ({
      name: String(i),
      scan,
    })),
    70,
  );
  expect(results[0]).toEqual([]);
  expect(results[1]).toEqual(["Exact duplicate of 0"]);
  expect(results[2]).toEqual(["Similar appearance to 0"]);
  expect(results[3]).toEqual(
    expect.arrayContaining([
      "Excess whitespace",
      "Off center",
      "Inconsistent framing",
      "Non-white background",
    ]),
  );
});
