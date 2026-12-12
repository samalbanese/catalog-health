import { useState, useEffect, useMemo, useRef } from "react";
import type { Row } from "@samalbanese/catalog-rules";
import { channels, grade, propose, sellable, type Channel, bullets } from "../quality";
import { rewrite, installed } from "../rewrite";
import { change, catalogCsv, type Change } from "../repairs";
import type { Mapping } from "../parse/headers";
import { downloadText } from "../sample";

type Props = {
  initialSearch: string;
  rows: Row[];
  mapping: Mapping;
  dirty: (b: boolean) => void;
  apply: (changes: Change[]) => void;
};
type Entry = { row: Row; score: number };
export function Quality(props: Props) {
  const [channel, setChannel] = useState<Channel>("Amazon");
  const [q, search] = useState(props.initialSearch);
  const [choice, pick] = useState(0);
  const [offset, page] = useState(0);
  const [locked, lock] = useState(false);
  const { rows, mapping } = props;
  const [results, set] = useState<{ rows: Row[]; channel: Channel; list: Entry[] }>();
  const [done, progress] = useState(0);
  useEffect(() => {
    let i = 0,
      task: number;
    const list: Entry[] = [];
    function chunk() {
      const start = performance.now();
      while (i < rows.length) {
        const row = rows[i++];
        if (sellable(row)) list.push({ row, score: grade(row, mapping, channel).score });
        if (i % 25 === 0 && performance.now() - start > 12) break;
      }
      progress(i);
      if (i < rows.length) task = window.setTimeout(chunk, 0);
      else
        set({
          rows,
          channel,
          list: list.sort((a, b) => a.score - b.score || a.row.rowNumber - b.row.rowNumber),
        });
    }
    task = window.setTimeout(chunk, 0);
    return () => clearTimeout(task);
  }, [rows, mapping, channel]);
  const list = results?.rows === rows && results.channel === channel ? results.list : undefined;
  const filtered = useMemo(
    () =>
      list?.filter(({ row }) =>
        (row.fields.item_sku + " " + row.fields.item_name).toLowerCase().includes(q.trim().toLowerCase()),
      ) ?? [],
    [q, list],
  );
  const start = offset >= filtered.length ? 0 : offset;
  const current = filtered.find((x) => x.row.rowNumber === choice) ?? filtered[start];
  const panel = useRef<HTMLDivElement>(null);
  const approved = useRef(0);
  const shown = current?.row.rowNumber;
  // Rescoring after an approval empties the panel. Its height is held so the page stays put, then the new score is brought into view.
  useEffect(() => {
    if (!list || !approved.current || !panel.current) return;
    panel.current.style.minHeight = "";
    if (shown === approved.current && document.activeElement === document.body)
      panel.current.querySelector<HTMLElement>(".qCard .qHead")?.focus();
    approved.current = 0;
  }, [list, shown]);
  function exportScores() {
    const table = filtered.map(({ row, score }) => [
      String(row.rowNumber),
      row.fields.item_sku,
      channel,
      String(score),
      row.fields.item_name,
      grade(row, mapping, channel)
        .findings.map((f) => f.label)
        .join(" | "),
    ]);
    downloadText(
      channel + "-listing-scores.csv",
      catalogCsv([["Row", "SKU", "Profile", "Score", "Title", "Review"], ...table]),
      "text/csv",
    );
  }
  return (
    <div className="quality" ref={panel}>
      <div className="qHead">
        <h3 tabIndex={-1}>Listing quality</h3>
        <select
          aria-label="Scoring profile"
          disabled={locked}
          value={channel}
          onChange={(e) => {
            setChannel(e.target.value as Channel);
            pick(0);
            page(0);
            progress(0);
          }}
        >
          {channels.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button className="btn" disabled={!filtered.length} onClick={exportScores}>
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
          Scoring {done} of {rows.length} rows…
        </p>
      ) : (
        <>
          <div className="qSummary">
            {[
              [0, 69, "Prioritize"],
              [70, 89, "Review"],
              [90, 100, "Strong"],
            ].map(([lo, hi, label]) => {
              const count = list.filter((x) => x.score >= Number(lo) && x.score <= Number(hi)).length;
              return (
                <div key={label}>
                  <small>
                    {label} · {lo}–{hi}
                  </small>
                  <strong>{count}</strong>
                  <span>
                    <i style={{ width: (100 * count) / (list.length || 1) + "%" }} />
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
                value={q}
                disabled={locked}
                onChange={(e) => {
                  search(e.target.value);
                  pick(0);
                  page(0);
                }}
              />
              {filtered.slice(start, start + 7).map((x) => (
                <button
                  className="qRow"
                  key={x.row.rowNumber}
                  disabled={locked}
                  aria-pressed={x === current}
                  onClick={() => pick(x.row.rowNumber)}
                >
                  <b>{x.score}</b>
                  <span>{x.row.fields.item_sku || "Row " + x.row.rowNumber}</span>
                </button>
              ))}
              <div className="qHead">
                <button
                  className="link"
                  disabled={locked || !start}
                  onClick={() => {
                    page(start - 7);
                    pick(0);
                  }}
                >
                  Previous
                </button>
                <small>
                  {filtered.length ? start + 1 : 0}–{Math.min(start + 7, filtered.length)} / {filtered.length}
                </small>
                <button
                  className="link"
                  disabled={locked || start + 7 >= filtered.length}
                  onClick={() => {
                    page(start + 7);
                    pick(0);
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
                  pick(current.row.rowNumber);
                  approved.current = current.row.rowNumber;
                  if (panel.current) panel.current.style.minHeight = panel.current.offsetHeight + "px";
                  props.apply(changes);
                }}
                key={channel + current.row.rowNumber}
                row={current.row}
                channel={channel}
                lock={lock}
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
}: Props & { row: Row; channel: Channel; lock: (b: boolean) => void }) {
  const title = row.fields.item_name;
  const [draft, set] = useState(title);
  const [busy, wait] = useState(false);
  const [note, say] = useState("");
  const edited = draft !== title;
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
  const column = mapping.item_name;
  async function generate() {
    wait(true);
    say("Writing locally…");
    try {
      set(await rewrite(row, channel));
      say("On-device draft. Check product identity, numbers and claims before approving.");
    } catch (e) {
      say(e instanceof Error ? e.message : "No draft available.");
    } finally {
      wait(false);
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
          {edited ? " → " + after.score : ""} / 100
        </strong>
      </div>
      <h4>{title || "Missing title"}</h4>
      {before.findings.length ? (
        before.findings.map((x, i) => (
          <p key={i}>
            <b>−{x.cost}</b> {x.label}
          </p>
        ))
      ) : (
        <p>No deductions in this profile.</p>
      )}
      {column == null ? (
        <p>Map a title column to edit this listing.</p>
      ) : (
        <>
          {suggestion.next !== title && (
            <div className="qIdea">
              <strong>{suggestion.support.length ? "Family suggestion" : "Suggested cleanup"}</strong>
              <p>{suggestion.next}</p>
              <small>
                {suggestion.why}{" "}
                {suggestion.support.length > 0 &&
                  "Supporting rows · " + suggestion.support.slice(0, 8).join(", ")}
              </small>
              <button
                className="link"
                disabled={busy || edited}
                onClick={() => {
                  set(suggestion.next);
                  say("");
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
                set(e.target.value);
                say("");
              }}
            />
          </label>
          {edited && (
            <div className="qPreview">
              <strong>After review</strong>
              {after.findings.length ? (
                after.findings.map((x, i) => (
                  <p key={i}>
                    −{x.cost} {x.label}
                  </p>
                ))
              ) : (
                <p>No remaining deductions.</p>
              )}
            </div>
          )}
          <div className="qHead">
            <button
              className="btn btn-primary"
              disabled={busy || !draft.trim() || draft.trim() === title}
              onClick={() => apply([change(row, "item_name", column, draft)])}
            >
              Approve title
            </button>
            {edited && (
              <button
                className="link"
                onClick={() => {
                  set(title);
                  say("");
                }}
              >
                Discard draft
              </button>
            )}
            {installed() && (
              <button className="btn" disabled={busy || edited} onClick={generate}>
                Draft with on-device AI
              </button>
            )}
          </div>
          <small role="status">
            {note ||
              (!installed()
                ? "On-device AI unavailable here. Local rules and family matching work offline."
                : "AI drafting requires a model already installed in this browser.")}
          </small>
        </>
      )}
    </div>
  );
}
