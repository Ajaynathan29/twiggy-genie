import { describe, it, expect, vi } from "vitest";
import { money, readStream, check, changes } from "../src/app/client";
import { displayReply, orderRef, receiptText } from "../src/order-display";
import { chat } from "../src/schemas/chat";
import { randomUUID } from "node:crypto";
import { run } from "../src/server/agent/orchestrator";
import type { Call } from "../src/server/agent/mcp-client";

describe("checkout presentation", () => {
  const id = "e1b824e2-ffdf-49ef-9f4b-aa0a2b1b31be";
  it("uses the first eight hex digits as a display reference", () => {
    expect(orderRef(id)).toBe("#TG-E1B824E2");
  });
  it.each([true, false])("formats new receipts without exposing the UUID (hi=%s)", (hi) => {
    const receipt = receiptText(id, 368000, hi);
    expect(receipt).toContain("#TG-E1B824E2");
    expect(receipt).toContain("₹3,680");
    expect(receipt).not.toContain(id);
  });
  it("normalizes legacy replies and preserves grouped amounts", () => {
    expect(displayReply("Order placed. " + id + " · ₹3680.00")).toBe("Order placed. #TG-E1B824E2 · ₹3,680");
    expect(displayReply("Total ₹1,23,456.78.")).toBe("Total ₹1,23,456.78.");
  });
  it.each([
    [368000, 30, 308000, 0],
    [60000, 35, 0, 5],
    [368000, 35, 308000, 5],
  ])(
    "compares proposed limits %i and %i with the server's original limits",
    (budgetPaise, maxEtaMinutes, increase, extra) => {
      expect(
        changes({
          limits: { diet: "veg", budgetPaise: 60000, maxEtaMinutes: 30 },
          proposedLimits: { budgetPaise, maxEtaMinutes },
        }),
      ).toEqual({ increase, extra });
    },
  );
});

function chunks(text: string, size: number) {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (let offset = 0; offset < bytes.length; offset += size)
        c.enqueue(bytes.slice(offset, offset + size));
      c.close();
    },
  });
}
describe("chat browser protocol", () => {
  it.each([1, 2, 5, 1024])("preserves multiline UTF-8 across %i byte chunks", async (size) => {
    const handle = vi.fn();
    const frame = 'id: 1\r\nevent: text\r\ndata: {"text":\r\ndata: "₹300"}\r\n\r\n';
    const stream = chunks(": hello\n\n" + frame + frame + 'event: done\ndata: {"success":true}\n\n', size);
    await readStream(stream, handle);
    expect(handle.mock.calls.map((c) => c[0])).toEqual([
      { event: "text", data: { text: "₹300" } },
      { event: "done", data: { success: true } },
    ]);
    expect(stream.locked).toBe(false);
  });
  it("reports interruption before terminal event", async () => {
    await expect(readStream(chunks("event: tool_start\ndata: {}\n\n", 5), vi.fn())).rejects.toThrow(
      "Interrupted",
    );
  });
  it("releases malformed streams", async () => {
    const s = chunks("event: approval\ndata: {bad}\n\n", 2);
    await expect(readStream(s, vi.fn())).rejects.toThrow();
    expect(s.locked).toBe(false);
  });
  it("does not process frames after done", async () => {
    const fn = vi.fn();
    await readStream(chunks("event: done\ndata: {}\n\nevent: approval\ndata: {}\n\n", 999), fn);
    expect(fn).toHaveBeenCalledOnce();
  });
  it("surfaces version conflicts", async () => {
    await expect(
      check(Response.json({ error: { code: "CART_VERSION_CONFLICT" } }, { status: 409 })),
    ).rejects.toThrow(/changed/);
  });
  it("formats paise with Indian grouping", () => expect(money(12345678)).toBe("₹1,23,456.78"));
  const request = { clientMessageId: randomUUID(), conversationId: randomUUID() };
  const control = { action: "add", dishId: "D0001", version: 0 };
  it("requires a conversation for selecting cards", () =>
    expect(chat.safeParse({ clientMessageId: randomUUID(), control }).success).toBe(false));
  it("requires versions for edits", () =>
    expect(
      chat.safeParse({ ...request, control: { action: "edit", quantity: 2, itemId: randomUUID() } }).success,
    ).toBe(false));
  it("rejects combined confirmation and edits", () =>
    expect(
      chat.safeParse({
        ...request,
        control,
        button: { kind: "purchase", requestId: randomUUID(), approve: true },
      }).success,
    ).toBe(false));
  it("rejects client pricing", () =>
    expect(chat.safeParse({ ...request, control: { ...control, price: 1 } }).success).toBe(false));
  it("rejects an old card instead of resolving by list position", async () => {
    const call = vi.fn();
    await expect(
      run(
        chat.parse({ ...request, control }),
        { cards: [] },
        "owner",
        call as Call,
        vi.fn(),
        new AbortController().signal,
        { toolCalls: 0 },
      ),
    ).rejects.toMatchObject({ code: "DISH_NOT_FOUND" });
    expect(call).not.toHaveBeenCalled();
  });
  it("does not submit an edit against a changed cart", async () => {
    const call = vi.fn().mockResolvedValue({ version: 3, items: [] });
    const edit = { action: "edit", itemId: randomUUID(), quantity: 2, version: 2 };
    await expect(
      run(
        chat.parse({ ...request, control: edit }),
        {},
        "owner",
        call as Call,
        vi.fn(),
        new AbortController().signal,
        { toolCalls: 0 },
      ),
    ).rejects.toMatchObject({ code: "CART_VERSION_CONFLICT" });
    expect(call).toHaveBeenCalledExactlyOnceWith("view_cart", {});
  });
});
