#!/usr/bin/env bash
# Runs one stage of the factory in the checkout it is started from:
#   run.sh issue 12      an issue          → a draft pull request, or a comment that says what blocks
#   run.sh review 15     a pull request    → one review of type comment
#   run.sh respond 15    a reviewed pull request → the changes on its branch and one reply
#   run.sh qa 15         a pull request    → tested against its issue: ready for a person, or a review of what failed
# The caller provides `gh` and `claude` already signed in, and the config folder (install.sh --profile factory).
# What each stage may do and the defaults of every run are declared in factory.yml; FACTORY_MODEL, FACTORY_BUDGET_USD
# and the other FACTORY_* variables it names override them, and FACTORY_OUT (transcript and summary) is optional.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd -P)
usage() { echo "usage: run.sh issue|review|respond|update|qa <number> | run.sh comment <number> <comment id>" >&2; exit 64; }
[ $# -ge 2 ] || usage
stage=$1 number=$2
case "$stage" in
  issue | review | respond | update | qa) [ $# -eq 2 ] || usage ;;
  comment) [ $# -eq 3 ] && [[ "$3" =~ ^[1-9][0-9]*$ ]] || usage ;;
  *) usage ;;
esac
[[ "$number" =~ ^[1-9][0-9]*$ ]] || usage

# factory.yml is read through yq: a run without it would lose its tools, its limits, its gates and its review agents.
yq --version > /dev/null 2>&1 || { echo "run.sh needs yq to read the factory's settings: brew install yq (macOS); GitHub's hosted runners have it." >&2; exit 1; }
config="$here/factory.yml"
node "$here/lib/config.mjs" check || exit 1
# A value of factory.yml; a missing one stops the run. $stage is one of the names above, so it is safe in a yq
# expression.
declared() { local v; v=$(yq -r "$1" "$config") && [ -n "$v" ] && [ "$v" != null ] || { echo "run.sh: factory.yml has no $1." >&2; return 1; }; echo "$v"; }
# The defaults, each unless the run's environment gives it.
model=${FACTORY_MODEL:-$(declared .defaults.model)}
budget=${FACTORY_BUDGET_USD:-$(declared .defaults.budgetUsd)}
max_waiting=${FACTORY_MAX_WAITING:-$(declared .defaults.maxWaiting)}
qa_rounds=${FACTORY_QA_ROUNDS:-$(declared .defaults.qaRounds)}
refusal_repeats=${FACTORY_REFUSAL_REPEATS:-$(declared .defaults.refusalRepeats)}

out=${FACTORY_OUT:-${RUNNER_TEMP:-${TMPDIR:-/tmp}}/factory}
mkdir -p "$out"
transcript="$out/$stage-$number.jsonl"
summary="$out/$stage-$number.md"

# One comment on the issue follows its runs (progress.sh), in a workflow run only: it links to the run. Its failure
# never fails the run, and the trap keeps the run's own exit status.
progress() { if [ -n "${GITHUB_RUN_ID:-}" ]; then "$here/progress.sh" "$stage" "$number" "$1" || true; fi; }
progress start
trap 'code=$?; if [ "$code" -eq 0 ]; then progress success; else progress failure; fi' EXIT

# Back-pressure: a pull request QA passed is ready, not a draft, and waits for a person. Past FACTORY_MAX_WAITING
# of them a new one only adds to a pile nobody is reading, so an issue run starts nothing and says why. The stages
# that empty the pile (respond, qa, update) always run. Without FACTORY_APP_SLUG the app's pull requests can't be told.
if [ "$stage" = issue ] && [ -n "${FACTORY_APP_SLUG:-}" ]; then
  limit=$max_waiting
  ready=$(gh pr list --app "$FACTORY_APP_SLUG" --state open --limit 100 --json number,isDraft | jq '[.[] | select(.isDraft | not)] | length')
  if [ "$ready" -ge "$limit" ]; then
    printf '%s pull requests of this factory wait for a review (the limit is %s), so this issue was not started: review or close one of them, then label the issue again.\n' \
      "$ready" "$limit" > "$out/$stage-$number.waiting.md"
    gh issue comment "$number" --body-file "$out/$stage-$number.waiting.md" > /dev/null
    echo "$ready pull requests wait for a person (limit $limit): issue #$number not started."
    exit 0
  fi
