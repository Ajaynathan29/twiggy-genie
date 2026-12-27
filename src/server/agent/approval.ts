import { randomUUID } from "node:crypto";
import { orderRef, receiptText } from "../../order-display";
import type { Chat, Context, Preview } from "../../schemas/chat";
import { approveOrder } from "../commerce/checkout";
import { CommerceError } from "../commerce/errors";
import type { Call, Emit } from "./mcp-client";

export const money = (paise: number) => "₹" + (paise / 100).toFixed(2);
export function lines(value: { items: { name: string; quantity: number }[]; totalPaise: number }) {
  return value.items.map((i) => i.quantity + " × " + i.name).join(", ") + " · " + money(value.totalPaise);
}

const approvalStates = {
  limits: "LIMIT_APPROVAL_PENDING",
  high: "AWAITING_HIGH_VALUE_CONFIRMATION",
  cancel: "CANCEL_PENDING",
  purchase: "AWAITING_CONFIRMATION",
} as const;

export function request(
  ctx: Context,
  emit: Emit,
  kind: NonNullable<Context["pending"]>["kind"],
  preview?: Preview,
  challengeId?: string,
) {
  const requestId = randomUUID();
  ctx.pending = { kind, requestId, preview, challengeId };
  ctx.state = approvalStates[kind];
  emit("approval", { kind, requestId, expiresAt: preview?.expiresAt });
}

export function review(ctx: Context, emit: Emit, preview: Preview) {
  const { confirmationId, nextAction, ...safe } = preview;
  void confirmationId;
  void nextAction;
  emit("preview", safe);
  const limits = preview.state === "LIMIT_PENDING" ? preview.proposedLimits : null;
  request(ctx, emit, limits ? "limits" : "purchase", preview);
  const { diet, allergens } = preview.limits;
  const restrictions = [diet, ...(allergens ?? []).map((a) => "no " + a)].join(", ");
  return [
    preview.restaurant.name,
    lines(preview),
    preview.estimatedDeliveryMinutes + " min",
    restrictions,
    ...preview.warnings,
    limits
      ? "Approve limits of " +
        money(limits.budgetPaise) +
        (limits.maxEtaMinutes === null ? "" : " and " + limits.maxEtaMinutes + " min") +
        " for this checkout only?"
      : ctx.language === "hi"
        ? "Order confirm karein?"
        : "Confirm this order?",
  ].join("\n");
}

export async function decide(
  input: Chat,
  ctx: Context,
  userId: string,
  call: Call,
  emit: Emit,
  signal: AbortSignal,
) {
  const p = ctx.pending;
  const text = input.message ?? "";
  const button = input.button;
  if (button && (!p || button.kind !== p.kind || p.requestId !== button.requestId))
    throw new CommerceError("INVALID_CONFIRMATION");
  if (p && approvalStates[p.kind] !== ctx.state) throw new CommerceError("INVALID_CONFIRMATION");
  const yes =
    button?.approve ??
    (/^(yes|confirm|haan)[.!]?$/i.test(text) ||
      (p?.kind !== "cancel" &&
        p?.kind !== "limits" &&
        /^(place the order|confirm order|order confirm karo)[.!]?$/i.test(text)));
  const no = button ? !button.approve : /^(no|reject|stop|nahi|cancel|never mind)[.!]?$/i.test(text);
  delete ctx.pending;
  ctx.state = "IDLE";
  if (no) return "No action taken.";
  if (!yes) return;
  if (!p) return "There’s no pending approval. Ask for checkout to review your cart.";
  signal.throwIfAborted();
  if (p.kind === "cancel" && ctx.orderId) {
    const result = await call("cancel_order", { orderId: ctx.orderId });
    emit("tracking", result);
    return "Order " + orderRef(result.orderId) + " cancelled.";
  }
  const q = p.preview;
  if (!q || !(Date.parse(q.expiresAt) > Date.now())) throw new CommerceError("CONFIRMATION_EXPIRED");
  const confirmationId = q.confirmationId;
  if (p.kind === "limits" && q.proposedLimits)
    return review(
      ctx,
      emit,
      await call("preview_order", { approveLimits: { confirmationId, approve: true, ...q.proposedLimits } }),
    );
  if (
    q.state !== "PREVIEWED" ||
    (p.kind === "high" ? !p.challengeId : p.kind !== "purchase" || !!p.challengeId)
  )
    throw new CommerceError("INVALID_CONFIRMATION");
  const approved = await approveOrder(
    { userId, channel: "browser" },
    { confirmationId, approve: true, challengeId: p.challengeId },
  );
  if ("challengeId" in approved) {
    request(ctx, emit, "high", q, approved.challengeId);
    emit("high_value", { totalPaise: q.totalPaise, expiresAt: q.expiresAt });
    return money(q.totalPaise) + " exceeds ₹2,000. Confirm this amount separately?";
  }
  if (!("state" in approved) || approved.state !== "READY_TO_PLACE")
    throw new CommerceError("INVALID_CONFIRMATION");
  const receipt = await call("place_order", { confirmationId });
  if (!("orderId" in receipt)) throw new CommerceError("INVALID_CONFIRMATION");
  ctx.state = "ORDER_PLACED";
  ctx.orderId = receipt.orderId;
  delete ctx.selected;
  delete ctx.swap;
  emit("receipt", receipt);
  return receiptText(receipt.orderId, receipt.totalPaise, ctx.language === "hi");
}
