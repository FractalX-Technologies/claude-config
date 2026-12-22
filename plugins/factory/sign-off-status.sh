#!/usr/bin/env bash
# Sets the commit status factory/sign-off on a pull request's head: failure while it carries the label
# factory:sign-off (a gate's files changed and nobody signed off the plan), success otherwise. A ruleset can't read a
# label but can require a status, so this is what keeps such a pull request from being merged until a person who
# approved the gated changes takes the label off. .github/workflows/factory-sign-off.yml runs it on each push and
# label change of a pull request.
#   sign-off-status.sh <pull request>
# With FACTORY_APP_SLUG set, the app's own pull requests fail too until a person who can push approves their last
# commit. A ruleset asks every pull request for an approval or none; this asks the factory's alone.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd -P)
slug=${FACTORY_APP_SLUG:-}

[[ "${1:-}" =~ ^[0-9]+$ ]] || { echo "usage: sign-off-status.sh <pull request>" >&2; exit 64; }
pr=$1
view=$(gh pr view "$pr" --json headRefOid,labels,author) || { echo "sign-off-status: pull request #$pr could not be read." >&2; exit 1; }
head=$(jq -r '.headRefOid // empty' <<< "$view")
[[ "$head" =~ ^[0-9a-f]+$ ]] || { echo "sign-off-status: pull request #$pr has no head commit." >&2; exit 1; }

# Each reviewer's last word counts, and only on the commit that would be merged: a comment is not a word. Read over REST:
# GraphQL (`gh pr view --json reviews`) wants a right over the code for a review's commit, and this token has none.
approved() {
  local login reviews
  reviews=$(gh api "repos/{owner}/{repo}/pulls/$pr/reviews" --paginate) || { echo "sign-off-status: the reviews of #$pr could not be read." >&2; exit 1; }
  while IFS= read -r login; do
    [ -n "$login" ] || continue
    if [ "$("$here/may-start.sh" "$login" "$slug")" = true ]; then return 0; fi
  done <<< "$(jq -rs --arg head "$head" '[add // [] | .[] | select(.user.type == "User" and .state != "COMMENTED" and .state != "PENDING")]
    | group_by(.user.login) | map(last) | .[] | select(.state == "APPROVED" and .commit_id == $head) | .user.login' <<< "$reviews")"
  return 1
}

if jq -e '[.labels[]?.name] | index("factory:sign-off")' <<< "$view" > /dev/null; then
  state=failure
  # GitHub keeps 140 characters of a description.
  description="Waits for a sign-off: approve the gated changes, then remove the label factory:sign-off."
elif [ -n "$slug" ] && [ "$(jq -r '.author.login // empty' <<< "$view")" = "app/$slug" ] && ! approved; then
  state=failure
  description="Waits for a person's approval of the factory's last commit."
else
  state=success
  description="No gate waits for a sign-off."
fi
gh api "repos/{owner}/{repo}/statuses/$head" -f state="$state" -f context=factory/sign-off -f description="$description" > /dev/null
echo "sign-off-status: #$pr $state"
