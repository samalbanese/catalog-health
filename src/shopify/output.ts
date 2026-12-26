import type { Report } from "@samalbanese/shopify-xray";
import { encode } from "../export";
import { layoutWall, paint, PAPER } from "./paint";
import { number, plural, SEVERITY_LABEL, type Index, type Selection } from "./view";
import { tilesFor } from "./Wall";

const COLUMNS = [
  "priority",
  "problem",
  "product",
  "handle",
  "variant",
  "sku",
  "column",
  "current_value",
  "what_is_wrong",
  "what_to_do",
  "file",
  "row",
];

/** One line per cell to change, worst problems first, limited to the products that are lit. */
export function fixList(report: Report, { lit }: Selection, code: string | null): string {
  const lines = [COLUMNS.join(",")];
  for (const problem of report.problems) {
    if (code && problem.code !== code) continue;
    for (const f of report.findings) {
      if (f.code !== problem.code || (lit && !lit[f.product])) continue;
      const product = report.products[f.product];
      for (const cell of f.cells)
        lines.push(
          [
            problem.optional ? "Optional" : SEVERITY_LABEL[f.severity],
            problem.title,
            product.title,
            product.handle,
            cell.variant,
            cell.sku,
            report.files[cell.file].headers[cell.field] ?? cell.field,
            cell.value === "" ? "(blank)" : cell.value,
            f.problem,
            f.fix,
            report.files[cell.file].name,
            String(cell.row),
          ]
            .map(encode)
            .join(","),
        );
    }
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}

const safe = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const clip = (text: string, length: number) =>
  text.length > length ? text.slice(0, length).trimEnd() + "…" : text;

function wallPicture(report: Report, index: Index): string {
  const width = 1040;
  const layout = layoutWall(report.products.length, width, 190, 3);
  const canvas = document.createElement("canvas");
  const scale = 2;
  // Worst first, so if a very large shop has to be cut to fit the page, healthy tiles go.
  const height = Math.min(layout.height, 210);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  const everything = { lit: null, tone: index.worst, count: report.products.length };
  paint(ctx, layout, tilesFor(report, index, index.worstFirst, everything, null), PAPER, scale);
  return canvas.toDataURL("image/png");
}

/** A single printed page: what was checked, the wall, and every problem with one example. */
export function reportHtml(report: Report, index: Index, shop: string): string {
  const { summary } = report;
  const name = shop.trim() || "Your shop";
  const today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const [clean, tidy, sales, money] = PAPER.tone;
  const rows = report.problems.filter((p) => !p.optional);
  const example = (code: string) => {
    const f = report.findings.find((x) => x.code === code)!;
    return `${clip(report.products[f.product].title || "Untitled product", 44)}: ${clip(f.problem, 110)}`;
  };
  const total = (severity: string, count: number, label: string) =>
    `<li><i class="${severity}"></i><b>${number(count)}</b> ${label}</li>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';img-src data:"><title>${safe(name)} | Store X-ray</title><style>
 @page{margin:11mm}*{box-sizing:border-box;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 body{max-width:900px;margin:4vw auto;padding:0 4vw;color:#161b20;font:14px/1.4 Archivo,system-ui,sans-serif;overflow-wrap:anywhere}
 h1{text-wrap:balance;font-size:34px;line-height:1.05;letter-spacing:-.04em;margin:0 0 6px}p{margin:0;color:#485059}
 ul{display:flex;flex-wrap:wrap;gap:6px 26px;list-style:none;margin:18px 0 12px;padding:0}i{display:inline-block;width:11px;height:11px;margin-right:8px}.money{background:${money}}.sales{background:${sales}}.tidy{background:${tidy}}.clean{background:${clean}}
 img{display:block;width:100%}table{border-collapse:collapse;width:100%;margin-top:16px}th,td{text-align:left;vertical-align:top;padding:7px 14px 7px 0;border-bottom:1px solid #d9dad6}th{font-weight:600;color:#59616a}td:nth-child(2),th:nth-child(2){text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
 td:first-child{width:52%}td b{display:block}td small{display:block;padding-left:19px;font-size:12px;color:#59616a}tr{break-inside:avoid}footer{margin-top:14px;font-size:12px;color:#59616a}
 @media(max-width:600px){body{font-size:13px}h1{font-size:28px}}
 @media print{body{margin:0;padding:0;max-width:none;font-size:8.6pt;line-height:1.28}h1{font-size:22pt}td,th{padding-top:3.4px;padding-bottom:3.4px}table{table-layout:fixed}td:first-child{width:auto}th:nth-child(2){width:62px}th:nth-child(3){width:37%}td small{font-size:7.6pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}ul{margin:9px 0 8px}table{margin-top:8px}footer{font-size:7.6pt;margin-top:8px}}
 </style></head><body><main>
 <h1>${safe(name)}</h1>
 <p>Store X-ray, ${today}. ${plural(summary.active, "active product")} and ${plural(summary.variants, "variant")} checked.${report.unchecked.length ? ` Skipped, because the file has no column for them: ${report.unchecked.join(", ")}.` : ""}</p>
 <ul>${total("money", summary.worst.money, "may cost you money")}${total("sales", summary.worst.sales, "may cost you sales")}${total("tidy", summary.worst.tidy, "to tidy up")}${total("clean", summary.clean, "look healthy")}</ul>
 <img alt="Every active product as one tile, colored by its worst problem" src="${wallPicture(report, index)}">
 ${
   rows.length
     ? `<table><thead><tr><th>Problem, with one example</th><th>Products</th><th>What to do</th></tr></thead><tbody>${rows
         .map(
           (p) =>
             `<tr><td><b><i class="${p.severity}"></i>${safe(p.title)}</b><small>${safe(example(p.code))}</small></td><td>${number(p.products)}</td><td>${safe(p.fix.length > 95 ? p.fix.split(/(?<=\.) /)[0] : p.fix)}</td></tr>`,
         )
         .join("")}</tbody></table>`
     : "<p>No problems were found by these checks.</p>"
 }
 <footer>Red costs you money, yellow costs you sales, blue is housekeeping. Each product counts once in the totals above, by its worst problem. Made with Store X-ray, catalog.samalbanese.com/?shopify</footer></main></body></html>`;
}
