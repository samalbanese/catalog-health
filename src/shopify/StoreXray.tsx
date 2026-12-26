import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  SEVERITIES,
  type Code,
  type Field,
  type Finding,
  type Problem,
  type Product,
  type Report,
  type Variant,
} from "@samalbanese/shopify-xray";
import { downloadText } from "../sample";
import baseStyles from "../review/screen.css?inline";
import { examineFiles, sampleShop } from "./client";
import { fixList, reportHtml } from "./output";
import { BlankWall, Wall } from "./Wall";
import { indexReport, number, plural, select, SEVERITY_LABEL } from "./view";
import styles from "./xray.css?inline";

const PAGE = 25;
const WORK_WITH_ME = "https://samalbanese.com/work-with-me";
const FILE_TYPES = ".csv,.txt,.tsv,.xlsx,.zip";

/** Shows text with stray spaces made visible, since they are often the whole problem. */
function Value({ children }: { children: string }) {
  if (!children) return <i className="none">blank</i>;
  const [, before, text, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(children)!;
  const dots = (s: string) => s && <span title="A stray space">{"␣".repeat(s.length)}</span>;
  return (
    <>
      {dots(before)}
      {text}
      {dots(after)}
    </>
  );
}

function ProblemList({
  report,
  code,
  onPick,
}: {
  report: Report;
  code: Code | null;
  onPick: (code: Code | null) => void;
}) {
  const groups: { key: string; label: string; says?: string; list: Problem[] }[] = [
    ...SEVERITIES.map((s) => ({
      key: s,
      label: SEVERITY_LABEL[s],
      list: report.problems.filter((p) => p.severity === s && !p.optional),
    })),
    {
      key: "optional",
      label: "Optional",
      says: "Not a mistake, so it doesn’t color the wall.",
      list: report.problems.filter((p) => p.optional),
    },
  ];
  return (
    <div className="problems">
      {groups.map(
        ({ key, label, says, list }) =>
          list.length > 0 && (
            <section key={key} className={key}>
              <h2>{label}</h2>
              {says && <p>{says}</p>}
              <ul>
                {list.map((p) => (
                  <li key={p.code}>
                    <button
                      aria-expanded={code === p.code}
                      aria-label={`${p.title}, ${plural(p.products, "product")}`}
                      onClick={() => onPick(code === p.code ? null : p.code)}
                    >
                      <span>{p.title}</span>
                      <b>{number(p.products)}</b>
                    </button>
                    {code === p.code && (
                      <div className="about">
                        <p>{p.why}</p>
                        <p>
                          <strong>Fix:</strong> {p.fix}
                        </p>
                        {p.spellings.length > 0 && <Spellings problem={p} />}
                        <p>
                          <strong>Fine to leave when:</strong> {p.fine}
                        </p>
                        <button
                          className="secondary toList"
                          onClick={() => document.querySelector(".lines")?.scrollIntoView()}
                        >
                          See which {p.products === 1 ? "product" : `${number(p.products)} products`}
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
    </div>
  );
}

function Spellings({ problem }: { problem: Problem }) {
  const [all, setAll] = useState(false);
  const shown = all ? problem.spellings : problem.spellings.slice(0, 5);
  return (
    <>
      <table>
        <caption>Products using each spelling</caption>
        <tbody>
          {shown.map((group, i) => (
            <tr key={i}>
              <th scope="row">{group.label}</th>
              <td>
                {group.spellings.map((s) => (
                  <span key={s.value}>
                    <Value>{s.value}</Value> <b>{number(s.products)}</b>
                  </span>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {shown.length < problem.spellings.length && (
        <button className="textButton" onClick={() => setAll(true)}>
          Show all {problem.spellings.length}
        </button>
      )}
    </>
  );
}

const VARIANT_FIELDS: { field: Field; label: string; value: (v: Variant) => string }[] = [
  { field: "price", label: "Price", value: (v) => v.priceText },
  { field: "compareAt", label: "Compare-at", value: (v) => v.compareAtText },
  { field: "grams", label: "Grams", value: (v) => v.gramsText },
  { field: "sku", label: "SKU", value: (v) => v.sku },
  { field: "barcode", label: "Barcode", value: (v) => v.barcode },
];

function VariantTable({ product, findings }: { product: Product; findings: Finding[] }) {
  const bad = new Set(findings.flatMap((f) => f.cells.map((c) => `${c.file}:${c.row}:${c.field}`)));
  const isBad = (v: Variant, field: Field) => bad.has(`${v.file}:${v.row}:${field}`);
  const columns = VARIANT_FIELDS.filter(
    ({ field }) => field === "price" || product.variants.some((v) => isBad(v, field)),
  );
  return (
    <div className="variants" tabIndex={0} role="region" aria-label="Variants in the file">
      <table>
        <thead>
          <tr>
            <th scope="col">Row</th>
            <th scope="col">Variant</th>
            {columns.map((c) => (
              <th scope="col" key={c.field}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {product.variants.map((v) => (
            <tr key={`${v.file}:${v.row}`}>
              <td>{v.row}</td>
              <th scope="row">
                {v.label
                  ? v.options.map((o, i) => {
                      const field = `option${i + 1}Value` as Field;
                      return (
                        <span key={i}>
                          {i > 0 && " / "}
                          {isBad(v, field) ? (
                            <mark>
                              <Value>{o}</Value>
                            </mark>
                          ) : (
                            o
                          )}
                        </span>
                      );
                    })
                  : "Only one"}
              </th>
              {columns.map(({ field, value }) => (
                <td key={field}>
                  {isBad(v, field) ? (
                    <mark>
                      <Value>{value(v)}</Value>
                    </mark>
                  ) : (
                    value(v)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const PRODUCT_FIELDS = new Set<Field>([
  "title",
  "description",
  "vendor",
  "type",
  "seoTitle",
  "seoDescription",
]);

function ProductPanel({
  report,
  product,
  findings,
  position,
  onStep,
  onOpen,
  onClose,
}: {
  report: Report;
  product: Product;
  findings: Finding[];
  position: string;
  onStep: (by: 1 | -1) => void;
  onOpen: (product: number) => void;
  onClose: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), [product]);
  const info = new Map(report.problems.map((p) => [p.code, p]));
  return (
    <section
      className="product"
      aria-labelledby="product-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="bar">
        <button className="textButton" onClick={onClose}>
          Back to problems
        </button>
        <div>
          <button aria-label="Previous product" onClick={() => onStep(-1)}>
            ←
          </button>
          <span>{position}</span>
          <button aria-label="Next product" onClick={() => onStep(1)}>
            →
          </button>
        </div>
      </div>
      <h2 id="product-title" tabIndex={-1} ref={title}>
        {product.title || "Untitled product"}
      </h2>
      <dl>
        {[
          ["Vendor", product.vendor.trim()],
          ["Type", product.type.trim()],
          ["Handle", product.handle],
        ].map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      {findings.length === 0 && (
        <p className="healthy">
          {report.unchecked.length
            ? "Nothing wrong in what this file shows."
            : "No problems found by these checks."}
        </p>
      )}
      {findings.map((f) => {
        const cell = f.cells[0];
        return (
          <article key={f.id} className={info.get(f.code)!.optional ? "optional" : f.severity}>
            <h3>{info.get(f.code)!.title}</h3>
            <p>{f.problem}</p>
            {PRODUCT_FIELDS.has(cell.field) && (
              <p className="cell">
                {report.files[cell.file].headers[cell.field]}, row {cell.row}:{" "}
                <mark>
                  <Value>{cell.value}</Value>
                </mark>
              </p>
            )}
            <p className="fix">{f.fix}</p>
            {f.related.length > 0 && (
              <div className="related">
                {f.related.slice(0, 6).map((i) => (
                  <button key={i} className="textButton" onClick={() => onOpen(i)}>
                    Open {report.products[i].title}
                  </button>
                ))}
              </div>
            )}
          </article>
        );
      })}
      {product.variants.length > 0 && <VariantTable product={product} findings={findings} />}
    </section>
  );
}

const HOW_TO = [
  ["Open Products", "in your Shopify admin."],
  ["Choose Export", "then all products, as a CSV file. Shopify emails it to you."],
  ["Drop it here.", "If you have several files, drop them in together."],
];

export function StoreXray() {
  const [report, setReport] = useState<Report | null>(null);
  const [name, setName] = useState("");
  const [sample, setSample] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [code, setCode] = useState<Code | null>(null);
  const [typed, setTyped] = useState("");
  const query = useDeferredValue(typed);
  const [worstFirst, setWorstFirst] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [shop, setShop] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const failure = useRef<HTMLParagraphElement>(null);

  const index = useMemo(() => report && indexReport(report), [report]);
  const selection = useMemo(
    () => report && index && select(report, index, code, query),
    [report, index, code, query],
  );
  const lines = useMemo(
    () => (index && selection ? index.worstFirst.filter((i) => !selection.lit || selection.lit[i]) : []),
    [index, selection],
  );

  useEffect(() => {
    document.title = "Store X-ray for Shopify | Marketplace Operations Studio";
    // Going back closes a product. The page should stay where it is.
    history.scrollRestoration = "manual";
    addEventListener("popstate", closed);
    return () => removeEventListener("popstate", closed);
  }, []);
  useEffect(() => setShown(PAGE), [selection]);
  // Someone reading further down the results would never see it otherwise.
  useEffect(() => {
    if (error) failure.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  const latest = useRef(0);
  async function load(get: () => Promise<File[]> | File[], isSample = false) {
    const turn = ++latest.current;
    setBusy(true);
    setError("");
    try {
      const files = await get();
      const next = await examineFiles(files);
      if (turn !== latest.current) return;
      setReport(next);
      setName(files.length > 1 ? `${files.length} files` : files[0].name);
      setSample(isSample);
      setShop(isSample ? "Tansy Lane Goods (made-up sample)" : "");
      setCode(null);
      setTyped("");
      dropProduct();
      scrollTo(0, 0);
      requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
    } catch (e) {
      if (turn === latest.current) setError(e instanceof Error ? e.message : "This file couldn’t be read.");
    } finally {
      if (turn === latest.current) setBusy(false);
    }
  }

  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const drag = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const leave = (e: DragEvent) => !e.relatedTarget && setOver(false);
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setOver(false);
      const files = [...e.dataTransfer!.files];
      if (files.length) void load(() => files);
    };
    addEventListener("dragover", drag);
    addEventListener("dragleave", leave);
    addEventListener("drop", drop);
    return () => {
      removeEventListener("dragover", drag);
      removeEventListener("dragleave", leave);
      removeEventListener("drop", drop);
    };
  }, []);

  const openSample = () => void load(async () => [await sampleShop()], true);

  // An open product has a history entry of its own, so the Back button closes it and keeps the results.
  function openProduct(product: number) {
    if (open === null) opener.current = document.activeElement as HTMLElement;
    if (!history.state?.product) history.pushState({ product: true }, "");
    setOpen(product);
  }
  /** Closes the product because something else is taking its place. */
  function dropProduct() {
    setOpen(null);
    opener.current = null;
    if (history.state?.product) history.back();
  }
  function closeProduct() {
    setOpen(null);
    history.back();
  }
  function closed() {
    setOpen(null);
    const from = opener.current;
    opener.current = null;
    if (!from) return;
    requestAnimationFrame(() => {
      const back = from.isConnected ? from : document.querySelector<HTMLElement>(".wall");
      back?.focus({ preventScroll: true });
    });
  }
  function pick(next: Code | null) {
    setCode(next);
    dropProduct();
  }

  const problem = report?.problems.find((p) => p.code === code);
  const describe = (i: number) => {
    const chosen = index!.byProduct[i].find((f) => f.code === code);
    if (chosen) return chosen.problem;
    const list = index!.byProduct[i].filter((f) => !index!.optional.has(f.code));
    if (!list.length) return "Looks healthy.";
    const more = new Set(list.map((f) => f.code)).size - 1;
    return (
      (code ? "Has a different problem. " : "") +
      list[0].problem +
      (more ? ` Plus ${plural(more, "other problem")}.` : "")
    );
  };

  function results(report: Report) {
    const { summary } = report;
    const left = [
      summary.draft && plural(summary.draft, "draft"),
      summary.archived && `${number(summary.archived)} archived`,
      summary.otherStatus && `${number(summary.otherStatus)} unlisted`,
    ].filter(Boolean);
    const at = open === null ? -1 : lines.indexOf(open);
    const filtered = selection!.lit !== null;
    // What the fix list would hold: findings on the lit products, of the chosen problem if one is chosen.
    const fixable = report.findings.some(
      (f) => (!code || f.code === code) && (!selection!.lit || selection!.lit[f.product]),
    );
    const worst = SEVERITIES.find((s) => summary.worst[s] > 0);
    return (
      <>
        <section className="verdict">
          <div>
            <h1 ref={heading} tabIndex={-1}>
              {!summary.active ? (
                "No active products to check."
              ) : worst === undefined ? (
                <>
                  Nothing wrong{" "}
                  <em className="positive">
                    {report.unchecked.length ? "in what this file shows." : "that we can see."}
                  </em>
                </>
              ) : worst === "tidy" ? (
                <>
                  Nothing urgent. <em>{plural(summary.worst.tidy, "product")} to tidy up.</em>
                </>
              ) : (
                <>
                  {plural(summary.worst[worst], "product")}{" "}
                  <em className={worst}>may be costing you {worst}.</em>
                </>
              )}
            </h1>
            <p>
              {summary.active > 0 && `${plural(summary.active, "active product")} checked.`}
              {left.length > 0 && ` Not checked: ${left.join(", ")}.`}
              {sample && " This shop is made up."}
              {report.unchecked.length > 0 &&
                ` The file has no column for some checks, so these were skipped: ${report.unchecked.join(", ")}.`}
              {summary.cutOff > 0 &&
                ` ${plural(summary.cutOff, "product")} had no title row and ${summary.cutOff === 1 ? "was" : "were"} left out. Part of the export seems to be missing, so drop in all of its files together.`}
              {summary.repeatedRows > 0 &&
                ` ${plural(summary.repeatedRows, "row")} matched a row in an earlier file exactly and ${summary.repeatedRows === 1 ? "was" : "were"} left out, so the same part of the export may have been dropped in twice.`}
            </p>
          </div>
          <div className="actions">
            <button
              className="primary"
              disabled={!fixable}
              onClick={() =>
                downloadText("shopify-fix-list.csv", fixList(report, selection!, code), "text/csv")
              }
            >
              {filtered ? "Download this fix list" : "Download fix list"}
            </button>
            <button
              className="secondary"
              disabled={!summary.active}
              onClick={() => dialog.current?.showModal()}
            >
              One-page report
            </button>
          </div>
        </section>
        {summary.active === 0 ? (
          !summary.cutOff && (
            <p>Drafts and archived products are left out. Export again once some products are active.</p>
          )
        ) : (
          <div className={open === null ? "board" : "board opened"}>
            <aside>
              {open !== null && (
                <ProductPanel
                  report={report}
                  product={report.products[open]}
                  findings={index!.byProduct[open]}
                  position={at < 0 ? "Not in this list" : `${number(at + 1)} of ${number(lines.length)}`}
                  onStep={(by) =>
                    lines.length &&
                    setOpen(lines[(Math.max(at, by < 0 ? 0 : -1) + by + lines.length) % lines.length])
                  }
                  onOpen={setOpen}
                  onClose={closeProduct}
                />
              )}
              <div className="list">
                <ProblemList report={report} code={code} onPick={pick} />
                {report.notes.length > 0 && (
                  <section className="notes">
                    <h2>Left alone on purpose</h2>
                    {report.notes.map((n) => (
                      <p key={n}>{n}</p>
                    ))}
                  </section>
                )}
              </div>
            </aside>
            <div className="stage">
              <div className="film">
                <div className="tools">
                  <input
                    type="search"
                    aria-label="Search products by title, SKU, vendor or barcode"
                    placeholder="Search title, SKU or vendor"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                  />
                  <div className="switch" role="group" aria-label="Tile order">
                    <button aria-pressed={!worstFirst} onClick={() => setWorstFirst(false)}>
                      File order
                    </button>
                    <button aria-pressed={worstFirst} onClick={() => setWorstFirst(true)}>
                      Worst first
                    </button>
                  </div>
                </div>
                <div className="lamp">
                  <Wall
                    report={report}
                    index={index!}
                    order={worstFirst ? index!.worstFirst : null}
                    selection={selection!}
                    code={code}
                    open={open}
                    describe={describe}
                    onOpen={openProduct}
                  />
                </div>
                <div className="key">
                  {problem || query ? (
                    <>
                      <span role="status">
                        {plural(selection!.count, "product")} lit
                        {problem && <> for “{problem.title}”</>}
                        {query && <> matching “{query}”</>}
                      </span>
                      <button
                        className="textButton"
                        onClick={() => {
                          pick(null);
                          setTyped("");
                        }}
                      >
                        Show every product
                      </button>
                    </>
                  ) : (
                    <ul aria-label="Products by worst problem">
                      {SEVERITIES.map((s) => (
                        <li key={s} className={s}>
                          <b>{number(summary.worst[s])}</b> {s === "tidy" ? "to tidy up" : `cost you ${s}`}
                        </li>
                      ))}
                      <li className="clean">
                        <b>{number(summary.clean)}</b> healthy
                      </li>
                    </ul>
                  )}
                </div>
              </div>
              <section className="lines" aria-labelledby="lines-title">
                <h2 id="lines-title">
                  {filtered
                    ? `${plural(lines.length, "product")} lit`
                    : `All ${plural(lines.length, "product")}, worst first`}
                </h2>
                <ul>
                  {lines.slice(0, shown).map((i) => (
                    <li key={i}>
                      <button aria-current={open === i || undefined} onClick={() => openProduct(i)}>
                        <i className={["clean", "tidy", "sales", "money"][selection!.tone[i]]} />
                        <strong>{report.products[i].title || "Untitled product"}</strong>
                        <span>{describe(i)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {!lines.length && <p>No product matches. Try a shorter search.</p>}
                {shown < lines.length && (
                  <button className="secondary" onClick={() => setShown(shown + PAGE * 2)}>
                    Show more of {number(lines.length)}
                  </button>
                )}
              </section>
            </div>
          </div>
        )}
        <section className="offer">
          <h2>Would you rather hand this over?</h2>
          <p>
            I’m Sam. I spent 11 years in e-commerce operations and managed a $7M+ Amazon catalog. I can fix
            the list and find out where the errors come from.{" "}
            <a href={WORK_WITH_ME} target="_blank" rel="noopener">
              Work with Sam
            </a>
          </p>
        </section>
      </>
    );
  }

  const choose = () => picker.current?.click();
  const alert: ReactNode = error && (
    <p className="alert" role="alert" ref={failure}>
      {error}
    </p>
  );
  return (
    <div className={over ? "app xray over" : "app xray"}>
      <style>{baseStyles + styles}</style>
      <header>
        <div className="shell">
          <div className="brand">
            <div className="logo">
              <i />
              <i />
              <i />
            </div>
            <div>
              Marketplace <span>Operations Studio</span>
            </div>
          </div>
          <nav aria-label="Studio">
            <a className="navbtn desk" href={location.pathname}>
              Title review
            </a>
            {report && (
              <button className="navbtn load" disabled={busy} onClick={choose}>
                {busy ? "Reading…" : "Open another export"}
              </button>
            )}
          </nav>
        </div>
      </header>
      <input
        ref={picker}
        type="file"
        aria-label="Shopify product export"
        hidden
        multiple
        accept={FILE_TYPES}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void load(() => files);
        }}
      />
      <main className="shell">
        {report && index && selection ? (
          <>
            {alert}
            {results(report)}
          </>
        ) : (
          <>
            <div className="intro">
              <h1>
                X-ray your <em>Shopify products.</em>
              </h1>
              <p>
                Wrong prices, zero weights, shared SKUs, split filters. See which products are costing you,
                worst first, and exactly what to change.
              </p>
            </div>
            <div className="film drop" aria-busy={busy}>
              <BlankWall />
              <div className="ask">
                <h2>
                  {over ? "Let go to start" : busy ? "Reading the file…" : "Drop your product export here"}
                </h2>
                {alert}
                <div className="actions">
                  <button className="primary" disabled={busy} onClick={choose}>
                    Choose file
                  </button>
                  <button className="secondary" disabled={busy} onClick={openSample}>
                    Try a made-up shop
                  </button>
                </div>
                <p>The file is read in this tab. It is never uploaded.</p>
              </div>
            </div>
            <ol className="steps" aria-label="How to get the file">
              {HOW_TO.map(([lead, rest]) => (
                <li key={lead}>
                  <strong>{lead}</strong> {rest}
                </li>
              ))}
            </ol>
          </>
        )}
        <footer>
          <span>{report ? `Read in this tab only: ${name}` : "Free. No account, no app to install."}</span>
          <div className="links">
            {report && !sample && (
              <button className="textButton" disabled={busy} onClick={openSample}>
                Try the made-up shop
              </button>
            )}
            {!report && <a href={WORK_WITH_ME}>Work with Sam</a>}
          </div>
        </footer>
      </main>
      <dialog
        ref={dialog}
        aria-labelledby="report-title"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <form
          method="dialog"
          onSubmit={() =>
            downloadText("store-xray-report.html", reportHtml(report!, index!, shop), "text/html")
          }
        >
          <h2 id="report-title">One-page report</h2>
          <p>
            The wall, the totals and one example of each problem. Open it in any browser, then print it or
            save it as a PDF. It names real products, so check it before you share it.
          </p>
          <label>
            Shop name
            <input
              type="text"
              value={shop}
              maxLength={80}
              placeholder="Shown at the top"
              onChange={(e) => setShop(e.target.value)}
            />
          </label>
          <div className="actions">
            <button className="primary" type="submit">
              Download report
            </button>
            <button className="plain" type="button" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
