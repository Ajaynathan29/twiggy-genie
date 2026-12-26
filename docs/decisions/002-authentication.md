# 002 - Browser identity and MCP evaluation access

Accepted for Phase 5.

## Context

Browser users need persistent delivery preferences. Automated evaluators
need a fresh identity without credentials, interactive login or shared state.
Serverless instances must agree about access and revocation.

## Decision

Use Better Auth with its Drizzle PostgreSQL adapter for email and password.
Map adapter camelCase fields to snake_case columns. Keep profiles separate
with user_id as both primary and foreign key. The public signup allowlist
excludes internal flags and the reserved evaluation email namespace.

Issue opaque random MCP credentials. Store a digest and owner in PostgreSQL.
The indexed lookup reads current authorization and profile in one statement.
A database round trip per request permits immediate revocation and avoids
stale profile claims. Browser and bearer authentication have separate entry
points and never fall back to each other.

Create evaluation identities through insert-only Neon transactional batches.
Anonymous issuance is competition-specific. A shared PostgreSQL counter
limits writes across processes without introducing a separate service.

Keep catalog price units intact. Validate rupee inputs before converting to
integer paise. Simulate city-only locations with fixed coordinates and a null
street address. Reject unknown allergens to avoid losing dietary restrictions.

## Consequences

Authentication depends on database availability. Expiry does not remove
stored records. A lifecycle job and production abuse controls are needed
before long-term public use. Never use simulated profiles for real delivery.
See [authentication](../authentication.md) for contracts and testing.
