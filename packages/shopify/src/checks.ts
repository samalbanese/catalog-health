import { CHECKS } from "./catalog.ts";
import type { Cell, Code, Field, Finding, Product, Shop, SpellingGroup, Variant } from "./types.ts";
import {
  count,
  identifier,
  listed,
  optionKey,
  optionKind,
  quoted,
  roundedNumber,
  squash,
  typeKey,
  vendorKey,
} from "./words.ts";

export interface Result {
  findings: Finding[];
  spellings?: SpellingGroup[];
  notes?: string[];
}
type Check = (shop: Shop) => Result;

function finding(
  code: Code,
  product: Product,
  problem: string,
  fix: string,
  cells: Cell[],
  extra: { key?: string; related?: number[] } = {},
): Finding {
  return {
    id: `${code}:${product.index}${extra.key ? `:${extra.key}` : ""}`,
    code,
    severity: CHECKS[code].severity,
    product: product.index,
    problem,
    fix,
    cells,
    related: extra.related ?? [],
  };
}

const onVariant = (v: Variant, field: Field, value: string): Cell => ({
  file: v.file,
  row: v.row,
  variant: v.label,
  sku: v.sku,
  field,
  value,
});
const onProduct = (p: Product, field: Field, value: string): Cell => ({
  file: p.file,
  row: p.row,
  variant: "",
  sku: p.variants.length === 1 ? p.variants[0].sku : "",
  field,
  value,
});

const has = (shop: Shop, p: Product, field: Field) => shop.files[p.file].headers[field] !== undefined;

/** "This product", "“Black / M”", "All 6 variants" or "2 of 6 variants", with the right verb after it. */
function subject(p: Product, hit: Variant[], singular: string, plural: string): string {
  if (p.variants.length === 1) return `This product ${singular}`;
  if (hit.length === 1) return `${hit[0].label ? `“${hit[0].label}”` : `Row ${hit[0].row}`} ${singular}`;
  if (hit.length === p.variants.length)
    return `${hit.length === 2 ? "Both" : `All ${hit.length}`} variants ${plural}`;
  return `${hit.length} of ${p.variants.length} variants ${plural}`;
}

/** Adds to a list kept under a key. */
function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

const FREEBIE =
  /\b(samples?|swatch(es)?|testers?|freebies?)\b|\bfree (gift|download|sample|item)\b|\bgift with\b/i;

const zeroPrice: Check = (shop) => {
  const findings: Finding[] = [];
  for (const p of shop.products) {
    if (p.giftCard || FREEBIE.test(p.title)) continue;
    const hit = p.variants.filter(
      (v) => (v.price === 0 || v.priceText === "") && !v.options.some((o) => FREEBIE.test(o)),
    );
    if (!hit.length) continue;
    const state = hit.every((v) => v.priceText === "")
      ? "no price, which Shopify reads as 0.00"
      : "a price of 0";
    findings.push(
      finding(
        "zero-price",
        p,
        `${subject(p, hit, "has", "have")} ${state}.`,
        "Set the price, or change the product to draft until it has one.",
        hit.map((v) => onVariant(v, "price", v.priceText)),
      ),
    );
  }
  return { findings };
};

/** Prices within NEAR times the usual one are normal. Beyond FAR times, up or down, they need a reason. */
const NEAR = 1.6;
const FAR = 2.5;
const PACK =
  /\b(pack|set|case|bundle|box|bulk|wholesale|dozen|deposit|trial|mini|refill|kit|pair)\b|\b\d+\s?x\b|\bx\s?\d+\b/i;

const median = (values: number[]) => values.sort((a, b) => a - b)[(values.length - 1) >> 1];
/** 4.80 against 48.00, or 4800 against 48.00. */
const decimalSlip = (a: number, b: number) => {
  const ratio = Math.max(a, b) / Math.min(a, b);
  return Math.abs(ratio - 10) < 0.2 || Math.abs(ratio - 100) < 2;
};

