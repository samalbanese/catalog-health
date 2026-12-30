import { useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "@samalbanese/catalog-rules";
import type { Mapping } from "../parse/headers";
import { bullets, channels, grade, propose, sellable, type Channel } from "../quality";
import { catalogCsv, change, type Change } from "../repairs";
import { installed, rewrite } from "../rewrite";
import { downloadText } from "../sample";

type Props = {
  initialSearch: string;
  rows: Row[];
  mapping: Mapping;
  dirty: (dirty: boolean) => void;
  apply: (changes: Change[]) => void;
};

type Entry = { row: Row; score: number };

export function Quality(props: Props) {
  const { rows, mapping } = props;
  const [channel, setChannel] = useState<Channel>("Amazon");
  const [searchQuery, setSearchQuery] = useState(props.initialSearch);
  const [selectedRow, setSelectedRow] = useState(0);
  const [offset, setOffset] = useState(0);
  const [locked, setLocked] = useState(false);
  const [results, setResults] = useState<{ rows: Row[]; channel: Channel; list: Entry[] }>();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let index = 0;
    let task: number;
    const list: Entry[] = [];

    function chunk() {
      const start = performance.now();
      while (index < rows.length) {
        const row = rows[index++];
        if (sellable(row)) list.push({ row, score: grade(row, mapping, channel).score });
        if (index % 25 === 0 && performance.now() - start > 12) break;
      }
      setProgress(index);
      if (index < rows.length) {
        task = window.setTimeout(chunk, 0);
      } else {
        setResults({
          rows,
          channel,
          list: list.sort((a, b) => a.score - b.score || a.row.rowNumber - b.row.rowNumber),
        });
      }
    }

    task = window.setTimeout(chunk, 0);
    return () => clearTimeout(task);
  }, [rows, mapping, channel]);

  const list = results?.rows === rows && results.channel === channel ? results.list : undefined;
  const filtered = useMemo(
    () =>
      list?.filter(({ row }) =>
        `${row.fields.item_sku} ${row.fields.item_name}`
          .toLowerCase()
          .includes(searchQuery.trim().toLowerCase()),
      ) ?? [],
    [searchQuery, list],
  );
  const start = offset >= filtered.length ? 0 : offset;
  const current = filtered.find((entry) => entry.row.rowNumber === selectedRow) ?? filtered[start];
  const panelRef = useRef<HTMLDivElement>(null);
  const approvedRowRef = useRef(0);
  const shownRowNumber = current?.row.rowNumber;

  // Rescoring after an approval empties the panel. Hold height so scroll stays put,
  // then focus the updated score heading.
  useEffect(() => {
    if (!list || !approvedRowRef.current || !panelRef.current) return;
    panelRef.current.style.minHeight = "";
    if (shownRowNumber === approvedRowRef.current && document.activeElement === document.body) {
      panelRef.current.querySelector<HTMLElement>(".qCard .qHead")?.focus();
    }
    approvedRowRef.current = 0;
  }, [list, shownRowNumber]);

  function exportScores() {
    const table = filtered.map(({ row, score }) => [
      String(row.rowNumber),
      row.fields.item_sku,
      channel,
      String(score),
      row.fields.item_name,
      grade(row, mapping, channel)
        .findings.map((finding) => finding.label)
        .join(" | "),
    ]);
    downloadText(
      `${channel}-listing-scores.csv`,
      catalogCsv([["Row", "SKU", "Profile", "Score", "Title", "Review"], ...table]),
      "text/csv",
    );
  }

  return (
    <div className="quality" ref={panelRef}>
      <div className="qHead">
        <h3 tabIndex={-1}>Listing quality</h3>
        <select
          aria-label="Scoring profile"
          disabled={locked}
          value={channel}
          onChange={(e) => {
            setChannel(e.target.value as Channel);
            setSelectedRow(0);
            setOffset(0);
            setProgress(0);
          }}
        >
          {channels.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <button type="button" className="btn" disabled={!filtered.length} onClick={exportScores}>
          Export scores ({filtered.length})
        </button>
      </div>
      <details>
        <summary>How these scores work</summary>
        <p>
          Studio starts each non-parent row at 100 and subtracts the points shown below, down to zero. Missing
          or unmapped price and image fields count as gaps. These editorial targets are independent of the
          catalog health score and do not guarantee acceptance.
        </p>
        <p>
          {channel === "Amazon"
            ? "Listing Quality Scorer checks title length, repetition, promotional language and mapped bullet content. Highlights and backend terms are excluded. " +
              (bullets.every((k) => mapping[k] != null)
                ? "All five bullet columns are mapped."
                : "Map all five bullets for length and count checks.")
            : channel === "Shopify"
              ? "Studio targets concise storefront titles, variant options and product copy."
              : "Studio looks for identifiers, brand and visible color and size in the title."}
        </p>
      </details>

      {!list ? (
        <p role="status" className="qScoring">
          Scoring {progress} of {rows.length} rows…
        </p>
      ) : (
        <>
          <div className="qSummary">
            {[
              [0, 69, "Prioritize"],
              [70, 89, "Review"],
              [90, 100, "Strong"],
            ].map(([lo, hi, label]) => {
              const count = list.filter(
                (entry) => entry.score >= Number(lo) && entry.score <= Number(hi),
              ).length;
              return (
                <div key={label}>
                  <small>
                    {label} · {lo}–{hi}
                  </small>
                  <strong>{count}</strong>
                  <span>
                    <i style={{ width: `${(100 * count) / (list.length || 1)}%` }} />
                  </span>
                </div>
              );
            })}
          </div>
          <div className="qGrid">
            <div>
              <input
                type="search"
                aria-label="Find listing"
                placeholder="Find SKU or title"
                value={searchQuery}
                disabled={locked}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSelectedRow(0);
                  setOffset(0);
                }}
              />
              {filtered.slice(start, start + 7).map((entry) => (
                <button
                  type="button"
                  className="qRow"
                  key={entry.row.rowNumber}
                  disabled={locked}
                  aria-pressed={entry === current}
                  onClick={() => setSelectedRow(entry.row.rowNumber)}
                >
                  <b>{entry.score}</b>
                  <span>{entry.row.fields.item_sku || `Row ${entry.row.rowNumber}`}</span>
                </button>
              ))}
              <div className="qHead">
                <button
                  type="button"
                  className="link"
                  disabled={locked || !start}
                  onClick={() => {
                    setOffset(start - 7);
                    setSelectedRow(0);
                  }}
                >
                  Previous
                </button>
                <small>
                  {filtered.length ? start + 1 : 0}–{Math.min(start + 7, filtered.length)} / {filtered.length}
                </small>
                <button
                  type="button"
                  className="link"
                  disabled={locked || start + 7 >= filtered.length}
                  onClick={() => {
                    setOffset(start + 7);
                    setSelectedRow(0);
                  }}
                >
                  Next
                </button>
              </div>
            </div>
            {current ? (
              <Editor
                {...props}
                apply={(changes) => {
                  setSelectedRow(current.row.rowNumber);
                  approvedRowRef.current = current.row.rowNumber;
                  if (panelRef.current) {
                    panelRef.current.style.minHeight = `${panelRef.current.offsetHeight}px`;
                  }
                  props.apply(changes);
                }}
                key={channel + current.row.rowNumber}
                row={current.row}
                channel={channel}
                lock={setLocked}
              />
            ) : (
              <p>No matching listings. Parent rows are excluded.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Editor({
  row,
  rows,
  channel,
  mapping,
  dirty,
  lock,
  apply,
}: Props & { row: Row; channel: Channel; lock: (locked: boolean) => void }) {
  const originalTitle = row.fields.item_name;
  const [draft, setDraft] = useState(originalTitle);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const edited = draft !== originalTitle;

  useEffect(() => {
    dirty(edited);
    lock(edited || busy);
    return () => {
      dirty(false);
      lock(false);
    };
  }, [dirty, edited, busy, lock]);

  const before = grade(row, mapping, channel);
  const after = grade(row, mapping, channel, draft.trim());
  const suggestion = useMemo(() => propose(row, rows, channel), [row, rows, channel]);
  const titleColumn = mapping.item_name;

  async function generateDraft() {
    setBusy(true);
    setStatusMessage("Writing locally…");
    try {
      setDraft(await rewrite(row, channel));
      setStatusMessage("On-device draft. Check product identity, numbers and claims before approving.");
    } catch (e) {
      setStatusMessage(e instanceof Error ? e.message : "No draft available.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="qCard">
      <div className="qHead" tabIndex={-1}>
        <small className="mono">
          {row.fields.item_sku} · ROW {row.rowNumber}
        </small>
        <strong aria-live="polite">
          {before.score}
          {edited ? ` → ${after.score}` : ""} / 100
        </strong>
      </div>
      <h4>{originalTitle || "Missing title"}</h4>
      {before.findings.length ? (
        before.findings.map((finding, index) => (
          <p key={index}>
            <b>−{finding.cost}</b> {finding.label}
          </p>
        ))
      ) : (
        <p>No deductions in this profile.</p>
      )}
      {titleColumn == null ? (
        <p>Map a title column to edit this listing.</p>
      ) : (
        <>
          {suggestion.next !== originalTitle && (
            <div className="qIdea">
              <strong>{suggestion.support.length ? "Family suggestion" : "Suggested cleanup"}</strong>
              <p>{suggestion.next}</p>
              <small>
                {suggestion.why}{" "}
                {suggestion.support.length > 0 &&
                  `Supporting rows · ${suggestion.support.slice(0, 8).join(", ")}`}
              </small>
              <button
                type="button"
                className="link"
                disabled={busy || edited}
                onClick={() => {
                  setDraft(suggestion.next);
                  setStatusMessage("");
                }}
              >
                Preview suggestion
              </button>
            </div>
          )}
          <label>
            Review title · {draft.trim().length} characters
            <textarea
              disabled={busy}
              value={draft}
              rows={3}
              onChange={(e) => {
                setDraft(e.target.value);
                setStatusMessage("");
              }}
            />
          </label>
          {edited && (
            <div className="qPreview">
              <strong>After review</strong>
              {after.findings.length ? (
                after.findings.map((finding, index) => (
                  <p key={index}>
                    −{finding.cost} {finding.label}
                  </p>
                ))
              ) : (
                <p>No remaining deductions.</p>
              )}
            </div>
          )}
          <div className="qHead">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !draft.trim() || draft.trim() === originalTitle}
              onClick={() => apply([change(row, "item_name", titleColumn, draft)])}
            >
              Approve title
            </button>
            {edited && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  setDraft(originalTitle);
                  setStatusMessage("");
                }}
              >
                Discard draft
              </button>
            )}
            {installed() && (
              <button type="button" className="btn" disabled={busy || edited} onClick={generateDraft}>
                Draft with on-device AI
              </button>
            )}
          </div>
          <small role="status">
            {statusMessage ||
              (!installed()
                ? "On-device AI unavailable here. Local rules and family matching work offline."
                : "AI drafting requires a model already installed in this browser.")}
          </small>
        </>
      )}
    </div>
  );
}
