import { connection } from "next/server";
import type { ZodType } from "zod";
import { sessionUser, trustedOrigin } from "./session";

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
export const failure = (code: string, status: number) => json({ error: { code } }, status);

export async function route(req: Request, run: () => Promise<Response>) {
  await connection();
  try {
    const origin = req.headers.get("origin");
    if ((origin !== null && origin !== trustedOrigin()) || req.headers.get("sec-fetch-site") === "cross-site")
      return failure("untrusted_origin", 403);
    return await run();
  } catch (error) {
    if (error instanceof Response) return error;
    return failure("internal_error", 500);
  }
}

export function protectedRoute(req: Request, run: (id: string) => Promise<Response>) {
  return route(req, async () => {
    const id = await sessionUser(req.headers);
    return id ? run(id) : failure("unauthorized", 401);
  });
}

export async function body<T>(req: Request, schema: ZodType<T>): Promise<T> {
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    throw failure("json_required", 415);
  if (!req.body) throw failure("invalid_body", 400);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 8192) {
      void reader.cancel().catch(() => {});
      throw failure("body_too_large", 413);
    }
    chunks.push(value);
  }
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw failure("invalid_json", 400);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw failure("invalid_input", 400);
  return parsed.data;
}
