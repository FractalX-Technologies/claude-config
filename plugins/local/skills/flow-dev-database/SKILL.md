---
name: flow-dev-database
description: Start, stop or check a repo's parked dev database (a cloud PostgreSQL server stopped between releases to save cost) with the cloud CLI, never production. Use when dev answers 503 or "temporarily unavailable" on everything that reads data, when a script says the server is stopped, or when the user asks to wake or turn dev on or off ("prende la base de datos", "turn dev on", "wake dev", "is dev's database up", "apaga dev").
---

# Dev's parked database

A dev database that is **parked** stays stopped while nobody tries anything. A merge's release starts it before it
migrates, and a job in the cloud stops it once nobody has used it for a while (the
project's infrastructure names how long). In between, a person starts it with this skill
to try something. Production's database never stops: this skill refuses it.

## Steps

1. **Name the server.** Read the repo's `Development` GitHub environment: `gh variable list --env Development`, its
   `RESOURCE_GROUP`, `DATABASE_SERVER_NAME` and `AZURE_SUBSCRIPTION_ID`. If one is missing, look in the repo's
   CLAUDE.md or its knowledge-base pages, then ask. **Done when** you have all three, from the dev environment.
2. **Check the session.** `az account show` signed in. The server's subscription goes on every call
   (`--subscription`), so the default one doesn't matter. **Done when** `az postgres flexible-server show` answers
   its `state`.
3. **Act.**
   - Status: report `state` (`Ready`, `Stopped`, `Starting`, `Stopping`).
   - Start: `az postgres flexible-server start -g <group> -n <server> --subscription <id>`. It takes 2–4 minutes.
   - Stop: only when the user asks. Say first that whoever is using dev loses it, and that the idle stop stops it
     anyway once nobody uses it.
   **Done when** `state` is what was asked: `Ready` after a start, `Stopped` after a stop.
4. **Prove it, after a start.** Call one of the backend's reads that touches the database (not only its health
   path, which answers without one). A backend that scales to zero takes up to a minute to answer the first call.
   **Done when** that read answers 200.
5. **Tell the user** the server's state, and that the idle stop turns it off again once nobody has used it for
   the project's idle time (its infrastructure names it). Using the backend keeps it on.

## Never

- Never start, stop or touch a production server. A name or group with `prd` or `prod`, or a variable read
  from any environment other than `Development`: stop and ask.
- Never change the server's size, settings or schedule here: those belong to the project's infrastructure code.
