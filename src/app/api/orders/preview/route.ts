import { previewInput } from "@/schemas/orders";
import { previewOrder } from "@/server/commerce/checkout";
import { checkoutRoute } from "@/server/commerce/order-http";
import { read } from "@/server/commerce/http";

export function POST(req: Request) {
  return checkoutRoute(req, async actor => previewOrder(actor, req.body ? await read(req, previewInput) : {}));
}
