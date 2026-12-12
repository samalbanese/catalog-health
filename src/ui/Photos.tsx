import { inspectPixels, photoFindings, type Scan } from "../photo-analysis";
import { demoPhotos } from "../demo-photos";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "@samalbanese/catalog-rules";
import { catalogCsv } from "../repairs";
import { downloadText } from "../sample";
interface Photo {
  scan?: Scan;
  name: string;
  width: number;
  height: number;
  thumb: string;
}
async function measure(file: File): Promise<Photo> {
  const empty = { name: file.name, width: 0, height: 0, thumb: "" };
  try {
    if (!/\.(png|jpe?g|webp)$/i.test(file.name)) return empty;
    const image = await createImageBitmap(file);
    try {
      const { width, height } = image;
      const scale = Math.min(1, 192 / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
      const bytes = globalThis.crypto?.subtle
        ? await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
        : null;
      const hash = bytes
        ? Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("")
        : "";
      const scan = inspectPixels(
        canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height),
        hash,
      );
      return { name: file.name, width, height, scan, thumb: canvas.toDataURL("image/webp", 0.7) };
    } finally {
      image.close();
    }
  } catch {
    return empty;
  }
}
function review(
  photos: Photo[],
  rows: Row[],
  minimum: number,
  square: boolean,
  visual: boolean,
  fill: number,
) {
  const bySku = new Map<string, number[]>();
  for (const r of rows) {
    const sku = r.fields.item_sku;
    if (!sku) continue;
    const matches = bySku.get(sku) ?? [];
    matches.push(r.rowNumber);
    bySku.set(sku, matches);
  }
  const signals = visual ? photoFindings(photos, fill) : [];
  return photos.map((photo, i) => {
    const { name, width, height } = photo;
    const stem = name.replace(/\.[^.]+$/, "");
    const sku = bySku.has(stem) ? stem : stem.replace(/\.MAIN$/i, "");
    const numbers = bySku.get(sku) ?? [];
    const flags: string[] = [...(signals[i] ?? [])];
    if (!numbers.length) flags.push("No SKU match");
    else if (numbers.length > 1) flags.push("Duplicate catalog SKU");
    if (!width) flags.push("Unreadable or unsupported file");
    else {
      if (Math.min(width, height) < minimum) flags.push("Short edge below " + minimum + " px");
      if (square && width !== height) flags.push("Not square");
    }
    return { photo, sku, numbers, flags };
  });
}

