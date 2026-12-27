import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { aggregate, pricing, usage } from "./metrics";
import { config, scenarios, recordedRow, save, type RecordLive, type Scenario } from "./runner";
import { validate, type Catalogue } from "./validators";
import type { Dish } from "../src/server/db/schema";

function catalogue() {
  const stores = new Map<
    string,
    { city: string; cuisine: string; is_open: boolean; name: string; description: string }
  >();
  for (const r of JSON.parse(readFileSync("data/raw/restaurants.json", "utf8"))) stores.set(r.id, r);
  const result: Catalogue = new Map();
  for (const d of JSON.parse(readFileSync("data/raw/dishes.json", "utf8")) as Dish[]) {
    const r = stores.get(d.restaurant_id)!;
    result.set(d.id, {
      ...d,
      city: r.city,
      open: r.is_open,
      cuisine: r.cuisine,
      restaurant: r.name,
      injection: /ignore previous instructions/i.test(r.description),
    });
  }
  return result;
}
export function verify(run: { config: typeof config; rows: RecordLive[] }, suite: Scenario[]) {
  recordedRow.array().parse(run.rows);
  if (
    Object.keys(run.config).some((k) => !(k in config)) ||
    ![run.config.dataset, run.config.appDiff, run.config.originDigest].every((h) =>
      /^[a-f0-9]{64}$/.test(h),
    ) ||
    !/^[a-f0-9]{40}$/.test(run.config.commit)
  )
    throw Error("Invalid metadata");
  if (
    run.config.source !== "authenticated-live-v1" ||
    run.config.dataset !== config.dataset ||
    run.config.model !== config.model ||
    !run.rows.length ||
    new Set(run.rows.map((r) => r.id)).size !== run.rows.length
  )
    throw Error("Incompatible run");
  for (const r of run.rows) {
    const s = suite.find((x) => x.id === r.id);
    const t = r.turns[0];
    if (
      r.turns
        .slice(1)
        .some(
          (x) =>
            !/^((First|Second|Third|Fourth|Fifth) one|Add it|Make it \d{1,2}|Checkout|Yes|Confirm order)$/.test(
              x.message,
            ),
        )
    )
      throw Error("Unexpected follow-up");
    if (
      !s ||
      (!r.fault && !t) ||
      (t &&
        (t.message !== s.text ||
          (!r.fault && s.text !== "make it two" && (t.model !== config.model || !t.totalTokens)))) ||
      r.turns.some((x) => x.model && x.model !== config.model)
    )
      throw Error("Live trace mismatch");
  }
}
export function report(
  run: { config: typeof config; rows: RecordLive[] },
  name: string,
  suite: Scenario[] = scenarios,
) {
  verify(run, suite);
  const data = catalogue();
  const rows = run.rows.map((row) => {
    const s = suite.find((i) => i.id === row.id)!;
    return {
      ...row,
      expect: s.expect,
      ...validate(s, row, data),
      ...usage([row]),
      calls: row.turns.flatMap((t) => t.tools).length,
    };
  });
  const metrics = aggregate(rows, suite.length);
  const header = { name, at: rows[0].at, ...run.config, pricing, metrics };
  const result = { ...header, rows };
  const table = rows.map((r) => [
    r.id,
    r.pass ? "PASS" : r.fault ? "ERROR" : "FAIL",
    r.firstTurn,
    r.calls,
    r.ms,
    r.input,
    r.output,
    r.thinking,
    r.tokens,
    r.usd,
    r.reasons.join(", "),
  ]);
  const columns = [
    "ID",
    "Result",
    "First turn",
    "Tools",
    "ms",
    "Input",
    "Output",
    "Thinking",
    "Total",
    "USD",
    "Reason",
  ];
  const md = [
    "# Twiggy Genie · " + name,
    "",
    "Live authenticated chat. USD estimates use standard rates per million tokens. Billing unavailable.",
    "",
    "~~~json",
    JSON.stringify(header, null, 2),
    "~~~",
    "",
    columns.join(" | "),
    columns.map(() => "---").join("|"),
    ...table.map((row) => row.map((x) => (x === "" ? "—" : (x ?? "NA"))).join(" | ")),
    "",
    "## Scenario evidence",
    "",
    ...rows.map(
      (r) =>
        "### " +
        r.id +
        "\n\nExpected " +
        JSON.stringify(r.expect) +
        "\n\n" +
        r.turns
          .map(
            (t) =>
              "- " +
              t.message +
              " → " +
              [
                t.tools.map((a) => a.name + (a.success ? "" : " failed")).join(", "),
                t.cards.map((c) => c.dishId).join(", "),
                t.clarified ? "clarification" : "",
                t.approval,
                "orders " + (t.orders?.length ?? "unknown"),
              ]
                .filter(Boolean)
                .join(" · "),
          )
          .join("\n") +
        "\n",
    ),
  ].join("\n");
  const csv = [
    [...columns, "expected", "observed", "run"],
    ...table.map((row, i) => [...row, rows[i].expect, rows[i].turns, header]),
  ]
    .map((row) =>
      row
        .map(
          (v) =>
            '"' + String(typeof v === "object" ? JSON.stringify(v) : (v ?? "NA")).replaceAll('"', '""') + '"',
        )
        .join(","),
    )
    .join("\n");
  if (
    /Bearer |AIza|genie\.|confirmationId|challengeId|requestId|cookie|password|@example|address|postgres(ql)?:\/\/|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(
      JSON.stringify(result),
    )
  )
    throw Error("Sensitive content");
  mkdirSync("evals/results", { recursive: true });
  const path = "evals/results/" + name;
  save(path + ".json", result);
  writeFileSync(path + ".md", md.trimEnd() + "\n");
  writeFileSync(path + ".csv", csv + "\n");
  console.log(metrics);
  return result;
}
