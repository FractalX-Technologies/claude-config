# Handoff — 2026-12-18 — kit reorganised, factory phase 1 and two of phase 2 shipped; the rest planned

## Goal

- The asks, in order:
  - Reorganise this repo as an easy shared plugin for the company's developers and the factory, updating itself
    at every session start.
  - Check the owner's home folder and the APL repo for config that would confuse the agent (report only, no fixes
    yet).
  - Mine five public repos for ideas and implement them, phase by phase.
- Mode: automatic, with tests.
- Settled, don't reopen:
  - `install.sh` stays the install route; one-command bootstrap via `scripts/bootstrap.sh`.
  - The update checks at every session start (`CLAUDE_CONFIG_UPDATE_HOURS` to space it).
  - `lab` is an opt-in stack (`OPT-IN.md`); this Mac installs `--stacks all,lab`.
  - Port ideas from the five repos, never their code, CLIs or MCP servers. The full plan: `tasks/todo.md`.
  - The other repos (beatme, APL…) wait for the owner: listed at the end of `tasks/todo.md`, nothing changed there.
  - The owner paused before phase 2, to resume later.

## Current state

- Suite `node --test plugins/*/hooks/test/*.test.mjs test/*.test.mjs`: 202/202 at `c5ab07c`. CI green on macOS and
  Linux for every commit of the session.
- Every new test was seen red before its change, and each new script was mutated on purpose to see its test fail.
- Not run: any factory stage against real GitHub. The tests use stand-in `gh` and `claude`. Proving it needs a
  small issue labelled `factory` in a repo that calls `factory.yml`; QA's comment should end with
  `Proof: FACTORY_PROOF: status=…`.
- Behaviour change for the factory's repos: a pull request that changes no test now fails QA unless it writes
  `tasks/waivers.md`.

## Files in flight

- `tasks/todo.md` and this file, committed with this handoff. Nothing else open.

## Changed

- `4040f43` fix(skills): English triggers in flow-dev-database and flow-lab; the content test knows their Spanish verbs
- `e365331` feat(update): look for a new commit at every session start
- `01cadbe` feat(install): one command clones and installs the kit (`scripts/bootstrap.sh`)
- `e2bfbfc` feat(stacks): opt-in stacks stay out of all; flow-lab moves to `plugins/lab`
- `41fda9a` docs: README split; factory, MCP servers and adopted skills in `docs/`
- `58fc804` chore(tasks): clear finished plans and the stale handoff
- `f9e8cb2` refactor(hooks): `plugins/core/hooks/lib/test-files.mjs` holds the test-file pattern
- `9ed4720` feat(factory): `factory-prove`, and a qa pass needs its proof
- `cfa3590` feat(factory): refusal loops
- `db1577b` feat(factory): `factory-scope`
- `daebe92` feat(factory): back-pressure (`max-waiting`)
- `866e17f` feat(factory): `surfaces.json` picks the review stage's subagents
- `c5ab07c` test(docs): `test/links.test.mjs`; the one broken link (an unlinked LICENSE in `mobile-app-ui-design`) fixed
- Outside git: `install.sh --stacks all,lab` ran on this Mac (`~/.claude/claude-config.json` holds `["all","lab"]`).
- The owner ran three scripts for the guarded files: the lab manifest and marketplace, `test-files.mjs`, and the
  workflow's `max-waiting`.

## Failed attempts

- I broke it, then fixed it:
  - A lock in `update.sh` raced with its own background pull and skipped the urgent relink: removed (git refuses two
    pulls at once).
  - `factory-prove`'s tests went green for nothing at first. `node --test test/` ran no tests, and a nested
    `node --test` inherits `NODE_TEST_CONTEXT`; the tests use a glob and strip that variable.
- Already broken before this session: CI was red on `main` for 3 commits (Spanish triggers in flow-dev-database), fixed
  by `4040f43`.

## Next steps

1. Phase 2, last item: the comment tells in `plugins/core/agents/review-code.md` (`tasks/todo.md` › Phase 2). Its
   proof is an eval case, which phase 3 builds: either do the eval layout first, or ship it with a waiver in
   `tasks/waivers.md`.
2. Phases 3 and 4 in `tasks/todo.md` order. The eval runner needs a spike first: does sign-in survive a temporary
   `CLAUDE_CONFIG_DIR`?
3. `mobile-app-ui-design` was copied with no `source` and no LICENSE file: `meta-skill-updates` lists it as
   `unknown`. Find its upstream to record it.
4. Skills: `meta-writing` for any skill, agent or prompt text; `flow-refactor` if a change is structural only.
5. Blocked on the owner:
   - Whether a factory issue held by back-pressure should go to a board column other than `Blocked`.
   - Whether to fix the other repos and APL (end of `tasks/todo.md`).
   - A real factory run on a small issue, to see `Proof: FACTORY_PROOF: …` in QA's comment.
