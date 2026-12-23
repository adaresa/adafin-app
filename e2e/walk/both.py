#!/usr/bin/env python3
"""The phone as the TV's remote: drives the phone with Maestro, looks at the TV with adb, and asks the
server after each press what the TV does. Everything it learns goes to checks.txt.
usage: both.py android|ios <output folder>   (ios: faketv.mjs stands in for the TV)"""

import os
import subprocess
import sys
import threading
import time
import urllib.parse
from pathlib import Path

HERE = Path(__file__).resolve().parent
source = (HERE / "walk.py").read_text()
exec(compile(source[: source.rindex("\nmain()")], str(HERE / "walk.py"), "exec"), globals())  # its helpers, without its walk
sys.path.insert(0, str(HERE.parent / "flows"))
import server as flows  # noqa: E402

TV, PHONE = "emulator-5554", "emulator-5556"
MAESTRO = str(Path.home() / ".maestro/bin/maestro")
out.mkdir(parents=True, exist_ok=True)
tv_shots = 0
KEYS = {"up": 19, "down": 20, "left": 21, "right": 22, "ok": 23, "back": 4}


def note(text):
    line = f"{time.strftime('%H:%M:%S')} {text}"
    print(line, flush=True)
    with (out / "checks.txt").open("a") as file:
        file.write(line + "\n")


def tv(command):
    return subprocess.run(["adb", "-s", TV, "shell", command], capture_output=True, timeout=90, check=False).stdout.decode(errors="ignore")


def tv_keys(*names):
    for name in names:
        tv(f"input keyevent {KEYS[name]}")
        time.sleep(0.5)


def tv_shot(name):
    global tv_shots
    if ios:
        return
    tv_shots += 1
    (out / f"tv-{tv_shots:02d}-{name}.png").write_bytes(subprocess.run(["adb", "-s", TV, "exec-out", "screencap", "-p"], capture_output=True, timeout=90, check=False).stdout)


def playing():
    """What the TV plays, as the server has it."""
    sessions = flows.jellyfin("/Sessions", token=state["token"])
    for session in sessions:
        item, play = session.get("NowPlayingItem"), session.get("PlayState") or {}
        if item and item.get("MediaType") != "Audio":
            where = f"S{item.get('ParentIndexNumber')}E{item.get('IndexNumber')} " if item.get("Type") == "Episode" else ""
            return (f"{session['DeviceName']}: {where}{item['Name']} at {(play.get('PositionTicks') or 0) // 10_000_000} s, "
                    f"paused {play.get('IsPaused')}, audio {play.get('AudioStreamIndex')}, subtitles {play.get('SubtitleStreamIndex')}, {play.get('PlayMethod')}")
    return "nothing plays"


def phone(area, *steps, wait_for=0.0, tv_picture=None):
    """One Maestro flow on the phone, then what the TV made of it."""
    global area_name, shot_number
    area_name, shot_number = area, 0
    if area in ("move", "offer", "here"):
        threading.Thread(target=at_move, daemon=True).start()
    built = [step for part in steps for step in (part() if callable(part) else part)]
    folder = out / "flows"
    folder.mkdir(exist_ok=True)
    flow = folder / f"{area}.yml"
    flow.write_text(f"appId: {APP}\n---\n" + "\n".join(built) + "\n")
    note(f"{area}: before: {playing()}")
    device = [] if ios else ["--device", PHONE]
    for attempt in range(3 if area == "signin" else 1):
        try:
            done = subprocess.run([MAESTRO, *device, "test", "--test-output-dir", str(out / "maestro" / area), str(flow)], timeout=900, cwd=out)
        except subprocess.TimeoutExpired:
            note(f"{area}: timed out")
            continue
        if done.returncode == 0:
            break
        note(f"{area}: Maestro says {done.returncode}")
        if area == "signin" and attempt == 2:
            keep()
            sys.exit("The phone could not sign in.")
    time.sleep(wait_for)
    note(f"{area}: after: {playing()}")
    if tv_picture:
        tv_shot(tv_picture)
    if not ios:
        keep(area)


def keep(area=None):
    subprocess.run(["bash", str(HERE / "keep.sh"), str(out), os.environ.get("WALK_KEEP", "both"), *([area] if area else [])], cwd=HERE.parents[1], check=False)


