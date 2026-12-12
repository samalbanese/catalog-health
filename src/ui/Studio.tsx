import { Quality } from "./Quality";
import { Verification } from "./Verification";
import { Icon } from "./Identity";
import { Versions, Enrich } from "./Versions";
import { Channels } from "./Channels";
import { SAMPLE_NAME } from "../sample";
import { Photos } from "./Photos";
import { Explorer, Sheet, Audit, type Scope } from "./Explorer";
import { netChanges, type Baseline } from "../audit";
import { useMemo, useState } from "react";
import { FIELDS, type FieldKey, type Issue, type Row } from "@samalbanese/catalog-rules";
import type { Checked } from "./types";
import type { Mapping } from "../parse/headers";
import { change, proposals, type Change } from "../repairs";
import { FIELD_LABELS } from "./labels";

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
function Difference({ edit: e }: { edit: Change }) {
  return (
    <span className="difference">
      <small className="mono">
        {e.sku || "No SKU"} · Row {e.row} · {FIELD_LABELS[e.field]}
      </small>
      <del>{e.before || "Blank"}</del> → <ins>{e.after || "Blank"}</ins>
    </span>
  );
}
const limit = 40;
function Batch({ suggestions, apply }: { suggestions: Change[]; apply: Props["apply"] }) {
  const [excluded, setExcluded] = useState(new Set<number>());
  const [shown, setShown] = useState(limit);
  const chosen = suggestions.slice(0, shown).filter((_, i) => !excluded.has(i));
  return (
    <div className="batch">
      <p>
        Match a child’s variation theme to its parent or add the row’s brand to its title. Verify each
        proposed value before applying.
      </p>
      {suggestions.slice(0, shown).map((e, i) => (
        <label key={i}>
          <input
            type="checkbox"
            checked={!excluded.has(i)}
            onChange={() => {
              const next = new Set(excluded);
              if (!next.delete(i)) next.add(i);
              setExcluded(next);
            }}
          />
          <Difference edit={e} />
        </label>
      ))}
      {shown < suggestions.length && (
        <button className="link" onClick={() => setShown(shown + limit)}>
          Show more proposals
        </button>
      )}
      <div className="row-actions">
        <button className="btn btn-primary" disabled={!chosen.length} onClick={() => apply(chosen)}>
          Apply {chosen.length} selected
        </button>
        <button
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
  const fields = FIELDS.filter((f) => mapping[f] != null);
  const [field, pick] = useState<FieldKey>(fields.find((f) => f === issue.field) ?? fields[0]);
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
      {!fields.some((f) => f === issue.field) && (
        <p className="hint">Check the field selection. Only mapped columns are editable.</p>
      )}
      {fields.length > 0 && (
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
                pick(e.target.value as FieldKey);
                setValue(row.fields[e.target.value]);
              }}
            >
              {fields.map((f) => (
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
          <button className="btn btn-primary" disabled={!valid}>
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
  const [view, setView] = useState(jacket ? "quality" : "review");
  const [query, search] = useState("");
  const [focus, select] = useState("");
  const [page, setPage] = useState(0);
  const rows = useMemo(() => new Map(checked.rows.map((r) => [r.rowNumber, r])), [checked]);
  const suggestions = useMemo(() => proposals(report, rows, mapping), [report, rows, mapping]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? report.issues.filter((i) =>
          [i.sku, i.code.replaceAll("-", " "), i.field, i.problem, String(i.rowNumber)].some((s) =>
            s.toLowerCase().includes(q),
          ),
        )
      : report.issues;
  }, [report, query]);
  const start = Math.min(page, Math.max(0, Math.ceil(results.length / limit) - 1)) * limit;
  const slice = results.slice(start, start + limit);
  const current = slice.find((i) => i.id === focus) ?? slice[0];
  const edits = history.reduce((s, b) => s + b.length, 0);
  return (
    <section className="studio" aria-labelledby="repairs">
      <div className="toolhead">
        <h2 id="repairs">Repair desk</h2>
        <div>
          <button className="btn" disabled={!history.length || pending || dirty} onClick={undo}>
            Undo
          </button>
          <button className="btn" disabled={!canRedo || pending || dirty} onClick={redo}>
            Redo
          </button>
          <button className="btn btn-primary" disabled={!edits || pending || dirty} onClick={download}>
            Export reviewed CSV
          </button>
        </div>
      </div>
      <div className="notice" role="status">
        {pending
          ? "Working…"
          : failure ||
            `${edits} ${edits === 1 ? "edit" : "edits"} applied · ${report.issues.length} open issues`}{" "}
        · Session only. CSV includes the selected sheet’s values. Formula-like cells are escaped.
      </div>
      <fieldset disabled={pending}>
        <legend className="visually-hidden">Catalog repairs</legend>
        <div className="modes">
          {[
            ["review", "Issues", report.issues.length],
            ["map", "Family map", report.families.length],
            ["sheet", "Sheet", report.rowCount],
            ["batch", "Suggested fixes", suggestions.length],
            ["quality", "Listing scores", ""],
            ["photos", "Images", ""],
            ["versions", "Compare", ""],
            ["verify", "Verify repairs", ""],
            ["enrich", "Enrich", ""],
            ["channels", "Channels", ""],
            ["timeline", "History", edits],
            ["audit", "Audit", ""],
          ].map(([id, label, count]) => (
            <button
              key={id}
              aria-pressed={view === id}
              onClick={() => {
                if (id !== view && (!dirty || window.confirm("Discard the unapplied changes?"))) {
                  setScope({});
                  setView(String(id));
                }
              }}
            >
              <Icon id={String(id)} />
              <span>{label}</span> <span className="mono">{count}</span>
            </button>
          ))}
        </div>
        <div className="workspacePanel">
          <div hidden={view !== "verify"}>
            <Verification rows={checked.rows} history={history} onChecksChanged={onChecksChanged} />
          </div>
          <div hidden={view !== "versions"}>
            <Versions
              active={view === "versions"}
              name={fileName}
              rows={checked.rows}
              mapping={mapping}
              sample={fileName === SAMPLE_NAME}
            />
          </div>
          {view === "enrich" && (
            <Enrich dirty={setDirty} key={edits} rows={checked.rows} mapping={mapping} apply={apply} />
          )}
          {view === "quality" && (
            <Quality
              initialSearch={jacket ? "WB-1009-CBL-S" : ""}
              rows={checked.rows}
              mapping={mapping}
              dirty={setDirty}
              apply={apply}
            />
          )}
          {view === "channels" && <Channels rows={checked.rows} report={report} />}
          <div hidden={view !== "photos"}>
            <Photos rows={checked.rows} />
          </div>
          {view === "map" && (
            <Explorer
              report={report}
              edit={(s) => {
                setScope(s);
                setView("sheet");
              }}
            />
          )}
          {view === "sheet" && (
            <Sheet
              dirty={setDirty}
              key={JSON.stringify(scope) + ":" + edits}
              scope={scope}
              clear={() => setScope({})}
              report={report}
              rows={checked.rows}
              mapping={mapping}
              apply={apply}
            />
          )}
          {view === "audit" && (
            <Audit
              rows={rows}
              original={original}
              report={report}
              fileName={fileName}
              ruleLabel={ruleLabel}
              edits={netChanges(history)}
            />
          )}
          {view === "review" && (
            <div className="workgrid">
              <div className="queue">
                <input
                  type="search"
                  placeholder="Find a SKU, row or problem"
                  aria-label="Search issues"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    setPage(0);
                    select("");
                  }}
                />
                <div className="items" key={start + ":" + query}>
                  {slice.map((i) => (
                    <button key={i.id} aria-pressed={current === i} onClick={() => select(i.id)}>
                      <span className="mono">{i.sku || "Row " + i.rowNumber}</span>
                      <small data-level={i.severity}>{i.severity}</small>
                      <b>{i.code.replaceAll("-", " ")}</b>
                    </button>
                  ))}
                </div>
                {results.length > limit && (
                  <div className="pages">
                    <button className="link" disabled={!start} onClick={() => setPage(start / limit - 1)}>
                      Previous
                    </button>
                    {start + 1}–{start + slice.length} / {results.length}
                    <button
                      className="link"
                      disabled={start + limit >= results.length}
                      onClick={() => setPage(start / limit + 1)}
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
              {current ? (
                <Inspector
                  key={current.id + ":" + edits}
                  issue={current}
                  row={rows.get(current.rowNumber)!}
                  mapping={mapping}
                  apply={apply}
                />
              ) : (
                <p className="inspect">{report.issues.length ? "No matching issues." : "No open issues."}</p>
              )}
            </div>
          )}
          {view === "batch" &&
            (suggestions.length ? (
              <Batch key={edits} suggestions={suggestions} apply={apply} />
            ) : (
              <p className="inspect">No more suggested fixes. Review remaining issues individually.</p>
            ))}
          {view === "timeline" && (
            <div className="batch">
              {!edits && "Applied changes will appear here."}
              {history
                .slice()
                .reverse()
                .map((batch, i) => (
                  <div key={i}>
                    <h3>Batch {history.length - i}</h3>
                    {batch.map((e, j) => (
                      <Difference key={j} edit={e} />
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
