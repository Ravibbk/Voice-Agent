import { describe, expect, it } from "vitest";
import { evaluateConfirmation } from "@/lib/domain/confirmation-guard";
import { ConfirmEntryArgsSchema } from "@/lib/domain/schemas";

describe("evaluateConfirmation (fake-confirmation guard)", () => {
  const future = new Date(Date.now() + 60_000).toISOString();
  const past = new Date(Date.now() - 5_000).toISOString();

  it("allows valid Hindi/English voice affirmatives", () => {
    expect(
      evaluateConfirmation({
        source: "voice_transcript",
        userTranscript: "Haan theek hai likh do",
        requiresTap: false,
        expiresAtIso: future,
      })
    ).toMatchObject({ allowed: true, reason: "voice_confirmed" });

    expect(
      evaluateConfirmation({
        source: "voice_transcript",
        userTranscript: "हाँ",
        requiresTap: false,
        expiresAtIso: future,
      })
    ).toMatchObject({ allowed: true });
  });

  it("rejects empty transcript (prevents model self-confirming)", () => {
    expect(
      evaluateConfirmation({
        source: "voice_transcript",
        userTranscript: "",
        requiresTap: false,
        expiresAtIso: future,
      })
    ).toMatchObject({ allowed: false, reason: "no_affirmative" });
  });

  it("rejects mixed affirmative + negation ('haan nahi 300 tha')", () => {
    expect(
      evaluateConfirmation({
        source: "voice_transcript",
        userTranscript: "haan nahi 300 tha",
        requiresTap: false,
        expiresAtIso: future,
      })
    ).toMatchObject({ allowed: false, reason: "negated" });
  });

  it("requires tap for high-value amounts", () => {
    expect(
      evaluateConfirmation({
        source: "voice_transcript",
        userTranscript: "Haan likh do",
        requiresTap: true,
        expiresAtIso: future,
      })
    ).toMatchObject({ allowed: false, reason: "requires_tap" });

    expect(
      evaluateConfirmation({
        source: "tap",
        requiresTap: true,
        expiresAtIso: future,
      })
    ).toMatchObject({ allowed: true, reason: "tap_confirmed" });
  });

  it("rejects expired proposals even on tap", () => {
    expect(
      evaluateConfirmation({
        source: "tap",
        requiresTap: false,
        expiresAtIso: past,
      })
    ).toMatchObject({ allowed: false, reason: "expired" });
  });

  it("guards against customer named 'Haan' inside an entry command", () => {
    expect(
      evaluateConfirmation({
        source: "voice_transcript",
        userTranscript: "Haan ko 200 udhaar",
        requiresTap: false,
        expiresAtIso: future,
      })
    ).toMatchObject({ allowed: false, reason: "ambiguous_customer_command" });
  });

  it("defaults ConfirmEntryArgsSchema source to voice_transcript so omitted source cannot bypass guard", () => {
    const parsed = ConfirmEntryArgsSchema.parse({
      proposal_id: "00000000-0000-4000-8000-000000000001",
    });
    expect(parsed.source).toBe("voice_transcript");
  });
});

