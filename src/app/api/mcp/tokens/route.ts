import { z } from "zod";
import { getDb } from "@/server/db";
import { accessTokens } from "@/server/db/identity";
import { body, failure, json, protectedRoute } from "@/server/auth/http";
import { createToken, revokeToken } from "@/server/auth/tokens";

export function POST(req: Request) {
  return protectedRoute(req, async id => {
    if (req.body) await body(req, z.strictObject({}));
    const { token, record } = createToken(id);
    await getDb().insert(accessTokens).values(record);
    return json({ id: record.id, token, expiresAt: record.expiresAt }, 201);
  });
}

export function DELETE(req: Request) {
  return protectedRoute(req, async userId => {
    const { id } = await body(req, z.strictObject({ id: z.uuid() }));
    return await revokeToken(userId, id) ? json({ revoked: true }) : failure("not_found", 404);
  });
}
