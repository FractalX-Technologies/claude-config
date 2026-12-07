#!/usr/bin/env bash
# Stop: when this repo has joined the knowledge base and its changes touch code a page covers, name those pages
# once, so the docs are brought up to date in the same session (flow-knowledge skill, Write).
#
# It looks at what this branch changed against the default branch, plus what is uncommitted. It reminds once per
# set of pages and changed files, so a turn that answered it isn't stopped again for the same thing.
set -uo pipefail
command -v jq >/dev/null 2>&1 || exit 0
command -v node >/dev/null 2>&1 || exit 0
payload=$(cat)
[ "$(printf '%s' "$payload" | jq -r '.stop_hook_active // false')" = "true" ] && exit 0
. "$(dirname "$0")/lib/knowledge.sh"
kb_resolve || exit 0
kb_joined || exit 0
[ -f "$kb/scripts/affected.mjs" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0

base=$(git rev-parse --abbrev-ref origin/HEAD 2>/dev/null) || base=""
committed=""
[ -n "$base" ] && committed=$(git diff --name-only "$base...HEAD" 2>/dev/null)
uncommitted=$(git status --porcelain -uall 2>/dev/null | sed -E 's/^.{3}//; s/^.* -> //')
changed=$(printf '%s\n%s\n' "$committed" "$uncommitted" | awk 'NF && !seen[$0]++')
[ -n "$changed" ] || exit 0

pages=$(printf '%s\n' "$changed" | node "$kb/scripts/affected.mjs" --repo "$kb_repo" 2>/dev/null) || exit 0
[ -n "$pages" ] || exit 0

key=$(printf '%s\n%s\n%s' "$kb_repo" "$pages" "$changed" | cksum | cut -d' ' -f1)
marks="${TMPDIR:-/tmp}/claude-knowledge-reminded"
mkdir -p "$marks" 2>/dev/null || exit 0
[ -e "$marks/$key" ] && exit 0
touch "$marks/$key"

reason="This change touches code that these knowledge-base pages describe ($kb):
$(printf '%s\n' "$pages" | head -15)

Once the change lands, make each one true again, or say why it still is. Update the catalog too if a dependency or a reusable capability changed, then run its check and publish it (flow-knowledge skill, Write)."
jq -n --arg r "$reason" '{decision: "block", reason: $r}'
exit 0
