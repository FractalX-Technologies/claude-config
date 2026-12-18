#!/usr/bin/env bash
# SessionStart hook (registered by install.sh): keeps this clone current for everyone who installed it.
# Looks for a new commit at every session start (CLAUDE_CONFIG_UPDATE_HOURS=<n> to wait n hours between pulls), in
# the background so a session never waits on the network, then re-runs install.sh so new skills get linked. A clone with local edits or off `main` is left
# alone: that is the maintainer working, and a pull there would fight them.
# Links that dangle (a pull by hand, an install that failed) mean no rules and no guards: those are relinked at
# once, whatever the interval.
# Each session start lists, once, the commits since the last one: pulled, or made in this clone by another session.
set -uo pipefail
cat >/dev/null                         # the hook payload; unused

kit="$(cd "$(dirname "$0")/.." && pwd -P)"
[ -d "$kit/.git" ] || exit 0
stamp="$kit/.git/claude-config-last-update"
seen="$kit/.git/claude-config-seen"

# The commit the last session start saw. None yet: start from here rather than announce the whole history.
# mv before reading: of two sessions starting together, only one shows the news.
taken="$seen.$$"
if command -v jq >/dev/null 2>&1 && head=$(git -C "$kit" rev-parse -q --verify HEAD); then
  if mv "$seen" "$taken" 2>/dev/null; then
    # An unknown commit (history rewritten, then pruned) lists nothing: the marker just moves on.
    log=$(git -C "$kit" log --no-merges --format='- %s' "$(cat "$taken")..$head" 2>/dev/null)
    rm -f "$taken"
    if [ -n "$log" ]; then
      count=$(printf '%s\n' "$log" | wc -l | tr -d ' ')
      list=$(printf '%s\n' "$log" | head -n 10)
      [ "$count" -le 10 ] || list="$list
- and $((count - 10)) more: git -C $kit log"
      plural=s; [ "$count" = 1 ] && plural=
      jq -n --arg m "claude-config has $count new commit$plural since the last session:
$list" '{systemMessage: $m}'
    fi
  fi
  printf '%s\n' "$head" > "$taken" && mv "$taken" "$seen"
fi

minutes=$(( ${CLAUDE_CONFIG_UPDATE_HOURS:-0} * 60 ))
due=1
# find rounds ages to whole minutes, so 0 is decided here: every session start is due.
if [ "$minutes" -gt 0 ] && [ -f "$stamp" ] && [ -z "$(find "$stamp" -mmin "+$minutes" 2>/dev/null)" ]; then due=0; fi
claude="${CLAUDE_HOME:-$HOME/.claude}"
linked=1
if [ ! -e "$claude/hooks/hooks.json" ] || [ ! -e "$claude/CLAUDE.md" ]; then linked=0; fi
[ "$due" = 1 ] || [ "$linked" = 0 ] || exit 0
[ "$due" = 0 ] || touch "$stamp"

# Sessions that start together each try: git lets one pull, and only a pull that moved HEAD re-runs install.sh.
(
  cd "$kit" || exit 0
  [ "$linked" = 1 ] || "$kit/install.sh" --quiet
  [ "$due" = 1 ] || exit 0
  [ "$(git symbolic-ref --short -q HEAD)" = main ] || exit 0
  [ -z "$(git status --porcelain)" ] || exit 0
  before=$(git rev-parse HEAD)
  GIT_TERMINAL_PROMPT=0 git pull --ff-only --quiet || exit 0
  [ "$(git rev-parse HEAD)" = "$before" ] || "$kit/install.sh" --quiet
) >/dev/null 2>&1 </dev/null &
exit 0
