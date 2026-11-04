#!/usr/bin/env python3
"""Runs tests/index.html in headless Chrome and exits non-zero unless everything passes."""
import functools
import http.server
import pathlib
import re
import subprocess
import sys
import tempfile
import threading

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
ROOT = pathlib.Path(__file__).resolve().parent.parent
TIMEOUT_SECONDS = 90

results = {}
finished = threading.Event()


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        results["text"] = self.rfile.read(length).decode()
        self.send_response(204)
        self.end_headers()
        finished.set()

    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_address[1]}/tests/index.html"

with tempfile.TemporaryDirectory() as profile:
    chrome = subprocess.Popen(
        [CHROME, "--headless=new", "--disable-gpu", "--no-first-run", f"--user-data-dir={profile}", url],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    done = finished.wait(TIMEOUT_SECONDS)
    chrome.terminate()
    chrome.wait()

server.shutdown()
if not done:
    print(f"No results after {TIMEOUT_SECONDS} seconds")
    sys.exit(1)

print(results["text"])
sys.exit(0 if re.search(r"^\d+ passed, 0 failed$", results["text"], re.M) else 1)
