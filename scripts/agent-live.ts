import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const origin = "http://localhost:3000";
async function post(path: string, data: unknown, cookie = "", method = "POST") {
  return fetch(origin + "/api/" + path, {
    method,
    headers: { origin, cookie, "content-type": "application/json" },
    body: JSON.stringify(data),
    redirect: "error",
  });
}
async function signup() {
  const r = await post("auth/sign-up/email", {
    email: randomUUID() + "@example.invalid",
    password: randomUUID(),
    name: "Chat test",
  });
  assert.equal(r.status, 200);
  return r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}
async function main() {
  assert.equal((await post("chat", {})).status, 401);
  const cookie = await signup();
  const profile = {
    diet: "veg",
    city: "Bengaluru",
    latitude: 12.9716,
    longitude: 77.5946,
    address: "Simulated test",
    allergens: [],
    default_budget_paise: 300000,
  };
  assert.equal((await post("profile", profile, cookie, "PUT")).status, 200);
  let conversationId: string | undefined;
  async function say(message: string, repeat = false) {
    const input = { message, clientMessageId: randomUUID(), conversationId };
    const r = await post("chat", input, cookie);
    assert.equal(r.status, 200);
    const raw = await r.text();
    assert.ok(!/confirmationId|challengeId|bearer |AIza|genie\./i.test(raw));
    const events = raw
      .trim()
      .split("\n\n")
      .map((s) => s.split("\n"));
    const data = (name: string) =>
      events.filter(([event]) => event === "event: " + name).map(([, value]) => JSON.parse(value.slice(6)));
    console.log(
      message,
      data("text")
        .map((v) => v.text)
        .join(""),
      data("tool_end"),
      data("done"),
      data("error"),
    );
    assert.ok(data("done")[0]?.success);
    conversationId = data("conversation")[0].conversationId;
    if (repeat) assert.equal((await post("chat", input, cookie)).status, 409);
    return data;
  }
  const high = process.argv.includes("--high");
  const swap = process.argv.includes("--swap");
  const first = await say(
    swap ? "Peanuts nahi chahiye" : high
      ? "Bhai 300 ke andar spicy veg food dikhao, peanuts nahi chahiye."
      : "Find vegetarian food under ₹300 without peanuts.",
  );
  if (!swap) assert.ok(first("done")[0].totalTokens > 0);
  const cards = first("recommendations")[0].cards;
  assert.ok(cards.length >= 2);
  const url = origin + "/api/chat?conversationId=" + conversationId;
  assert.equal((await fetch(url, { headers: { cookie: await signup() } })).status, 404);
  await say("Show me the second option.");
  const add = await say("Add that to my cart.", true);
  assert.equal(add("cart")[0].items[0].dishId, cards[1].dishId);
  assert.ok(add("cart")[0].limits.allergens.includes("peanut"));
  const edit = await say(high ? "Make it 24." : "Make it two.");
  if (edit("approval").length) {
    assert.equal(edit("approval")[0].kind, "limits");
    assert.equal((await say("Yes", true))("approval")[0].kind, "purchase");
  } else {
    assert.equal(edit("cart")[0].items[0].quantity, 2);
    if (swap) {
      const options = (await say("Swap it for something less spicy."))("recommendations")[0].cards;
      assert.ok(options.length && options[0].spice < cards[1].spice);
      await say("First one");
      const replaced = (await say("Add it"))("cart")[0];
      assert.equal(replaced.items.length, 1);
      assert.equal(replaced.items[0].dishId, options[0].dishId);
      assert.equal(replaced.items[0].quantity, 2);
      await say("Checkout");
      await say("Remove it");
      assert.equal((await say("Yes"))("receipt").length, 0);
      console.log("PASS real MCP replacement and preview abandonment");
      return;
    }
    await say("Proceed to checkout.");
  }
  const consent = await say("Confirm order", true);
  if (high) {
    assert.equal(consent("approval")[0].kind, "high");
    assert.ok(!consent("receipt").length);
    assert.ok((await say("Order confirm karo", true))("receipt").length);
    await say("Track my order");
    await say("Cancel my order");
    assert.equal((await say("Yes"))("tracking")[0].status, "CANCELLED");
  } else assert.ok(consent("receipt").length);
  assert.ok(!(await say("Yes"))("receipt").length);
  const history = await fetch(url, { headers: { cookie } });
  assert.equal((await history.json()).state, "IDLE");
  console.log("PASS authenticated Gemini, MCP, consent, isolation, replay and history");
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : "failed");
  process.exitCode = 1;
});
