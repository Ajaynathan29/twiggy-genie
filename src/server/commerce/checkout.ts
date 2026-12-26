import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { restrictions } from "../../schemas/commerce";
import { consent, limitConsent, placement, previewInput, proposal,
  type Actor, type Preview, type Proposal } from "../../schemas/orders";
import { carts, cartItems, confirmations, dishes, orderEvents, orderItems,
  orders, profiles, restaurants } from "../db/schema";
import { invalidatePreviews, transaction, type Tx } from "./cart";
import { restaurantFields } from "./catalog";
import { approvalStep, checkActive, compareQuote, quote, seconds, type Snapshot } from "./checkout-policy";
import { CommerceError } from "./errors";

type Confirmation = typeof confirmations.$inferSelect;
type Cart = typeof carts.$inferSelect;
const invalid = () => new CommerceError("INVALID_CONFIRMATION", 404);

async function lockOwner(tx: Tx, userId: string, allowEmpty = false) {
  const [profile] = await tx.select().from(profiles).where(eq(profiles.userId, userId)).for("update");
  if (!profile) throw new CommerceError("PROFILE_REQUIRED", 409);
  const [existing] = await tx.select().from(carts).where(eq(carts.userId, userId)).for("update");
  if (existing) return { profile, cart: existing };
  if (!allowEmpty) throw new CommerceError("EMPTY_CART", 409);
  const [cart] = await tx.insert(carts).values({ userId }).returning();
  return { profile, cart };
}

async function currentQuote(tx: Tx, cart: Cart, profile: typeof profiles.$inferSelect,
  request: Preview, operation: Proposal | null) {
  const lines = await tx.select({ id: cartItems.id, dishId: cartItems.dishId, quantity: cartItems.quantity })
    .from(cartItems).where(eq(cartItems.cartId, cart.id)).orderBy(asc(cartItems.createdAt), asc(cartItems.id)).for("update");
  const ids = lines.map(l => l.dishId);
  if (operation && operation.action !== "update") ids.push(operation.input.dishId);
  const records = ids.length ? await tx.select({ dish: dishes, restaurant: restaurantFields }).from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id))
    .where(inArray(dishes.id, ids)).orderBy(asc(dishes.id)).for("share") : [];
  const rows = new Map(records.map(row => [row.dish.id, row]));
  if (lines.some(l => rows.get(l.dishId)?.restaurant.id !== cart.restaurantId))
    throw new CommerceError("RESTAURANT_MISMATCH", 409);
  return quote({ lines, version: cart.version, limits: restrictions.parse(cart.restrictions) },
    rows, profile, request, operation);
}

function summary(c: Confirmation, q: Snapshot) {
  return { confirmationId: c.id, expiresAt: c.expiresAt, state: c.state, cartVersion: c.version,
    restaurant: q.restaurant, items: q.items, totalPaise: q.totalPaise,
    formattedTotal: "INR " + (q.totalPaise / 100).toFixed(2),
    estimatedDeliveryMinutes: q.estimatedDeliveryMinutes,
    delivery: { city: q.location.city, simulated: q.location.address === null },
    requiresConfirmation: true, requiresAdditionalConfirmation: c.highValue,
    limits: q.limits, proposedLimits: q.proposedLimits, limitsApproved: !!c.limitsApprovedAt,
    warnings: ["Kitchen cross-contamination cannot be verified.", "Delivery time is simulated."] };
}

export function previewOrder(actor: Actor, input: Preview = {}, staged?: Proposal) {
  const request = previewInput.parse(input);
  const operation = staged ? proposal.parse(staged) : null;
  if (operation && Object.keys(request).length) throw new CommerceError("INVALID_INPUT", 400);
  return transaction(async tx => {
    const { profile, cart } = await lockOwner(tx, actor.userId, !!operation);
    const q = await currentQuote(tx, cart, profile, request, operation);
    if (operation && !q.proposedLimits) throw new CommerceError("INVALID_INPUT", 400);
    const ttl = seconds("CHECKOUT_TTL_SECONDS", 600);
    const [c] = await tx.insert(confirmations).values({
      userId: actor.userId, channel: actor.channel, cartId: cart.id, version: cart.version,
      restaurantId: q.restaurant.id, snapshot: q, totalPaise: q.totalPaise,
      highValue: q.totalPaise > 200000, state: q.proposedLimits ? "LIMIT_PENDING" : "PREVIEWED",
      expiresAt: sql`clock_timestamp() + ${ttl} * interval '1 second'`,
    }).returning();
    return summary(c, q);
  });
}

const receipt = { orderId: orders.id, totalPaise: orders.totalPaise, createdAt: orders.createdAt };
type Action = { kind: "limits"; data: z.infer<typeof limitConsent> } |
  { kind: "approve" | "place"; data: z.infer<typeof placement> };

