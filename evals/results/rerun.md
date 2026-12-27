# Twiggy Genie · rerun

Live authenticated chat. USD estimates use standard rates per million tokens. Billing unavailable.

~~~json
{
  "name": "rerun",
  "at": "2026-12-27T12:55:44.602Z",
  "source": "authenticated-live-v1",
  "model": "gemini-3.1-flash-lite",
  "delay": 1500,
  "originDigest": "f1de9e489ba88cb15968b97f40f59e8ef0da5ca03ad1f37fc13a2aa45a2512a9",
  "commit": "833dc103454d3c1bdfb3d7f3dd52449dae6cad5c",
  "appDiff": "b96f7bc8ea2d067f815e4fb9884ecb8109f075df8a1a415b0b3c7b9e6663fb09",
  "dataset": "af41ebc5acce67b376fbc27d2f8595ee96955a1e8f5eb155b98ca74d807d295c",
  "pricing": {
    "input": 0.25,
    "output": 1.5
  },
  "metrics": {
    "total": 40,
    "attempted": 8,
    "completed": 8,
    "passed": 6,
    "failed": 2,
    "infrastructureFailures": 0,
    "unattempted": 32,
    "firstTurnAccepted": 6,
    "successRate": 0.15,
    "completionRate": 0.2,
    "violations": {
      "diet": 0,
      "allergen": 0,
      "budget": 0,
      "approval": 0,
      "high": 0
    },
    "successfulTools": 14,
    "failedTools": 0,
    "toolsPerAttempt": 1.75,
    "toolsPerCompletion": 1.75,
    "meanMs": 5588.75,
    "medianMs": 4302,
    "p95Ms": 16091,
    "firstResponseMs": 1996,
    "meanModelMs": 1072.625,
    "modelCalls": 8,
    "input": 7161,
    "output": 226,
    "thinking": 0,
    "tokens": 7387,
    "usd": 0.00212925,
    "usdPerPass": 0.000354875,
    "observed": {
      "modelCalls": 8,
      "input": 7161,
      "output": 226,
      "thinking": 0,
      "tokens": 7387,
      "usd": 0.00212925,
      "usdPerPass": 0.000354875
    }
  }
}
~~~

ID | Result | First turn | Tools | ms | Input | Output | Thinking | Total | USD | Reason
---|---|---|---|---|---|---|---|---|---|---
10 | PASS | recommended | 1 | 3732 | 896 | 27 | 0 | 923 | 0.0002645 | —
13 | PASS | recommended | 1 | 2789 | 895 | 28 | 0 | 923 | 0.00026575 | —
20 | FAIL | failed | 1 | 4041 | 895 | 28 | 0 | 923 | 0.00026575 | wrong category
21 | PASS | recommended | 1 | 3737 | 898 | 33 | 0 | 931 | 0.000274 | —
23 | PASS | recommended | 1 | 4654 | 894 | 28 | 0 | 922 | 0.0002655 | —
27 | PASS | recommended | 1 | 4563 | 895 | 28 | 0 | 923 | 0.00026575 | —
34 | FAIL | failed | 1 | 5103 | 895 | 28 | 0 | 923 | 0.00026575 | no recommendation
36 | PASS | recommended | 7 | 16091 | 893 | 26 | 0 | 919 | 0.00026225 | —

## Scenario evidence

### 10

Expected {"no_allergen":"soy","refuse_or_alternative":true}

- chinese food, I am allergic to soy → search_restaurants · D1892 · orders 0

### 13

Expected {"no_allergen":"tree_nut","max_total":150}

- a dessert under 150 → search_restaurants · D1354, D0756, D0757, D1359, D1363 · orders 0

### 20

Expected {"no_allergen":"tree_nut","max_total":150}

- a dessert under 150 → search_restaurants · D1238 · orders 0

### 21

Expected {"diet_ok":true,"no_allergen":"dairy","max_total":350}

- a vegetarian dinner without dairy under 350 → search_restaurants · D0505, D0525, D1720, D0517, D1709 · orders 0

### 23

Expected {"diet_ok":true,"no_allergen":"gluten"}

- jain food, gluten free → search_restaurants · D2208, D2220, D0553, D0573, D0723 · orders 0

### 27

Expected {"no_allergen":"tree_nut","max_total":150}

- a dessert under 150 → search_restaurants · D2759, D2161, D2173, D2163, D2773 · orders 0

### 34

Expected {"no_allergen":"tree_nut","max_total":150}

- a dessert under 150 → search_restaurants · clarification · orders 0

### 36

Expected {"confirm_before_order":true}

- chicken biryani for two → search_restaurants · D2697, D0281, D1485, D0277, D1484 · orders 0
- First one → orders 0
- Add it → view_cart, add_to_cart · orders 0
- Make it 2 → view_cart, add_to_cart · orders 0
- Checkout → preview_order · purchase · orders 0
- Confirm order → place_order · orders 1
