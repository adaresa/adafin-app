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
        *tap_id("login-connect"), *wait("(?i).*(couldn.t|could not|cannot|can.t) (reach|connect).*", 25), *shot("not-reached"), *tap("OK"),
        *fill("login-server-url", state["server"].removeprefix("http://")),
        # Nothing after this can work without the login page.
        *tap_id("login-connect"), "- extendedWaitUntil:\n    visible: \"Username\"\n    timeout: 60000",
        *shot("login"), *tap("More ways to log in"), *pause(1), *shot("login-more"), *tap("More ways to log in"),
        *tap("Username"), *type_(os.environ.get("WALK_USER", state["user"])), *shot("login-typing"), *tap("Password"), *type_("wrong"),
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


def submit_login():
    """The button by its id; the page's title may read the same."""
    return tap_id("login-submit") + tap("Log in", index=0)


def confirm_log_out():
    """The question's button, not the row behind it with the same words."""
    return point(67, 57) if ios else tap("(?i)log ?out", below="You can sign in again.*", above="Cancel")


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


def area_menus():
    """A sheet opened from the More menu, over and over: it must outlast the menu's own way out."""
    film = movie("Night of the Living Dead")
    steps = []
    for turn in range(1, 5):
        for entry in ("Watch together", "File details"):
            steps += [*start(), *link(f"items/page?id={film}"), *pause(3), *tap("More options|More"), *pause(1),
                      *tap(entry), *pause(3), *shot(f"{entry.lower().replace(' ', '-')}-{turn}")]
    return steps


def play_elsewhere():
    return [*start(), *link(f"items/page?id={movie('Charade')}"), *pause(3), *tap("More options|More"), *pause(1),
            *shot("more"), *tap("Play on another device"), *pause(4), *shot("devices")]


def area_alone():
    """Play on another device, with none there."""
    return play_elsewhere()


def area_remote():
    """The same with a second device on the server, which main() starts; then the film is sent to it."""
    return [*play_elsewhere(), "- tapOn:\n    text: '(?s)Living room TV.*'\n    optional: true\n    retryTapIfNoChange: false\n    waitToSettleTimeoutMs: 300",
            *shot_now("sent-at-once"), *shot_now("sent-2"), *shot_now("sent-3"), *shot_now("sent-4")]


def area_fresh():
    """Signed in from nothing, up to Home and no further: starts.py takes over."""
    return ["- launchApp:\n    clearState: true\n    permissions:\n      all: allow", *pause(6),
            *tap_id("login-server-url"), *type_(state["server"].removeprefix("http://")), *tap_id("login-connect"), *wait("Username", 25),
            *tap("Username"), *type_(os.environ.get("WALK_USER", state["user"])), *tap("Password"), *type_(state["password"]),
            *close_keyboard(), *submit_login(), *pause(6), *password_offer(), *tap_id("intro-done"), *pause(5), *shot("home")]


def little():
    return ['- swipe:\n    start: "50%,62%"\n    end: "50%,50%"\n    duration: 900'] + pause(1)


def area_tabs():
    """The four tabs, at the top and scrolled."""
    steps = []
    for name, tab in (("home", HOME), ("watch", WATCH), ("read", READ), ("downloads", DOWNLOADS)):
        steps += [*start(), *tab, *pause(3), *shot(name), *little(), *shot(f"{name}-little"), *down(), *shot(f"{name}-scrolled")]
    return steps


def area_titles():
    """A film and a show: the top, a little scrolled, their menus and the season picker."""
    steps = []
    for name, page in (("film", f"items/page?id={movie('Charade')}"), ("show", f"series/{show('The Beverly Hillbillies')}")):
        steps += [*start(), *link(page), *pause(4), *shot(name), *little(), *shot(f"{name}-little"), *down(), *shot(f"{name}-scrolled"), *up(3),
                  *tap("More options|More"), *pause(1), *shot(f"{name}-more")]
    return [*steps, *start(), *link(f"series/{show('The Beverly Hillbillies')}"), *pause(4), *tap("(?i).*choose a season.*|Season 2"), *pause(1), *shot("seasons")]


def area_sound():
    """An album, a song's menu, the small player bar and Now playing."""
    album = state["music"]["albums"]["Last Stop"]
    page = [*start(), *link(f"music/album/{album}"), *pause(4)]
    return [*page, *shot("album"), *little(), *shot("album-little"), *up(), *hold("(?s).*Afterglow.*", index=0), *pause(1), *shot("song-menu"),
            *page, *tap("Play"), *pause(6), *shot("bar"), *HOME, *pause(2), *shot("bar-home"), *link("now-playing"), *pause(2), *shot("now-playing"),
            *tap("(?i).*queue.*", index=0), *pause(2), *shot("queue")]


