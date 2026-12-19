#!/usr/bin/env bash
# SessionStart — put the lessons, the open decisions and where the repo's secrets come from in front of
# the agent before it starts.
#
# Rule: shared rules § How work flows. tasks/lessons.md holds past corrections as
# pattern → rule; an agent that never reads them repeats them. tasks/todo.md § Open decisions holds
# what only the user may decide. A repo wired to Infisical (.infisical.yaml at its root) is said so
# (global CLAUDE.md § Secrets): otherwise an agent starts its app with no keys, or asks for a .env.
# One that names env variables (.env.example) and has no such file is told the rule it doesn't meet yet.
# Read-only, never blocks, never runs the CLI.
set -uo pipefail
. "$(cd "$(dirname "$0")" && pwd)/lib/need.sh"
# Without jq the secrets, config and install guards refuse every call, and the others are off.
if ! command -v jq >/dev/null 2>&1; then
  printf 'WARNING: jq is not installed: the secrets, config and install guards in ~/.claude/hooks/ refuse every call until it is, and the others are off. Install jq (brew install jq) and restart the session.\n'
  exit 0
fi
# The node guards (deleted or skipped tests, keys in files, long doc comments, hardcoded visuals) exit 0 without it.
tools=""
command -v node >/dev/null 2>&1 || tools="WARNING: node is missing, so the test, key, doc-comment and visuals guards in ~/.claude/hooks/ are OFF. Tell the user to install node and restart the session."
cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0

lessons=$(awk '
  function flush() { if (rule != "") print "- " title ": " rule; rule = ""; inrule = 0 }
  /^## [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]/ { flush(); title = substr($0, 4); next }
  /^- \*\*Rule:\*\*/ { inrule = 1; rule = $0; sub(/^- \*\*Rule:\*\* */, "", rule); next }
  inrule && /^  +[^ -]/ { line = $0; sub(/^ +/, "", line); rule = rule " " line; next }
  { if (inrule) flush() }
  END { flush() }
' tasks/lessons.md 2>/dev/null | cut -c1-400)

decisions=$(awk '
  /^## Open decisions/ { on = 1; next }
  /^## / { on = 0 }
  on && /^- \[ \]/ { sub(/^- \[ \] */, "- "); print }
' tasks/todo.md 2>/dev/null | cut -c1-200)

# The file's presence is the fact; what it holds (a project id, an address) is not repeated.
secrets=""
if [ -f .infisical.yaml ] || [ -f .infisical.json ]; then
  secrets="This repo takes its secrets from Infisical (.infisical.yaml at its root). Before starting, building or signing an app here, follow the flow-secrets skill: ask which environment of the repo's, check the session, run the repo's own command. Never print a value."
  command -v infisical >/dev/null 2>&1 || secrets="$secrets The infisical CLI is not installed on this machine: installing it is the user's to approve."
elif [ -n "$(find . -maxdepth 4 \( -name node_modules -o -name .git -o -name build -o -name dist -o -name vendor \) -prune -o -name .env.example -print -quit 2>/dev/null)" ]; then
  secrets="This repo names env variables (.env.example) and is not wired to Infisical: no .infisical.yaml at its root. A repo whose apps run with secrets in more than one environment must be (CLAUDE.md § Secrets). Say so before running its app or handing anyone a .env; wiring it is a task of its own (the flow-secrets skill, What a wired repo holds)."
fi

[ -n "$lessons$decisions$secrets$tools" ] || exit 0
ctx="$tools"
[ -n "$lessons$decisions" ] && ctx="${ctx:+$ctx

}Project memory for this session, from tasks/ (shared rules § How work flows)."
[ -n "$lessons" ] && ctx="$ctx

Lessons — past corrections, do not repeat them (tasks/lessons.md):
$lessons"
[ -n "$decisions" ] && ctx="$ctx

Open decisions waiting on the user (tasks/todo.md) — never decide these silently:
$decisions"
[ -n "$secrets" ] && ctx="${ctx:+$ctx

}$secrets"

jq -n --arg c "$ctx" '{hookSpecificOutput: {hookEventName: "SessionStart", additionalContext: $c}}'
exit 0
