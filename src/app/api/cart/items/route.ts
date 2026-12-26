import { add } from "@/schemas/commerce";
import { mutateCart } from "@/server/commerce/cart";
import { commerce, read } from "@/server/commerce/http";

export function POST(req: Request) {
  return commerce(req, async id => mutateCart(id, { action: "add", input: await read(req, add) }));
}