const priceOutlier: Check = (shop) => {
  const findings: Finding[] = [];
  for (const p of shop.products) {
    if (p.giftCard) continue;
    const priced = p.variants.filter((v) => v.price !== null && v.price > 0);
    if (priced.length < 4) continue;
    const usual = median(priced.map((v) => v.price!));
    const normal = priced.filter((v) => v.price! <= usual * NEAR && v.price! >= usual / NEAR);
    // Three quarters must agree before the odd one out means anything.
    if (normal.length < 3 || normal.length < priced.length * 0.75) continue;
    const usualGrams = median(normal.map((v) => v.grams ?? 0));
    const far = priced.filter((v) => v.price! >= usual * FAR || v.price! <= usual / FAR);
    const odd = far.filter((v) => {
      if (v.options.some((o) => FREEBIE.test(o) || PACK.test(o))) return false;
      // A clearance variant that still shows its old price was marked down on purpose.
      if (v.price! < usual && v.compareAt !== null && v.compareAt >= usual / NEAR) return false;
      const heavier = usualGrams > 0 && v.grams ? v.grams / usualGrams : 1;
      if (v.price! > usual ? heavier >= 2 : heavier <= 0.5) return false;
      // Every "Gold" costing more than every other finish is a price tier, not a typo.
      return !v.options.some(
        (o, i) =>
          !normal.some((n) => n.options[i] === o) && far.filter((other) => other.options[i] === o).length > 1,
      );
    });
    if (!odd.length) continue;
    const usualText = normal.find((v) => v.price === usual)!.priceText;
    const prices = listed([...new Set(odd.map((v) => v.priceText))]);
    const slip = odd.every((v) => decimalSlip(v.price!, usual));
    findings.push(
      finding(
        "price-outlier",
        p,
        `${subject(p, odd, "is", "are")} priced at ${prices}. The others sit around ${usualText}.${slip ? " That looks like a decimal point in the wrong place." : ""}`,
        `If ${odd.length === 1 ? "it" : "they"} should match the others, change the price to ${usualText}.`,
        odd.map((v) => onVariant(v, "price", v.priceText)),
      ),
    );
  }
  return { findings };
};

const sharedSku: Check = (shop) => {
  const owners = new Map<string, Set<number>>();
  for (const p of shop.products)
    for (const v of p.variants) {
      if (!identifier(v.sku) || roundedNumber(v.sku)) continue;
      const key = v.sku.toLowerCase();
      const set = owners.get(key);
      if (set) set.add(p.index);
      else owners.set(key, new Set([p.index]));
    }
  const findings: Finding[] = [];
  for (const p of shop.products) {
    const hit = p.variants.filter((v) => (owners.get(v.sku.toLowerCase())?.size ?? 0) > 1);
    if (!hit.length) continue;
    const others = new Set(hit.flatMap((v) => [...owners.get(v.sku.toLowerCase())!]));
    others.delete(p.index);
    const names = listed([...others].map((i) => `“${shop.products[i].title}”`));
    const skus = [...new Set(hit.map((v) => v.sku))];
    const one = skus.length === 1;
    findings.push(
      finding(
        "shared-sku",
        p,
        `${one ? `SKU ${skus[0]} is` : `${skus.length} SKUs here are`} also on ${names}.`,
        `Keep ${one ? "this SKU" : "these SKUs"} on one product and give the other its own.`,
        hit.map((v) => onVariant(v, "sku", v.sku)),
        { related: [...others] },
      ),
    );
  }
  return { findings };
};

