import { useEffect, useMemo, useRef, useState } from "react";
import { exampleRules, type Row } from "@samalbanese/catalog-rules";
import { compare, predict, statuses, targets } from "../intelligence";
import { createChecker, type Loaded } from "../parse/client";
import type { Mapping } from "../parse/headers";
import { catalogCsv, type Change } from "../repairs";
import { downloadText, sampleFile } from "../sample";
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
  const [statusFilter, setStatusFilter] = useState("Differences");
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(30);

  const filtered = groups.filter(
    (group) =>
      (statusFilter === "Differences" ? group.status !== "Unchanged" : statusFilter === group.status) &&
      group.sku.toLowerCase().includes(searchQuery.trim().toLowerCase()),
  );

  function exportCsv() {
    const data = [
      ["sku", "status", "previous_rows", "current_rows", "field", "previous_value", "current_value"],
    ];
    for (const group of filtered) {
      const base = [
        group.sku,
        group.status,
        group.past.map((row) => row.rowNumber).join(" "),
        group.current.map((row) => row.rowNumber).join(" "),
      ];
      if (group.fields.length) {
        for (const field of group.fields) {
          data.push([...base, field, group.past[0].fields[field], group.current[0].fields[field]]);
        }
      } else {
        data.push([...base, "", "", ""]);
      }
    }
    downloadText("catalog-differences.csv", catalogCsv(data), "text/csv");
  }

  return (
    <>
      <div className="stats">
        {statuses.map((status) => (
          <button
            type="button"
            key={status}
            aria-pressed={statusFilter === status}
            onClick={() => {
              setStatusFilter(status === statusFilter ? "Differences" : status);
              setVisibleLimit(30);
            }}
          >
            <strong>{groups.filter((group) => group.status === status).length}</strong>
            {status}
          </button>
        ))}
      </div>
      <p>
        {shared.length} shared fields compared by exact SKU. Blank and duplicate SKUs are grouped as
        ambiguous.{" "}
        {oneSided.length > 0 &&
          `Skipped columns present on just one side: ${oneSided.map((f) => FIELD_LABELS[f]).join(", ")}. `}
        {!shared.length && "Only SKU membership can be checked."}
      </p>
      <div className="editTools">
        <label>
          Find SKU
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleLimit(30);
            }}
          />
        </label>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setStatusFilter("Differences");
            setSearchQuery("");
            setVisibleLimit(30);
          }}
        >
          All differences
        </button>
        <button type="button" className="btn btn-primary" disabled={!filtered.length} onClick={exportCsv}>
          Export comparison CSV
        </button>
      </div>
      <p className="mono">
        {statusFilter} · {filtered.length} groups
      </p>
      {filtered.slice(0, visibleLimit).map((group) => (
        <div className="changeLine" key={group.sku}>
          <div>
            <b>{group.sku || "Missing SKU"}</b>
            <small>{group.status}</small>
          </div>
          <div>
            <small>
              Previous rows {group.past.map((row) => row.rowNumber).join(", ") || "—"} → Current rows{" "}
              {group.current.map((row) => row.rowNumber).join(", ") || "—"}
            </small>
            {group.fields.map((field) => (
              <p key={field}>
                <strong>{FIELD_LABELS[field]}</strong> <del>{group.past[0].fields[field] || "Blank"}</del> →{" "}
                <ins>{group.current[0].fields[field] || "Blank"}</ins>
              </p>
            ))}
            {group.status !== "Ambiguous" && !group.fields.length && (
              <p>{(group.current[0] ?? group.past[0]).fields.item_name}</p>
            )}
          </div>
        </div>
      ))}
      {visibleLimit < filtered.length && (
        <button type="button" className="btn" onClick={() => setVisibleLimit(visibleLimit + 30)}>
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
  const [previous, setPrevious] = useState<Previous>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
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
    setPrevious(undefined);
    setPending(false);
    setManual(undefined);
    setError("");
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
      setPrevious({ name: file.name, rows: result.rows, mapping: columns });
    } catch (e) {
      if (worker.current === client) setError((e as Error).message);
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
          <button type="button" className="btn" onClick={() => read(sampleFile())}>
            Use original sample
          </button>
        )}
        {(previous || pending || manual) && (
          <button type="button" className="link" onClick={clear}>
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
          onRun={(nextMapping) => read(manual.file, nextMapping)}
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
  const [selected, setSelected] = useState(new Map<number, string>());
  const [visibleLimit, setVisibleLimit] = useState(30);
  const [fieldFilter, setFieldFilter] = useState("");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    dirty(selected.size > 0);
    return () => dirty(false);
  }, [selected.size, dirty]);

  const products = useMemo(() => new Map(rows.map((row) => [row.rowNumber, row.fields])), [rows]);
  const visible = predictions
    .map((prediction, index) => ({ ...prediction, index }))
    .filter((prediction) => !fieldFilter || prediction.edit.field === fieldFilter);
  const batch = [...selected].map(([index, value]) => ({ ...predictions[index].edit, after: value.trim() }));

  function updateSelection(index: number, value?: string) {
    const next = new Map(selected);
    if (value === undefined) next.delete(index);
    else next.set(index, value);
    setSelected(next);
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

      {confirming ? (
        <>
          <h3>Confirm selected values</h3>
          {batch.map((edit) => (
            <div className="changeLine" key={`${edit.row}:${edit.field}`}>
              <strong>
                {edit.sku} · Row {edit.row}
              </strong>
              <span>
                {FIELD_LABELS[edit.field]} → <ins>{edit.after}</ins>
              </span>
            </div>
          ))}
          <div className="row-actions">
            <button type="button" className="btn btn-primary" onClick={() => apply(batch)}>
              Apply approved values
            </button>
            <button type="button" className="btn" onClick={() => setConfirming(false)}>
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
                value={fieldFilter}
                onChange={(e) => {
                  setFieldFilter(e.target.value);
                  setVisibleLimit(30);
                }}
              >
                <option value="">All attributes</option>
                {targets.map((field) => (
                  <option key={field} value={field}>
                    {FIELD_LABELS[field]}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!batch.length || batch.some((edit) => !edit.after)}
              onClick={() => setConfirming(true)}
            >
              Review {batch.length} selected values
            </button>
          </div>
          {!visible.length && (
            <p>
              No supported predictions here. The model skips conflicting examples and needs two matching SKUs.
            </p>
          )}
          {visible.slice(0, visibleLimit).map(({ index, edit, feature, support }) => (
            <div key={index} className="changeLine">
              <div>
                <strong>{edit.sku}</strong>
                <p>{products.get(edit.row)?.item_name}</p>
                <small>
                  Row {edit.row} · {FIELD_LABELS[edit.field]}
                </small>
              </div>
              <div>
                <label>
                  <input
                    type="checkbox"
                    checked={selected.has(index)}
                    onChange={(e) => updateSelection(index, e.target.checked ? edit.after : undefined)}
                  />{" "}
                  Suggest <ins>{edit.after}</ins>
                </label>
                <small>
                  {feature} · {support.length} supporting SKUs
                </small>
                <details className="evidence">
                  <summary>See examples</summary>
                  {support.slice(0, 6).map((rowNumber) => (
                    <p key={rowNumber}>
                      Row {rowNumber} · {products.get(rowNumber)?.item_sku} ·{" "}
                      {products.get(rowNumber)?.item_name} · {products.get(rowNumber)?.[edit.field]}
                    </p>
                  ))}
                </details>
                <small>
                  Source rows {support.slice(0, 6).join(", ")}
                  {support.length > 6 ? " …" : ""}
                </small>
                {selected.has(index) && (
                  <input
                    aria-label={`Approved ${FIELD_LABELS[edit.field]} row ${edit.row}`}
                    value={selected.get(index)}
                    onChange={(e) => updateSelection(index, e.target.value)}
                  />
                )}
              </div>
            </div>
          ))}
          {visibleLimit < visible.length && (
            <button type="button" className="btn" onClick={() => setVisibleLimit(visibleLimit + 30)}>
              Show more suggestions
            </button>
          )}
        </>
      )}
    </div>
  );
}
