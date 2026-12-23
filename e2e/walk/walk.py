#!/usr/bin/env python3
"""Walk the app on a running emulator or simulator and take a screenshot of every screen.

Writes one Maestro flow for each area below and runs them in order. Nothing is asserted: a
step that finds nothing is skipped, so one broken screen never hides the rest. The server
and its titles come from seed.py.
usage: walk.py android|ios <output folder> [area ...]
"""

import html
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import textwrap
import threading
import time
import urllib.request

ROOT = Path(__file__).resolve().parent
APP = "com.kvaus.adafin"
platform, out = sys.argv[1], Path(sys.argv[2]).resolve()
only = sys.argv[3:]
state = json.loads((ROOT.parent / "flows" / ".state" / "server.json").read_text())
ios = platform == "ios"
shot_number = 0
area_name = ""

movie = lambda name: state["movies"].get(name, "missing")
show = lambda name: state["shows"].get(name, "missing")
manhwa = lambda name: state["manhwa"][name]["id"]


def q(value):
    return json.dumps(value)


def shot(name):
    global shot_number
    shot_number += 1
    return ["- waitForAnimationToEnd:\n    timeout: 2500",
            f"- takeScreenshot: {q(f'{area_name}-{shot_number:02d}-{name}')}"]


def shot_now(name):
    """Without waiting for the picture to settle: a playing video never does, and its controls hide."""
    return shot(name)[1:]


def tap(text, **more):
    lines = [f"    text: {q(text)}", "    optional: true"] + [f"    {k}: {q(v)}" for k, v in more.items()]
    return ["- tapOn:\n" + "\n".join(lines)]


def tap_id(value):
    return [f"- tapOn:\n    id: {q(value)}\n    optional: true"]


def hold(text, **more):
    lines = [f"    text: {q(text)}", "    optional: true"] + [f"    {k}: {q(v)}" for k, v in more.items()]
    return ["- longPressOn:\n" + "\n".join(lines)]


def point(x, y):
    return [f'- tapOn:\n    point: "{x}%,{y}%"']


def type_(text):
    return [f"- inputText: {q(text)}"]


def pause(seconds):
    return [f'- extendedWaitUntil:\n    visible: "never shown"\n    timeout: {int(seconds * 1000)}\n    optional: true']


def wait(text, seconds=20):
    return [f"- extendedWaitUntil:\n    visible: {q(text)}\n    timeout: {seconds * 1000}\n    optional: true"]


def down(times=1):
    return ['- swipe:\n    start: "50%,75%"\n    end: "50%,25%"\n    duration: 500'] * times


def up(times=1):
    return ['- swipe:\n    start: "50%,30%"\n    end: "50%,80%"\n    duration: 300'] * times


def link(path):
    steps = [f"- openLink: {q('adafin://' + path)}"]
    return steps + (tap("Open") if ios else []) + pause(2.5)


def leave():
    """Back, as the platform does it."""
    return ['- swipe:\n    start: "1%,50%"\n    end: "85%,50%"\n    duration: 250'] if ios else ["- back"]


def dismiss():
    """Close a sheet or a menu."""
    return point(50, 6) if ios else ["- back"]


def close_keyboard():
    """Maestro hides the iPhone's keyboard by dragging the page, which can press what lies under it."""
    return ["- pressKey: Enter"] if ios else ["- hideKeyboard:\n    optional: true"]


def search_for(text):
    """The search field: the phone's own on an iPhone, the app's on Android."""
    return (tap("Films, shows and manhwa") if ios else tap_id("search-field")) + type_(text)


def tap_download():
    """The glyph, not the word below it: only the glyph takes the tap."""
    return tap("Download", index=0) if ios else point(14, 49)


HOME, WATCH, READ, DOWNLOADS, SEARCH = (tap(name) for name in ("Home", "Watch", "Read", "Downloads", "Search"))
start = lambda: ["- launchApp"] + pause(5)


def fill(field, text):
    """Types into a field, and once more when a slow phone dropped some of the letters."""
    typed = [*tap_id(field), "- eraseText", *type_(text)]
    again = "\n".join("    " + line for step in typed for line in step.split("\n"))
    return [*typed, f"- runFlow:\n    when:\n      notVisible: {q(re.escape(text))}\n    commands:\n" + textwrap.indent(again, "  ")]


def submit_login():
    """The button by its id: the page's title reads the same."""
    return tap_id("login-submit")


def until_signed_in():
    """Whatever still stands between the login page and Home, in any order: a press that was lost, the
    iPhone's question about the password, which can come late, and the welcome page."""
    steps = [*tap("Not Now"), *tap_id("intro-done"), *submit_login(), *pause(3)]
    return ["- repeat:\n    times: 6\n    while:\n      notVisible: \"Watch\"\n    commands:\n" + textwrap.indent("\n".join(steps), "      ")]


def area_signin():
    return [
        "- launchApp:\n    clearState: true\n    permissions:\n      all: allow", *pause(6), *shot("server"),
        *tap("More ways to connect"), *pause(1), *shot("server-more"), *tap("More ways to connect"),
        *tap_id("login-server-url"), *type_("10.0.0.0:1"), *shot("server-typing"),
        *fill("login-server-url", state["server"].removeprefix("http://")),
        # Nothing after this can work without the login page.
        *tap_id("login-connect"), "- extendedWaitUntil:\n    visible: \"Username\"\n    timeout: 60000",
        *shot("login"), *tap("More ways to log in"), *pause(1), *shot("login-more"), *tap("More ways to log in"),
        *tap("Username"), *type_(os.environ.get("WALK_USER", state["user"])), *tap("Password"), *type_("wrong"),
        *close_keyboard(), *submit_login(), *pause(3), *shot("wrong-password"),
        *tap("OK"), *tap("Password"), "- eraseText: 12", *type_(state["password"]),
        *close_keyboard(), *shot("filled"), *submit_login(), *pause(5), *shot("after-login"),
        *tap("Not Now"), *tap("Save"), *pause(2), *shot("intro"), *down(), *shot("intro-end"), *tap_id("intro-done"), *pause(5), *shot("first-home"),
        *until_signed_in(),
        # Signed in, or nothing after this is worth walking.
        "- extendedWaitUntil:\n    visible: \"Watch\"\n    timeout: 20000",
        # The iPhone asks once before it opens a link in the app, and drops that first link.
        *(link("settings") if ios else []),
    ]


def area_home():
    return [*start(), *HOME, *pause(3), *shot("top"), *down(), *shot("rows"), *down(2), *shot("end"),
            *up(4), *down(), *hold("(?s).*left.*", index=0), *pause(1), *shot("continue-menu"), *dismiss(),
            *start(), *tap_id("account-button"), *pause(2), *shot("account"), *down(), *shot("account-end")]


def area_watch():
    return [*start(), *WATCH, *pause(3), *shot("top"), *down(), *shot("rows"), *down(3), *shot("end"), *up(6),
            *tap("(?s)Movies, .*"), *pause(3), *shot("movies"), *down(2), *shot("movies-scrolled"), *up(3),
            *tap("(?i).*sort.*|.*filter.*", index=0), *pause(1), *shot("sort"), *dismiss(),
            *start(), *WATCH, *tap("(?s)Shows, .*"), *pause(3), *shot("shows")]


def area_detail():
    series, film = show("The Beverly Hillbillies"), movie("Night of the Living Dead")
    return [*start(), *link(f"series/{series}"), *pause(3), *shot("show"), *down(), *shot("show-episodes"),
            *down(3), *shot("show-further"), *down(8), *shot("show-end"), *up(14),
            *tap("(?i).*choose a season.*|Season 2"), *pause(1), *shot("season-picker"), *dismiss(),
            *tap("More options|More"), *pause(1), *shot("show-more"), *dismiss(),
            *tap("Download", index=0), *pause(1), *shot("show-download"), *dismiss(),
            *start(), *link(f"items/page?id={film}"), *pause(3), *shot("film"), *down(), *shot("film-lower"), *down(3), *shot("film-end"), *up(6), *hold("Download", index=0), *pause(2), *shot("film-download-choices"), *dismiss(),
            *up(6), *tap("More options|More"), *pause(1), *shot("film-more"),
            *tap("File details"), *pause(2), *shot("film-file-details"), *dismiss(), *start(), *link(f"items/page?id={film}"), *pause(3),
            *tap("More options|More"), *pause(1), *tap("Watch together"), *pause(2), *shot("film-watch-together"),
            *start(), *link(f"items/page?id={movie('Sintel')}"), *pause(3), *shot("film-watched"),
            *start(), *link(f"series/{show('Bonanza')}"), *pause(3), *shot("show-bonanza")]


def area_season():
    """The show page's own menus on an iPhone: the season button starts under the tab bar, so scroll to it first."""
    page = [*start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(3)]
    return [*page, *tap("More options|More"), *pause(1), *shot("more"),
            *page, *tap("Download", index=0), *pause(2), *shot("download"),
            *page, *down(), *tap("(?i).*choose a season.*|Season 2"), *pause(1), *shot("picker"), *tap("Season 1"), *pause(3), *shot("chosen")]


