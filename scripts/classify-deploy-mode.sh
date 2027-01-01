#!/usr/bin/env bash
set -euo pipefail

event_name="push"

while (($# > 0)); do
  case "$1" in
    --event)
      if (($# < 2)) || [[ -z "$2" ]]; then
        echo "Missing value for --event" >&2
        exit 64
      fi
      event_name="$2"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 64
      ;;
  esac
done

if [[ "$event_name" != "push" ]]; then
  echo "rebuild"
  exit 0
fi

needs_rebuild=false
has_fast=false
has_admin_fast=false

while IFS= read -r file || [[ -n "$file" ]]; do
  file="${file%$'\r'}"
  [[ -z "${file//[[:space:]]/}" ]] && continue
  case "$file" in
    Dockerfile|Dockerfile.*|docker-compose.yml|package.json|pnpm-lock.yaml|server/*|shared/*|drizzle/*|scripts/classify-deploy-mode.sh|scripts/start-container.mjs|scripts/serve-web.mjs|scripts/build-training-worker.mjs|scripts/export-web-atomic.mjs|scripts/build-admin-web.mjs|scripts/export-admin-atomic.mjs|metro.config.js|babel.config.js|app.config.*|eas.json|lib/tarneeb/ai.ts|lib/tarneeb/ai-*.ts|lib/tarneeb/adaptation-policy.ts|lib/tarneeb/adaptive-profile.ts|lib/tarneeb/learning-stability.ts|lib/tarneeb/partner-signals.ts|lib/tarneeb/player-learning.ts|lib/tarneeb/engine.ts|lib/tarneeb/rulesets.ts|lib/tarneeb/game-session.ts|lib/tarneeb/local-room-utils.ts|lib/tarneeb/types.ts|lib/tarneeb/network-protocol.ts|lib/tarneeb/network/*|lib/tarneeb/chat/*|lib/tarneeb/room-chat.ts|lib/tarneeb/personas.ts|lib/tarneeb/personas-catalog.ts|lib/tarneeb/persona-dialogue.ts|lib/tarneeb/player-titles.ts|lib/tarneeb/card-labels.ts|lib/tarneeb/progression/*|lib/tarneeb/campaign/*|lib/tarneeb/puzzles/*|lib/tarneeb/leaderboard/*|lib/tarneeb/sync-schemas.ts|lib/tarneeb/country-codes.ts)
      needs_rebuild=true
      break
      ;;
    app/*|components/*|assets/*|constants/*|hooks/*|lib/*|public/*|global.css|tailwind.config.js|theme.config.js|scripts/generate-precache-manifest.mjs)
      has_fast=true
      ;;
    admin-web/*)
      has_admin_fast=true
      ;;
  esac
done

if [[ "$needs_rebuild" == true ]]; then
  echo "rebuild"
elif [[ "$has_fast" == true ]]; then
  echo "fast"
elif [[ "$has_admin_fast" == true ]]; then
  echo "admin-fast"
else
  echo "none"
fi
