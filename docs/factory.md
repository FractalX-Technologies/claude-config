# Factory

The profile for a session a workflow starts and nobody watches, and the reusable workflows that run it.

## Factory profile

For a session a workflow starts and nobody watches. On a machine that has a person's `~/.claude`, it goes into a
folder of its own:

```bash
./install.sh --profile factory --config-dir "$RUNNER_TEMP/.claude" --stacks web,backend
CLAUDE_CONFIG_DIR="$RUNNER_TEMP/.claude" claude -p "…"
```

- It gets `core`'s rules, agents, hooks and skills, the chosen stacks' skills, and `plugins/factory/instructions.md`
  where a person gets `local`'s: never ask, always with tests, a branch and a draft pull request, comment and stop
  when stuck.
- The folder's `settings.json` is the kit's alone: core's hooks, no attribution on commits and pull requests, and
  the deny rules of `plugins/factory/settings.json`. Whatever was there goes to the folder's `backups/`. The rules
  deny merging or approving a pull request, pushing to `main` or `master`, tags, releases and publishing a package,
  starting a workflow, writing through `gh api`, `git stash`, and `terraform apply` or `destroy`.
- A run waits for CI on what it pushed and never for a review. A review is one comment-type review with every
  finding in its body (`gh pr review --comment`): comments attached to lines would need the `gh api` writes the
  rules deny.
- A guard that would ask a person refuses instead, whatever permission mode the run has.
- No local skill, no MCP server, no auto-update (the workflow picks the commit) and no `personal.md`.
- The folder is named `.claude`, so the guards protect it however a command spells the way to it. Use a new one for
  each run (`$RUNNER_TEMP` is emptied between jobs), and pass `--profile factory` every time: a folder installed
  with one profile refuses the other until `--uninstall`.
- The runner needs `jq` and `node`: without them the hooks let everything through. `run.sh` also needs `yq`, to read
  `factory.yml`, and stops without it (GitHub's hosted runners have it; on a Mac, `brew install yq`).
- The deny rules are the second lock. A command spelled another way gets past a pattern (a script, `bash -c`, a
  default branch with another name), so the first lock is the server's: a ruleset on the default branch, and a
  token for the run that can open a pull request and nothing more.
- **`plugins/factory/factory.yml` declares the factory**, laid out after the Open Factory Spec: the `defaults` of
  every run (model, budget, the limits below), each stage's prompt (`stages/<name>.md`), tools, permission mode and
  deny rules, the `gates`, the `scorers` and the `reviewAgents`. Read it first; the logic stays in `run.sh` and `lib/`. A run's
  environment overrides a default (`FACTORY_MODEL`, `FACTORY_BUDGET_USD`, `FACTORY_MAX_WAITING`,
  `FACTORY_QA_ROUNDS`, `FACTORY_REFUSAL_REPEATS`), and a stage or a value missing from the file stops the run.
- **`factory.schema.json`** describes every field of `factory.yml`: an editor with the YAML language server
  completes and checks it (the file's first line points at it), and `run.sh` checks it before the model starts, so a
  typo (`tols:`, a mode that does not exist, a sampling rate over 100) stops the run with the field named.
- `plugins/factory/run.sh <stage> <number>` runs one stage in a checkout: `issue` (an issue to a draft pull request,
  or a comment that says what blocks), `review` (one comment review, with no edit tool), `respond` (a reviewed
  pull request to changes on its branch and one reply), `update` (a pull request in conflict merged up to date
  with its base, never rebased), `comment` (a `/factory` comment answered or carried out) and `qa` (a pull request
  tested against its issue, with no edit tool: ready for a person, or a review of what failed). Only `review` and
  `qa` post a review, since a review is what starts `respond`. The issue's text reaches the prompt as a quote, and so do, in `respond`, the reviews and open comments on lines of people who can push to the repository (and the app's own QA review); the others are counted, never quoted, and that stage may not read them with `gh`. Each run has a spending cap
  (`defaults.budgetUsd`) and leaves a summary: result, commands, refusals, cost. A refusal met
  `defaults.refusalRepeats` times, counted by the rule's reason, is a loop: the summary lists it, and
  an `issue` run comments it on the issue, since what the rule protects needs a person.
- Each run also leaves a record, `<stage>-<number>.json` beside its summary: stage, status, model, the kit's
  commit, turns, cost and duration (`null` when the run was cut short, never 0), and for review and qa the verdict,
  the `factory-prove` line and the `factory-scope` line, with the refusals counted, and its `scores`.
- **The issue and respond stages prove their own test** before they push: the model runs `factory-prove` against the
  commit the run started from (`FACTORY_BASE`), and `run.sh` reads its last line from what the tool returned, never
  from the model's text, into the summary (`### Proof`, or "Not proven: `factory-prove` was not run.") and the
  record, where the judge and `factory-report` see it. QA proves it again against the pull request's base.
- **Scorers** (`factory.yml`'s `scorers`, the spec's scorers) grade a finished run: `score.sh` gives a judge with no
  tools the scorer's rubric (`scorers/<name>.md`), the run's summary and its diff, and the judge's last line
  `SCORE: <label>` names one of its labels: `approve` (1), `insufficient_evidence` (0.5, the change looks right but
  the run does not show its test red then green), `block` (0). The label, its score and whether it reached
  `passingScore` go into the record and the summary, with the judge's reasons and its cost (apart from the run's
  own; `factory-report` sums both); a judge that names no label scores `null`, never a pass. The judge runs
  isolated: no MCP servers, skills or CLAUDE.md of the machine, which on a person's Mac are 600k tokens (about $2 a
  call) instead of under 1k. Runs
  are scored in a workflow, or locally with `FACTORY_SCORE=1`; each judge is a paid call, capped by the scorer's
  `budgetUsd`, and `samplingRate` scores only that percent of runs. A score informs; it blocks nothing. The workflow keeps it for 90
  days, as an artifact of every run; the transcript stays opt-in (`keep-transcript`).
