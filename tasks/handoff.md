# Handoff — 2026-12-20 — the factory declared in factory.yml, scored, benchmarked; the night's list done but for the owner's steps

## Goal

- Owner, before sleeping: do everything listed, automatically — the list given was: the issue stage proves
  its test, an APL benchmark suite, the sign-off label blocking a merge, the monitor's phases 2 and 3, the HQ module
  idea, and the cost's decimals. Automatic, with tests.
- Settled, don't reopen:
  - The factory is declared in `plugins/factory/factory.yml` after the Open Factory Spec (Warp), without its
    runtime: no foreman, no automations or runners in the YAML (GitHub workflows hold those).
  - The monitor writes no code. Phase 2 hands `code` findings to the factory by the `factory` label; a fix mode
    inside the monitor was rejected (Bash and push fed by production log text, on the owner's credentials).
  - Factory jobs stay runner-agnostic: local (Orca) or cloud (Actions), by the owner's choice per job.

## Current state

- Kit `main` at `74d8981`, pushed; full suite 274/274; CI green on ubuntu and macos for every commit of the night.
- Paid runs tonight: the Sonnet-only bench confirming the proof, $0.33. Earlier today: $5.06 lost to an unisolated
  judge (fixed), $1.08 first bench, ~$0.11 isolated judges.
- Not run, on purpose (paid, the owner's OK): the APL suite (8 sessions, at most $24); no eval of the flow-monitor
  wording (a flag passthrough, covered by the script's tests).

## Files in flight

- None in the kit. Staged for the owner (guarded files):
  `/private/tmp/claude-501/s/753179503488/scratchpad/owner-sign-off.sh` adds
  `.github/workflows/factory-sign-off.yml`, `test/factory-sign-off-workflow.test.mjs` and the docs, runs the suite,
  commits and pushes when green. Its workflow was checked against its test in a temp folder (and a mutant failed it).
- APL: branch `factory-bench-suite` (commit `4085d880`, not pushed, no upstream), worktree
  the Orca worktree `apl-app/factory-bench-suite`: `.github/factory/benchmarks/apl-fixes/` with 4 tasks
  (PRs #420, #423, #401, #425), each held-back vitest file red at its base and green at its merge; dry run 0/8 solved.
- `docs/architecture/hq-observability.md` in the company folder: the HQ observability proposal (not in a repo).

## Changed

- `daf4bd2` factory.yml declares defaults, stages, gates, review agents; prompts/ → stages/.
- `8d74df0` scorers (judge, labels approve/insufficient_evidence/block), factory-bench, factory.schema.json.
- `1e13175` judge and stages isolated from the machine's MCP servers (660k tokens → under 1k); kit-fixes suite.
- `fa63f5d` issue and respond stages prove their test with factory-prove; the summary rounds the cost.
- `12e6982` sign-off-status.sh: the factory/sign-off status, failing while a pull request carries factory:sign-off.
- `74d8981` flow-monitor `--fix <n>` / `fix` in monitor.json: new code findings labelled `factory`.

## Failed attempts

- The first real judge call had no isolation flags: it carried every MCP server and skill of the Mac, cost $2.41
  and named no label. Fixed with `--strict-mcp-config --disable-slash-commands --no-session-persistence
  --setting-sources project --system-prompt`, run outside the checkout. `--bare` was rejected: it needs an API key.
- Bench task from fix `f7f2412` rejected (its test only changes the environment); `1e14a85` rejected (its fake `gh`
  answers only the original fix's exact calls). Hook tasks can't run locally (protect-config guards them).

## Next steps

1. Owner: `! bash /private/tmp/claude-501/s/753179503488/scratchpad/owner-sign-off.sh`. Then, per repo, the App's
   "Commit statuses" permission to read and write, the caller job of docs/factory.md, and the ruleset requiring
   `factory/sign-off`.
2. Owner decides the APL suite: review branch `factory-bench-suite`, push it as a PR, and OK the real run (at most
   $24): `~/.claude-config/plugins/factory/bin/factory-bench .github/factory/benchmarks/apl-fixes` from the worktree.
3. Owner reads the HQ proposal (`docs/architecture/hq-observability.md`, company folder) and answers its § 6 decisions.
4. After 2026-12-26 (phase 1's week): pick where APL's factory runs (cloud caller, or local runner with the factory
   profile), then add `"fix": 1` to APL's `.github/monitor.json`. Blocked on the owner.
5. Phase 3 of the monitor: Resend through its delivery webhooks (it has no read-only key), a cloud runner. Blocked on
   the owner's secrets.
