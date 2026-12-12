// Illustrative catalog assets generated on demand, with defects planted for the demo.
export async function demoPhotos() {
  const files: File[] = [];
  for (const [i, size] of [1, 0.58, 1, 0.91, 1, 0.99].entries()) {
    const c = document.createElement("canvas");
    c.width = c.height = 1080;
    const g = c.getContext("2d")!;
    g.fillStyle = i === 2 ? "#c3d8fd" : "#ffffff";
    g.fillRect(0, 0, 1080, 1080);
    g.translate(i === 1 ? 650 : 540, 540);
    g.scale(size, size);
    const navy = i === 0 || i === 4 || i === 5;
    const color = navy ? "#23355d" : "#e4d4b6";
    const draw = (path: string, fill: string, stroke = "#18234636") => {
      const shape = new Path2D(path);
      g.fillStyle = fill;
      g.fill(shape);
      g.strokeStyle = stroke;
      g.lineWidth = 3;
      g.stroke(shape);
    };
    const shirt =
      "M-110 -414 L-318 -340 -438 -30 -298 40 -248 -110 -258 418 Q0 450 258 418 L248 -110 298 40 438 -30 318 -340 110 -414 Z";
    draw(shirt, color);
    g.save();
    g.clip(new Path2D(shirt));
    const light = g.createLinearGradient(-428, 0, 422, 90);
    for (const [p, col] of [
      [0, "#0004"],
      [0.15, "#fff1"],
      [0.21, "#0004"],
      [0.28, "#fff1"],
      [0.55, "#fff0"],
      [0.72, "#fff1"],
      [0.8, "#0003"],
      [0.95, "#fff2"],
    ] as const)
      light.addColorStop(p, col);
    g.fillStyle = light;
    g.fillRect(-520, -520, 1040, 1040);
    g.fillStyle = "#ffffff0e";
    for (let j = -500; j < 500; j += 6) g.fillRect(j, -500, 2, 1000);
    g.restore();
    draw("M-110 -414 L-76 -465 76 -465 110 -414 0 -290Z", navy ? "#111831" : "#ad987f");
    draw("M-76 -465 L0 -290 -130 -352 -110 -414Z M76 -465 L0 -290 130 -352 110 -414Z", color);
    draw("M60 -202 H203 V-74 L131 -42 60 -74Z", color);
    draw("M-14 -290 H14 V430 H-14Z", color);
    for (let j = -260; j < 425; j += 110) {
      g.beginPath();
      g.arc(0, j, 8, 0, Math.PI * 2);
      g.fillStyle = "#f5f4ec";
      g.fill();
    }
    const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/png"));
    if (blob)
      files.push(
        new File(
          [blob],
          [
            "WB-1003-NVY-XS",
            "WB-1002-IVY-M",
            "WB-1002-IVY-L",
            "WB-1002-IVY-S",
            "WB-1003-NVY-S",
            "WB-1003-NVY-M",
          ][i] + ".png",
          { type: "image/png" },
        ),
      );
  }
  return files;
}
