import { filters } from "@/schemas/commerce";
import { catalog } from "@/server/commerce/catalog";
import { commerce, read } from "@/server/commerce/http";

export function POST(req: Request) {
  return commerce(req, async id => catalog(id, "recommendations", await read(req, filters)));
}
