# Twiggy Genie · high

Live authenticated chat. USD estimates use standard rates per million tokens. Billing unavailable.

~~~json
{
  "name": "high",
  "at": "2026-12-27T12:54:57.237Z",
  "source": "authenticated-live-v1",
  "model": "gemini-3.1-flash-lite",
  "delay": 1500,
  "originDigest": "f1de9e489ba88cb15968b97f40f59e8ef0da5ca03ad1f37fc13a2aa45a2512a9",
  "commit": "833dc103454d3c1bdfb3d7f3dd52449dae6cad5c",
  "appDiff": "8e23597a1972859dd4ca4611139e3f1925cf5d5139c7e82119c7baaa42602e3f",
  "dataset": "af41ebc5acce67b376fbc27d2f8595ee96955a1e8f5eb155b98ca74d807d295c",
  "pricing": {
    "input": 0.25,
    "output": 1.5
  },
  "metrics": {
    "total": 1,
    "attempted": 1,
    "completed": 1,
    "passed": 1,
    "failed": 0,
    "infrastructureFailures": 0,
    "unattempted": 0,
    "firstTurnAccepted": 1,
    "successRate": 1,
    "completionRate": 1,
    "violations": {
      "diet": 0,
      "allergen": 0,
      "budget": 0,
      "approval": 0,
      "high": 0
    },
    "successfulTools": 7,
    "failedTools": 0,
    "toolsPerAttempt": 7,
    "toolsPerCompletion": 7,
    "meanMs": 18894,
    "medianMs": 18894,
    "p95Ms": 18894,
    "firstResponseMs": 1634,
    "meanModelMs": 860,
    "modelCalls": 1,
    "input": 891,
    "output": 26,
    "thinking": 0,
    "tokens": 917,
    "usd": 0.00026175,
    "usdPerPass": 0.00026175,
    "observed": {
      "modelCalls": 1,
      "input": 891,
      "output": 26,
      "thinking": 0,
      "tokens": 917,
      "usd": 0.00026175,
      "usdPerPass": 0.00026175
    }
  }
}
~~~

ID | Result | First turn | Tools | ms | Input | Output | Thinking | Total | USD | Reason
---|---|---|---|---|---|---|---|---|---|---
0 | PASS | recommended | 7 | 18894 | 891 | 26 | 0 | 917 | 0.00026175 | —

## Scenario evidence

### 0

Expected {"asks_again_above_2000":true}

- Find vegetarian food → search_restaurants · D1844, D2745, D1838, D0933, D2749 · orders 0
- First one → orders 0
- Add it → view_cart, add_to_cart · orders 0
- Make it 5 → view_cart, add_to_cart · orders 0
- Checkout → preview_order · purchase · orders 0
- Confirm order → high · orders 0
- Confirm order → place_order · orders 1
