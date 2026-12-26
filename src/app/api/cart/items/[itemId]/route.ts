import { add, change, itemId, versioned } from "@/schemas/commerce";
import { mutateCart } from "@/server/commerce/cart";
import { commerce, read } from "@/server/commerce/http";

type Context = RouteContext<"/api/cart/items/[itemId]">;
const key = async (ctx: Context) => itemId.parse((await ctx.params).itemId);

export function PATCH(req: Request, ctx: Context) {
  return commerce(req, async id => mutateCart(id, { action: "update", id: await key(ctx), input: await read(req, change) }));
}

export function PUT(req: Request, ctx: Context) {
  return commerce(req, async id => mutateCart(id, { action: "replace", id: await key(ctx), input: await read(req, add) }));
}

export function DELETE(req: Request, ctx: Context) {
  return commerce(req, async id => mutateCart(id, { action: "remove", id: await key(ctx), input: await read(req, versioned) }));
}
