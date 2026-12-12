import { useMemo, useState } from "react";
import Papa from "papaparse";
import { exampleRules, runChecks } from "@samalbanese/catalog-rules";
import csv from "../../samples/westbrook-catalog.csv?raw";
import { baseline, auditHtml } from "../audit";
import { downloadText } from "../sample";
import { detectMapping } from "../parse/headers";
import { toRows } from "../parse/rows";
import { change, patched } from "../repairs";
import { grade, propose } from "../quality";

export function exampleAudit() {
  const table = Papa.parse<string[]>(csv, { skipEmptyLines: true }).data;
  const { mapping } = detectMapping(table[0]);
  const rows = toRows(table, 0, mapping);
  const original = baseline(runChecks(rows, exampleRules));
  const edits = ["WB-1009-CBL-S", "WB-1036-NVY-L", "WB-1040-ROS-XL", "WB-1041-ROS-XS"]
    .map((sku) => {
      const row = rows.find((r) => r.fields.item_sku === sku)!;
      return change(row, "item_name", mapping.item_name!, propose(row, rows, "Amazon").next);
    })
    .filter((e) => e.before !== e.after);
  const feature = rows.find((r) => r.fields.item_sku === "WB-1009-CBL-S")!;
  const report = runChecks(toRows(patched(table, edits), 0, mapping), exampleRules);
  return {
    start: grade(feature, mapping, "Amazon").score,
    finish: grade(feature, mapping, "Amazon", edits[0]?.after).score,
    fileName: "Westbrook & Co. (synthetic example)",
    ruleLabel: exampleRules.label,
    report,
    original,
    edits,
  };
}
export function Consulting({ sample, busy }: { sample: () => void; busy: boolean }) {
  const [channel, choose] = useState("Amazon");
  const [size, estimate] = useState("Under 1,000 rows");
  const [need, focus] = useState("Variation families");
  const audit = useMemo(exampleAudit, []);
  const example = audit.edits[0];
  const film = document.querySelector<HTMLMetaElement>('meta[name="studio-film"]')?.content;
  const brief =
    "Hi Sam,\n\nI’d like to discuss a catalog audit.\n\nChannel: " +
    channel +
    "\nCatalog size: " +
    size +
    "\nFirst priority: " +
    need +
    "\n\nWhat would you need to scope a first pass?\n";
  return (
    <section id="consulting" className="consulting" aria-labelledby="audit-offer">
      <div className="caseStudy">
        <div>
          <p className="mono">SAM ALBANESE / CATALOG OPERATIONS</p>
          <h2 id="audit-offer">What would you fix first?</h2>
          <p>
            Start with one export. I’ll trace recurring errors to their source, rank the repairs and give your
            team a change log to review before anything goes live.
          </p>
          <div className="qHead">
            <button className="btn btn-primary" disabled={busy} onClick={sample}>
              Review this jacket
            </button>
            <button
              className="link"
              onClick={() => downloadText("Westbrook-example-audit.html", auditHtml(audit), "text/html")}
            >
              Download example audit
            </button>
          </div>
        </div>
        <article>
          <p className="mono">WESTBROOK &amp; CO. / SYNTHETIC EXAMPLE</p>
          <h3>
            {audit.start} → {audit.finish} / 100
          </h3>
          <p>
            Studio Amazon score for one jacket. Across {audit.report.rowCount} rows, {audit.edits.length}{" "}
            title edits reduced open issues from {audit.original.total} to {audit.report.issues.length}.
          </p>
          {example && (
            <>
              <small>One change · {example.sku}</small>
              <del>{example.before}</del>
              <ins>{example.after}</ins>
              <p className="held">
                One more title needs a person. The Alder shirt has no parent SKU to verify its family.
              </p>
            </>
          )}
        </article>
      </div>
      {film && (
        <video
          controls
          playsInline
          preload="metadata"
          aria-label="44-second Studio demonstration with instrumental music and on-screen titles"
          poster={document.querySelector<HTMLMetaElement>('meta[name="studio-poster"]')?.content}
          src={film}
        />
      )}
      <div className="brief">
        <div>
          <h3>Scope a catalog audit</h3>
          <p>
            I spent 11 years in e-commerce operations and managed a $7M+ Amazon catalog. I built Studio for
            the decisions I used to make one spreadsheet at a time.
          </p>
          <a href="https://samalbanese.com/">More work by Sam Albanese ↗</a>
        </div>
        <div className="briefFields">
          {[
            {
              label: "Marketplace",
              value: channel,
              set: choose,
              options: ["Amazon", "Google Shopping", "Shopify", "Multiple channels"],
            },
            {
              label: "Catalog size",
              value: size,
              set: estimate,
              options: ["Under 1,000 rows", "1,000–10,000 rows", "Over 10,000 rows", "Unsure"],
            },
            {
              label: "First priority",
              value: need,
              set: focus,
              options: [
                "Variation families",
                "Listing copy",
                "Product images",
                "Feed errors",
                "Workflow automation",
              ],
            },
          ].map(({ label, value, set, options }) => (
            <label key={label}>
              {label}
              <select value={value} onChange={(e) => set(e.target.value)}>
                {options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
          ))}
          <a
            className="btn btn-primary"
            href={
              "mailto:hello@samalbanese.com?subject=Catalog%20audit%20request&body=" +
              encodeURIComponent(brief)
            }
          >
            Draft an email to Sam ↗
          </a>
          <small>Opens your email app with these three answers. No catalog data is attached.</small>
        </div>
      </div>
    </section>
  );
}
