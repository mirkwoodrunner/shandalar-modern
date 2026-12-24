#!/usr/bin/env bash
# pre-edit-engine-guard.sh
#
# Makes Claude Code ask the project owner before each write to a protected
# engine/data file. Every other file goes through as usual.
#
# Protected files (partial path match):
#   src/engine/DuelCore.js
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

# Extract the file path from the tool input.
FILE_PATH=$(echo "$INPUT" | "$PY" -c "
import sys, json
data = json.load(sys.stdin)
data = data.get('tool_input') or data
# Works for Edit, Write, and Create tool schemas
print(data.get('path') or data.get('file_path') or data.get('target_file') or '')
" 2>/dev/null || echo "")

if [ -z "$FILE_PATH" ]; then
  exit 0
fi

# Normalise to forward slashes for matching.
NORM_PATH=$(echo "$FILE_PATH" | tr '\\' '/' | tr -d '\r')

PROTECTED_PATTERNS=(
  "src/engine/DuelCore.js"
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
    break
  fi
done

if [ "$IS_PROTECTED" -eq 0 ]; then
  exit 0
fi

# Claude Code reads this from stdout and shows the reason with its question.
printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"%s is a protected file (CLAUDE.md, Protected Files). Allow this edit?"}}\n' "${NORM_PATH//\"/}"
exit 0
