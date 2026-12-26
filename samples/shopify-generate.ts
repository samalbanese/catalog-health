// Seeded generator for the fictional "Tansy Lane Goods" Shopify export.
//
//   npm run samples:shopify                    writes samples/shopify-export.csv and samples/shopify-answer-key.json
//   npm run samples:shopify -- --large 10000   writes samples/large/shopify-10000.csv, for speed checks
//
// Everything here is invented: the shop, the vendors, the products, the SKUs and the barcodes.
// Barcodes start with 04 and carry a valid check digit. Image links use example.com.

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Code, Field } from "../packages/shopify/src/index.ts";
import { Rng, upcCheckDigit } from "./generate.ts";

export const SHOP_OPTIONS = { seed: 20261226, products: 400 };

interface MadeVariant {
  options: string[];
  sku: string;
  barcode: string;
  price: string;
  compareAt: string;
  grams: string;
  ships: boolean;
}
interface MadeProduct {
  kind: Kind;
  handle: string;
  title: string;
  description: string;
  vendor: string;
  type: string;
  status: "active" | "draft" | "archived";
  giftCard: boolean;
  optionNames: string[];
  variants: MadeVariant[];
  images: { src: string; alt: string }[];
  seoTitle: string;
  seoDescription: string;
}
/** One cell the checker has to find. */
export interface ShopAnswer {
  code: Code;
  handle: string;
  variant: string;
  field: Field;
  value: string;
}

// ---------------------------------------------------------------------------
// The range

const NAMES = [
  "Alder",
  "Bramble",
  "Clover",
  "Dovecote",
  "Ember",
  "Fieldstone",
  "Gorse",
  "Heron",
  "Inkwell",
  "Juniper",
  "Kettle",
  "Lantern",
  "Millpond",
  "Nettle",
  "Orchard",
  "Pebble",
  "Quince",
  "Rushlight",
  "Sorrel",
  "Thimble",
  "Umber",
  "Vale",
  "Wicker",
  "Yarrow",
  "Hearth",
  "Lichen",
  "Harvest",
  "Meadow",
  "Saltbox",
  "Wren",
] as const;

const KINDS = {
  shirt: {
    share: 18,
    vendor: "Marrow Ridge",
    types: { "T-Shirt": ["Pocket Tee", "Ringer Tee"], Shirt: ["Linen Shirt", "Work Shirt"] },
    options: ["Color", "Size"],
    price: [28, 78],
    grams: [180, 420],
    about: "Cut from washed cotton with a relaxed fit through the shoulder. Wash cold and hang to dry.",
  },
  bag: {
    share: 10,
    vendor: "Pell & Otter",
    types: { Bag: ["Market Tote", "Sling Bag", "Weekend Bag"] },
    options: ["Color"],
    price: [42, 128],
    grams: [350, 900],
    about: "Heavy waxed canvas with brass hardware and an inside pocket big enough for a phone and keys.",
  },
  throw: {
    share: 9,
    vendor: "Marrow Ridge",
    types: { Blanket: ["Wool Throw", "Waffle Blanket"] },
    options: ["Color"],
    price: [68, 160],
    grams: [900, 1600],
    about: "Woven in small batches and brushed once for softness. Measures 130 by 180 cm, fringe included.",
  },
  candle: {
    share: 16,
    vendor: "Tansy Lane",
    types: { Candle: ["Soy Candle", "Pillar Candle", "Travel Candle"] },
    options: ["Volume"],
    price: [16, 34],
    grams: [240, 480],
    about: "Hand-poured soy wax with a cotton wick. Burns clean for about forty hours in a reusable glass.",
  },
  mug: {
    share: 16,
    vendor: "Low Tide Ceramics",
    types: { Ceramics: ["Stoneware Mug", "Serving Bowl", "Bud Vase"] },
    options: ["Color"],
    price: [24, 72],
    grams: [320, 1100],
    about: "Thrown by hand and glazed twice, so every piece varies a little. Safe in the dishwasher.",
  },
  paper: {
    share: 17,
    vendor: "Quillfeather Paper",
    types: { Stationery: ["Dot Grid Notebook", "Letter Set", "Desk Planner", "Card Pack"] },
    options: [],
    price: [9, 32],
    grams: [90, 520],
    about: "Heavy cream paper that takes fountain pen ink without bleeding. Sewn so it opens flat.",
  },
  bath: {
    share: 14,
    vendor: "Copperwick Bath",
    types: { "Bath & Body": ["Bar Soap", "Bath Salts", "Hand Balm"] },
    options: [],
    price: [8, 26],
    grams: [110, 460],
    about: "Made with olive oil, shea butter and a light natural scent. Kind to dry skin, free of dyes.",
  },
} as const;
type Kind = keyof typeof KINDS | "special";

