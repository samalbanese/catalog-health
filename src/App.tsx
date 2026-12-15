import { Consulting } from "./ui/Consulting";
import { baseline, type Baseline } from "./audit";
import { Studio } from "./ui/Studio";
import { Verification } from "./ui/Verification";
import type { Change } from "./repairs";
import { useEffect, useMemo, useRef, useState } from "react";
import { exampleRules, type Issue, type RuleSet, type Severity } from "@samalbanese/catalog-rules";
import { createChecker } from "./parse/client";
import type { Mapping } from "./parse/headers";
import { fixListCsv } from "./export";
import { downloadText, sampleFile } from "./sample";
import { Intro } from "./ui/Intro";
import { MappingStep } from "./ui/MappingStep";
import { Summary } from "./ui/Summary";
import { ALL_FILTERS, Filters, type FilterState } from "./ui/Filters";
import { FamilyList, type FamilyGroup } from "./ui/FamilyList";
import { HowItChecks } from "./ui/HowItChecks";
import { SEVERITY_RANK } from "./ui/labels";
import type { Checked, Loaded } from "./ui/types";

type Phase =
  | { kind: "idle" }
  | { kind: "working"; message: string }
  | { kind: "mapping"; loaded: Loaded; fileName: string }
  | { kind: "results" }
  | { kind: "error"; message: string };

interface Result {
  original: Baseline;
  fileName: string;
  mapping: Mapping;
  checked: Checked;
  /** Reading and parsing the file, measured in the worker. */
  parseMs: number;
}

