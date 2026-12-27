import { useState, useEffect } from "react";
import {
  Check,
  ChevronRight,
  Clock3,
  Minus,
  Plus,
  Trash2,
  ShoppingBag,
  ShieldCheck,
  ReceiptText,
  Bike,
  Star,
  ChevronDown,
  Store,
  LoaderCircle,
} from "lucide-react";
import { Basket, Food } from "./art";
import {
  api,
  date,
  label,
  money,
  diets,
  type Cart,
  type Order,
  type Orders,
  type Send,
  type Turn,
  type Approval,
  type Quote,
} from "./client";
import type { Card } from "@/schemas/chat";

export function CartView({
  cart,
  send,
  busy,
  city,
  checkout,
  staged,
}: {
  cart?: Cart;
  send: Send;
  busy: boolean;
  city: string;
  checkout: () => void;
  staged?: number;
}) {
  const restaurant = cart?.items[0]?.restaurant;
  const blocked =
    cart?.issues.some((i) => !["BUDGET_EXCEEDED", "ETA_EXCEEDED"].includes(i)) || restaurant?.city !== city;
  function edit(itemId: string, quantity: number) {
    if (cart)
      void send(quantity ? "Set quantity to " + quantity : "Remove item", {
        control: { action: "edit", itemId, quantity, version: cart.version },
      });
  }
  return (
    <section className="basket">
      <header>
        <ShoppingBag />
        Your cart <span className="count">{cart?.items.reduce((s, l) => s + l.quantity, 0) ?? 0}</span>
      </header>
      {staged!==undefined&&<div className="notice">Your saved cart is unchanged. The proposed {money(staged)} order applies only to this checkout.</div>}
      {!cart ? (
        <div className="skeleton" />
      ) : !restaurant ? (
        <div className="empty">
          <Basket />
          <h3>Your cart is empty</h3>
          <p>Pick a dish from Genie’s suggestions to get started.</p>
        </div>
      ) : (
        <>
          <div className="cartlines">
            <h3>
              <Store />
              {restaurant.name}
            </h3>
            <small>
              <Clock3 />
              {cart.delivery?.estimatedDeliveryMinutes} min delivery
            </small>
            {cart.items.map((l) => (
              <div className="line" key={l.id}>
                <div className="between">
                  <strong>{l.name}</strong>
                  <b>{money(l.lineSubtotalPaise)}</b>
                </div>
                <div className="between">
                  <div className="stepper">
                    <button
                      aria-label={"Decrease " + l.name}
                      disabled={busy || l.quantity <= 1}
                      onClick={() => edit(l.id, l.quantity - 1)}
                    >
                      <Minus />
                    </button>
                    {l.quantity}
                    <button
                      aria-label={"Increase " + l.name}
                      disabled={busy || l.quantity >= 99}
                      onClick={() => edit(l.id, l.quantity + 1)}
                    >
                      <Plus />
                    </button>
                  </div>
                  <button
                    className="icon"
                    aria-label={"Remove " + l.name}
                    disabled={busy}
                    onClick={() => edit(l.id, 0)}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
            ))}
            {restaurant.city !== city && (
              <p className="warn">This restaurant is in another city. Remove its dishes to continue.</p>
            )}
            {cart.issues.map((v) => (
              <p className="warn" key={v}>
                {label(v)}. {blocked ? "Review or remove items." : "Review limits at checkout."}
              </p>
            ))}
          </div>
          <div className="totals">
            <div className="between">
              <span>Remaining budget</span>
              <strong>{money(cart.totals.remainingPaise)}</strong>
            </div>
            <div className="between">
              <b>Total</b>
              <b>{money(cart.totals.totalPaise)}</b>
            </div>
            <button className="primary" disabled={busy || blocked} onClick={checkout}>
              Checkout <ChevronRight />
            </button>
          </div>
        </>
      )}
      <small className="simulation">
        <ShieldCheck />
        Simulated orders · No real payments
      </small>
    </section>
  );
}