def s(name):
    return lambda: shot(name)


def now_(name):
    return lambda: shot_now(name)


REMOTE = tap_id("remote-bar") + pause(2)
FILM = f"items/page?id={movie('Night of the Living Dead')}"
SERIES = f"series/{show('The Beverly Hillbillies')}"
TV_NAME = "(?s)Living room TV.*" if ios else "(?i)sdk_google.*"
SEND = [*tap("More options|More"), *pause(1)]
TO_TV = [*tap("Play on another device"), *pause(3)]


def fake_tv(*more):
    command = ["node", str(HERE / "faketv.mjs"), flows.JELLYFIN, state["user"], state["password"], str(out / "faketv.txt"), *more]
    return subprocess.Popen(command)


def sign_in_tv():
    tv(f"pm clear {APP}")
    query = urllib.parse.urlencode({"apiUrl": state["server"], "username": state["user"], "password": state["password"]})
    tv(f"monkey -p {APP} -c android.intent.category.LEANBACK_LAUNCHER 1")
    time.sleep(15)
    tv(f"am start -a android.intent.action.VIEW -d 'adafin://login?{query}' {APP}")
    time.sleep(25)
    tv_shot("signed-in")


def limit(bits):
    """Everything counts as remote and over the limit, so the server has to transcode."""
    token = state["token"]
    network = flows.jellyfin("/System/Configuration/network", token=token)
    network["LocalNetworkSubnets"] = ["203.0.113.0/24"] if bits else []
    flows.jellyfin("/System/Configuration/network", "POST", network, token)
    policy = flows.jellyfin(f"/Users/{state['userId']}", token=token)["Policy"]
    policy["RemoteClientBitrateLimit"] = bits
    flows.jellyfin(f"/Users/{state['userId']}/Policy", "POST", policy, token)


def ios_short():
    """What changed since the whole walk."""
    fake = fake_tv()
    phone("signin", area_signin)
    phone("send", start, link(SERIES), pause(10), SEND, s("more"), TO_TV, s("devices"), tap(TV_NAME, index=0), pause(8), s("bar"), wait_for=2)
    phone("watch", start, WATCH, pause(4), s("watch"), down(3), s("watch-lower"), HOME, pause(3), down(1), s("home"), down(4), s("home-end"))
    phone("open", start, REMOTE, now_("remote"), tap("Pause", index=1), pause(3), s("paused"), wait_for=1)
    phone("play", start, REMOTE, point(50, 75), pause(4), now_("playing"), wait_for=1)
    phone("drag", ['- swipe:\n    start: "20%,67%"\n    end: "80%,67%"\n    duration: 900'], pause(4), now_("dragged"), wait_for=2)
    keep()
    phone("music", start, link(f"music/album/{state['music']['albums']['Paper Boats']}"), pause(4), tap("(?s).*Tangerine.*", index=0), pause(6), s("both-playing"),
          point(77, 86), pause(2), s("just-paused"), pause(12), s("paused-gone"), WATCH, pause(3), s("one-bar"))
    phone("off", start, REMOTE, now_("remote"))
    fake.terminate()
    phone("gone", pause(4), s("tv-off"), wait_for=1)
    phone("none", start, link(FILM), pause(8), SEND, TO_TV, s("no-devices"))
    large(True)
    fake = fake_tv()
    phone("large", start, link(FILM), pause(8), SEND, TO_TV, tap(TV_NAME, index=0), pause(8), REMOTE, now_("remote"))
    phone("stop", tap("Stop playing.*"), pause(3), s("stopped"), wait_for=2)
    fake.terminate()


