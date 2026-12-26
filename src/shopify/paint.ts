// Drawing the wall. Used by the page, by the empty state behind the drop zone, and by the report.

export interface Palette {
  /** Healthy, tidy, sales, money. */
  tone: readonly [string, string, string, string];
  dim: string;
  /** The "bones": one bar per variant, faint when fine and solid when that variant is the problem. */
  bone: string;
  cleanBone: string;
  broken: string;
}
export const FILM: Palette = {
  tone: ["#2b353f", "#8ea4ff", "#ffdf61", "#ff7350"],
  dim: "#1e262e",
  bone: "#161b2047",
  cleanBone: "#56636f",
  broken: "#161b20",
};
export const PAPER: Palette = {
  tone: ["#dfe1dc", "#7f95ee", "#f0c419", "#df4a26"],
  dim: "#eeefea",
  bone: "#ffffff80",
  cleanBone: "#c3c7c0",
  broken: "#161b20",
};

export interface Layout {
  cols: number;
  rows: number;
  /** Distance from one tile to the next, in CSS pixels. */
  step: number;
  gap: number;
  width: number;
  height: number;
}

/** The largest tiles that keep the wall near the wanted height, never too small to hit. */
export function layoutWall(count: number, width: number, height: number, smallest: number): Layout {
  const ideal = Math.sqrt((width * height) / Math.max(1, count));
  const target = Math.min(72, Math.max(smallest, ideal));
  const cols = Math.max(1, Math.round(width / target));
  const step = width / cols;
  const rows = Math.ceil(count / cols);
  return { cols, rows, step, gap: step > 22 ? 3 : step > 11 ? 2 : 1, width, height: rows * step };
}

export interface Wall {
  count: number;
  tone: (at: number) => number;
  lit: (at: number) => boolean;
  /** Number of variants, and whether the nth one is part of the problem shown. */
  bones: (at: number) => number;
  broken: (at: number, bone: number) => boolean;
}

/** Bones need room to read. Below this the tile is a plain block of color. */
export const BONES_FROM = 15;

export function paint(
  ctx: CanvasRenderingContext2D,
  { cols, step, gap }: Layout,
  wall: Wall,
  colors: Palette,
  scale: number,
): void {
  // Whole device pixels, or thousands of small tiles turn to mush.
  const px = (n: number) => Math.round(n * scale) / scale;
  const radius = step > 22 ? 3 : 0;
  for (let at = 0; at < wall.count; at++) {
    const x = px((at % cols) * step);
    const y = px(Math.floor(at / cols) * step);
    const size = px(((at % cols) + 1) * step - gap) - x;
    const tone = wall.tone(at);
    const lit = wall.lit(at);
    ctx.fillStyle = lit ? colors.tone[tone] : colors.dim;
    if (radius) {
      ctx.beginPath();
      ctx.roundRect(x, y, size, size, radius);
      ctx.fill();
    } else ctx.fillRect(x, y, size, size);
    if (!lit || step < BONES_FROM) continue;

    const pad = Math.max(2, size * 0.18);
    const room = size - pad * 2;
    const bones = wall.bones(at);
    const shown = Math.min(bones, Math.max(1, Math.floor(room / 3)));
    const pitch = room / Math.max(shown, 3);
    const thick = Math.max(1, Math.min(pitch * 0.55, 4));
    const top = y + pad + (room - pitch * shown) / 2 + (pitch - thick) / 2;
    for (let bone = 0; bone < shown; bone++) {
      // When a product has more variants than fit, each bar stands for a run of them.
      let bad = false;
      if (tone)
        for (let v = Math.floor((bone * bones) / shown); v < ((bone + 1) * bones) / shown && !bad; v++)
          bad = wall.broken(at, v);
      ctx.fillStyle = bad ? colors.broken : tone ? colors.bone : colors.cleanBone;
      ctx.fillRect(px(x + pad), px(top + bone * pitch), px(room), Math.max(1 / scale, px(thick)));
    }
  }
}
