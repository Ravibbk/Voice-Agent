import { NextResponse } from "next/server";
import { runDeterministicEval } from "@/lib/eval/eval-runner";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await runDeterministicEval();
  return NextResponse.json(result);
}