const zeroWeight: Check = (shop) => {
  const findings: Finding[] = [];
  let shipping = 0;
  let weightless = 0;
  for (const p of shop.products) {
    // Without both columns we can't tell a digital product from a parcel.
    if (p.giftCard || !has(shop, p, "ships") || !has(shop, p, "grams")) continue;
    const ships = p.variants.filter((v) => v.ships);
    const hit = ships.filter((v) => v.grams === 0 || v.gramsText === "");
    shipping += ships.length;
    weightless += hit.length;
    if (!hit.length) continue;
    const known = new Set(ships.filter((v) => v.grams).map((v) => v.gramsText));
    findings.push(
      finding(
        "zero-weight",
        p,
        `${subject(p, hit, "ships", "ship")} with a weight of 0.`,
        known.size === 1
          ? `The other variants weigh ${[...known][0]} g. Use that if this one packs the same.`
          : "Enter the packed weight. If nothing is shipped, turn off “physical product”.",
        hit.map((v) => onVariant(v, "grams", v.gramsText)),
      ),
    );
  }
  // A shop that never fills in weights almost certainly charges flat or free shipping.
  if (shipping >= 10 && weightless / shipping >= 0.8) {
    for (const f of findings) f.severity = "tidy";
    return {
      findings,
      notes: [
        "Most of what you ship has no weight, which is normal with flat or free shipping, so it is listed under Tidy up. If any of your rates go by weight, treat it as urgent.",
      ],
    };
  }
  return { findings };
};

const compareAt: Check = (shop) => {
  const findings: Finding[] = [];
  for (const p of shop.products) {
    const hit = p.variants.filter((v) => v.compareAt && v.price && v.compareAt <= v.price);
    if (!hit.length) continue;
    const [v] = hit;
    const detail =
      hit.length === 1
        ? `a compare-at price of ${v.compareAtText} and a price of ${v.priceText}`
        : `a compare-at price ${hit.every((x) => x.compareAt === x.price) ? "equal to" : "at or below"} the price`;
    findings.push(
      finding(
        "compare-at",
        p,
        `${subject(p, hit, "has", "have")} ${detail}, so no sale is shown.`,
        hit.length === 1
          ? `Set the compare-at price above ${v.priceText}, or clear it.`
          : "Set each compare-at price above the price, or clear it.",
        hit.map((x) => onVariant(x, "compareAt", x.compareAtText)),
      ),
    );
  }
  return { findings };
};

const noImage: Check = (shop) => ({
  findings: shop.products
    .filter((p) => p.onStore && !p.hasImage && has(shop, p, "imageSrc"))
    .map((p) =>
      finding(
        "no-image",
        p,
        "This product is live without a single picture.",
        "Add at least one photo, or change it to draft until you have one.",
        [onProduct(p, "imageSrc", "")],
      ),
    ),
});

