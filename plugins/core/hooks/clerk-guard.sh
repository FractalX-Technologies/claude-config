#!/usr/bin/env bash
# PreToolUse (mcp__clerk__.*) — the Clerk MCP server reads freely, never reveals a secret key or makes a production
# instance, and asks before anything else.
#
# Its OAuth grant manages the chosen workspaces' applications, instances, users and domains. Reads are an allowlist,
# so a tool a new server version adds asks until someone decides it only reads.
set -uo pipefail
command -v jq >/dev/null 2>&1 || exit 0
here="$(cd "$(dirname "$0")" && pwd)"
. "$here/lib/decide.sh"

payload=$(cat)
tool=$(printf '%s' "$payload" | jq -r '.tool_name // ""')
mode=$(printf '%s' "$payload" | jq -r '.permission_mode // ""')
case "$tool" in
  mcp__clerk__*) name="${tool#mcp__clerk__}" ;;
  *) exit 0 ;;
esac

# The Platform API returns an instance's secret key on request: a secret in the transcript is a leaked secret.
[ "$(printf '%s' "$payload" | jq -r '.tool_input.include_secret_keys // false | tostring')" = true ] \
  && deny "$name with include_secret_keys returns secret keys. Call it without them; the secret key lives in Infisical, and the user says whether it is set, never its value."
# It can't be undone, and production's settings, domains and OAuth credentials are the owner's to set.
[ "$name" = create_production_instance ] \
  && deny "create_production_instance makes a production instance, which can't be undone. The user creates it in Clerk's dashboard."

case "$name" in
  list_*|get_*|check_*|whoami|clerk_sdk_snippet) ;;
  # Sign-in: the user approves it in the browser.
  authenticate|complete_authentication) ;;
  *) ask_or_deny "$mode" "$name changes the Clerk account (applications, instance settings, users, redirects, domains), opens a dashboard session or sends data out. It needs the user's OK for this one call." ;;
esac
exit 0