- `plugins/factory/bin/factory-report <folder>` sums the records found under a folder (as `gh run download` lays out
  the `factory-record-*` artifacts): runs, failures, cost and median turns per stage, QA verdicts and proofs,
  scope, each scorer's mean and labels, and the rules that refused the most. The `flow-factory-tune` skill downloads them, reads the report and
  proposes changes; it applies none.
- **Benchmarks** (the spec's benchmarks): `plugins/factory/bin/factory-bench <suite dir> [--runs n] [--score]`,
  run from a clone of the app, replays a suite's tasks through the `issue` stage under each configuration (a model,
  a budget) and says how many each solved, and at what cost. A suite lives in the app, in
  `.github/factory/benchmarks/<suite>/`:

  ```yaml
  # suite.yml
  name: Sonnet or Opus for issues
  configurations:
    - name: sonnet
      model: sonnet
    - name: opus
      model: opus
      budgetUsd: 5
  tasks: [slug-spaces]
  ```

  ```yaml
  # tasks/slug-spaces.yml: a pull request already merged, replayed from its base
  title: Slugs keep their spaces
  prompt: |
    "Fresh  Bread" gives "fresh--bread"; expected "fresh-bread".
  startingRef: <the base commit, in full>
  check:
    ref: <the merged commit, in full>
    paths: [test/slug.test.mjs]   # the held-back tests, brought in after the run
    command: node --test test/slug.test.mjs
  ```

  Each run works in a scratch worktree of the commit, with a `gh` that refuses everything and no `git push`, and is
  told it is a benchmark, so it reaches no one and spends nothing on GitHub; the worktree is removed afterwards. The held-back tests, from the commit that solved the task,
  decide whether the run solved it too. Every run is a paid session: a suite of 5 tasks, 2 configurations and 3 runs
  is 30 of them. Results go to `results.json` in `--out`. A run uses the profile of the machine it runs on (its
  hooks too), not the factory's: a task that edits a file the local hooks guard cannot be solved locally. A task's
  issue states what its held-back test observes; a test that pins how the fix was written (the exact `gh` calls a
  fake answers) is not a fair task. The kit's own suite is `.github/factory/benchmarks/kit-fixes`.
