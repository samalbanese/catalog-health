import { useMemo, useState, useEffect } from "react";
import {
  FIELDS,
  type FieldKey,
  type Family,
  type Row,
  type Issue,
  type Report,
  SEVERITIES,
} from "@samalbanese/catalog-rules";
import { FIELD_LABELS } from "./labels";
import { change, type Change } from "../repairs";
import type { Mapping } from "../parse/headers";
import { auditHtml, priorities, type AuditProps } from "../audit";
import { downloadText } from "../sample";

function members(f: Family) {
  return f.parent ? [f.parent, ...f.children] : f.children;
}
function matches(r: Row, q: string) {
  return [
    r.fields.item_sku,
    r.fields.item_name,
    r.fields.parent_sku,
    r.fields.color_name,
    r.fields.size_name,
    String(r.rowNumber),
  ].some((v) => v.toLowerCase().includes(q));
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
type Index = ReturnType<typeof indexIssues>;
function worst(issues: Issue[]) {
  return SEVERITIES.find((s) => issues.some((i) => i.severity === s)) ?? "clean";
}
function Pager({
  size,
  start,
  count,
  move,
}: {
  size: number;
  start: number;
  count: number;
  move: (start: number) => void;
}) {
  if (count <= size) return null;
  return (
    <div className="pages">
      <button className="link" disabled={!start} onClick={() => move(start - size)}>
        Previous
      </button>
      {start + 1}–{Math.min(count, start + size)} of {count}
      <button className="link" disabled={start + size >= count} onClick={() => move(start + size)}>
        Next
      </button>
    </div>
  );
}
function nodeStatus(row: Row, index: Index) {
  return worst(index.get(row.rowNumber) ?? []);
}
function Branch({
  family,
  index,
  open,
  query,
}: {
  family: Family;
  index: Index;
  open: (row?: Row) => void;
  query: string;
}) {
  const match = query ? family.children.findIndex((r) => r.fields.item_sku.toLowerCase() === query) : -1;
  const [start, move] = useState(Math.floor(Math.max(0, match) / 12) * 12);
  const parent = family.parent;
  const [number, focus] = useState<number | undefined>(family.children[match]?.rowNumber);
  const list = family.children.slice(start, start + 12);
  const selected =
    members(family).find((r) => r.rowNumber === number) ??
    list.find((r) => index.has(r.rowNumber)) ??
    parent ??
    list[0];
  const issues = index.get(selected.rowNumber) ?? [];
  return (
    <div className="branch">
      <div className="branchTop">
        <span className="mono">
          {family.kind === "standalone" ? "STANDALONE" : family.children.length + " VARIANTS"}
        </span>
        <button className="btn" onClick={() => open()}>
          Edit group
        </button>
      </div>
      <div className="tree">
        {parent ? (
          <button
            className="rootNode"
            aria-pressed={parent === selected}
            data-tone={nodeStatus(parent, index)}
            onClick={() => focus(parent.rowNumber)}
          >
            <small>PARENT · {nodeStatus(parent, index)}</small>
            <strong>{parent.fields.item_sku}</strong>
          </button>
        ) : family.kind === "orphans" ? (
          <strong className="absent">
            Parent missing · {family.children[0]?.fields.parent_sku || "No SKU"}
          </strong>
        ) : null}
        <div className={"leaves " + (family.kind === "standalone" ? "single" : "")}>
          {list.map((row) => (
            <button
              key={row.rowNumber}
              data-tone={nodeStatus(row, index)}
              aria-pressed={row === selected}
              onClick={() => focus(row.rowNumber)}
            >
              <strong>
                {[row.fields.color_name, row.fields.size_name].filter(Boolean).join(" / ") ||
                  "Row " + row.rowNumber}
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
        move={(n) => {
          move(n);
          focus(family.children[n]?.rowNumber);
        }}
      />
      <div className="detail">
        <span className="mono">
          ROW {selected.rowNumber} · {selected.fields.item_sku}
        </span>
        <h3>{selected.fields.item_name || "Untitled item"}</h3>
        {issues.length ? (
          issues.map((i) => (
            <p key={i.id}>
              {i.problem} {i.suggestedFix}
            </p>
          ))
        ) : (
          <p>No issues detected on this row.</p>
        )}
        <button className="btn btn-primary" onClick={() => open(selected)}>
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
  const [query, search] = useState(""),
    [filter, filterBy] = useState("all"),
    [key, select] = useState<string>();
  const [start, move] = useState(0);
  const index = useMemo(() => indexIssues(report.issues), [report]);
  const groups = useMemo(
    () =>
      report.families.map((f) => {
        const issues = members(f).flatMap((r) => index.get(r.rowNumber) ?? []);
        return { f, tone: worst(issues), count: issues.length };
      }),
    [report, index],
  );
  const q = query.trim().toLowerCase();
  const results = groups.filter(
    ({ f, tone }) =>
      (filter === "all" || tone === filter) &&
      (!q || f.key.toLowerCase().includes(q) || members(f).some((r) => matches(r, q))),
  );
  const offset = start >= results.length ? 0 : start;
  const shown = results.slice(offset, offset + 36);
  const current = shown.find((g) => g.f.key === key) ?? shown[0];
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
            search(e.target.value);
            move(0);
            select(undefined);
          }}
        />
        <select
          aria-label="Group severity"
          value={filter}
          onChange={(e) => {
            filterBy(e.target.value);
            move(0);
            select(undefined);
          }}
        >
          {["all", ...SEVERITIES, "clean"].map((t) => (
            <option key={t} value={t}>
              {t === "all" ? "All groups" : t} ·{" "}
              {t === "all" ? groups.length : groups.filter((g) => g.tone === t).length}
            </option>
          ))}
        </select>
        <div className="tiles">
          {shown.map(({ f, tone, count }) => (
            <button
              key={f.key}
              title={f.key + " · " + tone}
              aria-label={f.key + " · " + tone + " · " + count + " issues"}
              data-tone={tone}
              aria-pressed={current.f === f}
              onClick={() => select(f.key)}
            >
              {count || "✓"}
            </button>
          ))}
        </div>
        <Pager size={36} count={results.length} start={offset} move={move} />
        {current && (
          <p className="mono">
            {current.f.key} · {current.tone} · {current.count} issues
          </p>
        )}
      </div>
      {current ? (
        <Branch
          key={JSON.stringify([current.f.key, q])}
          query={q}
          family={current.f}
          index={index}
          open={(row) => edit(row ? { row: row.rowNumber } : { family: current.f.key })}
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
  const [query, search] = useState(""),
    [start, move] = useState(0);
  const [field, pick] = useState<FieldKey>(
    () =>
      fields.find((f) => f === index.get(scope.row ?? 0)?.[0].field) ??
      fields.find((f) => f === "item_name") ??
      fields[0],
  );
  const [selected, select] = useState(new Set<number>()),
    [draft, stage] = useState(new Map<number, string>()),
    [value, fill] = useState("");
  const [preview, review] = useState(false);
  useEffect(() => {
    dirty(draft.size > 0);
    return () => dirty(false);
  }, [draft.size, dirty]);
  const group = report.families.find((f) => f.key === scope.family);
  const source =
    scope.family !== undefined
      ? group
        ? members(group)
        : []
      : scope.row
        ? rows.filter((r) => r.rowNumber === scope.row)
        : rows;
  const q = query.trim().toLowerCase();
  const filtered = q ? source.filter((r) => matches(r, q)) : source;
  const page = filtered.slice(start, start + 20);
  const batch = source.flatMap((r) => {
    const text = draft.get(r.rowNumber);
    return text !== undefined && text.trim() !== r.fields[field]
      ? [change(r, field, mapping[field]!, text)]
      : [];
  });
  if (!fields.length) return <p className="inspect">Map a column to edit rows.</p>;
  function setPageSelection(on: boolean) {
    const next = new Set(selected);
    for (const r of page) {
      if (on) next.add(r.rowNumber);
      else next.delete(r.rowNumber);
    }
    select(next);
  }
  const invalid = batch.some((e) => !e.after);
  if (preview)
    return (
      <div className="batch">
        <h3>Review {batch.length} changes</h3>
        <p>Review all staged rows, including those outside your search.</p>
        <div className="draftList">
          {batch.map((e) => (
            <div key={e.row} className="difference">
              <small className="mono">
                Row {e.row} · {e.sku} · {FIELD_LABELS[e.field]}
              </small>
              <del>{e.before || "Blank"}</del> → <ins>{e.after}</ins>
            </div>
          ))}
        </div>
        <div className="row-actions">
          <button className="btn btn-primary" onClick={() => apply(batch)}>
            Apply batch and recheck
          </button>
          <button className="btn" onClick={() => review(false)}>
            Back to sheet
          </button>
        </div>
      </div>
    );
  return (
    <div className="sheet">
      <div className="branchTop">
        <h3>
          {scope.family !== undefined ? scope.family : scope.row ? "Row " + scope.row : "All products"} ·{" "}
          {filtered.length} rows
        </h3>
        {(scope.row || scope.family) && (
          <button className="link" disabled={!!draft.size} onClick={clear}>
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
              search(e.target.value);
              move(0);
            }}
          />
        </label>
        <label>
          Editable column
          <select
            value={field}
            disabled={!!draft.size}
            onChange={(e) => {
              pick(e.target.value as FieldKey);
              fill("");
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
          <input value={value} onChange={(e) => fill(e.target.value)} />
        </label>
        <button
          className="btn"
          disabled={!value.trim() || !selected.size}
          onClick={() => {
            const next = new Map(draft);
            for (const n of selected) next.set(n, value);
            stage(next);
          }}
        >
          Fill {selected.size} selected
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
                  checked={!!page.length && page.every((r) => selected.has(r.rowNumber))}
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
            {page.map((r) => (
              <tr key={r.rowNumber} data-picked={selected.has(r.rowNumber)}>
                <td>
                  <input
                    aria-label={"Select row " + r.rowNumber}
                    type="checkbox"
                    checked={selected.has(r.rowNumber)}
                    onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(r.rowNumber);
                      else next.delete(r.rowNumber);
                      select(next);
                    }}
                  />
                </td>
                <td>
                  <small>{r.rowNumber}</small> {r.fields.item_sku || "No SKU"}
                </td>
                <td>
                  {r.fields.color_name} {r.fields.size_name}
                </td>
                <td>
                  <textarea
                    rows={field === "item_name" ? 2 : 1}
                    aria-label={FIELD_LABELS[field] + " row " + r.rowNumber}
                    value={draft.get(r.rowNumber) ?? r.fields[field]}
                    onChange={(e) => {
                      const next = new Map(draft);
                      if (e.target.value === r.fields[field]) next.delete(r.rowNumber);
                      else next.set(r.rowNumber, e.target.value);
                      stage(next);
                    }}
                  />
                  {draft.has(r.rowNumber) && <small>Was {r.fields[field] || "blank"}</small>}
                </td>
                <td>{index.get(r.rowNumber)?.length ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!page.length && <p>No matching rows.</p>}
      <Pager size={20} count={filtered.length} start={start} move={move} />
      {invalid && (
        <p role="alert">
          Blank replacements are disabled in bulk editing. Enter a value or restore the original cell.
        </p>
      )}
      <div className="row-actions">
        <button className="btn btn-primary" disabled={!batch.length || invalid} onClick={() => review(true)}>
          Review {batch.length} changes
        </button>
        <button
          className="btn"
          disabled={!draft.size && !selected.size}
          onClick={() => {
            stage(new Map());
            select(new Set());
            fill("");
          }}
        >
          Discard draft
        </button>
      </div>
    </div>
  );
}
function Compare({ rows, edits }: { rows: Map<number, Row>; edits: Change[] }) {
  const ids = [...new Set(edits.map((e) => e.row))];
  const [id, choose] = useState(ids[0]);
  const number = ids.includes(id) ? id : ids[0];
  const fields = rows.get(number)?.fields;
  if (!fields) return null;
  const before = { ...fields };
  const touched = edits.filter((e) => e.row === number);
  for (const e of touched) before[e.field] = e.before;
  const keys = new Set<FieldKey>([
    "color_name",
    "size_name",
    "standard_price",
    "sale_price",
    ...touched.map((e) => e.field),
  ]);
  keys.delete("item_name");
  return (
    <div className="compare">
      <label>
        Compare changed listings
        <select value={number} onChange={(e) => choose(Number(e.target.value))}>
          {ids.map((n) => (
            <option value={n} key={n}>
              Row {n} · {rows.get(n)?.fields.item_sku || "No SKU"}
            </option>
          ))}
        </select>
      </label>
      <div>
        {[before, fields].map((data, i) => (
          <article key={i}>
            <small className="mono">{i ? "REVIEWED" : "ORIGINAL"}</small>
            <h3>{data.item_name || "Untitled product"}</h3>
            {[...keys]
              .filter((k) => before[k] || fields[k])
              .map((k) => (
                <p key={k} data-changed={before[k] !== fields[k]}>
                  <b>{FIELD_LABELS[k]}</b> {data[k] || "Blank"}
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
              style={{ width: (100 * count) / Math.max(...groups.map((g) => g.count)) + "%" }}
            />
          </span>
          <b>{count}</b>
        </div>
      ))}
    </div>
  );
}
