# Marketplace Operations Studio

[![CI](https://github.com/samalbanese/catalog-health/actions/workflows/ci.yml/badge.svg)](https://github.com/samalbanese/catalog-health/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Find what's broken in a product catalog before a marketplace does.** Drop in a marketplace product file and every row is checked for broken variation families, missing attributes, duplicates, and title and bullet problems. You get a health score, the problems grouped by family, and a fix list you can hand to whoever owns the data.

Your file is read in your browser tab and never uploaded.

[Try the guided title review](https://catalog.samalbanese.com/) or [open the full workspace](https://catalog.samalbanese.com/?workspace).

The homepage opens a synthetic jacket example. Choose **Watch demo** to see one review in 23 seconds. **Open CSV** scans up to 5,000 rows (5 MB, UTF-8) for titles with at least 20 characters of extra text after the color and size. It uses the same family evidence as the listing editor. Uncertain cases can be held. Download approved changes or open a separate copy in the full workspace from **Changes**. Reloading clears the review.

The full workspace supports larger files, spreadsheet imports, custom column mapping, catalog checks and repair history. The [audit](https://catalog.samalbanese.com/?audit), [repair replay](https://catalog.samalbanese.com/?replay) and [saved checks](https://catalog.samalbanese.com/?verify) have direct links.

![The sample catalog loads and scores 86 out of 100 with 66 problems, a strip marks where they sit in the file, filters narrow the list to variation families, and one family opens to show a child that repeats another child's size and color](.github/demo.webp)

For an offline demo, run `npm run build` and then `node scripts/portable.mjs`. Open `artifacts/Marketplace-Operations-Studio.html` in a browser.

## Store X-ray for Shopify

[Open Store X-ray](https://catalog.samalbanese.com/?shopify) and drop in a product export from Shopify admin (**Products**, then **Export**). Every active product becomes one tile on a wall, colored by its worst problem, with one bar inside for each variant. Choose a problem to light up only the products that have it. Choose a tile to see the exact value in the file and what to change. **Try a made-up shop** loads an invented one.

It runs in the browser and the file is never uploaded. Problems come in three groups:

| Group               | What it looks for                                                                                                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Costs you money** | A zero or blank price, a slipped decimal or a variant priced under a sixth of its siblings, one SKU on different products, a shipped item that weighs nothing                                                                        |
| **Costs you sales** | A compare-at price that is not above the price, no picture, a live test or "Copy of" product, two variants with the same options, one option spelled several ways (Grey and Gray, S and Small), little or no description, no barcode |
| **Tidy up**         | Other wide price gaps between variants, prices that aren't plain numbers, repeated titles, missing SKUs, product types or vendors spelled several ways, pictures without alt text                                                    |

A missing SEO title or description is listed as optional, because Shopify falls back to the product's own. The page never estimates lost revenue: an export doesn't hold the numbers for it.

- **Files it reads.** The classic column names (`Handle`, `Variant Price`) and the [current ones](https://help.shopify.com/en/manual/products/import-export/using-csv) (`URL handle`, `Price`), extra variant and image rows, and several files from one split export. The files can be dropped in any order. Draft, archived and unlisted products are counted, not checked.
- **What it leaves alone.** Bigger packs and larger sizes that cost more, going by the weight or a size in the option name (24x36, 1 lb), clearance prices that show the old price, free samples, gift cards, digital items, and vendors whose products never carry a barcode. If most of a shop has no weights, that moves to Tidy up, since flat or free shipping doesn't need them. Products with only two or three variants are checked for prices ten or a hundred times out, and nothing finer. Two variants that far apart go under Tidy up, since neither can be called the wrong one. A slipped decimal on the largest of several named sizes, such as a 24x36 print beside smaller ones, is not caught.
- **What you take away.** A fix list CSV with one line per cell to change, for whatever is lit on the wall, and a one-page HTML report to print.

The checks live in `packages/shopify`, which has no framework in it. The made-up shop has 400 products and [an answer key](samples/shopify-answer-key.json), and a test proves the checker finds exactly what was planted, under both sets of column names. `npm run samples:shopify` regenerates both. Add `-- --large 10000` for a 10,000-product file.

## Repair desk

Try the sample catalog, then open **Review repairs** and **Suggested fixes**. Inspect the six proposed edits, select the ones you want and recheck. Suggestions use the brand on the same row or the variation theme on its parent. A passing check cannot establish whether a product detail is true.

Search issues by SKU, row or problem to edit mapped fields manually. Each action adds a batch to History. Undo and redo replay batches against the original file. Export the reviewed CSV before leaving or changing files. Changes live only in this tab.

The export keeps the parsed sheet's values, including template rows and unmapped columns. It does not retain other workbook tabs, formulas or formatting. Spreadsheet formula prefixes are escaped with an apostrophe. Review identifiers as text on import to preserve leading zeros.

## Verify repairs

After applying edits, open **Verify repairs**, enter the client, channel and locale, and save a private JSON record. It freezes the net changes at that point. Keep the reviewed CSV separately. From the home page, **Resume a saved repair check** reopens the record without the original catalog. **Try the Westbrook replay** demonstrates a previously matched color changing during feed transformation.

Supply the next channel export and its local capture time. Optionally add supplier and transformed files from the same cycle. Confirm the scope and timing yourself. Studio compares trimmed, case-sensitive SKUs and mapped fields, requiring the same external ID when available in the record (except when checking that ID itself). Missing evidence stays unverified. A blank cell counts as an observed value. A match describes that export only. Suggested owners are leads for investigation.

Save updated history before leaving. The unencrypted record contains product data, has a 16 MiB limit and stays on your device. The counts-only download omits identifiers and values. Checks are manual and never write back to a channel.

## Explore a catalog

1. Open **Family map** to find a group by SKU, size or title. Each tile shows the issue count and the highest severity in the group. Select a variant to read its findings.
2. Choose **Edit group** or **Edit row**. In **Sheet**, select a mapped column, type values individually or fill selected rows together. The header checkbox selects the current page. Selections persist across pages and searches. Review the complete draft before applying it as one undoable batch.
3. In **Images**, choose local JPEG, PNG or WebP files named after the SKU, optionally with a .MAIN suffix. Check the short edge and optional square shape against your own thresholds. Visual checks flag exact duplicates and suggest possible lookalikes, background issues, crops and framing outliers. These are local review hints, especially for products on plain backgrounds. Verify each suggestion before changing a listing. Use **Try sample images** on the sample catalog to inspect six examples. Matching uses the exact SKU first. No product URLs are loaded. The image CSV is separate from catalog scoring.
4. In **Audit**, compare changed listings and download a printable HTML summary. It shows both versions under the current rules and reports only net changes. It can contain actual product data, including changed field values and sample issues. Review before sharing.

## Walk through a listing repair

Open the app with `?audit` to lead with the example audit. Choose **Review this jacket**, preview the sibling-supported title and inspect the remaining bullet deductions before approving. Undo restores the source. The example report replays three edits on the synthetic catalog and leaves the standalone shirt for review. The email link opens a draft containing only the three scoping answers.

**Listing scores** ranks non-parent rows across three Studio profiles. The Amazon profile uses the MIT-licensed Listing Quality Scorer checks and configuration from commit 037e119 in src/scorer. Studio assigns its own point values. Google Shopping and Shopify use local editorial targets. Scores measure selected checks, not acceptance, sales or ranking. Export follows the current search. The catalog health score is separate.

A family suggestion requires at least two distinct sibling SKUs sharing a title stem and the same parent and brand. On browsers exposing a ready LanguageModel, the optional on-device draft uses six product fields. Studio rejects words outside those fields. Verify quantities and meaning even if the wording passes. No model is downloaded by Studio.

To package a client walkthrough after the portable build, run `node scripts/showcase.mjs path/to/film.mp4` with the 44-second Studio film and Playwright Chromium installed. The script embeds the video and poster, exports a printable example audit and tests the workflow offline.

## Compare, enrich and export

**Compare** loads a second file into an isolated worker. Match an older export to the current reviewed data by exact, case-sensitive SKU after trimming. Only mapped fields shared by both versions are compared. A renamed SKU appears as an addition and removal. Missing and duplicated keys stay ambiguous. The comparison CSV follows the active search and status filter.

**Enrich** trains a multinomial naïve Bayes classifier per mapped target in the current tab. It predicts missing brand, material, department, color and size from family, style, SKU and title features. Candidates need a clear model winner and consistent evidence from at least two other unique SKUs. Material also needs a valid shared parent. Suggestions are unchecked. Inspect the supporting rows, edit a proposed value if needed, then confirm the batch. The model uses the currently reviewed catalog, so previously approved edits can become examples. It never sends data to a model provider.

Run `node --experimental-strip-types scripts/validate-enrichment.ts` to mask known values in five folds of the synthetic Westbrook sample. This is a regression exercise on one fixture used during development, not an estimate of accuracy on other catalogs.

**Channels** previews downloads without publishing. Flagged rows stay out by default. Include them explicitly for a review file or export the findings separately. Formula-like values are escaped. Always verify local category requirements, prices, availability and identifier formatting.

- [Shopify](https://help.shopify.com/en/manual/products/import-export/using-csv) creates draft product CSVs with size and color options and holds entire variant groups for review if a member is flagged. Check generated handles against existing products.
- [Google Merchant Center](https://support.google.com/merchants/answer/14989239?hl=en) creates a tab-delimited working feed. Supply link or product_url and availability in the source and select the actual currency. No currency conversion or inventory inference is performed.
- Amazon uses your own category template. Review the matched header row and adjust column assignments. The TSV is an intermediate sheet for copying into that workbook. It does not preserve template metadata, formulas, macros or validation rules.

## What it does

- **Reads real files.** CSV, TSV, and XLSX, including category templates that put a template row and a label row above the field names, headers written like `item_name[marketplace_id=...]#1.value`, workbooks with instruction tabs, and CSVs saved by Excel in the older Windows-1252 encoding. When column names aren't clear, it asks you to match them.
- **Scores the catalog.** A score out of 100, problem counts by severity, and a strip that runs from the first row of the file to the last, so you can see whether problems cluster in one part of it.
- **Groups problems by family.** Open a family to see the parent and its children side by side, with the problem cells marked and a plain sentence for each problem and its fix.
- **Exports a fix list.** A CSV with `sku, row, severity, field, problem, suggested_fix`, filtered to what you're looking at, safe to open in Excel.
- **Lets you change the rules.** Required attributes by product type, banned phrases, and length limits live in an editable rule set.

Try it with the **sample catalog**: an invented apparel brand, Westbrook & Co., with 310 rows and 66 problems planted on purpose. The answer key is in [`samples/answer-key.json`](samples/answer-key.json), and a test proves the checker finds exactly those 66.

## How it checks

Every check is a plain rule, so the same file always gets the same result. No AI is involved.

| Check                   | Severity | Fires when                                                                                                             |
| ----------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Variation families**  | blocking | A child has no parent, or points to a parent that isn't in the file or isn't marked as one                             |
|                         | warning  | A parent has no children                                                                                               |
|                         | blocking | A child's theme varies on different attributes than its parent's                                                       |
|                         | blocking | A child is missing the size or color its family's theme varies on                                                      |
|                         | blocking | Two children in one family have the same size and color                                                                |
| **Required attributes** | blocking | A field the rules require for that product type (or for parents) is blank                                              |
|                         | warning  | The product type isn't in the rule set, so its fields can't be checked                                                 |
| **Duplicates**          | blocking | The same SKU on two rows                                                                                               |
|                         | blocking | Two sellable rows share a barcode, ignoring spaces and leading zeros                                                   |
|                         | warning  | One style number used by two families                                                                                  |
|                         | warning  | Two families with the same brand, color, and title words once the size is removed                                      |
| **Titles and bullets**  | warning  | A title over the length limit, or a promotional phrase in a title or bullet                                            |
|                         | tidy-up  | All-caps words, a title that doesn't start with the brand, too few or too many bullets, a bullet over the length limit |
| **Basics**              | blocking | No SKU, no main image, or a blank or zero price on a sellable row                                                      |
|                         | warning  | A sale price above the list price                                                                                      |

**The score** is the share of clean rows. A row counts fully against it when it has a blocking problem, 40% when its worst problem is a warning, and 10% when its worst is a tidy-up. Each row counts once, however many problems it has.

The built-in rules are an example modeled on common marketplace requirements, not any marketplace's official template. Edit them to match your category.

### Engineering decisions

- **A rules package with no framework in it.** `packages/rules` takes rows and returns a report. It never touches the page, React, or a file parser, so the same checks run in the browser's Web Worker, in Node scripts, and in tests.
- **Parsing and checking off the main thread.** The file is read, mapped, and checked in a Web Worker, so the page stays responsive while a large file is read and checked. Big families open 100 rows at a time.
- **Families first.** Rows are grouped into variation families before any check runs. Blank and repeated SKUs get their own place in that structure instead of being dropped, so they're reported rather than silently lost.
- **One message per problem.** When a child is missing the size its theme needs, that's reported as a variation problem, not again as a missing required field. A parent with no theme is reported once on the parent, not on every child.
- **An answer key, not a hope.** The sample generator plants each kind of problem, writes down where, and the test fails if the checker finds anything more or less.
- **Fix lists that can't run code.** Cells that start with `=`, `+`, `-`, or `@` are escaped, because a catalog's own text can look like a spreadsheet formula.
- **SheetJS from its official source.** The npm `xlsx` package stopped receiving updates, so the dependency is pinned to the SheetJS CDN release.

## Performance

70,000 rows (a 25 MB CSV), read, mapped, and checked, timed by the app itself in Chromium:

| Machine                                             | Time                 | Range         |
| --------------------------------------------------- | -------------------- | ------------- |
| Desktop, AMD Ryzen 7 5800X3D, 32 GB, Windows 11     | 0.88 s (median of 5) | 0.86 to 1.0 s |
| GitHub Actions `ubuntu-latest` runner, first CI run | 0.55 s (one run)     | —             |

The browser test suite fails if this takes 3 seconds or more. `npm run bench` times the same work in Node.

## Run locally

Node 22.12 or newer.

```bash
npm install
npm run dev
```

| Command                            | What it does                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `npm test`                         | Unit tests for every rule, the parsers, the export, and the sample's answer key |
| `npm run test:e2e`                 | Browser tests, including accessibility scans at phone and desktop widths        |
| `npm run samples`                  | Regenerates the sample catalog and answer key                                   |
| `npm run samples -- --large 70000` | Writes a 70,000-row file to `samples/large/` for the timing test                |
| `npm run bench`                    | Times parsing and checking 70,000 rows in Node                                  |

## License

[MIT](LICENSE). The sample catalog is invented: Westbrook & Co. is not a real brand, barcodes use the `04` prefix reserved for in-store use, and image links point to `example.com`.