def pair_short():
    """A real phone and a real TV: what is left to see together."""
    sign_in_tv()
    query = urllib.parse.urlencode({"apiUrl": state["server"], "username": state["user"], "password": state["password"]})
    phone("signin", ["- launchApp:\n    clearState: true\n    permissions:\n      all: allow"], pause(8), link(f"login?{query}"), pause(12),
          tap("Not now|Not Now"), tap("Save"), tap_id("intro-done"), pause(4), tap("Not now|Not Now"), ['- extendedWaitUntil:\n    visible: "Watch"\n    timeout: 30000'], s("home"))
    phone("send", start, link(SERIES), pause(6), SEND, TO_TV, tap(TV_NAME, index=0), pause(8), now_("bar"), wait_for=3, tv_picture="next-up")
    phone("open", REMOTE, now_("remote"), wait_for=1)
    phone("pause", point(50, 77), pause(2), now_("paused"), wait_for=2, tv_picture="paused")
    phone("play", point(50, 77), pause(2), now_("playing"), wait_for=2, tv_picture="playing")
    phone("skip", point(67, 77), point(67, 77), point(67, 77), pause(2), now_("skipped"), wait_for=2, tv_picture="skipped")
    phone("next", point(85, 77), pause(8), now_("next"), wait_for=4, tv_picture="next")
    phone("stop", tap("Stop playing.*"), pause(3), s("stopped"), wait_for=2, tv_picture="stopped")


CAST = tap("Cast button.*", index=0) + pause(3)
FILM2 = f"items/page?id={movie('Charade')}"
PLAY = tap("(?s)(Resume|Play).*", index=0)


def shut():
    """Paused, the player keeps its controls long enough for them to be found."""
    return [*point(50, 50), *pause(1), *point(50, 50), *pause(2), *shot_now("before-close"), *tap("(?i)close.*", index=0)]


def at_move():
    """The second each device was at when the server last heard from it, twice a second around a move."""
    seen = []
    for _ in range(240):
        now = playing()
        if not seen or seen[-1].split(" at ")[0] != now.split(" at ")[0]:
            seen.append(now)
            note(f"    {now}")
        time.sleep(0.5)


def ios_move():
    """Playback between the phone and the TV, both ways."""
    fake = fake_tv()
    phone("signin", area_signin)
    phone("choose", start, HOME, s("home"), link(FILM), pause(8), s("film"), CAST, s("play-on"), tap(TV_NAME, index=0), pause(3), s("chosen"), CAST, s("play-on-chosen"), dismiss(), pause(1), s("tapped-high"), point(50, 40), pause(1), s("tapped-middle"), SEND, s("more"), leave() if not ios else point(50, 10), pause(1), s("before-play"))
    phone("playthere", PLAY, pause(8), s("playing-there"), wait_for=3)
    phone("here", REMOTE, now_("remote"), tap("Continue on this iPhone"), pause(14), tap("Got it"), pause(2), now_("playing-here"), wait_for=2)
    phone("leave", shut, pause(4), s("offer"), wait_for=1)
    phone("offerhome", HOME, pause(2), s("home"))
    phone("offer", tap("(?s)Continue on Living room TV.*", index=0), pause(8), s("moved"), wait_for=3)
    phone("episode", start, link(SERIES), pause(8), PLAY, pause(10), s("on-phone"), wait_for=2)
    fake.terminate()
    phone("gone", start, link(FILM2), pause(8), s("tv-off"), PLAY, pause(12), tap("Got it"), now_("plays-here"), shut, pause(4), s("no-offer"), wait_for=1)
    fake = fake_tv()
    phone("later", pause(12), s("offer-later"))
    fake.terminate()
    os.environ["DEAF"] = "1"
    fake = fake_tv()
    phone("deaf", start, link(FILM), pause(8), PLAY, pause(12), tap("Got it"), shut, pause(4), s("offer"),
          tap("(?s)Continue on Living room TV.*", index=0), pause(18), now_("not-started"), pause(3), now_("offered-again"))
    fake.terminate()
    del os.environ["DEAF"]
    large(True)
    fake = fake_tv()
    phone("large", start, link(FILM2), pause(8), CAST, s("play-on"), dismiss(), pause(2), PLAY, pause(12), shut, pause(4), s("offer"),
          tap("(?s)Continue on Living room TV.*", index=0), pause(8), REMOTE, down(2), now_("remote-end"))
    fake.terminate()


