# claude-config

A shared Claude Code setup: global instructions, rules per stack, skills, review subagents, guard hooks and MCP
servers.
Install it once and it keeps itself up to date.

## What's inside

The content lives in plugin folders, `plugins/<name>/`: `core` (what every session gets), `local` (a person at the
keyboard) and one per stack (`mobile`, `web`, `backend`, `infra`, `aws`, `seo`, and the opt-in `lab` and `antislop`). A new skill goes in the plugin of whoever needs
it. Rules, agents and hooks stay whole in `core`: each folder is one link, rules point at each other by relative
path, and the hooks share `lib/`.

| Folder | Becomes | What it is |
|---|---|---|
| `plugins/core/instructions.md` | imported by `~/.claude/CLAUDE.md` | What holds in every session: projects, code, secrets, installs, git, subagents |
| `plugins/local/instructions.md` | imported by `~/.claude/CLAUDE.md` | How Claude works with a person at the keyboard: modes, your machine, when to commit |
| `plugins/factory/` | a config folder of its own | For a run nobody watches (CI): its instructions and the commands it is denied. See [docs/factory.md](docs/factory.md) |
| `plugins/core/rules/` | `~/.claude/rules/` | Rules per stack (shared, KMP, Android, iOS, macOS, Next.js, NestJS, .NET, Electron, Supabase, Terraform, GitHub Actions). Each `RULE.md` loads with the files its `paths:` names |
| `plugins/*/skills/` | `~/.claude/skills/<name>` | `code-*` (how to write a language well), `flow-*` (debug, refactor, slices, ship, handoff…), `think-*` (grill, devil's advocate), design, motion and diagrams, the `aws` stack's (AWS's own skills, under their names) and the `seo` stack's (OpenSEO's) |
| `plugins/core/agents/` | `~/.claude/agents/` | `critic`, `verifier`, `security-reviewer`, `parity-checker` |
| `plugins/core/hooks/` | `~/.claude/hooks/` | Guards on every tool call: secrets, dangerous commands, tests, lockfiles, generated files… See [`hooks/README.md`](plugins/core/hooks/README.md) |
| `plugins/local/.mcp.json` | user-scope MCP servers | The MCP servers everyone gets, by name. Today `infisical-docs` (Infisical's documentation, no account), and `infisical`, `vercel`, `cloudflare`, `clerk` and `openseo` (each person signs in: [docs/mcp-servers.md](docs/mcp-servers.md)) |
| `plugins/<stack>/lsp.json` | Anthropic's LSP plugins | The language servers a stack uses (Kotlin and Swift for `mobile`, TypeScript for `web`, TypeScript and C# for `backend`): their official plugin is installed (`claude plugin install … --scope user`) once the server is on PATH; install.sh never installs the server, and names the command for one it lacks. Uninstall leaves them: `claude plugin uninstall <name>`. |

Your own facts (stack, projects, machine, the language Claude answers you in) go in `~/.claude/personal.md`, which
`~/.claude/CLAUDE.md` imports last and which never leaves your machine. The repo itself is English only and doesn't
name the organisation that hosts it: `test/content.test.mjs` fails on either.

## Install

Needs macOS or Linux, `git`, `jq` and Node 20+ (the hooks use them; without `jq` every guard is off).

```bash
curl -fsSL https://raw.githubusercontent.com/FractalX-Technologies/claude-config/main/scripts/bootstrap.sh | bash
```

It clones the repo into `~/.claude-config` (`CLAUDE_CONFIG_KIT` for another folder) and runs `install.sh`; flags go
after `bash -s --` (`… | bash -s -- --stacks web,backend`). A folder there that isn't a clone is left alone. By
hand, the same:

```bash
git clone https://github.com/FractalX-Technologies/claude-config.git ~/.claude-config
~/.claude-config/install.sh
```

Then restart Claude Code, check `/hooks`, and write your stack in `~/.claude/personal.md`.

Every install links the skills of `core` and `local`, and of every stack. To link only some stacks' skills:

```bash
~/.claude-config/install.sh --stacks web,backend   # mobile, web, backend, infra, aws, seo, lab, antislop · all (the default) · none
```

The `aws` stack adds 27 skills, and each skill's description is read in every session: leave it out where nobody
builds on AWS.

An opt-in stack (an `OPT-IN.md` in its folder; today `lab`, for the machine that runs a local AI lab, and `antislop`, the anti-slop rules for whoever builds UI
and writes its copy) is no part of `all`: name it on top, `--stacks all,lab` or `--stacks all,antislop`.

The choice is kept in `~/.claude/claude-config.json`, so the automatic update respects it. Rules aren't part of it:
each one loads only with the files its `paths:` names.

`install.sh` links each item above into `~/.claude/`, writes a `~/.claude/CLAUDE.md` that only imports the
instructions, appends the hooks to `~/.claude/settings.json`, turns the attribution of commits and pull requests off
there (`plugins/core/settings.json`; an `attribution` or `includeCoAuthoredBy` of your own is left as it is) and registers the MCP servers with `claude mcp add-json --scope user`. Your own settings, hooks, skills and MCP servers stay: a
server of yours with the same name is left as it is. Anything it replaces (an old `CLAUDE.md`, a skill with the same name) moves to
`~/.claude/backups/claude-config-<date>/`.

### Knowledge base

If your team keeps a knowledge base (a Git repo of Markdown pages for every repo, plus a catalog of what each repo
provides and consumes), clone it and tell the kit where it is:

```bash
git clone <your knowledge-base repo> ~/code/knowledge-base
~/.claude-config/install.sh --knowledge ~/code/knowledge-base   # `none` forgets it
```

The choice is kept in `~/.claude/claude-config.json`. A session start then names the pages of the repo it opens and
keeps the clone fresh, and a turn that changed code a page covers is reminded to update that page. The
`flow-knowledge` skill holds the process. The knowledge base's own README holds its layout and how a repo joins.

### Plugin manifests

Each folder of `plugins/` has a plugin manifest and the repo a marketplace file (`.claude-plugin/`), so
`claude plugin validate . && claude plugin validate plugins/<name>` checks their shape. **Installing them as plugins
isn't supported yet: use `install.sh`.** What that route still lacks:

- A plugin can't carry `CLAUDE.md` or the rules, and the review agents read the rules at `~/.claude/rules/`.
- The guards for MCP tools match the names a user-scope server gets (`mcp__vercel__…`), not a plugin's.
- `protect-config` guards `~/.claude/hooks`, not a plugin's copy of the scripts.
- Next to `install.sh` on the same machine, every hook would run twice.

## Updates

Automatic. Every session start runs `scripts/update.sh`, which looks for a new commit on `main` in the background
and, when there is one, pulls it and re-runs `install.sh --quiet` so new skills get linked and removed ones
unlinked (`CLAUDE_CONFIG_UPDATE_HOURS=<n>` waits n hours between pulls instead). A clone with local changes, or on a branch other than `main`, is never pulled. Links that
dangle (a pull by hand without `install.sh`) are relinked at the next session start, whatever the interval.
Each session start shows, once, the subjects of the commits since the last one (up to ten): pulled, or made in
this clone by another session. A pull lands after its session has loaded the old files, so the next one shows it.

By hand: `git -C ~/.claude-config pull && ~/.claude-config/install.sh`.

## Change something

Everything in `~/.claude/` that came from here is a link into `~/.claude-config`, so editing a skill or rule
edits the repo. `~/.claude/CLAUDE.md` is the exception: edit the `instructions.md` it imports, never the file itself. Claude commits and pushes such a change as soon as it makes it, from any session (`CLAUDE.md` ›
Git); an uncommitted change would also stop the auto-update above. By hand:

```bash
cd ~/.claude-config
node --test plugins/*/hooks/test/*.test.mjs test/*.test.mjs   # the hooks and installer suites
git commit -am "feat(skills): …" && git push
```

A change to how a skill or agent behaves is measured with its eval cases (`plugins/<plugin>/evals/<skill or
agent>/<case>/`: a `prompt.md` and LLM graders). Write the case first, then compare `main` with your working tree,
on your own Claude account (about $0.50 a case and run with a skill loaded; Claude asks before it spends):

```bash
node scripts/eval.mjs core --runs 2          # --case <glob>, --base <ref>, --band 0.1, --max-cost-usd 3
```

Both arms grade the working tree's cases, so only the skill differs, and each arm carries the plugin's dependencies: a
plain `claude plugin eval` of a plugin that depends on `core` loads none of its skills, and the model answers from
memory. Each case comes out `better`, `worse` (exit 1)
or `inconclusive`: a delta inside the runs' own spread, or under `--band`, is noise. A change that isn't `better`
isn't worth making; the case stays, as a guard. Reports stay on this machine (`--no-publish`), in
`plugins/<plugin>/evals/results/`, which git ignores. `test/evals.test.mjs` checks every case's shape for free.

Everyone else gets it at their next session start. Another developer of the company sends a pull request instead, and a rule that let you down is a **Rule gap** issue: [CONTRIBUTING.md](CONTRIBUTING.md). Friends who want their own changes: fork the repo and clone the fork.

## More

- [docs/factory.md](docs/factory.md): the factory profile and the reusable workflows that run it in GitHub Actions.
- [docs/factory-setup.md](docs/factory-setup.md): setting the factory up in a GitHub organisation, from the App to the first issue.
- [docs/monitor.md](docs/monitor.md): the daily error monitor (`flow-monitor`), run from an Orca automation.
- [docs/mcp-servers.md](docs/mcp-servers.md): adding an MCP server, and how each registered one signs in and is guarded.
- [docs/skills.md](docs/skills.md): every skill, by stack, with what it is for (generated: `node scripts/skill-index.mjs`).
- [docs/adopted-skills.md](docs/adopted-skills.md): skills copied from other authors, their licences and updates.
- [plugins/core/hooks/README.md](plugins/core/hooks/README.md): every guard hook.

## Uninstall

```bash
~/.claude-config/install.sh --uninstall
```

Removes the links, the `CLAUDE.md` it wrote, the hooks and the MCP servers it added; your backups and `personal.md`
stay.

## Notes
- Built for the Claude Code CLI. Cowork sessions skip a symlinked rules folder.
- An update runs whatever lands on `main`, hooks and MCP servers included: only people you trust should be able to
  push there.
