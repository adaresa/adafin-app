#!/usr/bin/env python3
"""Walks the app against a real server and takes a screenshot of every screen.

usage: walk.py android|ios <output folder> <login.json> <picks.json> [area ...]
The titles come from pick.py. Nothing is asserted: a step that finds nothing is skipped. It only looks: it never sends
a request, and play() is the only thing that starts a video. Prints area names alone, as this repository's logs are
public; what Maestro says goes to the output folder.
"""

import html
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import textwrap
import time

APP = "com.kvaus.adafin"
platform, out = sys.argv[1], Path(sys.argv[2]).resolve()
login, picks = (json.loads(Path(name).read_text()) for name in sys.argv[3:5])
only = sys.argv[5:]
ios = platform == "ios"
area_name, number = "", 0
q = json.dumps


def shot(name, settle=True):
    global number
    number += 1
    wait_ = ["- waitForAnimationToEnd:\n    timeout: 2500"] if settle else []
    return [*wait_, f"- takeScreenshot: {q(f'{area_name}-{number:02d}-{name}')}"]


now = lambda name: shot(name, settle=False)


def tap(text, **more):
    lines = [f"    text: {q(text)}", "    optional: true"] + [f"    {k}: {q(v)}" for k, v in more.items()]
    return ["- tapOn:\n" + "\n".join(lines)]


def tap_id(value):
    return [f"- tapOn:\n    id: {q(value)}\n    optional: true"]


def point(x, y):
    return [f'- tapOn:\n    point: "{x}%,{y}%"']


def pause(seconds):
    return [f'- extendedWaitUntil:\n    visible: "never shown"\n    timeout: {int(seconds * 1000)}\n    optional: true']


def wait(text, seconds=25):
    return [f"- extendedWaitUntil:\n    visible: {q(text)}\n    timeout: {seconds * 1000}\n    optional: true"]


def down(times=1):
    return ['- swipe:\n    start: "50%,75%"\n    end: "50%,25%"\n    duration: 400'] * times


def type_(text):
    return [f"- inputText: {q(text)}"]


def link(path):
    return [f"- openLink: {q('adafin://' + path)}", *(tap("Open") if ios else [])]


start = lambda: ["- launchApp", *pause(6)]
dismiss = lambda: point(50, 6) if ios else ["- back"]
close_keyboard = lambda: ["- pressKey: Enter"] if ios else ["- hideKeyboard:\n    optional: true"]
submit = lambda: tap_id("login-submit") + tap("Log in", index=0)
search_for = lambda text: (tap("Films, shows and manhwa") if ios else tap_id("search-field")) + type_(text)


def page(name):
    kind, item = picks[name]["type"], picks[name]["id"]
    path = {"Series": f"series/{item}", "Manhwa": f"manhwa/series/{item}"}.get(kind, f"items/page?id={item}")
    return [*start(), *link(path)]


def fill(field, text):
    """Types into a field, and once more when a slow phone dropped some of the letters."""
    typed = [*tap_id(field), "- eraseText", *type_(text)]
    again = "\n".join("    " + line for step in typed for line in step.split("\n"))
    return [*typed, f"- runFlow:\n    when:\n      notVisible: {q(re.escape(text))}\n    commands:\n" + textwrap.indent(again, "  ")]


def until_signed_in():
    """Whatever still stands between the login page and Home: a lost press, the iPhone's late question about the
    password, and the welcome page."""
    steps = [*tap("Not Now"), *tap_id("intro-done"), *submit(), *pause(3)]
    return ["- repeat:\n    times: 6\n    while:\n      notVisible: \"Watch\"\n    commands:\n" + textwrap.indent("\n".join(steps), "      ")]


def area_signin():
    return ["- launchApp:\n    clearState: true\n    permissions:\n      all: allow", *pause(6), *([] if ios else tap("Wait")),
            *fill("login-server-url", login["server"].removeprefix("https://")), *tap_id("login-connect"), *wait("Username"), *shot("login"),
            *tap("Username"), *type_(login["user"]), *tap("Password"), *type_(login["password"]), *close_keyboard(), *submit(),
            *pause(8), *shot("after-login"), *tap("Not Now"), *tap("Save"), *pause(2), *shot("intro"), *tap_id("intro-done"),
            *now("home-0s"), *pause(2), *now("home-2s"), *pause(3), *now("home-5s"), *pause(5), *now("home-10s"),
            *until_signed_in(), "- extendedWaitUntil:\n    visible: \"Watch\"\n    timeout: 20000", *(link("settings") if ios else [])]


