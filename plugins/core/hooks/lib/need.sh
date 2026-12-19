# Shared by the hooks. Source it first; don't run it.

# A session started from an app (Orca, the desktop app) may carry a PATH without Homebrew's folders, where jq and
# node live. CLAUDE_HOOKS_EXTRA_PATH replaces them (the tests point it elsewhere).
PATH="$PATH:${CLAUDE_HOOKS_EXTRA_PATH-/opt/homebrew/bin:/usr/local/bin}"

# A guard that can't read its input refuses: Claude Code lets a call through when a hook fails any other way, so
# exiting 0 would switch the guard off without a word.
require_jq() {                         # $1 = the hook's name
  command -v jq >/dev/null 2>&1 && return 0
  printf 'DENIED — jq is missing, so the safety hook %s cannot read this call. Install jq (macOS: brew install jq; Linux: apt install jq) and restart the session.\n' "$1" >&2
  exit 2
}
