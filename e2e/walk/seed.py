#!/usr/bin/env python3
"""Fill the flow tests' server with a library that looks like a real one, for the app walk.

Films and shows are public domain or openly licensed titles: the files are generated test
clips, and Jellyfin fetches their descriptions and artwork itself. Reads and watches are
seeded too, so Home, Watch and Read have something to continue. Only for a throwaway
server: it is written on top of e2e/flows/server.py's stack.
"""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "flows"))
import server as flows  # noqa: E402

HOST = os.environ.get("WALK_HOST", "10.0.2.2")
DOCKER = os.environ.get("WALK_DOCKER", "1") == "1"
SEERR = DOCKER and not os.environ.get("WALK_SERVICES")
MEDIA = flows.STATE / "media"
MANGAS = flows.STATE / "manhwa" / "mangas"
MUSIC = flows.STATE / "media" / "music"
MEDIA_AT = "/media" if DOCKER else str(MEDIA)
MANGAS_AT = "/manhwa/mangas" if DOCKER else str(MANGAS)
USER, PASSWORD = "alex", flows.PASSWORD
SECOND_USER = "sam"
THIRD_USER = "robin"

MOVIES = [
    ("Big Buck Bunny", 2008), ("Sintel", 2010), ("Tears of Steel", 2012), ("Elephants Dream", 2006),
    ("Cosmos Laundromat", 2015), ("Spring", 2019), ("Sprite Fright", 2021), ("Charge", 2022),
    ("Nosferatu", 1922), ("Metropolis", 1927), ("The General", 1926), ("Night of the Living Dead", 1968),
    ("The Cabinet of Dr. Caligari", 1920), ("Sherlock Jr.", 1924), ("Safety Last!", 1923), ("The Kid", 1921),
    ("A Trip to the Moon", 1902), ("His Girl Friday", 1940), ("Charade", 1963), ("The Gold Rush", 1925),
    ("Carnival of Souls", 1962), ("House on Haunted Hill", 1959), ("Plan 9 from Outer Space", 1957),
    ("The Phantom of the Opera", 1925), ("Battleship Potemkin", 1925), ("Santa Claus Conquers the Martians", 1964),
]
SHOWS = [
    ("The Beverly Hillbillies", 1962, {1: 36, 2: 36}), ("Bonanza", 1959, {1: 32, 2: 34, 3: 34}),
    ("One Step Beyond", 1959, {1: 22, 2: 39}), ("The Lucy Show", 1962, {1: 30}),
    ("Dragnet", 1951, {1: 14}), ("The Adventures of Robin Hood", 1955, {1: 39}),
]
STRIPS = [("The Long Tower", 124, "Fantasy", "0x3b2a63"), ("Second Life Swordmaster", 61, "Action", "0x7a2430"),
          ("Office Moon", 18, "Romance", "0x1f5f74"), ("Ashen Regressor", 9, "Action", "0x4a4a52")]


# Generated tones under made-up names: artist, album, year, number of tracks, cover colour.
ALBUMS = [("Harbour Lights", "Low Tide", 2019, 11, "0x1f5f74"), ("Harbour Lights", "Slack Water", 2022, 9, "0x3b2a63"),
          ("Mina Okafor", "Paper Lanterns", 2021, 12, "0x7a2430"), ("Mina Okafor", "A Very Long Album Title That Has to Wrap or Be Cut Short", 2024, 8, "0x7a5a24"),
          ("The Night Buses", "Last Stop", 2015, 40, "0x2f6b3f"), ("Ostinato Trio", "Études", 2010, 10, "0x4a4a52")]
WORDS = ["Undertow", "Glass", "Northbound", "Kites", "Salt", "Slow Morning", "Ferry", "Afterglow", "Static", "Home by Nine", "Orchard", "Lamplight"]


