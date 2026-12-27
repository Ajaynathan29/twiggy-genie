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
  Wallet,
  Timer,
  CircleX,
  CircleCheck,
  ChefHat,
  PackageCheck,
  Flame,
  ShieldAlert,
} from "lucide-react";
import { Basket, Food } from "./art";
import {
  api,
  date,
  label,
  money,
  diets,
  changes,
  allergenName,
  type Cart,
  type Order,
  type Orders,
  type Send,
  type Turn,
  type Approval,
  type Quote,
} from "./client";
import type { Card } from "@/schemas/chat";
import { orderRef } from "../order-display";

function LimitDetails({ q }: { q: Quote }) {
  const { increase, extra } = changes(q);
  if (!q.proposedLimits) return null;
  const approved = q.limitsApproved;
  return (
    <div className={"limitInfo " + (approved ? "granted" : "")}>
      {increase > 0 && (
        <>
          <div>
            <span>Original budget</span>
            <b>{money(q.limits.budgetPaise)}</b>
          </div>
          <div>
            <span>{approved ? "Temporary limit approved" : "Additional budget needed"}</span>
            <b>{approved ? money(q.proposedLimits.budgetPaise) : "+" + money(increase)}</b>
          </div>
        </>
      )}
      {extra > 0 && (
        <div>
          <span>{approved ? "Approved delivery limit" : "Delivery limit"}</span>
          <b>
            {q.limits.maxEtaMinutes} → {q.proposedLimits.maxEtaMinutes} min
          </b>
        </div>
      )}
      <small>
        {approved
          ? "Approved for this checkout only."
          : "This exception applies once. Your profile stays the same."}
      </small>
    </div>
  );
}

function Proposal({ q, cart }: { q: Quote; cart?: Cart }) {
  return (
    <section className="basket proposal">
      <header>
        <ReceiptText />
        Checkout proposal <span className="count">{q.items.reduce((s, i) => s + i.quantity, 0)}</span>
      </header>
      <div className="cartlines">
        <h3>
          <Store />
          {q.restaurant.name}
        </h3>
        <small>
          <Clock3 />
          {q.estimatedDeliveryMinutes} min delivery
        </small>
        {q.items.map((item) => (
          <div className="proposedLine" key={item.dishId}>
            <div className="between">
              <strong>
                {item.quantity} × {item.name}
              </strong>
              <b>{money(item.lineSubtotalPaise)}</b>
            </div>
            <small>{money(item.unitPricePaise)} each</small>
          </div>
        ))}
        <div className="between proposalTotal">
          <span>{q.limitsApproved ? "Purchase total" : "Proposed total"}</span>
          <b>{money(q.totalPaise)}</b>
        </div>
        <LimitDetails q={q} />
        {cart && (
          <details className="saved">
            <summary>
              <ShoppingBag />
              Saved cart · {cart.items.reduce((s, l) => s + l.quantity, 0)} items
              <ChevronDown />
            </summary>
            {cart.items.map((i) => (
              <div key={i.id} className="between">
                <span>
                  {i.quantity} × {i.name}
                </span>
                {money(i.lineSubtotalPaise)}
              </div>
            ))}
            <div className="between">
              Saved total <b>{money(cart.totals.totalPaise)}</b>
            </div>
          </details>
        )}
        <small>Your saved cart stays unchanged until you place the order. Review the proposal in chat.</small>
      </div>
      <small className="simulation">
        <ShieldCheck />
        Simulated order · No real payment
      </small>
    </section>
  );
}

