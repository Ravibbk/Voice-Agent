"use client";

import { useState } from "react";
import { Download, Trash2, X } from "lucide-react";
import type { ShopRecord } from "@/lib/db/types";

interface SettingsPrivacyModalProps {
  open: boolean;
  shop: ShopRecord | null;
  onClose: () => void;
  onUpdated: () => void;
}

export function SettingsPrivacyModal({
  open,
  shop,
  onClose,
  onUpdated,
}: SettingsPrivacyModalProps) {
  const [transcriptOptIn, setTranscriptOptIn] = useState(shop?.transcriptOptIn ?? true);
  const [shopName, setShopName] = useState(shop?.name ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open || !shop) return null;

  async function saveSettings() {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/privacy", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcriptOptIn,
          shopName: shopName.trim() || shop?.name,
        }),
      });
      if (res.ok) {
        setStatusMsg("Settings save ho gayin.");
        onUpdated();
      } else {
        setStatusMsg("Save nahi ho paya.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAll() {
    setBusy(true);
    try {
      const res = await fetch("/api/privacy", { method: "DELETE" });
      if (res.ok) {
        setConfirmDelete(false);
        setStatusMsg("Saara dukaan data delete ho gaya.");
        onUpdated();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-title"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-[#E7E0D6] bg-[#FAF6F0] p-5 shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between">
          <h2 id="privacy-title" className="text-xl font-bold text-[#1C1917]">
            Settings & Privacy (DPDP)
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

        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-sm font-semibold text-[#44403C]">Dukaan ka Naam</label>
            <input
              type="text"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D6CFC7] bg-white px-3.5 py-2.5 text-base"
            />
          </div>

          <label className="flex items-start gap-3 rounded-xl border border-[#E7E0D6] bg-white p-3.5">
            <input
              type="checkbox"
              checked={transcriptOptIn}
              onChange={(e) => setTranscriptOptIn(e.target.checked)}
              className="mt-1 h-5 w-5 accent-[#B45309]"
            />
            <div>
              <div className="text-base font-semibold text-[#1C1917]">
                Baatcheet ka transcript save karein (30 din)
              </div>
              <div className="text-xs text-[#57534E]">
                Audio kabhi store nahi hota. Sirf text transcript quality sudharne ke liye rakha jaata hai aur 30 din mein apne aap delete hota hai.
              </div>
            </div>
          </label>

          <button
            type="button"
            disabled={busy}
            onClick={saveSettings}
            className="w-full rounded-xl bg-[#B45309] py-3 text-base font-bold text-white hover:bg-[#92400E] disabled:opacity-60"
          >
            Settings Save Karein
          </button>

          <div className="border-t border-[#E7E0D6] pt-4 space-y-2.5">
            <a
              href="/api/privacy"
              download="munim-ledger-export.csv"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#D6CFC7] bg-white py-3 text-base font-semibold text-[#1C1917] hover:bg-[#F5F0E8]"
            >
              <Download className="h-5 w-5" />
              Ledger CSV Download Karein
            </a>

            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] py-3 text-base font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]"
              >
                <Trash2 className="h-5 w-5" />
                Mera Saara Data Delete Karein
              </button>
            ) : (
              <div className="rounded-xl border border-[#B91C1C] bg-[#FEF2F2] p-3 text-center">
                <p className="text-sm font-semibold text-[#991B1B]">
                  Pakka? Sabhi customers aur entries hamesha ke liye delete ho jayenge.
                </p>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="flex-1 rounded-lg border border-[#D6CFC7] bg-white py-2 text-sm font-semibold"
                  >
                    Nahi
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDeleteAll}
                    className="flex-1 rounded-lg bg-[#B91C1C] py-2 text-sm font-semibold text-white"
                  >
                    Haan, Delete Karein
                  </button>
                </div>
              </div>
            )}
          </div>

          {statusMsg && (
            <div className="rounded-xl bg-[#DCFCE7] px-3 py-2 text-sm font-medium text-[#166534]">
              {statusMsg}
            </div>
          )}

          <p className="text-xs text-[#78716C]">
            DPDP Act 2023 alignment: Purpose limitation, zero audio storage, 30-day transcript auto-expiry, CSV portability, and instant erasure.
          </p>
        </div>
      </div>
    </div>
  );
}

