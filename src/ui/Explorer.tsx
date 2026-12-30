import { useEffect, useMemo, useState } from "react";
import {
  FIELDS,
  SEVERITIES,
  type Family,
  type FieldKey,
  type Issue,
  type Report,
  type Row,
} from "@samalbanese/catalog-rules";
import { auditHtml, priorities, type AuditProps } from "../audit";
import type { Mapping } from "../parse/headers";
import { change, type Change } from "../repairs";
import { downloadText } from "../sample";
import { FIELD_LABELS } from "./labels";

function familyMembers(family: Family): Row[] {
  return family.parent ? [family.parent, ...family.children] : family.children;
}

function matchesQuery(row: Row, query: string): boolean {
  return [
    row.fields.item_sku,
    row.fields.item_name,
    row.fields.parent_sku,
    row.fields.color_name,
    row.fields.size_name,
    String(row.rowNumber),
  ].some((value) => value.toLowerCase().includes(query));
}

function indexIssues(issues: Issue[]) {
  const index = new Map<number, Issue[]>();
  for (const issue of issues) {
    const list = index.get(issue.rowNumber) ?? [];
    list.push(issue);
    index.set(issue.rowNumber, list);
  }
  return index;
}

type IssueIndex = ReturnType<typeof indexIssues>;

function worstTone(issues: Issue[]) {
  return SEVERITIES.find((severity) => issues.some((issue) => issue.severity === severity)) ?? "clean";
}

function Pager({
  size,
  start,
  count,
  onMove,
}: {
  size: number;
  start: number;
  count: number;
  onMove: (start: number) => void;
}) {
  if (count <= size) return null;
  return (
    <div className="pages">
      <button type="button" className="link" disabled={!start} onClick={() => onMove(start - size)}>
        Previous
      </button>
      {start + 1}–{Math.min(count, start + size)} of {count}
      <button
        type="button"
        className="link"
        disabled={start + size >= count}
        onClick={() => onMove(start + size)}
      >
        Next
      </button>
    </div>
  );
}

function nodeStatus(row: Row, index: IssueIndex) {
  return worstTone(index.get(row.rowNumber) ?? []);
}

function Branch({
  family,
  index,
  onOpen,
  query,
}: {
  family: Family;
  index: IssueIndex;
  onOpen: (row?: Row) => void;
  query: string;
}) {
  const matchedChild = query
    ? family.children.findIndex((row) => row.fields.item_sku.toLowerCase() === query)
    : -1;
  const [start, setStart] = useState(Math.floor(Math.max(0, matchedChild) / 12) * 12);
  const [selectedRowNumber, setSelectedRowNumber] = useState<number | undefined>(
    family.children[matchedChild]?.rowNumber,
  );

  const parent = family.parent;
  const visibleChildren = family.children.slice(start, start + 12);
  const selected =
    familyMembers(family).find((row) => row.rowNumber === selectedRowNumber) ??
    visibleChildren.find((row) => index.has(row.rowNumber)) ??
    parent ??
    visibleChildren[0];
  const issues = index.get(selected.rowNumber) ?? [];

  return (
    <div className="branch">
      <div className="branchTop">
        <span className="mono">
          {family.kind === "standalone" ? "STANDALONE" : `${family.children.length} VARIANTS`}
        </span>
        <button type="button" className="btn" onClick={() => onOpen()}>
          Edit group
        </button>
      </div>
      <div className="tree">
        {parent ? (
          <button
            type="button"
            className="rootNode"
            aria-pressed={parent === selected}
            data-tone={nodeStatus(parent, index)}
            onClick={() => setSelectedRowNumber(parent.rowNumber)}
          >
            <small>PARENT · {nodeStatus(parent, index)}</small>
            <strong>{parent.fields.item_sku}</strong>
          </button>
        ) : family.kind === "orphans" ? (
          <strong className="absent">
            Parent missing · {family.children[0]?.fields.parent_sku || "No SKU"}
          </strong>
        ) : null}
        <div className={`leaves ${family.kind === "standalone" ? "single" : ""}`.trim()}>
          {visibleChildren.map((row) => (
            <button
              type="button"
              key={row.rowNumber}
              data-tone={nodeStatus(row, index)}
              aria-pressed={row === selected}
              onClick={() => setSelectedRowNumber(row.rowNumber)}
            >
              <strong>
                {[row.fields.color_name, row.fields.size_name].filter(Boolean).join(" / ") ||
                  `Row ${row.rowNumber}`}
              </strong>
              <span>{row.fields.item_sku || "No SKU"}</span>
              <small>{nodeStatus(row, index)}</small>
            </button>
          ))}
        </div>
      </div>
      <Pager
        count={family.children.length}
        size={12}
        start={start}
        onMove={(nextStart) => {
          setStart(nextStart);
          setSelectedRowNumber(family.children[nextStart]?.rowNumber);
        }}
      />
      <div className="detail">
        <span className="mono">
          ROW {selected.rowNumber} · {selected.fields.item_sku}
        </span>
        <h3>{selected.fields.item_name || "Untitled item"}</h3>
        {issues.length ? (
          issues.map((issue) => (
            <p key={issue.id}>
              {issue.problem} {issue.suggestedFix}
            </p>
          ))
        ) : (
          <p>No issues detected on this row.</p>
        )}
        <button type="button" className="btn btn-primary" onClick={() => onOpen(selected)}>
          Edit row {selected.rowNumber}
        </button>
      </div>
    </div>
  );
}

