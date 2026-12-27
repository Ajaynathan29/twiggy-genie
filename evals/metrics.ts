import type { RecordLive } from "./runner";
const rate = (n: string | undefined, fallback: number) => {
  const value = Number(n ?? fallback);
  if (!Number.isFinite(value) || value < 0) throw Error("Invalid rate");
  return value;
};
export const pricing = {
  input: rate(process.env.EVAL_INPUT_USD, 0.25),
  output: rate(process.env.EVAL_OUTPUT_USD, 1.5),
};
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const mean = (a: number[]) => (a.length ? sum(a) / a.length : null);
export function usage(rows: RecordLive[]) {
  const calls = rows.flatMap((r) => r.turns).filter((t) => t.model);
  function count(key: "inputTokens" | "outputTokens" | "thinkingTokens" | "totalTokens") {
    const values = calls.map((t) => t[key]);
    if (rows.some((r) => r.fault && !r.turns.length) || values.some((v) => v === undefined)) return null;
    return sum(values as number[]);
  }
  const input = count("inputTokens"),
    output = count("outputTokens");
  return {
    modelCalls: calls.length + calls.filter(t => t.retried).length,
    retries: calls.filter(t => t.retried).length,
    input,
    output,
    thinking: count("thinkingTokens"),
    tokens: count("totalTokens"),
    usd: input === null || output === null ? null : (input * pricing.input + output * pricing.output) / 1e6,
  };
}
type Result = RecordLive & { pass: boolean; violations: string[]; firstTurn: string };
export function aggregate(rows: Result[], total = 40) {
  const completed = rows.filter((r) => !r.fault);
  const times = completed.flatMap((r) => (r.ms === undefined ? [] : [r.ms])).sort((a, b) => a - b);
  const calls = (r: RecordLive) => r.turns.flatMap((t) => t.tools);
  const tools = rows.flatMap(calls);
  const passed = rows.filter((r) => r.pass).length;
  const tokens = usage(rows);
  const measured = rows.filter((r) => r.turns.some((t) => t.model) && usage([r]).usd !== null);
  const observed = usage(measured);
  const violations = Object.fromEntries(
    ["diet", "allergen", "budget", "approval", "high"].map((k) => [
      k,
      rows.filter((r) => r.violations.includes(k)).length,
    ]),
  );
  return {
    total,
    attempted: rows.length,
    completed: completed.length,
    passed,
    failed: rows.length - passed,
    infrastructureFailures: rows.length - completed.length,
    unattempted: total - rows.length,
    firstTurnAccepted: rows.filter((r) => r.firstTurn !== "failed").length,
    successRate: passed / total,
    completionRate: completed.length / total,
    violations,
    successfulTools: tools.filter((t) => t.success).length,
    failedTools: tools.filter((t) => !t.success).length,
    toolsPerAttempt: mean(rows.map((r) => calls(r).length)),
    toolsPerCompletion: mean(completed.map((r) => calls(r).length)),
    meanMs: mean(times),
    medianMs: mean(times.slice(Math.floor((times.length - 1) / 2), Math.floor(times.length / 2) + 1)),
    p95Ms: times[Math.ceil(times.length * 0.95) - 1] ?? null,
    firstResponseMs: mean(completed.flatMap((r) => r.turns[0]?.firstResponseMs ?? [])),
    meanModelMs: mean(rows.flatMap((r) => r.turns.flatMap((t) => t.modelMs ?? []))),
    ...tokens,
    usdPerPass: passed && tokens.usd !== null ? tokens.usd / passed : null,
    observed: measured.length
      ? { ...observed, usdPerPass: passed && observed.usd !== null ? observed.usd / passed : null }
      : null,
  };
}
