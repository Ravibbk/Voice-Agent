export type VoiceSessionState =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "needs_tap"
  | "paused"
  | "error";

export interface VoiceTranscriptEvent {
  role: "user" | "assistant";
  text: string;
  isFinal: boolean;
  timestampMs: number;
}

export interface VoiceToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface VoiceMetrics {
  lastTurnLatencyMs: number | null;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  sessionSeconds: number;
  estimatedCostInr: number;
}

export interface VoiceProviderCallbacks {
  onStateChange: (state: VoiceSessionState) => void;
  onTranscript: (event: VoiceTranscriptEvent) => void;
  onToolCall: (call: VoiceToolCall) => Promise<Record<string, unknown>>;
  onAudioLevel: (level: number) => void;
  onError: (code: string, message: string) => void;
  onMetrics: (metrics: VoiceMetrics) => void;
}

export interface VoiceProvider {
  readonly providerName: string;
  connect(callbacks: VoiceProviderCallbacks): Promise<void>;
  disconnect(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  sendText(text: string): Promise<void>;
  setMuteWhileSpeaking(enabled: boolean): void;
  interruptPlayback(): void;
}

