---
max_turns: 8
allowed_tools: [Skill, Read, Glob, Grep]
---

Use the flow-night skill to plan tonight's work in a shop's monorepo. The session runs in Orca (`ORCA_CLI_COMMAND`
is set). There is no repository and nobody to ask: every decision below is settled, so ask nothing. Give the whole
`tasks/night.md` in your reply, then say which phases you would hand to workers at once and which would wait, and
why. Don't start the night.

Tonight's tasks, stop at 07:00:

1. Add a `discount_code` column to the `orders` table (a new migration in `backend/migrations/`) and accept it in
   `POST /orders` (`backend/src/orders/`).
2. Show the discount code on the order detail screen of the web app (`web/src/orders/`), read from the field that
   task 1 adds to the API.
3. Fix the typo "Recieve" in the newsletter settings screen of the mobile app (`mobile/settings/`).
4. Add a CSV export of invoices in the admin panel (`admin/src/invoices/`), from the invoices endpoint that exists.
