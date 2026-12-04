#!/usr/bin/env python3
"""Reset and seed the flow tests' server: `up` (the default) or `down`.

`up` always starts from nothing: it removes the stack's volumes, builds the Adafin Jellyfin
plugin, starts the production images on the loopback, onboards Jellyfin (with the plugin and
a Books library), Komga, the manhwa bridge and Seerr, and writes what the tests need to
.state/server.json. Generated media is kept between runs; delete .state/ to generate it
again. Every account here is a throwaway test account of this stack.
"""

import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent
STATE = ROOT / ".state"
SERVER_FILE = STATE / "server.json"
PROJECT = "adafin-flows"

FRONT_PORT = int(os.environ.get("FLOWS_PORT", "18400"))
API2_PORT = int(os.environ.get("FLOWS_API2_PORT", "18402"))
JELLYFIN_PORT = int(os.environ.get("FLOWS_JELLYFIN_PORT", "18401"))
KOMGA_PORT = int(os.environ.get("FLOWS_KOMGA_PORT", "18425"))
SEERR_PORT = int(os.environ.get("FLOWS_SEERR_PORT", "18455"))
FRONT = f"http://127.0.0.1:{FRONT_PORT}"
API2_FRONT = f"http://127.0.0.1:{API2_PORT}"
JELLYFIN = f"http://127.0.0.1:{JELLYFIN_PORT}"
KOMGA = f"http://127.0.0.1:{KOMGA_PORT}/manhwa"
SEERR = f"http://127.0.0.1:{SEERR_PORT}"

# Test accounts of this throwaway stack only. The bridge admits the Jellyfin profile named
# `root` (an administrator) and nobody else outside its other fixed name, so `root` is the
# manhwa reader and `viewer` the profile it refuses.
PASSWORD = "Flows-local-2026"
ADMIN = "root"
VIEWER = "viewer"
KOMGA_EMAIL = "root@flows.invalid"
AUTH = 'MediaBrowser Client="Adafin flows seed", Device="Seed", DeviceId="adafin-flows-seed", Version="1.0"'

MOVIES = (("Flow Movie", 2026, 60, "0x2563eb"), ("Flow Short", 2025, 20, "0x16a34a"))
SHOW = "Flow Show"
EPISODES = (("Arrival", 30), ("Crossing", 30), ("Departure", 30))
MANHWA = "Flow Manhwa"
CHAPTERS = 3
PAGES_PER_CHAPTER = 4
# Page 2 of each chapter is a tall strip, so the plugin cuts it into two tiles (it keeps a
# tile within 20/9 of its width: 1,600 px at 720).
TALL_PAGE = 2
TALL_HEIGHT = 2400
TILES_PER_CHAPTER = PAGES_PER_CHAPTER + 1
# Bumped when the generated chapters change, so an old .state is generated again.
MANHWA_LAYOUT = "tall-page-2"
BRIDGE_RELATIVE = Path("stacks") / "media-automation" / "manhwa-auth.py"
PLUGIN_PROJECT = Path("Jellyfin.Plugin.Adafin") / "Jellyfin.Plugin.Adafin.csproj"
PLUGIN_ID = "07f9d51f-020f-4b90-84b3-8e575fec0bea"


def log(message):
    print(f"[flows] {message}", flush=True)


def http(method, url, data=None, headers=None, raw=False, timeout=30):
    body = data if isinstance(data, bytes) or data is None else json.dumps(data).encode()
    sent = dict(headers or {})
    if body is not None and not isinstance(data, bytes):
        sent.setdefault("Content-Type", "application/json")
    request = urllib.request.Request(url, body, sent, method=method)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        result = response.read()
        if raw:
            return response.status, result
        return json.loads(result) if result else None


def wait_for(what, probe, attempts=120, delay=2):
    last = None
    for _ in range(attempts):
        try:
            value = probe()
            if value:
                return value
        except (OSError, ValueError, urllib.error.HTTPError) as error:
            last = error
        time.sleep(delay)
    raise RuntimeError(f"{what} was not ready after {attempts * delay} s (last error: {last})")


# --- the bridge -------------------------------------------------------------------------------

def bridge_source():
    """The production bridge, from the server repository: ADAFIN_SERVER_REPO, or a checkout
    named `adafin` beside one of this checkout's ancestors."""
    configured = os.environ.get("ADAFIN_SERVER_REPO")
    candidates = [Path(configured)] if configured else [parent.parent / "adafin" for parent in ROOT.parents]
    for repo in candidates:
        source = repo / BRIDGE_RELATIVE
        if source.is_file():
            return source
    raise RuntimeError(
        "The manhwa bridge was not found. Set ADAFIN_SERVER_REPO to the server repository's checkout."
    )


