#!/usr/bin/env python3
"""Requests in every state for the walk, made on the walk's real Seerr, and what Seerr then answers.

seerr.txt (JSON) keeps those answers for the iPhone's runner, which has no containers: seerr-replay.py serves them.
"""

from datetime import date, timedelta
import json
from pathlib import Path
import time
import urllib.error

ROOT = Path(__file__).resolve().parent
TODAY = date.today().isoformat()
SOON = (date.today() + timedelta(days=13)).isoformat()


def fill(api, opener, url, log):
    get = lambda path: api.request(opener, url, "/api/v1" + path)

    def details(kind, number):
        try:
            return get(f"/{kind}/{number}")
        except (urllib.error.HTTPError, OSError):
            return {}

    def titles(path, pages):
        for page in range(1, pages + 1):
            try:
                yield from get(f"{path}?page={page}")["results"]
            except (urllib.error.HTTPError, OSError) as error:
                log(f"{path}: {error}")

    films, shows = [], []
    for title in [*titles("/discover/movies/upcoming", 3), *titles("/discover/movies", 5)]:
        found = details("movie", title["id"])
        days = sorted(r["release_date"][:10] for c in (found.get("releases") or {}).get("results", [])
                      for r in c["release_dates"] if r["type"] == 4)
        if days and days[0] >= TODAY:
            films.append((days[0], title["id"], found["title"]))
        if len(films) >= 3:
            break
    for title in [*titles("/discover/tv", 6), *titles("/discover/tv/upcoming", 2)]:
        found = details("tv", title["id"])
        following = found.get("nextEpisodeToAir") or {}
        if following.get("airDate") and TODAY <= following["airDate"] <= SOON and (found.get("externalIds") or {}).get("tvdbId"):
            shows.append((following["airDate"], title["id"], found["name"], following["seasonNumber"]))
        if len(shows) >= 3:
            break
    log(f"films to come: {films}; shows to come: {shows}")

    asked = []

    def ask(kind, number, seasons=None):
        body = {"mediaType": kind, "mediaId": number}
        if kind == "tv":
            body.update(seasons=seasons, tvdbId=details("tv", number)["externalIds"]["tvdbId"])
        try:
            api.request(opener, url, "/api/v1/request", "POST", body)
            asked.append((kind, number))
        except urllib.error.HTTPError as error:
            log(f"{kind} {number}: {error} {error.read()[:200]}")

    ask("movie", 603)  # waits: nothing downloads yet
    for _, number, _ in films:
        ask("movie", number)
    for _, number, _, season in shows:
        ask("tv", number, [season])
    ask("movie", 550)  # all here, being filed
    ask("tv", 95396, [1])  # a season in one download
    ask("tv", 136315, [1])  # one episode
    ask("movie", 27205)  # a film
    tvdb = {number: details("tv", number)["externalIds"]["tvdbId"] for number in (95396, 136315)}
    (ROOT / "queue.json").write_text(json.dumps({
        "radarr": [{"id": 27205, "percent": 62, "minutes": 21}, {"id": 550, "percent": 100, "minutes": 0}],
        "sonarr": [{"id": tvdb[95396], "percent": 34, "minutes": 83, "episodes": [[1, n] for n in range(1, 10)]},
                   {"id": tvdb[136315], "percent": 8, "minutes": 4, "episodes": [[1, 3]]}]}))

    me = get("/auth/me")
    listed = f"/request?take=50&skip=0&filter=all&sort=added&requestedBy={me['id']}"
    for _ in range(40):
        answer = get(listed)
        busy = [r for r in answer["results"] if r["media"].get("downloadStatus")]
        log(f"{len(answer['results'])} requests, {len(busy)} downloading")
        if len(busy) >= 4:
            break
        time.sleep(5)
    for request in answer["results"]:
        log(json.dumps({"type": request["type"], "tmdb": request["media"]["tmdbId"], "status": request["status"],
                        "media": request["media"]["status"], "downloads": request["media"].get("downloadStatus")})[:900])
    kept = {"/settings/public": get("/settings/public"), "/auth/me": me, "/request": answer}
    for kind, number in asked:
        kept[f"/{kind}/{number}"] = details(kind, number)
    (ROOT / "seerr.txt").write_text(json.dumps(kept))
