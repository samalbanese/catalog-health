import { useEffect, useState } from "react";
import rawSampleCsv from "../../samples/westbrook-catalog.csv?raw";
import { Workspace } from "../Workspace";
import { edits, exportFile, parse, scan, start, type Case, type Decisions, type FileData } from "./engine";
import { ChangesSummaryView, EmptyScanView, FlaggedListView, FollowUpView } from "./CollectionScreens";
import { DemoPlayer } from "./DemoPlayer";
import { DEMO_END_MS, DEMO_SHOTS } from "./helpers";
import { ReviewIcon } from "./icons";
import { EditTitleView, ItemComparisonView, SupportingProofView } from "./ItemScreens";
import { ProductFigure } from "./ProductFigure";
import { ReviewDialog, type DialogMode } from "./ReviewDialog";
import homeStyles from "./screen.css?inline";

const sampleData = parse(rawSampleCsv);
const sampleCases = scan(sampleData);

type ViewPage = "item" | "proof" | "edit" | "group" | "changes" | "verify" | "empty";

export function TitleReview() {
  const [workspaceSnapshot, setWorkspaceSnapshot] = useState<File | null>(null);
  const [patternOnly, setPatternOnly] = useState(false);
  const [file, setFile] = useState<FileData>(sampleData);
  const [cases, setCases] = useState<Case[]>(sampleCases);
  const [filename, setFilename] = useState("Westbrook sample");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [page, setPage] = useState<ViewPage>("item");
  const [pickedRowNumber, setPickedRowNumber] = useState(0);
  const [decisions, setDecisions] = useState<Decisions>({});
  const [draft, setDraft] = useState("");
  const [keptPhrases, setKeptPhrases] = useState<string[]>([]);
  const [manualEdit, setManualEdit] = useState(false);
  const [holdNote, setHoldNote] = useState("");
  const [dialogMode, setDialogMode] = useState<DialogMode>("");
  const [error, setError] = useState("");
  const [comparisonFile, setComparisonFile] = useState<FileData | null>(null);
  const [comparisonName, setComparisonName] = useState("");
  const [followUpMode, setFollowUpMode] = useState("all");
  const [followUpSku, setFollowUpSku] = useState("");
  const [busy, setBusy] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(-1);
  const [paused, setPaused] = useState(false);

  const isCustomFile = file !== sampleData;
  const isDemo = elapsedMs >= 0;
  const shotIndex = DEMO_SHOTS.filter((timestamp) => elapsedMs >= timestamp).length - 1;
  const visibleCases = isDemo ? sampleCases : cases;
  const activeBook = isDemo ? sampleData : file;
  const selected = visibleCases[isDemo ? 0 : selectedIndex];
  const showCustomView = !isDemo && isCustomFile;
  const scene: ViewPage = isDemo
    ? (["item", "item", "proof", "edit", "item", "group", "group"][shotIndex] as ViewPage)
    : page;
  const activeDecisions: Decisions = isDemo
    ? shotIndex >= 4
      ? { 64: { after: sampleCases[0].base } }
      : {}
    : decisions;

  const approved = edits(activeBook, visibleCases, activeDecisions);
  const handledCount = Object.keys(activeDecisions).length;
  const openCount = visibleCases.length - handledCount;
  const ledger = approved.length ? start("Title review", approved, activeBook.rows) : null;

  const focusRow = selected?.row;
  const targetRowNumber = focusRow?.rowNumber;
  const family = selected
    ? [...selected.support, focusRow]
        .filter((row) => row.fields.color_name === focusRow.fields.color_name)
        .sort((a, b) => a.rowNumber - b.rowNumber)
    : [];
  const activeRow =
    family.find((row) => row.rowNumber === (isDemo ? (shotIndex === 0 ? 65 : 64) : pickedRowNumber)) ||
    focusRow;

  useEffect(() => {
    document.title = "Marketplace Operations Studio | Catalog review by Sam Albanese";
  }, []);

  useEffect(() => {
    if (!isDemo || paused) return;
    const startAt = performance.now() - elapsedMs;
    const timer = setInterval(() => {
      const next = Math.min(DEMO_END_MS, performance.now() - startAt);
      setElapsedMs(next);
      if (next === DEMO_END_MS) setPaused(true);
    }, 75);
    return () => clearInterval(timer);
  }, [isDemo, paused]);

  useEffect(() => {
    if (!isDemo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setElapsedMs(-1);
      if (e.code === "Space" && e.target === document.body) {
        e.preventDefault();
        setPaused((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDemo]);

  useEffect(() => {
    if (!isCustomFile || (!handledCount && page !== "edit")) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isCustomFile, handledCount, page]);

  function navigate(nextPage: ViewPage) {
    setPatternOnly(false);
    setPage(nextPage);
    setPickedRowNumber(0);
    setError("");
    setDialogMode("");
    window.scrollTo(0, 0);
  }

  function chooseCase(index: number) {
    setSelectedIndex(index);
    setKeptPhrases([]);
    setManualEdit(false);
    setDraft(cases[index].base);
    setHoldNote("");
    navigate("item");
  }

  function beginEdit() {
    setDraft(selected.base);
    setManualEdit(false);
    setKeptPhrases([]);
    navigate("edit");
  }

  function openDialog(mode: DialogMode) {
    setError("");
    setDialogMode(mode);
  }

  function recordDecision(decision?: { after?: string; reason?: string }) {
    const next = { ...decisions };
    if (decision) next[targetRowNumber] = decision;
    else delete next[targetRowNumber];
    setDecisions(next);
    setComparisonFile(null);
    setHoldNote("");
    navigate("item");
  }

  function installCatalog(data: FileData, nextCases: Case[], name: string) {
    setFile(data);
    setCases(nextCases);
    setFilename(name);
    setSelectedIndex(0);
    setDecisions({});
    setComparisonFile(null);
    setHoldNote("");
    navigate(nextCases.length ? "item" : "empty");
  }

  async function loadCsvFile(selectedFile: File, isFollowUp: boolean) {
    setBusy(true);
    setError("");
    try {
      if (selectedFile.size > 5_000_000) throw Error("Choose a file up to 5 MB.");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await selectedFile.arrayBuffer());
      const parsed = parse(text, isFollowUp);
      if (isFollowUp) {
        setComparisonFile(parsed);
        setComparisonName(selectedFile.name);
        navigate("verify");
      } else {
        installCatalog(parsed, scan(parsed), selectedFile.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check the file and try again.");
    } finally {
      setBusy(false);
    }
  }

  function startDemo() {
    setPaused(false);
    setElapsedMs(0);
    window.scrollTo(0, 0);
  }

  function openFollowUp(sku: string) {
    if (showCustomView) {
      openDialog("check");
      return;
    }
    setComparisonFile(null);
    setFollowUpSku(sku);
    setFollowUpMode("all");
    navigate("verify");
  }

  function openInWorkspace() {
    setDialogMode("");
    setWorkspaceSnapshot(
      new File([exportFile(file, cases, decisions)], "title-review-copy.csv", { type: "text/csv" }),
    );
    window.scrollTo(0, 0);
  }

  function toggleExtraPhrase(phrase: string, extras: string[]) {
    const next = keptPhrases.includes(phrase)
      ? keptPhrases.filter((item) => item !== phrase)
      : [...keptPhrases, phrase];
    setKeptPhrases(next);
    const suffix = next.length ? " with " + extras.filter((item) => next.includes(item)).join(", ") : "";
    setDraft(selected.base + suffix);
  }

  if (workspaceSnapshot) {
    return (
      <Workspace
        initialFile={workspaceSnapshot}
        onReturn={() => {
          setWorkspaceSnapshot(null);
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  const activeTab = scene === "group" ? "group" : ["changes", "verify"].includes(scene) ? "changes" : "item";
  const openExternalTarget = isCustomFile || handledCount ? "_blank" : undefined;

  return (
    <div data-beat={isDemo ? Math.min(5, shotIndex) : undefined} className={isDemo ? "app playing" : "app"}>
      <style>{homeStyles}</style>
      <header>
        <div className="shell">
          <button
            type="button"
            className="brand"
            disabled={isDemo}
            onClick={() => navigate(cases.length ? "item" : "empty")}
          >
            <div className="logo" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <div>
              Marketplace <span>Operations Studio</span>
            </div>
          </button>

          {!isDemo ? (
            <nav aria-label="Studio">
              <a className="navbtn desk" href="?workspace" target={openExternalTarget} rel="noopener">
                Full workspace <ReviewIcon name="arrow" />
              </a>
              <button type="button" className="navbtn" onClick={startDemo}>
                <ReviewIcon name="play" />
                Watch demo <span aria-hidden="true">23s</span>
              </button>
              <button type="button" className="navbtn load" onClick={() => openDialog("open")}>
                <ReviewIcon name="up" />
                Open CSV
              </button>
            </nav>
          ) : (
            <div className="onair">
              Sample data <span>{Math.min(6, shotIndex + 1)} / 6</span>
            </div>
          )}
        </div>
      </header>

      <div className="shell body" {...(isDemo ? { inert: "" } : {})}>
        {!isDemo && (
          <div className="tabs">
            <div className="switch">
              {visibleCases.length > 0 &&
                [
                  ["item", "Title review"],
                  ["group", `Flagged (${visibleCases.length})`],
                  ["changes", `Changes (${handledCount})`],
                ].map(([key, label]) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={activeTab === key}
                    onClick={() => navigate(key as ViewPage)}
                  >
                    {label}
                  </button>
                ))}
            </div>
            <button type="button" className="file" onClick={() => openDialog("open")}>
              <ReviewIcon name="lock" />
              <span>{filename}</span>
              <ReviewIcon name="swap" />
            </button>
          </div>
        )}

        <main id="review">
          {scene === "empty" ? (
            <EmptyScanView
              rowCount={activeBook.rows.length}
              onToWorkspace={openInWorkspace}
              onOpenFile={() => openDialog("open")}
            />
          ) : scene === "group" ? (
            <FlaggedListView
              book={activeBook}
              visible={visibleCases}
              selected={selected}
              decisions={activeDecisions}
              handledCount={handledCount}
              openCount={openCount}
              isCustom={showCustomView}
              isDemo={isDemo}
              patternOnly={patternOnly}
              onShowAll={() => setPatternOnly(false)}
              onChoose={chooseCase}
              onViewChanges={() => navigate("changes")}
            />
          ) : scene === "changes" ? (
            <ChangesSummaryView
              file={file}
              cases={cases}
              visible={visibleCases}
              decisions={activeDecisions}
              approved={approved}
              handledCount={handledCount}
              openCount={openCount}
              ledger={ledger}
              isCustom={showCustomView}
              onChoose={chooseCase}
              onOpenList={() => navigate("group")}
              onToWorkspace={openInWorkspace}
              onOpenCompare={() => openDialog("check")}
              onTryFollowUp={openFollowUp}
            />
          ) : scene === "verify" && ledger ? (
            <FollowUpView
              ledger={ledger}
              comparisonFile={comparisonFile}
              comparisonName={comparisonName}
              followUpSku={followUpSku}
              mode={followUpMode}
              onModeChange={setFollowUpMode}
              onBackToChanges={() => navigate("changes")}
              onOpenCompare={() => openDialog("check")}
            />
          ) : (
            <div className="spread">
              <ProductFigure
                item={selected}
                activeRow={activeRow}
                family={family}
                isCustom={showCustomView}
                showSizePicker={scene === "item"}
                onSelectSize={setPickedRowNumber}
              />
              <section className="decision" key={scene}>
                {scene === "item" ? (
                  <ItemComparisonView
                    selected={selected}
                    family={family}
                    activeRow={activeRow}
                    decision={activeDecisions[targetRowNumber]}
                    openCount={openCount}
                    isCustom={showCustomView}
                    isDemo={isDemo}
                    onSelectSize={setPickedRowNumber}
                    onCompare={() => navigate("proof")}
                    onPreviewEdit={beginEdit}
                    onUndo={() => recordDecision()}
                    onHold={(reason) => {
                      setHoldNote(reason);
                      openDialog("hold");
                    }}
                    onOpenList={(onlyMatching) => {
                      navigate("group");
                      setPatternOnly(onlyMatching);
                    }}
                    onOpenChanges={() => navigate("changes")}
                    onFollowUp={openFollowUp}
                  />
                ) : scene === "edit" ? (
                  <EditTitleView
                    selected={selected}
                    draft={draft}
                    kept={keptPhrases}
                    manual={manualEdit}
                    isDemo={isDemo}
                    onDraftChange={setDraft}
                    onTogglePhrase={toggleExtraPhrase}
                    onSetManual={setManualEdit}
                    onResetDraft={beginEdit}
                    onApprove={(nextTitle) => recordDecision({ after: nextTitle })}
                    onHold={() => {
                      setHoldNote("Check product details");
                      openDialog("hold");
                    }}
                    onCancel={() => navigate("item")}
                  />
                ) : (
                  <SupportingProofView
                    selected={selected}
                    onPreviewEdit={beginEdit}
                    onBack={() => navigate("item")}
                  />
                )}
              </section>
            </div>
          )}
        </main>

        {!isDemo && (
          <footer>
            <span>
              <ReviewIcon name="lock" />
              Local only · Reloading clears decisions
            </span>
            <div className="links">
              <a href="https://github.com/samalbanese/catalog-health" target="_blank" rel="noopener">
                Source on GitHub
              </a>
              <a href="https://slippeddecimal.samalbanese.com/" target={openExternalTarget} rel="noopener">
                Check a Shopify shop
              </a>
              <a href="?audit" target={openExternalTarget} rel="noopener">
                Sample audit &amp; about Sam
              </a>
              <a href="?verify" target={openExternalTarget} rel="noopener">
                Resume a saved repair check
              </a>
              <a href="?replay" target={openExternalTarget} rel="noopener">
                Trace a repair
              </a>
            </div>
            <span>
              {isCustomFile ? "Private CSV" : "Sample data"} &nbsp; / &nbsp; {file.rows.length} rows
            </span>
          </footer>
        )}
      </div>

      {isDemo && (
        <DemoPlayer
          elapsedMs={elapsedMs}
          shotIndex={shotIndex}
          paused={paused}
          onTogglePause={() => (elapsedMs === DEMO_END_MS ? startDemo() : setPaused((prev) => !prev))}
          onExit={() => setElapsedMs(-1)}
        />
      )}

      <ReviewDialog
        mode={dialogMode}
        busy={busy}
        error={error}
        note={holdNote}
        handledCount={handledCount}
        isCustomFile={isCustomFile}
        sampleCsv={rawSampleCsv}
        onNoteChange={setHoldNote}
        onClose={() => setDialogMode("")}
        onConfirmHold={() => recordDecision({ reason: holdNote.trim() })}
        onLoadFile={(selectedFile, isFollowUp) => void loadCsvFile(selectedFile, isFollowUp)}
        onResetSample={() => installCatalog(sampleData, sampleCases, "Westbrook sample")}
      />
    </div>
  );
}