def area_featured():
    """Every slide of the big picture on Read and Home: at rest, and scrolled by about 100 and 300 points."""
    turn = ['- swipe:\n    start: "85%,28%"\n    end: "15%,28%"\n    duration: 300']
    lift = lambda to: [f'- swipe:\n    start: "50%,62%"\n    end: "50%,{to}%"\n    duration: 1000']
    steps = []
    for tab, name, slides in ((READ, "read", 3), (HOME, "home", 4)):
        steps += [*start(), *tab, *pause(3)]
        for number in range(1, slides + 1):
            steps += [*shot_now(f"{name}-{number}"), *lift(50), *shot_now(f"{name}-{number}-100"), *lift(38), *shot_now(f"{name}-{number}-300"),
                      *up(2), *pause(2), *turn, *pause(2)]
    return [*steps, *start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3), *shot("film"),
            *start(), *link(f"items/page?id={movie('Big Buck Bunny')}"), *pause(3), *shot("bright-film")]


def nudge():
    """A scroll of about 45 points, slow enough not to run on."""
    return ['- swipe:\n    start: "50%,50%"\n    end: "50%,44%"\n    duration: 1000']


def four_heights(name, path):
    """A page at its top, a little under it, a little more, and far down where the bar holds the name."""
    return [*start(), *link(path), *pause(4), *shot(f"{name}-top"), *nudge(), *shot(f"{name}-40"),
            *nudge(), *shot(f"{name}-90"), *down(2), *shot(f"{name}-down")]


def area_hero():
    return [*four_heights("film", f"items/page?id={movie('Night of the Living Dead')}"),
            *four_heights("episode", f"items/page?id={state['episode']}"),
            *four_heights("show", f"series/{show('The Beverly Hillbillies')}"),
            *four_heights("manhwa", f"manhwa/series/{manhwa('Pepper&Carrot')}")]


def area_heromore():
    def once(name, path):
        return [*start(), *link(path), *pause(4), *shot(f"{name}-top"), *nudge(), *shot(f"{name}-40")]

    def twice(name, path):
        return [*start(), *link(path), *pause(3), *leave(), *pause(2), *link(path), *pause(3), *shot(f"{name}-second"), *nudge(), *shot(f"{name}-second-40")]

    return [*once("charade", f"items/page?id={movie('Charade')}"), *once("bunny", f"items/page?id={movie('Big Buck Bunny')}"),
            *twice("film", f"items/page?id={movie('Night of the Living Dead')}"),
            *twice("album", f"music/album/{tunes('albums', 'Northern Lights')}"),
            *twice("artist", f"music/artist/{tunes('artists', 'Halden')}")]


def area_heropull():
    """A slow pull to refresh; on an iPhone main() takes pictures while the finger is down."""
    return [*start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3),
            '- swipe:\n    start: "50%,35%"\n    end: "50%,75%"\n    duration: 7000']


def adb_heropull():
    visit_link(f"items/page?id={movie('Night of the Living Dead')}")
    adb("shell", "input", "motionevent", "DOWN", "540", "900")
    for y in range(960, 1700, 60):
        adb("shell", "input", "motionevent", "MOVE", "540", str(y))
    time.sleep(1)
    snap("held")
    adb("shell", "input", "motionevent", "UP", "540", "1680")
    snap("let-go")
    time.sleep(4)
    snap("refreshed")


def adb_launches():
    """Fresh starts, over and over: once in a while the whole app is drawn a little too low."""
    link_to = f"adafin://items/page?id={state['episode']}"
    open_link = lambda: adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", link_to, APP)

    def where(name):
        snap(name)
        said = adb("shell", "dumpsys", "window", "windows").decode(errors="ignore")
        block = next((part for part in said.split("Window #") if f"{APP}/" in part.split("\n")[0]), "")
        lines = [line.strip() for line in block.splitlines() if re.search(r"rame=|Insets|insets|mBounds|letterbox", line)]
        with (out / "windows.txt").open("a") as log:
            log.write(f"== {area_name}-{shot_number:02d}-{name}\n" + "\n".join(lines[:14]) + "\n")

    for name, turns in (("plain", 12), ("then-link", 12), ("from-link", 6)):
        for _ in range(turns):
            adb("shell", "am", "force-stop", APP)
            time.sleep(1)
            if name != "from-link":
                adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")
                time.sleep(7)
            if name != "plain":
                open_link()
                time.sleep(5 if name == "then-link" else 11)
            where(name)


def fresh_home():
    adb("shell", "am", "force-stop", APP)
    adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(10)


def finger(x1, y1, x2, y2, ms):
    adb("shell", "input", "swipe", str(x1), str(y1), str(x2), str(y2), str(ms))


def adb_homeswipes():
    """Home's big picture under quick swipes, which should turn slides, never open one, and end on a whole slide."""
    adb("shell", "settings", "put", "global", "transition_animation_scale", "1")
    fresh_home()
    for number in range(1, 5):
        snap(f"slide-{number}")
        finger(920, 670, 160, 670, 300)
        time.sleep(2)
    for name, ends, ms, turns in (("quick-back", (160, 920), 300, 15), ("quick-next", (920, 160), 300, 15), ("flick-next", (920, 160), 120, 10)):
        for turn in range(1, turns + 1):
            fresh_home()
            for _ in range(4):
                finger(ends[0], 670, ends[1], 670, ms)
                time.sleep(0.1)
            time.sleep(2)
            snap(f"{name}-{turn}")
    for name, spot in (("picture", (540, 670)), ("resume", (420, 1318))):
        for turn in range(1, 4):
            fresh_home()
            if turn == 3:  # and right after a swipe
                finger(920, 670, 160, 670, 300)
                time.sleep(2)
            adb("shell", "input", "tap", str(spot[0]), str(spot[1]))
            time.sleep(6)
            snap(f"tap-{name}-{turn}")


# How far each step scrolls on, in points: 15, 40, 100, 220 and 300 in all.
HEAD_STEPS = ((15, 15), (40, 25), (100, 60), (220, 120), (300, 80))


def area_forms():
    """The restyled forms: Create watchlist and Pair with TV, with and without the keyboard."""
    return [*start(), *link("watchlists/create"), *pause(2), *shot("watchlist-empty"), *type_("Friday films"), *shot("watchlist-typed"),
            *close_keyboard(), *pause(1), *shot("watchlist-no-keyboard"), *tap("Movies only"), *down(2), *shot("watchlist-end"),
            *start(), *link("companion-login"), *pause(2), *shot("pair-empty"), *type_("123456"), *pause(1), *shot("pair-typed"),
            *tap("Connect TV"), *pause(1), *shot("pair-sent"), *pause(4), *shot("pair-wrong-code")]


def area_sheets():
    """The restyled sheets: Download for a film and a season, and Watch together before and after a group."""
    film = [*start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3)]
    quality = tap("(?s)(Quality.*)?Max.*", index=0)
    together = [*tap("More options|More"), *pause(1), *tap("Watch together"), *pause(2)]
    return [*film, *hold("Download", index=0), *pause(2), *shot("film-download"), *quality, *pause(1), *shot("film-quality"),
            *start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(3), *down(), *tap("(?i)download.*", rightOf="[0-9]+ episodes"), *pause(2),
            *shot("season-download"), *quality, *pause(1), *shot("season-quality"),
            *film, *together, *shot("together-none"), *tap("New group"), *shot_now("together-starting"), *pause(6), *shot("together-queue"),
            *down(), *pause(1), *shot("together-queue-end"),
            *dismiss(), *pause(1), *link(f"items/page?id={movie('Charade')}"), *pause(3), *together, *shot("together-other-film"),
            *down(), *pause(1), *tap("Switch to another group"), *pause(2), *shot("together-switch"),
            *film, *together, *shot("together-restarted"), *down(), *tap("Leave group"), *pause(3), *shot("together-left")]


def area_rows():
    """Every row of the Download sheet with its menu and a pick, the watchlist's button under a keyboard, and a group that outlives its sheet."""
    lift = ['- swipe:\n    start: "50%,75%"\n    end: "50%,48%"\n    duration: 1200']
    film = [*start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3)]
    row = lambda value: tap(f"(?s)([A-Z][a-z]+[:, ]*)?{value}", index=0)
    together = [*tap("More options|More"), *pause(1), *tap("Watch together"), *pause(2)]
    shut = ['- swipe:\n    start: "50%,27%"\n    end: "50%,95%"\n    duration: 250'] if ios else ["- back"]
    return [*start(), *link("watchlists/create"), *pause(2), *type_("Friday films"), '- swipe:\n    start: "50%,55%"\n    end: "50%,18%"\n    duration: 600', *pause(1), *shot("watchlist-button"),
            *film, *hold("Download", index=0), *pause(2), *row("Max"), *pause(1), *tap("4 Mb/s"), *pause(1), *shot("quality-picked"),
            *row("360p.*"), *pause(1), *shot("video-menu"), *tap("360p.*", index=0), *pause(1),
            *row("English - AAC.*"), *pause(1), *shot("audio-menu"), *tap("English - AAC.*", index=0), *pause(1),
            *row("English - Default.*"), *pause(1), *shot("subtitle-menu"), *tap("(?i)none|off"), *pause(1), *shot("subtitle-picked"),
            *start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(3), *lift, *pause(1), *tap("(?i)download.*", rightOf="[0-9]+ episodes"), *pause(2),
            *shot("season"), *row("Max"), *pause(1), *shot("season-menu"), *tap("4 Mb/s"), *pause(1), *tap("Unwatched only"), *shot("season-picked"),
            *film, *together, *tap("New group"), *pause(5), *shot("group"), *shut, *pause(2), *shot("group-sheet-shut"),
            *link(f"items/page?id={movie('Charade')}"), *pause(3), *shot("group-other-page"), *together, *shot("group-other-sheet")]


