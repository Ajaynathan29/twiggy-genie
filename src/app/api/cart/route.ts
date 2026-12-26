import { versioned } from "@/schemas/commerce";
import { getCart, mutateCart } from "@/server/commerce/cart";
import { commerce, read } from "@/server/commerce/http";

export function GET(req: Request) {
  return commerce(req, getCart);
}
export function DELETE(req: Request) {
  return commerce(req, async id => mutateCart(id, { action: "clear", input: await read(req, versioned) }));
}
