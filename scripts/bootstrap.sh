#!/usr/bin/env bash
# One command for a new machine: clones the kit into ~/.claude-config (CLAUDE_CONFIG_KIT for another folder) and
# runs its install.sh with the arguments given. Meant to be piped from curl: everything sits in main(), called on
# the last line, so a download cut halfway runs nothing, and no child reads stdin, which holds this script.
set -euo pipefail

main() {
  local repo="${CLAUDE_CONFIG_REPO:-https://github.com/FractalX-Technologies/claude-config.git}"
  local kit="${CLAUDE_CONFIG_KIT:-$HOME/.claude-config}"
  command -v git >/dev/null 2>&1 || { echo "claude-config needs git" >&2; exit 1; }

  if [ -d "$kit/.git" ]; then
    echo "claude-config is already cloned in $kit: installing that clone (it updates itself at each session start)"
  elif [ -e "$kit" ]; then
    # Someone's own folder: never clone over it or move it.
    echo "$kit exists and is not a clone of claude-config: move it, or set CLAUDE_CONFIG_KIT to another folder" >&2
    exit 1
  else
    GIT_TERMINAL_PROMPT=0 git clone --quiet "$repo" "$kit" </dev/null
  fi
  "$kit/install.sh" "$@" </dev/null
}

main "$@"
