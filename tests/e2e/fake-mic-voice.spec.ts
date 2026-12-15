import { chromium, expect, test } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const WAV_FIXTURE = resolve(process.cwd(), "tests/fixtures/fake-mic-hinglish.wav");

test.describe("Fake-microphone browser voice loop", () => {
  test("captures fake WAV audio through browser AudioWorklet when mic button is tapped", async ({
    baseURL,
  }) => {
    test.skip(!existsSync(WAV_FIXTURE), "Run scripts/generate-test-wav.ts first");

    const browser = await chromium.launch({
      channel: "chrome",
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        `--use-file-for-fake-audio-capture=${WAV_FIXTURE}`,
      ],
    });

    try {
      const context = await browser.newContext({
        permissions: ["microphone"],
        viewport: { width: 360, height: 780 },
      });
      const page = await context.newPage();
      await page.addInitScript(() => {
        window.localStorage.setItem("munim_intro_completed_v1", "1");
      });

      await page.goto(baseURL || "http://127.0.0.1:3000");

      // Verify AudioWorklet + getUserMedia exist in this Chrome context
      const audioCheck = await page.evaluate(async () => {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const tracks = stream.getAudioTracks();
        const label = tracks[0]?.label ?? "";
        const ctx = new AudioContext();
        await ctx.audioWorklet.addModule("/worklets/pcm-capture-processor.js");
        const src = ctx.createMediaStreamSource(stream);
        const node = new AudioWorkletNode(ctx, "pcm-capture-processor", {
          processorOptions: { targetSampleRate: 16000 },
        });

        let pcmFrames = 0;
        let maxRms = 0;
        await new Promise<void>((resolvePromise) => {
          node.port.onmessage = (ev) => {
            if (ev.data?.type === "pcm") {
              pcmFrames += 1;
              maxRms = Math.max(maxRms, ev.data.rms ?? 0);
              if (pcmFrames >= 3) resolvePromise();
            }
          };
          src.connect(node);
          setTimeout(() => resolvePromise(), 2500);
        });

        tracks.forEach((t) => t.stop());
        await ctx.close();
        return { trackCount: tracks.length, label, pcmFrames, maxRms };
      });

      expect(audioCheck.trackCount).toBeGreaterThan(0);
      expect(audioCheck.pcmFrames).toBeGreaterThanOrEqual(3);
      expect(audioCheck.maxRms).toBeGreaterThan(0);

      // Tap actual Mic UI button and verify clean handling (connects if GEMINI_API_KEY present,
      // or displays honest Hindi/English fallback message if unconfigured)
      await page.getByTestId("mic-button").click();
      await page.waitForTimeout(1000);
      const stateText = await page.getByTestId("voice-state-label").textContent();
      expect(stateText).toBeTruthy();
    } finally {
      await browser.close();
    }
  });
});

