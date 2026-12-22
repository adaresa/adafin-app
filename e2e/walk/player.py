#!/usr/bin/env python3
"""Drive the player with adb and screenshot every state of it: its controls leave too soon for Maestro.
usage: player.py <output folder>, after walk.py signed in."""

import json
from pathlib import Path
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
out = Path(sys.argv[1]).resolve()
state = json.loads((ROOT.parent / "flows" / ".state" / "server.json").read_text())
APP = "com.kvaus.adafin"
FILM = state["movies"]["Big Buck Bunny"]
EPISODE = state["episodes"]["1x5"]
count = 0


def adb(*args, **more):
    return subprocess.run(["adb", *args], capture_output=True, timeout=60, **more).stdout


def sh(command):
    return adb("shell", command).decode(errors="replace")


def shot(name):
    global count
    count += 1
    (out / f"player-{count:02d}-{name}.png").write_bytes(adb("exec-out", "screencap -p"))
    print("shot", name, flush=True)


def size():
    found = re.search(r"cur=(\d+)x(\d+)", sh("dumpsys window displays"))
    return int(found[1]), int(found[2])


def tap_at(x, y):
    w, h = size()
    sh(f"input tap {int(w * x)} {int(h * y)}")


def nodes():
    for _ in range(3):
        sh("rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml")
        text = sh("cat /sdcard/ui.xml")
        if "<hierarchy" in text:
            return list(ET.fromstring(text[text.index("<hierarchy"):]).iter("node"))
    print("no hierarchy", flush=True)
    return []


def find(label):
    for node in nodes():
        for said in (node.get("content-desc", ""), node.get("text", "")):
            if re.fullmatch(label, said):
                x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.get("bounds")))
                if x2 > x1 and y2 > y1:
                    return x1, y1, x2, y2
    said = {node.get("content-desc") or node.get("text") for node in nodes()}
    print("missing", label, "among", sorted(word for word in said if word)[:25], flush=True)
    return None


def tap(label, wait=1.2):
    box = find(label)
    if box:
        sh(f"input tap {(box[0] + box[2]) // 2} {(box[1] + box[3]) // 2}")
        time.sleep(wait)
    return box


landscape_now = False


def play(item, seconds, subtitles="", wait=7, audio=1):
    sh(f"am force-stop {APP}")
    time.sleep(1)
    sh(f"am start -a android.intent.action.VIEW -d 'adafin://player/direct-player?itemId={item}&audioIndex={audio}&subtitleIndex={subtitles}"
       f"&mediaSourceId=&bitrateValue=&offline=false&playbackPosition={seconds * 10_000_000}' {APP}")
    time.sleep(wait / 2)
    sh(f"settings put system user_rotation {1 if landscape_now else 0}")
    time.sleep(wait / 2)


def turn(landscape):
    global landscape_now
    landscape_now = landscape
    sh(f"settings put system accelerometer_rotation 0; settings put system user_rotation {1 if landscape else 0}")
    time.sleep(3)


def pause_with_controls():
    """Off the middle first, which only shows the controls; then the play button."""
    if not find("Pause|Play"):
        tap_at(0.2, 0.42)
        time.sleep(0.6)
    tap_at(0.5, 0.5)
    time.sleep(1.2)


def scrub(name):
    box = find("Position.*")
    if not box:
        return
    y = (box[1] + box[3]) // 2
    at = lambda part: int(box[0] + (box[2] - box[0]) * part)
    sh(f"input motionevent DOWN {at(.2)} {y}; input motionevent MOVE {at(.35)} {y}; input motionevent MOVE {at(.6)} {y}")
    time.sleep(1.5)
    shot(name)
    sh(f"input motionevent MOVE {at(.03)} {y}")
    time.sleep(1)
    shot(f"{name}-edge")
    sh(f"input motionevent MOVE {at(.4)} {y}; input motionevent UP {at(.4)} {y}")
    time.sleep(2)
    shot(f"{name}-let-go")


def back(label):
    """Back only while a panel is open: one too many leaves the player."""
    if find(label):
        sh("input keyevent 4")
        time.sleep(1)


def held(command, wait, name):
    """A finger still down while the screenshot is taken: motionevents end with their shell."""
    finger = subprocess.Popen(["adb", "shell", command])
    time.sleep(wait)
    shot(name)
    finger.wait()


def panels(prefix, episode=False):
    tap("Audio & subtitles")
    shot(f"{prefix}-tracks")
    back("Close")
    tap("More")
    shot(f"{prefix}-more")
    tap("Quality")
    shot(f"{prefix}-quality")
    back("Go back")
    back("Close")
    if episode:
        tap("Episodes", 4)
        shot(f"{prefix}-episodes")
    else:
        tap("Open chapters.*")
        shot(f"{prefix}-chapters")
    back("Close")


