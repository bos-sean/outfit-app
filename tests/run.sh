#!/usr/bin/env bash
# Runs tests/index.html in headless Chrome. Exits non-zero unless everything passes.
set -u
PORT=8124
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PROFILE=$(mktemp -d)
cd "$(dirname "$0")/.."

python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER=$!
disown "$SERVER"
trap 'kill "$SERVER" 2>/dev/null; rm -rf "$PROFILE"' EXIT
sleep 1

DOM=$("$CHROME" --headless=new --disable-gpu --no-first-run --user-data-dir="$PROFILE" \
  --virtual-time-budget=20000 --dump-dom "http://127.0.0.1:$PORT/tests/index.html" 2>/dev/null)

OUT=$(printf '%s' "$DOM" | python3 -c 'import html,re,sys; m=re.search(r"<pre id=\"results\">(.*?)</pre>", sys.stdin.read(), re.S); print(html.unescape(m.group(1)) if m else "no results")')
printf '%s\n' "$OUT"
printf '%s' "$OUT" | grep -Eq '^[0-9]+ passed, 0 failed$' || exit 1
