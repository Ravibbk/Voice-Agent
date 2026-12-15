/**
 * Fake-confirmation guard.
 *
 * The model MUST NEVER be able to confirm a money mutation on its own.
 * The server only confirms a pending proposal when:
 *   (a) The user explicitly taps the "Haan" button (action: "tap"), OR
 *   (b) A server-received user transcript turn AFTER the proposal was created
 *       contains an affirmative from the tested Hindi/English list, contains ZERO
 *       negation words, and the proposal does not require a tap (high-value threshold).
 */

export const AFFIRMATIVE_PHRASES = [
  "haan",
  "han",
  "ha",
  "haanji",
  "haan ji",
  "hanji",
  "ji haan",
  "ji",
  "theek hai",
  "thik hai",
  "theek",
  "thik",
  "ok",
  "okay",
  "yes",
  "yep",
  "yeah",
  "sahi hai",
  "sahi",
  "likh do",
  "likh lo",
  "likho",
  "kar do",
  "jod do",
  "confirm",
  "bilkul",
  "chalega",
  "done",
  "हाँ",
  "हां",
  "हां जी",
  "ठीक है",
  "सही है",
  "लिख दो",
  "कर दो",
];

export const NEGATION_WORDS = [
  "nahi",
  "nahin",
  "nai",
  "na",
  "mat",
  "no",
  "nope",
  "cancel",
  "ruko",
  "wait",
  "galat",
  "badlo",
  "change",
  "hatao",
  "mat likho",
  "don't",
  "dont",
  "नहीं",
  "ना",
  "मत",
  "रुको",
  "गलत",
  "हटाओ",
];

const ENTRY_INTENT_TOKENS = [
  "udhaar",
  "udhar",
  "baaki",
  "baki",
  "diye",
  "diya",
  "liya",
  "liye",
  "rupaye",
  "rupee",
  "rs",
  "credit",
  "payment",
  "jama",
];

export interface ConfirmationEvalResult {
  allowed: boolean;
  reason:
    | "tap_confirmed"
    | "voice_confirmed"
    | "requires_tap"
    | "negated"
    | "no_affirmative"
    | "ambiguous_customer_command"
    | "expired";
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?।]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsWholePhrase(normalizedText: string, phrase: string): boolean {
  const normPhrase = normalizeForMatch(phrase);
  if (!normPhrase) return false;
  const escaped = normPhrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, "i");
  return re.test(normalizedText);
}

export function evaluateConfirmation(params: {
  source: "tap" | "voice_transcript";
  userTranscript?: string;
  requiresTap: boolean;
  expiresAtIso: string;
  now?: Date;
}): ConfirmationEvalResult {
  const now = params.now ?? new Date();
  if (now.getTime() > new Date(params.expiresAtIso).getTime()) {
    return { allowed: false, reason: "expired" };
  }

  if (params.source === "tap") {
    return { allowed: true, reason: "tap_confirmed" };
  }

  if (params.requiresTap) {
    return { allowed: false, reason: "requires_tap" };
  }

  const normalized = normalizeForMatch(params.userTranscript ?? "");
  if (!normalized) {
    return { allowed: false, reason: "no_affirmative" };
  }

  // Reject immediately if any negation/correction token is present
  for (const neg of NEGATION_WORDS) {
    if (containsWholePhrase(normalized, neg)) {
      return { allowed: false, reason: "negated" };
    }
  }

  // Guard against a customer whose name sounds like an affirmative (e.g. "Haan ko 200 udhaar")
  const hasEntryIntent =
    /\d/.test(normalized) ||
    ENTRY_INTENT_TOKENS.some((tok) => containsWholePhrase(normalized, tok));
  if (hasEntryIntent && normalized.split(" ").length > 3) {
    return { allowed: false, reason: "ambiguous_customer_command" };
  }

  const hasAffirmative = AFFIRMATIVE_PHRASES.some((phrase) =>
    containsWholePhrase(normalized, phrase)
  );

  if (!hasAffirmative) {
    return { allowed: false, reason: "no_affirmative" };
  }

  return { allowed: true, reason: "voice_confirmed" };
}