def film(prefix, landscape):
    turn(landscape)
    sh("logcat -c")
    play(FILM, 200, "3", 2)
    for step in range(4):
        shot(f"{prefix}-loading-{step}")
        time.sleep(0.4)
    time.sleep(9)
    shot(f"{prefix}-playing")
    if not find("Pause|Play"):
        tap_at(0.2, 0.42)
    time.sleep(0.4)
    shot(f"{prefix}-controls-playing")
    pause_with_controls()
    shot(f"{prefix}-controls-paused")
    scrub(f"{prefix}-scrub")
    panels(prefix)


def gestures():
    turn(True)
    play(FILM, 230, "", 12)
    w, h = size()
    sh("input keyevent 24")
    time.sleep(0.3)
    shot("volume-key")
    time.sleep(5)
    sh("input keyevent 25")
    shot("volume-key-clean")
    time.sleep(2)
    held(f"input swipe {w // 5} {h * 7 // 10} {w // 5} {h * 3 // 10} 4000", 2.5, "brightness-drag")
    time.sleep(1)
    held(f"input swipe {w * 4 // 5} {h * 7 // 10} {w * 4 // 5} {h * 3 // 10} 4000", 2.5, "volume-drag")
    time.sleep(2)
    subprocess.Popen(["adb", "shell", f"sleep 0.9; input swipe {w * 4 // 10} {h // 2} {w * 7 // 10} {h // 2} 200"])
    time.sleep(1.4)
    shot("swipe-skip")
    time.sleep(2)
    held(f"input swipe {w * 7 // 10} {h // 2} {w * 7 // 10} {h // 2} 4000", 2.5, "hold-speed")


def buffering():
    turn(True)
    play(FILM, 100, "", 8)
    subprocess.run(["docker", "pause", "adafin-flows-front-1"], check=False)
    w, h = size()
    tap_at(0.2, 0.42)
    time.sleep(0.5)
    sh(f"input tap {int(w * .85)} {int(h * .795)}")
    for step in range(4):
        time.sleep(0.8)
        shot(f"buffering-{step}")
    subprocess.run(["docker", "unpause", "adafin-flows-front-1"], check=False)


def episode():
    for landscape in (True, False):
        prefix = "episode-land" if landscape else "episode-port"
        turn(landscape)
        play(EPISODE, 5, "2", 12)
        shot(f"{prefix}-white-skip-intro")
        pause_with_controls()
        shot(f"{prefix}-white-controls")
        panels(prefix, True)
        play(EPISODE, 283, "", 11)
        shot(f"{prefix}-next")
        tap_at(0.2, 0.42)
        time.sleep(0.6)
        shot(f"{prefix}-next-controls")
        time.sleep(9)
        shot(f"{prefix}-after-next")
        tap("Watch the credits")
        shot(f"{prefix}-next-declined")
        time.sleep(10)
        shot(f"{prefix}-end-declined")


def three_lines(name):
    """Each press goes back 10 of the 15 seconds that the three subtitle lines take turns in."""
    for step in range(3):
        shot(f"{name}-{step}")
        tap("Skip back.*", 3)


def last():
    turn(True)
    play(FILM, 246, "3", 16)
    pause_with_controls()
    time.sleep(2)
    three_lines("land-subtitle")
    tap("Audio & subtitles", 4)
    shot("land-tracks")
    box = find("Larger subtitles")
    if box:
        for _ in range(22):
            sh(f"input tap {(box[0] + box[2]) // 2} {(box[1] + box[3]) // 2}")
    time.sleep(1)
    shot("land-tracks-largest")
    back("Close")
    time.sleep(1)
    three_lines("land-largest-subtitle")
    turn(False)
    time.sleep(2)
    if not find("Audio & subtitles"):
        tap_at(0.2, 0.42)
        time.sleep(2)
    shot("port-largest-subtitle")
    tap("Audio & subtitles", 4)
    shot("port-tracks")
    turn(True)
    play(EPISODE, 284, "", 8)
    for step in range(7):
        shot(f"land-next-{step}")
        time.sleep(2)


def error():
    turn(False)
    play("00000000000000000000000000000001", 0, "", 8)
    shot("error-port")
    turn(True)
    shot("error-land")


def large():
    turn(False)
    sh("wm density 480; settings put system font_scale 1.3")
    play(EPISODE, 80, "2", 12)
    pause_with_controls()
    shot("narrow-large-text-episode")
    play(FILM, 200, "", 12)
    pause_with_controls()
    shot("narrow-large-text-film")
    tap("Audio & subtitles")
    shot("narrow-large-text-tracks")
    sh("wm density reset; settings put system font_scale 1.0")


PARTS = {"port": lambda: film("port", False), "land": lambda: film("land", True), "episode": episode,
         "gestures": gestures, "buffering": buffering, "error": error, "last": last, "large": large}
sh("settings put secure immersive_mode_confirmations confirmed")
for name in sys.argv[2:]:
    try:
        PARTS[name]()
    except Exception as problem:  # noqa: BLE001 - one broken part must not hide the rest
        print("failed:", repr(problem), flush=True)
