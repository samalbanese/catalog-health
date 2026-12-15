import { useEffect, useMemo, useRef, useState } from "react";
import { exampleRules, type Row } from "@samalbanese/catalog-rules";
import { netChanges } from "../audit";
import { createChecker } from "../parse/client";
import type { Change } from "../repairs";
import { downloadText } from "../sample";
import {
  maxBytes,
  observe,
  outcomes,
  parseLedger,
  record,
  review,
  stages,
  start,
  summary,
  type Ledger,
  type Run,
} from "../verification";
import { FIELD_LABELS } from "./labels";

export function exampleHistory(): Ledger {
  const day = 86400000;
  const now = Date.now();
  const ids = ["040001205677", "040016251775", "040001284863", "040001364053"];
  const approved = ["Navy", "Navy", "Navy", "Navy"];
  return {
    version: 1,
    created: now - 3 * day,
    scope: "Westbrook · Synthetic demo · US",
    repairs: ["S", "XS", "M", "L"].map((size, i) => ({
      sku: "WB-1001-NVY-" + size,
      family: "WB-1001",
      id: ids[i],
      field: "color_name",
      before: "Blue",
      after: "Navy",
    })),
    runs: [
      { at: now - 2 * day, feeds: { Channel: ["Navy", "Blue", "Blue", "Blue"] } },
      {
        at: now - day,
        feeds: {
          Supplier: approved,
          Transformation: ["Midnight", "Navy", "Navy", "Navy"],
          Channel: ["Midnight", "Blue", "Navy", { gap: "Missing SKU" }],
        },
      },
    ],
  };
}

