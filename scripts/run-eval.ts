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
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

