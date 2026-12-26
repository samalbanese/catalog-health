import { SEVERITIES, type Code, type Finding, type Report, type Severity } from "@samalbanese/shopify-xray";

export const SEVERITY_LABEL: Record<Severity, string> = {
  money: "Costs you money",
  sales: "Costs you sales",
  tidy: "Tidy up",
};

export const number = (n: number) => n.toLocaleString("en-US");
export const plural = (n: number, one: string, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;

/** How a tile is filled: 0 healthy, then tidy, sales, money. */
export const toneOf = (severity: Severity) => SEVERITIES.length - SEVERITIES.indexOf(severity);

/** Everything the page looks up again and again, worked out once per file. */
export interface Index {
  /** Findings for each product, worst first. */
  byProduct: Finding[][];
  optional: Set<Code>;
  /** Tone of each product's worst problem. Optional items don't count. */
  worst: Uint8Array;
  /** Lowercase text the search box looks through. */
  text: string[];
  /** Product numbers, worst first, keeping the export's order within a tone. */
  worstFirst: number[];
}

export function indexReport(report: Report): Index {
  const optional = new Set(report.problems.filter((p) => p.optional).map((p) => p.code));
  const order = new Map(report.problems.map((p, i) => [p.code, i]));
  const byProduct: Finding[][] = report.products.map(() => []);
  for (const f of report.findings) byProduct[f.product].push(f);
  const worst = new Uint8Array(report.products.length);
  byProduct.forEach((list, i) => {
    list.sort((a, b) => order.get(a.code)! - order.get(b.code)!);
    for (const f of list) if (!optional.has(f.code)) worst[i] = Math.max(worst[i], toneOf(f.severity));
  });
  return {
    byProduct,
    optional,
    worst,
    text: report.products.map((p) =>
      [p.title, p.handle, p.vendor, p.type, ...p.variants.flatMap((v) => [v.sku, v.barcode])]
        .join("\n")
        .toLowerCase(),
    ),
    worstFirst: report.products.map((p) => p.index).sort((a, b) => worst[b] - worst[a] || a - b),
  };
}

/** What the wall and the lists show, given the chosen problem and the search. */
export interface Selection {
  /** 1 for a product that is lit, 0 for one that is dimmed. null when nothing is filtered. */
  lit: Uint8Array | null;
  tone: Uint8Array;
  count: number;
}

export function select(report: Report, index: Index, code: Code | null, query: string): Selection {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!code && !words.length) return { lit: null, tone: index.worst, count: report.products.length };
  const lit = new Uint8Array(report.products.length);
  let count = 0;
  let tone = index.worst;
  if (code) {
    tone = new Uint8Array(report.products.length);
    for (const f of report.findings) if (f.code === code) tone[f.product] = toneOf(f.severity);
  }
  for (let i = 0; i < lit.length; i++) {
    if ((code && !tone[i]) || !words.every((w) => index.text[i].includes(w))) continue;
    lit[i] = 1;
    count++;
  }
  return { lit, tone, count };
}
