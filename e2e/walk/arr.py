#!/usr/bin/env python3
"""The few answers of Radarr and Sonarr that Seerr shows in a request: profiles, folders, tags."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json

ANSWERS = {
    "/qualityprofile": [{"id": 1, "name": "HD-1080p"}, {"id": 2, "name": "Ultra-HD"}, {"id": 3, "name": "Any"}],
    "/rootfolder": [{"id": 1, "path": "/data/library", "freeSpace": 4 * 10**12, "totalSpace": 8 * 10**12},
                    {"id": 2, "path": "/data/kids", "freeSpace": 4 * 10**12, "totalSpace": 8 * 10**12}],
    "/tag": [{"id": 1, "label": "family"}, {"id": 2, "label": "keep"}],
    "/languageprofile": [{"id": 1, "name": "English"}],
    "/system/status": {"version": "5.0.0", "urlBase": ""},
}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0].lower()
        answer = next((value for end, value in ANSWERS.items() if path.endswith(end)), [])
        body = json.dumps(answer).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 18478), Handler).serve_forever()
