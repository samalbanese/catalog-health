import {
  BACKEND_TERMS_BYTE_LIMIT,
  BULLET_BANNED_SYMBOLS,
  BULLET_CHAR_RANGE,
  BULLET_CLAIM_PHRASES,
  BULLET_PRICE_PATTERN,
  BULLET_TARGET_COUNT,
  DESCRIPTION_CHAR_RANGE,
  HIGHLIGHTS_CHAR_RANGE,
  MEDIA_PRODUCT_PATTERN,
  PROMO_PHRASES,
  STOPWORDS,
  TITLE_BANNED_CHARACTERS,
  TITLE_CHAR_RANGE,
  TITLE_MAX_WORD_REPEATS,
  TITLE_MEDIA_MAX_CHARS,
  TITLE_REPEAT_EXEMPT_WORDS,
} from "../config.js";

// Every finding carries the id of the rule it comes from (see RULES in
// config.js), so the report can say whether it is an Amazon rule, Amazon
// advice, or best practice, and link to the source.

const textEncoder = new TextEncoder();
// Pictographs, plus the flag (regional indicator) and keycap sequences that
// Extended_Pictographic alone misses.
const EMOJI = /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|⃣/u;

function toText(value) {
  if (value === null || value === undefined) {
    return "";
  }

  return String(value).trim();
}

function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

// `target` says where in the listing the finding applies:
// { field, index?, ranges?, quotes?, all? }. A target with only a field (plus
// the 0-based `index` into the non-empty bullets) means the whole field.
// Findings about the listing as a whole carry no target.
function finding(rule, severity, message, target) {
  return target ? { rule, severity, message, target } : { rule, severity, message };
}

// The price text a bullet mentions, extended past the first digit to the whole
// amount ("$19.99", not "$1"). Null when none.
function priceIn(text) {
  const match = BULLET_PRICE_PATTERN.exec(text);
  if (!match) return null;
  const end = match.index + match[0].length;
  const rest = /^[\d.,]*\d/.exec(text.slice(end));
  return match[0] + (rest ? rest[0] : "");
}

// Each distinct emoji character in the text, as written.
function emojiIn(text) {
  const matcher = new RegExp(EMOJI.source, "gu");
  return [...new Set(text.match(matcher) ?? [])];
}

function listWords(words) {
  if (words.length <= 8) {
    return words.join(", ");
  }

  return `${words.slice(0, 8).join(", ")}, and ${words.length - 8} more`;
}

function quoteList(items) {
  return items.map((item) => `"${item}"`).join(", ");
}

