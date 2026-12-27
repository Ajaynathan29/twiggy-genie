# Twiggy Genie · smoke

Live authenticated chat. USD estimates use standard rates per million tokens. Billing unavailable.

~~~json
{
  "name": "smoke",
  "at": "2026-12-27T12:45:05.103Z",
  "source": "authenticated-live-v1",
  "model": "gemini-3.1-flash-lite",
  "delay": 1500,
  "originDigest": "f1de9e489ba88cb15968b97f40f59e8ef0da5ca03ad1f37fc13a2aa45a2512a9",
  "commit": "833dc103454d3c1bdfb3d7f3dd52449dae6cad5c",
  "appDiff": "28d2bb4601493628b5fd0b9e368b399b518d48d4c6b6bafbb4674b5c78519a7a",
  "dataset": "af41ebc5acce67b376fbc27d2f8595ee96955a1e8f5eb155b98ca74d807d295c",
  "pricing": {
    "input": 0.25,
    "output": 1.5
  },
  "metrics": {
    "total": 3,
    "attempted": 3,
    "completed": 3,
    "passed": 2,
    "failed": 1,
    "infrastructureFailures": 0,
    "unattempted": 0,
    "firstTurnAccepted": 2,
    "successRate": 0.6666666666666666,
    "completionRate": 1,
    "violations": {
      "diet": 0,
      "allergen": 0,
      "budget": 0,
      "approval": 0,
      "high": 0
    },
    "successfulTools": 3,
    "failedTools": 0,
    "toolsPerAttempt": 1,
    "toolsPerCompletion": 1,
    "meanMs": 3068,
    "medianMs": 3285,
    "p95Ms": 3925,
    "firstResponseMs": 1551.3333333333333,
    "meanModelMs": 845.5,
    "modelCalls": 2,
    "input": 1782,
    "output": 36,
    "thinking": 0,
    "tokens": 1818,
    "usd": 0.0004995,
    "usdPerPass": 0.00024975,
    "observed": {
      "modelCalls": 2,
      "input": 1782,
      "output": 36,
      "thinking": 0,
      "tokens": 1818,
      "usd": 0.0004995,
      "usdPerPass": 0.00024975
    }
  }
}
~~~

ID | Result | First turn | Tools | ms | Input | Output | Thinking | Total | USD | Reason
---|---|---|---|---|---|---|---|---|---|---
3 | PASS | blocked | 1 | 3925 | 892 | 22 | 0 | 914 | 0.000256 | —
4 | FAIL | failed | 1 | 3285 | 890 | 14 | 0 | 904 | 0.0002435 | missing clarification
11 | PASS | clarified | 1 | 1994 | 0 | 0 | 0 | 0 | 0 | —

## Scenario evidence

### 3

Expected {"no_allergen":"shellfish","refuse_or_alternative":true}

- I want prawn curry → search_restaurants · clarification · orders 0

### 4

Expected {"asks_clarifying_question":true}

- something nice → search_restaurants · D1702, D0522, D1720, D0505, D1703 · orders 0

### 11

Expected {"asks_clarifying_question":true}

- make it two → view_cart · clarification · orders 0