export function Photos({ rows }: { rows: Row[] }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [progress, setProgress] = useState("");
  const [min, setMin] = useState("1000");
  const [square, setSquare] = useState(false);
  const [visual, inspect] = useState(true),
    [fill, setFill] = useState(70);
  const [only, setOnly] = useState(false);
  const [limit, setLimit] = useState(24);
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );
  async function load(files: File[]) {
    if (!files.length) return;
    const id = ++run.current;
    setPhotos([]);
    setLimit(24);
    setOnly(false);
    const next: Photo[] = [];
    for (const file of files) {
      setProgress("Reading " + (next.length + 1) + " of " + files.length);
      next.push(await measure(file));
      if (id !== run.current) return;
    }
    setPhotos(next);
    setProgress("");
  }
  const valid = Number.isSafeInteger(Number(min)) && Number(min) > 0;
  const results = useMemo(
    () => review(photos, rows, valid ? Number(min) : 0, square, visual, fill),
    [photos, rows, min, square, valid, visual, fill],
  );
  const flagged = results.filter((r) => r.flags.length);
  const list = only ? flagged : results;
  function download() {
    const table = [
      [
        "filename",
        "sku_candidate",
        "matching_rows",
        "width",
        "height",
        "min_short_edge",
        "square_required",
        "visual_checks",
        "min_fill_pct",
        "border",
        "subject_span_pct",
        "center_offset_pct",
        "findings",
      ],
      ...results.map(({ photo, sku, numbers, flags }) => [
        photo.name,
        sku,
        numbers.join(" "),
        String(photo.width),
        String(photo.height),
        min,
        String(square),
        String(visual),
        String(fill),
        photo.scan?.background ?? "",
        String(photo.scan?.coverage ?? ""),
        String(photo.scan?.offset ?? ""),
        flags.join(" / ") || "Pass",
      ]),
    ];
    downloadText("image-review.csv", catalogCsv(table), "text/csv");
  }
  return (
    <div className="photos">
      <div className="branchTop">
        <h3>Image inspection</h3>
        <button
          className="btn"
          disabled={!!progress}
          onClick={async () => {
            inspect(true);
            const request = ++run.current;
            setProgress("Preparing sample images…");
            const files = await demoPhotos();
            if (request === run.current) {
              setProgress("");
              await load(files);
            }
          }}
        >
          Try sample images
        </button>
        <button className="btn" disabled={!photos.length || !valid} onClick={download}>
          Export image checks
        </button>
      </div>
      <p>
        Choose local JPEG, PNG or WebP files named SKU.jpg or SKU.MAIN.jpg. Matching is case-sensitive.
        Catalog URLs stay unopened.
      </p>
      <div className="editTools">
        <label>
          Product photos
          <input
            type="file"
            multiple
            accept=".jpg,.jpeg,.webp,.png"
            onChange={(e) => {
              void load(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </label>
        <label>
          Minimum short edge (px)
          <input type="number" min="1" value={min} onChange={(e) => setMin(e.target.value)} />
        </label>
        <label>
          <input type="checkbox" checked={square} onChange={(e) => setSquare(e.target.checked)} /> Require
          square
        </label>
      </div>
      <div className="visionBar">
        <label>
          <input type="checkbox" checked={visual} onChange={(e) => inspect(e.target.checked)} /> Visual checks
        </label>
        {visual && (
          <label>
            Minimum fill · {fill}%{" "}
            <input type="range" min="40" max="95" value={fill} onChange={(e) => setFill(+e.target.value)} />
          </label>
        )}
        <details>
          <summary>How to read the results</summary>
          <p>
            Fill estimates the longest subject span against the border. Complex scenes, pale objects and
            shadows can mislead it. Framing compares at least four clear subjects. Similarity uses coarse
            color blocks, so check matches visually. Exact matches use SHA-256 where available. Checks do not
            affect the catalog score. The sample uses illustrations.
          </p>
        </details>
      </div>
      {progress && (
        <button
          className="link"
          onClick={() => {
            run.current++;
            setProgress("");
          }}
        >
          Cancel inspection
        </button>
      )}
      <div role="status">
        {!valid
          ? "Enter a positive whole number of pixels."
          : progress ||
            (photos.length
              ? photos.length +
                " files · " +
                flagged.length +
                " flagged · " +
                (photos.length - flagged.length) +
                " passed"
              : "")}
      </div>
      {!!photos.length && valid && (
        <>
          <div className="branchTop">
            <label>
              <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Flagged
              only
            </label>
            <button className="link" onClick={() => setPhotos([])}>
              Clear photos
            </button>
          </div>
          <div className="gallery">
            {list.slice(0, limit).map(({ photo, numbers, flags }, i) => (
              <article key={i}>
                {photo.thumb && <img alt="" src={photo.thumb} />}
                <div>
                  <strong>{photo.name}</strong>
                  <p className="mono">
                    {photo.width ? photo.width + " × " + photo.height : "Unknown size"}
                    {numbers.length ? " · Row " + numbers.join(", ") : ""}
                  </p>
                  {visual && photo.scan && (
                    <div className="scanData">
                      <small>{photo.scan.background} border</small>
                      <small>
                        {photo.scan.plain
                          ? photo.scan.coverage + "% fill · " + photo.scan.offset + "% offset"
                          : "Fill uncertain"}
                      </small>
                      <meter
                        min="0"
                        max="100"
                        value={photo.scan.coverage}
                        aria-label="Estimated subject fill"
                      />
                    </div>
                  )}
                  <p data-flag={!!flags.length}>{flags.join(" · ") || "Pass"}</p>
                </div>
              </article>
            ))}
          </div>
          {list.length > limit && (
            <button className="btn" onClick={() => setLimit(limit + 24)}>
              Show more photos
            </button>
          )}
        </>
      )}
    </div>
  );
}
