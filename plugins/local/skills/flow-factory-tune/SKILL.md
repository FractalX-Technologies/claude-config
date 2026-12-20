---
name: flow-factory-tune
description: Read what the software factory did over its recent runs in a repo - download the run records its workflow keeps, sum them with factory-report, find the rules and prompts that cost the most - and propose at most three changes with their evidence, never applying one. Use when the user asks how the factory is doing, why its runs fail or stall, or to tune it ("how is the factory doing", "tune the factory", "why does QA keep failing").
---

# Tune the factory

The factory's runs leave one JSON record each (stage, status, cost, turns, refusals, and for review and qa the
verdict, the `factory-prove` line and the `factory-scope` line), kept 90 days as `factory-record-*` artifacts of the
workflow run (`docs/factory.md`). This skill reads them; it changes nothing.

## 1. Download the records

Ask which repo, unless the user named one; the period is the last 30 days unless they said otherwise. In a folder
of the scratchpad, for each run of the repo's factory workflow in that period:

```bash
gh run list --repo <owner>/<repo> --workflow <the caller workflow of factory.yml> --created '>=<date>' --limit 200 --json databaseId -q '.[].databaseId'
gh run download <id> --repo <owner>/<repo> --pattern 'factory-record-*' --dir <folder>/<id>
```

A run with no record (one that never reached `run.sh`, or older than the records) fails the download: skip it.

**Done when** the folder holds the records, and you know how many runs had none.

## 2. Sum them

```bash
~/.claude-config/plugins/factory/bin/factory-report <folder>          # --json for the numbers
```

Fewer than 10 records: show the report and stop there. That's too few to tell a rule from chance.

## 3. Find what costs the most

Read the report in this order, and open the runs behind each number before you believe it:

- **Refusals.** A rule that refuses many runs is either guarding something the task needs (the rule or the
  stage's permissions are wrong) or meeting a model that keeps trying (the stage's prompt is wrong). Read the
  transcripts of two of those runs, where `keep-transcript` kept them, to tell which.
- **QA without a proof.** `NOT_PROVEN reason=no-test-changed` or `red-not-in-test` over and over means the issue
  stage writes code before a test, or tests that fail for the wrong reason: its prompt, not QA, is what to change.
- **Scope.** Runs over the line limit, or that changed an existing test, point at issues too big for one run, or at
  a prompt that lets the model rewrite tests.
- **Scores.** A scorer whose mean drops, or many `insufficient_evidence` labels, points at runs that don't show
  their test going red then green: the stage's prompt, before the scorer's rubric.
- **Failed runs and cost.** A stage whose median turns or cost stands out, and the runs that failed: read their
  summaries (`gh run view <id> --log`).

## 4. Propose, don't apply

At most three changes, each with: the evidence (counts from the report, two run links), the file it changes
(`plugins/factory/factory.yml`, `plugins/factory/stages/*.md`, `instructions.md`, a hook, `run.sh`), and how it will be proven
(a test seen failing, an eval with its cost: `meta-writing` § 8, or for a model or budget change a benchmark suite
with its cost: `factory-bench`, `docs/factory.md`). Then stop and wait. A change the user picks is
made as any other change to this config.

**Done when** the user has the report and the proposals, each with its evidence, or the report and "too few runs
to say".
