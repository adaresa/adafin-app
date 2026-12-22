#!/usr/bin/env python3
"""The walk's own front: everything goes on to the test server, and manhwa requests are answered here.

The service that takes manhwa requests on a real server needs its catalogue, so this one answers
in its shape with invented series.
usage: front.py <port> <server to pass on to>
"""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

COVERS = sorted((Path(__file__).resolve().parent / "covers").glob("*.jpg"))
PORT, SERVER = int(sys.argv[1]), sys.argv[2]
BASE = "/manhwa-requests/v1"
DAY = 86400
STORY = ("The last lighthouse keeper of a drowned city finds a door in the lamp room that opens on the "
         "year the water came. Every night she can bring one thing back, and every morning the city "
         "remembers it a little differently.")
TITLES = [
    ("The Lighthouse at the End of the Flood", ["Fantasy", "Drama", "Mystery"], "Seo Haneul", "ONGOING", 87),
    ("Moonlit Bakery", ["Romance", "Slice of life"], "Yoon Dami", "COMPLETED", 64),
    ("Iron Orchid", ["Action", "Fantasy"], "Baek Jiho", "ONGOING", 142),
    ("Paper Crown", ["Drama", "Historical"], "Lim Sora", "ONGOING", 31),
    ("Night Shift at the Observatory", ["Mystery"], "Cho Minseo", "HIATUS", 22),
    ("Seventh Floor", ["Thriller"], "Han Taeyang", "ONGOING", 58),
]
SERIES = [{"id": 500 + i, "title": title, "description": STORY, "genres": genres, "author": author,
           "status": status, "chapters": chapters, "inLibrary": False}
          for i, (title, genres, author, status, chapters) in enumerate(TITLES)]
now = int(time.time())
REQUESTS = [{"id": 900 + i, "title": TITLES[i + 2][0], "status": status, "requestedAt": now - days * DAY, "mine": True}
            for i, (status, days) in enumerate((("queued", 1), ("checking", 2), ("tracking", 6), ("failed", 9)))]

# The administrator has asked for nothing: an empty list to look at.
if os.environ.get("WALK_USER") == "alex":
    REQUESTS.clear()


class Front(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_):
        pass

    def answer(self, body, kind="application/json", status=200):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def requests(self, path, asked, body):
        one = int(asked.get("id", ["0"])[0] or 0)
        if path == "/catalog":
            return self.answer({"library": [], "requests": REQUESTS})
        if path == "/search":
            words = asked.get("q", [""])[0].lower()
            return self.answer({"items": [s for s in SERIES if words in s["title"].lower()], "more": False, "loading": False,
                                "sources": [{"state": "done"}]})
        if path == "/browse":
            if asked.get("mode") == ["genres"]:
                names = sorted({genre for s in SERIES for genre in s["genres"]})
                return self.answer({"genres": [{"name": name, "count": 12, "cover": 500 + i % len(SERIES)} for i, name in enumerate(names)]})
            return self.answer({"items": SERIES, "more": False, "loading": False})
        if path == "/details":
            return self.answer({"item": next((s for s in SERIES if s["id"] == one), None), "loading": False})
        if path == "/cover":
            return self.answer(COVERS[one % len(COVERS)].read_bytes(), "image/jpeg")
        if path == "/request":
            series = next(s for s in SERIES if s["id"] == json.loads(body)["mangaId"])
            made = {"id": series["id"], "title": series["title"], "status": "queued", "requestedAt": int(time.time()), "mine": True}
            REQUESTS.insert(0, made)
            return self.answer(made)
        return self.answer({}, status=404)

    def handle_one(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        url = urllib.parse.urlsplit(self.path)
        if url.path.startswith(BASE + "/"):
            return self.requests(url.path[len(BASE):], urllib.parse.parse_qs(url.query), body)
        # The Host goes on too: the server writes its own address into what it answers.
        skip = {"connection", "upgrade", "accept-encoding", "content-length", "transfer-encoding"}
        headers = {k: v for k, v in self.headers.items() if k.lower() not in skip}
        call = urllib.request.Request(SERVER + self.path, body, headers, method=self.command)
        try:
            response = urllib.request.urlopen(call, timeout=60)
        except urllib.error.HTTPError as error:
            response = error
        except OSError:
            return self.answer({}, status=502)
        with response:
            data = response.read()
            self.send_response(response.status)
            for name, value in response.headers.items():
                if name.lower() not in {"connection", "transfer-encoding", "content-length", "server", "date"}:
                    self.send_header(name, value)
            self.send_header("Content-Length", response.headers.get("Content-Length", "0") if self.command == "HEAD" else str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    do_GET = do_POST = do_PUT = do_DELETE = do_HEAD = do_OPTIONS = do_PATCH = handle_one


ThreadingHTTPServer.daemon_threads = True
ThreadingHTTPServer(("127.0.0.1", PORT), Front).serve_forever()
