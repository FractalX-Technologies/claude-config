#!/usr/bin/env bash
# PreToolUse (every tool) — a session locked by unattended-start may use only its skill's tools.
#
# Rule: a run nobody watches (an Orca automation) starts with every permission; lib/unattended.mjs says why.
# It runs on every call of every session, so a session without a lock leaves before node starts.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
input=$(cat)
sid=$(printf '%s' "$input" | sed -n 's/.*"session_id"[[:space:]]*:[[:space:]]*"\([A-Za-z0-9_-]*\)".*/\1/p' | head -n 1)
tmp="${TMPDIR:-/tmp}"
state="${UNATTENDED_STATE_DIR:-${tmp%/}/claude-unattended-$(id -u)}"
[ -n "$sid" ] && [ -f "$state/$sid.json" ] || exit 0
. "$here/lib/need.sh"
if ! command -v node >/dev/null 2>&1; then
  printf 'DENIED — node is missing, so this unattended session cannot be checked. Install node.\n' >&2; exit 2
fi
printf '%s' "$input" | node "$here/lib/unattended.mjs" tool
