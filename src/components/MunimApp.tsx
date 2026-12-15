"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Edit3,
  HelpCircle,
  Loader2,
  LogIn,
  MessageCircle,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Settings,
  Volume2,
  WifiOff,
  X,
} from "lucide-react";
import type { CustomerRecord, LedgerSnapshot, ProposalRecord } from "@/lib/db/types";
import { formatRupeesFromPaise } from "@/lib/domain/hinglish-numbers";
import { formatISTDateTime } from "@/lib/domain/schemas";
import { UI_STRINGS, type UiLanguage } from "@/lib/i18n/strings";
import { GeminiLiveProvider } from "@/lib/voice/gemini-live-provider";
import type { VoiceMetrics, VoiceSessionState } from "@/lib/voice/types";
import { AuthModal } from "./AuthModal";
import { ConsentAndIntroModal } from "./ConsentAndIntroModal";
import { HelpSheetModal } from "./HelpSheetModal";
import { ManualEntryModal } from "./ManualEntryModal";
import { SettingsPrivacyModal } from "./SettingsPrivacyModal";

interface PendingProposalState {
  proposal: ProposalRecord;
  customerName: string;
  duplicateWarning?: boolean;
  overpaymentWarning?: boolean;
  currentBalancePaise?: number;
}

interface ReminderDraftState {
  customer: CustomerRecord;
  pendingPaise: number;
  message: string;
  waUrl: string | null;
}

interface UndoToastState {
  entryId: string;
  message: string;
}

const INTRO_STORAGE_KEY = "munim_intro_completed_v1";

