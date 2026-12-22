"""Starts the app the way the walk does, opens a film whose picture is light at the very top, and
looks for a black strip there: Android's window (or what is in it) sits low.
low.py <folder> <rounds> <sign in every n rounds, 0 for never>"""

import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
out, rounds, every = Path(sys.argv[1]).resolve(), int(sys.argv[2]), int(sys.argv[3])
APP = "com.kvaus.adafin"
state = json.loads((ROOT.parent / "flows" / ".state" / "server.json").read_text())
MAESTRO = os.environ.get("MAESTRO", str(Path.home() / ".maestro/bin/maestro"))
quiet = {name: value for name, value in os.environ.items() if name != "WALK_KEEP"}
flow = out / "low.yml"
flow.write_text(f"""appId: {APP}
---
- launchApp
- extendedWaitUntil:
    visible: "never shown"
    timeout: 5000
    optional: true
- openLink: "adafin://items/page?id={state['movies']['Charade']}"
- extendedWaitUntil:
    visible: "never shown"
    timeout: 5000
    optional: true
""")
notes = []


def adb(*command):
    return subprocess.run(["adb", *command], capture_output=True, timeout=120).stdout


def strip(path):
    """The lightest pixel along the top edge, between the clock and the icons."""
    raw = subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-i", str(path), "-vf", "crop=iw*0.4:20:iw*0.3:4,format=gray",
                          "-f", "rawvideo", "-"], capture_output=True).stdout
    return max(raw or b"\0")


for turn in range(1, rounds + 1):
    fresh = every and turn % every == 1 % every
    if fresh:
        subprocess.run([sys.executable, str(ROOT / "walk.py"), "android", str(out), "fresh"], env=quiet, stdout=subprocess.DEVNULL)
    subprocess.run([MAESTRO, "test", str(flow)], capture_output=True, timeout=300, cwd=out)
    shot = out / f"low-{turn:02d}-{'fresh' if fresh else 'start'}.png"
    shot.write_bytes(adb("exec-out", "screencap", "-p"))
    top = strip(shot)
    odd = top < 12
    if odd:
        for name, command in (("window", "dumpsys window"), ("views", "dumpsys activity top"), ("surfaces", "dumpsys SurfaceFlinger"),
                              ("activities", "dumpsys activity activities")):
            (out / f"low-{turn:02d}-{name}.txt").write_bytes(adb("shell", command))
        (out / f"low-{turn:02d}-logcat.txt").write_bytes(b"\n".join(adb("logcat", "-d").splitlines()[-6000:]))
        # Does it right itself when the app is left and opened again?
        adb("shell", "input", "keyevent", "KEYCODE_HOME")
        subprocess.run(["sleep", "3"])
        adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")
        subprocess.run(["sleep", "4"])
        back = out / f"low-{turn:02d}-back.png"
        back.write_bytes(adb("exec-out", "screencap", "-p"))
        top = f"{top}, after leaving and coming back {strip(back)}"
    notes.append(f"start {turn}{' after signing in' if fresh else ''}: top edge {top}{'  <-- low' if odd else ''}")
    print(notes[-1], flush=True)
    (out / "low.txt").write_text("\n".join(notes) + "\n")
