/**
 * Deterministic Hindi/Hinglish number parser.
 * Converts spoken Romanized Hindi, Devanagari digits/words, Arabic numerals,
 * and Indian fractional idioms (dedh, dhai, sawa, saadhe, paune) into integer rupees & paise.
 *
 * The LLM proposes; this parser + validator decides.
 */

export interface ParsedAmountResult {
  ok: true;
  rupees: number;
  paise: number;
  matchedText: string;
}

export interface ParsedAmountError {
  ok: false;
  reason: "empty" | "not_found" | "non_positive" | "exceeds_limit" | "invalid";
  message: string;
}

export type ParseAmountOutput = ParsedAmountResult | ParsedAmountError;

const DEVANAGARI_DIGITS: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

const DEVANAGARI_WORDS: Array<[RegExp, string]> = [
  [/डेढ़|डेढ/g, "dedh"],
  [/ढाई/g, "dhai"],
  [/सवा/g, "sawa"],
  [/साढ़े|साढे/g, "saadhe"],
  [/पौने|पौना/g, "paune"],
  [/सौ/g, "sau"],
  [/हज़ार|हजार/g, "hazaar"],
  [/लाख/g, "lakh"],
  [/रुपये|रुपए|रुपया/g, "rupaye"],
  [/एक/g, "ek"],
  [/दो/g, "do"],
  [/तीन/g, "teen"],
  [/चार/g, "chaar"],
  [/पाँच|पांच/g, "paanch"],
  [/छह|छे/g, "chhe"],
  [/सात/g, "saat"],
  [/आठ/g, "aath"],
  [/नौ/g, "nau"],
  [/दस/g, "das"],
  [/ग्यारह/g, "gyarah"],
  [/बारह/g, "barah"],
  [/तेरह/g, "terah"],
  [/चौदह/g, "chaudah"],
  [/पंद्रह|पन्द्रह/g, "pandrah"],
  [/बीस/g, "bees"],
  [/पच्चीस/g, "pachchees"],
  [/तीस/g, "tees"],
  [/चालीस/g, "chaalees"],
  [/पचास/g, "pachaas"],
  [/साठ/g, "saath"],
  [/सत्तर/g, "sattar"],
  [/अस्सी/g, "assi"],
  [/नब्बे/g, "nabbe"],
];

const SMALL_NUMBERS: Record<string, number> = {
  shunya: 0,
  zero: 0,
  ek: 1,
  one: 1,
  do: 2,
  two: 2,
  teen: 3,
  tin: 3,
  three: 3,
  chaar: 4,
  char: 4,
  four: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  chhe: 6,
  che: 6,
  chhah: 6,
  six: 6,
  saat: 7,
  sat: 7,
  seven: 7,
  aath: 8,
  ath: 8,
  eight: 8,
  nau: 9,
  no: 9, // note: handled carefully only inside number phrases
  nine: 9,
  das: 10,
  ten: 10,
  gyarah: 11,
  gyara: 11,
  eleven: 11,
  barah: 12,
  bara: 12,
  twelve: 12,
  terah: 13,
  tera: 13,
  thirteen: 13,
  chaudah: 14,
  chauda: 14,
  fourteen: 14,
  pandrah: 15,
  pandra: 15,
  fifteen: 15,
  solah: 16,
  sola: 16,
  sixteen: 16,
  satrah: 17,
  satra: 17,
  seventeen: 17,
  atharah: 18,
  athara: 18,
  eighteen: 18,
  unnis: 19,
  unees: 19,
  nineteen: 19,
  bees: 20,
  bis: 20,
  twenty: 20,
  ikkees: 21,
  ikkis: 21,
  baees: 22,
  bais: 22,
  teees: 23,
  teis: 23,
  chaubees: 24,
  chaubis: 24,
  pachchees: 25,
  pachees: 25,
  pachis: 25,
  chhabbees: 26,
  chhabis: 26,
  sattaees: 27,
  sattais: 27,
  atthaees: 28,
  atthais: 28,
  untees: 29,
  untis: 29,
  tees: 30,
  tis: 30,
  thirty: 30,
  ikattees: 31,
  ikattis: 31,
  battees: 32,
  battis: 32,
  taintees: 33,
  taintis: 33,
  chauntees: 34,
  chautis: 34,
  paintees: 35,
  paintis: 35,
  chhattees: 36,
  chhattis: 36,
  saintees: 37,
  saintis: 37,
  adtees: 38,
  adtis: 38,
  untaalees: 39,
  untalis: 39,
  chaalees: 40,
  chalis: 40,
  forty: 40,
  iktaalees: 41,
  iktalis: 41,
  bayaalees: 42,
  bayalis: 42,
  taintaalees: 43,
  taintalis: 43,
  chauwaalees: 44,
  chawalis: 44,
  paintaalees: 45,
  paitalis: 45,
  paintalis: 45,
  chhiyaalees: 46,
  chhiyalis: 46,
  saintaalees: 47,
  saintalis: 47,
  adtaalees: 48,
  adtalis: 48,
  unchaas: 49,
  unchas: 49,
  pachaas: 50,
  pachas: 50,
  fifty: 50,
  ikyawan: 51,
  ikawan: 51,
  bawan: 52,
  tirpan: 53,
  chauwan: 54,
  pachpan: 55,
  chhappan: 56,
  sattawan: 57,
  atthawan: 58,
  unsath: 59,
  saath: 60,
  sath: 60,
  sixty: 60,
  iksath: 61,
  basath: 62,
  tirsath: 63,
  chausath: 64,
  painsath: 65,
  chhiyasath: 66,
  sadsath: 67,
  adsath: 68,
  unhattar: 69,
  sattar: 70,
  seventy: 70,
  ikhattar: 71,
  bahattar: 72,
  tihattar: 73,
  chauhattar: 74,
  pachhattar: 75,
  pichhattar: 75,
  chhihattar: 76,
  sathattar: 77,
  athhattar: 78,
  unyasi: 79,
  assi: 80,
  eighty: 80,
  ikyasi: 81,
  bayasi: 82,
  tirasi: 83,
  chaurasi: 84,
  pachasi: 85,
  pichasi: 85,
  chhiyasi: 86,
  satasi: 87,
  athasi: 88,
  nawasi: 89,
  nabbe: 90,
  ninety: 90,
  ikyanbe: 91,
  bayanbe: 92,
  tiranbe: 93,
  chauranbe: 94,
  pachanbe: 95,
  pichanbe: 95,
  chhiyanbe: 96,
  satanbe: 97,
  athanbe: 98,
  ninyanbe: 99,
  ninanbe: 99,
};