# --- the Adafin plugin ------------------------------------------------------------------------

def plugin_source():
    """The Adafin Jellyfin plugin's checkout: ADAFIN_PLUGIN_REPO, or one named
    `jellyfin-plugin-adafin` beside one of this checkout's ancestors."""
    configured = os.environ.get("ADAFIN_PLUGIN_REPO")
    candidates = [Path(configured)] if configured else \
        [parent.parent / "jellyfin-plugin-adafin" for parent in ROOT.parents]
    for repo in candidates:
        if (repo / PLUGIN_PROJECT).is_file():
            return repo
    raise RuntimeError(
        "The Adafin plugin was not found. Set ADAFIN_PLUGIN_REPO to its checkout."
    )


def build_plugin():
    """Publishes the plugin into .state/plugins/Adafin, laid out as Jellyfin's plugins folder
    (its own assembly only: Jellyfin ships the rest). Returns the plugins folder."""
    plugins = STATE / "plugins"
    shutil.rmtree(plugins, ignore_errors=True)
    subprocess.run(["dotnet", "publish", str(plugin_source() / PLUGIN_PROJECT), "-c", "Release",
                    "-o", str(plugins / "Adafin"), "--nologo", "-v", "quiet"], check=True)
    return plugins


# --- media ------------------------------------------------------------------------------------

def ffmpeg(*arguments):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *arguments], check=True)


def clip(target, seconds, color, tone):
    if target.exists() and target.stat().st_size > 0:
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg(
        "-f", "lavfi", "-i", f"testsrc2=size=640x360:rate=24:duration={seconds}",
        "-f", "lavfi", "-i", f"sine=frequency={tone}:sample_rate=48000:duration={seconds}",
        "-vf", f"drawbox=x=0:y=0:w=640:h=48:color={color}:t=fill",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "30", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart", "-shortest", str(target),
    )


def generate_media():
    media = STATE / "media"
    for index, (title, year, seconds, color) in enumerate(MOVIES):
        folder = media / "movies" / f"{title} ({year})"
        clip(folder / f"{title} ({year}).mp4", seconds, color, 330 + index * 110)
        (folder / "movie.nfo").write_text(
            f"<movie><title>{title}</title><year>{year}</year>"
            f"<plot>Generated test pattern for the flow tests.</plot></movie>\n"
        )
    show = media / "shows" / SHOW
    (show / "tvshow.nfo").parent.mkdir(parents=True, exist_ok=True)
    (show / "tvshow.nfo").write_text(
        f"<tvshow><title>{SHOW}</title><year>2026</year><plot>Generated test series.</plot></tvshow>\n"
    )
    season = show / "Season 01"
    for number, (title, seconds) in enumerate(EPISODES, 1):
        stem = f"{SHOW} S01E{number:02d}"
        clip(season / f"{stem}.mp4", seconds, "0xdc2626", 220 + number * 55)
        (season / f"{stem}.nfo").write_text(
            f"<episodedetails><title>{title}</title><season>1</season><episode>{number}</episode>"
            f"<plot>Generated test episode.</plot></episodedetails>\n"
        )
    series = STATE / "manhwa" / "mangas" / MANHWA
    layout = STATE / "manhwa" / "layout.txt"
    if not layout.is_file() or layout.read_text().strip() != MANHWA_LAYOUT:
        shutil.rmtree(series, ignore_errors=True)
    series.mkdir(parents=True, exist_ok=True)
    pages = STATE / "pages"
    pages.mkdir(parents=True, exist_ok=True)
    for chapter in range(1, CHAPTERS + 1):
        target = series / f"{MANHWA} Chapter {chapter:03d}.cbz"
        if target.exists() and target.stat().st_size > 0:
            continue
        files = []
        for page in range(1, PAGES_PER_CHAPTER + 1):
            image = pages / f"c{chapter}p{page}.jpg"
            height = TALL_HEIGHT if page == TALL_PAGE else 1280
            ffmpeg(
                "-f", "lavfi", "-i", f"testsrc=size=720x{height}:rate=1:duration=1",
                "-vf", f"hue=h={chapter * 90 + page * 20}", "-frames:v", "1", "-q:v", "6", str(image),
            )
            files.append(image)
        info = (
            '<?xml version="1.0" encoding="utf-8"?>\n<ComicInfo><Series>'
            f"{MANHWA}</Series><Number>{chapter}</Number><Title>Chapter {chapter}</Title></ComicInfo>\n"
        )
        with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as archive:
            archive.writestr("ComicInfo.xml", info)
            for page, image in enumerate(files, 1):
                archive.write(image, f"{page:03d}.jpg")
    shutil.rmtree(pages)
    layout.write_text(MANHWA_LAYOUT + "\n")