export interface Scope {
  family?: string;
  row?: number;
}

export function Explorer({ report, edit }: { report: Report; edit: (scope: Scope) => void }) {
  const [query, setQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [selectedKey, setSelectedKey] = useState<string>();
  const [start, setStart] = useState(0);

  const index = useMemo(() => indexIssues(report.issues), [report]);
  const groups = useMemo(
    () =>
      report.families.map((family) => {
        const issues = familyMembers(family).flatMap((row) => index.get(row.rowNumber) ?? []);
        return { family, tone: worstTone(issues), count: issues.length };
      }),
    [report, index],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = groups.filter(
    ({ family, tone }) =>
      (severityFilter === "all" || tone === severityFilter) &&
      (!normalizedQuery ||
        family.key.toLowerCase().includes(normalizedQuery) ||
        familyMembers(family).some((row) => matchesQuery(row, normalizedQuery))),
  );
  const offset = start >= filtered.length ? 0 : start;
  const shown = filtered.slice(offset, offset + 36);
  const current = shown.find((group) => group.family.key === selectedKey) ?? shown[0];

  return (
    <div className="explorer">
      <div className="atlas">
        <h3>Catalog map</h3>
        <p>One tile per group, marked by its most severe issue.</p>
        <input
          type="search"
          aria-label="Find a family"
          placeholder="Search SKU, title or size"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setStart(0);
            setSelectedKey(undefined);
          }}
        />
        <select
          aria-label="Group severity"
          value={severityFilter}
          onChange={(e) => {
            setSeverityFilter(e.target.value);
            setStart(0);
            setSelectedKey(undefined);
          }}
        >
          {["all", ...SEVERITIES, "clean"].map((tone) => (
            <option key={tone} value={tone}>
              {tone === "all" ? "All groups" : tone} ·{" "}
              {tone === "all" ? groups.length : groups.filter((group) => group.tone === tone).length}
            </option>
          ))}
        </select>
        <div className="tiles">
          {shown.map(({ family, tone, count }) => (
            <button
              type="button"
              key={family.key}
              title={`${family.key} · ${tone}`}
              aria-label={`${family.key} · ${tone} · ${count} issues`}
              data-tone={tone}
              aria-pressed={current.family === family}
              onClick={() => setSelectedKey(family.key)}
            >
              {count || "✓"}
            </button>
          ))}
        </div>
        <Pager size={36} count={filtered.length} start={offset} onMove={setStart} />
        {current && (
          <p className="mono">
            {current.family.key} · {current.tone} · {current.count} issues
          </p>
        )}
      </div>
      {current ? (
        <Branch
          key={JSON.stringify([current.family.key, normalizedQuery])}
          query={normalizedQuery}
          family={current.family}
          index={index}
          onOpen={(row) => edit(row ? { row: row.rowNumber } : { family: current.family.key })}
        />
      ) : (
        <p className="inspect">No matching groups.</p>
      )}
    </div>
  );
}

interface SheetProps {
  dirty: (value: boolean) => void;
  rows: Row[];
  report: Report;
  mapping: Mapping;
  scope: Scope;
  clear: () => void;
  apply: (batch: Change[]) => void;
}