def clip(target, minutes, languages):
    """A long, small clip: one generated minute, repeated without encoding it again."""
    if target.exists():
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    seconds = minutes * 60
    subs = []
    for code in ("eng", "fre", "est"):
        sub = target.with_suffix(f".{code}.src.srt")
        sub.write_text("\n".join(
            f"{i + 1}\n{i // 720:02d}:{i // 12 % 60:02d}:{i * 5 % 60:02d},000 --> "
            f"{i // 720:02d}:{i // 12 % 60:02d}:{i * 5 % 60 + 4:02d},000\nSubtitle line {i + 1} ({code})\n"
            for i in range(seconds // 5)))
        subs.append(sub)
    inputs, maps = [], ["-map", "0:v"]
    for n in range(len(languages)):
        maps += ["-map", "0:a", f"-metadata:s:a:{n}", f"language={languages[n]}"]
    for n, (sub, code) in enumerate(zip(subs, ("eng", "fre", "est"))):
        inputs += ["-i", str(sub)]
        maps += ["-map", f"{n + 1}:s", f"-metadata:s:s:{n}", f"language={code}"]
    minute = target.with_name(f"{target.stem}-minute.mkv")
    flows.ffmpeg("-f", "lavfi", "-i", "testsrc2=size=640x360:rate=10:duration=60",
                 "-f", "lavfi", "-i", "sine=frequency=220:sample_rate=22050:duration=60",
                 "-c:v", "libx264", "-preset", "veryfast", "-crf", "38", "-g", "20", "-pix_fmt", "yuv420p",
                 "-c:a", "aac", "-ac", "1", "-b:a", "24k", str(minute))
    flows.ffmpeg("-stream_loop", str(minutes - 1), "-i", str(minute),
                 *inputs, *maps, "-c", "copy", str(target))
    return target


def link(source, target, age_days):
    """Hard links: a file's date is what Jellyfin takes as its arrival, so there is one copy for each age."""
    aged = source.with_name(f"{source.stem}-{age_days}{source.suffix}")
    if not aged.exists():
        shutil.copyfile(source, aged)
        then = time.time() - age_days * 86400
        os.utime(aged, (then, then))
    target.parent.mkdir(parents=True, exist_ok=True)
    os.link(aged, target)


def videos():
    clips = flows.STATE / "clips"
    film = clip(clips / "film.mkv", 95, ["eng", "jpn"])
    episode = clip(clips / "episode.mkv", 25, ["eng"])
    for index, (title, year) in enumerate(MOVIES):
        name = f"{title} ({year})"
        link(film, MEDIA / "movies" / name / f"{name}.mkv", index * 2 + 1)
    for index, (title, year, seasons) in enumerate(SHOWS):
        for season, count in seasons.items():
            for number in range(1, count + 1):
                stem = f"{title} S{season:02d}E{number:02d}"
                newest = season == max(seasons) and number > count - 2
                link(episode, MEDIA / "shows" / f"{title} ({year})" / f"Season {season:02d}" / f"{stem}.mkv",
                     1 if newest else 60 + index)


def songs():
    tones = flows.STATE / "tones"
    tones.mkdir(parents=True, exist_ok=True)
    for index, (artist, album, year, count, color) in enumerate(ALBUMS):
        folder = MUSIC / artist / album
        folder.mkdir(parents=True, exist_ok=True)
        flows.ffmpeg("-f", "lavfi", "-i", f"gradients=size=900x900:c0={color}:c1=0xe8e2d4:x0=0:y0=0:x1=900:y1=900:duration=1:rate=1",
                     "-frames:v", "1", "-q:v", "3", str(folder / "cover.jpg"))
        tone = tones / f"{index}.m4a"
        if not tone.exists():
            flows.ffmpeg("-f", "lavfi", "-i", f"sine=frequency={196 + 32 * index}:sample_rate=44100:duration=184", "-ac", "2", "-c:a", "aac", "-b:a", "64k", str(tone))
        for number in range(1, count + 1):
            name = WORDS[(number + index) % len(WORDS)] + (f" {number}" if number > len(WORDS) else "")
            flows.ffmpeg("-i", str(tone), "-c", "copy", "-metadata", f"title={name}", "-metadata", f"artist={artist}", "-metadata", f"album_artist={artist}",
                         "-metadata", f"album={album}", "-metadata", f"track={number}", "-metadata", f"date={year}", "-metadata", "genre=Indie", str(folder / f"{number:02d} {name}.m4a"))
        (folder / f"01 {WORDS[(1 + index) % len(WORDS)]}.lrc").write_text("".join(f"[{i * 6 // 60:02d}:{i * 6 % 60:02d}.00]A sung line, number {i + 1}\n" for i in range(28)))


def fetch(url, target):
    if target.exists():
        return
    if not os.environ.get("WALK_OFFLINE"):
        request = urllib.request.Request(url, headers={"User-Agent": "AppWalkSeed/1.0"})
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                target.write_bytes(response.read())
        except OSError as error:
            flows.log(f"{url}: {error}, a test page instead")
    if not target.exists():
        flows.ffmpeg("-f", "lavfi", "-i", "testsrc=size=900x1300:rate=1:duration=1", "-frames:v", "1", str(target))


def cbz(target, series, number, title, genres, author, summary, pages, age_days):
    target.parent.mkdir(parents=True, exist_ok=True)
    info = ('<?xml version="1.0" encoding="utf-8"?>\n<ComicInfo>'
            f"<Series>{series.replace('&', '&amp;')}</Series><Number>{number}</Number><Title>{title.replace('&', '&amp;')}</Title>"
            f"<Writer>{author}</Writer><Genre>{genres}</Genre><Summary>{summary}</Summary></ComicInfo>\n")
    with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as archive:
        archive.writestr("ComicInfo.xml", info)
        for page, image in enumerate(pages, 1):
            archive.write(image, f"{page:03d}.jpg")
    then = time.time() - age_days * 86400
    os.utime(target, (then, then))


def comics():
    pages = flows.STATE / "pages"
    pages.mkdir(parents=True, exist_ok=True)
    # Pepper&Carrot, by David Revoy, CC BY 4.0 (peppercarrot.com).
    comic = json.loads((ROOT / "pepper-carrot.json").read_text())
    jobs = [(url, pages / f"pc-{number}-{index}.jpg")
            for number, _, urls in comic["chapters"] for index, url in enumerate(urls)]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda job: fetch(*job), jobs))
    total = len(comic["chapters"])
    for position, (number, title, urls) in enumerate(comic["chapters"]):
        files = [pages / f"pc-{number}-{index}.jpg" for index in range(len(urls))]
        cbz(MANGAS / "Pepper&Carrot" / f"Chapter {number:03d}.cbz", "Pepper&Carrot", number, title,
            "Fantasy, Comedy", "David Revoy", "A young witch and her cat in the magical world of Hereva.",
            files, (total - position) * 5)
    # Homebrew's ffmpeg has no drawtext: the covers then go without their words.
    writes = b" drawtext " in subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True).stdout
    font = next((f for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                             "/System/Library/Fonts/Supplemental/Arial Bold.ttf") if Path(f).exists()), None)
    text = lambda value, size, y: f"drawtext=fontfile='{font}':text='{value}':fontcolor=white:fontsize={size}:x=(w-tw)/2:y={y}"
    for index, (series, count, genre, color) in enumerate(STRIPS):
        folder = MANGAS / series
        folder.mkdir(parents=True, exist_ok=True)
        words = series.split()
        lines = [text(word, 96, 300 + i * 120) for i, word in enumerate(words)]
        flows.ffmpeg("-f", "lavfi", "-i", f"gradients=size=720x1080:c0={color}:c1=0x0b0b10:x0=0:y0=0:x1=720:y1=1080:duration=1:rate=1",
                     "-vf", ",".join(lines) if writes else "null", "-frames:v", "1", "-q:v", "3", str(folder / "cover.jpg"))
        art = []
        for page in range(1, 9):
            image = pages / f"strip-{index}-{page}.jpg"
            flows.ffmpeg("-f", "lavfi", "-i", f"gradients=size=800x2400:c0={color}:c1=0xe8e2d4:seed={page * 7}:duration=1:rate=1",
                         "-vf", text(f"page {page}", 90, "h/2") if writes else "null", "-frames:v", "1", "-q:v", "5", str(image))
            art.append(image)
        for number in range(1, count + 1):
            cbz(folder / f"Chapter {number:03d}.cbz", series, number, f"Chapter {number}", genre, "Test Author",
                f"{series} is a generated series that fills the test library.", art, (count - number) * 7 * 0.6 + 0.2)


