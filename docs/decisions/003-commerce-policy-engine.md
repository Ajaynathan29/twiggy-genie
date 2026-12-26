# 003 - Deterministic commerce and cart concurrency

Accepted for Phase 6.

## Context

REST, future agent workflows and future MCP tools must agree on eligibility,
pricing and authorization. Catalogue descriptions include injected instructions.
Multiple serverless workers can edit a single user's cart concurrently.

## Decision

Keep shared commerce services behind authenticated adapters. Use typed
projections without restaurant descriptions and evaluate every dish against
the complete effective safety policy before grouping or scoring. Separate
immutable safety rules from approval-bound spending and time ceilings and
from preferences. Negotiate only among compatible candidates.

Use one durable cart per user with a monotonically increasing version.
Serialize writers with a PostgreSQL profile row lock inside a Neon WebSocket
transaction. Validate proposed contents before writing. Use the same lock
for the first insertion when a cart row does not yet exist. A client must
review stale edits after a conflict.

## Consequences

Serverless workers share a concurrency boundary. Related operations require
several database round trips and competing writes for one owner wait. Search
processes the bounded city catalog in memory. Current prices and profile
restrictions are rechecked at read time. A future checkout must revalidate
all invariants and collect the required explicit approvals separately.

See [commerce contracts and assumptions](../commerce.md).