def pair_move():
    """A real phone and a real TV, with the player that has the TV button in it."""
    sign_in_tv()
    query = urllib.parse.urlencode({"apiUrl": state["server"], "username": state["user"], "password": state["password"]})
    phone("signin", ["- launchApp:\n    clearState: true\n    permissions:\n      all: allow"], pause(8), link(f"login?{query}"), pause(12),
          tap("Not now|Not Now"), tap("Save"), tap_id("intro-done"), pause(4), tap("Not now|Not Now"), ['- extendedWaitUntil:\n    visible: "Watch"\n    timeout: 30000'], s("home"))
    if os.environ.get("LOOKS"):
        phone("looks", start, link(FILM), pause(6), s("film"), link(FILM2), pause(6), s("film2"), link(SERIES), pause(6), s("show"), CAST, tap(TV_NAME, index=0), pause(6), s("chosen"), down(1), pause(1), s("scrolled"))
        return
    phone("play", start, link(FILM), pause(6), s("film"), PLAY, pause(16), tap("Got it"), pause(2), now_("on-phone"), wait_for=1)
    phone("move", ["- pressKey: Remote Media Play Pause"], pause(2), point(50, 50), now_("controls"), tap("(?s)Continue on.*", index=0), pause(8), s("moved"), wait_for=6, tv_picture="moved")
    phone("second", link(FILM2), pause(6), CAST, s("play-on"), tap(TV_NAME, index=0), pause(3), PLAY, pause(10), s("second"), wait_for=8, tv_picture="second-title")
    tv_keys("back")
    time.sleep(6)
    note(f"after Back on the TV: {playing()}")
    tv_shot("after-back")
    phone("third", start, link(SERIES), pause(6), CAST, tap(TV_NAME, index=0), pause(3), PLAY, pause(10), s("third"), wait_for=6, tv_picture="third")
    phone("here", REMOTE, now_("remote"), tap("Continue on this phone"), pause(14), tap("Got it"), now_("here"), wait_for=2, tv_picture="after-here")
    phone("offer", ["- back"], pause(4), s("offer"), tap("(?s)Continue on .*", index=0), pause(8), s("back-there"), wait_for=5, tv_picture="back-there")


