import { failure, json, route } from "@/server/auth/http";
import { authenticateMcp } from "@/server/auth/tokens";

export function GET(req: Request) {
  return route(req, async () => {
    const identity = await authenticateMcp(req.headers);
    return identity ? json(identity) : failure("unauthorized", 401);
  });
}
