import { and, desc, eq, sql, count } from "drizzle-orm";
import type { Chat, Context } from "../../schemas/chat";
import { getDb } from "../db";
import { conversations, turns, profiles } from "../db/schema";
import { transaction } from "../commerce/cart";

const owned = (userId: string, id: string) => and(eq(conversations.id, id), eq(conversations.userId, userId));
export class ChatConflict extends Error {
  constructor(
    public status: number,
    code: string,
  ) {
    super(code);
  }
}

// Reserve before model or tool I/O. A stale lease never replays a previous approval.
export function begin(userId: string, input: Chat) {
  return transaction(async (tx) => {
    const [profile] = await tx
      .select({ id: profiles.userId })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .for("update");
    if (!profile) throw new ChatConflict(409, "PROFILE_REQUIRED");
    const [recent] = await tx
      .select({ n: count() })
      .from(turns)
      .where(and(eq(turns.userId, userId), sql`${turns.createdAt} > now() - interval '1 minute'`));
    if (recent.n >= 20) throw new ChatConflict(429, "RATE_LIMIT");
    const [row] = input.conversationId
      ? await tx.select().from(conversations).where(owned(userId, input.conversationId)).for("update")
      : await tx.insert(conversations).values({ userId }).returning();
    if (!row) throw new ChatConflict(404, "NOT_FOUND");
    if (row.active && Date.now() - row.updatedAt.getTime() < 90000) throw new ChatConflict(409, "BUSY");
    const [turn] = await tx
      .insert(turns)
      .values({
        userId,
        conversationId: row.id,
        clientId: input.clientMessageId,
        message:
          input.message ??
          (input.control
            ? input.control.action === "cancel"
              ? "Cancel my order"
              : input.control.action === "add"
                ? "Add this dish"
                : input.control.quantity
                  ? "Set quantity to " + input.control.quantity
                  : "Remove item"
            : (input.button?.approve ? "Approve " : "Reject ") + input.button?.kind),
      })
      .onConflictDoNothing()
      .returning({ id: turns.id });
    if (!turn) throw new ChatConflict(409, "DUPLICATE");
    const context = row.context as Context;
    await tx
      .update(conversations)
      .set({ active: turn.id, updatedAt: new Date(), context: { ...context, pending: undefined } })
      .where(owned(userId, row.id));
    return { id: row.id, userId, turnId: turn.id, context };
  });
}

export function finish(job: Awaited<ReturnType<typeof begin>>, reply: string) {
  return transaction(async (tx) => {
    const saved = await tx
      .update(conversations)
      .set({ context: job.context, active: null, updatedAt: new Date() })
      .where(and(owned(job.userId, job.id), eq(conversations.active, job.turnId)))
      .returning({ id: conversations.id });
    if (!saved.length) throw new ChatConflict(409, "STALE");
    await tx.update(turns).set({ reply }).where(eq(turns.id, job.turnId));
  });
}

export function restrictions({ filters }: Context) {
  if (!filters) return {};
  const { diet, allergens, budget, maxEtaMinutes, maxPrice } = filters;
  return { diet, allergens, budget, maxEtaMinutes, maxPrice };
}
export async function history(userId: string, id?: string) {
  const db = getDb();
  if (!id)
    return db
      .select({
        id: conversations.id,
        updatedAt: conversations.updatedAt,
        title: sql<string>`(select left(t.message, 72) from chat_turns t where t.conversation_id = conversations.id and t.user_id = conversations.user_id order by t.created_at limit 1)`,
      })
      .from(conversations)
      .where(eq(conversations.userId, userId))
      .orderBy(desc(conversations.updatedAt))
      .limit(30);
  const [row] = await db.select().from(conversations).where(owned(userId, id));
  if (!row) return null;
  const { pending, state, cards, orderId } = row.context as Context;
  const preview = pending?.preview && {
    ...pending.preview,
    confirmationId: undefined,
    nextAction: undefined,
  };
  const recent = await db
    .select({
      clientMessageId: turns.clientId,
      message: turns.message,
      reply: turns.reply,
      at: turns.createdAt,
    })
    .from(turns)
    .where(and(eq(turns.userId, userId), eq(turns.conversationId, id)))
    .orderBy(desc(turns.createdAt))
    .limit(30);
  return {
    id,
    state,
    cards,
    preview,
    orderId,
    busy: !!row.active,
    restrictions: restrictions(row.context as Context),
    turns: recent.reverse(),
    approval: pending && {
      kind: pending.kind,
      requestId: pending.requestId,
      expiresAt: pending.preview?.expiresAt,
    },
  };
}
