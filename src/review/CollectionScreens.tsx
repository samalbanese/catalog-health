import { downloadText } from "../sample";
import type { Change } from "../repairs";
import {
  exportFile,
  exportLog,
  observe,
  record,
  review,
  type Case,
  type Decisions,
  type FileData,
  type Ledger,
} from "./engine";
import { charCount, productNameOf } from "./helpers";
import { ReviewIcon } from "./icons";
import { ProductArt, StatusPill } from "./ProductFigure";

export function EmptyScanView({
  rowCount,
  onToWorkspace,
  onOpenFile,
}: {
  rowCount: number;
  onToWorkspace: () => void;
  onOpenFile: () => void;
}) {
  return (
    <section className="wide">
      <div className="kicker">{rowCount} rows scanned</div>
      <h1>
        No matching <em>title endings.</em>
      </h1>
      <p>
        This check looks for 20 or more extra characters after “, Color, Size”. Your file may use a different
        naming pattern. Other catalog issues are outside this check.
      </p>
      <div className="actions">
        <button type="button" className="primary" onClick={onToWorkspace}>
          Check this catalog in full workspace
          <ReviewIcon name="arrow" />
        </button>
        <button type="button" className="plain" onClick={onOpenFile}>
          Open another file
        </button>
      </div>
    </section>
  );
}

interface FlaggedListProps {
  book: FileData;
  visible: Case[];
  selected: Case;
  decisions: Decisions;
  handledCount: number;
  openCount: number;
  isCustom: boolean;
  isDemo: boolean;
  patternOnly: boolean;
  onShowAll: () => void;
  onChoose: (index: number) => void;
  onViewChanges: () => void;
}

export function FlaggedListView({
  book,
  visible,
  selected,
  decisions,
  handledCount,
  openCount,
  isCustom,
  isDemo,
  patternOnly,
  onShowAll,
  onChoose,
  onViewChanges,
}: FlaggedListProps) {
  const matches = patternOnly && !isDemo ? visible.filter((c) => c.extra === selected.extra) : visible;
  const matchingKeys = selected.others;
  const allShareWording = matchingKeys.length === matches.length && matchingKeys.length > 1;

  return (
    <section className="wide">
      <div className="kicker">
        {book.rows.length} rows checked · {matches.length} flagged
      </div>
      <h1>
        {allShareWording ? (
          <>
            Same paragraph.{" "}
            <em>
              {matchingKeys.length === 3 ? "Three" : matchingKeys.length} {isCustom ? "titles" : "products"}.
            </em>
          </>
        ) : (
          <>
            Titles with <em>extra wording.</em>
          </>
        )}
      </h1>
      {allShareWording ? (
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
        <button type="button" className="hint" onClick={onShowAll}>
          Show all {visible.length} titles
        </button>
      )}
      <div className="matchlist">
        {matches.map((item) => (
          <button
            type="button"
            className="match"
            key={item.row.rowNumber}
            onClick={() => onChoose(visible.indexOf(item))}
          >
            <div className={`thumb p${item.row.rowNumber}`}>
              <ProductArt isCustom={isCustom} item={item} />
            </div>
            <div className="grow">
              <strong>{productNameOf(item)}</strong>
              <span>
                {item.row.fields.color_name} · {item.row.fields.size_name} &nbsp; / &nbsp; Row{" "}
                {item.row.rowNumber}
              </span>
              {!allShareWording && (
                <small>
                  {item.others.length > 1 ? `${item.others.length} matching endings · ` : ""}
                  {item.extra.slice(0, 60)}
                </small>
              )}
            </div>
            <StatusPill item={item} decisions={decisions} />
            <ReviewIcon name="arrow" />
          </button>
        ))}
      </div>
      <div className="actions">
        <button type="button" className="primary" onClick={onViewChanges}>
          View changes ({handledCount})
          <ReviewIcon name="arrow" />
        </button>
        {openCount > 0 && (
          <button
            type="button"
            className="plain"
            onClick={() => onChoose(visible.findIndex((item) => !decisions[item.row.rowNumber]))}
          >
            Next undecided title
          </button>
        )}
      </div>
    </section>
  );
}

interface ChangesSummaryProps {
  file: FileData;
  cases: Case[];
  visible: Case[];
  decisions: Decisions;
  approved: Change[];
  handledCount: number;
  openCount: number;
  ledger: Ledger | null;
  isCustom: boolean;
  onChoose: (index: number) => void;
  onOpenList: () => void;
  onToWorkspace: () => void;
  onOpenCompare: () => void;
  onTryFollowUp: (sku: string) => void;
}

