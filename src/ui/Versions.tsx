import { useState, useMemo, useRef, useEffect } from "react";
import { exampleRules, type Row } from "@samalbanese/catalog-rules";
import type { Mapping } from "../parse/headers";
import { createChecker, type Loaded } from "../parse/client";
import { compare, statuses, predict, targets } from "../intelligence";
import { catalogCsv, type Change } from "../repairs";
import { sampleFile, downloadText } from "../sample";
import { FIELD_LABELS } from "./labels";
import { MappingStep } from "./MappingStep";

interface Source {
  rows: Row[];
  mapping: Mapping;
}
interface Previous extends Source {
  name: string;
}
function Deltas({ previous, rows, mapping }: { previous: Previous } & Source) {
  const { groups, shared, oneSided } = useMemo(
    () => compare(previous.rows, rows, previous.mapping, mapping),
    [previous, rows, mapping],
  );
  const [status, choose] = useState("Differences"),
    [query, search] = useState(""),
    [limit, more] = useState(30);
  const filtered = groups.filter(
    (g) =>
      (status === "Differences" ? g.status !== "Unchanged" : status === g.status) &&
      g.sku.toLowerCase().includes(query.trim().toLowerCase()),
  );
  function exportCsv() {
    const data = [
      ["sku", "status", "previous_rows", "current_rows", "field", "previous_value", "current_value"],
    ];
    for (const g of filtered) {
      const base = [
        g.sku,
        g.status,
        g.past.map((r) => r.rowNumber).join(" "),
        g.current.map((r) => r.rowNumber).join(" "),
      ];
      if (g.fields.length)
        for (const f of g.fields) data.push([...base, f, g.past[0].fields[f], g.current[0].fields[f]]);
      else data.push([...base, "", "", ""]);
    }
    downloadText("catalog-differences.csv", catalogCsv(data), "text/csv");
  }
  return (
    <>
      <div className="stats">
        {statuses.map((s) => (
          <button
            key={s}
            aria-pressed={status === s}
            onClick={() => {
              choose(s === status ? "Differences" : s);
              more(30);
            }}
          >
            <strong>{groups.filter((g) => g.status === s).length}</strong>
            {s}
          </button>
        ))}
      </div>
      <p>
        {shared.length} shared fields compared by exact SKU. Blank and duplicate SKUs are grouped as
        ambiguous.{" "}
        {oneSided.length > 0 &&
          "Skipped columns present on just one side: " +
            oneSided.map((f) => FIELD_LABELS[f]).join(", ") +
            ". "}
        {!shared.length && "Only SKU membership can be checked."}
      </p>
      <div className="editTools">
        <label>
          Find SKU
          <input
            type="search"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              more(30);
            }}
          />
        </label>
        <button
          className="btn"
          onClick={() => {
            choose("Differences");
            search("");
            more(30);
          }}
        >
          All differences
        </button>
        <button className="btn btn-primary" disabled={!filtered.length} onClick={exportCsv}>
          Export comparison CSV
        </button>
      </div>
      <p className="mono">
        {status} · {filtered.length} groups
      </p>
      {filtered.slice(0, limit).map((g) => (
        <div className="changeLine" key={g.sku}>
          <div>
            <b>{g.sku || "Missing SKU"}</b>
            <small>{g.status}</small>
          </div>
          <div>
            <small>
              Previous rows {g.past.map((r) => r.rowNumber).join(", ") || "—"} → Current rows{" "}
              {g.current.map((r) => r.rowNumber).join(", ") || "—"}
            </small>
            {g.fields.map((f) => (
              <p key={f}>
                <strong>{FIELD_LABELS[f]}</strong> <del>{g.past[0].fields[f] || "Blank"}</del> →{" "}
                <ins>{g.current[0].fields[f] || "Blank"}</ins>
              </p>
            ))}
            {g.status !== "Ambiguous" && !g.fields.length && (
              <p>{(g.current[0] ?? g.past[0]).fields.item_name}</p>
            )}
          </div>
        </div>
      ))}
      {limit < filtered.length && (
        <button className="btn" onClick={() => more(limit + 30)}>
          Show more differences
        </button>
      )}
    </>
  );
}
export function Versions({
  rows,
  mapping,
  name,
  sample,
  active,
}: Source & { active: boolean; name: string; sample: boolean }) {
  const worker = useRef<ReturnType<typeof createChecker> | null>(null);
  const [previous, save] = useState<Previous>(),
    [pending, setPending] = useState(false),
    [error, fail] = useState("");
  const [manual, setManual] = useState<{ file: File; data: Loaded }>();
  useEffect(
    () => () => {
      worker.current?.dispose();
      worker.current = null;
    },
    [],
  );
  function clear() {
    worker.current?.dispose();
    worker.current = null;
    save(undefined);
    setPending(false);
    setManual(undefined);
    fail("");
  }
  async function read(file: File, columns?: Mapping) {
    if (!columns) {
      clear();
      worker.current = createChecker();
    }
    const client = worker.current!;
    setPending(true);
    let waitForMapping = false;
    try {
      if (!columns) {
        const data = await client.load(file);
        if (client !== worker.current) return;
        if (!data.detection.confident) {
          waitForMapping = true;
          setManual({ file, data });
          return;
        }
        columns = data.detection.mapping;
      }
      const result = await client.check(columns, exampleRules);
      if (client !== worker.current) return;
      save({ name: file.name, rows: result.rows, mapping: columns });
    } catch (e) {
      if (worker.current === client) fail((e as Error).message);
    } finally {
      if (client === worker.current) {
        setPending(false);
        if (!waitForMapping) {
          setManual(undefined);
          client.dispose();
          worker.current = null;
        }
      }
    }
  }
  return (
    <div className="deskPanel">
      <h3>Compare catalogs</h3>
      <p>
        The open catalog is the current version. Load a previous export to see additions, removals and changes
        as you make repairs.
      </p>
      <div className="editTools">
        <label>
          Previous catalog
          <input
            type="file"
            accept=".csv,.tsv,.txt,.xlsx,.xls,.xlsm"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void read(file);
              e.target.value = "";
            }}
          />
        </label>
        {sample && (
          <button className="btn" onClick={() => read(sampleFile())}>
            Use original sample
          </button>
        )}
        {(previous || pending || manual) && (
          <button className="link" onClick={clear}>
            Clear comparison
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {pending && <p role="status">Reading previous file…</p>}
      {manual && !pending && (
        <MappingStep
          loaded={manual.data}
          fileName={manual.file.name}
          onRun={(m) => read(manual.file, m)}
          onCancel={clear}
        />
      )}
      {previous && active && (
        <>
          <div className="filePair">
            <span>Previous · {previous.name}</span>
            <span>Current · {name} + applied edits</span>
          </div>
          <Deltas previous={previous} rows={rows} mapping={mapping} />
        </>
      )}
    </div>
  );
}
export function Enrich({
  rows,
  mapping,
  apply,
  dirty,
}: Source & { dirty: (value: boolean) => void; apply: (batch: Change[]) => void }) {
  const { predictions, missing } = useMemo(() => predict(rows, mapping), [rows, mapping]);
  const [selected, select] = useState(new Map<number, string>());
  useEffect(() => {
    dirty(selected.size > 0);
    return () => dirty(false);
  }, [selected.size, dirty]);
  const products = useMemo(() => new Map(rows.map((r) => [r.rowNumber, r.fields])), [rows]);
  const [limit, more] = useState(30);
  const [filter, pick] = useState("");
  const visible = predictions.map((p, i) => ({ ...p, i })).filter((p) => !filter || p.edit.field === filter);
  const [confirm, review] = useState(false);
  const batch = [...selected].map(([i, value]) => ({ ...predictions[i].edit, after: value.trim() }));
  function update(i: number, v?: string) {
    const next = new Map(selected);
    if (v === undefined) next.delete(i);
    else next.set(i, v);
    select(next);
  }
  return (
    <div className="deskPanel">
      <h3>Attribute enrichment</h3>
      <p>
        A local naïve Bayes model learns from unique, non-parent SKUs. Suggestions require agreement with at
        least two supporting examples. Only blank mapped fields qualify. Check the evidence against product
        records before approving.
      </p>
      <div className="metrics">
        <div>
          <small>Eligible blanks</small>
          {missing}
        </div>
        <div>
          <small>Suggestions</small>
          {predictions.length}
        </div>
        <div>
          <small>Insufficient evidence</small>
          {missing - predictions.length}
        </div>
      </div>
      {confirm ? (
        <>
          <h3>Confirm selected values</h3>
          {batch.map((e) => (
            <div className="changeLine" key={e.row + ":" + e.field}>
              <strong>
                {e.sku} · Row {e.row}
              </strong>
              <span>
                {FIELD_LABELS[e.field]} → <ins>{e.after}</ins>
              </span>
            </div>
          ))}
          <div className="row-actions">
            <button className="btn btn-primary" onClick={() => apply(batch)}>
              Apply approved values
            </button>
            <button className="btn" onClick={() => review(false)}>
              Back to suggestions
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="editTools">
            <label>
              Attribute
              <select
                value={filter}
                onChange={(e) => {
                  pick(e.target.value);
                  more(30);
                }}
              >
                <option value="">All attributes</option>
                {targets.map((f) => (
                  <option key={f} value={f}>
                    {FIELD_LABELS[f]}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="btn btn-primary"
              disabled={!batch.length || batch.some((e) => !e.after)}
              onClick={() => review(true)}
            >
              Review {batch.length} selected values
            </button>
          </div>
          {!visible.length && (
            <p>
              No supported predictions here. The model skips conflicting examples and needs two matching SKUs.
            </p>
          )}
          {visible.slice(0, limit).map(({ i, edit: e, feature, support }) => (
            <div key={i} className="changeLine">
              <div>
                <strong>{e.sku}</strong>
                <p>{products.get(e.row)?.item_name}</p>
                <small>
                  Row {e.row} · {FIELD_LABELS[e.field]}
                </small>
              </div>
              <div>
                <label>
                  <input
                    type="checkbox"
                    checked={selected.has(i)}
                    onChange={(ev) => update(i, ev.target.checked ? e.after : undefined)}
                  />{" "}
                  Suggest <ins>{e.after}</ins>
                </label>
                <small>
                  {feature} · {support.length} supporting SKUs
                </small>
                <details className="evidence">
                  <summary>See examples</summary>
                  {support.slice(0, 6).map((n) => (
                    <p key={n}>
                      Row {n} · {products.get(n)?.item_sku} · {products.get(n)?.item_name} ·{" "}
                      {products.get(n)?.[e.field]}
                    </p>
                  ))}
                </details>
                <small>
                  Source rows {support.slice(0, 6).join(", ")}
                  {support.length > 6 ? " …" : ""}
                </small>
                {selected.has(i) && (
                  <input
                    aria-label={"Approved " + FIELD_LABELS[e.field] + " row " + e.row}
                    value={selected.get(i)}
                    onChange={(ev) => update(i, ev.target.value)}
                  />
                )}
              </div>
            </div>
          ))}
          {limit < visible.length && (
            <button className="btn" onClick={() => more(limit + 30)}>
              Show more suggestions
            </button>
          )}
        </>
      )}
    </div>
  );
}
