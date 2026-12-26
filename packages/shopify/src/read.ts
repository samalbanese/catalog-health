import { FIELDS, type Field, type Product, type Shop, type SourceFile, type Variant } from "./types.ts";

/** An error whose message is already a plain sentence safe to show the shop owner. */
export class ExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportError";
  }
}

/**
 * Column names with everything but letters and digits removed. Each list has the classic export
 * name first, then the current one, as documented at
 * https://help.shopify.com/en/manual/products/import-export/using-csv
 * Market columns such as "Price / Canada" keep their suffix, so they never match "price".
 */
const HEADERS: Record<Field, readonly string[]> = {
  handle: ["handle", "urlhandle"],
  title: ["title"],
  description: ["bodyhtml", "body", "description"],
  vendor: ["vendor"],
  type: ["type"],
  published: ["published", "publishedononlinestore"],
  status: ["status"],
  option1Name: ["option1name"],
  option1Value: ["option1value"],
  option2Name: ["option2name"],
  option2Value: ["option2value"],
  option3Name: ["option3name"],
  option3Value: ["option3value"],
  sku: ["variantsku", "sku"],
  grams: ["variantgrams", "weightvaluegrams"],
  price: ["variantprice", "price"],
  compareAt: ["variantcompareatprice", "compareatprice"],
  barcode: ["variantbarcode", "barcode", "barcodes"],
  ships: ["variantrequiresshipping", "requiresshipping"],
  imageSrc: ["imagesrc", "productimageurl"],
  imageAlt: ["imagealttext"],
  variantImage: ["variantimage", "variantimageurl"],
  giftCard: ["giftcard"],
  seoTitle: ["seotitle"],
  seoDescription: ["seodescription"],
};

const FIELD_OF = new Map<string, Field>();
for (const field of FIELDS) for (const name of HEADERS[field]) FIELD_OF.set(name, field);

const plain = (header: string) => header.toLowerCase().replace(/[^a-z0-9]+/g, "");
const isBlank = (row: string[]) => row.every((cell) => cell.trim() === "");

/** "1,299.00", "$48", "48,00" and "1.299,00" all read as numbers. Anything else is null. */
export function amount(text: string): number | null {
  let s = text.replace(/[\s $£€¥]/g, "");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replaceAll(",", "");
  else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) s = s.replaceAll(".", "").replace(",", ".");
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(s) ? Number(s) : null;
}

const ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
};
/** The words a shopper would see, with tags, styles and entities taken out. */
export function visibleText(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^<>]*>/g, " ")
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (_, name: string) => ENTITIES[name])
    .replace(/[\s ​﻿]+/g, " ")
    .trim();
}

function columnsOf(file: SourceFile, headerRow: number) {
  const at: Partial<Record<Field, number>> = {};
  const headers: Partial<Record<Field, string>> = {};
  const raw = file.table[headerRow] ?? [];
  raw.forEach((cell, i) => {
    const field = FIELD_OF.get(plain(cell));
    if (field === undefined || at[field] !== undefined) return;
    at[field] = i;
    headers[field] = cell.replace(/^﻿/, "").trim();
  });
  if (at.handle === undefined || at.title === undefined || at.price === undefined) {
    const names = new Set(raw.map(plain));
    if (names.has("location") && at.handle !== undefined)
      throw new ExportError(
        `${file.name} is an inventory export. In Shopify admin, open Products, choose Export, and drop in that file instead.`,
      );
    const missing = [
      at.handle === undefined ? "URL handle (or Handle)" : "",
      at.title === undefined ? "Title" : "",
      at.price === undefined ? "Price (or Variant Price)" : "",
    ].filter(Boolean);
    throw new ExportError(
      `${file.name} doesn't look like a Shopify product export. It has no column called ${missing.join(", or ")}. In Shopify admin, open Products and choose Export.`,
    );
  }
  return { at, headers };
}

const no = (text: string) => /^(false|no|0)$/i.test(text);
const yes = (text: string) => /^(true|yes|1)$/i.test(text);

interface Draft extends Product {
  status: string;
  /** The first row, kept aside until we know whether later rows carry the variants. */
  spare: Variant | null;
}