def set_data(item, token, user, **data):
    flows.jellyfin(f"/UserItems/{item}/UserData?userId={user}", "POST", data, token)


def ago(**delta):
    return (datetime.now(timezone.utc) - timedelta(**delta)).isoformat().replace("+00:00", "Z")


def seed():
    call = flows.jellyfin
    flows.wait_for("Jellyfin", lambda: flows.http("GET", flows.JELLYFIN + "/health", raw=True)[1] == b"Healthy")
    if not call("/System/Info/Public").get("StartupWizardCompleted"):
        call("/Startup/Configuration", "POST", {"ServerName": "Home server", "UICulture": "en-US",
                                               "MetadataCountryCode": "US", "PreferredMetadataLanguage": "en"})
        flows.wait_for("the startup user", lambda: call("/Startup/User"))
        call("/Startup/User", "POST", {"Name": USER, "Password": PASSWORD})
        call("/Startup/RemoteAccess", "POST", {"EnableRemoteAccess": True, "EnableAutomaticPortMapping": False})
        call("/Startup/Complete", "POST")
    login = call("/Users/AuthenticateByName", "POST", {"Username": USER, "Pw": PASSWORD})
    token, me = login["AccessToken"], login["User"]["Id"]
    for name in (SECOND_USER, THIRD_USER):
        call("/Users/New", "POST", {"Name": name, "Password": PASSWORD}, token)
    for name, kind, folder in (("Movies", "movies", f"{MEDIA_AT}/movies"), ("Shows", "tvshows", f"{MEDIA_AT}/shows"),
                               ("Music", "music", f"{MEDIA_AT}/music"),
                               ("Manhwa", "books", MANGAS_AT)):
        query = urllib.parse.urlencode({"name": name, "collectionType": kind, "refreshLibrary": "false"})
        # Adding a library can take a busy runner longer than the usual 30 seconds.
        flows.http("POST", flows.JELLYFIN + "/Library/VirtualFolders?" + query, {"LibraryOptions": {
            "PathInfos": [{"Path": folder}], "EnableRealtimeMonitor": False, "EnableInternetProviders": kind != "books",
            "EnableChapterImageExtraction": False, "ExtractChapterImagesDuringLibraryScan": False,
            "EnableTrickplayImageExtraction": False}},
            {"Authorization": f'{flows.AUTH}, Token="{token}"'}, timeout=180)
    call("/Library/Refresh", "POST", token=token)

    movies, episodes = len(MOVIES), sum(sum(seasons.values()) for _, _, seasons in SHOWS)

    def items(kinds, fields="ParentId"):
        return call(f"/Items?userId={me}&Recursive=true&IncludeItemTypes={kinds}&Fields={fields}&Limit=5000", token=token)["Items"]

    def scanned():
        tasks = call("/ScheduledTasks", token=token)
        scan = next(task for task in tasks if task["Key"] == "RefreshLibrary")
        found = items("Movie,Episode,Audio")
        flows.log(f"scan {scan['State']} {scan.get('CurrentProgressPercentage')}, {len(found)} videos")
        if scan["State"] != "Idle":
            return False
        if len(found) < movies + episodes + sum(album[3] for album in ALBUMS):
            # One failed request for a picture or a description ends a scan early: scan again for the rest.
            call("/Library/Refresh", "POST", token=token)
            return False
        return True

    flows.wait_for("the scan", scanned, attempts=150, delay=5)
    configuration = call(f"/Plugins/{flows.PLUGIN_ID}/Configuration", token=token)
    configuration.update({"CapabilitiesEnabled": True, "ManhwaEnabled": True, "HomeEnabled": True,
                          "ContinueWatchingEnabled": False,
                          "SeerrUrl": f"http://{HOST}:{flows.SEERR_PORT}" if SEERR else ""})
    call(f"/Plugins/{flows.PLUGIN_ID}/Configuration", "POST", configuration, token)

    # By folder, "Title (year)": TMDB may name a title differently.
    title = lambda path: Path(path).name.rsplit(" (", 1)[0]
    by_name = {title(item["Path"] if item["Type"] == "Series" else Path(item["Path"]).parent): item
               for item in items("Movie,Series", "Path")}
    flows.log("titles: " + ", ".join(sorted(by_name)))
    shows = {}
    for episode in items("Episode", "Path"):
        shows.setdefault(title(Path(episode["Path"]).parents[1]), {})[(episode.get("ParentIndexNumber"), episode.get("IndexNumber"))] = episode

    def watched(show, season, first, last, days):
        for number in range(first, last + 1):
            set_data(shows[show][(season, number)]["Id"], token, me, Played=True, PlayCount=1,
                     LastPlayedDate=ago(days=days, minutes=-number))

    def partly(item, fraction, **when):
        set_data(item["Id"], token, me, PlaybackPositionTicks=int(item["RunTimeTicks"] * fraction), LastPlayedDate=ago(**when))

    steps = [
        lambda: watched("The Beverly Hillbillies", 1, 1, 36, 20),
        lambda: watched("The Beverly Hillbillies", 2, 1, 7, 3),
        lambda: partly(shows["The Beverly Hillbillies"][(2, 8)], 0.35, hours=5),
        lambda: watched("Bonanza", 1, 1, 4, 9),
        lambda: watched("The Lucy Show", 1, 1, 28, 6),
        lambda: partly(shows["One Step Beyond"][(1, 3)], 0.7, days=2),
        lambda: partly(by_name["Night of the Living Dead"], 0.42, hours=26),
        lambda: partly(by_name["Metropolis"], 0.1, days=12),
        lambda: set_data(by_name["Sintel"]["Id"], token, me, Played=True, LastPlayedDate=ago(days=4)),
        lambda: set_data(by_name["The Lucy Show"]["Id"], token, me, IsFavorite=True),
        lambda: set_data(by_name["Charade"]["Id"], token, me, IsFavorite=True),
    ]
    for step in steps:
        try:
            step()
        except Exception as error:  # noqa: BLE001 - a title TMDB renamed must not stop the walk
            flows.log(f"skipped a watch state: {error!r}")

    plugin = lambda path: call("/adafin/v1" + path, token=token, base=flows.FRONT)
    flows.wait_for("the manhwa library", lambda: len(plugin("/manhwa/library")["series"]) == len(STRIPS) + 1, attempts=60)
    manhwa = {}
    for series in plugin("/manhwa/library")["series"]:
        chapters = sorted(plugin(f"/manhwa/series/{series['id']}")["chapters"], key=lambda chapter: float(chapter.get("number") or 0))
        manhwa[series["title"]] = {"id": series["id"], "chapters": [chapter["id"] for chapter in chapters]}
    flows.log("manhwa: " + ", ".join(f"{title} {len(entry['chapters'])}" for title, entry in manhwa.items()))
    for title, read, page, when in (("Pepper&Carrot", 11, 4, {"hours": 8}), ("The Long Tower", 97, 3, {"days": 1}),
                                    ("Office Moon", 16, None, {"days": 8})):
        chapters = manhwa[title]["chapters"]
        for index in range(read):
            set_data(chapters[index], token, me, Played=True, LastPlayedDate=ago(days=9, minutes=-index))
        if page:
            set_data(chapters[read], token, me, PlaybackPositionTicks=page * 10_000, LastPlayedDate=ago(**when))

    tracks = items("Audio")
    playlist = call("/Playlists", "POST", {"Name": "Evening walk", "Ids": [track["Id"] for track in tracks[::4]], "UserId": me, "MediaType": "Audio"}, token)["Id"]
    for track in tracks[:3]:
        set_data(track["Id"], token, me, IsFavorite=True)
    for track in tracks[5:12]:
        set_data(track["Id"], token, me, Played=True, PlayCount=4, LastPlayedDate=ago(hours=9))
    music = {"library": next(view["Id"] for view in call(f"/UserViews?userId={me}", token=token)["Items"] if view.get("CollectionType") == "music"),
             "albums": {item["Name"]: item["Id"] for item in items("MusicAlbum")},
             "artists": {item["Name"]: item["Id"] for item in call(f"/Artists/AlbumArtists?userId={me}", token=token)["Items"]}, "playlist": playlist}
    flows.log(f"music: {music}")

    state = {"music": music, "server": f"http://{HOST}:{flows.FRONT_PORT}", "user": USER, "password": PASSWORD, "secondUser": SECOND_USER,
             "movies": {name: item["Id"] for name, item in by_name.items() if item["Type"] == "Movie"},
             "shows": {name: item["Id"] for name, item in by_name.items() if item["Type"] == "Series"},
             "manhwa": manhwa, "token": token, "userId": me}
    flows.SERVER_FILE.write_text(json.dumps(state, indent=1))
    return state


def seerr():
    sys.path.insert(0, str(ROOT.parent))
    from suites.syncplay import seerr as api
    opener = api.new_session()
    api.wait_for_public(opener, flows.SEERR)
    api.login(opener, flows.SEERR, USER, PASSWORD, jellyfin=("jellyfin", 8096))
    api.enable_named(opener, flows.SEERR, ("Movies", "Shows"))
    api.request(opener, flows.SEERR, "/api/v1/settings/initialize", "POST")


def main():
    flows.ADMIN = USER
    if DOCKER:
        plugin = flows.build_plugin()
    flows.log("generating media")
    shutil.rmtree(MEDIA, ignore_errors=True)
    shutil.rmtree(flows.STATE / "manhwa", ignore_errors=True)
    videos()
    songs()
    comics()
    if DOCKER:
        flows.compose("down", "--volumes", "--remove-orphans")
        flows.compose("create", "--quiet-pull", *os.environ.get("WALK_SERVICES", "").split())
        flows.compose("cp", str(plugin), "jellyfin:/config/")
        flows.compose("up", "--detach", *os.environ.get("WALK_SERVICES", "").split())
    seed()
    if SEERR:
        seerr()
    flows.log("ready")


if __name__ == "__main__":
    main()
