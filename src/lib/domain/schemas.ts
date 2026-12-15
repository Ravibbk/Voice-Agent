import { z } from "zod";

export const EntryTypeSchema = z.enum(["credit", "payment"]);
export type EntryType = z.infer<typeof EntryTypeSchema>;

export const EntrySourceSchema = z.enum(["voice", "manual"]);
export type EntrySource = z.infer<typeof EntrySourceSchema>;

export const ProposeEntryArgsSchema = z.object({
  customer_ref: z.string().trim().min(1).max(100),
  type: EntryTypeSchema,
  amount: z.union([z.number().positive(), z.string().trim().min(1).max(80)]),
  note: z.string().trim().max(240).optional().nullable(),
  create_if_missing: z.boolean().optional().default(false),
  idempotency_key: z.string().trim().min(8).max(128).optional(),
});

export const ConfirmEntryArgsSchema = z.object({
  proposal_id: z.string().uuid(),
  source: z.enum(["tap", "voice_transcript"]).default("voice_transcript"),
  user_transcript: z.string().trim().max(500).optional(),
});

export const CancelEntryArgsSchema = z.object({
  proposal_id: z.string().uuid(),
});

export const UndoLastEntryArgsSchema = z.object({
  idempotency_key: z.string().trim().min(8).max(128).optional(),
});

export const GetBalanceArgsSchema = z.object({
  customer_ref: z.string().trim().min(1).max(100),
});

export const ListPendingArgsSchema = z.object({
  limit: z.number().int().min(1).max(50).optional().default(10),
});

export const DailySummaryArgsSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
    .optional(),
});

export const DraftReminderArgsSchema = z.object({
  customer_ref: z.string().trim().min(1).max(100),
  tone: z.enum(["polite", "gentle", "firm_polite"]).optional().default("polite"),
});

export const ManualEntryRequestSchema = z.object({
  customer_id: z.string().uuid().optional(),
  customer_name: z.string().trim().min(1).max(100).optional(),
  customer_note: z.string().trim().max(240).optional().nullable(),
  customer_phone: z.string().trim().min(7).max(20).optional().nullable(),
  type: EntryTypeSchema,
  amount_rupees: z.number().positive().max(500000),
  note: z.string().trim().max(240).optional().nullable(),
  idempotency_key: z.string().trim().min(8).max(128),
});

export const UpdateCustomerSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().min(7).max(20).optional().nullable(),
  note: z.string().trim().max(240).optional().nullable(),
  aliases: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
});

/**
 * Returns YYYY-MM-DD in Asia/Kolkata (IST, UTC+5:30).
 */
export function getISTDateString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

/**
 * Computes UTC start/end ISO strings for a given IST calendar date (YYYY-MM-DD).
 * IST is fixed UTC+05:30 (no DST).
 */
export function getISTDayBoundsUTC(istDateStr?: string): {
  istDate: string;
  startUtcIso: string;
  endUtcIso: string;
} {
  const istDate = istDateStr ?? getISTDateString();
  const [y, m, d] = istDate.split("-").map(Number);
  // 00:00:00 IST = 18:30:00 UTC of previous day
  const startMs = Date.UTC(y, m - 1, d, 0, 0, 0) - 330 * 60 * 1000;
  const endMs = startMs + 24 * 60 * 60 * 1000 - 1;
  return {
    istDate,
    startUtcIso: new Date(startMs).toISOString(),
    endUtcIso: new Date(endMs).toISOString(),
  };
}

export function formatISTDateTime(utcIso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(utcIso));
}

