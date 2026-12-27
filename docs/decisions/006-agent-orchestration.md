# 006 — Controlled Gemini ordering

Accepted for Phase 10.

## Decision

Use Gemini for one typed interpretation when deterministic shortcuts do not apply. Never register commerce mutations or consent as model functions. A server state machine resolves references from stored cards and fresh cart lines. It constructs allowlisted MCP inputs and renders results from validated projections. This keeps catalogue labels outside the model context and prevents generated prose from authorizing checkout.

Use the official SDK Client and Streamable HTTP to the configured Better Auth origin. A domain-separated HMAC over the owner and expiry creates a short-lived credential recognized only at the MCP boundary. It always maps to browser privileges. External tokens retain the existing lookup and channel. Never mint evaluation users for chat.

Reserve client UUIDs and serialize admission under the profile lock in PostgreSQL. Release the transaction before calling Gemini or MCP. Consume the active approval from storage on admission and write the next state only if the lease still matches. Use Phase 7 browser approval directly, then the MCP placement tool with the approved confirmation. Limit changes and high-value consent each end a turn.

## Consequences

The extra HTTP and database work is measurable but exercises the same cart, pricing and approval checks as external clients. There is no distributed transaction spanning chat and commerce. A worker crash can leave a reserved turn without a reply even if commerce committed. Inspect the cart and order history before another mutation. Credentials expire after 90 seconds and depend on the same server secret and clock across workers. Deployments must allow authenticated self-requests.

See [agent integration](../agent.md).
