# Error monitor

`flow-monitor` (plugin `local`) reads a repo's production signals of the last day and files each finding once as a
GitHub issue labelled `monitor` (`bug` for a code fix, `ops` for a person outside the code). Phase 1: it files issues
only; no code change. Where it runs is a choice: locally from an Orca automation today, in GitHub Actions later.

## A repo joins

- `.github/monitor.json` in the repo: its sources, the known noise and the daily cap ([the skill](../plugins/local/skills/flow-monitor/SKILL.md) shows the shape).
- First run by hand, as a dry run: "monitor dry run" in a session in that repo.

## The daily run, locally (Orca)

The run uses the person's own `az` session and Sentry connector, so it is held to reading: `dontAsk` refuses every
tool the list doesn't name, with nobody there to ask.

```bash
orca automations create --name "monitor <repo>" --provider claude \
  --repo path:<the repo's folder> --workspace-mode new-per-run --base-branch main \
  --trigger daily --time 08:00 --precheck "gh api rate_limit --silent" \
  --extra-agent-args='--permission-mode dontAsk --allowedTools Skill Read Grep Glob "Bash(node */flow-monitor/scripts/*)" mcp__claude_ai_Sentry__search_issues mcp__claude_ai_Sentry__get_issue_details' \
  --prompt "Run the flow-monitor skill for this repo."
```

- The precheck skips a run without network; a missed run waits for the next day.
- Try it once with `orca automations run`, then read `orca automations runs`.

## Scripts

| Script | Does |
|---|---|
| `scripts/azure-errors.mjs <monitor.json> [--hours 24]` | Log Analytics error lines of the configured Container Apps through `az rest`, one finding per kind of error, redacted |
| `scripts/file-findings.mjs --repo <o/r> [--max 3] [--dry-run]` | Findings on stdin → a new issue, a comment on its open one, or a regression of its closed one; a daily cap |

Tests: `test/monitor.test.mjs`.
