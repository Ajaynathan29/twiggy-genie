import { randomBytes, randomUUID } from "node:crypto";
import { config } from "dotenv";
import { and, eq } from "drizzle-orm";
import { getDb } from "../src/server/db";
import { accessTokens, session } from "../src/server/db/identity";
import { bearerDigest } from "../src/server/auth/tokens";

config({ path: ".env.local", quiet: true });
const origin = "http://localhost:3000";
let step = "";
function check(ok: unknown, label: string) {
  if (!ok) throw new Error(label);
}
async function call(path: string, status = 200, data?: unknown, cookie = "", bearer = "",
  method = data === undefined ? "GET" : "POST", source = origin) {
  step = method + " " + path;
  const response = await fetch(origin + "/api/" + path, {
    method, redirect: "error",
    headers: { origin: source, "content-type": "application/json", ...(cookie && { cookie }),
      ...(bearer && { authorization: "Bearer " + bearer }) },
    body: JSON.stringify(data),
  });
  step += " expected " + status + " got " + response.status;
  check(response.status === status, "status");
  check(response.headers.get("cache-control")?.includes("no-store"), "cache");
  const result = await response.json();
  check(!/password|secret|tokenHash|token_hash|ipAddress|userAgent/i.test(JSON.stringify(result)), "redaction");
  if (!["eval/token", "mcp/tokens"].includes(path)) check(!JSON.stringify(result).includes('"token"'), "token leakage");
  return { result, cookie: response.headers.getSetCookie().map(c => c.split(";")[0]).join("; ") };
}

async function main() {
  const db = getDb();
  const credentials = () => ({ email: randomUUID() + "@example.invalid", password: randomBytes(30).toString("hex") });
  const a = credentials();
  const first = await call("auth/sign-up/email", 200, { ...a, name: "Test A" });
  const id = first.result.user.id;
  check(first.cookie, "signup cookie");
  await call("auth/sign-out", 200, {}, first.cookie);
  await call("profile", 401, undefined, first.cookie);
  await call("auth/sign-in/email", 401, { ...a, password: "incorrect-password" });
  const { cookie } = await call("auth/sign-in/email", 200, a);
  const current = await call("auth/get-session", 200, undefined, cookie);
  check(current.result.user.id === id && current.result.session.expiresAt, "session");
  console.log("PASS registration, login, invalid password, session and logout");
  const second = await call("auth/sign-up/email", 200, { ...credentials(), name: "Test B" });
  const prefs = { diet: "veg", city: "Chennai", allergens: ["peanut"] };
  const profile = { ...prefs, latitude: 13, longitude: 80, address: "Test location", default_budget_paise: 5200 };
  await call("profile", 403, profile, cookie, "", "PUT", "https://other.invalid");
  await call("profile", 400, { ...profile, userId: second.result.user.id }, cookie, "", "PUT");
  await call("profile", 200, profile, cookie, "", "PUT");
  await call("profile", 200, { ...profile, diet: "jain" }, cookie, "", "PUT");
  check((await call("profile", 200, undefined, cookie)).result.profile.diet === "jain", "update");
  check((await call("profile", 200, undefined, second.cookie)).result.profile === null, "isolation");
  console.log("PASS profile create, update, read, isolation, origin and mass assignment");
  const identity = "mcp/identity";
  await call(identity, 401, undefined, cookie);
  await call(identity, 401, undefined, "", "malformed");
  await call(identity, 401, undefined, "", randomBytes(32).toString("base64url"));
  const issued = (await call("mcp/tokens", 201, {}, cookie)).result;
  await call("mcp/tokens", 404, { id: issued.id }, second.cookie, "", "DELETE");
  check((await call(identity, 200, undefined, "", issued.token)).result.userId === id, "ownership");
  await call("mcp/tokens", 200, { id: issued.id }, cookie, "", "DELETE");
  await call(identity, 401, undefined, "", issued.token);
  console.log("PASS bearer validation, ownership and revocation");
  const evaluation = { ...prefs, budget: 500 };
  await call("eval/token", 400, { ...evaluation, diet: "invalid" });
  await call("eval/token", 413, { ...evaluation, city: "x".repeat(9000) });
  const ids = new Set([id, second.result.user.id]);
  for (const diet of ["veg", "veg", "eggetarian", "nonveg", "jain"]) {
    const { result } = await call("eval/token", 200, { ...evaluation, diet });
    check(Object.keys(result).join() === "token" && typeof result.token === "string", "contract");
    const resolved = (await call(identity, 200, undefined, "", result.token)).result;
    check(resolved.isEvaluation && !ids.has(resolved.userId) && resolved.profile.diet === diet &&
      resolved.profile.default_budget_paise === 50000 && resolved.profile.city === prefs.city &&
      resolved.profile.allergens.join() === "peanut", "evaluation isolation");
    ids.add(resolved.userId);
    await call("profile", 401, undefined, "", result.token);
    const hash = bearerDigest(new Headers({ authorization: "Bearer " + result.token }));
    await db.update(accessTokens).set({ expiresAt: new Date(0) }).where(and(
      eq(accessTokens.userId, resolved.userId), eq(accessTokens.tokenHash, hash!)));
    await call(identity, 401, undefined, "", result.token);
  }
  console.log("PASS exact evaluation contract, five isolated identities, four diets, expiry, size and validation");
  await call("auth/sign-out", 200, {}, cookie);
  check((await call("auth/get-session", 200, undefined, cookie)).result === null, "logout");
  await db.update(session).set({ expiresAt: new Date(0) }).where(eq(session.userId, second.result.user.id));
  await call("profile", 401, undefined, second.cookie);
  console.log("PASS session expiration and invalidation");
}
main().catch(() => {
  console.error("Live verification failed at", step);
  process.exitCode = 1;
});
