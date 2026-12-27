import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { connection } from "next/server";
import { authenticateMcp } from "../auth/tokens";
import { trustedOrigin } from "../auth/session";
import { createServer } from "./server";
import { browserIdentity, verifyBrowserCredential } from "../agent/credential";

const noStore = { "Cache-Control": "private, no-store" };
function reject(status: number, message: string, extra: Record<string, string> = {}) {
  return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32000, message } },
    { status, headers: { ...noStore, ...extra } });
}

export async function handleMcp(req: Request) {
  await connection();
  try {
    const origin = req.headers.get("origin");
    if (origin !== null && origin !== trustedOrigin()) return reject(403, "Untrusted origin");
    const browser = verifyBrowserCredential(req.headers);
    const identity = browser ? await browserIdentity(browser) : await authenticateMcp(req.headers);
    if (!identity) return reject(401, "Bearer credential required", { "WWW-Authenticate": 'Bearer realm="twiggy-genie"' });
    if (!identity.profile) return reject(403, "PROFILE_REQUIRED");
    if (req.method !== "POST") return reject(405, "Method not allowed", { Allow: "POST" });

    const server = createServer({ userId: identity.userId, city: identity.profile.city,
      channel: browser ? "browser" : "external" });
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 65536,
    });
    try {
      await server.connect(transport);
      const result = await transport.handleRequest(req);
      const headers = new Headers(result.headers);
      headers.set("Cache-Control", noStore["Cache-Control"]);
      return new Response(result.body, { status: result.status, headers });
    } finally {
      await server.close();
    }
  } catch {
    return reject(500, "MCP request failed");
  }
}
