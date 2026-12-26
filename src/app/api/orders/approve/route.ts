import { consent } from "@/schemas/orders";
import { approveOrder } from "@/server/commerce/checkout";
import { checkoutRoute } from "@/server/commerce/order-http";
import { read } from "@/server/commerce/http";

export function POST(req: Request) {
  return checkoutRoute(req, async actor => approveOrder(actor, await read(req, consent)));
}
