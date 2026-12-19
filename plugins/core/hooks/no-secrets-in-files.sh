#!/usr/bin/env bash
# PreToolUse (Edit|MultiEdit|Write) — refuse writing a live-looking credential into a file.
#
# Rule: shared security § Secrets. protect-secrets keeps the agent from reading a key; this keeps it from
# writing one where the next commit takes it off the machine. Test files, fixtures and *.example are skipped.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
. "$here/lib/need.sh"
command -v node >/dev/null 2>&1 || exit 0
exec node "$here/lib/secrets-in-files.mjs"