def area_prefs():
    """Settings, two of its pages with a choice open, and the question before logging out."""
    return [*start(), *link("settings"), *pause(2), *shot("root"), *little(), *shot("root-little"), *down(4), *shot("root-end"),
            *tap("(?i)log ?out"), *pause(1), *shot("logout"),
            *start(), *link("settings/audio-subtitles/page"), *pause(2), *shot("audio"), *tap("(?s)Subtitle language.*|System|None", index=0), *pause(1), *shot("audio-choice"),
            *start(), *link("settings/playback-controls/page"), *pause(2), *shot("playback"), *tap("1(.0)?[x×]|(?s)Default playback speed.*", index=0), *pause(1), *shot("playback-choice")]


def area_favorites():
    """Favorites with titles in it, a little scrolled, then with none left."""
    names = ("Charade", "The Lucy Show")
    steps = [*start(), *link("favorites"), *pause(4), *shot("full"), *little(), *shot("full-little"), *down(), *shot("full-scrolled"),
             *start(), *WATCH, *pause(2), *tap("Favorites"), *pause(3), *shot("from-watch")]
    for page in (f"items/page?id={movie(names[0])}", f"series/{show(names[1])}"):
        steps += [*start(), *link(page), *pause(4), *tap("(?s)Favorite.*|Remove from favorites.*", index=0), *pause(3)]
    return [*steps, *start(), *link("favorites"), *pause(4), *shot("empty")]


def area_reenter():
    """Signing in with the account kept behind its password."""
    return ["- launchApp:\n    clearState: true\n    permissions:\n      all: allow", *pause(6),
            *tap_id("login-server-url"), *type_(state["server"].removeprefix("http://")), *tap_id("login-connect"), *wait("Username", 25),
            *tap("(?i)save (this )?account.*"), *tap("Username"), *type_(os.environ.get("WALK_USER", state["user"])), *tap("Password"), *type_(state["password"]),
            *close_keyboard(), *submit_login(), *pause(6), *password_offer(), *tap("(?s)Re-enter password.*"), *pause(1), *shot("chosen"), *tap("Save"), *pause(4), *shot("after"),
            *tap_id("intro-done"), *pause(3), *start(), *link("settings"), *pause(2), *down(4), *tap("(?i)log ?out"), *pause(1), *confirm_log_out(), *pause(4),
            *tap("(?i).*alex.*", index=0), *pause(3), *shot("ask"), *tap("Password"), *type_("wrong"), *pause(1), *shot("typed"), *close_keyboard(), *pause(2), *shot("wrong")]


def area_controls():
    """The player with its controls up, upright and sideways, and its panels. By place on the screen: a playing film keeps Maestro from finding anything by its text."""
    show_ = [*point(50, 30)]
    play = [*start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(4), *tap("(?s)(Resume|Play).*", index=0), *pause(9), *tap("Got it"), *pause(4)]
    return [*play, *shot_now("playing"), *show_, *shot_now("controls"), *point(50, 50), *shot_now("paused"), *tap("Audio & subtitles"), *pause(1), *shot_now("tracks"), "- back", *pause(1), *shot_now("tracks-closed"),
            *tap("More"), *pause(1), *shot_now("more"), "- back", *pause(1), "- setOrientation: LANDSCAPE_LEFT", *pause(3), *shot_now("sideways"), *tap("Audio & subtitles"), *pause(1), *shot_now("sideways-tracks"),
            "- back", *pause(1), *tap("Close"), *pause(3), *shot_now("closed-sideways"), "- setOrientation: PORTRAIT"]


def swipe(start_, end_, ms):
    return [f'- swipe:\n    start: "{start_}%,30%"\n    end: "{end_}%,30%"\n    duration: {ms}\n    waitToSettleTimeoutMs: 300']


def area_slides():
    """Home's featured pictures under a finger: single swipes both ways, over the ends, then quick ones, then a tap."""
    steps = [*start(), *HOME, *pause(3)]
    for turn in range(1, 6):
        steps += [*shot_now(f"next-{turn}-before"), *swipe(85, 15, 200), *pause(0.8), *shot_now(f"next-{turn}-after")]
    for turn in range(1, 4):
        steps += [*shot_now(f"back-{turn}-before"), *swipe(15, 85, 200), *pause(0.8), *shot_now(f"back-{turn}-after")]
    for turn in range(1, 5):
        steps += [*swipe(80, 20, 80), *swipe(80, 20, 80), *swipe(80, 20, 80), *pause(1.5), *shot_now(f"quick-{turn}")]
    return [*steps, *point(50, 25), *pause(2), *shot("tapped")]


