// Shared scoring configuration.
// Every tunable number, word list, and rule description in the app lives here,
// so no magic numbers sit inside check functions or components. The extension
// gets an exact copy (scripts/sync-extension.mjs).

// ---- Title -------------------------------------------------------------------
// Since July 27, 2026, Amazon caps titles at 75 characters including spaces in
// every category except media (books, music, video, and software keep 200).
// Under 40 is a best-practice floor, not an Amazon rule: a title that short
// rarely names the product type and its key attributes.
export const TITLE_CHAR_RANGE = { min: 40, max: 75 }
export const TITLE_MEDIA_MAX_CHARS = 200
// Whole product types or top-level Amazon categories that count as media.
// Anchored, so "CD player", "book light", or "Kindle case" never get the 200
// cap. The extension's "Deepest (Top)" product type is matched on its top part.
export const MEDIA_PRODUCT_PATTERN =
  /^(?:books?|(?:paperbacks?|hardcovers?)(?: books?)?|(?:kindle )?e-?books?|audiobooks?|kindle store|audible books & originals|(?:audio |music )?cds?|cds & vinyl|vinyl(?: records?)?|dvds?|blu-?rays?(?: discs?)?|dvd & blu-ray|movies?(?: & tv)?|(?:digital )?music|video|software)$/i

// ---- Item highlights -----------------------------------------------------------
// The field that arrived with the 75-character cap: up to 125 searchable
// characters shown under the title, only while the title is within its cap.
// Under 60 is a best-practice floor: most of the free space goes unused.
export const HIGHLIGHTS_CHAR_RANGE = { min: 60, max: 125 }

// Characters the title policy bans unless they are part of the brand name.
// Unchanged by the 2026 update.
export const TITLE_BANNED_CHARACTERS = ['!', '$', '?', '_', '{', '}', '^', '¬', '¦']

// The 2025 title policy allows any word at most twice. Articles, prepositions,
// and conjunctions are exempt.
export const TITLE_MAX_WORD_REPEATS = 2
export const TITLE_REPEAT_EXEMPT_WORDS = new Set([
  'a', 'an', 'the',
  'and', 'or', 'but', 'nor', 'so', 'yet',
  'about', 'above', 'across', 'after', 'against', 'along', 'among', 'around',
  'as', 'at', 'before', 'behind', 'below', 'beneath', 'beside', 'between',
  'beyond', 'by', 'down', 'during', 'for', 'from', 'in', 'inside', 'into',
  'near', 'of', 'off', 'on', 'onto', 'out', 'outside', 'over', 'per', 'plus',
  'through', 'to', 'toward', 'under', 'up', 'upon', 'via', 'with', 'within',
  'without',
])

// Promotional phrasing Amazon's detail page rules prohibit in titles.
// Matched case-insensitively as whole words or phrases. "Best" and "sale" on
// their own are left out on purpose: "Garage Sale Sign" names the product.
export const PROMO_PHRASES = [
  'best seller',
  'bestseller',
  'best selling',
  'on sale',
  'sale price',
  'free shipping',
  'free gift',
  'guarantee',
  'guaranteed',
  '#1',
  'number one',
  'top rated',
  'top-rated',
  'cheapest',
  'discount',
  'hot deal',
  'limited time',
  'money back',
]

// ---- Bullets -----------------------------------------------------------------
// Five bullets is the standard slot count. Amazon's guidance keeps each bullet
// under 255 characters (some category templates allow more). Under 100 is a
// best-practice floor for a bullet that explains a benefit.
export const BULLET_TARGET_COUNT = 5
export const BULLET_CHAR_RANGE = { min: 100, max: 255 }

// Symbols the August 2024 bullet update disallows. Emojis are caught separately.
export const BULLET_BANNED_SYMBOLS = ['™', '®', '©', '€', '…', '†', '‡', '¢', '£', '¥', '±', '~']

// Guarantee, refund, pricing, and promotion claims are not allowed in bullets.
// "Best" alone is left out on purpose: "best for small kitchens" is fine.
export const BULLET_CLAIM_PHRASES = [
  'money back',
  'money-back',
  'satisfaction guaranteed',
  'guarantee',
  'guaranteed',
  'full refund',
  'refund',
  'if not satisfied',
  'not completely satisfied',
  'send it back',
  'risk free',
  'risk-free',
  'free shipping',
  'on sale',
  'sale price',
  'discount',
  'limited time',
  'best seller',
  'bestseller',
  'hot deal',
]