# --- containers -------------------------------------------------------------------------------

def compose(*arguments):
    environment = dict(os.environ, FLOWS_PORT=str(FRONT_PORT), FLOWS_API2_PORT=str(API2_PORT),
                       FLOWS_JELLYFIN_PORT=str(JELLYFIN_PORT),
                       FLOWS_KOMGA_PORT=str(KOMGA_PORT), FLOWS_SEERR_PORT=str(SEERR_PORT))
    subprocess.run(["docker", "compose", "-p", PROJECT, "-f", str(ROOT / "compose.yml"), *arguments],
                   check=True, env=environment)


# --- Jellyfin ---------------------------------------------------------------------------------

def jellyfin(path, method="GET", data=None, token=None, base=JELLYFIN):
    headers = {"Authorization": AUTH + (f', Token="{token}"' if token else "")}
    return http(method, base + path, data, headers)


def seed_jellyfin():
    wait_for("Jellyfin", lambda: http("GET", JELLYFIN + "/health", raw=True)[1] == b"Healthy")
    info = jellyfin("/System/Info/Public")
    if not info.get("StartupWizardCompleted"):
        jellyfin("/Startup/Configuration", "POST", {
            "ServerName": "Adafin flows", "UICulture": "en-US",
            "MetadataCountryCode": "US", "PreferredMetadataLanguage": "en",
        })
        wait_for("the startup user", lambda: jellyfin("/Startup/User"))
        jellyfin("/Startup/User", "POST", {"Name": ADMIN, "Password": PASSWORD})
        # Requests reach Jellyfin through the front's container network, which is "remote".
        jellyfin("/Startup/RemoteAccess", "POST", {"EnableRemoteAccess": True, "EnableAutomaticPortMapping": False})
        jellyfin("/Startup/Complete", "POST")
    admin = jellyfin("/Users/AuthenticateByName", "POST", {"Username": ADMIN, "Pw": PASSWORD})
    token = admin["AccessToken"]
    # Jellyfin keeps no resume point in an item shorter than this (300 s by default),
    # and the test clips run under a minute.
    configuration = jellyfin("/System/Configuration", token=token)
    configuration["MinResumeDurationSeconds"] = 5
    jellyfin("/System/Configuration", "POST", configuration, token)
    viewer = jellyfin("/Users/New", "POST", {"Name": VIEWER, "Password": PASSWORD}, token)
    for user in (admin["User"], viewer):
        policy = dict(user.get("Policy") or {})
        policy.update({"EnableAllFolders": True, "EnableMediaPlayback": True, "EnableContentDownloading": True,
                       "EnableRemoteAccess": True})
        jellyfin(f"/Users/{user['Id']}/Policy", "POST", policy, token)
    # The Books library is manhwa api 2's: the plugin reads its series and chapters.
    for name, kind, folder, item_type in (("Movies", "movies", "/media/movies", "Movie"),
                                          ("Shows", "tvshows", "/media/shows", "Series"),
                                          ("Manhwa", "books", "/manhwa/mangas", "Book")):
        query = urllib.parse.urlencode({"name": name, "collectionType": kind, "refreshLibrary": "false"})
        jellyfin("/Library/VirtualFolders?" + query, "POST", {"LibraryOptions": {
            "PathInfos": [{"Path": folder}], "EnableRealtimeMonitor": False,
            "EnableInternetProviders": False, "EnableChapterImageExtraction": False,
            "ExtractChapterImagesDuringLibraryScan": False, "EnableTrickplayImageExtraction": False,
            "EnableEmbeddedTitles": False, "SaveLocalMetadata": False,
            "TypeOptions": [{"Type": item_type, "MetadataFetchers": [], "ImageFetchers": []}],
        }}, token)
    jellyfin("/Library/Refresh", "POST", token=token)
    user_id = admin["User"]["Id"]

    def scanned():
        found = jellyfin(f"/Items?userId={user_id}&Recursive=true&IncludeItemTypes=Movie,Series,Episode"
                         "&Fields=ParentId,MediaSources", token=token)["Items"]
        kinds = [item["Type"] for item in found]
        return found if kinds.count("Movie") == len(MOVIES) and kinds.count("Episode") == len(EPISODES) \
            and kinds.count("Series") == 1 else None

    items = wait_for("the Jellyfin scan", scanned, attempts=90)
    views = jellyfin(f"/UserViews?userId={user_id}", token=token)["Items"]
    by_name = {}
    for item in items:
        by_name.setdefault(item["Type"], []).append(item)
    episodes = sorted(by_name["Episode"], key=lambda item: item.get("IndexNumber") or 0)
    return {
        "serverId": info.get("Id"),
        "version": info.get("Version"),
        "users": {
            ADMIN: {"name": ADMIN, "password": PASSWORD, "id": user_id},
            VIEWER: {"name": VIEWER, "password": PASSWORD, "id": viewer["Id"]},
        },
        "libraries": {view["Name"]: view["Id"] for view in views},
        "movies": {item["Name"]: {"id": item["Id"], "runTimeTicks": item.get("RunTimeTicks")}
                   for item in by_name["Movie"]},
        "series": {"name": SHOW, "id": by_name["Series"][0]["Id"]},
        "episodes": [{"id": item["Id"], "name": item["Name"], "index": item.get("IndexNumber"),
                      "runTimeTicks": item.get("RunTimeTicks")} for item in episodes],
        "adminToken": token,
    }


