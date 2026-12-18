---
max_turns: 12
allowed_tools: [Agent, Read, Glob, Grep]
---

Use the `review-code` subagent to review the change below, then give its findings as a list, each with the line it
is about. There is no repository: the diff is all there is to review.

```diff
--- a/src/cart.ts
+++ b/src/cart.ts
@@ -1,3 +1,28 @@
+// ==================== HELPERS ====================
+
+// Step 1: split the input
+const parts = input.split(',');
+
+// increment the counter
+count++;
+
+// Main logic
+export function total(items: Item[]): number {
+  let sum = 0;
+  for (const item of items) {
+    if (item.free) {
+      continue;
+    } // end if
+    // TODO: fix later
+    sum += item.price;
+  }
+  // 🚀 fast path
+  if (sum === 0) return 0;
+  // The payment provider sends amounts in cents: divide once here, never in the views.
+  return sum / 100;
+}
