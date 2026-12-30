import { useEffect, useMemo, useRef, useState } from "react";
import { FIELDS, type FieldKey, type Report, type Row } from "@samalbanese/catalog-rules";
import { amazon, google, profileCsv, shopify, templateFields, type Output } from "../channels";
import { createChecker } from "../parse/client";
import { catalogCsv } from "../repairs";
import { downloadText } from "../sample";
import { FIELD_LABELS } from "./labels";

const CHANNELS = ["Shopify", "Google Merchant Center", "Amazon"] as const;
type Channel = (typeof CHANNELS)[number];

const CHANNEL_NOTES: Record<Channel, string> = {
  Shopify:
    "Draft products only. A family shares a SKU-derived handle. Check for existing handles before import. All variants are held together if one fails a check.",
  "Google Merchant Center":
    "Tab-delimited working feed. Uses link or product_url and availability columns from the source. Missing URLs and stock states stay blank. Verify category, identifier and destination requirements.",
  Amazon:
    "Upload a category template to match its field names. The TSV is a staging sheet. Copy values into your original workbook after reviewing the mappings, required fields and allowed values.",
};

function Preview({ output, channel, total }: { output: Output; channel: Channel; total: number }) {
  const [includeFlagged, setIncludeFlagged] = useState(false);
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [pageStart, setPageStart] = useState(0);

  const flagged = output.lines.filter((line) => line.flags.length);
  const shown = issuesOnly ? flagged : output.lines;
  const start = pageStart < shown.length ? pageStart : 0;
  const exportLines = includeFlagged ? output.lines : output.lines.filter((line) => !line.flags.length);
  const stem = channel.toLowerCase().replaceAll(" ", "-");
  const isTabDelimited = channel !== "Shopify";

  const downloadFeed = () =>
    downloadText(
      `${stem}${includeFlagged ? "-review" : "-draft"}${isTabDelimited ? ".tsv" : ".csv"}`,
      profileCsv({ ...output, lines: exportLines }, isTabDelimited),
      isTabDelimited ? "text/tab-separated-values" : "text/csv",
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
          {exportLines.length}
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
              setIssuesOnly(e.target.checked);
              setPageStart(0);
            }}
          />{" "}
          Preview flagged only
        </label>
        {!!flagged.length && (
          <label>
            <input
              type="checkbox"
              checked={includeFlagged}
              onChange={(e) => setIncludeFlagged(e.target.checked)}
            />{" "}
            Include flagged rows in review file
          </label>
        )}
      </div>
      <div className="feedScroll" role="region" aria-label="Channel preview" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>Source row</th>
              <th>Findings</th>
              {output.headers.map((header, index) => (
                <th key={index}>{header || "Blank"}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(start, start + 10).map((line) => (
              <tr key={line.source.rowNumber}>
                <td>{line.source.rowNumber}</td>
                <td>{line.flags.join(" · ") || "No flags"}</td>
                {line.values.map((value, index) => (
                  <td key={index}>{value || "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length > 10 && (
        <div className="pages">
          <button type="button" className="link" disabled={!start} onClick={() => setPageStart(start - 10)}>
            Previous
          </button>
          {start + 1}–{Math.min(start + 10, shown.length)} of {shown.length}
          <button
            type="button"
            className="link"
            disabled={start + 10 >= shown.length}
            onClick={() => setPageStart(start + 10)}
          >
            Next
          </button>
        </div>
      )}
      <div className="row-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!exportLines.length}
          onClick={downloadFeed}
        >
          Download {channel} {includeFlagged ? "review" : "draft"} {isTabDelimited ? "TSV" : "CSV"}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!flagged.length}
          onClick={() =>
            downloadText(
              `${stem}-findings.csv`,
              catalogCsv([
                ["source_row", "sku", "findings"],
                ...flagged.map((line) => [
                  String(line.source.rowNumber),
                  line.source.fields.item_sku,
                  line.flags.join(" / "),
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
  const [channel, setChannel] = useState<Channel>("Shopify");
  const [currency, setCurrency] = useState("USD");
  const [headers, setHeaders] = useState<string[]>([]);
  const [fields, setFields] = useState<(FieldKey | null)[]>([]);
  const [message, setMessage] = useState("");
  const worker = useRef<ReturnType<typeof createChecker> | null>(null);

  useEffect(
    () => () => {
      worker.current?.dispose();
      worker.current = null;
    },
    [],
  );

  async function loadTemplate(file: File) {
    worker.current?.dispose();
    const client = createChecker();
    worker.current = client;
    setMessage("Reading template…");
    setHeaders([]);
    setFields([]);
    try {
      const data = await client.load(file, true);
      if (worker.current !== client) return;
      setHeaders(data.headers);
      setFields(templateFields(data.headers));
      setMessage(
        `${file.name} · header row ${data.headerRow + 1}${data.sheetName ? ` · ${data.sheetName}` : ""}`,
      );
    } catch (e) {
      if (client === worker.current) setMessage((e as Error).message);
    } finally {
      client.dispose();
      if (client === worker.current) worker.current = null;
    }
  }

  const tooLarge = rows.length * headers.length > 5_000_000;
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
          <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
            {CHANNELS.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        {channel === "Google Merchant Center" && (
          <label>
            Source currency (no conversion)
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {["USD", "CAD", "GBP", "EUR", "AUD", "JPY"].map((code) => (
                <option key={code}>{code}</option>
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
                const file = e.target.files?.[0];
                if (file) void loadTemplate(file);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>
      <p>{CHANNEL_NOTES[channel]}</p>
      {channel === "Amazon" && (
        <>
          <p role="status">{message}</p>
          {headers.length > 0 && (
            <details className="columns">
              <summary>
                Review column mapping · {fields.filter(Boolean).length} of {headers.length} matched
              </summary>
              {headers.map((header, index) => (
                <label key={index}>
                  {index + 1}. {header || "Blank"}
                  <select
                    value={fields[index] ?? ""}
                    onChange={(e) =>
                      setFields(
                        fields.map((current, itemIndex) =>
                          index === itemIndex ? (e.target.value as FieldKey) || null : current,
                        ),
                      )
                    }
                  >
                    <option value="">Leave blank</option>
                    {FIELDS.map((key) => (
                      <option key={key} value={key}>
                        {FIELD_LABELS[key]}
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
