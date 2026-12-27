import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { profiles } from "../db/identity";

function sign(payload: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret?.trim()) throw new Error("Missing signing key");
  return createHmac("sha256", secret)
    .update("genie:mcp:browser:v1:" + payload)
    .digest("base64url");
}

export function issueBrowserCredential(userId: string) {
  const payload = Buffer.from(JSON.stringify([userId, Date.now() + 90000])).toString("base64url");
  return "Bearer genie." + payload + "." + sign(payload);
}

export function verifyBrowserCredential(headers: Headers) {
  const match = /^Bearer genie\.([\w-]{1,512})\.([\w-]{43})$/.exec(headers.get("authorization") ?? "");
  if (!match || !timingSafeEqual(Buffer.from(sign(match[1])), Buffer.from(match[2]))) return null;
  const [id, expires] = JSON.parse(Buffer.from(match[1], "base64url").toString());
  return typeof id === "string" && expires > Date.now() ? id : null;
}

export async function browserIdentity(userId: string) {
  const [profile] = await getDb()
    .select({ city: profiles.city })
    .from(profiles)
    .where(eq(profiles.userId, userId));
  return { userId, profile };
}
