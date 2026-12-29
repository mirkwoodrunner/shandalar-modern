#!/usr/bin/env bash
# pre-edit-engine-guard.sh
#
# Makes Claude Code ask the project owner before the first write to a protected
# engine/data file. A yes lasts for that file until the owner's next prompt.
# Every other file goes through as usual.
#
# Registered for three events in .claude/settings.json:
#   PreToolUse        asks, unless the owner already said yes
#   PostToolUse       the write happened, so remember the yes
#   UserPromptSubmit  a new prompt, so forget them all
#
# Protected files (partial path match):
#   src/engine/DuelCore.js
#   src/engine/core/ (every file)
#   src/engine/AI.js
#   src/engine/cardHandlers.js
#   src/engine/phases.js
#   src/engine/layers.js
#   src/data/cards.js
#   src/hooks/useDuel.js
#   src/hooks/useDuelController.ts
#   src/hooks/useOverworldController.js

set -euo pipefail

# Windows may only have "python", and a "python3" that just opens the Store.
PY=python3
"$PY" -c '' 2>/dev/null || PY=python
export PYTHONUTF8=1

# Claude Code passes the tool input as JSON on stdin.
INPUT=$(cat)

# One line each: the event, the session, the file.
{ read -r EVENT; read -r SESSION; read -r FILE_PATH; } < <(echo "$INPUT" | "$PY" -c "
import re, sys, json
data = json.load(sys.stdin)
tool = data.get('tool_input') or data
print(data.get('hook_event_name') or 'PreToolUse')
print(re.sub(r'[^A-Za-z0-9-]', '', data.get('session_id') or ''))
print(tool.get('path') or tool.get('file_path') or tool.get('target_file') or '')
" 2>/dev/null | tr -d '\r') || true

# Without a session there is nothing to remember a yes by, so it asks each time.
APPROVALS="${TMPDIR:-/tmp}/shandalar-engine-guard/${SESSION:-}"

if [ "${EVENT:-}" = "UserPromptSubmit" ]; then
  if [ -n "${SESSION:-}" ]; then rm -f "$APPROVALS"/*.approved; fi
  exit 0
fi

if [ -z "${FILE_PATH:-}" ]; then
  exit 0
fi

# Normalise to forward slashes for matching.
NORM_PATH=$(echo "$FILE_PATH" | tr '\\' '/' | tr -d '\r')

PROTECTED_PATTERNS=(
  "src/engine/DuelCore.js"
  "src/engine/core/"
  "src/engine/AI.js"
  "src/engine/cardHandlers.js"
  "src/engine/phases.js"
  "src/engine/layers.js"
  "src/data/cards.js"
  "src/hooks/useDuel.js"
  "src/hooks/useDuelController.ts"
  "src/hooks/useOverworldController.js"
)

IS_PROTECTED=0
for PATTERN in "${PROTECTED_PATTERNS[@]}"; do
  if [[ "$NORM_PATH" == *"$PATTERN"* ]]; then
    IS_PROTECTED=1
    APPROVAL="$APPROVALS/$(basename "$PATTERN").approved"
    break
  fi
done

if [ "$IS_PROTECTED" -eq 0 ]; then
  exit 0
fi

if [ "$EVENT" = "PostToolUse" ]; then
  if [ -n "$SESSION" ]; then mkdir -p "$APPROVALS"; touch "$APPROVAL"; fi
  exit 0
fi

if [ -n "$SESSION" ] && [ -f "$APPROVAL" ]; then
  exit 0
fi

# Claude Code reads this from stdout and shows the reason with its question.
printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"%s is a protected file (CLAUDE.md, Protected Files). Allow edits to it until your next prompt?"}}\n' "${NORM_PATH//\"/}"
exit 0