export function CartView({
  cart,
  send,
  busy,
  city,
  checkout,
  proposal,
  pending,
}: {
  cart?: Cart;
  send: Send;
  busy: boolean;
  city: string;
  checkout: () => void;
  proposal?: Quote;
  pending: boolean;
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
  if (proposal) return <Proposal q={proposal} cart={cart} />;
  return (
    <section className="basket">
      <header>
        <ShoppingBag />
        Your cart <span className="count">{cart?.items.reduce((s, l) => s + l.quantity, 0) ?? 0}</span>
      </header>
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
            {pending ? (
              <small>Review checkout in chat. Editing your cart cancels the current preview.</small>
            ) : (
              <button className="primary" disabled={busy || blocked} onClick={checkout}>
                Checkout <ChevronRight />
              </button>
            )}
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
          <small className="dishFacts">
            <span aria-label={"Rating " + c.rating}>
              <Star className="star" />
              {c.rating}
            </span>
            <span>
              <Clock3 />
              {c.estimatedDeliveryMinutes} min
            </span>
            <span>
              <Flame /> Spice {c.spice}/5
            </span>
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
        · Listed allergens: <strong>{c.allergens.map(allergenName).join(", ") || "none"}</strong>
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
        <div key={i} className="trace">
          <div className="between">
            <strong>{activity[t.name]}</strong>
            <span className={t.success === false ? "failed" : ""}>
              {t.success === undefined ? (
                <LoaderCircle className="spin" />
              ) : t.success ? (
                <CircleCheck />
              ) : (
                <CircleX />
              )}
              {t.success === undefined ? "Running" : t.success ? "Complete" : "Failed"}
            </span>
          </div>
          <small>
            <code>{t.name}</code>
            {t.resultCount !== undefined && (
              <span>
                {t.resultCount}
                {t.resultCount === 1 ? " result" : " results"}
              </span>
            )}
            {t.durationMs !== undefined && <span>{t.durationMs} ms</span>}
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
  stale,
}: {
  a: Approval;
  q?: Quote;
  amount?: number;
  busy: boolean;
  send: Send;
  edit: () => void;
  stale: boolean;
}) {
  const { increase, extra } = q ? changes(q) : { increase: 0, extra: 0 };
  const both = increase > 0 && extra > 0;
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
  if (stale)
    return (
      <div className="warn">
        This preview is out of date.{" "}
        <button disabled={busy} onClick={() => send("Checkout")}>
          Refresh preview
        </button>
      </div>
    );
  return (
    <section className={"quote decision " + a.kind}>
      <h3>
        {cancel ? (
          <CircleX />
        ) : high ? (
          <ShieldAlert />
        ) : limit ? (
          increase ? (
            <Wallet />
          ) : (
            <Timer />
          )
        ) : (
          <ReceiptText />
        )}
        {cancel
          ? "Cancel this order?"
          : high
            ? "One more confirmation"
            : limit
              ? both
                ? "Budget and delivery extension"
                : increase
                  ? "Approve a budget increase?"
                  : "Extend the delivery deadline?"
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
            <b>{limit ? "Proposed total" : "Purchase total"}</b>
            <b>{money(q.totalPaise)}</b>
          </div>
          <p>
            {q.delivery.city} · {q.estimatedDeliveryMinutes} min · {diets[q.limits.diet]}{" "}
            {q.limits.allergens?.length ? " · Avoid " + q.limits.allergens.map(allergenName).join(", ") : ""}
          </p>
          <LimitDetails q={q} />
          <small>
            Cross-contact is possible. Expires at {new Date(q.expiresAt).toLocaleTimeString("en-IN")}.
          </small>
        </>
      )}
      {high && <p className="orange">Orders over ₹2,000 need a second confirmation.</p>}
      {cancel && <p>Cancellation ends this simulated delivery and can’t be undone.</p>}
      <small>Simulated order · No payment will be taken</small>
      <div className="actions">
        <button disabled={busy || (high && !amount && !q)} className="primary" onClick={() => choose(true)}>
          {high
            ? "Confirm " + money(amount ?? q?.totalPaise ?? 0) + " order"
            : cancel
              ? "Yes, cancel order"
              : limit
                ? both
                  ? "Approve +" + money(increase) + " and +" + extra + " min"
                  : increase
                    ? "Approve " + money(increase) + " increase"
                    : "Allow " + extra + " more min"
                : q
                  ? "Confirm " + money(q.totalPaise) + " order"
                  : "Confirm order"}
        </button>
        {!cancel && (
          <button disabled={busy} onClick={() => choose(false, true)}>
            Edit cart
          </button>
        )}
        <button disabled={busy} onClick={() => choose(false)}>
          {cancel
            ? "Keep order"
            : limit
              ? both
                ? "Keep original limits"
                : increase
                  ? "Keep original budget"
                  : "Keep original deadline"
              : "Cancel"}
        </button>
      </div>
    </section>
  );
}

const steps = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const stageIcons: Record<string, typeof Check> = {
  PLACED: ReceiptText,
  ACCEPTED: Store,
  PREPARING: ChefHat,
  OUT_FOR_DELIVERY: Bike,
  DELIVERED: PackageCheck,
  CANCELLED: CircleX,
};
function Timeline({ order }: { order: Order }) {
  const stages = order.status === "CANCELLED" ? (order.events?.map((e) => e.status) ?? ["CANCELLED"]) : steps;
  const active = stages.indexOf(order.status);
  return (
    <ol className="timeline" aria-label="Order progress">
      {stages.map((s, i) => {
        const Icon = stageIcons[s] ?? Clock3;
        const event = order.events?.find((e) => e.status === s);
        return (
          <li
            key={s}
            className={i < active ? "complete" : i === active ? "now" : ""}
            aria-current={i === active ? "step" : undefined}
          >
            <span>{i < active ? <Check aria-label="Complete" /> : <Icon />}</span>
            {label(s)}
            {event && <time dateTime={event.at}>{date(event.at)}</time>}
          </li>
        );
      })}
    </ol>
  );
}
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
        setOrder(
          (old) =>
            old && { ...old, status: update.status, cancellable: update.cancellable, events: update.events },
        );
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
    <section className="quote tracking" aria-live="polite">
      {error && <p>Reconnecting to order updates…</p>}
      {!order ? (
        <div className="skeleton" />
      ) : (
        <>
          <small>Order {orderRef(order.orderId)} · Simulated delivery</small>
          <h3>{order.restaurant.name}</h3>
          <div className="between">
            <b className="status">{label(order.status)}</b>
            <b>{money(order.totalPaise)}</b>
          </div>
          {order.items?.map((l) => (
            <p key={l.dishId}>
              {l.quantity} × {l.name}
            </p>
          ))}
          {!["CANCELLED", "DELIVERED"].includes(order.status) && (
            <div className="eta">
              <Bike />
              Estimated delivery{" "}
              <b>
                {order.estimatedDeliveryAt
                  ? date(order.estimatedDeliveryAt)
                  : order.estimatedDeliveryMinutes + " min"}
              </b>
            </div>
          )}
          <Timeline order={order} />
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
              <small>Order {orderRef(o.orderId)}</small>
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
