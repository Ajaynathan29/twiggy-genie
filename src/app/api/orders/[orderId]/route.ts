import { commerce } from "@/server/commerce/http";
import { trackOrder } from "@/server/commerce/tracking";

export function GET(req: Request, ctx: RouteContext<"/api/orders/[orderId]">) {
  return commerce(req, async userId => trackOrder(userId, (await ctx.params).orderId));
}