const SCALE_WORDS: Record<string, number> = {
  sau: 100,
  so: 100,
  hundred: 100,
  hazaar: 1000,
  hajar: 1000,
  hazar: 1000,
  thousand: 1000,
  lakh: 100000,
  lac: 100000,
  lakhs: 100000,
};

const FRACTION_PREFIXES = new Set([
  "dedh",
  "derh",
  "dhai",
  "dhaai",
  "sawa",
  "sava",
  "saadhe",
  "sadhe",
  "saade",
  "paune",
  "pauna",
]);

const CORRECTION_MARKERS =
  /\b(nahi|nahin|sorry|matlab|galat|actually|ruko|wait|nai|correction|badlo|instead)\b/i;

export function normalizeHinglishText(input: string): string {
  let text = input.trim();
  // Convert Devanagari digits to ASCII digits
  text = text.replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);
  // Convert Devanagari number words to Romanized tokens
  for (const [pattern, replacement] of DEVANAGARI_WORDS) {
    text = text.replace(pattern, ` ${replacement} `);
  }
  return text
    .toLowerCase()
    .replace(/₹|rs\.?|inr/gi, " ")
    .replace(/(\d),(?=\d)/g, "$1") // remove thousands commas inside numbers
    .replace(/\s+/g, " ")
    .trim();
}

function isNumberToken(token: string, prevToken?: string, nextToken?: string): boolean {
  if (/^\d+(?:\.\d+)?k?$/.test(token)) return true;
  if (FRACTION_PREFIXES.has(token)) return true;
  if (token in SCALE_WORDS) return true;
  if (token === "no") {
    // Only treat "no" as Hindi 9 when adjacent to scale words like "no sau" / "no hazaar"
    return Boolean((nextToken && nextToken in SCALE_WORDS) || (prevToken && prevToken in SCALE_WORDS));
  }
  return token in SMALL_NUMBERS;
}

function parseTokenNumericValue(token: string): number | null {
  if (/^\d+(?:\.\d+)?k$/.test(token)) {
    const base = Number.parseFloat(token.slice(0, -1));
    return Number.isFinite(base) ? base * 1000 : null;
  }
  if (/^\d+(?:\.\d+)?$/.test(token)) {
    const val = Number.parseFloat(token);
    return Number.isFinite(val) ? val : null;
  }
  if (token in SMALL_NUMBERS) {
    return SMALL_NUMBERS[token];
  }
  return null;
}

/**
 * Evaluates a sequence of number-only tokens (e.g. ["sawa", "do", "sau"], ["do", "hazaar", "paanch", "sau"]).
 */