// A price in a bullet: a currency sign next to a number, or "9.99 dollars".
export const BULLET_PRICE_PATTERN = /[$€£¥]\s?\d|\b\d+(?:\.\d{2})?\s?(?:dollars|usd)\b/i

// ---- Description and search terms -------------------------------------------
// Amazon's description field takes up to 2,000 characters. Under 300 is a
// best-practice floor.
export const DESCRIPTION_CHAR_RANGE = { min: 300, max: 2000 }

// Backend search terms must stay under 250 BYTES, not characters (accented
// letters count as 2). Amazon doesn't count spaces or punctuation.
export const BACKEND_TERMS_BYTE_LIMIT = 250

// Common words ignored when detecting wasted duplicate keywords between the
// backend search terms and the title.
export const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in',
  'into', 'is', 'it', 'its', 'of', 'on', 'or', 'our', 'that', 'the',
  'their', 'this', 'to', 'with', 'your',
])

// ---- Scoring -----------------------------------------------------------------
// Weights for combining per-dimension sub-scores (0–100 each) into the overall
// score. Policy compliance carries real weight because breaking a policy rule
// can get a listing suppressed. The combiner renormalizes, so the weights don't
// have to sum to 100 (they do today).
export const DIMENSION_WEIGHTS = {
  title: 20,
  bullets: 20,
  keywordCoverage: 20,
  description: 15,
  backendTerms: 10,
  compliance: 15,
}

// Human-readable dimension names for the report UI.
export const DIMENSION_LABELS = {
  title: 'Title and highlights',
  bullets: 'Bullet points',
  keywordCoverage: 'Keyword coverage',
  description: 'Description',
  backendTerms: 'Backend search terms',
  compliance: 'Policy compliance',
}

// Letter grades, highest threshold first.
export const GRADE_THRESHOLDS = [
  { min: 90, grade: 'A' },
  { min: 80, grade: 'B' },
  { min: 70, grade: 'C' },
  { min: 60, grade: 'D' },
  { min: 0, grade: 'F' },
]

// ---- The rules, in plain words -------------------------------------------------
// Every Layer 1 finding names one of these rules, and the "Rules we check" panel
// lists them all. `kind` says how firm a rule is:
//   policy   = an Amazon rule; breaking it can get a listing suppressed
//   guidance = something Amazon recommends
//   practice = common seller best practice, not an Amazon rule
export const RULE_KINDS = {
  policy: 'Amazon rule',
  guidance: 'Amazon advice',
  practice: 'Best practice',
}

export const RULE_SOURCES = {
  titleUpdate2026: {
    name: 'Amazon product title update, effective July 27, 2026',
    via: 'Canopy Management summary',
    url: 'https://canopymanagement.com/amazon-75-character-title-limit-item-highlights/',
  },
  itemHighlights: {
    name: 'Amazon item highlights field, 2026',
    via: 'Amalytix summary',
    url: 'https://www.amalytix.com/en/knowledge/seo/amazon-product-title/',
  },
  titlePolicy: {
    name: 'Amazon product title requirements, effective January 21, 2025',
    via: 'Search Engine Land summary',
    url: 'https://searchengineland.com/?p=450485',
  },
  detailPageRules: {
    name: 'Amazon Seller Central: Product detail page rules',
    url: 'https://sellercentral.amazon.com/help/hub/reference/external/G202024200',
  },
  bulletUpdate: {
    name: 'Amazon bullet point requirements, August 15, 2024 update',
    via: 'tool4seller summary',
    url: 'https://www.tool4seller.com/blog/updated_bullet_point_requirements_0815.html',
  },
  searchTerms: {
    name: 'Amazon Seller Central search terms help (sign-in required)',
  },
}

