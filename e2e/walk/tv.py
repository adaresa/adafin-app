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
    with open(out / "said.txt", "a") as log:
        log.write(f"[{area_name}] {text}\n")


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
    key("down", told=True)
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
    for _ in range(8):
        hold("right", 12)
        if seen("Watch the credits", 1):
            break
    snap("next-card", 1)
    say(focus())
    key("down", told=True)
    time.sleep(12)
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


def area_requests():
    start()
    tab("search")
    key("down", "down", told=True)
    go("right", "Discover", 3)
    key("ok", told=True)
    snap("discover", 6)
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
    key("down", "down", told=True)
    go("right", "Discover", 3)
    key("ok")
    key("up", told=True)
    key("ok")
    type_("severance")
    key("enter")
    snap("found", 7)
    key("down", "down", "down", told=True)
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
        key("ok", told=True)
        key("down", "down", "down", "down", told=True)
        snap(f"section-{index + 1}-inside", 0.7)
        go("left", "^(Account|Playback|Audio|Appearance|Advanced)", 4)
        key("down", told=True)
    go("up", "^Account", 6)
    key("ok", told=True)
    if go("down", "^Log out", 4):
        key("ok", told=True)
        snap("log-out", 1.5)
        key("back", told=True)
        key("ok", "down", "ok", told=True)
        snap("whos-watching", 8)
        say(focus())
        key("ok", told=True)
        snap("accounts", 2)
        key("ok", told=True)
        snap("pin", 1.5)
        key("down", "ok", "ok", "ok", "ok", told=True)
        snap("wrong-pin", 1)
        key("up", "ok", "ok", "ok", "ok")
        snap("right-pin", 10)
        say(focus())


# Linux's codes: right, left, and the OK of a remote.
CODES = {"right": 106, "left": 105, "ok": 353}
remote = None


def tell_remote(**command):
    remote.stdin.write(json.dumps({"id": 1, **command}).encode() + b"\n")
    remote.stdin.flush()


def real_hold(name, seconds):
    """The key goes down on a keyboard of our own and comes up later, as a remote's does."""
    global remote
    if remote is None:
        remote = subprocess.Popen(
            ["adb", "shell", "uinput", "-"], stdin=subprocess.PIPE,
            stdout=open(out / "remote.txt", "wb"), stderr=subprocess.STDOUT)
        # Which events, then which keys it has.
        tell_remote(command="register", name="Walk remote", vid=6353, pid=1, bus="usb",
                    configuration=[{"type": 100, "data": [1]}, {"type": 101, "data": list(CODES.values())}])
        time.sleep(4)
        (out / "input-now.txt").write_text(shell("dumpsys input")[:20000])
    tell_remote(command="inject", events=[1, CODES[name], 1, 0, 0, 0])
    time.sleep(seconds)
    tell_remote(command="inject", events=[1, CODES[name], 0, 0, 0, 0])


def words():
    return " / ".join(dict.fromkeys(label for label, *_ in nodes() if label))[:700]


def chosen(name, row, most=14):
    """In an open panel: down to a row, OK, and what is there afterwards."""
    if not go("down", row, most):
        snap(f"{name}-no-row")
        key("back")
        return
    snap(f"{name}-row")
    key("ok")
    snap(f"{name}-after", 4)
    say(f"{name}: focus {focus()}; screen: {words()}")


def area_chain():
    film = f"items/page?id={movie('Night of the Living Dead')}"
    open_page(film)
    if go("right", "Audio"):
        key("ok", told=True)
        time.sleep(1.5)
        chosen("film-search-subtitles", "Search subtitles")
    open_page(f"items/page?id={state['episode']}")
    if go("right", "More"):
        key("ok", told=True)
        time.sleep(1.5)
        say(words())
        chosen("episode-series", "(?i)(go to|open).*(show|series)")
    open_page(film)
    if go("right", "More"):
        key("ok", told=True)
        time.sleep(1.5)
        say(words())
        chosen("film-watch-together", "(?i)watch together")
    open_page(f"series/{show('The Beverly Hillbillies')}")
    key("down", "down", told=True)
    hold("ok", 1)
    snap("episode-menu", 2)
    say(words())
    chosen("episode-page", "Go to episode")
    start()
    key("down", told=True)
    hold("ok", 1)
    snap("card-menu", 2)
    say(words())
    chosen("card-show", "(?i)go to")


def area_menus():
    """Menus behind a long press of OK, with a key that is really down, and a library's Play all."""
    open_page(f"series/{show('The Beverly Hillbillies')}")
    key("down", "down", told=True)
    real_hold("ok", 1.2)
    snap("episode-menu", 2)
    say(words())
    chosen("episode-page", "Go to episode")
    start()
    time.sleep(3)
    say(focus())
    real_hold("ok", 1.2)
    snap("hero-menu", 2)
    say(words())
    chosen("hero-show", "(?i)go to")


def area_held():
    play_from_page(f"items/page?id={movie('Night of the Living Dead')}")
    say(words())
    real_hold("right", 0.05)
    snap("tap", 0.3)
    time.sleep(5)
    real_hold("right", 3)
    snap("held", 0.1)
    snap("held-later", 4)
    key("ok")
    snap("paused", 1)
    say(words())
    real_hold("left", 2)
    snap("held-left", 0.1)
    snap("held-left-later", 4)
    say(words())
    real_hold("right", 1.2)
    key("down", told=True)
    snap("down-after-hold", 1)
    key("back", "back")
    time.sleep(3)


def area_back():
    """After a video from Home, the remote moves on before the row's new order comes."""
    for wait in (0.6, 1.2, 2.0):
        start()
        time.sleep(4)
        key("right", told=True)
        key("ok")
        time.sleep(20)
        key("back")  # The controls are long gone, so one leaves the video.
        time.sleep(wait)
        key("right", pause=0.2)
        snap(f"moved-{wait}")
        say(f"after {wait}: {focus()}")
        snap(f"settled-{wait}", 4)
        say(f"settled {wait}: {focus()}")


AREAS = ["signin", "home", "tabs", "library", "show", "film", "player", "playerseries", "search", "requests", "settings"]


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
