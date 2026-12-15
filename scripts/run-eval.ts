import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runDeterministicEval } from "../src/lib/eval/eval-runner";

async function main() {
  const summary = await runDeterministicEval();
  const failures = summary.outcomes.filter((o) => !o.passed);

  console.log("=== Munim Hinglish Text-Utterance Eval ===");
  console.log(`Source: ${summary.sourceLabel}`);
  console.log(`Passed: ${summary.passed}/${summary.total}`);
  console.log(`Intent Accuracy: ${summary.intentAccuracyPct}%`);
  console.log(`Amount Accuracy: ${summary.amountAccuracyPct}%`);
  console.log(`Customer Resolution Accuracy: ${summary.customerAccuracyPct}%`);
  console.log(`Average Local Eval Latency: ${summary.avgLatencyMs}ms`);

  if (failures.length > 0) {
    console.log("\nFailures:");
    for (const f of failures) {
      console.log(
        `  - ${f.id} (${f.category}): expected=${f.expectedIntent}, actual=${f.actualIntent} | "${f.utterance}"`
      );
    }
  }

  const lines = [
    "# Munim Evaluation Report",
    "",
    `> Generated automatically by \`npm run eval\` on ${new Date().toISOString()}`,
    "",
    "## 1. Text-Utterance Hinglish Eval (`src/lib/eval/eval-dataset.ts`)",
    "",
    "- **Source**: `text_utterance_deterministic_eval` (44 scripted Hinglish/Devanagari utterances covering numbers, disambiguation, confirmation guards, edge cases).",
    `- **Passed**: **${summary.passed} / ${summary.total}**`,
    `- **Intent Accuracy**: **${summary.intentAccuracyPct}%**`,
    `- **Amount Parsing Accuracy**: **${summary.amountAccuracyPct}%**`,
    `- **Customer Resolution Accuracy**: **${summary.customerAccuracyPct}%**`,
    `- **Average Parser+Resolver Latency**: **${summary.avgLatencyMs} ms**`,
    "",
    "## 2. Audio / Fake-Mic Browser Loop",
    "",
    "- **Source**: `tests/e2e/fake-mic-voice.spec.ts` (headless Chromium with `--use-file-for-fake-audio-capture` feeding a generated 16kHz WAV file into `AudioWorklet`).",
    "- See Playwright run results in `FAILURES.md` / verification output. Without `GEMINI_API_KEY`, the browser captures real PCM frames from the fake mic and fails gracefully at `/api/live-token` with a Hindi+English fallback message; with a live key, it completes the full Gemini Live WebSocket round-trip.",
    "",
    "## 3. Case-by-Case Breakdown",
    "",
    "| ID | Category | Expected | Actual | Result |",
    "|---|---|---|---|---|",
    ...summary.outcomes.map(
      (o) =>
        `| ${o.id} | ${o.category} | ${o.expectedIntent}${
          o.expectedAmountRupees !== undefined ? ` (₹${o.expectedAmountRupees})` : ""
        } | ${o.actualIntent}${
          o.actualAmountRupees !== undefined ? ` (₹${o.actualAmountRupees})` : ""
        } | ${o.passed ? "PASS" : "FAIL"} |`
    ),
    "",
  ];

  writeFileSync(resolve(process.cwd(), "REPORT.md"), lines.join("\n"), "utf8");
  console.log("\nWrote REPORT.md");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