/** Turn the rows of one or more exports into products. Shopify writes one row per variant or extra image. */
export function readExports(files: SourceFile[]): Shop {
  const shop: Shop = {
    files: [],
    products: [],
    rowCount: 0,
    draft: 0,
    archived: 0,
    otherStatus: 0,
    cutOff: 0,
    repeated: 0,
    repeatedRows: 0,
  };
  const drafts: Draft[] = [];
  const byHandle = new Map<string, Draft>();
  /** The rows of the files read so far, by header, to spot one part of a split export dropped in twice. */
  const earlier = new Map<string, Set<string>>();

  files.forEach((source, file) => {
    const headerRow = source.table.findIndex((row) => !isBlank(row));
    if (headerRow < 0) throw new ExportError(`${source.name} is empty.`);
    const { at, headers } = columnsOf(source, headerRow);
    shop.files.push({ name: source.name, headers });
    const repeats = new Set<string>();
    const header = JSON.stringify(source.table[headerRow]);
    const before = earlier.get(header) ?? new Set<string>();
    earlier.set(header, before);
    const rows = new Set<string>();
    let last: Draft | null = null;

    for (let i = headerRow + 1; i < source.table.length; i++) {
      const cells = source.table[i];
      if (isBlank(cells)) continue;
      shop.rowCount++;
      const row = i + 1;
      const raw = (field: Field) => {
        const column = at[field];
        return column === undefined ? "" : (cells[column] ?? "");
      };
      const get = (field: Field) => raw(field).trim();

      const handle = get("handle").toLowerCase();
      const title = get("title");
      let product: Draft | null = handle ? (byHandle.get(handle) ?? null) : title ? null : last;
      if (handle && repeats.has(handle)) continue;
      if (product?.title && product.file !== file && title) {
        // The same product again in a later file, not the rest of one that was cut in half.
        repeats.add(handle);
        shop.repeated++;
        continue;
      }
      // The same row as in an earlier copy of this export. Twice in one file is a real mistake and stays.
      const signature = JSON.stringify(cells);
      if (before.has(signature)) {
        shop.repeatedRows++;
        continue;
      }
      rows.add(signature);
      // The files can arrive in any order, so the rest of a product may come before its title row.
      if (!product || (title && !product.title)) {
        const html = raw("description");
        const text = visibleText(html);
        const own = {
          file,
          row,
          handle: get("handle"),
          title,
          vendor: raw("vendor"),
          type: raw("type"),
          status: get("status").toLowerCase() || "active",
          onStore: !no(get("published")),
          giftCard: yes(get("giftCard")),
          optionNames: ([1, 2, 3] as const).map((n) => get(`option${n}Name`)),
          // One Chinese, Japanese or Korean character says about as much as three Latin letters.
          descriptionLength:
            text.length +
            2 * (text.match(/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/gu)?.length ?? 0),
          richDescription: /<(img|video|iframe|table|picture|object|embed)\b/i.test(html),
          loremIpsum: /\blorem ipsum\b/i.test(text) || /\blorem ipsum\b/i.test(title),
          seoTitle: get("seoTitle"),
          seoDescription: get("seoDescription"),
        };
        if (product) Object.assign(product, own);
        else {
          product = { ...own, index: 0, variants: [], images: [], hasImage: false, spare: null };
          drafts.push(product);
          if (handle) byHandle.set(handle, product);
        }
      }

      const options = ([1, 2, 3] as const).map((n) => raw(`option${n}Value`));
      while (options.length && options[options.length - 1].trim() === "") options.pop();
      const label = options.map((o) => o.trim()).join(" / ");
      const variant: Variant = {
        file,
        row,
        options,
        label: label === "Default Title" ? "" : label,
        sku: get("sku").replace(/^'/, ""),
        barcode:
          get("barcode")
            .split(";")
            .map((b) => b.trim())
            .find(Boolean)
            ?.replace(/^'/, "") ?? "",
        price: amount(get("price")),
        priceText: get("price"),
        compareAt: amount(get("compareAt")),
        compareAtText: get("compareAt"),
        grams: amount(get("grams")),
        gramsText: get("grams"),
        ships: !no(get("ships")),
      };
      // An extra-image row leaves every one of these blank. A blank price alone doesn't make it one.
      if (
        options.length ||
        variant.priceText ||
        variant.sku ||
        variant.barcode ||
        variant.compareAtText ||
        variant.gramsText ||
        get("ships")
      )
        product.variants.push(variant);
      else if (product.row === row && product.file === file) product.spare = variant;

      if (get("imageSrc")) product.images.push({ file, row, alt: get("imageAlt") });
      if (get("imageSrc") || get("variantImage")) product.hasImage = true;
      last = product;
    }
    for (const signature of rows) before.add(signature);
  });

  for (const { status, spare, ...product } of drafts) {
    if (!product.title) shop.cutOff++;
    else if (status === "draft") shop.draft++;
    else if (status === "archived") shop.archived++;
    else if (status !== "active") shop.otherStatus++;
    else {
      if (!product.variants.length && spare) product.variants.push(spare);
      // Variants from the file with the title row come first, whichever file was read first.
      const rest = (v: Variant) => Number(v.file !== product.file);
      product.variants.sort((a, b) => rest(a) - rest(b));
      product.index = shop.products.length;
      shop.products.push(product);
    }
  }
  if (!drafts.length) throw new ExportError("No products were found under the column names in this file.");
  return shop;
}