async function processCheckout(actor: Actor, action: Action) {
  return transaction(async tx => {
    const { userId, channel } = actor;
    const { cart, profile } = await lockOwner(tx, userId, true);
    const [c] = await tx.select().from(confirmations).where(and(eq(confirmations.userId, userId),
      eq(confirmations.id, action.data.confirmationId), eq(confirmations.channel, channel))).for("update");
    if (!c) throw invalid();
    if (c.state === "CONSUMED") {
      if (action.kind !== "place" || (action.data.challengeId ?? null) !==
          (channel === "external" ? c.challengeId : null)) throw invalid();
      const [existing] = await tx.select(receipt).from(orders)
        .where(and(eq(orders.userId, userId), eq(orders.confirmationId, c.id)));
      if (!existing) throw invalid();
      return existing;
    }
    const before = c.snapshot as Snapshot;
    if (cart.id !== c.cartId || c.version !== cart.version || c.state === "INVALIDATED")
      throw new CommerceError("CONFIRMATION_INVALIDATED", 409);
    const q = await currentQuote(tx, cart, profile, before.request, before.operation);
    const [clock] = await tx.select({ now: sql<string>`clock_timestamp()` }).from(carts).where(eq(carts.id, cart.id));
    const now = new Date(clock.now);
    checkActive(c, cart, now);
    compareQuote(before, q);
    if (c.totalPaise !== q.totalPaise || c.restaurantId !== q.restaurant.id) throw invalid();
    const match = eq(confirmations.id, c.id);
    if (action.kind === "limits") {
      if (c.state !== "LIMIT_PENDING" || !q.proposedLimits ||
          q.proposedLimits.budgetPaise !== action.data.budgetPaise ||
          q.proposedLimits.maxEtaMinutes !== action.data.maxEtaMinutes)
        throw new CommerceError("LIMIT_APPROVAL_REQUIRED", 409);
      const [approved] = await tx.update(confirmations).set({ limitsApprovedAt: now, state: "PREVIEWED" })
        .where(match).returning();
      return summary(approved, q);
    }
    if (q.proposedLimits && !c.limitsApprovedAt) throw new CommerceError("LIMIT_APPROVAL_REQUIRED", 409);
    const next = approvalStep(c, action.kind, action.data.challengeId);
    if (next === "challenge") {
      const challengeId = c.challengeId ?? randomUUID();
      if (!c.challengeId) await tx.update(confirmations).set({
        state: "AWAITING_ADDITIONAL_APPROVAL", approvedAt: now, challengeId,
      }).where(match);
      return { code: "ADDITIONAL_CONFIRMATION_REQUIRED", confirmationId: c.id, challengeId,
        totalPaise: c.totalPaise, expiresAt: c.expiresAt };
    }
    const approvals = { approvedAt: c.approvedAt ?? now, additionalApprovedAt: c.highValue ?
      c.additionalApprovedAt ?? now : null };
    if (next === "ready") {
      await tx.update(confirmations).set({ ...approvals, state: "READY_TO_PLACE" }).where(match);
      return { confirmationId: c.id, state: "READY_TO_PLACE" };
    }
    const [order] = await tx.insert(orders).values({
      userId, restaurantId: q.restaurant.id, restaurantName: q.restaurant.name, confirmationId: c.id,
      totalPaise: q.totalPaise, status: "PLACED", eta: q.estimatedDeliveryMinutes,
      location: q.location, stepSeconds: seconds("ORDER_STEP_SECONDS", 60), createdAt: now, updatedAt: now,
    }).returning(receipt);
    await tx.insert(orderItems).values(q.items.map(item => ({ ...item, orderId: order.orderId })));
    await tx.insert(orderEvents).values({ orderId: order.orderId, status: "PLACED", at: now, source: "checkout" });
    const consumed = await tx.update(confirmations).set({ ...approvals, state: "CONSUMED", consumedAt: now })
      .where(and(match, sql`${confirmations.expiresAt} > clock_timestamp()`)).returning({ id: confirmations.id });
    if (!consumed.length) throw new CommerceError("CONFIRMATION_EXPIRED", 410);
    await invalidatePreviews(tx, cart.id, cart.version);
    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx.update(carts).set({ restrictions: {}, version: cart.version + 1, restaurantId: null })
      .where(eq(carts.id, cart.id));
    return order;
  });
}

export function approveLimits(actor: Actor, input: z.infer<typeof limitConsent>) {
  return processCheckout(actor, { kind: "limits", data: limitConsent.parse(input) });
}
export function approveOrder(actor: Actor, input: z.infer<typeof consent>) {
  if (actor.channel !== "browser") throw new CommerceError("FORBIDDEN", 403);
  const { confirmationId, challengeId } = consent.parse(input);
  return processCheckout(actor, { kind: "approve", data: { confirmationId, challengeId } });
}
export function placeOrder(actor: Actor, input: z.infer<typeof placement>) {
  if (!input?.confirmationId) throw new CommerceError("CONFIRMATION_REQUIRED", 400);
  return processCheckout(actor, { kind: "place", data: placement.parse(input) });
}
