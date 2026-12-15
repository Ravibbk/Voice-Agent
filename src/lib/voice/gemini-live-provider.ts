"use client";

import {
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  type LiveServerMessage,
  type Session,
} from "@google/genai";
import { arrayBufferToBase64, PcmAudioPlayer } from "./audio-player";
import { MUNIM_SYSTEM_INSTRUCTION, MUNIM_TOOL_DECLARATIONS } from "./prompts";
import type {
  VoiceMetrics,
  VoiceProvider,
  VoiceProviderCallbacks,
  VoiceSessionState,
} from "./types";

// Conservative estimated audio-streaming cost in INR (~₹2.50/min; documented in SCALING.md)
const ESTIMATED_INR_PER_SECOND = 2.5 / 60;

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

export class GeminiLiveProvider implements VoiceProvider {
  readonly providerName = "gemini-live";

  private callbacks: VoiceProviderCallbacks | null = null;
  private session: Session | null = null;
  private captureCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private player: PcmAudioPlayer | null = null;

  private state: VoiceSessionState = "idle";
  private muteWhileSpeaking = true;
  private isSpeakingAudio = false;
  private echoTailUntilMs = 0;

  private resumptionHandle: string | undefined = undefined;
  private intentionalDisconnect = false;
  private lastUserSpeechEndMs: number | null = null;
  private turnStartRecorded = false;
  private latenciesMs: number[] = [];
  private sessionStartedAtMs = 0;
  private metricsTimer: ReturnType<typeof setInterval> | null = null;
  private silenceTimer: ReturnType<typeof setInterval> | null = null;
  private lastActivityMs = 0;
  private silencePrompted = false;

  private currentModel = "gemini-3.1-flash-live-preview";

  private setState(next: VoiceSessionState) {
    if (this.state !== next) {
      this.state = next;
      this.callbacks?.onStateChange(next);
    }
  }

  setMuteWhileSpeaking(enabled: boolean): void {
    this.muteWhileSpeaking = enabled;
  }

  interruptPlayback(): void {
    this.player?.interrupt();
    this.isSpeakingAudio = false;
  }

  async connect(callbacks: VoiceProviderCallbacks): Promise<void> {
    this.callbacks = callbacks;
    this.intentionalDisconnect = false;
    this.setState("connecting");

    try {
      // 1. Setup AudioContext on user gesture (required by iOS Safari)
      this.player = new PcmAudioPlayer(24000, (speaking) => {
        this.isSpeakingAudio = speaking;
        if (!speaking) {
          this.echoTailUntilMs = Date.now() + 280;
          if (this.state === "speaking") {
            this.setState("listening");
          }
        } else if (this.state !== "paused" && this.state !== "idle") {
          this.setState("speaking");
        }
      });
      await this.player.ensureResumed();

      // 2. Request microphone permission with echoCancellation & noiseSuppression
      await this.startMicrophoneCapture();

      // 3. Mint ephemeral token & open WebSocket
      await this.openLiveSession();

      this.sessionStartedAtMs = Date.now();
      this.lastActivityMs = Date.now();
      this.silencePrompted = false;
      this.startTimers();
      this.setState("listening");
    } catch (err) {
      const { code, message } = this.classifyError(err);
      await this.cleanupHardware();
      this.setState("error");
      this.callbacks?.onError(code, message);
      throw err;
    }
  }

  private async startMicrophoneCapture(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw Object.assign(new Error("Microphone API unsupported in this browser"), {
        code: "MIC_UNSUPPORTED",
      });
    }

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.captureCtx = new AudioCtx();
    if (this.captureCtx.state === "suspended") {
      await this.captureCtx.resume();
    }

    await this.captureCtx.audioWorklet.addModule("/worklets/pcm-capture-processor.js");
    const source = this.captureCtx.createMediaStreamSource(this.mediaStream);
    this.workletNode = new AudioWorkletNode(this.captureCtx, "pcm-capture-processor", {
      processorOptions: { targetSampleRate: 16000 },
    });

    this.workletNode.port.onmessage = (event: MessageEvent<{ type: string; buffer: ArrayBuffer; rms: number }>) => {
      if (event.data?.type !== "pcm") return;
      const { buffer, rms } = event.data;
      this.callbacks?.onAudioLevel(rms);

      if (rms > 0.02) {
        this.lastActivityMs = Date.now();
        this.silencePrompted = false;
        this.lastUserSpeechEndMs = Date.now();
        this.turnStartRecorded = false;
      }

      if (!this.session || this.state === "paused" || this.state === "idle") {
        return;
      }

      // Mute-while-speaking fallback to prevent speaker echo feedback loop
      if (this.muteWhileSpeaking && (this.isSpeakingAudio || Date.now() < this.echoTailUntilMs)) {
        return;
      }

      try {
        const base64 = arrayBufferToBase64(buffer);
        this.session.sendRealtimeInput({
          audio: {
            data: base64,
            mimeType: "audio/pcm;rate=16000",
          },
        });
      } catch {
        // Session may be reconnecting
      }
    };

