import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { Pool } from "@neondatabase/serverless";
import { and, asc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import { add, change, itemId, restrictions, versioned, type Limits, type Mutation } from "../../schemas/commerce";
import { databaseUrl } from "../db";
import { carts, cartItems, confirmations, profiles, dishes, restaurants } from "../db/schema";
import { calculateCartTotals, effective, linePrice, safety, tighten, type Profile } from "../policies/engine";
import { estimate, project, restaurantFields, shoppingProfile, type Row } from "./catalog";
import { CommerceError, type Code } from "./errors";

type Line = { id: string; dishId: string; quantity: number };
type State = { lines: Line[]; limits: Limits; version: number };

export function assessCart(state: State, rows: Map<string, Row>, profile: Profile) {
  const limits = effective(profile, state.limits);
  const problems = new Set<Code>();
  const items = state.lines.map(line => {
    const row = rows.get(line.dishId);
    if (!row) throw new CommerceError("DISH_NOT_FOUND", 404);
    if (!row.restaurant.is_open) problems.add("RESTAURANT_CLOSED");
    const verdict = safety(row.dish, limits);
    if (!verdict.allowed) problems.add(verdict.code);
    return { id: line.id, ...project(row, profile), ...linePrice(row.dish.price, line.quantity),
      policy: verdict };
  });
  const restaurantId = items[0]?.restaurant.id ?? null;
  if (items.some(i => i.restaurant.id !== restaurantId)) problems.add("RESTAURANT_MISMATCH");
  const delivery = items.length ? estimate(rows.get(items[0].dishId)!.restaurant, profile,
    items.map(i => i.prepMinutes)) : null;
  if (delivery && delivery.estimatedDeliveryMinutes > (limits.maxEtaMinutes ?? Infinity))
    problems.add("ETA_EXCEEDED");
  if (items.some(i => i.unitPricePaise > (limits.maxPricePaise ?? Infinity)))
    problems.add("UNIT_PRICE_EXCEEDED");
  const totals = calculateCartTotals(items, limits.budgetPaise!);
  if (totals.excessPaise) problems.add("BUDGET_EXCEEDED");
  return { items, version: state.version, restaurantId, delivery, totals, limits,
    eligible: !!items.length && !problems.size, issues: [...problems] };
}

export function proposeTransition(previous: State, op: Mutation, rows: Map<string, Row>, profile: Profile) {
  const lines = previous.lines.map(l => ({ ...l }));
  if (op.input.version !== previous.version) throw new CommerceError("CART_VERSION_CONFLICT", 409);
  let limits = previous.limits;
  const target = "id" in op ? lines.find(l => l.id === itemId.parse(op.id)) : undefined;
  if ("id" in op && !target) throw new CommerceError("ITEM_NOT_FOUND", 404);
  if (op.action === "clear" || op.action === "remove") {
    versioned.parse(op.input);
    if (target) lines.splice(lines.indexOf(target), 1);
    else lines.length = 0;
    if (!lines.length) limits = {};
  } else {
    const data = op.action === "update" ? change.parse(op.input) : add.parse(op.input);
    limits = tighten(limits, data);
    if (op.action === "update") {
      target!.quantity = data.quantity;
    } else {
      const dishId = op.input.dishId;
      const row = rows.get(dishId);
      if (!row) throw new CommerceError("DISH_NOT_FOUND", 404);
      if (lines.length && rows.get(lines[0].dishId)?.restaurant.id !== row.restaurant.id)
        throw new CommerceError("RESTAURANT_MISMATCH", 409);
      const same = lines.find(l => l.dishId === dishId);
      if (same && same !== target) {
        same.quantity += data.quantity;
        if (target) lines.splice(lines.indexOf(target), 1);
      } else if (target) {
        target.dishId = dishId;
        target.quantity = data.quantity;
      } else lines.push({ id: randomUUID(), dishId, quantity: data.quantity });
    }
  }
  const changed = !isDeepStrictEqual(previous.lines, lines) || !isDeepStrictEqual(previous.limits, limits);
  const state = { lines, limits, version: previous.version + Number(changed) };
  const view = assessCart(state, rows, profile);
  return { state, view, changed };
}

export function transition(previous: State, op: Mutation, rows: Map<string, Row>, profile: Profile) {
  const { state, view, changed } = proposeTransition(previous, op, rows, profile);
  // Removal is always permitted, including recovery after a profile change.
  if (op.action !== "clear" && op.action !== "remove" && view.issues.length)
    throw new CommerceError(view.issues[0]);
  return { state, view, changed };
}

function connect(pool: Pool) { return drizzle(pool); }
export type Tx = Parameters<Parameters<ReturnType<typeof connect>["transaction"]>[0]>[0];

export async function invalidatePreviews(tx: Tx, cartId: string, version: number) {
  await tx.update(confirmations).set({ state: "INVALIDATED" }).where(and(
    eq(confirmations.cartId, cartId), eq(confirmations.version, version),
    inArray(confirmations.state, ["LIMIT_PENDING","PREVIEWED","READY_TO_PLACE","AWAITING_ADDITIONAL_APPROVAL"])));
}

export async function transaction<T>(work: (tx: Tx) => Promise<T>) {
  const pool = new Pool({ connectionString: databaseUrl() });
  try {
    return await connect(pool).transaction(work);
  } finally {
    await pool.end();
  }
}

async function transact(userId: string, op?: Mutation, requireLocal = false) {
    return transaction(async tx => {
      // The profile exists before even the first cart insert. This serializes
      // first writes and blocks a concurrent change to dietary restrictions.
      const [profile] = await tx.select(shoppingProfile).from(profiles)
        .where(eq(profiles.userId, userId)).for(op ? "update" : "share");
      if (!profile) throw new CommerceError("PROFILE_REQUIRED", 409);
      const [cart] = await tx.select().from(carts).where(eq(carts.userId, userId)).for(op ? "update" : "share");
      const lines = cart ? await tx.select({ id: cartItems.id, dishId: cartItems.dishId, quantity: cartItems.quantity })
        .from(cartItems).where(eq(cartItems.cartId, cart.id)).orderBy(asc(cartItems.createdAt), asc(cartItems.id)) : [];
      const previous = { lines, limits: restrictions.parse(cart?.restrictions ?? {}), version: cart?.version ?? 0 };
      const ids = lines.map(l => l.dishId);
      if (op?.action === "add" || op?.action === "replace") ids.push(add.parse(op.input).dishId);
      const records = ids.length ? await tx.select({ dish: dishes, restaurant: restaurantFields })
        .from(dishes).innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id))
        .where(inArray(dishes.id, ids)).for("share") : [];
      const rows = new Map(records.map(r => [r.dish.id, r]));
      if (!op) return assessCart(previous, rows, profile);
      const { state, view, changed } = transition(previous, op, rows, profile);
      if (requireLocal && op.action !== "remove" && op.action !== "clear" &&
          view.items.some(item => item.restaurant.city !== profile.city))
        throw new CommerceError("DELIVERY_LOCATION_CHANGED", 409);
      if (!changed) return view;
      const cartId = cart?.id ?? randomUUID();
      const values = { version: state.version, restrictions: state.limits, restaurantId: view.restaurantId };
      if (cart) await tx.update(carts).set(values).where(and(eq(carts.id, cartId), eq(carts.userId, userId)));
      else await tx.insert(carts).values({ id: cartId, userId, ...values });

      await invalidatePreviews(tx, cartId, previous.version);
      const removed = lines.filter(l => !state.lines.some(n => n.id === l.id));
      if (removed.length) await tx.delete(cartItems).where(and(eq(cartItems.cartId, cartId),
        inArray(cartItems.id, removed.map(l => l.id))));
      const modified = state.lines.filter(n => !lines.some(l => isDeepStrictEqual(l, n)));
      for (const line of modified) {
        if (lines.some(l => l.id === line.id)) {
          await tx.update(cartItems).set({ dishId: line.dishId, quantity: line.quantity })
            .where(and(eq(cartItems.id, line.id), eq(cartItems.cartId, cartId)));
        } else await tx.insert(cartItems).values({ cartId, ...line });
      }
      return view;
    });
}

export const getCart = (userId: string) => transact(userId);
export const mutateCart = (userId: string, op: Mutation) => transact(userId, op);

export const mutateDeliveryCart = (userId: string, op: Mutation) => transact(userId, op, true);
