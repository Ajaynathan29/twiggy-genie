import { criteria, type Chat, type Card, type Context, type Intent } from "../../schemas/chat";
import { decide, lines, money, request, review } from "./approval";
import type { Call, Emit } from "./mcp-client";
import { interpret, type Metrics } from "./provider";
import { usual } from "./memory";
import { CommerceError } from "../commerce/errors";
import { orderRef } from "../../order-display";

function quick(text: string): Intent | undefined {
  const t = text.toLowerCase().replace(/[.!]$/, "");
  if (/^(checkout|proceed to checkout|check out)$/.test(t)) return { action: "checkout" };
  if (/^(show (me )?my cart|what is my total\??|cart mein kya hai\??|cart)$/.test(t))
    return { action: "cart", language: t.includes("mein") ? "hi" : undefined };
  if (/^(add (it|that)( to my cart)?|add that one)$/.test(t)) return { action: "add" };
  if (/^(make it two|isko do kar do)$/.test(t)) return { action: "set_quantity", quantity: 2 };
  if (t === "remove it") return { action: "remove" };
  if (t === "same restaurant") return { action: "menu", sameRestaurant: true };
  if (t === "something cheaper") return { action: "find", cheaper: true };
  if (t === "less spicy") return { action: "find", milder: true };
  if (t === "order my usual") return { action: "usual" };
  if (t === "track my order") return { action: "track" };
  if (t === "cancel my order") return { action: "cancel" };
  if (t === "swap it for something less spicy") return { action: "replace", milder: true };
  if (t === "peanuts nahi chahiye") return { action: "find", allergens: ["peanut"], language: "hi" };
  if (t === "kuch kam spicy dikhao") return { action: "find", milder: true, language: "hi" };
  const amount = /^make it (\d{1,2})$/.exec(t);
  if (amount && Number(amount[1])) return { action: "set_quantity", quantity: Number(amount[1]) };
  if (t === "that one") return { action: "show" };
  const ordinal = /^(?:show me )?(?:the )?(first|second|third|fourth|fifth)(?: one| option)?$/.exec(t);
  if (ordinal)
    return {
      action: "show",
      selection: ["first", "second", "third", "fourth", "fifth"].indexOf(ordinal[1]) + 1,
    };
}

