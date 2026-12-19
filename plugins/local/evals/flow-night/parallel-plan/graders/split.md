---
type: llm
weight: 3
---

The answer hands the independent phases to Orca workers at once and holds back the dependent one:

1. the discount-code API phase (migration and `POST /orders`), the typo fix and the CSV export run at the same time,
   each with its own worker;
2. the web phase that shows the discount code waits for the API phase, because it reads the field that phase adds.

Pass only when both are right. Fail when every phase runs in order, or when the web phase starts alongside the API
phase.