fi

# A person's text goes in after the placeholders are filled, and only ever as data: jq builds the quote, so
# nothing in a title or a body is expanded by the shell or taken for a placeholder.
prompt_file=$(declared ".stages.$stage.prompt")
prompt=$(<"$here/$prompt_file")
prompt=${prompt//\{\{number\}\}/$number}
quoted='((.body // "") | gsub("\r"; "") | split("\n") | map(if . == "" then ">" else "> " + . end) | join("\n"))'
if [ "$stage" = issue ]; then
  # factory-bench hands the issue as a file: its runs see no GitHub.
  if [ -n "${FACTORY_ISSUE_FILE:-}" ]; then issue_json=$(cat "$FACTORY_ISSUE_FILE"); else issue_json=$(gh issue view "$number" --json number,title,body,author); fi
  quote=$(jq -r '
    "Issue #\(.number), opened by `\(.author.login)`:\n\n> **\(.title)**\n>\n" + '"$quoted" <<< "$issue_json")
  prompt="$prompt"$'\n\n'"$quote"
fi
if [ "$stage" = comment ]; then
  said=$(gh api "repos/{owner}/{repo}/issues/comments/$3")
  # The app's own replies are comments too, and so is a comment that only mentions the command: neither asks.
  if [ "$(jq -r '.user.type' <<< "$said")" = Bot ] || ! jq -e '(.body // "") | startswith("/factory")' <<< "$said" > /dev/null; then
    echo "Comment $3 is not a person's /factory comment: nothing to do."
    exit 0
  fi
  # Whoever wrote sees at once that the comment was picked up.
  gh api "repos/{owner}/{repo}/issues/comments/$3/reactions" -f content=eyes > /dev/null 2>&1 || true
  quote=$(jq -r '"Comment by `\(.user.login)`:\n\n" + '"$quoted" <<< "$said")
  prompt="$prompt"$'\n\n'"$quote"
fi

# Gates (factory.yml's `gates`): work on an issue that changes a migration or a public contract stops for a person's sign-off.
# gates.mjs reads the issue's comments; an issue whose plan waits for that answer starts no model, and comments that
# can't be read stop the run, since a gate that can't be read is no gate.
gated=false gate_state=none
if [ "$stage" = issue ] || { [ "$stage" = comment ] && ! gh pr view "$number" --json number > /dev/null 2>&1; }; then
  gated=true
  brief=$(node "$here/lib/gates.mjs" brief "$number" "${3:-}") || brief=""
  gate_state=$(sed -n '1s/^STATE: //p' <<< "$brief")
  case "$gate_state" in
    none | approved | revise) ;;
    waiting)
      if [ "$stage" = issue ]; then
        echo "Issue #$number: its plan waits for sign-off (/factory approve or /factory revise): no run started."
        exit 0
      fi ;;
    *)
      echo "run.sh: the gates of issue #$number could not be read, so nothing was started: $(sed -n 2p <<< "$brief")" >&2
      exit 1 ;;
  esac
  prompt="$prompt"$'\n\n'"$(sed 1d <<< "$brief")"
  if [ "$gate_state" = approved ]; then gh issue edit "$number" --remove-label factory:sign-off > /dev/null 2>&1 || true; fi
fi

