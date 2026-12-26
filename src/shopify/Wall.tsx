import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Code, Report } from "@samalbanese/shopify-xray";
import { BONES_FROM, FILM, layoutWall, paint, type Layout, type Wall as Tiles } from "./paint";
import type { Index, Selection } from "./view";

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const cellKey = (file: number, row: number) => file * 1e7 + row;

/** The tiles for a report: which product sits where, and which of its variants are at fault. */
export function tilesFor(
  report: Report,
  index: Index,
  order: number[] | null,
  { lit, tone }: Selection,
  code: Code | null,
): Tiles {
  const product = (at: number) => (order ? order[at] : at);
  // Rows of the variants to blame. A problem with the whole product blames none in particular.
  const faults = new Map<number, Set<number>>();
  const faultsOf = (p: number) => {
    let rows = faults.get(p);
    if (!rows) {
      const list = index.byProduct[p].filter((f) => (code ? f.code === code : !index.optional.has(f.code)));
      rows = new Set(
        list
          .filter((f) => f.severity === list[0].severity)
          .flatMap((f) => f.cells)
          .filter((c) => c.variant || report.products[p].variants.length === 1)
          .map((c) => cellKey(c.file, c.row)),
      );
      faults.set(p, rows);
    }
    return rows;
  };
  return {
    count: report.products.length,
    tone: (at) => tone[product(at)],
    lit: (at) => !lit || lit[product(at)] === 1,
    bones: (at) => report.products[product(at)].variants.length,
    broken: (at, bone) => {
      const v = report.products[product(at)].variants[bone];
      return !!v && faultsOf(product(at)).has(cellKey(v.file, v.row));
    },
  };
}

function fit(canvas: HTMLCanvasElement, { width, height }: Layout) {
  const scale = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
  }
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { ctx, scale };
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const read = () => setWidth(Math.floor(ref.current?.clientWidth ?? 0));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

