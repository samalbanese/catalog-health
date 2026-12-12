import { FIELDS, parentage, type Row, type FieldKey } from "@samalbanese/catalog-rules";
import type { Mapping } from "./parse/headers";
import { change, type Change } from "./repairs.ts";

export const statuses = ["Changed", "Added", "Removed", "Ambiguous", "Unchanged"] as const;
export interface Delta {
  sku: string;
  status: (typeof statuses)[number];
  past: Row[];
  current: Row[];
  fields: FieldKey[];
}
function index(rows: Row[]) {
  const map = new Map<string, Row[]>();
  for (const r of rows) {
    const key = r.fields.item_sku;
    const group = map.get(key) ?? [];
    group.push(r);
    map.set(key, group);
  }
  return map;
}
export function compare(past: Row[], current: Row[], a: Mapping, b: Mapping) {
  const left = index(past),
    right = index(current);
  const shared = FIELDS.filter((f) => a[f] != null && b[f] != null && f !== "item_sku");
  const oneSided = FIELDS.filter((f) => (a[f] != null) !== (b[f] != null));
  const groups: Delta[] = [];
  for (const sku of new Set([...left.keys(), ...right.keys()])) {
    const before = left.get(sku) ?? [],
      after = right.get(sku) ?? [];
    const ambiguous = !sku || before.length > 1 || after.length > 1;
    const fields =
      !ambiguous && before.length && after.length
        ? shared.filter((f) => before[0].fields[f] !== after[0].fields[f])
        : [];
    const status = ambiguous
      ? "Ambiguous"
      : !before.length
        ? "Added"
        : !after.length
          ? "Removed"
          : fields.length
            ? "Changed"
            : "Unchanged";
    groups.push({ sku, status, fields, past: before, current: after });
  }
  return { groups, shared, oneSided };
}
export const targets = ["material_type", "department_name", "brand_name", "color_name", "size_name"] as const;
type Target = (typeof targets)[number];
export interface Prediction {
  edit: Change;
  support: number[];
  feature: string;
}
function tokens(text: string) {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}
// Encode stable group keys and variant tokens separately to avoid treating sibling colors as identical.
function features(row: Row, field: Target) {
  const f = row.fields;
  const keys: string[] = [];
  if (field === "size_name" || field === "color_name") {
    const parts = f.item_sku.split(/[-_.]/);
    if (parts.length >= 3) {
      const code = parts.at(field === "size_name" ? -1 : -2);
      if (code) keys.push("SKU " + (field === "size_name" ? "last" : "penultimate") + " segment · " + code);
    }
    const title = f.item_name.split(",");
    if (title.length >= 3) {
      const label = title.at(field === "size_name" ? -1 : -2)?.trim();
      if (label) keys.push("Title segment · " + label.toLowerCase());
    }
  } else {
    if (f.parent_sku) keys.push("Parent SKU · " + f.parent_sku);
    if (f.style_number) keys.push("Style · " + f.style_number);
    const name = tokens(f.item_name.split(",")[0]).join(" ");
    if (name.length >= 8) keys.push("Title stem · " + name);
  }
  return keys;
}
// Train a multinomial naive Bayes classifier per target. Unknown tokens carry no evidence.
// Count only observed features. Add-one smoothing prevents any token from dictating the result.
function train(rows: Row[], field: Target) {
  const classes = new Map<string, { count: number; tokenCount: number; tokens: Map<string, number> }>();
  const vocabulary = new Set<string>();
  let total = 0;
  for (const r of rows) {
    const value = r.fields[field];
    if (!value || /^[=+@-]/.test(value)) continue;
    const model = classes.get(value) ?? { count: 0, tokenCount: 0, tokens: new Map<string, number>() };
    model.count++;
    total++;
    for (const token of features(r, field)) {
      vocabulary.add(token);
      model.tokenCount++;
      model.tokens.set(token, (model.tokens.get(token) ?? 0) + 1);
    }
    classes.set(value, model);
  }
  const cache = new Map<string, string | null>();
  return (input: string[]) => {
    const known = input.filter((t) => vocabulary.has(t));
    if (!known.length || classes.size > 500) return null;
    const key = JSON.stringify(known);
    if (cache.has(key)) return cache.get(key);
    let first = -Infinity,
      second = -Infinity,
      label = null;
    for (const [value, model] of classes) {
      let score = Math.log(model.count / total);
      for (const token of known)
        score += Math.log(((model.tokens.get(token) ?? 0) + 1) / (model.tokenCount + vocabulary.size));
      if (score > first) {
        second = first;
        first = score;
        label = value;
      } else second = Math.max(second, score);
    }
    const result = first - second >= Math.log(2) ? label : null;
    cache.set(key, result);
    return result;
  };
}
export function predict(rows: Row[], mapping: Mapping) {
  const unique = index(rows);
  const candidates = rows.filter(
    (r) => r.fields.item_sku && unique.get(r.fields.item_sku)?.length === 1 && parentage(r) !== "parent",
  );
  const predictions: Prediction[] = [];
  let missing = 0;
  for (const field of targets) {
    const column = mapping[field];
    if (column == null) continue;
    const gaps = candidates.filter((r) => !r.fields[field]);
    if (!gaps.length) continue;
    missing += gaps.length;
    const classify = train(candidates, field);
    const leaves = new Map<string, { value: string; support: number[] }>();
    for (const r of candidates) {
      const v = r.fields[field];
      if (!v || /^[=+@-]/.test(v)) continue;
      for (const key of features(r, field)) {
        const leaf = leaves.get(key) ?? { value: v, support: [] };
        if (leaf.value !== v) leaf.value = "";
        leaf.support.push(r.rowNumber);
        leaves.set(key, leaf);
      }
    }
    for (const row of gaps) {
      const matches = features(row, field)
        .map((key) => ({ key, leaf: leaves.get(key) }))
        .filter((m) => m.leaf?.support.length);
      const best = matches.find((m) => m.leaf!.support.length >= 2 && m.leaf!.value);
      if (!best || matches.some((m) => m.leaf!.value !== best.leaf!.value)) continue;
      // Style codes and titles can be reused across unrelated products.
      if (
        field === "material_type" &&
        (!row.fields.parent_sku ||
          !best.key.startsWith("Parent SKU") ||
          (unique.get(row.fields.parent_sku)?.length ?? 0) !== 1 ||
          parentage(unique.get(row.fields.parent_sku)![0]) !== "parent")
      )
        continue;
      const { value, support } = best.leaf!;
      if (field === "material_type") {
        const material = unique.get(row.fields.parent_sku)![0].fields.material_type;
        if (material && material !== value) continue;
      }
      if (classify(features(row, field)) !== value) continue;
      if (
        (field === "color_name" || field === "size_name") &&
        (!tokens(value).length ||
          !(" " + tokens(row.fields.item_name).join(" ") + " ").includes(" " + tokens(value).join(" ") + " "))
      )
        continue;
      predictions.push({ edit: change(row, field, column, value), support, feature: best.key });
    }
  }
  return { predictions, missing };
}
