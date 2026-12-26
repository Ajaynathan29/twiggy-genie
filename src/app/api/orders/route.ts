import { z } from "zod";
import { placement } from "@/schemas/orders";
import { checkoutRoute } from "@/server/commerce/order-http";
import { commerce, read } from "@/server/commerce/http";
import { placeOrder } from "@/server/commerce/checkout";
import { listOrders } from "@/server/commerce/tracking";
import { CommerceError } from "@/server/commerce/errors";

export function POST(req: Request) {
  return checkoutRoute(req, async actor => {
    if (!req.body) throw new CommerceError("CONFIRMATION_REQUIRED", 400);
    const data = await read(req, placement.partial({ confirmationId: true }));
    if (!data.confirmationId) throw new CommerceError("CONFIRMATION_REQUIRED", 400);
    return placeOrder(actor, { ...data, confirmationId: data.confirmationId });
  });
}

export function GET(req: Request) {
  return commerce(req, id => {
    const params = z.strictObject({ page: z.coerce.number().int().min(1).max(10000).optional() })
      .parse(Object.fromEntries(new URL(req.url).searchParams));
    return listOrders(id, params.page);
  });
}
