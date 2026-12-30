import { useEffect, useRef } from "react";
import { downloadText } from "../sample";
import { ReviewIcon } from "./icons";

export type DialogMode = "" | "hold" | "open" | "check";

interface ReviewDialogProps {
  mode: DialogMode;
  busy: boolean;
  error: string;
  note: string;
  handledCount: number;
  isCustomFile: boolean;
  sampleCsv: string;
  onNoteChange: (value: string) => void;
  onClose: () => void;
  onConfirmHold: () => void;
  onLoadFile: (file: File, isFollowUp: boolean) => void;
  onResetSample: () => void;
}

export function ReviewDialog({
  mode,
  busy,
  error,
  note,
  handledCount,
  isCustomFile,
  sampleCsv,
  onNoteChange,
  onClose,
  onConfirmHold,
  onLoadFile,
  onResetSample,
}: ReviewDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (mode) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [mode]);

  return (
    <dialog
      aria-label={mode === "hold" ? "Hold decision" : "Open catalog file"}
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="between">
        <div className="kicker">{mode === "hold" ? "Manual review" : "Local files only"}</div>
        <button type="button" className="plain" disabled={busy} aria-label="Close" onClick={onClose}>
          <ReviewIcon name="x" />
        </button>
      </div>

      {mode === "hold" ? (
        <>
          <h2>Keep the original title</h2>
          <p>Leave a reason for the person reviewing the decision log.</p>
          <textarea
            aria-label="Reason for hold"
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
          />
          <button type="button" className="primary" disabled={!note.trim()} onClick={onConfirmHold}>
            Confirm hold
          </button>
        </>
      ) : (
        <>
          <h2>{mode === "check" ? "Compare a second export" : "Check a catalog"}</h2>
          <p>
            {mode === "check"
              ? "Include SKU, title and any original product IDs to confirm matches."
              : "Find titles with at least 20 extra characters after “, Color, Size”. Use a UTF-8 CSV with these headers."}
          </p>
          {mode !== "check" && (
            <>
              <div className="code">item_sku, item_name, brand_name, parent_sku, color_name, size_name</div>
              <button
                type="button"
                className="hint"
                onClick={() => downloadText("Westbrook.csv", sampleCsv, "text/csv")}
              >
                <ReviewIcon name="down" />
                Download sample CSV
              </button>
            </>
          )}
          <p className="mini">
            Up to 5 MB and 5,000 rows. Processing stays in this tab. Exported CSVs escape formula-like cells.
          </p>
          {handledCount > 0 && mode !== "check" && (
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
            <a href="?workspace" target={handledCount || isCustomFile ? "_blank" : undefined} rel="noopener">
              full workspace
            </a>
            .
          </p>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <ReviewIcon name="up" />
              {busy ? "Checking…" : "Choose CSV"}
            </button>
            {mode !== "check" && (
              <button type="button" className="plain" disabled={busy} onClick={onResetSample}>
                {isCustomFile ? "Use sample" : "Reset sample"}
              </button>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            id="fileIn"
            hidden
            accept=".csv"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              e.target.value = "";
              if (selected) onLoadFile(selected, mode === "check");
            }}
          />
        </>
      )}
    </dialog>
  );
}
