#!/usr/bin/env python3
"""Enough of Radarr and Sonarr for Seerr to add titles and follow their downloads.

queue.json beside this file says what downloads: {"radarr"|"sonarr": [{"id", "percent", "minutes", "episodes": [[s, e]]}]}.
"""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json
from urllib.parse import parse_qs, urlparse

QUEUE = Path(__file__).with_name("queue.json")
GB = 10**9
ANSWERS = {
    "/qualityprofile": [{"id": 1, "name": "HD-1080p"}, {"id": 2, "name": "Ultra-HD"}],
    "/rootfolder": [{"id": 1, "path": "/data/library", "freeSpace": 4 * 10**12, "totalSpace": 8 * 10**12}],
    "/tag": [], "/languageprofile": [{"id": 1, "name": "English"}],
    "/system/status": {"version": "5.0.0", "urlBase": ""},
}


def queue(kind):
    wanted = json.loads(QUEUE.read_text())[kind] if QUEUE.exists() else []
    records = []
    for entry in wanted:
        left = round(8 * GB * (100 - entry["percent"]) / 100)
        minutes = entry["minutes"]
        base = {"size": 8 * GB, "sizeleft": left, "status": "downloading" if left else "completed", "title": f"Download {entry['id']}",
                "downloadId": f"D{entry['id']}"}
        if minutes:
            base["timeleft"] = f"{minutes // 60:02d}:{minutes % 60:02d}:00"
            base["estimatedCompletionTime"] = (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat()
        for season, number in entry.get("episodes") or [[None, None]]:
            record = dict(base, id=len(records) + 1)
            if kind == "radarr":
                record["movieId"] = entry["id"]
            else:
                record.update(seriesId=entry["id"], episode={"id": len(records) + 1, "seasonNumber": season,
                                                             "episodeNumber": number, "absoluteEpisodeNumber": number})
            records.append(record)
    return {"page": 1, "pageSize": 100, "totalRecords": len(records), "records": records}


class Handler(BaseHTTPRequestHandler):
    def answer(self, value):
        body = json.dumps(value).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlparse(self.path)
        path = url.path.lower()
        if path.endswith("/lookup"):
            service, number = parse_qs(url.query)["term"][0].split(":")
            title = {"title": f"Title {number}", "titleSlug": number, "monitored": True, "hasFile": False,
                     "seasons": [{"seasonNumber": n, "monitored": False} for n in range(0, 12)]}
            title["tmdbId" if service == "tmdb" else "tvdbId"] = int(number)
            return self.answer([title])
        if path.endswith("/queue"):
            return self.answer(queue("radarr" if self.server.server_port == 18478 else "sonarr"))
        return self.answer(next((value for end, value in ANSWERS.items() if path.endswith(end)), []))

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or "{}")
        self.answer({**body, "id": body.get("tmdbId") or body.get("tvdbId") or 1, "titleSlug": "x"})

    do_PUT = do_POST

    def log_message(self, *args):
        print(self.command, self.path, flush=True)


if __name__ == "__main__":
    from threading import Thread
    Thread(target=ThreadingHTTPServer(("0.0.0.0", 18479), Handler).serve_forever, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", 18478), Handler).serve_forever()
