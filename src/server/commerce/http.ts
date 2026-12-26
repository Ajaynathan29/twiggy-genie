import { z } from "zod";
import { body, json, route } from "../auth/http";
import { sessionUser } from "../auth/session";
import { authenticateMcp } from "../auth/tokens";
import { CommerceError } from "./errors";

function reject(error: CommerceError) {
  return json({ success: false, error: { code: error.code, message: error.message,
    retryable: error.code === "CART_VERSION_CONFLICT" || error.status >= 500 } }, error.status);
}

export async function commerceUser(req: Request) {
  return req.headers.has("authorization") ? (await authenticateMcp(req.headers))?.userId :
    await sessionUser(req.headers);
}

export async function commerce(req: Request, run: (userId: string) => Promise<unknown>) {
  const response = await route(req, async () => {
    try {
      // An invalid bearer header must never fall back to a cookie.
      const id = await commerceUser(req);
      if (!id) throw new CommerceError("UNAUTHENTICATED", 401);
      const data = await run(id);
      return data instanceof Response ? data : json({ success: true, data });
    } catch (error) {
      if (error instanceof CommerceError) return reject(error);
      if (error instanceof z.ZodError) {
        const quantity = error.issues.some(i => i.path.includes("quantity"));
        return reject(new CommerceError(quantity ? "INVALID_QUANTITY" : "INVALID_INPUT", 400));
      }
      if (error instanceof Response) return reject(new CommerceError("INVALID_INPUT", error.status));
      return reject(new CommerceError("INTERNAL_ERROR", 500));
    }
  });
  if (response.status === 403) return reject(new CommerceError("FORBIDDEN", 403));
  if (response.status === 500) return reject(new CommerceError("INTERNAL_ERROR", 500));
  return response;
}

export async function read<T>(req: Request, schema: z.ZodType<T>) {
  return schema.parse(await body(req, z.unknown()));
}
