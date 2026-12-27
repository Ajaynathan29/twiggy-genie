# Twiggy Genie web app

## Getting in

Start the app with `npm run dev` at http://localhost:3000. Ensure BETTER_AUTH_URL matches that origin. Configure Neon, the auth secret and the server-only Gemini key as described in the README. Open **Create account** for an isolated evaluator login. Use a unique address such as `review-<random-suffix>@example.invalid` and your own password of 12–128 characters. The account persists. There is no shared demo login. Use a fictional delivery address for the simulation.

Select a city, budget, diet and any allergens. New addresses use the selected city's reference point. An existing profile keeps its coordinates unless the city changes. No geolocation or map service is needed. The session cookie restores access. Account settings displays identity and edits delivery preferences. Saving starts a new chat and rechecks the shared cart. Prior checkout snapshots are subject to server revision checks.

## Navigation and ordering

- Desktop has a conversation list, central chat and persistent basket. At 1100px and below the basket moves to a drawer. At 900px and below navigation opens from the menu. The phone cart opens as a bottom sheet.
- Use New conversation for a fresh chat. Chats share the owner's persistent cart. Recent chats restore up to 30 turns, current recommendations when available, the latest order and any pending approval. Only the last selected conversation ID is stored locally per account.
- Try “Find spicy vegetarian food under ₹300 without peanuts.” Review the cards, expand Why this matches and use Add to cart. Illustrations are representative. Only the backend provides commerce facts. Ingredient declarations cannot rule out cross-contact.
- Expand Genie activity to see real tool names, durations, counts and safe errors. Use Order history to view prior orders and open individual timelines.
- Enter sends, Shift+Enter inserts a line and the stop button aborts the active stream. The conversation scrolls independently of the composer. Keyboard focus rings, labelled controls, native modal focus management, Escape dismissal, status announcements and reduced-motion styles support accessibility.

## Data and consent

See [the chat protocol](agent.md). Browser requests use session cookies. The POST stream is read with an incremental UTF-8 decoder, multiline data handling and event ID deduplication. A single in-progress assistant turn accumulates text and activity. Structured cards replace repetitive catalogue text. Only the latest actionable turn renders approval controls. The done frame ends consumption.

For deterministic UI actions the chat route accepts one optional control in place of message or button. Pass a new clientMessageId with every deliberate action. An add requires conversationId and a dishId from the current server-side recommendations. Add and edit require the cart version observed in the UI. Edit uses an itemId and absolute quantity (zero removes). Cancel takes an orderId and starts a separate confirmation. Examples of control values follow.

```json
{"action":"add","dishId":"D0001","version":0}
{"action":"edit","itemId":"00000000-0000-4000-8000-000000000001","quantity":2,"version":1}
{"action":"cancel","orderId":"00000000-0000-4000-8000-000000000002"}
```

The agent re-reads the cart through MCP before mutation. A conflict refreshes GET /api/cart. No optimistic price or quantity is shown. The client refreshes the full cart and chat list after turns. Limit proposals can stage changes without editing the persistent cart. Explicit limit consent produces a separate purchase preview. A purchase above ₹2,000 requires another explicit confirmation. Buttons send only the public kind, requestId and approve choice. The backend checks confirmation ownership, channel, expiry, cart version and snapshot. Completed controls disappear. Orders and payments are simulated.

## Live status and recovery

GET /api/orders/{id} supplies order details. The status EventSource at /api/orders/{id}/events updates progress. On interruption the UI rechecks the order with GET and reconnects while active. Delivered and cancelled orders close the stream. Cancellation requires its own chat consent.

A stopped or interrupted operation may already have committed. The client reconciles the conversation, cart and recent orders and displays a notice. Never automatically retry a purchase. Check Order history and refresh again if the worker is still busy. Server-side leases expire after 90 seconds. If the session expires, reload and sign in again.

## Checks

Run `npm run test:frontend` for protocol and control tests. With Chrome installed and the local application running use `npm run test:frontend:live` for Playwright against real auth, Neon, chat, MCP and simulated orders. Its default search uses a deterministic Hinglish shortcut. Append `-- --gemini` to run a live model search or `-- --high` to verify three separate approvals. Screenshots are saved under the ignored `test-results/frontend/` and `test-results/frontend-high/` directories. Tests create isolated persistent users and simulated records. Use a test database when possible.
