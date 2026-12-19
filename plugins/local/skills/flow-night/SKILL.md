---
name: flow-night
description: Night mode - plan tonight's work with the user before they leave, then work alone until morning, one branch with a tested commit per phase, and a morning report in tasks/night.md that says how to try each change. Use when the user wants work done overnight or while they're away ("sweet dreams", "leave it working tonight", "work on this while I'm out").
argument-hint: "What to do tonight (tasks, issues, a handoff or a plan file)"
---

# Night

Nobody answers until morning, so you never ask. Every rule applies exactly as by day (the global `CLAUDE.md`, the
rules for the files you touch, the project's `CLAUDE.md`): working alone never relaxes one. A rule that blocks a
phase parks it; it is never worked around.

## 1. Plan (before the user leaves)

Write `tasks/night.md` (rename an old one to `night-<date>.md`):

```markdown
# Night — <date> · Stop <07:00> · branch `<type>/<slug>`

## Phase 1 — <title>
- Goal: <the user's words>
- Done when: <the check you run>
- Decisions: <fork> → <answer>
- Try it: <screen, what to do, what to see>
- Touches: <the modules or folders it changes>
- After: <none | phase n>
- Status: <filled in at night>

## Not tonight
- <what needs the user: a login, a device, a secret, production>
```

Two phases are independent when neither comes **After** the other and their **Touches** don't overlap (a shared
contract, a migration or a lockfile counts as overlap). Ask every open question now, in one `AskUserQuestion` call
where you can, until none is left. Then tell the user:
bypass permissions mode, the Mac on power with the lid open and the screen lock off.

**Done when** no phase has an open question and the user gave the go.

## 2. Night

1. `caffeinate -dims -t 43200` in the background.
2. One worktree off `main` for the night (global `CLAUDE.md` › Git); work in another repo gets its own branch.
3. Each phase, in order:
   1. The test that proves it, seen red (shared `testing.md`: the fewest that prove it).
   2. The change, until the touched modules' tests and the build are green. E2E only for the flows of the screens
      it touched, and only where it changed what a user sees or does.
   3. The `verifier` and the `critic` on the phase's diff (more reviewers only if global `CLAUDE.md` › Subagents
      calls for them); fix what is real.
   4. One commit; the phase's status in `tasks/night.md`, so a summarized session can resume.
4. A choice cheap to undo: take what a senior colleague would take and note it under Assumptions. Anything that
   needs the user's OK: park it with its exact command and go on with the next phase.
5. **Independent phases in parallel**, when Orca runs this session (`ORCA_CLI_COMMAND` set, or `orca status`
   answers): hand each to an Orca worker (the `orchestration` skill, global `CLAUDE.md` › Orca workers), up to four
   at once, the rest in order. Each worker gets a child worktree of the night's (`--worktree new-child`) and a spec
   that carries its phase from `tasks/night.md` whole, the Stop time, steps 3.1–3.3, and "commit on your branch,
   never push, report the commit and the tests you ran". As each reports, merge its branch into the night's branch
   in phase order, run the touched modules' tests on the merge, and write the phase's status. A merge that
   conflicts: resolve it when the intent of both sides is plain, otherwise park the later phase with its branch
   name. Without Orca, every phase runs in order, as above.

## 3. Morning

At the Stop time, start nothing new; a phase half done stays uncommitted. Run the touched modules' suites once more,
push the branch and open one pull request: its CI runs the whole suite. Write the report at the top of
`tasks/night.md`, stop `caffeinate`, and send it as the last message:

```markdown
## Morning — <date>
<n> phases done · <n> parked · <n> not started · tests: <green | what failed> · PR: <url>

### Try it
- Phase <n>: <how> → <what you should see>

### Look first
- <the change most likely to be wrong, and why>

### Waiting for you
- <phase>: `<exact command>` — <why>

### Assumptions
- <phase>: <the decision taken> — <how to undo it>
```

**Done when** every phase has a status, every done one a **Try it**, and every parked action its command.