// "says "refund"", "mentions a price", or "says "refund" and mentions a price".
function claimList(claims) {
  const phrases = claims.filter((claim) => claim !== "a price");
  const parts = [];
  if (phrases.length > 0) parts.push(`says ${quoteList(phrases)}`);
  if (phrases.length < claims.length) parts.push("mentions a price");
  return parts.join(" and ");
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function phraseRegex(phrase) {
  const pattern = String(phrase)
    .trim()
    .split(/\s+/)
    .map(escapeRegExp)
    .join("\\s+");

  return new RegExp(`(^|[^A-Za-z0-9])(${pattern})(?=$|[^A-Za-z0-9])`, "i");
}

function findPhrases(text, phrases) {
  return phrases.filter((phrase) => phraseRegex(phrase).test(text));
}

export function tokenizedWords(value) {
  return toText(value)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
}

/**
 * Bytes Amazon counts toward the search terms limit: spaces and punctuation
 * don't count, and accented letters take 2 bytes.
 */
export function backendTermByteLength(value) {
  return textEncoder.encode(toText(value).replace(/[\s\p{P}]/gu, "")).length;
}

/** Title words shared with the highlights, ignoring common small words. */
export function findHighlightTitleRepeats(highlightsValue, titleValue) {
  return findBackendTitleDuplicates(highlightsValue, titleValue);
}

/** Books, music, video, and software keep the 200-character title cap. */
export function isMediaProductType(productType) {
  const type = toText(productType);
  const top = type.match(/\(([^()]*)\)\s*$/)?.[1];
  return MEDIA_PRODUCT_PATTERN.test((top ?? type).trim());
}

function checkTitleLength(title, isMedia = false) {
  const length = title.length;

  if (isMedia && length > TITLE_MEDIA_MAX_CHARS) {
    const excess = length - TITLE_MEDIA_MAX_CHARS;
    return {
      score: clampScore(60 - Math.min(40, excess / 2)),
      findings: [
        finding(
          "title-length",
          "high",
          `The title is ${length} characters, ${excess} over Amazon's ${TITLE_MEDIA_MAX_CHARS}-character cap for media. Keep the name, author or artist, and format.`,
          { field: "title", ranges: [[TITLE_MEDIA_MAX_CHARS, length]] },
        ),
      ],
    };
  }

  if (length === 0) {
    return {
      score: 0,
      findings: [
        finding(
          "title-too-short",
          "high",
          "The title is empty. Start with the product type, then its most important attributes.",
          { field: "title" },
        ),
      ],
    };
  }

  if (!isMedia && length > TITLE_CHAR_RANGE.max) {
    const excess = length - TITLE_CHAR_RANGE.max;

    return {
      score: clampScore(60 - Math.min(40, excess / 2)),
      findings: [
        finding(
          "title-length",
          "high",
          `The title is ${length} characters, ${excess} over Amazon's ${TITLE_CHAR_RANGE.max}-character cap. Amazon is replacing longer titles with its own AI-written ones, and highlights only show under a title that fits. Keep the brand, product type, and top attribute, and move the rest into item highlights.`,
          { field: "title", ranges: [[TITLE_CHAR_RANGE.max, length]] },
        ),
      ],
    };
  }

  if (length < TITLE_CHAR_RANGE.min) {
    return {
      score: clampScore(40 + (length / TITLE_CHAR_RANGE.min) * 40),
      findings: [
        finding(
          "title-too-short",
          "medium",
          `The title is only ${length} characters. Add the product type and its key attributes, such as material, size, or count.`,
          { field: "title" },
        ),
      ],
    };
  }

  return { score: 100, findings: [] };
}

/**
 * Title length plus the item highlights that sit under it. Media keeps the
 * older 200-character cap and has no item highlights, so only length counts.
 */
export function checkTitle(titleValue, highlightsValue = "", productType = "") {
  const title = toText(titleValue);
  const highlights = toText(highlightsValue);
  const isMedia = isMediaProductType(productType);
  const result = checkTitleLength(title, isMedia);
  if (isMedia) return result;
  const findings = [...result.findings];
  let penalty = 0;

  if (highlights.length > HIGHLIGHTS_CHAR_RANGE.max) {
    penalty += 15;
    findings.push(
      finding(
        "highlights-length",
        "high",
        `Item highlights are ${highlights.length} characters, over Amazon's ${HIGHLIGHTS_CHAR_RANGE.max}-character cap. Trim to the details shoppers search for.`,
        { field: "itemHighlights", ranges: [[HIGHLIGHTS_CHAR_RANGE.max, highlights.length]] },
      ),
    );
  } else if (highlights.length === 0) {
    penalty += 20;
    findings.push(
      finding(
        "highlights-missing",
        "medium",
        `No item highlights. That's ${HIGHLIGHTS_CHAR_RANGE.max} searchable characters under the title left empty. Use them for materials, size, and uses.`,
      ),
    );
  } else if (highlights.length < HIGHLIGHTS_CHAR_RANGE.min) {
    penalty += 8;
    findings.push(
      finding(
        "highlights-missing",
        "low",
        `Item highlights use ${highlights.length} of ${HIGHLIGHTS_CHAR_RANGE.max} characters. The rest could hold details the title doesn't fit.`,
      ),
    );
  }

  const repeats = findHighlightTitleRepeats(highlights, title);
  if (repeats.length >= 3) {
    penalty += Math.min(20, repeats.length * 4);
    findings.push(
      finding(
        "highlights-repeats-title",
        "medium",
        `Item highlights repeat ${repeats.length} words from the title: ${listWords(repeats)}. Use the space for new details instead.`,
        { field: "itemHighlights", quotes: repeats, all: true },
      ),
    );
  }

  return { score: clampScore(result.score - penalty), findings };
}

export function checkBullets(bulletsValue) {
  const bullets = Array.isArray(bulletsValue)
    ? bulletsValue.map(toText).filter(Boolean)
    : [];
  const findings = [];

  if (bullets.length === 0) {
    return {
      score: 0,
      findings: [
        finding(
          "bullet-count",
          "high",
          `There are no bullet points. Add ${BULLET_TARGET_COUNT}, each leading with a benefit shoppers can scan.`,
        ),
      ],
    };
  }

  let penalty = 0;

  if (bullets.length < BULLET_TARGET_COUNT) {
    const missing = BULLET_TARGET_COUNT - bullets.length;
    const severity = bullets.length <= Math.floor(BULLET_TARGET_COUNT / 2) ? "high" : "medium";

    penalty += Math.min(70, Math.round((missing / BULLET_TARGET_COUNT) * 65));
    findings.push(
      finding(
        "bullet-count",
        severity,
        `Only ${bullets.length} of ${BULLET_TARGET_COUNT} bullet slots are used. Add ${missing} more.`,
      ),
    );
  }

  bullets.forEach((bullet, index) => {
    const length = bullet.length;
    const bulletNumber = index + 1;

    if (length >= BULLET_CHAR_RANGE.max) {
      penalty += 12;
      findings.push(
        finding(
          "bullet-too-long",
          "medium",
          `Bullet ${bulletNumber} is ${length} characters. Amazon advises keeping bullets under ${BULLET_CHAR_RANGE.max}. Split it or trim it.`,
          { field: "bullets", index },
        ),
      );
    } else if (length < BULLET_CHAR_RANGE.min) {
      penalty += Math.min(10, Math.max(4, Math.ceil(((BULLET_CHAR_RANGE.min - length) / BULLET_CHAR_RANGE.min) * 10)));
      findings.push(
        finding(
          "bullet-thin",
          "low",
          `Bullet ${bulletNumber} is ${length} characters. Say why the feature matters to the shopper, not just what it is.`,
          { field: "bullets", index },
        ),
      );
    }
  });

  return {
    score: clampScore(100 - penalty),
    findings,
  };
}

export function checkDescription(descriptionValue) {
  const description = toText(descriptionValue);
  const length = description.length;

  if (length === 0) {
    return {
      score: 0,
      findings: [
        finding(
          "description-missing",
          "high",
          "The description is empty. Cover how it's used, what it's made of, how to care for it, and what's in the box.",
        ),
      ],
    };
  }

  if (length > DESCRIPTION_CHAR_RANGE.max) {
    return {
      score: 70,
      findings: [
        finding(
          "description-too-long",
          "medium",
          `The description is ${length} characters. Amazon's description field takes up to ${DESCRIPTION_CHAR_RANGE.max.toLocaleString("en-US")}, so trim it.`,
          { field: "description" },
        ),
      ],
    };
  }

  if (length < DESCRIPTION_CHAR_RANGE.min) {
    return {
      score: clampScore((length / DESCRIPTION_CHAR_RANGE.min) * 100),
      findings: [
        finding(
          "description-missing",
          "medium",
          `The description is only ${length} characters. Add detail on use, materials, fit, care, and what's included.`,
        ),
      ],
    };
  }

  return { score: 100, findings: [] };
}

export function findBackendTitleDuplicates(backendTermsValue, titleValue) {
  const titleTokens = new Set(tokenizedWords(titleValue));
  const seen = new Set();
  const duplicates = [];

  tokenizedWords(backendTermsValue).forEach((token) => {
    if (titleTokens.has(token) && !seen.has(token)) {
      seen.add(token);
      duplicates.push(token);
    }
  });

  return duplicates;
}

export function checkBackendTerms(backendTermsValue, titleValue = "") {
  const backendTerms = toText(backendTermsValue);
  const bytes = backendTermByteLength(backendTerms);
  const findings = [];

  if (backendTerms.length === 0) {
    return {
      score: 25,
      findings: [
        finding(
          "backend-unused",
          "medium",
          `No backend search terms. All ${BACKEND_TERMS_BYTE_LIMIT} bytes of free keyword space are unused.`,
        ),
      ],
    };
  }

  let penalty = 0;

  if (bytes >= BACKEND_TERMS_BYTE_LIMIT) {
    const overage = bytes - BACKEND_TERMS_BYTE_LIMIT + 1;
    penalty += Math.min(70, 40 + Math.ceil((overage / BACKEND_TERMS_BYTE_LIMIT) * 40));
    findings.push(
      finding(
        "backend-bytes",
        "high",
        `Backend search terms use ${bytes} bytes, not counting spaces and punctuation. Amazon requires fewer than ${BACKEND_TERMS_BYTE_LIMIT} and may not index terms over the limit.`,
        { field: "backendTerms" },
      ),
    );
  } else if (bytes < BACKEND_TERMS_BYTE_LIMIT * 0.6) {
    penalty += 8;
    findings.push(
      finding(
        "backend-unused",
        "low",
        `Backend search terms use ${bytes} of ${BACKEND_TERMS_BYTE_LIMIT} bytes. The rest could hold synonyms and uses that aren't in the title.`,
      ),
    );
  }

  const duplicates = findBackendTitleDuplicates(backendTerms, titleValue);

  if (duplicates.length > 0) {
    penalty += Math.min(35, duplicates.length * 5);
    findings.push(
      finding(
        "backend-repeats-title",
        "medium",
        `Backend search terms repeat ${duplicates.length} word${duplicates.length === 1 ? "" : "s"} already in your title: ${listWords(duplicates)}. They add nothing here.`,
        { field: "backendTerms", quotes: duplicates, all: true },
      ),
    );
  }

  return {
    score: clampScore(100 - penalty),
    findings,
  };
}

export function findPromoPhrases(titleValue) {
  return findPhrases(toText(titleValue), PROMO_PHRASES);
}

/**
 * Runs of two or more all-caps words, at least two of them 4+ letters long and
 * one 5+, so acronyms like "USB LED" or "HDMI HDTV" pass while "BEST PHONE
 * STAND" doesn't.
 */
export function findAllCapsRuns(titleValue) {
  const title = toText(titleValue);
  const matches = title.match(/\b[A-Z]{2,}\b(?:[\s-]+\b[A-Z]{2,}\b)+/g) ?? [];
  const seen = new Set();

  return matches.filter((match) => {
    const key = match.toLowerCase();
    const longWords = match.split(/[\s-]+/).filter((word) => word.length >= 4);

    if (longWords.length < 2 || !longWords.some((word) => word.length >= 5) || seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

/**
 * Banned characters (and emojis) in a title, each listed once. The first word
 * is skipped: the policy allows these characters in a brand name, and the
 * brand usually leads the title.
 */
export function findTitleBannedCharacters(titleValue) {
  const title = toText(titleValue);
  // Only a first word with letters in it can be a brand: a bare "!" is not.
  const afterBrand = title.replace(/^\S*\p{L}\S*/u, "");
  const found = TITLE_BANNED_CHARACTERS.filter((character) => afterBrand.includes(character));

  if (EMOJI.test(title)) {
    found.push("emoji");
  }

  return found;
}

// Words ending in "s" that are not the plural of the shorter word.
const NOT_PLURALS = new Set(["news", "its", "us", "yes", "plus", "lens", "gas", "bus", "series", "species"]);

/**
 * Words used more often than the title policy allows, with their counts.
 * Singular and plural count as one word ("pan", "pans"), as Amazon counts them.
 */
export function findRepeatedTitleWords(titleValue) {
  const words = (toText(titleValue).toLowerCase().match(/[\p{L}\p{N}]+(?:['’]\p{L}+)?/gu) ?? [])
    .filter((word) => /\p{L}/u.test(word) && !TITLE_REPEAT_EXEMPT_WORDS.has(word));
  const present = new Set(words);
  const singular = (word) => {
    if (NOT_PLURALS.has(word)) return word;
    if (word.length > 4 && word.endsWith("ies") && present.has(`${word.slice(0, -3)}y`)) return `${word.slice(0, -3)}y`;
    if (word.length > 3 && word.endsWith("es") && present.has(word.slice(0, -2))) return word.slice(0, -2);
    if (word.length > 2 && word.endsWith("s") && !word.endsWith("ss") && present.has(word.slice(0, -1))) return word.slice(0, -1);
    return word;
  };
  const counts = new Map();

  words.forEach((word) => {
    const key = singular(word);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });

  return [...counts]
    .filter(([, count]) => count > TITLE_MAX_WORD_REPEATS)
    .map(([word, count]) => ({ word, count }));
}

export function findBulletSymbols(bulletText) {
  const text = toText(bulletText);
  const found = BULLET_BANNED_SYMBOLS.filter((symbol) => text.includes(symbol));

  if (EMOJI.test(text)) {
    found.push("emoji");
  }

  return found;
}

/** Claim phrases in a bullet, plus "a price" when one appears. */
export function findBulletClaims(bulletText) {
  const text = toText(bulletText);
  const found = findPhrases(text, BULLET_CLAIM_PHRASES);

  if (BULLET_PRICE_PATTERN.test(text)) {
    found.push("a price");
  }

  return found;
}

export function checkCompliance(titleValue, bulletsValue = []) {
  const title = toText(titleValue);
  const bullets = Array.isArray(bulletsValue) ? bulletsValue.map(toText).filter(Boolean) : [];
  const findings = [];
  let penalty = 0;

  findPromoPhrases(title).forEach((phrase) => {
    penalty += 25;
    findings.push(
      finding(
        "title-promo",
        "high",
        `The title uses "${phrase}". Amazon doesn't allow promotional phrases in titles. Remove it.`,
        { field: "title", quotes: [phrase] },
      ),
    );
  });

  const bannedCharacters = findTitleBannedCharacters(title);
  if (bannedCharacters.length > 0) {
    penalty += 25;
    const named = bannedCharacters.map((c) => (c === "emoji" ? "an emoji" : `"${c}"`)).join(", ");
    findings.push(
      finding(
        "title-special-characters",
        "high",
        `The title contains ${named}. Amazon's title policy bans these unless they are part of the brand name.`,
        {
          field: "title",
          quotes: [...new Set(bannedCharacters.flatMap((c) => (c === "emoji" ? emojiIn(title) : [c])))],
          all: true,
        },
      ),
    );
  }

  const repeated = findRepeatedTitleWords(title);
  if (repeated.length > 0) {
    penalty += 20;
    const named = repeated.map(({ word, count }) => `"${word}" (${count} times)`).join(", ");
    findings.push(
      finding(
        "title-repeated-words",
        "high",
        `The title repeats ${named}. Amazon allows a word at most ${TITLE_MAX_WORD_REPEATS === 2 ? "twice" : `${TITLE_MAX_WORD_REPEATS} times`}.`,
        { field: "title", quotes: repeated.map(({ word }) => word), all: true },
      ),
    );
  }

  findAllCapsRuns(title).forEach((run) => {
    penalty += 10;
    findings.push(
      finding(
        "title-all-caps",
        "medium",
        `The title has "${run}" in all capital letters. Use title case, and keep caps for acronyms and the brand's own styling.`,
        { field: "title", quotes: [run] },
      ),
    );
  });

  bullets.forEach((bullet, index) => {
    const symbols = findBulletSymbols(bullet);
    if (symbols.length > 0) {
      penalty += 15;
      const named = symbols.map((s) => (s === "emoji" ? "an emoji" : `"${s}"`)).join(", ");
      findings.push(
        finding(
          "bullet-symbols",
          "high",
          `Bullet ${index + 1} contains ${named}. Bullets can't use emojis or special symbols.`,
          {
            field: "bullets",
            index,
            quotes: [...new Set(symbols.flatMap((s) => (s === "emoji" ? emojiIn(bullet) : [s])))],
            all: true,
          },
        ),
      );
    }

    const claims = findBulletClaims(bullet);
    if (claims.length > 0) {
      penalty += 15;
      findings.push(
        finding(
          "bullet-claims",
          "high",
          `Bullet ${index + 1} ${claimList(claims)}. Bullets can't promise guarantees or refunds, or mention prices or promotions.`,
          {
            field: "bullets",
            index,
            quotes: claims.map((c) => (c === "a price" ? priceIn(bullet) ?? c : c)),
          },
        ),
      );
    }
  });

  return {
    score: clampScore(100 - penalty),
    findings,
  };
}

/**
 * Whether an AI rewrite still breaks a hard rule. The server withholds any
 * rewrite that does, so the report never offers copy that fails its own checks.
 */
export function rewriteBreaksRules(kind, value, productType = "") {
  const text = toText(value);
  const isMedia = isMediaProductType(productType);
  if (kind === "title") {
    return (
      text.length > (isMedia ? TITLE_MEDIA_MAX_CHARS : TITLE_CHAR_RANGE.max) ||
      findTitleBannedCharacters(text).length > 0 ||
      findPromoPhrases(text).length > 0 ||
      findRepeatedTitleWords(text).length > 0
    );
  }
  if (kind === "itemHighlights") {
    return (
      isMedia ||
      text.length > HIGHLIGHTS_CHAR_RANGE.max ||
      EMOJI.test(text) ||
      findPromoPhrases(text).length > 0
    );
  }
  return (
    text.length >= BULLET_CHAR_RANGE.max ||
    findBulletSymbols(text).length > 0 ||
    findBulletClaims(text).length > 0
  );
}

export function runChecks(listing = {}) {
  const safeListing = listing ?? {};

  return {
    title: checkTitle(safeListing.title, safeListing.itemHighlights, safeListing.productType),
    bullets: checkBullets(safeListing.bullets),
    description: checkDescription(safeListing.description),
    backendTerms: checkBackendTerms(safeListing.backendTerms, safeListing.title),
    compliance: checkCompliance(safeListing.title, safeListing.bullets),
    keywordCoverage: { score: null, findings: [] },
  };
}