    // Connect through a silent gain node so AudioWorklet stays active without local loopback echo
    const silentGain = this.captureCtx.createGain();
    silentGain.gain.value = 0;
    source.connect(this.workletNode);
    this.workletNode.connect(silentGain);
    silentGain.connect(this.captureCtx.destination);
  }

  private async openLiveSession(): Promise<void> {
    const res = await fetch("/api/live-token", { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      model?: string;
      error?: string;
      message?: string;
    };

    if (!res.ok || !data.token) {
      throw Object.assign(new Error(data.message || "Could not mint live token"), {
        code: data.error || "TOKEN_ERROR",
      });
    }

    this.currentModel = data.model || this.currentModel;

    const ai = new GoogleGenAI({
      apiKey: data.token,
      httpOptions: { apiVersion: "v1alpha" },
    });

    this.session = await ai.live.connect({
      model: this.currentModel,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: "Puck" },
          },
        },
        systemInstruction: MUNIM_SYSTEM_INSTRUCTION,
        tools: [
          {
            functionDeclarations: MUNIM_TOOL_DECLARATIONS as never,
          },
        ],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        realtimeInputConfig: {
          automaticActivityDetection: {
            disabled: false,
            startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
            endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
            prefixPaddingMs: 250,
            silenceDurationMs: 750,
          },
        },
        contextWindowCompression: { slidingWindow: {} },
        sessionResumption: this.resumptionHandle ? { handle: this.resumptionHandle } : {},
      },
      callbacks: {
        onopen: () => {
          if (this.state === "connecting") {
            this.setState("listening");
          }
        },
        onmessage: (msg) => {
          void this.handleServerMessage(msg);
        },
        onerror: (err) => {
          console.error("Gemini Live WebSocket error:", err);
          if (!this.intentionalDisconnect) {
            this.callbacks?.onError(
              "LIVE_SOCKET_ERROR",
              "Voice connection toot gaya. Dubara jud rahe hain ya type karein."
            );
          }
        },
        onclose: () => {
          if (!this.intentionalDisconnect && this.state !== "paused") {
            void this.reconnectSession();
          }
        },
      },
    });
  }

  private async reconnectSession(): Promise<void> {
    try {
      this.setState("connecting");
      this.session = null;
      await this.openLiveSession();
      this.setState("listening");
    } catch (err) {
      const { code, message } = this.classifyError(err);
      this.setState("error");
      this.callbacks?.onError(code, message);
    }
  }

  private async handleServerMessage(msg: LiveServerMessage): Promise<void> {
    this.lastActivityMs = Date.now();

    if (msg.sessionResumptionUpdate?.resumable && msg.sessionResumptionUpdate.newHandle) {
      this.resumptionHandle = msg.sessionResumptionUpdate.newHandle;
    }

    if (msg.goAway) {
      // Proactively refresh token & reconnect before server cuts socket
      void this.reconnectSession();
      return;
    }

    const sc = msg.serverContent;
    if (sc) {
      if (sc.interrupted) {
        this.interruptPlayback();
        this.setState("listening");
      }

      if (sc.interimInputTranscription?.text) {
        this.callbacks?.onTranscript({
          role: "user",
          text: sc.interimInputTranscription.text,
          isFinal: false,
          timestampMs: Date.now(),
        });
      }

      if (sc.inputTranscription?.text) {
        this.lastUserSpeechEndMs = Date.now();
        this.turnStartRecorded = false;
        this.callbacks?.onTranscript({
          role: "user",
          text: sc.inputTranscription.text,
          isFinal: true,
          timestampMs: Date.now(),
        });
      }

      if (sc.outputTranscription?.text) {
        this.callbacks?.onTranscript({
          role: "assistant",
          text: sc.outputTranscription.text,
          isFinal: Boolean(sc.turnComplete),
          timestampMs: Date.now(),
        });
      }

      if (sc.modelTurn?.parts) {
        for (const part of sc.modelTurn.parts) {
          if (part.inlineData?.data) {
            if (!this.turnStartRecorded && this.lastUserSpeechEndMs !== null) {
              const latency = Date.now() - this.lastUserSpeechEndMs;
              if (latency >= 0 && latency < 30000) {
                this.latenciesMs.push(latency);
                this.emitMetrics(latency);
              }
              this.turnStartRecorded = true;
            }
            this.player?.enqueueBase64Pcm16(part.inlineData.data);
          }
        }
      }

      if (sc.turnComplete && !this.isSpeakingAudio) {
        this.setState("listening");
      }
    }

    if (msg.toolCall?.functionCalls && msg.toolCall.functionCalls.length > 0) {
      this.setState("thinking");
      const functionResponses = [];

      for (const call of msg.toolCall.functionCalls) {
        try {
          const result = await this.callbacks?.onToolCall({
            id: call.id ?? crypto.randomUUID(),
            name: call.name ?? "unknown",
            args: (call.args as Record<string, unknown>) ?? {},
          });
          functionResponses.push({
            id: call.id,
            name: call.name,
            response: result ?? { ok: false, error: "No handler" },
          });
        } catch (err) {
          functionResponses.push({
            id: call.id,
            name: call.name,
            response: {
              ok: false,
              error: err instanceof Error ? err.message : "Tool call failed",
            },
          });
        }
      }

      try {
        this.session?.sendToolResponse({ functionResponses });
      } catch {
        // Socket may have closed mid-tool
      }
    }
  }

  async sendText(text: string): Promise<void> {
    if (!this.session) {
      throw new Error("Voice session is not connected");
    }
    this.lastActivityMs = Date.now();
    this.lastUserSpeechEndMs = Date.now();
    this.turnStartRecorded = false;
    this.setState("thinking");
    this.session.sendClientContent({
      turns: [{ role: "user", parts: [{ text }] }],
      turnComplete: true,
    });
  }

  async pause(): Promise<void> {
    this.setState("paused");
    this.interruptPlayback();
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.enabled = false;
      }
    }
  }

  async resume(): Promise<void> {
    await this.player?.ensureResumed();
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.enabled = true;
      }
    } else {
      await this.startMicrophoneCapture();
    }
    if (!this.session) {
      await this.openLiveSession();
    }
    this.lastActivityMs = Date.now();
    this.setState("listening");
  }

  async disconnect(): Promise<void> {
    this.intentionalDisconnect = true;
    this.stopTimers();
    try {
      this.session?.close();
    } catch {
      // ignore
    }
    this.session = null;
    await this.cleanupHardware();
    this.setState("idle");
  }

  private async cleanupHardware(): Promise<void> {
    if (this.workletNode) {
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
    if (this.captureCtx) {
      await this.captureCtx.close().catch(() => undefined);
      this.captureCtx = null;
    }
    if (this.player) {
      await this.player.close();
      this.player = null;
    }
  }

  private startTimers(): void {
    this.stopTimers();

    this.metricsTimer = setInterval(() => {
      this.emitMetrics(this.latenciesMs[this.latenciesMs.length - 1] ?? null);
    }, 1000);

    // Silence > 8s: one gentle prompt, then idle quietly after 20s total
    this.silenceTimer = setInterval(() => {
      if (this.state !== "listening" || this.isSpeakingAudio) return;
      const silentMs = Date.now() - this.lastActivityMs;
      if (silentMs > 20000 && this.silencePrompted) {
        void this.pause();
      } else if (silentMs > 8000 && !this.silencePrompted) {
        this.silencePrompted = true;
        this.callbacks?.onTranscript({
          role: "assistant",
          text: "Kuch aur likhna hai? Jab bolein, main sun raha hoon.",
          isFinal: true,
          timestampMs: Date.now(),
        });
      }
    }, 1500);
  }

  private stopTimers(): void {
    if (this.metricsTimer) {
      clearInterval(this.metricsTimer);
      this.metricsTimer = null;
    }
    if (this.silenceTimer) {
      clearInterval(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  private emitMetrics(lastTurnLatencyMs: number | null): void {
    const sessionSeconds = this.sessionStartedAtMs
      ? Math.floor((Date.now() - this.sessionStartedAtMs) / 1000)
      : 0;
    const metrics: VoiceMetrics = {
      lastTurnLatencyMs,
      p50LatencyMs: percentile(this.latenciesMs, 50),
      p95LatencyMs: percentile(this.latenciesMs, 95),
      sessionSeconds,
      estimatedCostInr: Number((sessionSeconds * ESTIMATED_INR_PER_SECOND).toFixed(2)),
    };
    this.callbacks?.onMetrics(metrics);
  }

  private classifyError(err: unknown): { code: string; message: string } {
    const anyErr = err as { name?: string; code?: string; message?: string };
    if (anyErr?.name === "NotAllowedError" || anyErr?.name === "PermissionDeniedError") {
      return {
        code: "MIC_DENIED",
        message: "Mic ki anumati nahi mili. Browser settings mein mic chalu karein ya neeche type karein.",
      };
    }
    if (anyErr?.name === "NotFoundError" || anyErr?.code === "MIC_UNSUPPORTED") {
      return {
        code: "NO_MIC",
        message: "Is phone/browser mein mic nahi mila. Neeche type karke ya tap karke entry karein.",
      };
    }
    if (!navigator.onLine) {
      return {
        code: "OFFLINE",
        message: "Internet band hai. Network aane par dubara koshish karein.",
      };
    }
    if (anyErr?.code) {
      return {
        code: anyErr.code,
        message: anyErr.message || "Voice seva abhi uplabdh nahi hai.",
      };
    }
    return {
      code: "VOICE_ERROR",
      message: anyErr?.message || "Voice connection mein samasya aayi. Type ya manual entry use karein.",
    };
  }
}