export function Sheet({ dirty, rows, report, mapping, scope, clear, apply }: SheetProps) {
  const fields = FIELDS.filter((f) => mapping[f] != null);
  const index = useMemo(() => indexIssues(report.issues), [report]);
  const [query, setQuery] = useState("");
  const [start, setStart] = useState(0);
  const [field, setField] = useState<FieldKey>(
    () =>
      fields.find((f) => f === index.get(scope.row ?? 0)?.[0].field) ??
      fields.find((f) => f === "item_name") ??
      fields[0],
  );
  const [selectedRows, setSelectedRows] = useState(new Set<number>());
  const [draft, setDraft] = useState(new Map<number, string>());
  const [sharedValue, setSharedValue] = useState("");
  const [previewing, setPreviewing] = useState(false);

  useEffect(() => {
    dirty(draft.size > 0);
    return () => dirty(false);
  }, [draft.size, dirty]);

  const group = report.families.find((family) => family.key === scope.family);
  const source =
    scope.family !== undefined
      ? group
        ? familyMembers(group)
        : []
      : scope.row
        ? rows.filter((row) => row.rowNumber === scope.row)
        : rows;
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = normalizedQuery ? source.filter((row) => matchesQuery(row, normalizedQuery)) : source;
  const page = filtered.slice(start, start + 20);
  const batch = source.flatMap((row) => {
    const text = draft.get(row.rowNumber);
    return text !== undefined && text.trim() !== row.fields[field]
      ? [change(row, field, mapping[field]!, text)]
      : [];
  });

  if (!fields.length) return <p className="inspect">Map a column to edit rows.</p>;

  function setPageSelection(checked: boolean) {
    const next = new Set(selectedRows);
    for (const row of page) {
      if (checked) next.add(row.rowNumber);
      else next.delete(row.rowNumber);
    }
    setSelectedRows(next);
  }

  const invalid = batch.some((edit) => !edit.after);

  if (previewing) {
    return (
      <div className="batch">
        <h3>Review {batch.length} changes</h3>
        <p>Review all staged rows, including those outside your search.</p>
        <div className="draftList">
          {batch.map((edit) => (
            <div key={edit.row} className="difference">
              <small className="mono">
                Row {edit.row} · {edit.sku} · {FIELD_LABELS[edit.field]}
              </small>
              <del>{edit.before || "Blank"}</del> → <ins>{edit.after}</ins>
            </div>
          ))}
        </div>
        <div className="row-actions">
          <button type="button" className="btn btn-primary" onClick={() => apply(batch)}>
            Apply batch and recheck
          </button>
          <button type="button" className="btn" onClick={() => setPreviewing(false)}>
            Back to sheet
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="sheet">
      <div className="branchTop">
        <h3>
          {scope.family !== undefined ? scope.family : scope.row ? `Row ${scope.row}` : "All products"} ·{" "}
          {filtered.length} rows
        </h3>
        {(scope.row || scope.family) && (
          <button type="button" className="link" disabled={!!draft.size} onClick={clear}>
            Show full catalog
          </button>
        )}
      </div>
      <div className="editTools">
        <label>
          Search rows
          <input
            type="search"
            placeholder="SKU, title, color, size"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setStart(0);
            }}
          />
        </label>
        <label>
          Editable column
          <select
            value={field}
            disabled={!!draft.size}
            onChange={(e) => {
              setField(e.target.value as FieldKey);
              setSharedValue("");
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
          Shared value
          <input value={sharedValue} onChange={(e) => setSharedValue(e.target.value)} />
        </label>
        <button
          type="button"
          className="btn"
          disabled={!sharedValue.trim() || !selectedRows.size}
          onClick={() => {
            const next = new Map(draft);
            for (const rowNumber of selectedRows) next.set(rowNumber, sharedValue);
            setDraft(next);
          }}
        >
          Fill {selectedRows.size} selected
        </button>
      </div>
      <p>
        Type directly into a cell or fill selected rows together. Selections persist across searches. Apply or
        discard edits before switching columns.
      </p>
      <div className="sheetScroll">
        <table>
          <thead>
            <tr>
              <th>
                <input
                  aria-label="Select visible rows"
                  type="checkbox"
                  checked={!!page.length && page.every((row) => selectedRows.has(row.rowNumber))}
                  onChange={(e) => setPageSelection(e.target.checked)}
                />
              </th>
              <th>Row / SKU</th>
              <th>Color / Size</th>
              <th>{FIELD_LABELS[field]}</th>
              <th>Issues</th>
            </tr>
          </thead>
          <tbody>
            {page.map((row) => (
              <tr key={row.rowNumber} data-picked={selectedRows.has(row.rowNumber)}>
                <td>
                  <input
                    aria-label={`Select row ${row.rowNumber}`}
                    type="checkbox"
                    checked={selectedRows.has(row.rowNumber)}
                    onChange={(e) => {
                      const next = new Set(selectedRows);
                      if (e.target.checked) next.add(row.rowNumber);
                      else next.delete(row.rowNumber);
                      setSelectedRows(next);
                    }}
                  />
                </td>
                <td>
                  <small>{row.rowNumber}</small> {row.fields.item_sku || "No SKU"}
                </td>
                <td>
                  {row.fields.color_name} {row.fields.size_name}
                </td>
                <td>
                  <textarea
                    rows={field === "item_name" ? 2 : 1}
                    aria-label={`${FIELD_LABELS[field]} row ${row.rowNumber}`}
                    value={draft.get(row.rowNumber) ?? row.fields[field]}
                    onChange={(e) => {
                      const next = new Map(draft);
                      if (e.target.value === row.fields[field]) next.delete(row.rowNumber);
                      else next.set(row.rowNumber, e.target.value);
                      setDraft(next);
                    }}
                  />
                  {draft.has(row.rowNumber) && <small>Was {row.fields[field] || "blank"}</small>}
                </td>
                <td>{index.get(row.rowNumber)?.length ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!page.length && <p>No matching rows.</p>}
      <Pager size={20} count={filtered.length} start={start} onMove={setStart} />
      {invalid && (
        <p role="alert">
          Blank replacements are disabled in bulk editing. Enter a value or restore the original cell.
        </p>
      )}
      <div className="row-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!batch.length || invalid}
          onClick={() => setPreviewing(true)}
        >
          Review {batch.length} changes
        </button>
        <button
          type="button"
          className="btn"
          disabled={!draft.size && !selectedRows.size}
          onClick={() => {
            setDraft(new Map());
            setSelectedRows(new Set());
            setSharedValue("");
          }}
        >
          Discard draft
        </button>
      </div>
    </div>
  );
}

function Compare({ rows, edits }: { rows: Map<number, Row>; edits: Change[] }) {
  const rowIds = [...new Set(edits.map((edit) => edit.row))];
  const [selectedId, setSelectedId] = useState(rowIds[0]);
  const activeId = rowIds.includes(selectedId) ? selectedId : rowIds[0];
  const fields = rows.get(activeId)?.fields;
  if (!fields) return null;

  const before = { ...fields };
  const touched = edits.filter((edit) => edit.row === activeId);
  for (const edit of touched) before[edit.field] = edit.before;
  const keys = new Set<FieldKey>([
    "color_name",
    "size_name",
    "standard_price",
    "sale_price",
    ...touched.map((edit) => edit.field),
  ]);
  keys.delete("item_name");

  return (
    <div className="compare">
      <label>
        Compare changed listings
        <select value={activeId} onChange={(e) => setSelectedId(Number(e.target.value))}>
          {rowIds.map((rowId) => (
            <option value={rowId} key={rowId}>
              Row {rowId} · {rows.get(rowId)?.fields.item_sku || "No SKU"}
            </option>
          ))}
        </select>
      </label>
      <div>
        {[before, fields].map((data, index) => (
          <article key={index}>
            <small className="mono">{index ? "REVIEWED" : "ORIGINAL"}</small>
            <h3>{data.item_name || "Untitled product"}</h3>
            {[...keys]
              .filter((key) => before[key] || fields[key])
              .map((key) => (
                <p key={key} data-changed={before[key] !== fields[key]}>
                  <b>{FIELD_LABELS[key]}</b> {data[key] || "Blank"}
                </p>
              ))}
          </article>
        ))}
      </div>
    </div>
  );
}

export function Audit(props: AuditProps & { rows: Map<number, Row> }) {
  const { report, original, fileName, edits, ruleLabel } = props;
  const groups = priorities(report.issues);

  return (
    <div className="audit">
      <div className="branchTop">
        <h3>Catalog audit</h3>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            downloadText(fileName.replace(/\.[^.]+$/, "") + "-audit.html", auditHtml(props), "text/html")
          }
        >
          Download audit
        </button>
      </div>
      <p>
        {fileName} · {ruleLabel}
      </p>
      <div className="metrics">
        {[
          ["Health / 100", original.score, report.score],
          ["Open issues", original.total, report.issues.length],
          ["Blocking", original.counts.blocking, report.counts.blocking],
        ].map(([label, from, to]) => (
          <div key={label}>
            <small>{label}</small>
            {from} → <strong>{to}</strong>
          </div>
        ))}
      </div>
      <p>
        Original → reviewed, using the same rules. The printable HTML report includes the file name, example
        issues and all {edits.length} changed cells. Review it before sharing.
      </p>
      {edits.length > 0 && <Compare rows={props.rows} edits={edits} />}
      <h3>Remaining issues</h3>
      {!groups.length && <p>No open issues.</p>}
      {groups.map(({ sample, count }) => (
        <div className="priority" key={sample.code}>
          <strong>{sample.code.replaceAll("-", " ")}</strong>
          <span>{sample.severity}</span>
          <span className="meter">
            <i
              data-tone={sample.severity}
              style={{ width: `${(100 * count) / Math.max(...groups.map((group) => group.count))}%` }}
            />
          </span>
          <b>{count}</b>
        </div>
      ))}
    </div>
  );
}
