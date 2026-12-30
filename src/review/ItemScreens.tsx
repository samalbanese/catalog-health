import type { Row } from "@samalbanese/catalog-rules";
import type { Case, Decision } from "./engine";
import { charCount, extractExtras } from "./helpers";
import { ReviewIcon } from "./icons";

interface ItemComparisonProps {
  selected: Case;
  family: Row[];
  activeRow: Row;
  decision: Decision | undefined;
  openCount: number;
  isCustom: boolean;
  isDemo: boolean;
  onSelectSize: (rowNumber: number) => void;
  onCompare: () => void;
  onPreviewEdit: () => void;
  onUndo: () => void;
  onHold: (reason: string) => void;
  onOpenList: (patternOnly: boolean) => void;
  onOpenChanges: () => void;
  onFollowUp: (sku: string) => void;
}

export function ItemComparisonView({
  selected,
  family,
  activeRow,
  decision,
  openCount,
  isCustom,
  isDemo,
  onSelectSize,
  onCompare,
  onPreviewEdit,
  onUndo,
  onHold,
  onOpenList,
  onOpenChanges,
  onFollowUp,
}: ItemComparisonProps) {
  const focus = selected.row;
  const fields = focus.fields;
  const isTarget = activeRow === focus;
  const after = decision?.after;
  const held = !!decision && !after;
  const hasFamily = family.length > 1;
  const displayTitle = isTarget && after ? after : activeRow.fields.item_name;
  const extraLength = charCount(selected.extra);
  const matchingKeys = selected.others;

  const scale = Math.max(
    1,
    charCount(fields.item_name),
    after ? charCount(after) : 0,
    ...family.map((row) => charCount(row.fields.item_name)),
  );

  return (
    <>
      <div className="kicker">
        {after
          ? "Approved locally"
          : held
            ? "On hold"
            : selected.reason
              ? "Needs review"
              : !isCustom && focus.rowNumber === 64
                ? "Sample catalog · Jacket titles by size"
                : "Product title comparison"}
      </div>
      <h1>
        {!isTarget ? (
          <>
            Size {activeRow.fields.size_name} has <em>{charCount(displayTitle)} characters.</em>
          </>
        ) : after ? (
          <>
            {after === selected.base ? "The titles line up." : "Title updated."}{" "}
            <em className="positive">{charCount(after)} characters.</em>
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
            Size {fields.size_name} has <em>{extraLength} extra characters.</em>
          </>
        )}
      </h1>

      {hasFamily ? (
        <div className="chart">
          {family.map((row) => {
            const value = charCount(row === focus && after ? after : row.fields.item_name);
            const barClass = row === focus ? (after ? "fixed" : "outlier") : "";
            return (
              <button
                type="button"
                key={row.rowNumber}
                aria-pressed={row === activeRow}
                aria-label={`${row.fields.size_name}, ${value} characters`}
                className={barClass}
                onClick={() => onSelectSize(row.rowNumber)}
              >
                <span>{row.fields.size_name}</span>
                <span className="track">
                  <i style={{ width: `${(value / scale) * 100}%` }} />
                </span>
                <span>{value}</span>
              </button>
            );
          })}
        </div>
      ) : selected.reason ? (
        <p>
          {selected.reason}.{" "}
          {matchingKeys.length > 1 ? `The same wording appears in ${matchingKeys.length} titles. ` : ""}
          Check the product record before removing any details.
        </p>
      ) : (
        <p>
          {selected.support.length} other titles in this family use the same product name in other colors.
        </p>
      )}

      <div className="titleBox">
        <div className="meta">
          {isTarget && after ? "Reviewed title" : "Current title"} · {activeRow.fields.size_name}
        </div>
        <div className="titleText" aria-live="polite">
          {isTarget && !after ? (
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
        {!isTarget ? (
          <button type="button" className="primary" onClick={() => onSelectSize(0)}>
            Inspect size {fields.size_name}
            <ReviewIcon name="arrow" />
          </button>
        ) : decision ? (
          <>
            <button
              type="button"
              className="primary"
              onClick={() => (openCount ? onOpenList(false) : onOpenChanges())}
            >
              {openCount ? "Review remaining titles" : "View changes"}
              <ReviewIcon name="arrow" />
            </button>
            <button type="button" className="plain" onClick={onUndo}>
              <ReviewIcon name="undo" />
              Undo
            </button>
          </>
        ) : selected.reason ? (
          <button type="button" className="primary" onClick={() => onHold(selected.reason)}>
            Hold for review
            <ReviewIcon name="pause" />
          </button>
        ) : (
          <>
            <button type="button" className="primary" onClick={onCompare}>
              Compare titles
              <ReviewIcon name="arrow" />
            </button>
            <button type="button" className="plain" onClick={onPreviewEdit}>
              Preview edit
            </button>
          </>
        )}
      </div>

      {isTarget && !decision && (
        <button type="button" className="hint" onClick={() => onOpenList(matchingKeys.length > 1)}>
          <ReviewIcon name="search" />
          {matchingKeys.length > 1
            ? `Same wording in ${matchingKeys.length - 1} other ${matchingKeys.length === 2 ? "title" : "titles"}`
            : "Review all flagged titles"}
          <ReviewIcon name="arrow" />
        </button>
      )}

      {isTarget && decision && (
        <div className="hint">
          {after ? "Only the local copy changed. The original is in your log." : decision.reason}
        </div>
      )}

      {isTarget && after && !isDemo && (
        <button type="button" className="hint followUp" onClick={() => onFollowUp(fields.item_sku)}>
          <ReviewIcon name="clock" />
          {isCustom ? "Compare with another export" : "See what happens in the next sample export"}
          <ReviewIcon name="arrow" />
        </button>
      )}
    </>
  );
}

interface SupportingProofProps {
  selected: Case;
  onPreviewEdit: () => void;
  onBack: () => void;
}

export function SupportingProofView({ selected, onPreviewEdit, onBack }: SupportingProofProps) {
  return (
    <>
      <div className="kicker">Supporting evidence</div>
      <h1>
        {selected.support.length} other titles <em>agree.</em>
      </h1>
      <p>Same brand and parent. Each title ends with its own color and size.</p>
      <div className="peers">
        {selected.support.map((row) => {
          const suffix = row.fields.color_name + ", " + row.fields.size_name;
          return (
            <div key={row.rowNumber}>
              <span className="mono">#{row.rowNumber}</span>
              <span>
                {row.fields.item_name.slice(0, -suffix.length)}
                <b>{suffix}</b>
              </span>
            </div>
          );
        })}
      </div>
      <div className="proposal">
        <div className="meta">Suggested title · {charCount(selected.base)} characters</div>
        {selected.base}
      </div>
      <div className="actions">
        <button type="button" className="primary" onClick={onPreviewEdit}>
          Preview edit
          <ReviewIcon name="arrow" />
        </button>
        <button type="button" className="plain" onClick={onBack}>
          Back
        </button>
      </div>
    </>
  );
}

interface EditTitleProps {
  selected: Case;
  draft: string;
  kept: string[];
  manual: boolean;
  isDemo: boolean;
  onDraftChange: (value: string) => void;
  onTogglePhrase: (phrase: string, extras: string[]) => void;
  onSetManual: (manual: boolean) => void;
  onResetDraft: () => void;
  onApprove: (nextTitle: string) => void;
  onHold: () => void;
  onCancel: () => void;
}

export function EditTitleView({
  selected,
  draft,
  kept,
  manual,
  isDemo,
  onDraftChange,
  onTogglePhrase,
  onSetManual,
  onResetDraft,
  onApprove,
  onHold,
  onCancel,
}: EditTitleProps) {
  const fields = selected.row.fields;
  const displayed = isDemo ? selected.base : draft;
  const extras = extractExtras(selected.extra);

  return (
    <>
      <div className="kicker">Review edit · Size {fields.size_name}</div>
      <h1>
        What should <em>stay?</em>
      </h1>
      <div className="proposal">
        <div className="meta">New title · {charCount(displayed)} characters</div>
        {manual && !isDemo ? (
          <textarea
            aria-label="Edit proposed title"
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
          />
        ) : (
          displayed
        )}
      </div>

      {manual && !isDemo ? (
        <>
          <div className="titleBox">
            <div className="meta">Original title</div>
            {fields.item_name}
          </div>
          <button type="button" className="hint" onClick={onResetDraft}>
            Reset suggestion
          </button>
        </>
      ) : (
        <>
          <div className="meta">Extra details{!isDemo && " · Select any to keep"}</div>
          <div className="chips">
            {extras.map((phrase, index) => {
              const selectedPhrase = !isDemo && kept.includes(phrase);
              return (
                <button
                  type="button"
                  key={index}
                  aria-pressed={selectedPhrase}
                  onClick={() => onTogglePhrase(phrase, extras)}
                >
                  <ReviewIcon name={selectedPhrase ? "check" : "plus"} />
                  {phrase}
                </button>
              );
            })}
          </div>
          <div className="mini">
            Keep only details you can verify.{" "}
            <button type="button" className="textButton" onClick={() => onSetManual(true)}>
              Edit title manually
            </button>
          </div>
        </>
      )}

      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={!displayed.trim() || displayed.trim() === fields.item_name}
          onClick={() => onApprove(draft.trim())}
        >
          <ReviewIcon name="check" />
          Approve locally
        </button>
        <button type="button" className="plain" onClick={onHold}>
          Hold
        </button>
        <button type="button" className="plain" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </>
  );
}