export function App({ initialFile, onReturn }: { initialFile?: File; onReturn?: () => void }) {
  const auditFirst =
    new URLSearchParams(location.search).has("audit") || !!document.querySelector('meta[name="studio-film"]');
  const checker = useRef<ReturnType<typeof createChecker> | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [rules, setRules] = useState<RuleSet>(exampleRules);
  const [result, setResult] = useState<Result | null>(null);
  const [filters, setFilters] = useState<FilterState>(ALL_FILTERS);
  const [history, setHistory] = useState<Change[][]>([]);
  const [future, setFuture] = useState<Change[][]>([]);
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [unsavedChecks, setUnsavedChecks] = useState(false);
  useEffect(() => {
    if (!dirty && !history.length) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, history.length]);
  const [failure, setFailure] = useState("");
  async function update(next: Change[][], redo: Change[][]) {
    if (!result || pending) return;
    const id = ++request.current;
    setPending(true);
    setFailure("");
    try {
      const checked = await getChecker().check(result.mapping, rulesNow.current, next.flat());
      if (id !== request.current) return;
      setHistory(next);
      setFuture(redo);
      setResult({ ...result, checked });
    } catch {
      if (id === request.current)
        setFailure("Could not recheck this edit. Your previous version is still active.");
    } finally {
      if (id === request.current) setPending(false);
    }
  }
  async function exportCopy() {
    if (!result || pending) return;
    const id = request.current;
    setPending(true);
    setFailure("");
    try {
      const text = await getChecker().exportCsv(history.flat());
      if (id === request.current)
        downloadText(result.fileName.replace(/\.[^.]+$/, "") + "-reviewed.csv", text, "text/csv");
    } catch {
      if (id === request.current) setFailure("Export failed. Try again with a smaller file.");
    } finally {
      if (id === request.current) setPending(false);
    }
  }
  const heading = useRef<HTMLDivElement>(null);
  // Each load, check, and reset takes a new number; a reply that arrives after a newer request
  // started is dropped, so starting over never brings back an old result.
  const request = useRef(0);
  // The rules a check should use, read when it starts rather than when the file was chosen.
  const rulesNow = useRef(rules);

  useEffect(() => {
    if (initialFile) void openFile(initialFile);
    return () => {
      request.current++;
      checker.current?.dispose();
      checker.current = null;
    };
  }, [initialFile]);

  function getChecker() {
    checker.current ??= createChecker();
    return checker.current;
  }

  const demo = useRef(false);
  async function openFile(file: File, jacket = false) {
    demo.current = jacket;
    const id = ++request.current;
    setHistory([]);
    setFuture([]);
    setFailure("");
    setPending(false);
    setResult(null);
    setPhase({ kind: "working", message: `Reading ${file.name}` });
    try {
      const loaded = await getChecker().load(file);
      if (id !== request.current) return;
      if (loaded.rowCount === 0) throw new Error("This file has no product rows under its header row.");
      if (loaded.detection.confident) await runCheck(file.name, loaded.detection.mapping, loaded.parseMs);
      else setPhase({ kind: "mapping", loaded, fileName: file.name });
    } catch (e) {
      if (id === request.current) setPhase({ kind: "error", message: (e as Error).message });
    }
  }

  async function runCheck(fileName: string, mapping: Mapping, parseMs: number) {
    const id = ++request.current;
    setPhase({ kind: "working", message: `Checking ${fileName}` });
    try {
      const used = rulesNow.current;
      const checked = await getChecker().check(mapping, used, history.flat());
      if (id !== request.current) return;
      const original = baseline(
        history.length ? (await getChecker().check(mapping, used)).report : checked.report,
      );
      if (id !== request.current) return;
      // Rules applied while this check ran: check again so the report matches the editor.
      if (used !== rulesNow.current) return runCheck(fileName, mapping, parseMs);
      setResult({ fileName, mapping, checked, parseMs, original });
      setFilters(ALL_FILTERS);
      setPhase({ kind: "results" });
      requestAnimationFrame(() => {
        if (demo.current) {
          const el = heading.current?.querySelector<HTMLElement>(".quality h3");
          el?.focus();
          el?.scrollIntoView({ block: "start" });
        } else heading.current?.querySelector("h1")?.focus();
      });
    } catch (e) {
      if (id === request.current) setPhase({ kind: "error", message: (e as Error).message });
    }
  }

  function applyRules(next: RuleSet) {
    if (unsavedChecks && !window.confirm("Discard unsaved verification history and change rules?")) return;
    if (dirty && !window.confirm("Discard pending edits and change rules?")) return;
    setPending(false);
    rulesNow.current = next;
    setRules(next);
    // A file still loading has no result yet; its check reads the new rules when it starts.
    if (result) void runCheck(result.fileName, result.mapping, result.parseMs);
  }

  function reset() {
    if (unsavedChecks && !window.confirm("Discard unsaved verification history and close this catalog?"))
      return;
    if (dirty && !window.confirm("Discard pending edits and close this catalog?")) return;
    request.current++;
    setPending(false);
    setHistory([]);
    setFuture([]);
    setResult(null);
    setPhase({ kind: "idle" });
    // The control that started over is gone; put focus on the start screen's heading.
    requestAnimationFrame(() => document.getElementById("intro-title")?.focus());
  }

  const filtered: Issue[] = useMemo(
    () =>
      result
        ? result.checked.report.issues.filter(
            (i) => filters.checks.has(i.check) && filters.severities.has(i.severity),
          )
        : [],
    [result, filters],
  );

  const groups: FamilyGroup[] = useMemo(() => {
    if (!result) return [];
    const byFamily = new Map<string, Issue[]>();
    for (const i of filtered) {
      const list = byFamily.get(i.family);
      if (list === undefined) byFamily.set(i.family, [i]);
      else list.push(i);
    }
    const out: FamilyGroup[] = [];
    result.checked.report.families.forEach((family) => {
      const issues = byFamily.get(family.key);
      if (!issues) return;
      const worst = issues.reduce<Severity>(
        (w, i) => (SEVERITY_RANK[i.severity] < SEVERITY_RANK[w] ? i.severity : w),
        "tidy",
      );
      out.push({ family, issues, worst });
    });
    return out.sort(
      (a, b) => SEVERITY_RANK[a.worst] - SEVERITY_RANK[b.worst] || b.issues.length - a.issues.length,
    );
  }, [result, filtered]);

  const busy = phase.kind === "working";
  const showResults = phase.kind === "results" && result;
  if (new URLSearchParams(location.search).has("verify"))
    return (
      <main id="main">
        <a href={location.pathname}>Back to Studio</a>
        <h1>Repair history</h1>
        <Verification rows={[]} history={[]} standalone />
      </main>
    );

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="mast">
        <a className="mark" href="/" onClick={(e) => (e.preventDefault(), reset())}>
          Marketplace Operations Studio
        </a>
        <nav aria-label="Page">
          {onReturn ? (
            <button
              className="link"
              onClick={() => {
                if (
                  (dirty || unsavedChecks || history.length) &&
                  !window.confirm("Return to title review and discard unsaved workspace changes?")
                )
                  return;
                onReturn();
              }}
            >
              Back to title review
            </button>
          ) : (
            <a href={location.pathname}>Title review</a>
          )}
          <span className="localFlag">Local only</span>
          <a href="#how-it-checks">How it checks</a>
          <a href="https://github.com/samalbanese/catalog-health">Source ↗</a>
        </nav>
      </header>

      <main id="main" tabIndex={-1}>
        {(phase.kind === "idle" || phase.kind === "working" || phase.kind === "error") && !showResults && (
          <>
            {" "}
            {auditFirst && <Consulting busy={busy} sample={() => openFile(sampleFile(), true)} />}
            <Intro busy={busy} onFile={openFile} onSample={() => openFile(sampleFile())} />
            {!auditFirst && <Consulting busy={busy} sample={() => openFile(sampleFile(), true)} />}
          </>
        )}

        <div className="status" role="status" aria-live="polite">
          {busy && <p className="working mono">{phase.message}…</p>}
        </div>
        {phase.kind === "error" && (
          <div className="error" role="alert">
            <p>{phase.message}</p>
            <button type="button" className="link" onClick={reset}>
              Try another file
            </button>
          </div>
        )}

        {phase.kind === "mapping" && (
          <MappingStep
            loaded={phase.loaded}
            fileName={phase.fileName}
            onRun={(mapping) => runCheck(phase.fileName, mapping, phase.loaded.parseMs)}
            onCancel={reset}
          />
        )}

        {showResults && (
          <div ref={heading} className="results">
            <Summary
              report={result.checked.report}
              fileName={result.fileName}
              checkMs={result.parseMs + result.checked.checkMs}
              exportCount={filtered.length}
              onExport={() =>
                downloadText(
                  result.fileName.replace(/\.[^.]+$/, "") + "-fix-list.csv",
                  fixListCsv(filtered),
                  "text/csv",
                )
              }
              onReset={reset}
            />
            <Studio
              onChecksChanged={setUnsavedChecks}
              jacket={demo.current}
              dirty={dirty}
              setDirty={setDirty}
              original={result.original}
              ruleLabel={rules.label}
              fileName={result.fileName}
              checked={result.checked}
              mapping={result.mapping}
              history={history}
              pending={pending}
              failure={failure}
              apply={(batch) => update([...history, batch], [])}
              undo={() => update(history.slice(0, -1), [history[history.length - 1], ...future])}
              canRedo={future.length > 0}
              redo={() => update([...history, future[0]], future.slice(1))}
              download={exportCopy}
            />
            {result.checked.report.issues.length > 0 && (
              <section className="problems" aria-labelledby="problems-title">
                <h2 id="problems-title" className="sec-title">
                  Problems by family
                </h2>
                <Filters report={result.checked.report} value={filters} onChange={setFilters} />
                <FamilyList
                  key={`${result.fileName}:${result.checked.report.issues.length}`}
                  groups={groups}
                />
              </section>
            )}
          </div>
        )}

        <HowItChecks rules={rules} onApply={applyRules} />
      </main>

      <footer className="foot mono">
        <span>Your file is read in this tab and never uploaded.</span>
        <span>MIT license · Sam Albanese</span>
      </footer>
    </>
  );
}