def main_walk():
    if ios:
        return ios_move()
    return pair_move()
    if ios:
        fake = fake_tv()
    else:
        sign_in_tv()
        keep()
    if ios:
        phone("signin", area_signin)
    else:
        query = urllib.parse.urlencode({"apiUrl": state["server"], "username": state["user"], "password": state["password"]})
        phone("signin", ["- launchApp:\n    clearState: true\n    permissions:\n      all: allow"], pause(8), link(f"login?{query}"), pause(10), s("linked"),
              tap("Save"), tap_id("intro-done"), pause(4), s("home"), ['- extendedWaitUntil:\n    visible: "Watch"\n    timeout: 30000'])
    keep()
    phone("send", start, link(SERIES), pause(10), SEND, s("more"), TO_TV, s("devices"), tap(TV_NAME, index=0), pause(8), s("bar-over-show"),
          wait_for=6, tv_picture="next-up")
    keep()
    if ios and "TV" not in playing():
        note("the sending missed, so the server is told instead")
        tv_session = next(x for x in flows.jellyfin("/Sessions", token=state["token"]) if x["DeviceName"] == "Living room TV")
        flows.jellyfin(f"/Sessions/{tv_session['Id']}/Playing?playCommand=PlayNow&itemIds={state['episode']}&startPositionTicks=3000000000", "POST", {}, state["token"])
        time.sleep(4)
    if playing() == "nothing plays":
        sys.exit("The TV plays nothing, so there is nothing to walk.")
    phone("open", start, REMOTE, now_("remote"), pause(4), now_("remote-later"), tap("Pause"), pause(2), s("paused"), tv_picture="paused")
    if ios:
        phone("bar", start, HOME, pause(3), s("home"), down(4), s("home-end"), WATCH, pause(3), s("watch"), down(6), s("watch-end"), SEARCH, pause(2), s("search"),
              READ, pause(3), s("read"), DOWNLOADS, pause(2), s("downloads"))
    else:
        phone("bar", start, HOME, pause(2), s("home"), down(4), s("home-end"), WATCH, pause(2), down(6), s("watch-end"), start, REMOTE)
    phone("skips", *([start, REMOTE] if ios else []), tap("(?i).*forward.*", index=0), tap("(?i).*forward.*", index=0), tap("(?i).*forward.*", index=0), pause(3), s("skipped"), wait_for=2, tv_picture="skipped")
    phone("play", point(50, 75), pause(4), now_("playing"), wait_for=1)
    phone("subtitles", tap("(?s)Subtitles.*"), pause(1), s("subtitles"), tap("(?i)french.*"), pause(3), now_("french"), wait_for=3, tv_picture="french")
    phone("nosubs", tap("(?s)Subtitles.*"), pause(1), tap("Off"), pause(3), now_("off"), wait_for=2)
    phone("next", tap("Next episode"), now_("asked"), pause(10), now_("next"), wait_for=5, tv_picture="next")
    phone("previous", tap("Previous episode"), pause(10), now_("previous"), wait_for=5, tv_picture="previous")
    phone("drag", ['- swipe:\n    start: "20%,67%"\n    end: "80%,67%"\n    duration: 900'], pause(4), now_("dragged"), wait_for=2, tv_picture="dragged")
    keep()
    phone("film", start, link(FILM), pause(8 if ios else 3), SEND, TO_TV, tap(TV_NAME, index=0), pause(12), REMOTE, now_("remote"), tap("(?s)Audio.*"), pause(1), s("audio"),
          tap("(?i)japanese.*"), pause(4), now_("japanese"), wait_for=3, tv_picture="film-japanese")
    if not ios:
        tv_keys("ok", "down", "right", "right", "right")
        tv_shot("tv-buttons")
        tv_keys("up")
    phone("music", start, link(f"music/album/{state['music']['albums']['Paper Boats']}"), pause(4), s("music"), tap("(?s).*Tangerine.*", index=0), pause(6), s("both-bars"), HOME, pause(2), s("both-home"), down(6), s("both-home-end"))
    large(True)
    phone("large", start, HOME, pause(3), s("home"), REMOTE, now_("remote"), dismiss)
    large(False)
    phone("stop", start, REMOTE, tap("Stop playing.*"), pause(3), s("stopped"), wait_for=3, tv_picture="stopped")
    keep()
    if ios:
        fake.terminate()
        time.sleep(3)
        older = fake_tv("old")
        phone("older", start, link(FILM), pause(8 if ios else 3), SEND, TO_TV, tap("(?s)Bedroom TV.*"), pause(8), REMOTE, now_("remote"))
        older.terminate()
        phone("gone", pause(3), s("gone"))
        phone("none", start, link(FILM), pause(8 if ios else 3), SEND, TO_TV, s("no-devices"))
        return
    transcoding()


def large(on):
    if ios:
        command = ["xcrun", "simctl", "ui", "booted", "content_size", "accessibility-medium" if on else "large"]
    else:
        command = ["adb", "-s", PHONE, "shell", "settings", "put", "system", "font_scale", "1.5" if on else "1.0"]
    subprocess.run(command, check=False)
    return []


def transcoding():
    """The TV's own Audio & subtitles panel is open, and the server transcodes: a pick starts a new stream."""
    limit(60_000)
    phone("transcode", start, link(FILM), pause(8 if ios else 3), SEND, TO_TV, tap(TV_NAME, index=0), pause(20), REMOTE, now_("remote"), wait_for=2, tv_picture="transcode")
    tv_keys("ok", "down")
    tv_shot("panel-buttons")
    for _ in range(4):
        tv_keys("ok")
        time.sleep(2)
        if "Search subtitles" in tv_words() or "French" in tv_words():
            break
        tv_keys("back", "ok", "down", "right")
    tv_shot("panel-open")
    phone("panel", tap("(?s)Subtitles.*"), pause(1), tap("(?i)french.*"), pause(6), now_("french"), wait_for=6, tv_picture="panel-french")
    tv_shot("panel-french-later")
    phone("panelaudio", tap("(?s)Audio.*"), pause(1), tap("(?i)japanese.*"), pause(6), now_("japanese"), wait_for=6, tv_picture="panel-japanese")
    phone("panelstop", tap("Stop playing.*"), pause(4), now_("stopped"), wait_for=3, tv_picture="panel-stopped")
    limit(0)
    # The TV goes to the home screen by itself: the phone's bar goes too.
    phone("again", start, link(FILM), pause(8 if ios else 3), SEND, TO_TV, tap(TV_NAME, index=0), pause(12), now_("bar"), wait_for=2)
    tv_keys("back", "back")
    time.sleep(4)
    phone("tvleft", s("bar-gone"), tv_picture="left")


