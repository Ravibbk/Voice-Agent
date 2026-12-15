"use client";

import { X } from "lucide-react";

interface HelpSheetModalProps {
  open: boolean;
  onClose: () => void;
  onPickPhrase: (phrase: string) => void;
}

const EXAMPLES = [
  {
    label: "Udhaar likhein (Credit)",
    phrase: "Ramesh Gali wala ne dedh sau ka saaman liya",
  },
  {
    label: "Jama / Payment likhein",
    phrase: "Sunita ne 200 rupaye diye",
  },
  {
    label: "Baaki hisaab poochein",
    phrase: "Ramesh Dukaan wala ka kitna baaki hai?",
  },
  {
    label: "Sabse zyada udhaar",
    phrase: "Sabse zyada baaki kiska hai?",
  },
  {
    label: "Aaj ka hisaab (Summary)",
    phrase: "Aaj kitna udhaar gaya?",
  },
  {
    label: "WhatsApp yaad-dihani",
    phrase: "Sunita ko yaad dila do",
  },
  {
    label: "Galti sudharein / Undo",
    phrase: "Last wala hatao",
  },
];

export function HelpSheetModal({ open, onClose, onPickPhrase }: HelpSheetModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-sheet-title"
    >
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-[#E7E0D6] bg-[#FAF6F0] p-5 shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between">
          <h2 id="help-sheet-title" className="text-xl font-bold text-[#1C1917]">
            Aap kya bol sakte hain?
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help"
            className="rounded-lg p-2 text-[#57534E] hover:bg-[#E7E0D6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1 text-sm text-[#57534E]">
          Kisi bhi line par tap karke abhi test karein, ya mic dabakar bolein:
        </p>

        <div className="mt-4 space-y-2.5">
          {EXAMPLES.map((ex) => (
            <button
              key={ex.phrase}
              type="button"
              onClick={() => {
                onPickPhrase(ex.phrase);
                onClose();
              }}
              className="w-full rounded-xl border border-[#E7E0D6] bg-white p-3.5 text-left transition hover:border-[#B45309] hover:bg-[#FFFBEB]"
            >
              <div className="text-xs font-semibold uppercase tracking-wide text-[#78716C]">
                {ex.label}
              </div>
              <div className="mt-0.5 text-base font-semibold text-[#1C1917]">
                “{ex.phrase}”
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

