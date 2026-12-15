import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Generates a 3-second 16kHz 16-bit mono PCM WAV fixture with speech-like formants
 * so headless Chromium's --use-file-for-fake-audio-capture streams real audio
 * through Munim's AudioWorklet capture pipeline.
 */
function createSpeechLikeWav(durationSec = 3, sampleRate = 16000): Buffer {
  const numSamples = durationSec * sampleRate;
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  // RIFF header
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // AudioFormat = PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // ByteRate
  buf.writeUInt16LE(2, 32); // BlockAlign
  buf.writeUInt16LE(16, 34); // BitsPerSample
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    // Modulated envelope mimicking 3 spoken syllables followed by silence
    const env = t < 2.2 ? Math.max(0, Math.sin(Math.PI * (t / 0.7)) * 0.45) : 0;
    const f1 = Math.sin(2 * Math.PI * 180 * t);
    const f2 = 0.5 * Math.sin(2 * Math.PI * 520 * t);
    const f3 = 0.25 * Math.sin(2 * Math.PI * 1240 * t);
    const sample = Math.max(-1, Math.min(1, env * (f1 + f2 + f3)));
    buf.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }

  return buf;
}

const outDir = resolve(process.cwd(), "tests/fixtures");
mkdirSync(outDir, { recursive: true });
const outPath = resolve(outDir, "fake-mic-hinglish.wav");
writeFileSync(outPath, createSpeechLikeWav());
console.log("Generated fake-mic WAV fixture:", outPath);

