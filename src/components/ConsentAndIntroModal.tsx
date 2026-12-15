"use client";

import { useState } from "react";
import { CheckCircle2, Mic, ShieldCheck, Volume2 } from "lucide-react";

interface ConsentAndIntroModalProps {
  open: boolean;
  onComplete: (acceptedConsent: boolean) => void;
  onTrySamplePhrase: (phrase: string) => void;
}

export function ConsentAndIntroModal({
  open,
  onComplete,
  onTrySamplePhrase,
}: ConsentAndIntroModalProps) {
  const [step, setStep] = useState(0);

  if (!open) return null;

  const screens = [
    {
      icon: <Mic className="h-10 w-10 text-[#B45309]" />,
      title: "Namaste! Main hoon Munim",
      body: "Haath busy hain toh type karne ki zaroorat nahi. Bas apni bhasha (Hindi ya Hinglish) mein bolein — udhaar aur jama turant likh lunga.",
      sample: '"Ramesh ne dedh sau ka saaman liya"',
    },
    {
      icon: <CheckCircle2 className="h-10 w-10 text-[#15803D]" />,
      title: "Har entry aapki marzi se save hogi",
      body: "Munim pehle aapko naam aur rakam padh kar sunayega. Jab tak aap 'Haan' na bolein ya button na dabayein, kuch save nahi hoga.",
      sample: '"Sunita ka kitna baaki hai?"',
    },
    {
      icon: <ShieldCheck className="h-10 w-10 text-[#B45309]" />,
      title: "Aapka data, aapke control mein",
      body: "Hum aapki awaaz (audio) save nahi karte. Sirf aapki dukaan ke grahakon ke naam aur hisaab aapke khate mein surakshit rehte hain. Aap jab chahein apna saara data delete ya CSV download kar sakte hain.",
      sample: null,
    },
  ];

  const current = screens[step];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="intro-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E7E0D6] bg-[#FAF6F0] p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <span className="rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-semibold text-[#92400E]">
            {step + 1} / {screens.length}
          </span>
          <button
            type="button"
            onClick={() => onComplete(true)}
            className="text-sm font-medium text-[#57534E] underline hover:text-[#1C1917]"
          >
            Skip
          </button>
        </div>

        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-white shadow-sm">
          {current.icon}
        </div>

        <h2 id="intro-title" className="text-xl font-bold text-[#1C1917]">
          {current.title}
        </h2>
        <p className="mt-2 text-base leading-relaxed text-[#44403C]">{current.body}</p>

        {current.sample && (
          <div className="mt-4 rounded-xl border border-[#E7E0D6] bg-white p-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#78716C]">
              <Volume2 className="h-3.5 w-3.5" />
              Example phrase
            </div>
            <p className="mt-1 text-base font-semibold text-[#B45309]">{current.sample}</p>
          </div>
        )}

        <div className="mt-6 flex items-center gap-3">
          {step > 0 && (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="flex-1 rounded-xl border border-[#D6CFC7] bg-white px-4 py-3 text-base font-semibold text-[#1C1917] hover:bg-[#F5F0E8]"
            >
              Peeche
            </button>
          )}
          {step < screens.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="flex-1 rounded-xl bg-[#B45309] px-4 py-3 text-base font-semibold text-white hover:bg-[#92400E]"
            >
              Aage badhein
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onComplete(true);
                onTrySamplePhrase("Ramesh Gali wala ne dedh sau ka saaman liya");
              }}
              className="flex-1 rounded-xl bg-[#15803D] px-4 py-3 text-base font-semibold text-white hover:bg-[#166534]"
            >
              Samajh gaya, shuru karein
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

