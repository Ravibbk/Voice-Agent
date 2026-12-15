import Link from "next/link";
import { runDeterministicEval } from "@/lib/eval/eval-runner";

export const dynamic = "force-dynamic";

export default async function EvalPage() {
  const summary = await runDeterministicEval();

  return (
    <main className="mx-auto max-w-4xl bg-[#FAF6F0] px-4 py-8 text-[#1C1917]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Munim Hinglish Evaluation Suite</h1>
          <p className="text-sm text-[#57534E]">
            Source: <code>{summary.sourceLabel}</code> (Text-utterance deterministic parser + matcher + guard; audio fake-mic test is separate).
          </p>
        </div>
        <Link
          href="/"
          className="rounded-xl border border-[#D6CFC7] bg-white px-4 py-2 text-sm font-bold hover:bg-[#F5F0E8]"
        >
          Back to Munim
        </Link>
      </div>

      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#E7E0D6] bg-white p-4">
          <div className="text-xs font-semibold text-[#57534E]">Overall Pass</div>
          <div className="mt-1 text-2xl font-extrabold text-[#15803D]">
            {summary.passed}/{summary.total}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E7E0D6] bg-white p-4">
          <div className="text-xs font-semibold text-[#57534E]">Intent Accuracy</div>
          <div className="mt-1 text-2xl font-extrabold">{summary.intentAccuracyPct}%</div>
        </div>
        <div className="rounded-2xl border border-[#E7E0D6] bg-white p-4">
          <div className="text-xs font-semibold text-[#57534E]">Amount Accuracy</div>
          <div className="mt-1 text-2xl font-extrabold">{summary.amountAccuracyPct}%</div>
        </div>
        <div className="rounded-2xl border border-[#E7E0D6] bg-white p-4">
          <div className="text-xs font-semibold text-[#57534E]">Customer Accuracy</div>
          <div className="mt-1 text-2xl font-extrabold">{summary.customerAccuracyPct}%</div>
        </div>
      </section>

      <div className="mt-6 overflow-x-auto rounded-2xl border border-[#E7E0D6] bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#E7E0D6] bg-[#FAF6F0] text-xs uppercase text-[#57534E]">
            <tr>
              <th className="px-3 py-2.5">ID</th>
              <th className="px-3 py-2.5">Category</th>
              <th className="px-3 py-2.5">Utterance</th>
              <th className="px-3 py-2.5">Expected</th>
              <th className="px-3 py-2.5">Actual</th>
              <th className="px-3 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F5F0E8]">
            {summary.outcomes.map((row) => (
              <tr key={row.id} className={row.passed ? "" : "bg-[#FEF2F2]"}>
                <td className="px-3 py-2 font-mono text-xs font-bold">{row.id}</td>
                <td className="px-3 py-2 text-xs text-[#57534E]">{row.category}</td>
                <td className="px-3 py-2 font-medium">{row.utterance}</td>
                <td className="px-3 py-2 text-xs">
                  {row.expectedIntent}
                  {row.expectedAmountRupees !== undefined ? ` (₹${row.expectedAmountRupees})` : ""}
                </td>
                <td className="px-3 py-2 text-xs">
                  {row.actualIntent}
                  {row.actualAmountRupees !== undefined ? ` (₹${row.actualAmountRupees})` : ""}
                </td>
                <td className="px-3 py-2 font-bold">
                  {row.passed ? (
                    <span className="text-[#15803D]">PASS</span>
                  ) : (
                    <span className="text-[#B91C1C]">FAIL</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

