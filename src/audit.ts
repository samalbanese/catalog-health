import { SEVERITIES, type Report, type Issue } from "@samalbanese/catalog-rules";
import type { Change } from "./repairs";
import { FIELD_LABELS } from "./ui/labels";

export function baseline(report: Report) {
  return { score: report.score, counts: report.counts, total: report.issues.length };
}
export type Baseline = ReturnType<typeof baseline>;

// Different batches may touch the same cell. Retain only net changes for the client.
export function netChanges(history: Change[][]) {
  const changes = new Map<string, Change>();
  for (const batch of history)
    for (const edit of batch) {
      const key = edit.row + ":" + edit.column;
      const previous = changes.get(key);
      changes.set(key, previous ? { ...edit, before: previous.before } : edit);
    }
  return [...changes.values()].filter((e) => e.before !== e.after);
}
export function priorities(issues: Issue[]) {
  const groups = new Map<string, { count: number; sample: Issue }>();
  for (const issue of issues) {
    const group = groups.get(issue.code) ?? { count: 0, sample: issue };
    group.count++;
    groups.set(issue.code, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      SEVERITIES.indexOf(a.sample.severity) - SEVERITIES.indexOf(b.sample.severity) || b.count - a.count,
  );
}
function escapeText(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
export interface AuditProps {
  original: Baseline;
  fileName: string;
  ruleLabel: string;
  report: Report;
  edits: Change[];
}
export function auditHtml({ original, fileName, ruleLabel, report, edits }: AuditProps) {
  const section = (title: string, labels: string[], rows: (string | number)[][]) =>
    `<h2>${title}</h2><table><thead><tr>${labels.map((l) => "<th>" + l + "</th>").join("")}</tr></thead><tbody>${rows.map((row) => "<tr>" + row.map((v) => "<td>" + escapeText(String(v)) + "</td>").join("") + "</tr>").join("")}</tbody></table>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'"><title>Catalog audit</title><style>
 body{max-width:960px;margin:4vw auto;padding:0 3vw;color:#123b33;font:16px/1.5 system-ui;overflow-wrap:anywhere}header{border-top:6px solid;padding-top:20px}small{font:600 13px monospace;letter-spacing:1px}h1{font-size:clamp(30px,5vw,56px);line-height:1.05;margin:24px 0}h2{margin:2em 0 .6em;break-after:avoid}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{text-align:left;padding:10px;border-bottom:1px solid #b6c9c2;vertical-align:top}th{background:#e1ece6}tr{break-inside:avoid}footer{margin:35px 0;font-size:14px}@media(max-width:600px){table{font-size:12px}td,th{padding:4px}}@media print{body{margin:0;font-size:10pt}}
 </style></head><body><header><small>MARKETPLACE OPERATIONS STUDIO / CATALOG AUDIT</small><h1>${escapeText(fileName)}</h1>
 <p>${report.rowCount} rows checked · ${edits.length} cells changed · ${report.issues.length} open issues</p>
 <p>Both checks use the same rules.</p><p>${escapeText(ruleLabel)}</p><p>This audit covers the parsed sheet only. A clean result does not guarantee marketplace acceptance.</p></header>
 ${section("Review summary", ["Measure", "Original", "Reviewed"], [["Health / 100", original.score, report.score], ["Open issues", original.total, report.issues.length], ...SEVERITIES.map((s) => [s, original.counts[s], report.counts[s]])])}
 ${
   report.issues.length
     ? section(
         "Remaining issues by type",
         ["Priority", "Issue", "Count", "Example and next step"],
         priorities(report.issues).map(({ sample: s, count }) => [
           s.severity,
           s.code.replaceAll("-", " "),
           count,
           "Row " + s.rowNumber + ". " + s.problem + " " + s.suggestedFix,
         ]),
       )
     : "<h2>No open issues</h2>"
 }
 ${
   edits.length
     ? section(
         "Changes by source row",
         ["Row", "Field", "Original", "Reviewed"],
         edits.map((e) => [e.row, FIELD_LABELS[e.field], e.before || "—", e.after || "—"]),
       )
     : ""
 }
 <footer>Prepared ${new Date().toISOString().slice(0, 10)} UTC · Marketplace Operations Studio</footer></body></html>`;
}
