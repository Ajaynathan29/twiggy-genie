import type { Actor } from "../../schemas/orders";
import { commerce } from "./http";

export function checkoutRoute(req: Request, handle: (actor: Actor) => Promise<unknown>) {
  return commerce(req, userId => handle({ userId,
    channel: req.headers.has("authorization") ? "external" : "browser" }));
}
