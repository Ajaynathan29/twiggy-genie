import { useState, useEffect, useRef, useCallback } from "react";
import { displayReply } from "../order-display";
import type { Restrictions } from "./client";
import {
  api,
  check,
  HttpError,
  readStream,
  problems,
  type Send,
  type History,
  type Recent,
  type Turn,
  type Cart,
  type Orders,
} from "./client";

export function useChat(user: string) {
  const [id, setId] = useState(""),
    [restrictions, setRestrictions] = useState<Restrictions>({}),
    [turns, setTurns] = useState<Turn[]>([]),
    [recent, setRecent] = useState<Recent[]>(),
    [cart, setCart] = useState<Cart>(),
    [orders, setOrders] = useState<Orders>(),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(true),
    [streaming, setStreaming] = useState(false);
  const lock = useRef(true),
    abort = useRef<AbortController | null>(null),
    stick = useRef(true);
  const storage = "twiggy:" + user;
  const remember = useCallback(
    (key: string) => {
      setId(key);
      localStorage.setItem(storage, key);
    },
    [storage],
  );
  const refresh = useCallback(async () => {
    const [basket, list] = await Promise.allSettled([api<Cart>("cart"), api<Recent[]>("chat")]);
    if (basket.status === "fulfilled") setCart(basket.value);
    else {
      setCart(undefined);
      setNotice("Couldn’t load the cart. Refresh to try again.");
    }
    if (list.status === "fulfilled") setRecent(list.value);
    else {
      setRecent([]);
      setNotice("Couldn’t load recent conversations. Refresh to try again.");
    }
  }, []);
  const load = useCallback(
    async (key: string) => {
      if (!key) {
        remember("");
        setRestrictions({});
        setTurns([]);
        return;
      }
      const h = await api<History>("chat?conversationId=" + encodeURIComponent(key));
      remember(key);
      setRestrictions(h.restrictions ?? {});
      setTurns(
        h.turns.map((t, i) => {
          const current = i === h.turns.length - 1;
          return {
            key: t.clientMessageId,
            message: t.message,
            reply: displayReply(t.reply ?? "This reply was interrupted. Check your cart and orders."),
            traces: [],
            ...(current && {
              approval: h.approval,
              preview: h.preview,
              orderId: h.orderId,
              cards: h.state === "RECOMMENDING" ? h.cards : undefined,
            }),
          };
        }),
      );
      if (h.busy) setNotice("This conversation is still updating. Refresh in a moment.");
    },
    [remember],
  );
  const restore = useCallback(
    async (key: string) => {
      setBusy(true);
      lock.current = true;
      stick.current = true;
      setNotice("");
      try {
        await Promise.all([refresh(), load(key)]);
      } catch (e) {
        setNotice(e instanceof HttpError ? e.message : "Couldn’t load the conversation. Please refresh.");
      } finally {
        setBusy(false);
        lock.current = false;
      }
    },
    [load, refresh],
  );
  useEffect(() => {
    const timer = setTimeout(() => void restore(localStorage.getItem(storage) ?? ""), 0);
    return () => {
      clearTimeout(timer);
      abort.current?.abort();
    };
  }, [restore, storage]);
  async function loadOrders(page = 1) {
    setOrders(undefined);
    try {
      setOrders(await api<Orders>("orders?page=" + page));
    } catch {
      setNotice("Unable to load orders. Try again.");
      setOrders({ items: [], page: 1, hasMore: false });
    }
  }
  const send: Send = async (message, options) => {
    if (lock.current || !message.trim()) return;
    lock.current = true;
    setBusy(true);
    setStreaming(true);
    setNotice("");
    stick.current = true;
    const controller = new AbortController();
    abort.current = controller;
    const key = crypto.randomUUID();
    let conversation = id,
      recover = false;
    const current: Turn = { key, message, reply: "", traces: [], loading: true };
    function publish() {
      const snapshot = { ...current, traces: [...current.traces] };
      setTurns((prev) => [...prev.filter((t) => t.key !== key), snapshot]);
    }
    publish();
    try {
      const r = await check(
        await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: id || undefined,
            clientMessageId: key,
            ...(options ?? { message }),
          }),
        }),
      );
      if (!r.body) throw Error();
      await readStream(r.body, (f) => {
        switch (f.event) {
          case "conversation":
            conversation = f.data.conversationId;
            remember(conversation);
            break;
          case "tool_start":
            current.traces.push(f.data);
            break;
          case "tool_end": {
            const idx = current.traces.findIndex((x) => x.name === f.data.name && x.success === undefined);
            if (idx < 0) current.traces.push(f.data);
            else current.traces[idx] = f.data;
            break;
          }
          case "recommendations":
            current.cards = f.data.cards;
            break;
          case "selection":
            current.selection = f.data;
            break;
          case "clarification":
            current.question = f.data.question;
            break;
          case "cart":
            // Discard stale quantities until we have the full REST projection with totals.
            setCart((old) => (old?.version === f.data.version ? old : undefined));
            break;
          case "preview":
            current.preview = f.data;
            break;
          case "approval":
            current.approval = f.data;
            break;
          case "high_value":
            current.amount = f.data.totalPaise;
            break;
          case "receipt":
          case "tracking":
            current.orderId = f.data.orderId;
            break;
          case "text":
            current.reply += f.data.text;
            break;
          case "error":
            current.error = problems[f.data.code] ?? f.data.message;
            recover = ["TOOL_FAILED", "TOOL_TIMEOUT", "INTERRUPTED", "CHAT_FAILED"].includes(f.data.code);
            break;
          case "done":
            current.reply = displayReply(current.reply);
            if (f.data.restrictions) setRestrictions(f.data.restrictions);
            current.loading = false;
            break;
        }
        publish();
      });
    } catch (e) {
      current.loading = false;
      current.error = e instanceof HttpError ? e.message : "The connection was interrupted.";
      recover = !(e instanceof HttpError) || e.status >= 500 || e.status === 409;
      publish();
    } finally {
      setStreaming(false);
      abort.current = null;
      if (recover) {
        const results = await Promise.allSettled([refresh(), load(conversation), api<Orders>("orders")]);
        const latest = results[2].status === "fulfilled" ? results[2].value.items[0] : undefined;
        setNotice(
          (controller.signal.aborted ? "Stopped. " : current.error + " ") +
            (latest
              ? "Latest order: " + latest.restaurant.name + " · " + latest.status.replaceAll("_", " ") + ". "
              : "") +
            "Check your cart and order history before retrying.",
        );
      } else await refresh();
      lock.current = false;
      setBusy(false);
    }
  };
  return {
    id,
    restrictions,
    turns,
    recent,
    cart,
    orders,
    notice,
    setNotice,
    busy,
    streaming,
    send,
    restore,
    loadOrders,
    stop: () => abort.current?.abort(),
    stick,
  };
}
