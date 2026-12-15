import { describe, expect, it } from "vitest";
import { parseHinglishAmount } from "@/lib/domain/hinglish-numbers";

describe("parseHinglishAmount", () => {
  it("parses Indian fractional idioms accurately", () => {
    expect(parseHinglishAmount("ek sau")).toMatchObject({ ok: true, rupees: 100, paise: 10000 });
    expect(parseHinglishAmount("dedh sau")).toMatchObject({ ok: true, rupees: 150, paise: 15000 });
    expect(parseHinglishAmount("dhai sau")).toMatchObject({ ok: true, rupees: 250, paise: 25000 });
    expect(parseHinglishAmount("sawa sau")).toMatchObject({ ok: true, rupees: 125, paise: 12500 });
    expect(parseHinglishAmount("sawa do sau")).toMatchObject({ ok: true, rupees: 225, paise: 22500 });
    expect(parseHinglishAmount("saadhe teen sau")).toMatchObject({ ok: true, rupees: 350, paise: 35000 });
    expect(parseHinglishAmount("paune teen sau")).toMatchObject({ ok: true, rupees: 275, paise: 27500 });
    expect(parseHinglishAmount("paune do sau")).toMatchObject({ ok: true, rupees: 175, paise: 17500 });
    expect(parseHinglishAmount("hazaar")).toMatchObject({ ok: true, rupees: 1000, paise: 100000 });
    expect(parseHinglishAmount("do hazaar paanch sau")).toMatchObject({ ok: true, rupees: 2500, paise: 250000 });
  });

  it("parses Devanagari digits, Devanagari words, Roman digits, and mixed", () => {
    expect(parseHinglishAmount("१५० रुपये")).toMatchObject({ ok: true, rupees: 150 });
    expect(parseHinglishAmount("२,५००")).toMatchObject({ ok: true, rupees: 2500 });
    expect(parseHinglishAmount("डेढ़ सौ")).toMatchObject({ ok: true, rupees: 150 });
    expect(parseHinglishAmount("ढाई सौ")).toMatchObject({ ok: true, rupees: 250 });
    expect(parseHinglishAmount("2 hazaar 500")).toMatchObject({ ok: true, rupees: 2500 });
    expect(parseHinglishAmount("1.5k")).toMatchObject({ ok: true, rupees: 1500 });
  });

  it("handles mid-sentence self-correction (last value wins)", () => {
    expect(parseHinglishAmount("Ramesh ne 150 nahi 300 ka saaman liya")).toMatchObject({
      ok: true,
      rupees: 300,
    });
    expect(parseHinglishAmount("dedh sau sorry dhai sau")).toMatchObject({
      ok: true,
      rupees: 250,
    });
  });

  it("rejects zero, negative, and huge amounts above limit", () => {
    expect(parseHinglishAmount("0 rupaye")).toMatchObject({ ok: false, reason: "non_positive" });
    expect(parseHinglishAmount("-150")).toMatchObject({ ok: false, reason: "non_positive" });
    expect(parseHinglishAmount("9000000 rupaye")).toMatchObject({
      ok: false,
      reason: "exceeds_limit",
    });
  });
});

