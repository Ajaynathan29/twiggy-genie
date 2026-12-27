import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import { orders, orderItems, restaurants } from "../db/schema";

export async function usual(userId: string) {
  const rows = await getDb()
    .select({
      id: orders.id,
      restaurant: orders.restaurantId,
      cuisine: restaurants.cuisine,
      dish: orderItems.dishId,
      total: orders.totalPaise,
    })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(and(eq(orders.userId, userId), eq(orders.status, "DELIVERED")))
    .orderBy(desc(orders.createdAt))
    .limit(100);
  const purchases = [...new Map(rows.map((r) => [r.id, r])).values()];
  if (purchases.length < 2) return;
  function ranked(values: string[]) {
    const counts = new Map<string, number>();
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
    return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!);
  }
  const restaurant = ranked(purchases.map((r) => r.restaurant))[0];
  const totals = purchases.map((r) => r.total);
  return {
    restaurant,
    cuisine: ranked(purchases.map((r) => r.cuisine))[0],
    dishes: ranked(rows.filter((r) => r.restaurant === restaurant).map((r) => r.dish)),
    low: Math.min(...totals),
    high: Math.max(...totals),
  };
}
