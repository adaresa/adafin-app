#!/usr/bin/env python3
"""Serves the answers a real Seerr gave on the Android walk (seerr.txt): seerr-replay.py <file> <port>"""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import sys

KEPT = json.load(open(sys.argv[1]))
if sys.argv[3] == "quiet":
    KEPT.pop("/request")
# The soonest show gets a name no line has room for.
coming = [v for k, v in KEPT.items() if k.startswith("/tv/") and v.get("nextEpisodeToAir")]
if coming:
    min(coming, key=lambda v: v["nextEpisodeToAir"]["airDate"])["name"] = "The Extraordinarily Long Journey of the Lighthouse Keeper's Daughter"
NOTHING = {"page": 1, "totalPages": 1, "totalResults": 0, "results": []}


KEPT["/status"] = {"version": "3.5.0"}


class Handler(BaseHTTPRequestHandler):
    def answer(self, status, value):
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0].removeprefix("/api/v1")
        self.answer(200, KEPT.get(path, NOTHING))

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        # No Quick Connect, so the app signs in with the password.
        self.answer(200, KEPT["/auth/me"]) if self.path.endswith("/auth/jellyfin") else self.answer(404, {})


ThreadingHTTPServer(("127.0.0.1", int(sys.argv[2])), Handler).serve_forever()