const COLORS = ["Black", "Gray", "Navy", "Moss", "Rust", "Oat"];
const SIZES = ["Small", "Medium", "Large"];
const SHORT_SIZE: Record<string, string> = { Small: "S", Medium: "M", Large: "L" };

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const label = (v: MadeVariant) => v.options.map((o) => o.trim()).join(" / ");
const times = (price: string, by: number) => (Number(price) * by).toFixed(2);

export function generateShop({ seed, products: target }: typeof SHOP_OPTIONS) {
  const rng = new Rng(seed);
  const scale = target / SHOP_OPTIONS.products;
  const products: MadeProduct[] = [];
  const answers: ShopAnswer[] = [];
  let code = 0;

  const barcode = () => {
    const digits = "04" + String(100000000 + ++code * 7).slice(0, 9);
    return digits + upcCheckDigit(digits);
  };
  const sku = (title: string, ...parts: string[]) =>
    [
      title
        .split(" ")
        .map((w) => w.slice(0, 2).toUpperCase())
        .join(""),
      String(1000 + code),
      ...parts.map((p) => p.slice(0, 3).toUpperCase()),
    ].join("-");

  function make(kind: keyof typeof KINDS, title: string, type: string): MadeProduct {
    const k = KINDS[kind];
    const price = rng.range(k.price[0], k.price[1]) + ".00";
    const grams = rng.range(k.grams[0] / 10, k.grams[1] / 10) * 10;
    const colors = rng.shuffle(COLORS).slice(0, rng.range(2, 3));
    const sets: string[][] =
      kind === "shirt"
        ? colors.flatMap((c) => SIZES.map((s) => [c, s]))
        : kind === "candle"
          ? [["8 oz"], ["12 oz"]]
          : k.options.length
            ? colors.map((c) => [c])
            : [["Default Title"]];
    return {
      kind,
      handle: slug(title),
      title,
      description: `<p>${title} from ${k.vendor.replace("&", "&amp;")}. ${k.about}</p>`,
      vendor: k.vendor,
      type,
      status: "active",
      giftCard: false,
      optionNames: k.options.length ? [...k.options] : ["Title"],
      variants: sets.map((options, i) => {
        const bigger = kind === "candle" && i === 1;
        const upc = barcode();
        return {
          options,
          sku: sku(title, ...(options[0] === "Default Title" ? [] : options)),
          // Low Tide Ceramics makes everything by hand and has no barcodes at all.
          barcode: kind === "mug" ? "" : upc,
          price: bigger ? times(price, 1.4) : price,
          compareAt: "",
          grams: String(bigger ? grams * 1.5 : grams),
          ships: true,
        };
      }),
      images: Array.from({ length: rng.range(1, 3) }, (_, i) => ({
        src: `https://example.com/tansy-lane/${slug(title)}-${i + 1}.jpg`,
        alt: `${title}, ${["front", "detail", "in use"][i]}`,
      })),
      seoTitle: `${title} | Tansy Lane Goods`,
      seoDescription: `${title} by ${k.vendor}. ${k.about.split(". ")[0]}.`,
    };
  }

  // Fill the shop by category, every title used once.
  const kinds = Object.keys(KINDS) as (keyof typeof KINDS)[];
  const specials = 8;
  const inactive = Math.round(22 * scale);
  for (const [at, kind] of kinds.entries()) {
    const k = KINDS[kind];
    const forms = Object.entries(k.types).flatMap(([type, names]) =>
      (names as readonly string[]).map((n) => [type, n]),
    );
    const free: [string, string][] = [];
    for (let edition = 1; free.length < k.share * 5 * scale; edition++)
      for (const name of NAMES)
        for (const [type, form] of forms)
          free.push([type, `${name} ${form}${edition > 1 ? ` No. ${edition}` : ""}`]);
    const wanted =
      at === kinds.length - 1 ? target - specials - products.length : Math.round((k.share / 100) * target);
    for (const [type, title] of rng.shuffle(free).slice(0, wanted)) products.push(make(kind, title, type));
  }

  // Things that look wrong and are not. None of these may be reported.
  const special = (title: string, over: Partial<MadeProduct>, variant: Partial<MadeVariant>[] = [{}]) => {
    const p = make("paper", title, "Extras");
    products.push({
      ...p,
      kind: "special",
      ...over,
      variants: variant.map((v, i) => ({ ...p.variants[0], sku: `${p.variants[0].sku}-${i}`, ...v })),
    });
  };
  special("Tansy Lane Gift Card", { giftCard: true, description: "" }, [
    { options: ["25"], price: "25.00", sku: "", barcode: "", grams: "0", ships: false },
    { options: ["250"], price: "250.00", sku: "", barcode: "", grams: "0", ships: false },
  ]);
  special("Linen Swatch Card", {}, [{ price: "0.00" }]);
  special("Mending Guide PDF", {}, [{ grams: "0", ships: false, barcode: "", sku: "" }]);
  special("Sourdough pH Test Strips", {});
  special("Size Chart Poster", { description: '<p><img src="https://example.com/chart.jpg"></p>' });
  special(
    "House Blend Coffee",
    { optionNames: ["Grind", "Size"] },
    [
      ["Whole Bean", "250 g", "14.00", "250"],
      ["Filter", "250 g", "14.00", "250"],
      ["Espresso", "250 g", "14.00", "250"],
      ["French Press", "250 g", "14.00", "250"],
      ["Whole Bean", "1 kg", "46.00", "1000"],
    ].map(([a, b, price, grams]) => ({ options: [a, b], price, grams, barcode: barcode() })),
  );
  special(
    "Last Season Scarf",
    { optionNames: ["Color"] },
    COLORS.slice(0, 5).map((c, i) => ({
      options: [c],
      barcode: barcode(),
      price: i ? "58.00" : "19.00",
      compareAt: i ? "" : "58.00",
    })),
  );
  special(
    "Brass Desk Lamp",
    { optionNames: ["Finish", "Shade"] },
    ["Brushed", "Aged", "Polished", "Solid Gold"].flatMap((finish) =>
      ["Linen", "Paper"].map((shade) => ({
        options: [finish, shade],
        barcode: barcode(),
        price: finish === "Solid Gold" ? "480.00" : "96.00",
      })),
    ),
  );

  // Real sales, with the old price above the new one.
  for (const p of products)
    if (p.kind !== "special" && rng.int(14) === 0)
      for (const v of p.variants) v.compareAt = times(v.price, 1.25);

  rng.shuffle(products.filter((p) => p.kind !== "special")).forEach((p, i) => {
    if (i >= inactive) return;
    p.status = i % 5 < 3 ? "draft" : "archived";
    // Unfinished drafts are nobody's problem yet.
    if (p.status === "draft") Object.assign(p, { title: `Copy of ${p.title}`, images: [], description: "" });
  });

  // -------------------------------------------------------------------------
  // Planted problems. Each product takes one, apart from alt text and SEO.

  const open = new Set(products.filter((p) => p.status === "active" && p.kind !== "special"));
  function plant(n: number, fits: (p: MadeProduct) => boolean, change: (p: MadeProduct, i: number) => void) {
    rng
      .shuffle([...open].filter(fits))
      .slice(0, Math.round(n * scale))
      .forEach((p, i) => {
        open.delete(p);
        change(p, i);
      });
  }
  const mark = (code: Code, p: MadeProduct, field: Field, value: string, v?: MadeVariant) =>
    answers.push({
      code,
      handle: p.handle,
      variant: v && v.options[0] !== "Default Title" ? label(v) : "",
      field,
      value,
    });
  const any = () => true;
  const isShirt = (p: MadeProduct) => p.kind === "shirt";
  const noSale = (p: MadeProduct) => !p.variants[0].compareAt;

  plant(3, noSale, (p, i) => {
    const hit = i % 3 === 0 ? p.variants : p.variants.slice(-1);
    for (const v of hit) {
      v.price = i % 3 === 2 ? "" : "0.00";
      mark("zero-price", p, "price", v.price, v);
    }
  });
  plant(
    5,
    (p) => isShirt(p) && noSale(p),
    (p, i) => {
      const v = rng.pick(p.variants);
      const gap = i % 5 === 3;
      v.price = times(v.price, gap ? 3 : i % 5 === 4 ? 10 : 0.1);
      mark(gap ? "price-gap" : "price-outlier", p, "price", v.price, v);
    },
  );
  let partner: MadeProduct | null = null;
  plant(
    6,
    (p) => p.kind === "paper",
    (p) => {
      if (partner) {
        p.variants[0].sku = partner.variants[0].sku;
        for (const each of [partner, p]) mark("shared-sku", each, "sku", p.variants[0].sku, each.variants[0]);
        partner = null;
      } else partner = p;
    },
  );
  plant(14, any, (p, i) => {
    for (const v of i % 2 ? p.variants : p.variants.slice(0, 1)) {
      v.grams = i % 3 ? "0" : "0.0";
      mark("zero-weight", p, "grams", v.grams, v);
    }
  });
  plant(9, any, (p, i) => {
    for (const v of p.variants) {
      v.compareAt = i % 2 ? v.price : times(v.price, 0.9);
      mark("compare-at", p, "compareAt", v.compareAt, v);
    }
  });
  plant(7, any, (p) => {
    p.images = [];
    mark("no-image", p, "imageSrc", "");
  });
  plant(5, any, (p, i) => {
    if (i % 5 === 4) {
      p.description =
        "<p>Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor.</p>";
      mark("leftover", p, "description", "Lorem ipsum");
    } else {
      p.title = i % 5 === 3 ? `Test product ${i > 3 ? i : ""}`.trim() : `Copy of ${p.title}`;
      mark("leftover", p, "title", p.title);
    }
  });
  plant(
    3,
    (p) => p.kind === "bag",
    (p) => {
      const [v] = p.variants;
      const twin = { ...v, options: [v.options[0] + " "], sku: v.sku + "-2", barcode: barcode() };
      p.variants.push(twin);
      for (const each of [v, twin]) mark("identical-variants", p, "option1Value", each.options[0], each);
      mark("option-spelling", p, "option1Value", twin.options[0], twin);
    },
  );
  const spell = (n: number, fits: (p: MadeProduct) => boolean, slot: number, change: (s: string) => string) =>
    plant(n, fits, (p) => {
      for (const v of p.variants) {
        const next = change(v.options[slot]);
        if (next === v.options[slot]) continue;
        v.options = v.options.map((o, i) => (i === slot ? next : o));
        mark("option-spelling", p, slot ? "option2Value" : "option1Value", next, v);
      }
    });
  const hasGray = (p: MadeProduct) => p.variants.some((v) => v.options[0] === "Gray");
  spell(14, hasGray, 0, (s) => (s === "Gray" ? "Grey" : s));
  spell(3, hasGray, 0, (s) => (s === "Gray" ? "gray" : s));
  spell(9, isShirt, 1, (s) => SHORT_SIZE[s]);
  plant(12, any, (p, i) => {
    p.description = i % 3 ? "" : "<p>Lovely and useful.</p>";
    mark("short-description", p, "description", i % 3 ? "" : "18 characters");
  });
  plant(
    16,
    (p) => p.kind !== "mug",
    (p) => {
      for (const v of p.variants) {
        v.barcode = "";
        mark("missing-barcode", p, "barcode", "", v);
      }
    },
  );
  let twinOf: MadeProduct | null = null;
  plant(
    8,
    (p) => p.kind === "candle",
    (p) => {
      if (twinOf) {
        p.title = twinOf.title;
        for (const each of [twinOf, p]) mark("duplicate-title", each, "title", p.title);
        twinOf = null;
      } else twinOf = p;
    },
  );
  plant(8, any, (p) => {
    for (const v of p.variants) {
      v.sku = "";
      mark("missing-sku", p, "sku", "", v);
    }
  });
  const rename = (n: number, field: "type" | "vendor", from: string, to: string) =>
    plant(
      n,
      (p) => p[field] === from,
      (p) => {
        p[field] = to;
        mark(field === "type" ? "type-spelling" : "vendor-spelling", p, field, to);
      },
    );
  rename(5, "type", "Candle", "Candles");
  rename(4, "type", "T-Shirt", "Tshirt");
  rename(4, "vendor", "Quillfeather Paper", "Quillfeather paper");
  rename(3, "vendor", "Pell & Otter", "Pell and Otter");

  const live = products.filter((p) => p.status === "active");
  for (const p of rng.shuffle(live.filter((p) => p.images.length)).slice(0, Math.round(26 * scale)))
    for (const image of p.images.slice(-1)) {
      image.alt = "";
      mark("missing-alt", p, "imageAlt", "");
    }
  for (const p of rng.shuffle(live).slice(0, Math.round(30 * scale))) {
    p.seoDescription = "";
    mark("missing-seo", p, "seoDescription", "");
  }
  return { products: rng.shuffle(products), answers };
}

