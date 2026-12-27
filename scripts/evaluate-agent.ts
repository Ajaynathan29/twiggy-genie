import { readFileSync } from "node:fs";
import { z } from "zod";
import { collect, directory, suiteFor } from "../evals/runner";
import { report } from "../evals/reporting";

async function main() {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === "report") {
    const source = z.enum(["official", "smoke", "high", "injection", "rerun"]).parse(args[0] ?? "official");
    const run = JSON.parse(readFileSync(directory + source + ".json", "utf8"));
    report(run, source === "official" ? "latest" : source, suiteFor(source));
    return;
  }
  z.enum(["official", "smoke", "high", "injection"]).parse(mode);
  let limit = 40,
    resume = false;
  const ids: number[] = [];
  const id = z.coerce.number().int().min(1).max(40);
  while (args.length) {
    const arg = args.shift();
    if (arg === "--limit") limit = id.parse(args.shift());
    else if (arg === "--resume") resume = true;
    else if (arg === "--rerun" && mode === "official")
      ids.push(
        ...args
          .shift()!
          .split(",")
          .map((v) => id.parse(v)),
      );
    else throw Error("Unknown argument");
  }
  const suite = suiteFor(mode);
  const name = ids.length ? "rerun" : mode;
  const run = await collect(name, limit, resume, ids);
  report(run, name === "official" ? "latest" : name, suite);
  if (run.rows.some((r) => r.fault)) process.exitCode = 1;
}
main().catch((e) => {
  console.error("Evaluation failed", e instanceof Error ? e.name : "error");
  process.exitCode = 1;
});
