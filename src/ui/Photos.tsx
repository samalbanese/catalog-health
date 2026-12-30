import { useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "@samalbanese/catalog-rules";
import { demoPhotos } from "../demo-photos";
import { inspectPixels, photoFindings, type Scan } from "../photo-analysis";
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

function reviewPhotos(
  photos: Photo[],
  rows: Row[],
  minimum: number,
  square: boolean,
  visual: boolean,
  fill: number,
) {
  const bySku = new Map<string, number[]>();
  for (const row of rows) {
    const sku = row.fields.item_sku;
    if (!sku) continue;
    const matches = bySku.get(sku) ?? [];
    matches.push(row.rowNumber);
    bySku.set(sku, matches);
  }
  const signals = visual ? photoFindings(photos, fill) : [];
  return photos.map((photo, index) => {
    const { name, width, height } = photo;
    const stem = name.replace(/\.[^.]+$/, "");
    const sku = bySku.has(stem) ? stem : stem.replace(/\.MAIN$/i, "");
    const numbers = bySku.get(sku) ?? [];
    const flags: string[] = [...(signals[index] ?? [])];
    if (!numbers.length) flags.push("No SKU match");
    else if (numbers.length > 1) flags.push("Duplicate catalog SKU");
    if (!width) flags.push("Unreadable or unsupported file");
    else {
      if (Math.min(width, height) < minimum) flags.push(`Short edge below ${minimum} px`);
      if (square && width !== height) flags.push("Not square");
    }
    return { photo, sku, numbers, flags };
  });
}

export function Photos({ rows }: { rows: Row[] }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [progress, setProgress] = useState("");
  const [minEdge, setMinEdge] = useState("1000");
  const [requireSquare, setRequireSquare] = useState(false);
  const [visualChecks, setVisualChecks] = useState(true);
  const [minFill, setMinFill] = useState(70);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(24);
  const runId = useRef(0);

  useEffect(
    () => () => {
      runId.current++;
    },
    [],
  );

  async function loadFiles(files: File[]) {
    if (!files.length) return;
    const currentRun = ++runId.current;
    setPhotos([]);
    setVisibleLimit(24);
    setFlaggedOnly(false);
    const next: Photo[] = [];
    for (const file of files) {
      setProgress(`Reading ${next.length + 1} of ${files.length}`);
      next.push(await measure(file));
      if (currentRun !== runId.current) return;
    }
    setPhotos(next);
    setProgress("");
  }

  const valid = Number.isSafeInteger(Number(minEdge)) && Number(minEdge) > 0;
  const results = useMemo(
    () => reviewPhotos(photos, rows, valid ? Number(minEdge) : 0, requireSquare, visualChecks, minFill),
    [photos, rows, minEdge, requireSquare, valid, visualChecks, minFill],
  );
  const flagged = results.filter((item) => item.flags.length);
  const list = flaggedOnly ? flagged : results;

  function downloadCsv() {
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
        minEdge,
        String(requireSquare),
        String(visualChecks),
        String(minFill),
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
          type="button"
          className="btn"
          disabled={!!progress}
          onClick={async () => {
            setVisualChecks(true);
            const request = ++runId.current;
            setProgress("Preparing sample images…");
            const files = await demoPhotos();
            if (request === runId.current) {
              setProgress("");
              await loadFiles(files);
            }
          }}
        >
          Try sample images
        </button>
        <button type="button" className="btn" disabled={!photos.length || !valid} onClick={downloadCsv}>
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
              void loadFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </label>
        <label>
          Minimum short edge (px)
          <input type="number" min="1" value={minEdge} onChange={(e) => setMinEdge(e.target.value)} />
        </label>
        <label>
          <input
            type="checkbox"
            checked={requireSquare}
            onChange={(e) => setRequireSquare(e.target.checked)}
          />{" "}
          Require square
        </label>
      </div>
      <div className="visionBar">
        <label>
          <input type="checkbox" checked={visualChecks} onChange={(e) => setVisualChecks(e.target.checked)} />{" "}
          Visual checks
        </label>
        {visualChecks && (
          <label>
            Minimum fill · {minFill}%{" "}
            <input
              type="range"
              min="40"
              max="95"
              value={minFill}
              onChange={(e) => setMinFill(+e.target.value)}
            />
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
          type="button"
          className="link"
          onClick={() => {
            runId.current++;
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
              ? `${photos.length} files · ${flagged.length} flagged · ${photos.length - flagged.length} passed`
              : "")}
      </div>
      {!!photos.length && valid && (
        <>
          <div className="branchTop">
            <label>
              <input
                type="checkbox"
                checked={flaggedOnly}
                onChange={(e) => setFlaggedOnly(e.target.checked)}
              />{" "}
              Flagged only
            </label>
            <button type="button" className="link" onClick={() => setPhotos([])}>
              Clear photos
            </button>
          </div>
          <div className="gallery">
            {list.slice(0, visibleLimit).map(({ photo, numbers, flags }, index) => (
              <article key={index}>
                {photo.thumb && <img alt="" src={photo.thumb} />}
                <div>
                  <strong>{photo.name}</strong>
                  <p className="mono">
                    {photo.width ? `${photo.width} × ${photo.height}` : "Unknown size"}
                    {numbers.length ? ` · Row ${numbers.join(", ")}` : ""}
                  </p>
                  {visualChecks && photo.scan && (
                    <div className="scanData">
                      <small>{photo.scan.background} border</small>
                      <small>
                        {photo.scan.plain
                          ? `${photo.scan.coverage}% fill · ${photo.scan.offset}% offset`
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
          {list.length > visibleLimit && (
            <button type="button" className="btn" onClick={() => setVisibleLimit(visibleLimit + 24)}>
              Show more photos
            </button>
          )}
        </>
      )}
    </div>
  );
}
