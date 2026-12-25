#!/usr/bin/env python3
"""A session's side of a walk: drives the app on a simulator or emulator that stays open on GitHub.

  walk.py open iphone|iphone-watch|android|android-tv|pair [--code REF] [--walks "tabs player"] [--idle MINUTES]
  walk.py do RUN steps.yaml            Maestro steps from a file, or - for standard input
  walk.py do RUN --shell 'adb ...'     a command on the machine
  walk.py do RUN --walk player         one of e2e/walk/walks
  walk.py code RUN REF                 the same app with another commit's JavaScript
  walk.py close RUN

Every call waits for the answer, prints it with what is on the screen, and puts the pictures in
/tmp/walk/RUN. How to use it well: e2e/walk/README.md.
"""

import argparse
import json
from pathlib import Path
import subprocess
import sys
import time
import uuid

REPO = "adaresa/adafin-app"
# git archive packs only what lies under the folder it runs in, so this is the top one.
ROOT = Path(__file__).resolve().parents[2]
LOCAL = Path("/tmp/walk")


def gh(path, **body):
    command = ["gh", "api", path] + (["-X", "POST", "--input", "-"] if body else [])
    done = subprocess.run(command, input=json.dumps(body) if body else None, capture_output=True, text=True, check=False)
    if done.returncode:
        sys.exit(f"{path}: {done.stderr or done.stdout}")
    return json.loads(done.stdout) if done.stdout.strip() else None


def git(*arguments, check=True):
    return subprocess.run(["git", "-C", str(ROOT), *arguments], capture_output=True, text=True, check=check).stdout.strip()


def find_run(workflow, title):
    for _ in range(30):
        time.sleep(3)
        for run in gh(f"repos/{REPO}/actions/workflows/{workflow}/runs?per_page=15")["workflow_runs"]:
            if title in run["display_title"]:
                return str(run["id"])
    sys.exit(f"GitHub did not start {title}.")


def answers(run):
    """The answers so far, by name, fetched into /tmp/walk/RUN."""
    ref = f"refs/walk/{run}"
    done = subprocess.run(["git", "-C", str(ROOT), "fetch", "-q", "origin", f"+refs/heads/walk/{run}/said:{ref}"], capture_output=True, check=False)
    if done.returncode:
        return []
    folder = LOCAL / run
    folder.mkdir(parents=True, exist_ok=True)
    archive = subprocess.run(["git", "-C", str(ROOT), "archive", ref], capture_output=True, check=True).stdout
    subprocess.run(["tar", "xf", "-", "-C", str(folder)], input=archive, check=True)
    return sorted(path.name for path in folder.iterdir() if path.is_dir())


def show(run, name):
    folder = LOCAL / run / name
    said = (folder / "said.txt").read_text()
    print(f"== {name}: {said.strip()[:4000]}")
    for screen in sorted(folder.glob("screen-*.txt")):
        print(f"-- {screen.stem}\n{screen.read_text().strip()[:6000]}")
    for picture in sorted(folder.glob("*.jpg")):
        print(picture)
    return said.startswith("worked")


def wait(run, wanted, minutes, workflow_run=None):
    end = time.time() + minutes * 60
    shown = set()
    while time.time() < end:
        for name in answers(run):
            if wanted(name):
                return show(run, name)
            shown.add(name)
        for each in filter(None, {run, workflow_run}):
            state = gh(f"repos/{REPO}/actions/runs/{each}")
            if state["status"] == "completed" and (each == run or state["conclusion"] != "success"):
                sys.exit(f"{state['html_url']} ended: {state['conclusion']}")
        time.sleep(4)
    sys.exit(f"No answer within {minutes} minutes: https://github.com/{REPO}/actions/runs/{run}")


def open_walk(options):
    tag = uuid.uuid4().hex[:8]
    code = git("rev-parse", options.code)
    inputs = {"on": options.on, "code": code, "walks": options.walks, "idle": str(options.idle), "tag": tag}
    gh(f"repos/{REPO}/actions/workflows/walk.yml/dispatches", ref=options.tools, inputs=inputs)
    run = find_run("walk.yml", tag)
    print(f"walk {run}: https://github.com/{REPO}/actions/runs/{run}", flush=True)
    if not options.wait:
        return True
    last = options.walks.split()[-1] if options.walks else "signed-in"
    return wait(run, lambda name: name[4:] in (last, "closed"), options.minutes)


def ask(options, kind, text):
    tag = uuid.uuid4().hex[:8]
    gh(f"repos/{REPO}/actions/workflows/walk-ask.yml/dispatches", ref=options.tools,
       inputs={"walk": options.run, "kind": kind, "text": text, "device": getattr(options, "device", ""), "tag": tag})
    return wait(options.run, lambda name: name.endswith(tag) or name.endswith("closed"), options.minutes)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--tools", default="main", help="the branch to take the walk's own files from")
    parser.add_argument("--minutes", type=float, default=30, help="how long to wait for the answer")
    commands = parser.add_subparsers(dest="command", required=True)
    opening = commands.add_parser("open")
    opening.add_argument("on", choices=["iphone", "iphone-watch", "android", "android-tv", "pair"])
    opening.add_argument("--code", default="HEAD", help="the pushed commit to walk")
    opening.add_argument("--walks", default="")
    opening.add_argument("--idle", type=int, default=10, help="minutes without an ask before it closes; 0 closes after --walks")
    opening.add_argument("--no-wait", dest="wait", action="store_false")
    doing = commands.add_parser("do")
    doing.add_argument("run")
    doing.add_argument("file", nargs="?")
    doing.add_argument("--shell")
    doing.add_argument("--walk")
    doing.add_argument("--device", default="", choices=["", "phone", "tv"])
    coding = commands.add_parser("code")
    coding.add_argument("run")
    coding.add_argument("ref")
    commands.add_parser("close").add_argument("run")
    options = parser.parse_args()
    if options.command == "open":
        worked = open_walk(options)
    elif options.command == "code":
        worked = ask(options, "code", git("rev-parse", options.ref))
    elif options.command == "close":
        worked = ask(options, "close", "")
    elif options.shell or options.walk:
        worked = ask(options, "shell" if options.shell else "walk", options.shell or options.walk)
    elif options.file:
        worked = ask(options, "steps", sys.stdin.read() if options.file == "-" else Path(options.file).read_text())
    else:
        parser.error("do needs a file, --shell or --walk")
    sys.exit(0 if worked else 1)


if __name__ == "__main__":
    main()