export function Dish({
  card: c,
  index,
  active,
  cart,
  send,
}: {
  card: Card;
  index: number;
  active: boolean;
  cart?: Cart;
  send: Send;
}) {
  const gaps = [
    c.extraMinutes ? "Wait " + c.extraMinutes + " more min" : "",
    c.extraPaise ? "Increase budget by " + money(c.extraPaise) : "",
  ]
    .filter(Boolean)
    .join(" + ");
  return (
    <article className="dish">
      <div className="dishhead">
        <Food name={c.name} />
        <div>
          <small>
            {index + 1} · {c.restaurant.name}
          </small>
          <h4>
            <i className={"dot " + c.vegType} />
            {c.name}
          </h4>
          <small>
            <Star className="star" />
            {c.rating} <Clock3 />
            {c.estimatedDeliveryMinutes} min · Spice {c.spice}/5
          </small>
        </div>
      </div>
      <p>
        {c.jainFriendly
          ? "Jain-friendly"
          : c.vegType === "veg"
            ? "Vegetarian"
            : c.vegType === "egg"
              ? "Contains egg"
              : "Nonvegetarian"}{" "}
        · Listed allergens: {c.allergens.map(label).join(", ") || "none"}
      </p>
      {gaps && <strong className="orange">{gaps}</strong>}
      <details>
        <summary>
          Why this matches <ChevronDown />
        </summary>
        <p>
          Passed your dietary and declared allergen checks.{" "}
          {c.missed.length ? "Outside your " + c.missed.map(label).join(", ") + " preference." : ""}{" "}
          {gaps
            ? "Review the proposed limits before ordering."
            : "Within the search budget and any delivery time limit."}{" "}
          Cross-contact is possible.
        </p>
      </details>
      <div className="between">
        <b>{money(c.unitPricePaise)}</b>
        <button
          className="outline"
          disabled={!active || !cart}
          onClick={() =>
            cart &&
            send("Add " + c.name, { control: { action: "add", dishId: c.dishId, version: cart.version } })
          }
        >
          <Plus />
          {gaps ? "Review limits" : "Add to cart"}
        </button>
      </div>
    </article>
  );
}

const activity: Record<string, string> = {
  search_restaurants: "Searching restaurants",
  get_menu: "Checking available dishes",
  view_cart: "Reviewing your basket",
  add_to_cart: "Updating your cart",
  preview_order: "Preparing checkout",
  place_order: "Placing your order",
  track_order: "Checking order status",
  cancel_order: "Cancelling your order",
};
export function Activity({ traces }: { traces: Turn["traces"] }) {
  if (!traces.length) return null;
  const last = traces.at(-1)!;
  return (
    <details className="activity">
      <summary>
        {last.success === undefined ? (
          <>
            <LoaderCircle className="spin" />
            {activity[last.name]}
          </>
        ) : (
          <>
            Genie activity · {traces.length} {traces.length === 1 ? "step" : "steps"}
          </>
        )}
        <ChevronDown />
      </summary>
      {traces.map((t, i) => (
        <div key={i}>
          <strong>{activity[t.name]}</strong> ·{" "}
          {t.success === undefined ? "Running" : t.success ? "Complete" : "Failed"}{" "}
          {t.resultCount !== undefined && " · " + t.resultCount + " results"}
          <small>
            <code>{t.name}</code>
            {t.durationMs !== undefined && t.durationMs + " ms"}
          </small>
          {t.message}
        </div>
      ))}
    </details>
  );
}

export function Consent({
  a,
  q,
  amount,
  busy,
  send,
  edit,
  version,
}: {
  a: Approval;
  q?: Quote;
  amount?: number;
  busy: boolean;
  send: Send;
  edit: () => void;
  version?: number;
}) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!a.expiresAt) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(a.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [a.expiresAt]);
  const high = a.kind === "high",
    limit = a.kind === "limits",
    cancel = a.kind === "cancel";
  function choose(approve: boolean, modify = false) {
    void send(approve ? "Confirm " + a.kind : "Decline " + a.kind, {
      button: { kind: a.kind, requestId: a.requestId, approve },
    }).then(() => {
      if (modify) edit();
    });
  }
  if (expired || (q && version !== undefined && version !== q.cartVersion))
    return (
      <div className="warn">
        This preview is out of date.{" "}
        <button disabled={busy} onClick={() => send("Checkout")}>
          Refresh preview
        </button>
      </div>
    );
  return (
    <section className="quote">
      <h3>
        <ReceiptText />
        {cancel
          ? "Cancel this order?"
          : high
            ? "One more confirmation"
            : limit
              ? "Review new limits"
              : "Review your order"}
      </h3>
      {q && (
        <>
          <strong>{q.restaurant.name}</strong>
          {q.items.map((l) => (
            <div className="between" key={l.dishId}>
              <span>
                {l.quantity} × {l.name}
              </span>
              {money(l.lineSubtotalPaise)}
            </div>
          ))}
          <div className="between sum">
            <b>Total</b>
            <b>{money(q.totalPaise)}</b>
          </div>
          <p>
            {q.delivery.city} · {q.estimatedDeliveryMinutes} min · {diets[q.limits.diet]}{" "}
            {q.limits.allergens?.length ? " · Avoid " + q.limits.allergens.map(label).join(", ") : ""}
          </p>
          {q.proposedLimits && (
            <p className="warn">
              {limit ? "Proposed" : "Approved"} for this checkout only · {money(q.proposedLimits.budgetPaise)}{" "}
              {q.proposedLimits.maxEtaMinutes !== null && " · " + q.proposedLimits.maxEtaMinutes + " min"}
            </p>
          )}
          <small>
            Cross-contact is possible. Expires at {new Date(q.expiresAt).toLocaleTimeString("en-IN")}.
          </small>
        </>
      )}
      {high && <p className="warn">Orders over ₹2,000 require separate confirmation.</p>}
      <small>Simulated order · No payment will be taken</small>
      <div className="actions">
        <button disabled={busy || (high && !amount && !q)} className="primary" onClick={() => choose(true)}>
          {high
            ? "Confirm " + money(amount ?? q?.totalPaise ?? 0) + " order"
            : cancel
              ? "Yes, cancel order"
              : limit
                ? "Approve limits"
                : "Confirm order"}
        </button>
        {!cancel && (
          <button disabled={busy} onClick={() => choose(false, true)}>
            Edit cart
          </button>
        )}
        <button disabled={busy} onClick={() => choose(false)}>
          {cancel ? "Keep order" : "Cancel"}
        </button>
      </div>
    </section>
  );
}

