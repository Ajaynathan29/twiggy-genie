import type { Card, Chat, Preview } from "@/schemas/chat";
import type { getCart } from "@/server/commerce/cart";

export type User = { id: string; name: string; email: string };
export type Profile = {
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  diet: string;
  allergens: string[];
  default_budget_paise: number;
};
export type Cart = Awaited<ReturnType<typeof getCart>>;
export type Order = {
  orderId: string;
  restaurant: { name: string };
  totalPaise: number;
  status: string;
  estimatedDeliveryMinutes: number;
  createdAt: string;
  estimatedDeliveryAt?: string;
  events?: { status: string; at: string }[];
  cancellable: boolean;
  items?: Preview["items"];
};
export type Orders = { items: Order[]; page: number; hasMore: boolean };
export type Recent = { id: string; updatedAt: string; title: string };
export type Approval = Omit<NonNullable<Chat["button"]>, "approve"> & { expiresAt?: string };
export type Quote = Omit<Preview, "confirmationId" | "nextAction">;
export type Restrictions = {
  diet?: string;
  allergens?: string[];
  budget?: number;
  maxEtaMinutes?: number;
  maxPrice?: number;
};
export type History = {
  restrictions?: Restrictions;
  id: string;
  cards?: Card[];
  orderId?: string;
  preview?: Quote;
  approval?: Approval;
  state: string;
  busy: boolean;
  turns: { clientMessageId: string; message: string; reply: string | null }[];
};
export type Trace = {
  name: string;
  description?: string;
  success?: boolean;
  durationMs?: number;
  resultCount?: number;
  message?: string;
};
export type Turn = {
  key: string;
  message: string;
  reply: string;
  traces: Trace[];
  cards?: Card[];
  selection?: Card;
  preview?: Quote;
  approval?: Approval;
  amount?: number;
  orderId?: string;
  error?: string;
  question?: string;
  loading?: boolean;
};
export type Send = (message: string, options?: Pick<Chat, "control" | "button">) => Promise<void>;
export const diets: Record<string, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Nonvegetarian",
};
export const label = (s: string) => s.replaceAll("_", " ").toLowerCase();
export { money } from "../order-display";
export const allergenName = (value: string) =>
  (({ peanut: "peanuts", tree_nut: "tree nuts", egg: "eggs" }) as Record<string, string>)[value] ??
  label(value);
export function changes(q: Pick<Quote, "proposedLimits" | "limits">) {
  const { budgetPaise, maxEtaMinutes } = q.limits;
  const increase = Math.max(0, (q.proposedLimits?.budgetPaise ?? budgetPaise) - budgetPaise);
  const extra =
    maxEtaMinutes === undefined
      ? 0
      : Math.max(0, (q.proposedLimits?.maxEtaMinutes ?? maxEtaMinutes) - maxEtaMinutes);
  return { increase, extra };
}
export const date = (s: string) =>
  new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const problems: Record<string, string> = {
  PROVIDER_TIMEOUT: "Genie took too long to respond. Try a shorter search.",
  PROVIDER_RATE_LIMIT: "Genie is handling too many requests. Please wait a minute.",
  RATE_LIMIT: "Please wait a minute before sending more messages.",
  CART_VERSION_CONFLICT: "Your cart changed in another window. Check the latest quantities.",
  CONFIRMATION_INVALIDATED: "Your cart has changed. Start checkout again.",
  CONFIRMATION_EXPIRED: "Your preview expired. Start checkout again.",
  BUSY: "This conversation is still updating. Refresh in a moment.",
  DUPLICATE: "This message has already been submitted.",
  invalid_input: "Check the details and try again. Never include passwords or tokens.",
};
export class HttpError extends Error {
  constructor(
    public status: number,
    code?: string,
  ) {
    super(
      status === 429
        ? problems.RATE_LIMIT
        : status === 401
          ? "Your session has expired. Sign in again."
          : (problems[code ?? ""] ?? "Couldn’t complete the request. Please try again."),
    );
  }
}
export async function check(r: Response) {
  if (!r.ok) {
    const info = await r.json().catch(() => null);
    throw new HttpError(r.status, info?.error?.code);
  }
  return r;
}
export async function api<T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const r = await check(
    await fetch("/api/" + path, {
      method,
      cache: "no-store",
      signal,
      ...(body !== undefined
        ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : {}),
    }),
  );
  const v = await r.json();
  return v?.success && "data" in v ? v.data : v;
}

type Events = {
  conversation: { conversationId: string };
  tool_start: Trace;
  tool_end: Trace;
  recommendations: { cards: Card[] };
  selection: Card;
  cart: { version: number };
  clarification: { question: string };
  preview: Quote;
  approval: Approval;
  high_value: { totalPaise: number };
  receipt: { orderId: string };
  tracking: Order;
  text: { text: string };
  error: { code: string; message: string };
  done: { success: boolean; restrictions?: Restrictions };
};
type Frame = { [K in keyof Events]: { event: K; data: Events[K] } }[keyof Events];
export async function readStream(stream: ReadableStream<Uint8Array>, handle: (f: Frame) => void) {
  const reader = stream.getReader(),
    decoder = new TextDecoder(),
    seen = new Set<string>();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      if (done && buffer.trim()) frames.push(buffer);
      for (const frame of frames) {
        const lines = frame.split(/\r?\n/);
        const field = (k: string) =>
          lines
            .filter((l) => l.startsWith(k + ":"))
            .map((l) => l.slice(k.length + 1).replace(/^ /, ""))
            .join("\n");
        const id = field("id"),
          event = field("event"),
          payload = field("data");
        if (!event || !payload || (id && seen.has(id))) continue;
        if (id) seen.add(id);
        handle({ event, data: JSON.parse(payload) } as Frame);
        if (event === "done") return;
      }
      if (done) throw Error("Interrupted stream");
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
