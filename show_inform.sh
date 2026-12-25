#!/usr/bin/env bash
#
# show_inform.sh — opens the project report (docs/inform/index.html) together
# with the app. The report is a plain page: it opens at once and works without
# the app. If the app is not running yet, it is started with start.sh and
# opened when it answers.
#
#   ./show_inform.sh             report and app
#   ./show_inform.sh --only      only the report
#   WEB_PORT=5200 ./show_inform.sh   the app on another port

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPORT="$ROOT_DIR/docs/inform/index.html"
WEB_PORT="${WEB_PORT:-5173}"
APP_URL="http://localhost:$WEB_PORT/"

open_it() {
  if command -v open >/dev/null 2>&1; then open "$1"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$1" >/dev/null 2>&1 &
  else echo "Open this in your browser: $1"; fi
}
app_up() { curl -fsS -o /dev/null --max-time 2 "$APP_URL" 2>/dev/null; }

[ -f "$REPORT" ] || { echo "The report is missing: $REPORT" >&2; exit 1; }
open_it "$REPORT"
[ "${1:-}" = "--only" ] && exit 0

if app_up; then
  open_it "$APP_URL"
  exit 0
fi

echo "Starting the app; it opens in the browser when it is ready. Stop it with Ctrl-C."
( for _ in $(seq 1 300); do
    if app_up; then open_it "$APP_URL"; exit 0; fi
    sleep 1
  done
  echo "The app did not answer on $APP_URL within 5 minutes." >&2 ) &
export WEB_PORT
exec "$ROOT_DIR/start.sh"