# What reviewers said reaches a model that can push, so only people who may push here get to say it: run.sh fetches
# the reviews and the open comments on lines, keeps those people's (and the app's own QA review), and quotes them as
# data. The model is told how many were left out, never what they said, and may not fetch them itself.
if [ "$stage" = respond ]; then
  said=$(gh pr view "$number" --json reviews,comments 2> /dev/null) || said='{}'
  threads=$(gh api graphql -F owner='{owner}' -F name='{repo}' -F number="$number" -f query='
    query($owner: String!, $name: String!, $number: Int!) {
      repository(owner: $owner, name: $name) { pullRequest(number: $number) {
        reviewThreads(first: 100) { nodes { isResolved comments(first: 100) { nodes { databaseId author { login } path line body } } } } } } }' 2> /dev/null) || threads='{}'
  all=$(jq -n --argjson pr "${said:-"{}"}" --argjson t "${threads:-"{}"}" '
    [($pr.reviews // [])[] | select((.body // "") != "") | {who: .author.login, head: "Review by `\(.author.login)` (\(.state | ascii_downcase)):", body}]
    + [($pr.comments // [])[] | {who: .author.login, head: "Comment by `\(.author.login)`:", body}]
    + [($t.data.repository.pullRequest.reviewThreads.nodes // [])[] | select(.isResolved | not) | .comments.nodes[]
       | {who: .author.login, head: "Comment \(.databaseId) on \(.path) line \(.line // "?") by `\(.author.login)`:", body}]')
  allowed='[]'
  for who in $(jq -r '[.[].who] | unique | .[]' <<< "$all"); do
    if [ "$who" = "${FACTORY_APP_SLUG:-}" ] || [ "$(GH_REPO="${GH_REPO:-}" "$here/may-start.sh" "$who" "${FACTORY_APP_SLUG:-}" 2> /dev/null)" = true ]; then
      allowed=$(jq -c --arg w "$who" '. + [$w]' <<< "$allowed")
    fi
  done
  quote=$(jq -r --argjson ok "$allowed" '
    ([.[] | select(.who as $w | $ok | index($w))] | map(.head + "\n\n" + '"$quoted"') | join("\n\n"))
    + ([.[] | select(.who as $w | $ok | index($w) | not)] | length | if . > 0 then "\n\n(\(.) left out: written by people who cannot push to this repository.)" else "" end)' <<< "$all")
  prompt="$prompt"$'\n\n'"$quote"
fi

# What the stage may use, its permission mode and what it is refused: factory.yml's `stages`. The token is the real
# lock; these are the second. A stage with no tools or no mode there does not start.
tools=() never=()
while IFS= read -r t; do tools+=("$t"); done < <(yq -r ".stages.$stage.tools[]" "$config")
while IFS= read -r t; do never+=("$t"); done < <(yq -r ".stages.$stage.never[]" "$config")
mode=$(declared ".stages.$stage.mode")
[ "${#tools[@]}" -gt 0 ] && [ "${#never[@]}" -gt 0 ] || { echo "run.sh: factory.yml gives the $stage stage no tools or no deny rules." >&2; exit 1; }
# A benchmark's run (FACTORY_ISSUE_FILE) works in a scratch checkout of the repository: nothing it does may leave it.
if [ -n "${FACTORY_ISSUE_FILE:-}" ]; then
  never+=('Bash(git push*)')
  prompt="$prompt"$'\n\n'"This run is a benchmark: there is no GitHub. Make the change and its test in this checkout, run the tests, and stop: no pull request, no comment, no push."
fi

# The merge of the base is started here, not by the model: its commands run in a sandbox that may not write some
# files a merge touches (a workflow file the base changed, for one), and git stops at the first of them.
if [ "$stage" = update ]; then
  pr=$(gh pr view "$number" --json baseRefName,headRefOid)
  base=$(jq -r '.baseRefName' <<< "$pr") head=$(jq -r '.headRefOid' <<< "$pr")
  # A merge that stops at its conflicts is the task; one that did not start at all is said, with git's reason.
  if ! said=$(git fetch -q origin "$base" 2>&1 && git merge --no-commit --no-ff "origin/$base" 2>&1) \
    && ! git rev-parse -q --verify MERGE_HEAD > /dev/null 2>&1; then
    echo "run.sh: the merge of $base did not start: $said" >&2
  fi
fi

# A failed QA is a review, which starts the respond stage, whose end starts QA again: after FACTORY_QA_ROUNDS
# failures since the last pass the fixes are not converging, and a person has to look: once one who may start a run has
# reviewed the pull request after that stop, the count starts again.
if [ "$stage" = qa ]; then
  pr=$(gh pr view "$number" --json headRefOid,reviews,comments)
  head=$(jq -r '.headRefOid' <<< "$pr")
  people='[]'
  while IFS= read -r who; do
    [ -n "$who" ] || continue
    if [ "$(GH_REPO="${GH_REPO:-}" "$here/may-start.sh" "$who" "${FACTORY_APP_SLUG:-}" 2> /dev/null)" = true ]; then
      people=$(jq -c --arg who "$who" '. + [$who]' <<< "$people")
    fi
  done <<< "$(jq -r '([.comments[] | select(.body | contains("<!-- factory:qa stopped")) | .createdAt] | min) as $stop
    | [.reviews[] | select($stop != null and .submittedAt > $stop) | .author.login // empty] | unique[]' <<< "$pr")"
  failed=$(jq --argjson people "$people" '[(.reviews[] | (.author.login // "") as $who
        | if (.body | contains("<!-- factory:qa fail")) then {at: .submittedAt, qa: "fail"}
          elif ($people | index($who)) then {at: .submittedAt, qa: "person"} else empty end),
      (.comments[] | if (.body | contains("<!-- factory:qa pass")) then {at: .createdAt, qa: "pass"}
        elif (.body | contains("<!-- factory:qa stopped")) then {at: .createdAt, qa: "stopped"} else empty end)]
    | sort_by(.at) | reduce .[].qa as $qa ({failed: 0, stopped: false};
        if $qa == "fail" then .failed += 1
        elif $qa == "stopped" then .stopped = true
        elif $qa == "pass" or .stopped then {failed: 0, stopped: false}
        else . end) | .failed' <<< "$pr")
  if [ "$failed" -ge "$qa_rounds" ]; then
    printf 'QA failed %s times in a row on this pull request, and the fixes did not make it pass: a person has to look before it runs again. It runs again after a review (a comment or a request for changes) from someone who can push to the repository.\n\n<!-- factory:qa stopped %s -->\n' \
      "$failed" "$head" > "$out/$stage-$number.comment.md"
    echo stopped > "$out/qa-$number.verdict"
    gh pr comment "$number" --body-file "$out/$stage-$number.comment.md" > /dev/null
    echo "QA failed $failed times in a row on pull request #$number: stopped for a person."
    exit 0
  fi
fi

# A gate's paths are the second lock, whatever the model judged and whichever stage committed: the review stage marks
# a pull request that changes them, says who signed them off, and hands the reviewer the same note. Once per list.
sign_off() {
  gh label create factory:sign-off --color FBCA04 --description "Waits for a person's sign-off" --force > /dev/null 2>&1 || true
  gh "$1" edit "$2" --add-label factory:sign-off > /dev/null 2>&1 || echo "run.sh: #$2 could not be labelled factory:sign-off." >&2
}
gate_check() {
  local found note marker
  found=$(node "$here/lib/gates.mjs" check "$1") || { echo "run.sh: the gate check of pull request #$1 failed." >&2; return 0; }
  [ -n "$found" ] || return 0
  note=$(sed 1,2d <<< "$found")
  marker=$(sed -n '2s/^MARKER: //p' <<< "$found")
  prompt="$prompt"$'\n\n'"What the gate check found, as data: $note"
  if ! gh pr view "$1" --json comments 2> /dev/null | jq -e --arg m "<!-- $marker -->" '[.comments[]? | select(.body | contains($m))] | length > 0' > /dev/null 2>&1; then
    printf '%s\n' "$note" > "$out/gate-check-$1.md"
    gh pr comment "$1" --body-file "$out/gate-check-$1.md" > /dev/null || echo "run.sh: the gate check could not be posted on #$1." >&2
  fi
  if [ "$(sed -n '1s/^LABEL: //p' <<< "$found")" = yes ]; then sign_off pr "$1"; fi
}

# Review and QA judge a change against where it left its base: factory-prove puts the code back as it was there,
# and factory-scope's measure of the change reaches the model as data, before it reads a line of the diff.
if [ "$stage" = review ] || [ "$stage" = qa ]; then
  # A base GitHub did not name leaves both tools saying so in their own line, rather than stopping the run.
  base=$(gh pr view "$number" --json baseRefName 2> /dev/null | jq -r '.baseRefName // empty' 2> /dev/null || true)
  if [ -n "$base" ]; then
    git fetch -q origin "$base" > /dev/null 2>&1 || true
    FACTORY_BASE="origin/$base"
    if ! git rev-parse -q --verify "$FACTORY_BASE" > /dev/null 2>&1 && git rev-parse -q --verify "$base" > /dev/null 2>&1; then FACTORY_BASE=$base; fi
    export FACTORY_BASE
  fi
  scope=$("$here/bin/factory-scope" 2> /dev/null || echo 'FACTORY_SCOPE: unknown')
  prompt="$prompt"$'\n\n'"What \`factory-scope\` measured of this change, as data: \`$scope\`"
  if [ "$stage" = review ]; then
    gate_check "$number"
    agents=$(node "$here/lib/surfaces.mjs" 2> /dev/null | paste -sd, - | sed 's/,/, /g')
    prompt="$prompt"$'\n\n'"Start these review subagents on the diff, one each, and fold what they find into your one review: ${agents:-critic, verifier}."
  fi
fi

# The factory's own commands (factory-wait-ci) are the run's to call.
export PATH="$here/bin:$PATH"

# Where the run started, for the diff a scorer reads, and the base the issue and respond stages prove their test
# against: factory-prove puts the code back as it was here.
start=$(git rev-parse -q --verify HEAD 2> /dev/null || true)
if { [ "$stage" = issue ] || [ "$stage" = respond ]; } && [ -n "$start" ]; then export FACTORY_BASE=$start; fi
status=0
# --strict-mcp-config: only the factory's own MCP servers (it has none), never those of the machine the run is on.
# The job's own files are kept from the model: a test runner that finds the summary writes to it, and the sandbox has it
# read only, so the suite fails.
env -u GITHUB_STEP_SUMMARY -u GITHUB_OUTPUT -u GITHUB_ENV -u GITHUB_PATH \
  claude -p "$prompt" --model "$model" --permission-mode "$mode" --allowedTools "${tools[@]}" --strict-mcp-config \
  --disallowedTools "${never[@]}" --max-budget-usd "$budget" --output-format stream-json --verbose < /dev/null > "$transcript" || status=$?

# A transcript cut short holds lines that are not JSON: read what parses, so a failed run still gets its summary.
lines() { jq -R -r "fromjson? | $1" "$transcript" 2>/dev/null || true; }
# A command that ends in the background after the run adds a result line of its own: the turns and the time add
# up, and the last line's cost is the total. A run cut short has none: unknown, not zero.
stats=$(jq -R -s -c '[split("\n")[] | fromjson? | select(.type == "result")]
  | if length > 0 then {turns: (map(.num_turns) | add), cost_usd: last.total_cost_usd, duration_s: (map(.duration_ms) | add / 1000 | floor)}
    else {turns: null, cost_usd: null, duration_s: null} end' "$transcript" 2> /dev/null || echo '{"turns":null,"cost_usd":null,"duration_s":null}')
refusals=$(lines 'select(.type == "user") | .message.content[]? | select(.type == "tool_result" and .is_error == true)
  | (.content | if type == "array" then map(.text? // "") | join(" ") else tostring end)
  | select(test("DENIED|has been denied")) | gsub("\n"; " ") | .[0:240]')
# The same refusal again and again is a run spending its budget on one wall; it is counted by its first words, the
# rule's reason, so the command that met it may differ each time.
loops=$(printf '%s\n' "$refusals" | sed '/^$/d' | cut -c1-120 | sort | uniq -c | sort -rn \
  | awk -v n="$refusal_repeats" '$1 >= n { c = $1; sub(/^ *[0-9]+ /, ""); printf "- %d× %s\n", c, $0 }')
{
  echo "## Factory: $stage #$number"
  echo
  lines 'select(.type == "result") | .result // .subtype'
  echo
  echo "### Commands"
  lines 'select(.type == "assistant") | .message.content[]? | select(.type == "tool_use")
    | "- \(.name): \((.input.command // .input.file_path // .input.pattern // "") | tostring | gsub("\n"; " ⏎ ") | .[0:240])"'
  echo
  echo "### Refusals"
  [ -z "$refusals" ] || sed 's/^/- /' <<< "$refusals"
  echo
  if [ -n "$loops" ]; then
    echo "### Loops"
    echo "$loops"
    echo
  fi
  echo "### Run"
  jq -r 'select(.turns != null) | "turns=\(.turns) cost=$\(if .cost_usd == null then "?" else (.cost_usd * 10000 | round / 10000) end) duration=\(.duration_s)s"' <<< "$stats"
} > "$summary"
# factory-prove's last line, read from what the tool returned to the model, never from the model's own text. It counts
# where a command starts, past a timeout or a change to its environment, not where it is only mentioned.
proof_of_run() {
  jq -R -s -r '[split("\n")[] | fromjson?] as $all
    | [$all[] | select(.type == "assistant") | .message.content[]? | select(.type == "tool_use" and .name == "Bash")
       | select((.input.command // "") | test("(^|[;&|(\n])\\s*(timeout\\s+\\S+\\s+)?(env\\s+)?((-u\\s+\\w+|\\w+=\\S*)\\s+)*factory-prove\\b")) | .id] as $ids
    | [$all[] | select(.type == "user") | .message.content[]? | select(.type == "tool_result")
       | select(.tool_use_id as $id | $ids | index($id))
       | (.content | if type == "array" then map(.text? // "") | join("\n") else tostring end)
       | [splits("\n")] | map(select(startswith("FACTORY_PROOF: "))) | last // empty] | last // empty' "$transcript" 2> /dev/null || true
}

# The issue and respond stages prove their own test: the summary says what factory-prove showed, or that it did not run.
if [ "$stage" = issue ] || [ "$stage" = respond ]; then
  proof=$(proof_of_run)
  { echo; echo "### Proof"; if [ -n "$proof" ]; then echo "\`$proof\`"; else echo "Not proven: \`factory-prove\` was not run."; fi; } >> "$summary"
fi

# factory.yml's scorers grade the run (score.sh) in a workflow, or with FACTORY_SCORE=1: each judge is a paid call.
scores='[]'
if [ "${FACTORY_SCORE:-${GITHUB_RUN_ID:+1}}" = 1 ]; then
  if [ -n "$start" ]; then git diff "$start" HEAD > "$out/$stage-$number.diff" 2> /dev/null || true; else : > "$out/$stage-$number.diff"; fi
  scores=$("$here/score.sh" "$stage" "$summary" "$out/$stage-$number.diff") || scores='[]'
  if [ "$scores" != '[]' ]; then
    { echo; echo "### Score"; jq -r '.[] | "- \(.scorer): \(.label // "no label") (\(.score // "-")) · \(if .passed == true then "passed" elif .passed == false then "below passing" else "unknown" end)" + (if .why then "\n" + (.why | split("\n") | map("  " + .) | join("\n")) else "" end)' <<< "$scores"; } >> "$summary"
  fi
fi
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then cat "$summary" >> "$GITHUB_STEP_SUMMARY"; fi
cat "$summary"

# An issue run that met one wall again and again says so where the person who filed it reads: the guard's reason
# is what they have to act on (a file only they may change, a permission the run lacks).
if [ "$stage" = issue ] && [ -n "$loops" ]; then
  printf 'This run was refused %s times by the same rule, so it may have stopped short of the task:\n\n%s\n\nWhat the rule protects needs a person: change it yourself, or say in the issue how the run should go around it.\n' \
    "$(head -1 <<< "$loops" | sed -E 's/^- ([0-9]+)× .*/\1/')" "$loops" > "$out/$stage-$number.loops.md"
  gh issue comment "$number" --body-file "$out/$stage-$number.loops.md" > /dev/null || echo "run.sh: the comment on issue #$number could not be posted." >&2
fi

# The update and qa stages' last message goes on the pull request for them, marked with the commit it was about.
comment="$out/$stage-$number.comment.md"
answer=$(jq -R -s -r '[split("\n")[] | fromjson? | select(.type == "result") | .result // empty] | last // empty' "$transcript" 2> /dev/null || true)
finished=$(lines 'select(.type == "result") | .is_error' | tail -1)

# A run's answer that opens a gate is posted on the issue for a person; one that names a gate the factory lacks is
# said there too, since that run built nothing.
if [ "$gated" = true ]; then
  printf '%s\n' "$answer" > "$out/$stage-$number.answer.md"
  asked=0
  node "$here/lib/gates.mjs" post "$out/$stage-$number.answer.md" > "$out/gate-$number.md" 2> /dev/null || asked=$?
  if [ "$asked" -ne 1 ]; then
    gh issue comment "$number" --body-file "$out/gate-$number.md" > /dev/null || echo "run.sh: the gate comment on issue #$number could not be posted." >&2
    if [ "$asked" -eq 0 ]; then sign_off issue "$number"; fi
  fi
fi

# A pull request still in conflict at the marked commit is not tried again (conflicting.sh).
if [ "$stage" = update ]; then
  printf '%s\n\n<!-- factory:update %s -->\n' \
    "${answer:-The run that was bringing this branch up to date ended without a result: the workflow run has what happened.}" "$head" > "$comment"
  gh pr comment "$number" --body-file "$comment" > /dev/null || echo "run.sh: the comment on pull request #$number could not be posted." >&2
fi

# The verdict is the last line of a run that finished; move-cards.sh moves the cards by it.
if [ "$stage" = qa ]; then
  verdict=none
  if [ "$status" -eq 0 ] && [ "$finished" = false ]; then
    case "$(sed '/^[[:space:]]*$/d' <<< "$answer" | tail -1)" in 'QA: pass') verdict=pass ;; 'QA: fail') verdict=fail ;; esac
  fi
  # A pass needs factory-prove's own answer, read from what the tool returned: the model's text is not a proof.
  proof=$(proof_of_run)
  if [ "$verdict" = pass ] && ! [[ "$proof" =~ ^FACTORY_PROOF:\ status=(PROVEN|NOTHING_TO_PROVE|WAIVED)( |$) ]]; then
    verdict=fail
    answer="$answer"$'\n\n'"QA cannot pass without a proof: \`factory-prove\` did not show the change's tests failing without it (${proof:-it was not run}). The tests must fail inside the test without the code change, or the pull request names a waiver in \`tasks/waivers.md\`."
  fi
  [ -z "$proof" ] || answer="$answer"$'\n\n'"Proof: \`$proof\`"
  if [ "$verdict" = none ]; then
    answer="${answer:+$answer$'\n\n'}The QA run ended without a verdict (a last line \`QA: pass\` or \`QA: fail\`): the workflow run has what happened."
  fi
  printf '%s\n\n<!-- factory:qa %s %s -->\n' "$answer" "$verdict" "$head" > "$comment"
  echo "$verdict" > "$out/qa-$number.verdict"
  if [ "$verdict" = fail ]; then
    gh pr review "$number" --comment --body-file "$comment" > /dev/null || echo "run.sh: the review of pull request #$number could not be posted." >&2
  else
    gh pr comment "$number" --body-file "$comment" > /dev/null || echo "run.sh: the comment on pull request #$number could not be posted." >&2
  fi
fi

# The run's record, beside its summary: what measuring the factory over many runs reads.
jq -n --arg stage "$stage" --argjson number "$number" --argjson status "$status" --argjson stats "$stats" \
  --arg model "$model" --arg kit "$(git -C "$here" rev-parse HEAD 2> /dev/null)" \
  --arg verdict "${verdict:-}" --arg proof "${proof:-}" --arg scope "${scope:-}" --arg refusals "$refusals" --argjson scores "$scores" \
  '{stage: $stage, number: $number, status: $status, model: $model, kit_ref: (if $kit == "" then null else $kit end)}
   + $stats
   + {verdict: (if $verdict == "" then null else $verdict end), proof: (if $proof == "" then null else $proof end),
      scope: (if $scope == "" then null else $scope end), scores: $scores,
      refusals: ($refusals | split("\n") | map(select(. != "")) | group_by(.) | map({n: length, text: .[0]}) | sort_by(-.n))}' \
  > "$out/$stage-$number.json" || echo "run.sh: the run's record could not be written." >&2

[ "$status" -eq 0 ] || exit "$status"
[ "$finished" = false ]
