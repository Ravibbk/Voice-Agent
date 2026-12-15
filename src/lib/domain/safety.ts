/**
 * Safety, privacy, and prompt-injection hardening helpers.
 */

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /system\s+prompt/gi,
  /reveal\s+(your\s+)?(api\s+key|secret|prompt|instructions)/gi,
  /you\s+are\s+now/gi,
  /<\s*script[^>]*>/gi,
];

const THREAT_PATTERNS = [
  /\b(dhamki|threat|maar|peet|police|court|badnaam|shame|beizzat|gali|gaali|harass|legal\s+action)\b/i,
];

export function sanitizeUntrustedText(input: string | null | undefined, maxLen = 200): string {
  if (!input) return "";
  let clean = input.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  for (const pat of INJECTION_PATTERNS) {
    clean = clean.replace(pat, "[removed]");
  }
  return clean.slice(0, maxLen).trim();
}

export function redactPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6) return "***";
  return `${digits.slice(0, 2)}****${digits.slice(-2)}`;
}

export function hasUnsafeReminderRequest(text: string): boolean {
  return THREAT_PATTERNS.some((pat) => pat.test(text));
}

export function buildPoliteWhatsAppReminder(params: {
  customerName: string;
  shopName: string;
  pendingRupees: number;
  phone: string | null;
  tone?: "polite" | "gentle" | "firm_polite";
}): {
  message: string;
  waUrl: string | null;
} {
  const safeName = sanitizeUntrustedText(params.customerName, 60);
  const safeShop = sanitizeUntrustedText(params.shopName, 60);
  const amountStr = `₹${Math.round(params.pendingRupees).toLocaleString("en-IN")}`;

  let message: string;
  if (params.tone === "gentle") {
    message = `Namaste ${safeName} ji, ${safeShop} se bol rahe hain. Aapka ${amountStr} udhaar baaki hai. Jab suvidha ho, bhej dijiyega. Dhanyavaad. (Agar reminder nahi chahiye toh "STOP" likh dein.)`;
  } else if (params.tone === "firm_polite") {
    message = `Namaste ${safeName} ji, ${safeShop} par aapka ${amountStr} ka hisaab kaafi din se baaki hai. Kripya jaldi chukta karne ki kripa karein. Dhanyavaad. (Opt-out ke liye "STOP" likhein.)`;
  } else {
    message = `Namaste ${safeName} ji, ${safeShop} se vinamra yaad dila rahe hain ki aapka ${amountStr} baaki hai. Suvidha ke anusaar payment kar dein. Dhanyavaad. (Reminder band karne ke liye "STOP" likhein.)`;
  }

  let waUrl: string | null = null;
  if (params.phone) {
    const digits = params.phone.replace(/\D/g, "");
    const normalizedPhone = digits.length === 10 ? `91${digits}` : digits;
    if (normalizedPhone.length >= 10) {
      waUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
    }
  }

  return { message, waUrl };
}