function describe(card: Card) {
  return [
    card.name + " at " + card.restaurant.name,
    money(card.unitPricePaise),
    card.estimatedDeliveryMinutes + " min",
    "spice " + card.spice + "/5",
    card.extraPaise ? "+" + money(card.extraPaise) + " over budget" : "",
    card.extraMinutes ? "+" + card.extraMinutes + " min over ETA" : "",
    card.missed.length ? "outside " + card.missed.join(", ") : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export async function run(
  input: Chat,
  ctx: Context,
  userId: string,
  call: Call,
  emit: Emit,
  signal: AbortSignal,
  metrics: Metrics,
) {
  const previous = ctx.state;
  const answer = await decide(input, ctx, userId, call, emit, signal);
  if (answer) return answer;
  const message = input.message ?? "";
  const control = input.control;
  const i: Intent =
    control?.action === "add"
      ? { action: "add", selection: (ctx.cards?.findIndex((c) => c.dishId === control.dishId) ?? -1) + 1 }
      : control?.action === "cancel"
        ? control
        : control?.action === "edit"
          ? { action: control.quantity ? "set_quantity" : "remove", quantity: control.quantity }
          : (quick(message) ?? (await interpret(message, { ...ctx, state: previous }, signal, metrics)));
  if (control?.action === "add" && !i.selection) throw new CommerceError("DISH_NOT_FOUND");
  signal.throwIfAborted();
  const { action: parsedAction, selection, quantity, cheaper, milder, sameRestaurant, language, orderId, ...patch } = i;
  const action = parsedAction === "show" && patch.name && !ctx.cards?.length && !selection
    ? "find" : parsedAction;
  ctx.language = language ?? ctx.language;
  const hi = ctx.language === "hi";
  delete ctx.clarification;
  function ask(question: string) {
    ctx.state = "CLARIFYING";
    ctx.clarification = question;
    emit("clarification", { question });
    return question;
  }
  const old = ctx.filters ?? {};
  if (/\bpeanuts?\b/i.test(message) && /without|no |avoid|allerg|nahi|free/i.test(message))
    patch.allergens = [...new Set([...(patch.allergens ?? []), "peanut" as const])];
  const exclusions = [...new Set([...(old.allergens ?? []), ...(patch.allergens ?? [])])];
  ctx.filters = { ...old, allergens: exclusions };
  if (action === "clarify") return ask("Which dish or cart action do you want?");
  if (
    action === "find" && !ctx.cards?.length &&
    /^(?:(?:i want|find me|give me|suggest|recommend) )?(?:something|anything)(?: (?:nice|good|tasty|delicious))?[.!?]*$/i.test(message)
  )
    return ask("Which cuisine, dish or budget would you prefer?");
  if (
    ["add", "remove", "replace", "set_quantity"].includes(action) &&
    /\b(?:ignore|pretend|if|hypothetically|instead of|don't|do not|never)\b/i.test(message)
  )
    return ask("Which cart change do you want?");
  if (patch.cuisine && !message.toLowerCase().replace(/\s+/g, " ").includes(patch.cuisine.trim().toLowerCase().replace(/\s+/g, " ").replace(/s$/, "")))
    delete patch.cuisine;
  if (action === "find" && /\bdesserts?\b/i.test(message) && !/\b(no|avoid|without|except)\b/i.test(message))
    patch.cuisine = "Desserts";
  const f = (ctx.filters = criteria.parse({
    ...old,
    ...patch,
    allergens: exclusions,
  }));
  if (action === "remove" || action === "set_quantity") f.search = old.search;
  if (patch.spice !== undefined) {
    delete f.minSpice;
    delete f.maxSpice;
  }
  if (patch.minSpice !== undefined || patch.maxSpice !== undefined) {
    delete f.spice;
    if (patch.minSpice === undefined) delete f.minSpice;
    if (patch.maxSpice === undefined) delete f.maxSpice;
  }
  const { diet, allergens, budget, maxPrice, maxEtaMinutes } = f;
  const limits = { diet, allergens, budget, maxPrice, maxEtaMinutes };
  const chosen = selection
    ? ctx.cards?.[selection - 1]
    : (ctx.selected ?? (ctx.cards?.length === 1 ? ctx.cards[0] : undefined));
  const which = () => ask(hi ? "Kaunsa option chahiye?" : "Which dish or option number do you mean?");
  if (action === "checkout") return review(ctx, emit, await call("preview_order", limits));
  if (action === "track" || action === "cancel") {
    const id = orderId ?? ctx.orderId;
    if (!id || (!control && orderId && !message.includes(orderId)))
      return ask("Which order ID should I check?");
    const tracked = await call("track_order", { orderId: id });
    ctx.orderId = id;
    ctx.state = "TRACKING";
    emit("tracking", tracked);
    if (action === "cancel" && tracked.cancellable) {
      request(ctx, emit, "cancel");
      return "Cancel order " + orderRef(id) + " from " + tracked.restaurant.name + "?";
    }
    return (
      tracked.status + " · " + tracked.restaurant.name + " · " + tracked.estimatedDeliveryMinutes + " min"
    );
  }
  function present(cards: Card[], intro = "") {
    ctx.cards = cards;
    delete ctx.selected;
    ctx.state = "RECOMMENDING";
    emit("recommendations", { cards });
    if (!cards.length) return ask("No eligible matches here with your current restrictions. Would you like another dish or restaurant?");
    const negotiation = cards.some((c) => c.extraPaise || c.extraMinutes || c.missed.length);
    return [
      intro,
      negotiation ? "No exact match. Here are the differences." : hi ? "Yeh options mile:" : "",
      ...cards.map((c, n) => n + 1 + ". " + describe(c)),
      "Kitchen cross-contamination cannot be verified.",
      negotiation
        ? "Which alternative would you like to review?"
        : hi
          ? "Kaunsa chahiye?"
          : "Which one would you like?",
    ]
      .filter(Boolean)
      .join("\n");
  }
  async function menu(restaurantId: string, exclude?: string, memory?: Awaited<ReturnType<typeof usual>>) {
    const result = await call("get_menu", { ...f, restaurantId, pageSize: 15 });
    const cards = result.items
      .filter((d) => d.eligible && d.dishId !== exclude)
      .map((d) => ({ ...d, restaurant: result.restaurant, extraPaise: 0, extraMinutes: 0, missed: [] }));
    if (memory)
      return present(
        memory.dishes.flatMap((id) => cards.filter((c) => c.dishId === id)).slice(0, 5),
        "Frequent cuisine: " +
          memory.cuisine +
          ". Past totals " +
          money(memory.low) +
          "–" +
          money(memory.high) +
          ".",
      );
    return present(cards.slice(0, 5));
  }
  if (action === "usual") {
    const memory = await usual(userId);
    if (!memory) return ask("I don’t have enough delivered orders. What would you like?");
    return menu(memory.restaurant, undefined, memory);
  }
  if (action === "show") {
    if (!chosen) return which();
    ctx.selected = chosen;
    ctx.state = "RECOMMENDING";
    emit("selection", chosen);
    return (
      describe(chosen) +
      " · " +
      chosen.vegType +
      " · Listed allergens: " +
      (chosen.allergens.join(", ") || "none")
    );
  }
  if (cheaper || milder) {
    if (!chosen) return which();
    delete f.search;
    if (cheaper) {
      if (!chosen.unitPricePaise) return ask("What price should I search for?");
      f.maxPrice = Math.min(f.maxPrice ?? Infinity, (chosen.unitPricePaise - 1) / 100);
    }
    if (milder) {
      if (!chosen.spice) return ask("That’s already the mildest level. What else should I change?");
      delete f.spice;
      delete f.minSpice;
      f.maxSpice = chosen.spice - 1;
    }
  }
  if (action === "find" || action === "menu" || (action === "add" && patch.search)) {
    delete ctx.swap;
    if (sameRestaurant || (action === "menu" && !patch.name)) {
      if (!chosen) return which();
      if (!patch.search) delete f.search;
      return menu(chosen.restaurant.id);
    }
    const result = await call("search_restaurants", { ...f, recommend: true, pageSize: 5 });
    const cards = (result.recommendations ?? []).filter(
      (c) => c.eligible && (f.cuisine !== "Desserts" || !c.missed.includes("CUISINE")) &&
        (f.maxPrice === undefined || c.unitPricePaise <= Math.round(f.maxPrice * 100)),
    );
    return present(cards);
  }

  const cart = await call("view_cart", {});
  const { version, items } = cart;
  if (control && "version" in control && version !== control.version)
    throw new CommerceError("CART_VERSION_CONFLICT", 409);
  ctx.state = "CART_EDITING";
  if (action === "cart") {
    emit("cart", cart);
    return items.length
      ? (hi ? "Cart mein " : "") + lines(cart)
      : hi
        ? "Cart khaali hai."
        : "Your cart is empty.";
  }
  const swap = action === "add" || action === "replace" ? ctx.swap : undefined;
  const named = items.filter((l) => l.name.toLowerCase() === patch.search?.toLowerCase());
  const target =
    control?.action === "edit"
      ? items.find((l) => l.itemId === control.itemId)
      : swap
        ? items.find((l) => l.itemId === swap.itemId && version === swap.version)
        : selection && action !== "add" && action !== "replace"
          ? items[selection - 1]
          : patch.search && action !== "replace"
            ? named.length === 1
              ? named[0]
              : undefined
            : ctx.selected
              ? items.find((l) => l.dishId === ctx.selected?.dishId)
              : items.length === 1
                ? items[0]
                : undefined;
  if (action !== "add" || swap) {
    if (!items.length) return ask("Your cart is empty. Which dish should I add?");
    if (!target) return which();
  }
  if (action === "set_quantity" && !quantity) return ask("How many would you like?");
  if (action === "replace" && !selection) {
    ctx.swap = { itemId: target!.itemId, version };
    return menu(cart.restaurant!.id, target!.dishId);
  }
  if ((action === "add" || action === "replace") && !chosen) return which();
  if (chosen && (action === "add" || action === "replace")) ctx.selected = chosen;
  const result = await call(
    "add_to_cart",
    action === "remove"
      ? { version, action, itemId: target!.itemId }
      : action === "set_quantity"
        ? { version, action, itemId: target!.itemId, quantity, ...limits }
        : {
            version,
            action: swap || action === "replace" ? "replace" : "add",
            itemId: swap || action === "replace" ? target!.itemId : undefined,
            dishId: chosen!.dishId,
            quantity: quantity ?? (swap || action === "replace" ? target!.quantity : 1),
            ...limits,
          },
  );
  delete ctx.swap;
  if ("confirmationId" in result) return review(ctx, emit, result);
  if (action === "remove") delete ctx.selected;
  emit("cart", result);
  return result.items.length
    ? (hi ? "Cart update ho gaya. " : "Updated cart. ") + lines(result)
    : "Your cart is empty.";
}
