import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { profiles } from "@/server/db/identity";
import { body, json, protectedRoute } from "@/server/auth/http";
import { profileInput } from "@/server/auth/validation";
import { profileFields } from "@/server/auth/tokens";

export function GET(req: Request) {
  return protectedRoute(req, async id => {
    const [profile] = await getDb().select(profileFields).from(profiles).where(eq(profiles.userId, id));
    return json({ profile: profile ?? null });
  });
}

export function PUT(req: Request) {
  return protectedRoute(req, async id => {
    const data = await body(req, profileInput);
    const [profile] = await getDb().insert(profiles).values({ userId: id, ...data })
      .onConflictDoUpdate({ target: profiles.userId, set: { ...data, updatedAt: new Date() } })
      .returning(profileFields);
    return json({ profile });
  });
}
