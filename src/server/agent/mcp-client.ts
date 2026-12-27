import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import { inputs, outputs, failure, type ToolName } from "../mcp/schemas";
import { CommerceError, type Code } from "../commerce/errors";
import { issueBrowserCredential } from "./credential";
import { AgentError, type Metrics } from "./provider";

export type Call = <K extends ToolName>(
  name: K,
  args: z.infer<(typeof inputs)[K]>,
) => Promise<z.infer<(typeof outputs)[K]>>;
export type Emit = (event: string, data: unknown) => void;
const actions: Record<ToolName, string> = {
  search_restaurants: "Searching restaurants",
  get_menu: "Checking menu",
  view_cart: "Reading cart",
  add_to_cart: "Updating cart",
  preview_order: "Preparing preview",
  place_order: "Placing approved order",
  track_order: "Checking order",
  cancel_order: "Cancelling order",
};

export function mcp(userId: string, origin: string, signal: AbortSignal, metrics: Metrics, emit: Emit) {
  const client = new Client({ name: "genie", version: "1" });
  const transport = new StreamableHTTPClientTransport(new URL("/mcp", origin), {
    requestInit: { headers: { Authorization: issueBrowserCredential(userId) }, redirect: "error" },
    fetch: async (url, init) => {
      if (new URL(url instanceof Request ? url.url : String(url)).origin !== origin)
        throw new AgentError("UNTRUSTED_ORIGIN");
      return fetch(url, {
        ...init,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000), ...(init?.signal ? [init.signal] : [])]),
      });
    },
  });
  let connected = false;
  const limit = z.coerce.number().int().min(1).max(8).catch(5).parse(process.env.AGENT_MAX_TOOL_CALLS);
  const call: Call = async <K extends ToolName>(name: K, args: z.infer<(typeof inputs)[K]>) => {
    signal.throwIfAborted();
    if (metrics.toolCalls >= limit) throw new AgentError("STEP_LIMIT");
    const start = performance.now();
    emit("tool_start", { name, description: actions[name] });
    let trace: { durationMs: number; resultCount?: number } | undefined;
    try {
      if (!connected) {
        await client.connect(transport, { signal, timeout: 12000 });
        connected = true;
      }
      metrics.toolCalls++;
      const result = await client.callTool({ name, arguments: inputs[name].parse(args) }, undefined, {
        signal,
        timeout: 12000,
      });
      trace = z
        .object({ durationMs: z.number(), resultCount: z.number().optional() })
        .safeParse(result._meta?.trace).data;
      if (result.isError) {
        const code = failure.parse(result.structuredContent).error.code;
        throw new CommerceError(code as Code, 409);
      }
      const data = outputs[name].parse(result.structuredContent) as z.infer<(typeof outputs)[K]>;
      emit("tool_end", {
        name,
        success: true,
        durationMs: trace?.durationMs ?? Math.round(performance.now() - start),
        resultCount:
          "recommendations" in data && data.recommendations
            ? data.recommendations.length
            : trace?.resultCount,
      });
      return data;
    } catch (e) {
      const error =
        e instanceof CommerceError
          ? e
          : new AgentError(
              e instanceof Error && /timeout|timed out/i.test(e.message) ? "TOOL_TIMEOUT" : "TOOL_FAILED",
            );
      emit("tool_end", {
        name,
        success: false,
        durationMs: trace?.durationMs ?? Math.round(performance.now() - start),
        message: error.message,
      });
      throw error;
    }
  };
  return { call, close: () => client.close() };
}
