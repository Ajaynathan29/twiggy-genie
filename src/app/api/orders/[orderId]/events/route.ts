import { setTimeout as delay } from "node:timers/promises";
import { commerce, commerceUser } from "@/server/commerce/http";
import { trackOrder } from "@/server/commerce/tracking";

export function GET(req: Request, ctx: RouteContext<"/api/orders/[orderId]/events">) {
  return commerce(req, async userId => {
    const orderId = (await ctx.params).orderId;
    let current = await trackOrder(userId, orderId);
    const stop = new AbortController();
    const signal = AbortSignal.any([req.signal, stop.signal]);
    const end = Date.now() + 20000;
    const stream = new ReadableStream({
      async start(controller) {
        const encode = new TextEncoder();
        let last = "";
        try {
          while (!signal.aborted) {
            if (last !== current.status) {
              last = current.status;
              const event = JSON.stringify({ orderId, status: last, cancellable: current.cancellable,
                events: current.events });
              controller.enqueue(encode.encode("retry: 5000\nid: " + last + "\nevent: status\ndata: " + event + "\n\n"));
            }
            if (!current.nextTransitionAt || Date.now() >= end) break;
            const pause = Math.min(8000, Math.max(1000, current.nextTransitionAt.getTime() - Date.now() + 100));
            if (Date.now() + pause >= end) break;
            await delay(pause, undefined, { signal });
            if (await commerceUser(req) !== userId || signal.aborted) break;
            current = await trackOrder(userId, orderId);
          }
        } catch {
          // A disconnected client or transient failure can resume from persisted events.
        } finally {
          if (!signal.aborted) controller.close();
        }
      },
      cancel() { stop.abort(); },
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream",
      "Cache-Control": "private, no-store, no-transform", "X-Accel-Buffering": "no" } });
  });
}
