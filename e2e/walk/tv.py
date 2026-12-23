#!/usr/bin/env python3
"""Walk the TV app on a running Android TV emulator with the remote's keys, and take pictures.

Nothing is asserted. After each move the log says which element holds the focus, so a lost focus
shows. The server and its titles come from seed.py.
usage: tv.py <output folder> [area ...]
"""

import html
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent
APP = "com.kvaus.adafin"
out = Path(sys.argv[1]).resolve()
state = json.loads((ROOT.parent / "flows" / ".state" / "server.json").read_text())
KEYS = {"up": 19, "down": 20, "left": 21, "right": 22, "ok": 23, "back": 4, "home": 3, "playpause": 85, "play": 126,
        "pause": 127, "forward": 90, "rewind": 89, "enter": 66, "next": 87}
area_name, shot_number = "", 0

movie = lambda name: state["movies"].get(name, "missing")
show = lambda name: state["shows"].get(name, "missing")


def adb(*args, timeout=60):
    try:
        return subprocess.run(["adb", *args], capture_output=True, timeout=timeout, check=False).stdout
    except subprocess.TimeoutExpired:
        print(f"timed out: {args}", flush=True)
        return b""


def shell(command):
    return adb("shell", command).decode(errors="ignore")


def say(text):
    print(f"[{area_name}] {text}", flush=True)


def snap(name, wait=0.0):
    global shot_number
    time.sleep(wait)
    shot_number += 1
    (out / f"{area_name}-{shot_number:02d}-{name}.png").write_bytes(adb("exec-out", "screencap", "-p"))


def nodes():
    """Everything on screen as (label, focused, bounds, id); empty when the page never settles."""
    shell("rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml")
    found = []
    xml = adb("exec-out", "cat", "/sdcard/ui.xml").decode(errors="ignore")
    for node in re.findall(r"<node [^>]*>", xml):
        part = lambda key: html.unescape((re.search(rf' {key}="([^"]*)"', node) or [None, ""])[1])
        box = [int(n) for n in re.findall(r"\d+", part("bounds"))]
        found.append((" ".join(filter(None, (part("text"), part("content-desc")))).strip(), part("focused") == "true", box, part("resource-id")))
    return found


def focus():
    """What holds the focus: its own label, or the words drawn inside its box."""
    page = nodes()
    if not page:
        return "(page busy)"
    for label, focused, box, ident in page:
        if focused and len(box) == 4:
            inside = [t for t, _, b, _ in page if t and len(b) == 4 and b[0] >= box[0] - 4 and b[1] >= box[1] - 4 and b[2] <= box[2] + 4 and b[3] <= box[3] + 4]
            return f"{label or ' | '.join(dict.fromkeys(inside))[:90] or '(no words)'} {ident} {box}"
    return "NOTHING FOCUSED"


def key(*names, told=False, pause=0.45):
    for name in names:
        adb("shell", "input", "keyevent", str(KEYS[name]))
        time.sleep(pause)
    if told:
        time.sleep(0.4)
        say(f"{' '.join(names)} -> {focus()}")


def hold(name, seconds):
    """A long press, as often as it fits: the shell cannot keep a key down on this image."""
    end = time.time() + seconds
    while time.time() < end:
        said = shell(f"input keyevent --longpress {KEYS[name]} 2>&1").strip()
        if said:
            say(f"hold: {said[:300]}")


def type_(text):
    shell(f"input text '{text}'")
    time.sleep(0.8)