def shut_sheet():
    return ['- swipe:\n    start: "50%,27%"\n    end: "50%,95%"\n    duration: 250'] if ios else ["- back"]


def area_group():
    """A Watch together group, after its sheet is closed and another page opened by a link."""
    together = [*tap("More options|More"), *pause(1), *tap("Watch together"), *pause(2)]
    return [*start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3), *together, *tap("New group"), *pause(5), *shot("started"),
            *shut_sheet(), *pause(4), *shot("sheet-shut"), *link(f"items/page?id={movie('Charade')}"), *pause(3), *shot("other-page"), *together, *shot("other-sheet")]


def area_away():
    """A Watch together group with one member, after the app has been in the background."""
    together = [*tap("More options|More"), *pause(1), *tap("Watch together"), *pause(2)]
    steps = []
    for seconds in (20, 5):
        steps += [*start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(3), *together, *tap("New group.*"), *pause(6), *shot(f"{seconds}s-started"),
                  *shut_sheet(), *pause(2), "- pressKey: Home", *pause(seconds), *shot(f"{seconds}s-away"),
                  "- launchApp:\n    stopApp: false", *pause(6), *shot(f"{seconds}s-back"), *together, *shot(f"{seconds}s-sheet")]
    return steps


def area_rejoin():
    """A group with one member through the background: only a queue, another page by a link, and a video that is on."""
    together = [*tap("More options|More"), *pause(1), *tap("Watch together"), *pause(3)]
    away = lambda name: ["- pressKey: Home", *pause(20), *shot(f"{name}-away"), "- launchApp:\n    stopApp: false", *pause(8)]
    begin = [*start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(6), *together, *tap("New group.*"), *pause(6)]
    return [*begin, *shot("started"), *(tap("Close") if ios else ["- back"]), *pause(2), *away("queue"), *shot("queue-back"), *together, *shot("queue-sheet"),
            *(tap("Close") if ios else ["- back"]), *pause(2), *link(f"items/page?id={movie('Charade')}"), *pause(3), *shot("link-page"), *together, *shot("link-sheet"),
            *begin, *tap("Play for everyone"), *pause(12), *tap("Got it"), *pause(8), *shot_now("video-on"), *away("video"), *shot_now("video-back"), *pause(12), *shot_now("video-later"),
            *point(50, 50), *shot_now("video-controls")]


def area_rejoinpaused():
    """A group whose video is paused through the background, then a group left twice in quick succession."""
    together = [*tap("More options|More"), *pause(1), *tap("Watch together"), *pause(3)]
    begin = [*start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(6), *together, *tap("New group.*"), *pause(6)]
    home, back = ["- pressKey: Home"], ["- launchApp:\n    stopApp: false"]
    return [*begin, *tap("Play for everyone"), *pause(12), *tap("Got it"), *pause(8), *point(50, 50), *tap("(?i)pause.*", index=0), *pause(2), *shot("paused"),
            *home, *pause(20), *back, *pause(8), *shot("paused-back"), *pause(8), *shot("paused-later"), *point(50, 50), *shot_now("paused-controls"),
            *begin, *(tap("Close") if ios else ["- back"]), *pause(2), *home, *pause(20), *back, *pause(1), *home, *pause(8), *back, *pause(8), *shot("twice-back"), *together, *shot("twice-sheet")]


def area_member():
    """The same with sam in the group too, who joins from outside the phone."""
    together = [*tap("More options|More"), *pause(1), *tap("Watch together"), *pause(3)]
    return [*start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(6), *together, *tap("New group.*"), *pause(15), *shot("both"),
            *(tap("Close") if ios else ["- back"]), *pause(2), "- pressKey: Home", *pause(20), *shot("away"), "- launchApp:\n    stopApp: false", *pause(8), *shot("back"),
            *together, *shot("sheet")]


def area_lone():
    """A group with one member, once through the background."""
    together = [*tap("More options|More"), *pause(1), *tap("Watch together"), *pause(3)]
    return [*start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(6), *together, *tap("New group.*"), *pause(6), *shot("started"),
            *(tap("Close") if ios else ["- back"]), *pause(2), "- pressKey: Home", *pause(20), "- launchApp:\n    stopApp: false", *pause(8), *shot("back"),
            *together, *shot("sheet")]


def area_join():
    """Joining the group that sam has started from outside the phone, with three films in its queue."""
    together = [*tap("More options|More"), *pause(1), *tap("Watch together"), *pause(3)]
    return [*start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(12 if ios else 6), *together, *shot("groups"), *tap("Join Film night"), *pause(8), *shot("joined"),
            *tap("Play for everyone"), *pause(15), *shot_now("playing"), *pause(15), *shot_now("playing-later")]


def area_pausedvideo():
    """A paused video of a group through the background."""
    together = [*tap("More options|More"), *pause(1), *tap("Watch together"), *pause(3)]
    # A tap in the middle shows the controls, or pauses when they are there already.
    until_paused = ["- repeat:\n    times: 5\n    while:\n      notVisible: \"(?i)play\"\n    commands:\n      - tapOn:\n          point: \"50%,50%\""]
    return [*start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(12 if ios else 6), *together, *tap("New group.*"), *pause(6), *tap("Play for everyone"), *pause(12), *tap("Got it"), *pause(8),
            *(until_paused if ios else ["- pressKey: Remote Media Play Pause"]), *pause(2), *shot_now("paused"), "- pressKey: Home", *pause(20), *shot("away"), "- launchApp:\n    stopApp: false", *pause(8), *shot_now("back"), *pause(6), *shot_now("later"), *pause(15), *shot_now("settled")]


def area_headings():
    """The headings of the card rows on a film and an episode, and the Upcoming page."""
    return [*start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(3), *shot("show-top"),
            *start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3), *shot("film-top"), *down(), *shot("film"),
            *start(), *link(f"items/page?id={state['episode']}"), *pause(3), *down(), *shot("episode"), *down(2), *shot("episode-end"),
            *start(), *link("upcoming"), *pause(3), *shot("upcoming")]


def area_headingslarge():
    """Larger system text: Read's big titles, and a long description that is scrolled clear of the tab bar first."""
    turn = ['- swipe:\n    start: "85%,28%"\n    end: "15%,28%"\n    duration: 300']
    lift = ['- swipe:\n    start: "50%,70%"\n    end: "50%,40%"\n    duration: 1000']
    steps = []
    for tab, page, slides in ((READ, "read", 3), (HOME, "home", 4)):
        steps += [*start(), *tab, *pause(3)]
        # On the emulator a swipe turns nothing: the slides turn by themselves there.
        for number in range(1, slides + (1 if ios else 5)):
            steps += [*shot_now(f"{page}-{number}"), *(turn if ios else []), *pause(1 if ios else 5)]
    for name, path, words in (("film", f"items/page?id={movie('Night of the Living Dead')}", "A ragtag group"), ("show", f"series/{show('The Beverly Hillbillies')}", "Jed Clampett")):
        steps += [*start(), *link(path), *pause(3), *shot(f"{name}-top"), *lift, *shot(name), *tap(f"(?s){words}.*", index=0), *pause(1), *shot(f"{name}-open")]
    return steps


def area_tailslarge():
    """Larger system text: the serif titles, whose letters reach below the line."""
    lift = ['- swipe:\n    start: "50%,70%"\n    end: "50%,40%"\n    duration: 1000']
    film, series = f"items/page?id={movie('Night of the Living Dead')}", f"series/{show('The Beverly Hillbillies')}"
    return [*start(), *READ, *pause(3), *shot_now("read"), *lift, *shot("read-rows"), *down(), *shot("read-lower"),
            *start(), *HOME, *pause(3), *shot_now("home"), *lift, *shot("home-rows"), *down(), *shot("home-lower"),
            *start(), *link(film), *pause(3), *shot("film"), *down(2), *shot("film-bar"),
            *start(), *link(series), *pause(3), *shot("show"), *down(), *shot("show-lower"),
            *start(), *link(film), *pause(3), *tap("More options|More"), *pause(2), *shot("more-sheet"), *tap("Watch together"), *pause(3), *shot("together-sheet")]


def area_tailslargest():
    """The same at the largest text size of the system."""
    return area_tailslarge()


def area_about():
    """Settings, About; the open-source licences; and the licence that their first row opens."""
    lift = ['- swipe:\n    start: "50%,75%"\n    end: "50%,40%"\n    duration: 1000']
    return [*start(), *link("settings/about/page"), *pause(3), *shot("top"), *lift, *shot("lower"), *lift, *shot("end"),
            *start(), *link("settings/about/page"), *pause(3), *tap("Open-source licences"), *pause(3), *shot("licences"),
            *tap("(?s).*Streamyfin.*", index=0), *pause(3), *shot("streamyfin"), *lift, *shot("streamyfin-lower")]


