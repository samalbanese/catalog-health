import { CHECKS, NEEDS } from "./catalog.ts";
import { RUN } from "./checks.ts";
import { readExports } from "./read.ts";
import { SEVERITIES, type Code, type Finding, type Problem, type Report, type SourceFile } from "./types.ts";
import { count } from "./words.ts";

/** Read one or more Shopify exports and run every check over the active products. */
export function examine(files: SourceFile[]): Report {
  const shop = readExports(files);
  const findings: Finding[] = [];
  const problems: Problem[] = [];
  const notes: string[] = [];

  for (const code of Object.keys(RUN) as Code[]) {
    const result = RUN[code](shop);
    notes.push(...(result.notes ?? []));
    if (!result.findings.length) continue;
    // Not push(...): a large shop has more findings than a call can take arguments.
    for (const f of result.findings) findings.push(f);
    problems.push({
      ...CHECKS[code],
      severity: result.findings[0].severity,
      code,
      products: new Set(result.findings.map((f) => f.product)).size,
      cells: result.findings.reduce((n, f) => n + f.cells.length, 0),
      spellings: result.spellings ?? [],
    });
  }
  problems.sort(
    (a, b) =>
      Number(a.optional ?? false) - Number(b.optional ?? false) ||
      SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity),
  );

  for (const { field, says } of NEEDS) {
    const without = shop.files.filter((f) => f.headers[field] === undefined).map((f) => f.name);
    if (!without.length) continue;
    const where = without.length < shop.files.length ? ` in ${without.join(", ")}` : "";
    notes.push(`${says} were not checked${where}, because that column is not in the file.`);
  }
  if (shop.repeated)
    notes.push(`${count(shop.repeated, "product")} appeared in more than one file. The first copy was used.`);

  const worstOf = new Map<number, number>();
  for (const f of findings) {
    if (CHECKS[f.code].optional) continue;
    const at = SEVERITIES.indexOf(f.severity);
    if (at < (worstOf.get(f.product) ?? SEVERITIES.length)) worstOf.set(f.product, at);
  }
  const worst = { money: 0, sales: 0, tidy: 0 };
  for (const at of worstOf.values()) worst[SEVERITIES[at]]++;

  return {
    files: shop.files,
    products: shop.products,
    findings,
    problems,
    notes,
    summary: {
      rows: shop.rowCount,
      variants: shop.products.reduce((n, p) => n + p.variants.length, 0),
      active: shop.products.length,
      draft: shop.draft,
      archived: shop.archived,
      otherStatus: shop.otherStatus,
      worst,
      clean: shop.products.length - worstOf.size,
    },
  };
}
