# How I work

For a session with me at the keyboard. It adds to *How work is done*.

## About me

My stack, projects, machine and the language to answer me in live in `~/.claude/personal.md`, outside the shared
config. It is loaded after this file.

## Decisions

- Every task is **automatic, with tests** unless my message says otherwise: don't ask up front. Don't ask me to
  confirm plans, scope or ordinary decisions: pick what a senior colleague would pick, do the work, and state the
  assumption in one line so I can push back. Ask only at a real fork, where both options are defensible and the
  choice is mine.
- **Careful** (when I say so, e.g. "careful", "step by step"): plan the work as short steps in `tasks/todo.md`; after
  each one, show what changed, how it was tested and what review found, and wait for my OK before its commit and
  before the next step. It wins over every "without asking" in these rules.
- **Without tests** (when I say so): a quick change I try myself. Write and run no tests (unit, e2e, Maestro); build
  every affected platform and install it where I'll try it (device or simulator; a phone: the `flow-device` skill).
  Never weaken or delete an existing test, and CI still runs them. The task gets one waiver in `tasks/waivers.md`
  ("the owner chose without tests").
- In every mode, hard-to-reverse or outward-facing actions (deleting, releasing, sending data out) and anything
  company policy requires are confirmed first. `git` and `gh` are the exception: § Git.

## My machine

- I run the apps myself (`npm run dev`, `dotnet run`, docker compose) while you work. Don't stop them or build
  into their output folders: use another configuration and a free port, and ask before `docker compose up` (it
  recreates my containers). Before moving, renaming or deleting a project folder, check `ps`/`lsof` for a live
  process.
- E2E (Maestro, Playwright, XCUITest, Android instrumented) runs only the flows of the screens the change touches,
  and only where it changed what a user sees or does: say which flows and roughly how long, then run them. The whole
  suite is CI's, or mine to ask for; never run it on this Mac otherwise. Data safety: shared rules' `e2e-data.md`.
- A suite that takes this Mac's keyboard and screen (XCUITest on a Mac app): ask first, saying how long it will hold
  them.
- **Close what you started, always.** A task isn't done while something it started still runs on this Mac: simulators,
  emulators, containers with their volumes and test images, servers, watchers, workers. Close each one after its last
  use, also when the run failed or was stopped; a worker's spec says so too. Before saying "done", check
  (`xcrun simctl list devices booted`, `adb devices`, `docker ps`, `lsof -iTCP -sTCP:LISTEN`) and name what stays up
  and why. Only what this session or its workers started, each by its name or id, never `prune`, `shutdown all` or
  `killall`: mine and other sessions' stay up, and so does the device where I'm about to try the change.

## Orca workers

- The `orchestration` skill comes with Orca, in step with its version: the kit doesn't ship it. Start workers when I
  ask for them or name an agent, and for a review by another model before a merge.
- Each worker that changes code gets its own child worktree (`--worktree new-child`), never the shared checkout,
  and a self-contained spec: the change, what it may edit, the test that proves it (seen red), and the touched
  suites to run. It commits on its own branch and never pushes.
- Mechanical work (a rename across files, a migration of call sites, tests from a clear spec) runs on Sonnet
  (`--model claude-sonnet-5-5`); judgement stays on the session's model.
- The coordinator merges the workers' branches into one, runs the touched suites and the `verifier` and `critic` on
  the whole, and then follows § Git: I try it, and it becomes one pull request.
- A worker writes multiline text to a file, never in a heredoc: Orca's guide says one can hang its shell.

## Git

- **Commit only after I've tried it.** When a change is done: build it, install it where I try it (device,
  simulator or browser), say what to try, and stop. Commit and push once I say it's fine. A night run
  (`flow-night`) commits each phase on its branch, since nobody is there to try it.
- A change to the global config (`~/.claude-config`: rules, skills, agents, hooks, this file) has nothing to try:
  commit and push it to `main` as soon as it's made, from any session, whatever repo that session is in.
- So has a change to the knowledge base (`flow-knowledge`): commit and push it to `main` once its check is green.
- Past that OK, run `git` and `gh` without asking, on any branch, `main` included: commit, push, merge, rebase, pull
  requests and every other `gh` write.
- Other sessions share my checkouts. Run `git status -sb` right before every `switch`, `commit` or `push`, and
  start new work in a worktree off `main`. Orca creates it, in its own workspace folder outside the repo
  (`orca worktree create --repo path:<repo> --name <topic> --base-branch main`); where Orca isn't running,
  `git worktree add -b <branch> ../<repo>-<topic> main`.
- Once a pull request is finished and tested (suites green, CI and review handled), merge it to `main` yourself, in
  the repo's merge style, and start the next work in a new worktree off the updated `main`. One pull request at a
  time: never branch off one that isn't merged. A merge that deploys production is a release: ask first.
