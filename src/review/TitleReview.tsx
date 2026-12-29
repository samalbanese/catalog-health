import { useState, useEffect, useRef } from "react";
import { Workspace } from "../Workspace";
import raw from "../../samples/westbrook-catalog.csv?raw";
import { downloadText } from "../sample";
import {
  type Case,
  type FileData,
  type Decisions,
  parse,
  scan,
  edits,
  exportFile,
  exportLog,
  start,
  observe,
  review,
  record,
} from "./engine";
import homeStyles from "./screen.css?inline";

const sample = parse(raw),
  demoCases = scan(sample);
const symbols = {
  play: "M7 4l13 8-13 8z",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  up: "M4 15v5h16v-5M12 16V4M6 10l6-6 6 6",
  down: "M4 16v4h16v-4M12 3v12M6 9l6 6 6-6",
  check: "M4 12l5 5L20 6",
  back: "M20 12H4m6-6-6 6 6 6",
  undo: "M3 10h12a6 6 0 0 1 0 12M9 4l-6 6 6 6",
  x: "M6 6l12 12M18 6 6 18",
  plus: "M5 12h14M12 5v14",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3",
  list: "M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1",
  pause: "M8 5v14M16 5v14",
  search: "M17 17l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  clock: "M12 6v6l4 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  swap: "M3 8h17l-4-4M21 16H4l4 4",
};
function I({ n }: { n: keyof typeof symbols }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={n === "play" ? "currentColor" : "none"}
    >
      <path d={symbols[n]} />
    </svg>
  );
}
const nameOf = (c: Case) =>
  c.base
    .slice(0, -(", " + c.row.fields.color_name + ", " + c.row.fields.size_name).length)
    .replace(/^Westbrook & Co\. /, "");
