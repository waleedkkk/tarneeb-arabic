#!/usr/bin/env bash
set -Eeuo pipefail

usage() {
  cat <<'USAGE'
Usage:
  scripts/monitor-gh-run.sh <run-id> [repo] [timeout-seconds] [interval-seconds]

Examples:
  scripts/monitor-gh-run.sh 38663501221 waleedkkk/tarneeb-arabic 900 10
USAGE
}

[[ $# -ge 1 && $# -le 4 ]] || { usage >&2; exit 64; }

run_id="$1"
repo="${2:-waleedkkk/tarneeb-arabic}"
timeout_seconds="${3:-900}"
interval_seconds="${4:-10}"

[[ "$run_id" =~ ^[0-9]+$ ]] || { echo "Invalid run id: $run_id" >&2; exit 64; }
[[ "$timeout_seconds" =~ ^[0-9]+$ && "$timeout_seconds" -gt 0 ]] || { echo "Invalid timeout: $timeout_seconds" >&2; exit 64; }
[[ "$interval_seconds" =~ ^[0-9]+$ && "$interval_seconds" -gt 0 ]] || { echo "Invalid interval: $interval_seconds" >&2; exit 64; }
command -v gh >/dev/null 2>&1 || { echo "gh CLI is required." >&2; exit 69; }

declared_terminal=false
started_at="$(date +%s)"

while true; do
  now="$(date +%s)"
  elapsed=$((now - started_at))
  if (( elapsed >= timeout_seconds )); then
    echo "Timed out after ${timeout_seconds}s while waiting for run ${run_id}." >&2
    exit 124
  fi

  # Keep the jq program in a single-quoted shell argument. Do not construct it
  # through nested bash -c or escaped JSON strings.
  status_line="$(gh run view "$run_id" --repo "$repo" --json status,conclusion,workflowName,headSha --jq '.status + " " + (.conclusion // "pending") + " workflow=" + .workflowName + " sha=" + (.headSha[0:7] // "unknown")')"
  printf '[%4ss] %s\n' "$elapsed" "$status_line"

  status="${status_line%% *}"
  conclusion="${status_line#* }"
  conclusion="${conclusion%% workflow=*}"

  case "$status:$conclusion" in
    completed:success)
      echo "Run ${run_id} completed successfully."
      exit 0
      ;;
    completed:*)
      echo "Run ${run_id} completed with conclusion: ${conclusion}." >&2
      exit 1
      ;;
  esac

  sleep "$interval_seconds"
done
