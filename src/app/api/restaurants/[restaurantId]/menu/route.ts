import { queryFilters } from "@/schemas/commerce";
import { catalog } from "@/server/commerce/catalog";
import { commerce } from "@/server/commerce/http";

export function GET(req: Request, ctx: RouteContext<"/api/restaurants/[restaurantId]/menu">) {
  return commerce(req, async id => catalog(id, "menu", queryFilters(req.url), (await ctx.params).restaurantId));
}