- `factory-wait-ci <number>` is on the run's `PATH`: it waits for a pull request's checks, the factory's own runs
  aside, since the run that waits is one of them.
- `factory-reply [--resolve] <number> <comment id> <reply>` is on it too: it answers a comment on a line in its own
  thread and, with `--resolve`, resolves that thread, the one `gh api` write a run makes. The respond stage resolves
  a thread whose change it made, and leaves open one it answered with evidence.
- `factory-prove -- <test command>` is on it too, for the `qa` stage: it runs the change's tests with the change,
  then with every changed file that is not a test put back as it was at the base (`FACTORY_BASE`, which `run.sh`
  sets), and puts the branch back. Its last line is the proof: `PROVEN` only when the test fails inside the test,
  not because the code no longer builds or loads (a test importing what only the change adds is red for any code);
  `NOTHING_TO_PROVE` when only tests changed; `WAIVED` when the change writes `tasks/waivers.md`. A `QA: pass`
  stands only on that line as the tool returned it, never on the model's text: without it the verdict is a fail.
  What counts as a test file is `plugins/core/hooks/lib/test-files.mjs`, the protect-tests hook's own definition.
- `factory-scope` measures a pull request against its base for the `review` and `qa` stages, which get its line in
  their prompt as data: the tests that existed and were changed or deleted, the assertions each lost, and the diff's
  size against `FACTORY_MAX_LINES` (400). Both stages read those first; QA fails a changed test or a lost assertion
  the issue did not ask for.
- `factory.yml`'s `reviewAgents` pick the review subagents of the `review` stage from what the change touches:
  `critic` and `verifier` always, `security-reviewer` for workflows, auth, Terraform, Dockerfiles and
  Electron's main and preload, `parity-checker` for an API contract, shared Kotlin and the mobile apps. The stage's
  prompt names them, and it may start them (`Agent`); they read, like the stage.

## Factory in GitHub Actions

`.github/workflows/factory.yml` is a reusable workflow that runs one stage on a hosted runner. A repository calls it
from a workflow of its own, which decides the events that start each stage:

```yaml
on:
  issues:
    types: [labeled]
permissions:
  contents: read
jobs:
  issue:
    if: github.event.label.name == 'factory'
    uses: <owner>/claude-config/.github/workflows/factory.yml@main
    with:
      stage: issue
      number: ${{ github.event.issue.number }}
      app-client-id: ${{ vars.FACTORY_APP_CLIENT_ID }}
      kit-repository: <owner>/claude-config
    secrets:
      app-private-key: ${{ secrets.FACTORY_APP_PRIVATE_KEY }}
      anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
```

- **Identity**: a GitHub App of your own, installed on the repository, with these permissions and no other:
  Contents, Pull requests and Issues read and write; Commit statuses read and write (the sign-off status); Checks and
  Actions read; organisation Projects
  read and write when a board follows the issues. The default `GITHUB_TOKEN` would not do: what it pushes starts no
  workflow, so the pull request would get no CI. The app has no Workflows permission, so GitHub rejects a push that
  changes a workflow file: a pull request can't rewrite the workflow that will run on it.
- **Tokens**: each run gets a token for its repository alone, revoked when the job ends. The `review` stage's token
  can't push. The board is moved by the workflow with a second token; the run's can't touch a project.