export const RULES = {
  'title-length': {
    group: 'Title',
    kind: 'policy',
    text: `Titles can be up to ${TITLE_CHAR_RANGE.max} characters, spaces included, in every category except media (books, music, video, and software keep ${TITLE_MEDIA_MAX_CHARS}). Amazon is replacing longer titles with its own AI-written ones.`,
    source: 'titleUpdate2026',
  },
  'title-too-short': {
    group: 'Title',
    kind: 'practice',
    text: `A title under ${TITLE_CHAR_RANGE.min} characters rarely says what the product is, what it is made of, and who it is for.`,
  },
  'title-special-characters': {
    group: 'Title',
    kind: 'policy',
    text: `No ${TITLE_BANNED_CHARACTERS.join(' ')} or emojis in a title, unless they are part of the brand name. The check skips the first word, where the brand usually sits.`,
    source: 'titlePolicy',
  },
  'title-repeated-words': {
    group: 'Title',
    kind: 'policy',
    text: `No word more than ${TITLE_MAX_WORD_REPEATS === 2 ? 'twice' : `${TITLE_MAX_WORD_REPEATS} times`}, counting singular and plural together ("pan" and "pans"). Articles, prepositions, and conjunctions don't count.`,
    source: 'titlePolicy',
  },
  'title-promo': {
    group: 'Title',
    kind: 'policy',
    text: 'No promotional phrases such as "best seller", "free shipping", or "on sale".',
    source: 'detailPageRules',
  },
  'title-all-caps': {
    group: 'Title',
    kind: 'guidance',
    text: 'Use title case, not runs of words in all capital letters. Short acronyms like USB or LED are fine.',
    source: 'detailPageRules',
  },
  'highlights-length': {
    group: 'Item highlights',
    kind: 'policy',
    text: `Item highlights can be up to ${HIGHLIGHTS_CHAR_RANGE.max} characters. Amazon searches them like the title and shows them under it, but only while the title is within its ${TITLE_CHAR_RANGE.max}-character cap.`,
    source: 'itemHighlights',
  },
  'highlights-missing': {
    group: 'Item highlights',
    kind: 'practice',
    text: `Empty or short highlights waste up to ${HIGHLIGHTS_CHAR_RANGE.max} searchable characters. Use them for the details the shorter title no longer fits.`,
  },
  'highlights-repeats-title': {
    group: 'Item highlights',
    kind: 'guidance',
    text: 'Don\'t repeat the title in the highlights. Add materials, uses, or what sets the product apart.',
    source: 'itemHighlights',
  },
  'bullet-count': {
    group: 'Bullet points',
    kind: 'practice',
    text: `Use all ${BULLET_TARGET_COUNT} bullet slots. Each empty one is a missed reason to buy.`,
  },
  'bullet-too-long': {
    group: 'Bullet points',
    kind: 'guidance',
    text: `Keep each bullet under ${BULLET_CHAR_RANGE.max} characters. Some categories allow more, so check your category template.`,
    source: 'bulletUpdate',
  },
  'bullet-thin': {
    group: 'Bullet points',
    kind: 'practice',
    text: `A bullet under ${BULLET_CHAR_RANGE.min} characters usually names a feature without saying why it matters.`,
  },
  'bullet-symbols': {
    group: 'Bullet points',
    kind: 'policy',
    text: `No emojis or special symbols such as ${BULLET_BANNED_SYMBOLS.slice(0, 5).join(' ')} in bullets.`,
    source: 'bulletUpdate',
  },
  'bullet-claims': {
    group: 'Bullet points',
    kind: 'policy',
    text: 'No guarantee or refund promises, prices, or promotions in bullets. The check catches common wording, not every way to say it.',
    source: 'bulletUpdate',
  },
  'description-missing': {
    group: 'Description',
    kind: 'practice',
    text: `A description under ${DESCRIPTION_CHAR_RANGE.min} characters leaves out use, materials, care, and what is in the box.`,
  },
  'description-too-long': {
    group: 'Description',
    kind: 'guidance',
    text: `Amazon's description field takes up to ${DESCRIPTION_CHAR_RANGE.max.toLocaleString('en-US')} characters.`,
    source: 'detailPageRules',
  },
  'backend-bytes': {
    group: 'Backend search terms',
    kind: 'policy',
    text: `Backend search terms must stay under ${BACKEND_TERMS_BYTE_LIMIT} bytes. Spaces and punctuation don't count, and accented letters count as 2 bytes. Amazon may not index terms over the limit.`,
    source: 'searchTerms',
  },
  'backend-unused': {
    group: 'Backend search terms',
    kind: 'practice',
    text: 'Unused search term space is free reach. Fill it with synonyms and uses that are not in the title.',
  },
  'backend-repeats-title': {
    group: 'Backend search terms',
    kind: 'guidance',
    text: 'Words already in the title add nothing in the search terms. Amazon advises against repeating them.',
    source: 'searchTerms',
  },
}
