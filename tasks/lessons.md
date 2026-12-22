# Lessons

## 2026-11-21 — Guardrail files in a session that can't prompt
- **Pattern:** a slice planned writes to `hooks.json`, `.mcp.json` and plugin manifests; `protect-config` refused
  them because the session ran in a mode with no confirmation prompt.
- **Rule:** plan every write to a guardrail file as a step the user runs, and keep the rest of the slice free of them.

## 2026-11-21 — Rules gathered through per-rule links
- **Pattern:** the design linked each stack's rules from its own plugin folder into `~/.claude/rules/`; a probe
  showed a linked entry inside a real `rules/` folder loads only when its target stays inside the project.
- **Rule:** probe how Claude Code loads a folder layout with `claude -p` before building on it; rules stay one
  tree behind one link.

## 2026-11-21 — A test that writes into an installed path
- **Pattern:** a new test wrote `~/.claude/CLAUDE.md` in its sandbox home; run against the installer that still
  linked that file, the write went through the link and replaced the kit's own `CLAUDE.md`.
- **Rule:** in the installer suite, replace a file (remove, then write), never write it in place: the path may be a
  link into the kit under test.

## 2026-11-22 — A test that clones a repository it has just created
- **Pattern:** a recent git packs a new repository in the background after its first commit; a clone started at
  once copied objects that were being moved, and three tests failed on one machine while CI was green.
- **Rule:** git calls in a test's setup pass `-c maintenance.auto=false -c gc.auto=0`.

## 2026-11-22 — A commit that did not wait for its suite
- **Pattern:** the suite ran piped through `grep` in the same command as the commit, so three red tests did not
  stop it and the commit reached `main`.
- **Rule:** run the suite as its own step and read its exit code before `git commit`.

## 2026-11-22 — A workflow condition that trusted the event's association
- **Pattern:** the caller started the respond stage for a review whose `author_association` was `MEMBER`; for a
  member whose membership is private the event says otherwise, so the owner's own review started nothing. Only
  the app's reviews had been tried.
- **Rule:** who may start a run is asked of the repository (`collaborators/<login>/permission`), in a job, and
  every trigger is tried once as the person it is for, not only as the app.

## 2026-11-22 — A git command the model's sandbox could not finish
- **Pattern:** the update stage told the model to `git merge` the base; the sandbox that hides the secrets also
  makes workflow files read-only, the base had changed one, and the merge stopped before any conflict was seen.
- **Rule:** a mechanical git step that may touch files the model is denied (workflows, the config) is run by the
  stage's script before the model starts, which is left only the judgement: the conflicts.


## 2026-12-01 — A guardrail file edited through a shell variable
- **Pattern:** a Bash command set a key in the session's `.claude.json` with `jq`, reaching the file as
  `"$P/.claude.json"`; `protect-config` reads the command's text, found no guarded path in it and let it through.
  The same session's Write to a plugin manifest was refused.
- **Rule:** write a guarded file's path in full in the command, so the guard can ask; in a session that cannot
  prompt, hand the owner the command to run.

## 2026-12-01 — Two copies called the same after comparing two of them
- **Pattern:** the installed skills and their public source were reported as the same versions after two of 27
  were compared; three differed.
- **Rule:** before saying two sets match, compare every item and report the count.

## 2026-12-18 — An eval score from a plugin that never loaded
- **Pattern:** `claude plugin eval` of a plugin with `dependencies` loaded none of its skills; the model said the
  skill was missing, answered from memory, and both arms scored alike.
- **Rule:** run evals through `scripts/eval.mjs`, and before trusting a score read one answer to see that the skill
  or agent was used.
- 2026-12-19 — A commit chained after a partial test run: tests, then `git commit`, in separate steps, and the whole suite even for a docs-only change (the content test reads `tasks/` too). Broken again 2026-12-21 by a handoff: it quoted the owner's words and named their folders.
- 2026-12-22 — A flaky installer test that was a real bug, three times put down to CI: under `pipefail`, `printf "$list" | grep -q` reads a match as none when grep leaves before the list is written. Use `grep -q … <<< "$list"`; and read what a flaky test printed as a bug report on the product before suspecting the runner.
- 2026-12-22 — A script whose fake `gh` answered what the real token may not read: `gh pr view --json reviews` needs a right over the code, and the sign-off status failed on the first real pull request with a review. A change to what a workflow reads from GitHub is tried once with the App's own token before a ruleset depends on it.
- 2026-12-22 — A tool tried only from the root of a small repository: `factory-prove` failed from a monorepo's subfolder, and QA refused a sound pull request three times. A tool that reads git paths is tested from a subfolder too.
- 2026-12-22 — A stop that asks for a person and no way to say one had looked: whatever stops a loop names the event that starts it again, and a test covers that event.