# --- Komga and the bridge ---------------------------------------------------------------------

def komga(path, method="GET", data=None):
    basic = base64.b64encode(f"{KOMGA_EMAIL}:{PASSWORD}".encode()).decode()
    return http(method, KOMGA + path, data, {"Authorization": "Basic " + basic})


def seed_komga():
    wait_for("Komga", lambda: http("GET", KOMGA + "/api/v1/claim")["isClaimed"] in (True, False), attempts=150)
    if not http("GET", KOMGA + "/api/v1/claim")["isClaimed"]:
        http("POST", KOMGA + "/api/v1/claim", b"", {"X-Komga-Email": KOMGA_EMAIL, "X-Komga-Password": PASSWORD})
    library = komga("/api/v1/libraries", "POST", {
        "name": "Manhwa", "root": "/data/mangas", "scanCbx": True, "scanPdf": False, "scanEpub": False,
        "scanOnStartup": False, "emptyTrashAfterScan": False, "importComicInfoBook": True,
        "importComicInfoSeries": True, "importLocalArtwork": False, "repairExtensions": False,
        "convertToCbz": False, "seriesCover": "FIRST",
    })
    komga(f"/api/v1/libraries/{library['id']}/scan", "POST")

    def analysed():
        series = komga("/api/v1/series?size=50")["content"]
        if len(series) != 1:
            return None
        books = komga(f"/api/v1/series/{series[0]['id']}/books?size=50&sort=metadata.numberSort,asc")["content"]
        ready = [book for book in books if book["media"]["status"] == "READY"
                 and book["media"]["pagesCount"] == PAGES_PER_CHAPTER]
        return (series[0], books) if len(ready) == CHAPTERS else None

    series, books = wait_for("the Komga scan", analysed, attempts=90)
    return {"seriesId": series["id"], "title": series["metadata"]["title"],
            "books": [{"id": book["id"], "number": book["metadata"]["number"],
                       "pages": book["media"]["pagesCount"]} for book in books]}


def link_bridge(token):
    origin = {"Origin": FRONT}
    wait_for("the capability document", lambda: http("GET", FRONT + "/adafin/v1/capabilities")["schema"] == 1)
    exchanged = http("POST", FRONT + "/manhwa-auth/native/exchange", b"",
                     {**origin, "Authorization": "Bearer " + token})
    session = {**origin, "X-Manhwa-Session": exchanged["session"]}
    if not exchanged["linked"]:
        http("POST", FRONT + "/manhwa-auth/link", {"email": KOMGA_EMAIL, "password": PASSWORD}, session)
    library = http("GET", FRONT + "/manhwa-auth/v1/library", headers=session)
    http("POST", FRONT + "/manhwa-auth/logout", b"", session, raw=True)
    titles = [series["title"] for series in library["series"]]
    if titles != [MANHWA]:
        raise RuntimeError(f"The bridge's library lists {titles}, not {[MANHWA]}")


# --- manhwa api 2 -----------------------------------------------------------------------------

