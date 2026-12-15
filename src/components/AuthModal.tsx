"use client";

import { useState } from "react";
import { Mail, Store, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/db/supabase-browser";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onEnterDemo: () => void;
}

export function AuthModal({ open, onClose, onEnterDemo }: AuthModalProps) {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const supabase = createSupabaseBrowserClient();

  async function sendMagicLink(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setError("Supabase login abhi configure nahi hai. Neeche Demo Mode chalayein.");
      return;
    }
    setSending(true);
    setError(null);
    setMessage(null);
    try {
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error: authErr } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: redirectTo },
      });
      if (authErr) {
        setError(authErr.message);
      } else {
        setMessage("Aapke email par ek login link bheja hai. Us par tap karein.");
      }
    } finally {
      setSending(false);
    }
  }

  async function signInWithGoogle() {
    if (!supabase) {
      setError("Supabase login abhi configure nahi hai. Demo Mode chalayein.");
      return;
    }
    setError(null);
    const { error: authErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (authErr) setError(authErr.message);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E7E0D6] bg-[#FAF6F0] p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 id="auth-title" className="text-xl font-bold text-[#1C1917]">
            Apni Dukaan Login Karein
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

        <p className="mt-1 text-sm text-[#57534E]">
          Apne khate ko surakshit rakhne ke liye Google ya Email link se login karein — ya bina login Demo try karein.
        </p>

        <div className="mt-4 space-y-3">
          <button
            type="button"
            onClick={signInWithGoogle}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#D6CFC7] bg-white py-3 text-base font-semibold text-[#1C1917] hover:bg-[#F5F0E8]"
          >
            Google se Login Karein
          </button>

          <form onSubmit={sendMagicLink} className="space-y-2.5 pt-2">
            <label className="block text-sm font-semibold text-[#44403C]">
              Ya Email Magic Link (Free, bina password)
            </label>
            <input
              type="email"
              placeholder="dukandar@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[#D6CFC7] bg-white px-3.5 py-3 text-base"
              required
            />
            <button
              type="submit"
              disabled={sending}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#B45309] py-3 text-base font-bold text-white hover:bg-[#92400E] disabled:opacity-60"
            >
              <Mail className="h-5 w-5" />
              {sending ? "Bhej rahe hain..." : "Magic Link Bhejein"}
            </button>
          </form>

          <div className="relative py-2">
            <div className="border-t border-[#E7E0D6]" />
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-[#FAF6F0] px-2 text-xs font-semibold text-[#78716C]">
              YA
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              onEnterDemo();
              onClose();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#B45309] bg-[#FFFBEB] py-3 text-base font-bold text-[#92400E] hover:bg-[#FEF3C7]"
          >
            <Store className="h-5 w-5" />
            Bina Login Demo Chalayein
          </button>

          {message && (
            <div className="rounded-xl bg-[#DCFCE7] px-3 py-2.5 text-sm font-medium text-[#166534]">
              {message}
            </div>
          )}
          {error && (
            <div className="rounded-xl bg-[#FEE2E2] px-3 py-2.5 text-sm font-medium text-[#991B1B]">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

