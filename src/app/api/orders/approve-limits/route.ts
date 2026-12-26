import { limitConsent } from "@/schemas/orders";
import { approveLimits } from "@/server/commerce/checkout";
import { checkoutRoute } from "@/server/commerce/order-http";
import { read } from "@/server/commerce/http";

export function POST(req: Request) {
  return checkoutRoute(req, async actor => approveLimits(actor, await read(req, limitConsent)));
}
