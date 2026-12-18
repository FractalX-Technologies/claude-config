# Contributing

Every developer's Claude reads this kit at its next session start, so a change here changes everyone's agent.

## A rule that let you down

The agent did something a rule should have stopped, or a skill sent it the wrong way: open a **Rule gap** issue
(New issue › Rule gap). Say what it did, what you expected, and which rule or skill was loaded. The transcript lines
help more than a summary; redact tokens and personal data.

## Where a change goes

- Holds in every repo and for every developer → a rule or skill here, in the stack it belongs to
  ([docs/skills.md](docs/skills.md) lists them).
- A fact of one project (its commands, its shape, a deliberate exception) → that project's `CLAUDE.md` or docs,
  never here.
- Knowledge that spans repos (standards, what each service provides) → the knowledge base (`flow-knowledge`).
- Something only you want (your language, your folders) → your own `~/.claude/personal.md`, which stays out of git.

## A pull request

- Branch off `main` and open a pull request; the owner merges it.
- A change to code (hooks, scripts, `install.sh`, the factory) carries a test seen failing without it. A change to
  how a skill or agent behaves carries an eval case and a `better` from `scripts/eval.mjs`
  ([README](README.md#change-something)).
- Run the suite before pushing ([README](README.md#change-something)); CI runs it on macOS and Linux.
- Everything is in English, with no organization or customer names: `test/content.test.mjs` fails otherwise.
- Write a skill, rule or agent with the `meta-writing` skill. A skill copied from another author keeps its licence
  and its `source` ([docs/adopted-skills.md](docs/adopted-skills.md)).
- After adding, moving or renaming a skill: `node scripts/skill-index.mjs`.
- Workflows, hooks, plugin manifests, `marketplace.json`, settings and `.mcp.json` are guardrails: the agent's
  `protect-config` hook stops it from editing them, so write those changes yourself, and say why in the pull request.
- Commits are `type(scope): subject`, one logical change each, with no AI attribution.
