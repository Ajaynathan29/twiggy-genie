import { body, failure, json, route } from "@/server/auth/http";
import { allowEvaluation, issueEvaluation } from "@/server/auth/tokens";
import { evaluationInput } from "@/server/auth/validation";

export function POST(req: Request) {
  return route(req, async () => {
    const profile = await body(req, evaluationInput);
    if (!await allowEvaluation()) return failure("rate_limited", 429);
    return json(await issueEvaluation(profile));
  });
}
