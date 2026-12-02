#!/usr/bin/env bash
# PreToolUse (mcp__cloudflare__.*) — the Cloudflare API MCP server reads freely, never reveals a secret, and asks
# before anything else.
#
# One tool, execute, runs code that may call any of the API's endpoints with the user's grant (DNS, Workers, R2,
# tokens). It passes only when every request in the code is a literal GET or HEAD. This reads what Claude wrote; it
# is no sandbox. The permissions picked at Cloudflare's sign-in are the lock that holds against anything else.
set -uo pipefail
command -v jq >/dev/null 2>&1 || exit 0
here="$(cd "$(dirname "$0")" && pwd)"
. "$here/lib/decide.sh"

payload=$(cat)
tool=$(printf '%s' "$payload" | jq -r '.tool_name // ""')
mode=$(printf '%s' "$payload" | jq -r '.permission_mode // ""')
case "$tool" in
  mcp__cloudflare__*) name="${tool#mcp__cloudflare__}" ;;
  *) exit 0 ;;
esac

case "$name" in
  # search runs over the API spec and docs over the documentation, neither with the account; whoami names it.
  # authenticate and complete_authentication are Claude Code's sign-in: the user approves it in the browser.
  search|docs|whoami|authenticate|complete_authentication) exit 0 ;;
  execute) ;;
  # An allowlist, so a tool a new server version adds asks until someone decides it only reads.
  *) ask_or_deny "$mode" "$name sends data to Cloudflare (feedback) or is new to this guard. It needs the user's OK for this one call." ;;
esac

code=$(printf '%s' "$payload" | jq -r '.tool_input.code // ""')
w='[^A-Za-z0-9_$]'                     # a character that can't continue a JavaScript identifier
q="[\"'\`]"                            # a JavaScript string quote
count() { printf '%s\n' "$code" | grep -Eo "$1" | wc -l | tr -d ' '; }

# A tunnel's or WARP connector's token, and a Turnstile widget's secret (its details and rotate_secret).
if printf '%s\n' "$code" | grep -Eq "/token($q|[?]|\$)|challenges/widgets/"; then
  deny "execute's code reads a secret value (a tunnel or connector token, or a Turnstile widget's secret): a secret in the transcript is a leaked secret. Ask the user whether it is set, never for the value."
fi

# Every word "method" has to be a request option set to a literal GET or HEAD: a variable, an assignment or a
# computed key may be a write. A raw fetch goes out through the same outbound, with the user's token.
all=$(count "(^|$w)method($w|\$)")
reads=$(count "(^|$w)$q?method$q?[[:space:]]*:[[:space:]]*$q([Gg][Ee][Tt]|[Hh][Ee][Aa][Dd])$q")
if [ "$all" != "$reads" ] || printf '%s\n' "$code" | grep -Eq "(^|$w)fetch[[:space:]]*[(]"; then
  ask_or_deny "$mode" "execute's code makes a request that isn't a literal GET or HEAD (a write, a POST to GraphQL, a method the code computes, or a raw fetch). It needs the user's OK for this one call."
fi
exit 0