function encodeBook(book: Ledger) {
  const text = JSON.stringify(book);
  if (new Blob([text]).size > maxBytes)
    throw Error("This repair file exceeds 16 MB. Save the previous history and start a smaller batch.");
  return text;
}
function Queue({ book }: { book: Ledger }) {
  const [filter, setFilter] = useState("All"),
    [query, search] = useState(""),
    [limit, show] = useState(30);
  const [selected, select] = useState(-1);
  const position = selected < 0 ? book.runs.length - 1 : selected;
  const results = useMemo(() => review(book, position), [book, position]);
  const visible = results.filter(
    ({ repair, status, owner }) =>
      (filter === "All" || status === filter) &&
      [repair.sku, repair.family, owner, FIELD_LABELS[repair.field]].some((s) =>
        s.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  return (
    <section className="verifyQueue">
      <div className="verifyLine">
        <label>
          Check history
          <select value={position} onChange={(e) => select(Number(e.target.value))}>
            {book.runs
              .map((r, i) => (
                <option key={r.at} value={i}>
                  {new Date(r.at).toLocaleString()}
                  {i === book.runs.length - 1 ? " · Latest" : ""}
                </option>
              ))
              .reverse()}
          </select>
        </label>
        <button
          className="btn"
          onClick={() => downloadText("verification-summary.txt", summary(results), "text/plain")}
        >
          Download counts only
        </button>
      </div>
      <div className="verifyStats">
        {["All", ...outcomes].map((s) => (
          <button
            key={s}
            aria-pressed={filter === s}
            onClick={() => {
              setFilter(s);
              show(30);
            }}
          >
            <strong>{s === "All" ? results.length : results.filter((r) => r.status === s).length}</strong>
            {s}
          </button>
        ))}
      </div>
      <p>
        Counts track fields in the channel export. A match does not establish marketplace acceptance. Owner
        suggestions assume comparable values across stages.
      </p>
      <input
        type="search"
        placeholder="Find SKU, family, field or owner"
        aria-label="Filter verification"
        value={query}
        onChange={(e) => {
          search(e.target.value);
          show(30);
        }}
      />
      {!visible.length && <p>No fields match these filters.</p>}
      {visible.slice(0, limit).map(({ repair: r, status, readings, first, gap, owner, reopened }) => (
        <details key={JSON.stringify([position, r.sku, r.field])}>
          <summary>
            <span className={"verdict v" + status}>{status}</span>{" "}
            <strong>
              {reopened ? "Reopened · " : ""}
              {r.sku}
            </strong>{" "}
            · {FIELD_LABELS[r.field]} · {owner}
          </summary>
          <p>
            Family {r.family} {first && " · First observed difference at " + first}
            {gap && " · Earlier evidence missing. Source unknown."}
          </p>
          <div className="verifyValues">
            {["Original", "Approved", ...stages].map((s, i) => {
              const v = [r.before, r.after, ...readings][i];
              return (
                <div key={s}>
                  <small>{s}</small>
                  {typeof v === "string" ? v || <em>Blank cell</em> : <em>{v?.gap ?? "No feed"}</em>}
                </div>
              );
            })}
          </div>
          <p>
            {
              {
                Conflict: "Preserve the observed value. Ask the owner which value is correct.",
                Original: "Check feed timing and approval before retrying this change.",
                Matched: "No channel action needed for this check.",
                Unverified: "Resolve missing evidence or identity before retrying.",
              }[status]
            }
          </p>
        </details>
      ))}
      {visible.length > limit && (
        <button className="btn" onClick={() => show(limit + 30)}>
          Show more fields
        </button>
      )}
    </section>
  );
}

export function Verification({
  rows,
  history,
  standalone,
  onChecksChanged,
}: {
  rows: Row[];
  history: Change[][];
  standalone?: boolean;
  onChecksChanged?: (value: boolean) => void;
}) {
  const [book, setBook] = useState<Ledger>(),
    [scope, label] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [unsaved, mark] = useState(false),
    [note, tell] = useState("");
  const worker = useRef<ReturnType<typeof createChecker> | null>(null);
  const edits = useMemo(() => netChanges(history), [history]);
  useEffect(() => () => worker.current?.dispose(), []);
  useEffect(() => {
    if (!unsaved) return;
    onChecksChanged?.(true);
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      onChecksChanged?.(false);
    };
  }, [unsaved, onChecksChanged]);
  function save(b: Ledger) {
    downloadText("studio-repairs.json", encodeBook(b), "application/json");
    mark(false);
    tell("Download requested. Keep this private file for the next check.");
  }
  async function perform(action: () => Promise<void>) {
    wait(true);
    fail("");
    tell("");
    try {
      await action();
    } catch (e) {
      fail(e instanceof SyntaxError ? "Invalid JSON. Choose a Studio repair file." : (e as Error).message);
    } finally {
      worker.current?.dispose();
      worker.current = null;
      wait(false);
    }
  }
  async function check(b: Ledger, form: HTMLFormElement) {
    const data = new FormData(form);
    const run: Run = { at: new Date(String(data.get("time"))).getTime(), feeds: {} };
    const client = (worker.current = createChecker());
    for (const s of stages) {
      const file = data.get(s);
      if (!(file instanceof File) || !file.name) continue;
      const {
        detection: { mapping, ambiguous },
      } = await client.load(file);
      if (mapping.item_sku == null || ambiguous.length)
        throw Error(s + ": supply a unique SKU column and resolve ambiguous headers.");
      const { rows } = await client.check(mapping, exampleRules);
      run.feeds[s] = observe(b, rows, mapping);
    }
    const next = record(b, run);
    if (next === b) {
      tell("This check is already recorded.");
      return;
    }
    encodeBook(next);
    setBook(next);
    mark(true);
    form.reset();
  }
  return (
    <div className="deskPanel verify">
      <h3>Verify repairs</h3>
      <p>
        Find out which approved changes survived the next export. Files stay in this tab. Private repair files
        contain product identifiers and values.
      </p>
      <fieldset disabled={busy}>
        {!book ? (
          <div className="verifyGrid">
            {!standalone && (
              <section>
                <h4>Track this batch</h4>
                <p>
                  {edits.length
                    ? edits.length + " changed fields. The record freezes these values."
                    : "Apply a repair first, or open a saved record."}
                </p>
                <label>
                  Client, channel and locale
                  <input
                    value={scope}
                    placeholder="Westbrook · Amazon · US"
                    onChange={(e) => label(e.target.value)}
                  />
                </label>
                <button
                  className="btn btn-primary"
                  disabled={!edits.length || !scope.trim()}
                  onClick={() =>
                    perform(async () => {
                      const b = start(scope, edits, rows);
                      save(b);
                      setBook(b);
                    })
                  }
                >
                  Save repair file
                </button>
              </section>
            )}
            <section>
              <h4>Resume a check</h4>
              <p>Open a private JSON file or explore two synthetic feed cycles.</p>
              <label>
                Repair file
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f)
                      void perform(async () => {
                        if (f.size > maxBytes) throw Error("Choose a repair file under 16 MB.");
                        setBook(parseLedger(await f.text()));
                      });
                  }}
                />
              </label>
              <button
                className="btn"
                onClick={() => {
                  fail("");
                  setBook(exampleHistory());
                  tell("Open the reopened color to see where Navy became Midnight.");
                }}
              >
                Try the Westbrook replay
              </button>
            </section>
          </div>
        ) : (
          <>
            <div className="verifyLine">
              <div>
                <strong>{book.scope}</strong>
                <br />
                {book.repairs.length} fields · Frozen {new Date(book.created).toLocaleString()}
              </div>
              <button
                className="btn"
                onClick={() => {
                  if (!unsaved || confirm("Discard unsaved verification history?")) {
                    setBook(undefined);
                    mark(false);
                    fail("");
                    tell("");
                  }
                }}
              >
                Close record
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                void perform(() => check(book, form));
              }}
            >
              <h4>Check a feed cycle</h4>
              <p>
                Use the same client, channel and locale. Add earlier stages from that cycle to trace
                differences. Include product IDs if the original had them.
              </p>
              <div className="verifyGrid">
                {stages.map((s) => (
                  <label key={s}>
                    {s} {s === "Channel" ? "export (required)" : "(optional)"}
                    <input
                      type="file"
                      name={s}
                      required={s === "Channel"}
                      accept=".csv,.tsv,.txt,.xlsx,.xls,.xlsm"
                    />
                  </label>
                ))}
              </div>
              <div className="verifyLine">
                <label>
                  Channel capture time (local)
                  <input type="datetime-local" required step="1" name="time" />
                </label>
                <button className="btn btn-primary" type="submit">
                  Check export
                </button>
              </div>
            </form>
            {book.runs.length > 0 && (
              <div className="verifyLine">
                <strong>
                  {unsaved ? "Save before leaving or switching catalogs." : "History included in repair file"}
                </strong>
                <button className="btn" onClick={() => save(book)}>
                  Save updated history
                </button>
              </div>
            )}
          </>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div role="status">{busy ? "Reading files…" : note}</div>
      {book && book.runs.length > 0 && <Queue key={book.runs.length} book={book} />}
    </div>
  );
}