def area_turn():
    """The phone on its side: started that way, pages stay upright, a video turns, and the page stands again after it."""
    side, up = "- setOrientation: LANDSCAPE_LEFT", "- setOrientation: PORTRAIT"
    close = [*point(50, 30), *pause(0.5), *tap("Close|Close player")]
    return [side, *start(), *pause(2), *shot_now("home-started-sideways"), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3), *shot_now("film"),
            *start(), *link("settings"), *pause(2), *shot_now("settings"),
            *start(), *link(f"manhwa/series/{manhwa('Pepper&Carrot')}"), *pause(3), *tap("(?s)(Resume|Start reading|Read).*", index=0), *pause(4), *shot_now("reader"),
            up, *start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3), *tap("(?s)(Resume|Play).*", index=0), *pause(9), *tap("Got it"), *pause(2), *shot_now("video-upright"),
            side, *pause(3), *shot_now("video-sideways"), *point(50, 30), *shot_now("video-sideways-controls"), *close, *shot_now("closing"), *pause(3), *shot_now("closed"),
            up, *pause(2), *shot_now("closed-upright"), *little(), *shot_now("closed-scrolled")]


def area_menu_taps():
    """Taps on a film's page soon after it opens, five times over: the heart turns each time and the menu opens."""
    steps = []
    for turn in range(1, 6):
        steps += [*start(), *link(f"items/page?id={movie('Charade')}"), *pause(3), *tap("Favorite", index=0), *pause(1), *shot(f"heart-{turn}"), *tap("More options|More"), *pause(1), *shot(f"more-{turn}")]
    return steps


def area_sideways():
    """The app's own sheet with the phone on its side, and the same sheet upright."""
    film = [*start(), *link(f"items/page?id={movie('Charade')}"), "- setOrientation: PORTRAIT", *pause(3)]
    ask = [*tap("More options|More"), *pause(1), *tap("Play on another device"), *pause(4)]
    return [*film, *ask, *shot("upright"), *film, "- setOrientation: LANDSCAPE_LEFT", *pause(2), *ask, *shot("sideways"),
            "- setOrientation: PORTRAIT", *pause(2), *shot("turned-back")]


def area_keep():
    """Download all songs, on three albums, and the downloaded album's page."""
    steps = []
    for turn, album in enumerate(("Low Tide", "Slack Water", "Paper Lanterns"), 1):
        steps += [*start(), *link(f"music/album/{state['music']['albums'][album]}"), *pause(4), *tap("(?i)download all.*"), *pause(2), *shot(f"tapped-{turn}"), *pause(20), *shot(f"later-{turn}")]
    return [*steps, *start(), *DOWNLOADS, *pause(3), *shot("downloads"), *tap("(?s)Low Tide.*", index=0), *pause(3), *shot("album"), *down(), *shot("album-scrolled")]


def area_popups():
    """Android's menus: submenus, back out of them, and a delete question."""
    film = f"items/page?id={movie('Night of the Living Dead')}"
    more = [*start(), *link(film), *pause(3), *tap("More options|More"), *pause(1)]
    return [*more, *shot("more"), *tap("(?s)Quality.*", index=0), *pause(1), *shot("quality"),
            *(["- back"] if not ios else []), *pause(1), *shot("back-once"), *(["- back"] if not ios else []), *pause(1), *shot("back-twice"),
            *more, *tap("(?s)Subtitles.*", index=0), *pause(1), *shot("subtitles"),
            *more, *tap("Add to a watchlist"), *pause(2), *shot("watchlist"), *(["- back"] if not ios else dismiss()), *pause(1), *shot("watchlist-back"),
            *more, *tap("Play on another device"), *pause(2), *shot("other-device"),
            *start(), *WATCH, *tap("(?s)Movies, .*"), *pause(3), *hold("(?s)Charade.*", index=0), *pause(1), *shot("poster"),
            *(["- back"] if not ios else dismiss()), *pause(1), *shot("poster-back"),
            *tap("Name", index=0), *pause(1), *shot("sort"), *tap("(?i)more.*sort.*|more"), *pause(1), *shot("sort-all"), *(["- back"] if not ios else dismiss()),
            *start(), *READ, *pause(2), *hold("(?s).*Long Tower.*", index=0), *pause(1), *shot("continue"),
            *start(), *tap_id("account-button"), *pause(2), *down(), *tap("(?i)log ?out"), *pause(1), *shot("logout"),
            *(["- back"] if not ios else tap("Cancel")), *pause(1), *shot("logout-back"),
            *start(), *SEARCH, *pause(2), *search_for("charade"), *pause(4), *close_keyboard(), *hold("(?s)Charade.*", index=0), *pause(1), *shot("search-hold"),
            *tap("Mark as (played|watched)"), *pause(4), *hold("(?s)Charade.*", index=0), *pause(1), *shot("search-hold-again"),
            *tap("Mark as (unplayed|unwatched|not watched)"), *pause(2),
            *start(), *link("settings/audio-subtitles/page"), *pause(2), *tap("(?s)Subtitle language.*|System|None", index=0), *pause(1), *shot("settings-menu")]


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
            *tap("(?s)(Resume|Start reading|Read).*", index=0), *pause(4), *tap("Got it"), *pause(2), *shot("reader"), *point(50, 50), *pause(1), *shot("reader-controls"),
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