def seen(pattern, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        if any(re.search(pattern, label) for label, *_ in nodes()):
            return True
        time.sleep(1)
    say(f"never saw {pattern}")
    return False


def start(fresh=False):
    if fresh:
        shell(f"pm clear {APP}")
    shell(f"am force-stop {APP}")
    shell(f"monkey -p {APP} -c android.intent.category.LEANBACK_LAUNCHER 1")
    time.sleep(9)


def link(path, wait=6):
    shell(f"am start -a android.intent.action.VIEW -d '{'adafin://' + path}' {APP}")
    time.sleep(wait)


def open_page(path, wait=6):
    start()
    link(path, wait)


def go(direction, pattern, most=10):
    """Along until something with these words holds the focus."""
    for _ in range(most):
        held = focus()
        if re.search(pattern, held):
            return True
        key(direction, pause=0.3)
    say(f"never reached {pattern}: {focus()}")
    return False


def tab(name):
    """Up to the bar, then along it to a tab."""
    if APP not in shell("dumpsys window | grep mCurrentFocus"):
        say("Another app is in front: " + shell("dumpsys window | grep mCurrentFocus").strip())
        start()
    for _ in range(12):
        page = nodes()
        held = next((ident or label for label, focused, _, ident in page if focused), "")
        if "tv-nav" in held:
            break
        key("up")
    key("left", "left", "left", "left", "left", "left", pause=0.3)
    say(f"bar's start: {focus()}")
    for _ in range(7):
        held = next((ident + label for label, focused, _, ident in nodes() if focused), "")
        if name.lower() in held.lower():
            break
        key("right")
    key("ok")
    time.sleep(3)
    say(f"tab {name}: {focus()}")


def area_signin():
    start(fresh=True)
    snap("start", 4)
    say(focus())
    key("ok", told=True)
    snap("add-server", 1)
    key("ok", told=True)
    snap("add-server-keyboard", 1.5)
    key("back", told=True)
    key("down", told=True)
    key("right", told=True)
    key("ok", told=True)
    snap("add-server-headers", 1)
    shell(f"am force-stop {APP}")
    query = urllib.parse.urlencode({"apiUrl": state["server"]})
    link(f"login?{query}", 14)
    snap("log-in")
    say(focus())
    key("ok")
    type_(state["user"])
    key("back", "down", told=True)
    key("ok")
    type_(state["password"])
    snap("typed", 0.5)
    key("back", "down", told=True)
    key("ok", "down", told=True)
    snap("form-done", 0.5)
    key("right", told=True)
    go("left", r"^Log in +\[")
    key("ok", told=True)
    snap("protect", 1.5)
    key("down", told=True)
    key("ok", told=True)
    snap("choose-pin", 1)
    key("ok", "ok", "ok", "ok", told=True)
    snap("pin-chosen", 0.5)
    key("ok")
    snap("signed-in", 14)
    say(focus())
    if any("tv-nav" in ident for *_, ident in nodes()):
        return
    say("The form did not sign in; trying a link.")
    query = urllib.parse.urlencode({"apiUrl": state["server"], "username": state["user"], "password": state["password"]})
    shell(f"am force-stop {APP}")
    link(f"login?{query}", 16)
    snap("after")
    if not any("tv-nav" in ident for *_, ident in nodes()):
        sys.exit("The walk could not sign in, so it stops here.")


def area_home():
    start()
    snap("top", 4)
    say(focus())
    for index in range(4):
        key("right", told=True)
    snap("along", 2)
    for index in range(6):
        key("down", told=True)
        snap(f"row-{index + 1}", 1.2)
    key("right", "right", "right", told=True)
    snap("row-along", 1)
    for index in range(7):
        key("up", told=True)
        if index in (0, 4):
            snap(f"up-{index + 1}", 0.6)
    snap("back-up", 1)
    key("down", "down", "down", told=True)
    snap("down-again", 1)
    key("back", told=True)
    snap("back-to-bar", 1)


def area_place():
    """Open a title from each row of Home and come back: is Home where it was, with the card in focus?"""
    start()
    for row in range(1, 7):
        key("down", told=True)
        key("right", "right", told=True)
        snap(f"row-{row}-before", 1)
        before = focus()
        key("ok")
        time.sleep(4)
        key("back")
        snap(f"row-{row}-first", 0.3)
        time.sleep(2)
        snap(f"row-{row}-after")
        after = focus()
        say(f"row {row}: {'SAME PLACE' if after == before else 'MOVED'}: {before} / {after}")
    key("back", told=True)
    snap("back-to-bar", 1)


def area_seasons():
    open_page(f"series/{show('Bonanza')}")
    key("down", told=True)
    for index in range(2):
        key("right", told=True)
        snap(f"passing-{index + 1}")
        snap(f"season-{index + 1}", 2.5)
    key("down", told=True)
    snap("episode", 1)
    key("up", told=True)


def area_tabs():
    start()
    for name in ("search", "favorites", "libraries", "settings", "home"):
        tab(name)
        snap(name, 1)
        key("down", told=True)
        snap(f"{name}-inside", 0.8)


def area_library():
    start()
    tab("libraries")
    key("down", told=True)
    snap("libraries", 1)
    key("ok", told=True)
    snap("grid", 5)
    say(focus())
    key("ok")
    time.sleep(4)
    key("back")
    snap("grid-after-title", 2)
    say(focus())
    key("down", "right", "right", told=True)
    snap("grid-along", 1)
    key("up", "up", "up", told=True)
    for index, words in enumerate(("Sort", "Filter", "A.Z")):
        if not go("right", words, 5):
            continue
        key("ok", told=True)
        snap(f"sheet-{index + 1}", 1.5)
        key("down", "down", told=True)
        key("back", told=True)
    snap("sheet-closed", 1)
    key("back", told=True)
    snap("back", 1)


def area_show():
    open_page(f"series/{show('The Beverly Hillbillies')}")
    snap("top", 3)
    say(focus())
    for index in range(7):
        key("down", told=True)
        snap(f"down-{index + 1}", 1)
    for _ in range(8):
        key("up", told=True)
    for _ in range(4):
        key("right", told=True)
    snap("buttons-end", 0.5)


def area_film():
    open_page(f"items/page?id={movie('Night of the Living Dead')}")
    snap("top", 3)
    say(focus())
    for _ in range(4):
        key("right", told=True)
    snap("buttons-end", 0.5)
    for index in range(6):
        key("down", told=True)
        snap(f"down-{index + 1}", 1)
    key("back", told=True)
    snap("after-back", 2)
    open_page(f"items/page?id={state['episode']}")
    snap("episode", 3)
    say(focus())


def play_from_page(path):
    open_page(path)
    key("ok")
    time.sleep(12)


def area_player():
    play_from_page(f"items/page?id={movie('Night of the Living Dead')}")
    snap("playing")
    say(focus())
    key("ok")
    snap("paused", 1)
    say(focus())
    key("right", "right", "right", told=True)
    snap("bar-seek", 0.2)
    time.sleep(3)
    key("down", told=True)
    snap("actions", 0.5)
    key("right", "right", "right", "right", told=True)
    key("ok", told=True)
    snap("more", 1.5)
    for _ in range(4):
        key("down", told=True)
    key("up", "up", told=True)
    key("ok", told=True)
    snap("more-page", 1)
    key("back", told=True)
    key("back", told=True)
    snap("more-closed", 1)
    key("left", told=True)
    key("ok", told=True)
    snap("tracks", 1.5)
    key("down", "down", "down", "down", "down", "down", "down", "down", told=True)
    snap("tracks-end", 0.5)
    key("ok", told=True)
    snap("subtitle-style", 2)
    key("back", told=True)
    snap("subtitle-style-closed", 1)
    key("up", told=True)
    key("ok")
    time.sleep(7)
    snap("hidden")
    key("right", pause=0.2)
    key("right", pause=0.2)
    snap("seek-hidden")
    time.sleep(4)
    say(shell("input 2>&1 | grep -A3 longpress").strip()[:400])
    hold("right", 3)
    say(focus())
    snap("seek-held")
    time.sleep(4)
    key("up", pause=0.5)
    snap("controls-playing", 0.5)
    say(focus())
    key("back", pause=1)
    snap("back-hides", 0.5)
    say(focus())
    key("back")
    snap("back-leaves", 2.5)
    say(focus())


def area_playerseries():
    play_from_page(f"items/page?id={state['episode']}")
    key("ok")
    snap("episode-paused", 1)
    key("down", told=True)
    key("ok", told=True)
    snap("episodes", 4)
    say(focus())
    key("down", told=True)
    key("down", told=True)
    snap("episodes-down", 0.5)
    key("left", told=True)
    key("down", "ok", told=True)
    snap("other-season", 3)
    key("right", told=True)
    key("ok")
    snap("picked", 14)
    say(focus())
    # To the last seconds, where the next episode is offered.
    key("up")
    for _ in range(10):
        hold("right", 12)
    for i in range(12):
        snap(f"next-card-{i}", 2)
    snap("next-by-itself", 6)
    say(focus())
    key("back", "back")
    snap("left", 2)
    say(focus())


def area_search():
    start()
    tab("search")
    snap("start", 2)
    key("down", "ok", told=True)
    snap("keyboard", 1)
    type_("night")
    key("enter")
    snap("typed", 4)
    for _ in range(4):
        key("down", told=True)
    snap("results", 1)
    key("up", "up", "up", "up", told=True)
    if go("right", "Sort by|Best match", 3):
        key("ok")
        snap("sort", 1.5)
        key("down", "ok", told=True)
        snap("sorted", 2)
        say(focus())
        key("down", told=True)
        snap("sorted-down", 1)
    start()
    tab("search")
    key("down", "ok", told=True)
    type_("severance")
    key("enter")
    snap("not-in-library", 7)
    key("down", told=True)
    snap("not-in-library-down", 1)
    start()
    tab("search")
    key("down", "ok", told=True)
    type_("qqzzxx")
    key("enter")
    snap("nothing", 7)


def area_requests():
    start()
    tab("search")
    snap("discover", 6)
    key("down", told=True)
    for index in range(4):
        key("down", told=True)
        snap(f"discover-{index + 1}", 1.5)
    key("right", "right", told=True)
    key("ok", told=True)
    snap("title", 6)
    say(focus())
    for index in range(4):
        key("down", told=True)
        snap(f"title-{index + 1}", 1)
    key("up", "up", "up", "up", "up", told=True)
    key("ok", told=True)
    snap("ask", 2)
    key("down", "down", told=True)
    snap("ask-down", 1)
    key("back", told=True)
    snap("ask-closed", 1)
    start()
    tab("search")
    key("down", "ok", told=True)
    type_("severance")
    key("enter")
    snap("found", 7)
    key("down", told=True)
    key("ok", told=True)
    snap("show", 6)
    key("down", told=True)
    snap("show-seasons", 1)
    key("up", "ok", told=True)
    snap("show-ask", 2)
    key("down", "down", told=True)
    key("ok", told=True)
    snap("show-ask-page", 1.5)


def area_settings():
    start()
    tab("settings")
    key("down", told=True)
    for index in range(5):
        snap(f"section-{index + 1}", 0.7)
        key("down", told=True)
    key("ok", told=True)
    for index, name in enumerate(("home", "player", "languages", "server")):
        if index:
            key("down", told=True)
        key("ok", told=True)
        snap(f"advanced-{name}", 2)
        say(f"{name} page: {focus()}")
        for _ in range(5):
            key("down", told=True)
        snap(f"advanced-{name}-down", 0.7)
        key("back", told=True)
        snap(f"advanced-{name}-back", 1.5)
        say(f"back from {name}: {focus()}")
    go("left", "^Advanced", 4)
    go("up", "^Playback", 6)
    key("ok", told=True)
    go("down", "^Skip intros", 5)
    key("ok")
    snap("skip-choice", 1.5)
    key("up", "ok", told=True)
    snap("skip-chosen", 1.5)
    say(focus())


def tv_rows(when):
    for table in ("channel", "preview_program", "watch_next_program"):
        rows = shell(f"content query --uri content://android.media.tv/{table} 2>&1")
        say(f"{when}: {table}\n{rows[:6000]}")
    say(shell("logcat -d -s TvRecommendations:V | tail -40"))


def to_play_next(name):
    """The TV's home screen, on the first title of its Play Next row."""
    key("back")
    key("home", "home")
    time.sleep(5)
    for _ in range(5):
        held = focus()
        if "program_root" in held:
            break
        if "Dismiss" in held or "Go to Shop" in held:
            key("right", "ok")
        key("down")
    snap(name, 1)
    say(f"{name}: {focus()}")


def row_log():
    say(shell("logcat -d -s TvRecommendations:V | grep -E 'watch next|clear' | tail -4"))


def area_native():
    """The TV's own row: its order, a title taken off it for good, and one opened from it."""
    play_from_page(f"items/page?id={movie('Night of the Living Dead')}")
    say(shell("logcat -d -s NativePlayerSession:V | tail -3"))
    time.sleep(25)
    key("back", "back", "back")
    start()
    time.sleep(4)
    to_play_next("play-next")
    hold("ok", 0.5)
    snap("title-menu", 1.5)
    for label, *_ in nodes():
        if re.search("(?i)remove|hide|play next|open", label):
            say(f"menu: {label[:80]}")
    if go("down", "(?i)remove|hide", 5):
        key("ok", told=True)
    snap("taken-off", 2)
    start()
    time.sleep(6)
    row_log()
    to_play_next("still-off-after-a-start")
    key("ok")
    snap("opened-from-row", 14)
    say(focus())
    key("back", "back", "back")
    play_from_page(f"items/page?id={movie('Night of the Living Dead')}")
    time.sleep(25)
    key("back", "back", "back")
    start()
    time.sleep(6)
    row_log()
    to_play_next("back-once-played-again")
    start()
    tab("settings")
    key("down", told=True)
    go("down", "^Advanced", 8)
    key("ok", "down", "ok")
    time.sleep(2)
    go("down", "^Match", 14)
    snap("refresh-setting", 0.5)


def version_row(when):
    start()
    tab("settings")
    key("down", told=True)
    go("down", "^Advanced", 8)
    key("ok")
    time.sleep(1)
    go("down", "^Account & server", 6)
    key("ok")
    time.sleep(2)
    for _ in range(12):
        key("down", pause=0.3)
    for label, *_ in nodes():
        if re.search(r"^Version|\d+\.\d+\.\d+", label):
            say(f"{when}: {label}")
    snap(when, 0.5)


def area_update():
    """An update from the tv channel: fetched on one start, running from the next."""
    version_row("version-first")
    time.sleep(60)
    version_row("version-after-a-restart")
    say(shell("logcat -d | grep -iE 'dev.expo.updates|update (downloaded|check)' | tail -30")[:5000])


def api(path, method="GET", body=None):
    request = urllib.request.Request(state["server"].replace("10.0.2.2", "127.0.0.1") + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Authorization": f'MediaBrowser Client="Walk", Device="walk", DeviceId="walk", Version="1", Token="{state["token"]}"',
                                              "Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=20) as answer:
        said = answer.read()
    return json.loads(said) if said else None


def tv_session():
    return next((s for s in api(f"/Sessions?controllableByUserId={state['userId']}") if s.get("NowPlayingItem")), None)


def area_remote():
    """What the phone's remote sends, sent from here while the TV plays."""
    play_from_page(f"items/page?id={movie('Night of the Living Dead')}")
    time.sleep(12)
    session = tv_session()
    if not session:
        say("no playing session: " + json.dumps([(s.get("Client"), s.get("DeviceName"), s.get("NowPlayingItem") is not None) for s in api("/Sessions")]))
        return
    say(f"client {session['Client']} {session['ApplicationVersion']}, takes {session.get('SupportedCommands')}, remote {session.get('SupportsRemoteControl')}")
    streams = [(m["Index"], m["Type"], m.get("Language")) for m in session["NowPlayingItem"].get("MediaStreams", [])]
    say(f"streams {streams}")

    def told(what, wait=5):
        time.sleep(wait)
        play = (tv_session() or {}).get("PlayState", {})
        say(f"{what}: paused {play.get('IsPaused')}, at {play.get('PositionTicks', 0) // 10_000_000} s, "
            f"audio {play.get('AudioStreamIndex')}, subtitles {play.get('SubtitleStreamIndex')}")
        snap(what)

    base = f"/Sessions/{session['Id']}"
    told("before", 0)
    api(f"{base}/Playing/Seek?seekPositionTicks={120 * 10_000_000}", "POST")
    told("skipped-to-120")
    for kind in ("Subtitle", "Audio"):
        picks = [index for index, stream, _ in streams if stream == kind]
        for index in (picks[-1:] + ([-1] if kind == "Subtitle" else [])):
            api(f"{base}/Command", "POST", {"Name": f"Set{kind}StreamIndex", "Arguments": {"Index": str(index)}})
            told(f"{kind.lower()}-{index}", 7)
    api(f"{base}/Playing/Pause", "POST")
    told("paused")
    api(f"{base}/Playing/Unpause", "POST")
    told("playing-again")
    api(f"{base}/Playing/Stop", "POST")
    time.sleep(5)
    snap("stopped")
    say(f"after stop: {focus()}")


def area_usual():
    """An account that always wants English subtitles: what Play on Home and the next episode start with."""
    user = api(f"/Users/{state['userId']}")
    config = {**user["Configuration"], "SubtitleMode": "Always", "SubtitleLanguagePreference": "eng"}
    api(f"/Users/Configuration?userId={state['userId']}", "POST", config)
    film = movie("Night of the Living Dead")

    def begun(what):
        time.sleep(12)
        session = tv_session()
        if not session:
            say(f"{what}: nothing plays; {focus()}")
        else:
            item, play = session["NowPlayingItem"], session["PlayState"]
            streams = [(m["Index"], m.get("Language")) for m in item.get("MediaStreams", []) if m["Type"] == "Subtitle"]
            say(f"{what}: {item['Name']}, audio {play.get('AudioStreamIndex')}, subtitles {play.get('SubtitleStreamIndex')} of {streams}")
        snap(what)
        key("down")
        snap(what + "-bar", 0.5)

    for name, item in (("film", film), ("episode", state["episode"])):
        for other in (film, state["episode"]):
            api(f"/UserItems/{other}/UserData?userId={state['userId']}", "POST",
                {"PlaybackPositionTicks": 900_000_000 if other == item else 0, "Played": False,
                 "LastPlayedDate": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
        start()
        time.sleep(4)
        snap(f"home-{name}")
        say(focus())
        key("ok")
        begun(f"from-home-{name}")
        key("right" if name == "episode" else "left", told=True)
        key("ok")
        snap(f"tracks-{name}", 1.5)
        key("back", "back")
        if name == "episode":
            session = tv_session()
            if session:
                api(f"/Sessions/{session['Id']}/Playing/NextTrack", "POST")
                begun("next-episode")
        key("back", "back", "back")


def area_converted():
    """A film the server has to convert, played from Home: the asked-for tracks, and what is really in it."""
    film = movie("Night of the Living Dead")
    user = api(f"/Users/{state['userId']}")
    api(f"/Users/Configuration?userId={state['userId']}", "POST",
        {**user["Configuration"], "SubtitleMode": "Always", "SubtitleLanguagePreference": "fra", "AudioLanguagePreference": "jpn", "PlayDefaultAudioTrack": False})
    api(f"/Users/{state['userId']}/Policy", "POST", {**user["Policy"], "RemoteClientBitrateLimit": 300_000})
    limits = api("/System/Configuration")
    api("/System/Configuration", "POST", {**limits, "RemoteClientBitrateLimit": 300_000})
    api(f"/UserItems/{film}/UserData?userId={state['userId']}", "POST",
        {"PlaybackPositionTicks": 900_000_000, "Played": False, "LastPlayedDate": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
    start()
    time.sleep(4)
    # Quality 250 Kb/s, from the player's own menu, reopens it converted.
    key("ok")
    time.sleep(15)
    for what in ("direct", "converted"):
        session = tv_session() or {}
        play = session.get("PlayState", {})
        info = session.get("TranscodingInfo") or {}
        say(f"{what}: {play.get('PlayMethod')}, audio {play.get('AudioStreamIndex')}, subtitles {play.get('SubtitleStreamIndex')}, "
            f"converting {info.get('VideoCodec')} {info.get('AudioCodec')} {info.get('TranscodeReasons')}")
        snap(what)
        if what == "direct":
            key("down", "down")
            go("right", "^More")
            key("ok")
            time.sleep(1)
            go("down", "^Quality")
            key("ok")
            time.sleep(1)
            go("down", "^250")
            key("ok")
            time.sleep(25)
    say(shell("logcat -d | grep -iE 'ExoPlayerView|ReactNativeJS' | tail -15")[:3000])
    key("back", "back", "back")


def area_cut():
    """The network goes while a film plays, and comes back."""
    play_from_page(f"items/page?id={movie('Night of the Living Dead')}")
    shell("svc wifi disable; svc data disable; cmd connectivity airplane-mode enable")
    for index in range(8):
        time.sleep(15)
        snap(f"without-{(index + 1) * 15}s")
        say(focus())
    shell("cmd connectivity airplane-mode disable; svc wifi enable; svc data enable")
    time.sleep(25)
    snap("with-again")
    say(focus())
    key("ok")
    time.sleep(15)
    snap("after-ok")
    session = tv_session()
    say(f"plays again: {bool(session)} {(session or {}).get('PlayState', {}).get('PositionTicks', 0) // 10_000_000} s")


def area_skips():
    """A skip with the controls hidden, many times: where is the subtitle in the first pictures?"""
    play_from_page(f"items/page?id={movie('Night of the Living Dead')}")
    time.sleep(5)
    for index in range(10):
        key("left" if index % 3 == 2 else "right", pause=0)
        snap(f"skip-{index + 1}a")
        snap(f"skip-{index + 1}b", 0.3)
        time.sleep(6)


def choose_from(path, button, row, name):
    """A page's button, a row of its panel, and the page that row opens."""
    open_page(path)
    go("right", button)
    key("ok")
    time.sleep(2)
    go("down", row, 14)
    snap(f"{name}-menu", 0.5)
    key("ok")
    snap(f"{name}-opened", 5)
    say(f"{name}: {focus()}")
    key("back")
    time.sleep(3)
    snap(f"{name}-back")
    say(f"{name} back: {focus()}")


def area_menus():
    film = f"items/page?id={movie('Night of the Living Dead')}"
    choose_from(film, "^Audio", "Search subtitles", "search-subtitles")
    choose_from(film, "^More", "Watch together", "watch-together")
    choose_from(f"items/page?id={state['episode']}", "^More", "Go to show", "go-to-show")


def rows_of(what):
    """Every row of the panel on screen."""
    say(f"{what}: " + " / ".join(label for label, *_ in nodes() if label)[:900])


def more_of(path, name):
    open_page(path)
    snap(name, 2)
    say(f"{name}: {focus()}")
    for _ in range(6):
        key("right", told=True)
        if re.search("^More", focus()):
            break
    snap(f"{name}-buttons", 0.5)
    key("ok")
    snap(f"{name}-more", 2.5)
    rows_of(f"{name} more")
    say(f"in the panel: {focus()}")
    key("back")
    time.sleep(2)
    say(f"closed: {focus()}")


def area_simple():
    """The panels with fewer rows, and what holds the focus before and after them."""
    more_of(f"series/{show('The Beverly Hillbillies')}", "show")
    more_of(f"items/page?id={movie('Night of the Living Dead')}", "film")
    more_of(f"items/page?id={state['episode']}", "episode")


def player_more(name):
    play_from_page(f"items/page?id={movie('Night of the Living Dead')}")
    key("ok")
    key("down", told=True)
    snap(f"{name}-bar", 0.5)
    if go("right", "^More", 6):
        key("ok")
        snap(f"{name}-more", 2)
        rows_of(f"{name} player more")
        say(f"in the panel: {focus()}")
        key("down", "down", "down", "down", "down", "down", told=True)
        snap(f"{name}-more-end", 0.5)
    key("back")
    time.sleep(1)
    say(f"closed: {focus()}")
    key("back", "back")


def area_simpleplayer():
    player_more("off")


def area_sorts():
    start()
    tab("libraries")
    key("down", "ok")
    snap("grid", 6)
    say(focus())
    key("up", "up", told=True)
    rows_of("library")
    for words in ("Sort", "Filter"):
        if go("right", words, 5):
            key("ok")
            snap(words.lower(), 2)
            rows_of(words)
            key("down", "down", "down", "down", "down", "down", told=True)
            snap(f"{words.lower()}-down", 0.5)
            key("back")
            time.sleep(1.5)
            say(f"closed: {focus()}")


def area_technical():
    """The switch in Settings, then what it brings."""
    start()
    tab("settings")
    key("down", told=True)
    go("down", "^Advanced", 8)
    key("ok", "down", "ok")
    time.sleep(2)
    snap("advanced-player", 0.5)
    if go("down", "Show technical details", 20):
        snap("switch", 0.5)
        key("ok", told=True)
        snap("switched", 1)
    more_of(f"items/page?id={movie('Night of the Living Dead')}", "film-on")
    player_more("on")


AREAS = ["signin", "home", "tabs", "library", "show", "film", "player", "playerseries", "search", "requests", "settings", "skips", "native"]


def main():
    global area_name, shot_number
    out.mkdir(parents=True, exist_ok=True)
    for area in sys.argv[2:] or AREAS:
        area_name, shot_number = area, 0
        print(f"::group::{area}", flush=True)
        try:
            globals()[f"area_{area}"]()
        except Exception as error:  # noqa: BLE001 - one broken screen must not hide the rest
            say(f"broke: {error!r}")
        crash = adb("logcat", "-d", "-b", "crash").decode(errors="ignore")[-3000:]
        if APP in crash:
            say("CRASH\n" + crash)
            adb("logcat", "-b", "crash", "-c")
        if os.environ.get("WALK_KEEP"):
            subprocess.run(["bash", str(ROOT / "keep.sh"), str(out), os.environ["WALK_KEEP"], area], cwd=ROOT.parents[1])
        print("::endgroup::", flush=True)


main()
