/**
 * Fuzzy + Phonetic customer resolver across Romanized Hindi/English and Devanagari.
 */

export interface CustomerMatchCandidate {
  id: string;
  name: string;
  aliases: string[];
  phone: string | null;
  note: string | null;
}

export type CustomerMatchResult<T extends CustomerMatchCandidate = CustomerMatchCandidate> =
  | { status: "matched"; customer: T; score: number }
  | { status: "ambiguous"; candidates: T[]; prompt: string }
  | { status: "not_found"; query: string; prompt: string };

const DEVANAGARI_CHAR_MAP: Record<string, string> = {
  अ: "a", आ: "a", इ: "i", ई: "i", उ: "u", ऊ: "u", ऋ: "ri",
  ए: "e", ऐ: "ai", ओ: "o", औ: "au",
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n",
  च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "f", ब: "b", भ: "bh", म: "m",
  य: "y", र: "r", ल: "l", व: "v",
  श: "sh", ष: "sh", स: "s", ह: "h",
  "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u",
  "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
  "ं": "n", "ँ": "n", "ः": "h", "्": "",
  "़": "",
};

const HONORIFIC_STOPWORDS = new Set([
  "ji",
  "bhai",
  "bhaiya",
  "didi",
  "behen",
  "uncle",
  "aunty",
  "sir",
  "madam",
  "sahab",
  "saheb",
  "wala",
  "wali",
  "wale",
]);

export function transliterateDevanagari(input: string): string {
  let out = "";
  const chars = Array.from(input);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch in DEVANAGARI_CHAR_MAP) {
      out += DEVANAGARI_CHAR_MAP[ch];
      // Add inherent 'a' after consonant if next char is a consonant (simplified schwa)
      const code = ch.charCodeAt(0);
      const isConsonant = code >= 0x0915 && code <= 0x0939;
      const next = chars[i + 1];
      const nextCode = next ? next.charCodeAt(0) : 0;
      const nextIsConsonant = nextCode >= 0x0915 && nextCode <= 0x0939;
      if (isConsonant && nextIsConsonant) {
        out += "a";
      }
    } else {
      out += ch;
    }
  }
  return out;
}

export function phoneticNormalize(input: string): string {
  const roman = transliterateDevanagari(input).toLowerCase();
  const tokens = roman
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !HONORIFIC_STOPWORDS.has(t));

  return tokens
    .join(" ")
    .replace(/ph/g, "f")
    .replace(/sh/g, "s")
    .replace(/aa+/g, "a")
    .replace(/ee+/g, "i")
    .replace(/oo+/g, "u")
    .replace(/w/g, "v")
    .replace(/z/g, "j")
    .replace(/q/g, "k")
    .replace(/([a-z])\1+/g, "$1") // collapse double letters e.g. rameshh -> ramesh
    .trim();
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

function scoreCandidate(queryRaw: string, customer: CustomerMatchCandidate): number {
  const qNorm = phoneticNormalize(queryRaw);
  const qTokens = qNorm.split(/\s+/).filter(Boolean);
  if (!qNorm) return 0;

  const searchStrings = [customer.name, ...(customer.aliases ?? [])];
  const noteNorm = customer.note ? phoneticNormalize(customer.note) : "";
  const fullTokens = new Set(
    `${phoneticNormalize(customer.name)} ${noteNorm}`.split(/\s+/).filter(Boolean)
  );

  let bestScore = 0;

  for (const candidate of searchStrings) {
    const cNorm = phoneticNormalize(candidate);
    if (!cNorm) continue;

    if (cNorm === qNorm) {
      bestScore = Math.max(bestScore, 1.0);
      continue;
    }

    const cTokens = cNorm.split(/\s+/).filter(Boolean);
    // Exact first-name or token match
    if (qTokens.length === 1 && cTokens[0] === qTokens[0]) {
      bestScore = Math.max(bestScore, 0.99);
    }
    // Query includes both name and note/disambiguator tokens (e.g. "Ramesh Gali wala")
    if (qTokens.length >= 2 && qTokens.every((t) => fullTokens.has(t))) {
      bestScore = Math.max(bestScore, 0.97);
    }
    // Prefix match
    if (cNorm.startsWith(qNorm) || qNorm.startsWith(cNorm)) {
      bestScore = Math.max(bestScore, 0.84);
    }

    // Fuzzy token similarity
    const maxLen = Math.max(cNorm.length, qNorm.length);
    const dist = levenshtein(cNorm, qNorm);
    const sim = 1 - dist / maxLen;
    if (sim >= 0.72) {
      bestScore = Math.max(bestScore, sim * 0.85);
    }

    // Single-token fuzzy match against customer's first token
    if (qTokens.length === 1 && cTokens[0]) {
      const firstDist = levenshtein(cTokens[0], qTokens[0]);
      const firstSim = 1 - firstDist / Math.max(cTokens[0].length, qTokens[0].length);
      if (firstSim >= 0.75) {
        bestScore = Math.max(bestScore, firstSim * 0.86);
      }
    }
  }

  return bestScore;
}

export function resolveCustomer<T extends CustomerMatchCandidate>(
  query: string,
  customers: T[]
): CustomerMatchResult<T> {
  const cleaned = query.trim();
  if (!cleaned) {
    return {
      status: "not_found",
      query: cleaned,
      prompt: "Customer ka naam batayein.",
    };
  }

  const scored = customers
    .map((c) => ({ customer: c, score: scoreCandidate(cleaned, c) }))
    .filter((item) => item.score >= 0.65)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      status: "not_found",
      query: cleaned,
      prompt: `"${cleaned}" naya customer hai? Jod doon?`,
    };
  }

  const top = scored[0];
  // Check if there are multiple close candidates (e.g., two customers named Ramesh)
  const closeCompetitors = scored.filter(
    (item) => top.score - item.score <= 0.08 && item.score >= 0.75
  );

  if (closeCompetitors.length >= 2) {
    const candidates = closeCompetitors.slice(0, 3).map((c) => c.customer);
    const labels = candidates
      .map((c) => (c.note ? `${c.name} (${c.note})` : c.name))
      .join(" ya ");
    return {
      status: "ambiguous",
      candidates,
      prompt: `Kaun se ${cleaned} — ${labels}?`,
    };
  }

  return {
    status: "matched",
    customer: top.customer,
    score: top.score,
  };
}