- **Claude credential**: `anthropic-api-key` (an API key, in a workspace with a spend limit) or
  `claude-code-oauth-token` (`claude setup-token`, tied to one person's subscription). The commands the model runs
  don't see it (`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`).
- **The profile** is installed into the runner's own `~/.claude`, at `kit-ref` (`main`, or a commit to pin it).
  `stacks`, `model`, `budget-usd`, `max-waiting` and `claude-code-version` are inputs; `model`, `budget-usd` and
  `max-waiting` are empty unless a caller sets them, so `factory.yml` decides.
- **Back-pressure**: a pull request QA passed is ready, not a draft, and waits for a person. While `max-waiting` (`defaults.maxWaiting`)
  of the app's pull requests wait, an `issue` run starts no model: it comments why on the issue, to be labelled
  again once one is reviewed. The stages that empty the pile (`respond`, `qa`, `update`) always run.
- **Gates** (`factory.yml`'s `gates`, in the shape of the Open Factory Spec's gates: `when`, `prompt`,
  `outputs`): work on an issue that adds a migration or changes a public contract stops for a person's sign-off
  before it is built (`plugins/factory/lib/gates.mjs`).
  - The `issue` stage is told the gates. A run that finds one open builds nothing and answers with the plan, its
    first line `GATE: <name>`; `run.sh` posts it on the issue with every `<` shown as written (so nothing in it is
    hidden from the person approving) and labels the issue `factory:sign-off`.
  - A person who can push answers `/factory approve` (that comment's run builds the plan and takes the label off)
    or `/factory revise <what to change>` (that comment's run writes a new plan). An answer is used by the run it
    started only, and counts only when it is the exact command, unedited, after the app's latest gate comment, and
    that comment was not edited after it.
  - While a plan waits, an `issue` run starts no model; comments that can't be read stop the run.
  - The second lock is the gate's `paths`, checked by the `review` stage on the whole pull request, whichever stage
    committed: it comments the files once, names who signed them off on the issue the pull request closes, labels
    the pull request `factory:sign-off` when nobody did, and hands the reviewer the same note.
  - **What keeps it from being merged**: a ruleset can't read a label, but it can require a status.
    `.github/workflows/factory-sign-off.yml` runs `plugins/factory/sign-off-status.sh` on a pull request's pushes and
    label changes: the status `factory/sign-off` fails while the pull request carries `factory:sign-off`, and passes
    once a person who approved the gated changes takes the label off. Each repository adds the caller below, and its
    ruleset on the default branch requires `factory/sign-off` (Settings → Rules → Require status checks to pass):

    ```yaml
    on:
      pull_request:
        types: [opened, synchronize, reopened, labeled, unlabeled]
    permissions: {}
    jobs:
      sign-off:
        uses: <owner>/claude-config/.github/workflows/factory-sign-off.yml@main
        with:
          number: ${{ github.event.pull_request.number }}
          app-client-id: ${{ vars.FACTORY_APP_CLIENT_ID }}
          kit-repository: <owner>/claude-config
        secrets:
          app-private-key: ${{ secrets.FACTORY_APP_PRIVATE_KEY }}
    ```

    Required, the status must be on every pull request, the ones the factory never touched too: that's why the
    caller runs on every push.
  - The board has no column for a waiting plan: its card shows `Blocked` until the approved run opens a pull request.
- **Progress comment**: every run in a workflow keeps one comment of the app on the issue it works on (a pull
  request stage, on the issues the pull request closes, or on the pull request when it closes none): each stage's
  state, its time and a link to its run, QA's verdict, and "Ready for a person" once QA passes
  (`plugins/factory/progress.sh`). Only the app's own comment is read and edited; a failure to post never fails
  the run.
- **Board** (`board: <project number>`, on the `issue`, `respond` and `qa` jobs): a card follows its issue
  (`plugins/factory/move-cards.sh`). `In progress` while an issue or respond run works, `Blocked` when an issue run
  opened no pull request, `Ready for QA` when a respond run ends, then `Ready for HR` (human review) when QA passes,
  `In progress` again when it fails, `Blocked` when it gives no verdict. The project's Status needs those options.
  What happens after a run is the caller's to report: `.github/workflows/factory-board.yml` moves a card and does
  nothing else (`number`, `status`, `board`), for a job on `issues: closed` that sets `Done`, for one.
- **Who starts a run**: the caller's `if:` picks the event (a label, the app's pull request, a review that is not
  an approval), never on `pull_request_target`. The workflow then asks the repository who started it, and runs
  only for the app itself or a person who can push; anyone else's run is skipped. `author_association` is not
  used for this: GitHub calls a member whose membership is private a contributor. Runs on pull requests from
  forks are refused.
- **Conflicts**: GitHub starts no workflow for a pull request that conflicts with its base, so a review of one
  gets no answer. The `update` stage merges the base into such a pull request and resolves the conflicts;
  `.github/workflows/factory-conflicts.yml` lists the app's pull requests that need it (output `numbers`). A caller
  runs both after a push to the default branch:

  ```yaml
  conflicts:
    if: github.event_name == 'push'
    uses: <owner>/claude-config/.github/workflows/factory-conflicts.yml@main
    with: { app-client-id: "${{ vars.FACTORY_APP_CLIENT_ID }}", kit-repository: <owner>/claude-config }
    secrets: { app-private-key: "${{ secrets.FACTORY_APP_PRIVATE_KEY }}" }
  update:
    needs: conflicts
    if: needs.conflicts.outputs.numbers != '[]'
    strategy:
      fail-fast: false
      matrix: { number: "${{ fromJSON(needs.conflicts.outputs.numbers) }}" }
    uses: <owner>/claude-config/.github/workflows/factory.yml@main
    with: { stage: update, number: "${{ matrix.number }}", app-client-id: "…", kit-repository: <owner>/claude-config }
    secrets: { app-private-key: "…", anthropic-api-key: "…" }
  ```

  `run.sh` starts the merge itself, since the model's sandbox may not write every file a merge touches, and posts
  the run's last message on the pull request with a mark of the commit it was tried on. A pull request still in
  conflict at that commit is not tried again: a push to its branch frees it.
- **A comment that starts with `/factory`**, on an issue or a pull request, is the `comment` stage: a question is
  answered and nothing changes; a request is carried out (a change to the pull request, or an issue taken to a
  draft pull request). The caller starts it on `issue_comment` and hands over the comment's id:
  `with: { stage: comment, number: "${{ github.event.issue.number }}", comment: "${{ github.event.comment.id }}" }`,
  under `if: startsWith(github.event.comment.body, '/factory') && github.event.comment.user.type != 'Bot'`.
  GitHub runs that event from the default branch, so it works on a pull request in conflict too. A bot's comment
  and one that does not start with the command start nothing, whatever the caller's `if:` says.
- **QA** runs after every respond run: a caller job `qa` with `needs: respond` and `stage: qa`, the pull request's
  number. It tests the change against the issue it closes, and changes nothing. Its last line is the verdict, which
  `run.sh` posts: a pass is a comment, and the workflow then marks the pull request ready for review with a token made
  after the run (that takes write access to the code, which the qa run's token never has); a failure is a review, so the
  respond stage fixes it and QA runs again. After `defaults.qaRounds` failures in a row it stops and says a
  person has to look. A person's review of a pull request in `Ready for HR` starts the same respond → QA loop.
- **Asking for a change** is a review on the pull request, of type comment or request changes, with or without
  comments on lines: the respond stage checks each request, then changes the branch or answers with the evidence.
  A plain comment starts nothing, and neither does a review on a pull request that conflicts with the default
  branch: GitHub starts no workflow for it until the branch is updated.
- **The server's lock**: a ruleset on the default branch that requires a pull request and one approval. The app
  can't approve its own pull request, so a person's review is what merges.
- `keep-transcript: true` keeps the transcript as an artifact for a week. It quotes the repository's files: leave it
  off in a public repository.
- On Linux the secret scrub runs every command of the model in a sandbox: the workflow installs `bubblewrap` and
  `socat` for it, and keeps the empty stand-ins the sandbox leaves in the checkout (`.bashrc`, `.gitconfig`,
  `.mcp.json`, `.vscode` and the like) out of git.
- Not here yet: a self-hosted runner. With the secret scrub on, the hooks can't see `CLAUDE_CONFIG_DIR`, so a
  profile outside `~/.claude` would lose its always-refuse guard.
