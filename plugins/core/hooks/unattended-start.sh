#!/usr/bin/env bash
# UserPromptSubmit — a prompt that opens with [unattended:<skill>] locks its session to that skill's tools.
#
# Rule: a run nobody watches (an Orca automation) starts with every permission; lib/unattended.mjs says why.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
. "$here/lib/need.sh"
input=$(cat)
if ! command -v node >/dev/null 2>&1; then
  case "$input" in
    *'[unattended:'*) printf 'REFUSED — node is missing, so the unattended lock cannot hold this session. Install node.\n' >&2; exit 2 ;;
  esac
  exit 0
fi
printf '%s' "$input" | node "$here/lib/unattended.mjs" prompt