const COPY = /^copy of\b|\(copy\)$| - copy$/i;
const TEST =
  /^(tests?|testing|demo|placeholder|untitled|asdf+|example)([\s_-]*(product|item|listing|title|\d+))*$|\b(test|dummy) (product|listing)\b|\b(do not|don['’]?t) (buy|order|purchase)\b|\bdelete (me|this)\b/i;

/** Which leftover this is and the cell that shows it, or null for a normal product. */
function leftoverOf(p: Product): { says: string; title: boolean } | null {
  if (COPY.test(p.title)) return { says: `The title still says “${p.title}”.`, title: true };
  if (TEST.test(p.title)) return { says: `“${p.title}” looks like a test product.`, title: true };
  if (p.loremIpsum) return { says: "The description still has “lorem ipsum” filler in it.", title: false };
  return null;
}

const leftover: Check = (shop) => {
  const findings: Finding[] = [];
  for (const p of shop.products) {
    const found = p.onStore ? leftoverOf(p) : null;
    if (!found) continue;
    findings.push(
      finding(
        "leftover",
        p,
        found.says,
        found.title
          ? "Rename it if it is real. Otherwise change it to draft or delete it."
          : "Write the real description, or change it to draft until you have one.",
        [found.title ? onProduct(p, "title", p.title) : onProduct(p, "description", "Lorem ipsum")],
      ),
    );
  }
  return { findings };
};

const identicalVariants: Check = (shop) => {
  const findings: Finding[] = [];
  for (const p of shop.products) {
    if (p.variants.length < 2) continue;
    const groups = new Map<string, Variant[]>();
    for (const v of p.variants) if (v.options.length) push(groups, JSON.stringify(v.options.map(squash)), v);
    const repeated = [...groups.values()].filter((g) => g.length > 1);
    if (!repeated.length) continue;
    const all = repeated.flat();
    const labels = repeated.map((g) => `“${g[0].label || "Default Title"}”`);
    const rows = all.map((v) => String(v.row));
    findings.push(
      finding(
        "identical-variants",
        p,
        `${listed(labels)} ${labels.length === 1 ? "is" : "are"} listed more than once, on rows ${listed(rows, 6)}.`,
        "Merge the stock into one variant and delete the other, or correct its option value.",
        all.map((v) => onVariant(v, "option1Value", v.options.join(" / "))),
      ),
    );
  }
  return { findings };
};

/** Products using each spelling, under a key that ignores the spelling. */
type Usage = Map<string, Map<string, Set<number>>>;
function use(usage: Usage, key: string, value: string, product: number) {
  let group = usage.get(key);
  if (!group) usage.set(key, (group = new Map()));
  const set = group.get(value);
  if (set) set.add(product);
  else group.set(value, new Set([product]));
}

/** The most used spelling comes first. A tie goes to the one that is neatly written. */
function ranked(spellings: Map<string, Set<number>>) {
  const untidy = (s: string) =>
    (s === s.trim() && !/\s{2}/.test(s) ? 0 : 2) + (/^[\p{Lu}\p{N}]/u.test(s.trim()) ? 0 : 1);
  return [...spellings]
    .map(([value, products]) => ({ value, products: products.size }))
    .sort(
      (a, b) => b.products - a.products || untidy(a.value) - untidy(b.value) || (a.value < b.value ? -1 : 1),
    );
}

/** Keeps the keys written more than one way: the best spelling of each, and the list to show. */
function clashes(usage: Usage, labelOf: (key: string) => string) {
  const best = new Map<string, { value: string; products: number }>();
  const groups: SpellingGroup[] = [];
  for (const [key, group] of usage) {
    if (group.size < 2) continue;
    const spellings = ranked(group);
    best.set(key, spellings[0]);
    groups.push({ label: labelOf(key), spellings });
  }
  const size = (g: SpellingGroup) => g.spellings.reduce((n, s) => n + s.products, 0);
  return { best, spellings: groups.sort((a, b) => size(b) - size(a)) };
}

const optionSpelling: Check = (shop) => {
  const keyOf = (name: string, value: string) => {
    const kind = optionKind(name);
    return `${kind}\n${optionKey(kind, value)}`;
  };
  // Shopify calls the option of a product without variants "Title".
  const slots = (p: Product) =>
    p.optionNames.flatMap((name, slot) => (name && squash(name) !== "title" ? [{ name, slot }] : []));

  const usage: Usage = new Map();
  for (const p of shop.products)
    for (const { name, slot } of slots(p))
      for (const v of p.variants) {
        const value = v.options[slot];
        if (value?.trim()) use(usage, keyOf(name, value), value, p.index);
      }
  const { best, spellings } = clashes(usage, (key) => key[0].toUpperCase() + key.slice(1, key.indexOf("\n")));

  const findings: Finding[] = [];
  for (const p of shop.products)
    for (const { name, slot } of slots(p)) {
      const wrong = new Map<string, Variant[]>();
      for (const v of p.variants) {
        const value = v.options[slot];
        const top = value?.trim() ? best.get(keyOf(name, value)) : undefined;
        if (top && top.value !== value) push(wrong, value, v);
      }
      for (const [value, hit] of wrong) {
        const top = best.get(keyOf(name, value))!;
        findings.push(
          finding(
            "option-spelling",
            p,
            `${name} is ${quoted(value)} here. ${top.products === 1 ? "The other spelling in your shop is" : `${count(top.products, "product")} in your shop use`} ${quoted(top.value)}.`,
            `Change it to “${top.value.trim()}” in Shopify admin.`,
            hit.map((v) => onVariant(v, `option${(slot + 1) as 1 | 2 | 3}Value`, value)),
            { key: `${slot}:${value}` },
          ),
        );
      }
    }
  return { findings, spellings };
};

const fieldSpelling =
  (
    code: "type-spelling" | "vendor-spelling",
    field: "type" | "vendor",
    label: string,
    keyOf: (s: string) => string,
  ): Check =>
  (shop) => {
    const usage: Usage = new Map();
    for (const p of shop.products) {
      const key = keyOf(p[field]);
      if (key) use(usage, key, p[field], p.index);
    }
    const { best, spellings } = clashes(usage, () => label);
    const findings: Finding[] = [];
    for (const p of shop.products) {
      const top = best.get(keyOf(p[field]));
      if (!top || top.value === p[field]) continue;
      findings.push(
        finding(
          code,
          p,
          `${label} is ${quoted(p[field])} here. ${count(top.products, "product")} ${top.products === 1 ? "uses" : "use"} ${quoted(top.value)}.`,
          `Change it to “${top.value.trim()}”.`,
          [onProduct(p, field, p[field])],
        ),
      );
    }
    return { findings, spellings };
  };

/** Under this many visible characters there is no room to say what a thing is. */
const SHORT = 50;
const shortDescription: Check = (shop) => ({
  findings: shop.products
    .filter(
      (p) =>
        p.onStore &&
        !p.giftCard &&
        !p.richDescription &&
        !p.loremIpsum &&
        p.descriptionLength < SHORT &&
        has(shop, p, "description"),
    )
    .map((p) => {
      const size = p.descriptionLength ? count(p.descriptionLength, "character") : "";
      return finding(
        "short-description",
        p,
        size ? `The description is only ${size} long.` : "There is no description.",
        "Write two or three sentences: material, size, and who it suits.",
        [onProduct(p, "description", size)],
      );
    }),
});

const missingBarcode: Check = (shop) => {
  const vendors = new Map<string, Product[]>();
  for (const p of shop.products)
    if (!p.giftCard && has(shop, p, "barcode") && p.variants.some((v) => v.ships))
      push(vendors, vendorKey(p.vendor), p);
  const all = [...vendors.values()];
  const coded = (products: Product[]) => products.some((p) => p.variants.some((v) => identifier(v.barcode)));
  if (!all.length) return { findings: [] };
  if (!all.some(coded))
    return {
      findings: [],
      notes: [
        "No product here has a barcode. That is fine if you make what you sell. If you resell other brands on Google Shopping, add the barcodes from their packaging.",
      ],
    };
  // A maker whose products never carry a barcode almost certainly doesn't have any.
  const makers = all.filter((group) => group.length >= 3 && group[0].vendor.trim() && !coded(group));
  const skip = new Set(makers.flat());
  const findings: Finding[] = [];
  for (const p of all.flat().sort((a, b) => a.index - b.index)) {
    const hit = skip.has(p) ? [] : p.variants.filter((v) => v.ships && !identifier(v.barcode));
    if (!hit.length) continue;
    findings.push(
      finding(
        "missing-barcode",
        p,
        `${subject(p, hit, "has", "have")} no barcode.`,
        "Copy it from the packaging. Leave it blank if you made this yourself or it never had one.",
        hit.map((v) => onVariant(v, "barcode", v.barcode)),
      ),
    );
  }
  if (!makers.length) return { findings };
  const names = listed(
    makers.map((group) => group[0].vendor.trim()),
    3,
  );
  return {
    findings,
    notes: [
      `${count(skip.size, "product")} from ${names} ${skip.size === 1 ? "has" : "have"} no barcode. Nothing from ${makers.length === 1 ? "that vendor" : "those vendors"} ever does, so they were taken as handmade or own-brand and left alone.`,
    ],
  };
};

const duplicateTitle: Check = (shop) => {
  const titles = new Map<string, Product[]>();
  for (const p of shop.products)
    if (p.onStore && p.title && !leftoverOf(p)) push(titles, `${squash(p.title)}\n${vendorKey(p.vendor)}`, p);
  const findings: Finding[] = [];
  for (const group of titles.values()) {
    if (group.length < 2) continue;
    const others = group.length === 2 ? "Another product is" : `${group.length - 1} other products are`;
    for (const p of group)
      findings.push(
        finding(
          "duplicate-title",
          p,
          `${others} also called “${p.title}”.`,
          "Add what makes this one different, such as the color, size or material.",
          [onProduct(p, "title", p.title)],
          { related: group.filter((o) => o !== p).map((o) => o.index) },
        ),
      );
  }
  return { findings: findings.sort((a, b) => a.product - b.product) };
};

const missingSku: Check = (shop) => {
  const findings: Finding[] = [];
  for (const p of shop.products) {
    if (p.giftCard || !has(shop, p, "sku")) continue;
    const hit = p.variants.filter((v) => v.ships && !identifier(v.sku));
    if (hit.length)
      findings.push(
        finding(
          "missing-sku",
          p,
          `${subject(p, hit, "has", "have")} no SKU.`,
          "Give each variant a short code of its own.",
          hit.map((v) => onVariant(v, "sku", v.sku)),
        ),
      );
  }
  return { findings };
};

const missingAlt: Check = (shop) => {
  const findings: Finding[] = [];
  for (const p of shop.products) {
    if (!p.onStore || !has(shop, p, "imageAlt")) continue;
    const bare = p.images.filter((image) => !image.alt);
    if (!bare.length) continue;
    const says =
      p.images.length === 1
        ? "Its picture has no alt text."
        : `${bare.length < p.images.length ? `${bare.length} of ${p.images.length}` : p.images.length === 2 ? "Both" : `All ${p.images.length}`} pictures ${bare.length === 1 ? "is" : "are"} missing alt text.`;
    findings.push(
      finding(
        "missing-alt",
        p,
        says,
        "Describe what the picture shows in a few words.",
        bare.map(({ file, row }) => ({ file, row, variant: "", sku: "", field: "imageAlt", value: "" })),
      ),
    );
  }
  return { findings };
};

const missingSeo: Check = (shop) => {
  const findings: Finding[] = [];
  for (const p of shop.products) {
    if (!p.onStore) continue;
    const blank = (["seoTitle", "seoDescription"] as const).filter((f) => has(shop, p, f) && !p[f]);
    if (!blank.length) continue;
    const what = blank.map((f) => (f === "seoTitle" ? "title" : "description")).join(" or ");
    findings.push(
      finding(
        "missing-seo",
        p,
        `No SEO ${what}. Shopify uses the product’s own instead.`,
        "Write one if this product matters to you in search.",
        blank.map((f) => onProduct(p, f, "")),
      ),
    );
  }
  return { findings };
};

export const RUN: Record<Code, Check> = {
  "zero-price": zeroPrice,
  "price-outlier": priceOutlier,
  "shared-sku": sharedSku,
  "zero-weight": zeroWeight,
  "compare-at": compareAt,
  "no-image": noImage,
  leftover,
  "identical-variants": identicalVariants,
  "option-spelling": optionSpelling,
  "short-description": shortDescription,
  "missing-barcode": missingBarcode,
  "duplicate-title": duplicateTitle,
  "missing-sku": missingSku,
  "type-spelling": fieldSpelling("type-spelling", "type", "Product type", typeKey),
  "vendor-spelling": fieldSpelling("vendor-spelling", "vendor", "Vendor", vendorKey),
  "missing-alt": missingAlt,
  "missing-seo": missingSeo,
};
