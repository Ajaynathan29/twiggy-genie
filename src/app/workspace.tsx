import { useState, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  Leaf,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Plus,
  ReceiptText,
  RefreshCw,
  Settings2,
  ShoppingBag,
  Square,
  UserRound,
  X,
  LoaderCircle,
  ShieldCheck,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { Logo, Mark, Genie, Food } from "./art";
import { ProfileForm } from "./account";
import { Activity, Dish, Consent, Tracking, CartView, PastOrders } from "./commerce";
import { diets, label, money, allergenName, type User, type Profile } from "./client";
import { useChat } from "./use-chat";

function Modal({
  children,
  title,
  close,
  kind,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  kind: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className={kind}
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="inside">
        <div className="between modalhead">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Review({ children }: { children: ReactNode }) {
  // Turns arrive only after session restoration. Closing the sheet keeps the review in chat.
  const [sheet, setSheet] = useState(() => window.matchMedia("(max-width:700px)").matches);
  return sheet ? (
    <Modal kind="review" title="Order review" close={() => setSheet(false)}>
      {children}
    </Modal>
  ) : (
    children
  );
}
type Panel = "menu" | "cart" | "prefs" | "settings" | "orders" | "tracking" | "limits" | "";
const titles = {
  menu: "Navigation",
  cart: "Your cart",
  prefs: "Dietary preferences",
  settings: "Account settings",
  orders: "Order history",
  tracking: "Order details",
  limits: "Active preferences",
};
function useExpired(deadline?: string) {
  const end = deadline ? Date.parse(deadline) : Infinity;
  return useSyncExternalStore(
    (notify) => {
      if (!deadline || !(end > Date.now())) return () => {};
      const timer = setTimeout(notify, end - Date.now() + 1);
      document.addEventListener("visibilitychange", notify);
      return () => {
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", notify);
      };
    },
    () => !(end > Date.now()),
    () => false,
  );
}
export default function Workspace({
  user,
  profile,
  save,
  logout,
}: {
  user: User;
  profile: Profile;
  save: (p: Profile) => void;
  logout: () => void;
}) {
  const chat = useChat(user.id);
  const { cart, busy, turns, streaming, send, stick: stickRef } = chat;
  const [panel, setPanel] = useState<Panel>(""),
    [draft, setDraft] = useState(""),
    [track, setTrack] = useState("");
  const scroll = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const first = user.name.split(" ")[0];
  const { restrictions: r } = chat;
  const additional = [
    r.diet && r.diet !== profile.diet ? diets[r.diet] : "",
    ...(r.allergens ?? [])
      .filter((a) => !profile.allergens.includes(a))
      .map((a) => "Avoid " + allergenName(a)),
    r.budget !== undefined && Math.round(r.budget * 100) < profile.default_budget_paise
      ? money(Math.round(r.budget * 100)) + " budget"
      : "",
    r.maxPrice !== undefined ? money(Math.round(r.maxPrice * 100)) + " per dish" : "",
    r.maxEtaMinutes !== undefined ? r.maxEtaMinutes + " min maximum" : "",
  ].filter(Boolean);
  const prompts = [
    [
      "rice",
      "Find spicy " +
        (profile.diet === "nonveg" ? "" : diets[profile.diet].toLowerCase() + " ") +
        "food under " +
        money(Math.min(profile.default_budget_paise, 30000)),
    ],
    ["roll", "Show me dinner options under 30 minutes"],
    [
      "salad",
      "Find something without " +
        (profile.allergens.length ? label(profile.allergens[0]).replace(/^peanut$/, "peanuts") : "peanuts"),
    ],
    [
      "snack puri",
      "Bhai, " + money(Math.min(profile.default_budget_paise, 30000)) + " ke andar kuch spicy dikhao",
    ],
  ];
  useLayoutEffect(() => {
    const box = scroll.current;
    if (!box || !stickRef.current) return;
    const last = box.lastElementChild as HTMLElement | null;
    if (!last) return;
    // Start long recommendation lists at the first card, but keep consent actions above the composer.
    box.scrollTop = last.querySelector(".decision")
      ? box.scrollHeight
      : Math.min(box.scrollHeight - box.clientHeight, last.offsetTop - 10);
  }, [turns, stickRef]);
  function select(id: string) {
    setPanel("");
    setDraft("");
    void chat.restore(id);
    input.current?.focus();
  }
  function orders() {
    setPanel("orders");
    void chat.loadOrders();
  }
  function checkout() {
    setPanel("");
    void send("Proceed to checkout");
  }
  function edit() {
    if (window.matchMedia("(max-width:1100px)").matches) setPanel("cart");
    else document.querySelector<HTMLButtonElement>(".desktopcart .stepper button:enabled")?.focus();
  }
  function submit() {
    if (!draft.trim() || busy) return;
    void send(draft.trim());
    setDraft("");
    input.current?.focus();
  }
  const nav = (
    <nav>
      <Logo />
      <button className="new" disabled={busy} onClick={() => select("")}>
        <Plus />
        New conversation
      </button>
      <button onClick={orders}>
        <ReceiptText />
        Order history
      </button>
      <button disabled={busy} onClick={() => setPanel("prefs")}>
        <Settings2 />
        Dietary preferences
      </button>
      <div className="recent">
        <h4>Recent chats</h4>
        {!chat.recent ? (
          <div className="skeleton" />
        ) : !chat.recent.length ? (
          <p>Your conversations will appear here.</p>
        ) : (
          chat.recent.map((c) => (
            <button
              key={c.id}
              title={c.title}
              disabled={busy}
              className={chat.id === c.id ? "current" : ""}
              onClick={() => select(c.id)}
            >
              <MessageCircle />
              <span>{c.title || "Conversation"}</span>
            </button>
          ))
        )}
      </div>
      <div className="bottom">
        <button aria-label="Account settings" disabled={busy} onClick={() => setPanel("settings")}>
          <span className="avatar">{first.charAt(0).toUpperCase()}</span>
          <span>
            {user.name}
            <small>Account settings</small>
          </span>
        </button>
        <button className="icon" title="Sign out" aria-label="Sign out" disabled={busy} onClick={logout}>
          <LogOut />
        </button>
      </div>
    </nav>
  );
  const last = turns.at(-1);
  const reviewIndex = last?.loading && !last.approval ? turns.length - 2 : turns.length - 1;
  const review = turns[reviewIndex];
  const quote =
    review?.preview ?? (review?.approval?.kind === "high" ? turns[reviewIndex - 1]?.preview : undefined);
  const expired = useExpired(review?.approval?.expiresAt);
  const stale = expired || !!(quote && cart && quote.cartVersion !== cart.version);
  const pending = !!review?.approval && review.approval.kind !== "cancel" && !stale;
  const proposal = pending && quote?.proposedLimits ? quote : undefined;
  const count = (proposal?.items ?? cart?.items)?.reduce((s, i) => s + i.quantity, 0) ?? 0;
  const basket = (
    <CartView
      cart={cart}
      send={send}
      busy={busy}
      city={profile.city}
      checkout={checkout}
      proposal={proposal}
      pending={pending}
    />
  );
  let lastCards = -1,
    lastOrder = -1;
  turns.forEach((t, i) => {
    if (t.cards) lastCards = i;
    if (t.orderId) lastOrder = i;
  });
  return (
    <div className="workspace">
      <aside className="desktopnav">{nav}</aside>
      <main className="chat">
        <header className="top">
          <button className="icon compact" onClick={() => setPanel("menu")} aria-label="Open navigation">
            <Menu />
          </button>
          <button className="location" disabled={busy} onClick={() => setPanel("settings")}>
            <MapPin />
            <span>
              Deliver to <b>{profile.city}</b>
            </span>
            <ChevronDown />
          </button>
          <button
            className="preferences"
            aria-haspopup="dialog"
            aria-label="View active preferences"
            onClick={() => setPanel("limits")}
          >
            <span>
              <Leaf />
              {diets[profile.diet]}
            </span>
            {profile.allergens.length > 0 && (
              <span>
                <ShieldAlert />
                Avoid {allergenName(profile.allergens[0])}
                {profile.allergens.length > 1 && " +" + (profile.allergens.length - 1)}
              </span>
            )}
            <span>
              <Wallet />
              {money(profile.default_budget_paise)} budget
            </span>
            {additional.length > 0 && <span className="extra">Chat · {additional.length}</span>}
            <ChevronDown />
          </button>
          <button className="icon showcart" aria-label="Open cart" onClick={() => setPanel("cart")}>
            <ShoppingBag />
            {count > 0 && <sup>{count}</sup>}
          </button>
        </header>
        {chat.notice && (
          <div className="notice" role="alert">
            {chat.notice}
            <button aria-label="Refresh workspace" disabled={busy} onClick={() => chat.restore(chat.id)}>
              <RefreshCw />
            </button>
            <button aria-label="Dismiss" onClick={() => chat.setNotice("")}>
              <X />
            </button>
          </div>
        )}
        <div
          ref={scroll}
          className="scroll"
          onScroll={(e) => {
            const b = e.currentTarget;
            stickRef.current = b.scrollHeight - b.clientHeight - b.scrollTop < 80;
          }}
        >
          {!turns.length ? (
            <section className="welcome">
              <Genie />
              <h1>
                Hungry, <em>{first}?</em>
              </h1>
              <p>Tell me what you’re craving. I’ll find your next meal.</p>
              <div className="suggestions">
                {prompts.map(([name, prompt]) => (
                  <button key={name} disabled={busy} onClick={() => send(prompt)}>
                    <Food name={name} />
                    <span>{prompt}</span>
                    <ArrowUpRight />
                  </button>
                ))}
              </div>
            </section>
          ) : (
            turns.map((t, i) => {
              const latest = i === turns.length - 1;
              const interactive =
                lastCards === i &&
                !busy &&
                !turns.at(-1)?.approval &&
                !turns.slice(i + 1).some((v) => !!v.orderId);
              return (
                <article className="turn" key={t.key}>
                  <div className="userbubble">{t.message}</div>
                  <div className="speaker">
                    <Mark /> Genie {t.loading && <LoaderCircle className="spin" />}
                  </div>
                  <Activity traces={t.traces} />
                  {t.error ? (
                    <p role="alert" className="warn">
                      {t.error}{" "}
                      {latest &&
                        /^(find|show me|bhai|peanuts nahi)/i.test(t.message) &&
                        !t.traces.some((x) =>
                          ["place_order", "cancel_order", "add_to_cart"].includes(x.name),
                        ) && (
                          <button disabled={busy} onClick={() => send(t.message)}>
                            Retry search
                          </button>
                        )}
                    </p>
                  ) : t.cards?.length ? (
                    <>
                      <p>
                        {t.cards.some((c) => c.extraMinutes || c.extraPaise || c.missed.length)
                          ? "No exact match. Compare these alternatives."
                          : "Here’s what I found for you."}
                      </p>
                      <div className="dishes">
                        {t.cards.map((c, n) => (
                          <Dish
                            key={c.dishId}
                            card={c}
                            index={n}
                            active={interactive}
                            send={send}
                            cart={cart}
                          />
                        ))}
                      </div>
                    </>
                  ) : (
                    !(latest && quote && t.approval) && (
                      <p className="reply">{t.reply || t.question || t.selection?.name}</p>
                    )
                  )}
                  {latest && t.approval && (
                    <Review key={t.approval.requestId}>
                      <Consent
                        a={t.approval}
                        q={quote}
                        amount={t.amount}
                        stale={stale}
                        busy={busy}
                        send={send}
                        edit={edit}
                      />
                    </Review>
                  )}
                  {i === lastOrder && t.orderId && !t.approval && (
                    <Tracking id={t.orderId} send={send} busy={busy} />
                  )}
                </article>
              );
            })
          )}
        </div>
        <footer>
          {count > 0 && (
            <button className="cartbar" onClick={() => setPanel("cart")}>
              <ShoppingBag />
              {count} {count === 1 ? "item" : "items"} ·{" "}
              {money(proposal?.totalPaise ?? cart!.totals.totalPaise)}
              <b>{proposal ? "View proposal" : "View cart"}</b>
            </button>
          )}
          <div className="composer">
            <textarea
              rows={1}
              ref={input}
              value={draft}
              aria-label="Message Genie"
              placeholder="What are you craving?"
              maxLength={1200}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            {streaming ? (
              <button className="send" aria-label="Stop generation" onClick={chat.stop}>
                <Square fill="currentColor" />
              </button>
            ) : (
              <button
                className="send"
                aria-label="Send message"
                disabled={!draft.trim() || busy}
                onClick={submit}
              >
                <ArrowUp />
              </button>
            )}
          </div>
          <small>
            <ShieldCheck />{" "}
            {streaming
              ? "Genie is working…"
              : busy
                ? "Syncing your workspace…"
                : "Genie asks before placing an order. All orders are simulated."}
          </small>
          <span role="status" className="sr-only">
            {streaming ? "Generating a response" : turns.at(-1)?.reply}
          </span>
        </footer>
      </main>
      <aside className="desktopcart">{basket}</aside>
      {panel && (
        <Modal
          key={panel}
          kind={panel}
          title={panel === "cart" && proposal ? "Checkout proposal" : titles[panel]}
          close={() => setPanel("")}
        >
          {panel === "cart" && !busy && (pending || turns.at(-1)?.error || chat.notice) && (
            <div className="notice">
              {turns.at(-1)?.error || chat.notice || "Genie needs your approval."}
              <button onClick={() => setPanel("")}>Review chat</button>
            </div>
          )}
          {panel === "limits" ? (
            <>
              <h3>Saved profile</h3>
              <p>
                {diets[profile.diet]} · {money(profile.default_budget_paise)} budget
              </p>
              <p>
                {profile.allergens.length
                  ? "Avoid " + profile.allergens.map(allergenName).join(", ")
                  : "No listed exclusions"}
              </p>
              <h3>Added in this chat</h3>
              <p>{additional.join(" · ") || "No additional restrictions"}</p>
              <small>Profile restrictions always apply. Kitchen cross-contact is possible.</small>
              <button className="outline" disabled={busy} onClick={() => setPanel("prefs")}>
                Edit profile
              </button>
            </>
          ) : panel === "menu" ? (
            nav
          ) : panel === "cart" ? (
            basket
          ) : panel === "orders" ? (
            <PastOrders
              orders={chat.orders}
              open={(id) => {
                setTrack(id);
                setPanel("tracking");
              }}
              page={chat.loadOrders}
            />
          ) : panel === "tracking" ? (
            <Tracking
              id={track}
              busy={busy}
              send={(m, o) => {
                setPanel("");
                return send(m, o);
              }}
            />
          ) : (
            <>
              {panel === "settings" && (
                <div className="identity">
                  <UserRound />
                  {user.name} · {user.email}
                </div>
              )}
              <ProfileForm
                initial={profile}
                onSave={(p) => {
                  save(p);
                  setPanel("");
                  void chat
                    .restore("")
                    .then(() =>
                      chat.setNotice("Preferences saved. Review your cart before checking out again."),
                    );
                }}
              />
              {panel === "settings" && (
                <button className="outline" onClick={logout}>
                  <LogOut />
                  Sign out
                </button>
              )}
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