// ---------------------------------------------------------------------------
// Writing the export, under either set of column names

type Column = [classic: string, current: string, value: (p: MadeProduct, v?: MadeVariant) => string];
const first = (pick: (p: MadeProduct) => string) => pick;
const COLUMNS: { product: Column[]; variant: Column[] } = {
  product: [
    ["Title", "Title", first((p) => p.title)],
    ["Body (HTML)", "Description", first((p) => p.description)],
    ["Vendor", "Vendor", first((p) => p.vendor)],
    ["Type", "Type", first((p) => p.type)],
    ["Published", "Published on online store", () => "true"],
    ["Status", "Status", first((p) => p.status)],
    ["Gift Card", "Gift card", first((p) => String(p.giftCard))],
    ["SEO Title", "SEO title", first((p) => p.seoTitle)],
    ["SEO Description", "SEO description", first((p) => p.seoDescription)],
    ["Option1 Name", "Option1 name", first((p) => p.optionNames[0])],
    ["Option2 Name", "Option2 name", first((p) => p.optionNames[1] ?? "")],
  ],
  variant: [
    ["Option1 Value", "Option1 value", (_, v) => v!.options[0]],
    ["Option2 Value", "Option2 value", (_, v) => v!.options[1] ?? ""],
    ["Variant SKU", "SKU", (_, v) => v!.sku],
    ["Variant Barcode", "Barcodes", (_, v) => v!.barcode],
    ["Variant Price", "Price", (_, v) => v!.price],
    ["Variant Compare At Price", "Compare-at price", (_, v) => v!.compareAt],
    ["Variant Grams", "Weight value (grams)", (_, v) => v!.grams],
    ["Variant Requires Shipping", "Requires shipping", (_, v) => String(v!.ships)],
  ],
};

