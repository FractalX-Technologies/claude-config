---
paths:
  - "**/admin/**"
  - "**/backoffice/**"
  - "**/*-cli/**"
  - "**/cli/**"
  - "**/mcp/**"
  - "**/openapi*.yaml"
  - "**/openapi*.yml"
  - "**/openapi*.json"
---

# Agent-ready operations

Agents now operate products. An operation that only a screen, a dashboard or a database query can do is one an agent
can't do safely. So every operation is built once, as an endpoint, and reached the same way by people and agents.

## One operation, three clients

- Each operation (make, change, block, publish, send, reset) is one endpoint in the API contract. The server checks
  who may run it and writes the audit log.
- The admin panel, the CLI and an MCP server or skill call that endpoint. None of them decides anything: rule 11's
  thin client, applied to operators.
- Never leave an operation reachable only through the database, a one-off script or a vendor's dashboard. A
  break-glass job that runs when the API can't (nobody can sign in) is the exception, and it gets a runbook.
- **Done when** every action in the panel has an endpoint and a CLI command, and a test proves the endpoint's
  authorization.

## The CLI

- **Built on the client generated from the contract.** It has no hand-written HTTP calls, and a new endpoint becomes
  a command without new plumbing.
- **Commands:** `<tool> <resource> <verb>`, named after the API's resource and operation (`players list`,
  `cities update`, `quiz publish`). Every option is a flag.
- **Output:** a readable table by default. `--json` prints the API's data as is, for agents and scripts. Errors go to
  stderr; with `--json`, as an object carrying the API's `errorCode`.
- **Exit codes:** one fixed, documented table, shared by every command: success, usage error, not signed in or
  forbidden, not found, conflict or validation, server error.
- **Never waits for a person:**
  - every prompt has a flag that answers it
  - a destructive command asks to confirm in a terminal, and needs `--yes` when it can't ask
  - a command against production names the environment before it acts
- **Lists:** pages through `--cursor`, or `--all` for every page.
- **Bulk input:** read from a file or stdin.
- **Writes are safe to repeat:** an idempotency key, or an upsert by a natural key.
- **Sign-in:** the same as a person in the panel, second factor included.
  - The token lives in the OS keychain, or in environment variables for CI and agents.
  - It is never printed or logged.
  - Never use a shared service account that skips the second factor.
  - The audit log names the person an agent acts for.

## Docs

- **API reference:** rendered from the OpenAPI file (for example with Scalar). Put it behind sign-in when the API
  isn't public.
- **CLI reference:** generated from the command definitions, never written by hand. CI fails when it is out of date.
- **`--help`:** every command's help gives one line of purpose, its inputs, an example and what it prints. This is
  what an agent reads first.

## MCP server or skill

- One tool per operation, with its input schema taken from the contract. It wraps the CLI or the same generated
  client.
- Reads run freely. Writes follow the calling agent's own rules for confirming outward actions.
