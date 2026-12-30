# Marketplace Operations Studio

[![CI](https://github.com/samalbanese/catalog-health/actions/workflows/ci.yml/badge.svg)](https://github.com/samalbanese/catalog-health/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**One jacket comes in four sizes. Why does only the small have a 193-character title?**

[Interactive review](https://catalog.samalbanese.com/) · [Full workspace](https://catalog.samalbanese.com/?workspace) · [Feed repair replay](https://catalog.samalbanese.com/?replay) · [About Sam Albanese](https://samalbanese.com/)

Studio catches marketplace catalog errors, previews human-reviewed repairs, and verifies whether approved fixes survive the next feed export. Everything runs locally in your browser with zero uploads, accounts, or marketplace credentials.

[![The sample jacket has title lengths of 48, 193, 47 and 47 characters across four sizes. Open the interactive review.](public/jacket-review.png)](https://catalog.samalbanese.com/)

## Why I built this

After 11 years in e-commerce operations—including managing a $7M+ Amazon catalog—most recurring catalog fires came down to the same few problems: broken parent/child variation families, bloated or drifted titles, and fixes that silently reverted in the next export cycle. Studio turns those spreadsheet workflows into a fast, auditable browser tool.

## Try it in 30 seconds

- **Guided title review (`/`):** Watch the 23-second tour or click through the synthetic Westbrook & Co. catalog. Compare sibling sizes, selectively keep extra details, approve a local copy, and simulate a week-later export to see where a reverted title first appeared.
- **Full workspace (`?workspace`):** Drop a CSV, TSV, or XLSX (including multi-row templates, Windows-1252 CSVs, and custom column headers) to score the full catalog, inspect families, stage batch edits, and export clean feeds.
- **Feed repair replay (`?replay`):** Trace a single color change across supplier, transformation, and channel exports without uploading a file.
- **Saved repair checks (`?verify`):** Reopen a private JSON repair record to verify whether approved edits held in a later export.

## Core capabilities

- **Repair desk:** Grouped sidebar covering inspection (**Issues**, **Family map**, **Listing scores**, **Images**), repair (**Suggested fixes**, bulk **Sheet** editor, local naïve Bayes **Enrich**, undo/redo **History**), and verification/export (**Compare**, **Verify repairs**, **Channels** for Shopify/Google/Amazon drafts, printable **Audit** HTML).
- **Bring your own data:** The homepage accepts UTF-8 CSVs up to 5 MB / 5,000 rows; the full workspace parses larger CSV, TSV, and XLSX files in a Web Worker. Reloading clears session state.
- **Privacy & safety by default:** No backend, no telemetry, no remote image fetching. Optional on-device AI title drafting uses the browser's `LanguageModel` API only if already installed and rejects words outside source fields.

| Check                   | Severity | Triggers when                                                                        |
| ----------------------- | -------- | ------------------------------------------------------------------------------------ |
| **Variation families**  | blocking | Orphan child, theme mismatch, missing theme size/color, or duplicate child variant   |
|                         | warning  | Parent row with no children                                                          |
| **Required attributes** | blocking | Field required for that product type (or parent) is blank                            |
|                         | warning  | Unknown product type not defined in the active rule set                              |
| **Duplicates**          | blocking | Repeated SKU, or sellable rows sharing a barcode (ignoring spaces and leading zeros) |
|                         | warning  | Style number reused across families, or near-duplicate family titles                 |
| **Titles and bullets**  | warning  | Title over max length, or promotional phrase in title or bullets                     |
|                         | tidy-up  | Unapproved all-caps word, missing brand prefix, bullet count or length out of bounds |
| **Basics**              | blocking | Missing SKU, main image URL, or blank/zero sellable price                            |
|                         | warning  | Sale price above list price                                                          |

**Health score:** Share of clean rows out of 100. Blocking rows deduct 100%, warning-only rows 40%, and tidy-up-only rows 10%. Each row counts once. Built-in rules are editable JSON examples—not any marketplace's official template.

## Engineering highlights

- **Framework-free rules engine (`packages/rules`):** Pure TypeScript taking canonical rows and returning a deterministic report, shared by the Web Worker, Node scripts, and tests.
- **Off-main-thread pipeline:** File parsing, header/template detection, mapping, and rule checks run in a Web Worker so large spreadsheets never freeze the UI.
- **Deterministic answer key:** [`samples/answer-key.json`](samples/answer-key.json) records all 66 planted defects in the synthetic Westbrook catalog; tests fail if the checker reports anything more or less.
- **Spreadsheet formula safety:** Every exported CSV/TSV escapes cells starting with `=`, `+`, `-`, `@`, or leading control characters to prevent formula injection in Excel and Sheets.
- **Accessibility & CI:** Every PR runs Prettier, `tsc --noEmit`, 200+ Vitest unit tests, production Vite build, Playwright E2E + `axe-core` WCAG scans (320px–1440px), Gitleaks secret scanning, and a 70,000-row timing gate.
- **Updated SheetJS source:** Pinned directly to SheetJS CDN `0.20.3` instead of the stale npm `xlsx` package.

### Performance (70,000 rows / 25 MB CSV)

Timed inside Chromium from file load through mapping and full rule check:

| Machine                                  | Time                 | Range         |
| ---------------------------------------- | -------------------- | ------------- |
| Desktop, Ryzen 7 5800X3D, 32 GB, Win 11  | 0.88 s (median of 5) | 0.86 to 1.0 s |
| GitHub Actions `ubuntu-latest` CI runner | 0.55 s (single run)  | —             |

CI fails if the 70,000-row check reaches 3 seconds or more.

## Run locally

Requires Node 22.12+.

```bash
npm install
npm run dev
```

| Command                            | Purpose                                                        |
| ---------------------------------- | -------------------------------------------------------------- |
| `npm test`                         | Unit tests for rules, parsers, exports, repair replay, and UI  |
| `npm run test:e2e`                 | Playwright browser tests with `axe-core` accessibility scans   |
| `npm run build`                    | Type-check and build production bundle to `dist/`              |
| `node scripts/portable.mjs`        | Bundle `dist/` into a single offline HTML demo in `artifacts/` |
| `npm run samples`                  | Regenerate the Westbrook sample catalog and answer key         |
| `npm run samples -- --large 70000` | Generate the 70,000-row CSV for timing tests                   |
| `npm run bench`                    | Benchmark parsing and checking 70,000 rows in Node             |

## Note

The Shopify export checker formerly in this repo now lives at [Slipped Decimal](https://slippeddecimal.samalbanese.com/) ([source](https://github.com/samalbanese/slipped-decimal)). Old `?shopify` links redirect automatically.

## License

[MIT](LICENSE). Westbrook & Co. is fictional: barcodes use the `04` in-store prefix and image links point to `example.com`.
