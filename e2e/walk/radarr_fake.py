#!/usr/bin/env python3
"""Answer as Radarr does when Seerr asks what a film may be requested with."""
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ANSWERS = {
    "qualityprofile": [{"id": 1, "name": "HD-1080p"}, {"id": 2, "name": "Ultra-HD"}, {"id": 3, "name": "Any"}],
    "rootfolder": [{"id": 1, "path": "/movies", "freeSpace": 812 * 10**9, "totalSpace": 4 * 10**12, "unmappedFolders": []},
                   {"id": 2, "path": "/movies-offline", "unmappedFolders": []}],
    "tag": [{"id": 1, "label": "family"}, {"id": 2, "label": "keep"}],
    "system/status": {"version": "5.0.0", "urlBase": ""},
}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0].removeprefix("/api/v3/")
        body = json.dumps(ANSWERS.get(path.lower(), [])).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


ThreadingHTTPServer(("0.0.0.0", int(sys.argv[1])), Handler).serve_forever()
