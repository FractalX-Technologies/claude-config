# claude-config

A shared Claude Code setup: global instructions, rules per stack, skills, review subagents, guard hooks and MCP
servers.
Install it once and it keeps itself up to date.

## What's inside

The content lives in plugin folders, `plugins/<name>/`: `core` (what every session gets), `local` (a person at the
keyboard) and one per stack (`mobile`, `web`, `backend`, `infra`, `aws`, `seo`). A new skill goes in the plugin of whoever needs
it. Rules, agents and hooks stay whole in `core`: each folder is one link, rules point at each other by relative
path, and the hooks share `lib/`.

| Folder | Becomes | What it is |
|---|---|---|
| `plugins/core/instructions.md` | imported by `~/.claude/CLAUDE.md` | What holds in every session: projects, code, secrets, installs, git, subagents |
| `plugins/local/instructions.md` | imported by `~/.claude/CLAUDE.md` | How Claude works with a person at the keyboard: modes, your machine, when to commit |
| `plugins/factory/` | a config folder of its own | For a run nobody watches (CI): its instructions and the commands it is denied. See [Factory profile](#factory-profile) |
| `plugins/core/rules/` | `~/.claude/rules/` | Rules per stack (shared, KMP, Android, iOS, macOS, Next.js, NestJS, .NET, Electron, Supabase, Terraform, GitHub Actions). Each `RULE.md` loads with the files its `paths:` names |
| `plugins/*/skills/` | `~/.claude/skills/<name>` | `code-*` (how to write a language well), `flow-*` (debug, refactor, slices, ship, handoff…), `think-*` (grill, devil's advocate), design, motion and diagrams, the `aws` stack's (AWS's own skills, under their names) and the `seo` stack's (OpenSEO's) |
| `plugins/core/agents/` | `~/.claude/agents/` | `review-code`, `review-tests`, `review-security`, `review-parity` |
| `plugins/core/hooks/` | `~/.claude/hooks/` | Guards on every tool call: secrets, dangerous commands, tests, lockfiles, generated files… See [`hooks/README.md`](plugins/core/hooks/README.md) |
| `plugins/local/.mcp.json` | user-scope MCP servers | The MCP servers everyone gets, by name. Today `infisical-docs` (Infisical's documentation, no account), and `infisical`, `vercel`, `cloudflare`, `clerk` and `openseo` (each person signs in, see [Infisical](#infisical), [Vercel](#vercel), [Cloudflare](#cloudflare), [Clerk](#clerk) and [OpenSEO](#openseo)) |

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
~/.claude-config/install.sh --stacks web,backend   # mobile, web, backend, infra, aws, seo · all (the default) · none
```

The `aws` stack adds 27 skills, and each skill's description is read in every session: leave it out where nobody
builds on AWS.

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

### Factory profile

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
- The runner needs `jq` and `node`: without them the hooks let everything through.
- The deny rules are the second lock. A command spelled another way gets past a pattern (a script, `bash -c`, a
  default branch with another name), so the first lock is the server's: a ruleset on the default branch, and a
  token for the run that can open a pull request and nothing more.
- `plugins/factory/run.sh <stage> <number>` runs one stage in a checkout: `issue` (an issue to a draft pull request,
  or a comment that says what blocks), `review` (one comment review, with no edit tool), `respond` (a reviewed
  pull request to changes on its branch and one reply), `update` (a pull request in conflict merged up to date
  with its base, never rebased), `comment` (a `/factory` comment answered or carried out) and `qa` (a pull request
  tested against its issue, with no edit tool: ready for a person, or a review of what failed). Only `review` and
  `qa` post a review, since a review is what starts `respond`. The issue's text reaches the prompt as a quote. Each run has a spending cap
  (`FACTORY_BUDGET_USD`, 2 by default) and leaves a summary: result, commands, refusals, cost.
- `factory-wait-ci <number>` is on the run's `PATH`: it waits for a pull request's checks, the factory's own runs
  aside, since the run that waits is one of them.
- `factory-reply [--resolve] <number> <comment id> <reply>` is on it too: it answers a comment on a line in its own
  thread and, with `--resolve`, resolves that thread, the one `gh api` write a run makes. The respond stage resolves
  a thread whose change it made, and leaves open one it answered with evidence.

### Factory in GitHub Actions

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
  Contents, Pull requests and Issues read and write; Checks, Commit statuses and Actions read; organisation Projects
  read and write when a board follows the issues. The default `GITHUB_TOKEN` would not do: what it pushes starts no
  workflow, so the pull request would get no CI. The app has no Workflows permission, so GitHub rejects a push that
  changes a workflow file: a pull request can't rewrite the workflow that will run on it.
- **Tokens**: each run gets a token for its repository alone, revoked when the job ends. The `review` stage's token
  can't push. The board is moved by the workflow with a second token; the run's can't touch a project.
- **Claude credential**: `anthropic-api-key` (an API key, in a workspace with a spend limit) or
  `claude-code-oauth-token` (`claude setup-token`, tied to one person's subscription). The commands the model runs
  don't see it (`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`).
- **The profile** is installed into the runner's own `~/.claude`, at `kit-ref` (`main`, or a commit to pin it).
  `stacks`, `model`, `budget-usd` and `claude-code-version` are inputs.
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
  respond stage fixes it and QA runs again. After three failures in a row (`FACTORY_QA_ROUNDS`) it stops and says a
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

Everyone else gets it at their next session start. Friends who want their own changes: fork the repo and clone the fork.

### Add an MCP server

Add it to `plugins/local/.mcp.json` under `mcpServers`, by name, in the shape `claude mcp add-json` takes:

```json
{ "mcpServers": { "infisical-docs": { "type": "http", "url": "https://infisical.com/docs/mcp" } } }
```

- Only servers whose config holds no credential go there: the file is public and applied on every machine. One that
  signs in with OAuth in the browser (`vercel`) fits: the token stays in each person's client. So does a public OAuth
  client id with its callback port (`"oauth": { "clientId": …, "callbackPort": … }`, what `--client-id` and
  `--callback-port` write); a client secret never does.
- One that needs a token or a client secret is added by hand on each machine with `claude mcp add --scope user`, from
  a terminal outside a Claude session.
- A changed entry doesn't replace one already registered: remove the old one first (`claude mcp remove <name>`).
- A server of one organisation's own (its internal API) doesn't go there either: that organisation's repo documents
  the `claude mcp add-json --scope user` line for it. A server this repo stops listing stays registered where it
  was, and `--uninstall` no longer knows it: `claude mcp remove <name>` takes it away.

### Vercel

`install.sh` registers `https://mcp.vercel.com` as `vercel`. The first time, run `/mcp` in a session, pick `vercel`
and sign in; grant it only the teams you work on. It sees what your Vercel account sees: deployments, build and
runtime logs, analytics, projects.

- Projects that live in a team, not in your account's default one: write the team's name and id in
  `~/.claude/personal.md`, so Claude names it in each request.
- A 403 "re-authenticate to this scope" means the sign-in didn't grant that team: Claude calls
  `authorize_team_access` and hands you a one-time link to approve.

The `vercel-guard` hook decides per tool, because the grant is your whole account:

- Reads pass: `list_*`, `get_*`, `search_*`, logs, errors, analytics, env var names.
- Refused always: tools that return a secret value (decrypted env vars, Edge Config tokens, flag SDK keys) and
  purchases (domains).
- Everything else asks: deploys, promotes and rollbacks, DNS, env vars, firewall, settings, feedback to Vercel. In
  auto mode that is a refusal; run it yourself or approve it outside that mode.

### Cloudflare

`install.sh` registers Cloudflare's API server, `https://mcp.cloudflare.com/mcp`, as `cloudflare`. The first time, run
`/mcp` in a session, pick `cloudflare` and sign in; on Cloudflare's consent page tick only the accounts and
permissions you work with (read-only ones are enough to inspect). Its four tools: `search` (the API spec), `docs`,
`whoami`, and `execute`, which runs JavaScript calling any endpoint through `cloudflare.request()`.

- A 401 with code 1000 from `/user/tokens/verify` is expected under OAuth: check the connection with `whoami` instead.
- Cloudflare's other servers (containers, browser, DEX, CASB, the Agents SDK docs) aren't registered; the API server's
  `docs` covers the documentation.

The `cloudflare-guard` hook reads the code `execute` runs, because the grant can reach the whole account:

- Passes: `search`, `docs`, `whoami`, and `execute` code whose every request is a literal `GET` or `HEAD`.
- Refused always: code that reads a secret value (a tunnel or WARP connector token, a Turnstile widget's secret).
- Everything else asks: a write, a GraphQL query (a `POST`), a method the code computes, a raw `fetch`, and feedback
  to Cloudflare. In auto or bypass mode that is a refusal; approve it outside that mode.

### Clerk

`install.sh` registers Clerk's server, `https://mcp.clerk.com/mcp`, as `clerk`. The first time, run `/mcp` in a
session, pick `clerk`, select **Authenticate**, sign in with your Clerk dashboard account and pick only the workspaces
you work on (up to five). It reaches what your workspace role reaches: applications, instance settings, native apps
and redirects, users, organizations, domains, and Clerk's SDK snippets.

The `clerk-guard` hook decides per tool, because the grant can change those workspaces:

- Reads pass: `whoami`, `list_*`, `get_*`, `check_*`, the SDK snippets.
- Refused always: secret keys (`include_secret_keys`; the secret key lives in Infisical) and
  `create_production_instance`, which can't be undone: make production in the dashboard.
- Everything else asks: applications, instance settings, native apps, redirects, users, a dashboard session link,
  feedback to Clerk. In auto or bypass mode that is a refusal; approve it outside that mode.

### Infisical

`install.sh` registers Infisical Cloud EU's server, `https://eu.infisical.com/api/mcp`, as `infisical`: the projects,
environments, folders and secret names of your organisation. The first time, run `/mcp` in a session, pick
`infisical`, select **Authenticate**, sign in and choose **Describe Only** on the **Authorize Application** page.

- Describe Only is the one lock. It returns names without values (`list-projects`, `list-folders`, `list-secrets`,
  `get-secret`), which is all Claude may read (`instructions.md` › Secrets). Read Only and Full Access serve the
  same tools with the values, so no hook can tell them apart, and every value read reaches the model.
- To change the level, sign the client out in Infisical (**Personal Settings** › **General** › **Sessions**) and
  authenticate again: `claude mcp remove` alone doesn't end its access.
- It reaches only the organisation you were in when you authorized: switch organisation in Infisical first.
- On US Cloud or a self-hosted instance, register your own URL under the same name (`https://app.infisical.com/api/mcp`,
  or your instance's followed by `/api/mcp`); `install.sh` keeps an entry you registered.

### OpenSEO

`install.sh` registers OpenSEO's hosted server, `https://app.openseo.so/mcp`, as `openseo`: keyword, search result,
backlink and AI-answer research, site audits, rank tracking and Search Console, with data from DataForSEO. The first
time, run `/mcp` in a session, pick `openseo` and sign in. The skills that use it are the `seo` stack's.

- Research spends the account's credits; reads of projects, saved results and Search Console are free. Each skill's
  Project overrides say what waits for an OK: a paid call nobody asked for, a batch over 2,000 credits, a public
  report.
- Where the claude.ai connector for OpenSEO is on too, remove it (**Customize** › **Connectors**), so one connection
  serves the tools.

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
- Some skills are adapted from public MIT-licensed skills (for example `code-nestjs` by Jeffallan, `motion-design`
  by LottieFiles, `diagram-design` by Cathryn Lavery); each `SKILL.md` keeps its license and author in its
  frontmatter. Everything else is under the [MIT license](LICENSE).
- The `aws` stack is the default skills of the [Agent Toolkit for AWS](https://github.com/aws/agent-toolkit-for-aws)
  (Amazon Web Services, Apache-2.0), copied from its repository; its [`LICENSE`](plugins/aws/LICENSE) and
  [`NOTICE`](plugins/aws/NOTICE) are beside them. Changed here: each `SKILL.md` records its source and gets a
  Project overrides section, and six files carry a note where a line was reworded for the content test. The copy
  comes from the repository, not from `aws configure agent-toolkit`, whose catalog may be a version ahead or behind.
- The `seo` stack is the skills of [OpenSEO](https://github.com/every-app/open-seo)'s plugin (MIT), copied from its
  repository with its [`LICENSE`](plugins/seo/LICENSE) beside them. Changed here: each `SKILL.md` records its source
  and gets a Project overrides section, nine descriptions gain the sentence that says when to use them, and one
  example in `local-seo` is reworded for the content test.
- An adopted skill is a copy that nothing updates by itself. Ask Claude whether a skill has an update: the
  `meta-skill-updates` skill compares each copy with its source (`check.sh`, through `gh`) and merges a newer
  version in, with this config's changes kept. A copy with no source in its frontmatter is listed as `unknown`.
- `diagram-design` (in `local`) keeps its upstream `LICENSE` and `THIRD_PARTY_LICENSES.md` beside it. Its checks
  run on `python3`; its PNG preview and export also need Playwright for Python, which nothing here installs. A
  brand's colors and fonts are saved in `~/.diagram-design/profiles/`, never in the skill's folder. Every diagram
  is saved as `<docs>/<area>/<name>.html`, in the docs folder your `personal.md` names (`~/docs` when it names none).
- `flow-video` (in `local`) offers, besides a product's own tracks, the ones in the music folder your `personal.md`
  names, described by a README there. Where it names none, it has no library to offer.
