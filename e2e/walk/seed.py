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
MEDIA_AT = "/media" if DOCKER else str(MEDIA)
MANGAS_AT = "/manhwa/mangas" if DOCKER else str(MANGAS)
USER, PASSWORD = "alex", flows.PASSWORD
SECOND_USER = "sam"

MOVIES = [("Big Buck Bunny", 2008), ("Sintel", 2010)]
SHOWS = [("The Beverly Hillbillies", 1962, {1: 8, 2: 3})]
STRIPS = [("Office Moon", 18, "Romance", "0x1f5f74")]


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


def subtitles(target, seconds, words):
    target.write_text("\n".join(
        f"{i + 1}\n00:{i // 12:02d}:{i * 5 % 60:02d},000 --> 00:{i // 12:02d}:{i * 5 % 60 + 4:02d},500\n{words[i % len(words)]}\n"
        for i in range(seconds // 5)))
    return target


def videos():
    """One real film (Big Buck Bunny, CC BY 3.0, Blender Foundation), and episodes cut from it that open on white."""
    clips = flows.STATE / "clips"
    clips.mkdir(parents=True, exist_ok=True)
    source = clips / "bbb.mov"
    if not source.exists():
        for address in ("https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4",
                        "https://media.w3.org/2010/05/bunny/movie.mp4",
                        "https://upload.wikimedia.org/wikipedia/commons/transcoded/c/c0/Big_Buck_Bunny_4K.webm/Big_Buck_Bunny_4K.webm.480p.vp9.webm",
                        "https://download.blender.org/demo/movies/BBB/bbb_sunflower_1080p_30fps_normal.mp4"):
            done = subprocess.run(["curl", "-fsSL", "-A", "Mozilla/5.0", "--retry", "2", "--max-time", "240", "-o", str(source), address])
            size = source.stat().st_size if source.exists() else 0
            flows.log(f"{address}: {done.returncode}, {size} bytes")
            if done.returncode == 0 and size > 20_000_000:
                break
        else:
            raise SystemExit("Traceback: no film")
    eng = subtitles(clips / "eng.srt", 595, ["The meadow is quiet this morning.", "Someone has been here\nbefore us.", "Wait. Did you hear that?"])
    fre = subtitles(clips / "fre.srt", 595, ["La prairie est calme ce matin."])
    chapters = clips / "chapters.txt"
    names = [("The burrow", 0), ("A butterfly", 95), ("Three troublemakers", 180), ("The plan", 300), ("The trap", 420), ("Credits", 510)]
    ends = [start for _, start in names[1:]] + [595]
    chapters.write_text(";FFMETADATA1\n" + "".join(
        f"[CHAPTER]\nTIMEBASE=1/1\nSTART={start}\nEND={end}\ntitle={name}\n" for (name, start), end in zip(names, ends)))
    film, episode = clips / "film.mkv", clips / "episode.mkv"
    tracks = ["-metadata:s:a:0", "language=eng", "-metadata:s:s:0", "language=eng", "-metadata:s:s:1", "language=fre"]
    flows.ffmpeg("-i", str(source), "-i", str(eng), "-i", str(fre), "-i", str(chapters), "-map", "0:v:0", "-map", "0:a:0", "-map", "0:a:0",
                 "-map", "1:s", "-map", "2:s", "-map_chapters", "3", "-vf", "scale=1280:720", "-c:v", "libx264", "-preset", "ultrafast", "-g", "48", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "2", *tracks,
                 "-metadata:s:a:1", "language=jpn", str(film))
    flows.ffmpeg("-f", "lavfi", "-i", "color=white:size=1280x720:rate=24:duration=60", "-ss", "60", "-t", "240", "-i", str(source),
                 "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-i", str(eng), "-i", str(fre),
                 "-filter_complex", "[1:v]scale=1280:720,setsar=1,fps=24[b];[0:v]setsar=1[a];[a][b]concat=n=2:v=1[v]",
                 "-map", "[v]", "-map", "2:a", "-map", "3:s", "-map", "4:s", "-t", "300", "-c:v", "libx264", "-preset", "veryfast", "-g", "48",
                 "-pix_fmt", "yuv420p", "-c:a", "aac", *tracks, str(episode))
    for index, (title, year) in enumerate(MOVIES):
        name = f"{title} ({year})"
        link(film, MEDIA / "movies" / name / f"{name}.mkv", index * 2 + 1)
    for title, year, seasons in SHOWS:
        for season, count in seasons.items():
            for number in range(1, count + 1):
                stem = f"{title} S{season:02d}E{number:02d}"
                link(episode, MEDIA / "shows" / f"{title} ({year})" / f"Season {season:02d}" / f"{stem}.mkv", 60)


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
    call("/Users/New", "POST", {"Name": SECOND_USER, "Password": PASSWORD}, token)
    for name, kind, folder in (("Movies", "movies", f"{MEDIA_AT}/movies"), ("Shows", "tvshows", f"{MEDIA_AT}/shows"),
                               ("Manhwa", "books", MANGAS_AT)):
        query = urllib.parse.urlencode({"name": name, "collectionType": kind, "refreshLibrary": "false"})
        call("/Library/VirtualFolders?" + query, "POST", {"LibraryOptions": {
            "PathInfos": [{"Path": folder}], "EnableRealtimeMonitor": False, "EnableInternetProviders": kind != "books",
            "EnableChapterImageExtraction": False, "ExtractChapterImagesDuringLibraryScan": False,
            "EnableTrickplayImageExtraction": True, "ExtractTrickplayImagesDuringLibraryScan": True}}, token)
    call("/Library/Refresh", "POST", token=token)

    movies, episodes = len(MOVIES), sum(sum(seasons.values()) for _, _, seasons in SHOWS)

    def items(kinds, fields="ParentId"):
        return call(f"/Items?userId={me}&Recursive=true&IncludeItemTypes={kinds}&Fields={fields}&Limit=5000", token=token)["Items"]

    def scanned():
        tasks = call("/ScheduledTasks", token=token)
        scan = next(task for task in tasks if task["Key"] == "RefreshLibrary")
        found = items("Movie,Episode")
        flows.log(f"scan {scan['State']} {scan.get('CurrentProgressPercentage')}, {len(found)} videos")
        return len(found) >= movies + episodes and scan["State"] == "Idle"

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
        lambda: watched("The Beverly Hillbillies", 1, 1, 3, 20),
        lambda: watched("The Beverly Hillbillies", 2, 1, 7, 3),
        lambda: partly(shows["The Beverly Hillbillies"][(1, 5)], 0.35, hours=5),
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
    for title, read, page, when in (("Office Moon", 16, None, {"days": 8}),):
        chapters = manhwa[title]["chapters"]
        for index in range(min(read, len(chapters))):
            set_data(chapters[index], token, me, Played=True, LastPlayedDate=ago(days=9, minutes=-index))
        if page:
            set_data(chapters[read], token, me, PlaybackPositionTicks=page * 10_000, LastPlayedDate=ago(**when))

    state = {"server": f"http://{HOST}:{flows.FRONT_PORT}", "user": USER, "password": PASSWORD, "secondUser": SECOND_USER,
             "movies": {name: item["Id"] for name, item in by_name.items() if item["Type"] == "Movie"},
             "shows": {name: item["Id"] for name, item in by_name.items() if item["Type"] == "Series"},
             "episodes": {f"{season}x{number}": item["Id"] for (season, number), item in shows["The Beverly Hillbillies"].items()},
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