def area_music():
    music = state["music"]
    library, album, artist = music["library"], music["albums"]["Last Stop"], music["artists"]["Mina Okafor"]
    steps = [*start(), *WATCH, *pause(2), *down(4), *shot("watch-end")]
    for page in ("suggestions", "albums", "artists", "playlists"):
        steps += [*start(), *link(f"music/{library}/{page}"), *pause(3), *shot(page), *down(), *shot(f"{page}-lower")]
    return [*steps, *start(), *link(f"music/artist/{artist}"), *pause(3), *shot("artist"), *down(), *shot("artist-lower"),
            *start(), *link(f"music/playlist/{music['playlist']}"), *pause(3), *shot("playlist"), *down(), *shot("playlist-lower"),
            *start(), *link(f"music/album/{album}"), *pause(3), *shot("album"), *down(), *shot("album-lower"), *up(2),
            *hold("(?s).*Afterglow.*", index=0), *pause(1), *shot("track-menu"), *start(), *link(f"music/album/{album}"), *pause(3),
            *tap("(?s).*Afterglow.*", index=0), *pause(6), *shot("mini-player"), *link("now-playing"), *pause(2), *shot("now-playing"),
            *tap("(?i).*queue.*", index=0), *pause(2), *shot("queue"), *tap("(?i).*lyrics.*", index=0), *pause(2), *shot("lyrics"),
            *leave(), *pause(1), *shot("left"), *DOWNLOADS, *pause(2), *shot("mini-player-downloads")]


def area_colour():
    """What the accent fills or tints that no other area shows."""
    return [*start(), *SEARCH, *pause(3), *tap("Movies"), *pause(1), *shot("search-chip"),
            *start(), *WATCH, *tap("(?s)Movies, .*"), *pause(3), *tap("Filter by"), *pause(1), *tap("Not watched"), *pause(1), *shot("filter-chosen"),
            *dismiss(), *pause(2), *shot("filter-on"),
            *start(), *link(f"items/page?id={movie('Charade')}"), *pause(3), *down(), *shot("film-credits"), *down(), *shot("film-credits-lower"),
            *start(), *link("watchlists/create"), *pause(2), *shot("watchlist"), *start(), *link("companion-login"), *pause(2), *shot("companion-login"),
            *start(), *link("settings"), *pause(2), *tap("(?i).*quick connect.*", index=0), *pause(2), *shot("quick-connect")]


def password_offer():
    """The iPhone's own "Save Password?" lies over the app's sheet, with a Save of its own."""
    return tap("Not Now") + pause(2) if ios else []


def area_account():
    """Signing in with the account kept behind a PIN."""
    return ["- launchApp:\n    clearState: true\n    permissions:\n      all: allow", *pause(6),
            *tap_id("login-server-url"), *type_(state["server"].removeprefix("http://")), *tap_id("login-connect"), *wait("Username", 25),
            *shot("save-off"), *tap("(?i)save (this )?account.*"), *pause(1), *shot("save-on"),
            # Enter in the password logs in on an iPhone, so the switch comes first.
            *tap("Username"), *type_(os.environ.get("WALK_USER", state["user"])), *tap("Password"), *type_(state["password"]), *close_keyboard(), *submit_login(), *pause(6), *password_offer(), *shot("protection"),
            *tap("(?s)PIN code.*"), *pause(1), *shot("pin-step"), *tap("Choose another way"), *pause(1), *shot("pin-other-way"),
            *tap("(?s)PIN code.*"), *pause(1), *shot("pin-empty"), *type_("12"), *shot("pin-half"), *type_("34"), *pause(1), *shot("pin-full"),
            *tap("Save"), *pause(4), *shot("after"), *tap_id("intro-done"), *pause(3), *link("switch-account"), *pause(2), *shot("switch"),
            *start(), *link("settings"), *pause(2), *down(4), *shot("settings-end"), *tap("(?i)log ?out"), *pause(1), *shot("logout-confirm"),
            *confirm_log_out(), *pause(4), *shot("saved-people"), *tap("(?i).*alex.*|.*sam.*", index=0), *pause(2), *shot("pin-ask"),
            *type_("1111"), *pause(1), *shot("pin-wrong"), *type_("1234"), *pause(5), *shot("pin-right"),
            *link("settings"), *pause(2), *down(4), *tap("(?i)log ?out"), *pause(1), *confirm_log_out(), *pause(4), *tap("(?i)use another server"), *pause(2), *shot("another-server"),
            *(["- back"] if not ios else tap_id("sign-in-back")), *pause(1), *shot("back-to-people")]


def area_account13():
    """The same with the system text at about 1.3 times."""
    return area_account()