export function ChangesSummaryView({
  file,
  cases,
  visible,
  decisions,
  approved,
  handledCount,
  openCount,
  ledger,
  isCustom,
  onChoose,
  onOpenList,
  onToWorkspace,
  onOpenCompare,
  onTryFollowUp,
}: ChangesSummaryProps) {
  return (
    <section className="wide">
      <div className="kicker">Local changes · {file.rows.length} rows</div>
      <h1>
        {approved.length} approved. <em>{handledCount - approved.length} on hold.</em>
      </h1>
      <p>
        {openCount ? `${openCount} still to review. ` : ""}Only approved titles change in the exported copy.
        Your source file stays intact.
      </p>
      {visible
        .filter((item) => decisions[item.row.rowNumber])
        .map((item) => (
          <button
            type="button"
            className="record"
            key={item.row.rowNumber}
            onClick={() => onChoose(cases.indexOf(item))}
          >
            <div className="grow">
              <strong>
                {productNameOf(item)} · {item.row.fields.size_name}
              </strong>
              <span>{decisions[item.row.rowNumber].after || decisions[item.row.rowNumber].reason}</span>
            </div>
            <StatusPill item={item} decisions={decisions} />
            <ReviewIcon name="arrow" />
          </button>
        ))}

      <div className="actions">
        {approved.length > 0 && (
          <button
            type="button"
            className="primary"
            onClick={() =>
              downloadText("reviewed-catalog.csv", exportFile(file, cases, decisions), "text/csv")
            }
          >
            <ReviewIcon name="down" />
            Reviewed CSV
          </button>
        )}
        {handledCount > 0 && (
          <button
            type="button"
            className="secondary"
            onClick={() => downloadText("title-decisions.csv", exportLog(cases, decisions), "text/csv")}
          >
            <ReviewIcon name="down" />
            Decision log
          </button>
        )}
        <button type="button" className="plain" onClick={onOpenList}>
          Review list
        </button>
      </div>

      <div className="handoff">
        <button type="button" className="secondary" onClick={onToWorkspace}>
          Open {approved.length ? "reviewed copy" : "catalog"} in full workspace
          <ReviewIcon name="arrow" />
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
            Compare a second export by SKU and product ID where available. Save a private check file for later
            use in Studio’s Verify repairs view.
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={onOpenCompare}>
              <ReviewIcon name="up" />
              Compare CSV
            </button>
            <button
              type="button"
              className="plain"
              onClick={() => downloadText("title-check.json", JSON.stringify(ledger), "application/json")}
            >
              Save check file
            </button>
            {!isCustom && (
              <button type="button" className="plain" onClick={() => onTryFollowUp(ledger.repairs[0].sku)}>
                Try a sample follow-up
                <ReviewIcon name="arrow" />
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

interface FollowUpProps {
  ledger: Ledger;
  comparisonFile: FileData | null;
  comparisonName: string;
  followUpSku: string;
  mode: string;
  onModeChange: (mode: string) => void;
  onBackToChanges: () => void;
  onOpenCompare: () => void;
}

export function FollowUpView({
  ledger,
  comparisonFile,
  comparisonName,
  followUpSku,
  mode,
  onModeChange,
  onBackToChanges,
  onOpenCompare,
}: FollowUpProps) {
  const base = { ...ledger, created: Date.now() - 8 * 86400000 };
  const previous = record(base, {
    at: base.created + 1000,
    feeds: { Channel: base.repairs.map((repair) => repair.after) },
  });
  const approvedValues = base.repairs.map((repair) => repair.after);
  const laterValues = base.repairs.map((repair) =>
    repair.sku === followUpSku && mode !== "clean" ? repair.before : repair.after,
  );
  const latest = comparisonFile
    ? record(ledger, {
        at: Date.now(),
        feeds: { Channel: observe(ledger, comparisonFile.rows, comparisonFile.mapping) },
      })
    : record(previous, {
        at: base.created + 7 * 86400000,
        feeds:
          mode === "one"
            ? { Channel: laterValues }
            : { Supplier: approvedValues, Transformation: laterValues, Channel: laterValues },
      });
  const results = review(latest);

  return (
    <section className="wide">
      <div className="kicker">
        {comparisonFile ? `File comparison · ${comparisonName}` : "Simulated follow-up · One week later"}
      </div>
      <h1>
        {comparisonFile ? (
          <>
            {results.filter((item) => item.status === "Matched").length} of {results.length} titles{" "}
            <em>match.</em>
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

      {!comparisonFile ? (
        <>
          <div className="switch">
            {[
              ["all", "All three files"],
              ["one", "Channel only"],
              ["clean", "Clean run"],
            ].map(([key, label]) => (
              <button type="button" key={key} aria-pressed={mode === key} onClick={() => onModeChange(key)}>
                {label}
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

      {results.map((entry) => (
        <div className="observation" key={entry.repair.sku}>
          <div className="between">
            <strong>{entry.repair.sku}</strong>
            <span className={`pill ${entry.status === "Matched" ? "good" : "warn"}`}>
              {entry.reopened ? "Reopened" : entry.status}
            </span>
          </div>
          {!comparisonFile && (
            <div className="flow">
              {entry.readings.map((value, index) => (
                <div
                  key={index}
                  className={
                    typeof value !== "string" ? "" : value === entry.repair.after ? "matched" : "changed"
                  }
                >
                  <div className="meta">{["Supplier", "After formatting", "Channel"][index]}</div>
                  <b>{typeof value === "string" ? `${charCount(value)} characters` : "No file"}</b>
                  {typeof value === "string" && (
                    <span>{value === entry.repair.after ? "Approved title" : "Original title"}</span>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="mini">Approved · {entry.repair.after}</div>
          <div className="observed">
            Observed · {typeof entry.readings[2] === "string" ? entry.readings[2] : entry.readings[2]?.gap}
          </div>
        </div>
      ))}

      <div className="actions">
        <button type="button" className="primary" onClick={onBackToChanges}>
          <ReviewIcon name="back" />
          Changes
        </button>
        <button type="button" className="plain" onClick={onOpenCompare}>
          Compare another CSV
        </button>
      </div>
    </section>
  );
}