def tv_session():
    return next(x for x in flows.jellyfin("/Sessions", token=state["token"]) if "sdk" in (x.get("DeviceName") or "").lower() or "tv" in (x.get("DeviceName") or "").lower())


def ask(name, path, body=None, wait=6.0):
    """What the phone's remote sends, sent from here: quick, so the TV is all there is to wait for."""
    session = tv_session()["Id"]
    note(f"{name}: before: {playing()}")
    flows.jellyfin(f"/Sessions/{session}/{path}", "POST", body or {}, state["token"])
    time.sleep(1.5)
    tv_shot(f"{name}-soon")
    time.sleep(wait)
    note(f"{name}: after: {playing()}")
    tv_shot(name)


def track(name, kind, index, wait=8.0):
    ask(name, "Command", {"Name": f"Set{kind}StreamIndex", "Arguments": {"Index": str(index)}}, wait)


def open_panel():
    """The TV's own Audio & subtitles panel, by its words."""
    import re
    for step in range(14):
        words = tv_words()
        if "Search subtitles" in words:
            tv_shot("panel")
            return True
        focused = next((node for node in re.findall(r"<node [^>]*>", words) if 'focused="true"' in node), "")
        if "Audio &amp; subtitles" in focused:
            tv_keys("ok")
            time.sleep(3)
        elif re.search("Episodes|Version|Quality|Chapters", focused):
            tv_keys("right")
        elif re.search("Next episode|More", focused):
            tv_keys("left")
        else:
            tv_keys("ok" if step % 3 == 0 else "down")
            time.sleep(1)
    note("the panel did not open")
    tv_shot("no-panel")
    return False


def tv_only():
    sign_in_tv()
    keep()
    ticks = lambda seconds: seconds * 10_000_000
    film, episode = movie("Night of the Living Dead"), state["episode"]
    ask("play-episode", f"Playing?playCommand=PlayNow&itemIds={episode}", wait=18)
    for name, path in (("pause", "Playing/Pause"), ("seek-paused", f"Playing/Seek?seekPositionTicks={ticks(600)}"), ("unpause", "Playing/Unpause"),
                       ("seek", f"Playing/Seek?seekPositionTicks={ticks(900)}")):
        ask(name, path)
    track("subtitles-french", "Subtitle", 3)
    track("subtitles-off", "Subtitle", -1)
    ask("next", "Playing/NextTrack", wait=15)
    ask("previous", "Playing/PreviousTrack", wait=15)
    keep()
    if open_panel():
        track("panel-subtitles", "Subtitle", 3)
    if open_panel():
        ask("panel-next", "Playing/NextTrack", wait=15)
    if open_panel():
        ask("panel-seek", f"Playing/Seek?seekPositionTicks={ticks(300)}")
    tv_keys("back")
    keep()
    ask("play-film", f"Playing?playCommand=PlayNow&itemIds={film}&startPositionTicks={ticks(1200)}", wait=18)
    track("audio", "Audio", 2)
    ask("stop", "Playing/Stop")
    limit(60_000)
    ask("transcode", f"Playing?playCommand=PlayNow&itemIds={film}&startPositionTicks={ticks(1200)}", wait=30)
    track("transcode-audio", "Audio", 1, 20)
    track("transcode-subtitles", "Subtitle", 4, 20)
    if open_panel():
        track("transcode-panel-audio", "Audio", 2, 20)
    if open_panel():
        track("transcode-panel-off", "Subtitle", -1, 20)
    ask("transcode-seek", f"Playing/Seek?seekPositionTicks={ticks(3000)}", wait=20)
    ask("transcode-stop", "Playing/Stop")
    limit(0)


def tv_words():
    tv("rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml")
    return tv("cat /sdcard/ui.xml")


try:
    tv_only() if os.environ.get("ONLY_TV") else main_walk()
finally:
    keep()
