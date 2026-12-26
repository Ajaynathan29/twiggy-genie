import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "../db";
import { accessTokens, issuanceLimit, profiles, user } from "../db/identity";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export function createToken(userId: string) {
  const ttl = Number(process.env.MCP_TOKEN_TTL_SECONDS ?? 86400);
  if (!Number.isInteger(ttl) || ttl < 60 || ttl > 2592000) throw new Error("Invalid token TTL");
  const token = randomBytes(32).toString("base64url");
  const record = {
    id: randomUUID(), userId, tokenHash: digest(token), scope: "mcp",
    expiresAt: new Date(Date.now() + ttl * 1000),
  };
  return { token, record };
}

export function bearerDigest(headers: Headers) {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(headers.get("authorization") ?? "");
  return match ? digest(match[1]) : null;
}

export const profileFields = {
  city: profiles.city, address: profiles.address, latitude: profiles.latitude,
  longitude: profiles.longitude, diet: profiles.diet, allergens: profiles.allergens,
  default_budget_paise: profiles.default_budget_paise,
};

export async function authenticateMcp(headers: Headers) {
  const hash = bearerDigest(headers);
  if (!hash) return null;
  const [identity] = await getDb().select({
    userId: user.id, isEvaluation: user.isEvaluation, profile: profileFields,
  }).from(accessTokens).innerJoin(user, eq(user.id, accessTokens.userId))
    .leftJoin(profiles, eq(user.id, profiles.userId))
    .where(and(eq(accessTokens.tokenHash, hash), eq(accessTokens.scope, "mcp"),
      isNull(accessTokens.revokedAt), sql`${accessTokens.expiresAt} > now()`));
  return identity ?? null;
}

export async function revokeToken(userId: string, id: string) {
  const rows = await getDb().update(accessTokens).set({ revokedAt: new Date() })
    .where(and(eq(accessTokens.id, id), eq(accessTokens.userId, userId), isNull(accessTokens.revokedAt)))
    .returning({ id: accessTokens.id });
  return rows.length === 1;
}

// One bounded row per public operation, independent of client-supplied IP headers.
export async function allowEvaluation() {
  const minute = sql<Date>`date_trunc('minute', now())`;
  const reset = sql`${issuanceLimit.window} < ${minute}`;
  const result = await getDb().insert(issuanceLimit)
    .values({ key: "eval", window: minute, count: 1 })
    .onConflictDoUpdate({
      target: issuanceLimit.key,
      set: { window: minute, count: sql`case when ${reset} then 1 else ${issuanceLimit.count} + 1 end` },
      setWhere: sql`${reset} or ${issuanceLimit.count} < 240`,
    }).returning({ count: issuanceLimit.count });
  return result.length === 1;
}

export async function issueEvaluation(profile: Omit<typeof profiles.$inferInsert, "userId" | "createdAt" | "updatedAt">) {
  const id = randomUUID();
  const { token, record } = createToken(id);
  const db = getDb();
  await db.batch([
    db.insert(user).values({ id, name: "Evaluator", email: id + "@eval.invalid", isEvaluation: true }),
    db.insert(profiles).values({ userId: id, ...profile }),
    db.insert(accessTokens).values(record),
  ]);
  return { token };
}