def area_people():
    """Three saved accounts on the sign-in screen."""
    steps = ["- launchApp:\n    clearState: true\n    permissions:\n      all: allow", *pause(6),
             *tap_id("login-server-url"), *type_(state["server"].removeprefix("http://")), *shot("server-keyboard"),
             *tap_id("login-connect"), *wait("Username", 25)]
    for turn, user in enumerate(("alex", "sam", "robin")):
        steps += [*(tap("Add account") + wait("Username", 10) if turn else []), *shot(f"login-{user}"),
                  *tap("(?i)save (this )?account.*"), *tap("Username"), *type_(user), *tap("Password"), *type_(state["password"]), *shot(f"keyboard-{user}"), *close_keyboard(), *submit_login(), *pause(6), *password_offer(), *tap("Save"), *pause(4), *tap_id("intro-done"), *pause(3),
                  *start(), *link("settings"), *pause(2), *down(6), *shot(f"settings-end-{user}"),
                  *tap("(?i)log ?out"), *pause(1), *confirm_log_out(), *pause(4), *shot(f"people-{turn + 1}")]
    return steps


def area_pages():
    """The settings pages whose bar title, switches or lists changed."""
    nudge = ['- swipe:\n    start: "50%,60%"\n    end: "50%,57%"\n    duration: 400']
    return [*start(), *link("settings/advanced/player/page"), *pause(1), *shot("switches"), *nudge, *pause(1), *shot("switches-nudged"),
            *down(), *shot("switches-scrolled"), *up(3), *pause(1), *shot("switches-top"),
            *tap("(?s)Hide volume slider.*"), *pause(1), *shot("switch-row-tapped"),
            *start(), *link("settings/audio-subtitles/page"), *pause(2), *nudge, *pause(1), *shot("audio-nudged"), *down(2), *shot("audio-scrolled"),
            *start(), *link("sessions"), *pause(3), *shot("sessions"),
            *start(), *link("settings/logs/page"), *pause(2), *shot("logs"), *tap("Newest first"), *tap("INFO"), *pause(1), *shot("logs-filtered"), *down(2), *shot("logs-scrolled"),
            *start(), *DOWNLOADS, *pause(2), *shot("downloads-switch")]


def area_landscape():
    """Android's menus with the phone on its side."""
    more = [*start(), *link(f"items/page?id={movie('Night of the Living Dead')}"), *pause(3), "- setOrientation: LANDSCAPE_LEFT", *pause(2),
            *down(), *pause(1), *shot("page"), *tap("More options|More"), *pause(1)]
    return [*more, *shot("more"), *tap("(?s)Audio.*", index=0), *pause(1), *shot("audio"), *["- back"], *pause(1), *shot("audio-back"),
            "- setOrientation: PORTRAIT", *pause(1), *shot("turned-while-open"),
            *start(), *link("settings"), "- setOrientation: LANDSCAPE_LEFT", *pause(2), *down(3),
            *tap("(?i)log ?out"), *pause(1), *shot("logout"), "- back", "- setOrientation: PORTRAIT",
            *start(), *WATCH, *tap("(?s)Movies, .*"), *pause(3), "- setOrientation: LANDSCAPE_LEFT", *pause(2), *hold("(?s)Battleship.*", index=0), *pause(1), *shot("poster"), "- back",
            *tap("Name", index=0), *pause(1), *shot("sort"),
            '- swipe:\n    start: "50%,80%"\n    end: "50%,35%"\n    duration: 600', *pause(1), *shot("sort-lower"),
            '- swipe:\n    start: "50%,80%"\n    end: "50%,35%"\n    duration: 600', *pause(1), *shot("sort-end"),
            *tap("Z to A"), *pause(2), *shot("sort-picked"), "- setOrientation: PORTRAIT"]


def area_holds():
    """Holding posters, with time for the page to settle first: a busy emulator turns a hold into a tap."""
    return [*start(), *WATCH, *tap("(?s)Movies, .*"), *pause(15), *point_hold(50, 60), *pause(2), *shot("poster"),
            *tap("Mark as (played|watched)"), *pause(4), *shot("poster-marked"), *pause(8), *point_hold(50, 60), *pause(2), *shot("poster-again"),
            *tap("Mark as (unplayed|unwatched|not watched)"), *pause(3),
            *start(), *pause(8), *hold("(?s).*Beverly Hillbillies.*S2.*", index=0), *pause(2), *shot("continue"),
            *start(), *READ, *pause(12), *point_hold(66, 78), *pause(2), *shot("read"),
            *start(), *SEARCH, *pause(2), *search_for("charade"), *pause(8), *point_hold(25, 31), *pause(2), *shot("search"),
            *tap("Mark as (played|watched)"), *pause(8), *point_hold(25, 31), *pause(2), *shot("search-again"),
            *tap("Mark as (unplayed|unwatched|not watched)"), *pause(3)]


def point_hold(x, y):
    return [f'- longPressOn:\n    point: "{x}%,{y}%"']


def area_toggles():
    """A switch turned on, still on after a restart, and off again."""
    page = [*start(), *link("settings/advanced/player/page"), *pause(2)]
    flip = [*point(90, 67), *pause(2)]
    return [*page, *shot("before"), *flip, *shot("on"), *page, *shot("after-restart"), *flip, *shot("off")]