def area_home():
    rows = [step for turn in range(1, 9) for step in (*down(), *shot(f"rows-{turn}"))]
    return ["- launchApp", *pause(1), *now("cold-1s"), *pause(2), *now("cold-3s"), *pause(4), *now("cold-7s"), *tap("Home"), *rows,
            *start(), *tap_id("account-button"), *pause(2), *shot("account")]


def area_watch():
    return [*start(), *tap("Watch"), *now("open"), *pause(4), *shot("top"), *down(), *shot("rows"), *down(3), *shot("end"),
            *start(), *tap("Watch"), *pause(3), *tap("(?s)Movies, .*"), *now("movies-open"), *pause(3), *shot("movies"), *down(8), *now("movies-fast"), *pause(3), *shot("movies-far"),
            *start(), *tap("Watch"), *pause(3), *tap("(?s)Shows, .*"), *pause(4), *shot("shows"), *down(8), *now("shows-fast"), *pause(3), *shot("shows-far")]


def area_details():
    steps = []
    for name in ("hdr", "longname", "noart", "nologo", "picturesubs", "textsubs"):
        if name in picks:
            steps += [*page(name), *now(f"{name}-0s"), *pause(3), *shot(f"{name}"), *down(), *shot(f"{name}-lower"), *down(3), *shot(f"{name}-end")]
    return steps


def area_longshow():
    return [*page("longshow"), *now("0s"), *pause(3), *shot("show"), *down(), *shot("episodes"), *tap("(?i).*choose a season.*|Season [0-9]+", index=0), *pause(2), *shot("seasons"), *dismiss(),
            *down(10), *shot("far"), *page("longshow"), *pause(3), *tap("More options|More"), *pause(1), *shot("more"), *tap("File details"), *pause(3), *shot("file-details")]


def play(name):
    tracks = "Audio & subtitles"
    return [*page(name), *pause(4), *tap("(?s)(Resume|Play).*", index=0), *pause(4), *now(f"{name}-4s"), *pause(6), *now(f"{name}-10s"), *tap("Got it"),
            *point(50, 30), *now(f"{name}-controls"), *point(50, 50), *pause(1), *now(f"{name}-paused"), *tap(tracks), *pause(2), *now(f"{name}-tracks"),
            *tap("(?i).*english.*", index=0), *pause(2), *now(f"{name}-picked"), *tap("Close", index=0), *pause(1), *point(50, 30), *pause(1),
            *tap("(?i)skip forward.*"), *tap("(?i)skip forward.*"), *point(50, 50), *pause(8), *now(f"{name}-later"), *point(50, 30), *tap("(?i)close player")]


def adb(*args):
    return subprocess.run(["adb", *args], capture_output=True, timeout=60, check=False).stdout


def snap(name):
    global number
    number += 1
    (out / f"{area_name}-{number:02d}-{name}.png").write_bytes(adb("exec-out", "screencap", "-p"))


