#!/usr/bin/env python3
"""Serves the answers a real Seerr gave on the Android walk (seerr.txt): seerr-replay.py <file> <port>"""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import sys
from urllib.request import Request, urlopen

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
        # The app signs in by Quick Connect, whose code only the walk's own Jellyfin can give.
        if self.path.endswith("/quickconnect/initiate"):
            asked = Request("http://127.0.0.1:8096/QuickConnect/Initiate", method="POST", data=b"", headers={
                "Authorization": 'MediaBrowser Client="Seerr", Device="Seerr", DeviceId="seerr", Version="3.5.0"'})
            found = json.load(urlopen(asked))
            return self.answer(200, {"code": found["Code"], "secret": found["Secret"]})
        self.answer(200, KEPT["/auth/me"])


ThreadingHTTPServer(("127.0.0.1", int(sys.argv[2])), Handler).serve_forever()