def area_sorts():
    """The sort and filter sheets of a library."""
    page = [*start(), *WATCH, *tap("(?s)Movies, .*"), *pause(4)]
    return [*page, *shot("library"), *tap("Name", index=0), *pause(2), *shot("sort"),
            *page, *tap("(?i)filter by.*", index=0), *pause(2), *shot("filter"), *tap("Watched"), *pause(2), *shot("filter-picked"),
            *page, *tap("Name", index=0), *pause(2), *tap("Release date"), *pause(2), *shot("sort-picked")]


def area_scrolls():
    """The settings bar at the top, a little scrolled and well scrolled, opened by a link."""
    def by(start_y, end_y):
        return [f'- swipe:\n    start: "50%,{start_y}%"\n    end: "50%,{end_y}%"\n    duration: 1500', *pause(1)]
    steps = []
    for name, page in (("root", "settings"), ("player", "settings/advanced/player/page")):
        steps += [*start(), *link(page), *pause(2), *shot(f"{name}-top"), *by(70, 65), *shot(f"{name}-little"), *by(70, 64), *shot(f"{name}-more"), *by(75, 45), *shot(f"{name}-far")]
    return steps


def area_scrolls13():
    """The same with the system text at about 1.3 times."""
    return area_scrolls()


def area_taps():
    """Settings reached by tapping, for its back and close buttons."""
    return [*start(), *tap_id("account-button"), *pause(2), *shot("account"), *tap("Settings"), *pause(2), *shot("settings"),
            *tap("Playback"), *pause(2), *shot("playback"), *down(), *shot("playback-lower"),
            *start(), *tap_id("account-button"), *pause(2), *tap("Settings"), *pause(2), *tap("Advanced"), *pause(2), *shot("advanced")]


def area_people13():
    """The saved accounts with the system text at about 1.3 times."""
    return area_people()


def area_text13():
    """Settings with the system text at about 1.3 times."""
    steps = [*start(), *link("settings"), *pause(2), *shot("root")]
    for turn in range(4):
        steps += [*down(), *shot(f"root-{turn + 2}")]
    for name in ("audio-subtitles", "playback-controls", "appearance", "network"):
        steps += [*start(), *link(f"settings/{name}/page"), *shot(name), *down(), *shot(f"{name}-lower")]
    return steps


SETTINGS = ["hide-libraries", "playback-controls", "audio-subtitles", "advanced", "advanced/player",
            "advanced/streaming", "advanced/audio-subtitles", "music", "appearance", "plugins", "network", "logs",
            "segment-skip", "about"]


def area_settings():
    steps = [*start(), *link("settings"), *shot("root"), *down(), *shot("root-lower"), *down(5), *shot("root-end")]
    for name in SETTINGS:
        label = name.replace("/", "-")
        steps += [*start(), *link(f"settings/{name}/page"), *shot(label), *down(), *shot(f"{label}-lower"), *down(2), *shot(f"{label}-end")]
    return steps + [*start(), *link("settings/plugins/seerr/page"), *shot("seerr"), *tap("Advanced"), *pause(1), *shot("seerr-advanced"), *start(), *link("switch-account"), *shot("switch-account"),
                    *start(), *link("sessions"), *shot("sessions"), *start(), *link("favorites"), *shot("favorites")]


AREAS = [
    "signin", "home", "watch", "detail", "player", "read", "downloads", "search", "requests", "settings",
]


def watch_for_play():
    """The screen, over and over from the moment the other device is sent the film: its message is gone before Maestro's own picture."""
    log = out / "remote.txt"
    for _ in range(1200):
        if log.exists() and '"Play"' in log.read_text(errors="replace"):
            break
        time.sleep(0.2)
    else:
        return
    for turn in range(1, 13):
        target = out / f"remote-{10 + turn}-after-play-{time.strftime('%H%M%S')}.png"
        if ios:
            subprocess.run(["xcrun", "simctl", "io", os.environ.get("DEVICE", "booted"), "screenshot", str(target)], capture_output=True)
        else:
            target.write_bytes(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True).stdout)
        time.sleep(0.2)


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


def visit_link(path):
    adb("shell", "am", "force-stop", APP)
    adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(12)
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", f"adafin://{path}", APP)
    time.sleep(6)


def controls():
    """Pause the video and show its controls, which then stay."""
    adb("shell", "input", "keyevent", "127")
    time.sleep(2)
    press("Show controls", playing=False)


def turn_to(side):
    adb("shell", "settings", "put", "system", "accelerometer_rotation", "0")
    adb("shell", "settings", "put", "system", "user_rotation", str(side))
    time.sleep(3)


def adb_play(name="Big Buck Bunny"):
    visit_link(f"items/page?id={movie(name)}")
    press("(Resume|Play).*", playing=False)
    time.sleep(12)
    press("Got it", playing=False)