def press(pattern, index=0):
    """Presses what the screen reader would call `pattern`; only on a still picture, as uiautomator needs one."""
    for _ in range(3):
        adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
        found = []
        for node in re.findall(r"<node [^>]*>", adb("exec-out", "cat", "/sdcard/ui.xml").decode(errors="ignore")):
            told = html.unescape(" ".join(re.findall(r'(?:text|content-desc)="([^"]*)"', node))).strip()
            if re.fullmatch(pattern, told, re.S):
                found.append([int(n) for n in re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', node).groups()])
        if len(found) > index:
            x1, y1, x2, y2 = found[index]
            adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
            time.sleep(2.5)
            return True
        time.sleep(1)
    return False


def adb_play(name):
    """A playing video keeps Maestro from finding anything, so Android's player is walked by adb: paused by its media key."""
    path = f"items/page?id={picks[name]['id']}"
    adb("shell", "am", "force-stop", APP)
    adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(12)
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", f"adafin://{path}", APP)
    time.sleep(7)
    press("(Resume|Play).*")
    for second in range(4):
        snap(f"start-{second}")
        time.sleep(2)
    press("Got it")
    adb("shell", "input", "keyevent", "127")
    time.sleep(2)
    press("Show controls")
    snap("controls")
    press("Audio & subtitles")
    snap("tracks")
    press("(?i).*english.*(sdh|forced|full|pgs|subrip|default|subtitle|ass).*") or press("(?i).*english.*", 1)
    snap("picked")
    press("Close")
    for _ in range(12):
        press("Skip forward.*")
    snap("skipped")
    adb("shell", "input", "keyevent", "126")
    time.sleep(6)
    for turn in range(4):
        snap(f"later-{turn}")
        time.sleep(3)
    adb("shell", "input", "keyevent", "127")
    press("Show controls")
    press("Close player")


area_playhdr = lambda: play("hdr")
area_playpicturesubs = lambda: play("picturesubs")
area_playasssubs = lambda: play("asssubs")
area_playoldcodec = lambda: play("oldcodec")
area_playtenbit = lambda: play("tenbit")
area_playtextsubs = lambda: play("textsubs")


def area_read():
    reading = [step for turn in range(1, 7) for step in (*down(3), *now(f"reader-{turn}"))]
    return [*start(), *tap("Read"), *now("open"), *pause(4), *shot("top"), *down(), *shot("rows"), *down(4), *shot("end"),
            *page("manhwa"), *now("series-0s"), *pause(3), *shot("series"), *down(), *shot("chapters"), *down(8), *shot("chapters-far"),
            *page("manhwa"), *pause(3), *tap("(?s)(Resume|Start reading|Read [0-9C]).*", index=0), *pause(1), *now("reader-1s"), *pause(4), *shot("reader"), *reading,
            *point(50, 50), *pause(1), *shot("reader-controls")]


def area_search():
    word = picks["words"]["name"]
    return [*start(), *tap("Search"), *pause(1), *now("start-1s"), *pause(5), *shot("start"), *down(2), *shot("start-rows"), *down(4), *shot("start-end"),
            *start(), *tap("Search"), *pause(3), *search_for(word), *pause(1), *now("typed-1s"), *pause(4), *shot("results"), *close_keyboard(), *down(2), *shot("results-lower"),
            *start(), *tap("Search"), *pause(3), *search_for("temple"), *pause(12), *close_keyboard(), *shot("manhwa-results"), *down(2), *shot("manhwa-results-lower")]


def area_requests():
    """Looks at a title that would need a request, and stops there."""
    return [*start(), *tap("Search"), *pause(4), *search_for("plan 9 from outer space"), *pause(6), *close_keyboard(), *shot("found"), *point(30, 34), *pause(5), *shot("title"), *down(), *shot("title-lower"),
            *start(), *tap("Search"), *link("requests"), *pause(5), *shot("yours")]


def area_downloads():
    download = tap("Download", index=0) if ios else point(14, 49)
    return [*page("small"), *pause(4), *shot("episode"), *download, *pause(5), *shot("tapped"), *start(), *tap("Downloads"), *pause(3), *shot("list"), *pause(60), *shot("later")]


def area_settings():
    return [*start(), *link("settings"), *pause(2), *shot("settings"), *down(), *shot("settings-lower"), *tap("(?i)hide libraries.*"), *pause(2), *shot("libraries")]


AREAS = ["signin", "home", "watch", "details", "longshow", "read", "search", "requests", "downloads", "settings",
         "playhdr", "playpicturesubs", "playasssubs", "playoldcodec", "playtenbit", "playtextsubs"]


def main():
    global area_name, number
    out.mkdir(parents=True, exist_ok=True)
    maestro = os.environ.get("MAESTRO", str(Path.home() / ".maestro/bin/maestro"))
    for area in only or AREAS:
        if area.startswith("play") and area[4:] not in picks:
            print(f"{area}: nothing like it in the library", flush=True)
            continue
        area_name, number = area, 0
        if area.startswith("play") and not ios:
            adb_play(area[4:])
            print(f"{area}: {number} pictures", flush=True)
            continue
        steps = globals()[f"area_{area}"]()
        if any(re.search(r"(?i)text: \"[^\"]*request", step) for step in steps):
            sys.exit(f"{area} would press a request button")
        private = out / "private"
        private.mkdir(exist_ok=True)
        flow = private / f"{area}.yml"
        flow.write_text(f"appId: {APP}\n---\n" + "\n".join(steps) + "\n")
        tries = 2 if area == "signin" else 1
        for turn in range(tries):
            with (private / f"{area}.log").open("w") as log:
                try:
                    code = subprocess.run([maestro, "test", "--test-output-dir", str(private / "maestro"), str(flow)], timeout=1200, cwd=out,
                                          stdout=log, stderr=subprocess.STDOUT).returncode
                except subprocess.TimeoutExpired:
                    code = "timed out"
            # Maestro leaves them in its own folder.
            for picture in private.glob(f"maestro/**/{area}-[0-9][0-9]-*.png"):
                picture.rename(out / picture.name)
            print(f"{area}: {code}, {len(list(out.glob(area + '-*.png')))} pictures", flush=True)
            if code == 0:
                break
        if area == "signin":
            # They hold the password.
            shutil.rmtree(private)
            if code:
                sys.exit("could not sign in")


main()
