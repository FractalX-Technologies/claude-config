#!/usr/bin/env bash
# Sets the commit status factory/sign-off on a pull request's head: failure while it carries the label
# factory:sign-off (a gate's files changed and nobody signed off the plan), success otherwise. A ruleset can't read a
# label but can require a status, so this is what keeps such a pull request from being merged until a person who
# approved the gated changes takes the label off. .github/workflows/factory-sign-off.yml runs it on each push and
# label change of a pull request.
#   sign-off-status.sh <pull request>
set -euo pipefail

[[ "${1:-}" =~ ^[0-9]+$ ]] || { echo "usage: sign-off-status.sh <pull request>" >&2; exit 64; }
pr=$1
view=$(gh pr view "$pr" --json headRefOid,labels) || { echo "sign-off-status: pull request #$pr could not be read." >&2; exit 1; }
head=$(jq -r '.headRefOid // empty' <<< "$view")
[[ "$head" =~ ^[0-9a-f]+$ ]] || { echo "sign-off-status: pull request #$pr has no head commit." >&2; exit 1; }

if jq -e '[.labels[]?.name] | index("factory:sign-off")' <<< "$view" > /dev/null; then
  state=failure
  # GitHub keeps 140 characters of a description.
  description="Waits for a sign-off: approve the gated changes, then remove the label factory:sign-off."
else
  state=success
  description="No gate waits for a sign-off."
fi
gh api "repos/{owner}/{repo}/statuses/$head" -f state="$state" -f context=factory/sign-off -f description="$description" > /dev/null
echo "sign-off-status: #$pr $state"
