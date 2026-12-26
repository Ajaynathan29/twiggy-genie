import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb } from "../db";
import { user, session, account, verification } from "../db/identity";

export function trustedOrigin() {
  const url = new URL(process.env.BETTER_AUTH_URL ?? "");
  if (url.protocol !== "https:" && !(process.env.NODE_ENV !== "production" &&
      url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new Error("Set a secure BETTER_AUTH_URL");
  }
  return url.origin;
}

function configure() {
  const baseURL = trustedOrigin();
  if (!process.env.BETTER_AUTH_SECRET?.trim()) throw new Error("Missing auth secret");
  return betterAuth({
    baseURL, trustedOrigins: [baseURL],
    secret: process.env.BETTER_AUTH_SECRET,
    logger: { disabled: true },
    database: drizzleAdapter(getDb(), { provider: "pg", schema: { user, session, account, verification } }),
    emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128 },
    session: { expiresIn: 604800, disableSessionRefresh: true, cookieCache: { enabled: false } },
    advanced: {
      useSecureCookies: baseURL.startsWith("https:"),
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
    },
    rateLimit: { enabled: true, window: 60, max: 120 },
  });
}

let instance: ReturnType<typeof configure> | undefined;
export function auth() {
  return instance ??= configure();
}

export async function sessionUser(headers: Headers) {
  const result = await auth().api.getSession({ headers });
  return result?.user.id ?? null;
}
