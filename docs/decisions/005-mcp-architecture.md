# 005 - Authenticated Streamable HTTP tools

Accepted for Phase 8.

## Context

The evaluator calls eight named commerce tools over a remote /mcp endpoint.
Neon already owns credentials, profiles, carts, confirmations and orders.
Multiple stateless workers can serve requests for the same client.

## Decision

Use the installed @modelcontextprotocol/sdk 1.32.3 Server and
WebStandardStreamableHTTPServerTransport directly. The installed mcp-handler
2.6.0 interface uses the separate @modelcontextprotocol/server v2 API.
Direct use keeps the client and transport on the tested SDK generation and
fits Next.js Request and Response. Use JSON responses with session management
disabled. Reject unsupported methods and verify bearer credentials and
explicit origins per request. Register handlers on a request-scoped server.

Expose strict Zod input objects and typed output projections as JSON Schema.
Validate both successful and failed results. Use allowlisted trace fields.
Keep authorization and model-facing data separate. The client carries
additional constraints between independent calls. Basket edits persist them
and enforce city and price limits under the transaction lock.

## Consequences

No session affinity or Redis is required. There is one credential lookup
per request and no persistent notification stream. An omitted cart version
incurs an extra read. Client UIs must obtain actual human consent. The
transport enforces approval state and challenge binding but cannot attest
to human intent. Existing browser approval semantics remain separate.

See [MCP setup and contracts](../mcp.md).