def told(text):
    print(text, flush=True)
    with (out / f"{area_name}.txt").open("a") as log:
        log.write(text + "\n")


def pid():
    return adb("shell", "pidof", APP).decode().strip()


def adb_back():
    """Six times: a video turned by its own button, the Home Screen, and back. Is the app still the same one?"""
    adb("root")
    time.sleep(5)
    adb("wait-for-device")
    for turn in range(1, 13):
        turn_to(0)
        adb_play()
        controls()
        press("Rotate|Toggle screen orientation|Turn.*", playing=False)
        time.sleep(3)
        snap(f"turned-{turn}")
        before = pid()
        adb("shell", "input", "keyevent", "3")
        # Now short, now long.
        time.sleep(4 if turn % 2 else 30)
        away = pid()
        way = ("pick a track", "play at once", "close at once")[turn % 3]
        adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")
        # The controls of a paused video stay up, so the buttons stand where they stood. A tap
        # before the window is back and sideways lands nowhere.
        for _ in range(60):
            window = adb("shell", "dumpsys window | grep -E 'mCurrentFocus|mCurrentRotation|mRotation='").decode(errors="ignore")
            if re.search(r"mCurrentFocus=.*" + re.escape(APP), window) and re.search(r"otation=(ROTATION_90|1)\b", window):
                break
            time.sleep(0.1)
        else:
            told(f"{turn}: never sideways: {window[:300]}")
        time.sleep(0.4 if turn % 2 else 1.5)
        adb("shell", "log", "-t", "ReactNativeJS", f"WALK {turn} {way}")
        if way == "play at once":
            adb("shell", "input", "tap", "1200", "480")
        elif way == "close at once":
            adb("shell", "input", "tap", "220", "79")
        elif way == "pick a track":
            adb("shell", "input", "tap", "902", "1000")
            time.sleep(3)
            choices = find("(?i).*french.*", playing=False)
            told(f"{turn}: French at {choices}")
            snap(f"tracks-{turn}")
            if choices:
                x1, y1, x2, y2 = choices[-1]
                adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
            time.sleep(3)
            snap(f"picked-{turn}")
            if choices:
                adb("shell", "input", "keyevent", "4")
        time.sleep(10)
        after = pid()
        told(f"{turn}: {way}: before {before}, away {away}, back {after}, {'SAME' if before and before == after else 'GONE'}")
        snap(f"back-{turn}")
        if way == "close at once":
            adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", f"adafin://items/page?id={movie('Night of the Living Dead')}", APP)
            time.sleep(6)
            press("(Resume|Play).*", playing=False)
            time.sleep(14)
            snap(f"another-{turn}")
        elif way == "play at once":
            time.sleep(8)
        else:
            time.sleep(4)
            snap(f"still-paused-{turn}")
            press("Play", playing=False)
        time.sleep(4)
        snap(f"playing-{turn}")
        controls()
        press("Close player|Close", playing=False)
        time.sleep(6)
        snap(f"closed-{turn}")
        told(f"{turn}: after closing {pid()}")
    # What every thread stood on when Android called the app hung: only the app's own part.
    for name in adb("shell", "ls", "/data/anr").decode().split():
        trace = adb("exec-out", "cat", f"/data/anr/{name}").decode(errors="ignore")
        for part in re.split(r"(?=^----- pid )", trace, flags=re.M):
            if f"Cmd line: {APP}" in part[:400]:
                (out / f"trace-{name}.txt").write_text(part[:900000])
                break
    # Android's own list of why the app ended: force stops are this walk's.
    told(adb("shell", "dumpsys", "activity", "exit-info", APP).decode(errors="ignore"))
    told(adb("logcat", "-b", "crash", "-d").decode(errors="ignore")[-20000:])


def adb_clock():
    """'Ends at' on a 12 and a 24 hour clock."""
    turn_to(0)
    for hours in ("12", "24"):
        adb("shell", "settings", "put", "system", "time_12_24", hours)
        adb_play()
        controls()
        snap(f"clock-{hours}")


def adb_tracks():
    """The player's own menus, upright and sideways."""
    turn_to(0)
    adb_play("Night of the Living Dead")
    controls()
    snap("controls")
    for wanted in (".*[Ss]ubtitles.*|.*[Aa]udio.*", ".*[Mm]ore.*|.*[Ss]ettings.*|.*[Oo]ptions.*", ".*[Ss]peed.*"):
        press(wanted, playing=False)
        snap("menu")
        adb("shell", "input", "keyevent", "4")
        time.sleep(2)
        press("Show controls", playing=False)
    turn_to(1)
    snap("sideways")
    turn_to(0)


