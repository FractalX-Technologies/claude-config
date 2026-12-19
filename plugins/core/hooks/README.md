# Global hooks

Guards that run on every project, whatever Claude remembers. Each one enforces a line of the global
`CLAUDE.md` or a rule; the script header names which.

## What each hook does

| Hook | When | Decision | Stops |
|---|---|---|---|
| `session-context` | session start | adds context | Nothing. Injects `tasks/lessons.md` rules and the open decisions in `tasks/todo.md`; says when the repo takes its secrets from Infisical (`.infisical.yaml` at its root) and whether the CLI is installed, or that a repo with a `.env.example` isn't wired to it yet; warns when `jq` or `node` is missing. |
| `unattended-start` / `unattended-lock` | prompt submit / before every tool | **deny** | A session whose first prompt opens with `[unattended:<skill>]` (an Orca automation) using any tool its skill's `unattended.json` doesn't list, for the rest of the session; a Bash call only as one plain command (a quoted heredoc allowed). Such runs start with every permission; a marked prompt for a skill without a list is refused. |
| `protect-secrets` | before Read, Grep, Bash | **deny** | Reading `.env*` (not `*.example`) and home credential files (`~/.npmrc`, `~/.ssh`, `~/.aws`, `~/.docker`, `~/.kube`…); staging them in git. The Infisical commands that print values: `export`, `user get token`, `secrets` with no `jq`, a run of `env`. |
| `dangerous-commands` | before Bash | **deny** / ask | **Deny:** `rm -rf` on `/` or home, fork bombs, `curl … \| sh`, `sudo`, `chmod 777`, disk erase. **Ask:** installs onto the machine (brew, `-g`/global packages, bare `pip install`, pipx, `uv tool`, gem, cargo, `go install`, global dotnet tools, workloads, templates, extensions, `az` ones included) and `docker compose up`. The repo's own installs pass: npm/pnpm/yarn/bun, `npx`, `dotnet restore`/`add package`, pod, SwiftPM, `terraform init`, a venv's pip. |
| `protect-config` | before Edit, Write, Bash | ask | Writing Claude Code settings, hooks folders, `.mcp.json`, plugin manifests, and the real folder behind `~/.claude/hooks` when it's a symlink; removing or moving `~/.claude` itself. The folder a session runs with (`CLAUDE_CONFIG_DIR`) is protected the same way. Reading is free. |
| `protect-tests` | before Edit, Write, Bash | ask | Deleting or moving a test file or folder; an edit that adds a skip, `only` or ignore marker (Vitest/Jest/Playwright, JUnit, Swift Testing, XCTest, xUnit, NUnit, pytest). Markers already there are left alone. |
| `guard-generated` | before Edit, Write | **deny** | Hand-editing an existing file whose header says `Code generated … DO NOT EDIT`. |
| `guard-lockfiles` | before Edit, Write | **deny** | Hand-editing a lockfile (npm, pnpm, yarn, bun, NuGet, Terraform, SwiftPM, CocoaPods, Bundler, Gradle, Cargo, Poetry, uv). |
| `electron-window-baseline` | before Edit, Write | **deny** | Insecure `webPreferences` in `src/main/` or `src/preload/` (`contextIsolation: false`, `sandbox: false`, `nodeIntegration: true`…), and the `no-sandbox` switch. |
| `no-secrets-in-files` | before Edit, Write | **deny** | An edit that adds a live-looking key (GitHub, AWS, Stripe live, Anthropic, OpenAI, Google, Slack, a private key) to a file. Test files, fixtures and `*.example` are skipped; a key already in the file doesn't block other edits. |
| `short-doc-comments` | before Edit, Write | **deny** | A new or changed doc comment longer than 4 lines (2 in C#). Comments the edit doesn't touch are never flagged. |
| `vercel-guard` | before a Vercel MCP tool | **deny** / ask | **Deny:** tools that return a secret value (decrypted env vars, Edge Config tokens, flag SDK keys) or spend money (domain purchases). **Ask:** everything but reads (`list_*`, `get_*`, `search_*`, logs, analytics), and a link that bypasses deployment protection. |
| `cloudflare-guard` | before a Cloudflare MCP tool | **deny** / ask | **Deny:** `execute` code that reads a secret value (a tunnel or WARP connector token, a Turnstile widget's secret). **Ask:** `execute` code with any request that isn't a literal `GET` or `HEAD` (writes, GraphQL, a computed method, a raw `fetch`), and every tool but `search`, `docs` and `whoami`. |
| `clerk-guard` | before a Clerk MCP tool | **deny** / ask | **Deny:** secret keys (`include_secret_keys`) and `create_production_instance`, which can't be undone. **Ask:** everything but reads (`whoami`, `list_*`, `get_*`, `check_*`, SDK snippets). |
| `subagent-cap` | before Agent | ask | The 21st subagent in a session and every one after it (`CLAUDE_SUBAGENT_CAP`, default 20): a guard against a runaway loop, not a budget. |
| `dotnet-format-check` | after Edit, Write | tells Claude | A `.cs` file inside a solution that isn't whitespace-clean (`dotnet format whitespace --folder`: no restore, no download). |
| `no-hardcoded-visuals` | after Edit, Write | tells Claude | Raw colours, inline font sizes and physical directions (`marginLeft`, `text-align: left`) in screens: `composeApp/`, `androidApp/`, `iosApp/`, `macosApp/`, `src/renderer/`, `src/app/`, `src/components/`. Themes, tokens, `components/ui/`, generated code and tests are skipped. |
| `knowledge-context` | session start | adds context | Nothing. When a knowledge base is configured (`install.sh --knowledge`), names its clone, the pages of the repo the session opens (paths only) and where to check what other repos provide; refreshes a clean clone in the background, at most hourly. |
| `knowledge-affected` | when Claude stops | reminds once | Code changed that a knowledge-base page covers (`covers` in its frontmatter), in a repo that has joined: names those pages once per set of changes, so they are updated when the change lands. |
| `stop-checklist` | when Claude stops | reminds once | Source changed in a repo with a `CHANGELOG.md`, and the changelog didn't get its line. Repos without one are never stopped. |

## How they decide

- **Deny**: exit 2. Claude Code blocks the call and shows the message to Claude.
- **Ask**: in `default`, `acceptEdits` and `plan` modes the call becomes a confirmation prompt for you. In any
  other mode (bypass, headless) a prompt isn't guaranteed, so it's denied with instructions instead.
- **Ask, in a factory folder**: always a refusal. A config folder installed with `install.sh --profile factory`
  says so in its `claude-config.json`, and a run nobody watches has no one to ask.
- **Tells Claude** (PostToolUse): the edit already happened; exit 2 sends the finding back so Claude fixes it.
- They match command **text**, so a command that is only being echoed trips them too. Heredoc bodies and
  commit messages are prose and never scanned.
- Hooks look for `jq` and `node` in Homebrew's folders too (`lib/need.sh`): a session opened from an app may start
  with a PATH without them. Still missing, `protect-secrets`, `protect-config` and `dangerous-commands` refuse every
  call, since Claude Code lets a call through when a hook fails any other way; the other hooks exit 0, off rather
  than broken. `session-context` warns about either.

## Layout

```
plugins/core/hooks/
├── <name>.sh       the entry points, wired in hooks.json
├── hooks.json      which script runs on which event, each command from the plugin root (`${CLAUDE_PLUGIN_ROOT}`)
├── lib/            shared code: decide.sh (ask or deny), edit.mjs (the file after an edit), the node hooks
└── test/           node --test, one sandbox per case: never touches a real repo or home folder
```

## Tests

```bash
node --test test/*.test.mjs
```

Node 20+ and `jq`; nothing to install. `HOOKS_DIR=<other copy> node --test test/*.test.mjs` runs the suite against
another copy, to prove a new test fails without the fix.

## Turning them on

`install.sh` at the repo root links this folder to `~/.claude/hooks` and appends the hooks of `hooks.json` to
`~/.claude/settings.json`, each command at its address there (`"$HOME"/.claude/hooks/<name>.sh`), without replacing
what is there (see the root README). Restart Claude Code and check with `/hooks`.

A project's own `.claude/hooks/` holds only what is specific to it, never a copy of these: a copy runs twice.
