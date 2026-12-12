export interface Scan {
  background: string;
  coverage: number;
  offset: number;
  plain: boolean;
  signature: number[];
  hash: string;
}
// Estimate backdrop from the perimeter, compositing transparency over white.
// Use trimmed projections to suppress a few stray pixels or bits of dust.
export function inspectPixels(
  { width: w, height: h, data }: Pick<ImageData, "width" | "height" | "data">,
  hash = "",
): Scan {
  const pixels = new Uint8ClampedArray(w * h * 3),
    border: number[][] = [[], [], []];
  let transparent = 0;
  for (let i = 0; i < w * h; i++) {
    const edge = i % w === 0 || i % w === w - 1 || i < w || i >= w * (h - 1);
    const alpha = data[4 * i + 3] / 255;
    if (edge && alpha < 0.1) transparent++;
    for (let c = 0; c < 3; c++) {
      pixels[3 * i + c] = 255 + (data[4 * i + c] - 255) * alpha;
      if (edge) border[c].push(pixels[3 * i + c]);
    }
  }
  const bg = border.map((ch) => ch.sort((a, b) => a - b)[ch.length >> 1]);
  const cols = new Uint32Array(w),
    lines = new Uint32Array(h);
  let total = 0,
    edges = 0;
  const signature = Array(192).fill(0),
    bins = Array(64).fill(0);
  for (let i = 0; i < w * h; i++) {
    const x = i % w,
      y = Math.floor(i / w),
      cell = Math.floor((y * 8) / h) * 8 + Math.floor((x * 8) / w);
    bins[cell]++;
    let distance = 0;
    for (let c = 0; c < 3; c++) {
      signature[cell * 3 + c] += pixels[3 * i + c];
      distance += (pixels[3 * i + c] - bg[c]) ** 2;
    }
    if (distance > 48 ** 2) {
      total++;
      cols[x]++;
      lines[y]++;
      if (!x || !y || x === w - 1 || y === h - 1) edges++;
    }
  }
  const bounds = (counts: Uint32Array) => {
    let l = 0,
      r = counts.length - 1,
      a = 0,
      b = 0;
    while (l < r && a + counts[l] <= total * 0.005) a += counts[l++];
    while (r > l && b + counts[r] <= total * 0.005) b += counts[r--];
    return [(r - l + 1) / counts.length, Math.abs((l + r + 1) / counts.length - 1) / 2];
  };
  const [cw, dx] = bounds(cols),
    [ch, dy] = bounds(lines);
  const plain = edges / border[0].length < 0.12;
  const background = !plain
    ? "Mixed"
    : transparent > border[0].length * 0.8
      ? "Transparent"
      : Math.min(...bg) >= 244
        ? "White"
        : "Tinted";
  return {
    background,
    plain,
    coverage: total ? Math.round(100 * Math.max(cw, ch)) : 0,
    offset: total ? Math.round(100 * Math.max(dx, dy)) : 0,
    hash,
    signature: signature.map((s, i) => Math.round(s / (bins[Math.floor(i / 3)] || 1))),
  };
}

export function photoFindings(items: { name: string; scan?: Scan }[], minimum: number) {
  const exact = new Map<string, string>(),
    buckets = new Map<number, { name: string; scan: Scan }[]>();
  const sizes = items
    .flatMap(({ scan }) => (scan?.plain && scan.coverage ? [scan.coverage] : []))
    .sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)];
  return items.map(({ name, scan }) => {
    const issues: string[] = [];
    if (!scan) return issues;
    const { coverage, offset, background, hash, signature } = scan;
    if (background === "Mixed") issues.push("Uneven border or cropped subject");
    if (background === "Tinted") issues.push("Non-white background");
    if (scan.plain) {
      if (!coverage) issues.push("No distinct subject");
      else {
        if (coverage < minimum) issues.push("Excess whitespace");
        if (coverage >= 99) issues.push("Check crop");
        if (offset > 9) issues.push("Off center");
        if (sizes.length >= 4 && Math.abs(median - coverage) > 14) issues.push("Inconsistent framing");
      }
    }
    if (hash && exact.has(hash)) issues.push("Exact duplicate of " + exact.get(hash));
    else {
      if (hash) exact.set(hash, name);
      // Bound work for large batches. Shortlist by average intensity, compare RGB block error.
      const key = Math.floor(signature.reduce((a, b) => a + b, 0) / signature.length / 8);
      let match = "";
      for (const k of [key, key - 1, key + 1]) {
        const candidate = buckets.get(k)?.find((item) => {
          let diff = 0;
          for (let i = 0; i < signature.length; i++) {
            diff += Math.abs(signature[i] - item.scan.signature[i]);
            if (diff > signature.length * 4) return false;
          }
          return true;
        });
        if (candidate) {
          match = candidate.name;
          break;
        }
      }
      if (match) issues.push("Similar appearance to " + match);
      const bucket = buckets.get(key) ?? [];
      if (bucket.length < 64) bucket.push({ name, scan });
      buckets.set(key, bucket);
    }
    return issues;
  });
}