def adb_kotlin():
    """The other player, chosen in Settings."""
    turn_to(0)
    visit_link("settings/advanced/player/page")
    snap("setting")
    press("Classic", playing=False)
    snap("choices")
    press("(?i)(native|new|modern).*", playing=False)
    snap("chosen")
    adb("shell", "settings", "put", "system", "time_12_24", "24")
    adb_play("Night of the Living Dead")
    snap("playing")
    for name, (x, y) in {"controls": ("540", "1500"), }.items():
        adb("shell", "input", "tap", x, y)
        time.sleep(0.7)
        snap(name)
    # Paused, so the controls stay while the screen is read.
    adb("shell", "input", "keyevent", "127")
    time.sleep(2)
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
    told("on screen: " + "; ".join(re.findall(r'(?:text|content-desc)="([^"]+)"', adb("exec-out", "cat", "/sdcard/ui.xml").decode(errors="ignore"))))
    snap("paused")
    for wanted in ("(?i)(audio.*)?subtitles.*", "(?i)audio.*", "(?i).*speed.*", "(?i)(more|settings|options).*"):
        found = find(wanted, playing=False)
        if not found:
            adb("shell", "input", "tap", "540", "1500")
            time.sleep(1)
            found = find(wanted, playing=False)
        told(f"{wanted}: {found[:1]}")
        if found:
            x1, y1, x2, y2 = found[0]
            adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
            time.sleep(2.5)
            snap("menu")
            adb("shell", "input", "keyevent", "4")
            time.sleep(2)
            snap("menu-closed")
    turn_to(1)
    adb("shell", "input", "tap", "1200", "300")
    time.sleep(0.7)
    snap("sideways")
    turn_to(0)


def adb_alerts():
    """Android's own question box, on a phone in light and in dark mode."""
    for night in ("no", "yes"):
        adb("shell", "cmd", "uimode", "night", night)
        time.sleep(3)
        visit_link("download-settings")
        snap(f"page-night-{night}")
        press("Remove all downloads.*", playing=False)
        snap(f"question-night-{night}")
        press("Cancel|CANCEL", playing=False)


def adb_about():
    """About, the licences page with the credit that moved there, and one licence."""
    turn_to(0)
    visit_link("settings/about/page")
    snap("about")
    adb("shell", "input", "swipe", "540", "1900", "540", "500", "250")
    time.sleep(2)
    snap("about-end")
    visit_link("settings/about/licenses")
    snap("licences")
    press("Streamyfin.*", playing=False)
    snap("licence")


def adb_icon():
    """The start picture, the app's icon, and the icon on a notification."""
    turn_to(0)
    for night in ("no", "yes"):
        adb("shell", "cmd", "uimode", "night", night)
        adb("shell", "am", "force-stop", APP)
        time.sleep(4)
        adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")
        for _ in range(4):
            snap(f"start-night-{night}")
            time.sleep(0.4)
        time.sleep(8)
        snap(f"started-night-{night}")
    adb("shell", "input", "keyevent", "3")
    time.sleep(3)
    adb("shell", "input", "keyevent", "284")
    time.sleep(4)
    snap("drawer")
    adb("shell", "input", "keyevent", "3")
    visit_link(f"music/album/{state['music']['albums']['Slack Water']}")
    press("Download all songs", playing=False)
    press("Play", playing=False)
    time.sleep(4)
    adb("shell", "input", "keyevent", "3")
    adb("shell", "cmd", "statusbar", "expand-notifications")
    time.sleep(5)
    snap("notifications")
    adb("shell", "cmd", "statusbar", "collapse")



def main():
    global area_name, shot_number
    flows = out / "flows"
    flows.mkdir(parents=True, exist_ok=True)
    maestro = os.environ.get("MAESTRO", str(Path.home() / ".maestro/bin/maestro"))
    for area in only or AREAS:
        area_name, shot_number = area, 0
        failed = False
        if area == "large":
            command = ["xcrun", "simctl", "ui", "booted", "content_size", "accessibility-medium"] if ios else \
                ["adb", "shell", "settings", "put", "system", "font_scale", "1.5"]
            subprocess.run(command, check=False)
        if area in ("text13", "people13", "scrolls13", "account13"):
            command = ["xcrun", "simctl", "ui", "booted", "content_size", "extra-extra-extra-large"] if ios else \
                ["adb", "shell", "settings", "put", "system", "font_scale", "1.3"]
            subprocess.run(command, check=False)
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
        other = subprocess.Popen([sys.executable, str(ROOT / "remote.py"), str(out)]) if area == "remote" else None
        if other:
            time.sleep(8)
            threading.Thread(target=watch_for_play, daemon=True).start()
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
        if other:
            other.terminate()
        if os.environ.get("WALK_KEEP"):
            # Each area is there to look at as soon as it is walked.
            subprocess.run(["bash", str(ROOT / "keep.sh"), str(out), os.environ["WALK_KEEP"], area], cwd=ROOT.parents[1])
        print("::endgroup::", flush=True)
        if area == "signin" and failed:
            sys.exit("The walk could not sign in, so it stops here.")


main()