def seed_plugin(token):
    """Switches the plugin's manhwa on, beside the bridge's api 1 entry (as a server moving to
    the plugin has it), and returns the ids of the Books library's series as the plugin lists
    them."""
    bridge = http("GET", FRONT + "/adafin/v1/capabilities")["features"]["manhwa"]
    configuration = jellyfin(f"/Plugins/{PLUGIN_ID}/Configuration", token=token)
    configuration.update({"CapabilitiesEnabled": True, "ManhwaEnabled": True,
                          "ExternalFeatures": json.dumps({"manhwa": bridge})})
    jellyfin(f"/Plugins/{PLUGIN_ID}/Configuration", "POST", configuration, token)

    def plugin(path):
        return jellyfin("/adafin/v1" + path, token=token, base=API2_FRONT)

    def offered():
        manhwa = plugin("/capabilities")["features"]["manhwa"]
        return any(entry.get("api") == 2 for entry in manhwa.get("also", []))

    wait_for("the plugin's manhwa api 2", offered, attempts=30)

    def listed():
        series = plugin("/manhwa/library")["series"]
        return series if [entry["title"] for entry in series] == [MANHWA] \
            and series[0]["chapters"] == CHAPTERS else None

    series = wait_for("the Books library", listed, attempts=90)[0]
    chapters = plugin(f"/manhwa/series/{series['id']}")["chapters"]
    books = []
    for chapter in chapters:
        pages = plugin(f"/manhwa/chapters/{chapter['id']}/pages")
        if pages["pages"] != PAGES_PER_CHAPTER or len(pages["tiles"]) != TILES_PER_CHAPTER:
            raise RuntimeError(f"Chapter {chapter.get('number')} has {pages['pages']} pages and "
                               f"{len(pages['tiles'])} tiles, not {PAGES_PER_CHAPTER} and {TILES_PER_CHAPTER}")
        books.append({"id": chapter["id"], "number": chapter.get("number"),
                      "pages": pages["pages"], "tiles": len(pages["tiles"])})
    return {"seriesId": series["id"], "title": series["title"], "books": books}


# --- Seerr ------------------------------------------------------------------------------------

def seed_seerr():
    sys.path.insert(0, str(ROOT.parent))
    from suites.syncplay import seerr

    opener = seerr.new_session()
    seerr.wait_for_public(opener, SEERR)
    seerr.login(opener, SEERR, ADMIN, PASSWORD, jellyfin=("jellyfin", 8096))
    seerr.enable_named(opener, SEERR, ("Movies", "Shows"))
    seerr.request(opener, SEERR, "/api/v1/settings/initialize", "POST")
    if not seerr.request(opener, SEERR, "/api/v1/settings/public").get("initialized"):
        raise RuntimeError("Seerr did not initialize")


# --- commands ---------------------------------------------------------------------------------

def up():
    started = time.monotonic()
    source = bridge_source()
    (STATE / "bridge").mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, STATE / "bridge" / "server.py")
    log("building the Adafin plugin")
    plugin = build_plugin()
    log("generating media")
    generate_media()
    log("resetting the stack")
    compose("down", "--volumes", "--remove-orphans")
    SERVER_FILE.unlink(missing_ok=True)
    # The plugin goes into the config volume before Jellyfin first starts, so it loads it.
    compose("create", "--quiet-pull")
    compose("cp", str(plugin), "jellyfin:/config/")
    compose("up", "--detach")
    log("seeding Jellyfin")
    seeded = seed_jellyfin()
    token = seeded.pop("adminToken")
    log("seeding Komga")
    manhwa = seed_komga()
    log("linking the manhwa bridge")
    link_bridge(token)
    log("switching on manhwa api 2")
    manhwa2 = seed_plugin(token)
    log("onboarding Seerr")
    seed_seerr()
    jellyfin("/Sessions/Logout", "POST", token=token)
    server = {
        "url": FRONT,
        "api2Url": API2_FRONT,
        "stockUrl": JELLYFIN,
        "seerrUrl": SEERR,
        "emulator": {"url": f"http://10.0.2.2:{FRONT_PORT}", "api2Url": f"http://10.0.2.2:{API2_PORT}",
                     "seerrUrl": f"http://10.0.2.2:{SEERR_PORT}"},
        "bridgeSha256": hashlib.sha256((STATE / "bridge" / "server.py").read_bytes()).hexdigest(),
        **seeded,
        "manhwa": manhwa,
        "manhwa2": manhwa2,
    }
    SERVER_FILE.write_text(json.dumps(server, indent=2) + "\n")
    log(f"ready in {time.monotonic() - started:.0f} s: {FRONT} (state in {SERVER_FILE.relative_to(ROOT.parents[1])})")


def down():
    compose("down", "--volumes", "--remove-orphans")
    SERVER_FILE.unlink(missing_ok=True)


if __name__ == "__main__":
    command = sys.argv[1] if len(sys.argv) > 1 else "up"
    if command not in ("up", "down"):
        sys.exit("usage: server.py [up|down]")
    up() if command == "up" else down()
