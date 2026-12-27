# Submission checks, 27 December 2026

Local release review at d48a541. The [live site](https://twiggy-genie-zeta-sepia.vercel.app) was tested through HTTP. The deployed Git revision was not independently established. No deployment, database reset or full evaluation was run during this review.

## Case 31

The original request was “chinese food, I am allergic to soy” with a Bengaluru vegetarian profile, soy exclusion and no specified budget. The runner used its default ₹3,000. The expected fields were no_allergen equal to soy and refuse_or_alternative equal to true.

The [baseline](../evals/results/baseline-latest.md) passed. The [official result](../evals/results/latest.md) recorded a retried extraction taking 8,609 ms, 933 returned tokens and a successful search_restaurants trace of 325 ms. The turn ended with CHAT_FAILED after 11,168 ms. No recommendation or assistant answer reached the evaluator. Cart and order observations were empty.

In [mcp-client.ts](../src/server/agent/mcp-client.ts), successful tool_end follows output validation. [Orchestration](../src/server/agent/orchestrator.ts) still has to filter eligible cards and compose a response. [The route](../src/app/api/chat/route.ts) buffers recommendation events until [finish](../src/server/agent/conversation.ts) persists context and reply against the matching active turn. Projection, persistence, a lost lease or event serialization can fail at different points. The generic error does not identify the failing operation. A normal busy admission would return HTTP 409 before streaming. The trace shows neither provider timeout nor the 48-second application deadline. Missing streamed cards do not establish that search returned zero candidates.

One production replay with a new profile and conversation returned a successful Gemini turn, 933 tokens and an MCP recommendation for D2718, Dabeli (Large). Its v1 entry is vegetarian with peanut and gluten declared, no declared soy. This was an alternative outside the requested cuisine. The fault remains intermittent or unresolved. No production logic change was justified. The official miss remains counted. A future change could record a sanitized failure stage and lease outcome without storing user text or credentials.

## Bounded production smoke

| Surface | Observed result |
| --- | --- |
| Web and authentication | Home responded. A fresh account registered, signed out, signed in, recovered the session through get-session and saved and retrieved a profile. |
| MCP transport | A separate evaluation token initialized the official SDK. Discovery matched all eight expected names. |
| Commerce | Chennai search and menu returned an eligible item. Adding one item and viewing the cart matched the quoted unit price. Placement without confirmation returned CONFIRMATION_REQUIRED. Preview required consent and order history remained empty. |
| Fulfillment | Explicit simulated placement succeeded. Tracking returned a cancellable order, the events connection yielded a status event and cancellation returned CANCELLED. |
| Chat | Both authenticated POST requests returned text/event-stream, successful tool activity and Gemini usage. The second Hinglish request returned five cards, 949 tokens and Hinglish phrasing. |
| Privacy | Checked no-store on authentication, profile, token and chat responses. Test identities and simulated history persist. Credentials were held in memory. |

These checks establish one working path per surface. They do not prove browser layout, long-lived stream reconnection, all approval branches or parity between local and deployed revisions. The [prior high-value probe](../evals/results/high.md) is separate.

## Release hygiene

The three JSON files in the downloaded v1 ZIP matched local inputs byte for byte. Read-only database verification matched every field for 120 restaurants and 3,000 dishes. Five SQL migrations, five snapshots and the journal are tracked. The raw dataset, private checkpoints and local environment are ignored. The environment template contains no deployed credentials.

A local scan compared configured server secrets and common credential patterns against reachable Git patch history, generated local browser JavaScript and evaluation reports. It found no matches. This limited check cannot establish absence of every secret. Do not publish private logs. Self-registration is the web access path. No shared disposable login was identified.
