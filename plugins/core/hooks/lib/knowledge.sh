# Shared by the knowledge-base hooks (flow-knowledge skill). Sourced, never run.
# kb_resolve sets kb, the knowledge base's clone with ~ expanded, and kb_repo, the project's repo name from its
# origin. It returns 1 when no knowledge base is configured.

kb_resolve() {
  local state="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-config.json" url
  kb="${CLAUDE_KNOWLEDGE_DIR:-}"
  [ -n "$kb" ] || { [ -f "$state" ] && kb=$(jq -r '.knowledge // empty' "$state" 2>/dev/null); }
  [ -n "$kb" ] || return 1
  kb="${kb/#\~/$HOME}"
  url=$(git -C "${CLAUDE_PROJECT_DIR:-.}" remote get-url origin 2>/dev/null) || url=""
  kb_repo=""
  [ -n "$url" ] && kb_repo=$(basename "${url%.git}")
  return 0
}

# A repo has joined when the knowledge base holds its catalog entry.
kb_joined() { [ -n "$kb_repo" ] && [ -f "$kb/catalog/$kb_repo.yaml" ]; }
