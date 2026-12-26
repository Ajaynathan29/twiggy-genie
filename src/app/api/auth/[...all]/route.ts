import { toNextJsHandler } from "better-auth/next-js";
import { z } from "zod";
import { auth } from "@/server/auth/session";
import { body, failure, json, route } from "@/server/auth/http";

const login = z.strictObject({
  email: z.email().max(254).refine(s => !s.toLowerCase().endsWith("@eval.invalid")),
  password: z.string().min(1).max(128),
});
const register = login.extend({ name: z.string().trim().min(1).max(100) });

function handle(req: Request) {
  return route(req, async () => {
    const path = new URL(req.url).pathname;
    const handlers = toNextJsHandler(auth());
    let result: Response;
    if (req.method === "GET" && path === "/api/auth/get-session") {
      result = await handlers.GET(req);
    } else if (req.method === "POST") {
      const schema = path === "/api/auth/sign-up/email" ? register :
        path === "/api/auth/sign-in/email" ? login :
        path === "/api/auth/sign-out" ? z.strictObject({}) : null;
      if (!schema) return failure("not_found", 404);
      const data = path.endsWith("/sign-out") && !req.body ? {} : await body(req, schema);
      const headers = new Headers(req.headers);
      headers.delete("content-length");
      headers.set("content-type", "application/json");
      result = await handlers.POST(new Request(req.url, { method: "POST", headers, body: JSON.stringify(data) }));
    } else return failure("not_found", 404);

    // Forward cookies but never serialize Better Auth's raw session or token.
    const data = result.ok ? await result.json() : null;
    const response = !result.ok ? failure("auth_failed", result.status) :
      path.endsWith("/sign-out") ? json({ success: true }) :
      !data ? json(null) : json({
        user: { id: data.user.id, name: data.user.name, email: data.user.email },
        ...(data.session && { session: { expiresAt: data.session.expiresAt } }),
      });
    for (const cookie of result.headers.getSetCookie()) response.headers.append("Set-Cookie", cookie);
    return response;
  });
}

export const GET = handle;
export const POST = handle;