def area_creditslarge():
    """Larger system text: Home's top, Read's rows, and the ratings and credits of a film and a show."""
    lift = ['- swipe:\n    start: "50%,70%"\n    end: "50%,40%"\n    duration: 1000']
    steps = [*start(), *HOME, *pause(3), *shot_now("home"), *start(), *READ, *pause(3), *shot_now("read"), *lift, *shot("read-rows")]
    for name, path in (("film", f"items/page?id={movie('Night of the Living Dead')}"), ("show", f"series/{show('The Beverly Hillbillies')}")):
        steps += [*start(), *link(path), *pause(3), *shot(name), *lift, *shot(f"{name}-credits"), *lift, *shot(f"{name}-lower")]
    return steps


def area_creditsnormal():
    """The same at the normal text size."""
    return area_creditslarge()


def area_creditslargest():
    """The same at the largest text size of the system."""
    return area_creditslarge()


def lift(times=1, name=""):
    """Half a page at a time, without running on; with a name, a picture after each."""
    step = ['- swipe:\n    start: "50%,75%"\n    end: "50%,30%"\n    duration: 1000']
    return [part for turn in range(1, times + 1) for part in (*step, *(shot_now(f"{name}-{turn}") if name else []))]


def home_pages(screens):
    """Home from the top to its end, then the big picture's menu."""
    return [*start(), *HOME, *pause(4), *shot_now("top"), *lift(screens, "lower"), *down(3), *shot("end"),
            *start(), *HOME, *pause(4), '- longPressOn:\n    point: "50%,28%"', *pause(2), *shot_now("picture-menu"), *dismiss()]


def area_homenew():
    """Home with something new in several started titles."""
    return home_pages(4)


def area_homeseen():
    """Home when nothing is new: prepare() has marked it seen."""
    return home_pages(4)


def area_homeone():
    """Home with two started titles left, so the big picture leaves one card in Continue."""
    return home_pages(3)


def area_homelargest():
    """Home at the largest text size of the system."""
    return home_pages(5)


def area_readpolish():
    """Read from the top through New chapters, its See all, and the end."""
    return [*start(), *READ, *pause(4), *shot("top"), *lift(4, "lower"), *down(4), *shot("end"),
            *start(), *READ, *pause(3), *lift(2), *tap("(?s)(New chapters.*)?See all.*", index=0), *pause(2), *shot("see-all"), *lift(2, "see-all"),
            *start(), *READ, *pause(4), '- longPressOn:\n    point: "50%,28%"', *pause(2), *shot_now("picture-menu"), *dismiss()]


def area_watchpolish():
    """Watch's shelves to the end, a library's grid to its end, and Downloads while it is empty with its button."""
    return [*start(), *WATCH, *pause(4), *shot("top"), *lift(2, "lower"), *down(3), *shot("end"),
            *start(), *WATCH, *pause(3), *tap("(?s)Movies, .*"), *pause(4), *shot("movies"), *lift(1, "movies-lower"), *down(10), *shot("movies-end"),
            *start(), *WATCH, *pause(3), *tap("(?s)Shows, .*"), *pause(4), *shot("shows"),
            *start(), *DOWNLOADS, *pause(3), *shot("downloads-empty"), *tap("Find something"), *pause(3), *shot("find-something")]


def area_searchmissing():
    """Titles that the library doesn't have, and the page of one."""
    steps = []
    for name, text in (("show", "severance"), ("film", "interstellar")):
        steps += [*start(), *SEARCH, *pause(4), *search_for(text), *pause(7), *shot(name), *close_keyboard(), *pause(1), *shot(f"{name}-no-keyboard"),
                  *lift(1, f"{name}-lower"), *up(2), *point(30, 34), *pause(5), *shot(f"{name}-page")]
    return steps


def area_signinform():
    """The sign-in form, with the keyboard and without."""
    return ["- launchApp:\n    clearState: true\n    permissions:\n      all: allow", *pause(6), *shot("server"),
            *fill("login-server-url", state["server"].removeprefix("http://")), *shot("server-keyboard"),
            *tap_id("login-connect"), "- extendedWaitUntil:\n    visible: \"Username\"\n    timeout: 60000\n    optional: true",
            *shot("form"), *lift(1, "form-lower"), *up(1), *tap("Username"), *type_("alex"), *pause(1), *shot("name-keyboard"),
            *tap("Password"), *type_("secret"), *pause(1), *shot("password-keyboard"), *close_keyboard(), *pause(2), *shot("filled"), *lift(1, "filled-lower")]


def area_signinformlarge():
    """The same with larger system text."""
    return area_signinform()


def area_signinformlargest():
    """The same at the largest text size of the system."""
    return area_signinform()


def area_chapters():
    """A film with chapters named "Chapitre 01" and default subtitles in Estonian. main() takes pictures while the finger scrubs."""
    film = f"items/page?id={movie('His Girl Friday')}"
    return [*start(), *link(film), *pause(4), *shot("page"), *tap("(?s)(Resume|Play).*", index=0), *pause(12), *tap("Got it"), *pause(5), *shot_now("playing"),
            *pause(6), *shot_now("playing-later"), *point(50, 50), *shot_now("controls"), *point(12, 81), *pause(2), *shot_now("panel"), *lift(1, "panel-lower"), *dismiss(), *pause(5),
            *point(50, 50), *tap("(?i).*chapters.*", index=0), *pause(2), *shot_now("panel-by-name"), *dismiss(), *pause(5),
            *point(50, 50), *tap("Audio & subtitles"), *pause(2), *shot_now("tracks"), *dismiss(), *pause(5),
            *point(50, 50), '- swipe:\n    start: "8%,85%"\n    end: "45%,85%"\n    duration: 7000']


