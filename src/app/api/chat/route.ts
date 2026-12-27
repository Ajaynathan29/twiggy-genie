import { z } from "zod";
import { chat } from "../../../schemas/chat";
import { protectedRoute, body, failure, json } from "../../../server/auth/http";
import { trustedOrigin } from "../../../server/auth/session";
import { begin, finish, history, ChatConflict, restrictions } from "../../../server/agent/conversation";
import { mcp } from "../../../server/agent/mcp-client";
import { run } from "../../../server/agent/orchestrator";
import { AgentError, type Metrics } from "../../../server/agent/provider";
import { CommerceError } from "../../../server/commerce/errors";

export const maxDuration = 60;

export function GET(req: Request) {
  return protectedRoute(req, async (userId) => {
    const query = z
      .strictObject({ conversationId: z.uuid().optional() })
      .safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!query.success) return failure("invalid_input", 400);
    const result = await history(userId, query.data.conversationId);
    return result ? json(result) : failure("not_found", 404);
  });
}

export function POST(req: Request) {
  const start = performance.now();
  return protectedRoute(req, async (userId) => {
    const input = await body(req, chat);
    const origin = trustedOrigin();
    const job = await begin(userId, input).catch((e) => {
      if (e instanceof ChatConflict) throw failure(e.message, e.status);
      throw e;
    });
    const stop = new AbortController();
    const signal = AbortSignal.any([req.signal, stop.signal, AbortSignal.timeout(48000)]);
    const stream = new ReadableStream({
      cancel() {
        stop.abort();
      },
      async start(controller) {
        const metrics: Metrics = { toolCalls: 0 };
        const elapsed = () => Math.round(performance.now() - start);
        let firstResponseMs: number | undefined;
        const encoder = new TextEncoder();
        let sequence = 0;
        function send(event: string, data: unknown) {
          if (stop.signal.aborted || req.signal.aborted) return;
          if (event !== "conversation") firstResponseMs ??= elapsed();
          controller.enqueue(
            encoder.encode(
              "event: " + event + "\ndata: " + JSON.stringify(data) + "\nid: " + ++sequence + "\n\n",
            ),
          );
        }
        send("conversation", { conversationId: job.id });
        const client = mcp(userId, origin, signal, metrics, send);
        const events: [string, unknown][] = [];
        let reply = "",
          success = false;
        try {
          reply = await run(
            input,
            job.context,
            userId,
            client.call,
            (event, data) => events.push([event, data]),
            signal,
            metrics,
          );
          signal.throwIfAborted();
          await finish(job, reply);
          success = true;
          for (const [event, data] of events) send(event, data);
          for (const text of reply.split(/(?<=\n)/)) send("text", { text });
        } catch (e) {
          const code = signal.aborted
            ? "INTERRUPTED"
            : e instanceof CommerceError
              ? e.code
              : e instanceof AgentError
                ? e.message
                : "CHAT_FAILED";
          reply =
            e instanceof CommerceError
              ? e.message
              : "Could not complete this turn (" + code + "). Check your cart and orders before retrying.";
          job.context.state = "ERROR";
          delete job.context.pending;
          await finish(job, reply).catch(() => {});
          send("error", { code, message: reply, recoverable: true });
        } finally {
          await client.close().catch(() => {});
          const meta = { ...metrics, success, firstResponseMs, totalMs: elapsed(), cost: null };
          console.info(JSON.stringify({ event: "agent_turn", ...meta }));
          send("done", { ...meta, restrictions: restrictions(job.context) });
          if (!stop.signal.aborted) controller.close();
        }
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "private, no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  });
}
