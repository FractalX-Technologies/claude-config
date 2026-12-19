#!/usr/bin/env bash
# Keeps one comment of the factory on the issue a run works on, edited when each stage starts and ends:
#   progress.sh <stage> <number> start|success|failure|cancelled|skipped
# A pull request stage writes on the issues the pull request closes, or on the pull request when it closes none.
# Only the app's own comment is read and edited: anyone can paste the marker into a comment of theirs. Best effort:
# run.sh ignores its failures, since a run must not fail over a progress line.
set -uo pipefail

usage() { echo "usage: progress.sh <stage> <number> start|success|failure|cancelled|skipped" >&2; exit 64; }
[ $# -eq 3 ] || usage
stage=$1 number=$2 moment=$3
case "$stage" in issue | review | respond | update | comment | qa) ;; *) usage ;; esac
case "$moment" in start | success | failure | cancelled | skipped) ;; *) usage ;; esac
[[ "$number" =~ ^[1-9][0-9]*$ ]] || usage
# Without the app's name its own comment can't be told from a forged one.
[ -n "${FACTORY_APP_SLUG:-}" ] || exit 0
out=${FACTORY_OUT:-${RUNNER_TEMP:-${TMPDIR:-/tmp}}/factory}
mkdir -p "$out"

state=$moment
case "$moment" in
  start) state=running ;;
  success) state=done ;;
  failure) state=failed ;;
esac
if [ "$stage" = qa ] && [ "$moment" = success ]; then
  case "$(cat "$out/qa-$number.verdict" 2> /dev/null || true)" in
    pass) state=passed ;;
    fail) state=changes ;;
    *) state=stopped ;;
  esac
fi
run_url=""
if [ -n "${GITHUB_RUN_ID:-}" ]; then run_url="${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-}/actions/runs/$GITHUB_RUN_ID"; fi

# Where the comment goes: the issue itself, or what the pull request closes.
pr=""
targets=$number
if [ "$stage" != issue ]; then
  if closing=$(gh pr view "$number" --json closingIssuesReferences 2> /dev/null); then
    pr=$number
    targets=$(jq -r '.closingIssuesReferences[].number' <<< "$closing")
    [ -n "$targets" ] || targets=$number
  fi
fi

at=$(date -u +%H:%M)
for target in $targets; do
  comments=$(gh api "repos/{owner}/{repo}/issues/$target/comments" --paginate 2> /dev/null | jq -s 'add // []' 2> /dev/null) || comments='[]'
  mine=$(jq -c --arg me "$FACTORY_APP_SLUG[bot]" \
    '[.[] | select(.user.login == $me and ((.body // "") | test("<!-- factory-progress:[A-Za-z0-9+/=]+ -->")))][0] // empty' <<< "$comments")
  id="" saved='{}'
  if [ -n "$mine" ]; then
    id=$(jq -r '.id' <<< "$mine")
    saved=$(jq -r '.body | capture("<!-- factory-progress:(?<s>[A-Za-z0-9+/=]+) -->").s | @base64d' <<< "$mine" 2> /dev/null) || saved='{}'
    jq -e 'type == "object"' <<< "$saved" > /dev/null 2>&1 || saved='{}'
  fi
  body=$(jq -r --arg stage "$stage" --arg state "$state" --arg at "$at" --arg run "$run_url" --arg pr "$pr" '
    .[$stage] = {state: $state, at: $at, run: $run}
    | if $pr != "" then .pr = $pr else . end
    | . as $s
    | def said: if . == null then "—"
        else ({running: "running since", done: "done at", failed: "failed at", cancelled: "cancelled at",
               skipped: "skipped at", passed: "passed at", changes: "changes needed at", stopped: "stopped at"}[.state]
              // .state) + " \(.at) UTC" end;
      def link: if (. // {}).run // "" | length > 0 then "[run](\(.run))" else "" end;
      [["issue", "Issue → pull request"], ["review", "Review"], ["respond", "Respond"], ["qa", "QA"],
       ["update", "Update (conflicts)"], ["comment", "/factory comment"]]
      | map(select(.[0] as $k | ($k | IN("issue", "review", "respond", "qa")) or $s[$k] != null))
      | map("| \(.[1]) | \($s[.[0]] | said) | \($s[.[0]] | link) |")
      | ["**Factory progress**" + (if $s.pr then " · pull request #\($s.pr)" else "" end), "",
         "| Stage | State | Last run |", "|---|---|---|"] + .
        + (if ($s.qa.state // "") == "passed" and $s.pr then ["", "Ready for a person: review and merge #\($s.pr)."] else [] end)
        + ["", "<!-- factory-progress:\($s | tojson | @base64) -->"]
      | join("\n")' <<< "$saved")
  file="$out/progress-$target.md"
  printf '%s\n' "$body" > "$file"
  if [ -n "$id" ]; then
    gh api -X PATCH "repos/{owner}/{repo}/issues/comments/$id" -F "body=@$file" > /dev/null
  else
    gh issue comment "$target" --body-file "$file" > /dev/null
  fi
done
exit 0
