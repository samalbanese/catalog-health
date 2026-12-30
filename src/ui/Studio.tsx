import { useMemo, useState } from "react";
import { FIELDS, type FieldKey, type Issue, type Row } from "@samalbanese/catalog-rules";
import { netChanges, type Baseline } from "../audit";
import type { Mapping } from "../parse/headers";
import { change, proposals, type Change } from "../repairs";
import { SAMPLE_NAME } from "../sample";
import { Channels } from "./Channels";
import { Audit, Explorer, Sheet, type Scope } from "./Explorer";
import { Icon } from "./Identity";
import { FIELD_LABELS } from "./labels";
import { Photos } from "./Photos";
import { Quality } from "./Quality";
import type { Checked } from "./types";
import { Verification } from "./Verification";
import { Enrich, Versions } from "./Versions";

interface Props {
  onChecksChanged: (value: boolean) => void;
  jacket: boolean;
  dirty: boolean;
  setDirty: (value: boolean) => void;
  original: Baseline;
  fileName: string;
  ruleLabel: string;
  checked: Checked;
  mapping: Mapping;
  history: Change[][];
  pending: boolean;
  failure: string;
  apply: (changes: Change[]) => void;
  undo: () => void;
  redo: () => void;
  canRedo: boolean;
  download: () => void;
}

const PAGE_SIZE = 40;

function Difference({ edit }: { edit: Change }) {
  return (
    <span className="difference">
      <small className="mono">
        {edit.sku || "No SKU"} · Row {edit.row} · {FIELD_LABELS[edit.field]}
      </small>
      <del>{edit.before || "Blank"}</del> → <ins>{edit.after || "Blank"}</ins>
    </span>
  );
}

function Batch({ suggestions, apply }: { suggestions: Change[]; apply: Props["apply"] }) {
  const [excluded, setExcluded] = useState(new Set<number>());
  const [shown, setShown] = useState(PAGE_SIZE);
  const chosen = suggestions.slice(0, shown).filter((_, index) => !excluded.has(index));

  return (
    <div className="batch">
      <p>
        Match a child’s variation theme to its parent or add the row’s brand to its title. Verify each
        proposed value before applying.
      </p>
      {suggestions.slice(0, shown).map((edit, index) => (
        <label key={index}>
          <input
            type="checkbox"
            checked={!excluded.has(index)}
            onChange={() => {
              const next = new Set(excluded);
              if (!next.delete(index)) next.add(index);
              setExcluded(next);
            }}
          />
          <Difference edit={edit} />
        </label>
      ))}
      {shown < suggestions.length && (
        <button type="button" className="link" onClick={() => setShown(shown + PAGE_SIZE)}>
          Show more proposals
        </button>
      )}
      <div className="row-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!chosen.length}
          onClick={() => apply(chosen)}
        >
          Apply {chosen.length} selected
        </button>
        <button
          type="button"
          className="link"
          onClick={() =>
            setExcluded(chosen.length ? new Set(suggestions.slice(0, shown).map((_, i) => i)) : new Set())
          }
        >
          {chosen.length ? "Clear selection" : "Select shown"}
        </button>
      </div>
    </div>
  );
}

function Inspector({
  row,
  issue,
  mapping,
  apply,
}: {
  row: Row;
  issue: Issue;
  mapping: Mapping;
  apply: Props["apply"];
}) {
  const editableFields = FIELDS.filter((f) => mapping[f] != null);
  const [field, setField] = useState<FieldKey>(
    editableFields.find((f) => f === issue.field) ?? editableFields[0],
  );
  const [value, setValue] = useState(row.fields[field] ?? "");
  const original = row.fields[field];
  const valid =
    value.trim() !== original &&
    (!!value.trim() || Object.entries(row.fields).some(([key, v]) => key !== field && v.trim()));

  return (
    <div className="inspect">
      <small className="mono">
        ROW {row.rowNumber} / {issue.sku || "No SKU"}
      </small>
      <h3>{row.fields.item_name || "Untitled product"}</h3>
      <p>{issue.problem}</p>
      <p className="hint">{issue.suggestedFix}</p>
      {!editableFields.some((f) => f === issue.field) && (
        <p className="hint">Check the field selection. Only mapped columns are editable.</p>
      )}
      {editableFields.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) apply([change(row, field, mapping[field]!, value)]);
          }}
        >
          <label>
            Field
            <select
              value={field}
              onChange={(e) => {
                const nextField = e.target.value as FieldKey;
                setField(nextField);
                setValue(row.fields[nextField]);
              }}
            >
              {editableFields.map((f) => (
                <option key={f} value={f}>
                  {FIELD_LABELS[f]}
                </option>
              ))}
            </select>
          </label>
          <label>
            New value
            <textarea rows={2} value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
          {value.trim() !== original && <p>Current value: {original || "Blank"}</p>}
          <button type="submit" className="btn btn-primary" disabled={!valid}>
            Apply and recheck
          </button>
        </form>
      )}
    </div>
  );
}

