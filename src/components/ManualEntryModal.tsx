"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { CustomerRecord } from "@/lib/db/types";

interface ManualEntryModalProps {
  open: boolean;
  customers: CustomerRecord[];
  onClose: () => void;
  onSaved: (message: string, entryId?: string) => void;
}

export function ManualEntryModal({
  open,
  customers,
  onClose,
  onSaved,
}: ManualEntryModalProps) {
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("new");
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerNote, setNewCustomerNote] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [type, setType] = useState<"credit" | "payment">("credit");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError("Sahi rakam (rupaye) bharein.");
      return;
    }

    if (selectedCustomerId === "new" && !newCustomerName.trim()) {
      setError("Customer ka naam likhein.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/ledger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_id: selectedCustomerId === "new" ? undefined : selectedCustomerId,
          customer_name: selectedCustomerId === "new" ? newCustomerName.trim() : undefined,
          customer_note: selectedCustomerId === "new" && newCustomerNote.trim() ? newCustomerNote.trim() : undefined,
          customer_phone: selectedCustomerId === "new" && newCustomerPhone.trim() ? newCustomerPhone.trim() : undefined,
          type,
          amount_rupees: numAmount,
          note: note.trim() || undefined,
          idempotency_key: `manual-${crypto.randomUUID()}`,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        customerName?: string;
        entry?: { id: string; amountPaise: number; type: string };
      };

      if (!res.ok || !data.ok) {
        setError(data.message || "Entry save nahi ho payi.");
        return;
      }

      const rupees = ((data.entry?.amountPaise ?? numAmount * 100) / 100).toLocaleString("en-IN");
      onSaved(
        `${data.customerName ?? "Customer"} — ₹${rupees} ${type === "credit" ? "udhaar" : "jama"} save ho gaya.`,
        data.entry?.id
      );
      setAmount("");
      setNote("");
      setNewCustomerName("");
      setNewCustomerNote("");
      setNewCustomerPhone("");
      onClose();
    } catch {
      setError("Network error — entry save nahi hui.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-entry-title"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-[#E7E0D6] bg-[#FAF6F0] p-5 shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between">
          <h2 id="manual-entry-title" className="text-xl font-bold text-[#1C1917]">
            Haath se Entry (Manual)
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-2 text-[#57534E] hover:bg-[#E7E0D6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setType("credit")}
              className={`rounded-xl border py-3 text-base font-bold transition ${
                type === "credit"
                  ? "border-[#B91C1C] bg-[#FEE2E2] text-[#991B1B]"
                  : "border-[#E7E0D6] bg-white text-[#57534E]"
              }`}
            >
              Udhaar (Diya)
            </button>
            <button
              type="button"
              onClick={() => setType("payment")}
              className={`rounded-xl border py-3 text-base font-bold transition ${
                type === "payment"
                  ? "border-[#15803D] bg-[#DCFCE7] text-[#166534]"
                  : "border-[#E7E0D6] bg-white text-[#57534E]"
              }`}
            >
              Jama (Mila)
            </button>
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#44403C]">Customer</label>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D6CFC7] bg-white px-3.5 py-3 text-base text-[#1C1917]"
            >
              <option value="new">+ Naya Customer Jodein</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.note ? `(${c.note})` : ""}
                </option>
              ))}
            </select>
          </div>

          {selectedCustomerId === "new" && (
            <div className="space-y-3 rounded-xl border border-[#E7E0D6] bg-white p-3">
              <input
                type="text"
                placeholder="Naya customer naam *"
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                className="w-full rounded-lg border border-[#D6CFC7] px-3 py-2.5 text-base"
                required
              />
              <input
                type="text"
                placeholder="Pehchaan / Note (e.g. Gali wala)"
                value={newCustomerNote}
                onChange={(e) => setNewCustomerNote(e.target.value)}
                className="w-full rounded-lg border border-[#D6CFC7] px-3 py-2.5 text-base"
              />
              <input
                type="tel"
                placeholder="WhatsApp phone (optional)"
                value={newCustomerPhone}
                onChange={(e) => setNewCustomerPhone(e.target.value)}
                className="w-full rounded-lg border border-[#D6CFC7] px-3 py-2.5 text-base"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-[#44403C]">Rakam (₹)</label>
            <input
              type="number"
              inputMode="decimal"
              min="1"
              step="0.01"
              placeholder="150"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D6CFC7] bg-white px-3.5 py-3 text-xl font-bold text-[#1C1917]"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#44403C]">
              Saaman / Note (optional)
            </label>
            <input
              type="text"
              placeholder="Chai, biscuit, aata..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D6CFC7] bg-white px-3.5 py-3 text-base text-[#1C1917]"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-[#FEE2E2] px-3.5 py-2.5 text-sm font-medium text-[#991B1B]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-[#B45309] py-3.5 text-lg font-bold text-white hover:bg-[#92400E] disabled:opacity-60"
          >
            {saving ? "Save ho raha hai..." : "Haan, Save Karein"}
          </button>
        </form>
      </div>
    </div>
  );
}