const steps = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
export function Tracking({ id, send, busy }: { id: string; send: Send; busy: boolean }) {
  const [order, setOrder] = useState<Order>(),
    [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let source: EventSource | undefined, timer: ReturnType<typeof setTimeout>;
    function connect() {
      if (controller.signal.aborted) return;
      source = new EventSource("/api/orders/" + id + "/events");
      source.addEventListener("status", (e) => {
        const update = JSON.parse(e.data);
        setOrder((old) => old && { ...old, status: update.status, cancellable: update.cancellable });
        if (["DELIVERED", "CANCELLED"].includes(update.status)) source?.close();
      });
      source.onerror = () => {
        source?.close();
        if (!controller.signal.aborted) timer = setTimeout(load, 5000);
      };
    }
    async function load() {
      try {
        const current = await api<Order>("orders/" + id, "GET", undefined, controller.signal);
        if (controller.signal.aborted) return;
        setOrder(current);
        setError(false);
        if (!["DELIVERED", "CANCELLED"].includes(current.status)) connect();
      } catch {
        if (!controller.signal.aborted) {
          setError(true);
          timer = setTimeout(load, 8000);
        }
      }
    }
    void load();
    return () => {
      controller.abort();
      source?.close();
      clearTimeout(timer);
    };
  }, [id]);
  return (
    <section className="quote" aria-live="polite">
      {error && <p>Reconnecting to order updates…</p>}
      {!order ? (
        <div className="skeleton" />
      ) : (
        <>
          <h3>
            <Bike />
            {order.restaurant.name}
          </h3>
          <div className="between">
            <b className="status">{label(order.status)}</b>
            <b>{money(order.totalPaise)}</b>
          </div>
          {order.items?.map((l) => (
            <p key={l.dishId}>
              {l.quantity} × {l.name}
            </p>
          ))}
          {order.status !== "CANCELLED" && (
            <ol>
              {steps.map((s, i) => (
                <li key={s} className={i <= steps.indexOf(order.status) ? "passed" : ""}>
                  {i <= steps.indexOf(order.status) ? <Check /> : <Clock3 />}
                  {label(s)}
                </li>
              ))}
            </ol>
          )}
          <small>
            Simulated · {date(order.createdAt)} · ETA {order.estimatedDeliveryMinutes} min
          </small>
          {order.cancellable ? (
            <button
              className="outline"
              disabled={busy}
              onClick={() =>
                send("Cancel order from " + order.restaurant.name, {
                  control: { action: "cancel", orderId: id },
                })
              }
            >
              Cancel order
            </button>
          ) : (
            <small>Cancellation unavailable</small>
          )}
        </>
      )}
    </section>
  );
}
export function PastOrders({
  orders,
  open,
  page,
}: {
  orders?: Orders;
  open: (id: string) => void;
  page: (n: number) => void;
}) {
  return !orders ? (
    <div className="skeleton" />
  ) : (
    <>
      {orders.items.length ? (
        orders.items.map((o) => (
          <button className="past" key={o.orderId} onClick={() => open(o.orderId)}>
            <div>
              {o.restaurant.name}
              <small>
                {date(o.createdAt)} · {label(o.status)}
              </small>
            </div>
            {money(o.totalPaise)}
            <ChevronRight />
          </button>
        ))
      ) : (
        <p>No orders yet. Start a chat to find your first dish.</p>
      )}
      <div className="actions">
        {orders.page > 1 && <button onClick={() => page(orders.page - 1)}>Previous</button>}
        {orders.hasMore && <button onClick={() => page(orders.page + 1)}>Next</button>}
      </div>
    </>
  );
}
