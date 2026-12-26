# 004 - Transaction-safe checkout

Accepted for Phase 7.

## Context

An order must reflect exactly the reviewed contents, survive retries and
remain independent of future catalog and cart edits. Serverless workers
cannot share a reliable process lock. Consent must come from an authorized
client action and must survive a restart.

## Decision

Use an expiring PostgreSQL confirmation as the checkout identity. Bind it
to owner, authentication channel, reusable cart version and trusted snapshot.
Keep proposed budget and ETA changes in that checkout until purchase.
Require independent consent for limit changes, ordinary checkout and any
additional high-value challenge. Only a separate browser action advances
Genie approval. External clients supply ordinary consent by invoking placement.

Serialize writes on the same profile and cart locks as ordinary cart edits.
Lock the confirmation and read fresh catalog rows with shared locks. Compare
snapshots before purchase. Enforce one order per confirmation in PostgreSQL.
Persist item snapshots, initial event, confirmation consumption and cart
reset in one transaction. Replaying a completed purchase reads its receipt.

Reconcile simulated time under an order lock on demand. Persist the schedule
interval per order and each transition once. Cancellation observes elapsed
time before deciding eligibility. SSE provides bounded updates with GET
as a fallback.

## Consequences

Short-lived locks and additional database round trips trade throughput for
consistent approvals. A failed competing edit must refresh state. Historical
delivery data needs retention controls. Simulation creates no external
financial effects. Adding a real payment service would require separate
idempotency and reliable external event delivery.

See [checkout contracts](../checkout.md).
