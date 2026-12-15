import { EndSensitivity, GoogleGenAI, Modality, StartSensitivity, Type } from "@google/genai";
import { NextResponse } from "next/server";
import { resolveShopContext } from "@/lib/auth/shop-context";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { MUNIM_SYSTEM_INSTRUCTION, MUNIM_TOOL_DECLARATIONS } from "@/lib/voice/prompts";

export const dynamic = "force-dynamic";

function isOriginAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // same-origin / server call
  const allowedRaw = process.env.ALLOWED_ORIGINS ?? process.env.NEXT_PUBLIC_APP_URL ?? "";
  if (!allowedRaw) return true;
  const allowed = allowedRaw
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);
  if (allowed.length === 0) return true;
  const normalizedOrigin = origin.replace(/\/$/, "");
  return allowed.includes(normalizedOrigin) || normalizedOrigin === new URL(req.url).origin;
}

export async function POST(req: Request) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  }

  if (process.env.VOICE_KILL_SWITCH === "true") {
    return NextResponse.json(
      {
        error: "voice_disabled",
        message: "Voice seva abhi temporary band hai. Kripya type ya tap karke entry karein.",
      },
      { status: 503 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "voice_not_configured",
        message: "Voice API key configured nahi hai. Manual ya text mode use karein.",
      },
      { status: 503 }
    );
  }

  try {
    const ctx = await resolveShopContext();
    const ip = getClientIp(req.headers);

    const demoCap = Number(process.env.DEMO_TOKEN_CAP_PER_IP_PER_HOUR ?? "15");
    const shopDailyCap = Number(process.env.DAILY_TOKEN_CAP_PER_SHOP ?? "40");

    if (ctx.isDemo) {
      const ipLimit = checkRateLimit(`demo-token:${ip}`, demoCap, 60 * 60 * 1000);
      if (!ipLimit.allowed) {
        return NextResponse.json(
          {
            error: "rate_limited",
            message: "Demo voice limit poori ho gayi hai. Thodi der baad try karein ya type karke likhein.",
            retryAfterSeconds: ipLimit.retryAfterSeconds,
          },
          { status: 429 }
        );
      }
    }

    const shopLimit = checkRateLimit(
      `shop-token:${ctx.actor.shopId}`,
      shopDailyCap,
      24 * 60 * 60 * 1000
    );
    if (!shopLimit.allowed) {
      return NextResponse.json(
        {
          error: "daily_cap_reached",
          message: "Aaj ki voice limit poori ho gayi hai. Manual entry chalu hai.",
          retryAfterSeconds: shopLimit.retryAfterSeconds,
        },
        { status: 429 }
      );
    }

    const model = process.env.GEMINI_LIVE_MODEL || "gemini-3.1-flash-live-preview";
    const expireTime = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(Date.now() + 60 * 1000).toISOString();

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1alpha" },
    });

    const functionDeclarations = MUNIM_TOOL_DECLARATIONS.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: {
        type: Type.OBJECT,
        properties: tool.parameters.properties as Record<string, never>,
        required: tool.parameters.required,
      },
    }));

    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: "Puck",
                },
              },
            },
            systemInstruction: {
              parts: [{ text: MUNIM_SYSTEM_INSTRUCTION }],
            },
            tools: [{ functionDeclarations }],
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
            contextWindowCompression: {
              slidingWindow: {},
            },
            sessionResumption: {},
          },
        },
      },
    });

    return NextResponse.json({
      token: token.name,
      model,
      expiresAt: expireTime,
      newSessionExpiresAt: newSessionExpireTime,
      shopId: ctx.actor.shopId,
      isDemo: ctx.isDemo,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to mint voice token";
    console.error("Error minting Live API ephemeral token:", message);
    return NextResponse.json(
      {
        error: "token_mint_failed",
        message: "Voice session shuru nahi ho paya. Kripya dubara koshish karein ya type karein.",
      },
      { status: 502 }
    );
  }
}

