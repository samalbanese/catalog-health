import { useMemo, useRef, useState, useEffect } from "react";
import { FIELDS, type FieldKey, type Report, type Row } from "@samalbanese/catalog-rules";
import { shopify, google, amazon, templateFields, profileCsv, type Output } from "../channels";
import { FIELD_LABELS } from "./labels";
import { downloadText } from "../sample";
import { catalogCsv } from "../repairs";
import { createChecker } from "../parse/client";

const channels = ["Shopify", "Google Merchant Center", "Amazon"] as const;
type Channel = (typeof channels)[number];
const notes: Record<Channel, string> = {
  Shopify:
    "Draft products only. A family shares a SKU-derived handle. Check for existing handles before import. All variants are held together if one fails a check.",
  "Google Merchant Center":
    "Tab-delimited working feed. Uses link or product_url and availability columns from the source. Missing URLs and stock states stay blank. Verify category, identifier and destination requirements.",
  Amazon:
    "Upload a category template to match its field names. The TSV is a staging sheet. Copy values into your original workbook after reviewing the mappings, required fields and allowed values.",
};
function Preview({ output, channel, total }: { output: Output; channel: Channel; total: number }) {
  const [include, allow] = useState(false);
  const [issuesOnly, filter] = useState(false);
  const [page, move] = useState(0);
  const flagged = output.lines.filter((l) => l.flags.length);
  const shown = issuesOnly ? flagged : output.lines;
  const start = page < shown.length ? page : 0;
  const lines = include ? output.lines : output.lines.filter((l) => !l.flags.length);
  const stem = channel.toLowerCase().replaceAll(" ", "-");
  const tab = channel !== "Shopify";
  const download = () =>
    downloadText(
      stem + (include ? "-review" : "-draft") + (tab ? ".tsv" : ".csv"),
      profileCsv({ ...output, lines }, tab),
      tab ? "text/tab-separated-values" : "text/csv",
    );
  return (
    <>
      <div className="metrics">
        <div>
          <small>Output rows</small>
          {output.lines.length}
        </div>
        <div>
          <small>Flagged</small>
          {flagged.length}
        </div>
        <div>
          <small>In download</small>
          {lines.length}
        </div>
      </div>
      <p>
        {total - output.lines.length} source rows omitted from output, including non-sellable parents where
        applicable. Checks are preliminary. Verify the file before importing.
      </p>
      <div className="branchTop">
        <label>
          <input
            type="checkbox"
            checked={issuesOnly}
            onChange={(e) => {
              filter(e.target.checked);
              move(0);
            }}
          />{" "}
          Preview flagged only
        </label>
        {!!flagged.length && (
          <label>
            <input type="checkbox" checked={include} onChange={(e) => allow(e.target.checked)} /> Include
            flagged rows in review file
          </label>
        )}
      </div>
      <div className="feedScroll" role="region" aria-label="Channel preview" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>Source row</th>
              <th>Findings</th>
              {output.headers.map((h, i) => (
                <th key={i}>{h || "Blank"}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(start, start + 10).map((l) => (
              <tr key={l.source.rowNumber}>
                <td>{l.source.rowNumber}</td>
                <td>{l.flags.join(" · ") || "No flags"}</td>
                {l.values.map((v, i) => (
                  <td key={i}>{v || "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length > 10 && (
        <div className="pages">
          <button className="link" disabled={!start} onClick={() => move(start - 10)}>
            Previous
          </button>
          {start + 1}–{Math.min(start + 10, shown.length)} of {shown.length}
          <button className="link" disabled={start + 10 >= shown.length} onClick={() => move(start + 10)}>
            Next
          </button>
        </div>
      )}
      <div className="row-actions">
        <button className="btn btn-primary" disabled={!lines.length} onClick={download}>
          Download {channel} {include ? "review" : "draft"} {tab ? "TSV" : "CSV"}
        </button>
        <button
          className="btn"
          disabled={!flagged.length}
          onClick={() =>
            downloadText(
              stem + "-findings.csv",
              catalogCsv([
                ["source_row", "sku", "findings"],
                ...flagged.map((l) => [
                  String(l.source.rowNumber),
                  l.source.fields.item_sku,
                  l.flags.join(" / "),
                ]),
              ]),
              "text/csv",
            )
          }
        >
          Export findings
        </button>
      </div>
    </>
  );
}
export function Channels({ rows, report }: { rows: Row[]; report: Report }) {
  const [channel, choose] = useState<Channel>("Shopify");
  const [currency, setCurrency] = useState("USD");
  const [headers, setHeaders] = useState<string[]>([]);
  const [fields, map] = useState<(FieldKey | null)[]>([]);
  const [message, notify] = useState("");
  const worker = useRef<ReturnType<typeof createChecker> | null>(null);
  useEffect(
    () => () => {
      worker.current?.dispose();
      worker.current = null;
    },
    [],
  );
  async function load(file: File) {
    worker.current?.dispose();
    const client = createChecker();
    worker.current = client;
    notify("Reading template…");
    setHeaders([]);
    map([]);
    try {
      const data = await client.load(file, true);
      if (worker.current !== client) return;
      setHeaders(data.headers);
      map(templateFields(data.headers));
      notify(
        file.name + " · header row " + (data.headerRow + 1) + (data.sheetName ? " · " + data.sheetName : ""),
      );
    } catch (e) {
      if (client === worker.current) notify((e as Error).message);
    } finally {
      client.dispose();
      if (client === worker.current) worker.current = null;
    }
  }
  const tooLarge = rows.length * headers.length > 5000000;
  const output = useMemo(
    () =>
      channel === "Shopify"
        ? shopify(report)
        : channel === "Amazon"
          ? headers.length && !tooLarge && fields.includes("item_sku")
            ? amazon(rows, report, headers, fields)
            : null
          : google(rows, report, currency),
    [channel, rows, report, headers, fields, currency, tooLarge],
  );
  return (
    <div className="deskPanel">
      <h3>Channel exports</h3>
      <div className="editTools">
        <label>
          Destination
          <select value={channel} onChange={(e) => choose(e.target.value as Channel)}>
            {channels.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {channel === "Google Merchant Center" && (
          <label>
            Source currency (no conversion)
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {["USD", "CAD", "GBP", "EUR", "AUD", "JPY"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
        {channel === "Amazon" && (
          <label>
            Category template
            <input
              type="file"
              accept=".tsv,.txt,.csv,.xlsx,.xlsm,.xls"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void load(f);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>
      <p>{notes[channel]}</p>
      {channel === "Amazon" && (
        <>
          <p role="status">{message}</p>
          {headers.length > 0 && (
            <details className="columns">
              <summary>
                Review column mapping · {fields.filter(Boolean).length} of {headers.length} matched
              </summary>
              {headers.map((h, i) => (
                <label key={i}>
                  {i + 1}. {h || "Blank"}
                  <select
                    value={fields[i] ?? ""}
                    onChange={(e) =>
                      map(fields.map((k, j) => (i === j ? (e.target.value as FieldKey) || null : k)))
                    }
                  >
                    <option value="">Leave blank</option>
                    {FIELDS.map((k) => (
                      <option key={k} value={k}>
                        {FIELD_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </details>
          )}
          {!!headers.length && !fields.includes("item_sku") && <p>Map a SKU column to continue.</p>}
          {tooLarge && <p>Choose a smaller catalog or template to stay within five million output cells.</p>}
        </>
      )}
      {output && <Preview key={channel} output={output} channel={channel} total={rows.length} />}
    </div>
  );
}
