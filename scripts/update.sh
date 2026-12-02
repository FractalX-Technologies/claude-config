#!/usr/bin/env bash
# SessionStart hook (registered by install.sh): keeps this clone current for everyone who installed it.
# Pulls at most once every CLAUDE_CONFIG_UPDATE_HOURS (default 6), in the background so a session never waits on
# the network, then re-runs install.sh so new skills get linked. A clone with local edits or off `main` is left
# alone: that is the maintainer working, and a pull there would fight them.
# Links that dangle (a pull by hand, an install that failed) mean no rules and no guards: those are relinked at
# once, whatever the interval.
# The session that pulls has already loaded the old files, so the next session start lists what came in, once.
set -uo pipefail
cat >/dev/null                         # the hook payload; unused

kit="$(cd "$(dirname "$0")/.." && pwd -P)"
[ -d "$kit/.git" ] || exit 0
stamp="$kit/.git/claude-config-last-update"
news="$kit/.git/claude-config-news"

# mv before reading: of two sessions starting together, only one shows the news.
taken="$news.$$"
if command -v jq >/dev/null 2>&1 && mv "$news" "$taken" 2>/dev/null; then
  count=$(wc -l < "$taken" | tr -d ' ')
  list=$(head -n 10 "$taken")
  [ "$count" -le 10 ] || list="$list
- and $((count - 10)) more: git -C $kit log"
  plural=s; [ "$count" = 1 ] && plural=
  jq -n --arg m "claude-config pulled $count new commit$plural:
$list" '{systemMessage: $m}'
  rm -f "$taken"
fi

minutes=$(( ${CLAUDE_CONFIG_UPDATE_HOURS:-6} * 60 ))
due=1
if [ -f "$stamp" ] && [ -z "$(find "$stamp" -mmin "+$minutes" 2>/dev/null)" ]; then due=0; fi
claude="${CLAUDE_HOME:-$HOME/.claude}"
linked=1
if [ ! -e "$claude/hooks/hooks.json" ] || [ ! -e "$claude/CLAUDE.md" ]; then linked=0; fi
[ "$due" = 1 ] || [ "$linked" = 0 ] || exit 0
[ "$due" = 0 ] || touch "$stamp"

(
  cd "$kit" || exit 0
  [ "$linked" = 1 ] || "$kit/install.sh" --quiet
  [ "$due" = 1 ] || exit 0
  [ "$(git symbolic-ref --short -q HEAD)" = main ] || exit 0
  [ -z "$(git status --porcelain)" ] || exit 0
  before=$(git rev-parse HEAD)
  GIT_TERMINAL_PROMPT=0 git pull --ff-only --quiet || exit 0
  [ "$(git rev-parse HEAD)" != "$before" ] || exit 0
  # Appended: news from a pull nobody has seen yet stays.
  log=$(git log --no-merges --format='- %s' "$before..HEAD")
  [ -z "$log" ] || printf '%s\n' "$log" >> "$news"
  "$kit/install.sh" --quiet
) >/dev/null 2>&1 </dev/null &
exit 0