export function Wall({
  report,
  index,
  order,
  selection,
  code,
  open,
  describe,
  onOpen,
}: {
  report: Report;
  index: Index;
  order: number[] | null;
  selection: Selection;
  code: Code | null;
  open: number | null;
  /** One line saying what is wrong with a product, for the tooltip and screen readers. */
  describe: (product: number) => string;
  onOpen: (product: number) => void;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const count = report.products.length;
  const layout = useMemo(
    () => (width ? layoutWall(count, width, width < 500 ? 250 : 520, width < 500 ? 7 : 9) : null),
    [count, width],
  );
  const tiles = useMemo(
    () => tilesFor(report, index, order, selection, code),
    [report, index, order, selection, code],
  );
  const productAt = (at: number) => (order ? order[at] : at);
  const placeOf = useMemo(() => {
    const places = new Int32Array(count);
    for (let at = 0; at < count; at++) places[order ? order[at] : at] = at;
    return places;
  }, [order, count]);

  const seen = useRef<Report | null>(null);
  const drawn = useRef<Layout | null>(null);
  useLayoutEffect(() => {
    if (!layout || !canvas.current) return;
    const { ctx, scale } = fit(canvas.current, layout);
    const arriving = seen.current !== report;
    const resized = drawn.current !== layout;
    seen.current = report;
    drawn.current = layout;
    const whole = () => {
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, layout.width, layout.height);
      paint(ctx, layout, tiles, FILM, scale);
    };
    if (still() || (resized && !arriving)) return whole();

    let frame = 0;
    const from = performance.now();
    const length = arriving ? 900 : 240;
    if (arriving) ctx.clearRect(0, 0, layout.width, layout.height);
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - from) / length));
      if (t === 1) return whole();
      if (arriving) {
        // The scan: a bright line crosses the film and the shop develops behind it.
        const x = layout.width * (1 - (1 - t) ** 2);
        ctx.clearRect(0, 0, layout.width, layout.height);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, x, layout.height);
        ctx.clip();
        paint(ctx, layout, tiles, FILM, scale);
        ctx.restore();
        const glow = ctx.createLinearGradient(x - 70, 0, x, 0);
        glow.addColorStop(0, "#cbff8400");
        glow.addColorStop(1, "#cbff8466");
        ctx.fillStyle = glow;
        ctx.fillRect(x - 70, 0, 70, layout.height);
        ctx.fillStyle = "#e6ffc4";
        ctx.fillRect(x - 2, 0, 2, layout.height);
      } else {
        ctx.globalAlpha = t;
        paint(ctx, layout, tiles, FILM, scale);
        ctx.globalAlpha = 1;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      ctx.globalAlpha = 1;
    };
  }, [layout, tiles, report]);

  const [hover, setHover] = useState<number | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const mark = useRef<HTMLElement>(null);
  const touch = useRef(false);
  // The outline follows the product that is open, so closing it returns to the same tile.
  useEffect(() => {
    if (open !== null) setCursor(placeOf[open]);
  }, [open, placeOf]);
  useEffect(() => setHover(null), [selection, order]);
  // Follows the arrow keys, inside the wall on a phone and down the page on a desktop.
  useEffect(() => {
    if (focused) mark.current?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const isLit = (at: number) => at >= 0 && at < count && tiles.lit(at);
  let current = cursor ?? 0;
  if (!isLit(current)) {
    current = 0;
    while (current < count && !tiles.lit(current)) current++;
    if (current === count) current = 0;
  }

  function hit(e: { clientX: number; clientY: number }): number | null {
    if (!layout) return null;
    const area = canvas.current!.getBoundingClientRect();
    const col = Math.floor((e.clientX - area.left) / layout.step);
    const row = Math.floor((e.clientY - area.top) / layout.step);
    const at = row * layout.cols + col;
    return col >= 0 && col < layout.cols && row >= 0 && at < count ? at : null;
  }
  /** On a phone a finger covers several tiles, so take the nearest lit one. */
  function nearest(at: number): number {
    if (!layout || tiles.lit(at)) return at;
    const reach = Math.ceil(18 / layout.step);
    let best = at;
    let distance = Infinity;
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const col = (at % layout.cols) + dx;
        const to = at + dy * layout.cols + dx;
        if (col < 0 || col >= layout.cols || !isLit(to) || dx * dx + dy * dy >= distance) continue;
        best = to;
        distance = dx * dx + dy * dy;
      }
    return best;
  }

  function keys(e: KeyboardEvent) {
    if (!layout) return;
    const jump: Record<string, [start: number, by: number]> = {
      ArrowRight: [current + 1, 1],
      ArrowLeft: [current - 1, -1],
      ArrowDown: [current + layout.cols, 1],
      ArrowUp: [current - layout.cols, -1],
      Home: [0, 1],
      End: [count - 1, -1],
    };
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (isLit(current)) onOpen(productAt(current));
    } else if (jump[e.key]) {
      e.preventDefault();
      const [start, by] = jump[e.key];
      let at = start;
      while (at >= 0 && at < count && !tiles.lit(at)) at += by;
      if (!isLit(at)) return;
      setCursor(at);
    }
  }

  const place = (at: number) => ({
    left: (at % layout!.cols) * layout!.step - 2,
    top: Math.floor(at / layout!.cols) * layout!.step - 2,
    width: layout!.step - layout!.gap + 4,
    height: layout!.step - layout!.gap + 4,
  });
  // A big shop on a phone scrolls inside its own frame, so the problems below stay in reach.
  const tall = width < 500 && !!layout && layout.height > 420;
  const marked = focused ? current : open !== null ? placeOf[open] : null;
  const tip = hover ?? (focused ? current : null);
  const name = report.products[productAt(current)]?.title;
  return (
    <>
      <div
        ref={box}
        className={tall ? "wall tall" : "wall"}
        role="listbox"
        tabIndex={0}
        aria-label="Product wall, one tile for each product. Arrow keys move between lit tiles, Enter opens one."
        aria-activedescendant="tile"
        onKeyDown={keys}
        onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))}
        onBlur={() => setFocused(false)}
      >
        <div
          id="tile"
          role="option"
          className="offscreen"
          aria-selected={open === productAt(current)}
          aria-setsize={count}
          aria-posinset={current + 1}
        >
          {name}. {describe(productAt(current))}
        </div>
        <canvas
          ref={canvas}
          aria-hidden="true"
          onPointerMove={(e) => e.pointerType === "mouse" && setHover(hit(e))}
          onPointerLeave={() => setHover(null)}
          onPointerDown={(e) => (touch.current = e.pointerType === "touch")}
          onClick={(e) => {
            const at = hit(e);
            if (at !== null) onOpen(productAt(touch.current ? nearest(at) : at));
          }}
        />
        {layout && marked !== null && (
          <i ref={mark} className="mark" style={place(marked)} aria-hidden="true" />
        )}
        {layout && hover !== null && <i className="mark soft" style={place(hover)} aria-hidden="true" />}
        {layout && tip !== null && tip < count && (
          <div
            className="tip"
            aria-hidden="true"
            style={{
              top: (Math.floor(tip / layout.cols) + 1) * layout.step + 7,
              ...((tip % layout.cols) * layout.step < width / 2
                ? { left: (tip % layout.cols) * layout.step }
                : { right: width - ((tip % layout.cols) + 1) * layout.step }),
            }}
          >
            <strong>{report.products[productAt(tip)].title || "Untitled product"}</strong>
            <span>{describe(productAt(tip))}</span>
          </div>
        )}
      </div>
      {layout && (
        <p className="hint">
          Each tile is a product.{layout.step >= BONES_FROM && " Dark bars are the variants to fix."} Choose a
          tile to open it.
        </p>
      )}
    </>
  );
}

/** An unexposed film: the same drawing with invented tiles, behind the drop zone. */
export function BlankWall() {
  const [box, width] = useWidth<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!width || !canvas.current) return;
    const step = width < 500 ? 26 : 34;
    const cols = Math.round(width / step);
    const count = cols * Math.ceil(620 / (width / cols));
    const layout = { ...layoutWall(count, width, 1, width / cols), cols, step: width / cols };
    const rows = Math.ceil(count / cols);
    const noise = (n: number) => (Math.imul(n + 11, 2654435761) >>> 7) % 1000;
    const { ctx, scale } = fit(canvas.current, { ...layout, rows, height: rows * layout.step });
    paint(
      ctx,
      { ...layout, gap: 3 },
      {
        count,
        tone: (at) => {
          const n = noise(at);
          return n < 22 ? 3 : n < 60 ? 2 : n < 85 ? 1 : 0;
        },
        lit: () => true,
        bones: (at) => 1 + (noise(at * 7) % 6),
        broken: (at, bone) => noise(at * 3) % 4 === bone,
      },
      FILM,
      scale,
    );
  }, [width]);
  return (
    <div ref={box} className="blank" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