export function Studio({
  onChecksChanged,
  jacket,
  dirty,
  setDirty,
  original,
  fileName,
  ruleLabel,
  checked,
  mapping,
  history,
  pending,
  failure,
  apply,
  undo,
  redo,
  canRedo,
  download,
}: Props) {
  const { report } = checked;
  const [scope, setScope] = useState<Scope>({});
  const [selectedView, setSelectedView] = useState(jacket ? "quality" : "review");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIssueId, setSelectedIssueId] = useState("");
  const [pageIndex, setPageIndex] = useState(0);

  const rowMap = useMemo(() => new Map(checked.rows.map((r) => [r.rowNumber, r])), [checked]);
  const suggestions = useMemo(() => proposals(report, rowMap, mapping), [report, rowMap, mapping]);
  const results = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return q
      ? report.issues.filter((i) =>
          [i.sku, i.code.replaceAll("-", " "), i.field, i.problem, String(i.rowNumber)].some((s) =>
            s.toLowerCase().includes(q),
          ),
        )
      : report.issues;
  }, [report, searchQuery]);

  const start = Math.min(pageIndex, Math.max(0, Math.ceil(results.length / PAGE_SIZE) - 1)) * PAGE_SIZE;
  const slice = results.slice(start, start + PAGE_SIZE);
  const currentIssue = slice.find((i) => i.id === selectedIssueId) ?? slice[0];
  const editCount = history.reduce((sum, batch) => sum + batch.length, 0);

  const navGroups: Array<{ label: string; items: Array<[string, string, number | string]> }> = [
    {
      label: "Inspect",
      items: [
        ["review", "Issues", report.issues.length],
        ["map", "Family map", report.families.length],
        ["quality", "Listing scores", ""],
        ["photos", "Images", ""],
      ],
    },
    {
      label: "Repair",
      items: [
        ["batch", "Suggested fixes", suggestions.length],
        ["sheet", "Sheet", report.rowCount],
        ["enrich", "Enrich", ""],
        ["timeline", "History", editCount],
      ],
    },
    {
      label: "Verify & export",
      items: [
        ["versions", "Compare", ""],
        ["verify", "Verify repairs", ""],
        ["channels", "Channels", ""],
        ["audit", "Audit", ""],
      ],
    },
  ];

  return (
    <section className="studio" aria-labelledby="repairs">
      <div className="toolhead">
        <h2 id="repairs">Repair desk</h2>
        <div>
          <button type="button" className="btn" disabled={!history.length || pending || dirty} onClick={undo}>
            Undo
          </button>
          <button type="button" className="btn" disabled={!canRedo || pending || dirty} onClick={redo}>
            Redo
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!editCount || pending || dirty}
            onClick={download}
          >
            Export reviewed CSV
          </button>
        </div>
      </div>

      <div className="notice" role="status">
        {pending
          ? "Working…"
          : failure ||
            `${editCount} ${editCount === 1 ? "edit" : "edits"} applied · ${report.issues.length} open issues`}{" "}
        · Session only. CSV includes the selected sheet’s values. Formula-like cells are escaped.
      </div>

      <fieldset disabled={pending}>
        <legend className="visually-hidden">Catalog repairs</legend>
        <div className="modes">
          {navGroups.map((group) => (
            <div key={group.label} style={{ display: "contents" }}>
              <div className="mode-group" aria-hidden="true">
                {group.label}
              </div>
              {group.items.map(([id, label, count]) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={selectedView === id}
                  onClick={() => {
                    if (id !== selectedView && (!dirty || window.confirm("Discard the unapplied changes?"))) {
                      setScope({});
                      setSelectedView(id);
                    }
                  }}
                >
                  <Icon id={id} />
                  <span>{label}</span>
                  {count !== "" && <span className="mono">{count}</span>}
                </button>
              ))}
            </div>
          ))}
        </div>

        <div className="workspacePanel">
          <div hidden={selectedView !== "verify"}>
            <Verification rows={checked.rows} history={history} onChecksChanged={onChecksChanged} />
          </div>
          <div hidden={selectedView !== "versions"}>
            <Versions
              active={selectedView === "versions"}
              name={fileName}
              rows={checked.rows}
              mapping={mapping}
              sample={fileName === SAMPLE_NAME}
            />
          </div>
          {selectedView === "enrich" && (
            <Enrich dirty={setDirty} key={editCount} rows={checked.rows} mapping={mapping} apply={apply} />
          )}
          {selectedView === "quality" && (
            <Quality
              initialSearch={jacket ? "WB-1009-CBL-S" : ""}
              rows={checked.rows}
              mapping={mapping}
              dirty={setDirty}
              apply={apply}
            />
          )}
          {selectedView === "channels" && <Channels rows={checked.rows} report={report} />}
          <div hidden={selectedView !== "photos"}>
            <Photos rows={checked.rows} />
          </div>
          {selectedView === "map" && (
            <Explorer
              report={report}
              edit={(nextScope) => {
                setScope(nextScope);
                setSelectedView("sheet");
              }}
            />
          )}
          {selectedView === "sheet" && (
            <Sheet
              dirty={setDirty}
              key={JSON.stringify(scope) + ":" + editCount}
              scope={scope}
              clear={() => setScope({})}
              report={report}
              rows={checked.rows}
              mapping={mapping}
              apply={apply}
            />
          )}
          {selectedView === "audit" && (
            <Audit
              rows={rowMap}
              original={original}
              report={report}
              fileName={fileName}
              ruleLabel={ruleLabel}
              edits={netChanges(history)}
            />
          )}
          {selectedView === "review" && (
            <div className="workgrid">
              <div className="queue">
                <input
                  type="search"
                  placeholder="Find a SKU, row or problem"
                  aria-label="Search issues"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPageIndex(0);
                    setSelectedIssueId("");
                  }}
                />
                <div className="items" key={start + ":" + searchQuery}>
                  {slice.map((issue) => (
                    <button
                      type="button"
                      key={issue.id}
                      aria-pressed={currentIssue === issue}
                      onClick={() => setSelectedIssueId(issue.id)}
                    >
                      <span className="mono">{issue.sku || "Row " + issue.rowNumber}</span>
                      <small data-level={issue.severity}>{issue.severity}</small>
                      <b>{issue.code.replaceAll("-", " ")}</b>
                    </button>
                  ))}
                </div>
                {results.length > PAGE_SIZE && (
                  <div className="pages">
                    <button
                      type="button"
                      className="link"
                      disabled={!start}
                      onClick={() => setPageIndex(start / PAGE_SIZE - 1)}
                    >
                      Previous
                    </button>
                    {start + 1}–{start + slice.length} / {results.length}
                    <button
                      type="button"
                      className="link"
                      disabled={start + PAGE_SIZE >= results.length}
                      onClick={() => setPageIndex(start / PAGE_SIZE + 1)}
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
              {currentIssue ? (
                <Inspector
                  key={currentIssue.id + ":" + editCount}
                  issue={currentIssue}
                  row={rowMap.get(currentIssue.rowNumber)!}
                  mapping={mapping}
                  apply={apply}
                />
              ) : (
                <p className="inspect">{report.issues.length ? "No matching issues." : "No open issues."}</p>
              )}
            </div>
          )}
          {selectedView === "batch" &&
            (suggestions.length ? (
              <Batch key={editCount} suggestions={suggestions} apply={apply} />
            ) : (
              <p className="inspect">No more suggested fixes. Review remaining issues individually.</p>
            ))}
          {selectedView === "timeline" && (
            <div className="batch">
              {!editCount && "Applied changes will appear here."}
              {history
                .slice()
                .reverse()
                .map((batch, index) => (
                  <div key={index}>
                    <h3>Batch {history.length - index}</h3>
                    {batch.map((edit, itemIndex) => (
                      <Difference key={itemIndex} edit={edit} />
                    ))}
                  </div>
                ))}
            </div>
          )}
        </div>
      </fieldset>
    </section>
  );
}
