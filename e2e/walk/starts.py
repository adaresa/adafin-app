"""Starts the signed-in app again and again, and keeps what looks wrong: a black screen, or on
Android a window that sits low. starts.py <android|ios> <folder> <times>"""

import os
import re
import subprocess
import sys
import time
from pathlib import Path

phone, out, times = sys.argv[1], Path(sys.argv[2]), int(sys.argv[3])
APP = "com.kvaus.adafin"
device = os.environ.get("DEVICE", "")
notes = []


def run(*command, **more):
    return subprocess.run(command, capture_output=True, timeout=90, **more).stdout


def note(text):
    print(text, flush=True)
    notes.append(text)
    (out / "starts.txt").write_text("\n".join(notes) + "\n")


def start(link):
    if phone == "android":
        run("adb", "shell", "am", "force-stop", APP)
        run("adb", "shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")
        if link:
            time.sleep(3)
            run("adb", "shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", "adafin://sessions", APP)
    else:
        run("xcrun", "simctl", "terminate", device, APP)
        run("xcrun", "simctl", "launch", device, APP)


def shoot(path):
    if phone == "android":
        path.write_bytes(run("adb", "exec-out", "screencap", "-p"))
    else:
        run("xcrun", "simctl", "io", device, "screenshot", str(path))


def light(path):
    """The brightest of the screen's middle, 0 to 255: the clock and the bars are left out."""
    raw = run("ffmpeg", "-nostdin", "-loglevel", "error", "-i", str(path), "-vf",
              "crop=iw:ih*0.8:0:ih*0.1,scale=54:96,format=gray", "-f", "rawvideo", "-")
    return max(raw or b"\0")


def frames():
    """Where Android puts the app's window, and where the app says its own views are."""
    windows = run("adb", "shell", "dumpsys", "window", "windows").decode(errors="replace")
    own = re.search(rf"Window #\d+ Window\{{\S+ \S+ {APP}/.*?(?=Window #|\Z)", windows, re.S)
    frame = re.search(r"frame=(\[\S+?\]\[\S+?\])", own.group(0)) if own else None
    run("adb", "shell", "uiautomator", "dump", "/sdcard/ui.xml")
    xml = run("adb", "shell", "cat", "/sdcard/ui.xml").decode(errors="replace")
    root = re.search(rf'package="{APP}"[^>]*?bounds="(\S+?)"', xml)
    tab = re.search(r'content-desc="Home[^"]*"[^>]*?bounds="(\S+?)"', xml)
    return own.group(0) if own else windows, *(found.group(1) if found else "?" for found in (frame, root, tab))


usual = None
for turn in range(1, times + 1):
    link = phone == "android" and turn % 2 == 0
    start(link)
    time.sleep(9)
    shot = out / f"starts-{turn:02d}-{'link' if link else 'home'}.png"
    shoot(shot)
    bright, line, odd = light(shot), "", False
    if phone == "android":
        window, *places = frames()
        line = " window {} views {} tab {}".format(*places)
        if not link:
            usual = usual or places
            odd = places != usual
        odd = odd or places[0] != (usual or places)[0]
        if odd:
            (out / f"starts-{turn:02d}-window.txt").write_text(window)
    if bright < 60:
        odd = True
        for wait in (10, 30, 60):
            time.sleep(wait)
            again = out / f"starts-{turn:02d}-after-{wait}.png"
            shoot(again)
            line += f" after {wait} more s: {light(again)}"
    note(f"start {turn}: light {bright}{line}{'  <-- odd' if odd else ''}")
