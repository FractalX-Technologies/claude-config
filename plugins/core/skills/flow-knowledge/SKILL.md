---
name: flow-knowledge
description: Read and keep the team's knowledge base - a Git repo of Markdown pages for every repo, the team's standards, and a catalog of what each repo provides and consumes - before and after a change. Use before planning work in a repo that has joined it (its pages, its runbooks, "is there already a service or library for this"), after a change that touched what a page covers, when asked to document or decide something that spans repos, and to move a repo's docs into it.
---

# Knowledge base

**Where:** the clone that `knowledge` names in `~/.claude/claude-config.json` (`install.sh --knowledge <dir>`). The
session start says where it is and lists the pages of the repo you opened. Its `README.md` holds the layout, the
frontmatter and the catalog's fields: read it before your first edit there.

A repo has **joined** when `catalog/<repo>.yaml` exists. Its prose docs then live in `content/docs/repos/<repo>/`,
not in the repo. The code repo keeps `CLAUDE.md` (facts and pointers), `README.md` (how to run it), its changelog,
and files the build reads (contracts, tokens, assets).

## Read: before a change

1. **The index, then the pages.** `node <kb>/scripts/index.mjs --repo <repo>` prints one line per page: path, type,
   title, description (`--section standards`, `--type runbook`). Open only the pages the task needs, and read a
   page's lead paragraph before its sections. Never load a whole folder.
2. **Standards before choosing.** Before picking a technology, a provider or a pattern, read
   `content/docs/standards/`: what the team already chose (stack, identity, APIs, secrets, delivery). A choice that
   differs is the owner's decision, recorded in `decisions/`.
3. **Reuse before building.** Before you build a capability (an API, a library, a workflow, an integration, a
   shared UI), look it up among what other repos provide:
   `rg -n -A2 '^\s*- id:' <kb>/catalog`, or the table in `content/docs/architecture/index.mdx`. If one exists,
   consume it. If it is close but missing something, extend it in its own repo rather than copy it.
   **Done when** you can name the provider you use, or have stated that none exists.

## Write: after a change lands

A page describes the default branch. Update it when the change is merged, in the same session.

1. **Stale pages.** Run `node <kb>/scripts/affected.mjs --repo <repo>` with the changed paths on stdin
   (`git diff --name-only <base>...HEAD`). Make each page it lists true again, or say why it still is.
2. **The catalog.** A new dependency on another repo or platform, or a capability others can now reuse, goes in
   `catalog/<repo>.yaml`. Then run `npm run catalog`: the architecture pages are generated, never edited by hand.
3. **New knowledge.** A runbook, a decision, a trap: search first (`rg -il '<topic>' <kb>/content`). Extend the page
   that owns the topic, and add a page only when none does. A decision that spans repos goes in `decisions/`.
   Cross-repo platform knowledge goes in `platform/`.
4. **Check and publish.** Run `npm run check` in the knowledge base, then commit and push as the instructions say
   for it.

**Done when** `affected.mjs` lists no page you didn't review, the catalog matches the repo's real dependencies, and
the check is green.

## Writing a page

- **One home per fact.** Link to the page that owns a fact instead of restating it. When a page stops being true,
  delete or rewrite it; git keeps the history. Mark it `status: deprecated` with `supersededBy` only while
  something still links to it.
- **Start from the template:** `npm run new -- <type> <path>` in the knowledge base. Frontmatter, a two- or
  three-line lead, then the template's sections; no H1 in the body.
- **`description`:** one specific line. It is what an agent reads to decide whether to open the page.
- **`covers`:** the code globs the page describes, so `affected.mjs` finds it when they change. A repo's runbook or
  reference must have it.
- **Code links:** point at the file on the code host, never a copy of the code.
- **Never** a secret value, a token, or a person's private data.

## Joining a repo

Follow the knowledge base's README, section "Join a repo". It is done in two steps:

1. Add the pages and `catalog/<repo>.yaml` to the knowledge base, and get its check green.
2. In the code repo, remove the moved docs and point its `CLAUDE.md` at the pages. This is a pull request of that
   repo.

Move each fact once: never leave the same page in both places.
