import { queryFilters } from "@/schemas/commerce";
import { catalog } from "@/server/commerce/catalog";
import { commerce } from "@/server/commerce/http";

export function GET(req: Request) {
  return commerce(req, id => catalog(id, "restaurants", queryFilters(req.url)));
}
