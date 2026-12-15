import { describe, expect, it } from "vitest";
import { resolveCustomer, type CustomerMatchCandidate } from "@/lib/domain/customer-matcher";

const CUSTOMERS: CustomerMatchCandidate[] = [
  { id: "1", name: "Ramesh Kumar", aliases: ["Ramesh", "रमेश", "Rameshh"], phone: null, note: "Gali wala" },
  { id: "2", name: "Ramesh Verma", aliases: ["Ramesh", "रमेश"], phone: null, note: "Dukaan wala" },
  { id: "3", name: "Sunita Devi", aliases: ["Sunita", "सुनीता"], phone: null, note: "Colony" },
  { id: "4", name: "Haan", aliases: ["Haan ji", "हां"], phone: null, note: "Auto stand" },
];

describe("resolveCustomer", () => {
  it("asks disambiguation when two customers share a first name", () => {
    const res = resolveCustomer("Ramesh", CUSTOMERS);
    expect(res.status).toBe("ambiguous");
    if (res.status === "ambiguous") {
      expect(res.candidates).toHaveLength(2);
      expect(res.prompt).toContain("Gali wala");
      expect(res.prompt).toContain("Dukaan wala");
    }
  });

  it("disambiguates using stored note", () => {
    const res = resolveCustomer("Ramesh Gali wala", CUSTOMERS);
    expect(res.status).toBe("matched");
    if (res.status === "matched") {
      expect(res.customer.id).toBe("1");
    }
  });

  it("matches phonetic & Devanagari spelling variants", () => {
    expect(resolveCustomer("Suneeta", CUSTOMERS)).toMatchObject({
      status: "matched",
      customer: { id: "3" },
    });
    expect(resolveCustomer("सुनीता", CUSTOMERS)).toMatchObject({
      status: "matched",
      customer: { id: "3" },
    });
  });

  it("prompts to add unknown customer", () => {
    const res = resolveCustomer("Kallu Electrician", CUSTOMERS);
    expect(res.status).toBe("not_found");
  });
});
