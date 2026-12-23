"""What the encrypted steps of live.sh can do: press, type, look and take pictures.

ANDROID (phone or TV) goes through adb, the iPhone simulator through Maestro."""

import html
import json
import os
from pathlib import Path
import re
import subprocess
import time

APP = "com.kvaus.adafin"
OUT = Path(os.environ["OUT"])
LOGIN = Path(os.environ["RUNNER_TEMP"]) / "login.json"
WIDTH = os.environ.get("WIDTH", "540")
KEYS = {"up": 19, "down": 20, "left": 21, "right": 22, "ok": 23, "back": 4, "home": 3, "playpause": 85, "play": 126,
        "pause": 127, "forward": 90, "rewind": 89, "enter": 66, "next": 87, "sleep": 223, "wake": 224}
count = 0
began = time.time()


def login():
    return json.loads(LOGIN.read_text())


def say(text):
    print(f"{time.time() - began:6.1f}s {text}", flush=True)


def save(raw, name):
    """A small JPEG of the PNG in `raw`."""
    global count
    count += 1
    path = OUT / f"{count:02d}-{name}"
    path.with_suffix(".png").write_bytes(raw)
    subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", f"{path}.png", "-vf", f"scale={WIDTH}:-2", "-q:v", "4",
                    f"{path}.jpg"], check=False)
    path.with_suffix(".png").unlink()


# Android


def adb(*args, timeout=60):
    try:
        return subprocess.run(["adb", *args], capture_output=True, timeout=timeout, check=False).stdout
    except subprocess.TimeoutExpired:
        say(f"timed out: {args[:3]}")
        return b""


def shell(command, timeout=60):
    return adb("shell", command, timeout=timeout).decode(errors="ignore")


def snap(name, wait=0.0):
    time.sleep(wait)
    save(adb("exec-out", "screencap", "-p"), name)


def nodes():
    """Everything on screen as (label, focused, box, id); empty when the page never settles, as with a playing video."""
    shell("rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml")
    found = []
    for node in re.findall(r"<node [^>]*>", adb("exec-out", "cat", "/sdcard/ui.xml").decode(errors="ignore")):
        part = lambda key: html.unescape((re.search(rf' {key}="([^"]*)"', node) or [None, ""])[1])
        box = [int(n) for n in re.findall(r"\d+", part("bounds"))]
        found.append((" ".join(filter(None, (part("text"), part("content-desc")))).strip(), part("focused") == "true", box, part("resource-id")))
    return found


def words():
    """What is on screen, in words."""
    say(" / ".join(f"{t[:70]}@{(b[0] + b[2]) // 2},{(b[1] + b[3]) // 2}" for t, _, b, _ in nodes() if t and len(b) == 4))


def tap(pattern, index=0, wait=2.0, hold=0):
    """Presses what a screen reader would call `pattern`, or has it as its id."""
    for _ in range(3):
        found = [b for t, _, b, i in nodes() if len(b) == 4 and (re.fullmatch(pattern, t, re.S) or i == pattern)]
        if len(found) > index:
            x, y = (found[index][0] + found[index][2]) // 2, (found[index][1] + found[index][3]) // 2
            shell(f"input swipe {x} {y} {x} {y} {hold}" if hold else f"input tap {x} {y}")
            say(f"pressed {pattern!r} at {x},{y}")
            time.sleep(wait)
            return True
        time.sleep(1)
    say(f"never saw {pattern!r}")
    return False


def at(x, y, wait=1.5):
    shell(f"input tap {x} {y}")
    time.sleep(wait)


def swipe(x1, y1, x2, y2, ms=350, wait=1.2):
    shell(f"input swipe {x1} {y1} {x2} {y2} {ms}")
    time.sleep(wait)


def down(times=1):
    for _ in range(times):
        swipe(540, 1750, 540, 750)


def up(times=1):
    for _ in range(times):
        swipe(540, 750, 540, 1750)


def type_(text):
    shell("input text '" + text.replace(" ", "%s") + "'")
    time.sleep(1)


def focus():
    page = nodes()
    if not page:
        return "(page busy)"
    for label, focused, box, ident in page:
        if focused and len(box) == 4:
            inside = [t for t, _, b, _ in page if t and len(b) == 4 and b[0] >= box[0] - 4 and b[1] >= box[1] - 4 and b[2] <= box[2] + 4 and b[3] <= box[3] + 4]
            return f"{label or ' | '.join(dict.fromkeys(inside))[:120] or '(no words)'} {ident} {box}"
    return "NOTHING FOCUSED"


def key(*names, told=False, pause=0.45):
    for name in names:
        shell(f"input keyevent {KEYS[name]}")
        time.sleep(pause)
    if told:
        say(f"{' '.join(names)} -> {focus()}")


def launch(wait=8, leanback=False):
    shell(f"monkey -p {APP} -c android.intent.category.{'LEANBACK_LAUNCHER' if leanback else 'LAUNCHER'} 1")
    time.sleep(wait)


def quit_():
    shell(f"am force-stop {APP}")


def link(path, wait=5):
    shell(f"am start -a android.intent.action.VIEW -d '{'adafin://' + path}' {APP}")
    time.sleep(wait)


def film(name, seconds, *steps):
    """Records the screen while the steps run, and keeps a contact sheet of frames, four a second."""
    recorder = subprocess.Popen(["adb", "shell", f"screenrecord --time-limit {seconds} --bit-rate 8000000 /sdcard/film.mp4"])
    time.sleep(1)
    for step in steps:
        step()
    recorder.wait()
    adb("pull", "/sdcard/film.mp4", str(OUT / "film.mp4"))
    sheet(name)


def sheet(name, rate=4, tile="6x4", width=270):
    subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(OUT / "film.mp4"), "-vf",
                    f"fps={rate},scale={width}:-2,tile={tile}", "-q:v", "4", str(OUT / f"{name}-%d.jpg")], check=False)
    (OUT / "film.mp4").unlink(missing_ok=True)


# iPhone


def flow(*steps, name="flow", timeout=900):
    """Runs Maestro steps, given as YAML lines; its pictures and what it said come along."""
    path = OUT / f"{name}.yml"
    path.write_text(f"appId: {APP}\n---\n" + "\n".join(steps) + "\n")
    done = subprocess.run([str(Path.home() / ".maestro/bin/maestro"), "test", "--test-output-dir", str(OUT / "m"), str(path)],
                          capture_output=True, text=True, timeout=timeout, cwd=OUT, check=False)
    path.unlink()
    say(done.stdout[-6000:])
    for picture in sorted([*OUT.glob("m/**/*.png"), *OUT.glob("*.png")]):
        subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(picture), "-vf", f"scale={WIDTH}:-2", "-q:v", "4",
                        str(OUT / f"{picture.stem}.jpg")], check=False)
        picture.unlink()
    subprocess.run(["rm", "-rf", str(OUT / "m")], check=False)