function evaluateNumberTokens(tokens: string[]): number | null {
  if (tokens.length === 0) return null;

  let total = 0;
  let i = 0;

  while (i < tokens.length) {
    const tok = tokens[i];

    // Case 1: dedh / dhai + optional scale (defaults to 100 if standalone? No, "dedh sau" = 150, "dedh hazaar" = 1500, standalone "dedh" = 1.5)
    if (tok === "dedh" || tok === "derh" || tok === "dhai" || tok === "dhaai") {
      const base = tok === "dedh" || tok === "derh" ? 1.5 : 2.5;
      const next = tokens[i + 1];
      if (next && next in SCALE_WORDS) {
        total += base * SCALE_WORDS[next];
        i += 2;
      } else {
        total += base;
        i += 1;
      }
      continue;
    }

    // Case 2: sawa (N + 0.25), saadhe (N + 0.5), paune (N - 0.25)
    if (
      tok === "sawa" ||
      tok === "sava" ||
      tok === "saadhe" ||
      tok === "sadhe" ||
      tok === "saade" ||
      tok === "paune" ||
      tok === "pauna"
    ) {
      const delta =
        tok === "sawa" || tok === "sava"
          ? 0.25
          : tok === "saadhe" || tok === "sadhe" || tok === "saade"
            ? 0.5
            : -0.25;

      const next = tokens[i + 1];
      if (!next) return null;

      // e.g. "sawa sau" -> (1 + 0.25) * 100 = 125; "paune sau" -> (1 - 0.25) * 100 = 75
      if (next in SCALE_WORDS) {
        total += (1 + delta) * SCALE_WORDS[next];
        i += 2;
        continue;
      }

      const unitVal = parseTokenNumericValue(next);
      if (unitVal === null) return null;
      const scaleTok = tokens[i + 2];
      if (scaleTok && scaleTok in SCALE_WORDS) {
        total += (unitVal + delta) * SCALE_WORDS[scaleTok];
        i += 3;
      } else {
        total += unitVal + delta;
        i += 2;
      }
      continue;
    }

    // Case 3: direct number or scale
    if (tok in SCALE_WORDS) {
      const scale = SCALE_WORDS[tok];
      // e.g., standalone "sau" or "hazaar" -> 100 or 1000
      total += scale;
      i += 1;
      continue;
    }

    const numVal = parseTokenNumericValue(tok);
    if (numVal === null) return null;

    const next = tokens[i + 1];
    if (next && next in SCALE_WORDS) {
      total += numVal * SCALE_WORDS[next];
      i += 2;
    } else {
      total += numVal;
      i += 1;
    }
  }

  return Number.isFinite(total) ? total : null;
}

/**
 * Extracts all numeric spans from an utterance and handles mid-sentence self-corrections.
 */
export function parseHinglishAmount(
  rawInput: string,
  options: { maxRupees?: number } = {}
): ParseAmountOutput {
  const maxRupees = options.maxRupees ?? 500000;
  if (!rawInput || !rawInput.trim()) {
    return { ok: false, reason: "empty", message: "Amount batayein." };
  }

  const normalized = normalizeHinglishText(rawInput);

  // Check for explicit negative numbers like -150 or "minus 150"
  const negativeMatch = normalized.match(/(?:^|\s)(-|minus\s+)(\d+(?:\.\d+)?)/);
  if (negativeMatch) {
    return {
      ok: false,
      reason: "non_positive",
      message: "Amount zero se zyada hona chahiye.",
    };
  }

  // Split by correction markers if present; evaluate segments from right to left so last correction wins
  const segments = normalized.split(CORRECTION_MARKERS).filter((s) => s && !CORRECTION_MARKERS.test(s));
  const candidatesToTry = segments.length > 1 ? [...segments].reverse() : [normalized];

  for (const segment of candidatesToTry) {
    const rawTokens = segment
      .replace(/[,;!?()]/g, " ")
      .split(/\s+/)
      .map((t) => t.replace(/^\.+|\.+$/g, ""))
      .filter(Boolean);

    const spans: { tokens: string[]; value: number }[] = [];
    let currentSpan: string[] = [];

    for (let idx = 0; idx < rawTokens.length; idx++) {
      const tok = rawTokens[idx];
      const prev = rawTokens[idx - 1];
      const next = rawTokens[idx + 1];

      if (isNumberToken(tok, prev, next)) {
        currentSpan.push(tok);
      } else if (currentSpan.length > 0) {
        const val = evaluateNumberTokens(currentSpan);
        if (val !== null) {
          spans.push({ tokens: currentSpan, value: val });
        }
        currentSpan = [];
      }
    }
    if (currentSpan.length > 0) {
      const val = evaluateNumberTokens(currentSpan);
      if (val !== null) {
        spans.push({ tokens: currentSpan, value: val });
      }
    }

    if (spans.length > 0) {
      // Take the last numeric span in this segment (handles "150, 200" mid-sentence correction)
      const chosen = spans[spans.length - 1];
      const paise = Math.round(chosen.value * 100);
      if (paise <= 0) {
        return {
          ok: false,
          reason: "non_positive",
          message: "Amount zero se zyada hona chahiye.",
        };
      }
      if (chosen.value > maxRupees) {
        return {
          ok: false,
          reason: "exceeds_limit",
          message: `₹${chosen.value} limit (₹${maxRupees.toLocaleString("en-IN")}) se zyada hai.`,
        };
      }
      return {
        ok: true,
        rupees: Math.round(chosen.value * 100) / 100,
        paise,
        matchedText: chosen.tokens.join(" "),
      };
    }
  }

  return {
    ok: false,
    reason: "not_found",
    message: "Amount samajh nahi aaya. Kitne rupaye likhne hain?",
  };
}

export function formatRupeesFromPaise(paise: number): string {
  const rupees = paise / 100;
  if (Number.isInteger(rupees)) {
    return `₹${rupees.toLocaleString("en-IN")}`;
  }
  return `₹${rupees.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

