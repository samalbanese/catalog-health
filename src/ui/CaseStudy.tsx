import { useMemo } from "react";
import Papa from "papaparse";
import { exampleRules, runChecks } from "@samalbanese/catalog-rules";
import csv from "../../samples/westbrook-catalog.csv?raw";
import { auditHtml, baseline } from "../audit";
import { detectMapping } from "../parse/headers";
import { toRows } from "../parse/rows";
import { grade, propose } from "../quality";
import { change, patched } from "../repairs";
import { downloadText } from "../sample";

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
    .filter((edit) => edit.before !== edit.after);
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

export function CaseStudy({ sample, busy }: { sample: () => void; busy: boolean }) {
  const audit = useMemo(exampleAudit, []);
  const example = audit.edits[0];
  const film = document.querySelector<HTMLMetaElement>('meta[name="studio-film"]')?.content;

  return (
    <section id="consulting" className="consulting" aria-labelledby="audit-offer">
      <div className="caseStudy">
        <div>
          <p className="mono">EXAMPLE AUDIT / WALKTHROUGH</p>
          <h2 id="audit-offer">What would you fix first?</h2>
          <p>
            Start with one export. Trace recurring catalog errors to their source, rank repairs by impact, and
            inspect the exact before-and-after change log before anything goes live.
          </p>
          <div className="qHead">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={sample}>
              Review this jacket
            </button>
            <button
              type="button"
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

      <div className="aboutCard">
        <div>
          <p className="mono">BUILT BY SAM ALBANESE</p>
          <h3>Eleven years in marketplace operations, built into one browser tool.</h3>
          <p>
            I managed a $7M+ Amazon catalog and built Studio to handle the decisions I used to make one
            spreadsheet at a time: debugging variation trees, staging batch fixes, scoring titles, and
            verifying whether repairs survive the next feed export.
          </p>
          <div className="aboutActions">
            <a className="btn btn-primary" href="https://samalbanese.com/">
              About Sam ↗
            </a>
            <a className="btn" href="mailto:hello@samalbanese.com?subject=Marketplace%20Operations%20Studio">
              Email Sam ↗
            </a>
            <a className="btn" href="https://github.com/samalbanese/catalog-health">
              View source ↗
            </a>
          </div>
        </div>
        <ul className="aboutProof" aria-label="Engineering highlights">
          <li>
            <strong>70,000 rows in about 1s</strong>
            <span>Web Worker parsing and a framework-free rules package keep the UI responsive.</span>
          </li>
          <li>
            <strong>66 / 66 planted defects</strong>
            <span>Verified against a synthetic answer key plus Playwright accessibility checks in CI.</span>
          </li>
          <li>
            <strong>100% client-side</strong>
            <span>Reads CSV, TSV, and XLSX locally with formula-injection escaping on every export.</span>
          </li>
        </ul>
      </div>
    </section>
  );
}
