#!/usr/bin/env bash
# SessionStart: say where the team's knowledge base is and which of its pages belong to this repo, so the agent
# reads them before planning and checks the catalog before building (flow-knowledge skill).
#
# Paths only, never page bodies: an agent opens what the task needs, and every session start stays cheap. It
# refreshes the clone in the background, at most hourly and only when the clone is clean.
# Read-only, never blocks.
set -uo pipefail
command -v jq >/dev/null 2>&1 || exit 0
. "$(dirname "$0")/lib/knowledge.sh"
kb_resolve || exit 0

if [ ! -d "$kb/.git" ]; then
  ctx="The knowledge base is configured at $kb but there is no clone there: clone the team's knowledge base into it (flow-knowledge skill). Until then this repo's docs can't be checked."
  jq -n --arg c "$ctx" '{hookSpecificOutput: {hookEventName: "SessionStart", additionalContext: $c}}'
  exit 0
fi

# A clean clone fast-forwards in the background; local edits are never touched.
stamp="$kb/.git/kb-refreshed"
if [ -z "$(find "$stamp" -mmin -60 2>/dev/null)" ] && [ -z "$(git -C "$kb" status --porcelain 2>/dev/null)" ]; then
  touch "$stamp"
  ( git -C "$kb" pull --ff-only --quiet >/dev/null 2>&1 & )
fi

ctx="Knowledge base (flow-knowledge skill): $kb. Before choosing a technology or provider, read the standards: $kb/content/docs/standards/. Before building a capability, check what other repos provide: $kb/content/docs/architecture/index.mdx."
if kb_joined; then
  pages=$(cd "$kb/content/docs/repos/$kb_repo" 2>/dev/null && find . -type f \( -name '*.md' -o -name '*.mdx' \) | sed 's|^\./||' | sort | head -60 | tr '\n' ' ')
  ctx="$ctx
This repo ($kb_repo) has joined: its docs are $kb/content/docs/repos/$kb_repo/, not docs/ here. Pages: ${pages:-none yet}
Pick the ones the task needs from the index (node $kb/scripts/index.mjs --repo $kb_repo: path, title, description per page). After a change lands, run $kb/scripts/affected.mjs and update what it lists."
elif [ -n "$kb_repo" ]; then
  ctx="$ctx
This repo ($kb_repo) hasn't joined yet: its docs are still in the repo."
fi

jq -n --arg c "$ctx" '{hookSpecificOutput: {hookEventName: "SessionStart", additionalContext: $c}}'
exit 0