def adb_chapters():
    visit_link(f"items/page?id={movie('His Girl Friday')}")
    snap("page")
    press("(Resume|Play).*", playing=False)
    time.sleep(12)
    press("Got it", playing=False)
    for name in ("playing", "playing-later"):
        time.sleep(4)
        snap(name)
    controls()
    snap("controls")
    press("Audio & subtitles", playing=False)
    snap("tracks")
    press("Close", playing=False, index=1)  # the first one is all of the screen behind the panel
    press("Open chapters.*", playing=False)
    snap("panel")
    press("Chapter 3.*", playing=False)
    snap("chapter-3")
    press("Close", playing=False, index=1)  # the first one is all of the screen behind the panel
    press("Show controls", playing=False)
    snap("controls-chapter-3")
    bar = find("(?i)(playback )?position.*|.*[0-9] of [0-9].*", playing=False)
    print(f"scrubber: {bar[:1]}", flush=True)
    if bar:
        x1, y1, x2, y2 = bar[0]
        y, width = (y1 + y2) // 2, x2 - x1
        adb("shell", "input", "motionevent", "DOWN", str(x1 + width // 4), str(y))
        for part in range(26, 62, 5):
            adb("shell", "input", "motionevent", "MOVE", str(x1 + width * part // 100), str(y))
        time.sleep(1)
        snap("scrubbing")
        adb("shell", "input", "motionevent", "UP", str(x1 + width * 61 // 100), str(y))
        time.sleep(2)
        snap("scrubbed")


def jellyfin(path, method="GET", body=None):
    """The server as alex, from outside the phone."""
    request = urllib.request.Request(f"http://127.0.0.1:{state['server'].rsplit(':', 1)[1]}{path}", None if body is None else json.dumps(body).encode(),
                                     {"Authorization": f'MediaBrowser Client="Walk", Device="Walk", DeviceId="walk-state", Version="1", Token="{state["token"]}"',
                                      "Content-Type": "application/json"}, method=method)
    with urllib.request.urlopen(request, timeout=30) as answer:
        text = answer.read()
    return json.loads(text) if text else None


def prepare(area):
    """What alex has watched and read, as the Home areas need it."""
    if area not in ("homeseen", "homeone"):
        return
    me = state["userId"]
    videos = lambda what: jellyfin(f"/Items?userId={me}&Recursive=true&IncludeItemTypes=Movie,Episode&Filters={what}&Limit=2000")["Items"]
    if area == "homeseen":
        # Whatever was watched or read after a chapter or an episode came makes that one old news.
        now = time.time()
        stamp = lambda minutes: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now - minutes * 60))
        shows = {}
        for item in videos("IsPlayed") + videos("IsResumable"):
            if item.get("SeriesId"):
                shows[item["SeriesId"]] = item["Id"]
        for turn, item in enumerate(shows.values()):
            jellyfin(f"/UserItems/{item}/UserData?userId={me}", "POST", {"LastPlayedDate": stamp(30 + turn * 7)})
        library = jellyfin("/adafin/v1/manhwa/library")["series"]
        for turn, series in enumerate(entry for entry in library if entry.get("lastReadAt") and entry.get("resume")):
            jellyfin(f"/UserItems/{series['resume']['chapterId']}/UserData?userId={me}", "POST", {"PlaybackPositionTicks": 20_000, "LastPlayedDate": stamp(33 + turn * 7)})
        return
    keep = {movie("Night of the Living Dead"), show("The Beverly Hillbillies")}
    for item in videos("IsPlayed") + videos("IsResumable"):
        if item["Id"] not in keep and item.get("SeriesId") not in keep:
            jellyfin(f"/UserPlayedItems/{item['Id']}?userId={me}", "DELETE")
    for series in state["manhwa"].values():
        for chapter in series["chapters"]:
            jellyfin(f"/UserPlayedItems/{chapter}?userId={me}", "DELETE")


def groups_log(area, stop):
    """Writes down each change of the server's groups and of what alex plays. In `member`, sam joins the first group."""
    server = f"http://127.0.0.1:{state['server'].rsplit(':', 1)[1]}"

    def call(path, token="", body=None):
        client = 'MediaBrowser Client="Walk", Device="Walk", DeviceId="walk-sam", Version="1"' + (f', Token="{token}"' if token else "")
        request = urllib.request.Request(server + path, None if body is None else json.dumps(body).encode(),
                                         {"Authorization": client, "Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=10) as answer:
            text = answer.read()
        return json.loads(text) if text else None

    sam, last, joined, before = "", None, False, None
    with (out / f"groups-{area}.txt").open("w") as log:
        while not stop.wait(2):
            try:
                if not sam:
                    sam = call("/Users/AuthenticateByName", body={"Username": state["secondUser"], "Pw": state["password"]})["AccessToken"]
                    if any(state["secondUser"] in group["Participants"] for group in call("/SyncPlay/List", sam)):
                        call("/SyncPlay/Leave", sam, {})  # refused for somebody who is in no group
                    if area == "join":
                        call("/SyncPlay/New", sam, {"GroupName": "Film night"})
                        call("/SyncPlay/Queue", sam, {"ItemIds": [movie(name) for name in ("Charade", "Metropolis", "The Kid")], "Mode": "Queue"})
                groups = call("/SyncPlay/List", sam)
                on = [(item["NowPlayingItem"]["Name"], item["PlayState"].get("IsPaused"), item["PlayState"].get("PositionTicks", 0) // 10_000_000)
                      for item in call("/Sessions", state["token"]) if item.get("NowPlayingItem")]
                seen = [(group["GroupId"][:8], group["GroupName"], group["State"], group["Participants"]) for group in groups]
                if (seen, on) != last:
                    last = (seen, on)
                    log.write(f"{time.strftime('%H:%M:%S', time.gmtime())} groups {seen} playing {on}\n")
                # A group from the walk before may still be there when this one starts.
                before = {group["GroupId"] for group in groups} if before is None else before
                fresh = [group["GroupId"] for group in groups if group["GroupId"] not in before]
                if area == "member" and fresh and not joined:
                    joined = True
                    call("/SyncPlay/Join", sam, {"GroupId": fresh[0]})
            except Exception as error:  # the walk goes on without the log
                log.write(f"{time.strftime('%H:%M:%S', time.gmtime())} {error!r}\n")
            log.flush()


def overview_pages():
    """A long description closed, open and closed again, on a film and a show."""
    steps = []
    for name, path, words in (("film", f"items/page?id={movie('Night of the Living Dead')}", "A ragtag group"), ("show", f"series/{show('The Beverly Hillbillies')}", "Jed Clampett")):
        steps += [*start(), *link(path), *pause(3), *shot(name), *tap(f"(?s){words}.*", index=0), *pause(1), *shot(f"{name}-open"),
                  *tap(f"(?s){words}.*", index=0), *pause(1), *shot(f"{name}-closed")]
    return steps


def area_overview():
    """The description, then the pages whose card rows moved to the screen's margin."""
    steps = overview_pages()
    for name, path, screens in (("film", f"items/page?id={movie('Night of the Living Dead')}", 2), ("show", f"series/{show('The Beverly Hillbillies')}", 3),
                                ("episode", f"items/page?id={state['episode']}", 2), ("coming-up", "upcoming", 1), ("favorites", "favorites", 1)):
        steps += [*start(), *link(path), *pause(3), *shot(f"{name}-top")]
        for number in range(1, screens + 1):
            steps += [*down(), *shot(f"{name}-lower-{number}")]
    return [*steps, *start(), *WATCH, *pause(3), *down(), *shot("watch-rows"), *start(), *READ, *pause(3), *down(), *shot("read-rows")]


def area_overviewlarge():
    """The description with larger system text."""
    return overview_pages()


def area_subtitle():
    """The Download sheet's subtitle row: first by itself, then after the audio's menu; then the open-source licences."""
    sheet = [*start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3), *hold("Download", index=0), *pause(3)]
    by_text = tap("(?s)(Subtitles[:, ]*)?English.*", below="Audio.*")
    by_place = point(80, 78 if ios else 85)
    return [*sheet, *by_text, *pause(2), *shot("by-text"),
            *sheet, *by_place, *pause(2), *shot("by-place"), *tap("None"), *pause(2), *shot("picked-none"),
            *sheet, *point(80, 72 if ios else 80), *pause(2), *shot("audio"), *tap("Japanese"), *pause(3), *shot("audio-picked"), *by_place, *pause(2), *shot("after-audio"),
            *sheet, *point(80, 66 if ios else 74), *pause(2), *tap("4 Mb/s"), *pause(3), *by_place, *pause(2), *shot("after-quality"),
            *[step for turn in range(1, 5) for step in (*start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3),
              *tap("More options|More"), *pause(1), *shot(f"more-{turn}"), *tap("Watch together"), *pause(2), *shot(f"together-{turn}"))],
            *start(), *link("settings/about/page"), *pause(2), *tap("Open-source licen[cs]es"), *pause(3), *shot("licences")]


def area_fixes():
    """Pair with TV, Create watchlist, Download and Watch together once more, and the bar's title in Settings."""
    lift = ['- swipe:\n    start: "50%,75%"\n    end: "50%,48%"\n    duration: 1200']
    film = [*start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3)]
    together = [*tap("More options|More"), *pause(1), *tap("Watch together"), *pause(2)]
    row = lambda value: tap(f"(?s)([A-Z][a-z]+[:, ]*)?{value}", index=0)
    return [*start(), *link("companion-login"), *pause(2), *shot("pair-empty"), *type_("123456"), *pause(1), *shot("pair-typed"), *tap("Connect TV"), *pause(4), *shot("pair-wrong-code"),
            *start(), *link("watchlists/create"), *pause(2), *shot("watchlist-empty"),
            *type_("Friday films"), *tap("(?i)description.*", index=0), *tap("(?i)description.*", index=1), *type_("Something short for the end of the week"), *shot("watchlist-both-fields"),
            '- swipe:\n    start: "50%,55%"\n    end: "50%,18%"\n    duration: 600', *pause(1), *shot("watchlist-end-keyboard"),
            *(tap("Close") if ios else ["- back", "- back"]), *pause(2), *shot("watchlist-closed"),
            *film, *hold("Download", index=0), *pause(2), *shot("film-download"), *row("Max"), *pause(1), *shot("quality-menu"), *tap("4 Mb/s"), *pause(1), *shot("quality-picked"),
            *row("English.*"), *pause(1), *shot("audio-menu"), *tap("English.*", index=0), *pause(3),
            *tap("(?s)(Subtitles[:, ]*)?English.*", below="Audio.*"), *pause(2), *shot("subtitle-menu"), *tap("(?i)none"), *pause(2), *shot("subtitle-picked"),
            *start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(3), *lift, *pause(1), *tap("(?i)download.*", rightOf="[0-9]+ episodes"), *pause(2), *shot("season-download"),
            *film, *together, *shot("together-none"), *tap("Close"), *pause(2), *shot("together-closed"),
            *together, *tap("New group"), *pause(5), *shot("together-group"), *tap("Switch to another group"), *pause(2), *shot("together-switch"), *tap("Close"), *pause(2), *shot("together-switch-closed"),
            *start(), *link("settings/about/page"), *pause(2), *shot("about"), *tap("(?i).*licen[cs]es.*"), *pause(2), *shot("licenses")]


def area_headfade():
    """The header over a white and a normal picture as the page scrolls. main() turns Reduce Motion on, so slides stay put."""
    drag = lambda points: [f'- swipe:\n    start: "200,560"\n    end: "200,{560 - points}"\n    duration: 1500']
    turn = ['- swipe:\n    start: "85%,28%"\n    end: "15%,28%"\n    duration: 300']

    def heights(name):
        steps = [*pause(2), *shot_now(f"{name}-0")]
        for total, more in HEAD_STEPS:
            steps += [*drag(more + 10), *shot_now(f"{name}-{total}")]
        return [*steps, '- swipe:\n    start: "200,250"\n    end: "200,590"\n    duration: 1500', *pause(3), *shot_now(f"{name}-back")]

    return [*start(), *READ, *heights("read-white"), *start(), *heights("home-white"), *start(), *turn, *heights("home-normal"),
            *start(), *turn, *turn, *turn, *pause(1), *shot_now("quick-next"), *start(), *point(50, 30), *pause(3), *shot("tap-picture"),
            *start(), *tap("(?s)Resume.*", index=0), *pause(5), *shot_now("tap-resume"),
            # The account button, faded but still partly below the status bar, then back at the top.
            *start(), *drag(40), *shot_now("scrolled-30"), '- tapOn:\n    point: "360,70"', *pause(3), *shot("tap-faded-account"),
            *start(), *drag(40), '- swipe:\n    start: "200,450"\n    end: "200,520"\n    duration: 1500', *pause(2),
            '- tapOn:\n    point: "360,84"', *pause(3), *shot("tap-account-back")]


def drag(points, y=1490):
    """Held still before it lets go, so the page doesn't run on."""
    far = round((abs(points) + 8) * 2.625) * (1 if points > 0 else -1)
    moves = "; ".join(f"input motionevent MOVE 540 {y - far * n // 8}" for n in range(1, 9))
    adb("shell", f"input motionevent DOWN 540 {y}; {moves}; sleep 0.4; input motionevent UP 540 {y - far}")
    time.sleep(1)


def adb_headnormal():
    """The header over a normal picture: only the first slide's cover is white."""
    adb("shell", "settings", "put", "global", "transition_animation_scale", "0")
    fresh_home()
    for _ in range(2):
        finger(920, 670, 160, 670, 300)
        time.sleep(2)
    snap("0")
    for total, more in HEAD_STEPS:
        drag(more)
        snap(str(total))
    adb("shell", "settings", "put", "global", "transition_animation_scale", "1")


def adb_headfade():
    adb("shell", "settings", "put", "global", "transition_animation_scale", "0")

    for name in ("read-white", "home-white", "home-normal"):
        fresh_home()
        if name == "read-white":
            adb("shell", "input", "tap", "548", "2235")
            time.sleep(4)
        if name == "home-normal":
            finger(920, 670, 160, 670, 300)
            time.sleep(2)
        snap(f"{name}-0")
        for total, more in HEAD_STEPS:
            drag(more)
            snap(f"{name}-{total}")
        drag(-315, 900)
        time.sleep(3)
        snap(f"{name}-back")
    # The account button, faded but still partly below the status bar, then back at the top.
    fresh_home()
    drag(30)
    snap("scrolled-30")
    adb("shell", "input", "tap", "966", "160")
    time.sleep(4)
    snap("tap-faded-account")
    fresh_home()
    drag(30)
    drag(-40, 1200)
    time.sleep(2)
    adb("shell", "input", "tap", "966", "194")
    time.sleep(4)
    snap("tap-account-back")
    adb("shell", "settings", "put", "global", "transition_animation_scale", "1")


def adb_headback():
    """Home and Read, scrolled a little, lose the server and get it back: each must return with its header."""
    adb("shell", "settings", "put", "global", "transition_animation_scale", "0")
    for name in ("home", "read"):
        fresh_home()
        if name == "read":
            adb("shell", "input", "tap", "548", "2235")
            time.sleep(4)
        snap(f"{name}-first")
        drag(40)
        snap(f"{name}-scrolled-40")
        adb("shell", "cmd", "connectivity", "airplane-mode", "enable")
        for wait_for in (6, 12, 20):
            time.sleep(wait_for)
            snap(f"{name}-offline")
        adb("shell", "cmd", "connectivity", "airplane-mode", "disable")
        for wait_for in (6, 12, 20):
            time.sleep(wait_for)
            snap(f"{name}-online")
        adb("shell", "input", "tap", "966", "194")
        time.sleep(4)
        snap(f"{name}-account")
    adb("shell", "settings", "put", "global", "transition_animation_scale", "1")


def adb_homeflicks():
    """Home's big picture after quick swipes, twice: a slide still on its way has moved by the second picture, a stuck one hasn't."""
    adb("shell", "settings", "put", "global", "transition_animation_scale", "1")
    for turn in range(1, 13):
        fresh_home()
        for _ in range(4):
            finger(920, 670, 160, 670, 120 if turn > 8 else 300)
            time.sleep(0.1)
        time.sleep(2)
        snap(f"four-{turn}-2s")
        time.sleep(1.5)
        snap(f"four-{turn}-4s")
    # One short flick must turn one slide, not fall back.
    fresh_home()
    snap("short-0")
    for turn in range(1, 17):
        finger(700, 670, 380, 670, 90)
        time.sleep(3)
        snap(f"short-{turn}")
    for turn in range(1, 9):
        fresh_home()
        snap(f"tap-{turn}-before")
        adb("shell", "input", "tap", "540", "670")
        time.sleep(5)
        snap(f"tap-{turn}-after")


def adb_homefingers():
    """One finger at a time on Home's big picture, each from a fresh start that has had time to load."""
    def ready(scale):
        adb("shell", "settings", "put", "global", "transition_animation_scale", scale)
        fresh_home()
        time.sleep(8)

    # Reduce Motion keeps the slides still, so only the finger can turn one. A slow
    # emulator draws few frames: the shorter the swipe, the less of it the app sees.
    for ms in (150, 300, 600, 1000):
        for turn in range(1, 7):
            ready("0")
            finger(760, 670, 280, 670, ms)
            time.sleep(1.5)
            snap(f"swipe-{ms}-{turn}-soon")
            time.sleep(2)
            snap(f"swipe-{ms}-{turn}-later")
    for name, scale in (("still", "0"), ("turning", "1")):
        for turn in range(1, 11):
            ready(scale)
            snap(f"tap-{name}-{turn}-before")
            adb("shell", "input", "tap", "540", "670")
            time.sleep(5)
            snap(f"tap-{name}-{turn}-after")
    adb("shell", "settings", "put", "global", "transition_animation_scale", "1")
    said = adb("shell", "dumpsys", "gfxinfo", APP).decode(errors="ignore")
    print("\n".join(re.findall(r"(?:Total frames|Janky frames|\d+th percentile).*", said)), flush=True)


def film_strip(folder, stop):
    """A picture of the simulator every second or so, until told to stop."""
    while not stop.is_set():
        subprocess.run(["xcrun", "simctl", "io", "booted", "screenshot", str(folder / f"{time.time():.1f}.png")], capture_output=True, check=False)
        stop.wait(0.7)


def area_menus():
    """A sheet opened from the More menu, over and over: it must outlast the menu's own way out."""
    film = movie("Night of the Living Dead")
    steps = []
    for turn in range(1, 5):
        for entry in ("Watch together", "File details"):
            steps += [*start(), *link(f"items/page?id={film}"), *pause(3), *tap("More options|More"), *pause(1),
                      *tap(entry), *pause(3), *shot(f"{entry.lower().replace(' ', '-')}-{turn}")]
    return steps


def area_large():
    """The poster cards again, for a run with larger system text."""
    return [*start(), *shot("home"), *down(2), *shot("home-rows"), *start(), *link("favorites"), *pause(2), *shot("favorites"),
            *start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3), *shot("film"), *down(3), *shot("film-end"),
            *start(), *DOWNLOADS, *pause(2), *shot("downloads"), *start(), *SEARCH, *pause(3), *shot("search")]


def area_player():
    return [*start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3),
            *tap("(?s)(Resume|Play).*", index=0), *pause(9), *tap("Got it"), *pause(4), *shot_now("playing"), *point(50, 50), *shot_now("controls"),
            *pause(5), *point(50, 50), *(tap("(?i).*subtitle.*|.*audio.*", index=0) if ios else point(7, 11)), *pause(2), *shot_now("tracks"), *dismiss(), *pause(5),
            *point(50, 50), *tap("(?i).*settings.*|.*more.*|.*options.*", index=0), *pause(1), *shot_now("menu"), *dismiss(), *pause(5), *point(50, 50), *shot_now("controls-again"), *tap("(?i)close.*|.*back.*", index=0),
            *pause(3), *shot("after"),
            *start(), *HOME, *down(), *tap("(?s).*Beverly Hillbillies.*left.*", index=0), *pause(8), *point(50, 50), *shot_now("episode")]


def area_read():
    return [*start(), *READ, *pause(3), *shot("top"), *down(), *shot("rows"), *down(3), *shot("end"),
            *start(), *link(f"manhwa/series/{manhwa('The Long Tower')}"), *pause(3), *shot("series"), *down(), *shot("series-chapters"),
            *down(6), *shot("series-far"), *up(9), *hold("(?s)Chapter 9[0-9].*", index=0), *pause(1), *shot("chapter-menu"), *dismiss(),
            *start(), *link(f"manhwa/series/{manhwa('Pepper&Carrot')}"), *pause(3), *shot("comic"),
            *tap("(?s)(Resume|Start reading|Read).*", index=0), *pause(5), *shot("reader"), *point(50, 50), *pause(1), *shot("reader-controls"),
            *tap("Chapters"), *pause(1), *shot("reader-chapters"), *dismiss(), *down(14), *pause(2), *shot("reader-end"),
            *leave(), *pause(2), *shot("reader-left")]


def area_downloads():
    return [*start(), *DOWNLOADS, *pause(2), *shot("empty"),
            *link(f"items/page?id={movie('Charade')}"), *pause(3), *tap_download(), *pause(3), *shot("film-tapped"),
            *start(), *link(f"manhwa/series/{manhwa('Office Moon')}"), *pause(3), *tap("Next [0-9]+", index=0), *pause(2), *shot("chapters-tapped"),
            *tap("(?i)download"), *pause(4), *shot("chapters-started"),
            *start(), *DOWNLOADS, *pause(3), *shot("active"), *pause(15), *shot("later"), *tap("Edit"), *pause(1), *shot("edit"), *tap("Done"), *(tap("Retry failed|Retry.*") if ios else []), *pause(20), *shot("after-retry"),
            *tap("More"), *pause(1), *shot("more"), *dismiss(), *link("download-settings"), *pause(1), *shot("settings")]


def area_search():
    return [*start(), *SEARCH, *pause(4), *shot("start"), *down(), *shot("start-rows"), *down(3), *shot("start-end"), *up(6),
            *search_for("night"), *pause(4), *shot("results"),
            *close_keyboard(), *down(), *shot("results-lower"),
            *(tap("(?i)night") if ios else tap_id("search-field")), "- eraseText", *type_("zzqx"), *pause(4), *shot("none"),
            *start(), *SEARCH, *link("requests"), *pause(3), *shot("requests")]


def area_requests():
    return [*start(), *SEARCH, *pause(4), *search_for("severance"), *pause(5),
            *close_keyboard(), *shot("add"), *point(30, 34), *pause(4), *shot("title"),
            *down(), *shot("title-lower"), *tap("Select all"), *pause(1), *shot("seasons"),
            *tap("Request [0-9]+ seasons?"), *pause(4), *shot("sent"),
            *start(), *SEARCH, *link("requests"), *pause(3), *shot("pending"), *tap("(?s).*Severance.*", index=0), *pause(2), *shot("pending-open"),
            *leave(), *hold("(?s).*Severance.*", index=0), *pause(1), *shot("pending-menu"), *tap("(?i)cancel request.*"), *pause(1), *shot("cancel-confirm"),
            *tap("(?i)cancel request.*"), *pause(3), *shot("cancelled")]


def tunes(kind, name):
    group = state["music"][kind]
    return group.get(name) or next(value for key, value in group.items() if key.startswith(name))


def open_music(path, seconds=3):
    return [*start(), *link(f"music/{path}"), *pause(seconds)]


def player_bar():
    """The bar over the tabs, by the song that plays."""
    return tap("(?s).*Halden Wave", index=0)


def area_music():
    library = state["music"]["library"]
    lights, signal = tunes("albums", "Northern Lights"), tunes("albums", "Slow Signal")
    return [*start(), *WATCH, *pause(2), *down(4), *shot("watch-end"), *tap("(?s)Music.*"), *pause(4), *shot("for-you"), *down(), *shot("for-you-lower"), *down(2), *shot("for-you-end"), *up(5),
            *tap("Albums"), *pause(3), *shot("albums"), *down(), *shot("albums-lower"), *up(2),
            *tap("Artists"), *pause(3), *shot("artists"), *down(), *shot("artists-lower"),
            *tap("Playlists"), *pause(3), *shot("playlists"), *tap("(?s)(Sort by.*|Newest first|A to Z)", index=0), *pause(1), *shot("playlists-sort"), *dismiss(),
            *tap("New playlist"), *pause(2), *shot("playlist-new"), *type_("Sunday morning"), *pause(1), *shot("playlist-new-named"), *tap("(?i)create.*", index=0), *pause(4), *shot("playlist-created"),
            *open_music(f"album/{lights}"), *shot("album"), *down(), *shot("album-lower"), *down(2), *shot("album-end"),
            *up(4), *hold("(?s)Aurora.*", index=0), *pause(2), *shot("song-options"), *down(), *shot("song-options-lower"), *tap("Add to playlist"), *pause(2), *shot("playlist-picker"),
            *open_music(f"album/{signal}"), *down(), *shot("album-discs"),
            *open_music(f"album/{tunes('albums', 'Letters')}"), *shot("album-long"),
            *open_music(f"album/{tunes('albums', 'Demos')}"), *shot("album-no-cover"),
            *open_music(f"album/{tunes('albums', 'Common Ground')}"), *shot("album-various"),
            *open_music(f"artist/{tunes('artists', 'Halden')}"), *shot("artist"), *down(), *shot("artist-lower"), *down(2), *shot("artist-end"),
            *open_music(f"artist/{tunes('artists', 'Nobody')}"), *shot("artist-no-picture"),
            *open_music(f"playlist/{tunes('playlists', 'Morning run')}"), *shot("playlist"), *down(), *shot("playlist-lower"), *up(2),
            *tap("Playlist options"), *pause(2), *shot("playlist-options"),
            *open_music(f"playlist/{tunes('playlists', 'Someday')}"), *shot("playlist-empty")]


def area_musicplay():
    lights = tunes("albums", "Northern Lights")
    return [*open_music(f"album/{lights}"), *tap("(?s)Snowblind.*", index=0), *pause(6), *shot_now("row-playing"), *tap("Play", index=0), *pause(5), *shot_now("album-playing"),
            *HOME, *pause(3), *shot_now("mini-home"), *DOWNLOADS, *pause(2), *shot_now("mini-downloads"), *HOME, *pause(1),
            *player_bar(), *pause(3), *shot_now("now-playing"),
            *tap("Pause"), *pause(2), *shot_now("paused"), *tap("Play"), *tap("Shuffle"), *tap("Repeat is off"), *pause(1), *shot_now("modes"),
            *tap("(?s)Queue, .*"), *pause(2), *shot_now("queue"), *tap("(?s)Queue, .*"), *pause(1),
            *tap("(?s)Options for .*"), *pause(2), *shot_now("options"), *down(), *pause(1), *shot_now("options-lower"),
            *tap("Go to artist"), *pause(4), *shot_now("artist-from-player")]


def area_musiclarge():
    lights = tunes("albums", "Northern Lights")
    return [*open_music(f"{state['music']['library']}/suggestions"), *shot("for-you"), *tap("Playlists"), *pause(2), *shot("playlists"),
            *open_music(f"album/{lights}"), *shot("album"), *down(), *shot("album-lower"),
            *hold("(?s)(Aurora|Snowblind|Lantern).*", index=0), *pause(2), *shot("options"),
            *open_music(f"artist/{tunes('artists', 'Halden')}"), *shot("artist"),
            *([*open_music(f"album/{lights}"), *tap("Play", index=0), *pause(5), *shot_now("mini"),
               *player_bar(), *pause(3), *shot_now("now-playing"), *tap("(?s)Queue, .*"), *pause(2), *shot_now("queue")] if ios else [])]


# While a song plays its bars never stand still, and Maestro waits minutes for them to at every step. So on
# Android the player is walked with adb: the song is paused to read what is on the screen, and plays on for the tap.
def adb(*args, **more):
    return subprocess.run(["adb", *args], capture_output=True, timeout=60, check=False, **more).stdout


def snap(name):
    global shot_number
    shot_number += 1
    (out / f"{area_name}-{shot_number:02d}-{name}.png").write_bytes(adb("exec-out", "screencap", "-p"))


def find(pattern, playing=True):
    """Where everything stands that the screen reader would call `pattern`."""
    if playing:
        adb("shell", "input", "keyevent", "127")
        time.sleep(1.5)
    found = []
    for _ in range(4):
        adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
        nodes = re.findall(r"<node [^>]*>", adb("exec-out", "cat", "/sdcard/ui.xml").decode(errors="ignore"))
        for node in nodes:
            told = html.unescape(" ".join(re.findall(r'(?:text|content-desc)="([^"]*)"', node))).strip()
            if re.fullmatch(pattern, told, re.S):
                found.append([int(n) for n in re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', node).groups()])
        if found:
            break
        time.sleep(1)
    if playing:
        adb("shell", "input", "keyevent", "126")
        time.sleep(1)
    return found


def press(pattern, playing=True, long=False, index=0):
    found = find(pattern, playing)
    print(f"press {pattern}: {found[index:index + 1]}", flush=True)
    if len(found) > index:
        x1, y1, x2, y2 = found[index]
        x, y = str((x1 + x2) // 2), str((y1 + y2) // 2)
        adb("shell", "input", *(["swipe", x, y, x, y, "700"] if long else ["tap", x, y]))
    time.sleep(2.5)


def visit(path):
    visit_link(f"music/{path}")


def visit_link(path):
    adb("shell", "am", "force-stop", APP)
    adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(12)
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", f"adafin://{path}", APP)
    time.sleep(6)


def adb_musicplay():
    visit(f"album/{tunes('albums', 'Northern Lights')}")
    press("Snowblind.*", playing=False)
    time.sleep(3)
    snap("row-playing")
    press("Home.*")
    snap("mini-home")
    press("Downloads.*")
    snap("mini-downloads")
    press("Home.*")
    press("[^,]*, Halden Wave")
    snap("now-playing")
    adb("shell", "input", "keyevent", "127")
    time.sleep(1)
    snap("paused")
    adb("shell", "input", "keyevent", "126")
    press("Shuffle")
    press("Repeat is off")
    snap("modes")
    press("Queue, .*")
    snap("queue")
    press("Queue, .*")
    press("Options for .*")
    snap("options")
    adb("shell", "input", "swipe", "540", "1800", "540", "900", "400")
    time.sleep(2)
    snap("options-lower")
    press("Go to artist")
    time.sleep(3)
    snap("artist-from-player")


def heard(when):
    """What Android's own media session says is playing."""
    said = adb("shell", "dumpsys", "media_session").decode(errors="ignore")
    lines = [line.strip() for line in said.splitlines() if re.search(r"package=|state=PlaybackState|description=", line)]
    with (out / "media-session.txt").open("a") as log:
        log.write(f"== {when}\n" + "\n".join(lines) + "\n")


def drag_row(title, rows):
    """Drag a song in the queue by its handle, which stands right of its remove button."""
    found = find(f"Remove {title} from the queue")
    print(f"drag {title}: {found[:1]}", flush=True)
    if found:
        x1, y1, x2, y2 = found[0]
        x, y, row = str(x2 + 70), (y1 + y2) // 2, 158
        adb("shell", "input", "swipe", x, str(y), x, str(y + rows * row), "1800")
    time.sleep(2.5)


def adb_musicqueue():
    visit(f"album/{tunes('albums', 'Northern Lights')}")
    press("Snowblind.*", playing=False)
    press("[^,]*, Halden Wave")
    press("Queue, .*")
    snap("queue")
    drag_row("Lantern", 2)
    snap("moved-down")
    drag_row("Ember", -3)
    snap("moved-up")
    press("Remove Borealis from the queue")
    snap("removed")
    heard("before the next song")
    press("Next song")
    time.sleep(2)
    snap("next-song")
    heard("after the next song")


def adb_musiclock():
    visit(f"album/{tunes('albums', 'Northern Lights')}")
    press("Aurora.*", playing=False)
    time.sleep(4)
    heard("playing in the app")
    adb("shell", "input", "keyevent", "3")
    time.sleep(3)
    adb("shell", "cmd", "statusbar", "expand-notifications")
    time.sleep(8)
    snap("notification")
    # The shade is not in the screen reader's tree in time, so by place: the player's Next.
    adb("shell", "input", "tap", "971", "911")
    time.sleep(3)
    snap("notification-next")
    heard("after Next in the notification")
    adb("shell", "cmd", "statusbar", "collapse")
    # Without a PIN the emulator has no lock screen.
    adb("shell", "locksettings", "set-pin", "1111")
    adb("shell", "input", "keyevent", "223")
    time.sleep(25)
    heard("25 s after the screen went off")
    adb("shell", "input", "keyevent", "224")
    time.sleep(6)
    snap("lock-screen")
    adb("shell", "input", "tap", "932", "789")
    time.sleep(3)
    snap("lock-screen-paused")
    heard("after Pause on the lock screen")
    adb("shell", "locksettings", "clear", "--old", "1111")


def adb_musicoffline():
    boats = tunes("albums", "Paper Boats")
    visit(f"album/{boats}")
    press("Download all songs", playing=False)
    snap("downloading")
    time.sleep(30)
    snap("downloaded")
    adb("shell", "cmd", "connectivity", "airplane-mode", "enable")
    time.sleep(4)
    visit(f"album/{boats}")
    snap("album-offline")
    press("Tangerine.*", playing=False)
    time.sleep(4)
    snap("playing-offline")
    heard("a downloaded song without a network")
    time.sleep(8)
    heard("8 s later")
    press("Downloads.*")
    snap("downloads-offline")
    adb("shell", "cmd", "connectivity", "airplane-mode", "disable")
    time.sleep(8)


def controls():
    """Pause the video and show its controls, which then stay."""
    adb("shell", "input", "keyevent", "127")
    time.sleep(2)
    press("Show controls", playing=False)


def adb_video():
    visit_link(f"items/page?id={movie('Night of the Living Dead')}")
    press("(Resume|Play).*", playing=False)
    time.sleep(12)
    press("Got it", playing=False)
    snap("film-playing")
    controls()
    snap("film-controls")
    heard("film paused")
    press("Audio & subtitles", playing=False)
    snap("film-tracks")
    press("(?i).*japanese.*", playing=False)
    snap("film-japanese")
    press("(?i).*french.*", playing=False)
    snap("film-french")
    press("Close", playing=False)
    adb("shell", "input", "keyevent", "126")
    time.sleep(9)
    snap("film-playing-french")
    controls()
    press("More", playing=False)
    snap("film-more")
    press("Close", playing=False)
    press("Skip forward.*", playing=False)
    snap("film-skipped")
    press("Close player", playing=False)
    time.sleep(3)
    snap("film-closed")
    visit_link(f"series/{show('The Beverly Hillbillies')}")
    press("Resume.*", playing=False)
    time.sleep(12)
    controls()
    snap("episode-controls")
    press("Episodes", playing=False)
    snap("episode-list")
    press("Close", playing=False)
    press("Next episode", playing=False)
    time.sleep(10)
    controls()
    snap("episode-next")
    heard("next episode")


def adb_musicplaylarge():
    visit(f"album/{tunes('albums', 'Northern Lights')}")
    press("Play", playing=False)
    time.sleep(3)
    snap("mini")
    press("[^,]*, Halden Wave")
    snap("now-playing")
    press("Queue, .*")
    snap("queue")


def adb_nowplayinglarge():
    """Now Playing with larger system text and songs whose titles reach below the line."""
    for album, song, artist in (("Paper Boats", "Tangerine", "Mira Solen"), ("Northern Lights", "Sleepwalking", "Halden Wave")):
        visit(f"album/{tunes('albums', album)}")
        snap(f"album-{song.lower()}")
        press(f"{song}.*", playing=False)
        time.sleep(3)
        press(f".*, {artist}")
        snap(song.lower())


def adb_nowplayinglargest():
    adb_nowplayinglarge()


SETTINGS = ["hide-libraries", "playback-controls", "audio-subtitles", "advanced", "advanced/player",
            "advanced/streaming", "advanced/audio-subtitles", "music", "appearance", "plugins", "network", "logs",
            "segment-skip", "about"]


def area_settings():
    steps = [*start(), *link("settings"), *shot("root"), *down(), *shot("root-lower")]
    for name in SETTINGS:
        label = name.replace("/", "-")
        steps += [*start(), *link(f"settings/{name}/page"), *shot(label), *down(), *shot(f"{label}-lower"), *down(2), *shot(f"{label}-end")]
    return steps + [*start(), *link("settings/plugins/seerr/page"), *shot("seerr"), *start(), *link("switch-account"), *shot("switch-account"),
                    *start(), *link("sessions"), *shot("sessions"), *start(), *link("favorites"), *shot("favorites")]


AREAS = [
    "signin", "home", "watch", "detail", "player", "read", "downloads", "search", "requests", "settings",
]


def main():
    global area_name, shot_number
    flows = out / "flows"
    flows.mkdir(parents=True, exist_ok=True)
    maestro = os.environ.get("MAESTRO", str(Path.home() / ".maestro/bin/maestro"))
    larger = False
    for area in only or AREAS:
        area_name, shot_number = area, 0
        failed = False
        if "large" in area:
            command = ["xcrun", "simctl", "ui", "booted", "content_size", "accessibility-medium"] if ios else \
                ["adb", "shell", "settings", "put", "system", "font_scale", "2.0" if "largest" in area else "1.5"]
            subprocess.run(command, check=False)
            larger = True
        elif larger:
            command = ["xcrun", "simctl", "ui", "booted", "content_size", "large"] if ios else ["adb", "shell", "settings", "put", "system", "font_scale", "1.0"]
            subprocess.run(command, check=False)
            larger = False
        try:
            prepare(area)
        except Exception as error:  # the area is still worth its pictures
            print(f"{area}: could not prepare the server: {error!r}", flush=True)
        if ios and area == "headfade":
            subprocess.run(["xcrun", "simctl", "spawn", "booted", "defaults", "write", "com.apple.Accessibility", "ReduceMotionEnabled", "-bool", "true"], check=False)
        by_hand = None if ios else globals().get(f"adb_{area}")
        if by_hand:
            print(f"::group::{area}", flush=True)
            by_hand()
            if os.environ.get("WALK_KEEP"):
                subprocess.run(["bash", str(ROOT / "keep.sh"), str(out), os.environ["WALK_KEEP"], area], cwd=ROOT.parents[1])
            print("::endgroup::", flush=True)
            continue
        flow = flows / f"{area}.yml"
        flow.write_text(f"appId: {APP}\n---\n" + "\n".join(globals()[f"area_{area}"]()) + "\n")
        print(f"::group::{area}", flush=True)
        stop, strip = threading.Event(), out / "strip"
        if ios and area in ("heropull", "chapters"):
            strip.mkdir(exist_ok=True)
            threading.Thread(target=film_strip, args=(strip, stop), daemon=True).start()
        if area in ("rejoin", "rejoinpaused", "member", "lone", "join", "pausedvideo"):
            threading.Thread(target=groups_log, args=(area, stop), daemon=True).start()
        # The simulator's driver gives up or hangs now and then. Only the sign-in may run again: it starts from a clean app.
        for attempt in range(1, 3 if area == "signin" else 2):
            try:
                done = subprocess.run([maestro, "test", "--test-output-dir", str(out / "maestro" / area), str(flow)], timeout=1500, cwd=out)
                print(f"{area}, try {attempt}: exit {done.returncode}")
                failed = done.returncode != 0
            except subprocess.TimeoutExpired:
                print(f"{area}, try {attempt}: timed out")
                failed = True
            if not failed:
                break
        stop.set()
        if ios and area in ("heropull", "chapters"):
            for number, picture in enumerate(sorted(strip.glob("*.png"))[-24:], 1):
                picture.rename(out / f"{area}-{number + shot_number:02d}-strip.png")
        if os.environ.get("WALK_KEEP"):
            # Each area is there to look at as soon as it is walked.
            subprocess.run(["bash", str(ROOT / "keep.sh"), str(out), os.environ["WALK_KEEP"], area], cwd=ROOT.parents[1])
        print("::endgroup::", flush=True)
        if area == "signin" and failed:
            sys.exit("The walk could not sign in, so it stops here.")


main()