export function shopCsv(products: MadeProduct[], names: "classic" | "current"): string {
  const pick = names === "classic" ? 0 : 1;
  const { product, variant } = COLUMNS;
  const cell = (s: string) => (/[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replaceAll('"', '""')}"` : s);
  const image =
    names === "classic"
      ? ["Image Src", "Image Position", "Image Alt Text"]
      : ["Product image URL", "Image position", "Image alt text"];
  const lines = [
    [
      names === "classic" ? "Handle" : "URL handle",
      ...product.map((c) => c[pick] as string),
      ...variant.map((c) => c[pick] as string),
      ...image,
    ],
  ];
  for (const p of products)
    for (let i = 0; i < Math.max(p.variants.length, p.images.length); i++) {
      const v = p.variants[i];
      const picture = p.images[i];
      lines.push([
        p.handle,
        ...product.map((c) => (i ? "" : c[2](p))),
        ...variant.map((c) => (v ? c[2](p, v) : "")),
        ...(picture ? [picture.src, String(i + 1), picture.alt] : ["", "", ""]),
      ]);
    }
  return lines.map((line) => line.map(cell).join(",")).join("\n") + "\n";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const here = (name: string) => fileURLToPath(new URL(name, import.meta.url));
  const large = process.argv.indexOf("--large");
  if (large > 0) {
    const products = Number(process.argv[large + 1]);
    if (!Number.isInteger(products) || products < 1) throw new Error("Use --large with a whole number.");
    mkdirSync(here("./large"), { recursive: true });
    const made = generateShop({ ...SHOP_OPTIONS, products });
    writeFileSync(here(`./large/shopify-${products}.csv`), shopCsv(made.products, "current"));
    console.log(`samples/large/shopify-${products}.csv`);
  } else {
    const made = generateShop(SHOP_OPTIONS);
    writeFileSync(here("./shopify-export.csv"), shopCsv(made.products, "current"));
    writeFileSync(here("./shopify-answer-key.json"), JSON.stringify(made.answers, null, 2) + "\n");
    console.log(`${made.products.length} products, ${made.answers.length} planted cells`);
  }
}