function subscribeOnlineStatus(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function getOnlineServerSnapshot() {
  return true;
}

export function MunimApp() {
  const [lang, setLang] = useState<UiLanguage>("hi");
  const t = UI_STRINGS[lang];

  const [activeTab, setActiveTab] = useState<"voice" | "ledger">("voice");
  const [snapshot, setSnapshot] = useState<LedgerSnapshot | null>(null);
  const [wakingUp, setWakingUp] = useState(true);
  const [wakeAttempt, setWakeAttempt] = useState(0);
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getOnlineServerSnapshot
  );

  const [voiceState, setVoiceState] = useState<VoiceSessionState>("idle");
  const [audioLevel, setAudioLevel] = useState(0);
  const [muteWhileSpeaking, setMuteWhileSpeaking] = useState(true);
  const [userTranscript, setUserTranscript] = useState("");
  const [assistantTranscript, setAssistantTranscript] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [lowConfidenceCount, setLowConfidenceCount] = useState(0);
  const [metrics, setMetrics] = useState<VoiceMetrics | null>(null);

  const [pendingProposal, setPendingProposal] = useState<PendingProposalState | null>(null);
  const [proposalSecondsLeft, setProposalSecondsLeft] = useState<number>(60);
  const [reminderDraft, setReminderDraft] = useState<ReminderDraftState | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [copiedReminder, setCopiedReminder] = useState(false);

  const [textInput, setTextInput] = useState("");
  const [sendingText, setSendingText] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [showIntro, setShowIntro] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showAuth, setShowAuth] = useState(false);

  const [editingCustomer, setEditingCustomer] = useState<CustomerRecord | null>(null);
  const [editPhone, setEditPhone] = useState("");
  const [editNote, setEditNote] = useState("");

  const providerRef = useRef<GeminiLiveProvider | null>(null);
  const sessionIdRef = useRef<string>("sess-init");
  const lastUserTranscriptRef = useRef<string>("");
  const lastUserTranscriptAtMsRef = useRef<number>(0);
  const proposalCreatedAtMsRef = useRef<number>(0);

  const fetchLedger = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch("/api/ledger", { cache: "no-store" });
      if (!res.ok) return false;
      const data = (await res.json()) as LedgerSnapshot;
      setSnapshot(data);
      setWakingUp(false);
      return true;
    } catch {
      return false;
    }
  }, []);

  // Warm-up / cold-start retry loop
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (sessionIdRef.current === "sess-init") {
      sessionIdRef.current = `sess-${crypto.randomUUID().slice(0, 8)}`;
    }

    async function initLoad(attempt: number) {
      const ok = await fetchLedger();
      if (ok && active) {
        try {
          if (!localStorage.getItem(INTRO_STORAGE_KEY)) {
            setShowIntro(true);
          }
        } catch {
          // ignore storage errors
        }
      } else if (!ok && active) {
        setWakingUp(true);
        setWakeAttempt(attempt + 1);
        timer = setTimeout(() => void initLoad(attempt + 1), 3000);
      }
    }

    void initLoad(0);

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [fetchLedger]);

  // Background tab / screen lock cleanup + cross-device sync on return
  useEffect(() => {
    function handleVisibility() {
      if (document.hidden && providerRef.current) {
        if (voiceState === "listening" || voiceState === "speaking" || voiceState === "thinking") {
          void providerRef.current.pause();
        }
      } else if (!document.hidden) {
        void fetchLedger();
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [voiceState, fetchLedger]);

  // Proposal 60s expiry countdown
  useEffect(() => {
    if (!pendingProposal) return;
    const timer = setInterval(() => {
      const left = Math.max(
        0,
        Math.ceil((new Date(pendingProposal.proposal.expiresAt).getTime() - Date.now()) / 1000)
      );
      setProposalSecondsLeft(left);
      if (left <= 0) {
        setPendingProposal(null);
        setVoiceError("Confirmation ka samay (60s) poora ho gaya. Dobara bolein.");
      }
    }, 500);
    return () => clearInterval(timer);
  }, [pendingProposal]);

  const showUndoBanner = useCallback((entryId: string, message: string) => {
    setUndoToast({ entryId, message });
  }, []);

  // Execute tool call returned either by Live API or local handler
  const executeServerTool = useCallback(
    async (toolName: string, args: Record<string, unknown>): Promise<Record<string, unknown>> => {
      const payload = {
        ...args,
        _sessionId: sessionIdRef.current,
        _userContext: lastUserTranscriptRef.current,
      };
      const res = await fetch(`/api/tools/${toolName}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as Record<string, unknown>;

      if (toolName === "propose_entry" && data.ok && data.proposal) {
        const proposal = data.proposal as ProposalRecord;
        proposalCreatedAtMsRef.current = Date.now();
        setPendingProposal({
          proposal,
          customerName: String(data.customerName ?? "Customer"),
          duplicateWarning: Boolean(data.duplicateWarning),
          overpaymentWarning: Boolean(data.overpaymentWarning),
          currentBalancePaise:
            typeof data.currentBalancePaise === "number" ? data.currentBalancePaise : undefined,
        });
        if (proposal.requiresTap) {
          setVoiceState("needs_tap");
        }
      } else if (toolName === "confirm_entry" && data.ok && data.entry) {
        const entry = data.entry as { id: string; amountPaise: number; type: string };
        setPendingProposal(null);
        await fetchLedger();
        showUndoBanner(
          entry.id,
          `${String(data.customerName ?? "Customer")} · ${formatRupeesFromPaise(entry.amountPaise)} ${
            entry.type === "credit" ? "udhaar" : "jama"
          } save ho gaya.`
        );
      } else if (toolName === "cancel_entry" && data.ok) {
        setPendingProposal(null);
      } else if (toolName === "undo_last_entry" && data.ok) {
        setUndoToast(null);
        await fetchLedger();
      } else if (toolName === "draft_reminder" && data.ok && data.customer) {
        setReminderDraft({
          customer: data.customer as CustomerRecord,
          pendingPaise: Number(data.pendingPaise ?? 0),
          message: String(data.message ?? ""),
          waUrl: data.waUrl ? String(data.waUrl) : null,
        });
      }

      return data;
    },
    [fetchLedger, showUndoBanner]
  );

  async function toggleMic() {
    setVoiceError(null);

    if (voiceState === "paused" && providerRef.current) {
      await providerRef.current.resume();
      return;
    }

    if (
      voiceState === "listening" ||
      voiceState === "speaking" ||
      voiceState === "thinking" ||
      voiceState === "connecting" ||
      voiceState === "needs_tap"
    ) {
      await providerRef.current?.disconnect();
      providerRef.current = null;
      setVoiceState("idle");
      setAudioLevel(0);
      return;
    }

    const provider = new GeminiLiveProvider();
    provider.setMuteWhileSpeaking(muteWhileSpeaking);
    providerRef.current = provider;

    try {
      await provider.connect({
        onStateChange: (next) => setVoiceState(next),
        onAudioLevel: (lvl) => setAudioLevel(lvl),
        onMetrics: (m) => setMetrics(m),
        onTranscript: (ev) => {
          if (ev.role === "user") {
            setUserTranscript(ev.text);
            lastUserTranscriptRef.current = ev.text;
            lastUserTranscriptAtMsRef.current = ev.timestampMs;
          } else {
            setAssistantTranscript(ev.text);
            if (/dobara bolenge|samajh nahi/i.test(ev.text)) {
              setLowConfidenceCount((c) => c + 1);
            }
          }
          if (ev.isFinal) {
            void fetch("/api/voice/events", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                sessionId: sessionIdRef.current,
                role: ev.role,
                transcript: ev.text,
              }),
            }).catch(() => undefined);
          }
        },
        onToolCall: async (call) => {
          // Fake-confirmation guard: model calls MUST use source="voice_transcript"
          // and observed user inputTranscription recorded AFTER the proposal was created.
          if (call.name === "confirm_entry") {
            const observedAfterProposal =
              lastUserTranscriptAtMsRef.current > proposalCreatedAtMsRef.current
                ? lastUserTranscriptRef.current
                : "";
            return executeServerTool("confirm_entry", {
              ...call.args,
              source: "voice_transcript",
              user_transcript: observedAfterProposal,
            });
          }
          return executeServerTool(call.name, call.args);
        },
        onError: (_code, message) => {
          setVoiceError(message);
        },
      });
    } catch {
      providerRef.current = null;
    }
  }

  async function handleConfirmTap() {
    if (!pendingProposal) return;
    const res = await executeServerTool("confirm_entry", {
      proposal_id: pendingProposal.proposal.id,
      source: "tap",
    });
    if (!res.ok && typeof res.spokenHint === "string") {
      setVoiceError(res.spokenHint);
    } else if (typeof res.spokenHint === "string") {
      setAssistantTranscript(res.spokenHint);
    }
  }

  async function handleCancelTap() {
    if (!pendingProposal) return;
    const res = await executeServerTool("cancel_entry", {
      proposal_id: pendingProposal.proposal.id,
    });
    if (typeof res.spokenHint === "string") {
      setAssistantTranscript(res.spokenHint);
    }
  }

  async function handleUndoSpecific(entryId?: string) {
    const res = await fetch("/api/tools/undo_last_entry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entry_id: entryId, _sessionId: sessionIdRef.current }),
    });
    const data = (await res.json()) as { ok?: boolean; spokenHint?: string };
    if (data.ok) {
      setUndoToast(null);
      if (data.spokenHint) setAssistantTranscript(data.spokenHint);
      await fetchLedger();
    }
  }

  async function handleSendText(phraseOverride?: string) {
    const msg = (phraseOverride ?? textInput).trim();
    if (!msg) return;
    setVoiceError(null);
    setUserTranscript(msg);
    lastUserTranscriptRef.current = msg;
    if (!phraseOverride) setTextInput("");

    // If Live voice session is connected, send through Live session too
    if (providerRef.current && (voiceState === "listening" || voiceState === "speaking")) {
      try {
        await providerRef.current.sendText(msg);
        return;
      } catch {
        // Fall through to HTTP text fallback
      }
    }

    setSendingText(true);
    try {
      const res = await fetch("/api/voice/text-fallback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: msg,
          pendingProposalId: pendingProposal?.proposal.id ?? null,
          sessionId: sessionIdRef.current,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reply?: string;
        toolCalled?: string | null;
        toolResult?: Record<string, unknown> | null;
      };

      if (data.reply) {
        setAssistantTranscript(data.reply);
      }

      const tr = data.toolResult;
      if (data.toolCalled === "propose_entry" && tr?.ok && tr.proposal) {
        setPendingProposal({
          proposal: tr.proposal as ProposalRecord,
          customerName: String(tr.customerName ?? "Customer"),
          duplicateWarning: Boolean(tr.duplicateWarning),
          overpaymentWarning: Boolean(tr.overpaymentWarning),
          currentBalancePaise:
            typeof tr.currentBalancePaise === "number" ? tr.currentBalancePaise : undefined,
        });
      } else if (data.toolCalled === "confirm_entry" && tr?.ok && tr.entry) {
        const entry = tr.entry as { id: string; amountPaise: number; type: string };
        setPendingProposal(null);
        await fetchLedger();
        showUndoBanner(
          entry.id,
          `${String(tr.customerName ?? "Customer")} · ${formatRupeesFromPaise(entry.amountPaise)} save ho gaya.`
        );
      } else if (data.toolCalled === "cancel_entry" && tr?.ok) {
        setPendingProposal(null);
      } else if (data.toolCalled === "undo_last_entry" && tr?.ok) {
        setUndoToast(null);
        await fetchLedger();
      } else if (data.toolCalled === "draft_reminder" && tr?.ok && tr.customer) {
        setReminderDraft({
          customer: tr.customer as CustomerRecord,
          pendingPaise: Number(tr.pendingPaise ?? 0),
          message: String(tr.message ?? ""),
          waUrl: tr.waUrl ? String(tr.waUrl) : null,
        });
      }
    } catch {
      setVoiceError("Text command nahi bhej paaye. Network check karein.");
    } finally {
      setSendingText(false);
    }
  }

  async function handleDemoAction(action: "enter" | "exit" | "reset") {
    await fetch("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    setPendingProposal(null);
    setReminderDraft(null);
    setUndoToast(null);
    await fetchLedger();
  }

  async function handleSaveCustomerEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCustomer) return;
    const res = await fetch(`/api/customers/${editingCustomer.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone: editPhone.trim() || null,
        note: editNote.trim() || null,
      }),
    });
    if (res.ok) {
      setEditingCustomer(null);
      await fetchLedger();
    }
  }

  const totalPendingPaise = useMemo(() => {
    if (!snapshot) return 0;
    return snapshot.balances.reduce((acc, b) => acc + Math.max(0, b.pendingPaise), 0);
  }, [snapshot]);

  const filteredBalances = useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return snapshot.balances;
    return snapshot.balances.filter(
      (b) =>
        b.customer.name.toLowerCase().includes(q) ||
        (b.customer.note ?? "").toLowerCase().includes(q) ||
        b.customer.aliases.some((a) => a.toLowerCase().includes(q))
    );
  }, [snapshot, searchQuery]);

  // Warm-up overlay for Render free-tier cold start
  if (wakingUp && !snapshot) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#FAF6F0] px-6 text-center">
        <div className="w-full max-w-sm rounded-3xl border border-[#E7E0D6] bg-white p-8 shadow-sm">
          <Loader2 className="mx-auto h-12 w-12 animate-spin text-[#B45309]" />
          <h1 className="mt-4 text-2xl font-bold text-[#1C1917]">{t.wakingUp}</h1>
          <p className="mt-2 text-base text-[#57534E]">{t.wakingSub}</p>
          {wakeAttempt > 0 && (
            <p className="mt-3 text-xs font-medium text-[#78716C]">
              Retry attempt #{wakeAttempt}...
            </p>
          )}
        </div>
      </main>
    );
  }

  const stateLabel =
    voiceState === "listening"
      ? t.micListening
      : voiceState === "thinking"
        ? t.micThinking
        : voiceState === "speaking"
          ? t.micSpeaking
          : voiceState === "needs_tap"
            ? t.micNeedsTap
            : voiceState === "paused"
              ? t.micPaused
              : voiceState === "connecting"
                ? "Jod rahe hain..."
                : t.micTapToStart;

  const isMicActive =
    voiceState === "listening" ||
    voiceState === "speaking" ||
    voiceState === "thinking" ||
    voiceState === "connecting" ||
    voiceState === "needs_tap";

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col bg-[#FAF6F0] pb-20">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#E7E0D6] bg-[#FAF6F0]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-xl font-extrabold tracking-tight text-[#1C1917]">
                {t.appName}
              </h1>
              {snapshot?.shop.isDemo && (
                <span className="shrink-0 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-bold text-[#92400E]">
                  {t.demoBadge}
                </span>
              )}
            </div>
            <p className="truncate text-xs text-[#57534E]">
              {snapshot?.shop.name ?? t.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLang((l) => (l === "hi" ? "en" : "hi"))}
              className="rounded-lg border border-[#D6CFC7] bg-white px-2.5 py-1.5 text-xs font-bold text-[#1C1917] hover:bg-[#F5F0E8]"
              aria-label="Toggle language"
            >
              {lang === "hi" ? "EN" : "हिं"}
            </button>
            <button
              type="button"
              onClick={() => setShowHelp(true)}
              className="rounded-lg border border-[#D6CFC7] bg-white p-2 text-[#1C1917] hover:bg-[#F5F0E8]"
              aria-label={t.helpBtn}
              title={t.helpBtn}
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowPrivacy(true)}
              className="rounded-lg border border-[#D6CFC7] bg-white p-2 text-[#1C1917] hover:bg-[#F5F0E8]"
              aria-label="Settings and Privacy"
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowAuth(true)}
              className="shrink-0 whitespace-nowrap rounded-lg bg-[#B45309] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#92400E]"
            >
              <span className="flex items-center gap-1">
                <LogIn className="h-3.5 w-3.5" />
                {snapshot?.shop.isDemo ? t.signIn : "Account"}
              </span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("voice")}
            className={`rounded-xl py-2.5 text-base font-bold transition ${
              activeTab === "voice"
                ? "bg-[#1C1917] text-white shadow-sm"
                : "border border-[#E7E0D6] bg-white text-[#44403C]"
            }`}
          >
            {t.tabVoice}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("ledger");
              void fetchLedger();
            }}
            className={`rounded-xl py-2.5 text-base font-bold transition ${
              activeTab === "ledger"
                ? "bg-[#1C1917] text-white shadow-sm"
                : "border border-[#E7E0D6] bg-white text-[#44403C]"
            }`}
          >
            {t.tabLedger} ({snapshot?.balances.filter((b) => b.pendingPaise > 0).length ?? 0})
          </button>
        </div>
      </header>

      {/* Status Banners */}
      {!isOnline && (
        <div className="mx-4 mt-3 flex items-center gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] px-3.5 py-2.5 text-sm font-semibold text-[#991B1B]">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>{t.offlineBanner}</span>
        </div>
      )}

      {snapshot?.persistenceMode === "local_ephemeral" && (
        <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] px-3.5 py-2.5 text-xs font-medium text-[#92400E]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Local Dev Preview: Supabase credentials configure nahi hain — data abhi sirf temporary memory mein hai (Postgres mein saved nahi).
          </span>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 px-4 pt-4">
        {activeTab === "voice" ? (
          <div className="space-y-4">
            {/* Honesty Notice */}
            <p className="text-center text-xs font-medium text-[#57534E]">{t.honestyLine}</p>

            {/* Centered Mic Card */}
            <section className="flex flex-col items-center rounded-3xl border border-[#E7E0D6] bg-white px-5 py-6 shadow-sm">
              <div className="relative flex items-center justify-center">
                {isMicActive && (
                  <span className="mic-pulse-ring absolute h-32 w-32 rounded-full bg-[#B45309]/25" />
                )}
                <button
                  type="button"
                  onClick={toggleMic}
                  data-testid="mic-button"
                  aria-label={stateLabel}
                  className={`relative z-10 flex h-28 w-28 flex-col items-center justify-center rounded-full shadow-lg transition active:scale-95 ${
                    voiceState === "listening"
                      ? "bg-[#B45309] text-white"
                      : voiceState === "speaking"
                        ? "bg-[#15803D] text-white"
                        : voiceState === "thinking" || voiceState === "connecting"
                          ? "bg-[#D97706] text-white"
                          : voiceState === "paused"
                            ? "bg-[#57534E] text-white"
                            : "bg-[#1C1917] text-white hover:bg-[#292524]"
                  }`}
                >
                  {voiceState === "paused" ? (
                    <Play className="h-10 w-10" />
                  ) : isMicActive ? (
                    <Mic className="h-10 w-10" />
                  ) : (
                    <Mic className="h-10 w-10" />
                  )}
                  <span className="mt-1 text-xs font-bold uppercase tracking-wider">
                    {isMicActive ? t.micStop : "MIC"}
                  </span>
                </button>
              </div>

              {/* Waveform Bars */}
              <div className="mt-4 flex h-7 items-center justify-center gap-1.5" aria-hidden="true">
                {[0.35, 0.7, 1.0, 0.8, 0.45, 0.9, 0.5].map((mult, idx) => {
                  const h = isMicActive
                    ? Math.max(6, Math.min(26, 6 + audioLevel * 140 * mult))
                    : 5;
                  return (
                    <span
                      key={idx}
                      style={{ height: `${h}px` }}
                      className={`w-1.5 rounded-full transition-all duration-100 ${
                        isMicActive ? "bg-[#B45309]" : "bg-[#D6CFC7]"
                      }`}
                    />
                  );
                })}
              </div>

              <div className="mt-2 flex items-center gap-2">
                <span
                  data-testid="voice-state-label"
                  className="rounded-full bg-[#FAF6F0] px-3.5 py-1 text-sm font-bold text-[#1C1917]"
                >
                  {stateLabel}
                </span>
                {voiceState === "speaking" && (
                  <button
                    type="button"
                    onClick={() => providerRef.current?.interruptPlayback()}
                    className="rounded-full border border-[#D6CFC7] px-3 py-1 text-xs font-semibold text-[#57534E]"
                  >
                    <Pause className="mr-1 inline h-3 w-3" />
                    Chup karein
                  </button>
                )}
              </div>

              {/* Echo Protection Control */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs text-[#57534E]">
                <label className="flex cursor-pointer items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={muteWhileSpeaking}
                    onChange={(e) => {
                      setMuteWhileSpeaking(e.target.checked);
                      providerRef.current?.setMuteWhileSpeaking(e.target.checked);
                    }}
                    className="h-4 w-4 accent-[#B45309]"
                  />
                  Speaker echo rokein
                </label>
                <span className="text-[#A8A29E]">•</span>
                <span className="flex items-center gap-1">
                  <Volume2 className="h-3.5 w-3.5" />
                  Earphone ya kam volume behtar hai
                </span>
              </div>

              {metrics && (
                <div className="mt-2 text-[11px] text-[#78716C]">
                  Session: {metrics.sessionSeconds}s
                  {metrics.p50LatencyMs !== null ? ` • p50: ${metrics.p50LatencyMs}ms` : ""}
                  {` • Est: ₹${metrics.estimatedCostInr.toFixed(2)}`}
                </div>
              )}
            </section>

            {/* Voice Error / Mic Fallback Notice */}
            {voiceError && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] p-3.5 text-sm font-medium text-[#991B1B]">
                <MicOff className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="flex-1">{voiceError}</div>
                <button
                  type="button"
                  onClick={() => setVoiceError(null)}
                  aria-label="Dismiss"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {lowConfidenceCount >= 2 && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-sm font-semibold text-[#92400E]">
                <span>Awaaz saaf nahi aa rahi? Tap karke aasani se likhein:</span>
                <button
                  type="button"
                  onClick={() => {
                    setLowConfidenceCount(0);
                    setShowManual(true);
                  }}
                  className="shrink-0 rounded-xl bg-[#B45309] px-3 py-2 text-xs font-bold text-white"
                >
                  Tap to Enter
                </button>
              </div>
            )}

            {/* Pending Confirmation Card */}
            {pendingProposal && (
              <section
                data-testid="confirmation-card"
                className="rounded-2xl border-2 border-[#B45309] bg-[#FFFBEB] p-4 shadow-md"
              >
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-[#92400E]">
                  <span>Confirm Karein</span>
                  <span>{proposalSecondsLeft}s bache</span>
                </div>

                <div className="mt-2 text-2xl font-extrabold text-[#1C1917]">
                  {pendingProposal.customerName} ·{" "}
                  {formatRupeesFromPaise(pendingProposal.proposal.amountPaise)} ·{" "}
                  <span
                    className={
                      pendingProposal.proposal.type === "credit"
                        ? "text-[#B91C1C]"
                        : "text-[#15803D]"
                    }
                  >
                    {pendingProposal.proposal.type === "credit" ? "Udhaar" : "Jama"}
                  </span>
                </div>

                {pendingProposal.proposal.note && (
                  <p className="mt-1 text-base text-[#44403C]">
                    Note: {pendingProposal.proposal.note}
                  </p>
                )}

                {pendingProposal.duplicateWarning && (
                  <div className="mt-2 rounded-lg bg-[#FEF3C7] px-3 py-1.5 text-sm font-semibold text-[#92400E]">
                    Dhyan dein: Abhi 2 minute mein aisi hi entry likhi gayi thi.
                  </div>
                )}

                {pendingProposal.overpaymentWarning && (
                  <div className="mt-2 rounded-lg bg-[#FEF3C7] px-3 py-1.5 text-sm font-semibold text-[#92400E]">
                    Dhyan dein: Baaki {formatRupeesFromPaise(Math.max(0, pendingProposal.currentBalancePaise ?? 0))} se zyada payment hai (Advance?).
                  </div>
                )}

                {pendingProposal.proposal.requiresTap && (
                  <div className="mt-2 rounded-lg bg-[#FEE2E2] px-3 py-1.5 text-sm font-semibold text-[#991B1B]">
                    Badi rakam: Suraksha ke liye neeche Haan button dabana zaroori hai.
                  </div>
                )}

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleCancelTap}
                    data-testid="confirm-no-btn"
                    className="rounded-xl border border-[#D6CFC7] bg-white py-3.5 text-lg font-bold text-[#1C1917] hover:bg-[#F5F0E8]"
                  >
                    {t.cancelBtn}
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmTap}
                    data-testid="confirm-yes-btn"
                    className="rounded-xl bg-[#15803D] py-3.5 text-lg font-bold text-white hover:bg-[#166534]"
                  >
                    {t.confirmBtn}
                  </button>
                </div>
              </section>
            )}

            {/* WhatsApp Reminder Draft Card */}
            {reminderDraft && (
              <section
                data-testid="reminder-card"
                className="rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] p-4 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#166534]">
                    WhatsApp Yaad-dihani ({reminderDraft.customer.name})
                  </span>
                  <button
                    type="button"
                    onClick={() => setReminderDraft(null)}
                    aria-label="Close reminder"
                  >
                    <X className="h-4 w-4 text-[#166534]" />
                  </button>
                </div>
                <p className="mt-2 rounded-xl border border-[#DCFCE7] bg-white p-3 text-base text-[#1C1917]">
                  {reminderDraft.message}
                </p>
                <div className="mt-3 flex gap-2">
                  {reminderDraft.waUrl ? (
                    <a
                      href={reminderDraft.waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#15803D] py-3 text-base font-bold text-white hover:bg-[#166534]"
                    >
                      <MessageCircle className="h-5 w-5" />
                      WhatsApp par Bhejein
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCustomer(reminderDraft.customer);
                        setEditPhone(reminderDraft.customer.phone ?? "");
                        setEditNote(reminderDraft.customer.note ?? "");
                      }}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#B45309] py-3 text-base font-bold text-white"
                    >
                      Phone Number Jodein
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(reminderDraft.message);
                      setCopiedReminder(true);
                      setTimeout(() => setCopiedReminder(false), 2000);
                    }}
                    className="rounded-xl border border-[#D6CFC7] bg-white px-4 py-3 text-sm font-bold text-[#1C1917]"
                  >
                    {copiedReminder ? <Check className="h-5 w-5 text-[#15803D]" /> : <Copy className="h-5 w-5" />}
                  </button>
                </div>
              </section>
            )}

            {/* Live Transcript */}
            {(userTranscript || assistantTranscript) && (
              <section
                data-testid="transcript-box"
                className="space-y-2 rounded-2xl border border-[#E7E0D6] bg-white p-4"
              >
                {userTranscript && (
                  <div className="text-sm text-[#57534E]">
                    <span className="font-bold text-[#1C1917]">Aap: </span>
                    {userTranscript}
                  </div>
                )}
                {assistantTranscript && (
                  <div className="text-lg font-semibold text-[#B45309]">
                    <span className="font-bold text-[#1C1917]">Munim: </span>
                    {assistantTranscript}
                  </div>
                )}
              </section>
            )}

            {/* Type / Tap Fallback */}
            <section className="rounded-2xl border border-[#E7E0D6] bg-white p-3.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendText();
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={t.typePlaceholder}
                  data-testid="text-fallback-input"
                  className="min-w-0 flex-1 rounded-xl border border-[#D6CFC7] bg-[#FAF6F0] px-3.5 py-3 text-base text-[#1C1917]"
                />
                <button
                  type="submit"
                  disabled={sendingText}
                  data-testid="text-fallback-send"
                  className="shrink-0 rounded-xl bg-[#1C1917] px-4 py-3 text-base font-bold text-white hover:bg-[#292524] disabled:opacity-60"
                >
                  {sendingText ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
                </button>
              </form>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowManual(true)}
                  data-testid="manual-entry-btn"
                  className="flex items-center gap-1.5 rounded-xl border border-[#B45309] bg-[#FFFBEB] px-3.5 py-2 text-sm font-bold text-[#92400E] hover:bg-[#FEF3C7]"
                >
                  <Plus className="h-4 w-4" />
                  {t.manualBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setShowHelp(true)}
                  className="text-sm font-semibold text-[#57534E] underline hover:text-[#1C1917]"
                >
                  {t.helpBtn}
                </button>
              </div>
            </section>
          </div>
        ) : (
          /* Ledger Tab */
          <div className="space-y-4">
            {/* Daily Summary Strip */}
            <section className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl border border-[#E7E0D6] bg-white p-3">
                <div className="text-xs font-semibold text-[#57534E]">{t.todayCredit}</div>
                <div className="mt-1 text-lg font-extrabold text-[#B91C1C]">
                  {formatRupeesFromPaise(snapshot?.dailySummary.totalCreditPaise ?? 0)}
                </div>
              </div>
              <div className="rounded-2xl border border-[#E7E0D6] bg-white p-3">
                <div className="text-xs font-semibold text-[#57534E]">{t.todayPayment}</div>
                <div className="mt-1 text-lg font-extrabold text-[#15803D]">
                  {formatRupeesFromPaise(snapshot?.dailySummary.totalPaymentPaise ?? 0)}
                </div>
              </div>
              <div className="rounded-2xl border border-[#E7E0D6] bg-white p-3">
                <div className="text-xs font-semibold text-[#57534E]">{t.totalPending}</div>
                <div className="mt-1 text-lg font-extrabold text-[#1C1917]">
                  {formatRupeesFromPaise(totalPendingPaise)}
                </div>
              </div>
            </section>

            {/* Search + Manual + Demo Reset */}
            <div className="flex gap-2">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Customer khojein..."
                className="min-w-0 flex-1 rounded-xl border border-[#D6CFC7] bg-white px-3.5 py-2.5 text-base"
              />
              <button
                type="button"
                onClick={() => setShowManual(true)}
                className="shrink-0 rounded-xl bg-[#B45309] px-3.5 py-2.5 text-sm font-bold text-white"
              >
                + Entry
              </button>
            </div>

            {snapshot?.shop.isDemo && (
              <div className="flex items-center justify-between rounded-xl border border-[#E7E0D6] bg-white px-3.5 py-2 text-xs text-[#57534E]">
                <span>Demo shop data</span>
                <button
                  type="button"
                  onClick={() => void handleDemoAction("reset")}
                  className="flex items-center gap-1 font-bold text-[#B45309] hover:underline"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t.resetDemo}
                </button>
              </div>
            )}

            {/* Customer List */}
            {filteredBalances.length === 0 ? (
              <div className="rounded-2xl border border-[#E7E0D6] bg-white p-8 text-center">
                <p className="text-lg font-bold text-[#1C1917]">Abhi koi customer nahi hai</p>
                <p className="mt-1 text-sm text-[#57534E]">
                  Mic dabakar bolein “Ramesh ne 150 ka saaman liya” ya + Entry dabayein.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredBalances.map((row) => (
                  <div
                    key={row.customer.id}
                    data-testid="customer-row"
                    className="rounded-2xl border border-[#E7E0D6] bg-white p-4 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-lg font-bold text-[#1C1917]">
                            {row.customer.name}
                          </span>
                          {row.customer.note && (
                            <span className="rounded-md bg-[#FAF6F0] px-2 py-0.5 text-xs font-medium text-[#57534E]">
                              {row.customer.note}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs text-[#78716C]">
                          {row.lastEntryAt
                            ? `Aakhri entry: ${formatISTDateTime(row.lastEntryAt)}`
                            : "Koi entry nahi"}
                        </div>
                      </div>

                      <div className="text-right">
                        <div
                          className={`text-xl font-extrabold ${
                            row.pendingPaise > 0
                              ? "text-[#B91C1C]"
                              : row.pendingPaise < 0
                                ? "text-[#15803D]"
                                : "text-[#57534E]"
                          }`}
                        >
                          {formatRupeesFromPaise(Math.abs(row.pendingPaise))}
                        </div>
                        <div className="text-xs font-semibold text-[#57534E]">
                          {row.pendingPaise > 0
                            ? "Baaki"
                            : row.pendingPaise < 0
                              ? "Advance"
                              : "Barabar"}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {row.pendingPaise > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await executeServerTool("draft_reminder", {
                              customer_ref: row.customer.note
                                ? `${row.customer.name} ${row.customer.note}`
                                : row.customer.name,
                            });
                            if (res.ok) setActiveTab("voice");
                          }}
                          className="flex items-center gap-1 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-1.5 text-xs font-bold text-[#166534]"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Yaad dilayein
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCustomer(row.customer);
                          setEditPhone(row.customer.phone ?? "");
                          setEditNote(row.customer.note ?? "");
                        }}
                        className="flex items-center gap-1 rounded-lg border border-[#E7E0D6] bg-[#FAF6F0] px-3 py-1.5 text-xs font-semibold text-[#44403C]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Recent Entries */}
            {snapshot && snapshot.recentEntries.length > 0 && (
              <section className="rounded-2xl border border-[#E7E0D6] bg-white p-4">
                <h2 className="text-base font-bold text-[#1C1917]">Haal ki Entries</h2>
                <div className="mt-3 divide-y divide-[#F5F0E8]">
                  {snapshot.recentEntries.slice(0, 8).map((entry) => (
                    <div key={entry.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <div className="font-semibold text-[#1C1917]">{entry.customerName}</div>
                        <div className="text-xs text-[#78716C]">
                          {formatISTDateTime(entry.createdAt)}
                          {entry.note ? ` • ${entry.note}` : ""}
                        </div>
                      </div>
                      <div
                        className={`text-base font-bold ${
                          entry.type === "credit" ? "text-[#B91C1C]" : "text-[#15803D]"
                        }`}
                      >
                        {entry.type === "credit" ? "+" : "-"}
                        {formatRupeesFromPaise(entry.amountPaise)}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* Footer Disclaimer */}
        <footer className="mt-8 border-t border-[#E7E0D6] pt-4 text-center text-xs text-[#78716C]">
          <p>{t.disclaimerLine}</p>
          <p className="mt-1">
            <a href="/eval" className="font-semibold underline hover:text-[#1C1917]">
              Hinglish Accuracy Eval (/eval)
            </a>
          </p>
        </footer>
      </main>

      {/* Undo Toast */}
      {undoToast && (
        <div
          data-testid="undo-toast"
          className="fixed bottom-4 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl bg-[#1C1917] px-4 py-3 text-white shadow-xl"
        >
          <span className="text-sm font-medium">{undoToast.message}</span>
          <button
            type="button"
            onClick={() => void handleUndoSpecific(undoToast.entryId)}
            className="shrink-0 rounded-lg bg-[#FEF3C7] px-3 py-1.5 text-xs font-extrabold text-[#92400E]"
          >
            {t.undoBtn}
          </button>
        </div>
      )}

      {/* Edit Customer Modal */}
      {editingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveCustomerEdit}
            className="w-full max-w-sm rounded-2xl border border-[#E7E0D6] bg-[#FAF6F0] p-5 shadow-xl"
          >
            <h3 className="text-lg font-bold text-[#1C1917]">{editingCustomer.name}</h3>
            <div className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#57534E]">WhatsApp Phone</label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="+919800000000"
                  className="mt-1 w-full rounded-xl border border-[#D6CFC7] bg-white px-3 py-2.5 text-base"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#57534E]">Pehchaan / Note</label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Gali wala"
                  className="mt-1 w-full rounded-xl border border-[#D6CFC7] bg-white px-3 py-2.5 text-base"
                />
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="flex-1 rounded-xl border border-[#D6CFC7] bg-white py-2.5 text-sm font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 rounded-xl bg-[#B45309] py-2.5 text-sm font-bold text-white"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modals */}
      <ConsentAndIntroModal
        open={showIntro}
        onComplete={(accepted) => {
          setShowIntro(false);
          try {
            localStorage.setItem(INTRO_STORAGE_KEY, "1");
          } catch {
            // ignore
          }
          if (accepted) {
            void fetch("/api/privacy", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ consentAccepted: true }),
            }).catch(() => undefined);
          }
        }}
        onTrySamplePhrase={(phrase) => setTextInput(phrase)}
      />

      <HelpSheetModal
        open={showHelp}
        onClose={() => setShowHelp(false)}
        onPickPhrase={(phrase) => {
          setActiveTab("voice");
          void handleSendText(phrase);
        }}
      />

      <ManualEntryModal
        open={showManual}
        customers={snapshot?.balances.map((b) => b.customer) ?? []}
        onClose={() => setShowManual(false)}
        onSaved={(msg, entryId) => {
          void fetchLedger();
          if (entryId) showUndoBanner(entryId, msg);
        }}
      />

      <SettingsPrivacyModal
        open={showPrivacy}
        shop={snapshot?.shop ?? null}
        onClose={() => setShowPrivacy(false)}
        onUpdated={() => void fetchLedger()}
      />

      <AuthModal
        open={showAuth}
        onClose={() => setShowAuth(false)}
        onEnterDemo={() => void handleDemoAction("enter")}
      />
    </div>
  );
}