function Art({ c, real }: { c: Case; real: boolean }) {
  const pos: Record<number, string> = { 64: "100% 0%", 259: "0% 0%", 285: "50% 100%" };
  return real ? (
    <div className="typeArt">{c.row.fields.size_name}</div>
  ) : (
    <div className="art" style={{ backgroundPosition: pos[c.row.rowNumber] }} aria-hidden="true" />
  );
}
const shots = [0, 2700, 6600, 10600, 14800, 18500, 22800];
const labels = [
  "The medium jacket has a 47-character title.",
  "Size S has a whole extra paragraph.",
  "Three other sizes agree on the product name.",
  "Decide which details belong in the title.",
  "Approve the shorter title. Only the copy changes.",
  "The shirt has no parent SKU. Leave it for review.",
];
export function TitleReview() {
  const [snapshot, setSnapshot] = useState<File | null>(null);
  const [patternOnly, setPatternOnly] = useState(false);
  function toWorkspace() {
    setDialog("");
    setSnapshot(
      new File([exportFile(file, cases, decisions)], "title-review-copy.csv", { type: "text/csv" }),
    );
    window.scrollTo(0, 0);
  }
  const [file, setFile] = useState<FileData>(sample),
    [cases, setCases] = useState(demoCases),
    [filename, setFilename] = useState("Westbrook sample");
  const real = file !== sample;
  const [index, setIndex] = useState(0),
    [page, setPage] = useState("item"),
    [picked, setPicked] = useState(0),
    [decisions, setDecisions] = useState<Decisions>({});
  const [draft, setDraft] = useState(""),
    [kept, setKept] = useState<string[]>([]),
    [manual, setManual] = useState(false),
    [note, setNote] = useState("");
  const [dialog, setDialog] = useState(""),
    [error, setError] = useState(""),
    [other, setOther] = useState<FileData | null>(null),
    [source, setSource] = useState("");
  const [mode, setMode] = useState("all"),
    [busy, setBusy] = useState(false);
  const [followUpSku, setFollowUpSku] = useState("");
  const [time, setTime] = useState(-1),
    [paused, setPaused] = useState(false);
  const popup = useRef<HTMLDialogElement>(null);
  const demo = time >= 0,
    shot = shots.filter((t) => time >= t).length - 1;
  const visible = demo ? demoCases : cases,
    book = demo ? sample : file,
    selected = visible[demo ? 0 : index],
    isOwn = !demo && real;
  const scene = demo ? ["item", "item", "proof", "edit", "item", "group", "group"][shot] : page;
  const current: Decisions = demo ? (shot >= 4 ? { 64: { after: demoCases[0].base } } : {}) : decisions;
  const approved = edits(book, visible, current),
    handled = Object.keys(current).length,
    open = visible.length - handled;
  const ledger = approved.length ? start("Title review", approved, book.rows) : null;
  const focus = selected?.row,
    fields = focus?.fields,
    num = focus?.rowNumber,
    result = current[num],
    family = selected
      ? [...selected.support, focus]
          .filter((r) => r.fields.color_name === fields.color_name)
          .sort((a, b) => a.rowNumber - b.rowNumber)
      : [];
  const active = family.find((r) => r.rowNumber === (demo ? (shot === 0 ? 65 : 64) : picked)) || focus;
  const target = active === focus,
    after = result?.after,
    displayTitle = target && after ? after : active?.fields.item_name;
  const artifact = demo ? selected?.base : draft;
  const extras =
    selected?.extra
      .trim()
      .replace(/^with\s+/i, "")
      .split(/,\s*/)
      .map((s) => s.replace(/^and\s+/i, ""))
      .filter(Boolean) || [];
  const keys = selected?.others || [];
  const length = (s: string) => Array.from(s).length;
  const long = selected && length(selected.extra);
  const shotEnd = shots[6];
  function move(where: string) {
    setPatternOnly(false);
    setPage(where);
    setPicked(0);
    setError("");
    setDialog("");
    window.scrollTo(0, 0);
  }
  function choose(i: number) {
    setIndex(i);
    setKept([]);
    setManual(false);
    setDraft(cases[i].base);
    setNote("");
    move("item");
  }
  function begin() {
    setDraft(selected.base);
    setManual(false);
    setKept([]);
    move("edit");
  }
  function openModal(s: string) {
    setError("");
    setDialog(s);
  }
  function decide(d?: { after?: string; reason?: string }) {
    const next = { ...decisions };
    if (d) next[num] = d;
    else delete next[num];
    setDecisions(next);
    setOther(null);
    setNote("");
    move("item");
  }
  function install(data: FileData, list: Case[], name: string) {
    setFile(data);
    setCases(list);
    setFilename(name);
    setIndex(0);
    setDecisions({});
    setOther(null);
    setNote("");
    move(list.length ? "item" : "empty");
  }
  async function load(f: File, check = false) {
    setBusy(true);
    setError("");
    try {
      if (f.size > 5000000) throw Error("Choose a file up to 5 MB.");
      const d = parse(new TextDecoder("utf-8", { fatal: true }).decode(await f.arrayBuffer()), check);
      if (check) {
        setOther(d);
        setSource(f.name);
        move("verify");
      } else install(d, scan(d), f.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check the file and try again.");
    } finally {
      setBusy(false);
    }
  }
  function watch() {
    setPaused(false);
    setTime(0);
    window.scrollTo(0, 0);
  }
  function tryFollowUp(sku: string) {
    setOther(null);
    setFollowUpSku(sku);
    setMode("all");
    move("verify");
  }
  useEffect(() => {
    if (dialog) popup.current?.showModal();
    else popup.current?.close();
  }, [dialog]);
  useEffect(() => {
    if (!demo || paused) return;
    const startAt = performance.now() - time;
    const id = setInterval(() => {
      const t = Math.min(shotEnd, performance.now() - startAt);
      setTime(t);
      if (t === shotEnd) setPaused(true);
    }, 75);
    return () => clearInterval(id);
  }, [demo, paused]);
  useEffect(() => {
    if (!demo) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTime(-1);
      if (e.code === "Space" && e.target === document.body) {
        e.preventDefault();
        setPaused((v) => !v);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [demo]);
  useEffect(() => {
    if (!real || (!handled && page !== "edit")) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [real, handled, page]);
  function pill(c: Case) {
    const d = current[c.row.rowNumber];
    return (
      <span className={"pill " + (d?.after ? "good" : d || c.reason ? "warn" : "")}>
        {d?.after ? "Approved" : d ? "On hold" : c.reason || c.support.length + " titles agree"}
      </span>
    );
  }
  function figure() {
    return (
      <aside className={"figure " + (isOwn ? "own" : "p" + num)}>
        <div className="figTop">
          <span>{isOwn ? "Catalog item" : "Sample product"}</span>
          <span>{active.fields.item_sku || "No SKU"}</span>
        </div>
        <Art c={selected} real={isOwn} />
        <div className="legend">
          <div>
            <div className="productName">{nameOf(selected)}</div>
            <span className="color">
              <i />
              {fields.color_name}
            </span>
          </div>
          {scene === "item" && family.length > 1 ? (
            <div className="sizes" aria-label="Available sizes">
              {family.map((r) => (
                <button key={r.rowNumber} aria-pressed={r === active} onClick={() => setPicked(r.rowNumber)}>
                  {r.fields.size_name}
                </button>
              ))}
            </div>
          ) : (
            <b className="size">{fields.size_name}</b>
          )}
        </div>
      </aside>
    );
  }
  function item() {
    const held = result && !after,
      hasFamily = family.length > 1;
    return (
      <>
        <div className="kicker">
          {after
            ? "Approved locally"
            : held
              ? "On hold"
              : selected.reason
                ? "Needs review"
                : !isOwn && num === 64
                  ? "Sample catalog · Jacket titles by size"
                  : "Product title comparison"}
        </div>
        <h1>
          {!target ? (
            <>
              Size {active.fields.size_name} has <em>{length(displayTitle)} characters.</em>
            </>
          ) : after ? (
            <>
              {after === selected.base ? "The titles line up." : "Title updated."}{" "}
              <em className="positive">{length(after)} characters.</em>
            </>
          ) : held ? (
            <>
              Original title <em>kept.</em>
            </>
          ) : selected.reason ? (
            <>
              Can we trust <em>this change?</em>
            </>
          ) : (
            <>
              Size {fields.size_name} has <em>{long} extra characters.</em>
            </>
          )}
        </h1>
        {hasFamily ? (
          <div className="chart">
            {family.map((r) => {
              const val = length(r === focus && after ? after : r.fields.item_name),
                scale = Math.max(
                  1,
                  length(fields.item_name),
                  after ? length(after) : 0,
                  ...family.map((a) => length(a.fields.item_name)),
                );
              return (
                <button
                  key={r.rowNumber}
                  aria-pressed={r === active}
                  aria-label={r.fields.size_name + ", " + val + " characters"}
                  className={r === focus ? (after ? "fixed" : "outlier") : ""}
                  onClick={() => setPicked(r.rowNumber)}
                >
                  <span>{r.fields.size_name}</span>
                  <span className="track">
                    <i style={{ width: (val / scale) * 100 + "%" }} />
                  </span>
                  <span>{val}</span>
                </button>
              );
            })}
          </div>
        ) : selected.reason ? (
          <p>
            {selected.reason}.{" "}
            {keys.length > 1 ? "The same wording appears in " + keys.length + " titles. " : ""}Check the
            product record before removing any details.
          </p>
        ) : (
          <p>
            {selected.support.length} other titles in this family use the same product name in other colors.
          </p>
        )}
        <div className="titleBox">
          <div className="meta">
            {target && after ? "Reviewed title" : "Current title"} · {active.fields.size_name}
          </div>
          <div className="titleText" aria-live="polite">
            {target && !after ? (
              <>
                {selected.base}
                <mark>{selected.extra}</mark>
              </>
            ) : (
              displayTitle
            )}
          </div>
        </div>
        <div className="actions">
          {!target ? (
            <button className="primary" onClick={() => setPicked(0)}>
              Inspect size {fields.size_name}
              <I n="arrow" />
            </button>
          ) : result ? (
            <>
              <button className="primary" onClick={() => move(open ? "group" : "changes")}>
                {open ? "Review remaining titles" : "View changes"}
                <I n="arrow" />
              </button>
              <button className="plain" onClick={() => decide()}>
                <I n="undo" />
                Undo
              </button>
            </>
          ) : selected.reason ? (
            <button
              className="primary"
              onClick={() => {
                setNote(selected.reason);
                openModal("hold");
              }}
            >
              Hold for review
              <I n="pause" />
            </button>
          ) : (
            <>
              <button className="primary" onClick={() => move("proof")}>
                Compare titles
                <I n="arrow" />
              </button>
              <button className="plain" onClick={begin}>
                Preview edit
              </button>
            </>
          )}
        </div>
        {target && !result && (
          <button
            className="hint"
            onClick={() => {
              move("group");
              setPatternOnly(keys.length > 1);
            }}
          >
            <I n="search" />
            {keys.length > 1
              ? "Same wording in " + (keys.length - 1) + " other " + (keys.length === 2 ? "title" : "titles")
              : "Review all flagged titles"}
            <I n="arrow" />
          </button>
        )}
        {target && result && (
          <div className="hint">
            {after ? "Only the local copy changed. The original is in your log." : result.reason}
          </div>
        )}
        {target && after && !demo && (
          <button
            className="hint followUp"
            onClick={() => (isOwn ? openModal("check") : tryFollowUp(fields.item_sku))}
          >
            <I n="clock" />
            {isOwn ? "Compare with another export" : "See what happens in the next sample export"}
            <I n="arrow" />
          </button>
        )}
      </>
    );
  }
  function proof() {
    return (
      <>
        <div className="kicker">Supporting evidence</div>
        <h1>
          {selected.support.length} other titles <em>agree.</em>
        </h1>
        <p>Same brand and parent. Each title ends with its own color and size.</p>
        <div className="peers">
          {selected.support.map((r) => (
            <div key={r.rowNumber}>
              <span className="mono">#{r.rowNumber}</span>
              <span>
                {r.fields.item_name.slice(0, -(r.fields.color_name + ", " + r.fields.size_name).length)}
                <b>
                  {r.fields.color_name}, {r.fields.size_name}
                </b>
              </span>
            </div>
          ))}
        </div>
        <div className="proposal">
          <div className="meta">Suggested title · {length(selected.base)} characters</div>
          {selected.base}
        </div>
        <div className="actions">
          <button className="primary" onClick={begin}>
            Preview edit
            <I n="arrow" />
          </button>
          <button className="plain" onClick={() => move("item")}>
            Back
          </button>
        </div>
      </>
    );
  }
  function edit() {
    return (
      <>
        <div className="kicker">Review edit · Size {fields.size_name}</div>
        <h1>
          What should <em>stay?</em>
        </h1>
        <div className="proposal">
          <div className="meta">New title · {length(artifact)} characters</div>
          {manual && !demo ? (
            <textarea
              aria-label="Edit proposed title"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          ) : (
            artifact
          )}
        </div>
        {manual && !demo ? (
          <>
            <div className="titleBox">
              <div className="meta">Original title</div>
              {fields.item_name}
            </div>
            <button className="hint" onClick={begin}>
              Reset suggestion
            </button>
          </>
        ) : (
          <>
            <div className="meta">Extra details{!demo && " · Select any to keep"}</div>
            <div className="chips">
              {extras.map((phrase, i) => (
                <button
                  key={i}
                  aria-pressed={!demo && kept.includes(phrase)}
                  onClick={() => {
                    const next = kept.includes(phrase) ? kept.filter((x) => x !== phrase) : [...kept, phrase];
                    setKept(next);
                    setDraft(
                      selected.base +
                        (next.length ? " with " + extras.filter((x) => next.includes(x)).join(", ") : ""),
                    );
                  }}
                >
                  <I n={!demo && kept.includes(phrase) ? "check" : "plus"} />
                  {phrase}
                </button>
              ))}
            </div>
            <div className="mini">
              Keep only details you can verify.{" "}
              <button className="textButton" onClick={() => setManual(true)}>
                Edit title manually
              </button>
            </div>
          </>
        )}
        <div className="actions">
          <button
            className="primary"
            disabled={!artifact.trim() || artifact.trim() === fields.item_name}
            onClick={() => decide({ after: draft.trim() })}
          >
            <I n="check" />
            Approve locally
          </button>
          <button
            className="plain"
            onClick={() => {
              setNote("Check product details");
              openModal("hold");
            }}
          >
            Hold
          </button>
          <button className="plain" onClick={() => move("item")}>
            Cancel
          </button>
        </div>
      </>
    );
  }
  function group() {
    const matches = patternOnly && !demo ? visible.filter((c) => c.extra === selected.extra) : visible;
    const same = keys.length === matches.length && keys.length > 1;
    return (
      <section className="wide">
        <div className="kicker">
          {book.rows.length} rows checked · {matches.length} flagged
        </div>
        <h1>
          {same ? (
            <>
              Same paragraph.{" "}
              <em>
                {keys.length === 3 ? "Three" : keys.length} {isOwn ? "titles" : "products"}.
              </em>
            </>
          ) : (
            <>
              Titles with <em>extra wording.</em>
            </>
          )}
        </h1>
        {same ? (
          <p className="quote">
            <mark>{selected.extra.trim()}</mark>
          </p>
        ) : (
          <p>
            These titles have at least 20 extra characters after the color and size. Check each one
            individually.
          </p>
        )}
        {matches.length < visible.length && (
          <button className="hint" onClick={() => setPatternOnly(false)}>
            Show all {visible.length} titles
          </button>
        )}
        <div className="matchlist">
          {matches.map((c) => (
            <button className="match" key={c.row.rowNumber} onClick={() => choose(visible.indexOf(c))}>
              <div className={"thumb p" + c.row.rowNumber}>
                <Art real={isOwn} c={c} />
              </div>
              <div className="grow">
                <strong>{nameOf(c)}</strong>
                <span>
                  {c.row.fields.color_name} · {c.row.fields.size_name} &nbsp; / &nbsp; Row {c.row.rowNumber}
                </span>
                {!same && (
                  <small>
                    {c.others.length > 1 ? c.others.length + " matching endings · " : ""}
                    {c.extra.slice(0, 60)}
                  </small>
                )}
              </div>
              {pill(c)}
              <I n="arrow" />
            </button>
          ))}
        </div>
        <div className="actions">
          <button className="primary" onClick={() => move("changes")}>
            View changes ({handled})<I n="arrow" />
          </button>
          {!!open && (
            <button
              className="plain"
              onClick={() => choose(visible.findIndex((c) => !current[c.row.rowNumber]))}
            >
              Next undecided title
            </button>
          )}
        </div>
      </section>
    );
  }

  function changes() {
    return (
      <section className="wide">
        <div className="kicker">Local changes · {book.rows.length} rows</div>
        <h1>
          {approved.length} approved. <em>{handled - approved.length} on hold.</em>
        </h1>
        <p>
          {open ? open + " still to review. " : ""}Only approved titles change in the exported copy. Your
          source file stays intact.
        </p>
        {visible
          .filter((c) => current[c.row.rowNumber])
          .map((c) => (
            <button className="record" key={c.row.rowNumber} onClick={() => choose(cases.indexOf(c))}>
              <div className="grow">
                <strong>
                  {nameOf(c)} · {c.row.fields.size_name}
                </strong>
                <span>{current[c.row.rowNumber].after || current[c.row.rowNumber].reason}</span>
              </div>
              {pill(c)}
              <I n="arrow" />
            </button>
          ))}
        <div className="actions">
          {approved.length > 0 && (
            <button
              className="primary"
              onClick={() =>
                downloadText("reviewed-catalog.csv", exportFile(file, cases, decisions), "text/csv")
              }
            >
              <I n="down" />
              Reviewed CSV
            </button>
          )}
          {handled > 0 && (
            <button
              className="secondary"
              onClick={() => downloadText("title-decisions.csv", exportLog(cases, decisions), "text/csv")}
            >
              <I n="down" />
              Decision log
            </button>
          )}
          <button className="plain" onClick={() => move("group")}>
            Review list
          </button>
        </div>
        <div className="handoff">
          <button className="secondary" onClick={toWorkspace}>
            Open {approved.length ? "reviewed copy" : "catalog"} in full workspace
            <I n="arrow" />
          </button>
          <p className="mini">
            Run all catalog checks on a separate copy. Your decisions stay here. Edits in the workspace apply
            only to that copy.
          </p>
        </div>
        {ledger && (
          <div className="follow">
            <h2>Did the changes stick?</h2>
            <p>
              Compare a second export by SKU and product ID where available. Save a private check file for
              later use in Studio’s Verify repairs view.
            </p>
            <div className="actions">
              <button className="secondary" onClick={() => openModal("check")}>
                <I n="up" />
                Compare CSV
              </button>
              <button
                className="plain"
                onClick={() => downloadText("title-check.json", JSON.stringify(ledger), "application/json")}
              >
                Save check file
              </button>
              {!isOwn && (
                <button className="plain" onClick={() => tryFollowUp(ledger.repairs[0].sku)}>
                  Try a sample follow-up
                  <I n="arrow" />
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    );
  }
  function verify() {
    if (!ledger) return null;
    const base = { ...ledger, created: Date.now() - 8 * 86400000 };
    const prev = record(base, {
      at: base.created + 1000,
      feeds: { Channel: base.repairs.map((r) => r.after) },
    });
    const first = base.repairs.map((r) => r.after),
      last = base.repairs.map((r) => (r.sku === followUpSku && mode !== "clean" ? r.before : r.after));
    const data = other
      ? record(ledger, { at: Date.now(), feeds: { Channel: observe(ledger, other.rows, other.mapping) } })
      : record(prev, {
          at: base.created + 7 * 86400000,
          feeds:
            mode === "one" ? { Channel: last } : { Supplier: first, Transformation: last, Channel: last },
        });
    const out = review(data);
    return (
      <section className="wide">
        <div className="kicker">
          {other ? "File comparison · " + source : "Simulated follow-up · One week later"}
        </div>
        <h1>
          {other ? (
            <>
              {out.filter((x) => x.status === "Matched").length} of {out.length} titles <em>match.</em>
            </>
          ) : mode === "clean" ? (
            <>
              The edits <em>held.</em>
            </>
          ) : (
            <>
              The original title <em>came back.</em>
            </>
          )}
        </h1>
        {!other ? (
          <>
            <div className="switch">
              {[
                ["all", "All three files"],
                ["one", "Channel only"],
                ["clean", "Clean run"],
              ].map(([k, v]) => (
                <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>
                  {v}
                </button>
              ))}
            </div>
            <p>
              The previous channel export matched.{" "}
              {mode === "all"
                ? "The supplier file still has the approved title. The original first reappears after formatting. Check the export template."
                : mode === "one"
                  ? "The old title returned. Without upstream files, we cannot tell where."
                  : "All three files still match the approved titles."}
            </p>
          </>
        ) : (
          <p>
            One comparison shows the observed values only. File order and the cause of any difference are
            unknown.
          </p>
        )}
        {out.map((x) => (
          <div className="observation" key={x.repair.sku}>
            <div className="between">
              <strong>{x.repair.sku}</strong>
              <span className={"pill " + (x.status === "Matched" ? "good" : "warn")}>
                {x.reopened ? "Reopened" : x.status}
              </span>
            </div>
            {!other && (
              <div className="flow">
                {x.readings.map((v, i) => (
                  <div
                    key={i}
                    className={typeof v !== "string" ? "" : v === x.repair.after ? "matched" : "changed"}
                  >
                    <div className="meta">{["Supplier", "After formatting", "Channel"][i]}</div>
                    <b>{typeof v === "string" ? length(v) + " characters" : "No file"}</b>
                    {typeof v === "string" && (
                      <span>{v === x.repair.after ? "Approved title" : "Original title"}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="mini">Approved · {x.repair.after}</div>
            <div className="observed">
              Observed · {typeof x.readings[2] === "string" ? x.readings[2] : x.readings[2]?.gap}
            </div>
          </div>
        ))}
        <div className="actions">
          <button className="primary" onClick={() => move("changes")}>
            <I n="back" />
            Changes
          </button>
          <button className="plain" onClick={() => openModal("check")}>
            Compare another CSV
          </button>
        </div>
      </section>
    );
  }
  if (snapshot)
    return (
      <Workspace
        initialFile={snapshot}
        onReturn={() => {
          setSnapshot(null);
          window.scrollTo(0, 0);
        }}
      />
    );
  const tab = scene === "group" ? "group" : ["changes", "verify"].includes(scene) ? "changes" : "item";
  return (
    <div data-beat={demo ? Math.min(5, shot) : undefined} className={demo ? "app playing" : "app"}>
      <style>{homeStyles}</style>
      <header>
        <div className="shell">
          <div className="brand">
            <div className="logo">
              <i />
              <i />
              <i />
            </div>
            <div>
              Marketplace <span>Operations Studio</span>
            </div>
          </div>
          {!demo ? (
            <nav aria-label="Studio">
              <a
                className="navbtn desk"
                href="?workspace"
                target={real || handled ? "_blank" : undefined}
                rel="noopener"
              >
                Full workspace <I n="arrow" />
              </a>
              <button className="navbtn" onClick={watch}>
                <I n="play" />
                Watch demo <span aria-hidden="true">23s</span>
              </button>
              <button className="navbtn load" onClick={() => openModal("open")}>
                <I n="up" />
                Open CSV
              </button>
            </nav>
          ) : (
            <div className="onair">
              Sample data <span>{Math.min(6, shot + 1)} / 6</span>
            </div>
          )}
        </div>
      </header>
      <div className="shell body" {...(demo ? { inert: "" } : {})}>
        {!demo && (
          <div className="tabs">
            <div className="switch">
              {visible.length > 0 && (
                <>
                  {[
                    ["item", "Title review"],
                    ["group", "Flagged (" + visible.length + ")"],
                    ["changes", "Changes (" + handled + ")"],
                  ].map(([k, v]) => (
                    <button key={k} aria-pressed={tab === k} onClick={() => move(k)}>
                      {v}
                    </button>
                  ))}
                </>
              )}
            </div>
            <button className="file" onClick={() => openModal("open")}>
              <I n="lock" />
              <span>{filename}</span>
              <I n="swap" />
            </button>
          </div>
        )}
        <main id="review">
          {scene === "empty" ? (
            <section className="wide">
              <div className="kicker">{book.rows.length} rows scanned</div>
              <h1>
                No matching <em>title endings.</em>
              </h1>
              <p>
                This check looks for 20 or more extra characters after “, Color, Size”. Your file may use a
                different naming pattern. Other catalog issues are outside this check.
              </p>
              <div className="actions">
                <button className="primary" onClick={toWorkspace}>
                  Check this catalog in full workspace
                  <I n="arrow" />
                </button>
                <button className="plain" onClick={() => openModal("open")}>
                  Open another file
                </button>
              </div>
            </section>
          ) : scene === "group" ? (
            group()
          ) : scene === "changes" ? (
            changes()
          ) : scene === "verify" ? (
            verify()
          ) : (
            <div className="spread">
              {figure()}
              <section className="decision" key={scene}>
                {scene === "item" ? item() : scene === "edit" ? edit() : proof()}
              </section>
            </div>
          )}
        </main>
        {!demo && (
          <footer>
            <span>
              <I n="lock" />
              Local only · Reloading clears decisions
            </span>
            <div className="links">
              <a href="https://github.com/samalbanese/catalog-health" target="_blank" rel="noopener">
                Source on GitHub
              </a>
              <a
                href="https://slippeddecimal.samalbanese.com/"
                target={real || handled ? "_blank" : undefined}
                rel="noopener"
              >
                Check a Shopify shop
              </a>
              <a href="?audit" target={real || handled ? "_blank" : undefined} rel="noopener">
                Work with Sam Albanese
              </a>
              <a href="?verify" target={real || handled ? "_blank" : undefined} rel="noopener">
                Resume a saved repair check
              </a>
              <a href="?replay" target={real || handled ? "_blank" : undefined} rel="noopener">
                Trace a repair
              </a>
            </div>
            <span>
              {real ? "Private CSV" : "Sample data"} &nbsp; / &nbsp; {file.rows.length} rows
            </span>
          </footer>
        )}
      </div>
      {demo && (
        <div className="player">
          <div className="progress">
            <i style={{ width: (time / shotEnd) * 100 + "%" }} />
          </div>
          <div className="shell">
            <button
              aria-label={time === shotEnd ? "Replay" : paused ? "Resume" : "Pause"}
              onClick={() => (time === shotEnd ? watch() : setPaused(!paused))}
            >
              <I n={time === shotEnd ? "undo" : paused ? "play" : "pause"} />
            </button>
            <strong>{labels[Math.min(shot, 5)]}</strong>
            <button onClick={() => setTime(-1)}>
              {time === shotEnd ? "Try it" : "Exit"}
              <I n="x" />
            </button>
          </div>
        </div>
      )}
      <dialog
        aria-label={dialog === "hold" ? "Hold decision" : "Open catalog file"}
        ref={popup}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) setDialog("");
        }}
      >
        <div className="between">
          <div className="kicker">{dialog === "hold" ? "Manual review" : "Local files only"}</div>
          <button className="plain" disabled={busy} aria-label="Close" onClick={() => setDialog("")}>
            <I n="x" />
          </button>
        </div>
        {dialog === "hold" ? (
          <>
            <h2>Keep the original title</h2>
            <p>Leave a reason for the person reviewing the decision log.</p>
            <textarea aria-label="Reason for hold" value={note} onChange={(e) => setNote(e.target.value)} />
            <button
              className="primary"
              disabled={!note.trim()}
              onClick={() => decide({ reason: note.trim() })}
            >
              Confirm hold
            </button>
          </>
        ) : (
          <>
            <h2>{dialog === "check" ? "Compare a second export" : "Check a catalog"}</h2>
            <p>
              {dialog === "check"
                ? "Include SKU, title and any original product IDs to confirm matches."
                : "Find titles with at least 20 extra characters after “, Color, Size”. Use a UTF-8 CSV with these headers."}
            </p>
            {dialog !== "check" && (
              <>
                <div className="code">item_sku, item_name, brand_name, parent_sku, color_name, size_name</div>
                <button className="hint" onClick={() => downloadText("Westbrook.csv", raw, "text/csv")}>
                  <I n="down" />
                  Download sample CSV
                </button>
              </>
            )}
            <p className="mini">
              Up to 5 MB and 5,000 rows. Processing stays in this tab. Exported CSVs escape formula-like
              cells.
            </p>
            {handled > 0 && dialog !== "check" && (
              <p className="alert">
                Opening a catalog replaces the current review. Download your changes first.
              </p>
            )}
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            <p className="mini">
              For XLSX, TSV, custom columns or larger files, use the{" "}
              <a href="?workspace" target={handled || real ? "_blank" : undefined} rel="noopener">
                full workspace
              </a>
              .
            </p>
            <div className="actions">
              <button
                className="primary"
                disabled={busy}
                onClick={() => document.getElementById("fileIn")?.click()}
              >
                <I n="up" />
                {busy ? "Checking…" : "Choose CSV"}
              </button>
              {dialog !== "check" && (
                <button
                  className="plain"
                  disabled={busy}
                  onClick={() => install(sample, demoCases, "Westbrook sample")}
                >
                  {real ? "Use sample" : "Reset sample"}
                </button>
              )}
            </div>
            <input
              type="file"
              id="fileIn"
              hidden
              accept=".csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void load(f, dialog === "check");
              }}
            />
          </>
        )}
      </dialog>
    </div>
  );
}
