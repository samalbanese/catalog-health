import { FIELDS, type FieldKey, type Row } from "@samalbanese/catalog-rules";
import type { Mapping } from "./parse/headers";
import type { Change } from "./repairs";

export const stages = ["Supplier", "Transformation", "Channel"] as const;
export type Stage = (typeof stages)[number];
const gaps = ["Missing SKU", "Duplicate SKU", "Missing column", "ID mismatch", "Missing ID"] as const;
type Reading = string | { gap: (typeof gaps)[number] };
type Repair = Pick<Change, "sku" | "field" | "before" | "after"> & { id: string; family: string };
export type Run = { at: number; feeds: Partial<Record<Stage, Reading[]>> };
export type Ledger = { version: 1; scope: string; created: number; repairs: Repair[]; runs: Run[] };
export const maxBytes = 16 * 1024 * 1024;
function index(rows: Row[]) {
  const map = new Map<string, Row | null>();
  for (const r of rows) {
    const sku = r.fields.item_sku;
    map.set(sku, map.has(sku) ? null : r);
  }
  return map;
}
export function start(scope: string, edits: Change[], rows: Row[]): Ledger {
  if (!scope.trim() || !edits.length) throw Error("Enter a catalog label and apply at least one change.");
  const bySku = index(rows);
  const repairs = edits.map(({ sku, field, before, after, row }) => {
    const target = bySku.get(sku);
    if (!sku || !target || target.rowNumber !== row || field === "item_sku")
      throw Error("Resolve missing, changed or duplicate SKUs before tracking repairs.");
    return {
      sku,
      field,
      before,
      after,
      id: target.fields.external_product_id || "",
      family: target.fields.parent_sku || sku,
    };
  });
  return { version: 1, created: Date.now(), scope: scope.trim(), repairs, runs: [] };
}
export function observe(book: Ledger, rows: Row[], mapping: Mapping): Reading[] {
  const bySku = index(rows);
  return book.repairs.map(({ sku, field, id }): Reading => {
    const row = bySku.get(sku);
    if (row === null) return { gap: "Duplicate SKU" };
    if (!row) return { gap: "Missing SKU" };
    if (mapping[field] == null) return { gap: "Missing column" };
    if (id && field !== "external_product_id") {
      if (!row.fields.external_product_id) return { gap: "Missing ID" };
      if (row.fields.external_product_id !== id) return { gap: "ID mismatch" };
    }
    return row.fields[field] ?? "";
  });
}
export const outcomes = ["Conflict", "Original", "Unverified", "Matched"] as const;
function classify(r: Repair, v: Reading | undefined): (typeof outcomes)[number] {
  return typeof v !== "string"
    ? "Unverified"
    : v === r.after
      ? "Matched"
      : v === r.before
        ? "Original"
        : "Conflict";
}
export function review(book: Ledger, position = book.runs.length - 1) {
  const run = book.runs[position];
  return book.repairs
    .map((repair, i) => {
      const readings = stages.map((s) => run.feeds[s]?.[i]);
      const states = readings.map((v) => classify(repair, v));
      const status = states[2];
      const first = states.findIndex((s) => s === "Conflict" || s === "Original");
      const gap = first >= 0 && states.slice(0, first).includes("Unverified");
      // An upstream change that was corrected downstream cannot explain a later divergence.
      const recovered = first >= 0 && states.slice(first + 1).includes("Matched");
      const owner =
        status === "Matched"
          ? "Closed"
          : status === "Unverified" || gap || recovered
            ? "Catalog operator"
            : ["Supplier review", "Mapping owner", "Channel operations"][first];
      let previous;
      for (let j = position - 1; j >= 0; j--) {
        const prior = classify(repair, book.runs[j].feeds.Channel?.[i]);
        if (prior !== "Unverified") {
          previous = prior;
          break;
        }
      }
      const reopened = previous === "Matched" && (status === "Original" || status === "Conflict");
      return { repair, readings, status, owner, reopened, first: first < 0 ? null : stages[first], gap };
    })
    .sort(
      (a, b) =>
        Number(b.reopened) - Number(a.reopened) || outcomes.indexOf(a.status) - outcomes.indexOf(b.status),
    );
}
export function record(book: Ledger, run: Run): Ledger {
  const last = book.runs.at(-1);
  if (!Number.isSafeInteger(run.at) || run.at < book.created || run.at < (last?.at ?? 0))
    throw Error("Stale feed. Use a capture time after approval and the latest check.");
  if (run.at > Date.now()) throw Error("The capture time is in the future.");
  if (!run.feeds.Channel) throw Error("Choose a channel export.");
  if (last?.at === run.at) {
    if (stages.every((s) => JSON.stringify(run.feeds[s]) === JSON.stringify(last.feeds[s]))) return book;
    throw Error("This time already has different evidence. Check the capture time.");
  }
  return { ...book, runs: [...book.runs, run] };
}
export function parseLedger(text: string): Ledger {
  const b: Ledger = JSON.parse(text);
  const invalid = () => {
    throw Error("Invalid repair file. Use a version 1 verification JSON from Studio.");
  };
  const string = (s: unknown) => typeof s === "string";
  const time = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= Date.now();
  if (
    b?.version !== 1 ||
    !string(b.scope) ||
    !b.scope.trim() ||
    !time(b.created) ||
    !Array.isArray(b.repairs) ||
    !b.repairs.length ||
    !Array.isArray(b.runs)
  )
    invalid();
  const keys = new Set<string>();
  for (const e of b.repairs) {
    if (
      !e ||
      ![e.sku, e.id, e.family, e.before, e.after].every(string) ||
      !e.sku.trim() ||
      e.sku.trim() !== e.sku ||
      !FIELDS.includes(e.field as FieldKey) ||
      e.field === "item_sku" ||
      e.before === e.after
    )
      invalid();
    const k = JSON.stringify([e.sku, e.field]);
    if (keys.has(k)) invalid();
    keys.add(k);
  }
  let previous = b.created - 1;
  for (const run of b.runs) {
    if (!time(run?.at) || run.at <= previous || !run.feeds?.Channel) invalid();
    previous = run.at;
    for (const [s, values] of Object.entries(run.feeds)) {
      if (
        !stages.includes(s as Stage) ||
        !Array.isArray(values) ||
        values.length !== b.repairs.length ||
        values.some((v) => typeof v !== "string" && !gaps.includes(v?.gap))
      )
        invalid();
    }
  }
  return b;
}
export function summary(results: ReturnType<typeof review>) {
  return [
    "Catalog verification | Channel export",
    ...outcomes.map((s) => s + ": " + results.filter((r) => r.status === s).length),
    "Reopened (included above): " + results.filter((r) => r.reopened).length,
    "Counts are fields. A match confirms only the supplied export, not marketplace acceptance.",
  ].join("\n");
}
