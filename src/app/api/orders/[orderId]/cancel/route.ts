import { z } from "zod";
import { commerce, read } from "@/server/commerce/http";
import { cancelOrder } from "@/server/commerce/tracking";

export function POST(req: Request, ctx: RouteContext<"/api/orders/[orderId]/cancel">) {
  return commerce(req, async userId => {
    if (req.body) await read(req, z.strictObject({}));
    return cancelOrder(userId, (await ctx.params).orderId);
  });
}
