import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { orders, orderEvents, orderItems, orderStatuses } from "../db/schema";
import { transaction, type Tx } from "./cart";
import { CommerceError } from "./errors";

type Order = typeof orders.$inferSelect;
type Status = Order["status"];
export const cancellable = (status: Status) => status === "PLACED" || status === "ACCEPTED";
export const terminal = (status: Status) => status === "DELIVERED" || status === "CANCELLED";

export function progression(order: Pick<Order, "createdAt" | "stepSeconds" | "status">, now: Date, cancel = false) {
  const events: { previous: Status; status: Status; at: Date; source: string }[] = [];
  let status = order.status;
  while (!terminal(status)) {
    const index = orderStatuses.indexOf(status) + 1;
    const at = new Date(order.createdAt.getTime() + index * order.stepSeconds * 1000);
    if (at > now) break;
    events.push({ previous: status, status: orderStatuses[index], at, source: "simulation" });
    status = orderStatuses[index];
  }
  if (cancel && cancellable(status)) {
    events.push({ previous: status, status: "CANCELLED", at: now, source: "owner" });
    status = "CANCELLED";
  }
  return { events, status };
}

async function reconcile(tx: Tx, order: Order, now: Date, cancel: boolean) {
  const { events, status } = progression(order, now, cancel);
  const cancelledAt = status === "CANCELLED" ? order.cancelledAt ?? now : null;
  if (events.length) {
    await tx.insert(orderEvents).values(events.map(e => ({ orderId: order.id, ...e })));
    await tx.update(orders).set({ status, cancelledAt, updatedAt: now }).where(eq(orders.id, order.id));
  }
  return { orderId: order.id, status, cancellable: cancellable(status), cancelledAt,
    restaurant: { id: order.restaurantId, name: order.restaurantName }, totalPaise: order.totalPaise,
    createdAt: order.createdAt, estimatedDeliveryMinutes: order.eta,
    estimatedDeliveryAt: new Date(order.createdAt.getTime() + order.eta * 60000),
    nextTransitionAt: terminal(status) ? null :
      new Date(order.createdAt.getTime() + (orderStatuses.indexOf(status) + 1) * order.stepSeconds * 1000) };
}

async function clock(tx: Tx) {
  const result = await tx.execute(sql`select clock_timestamp() as current_instant`);
  return new Date(String(result.rows[0].current_instant));
}

async function readOrder(userId: string, orderId: string, cancel: boolean) {
  z.uuid().parse(orderId);
  const result = await transaction(async tx => {
    const [order] = await tx.select().from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId))).for("update");
    if (!order) throw new CommerceError("ORDER_NOT_FOUND", 404);
    const current = await reconcile(tx, order, await clock(tx), cancel);
    const items = await tx.select({ dishId: orderItems.dishId, name: orderItems.name,
      quantity: orderItems.quantity, unitPricePaise: orderItems.unitPricePaise,
      lineSubtotalPaise: orderItems.lineSubtotalPaise, vegType: orderItems.vegType,
      jainFriendly: orderItems.jainFriendly, allergens: orderItems.allergens })
      .from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.dishId));
    const events = await tx.select({ status: orderEvents.status, previous: orderEvents.previous,
      at: orderEvents.at, source: orderEvents.source }).from(orderEvents)
      .where(eq(orderEvents.orderId, orderId)).orderBy(asc(orderEvents.at), asc(orderEvents.status));
    return { ...current, items, events };
  });
  // Commit elapsed transitions even if cancellation was too late.
  if (cancel && result.status !== "CANCELLED") throw new CommerceError("CANCELLATION_NOT_ALLOWED", 409);
  return result;
}

export const trackOrder = (userId: string, id: string) => readOrder(userId, id, false);
export const cancelOrder = (userId: string, id: string) => readOrder(userId, id, true);

export function listOrders(userId: string, page = 1) {
  z.int().min(1).max(10000).parse(page);
  return transaction(async tx => {
    const rows = await tx.select().from(orders).where(eq(orders.userId, userId))
      .orderBy(desc(orders.createdAt), desc(orders.id)).limit(11).offset((page - 1) * 10).for("update");
    const now = await clock(tx);
    const items = [];
    for (const order of rows.slice(0, 10)) items.push(await reconcile(tx, order, now, false));
    return { items, page, hasMore: rows.length > 10 };
  });
}
