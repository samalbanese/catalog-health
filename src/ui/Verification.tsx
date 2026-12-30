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

function encodeBook(book: Ledger): string {
  const text = JSON.stringify(book);
  if (new Blob([text]).size > maxBytes) {
    throw Error("This repair file exceeds 16 MB. Save the previous history and start a smaller batch.");
  }
  return text;
}

function Queue({ book }: { book: Ledger }) {
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(30);
  const [selectedIndex, setSelectedIndex] = useState(-1);

  const position = selectedIndex < 0 ? book.runs.length - 1 : selectedIndex;
  const results = useMemo(() => review(book, position), [book, position]);
  const visible = results.filter(
    ({ repair, status, owner }) =>
      (statusFilter === "All" || status === statusFilter) &&
      [repair.sku, repair.family, owner, FIELD_LABELS[repair.field]].some((text) =>
        text.toLowerCase().includes(searchQuery.trim().toLowerCase()),
      ),
  );

  return (
    <section className="verifyQueue">
      <div className="verifyLine">
        <label>
          Check history
          <select value={position} onChange={(e) => setSelectedIndex(Number(e.target.value))}>
            {book.runs
              .map((run, index) => (
                <option key={run.at} value={index}>
                  {new Date(run.at).toLocaleString()}
                  {index === book.runs.length - 1 ? " · Latest" : ""}
                </option>
              ))
              .reverse()}
          </select>
        </label>
        <button
          type="button"
          className="btn"
          onClick={() => downloadText("verification-summary.txt", summary(results), "text/plain")}
        >
          Download counts only
        </button>
      </div>
      <div className="verifyStats">
        {["All", ...outcomes].map((outcome) => (
          <button
            type="button"
            key={outcome}
            aria-pressed={statusFilter === outcome}
            onClick={() => {
              setStatusFilter(outcome);
              setVisibleLimit(30);
            }}
          >
            <strong>
              {outcome === "All" ? results.length : results.filter((item) => item.status === outcome).length}
            </strong>
            {outcome}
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
        value={searchQuery}
        onChange={(e) => {
          setSearchQuery(e.target.value);
          setVisibleLimit(30);
        }}
      />
      {!visible.length && <p>No fields match these filters.</p>}
      {visible.slice(0, visibleLimit).map(({ repair, status, readings, first, gap, owner, reopened }) => (
        <details key={JSON.stringify([position, repair.sku, repair.field])}>
          <summary>
            <span className={`verdict v${status}`}>{status}</span>{" "}
            <strong>
              {reopened ? "Reopened · " : ""}
              {repair.sku}
            </strong>{" "}
            · {FIELD_LABELS[repair.field]} · {owner}
          </summary>
          <p>
            Family {repair.family}
            {first && ` · First observed difference at ${first}`}
            {gap && " · Earlier evidence missing. Source unknown."}
          </p>
          <div className="verifyValues">
            {["Original", "Approved", ...stages].map((stage, index) => {
              const value = [repair.before, repair.after, ...readings][index];
              return (
                <div key={stage}>
                  <small>{stage}</small>
                  {typeof value === "string" ? (
                    value || <em>Blank cell</em>
                  ) : (
                    <em>{value?.gap ?? "No feed"}</em>
                  )}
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
      {visible.length > visibleLimit && (
        <button type="button" className="btn" onClick={() => setVisibleLimit(visibleLimit + 30)}>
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
  const [book, setBook] = useState<Ledger>();
  const [scopeLabel, setScopeLabel] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [notice, setNotice] = useState("");
  const workerRef = useRef<ReturnType<typeof createChecker> | null>(null);
  const edits = useMemo(() => netChanges(history), [history]);

  useEffect(() => () => workerRef.current?.dispose(), []);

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

  function saveLedger(nextBook: Ledger) {
    downloadText("studio-repairs.json", encodeBook(nextBook), "application/json");
    setUnsaved(false);
    setNotice("Download requested. Keep this private file for the next check.");
  }

  async function runAction(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof SyntaxError ? "Invalid JSON. Choose a Studio repair file." : (e as Error).message,
      );
    } finally {
      workerRef.current?.dispose();
      workerRef.current = null;
      setBusy(false);
    }
  }

  async function checkFeedCycle(currentBook: Ledger, form: HTMLFormElement) {
    const data = new FormData(form);
    const run: Run = { at: new Date(String(data.get("time"))).getTime(), feeds: {} };
    const client = (workerRef.current = createChecker());
    for (const stage of stages) {
      const file = data.get(stage);
      if (!(file instanceof File) || !file.name) continue;
      const {
        detection: { mapping, ambiguous },
      } = await client.load(file);
      if (mapping.item_sku == null || ambiguous.length) {
        throw Error(`${stage}: supply a unique SKU column and resolve ambiguous headers.`);
      }
      const { rows: parsedRows } = await client.check(mapping, exampleRules);
      run.feeds[stage] = observe(currentBook, parsedRows, mapping);
    }
    const next = record(currentBook, run);
    if (next === currentBook) {
      setNotice("This check is already recorded.");
      return;
    }
    encodeBook(next);
    setBook(next);
    setUnsaved(true);
    form.reset();
  }

  const Heading = standalone ? "h2" : "h3";
  const SubHeading = standalone ? "h3" : "h4";
  return (
    <div className="deskPanel verify">
      <Heading>Verify repairs</Heading>
      <p>
        Find out which approved changes survived the next export. Files stay in this tab. Private repair files
        contain product identifiers and values.
      </p>
      <fieldset disabled={busy}>
        {!book ? (
          <div className="verifyGrid">
            {!standalone && (
              <section>
                <SubHeading>Track this batch</SubHeading>
                <p>
                  {edits.length
                    ? `${edits.length} changed fields. The record freezes these values.`
                    : "Apply a repair first, or open a saved record."}
                </p>
                <label>
                  Client, channel and locale
                  <input
                    value={scopeLabel}
                    placeholder="Westbrook · Amazon · US"
                    onChange={(e) => setScopeLabel(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!edits.length || !scopeLabel.trim()}
                  onClick={() =>
                    runAction(async () => {
                      const created = start(scopeLabel, edits, rows);
                      saveLedger(created);
                      setBook(created);
                    })
                  }
                >
                  Save repair file
                </button>
              </section>
            )}
            <section>
              <SubHeading>Resume a check</SubHeading>
              <p>Open a private JSON file or explore two synthetic feed cycles.</p>
              <label>
                Repair file
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) {
                      void runAction(async () => {
                        if (file.size > maxBytes) throw Error("Choose a repair file under 16 MB.");
                        setBook(parseLedger(await file.text()));
                      });
                    }
                  }}
                />
              </label>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setError("");
                  setBook(exampleHistory());
                  setNotice("Open the reopened color to see where Navy became Midnight.");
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
                type="button"
                className="btn"
                onClick={() => {
                  if (!unsaved || confirm("Discard unsaved verification history?")) {
                    setBook(undefined);
                    setUnsaved(false);
                    setError("");
                    setNotice("");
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
                void runAction(() => checkFeedCycle(book, form));
              }}
            >
              <SubHeading>Check a feed cycle</SubHeading>
              <p>
                Use the same client, channel and locale. Add earlier stages from that cycle to trace
                differences. Include product IDs if the original had them.
              </p>
              <div className="verifyGrid">
                {stages.map((stage) => (
                  <label key={stage}>
                    {stage} {stage === "Channel" ? "export (required)" : "(optional)"}
                    <input
                      type="file"
                      name={stage}
                      required={stage === "Channel"}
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
                <button type="button" className="btn" onClick={() => saveLedger(book)}>
                  Save updated history
                </button>
              </div>
            )}
          </>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div role="status">{busy ? "Reading files…" : notice}</div>
      {book && book.runs.length > 0 && <Queue key={book.runs.length} book={book} />}
    </div>
  );
}
