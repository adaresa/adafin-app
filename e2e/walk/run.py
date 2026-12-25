#!/usr/bin/env python3
"""The machine's side of a walk (walk.yml): signs the app in, does the walks it was started with, then
stays open and does what is asked of it (walk-ask.yml) until it is closed or nobody asks any more.

One Maestro stays running for the whole walk. Starting it costs an iPhone 30 to 60 seconds, which the
old scripts paid for every step they made. Answers go to the branch walk/<run>/said, asks come in on
walk/<run>/asks. Both are apart from everyone's work, so no pull request hears of them.
"""

import html
import json
import os
from pathlib import Path
import queue
import re
import subprocess
import sys
import threading
import time
import urllib.parse

ROOT = Path(__file__).resolve().parent
HOME = Path.home() / "walk"
APP = "com.kvaus.adafin"
MAESTRO = HOME / "maestro" / "bin" / "maestro"
SHOTS = HOME / "shots"
SAID = HOME / "said"
# Asks are shell too: what they start must not be able to push.
CLEAN = {key: value for key, value in os.environ.items() if key not in ("GH_TOKEN", "GITHUB_TOKEN")}


class Maestro:
    """Maestro's own tool server, over its standard input and output."""

    def __init__(self):
        self.process, self.number, self.lines = None, 0, queue.Queue()

    def start(self):
        self.lines = lines = queue.Queue()
        self.process = subprocess.Popen(
            [str(MAESTRO), "mcp", "--no-viewer", "--working-dir", str(SHOTS)], cwd=SHOTS, env=CLEAN, text=True,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=(HOME / "maestro.log").open("a"))

        def read(stream):
            for line in stream:
                lines.put(line)
            lines.put(None)

        threading.Thread(target=read, args=(self.process.stdout,), daemon=True).start()
        self.request("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "walk", "version": "1"}}, 120)
        self.send({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def stop(self):
        if self.process:
            self.process.kill()
            self.process.wait()
            self.process = None

    def send(self, message):
        self.process.stdin.write(json.dumps(message) + "\n")
        self.process.stdin.flush()

    def request(self, method, params, timeout):
        self.number += 1
        self.send({"jsonrpc": "2.0", "id": self.number, "method": method, "params": params})
        end = time.monotonic() + timeout
        while True:
            line = self.lines.get(timeout=max(0.1, end - time.monotonic()))
            if line is None:
                raise OSError("Maestro stopped")
            try:
                answer = json.loads(line)
            except ValueError:
                continue
            if answer.get("id") == self.number:
                return answer

    def tool(self, name, timeout=600, **arguments):
        """(worked, text). A Maestro that hangs or dies is started again for the next call."""
        try:
            if not self.process:
                self.start()
            answer = self.request("tools/call", {"name": name, "arguments": arguments}, timeout)
        except (queue.Empty, OSError) as error:
            self.stop()
            return False, f"Maestro gave no answer within {timeout} s and was started again ({type(error).__name__})"
        if "error" in answer:
            return False, json.dumps(answer["error"])
        result = answer["result"]
        text = "\n".join(part.get("text", "") for part in result.get("content", []))
        return not result.get("isError") and flow_passed(text), text


def flow_passed(text):
    """`run` answers with JSON whose `success` can be false without the call being an error."""
    try:
        answer = json.loads(text)
    except ValueError:
        return True
    return not isinstance(answer, dict) or answer.get("success") is not False


def outcome(text):
    """Maestro's answer in a line: what failed, or how many steps it did."""
    try:
        answer = json.loads(text)
        results = answer["results"]
    except (ValueError, KeyError, TypeError):
        return text
    failed = [result.get("error") or result.get("message", "") for result in results if not result.get("success")]
    return "\n".join(failed) if failed else f"{answer.get('total_commands_executed', '?')} steps done"


def elements(node):
    """The screen as Maestro's tree has it, one line for each thing with words, an id or the focus."""
    lines = []
    if isinstance(node, list):
        for child in node:
            lines += elements(child)
        return lines
    if not isinstance(node, dict):
        return lines
    words = dict.fromkeys(str(node[key]).strip() for key in ("txt", "a11y", "hint", "val") if node.get(key))
    marks = [key for key in ("focused", "selected", "checked") if node.get(key) is True]
    if node.get("enabled") is False:
        marks.append("disabled")
    label = " | ".join(word for word in words if word)
    # The phone's own status bar, and boxes that only lay out what is in them, are not worth a line.
    ident = str(node.get("rid") or "")
    if ident.startswith("com.android.systemui:"):
        return lines
    ident = "" if ":id/" in ident else ident
    if label or ident or "focused" in marks:
        ident = f" #{ident}" if ident else ""
        lines.append(f"{node.get('b', '')} {json.dumps(label, ensure_ascii=False)}{ident}{''.join(f' ({mark})' for mark in marks)}")
    return lines + elements(node.get("c", []))


def android_elements(xml):
    """The same from Android's own dump, which a TV answers sooner than it takes Maestro in."""
    lines = []
    for node in re.findall(r"<node [^>]*>", xml):
        part = lambda key: html.unescape((re.search(rf' {key}="([^"]*)"', node) or ["", ""])[1]).strip()
        label = " | ".join(dict.fromkeys(word for word in (part("text"), part("content-desc")) if word))
        focused = part("focused") == "true"
        if label or focused:
            ident = f" #{part('resource-id')}" if part("resource-id") else ""
            lines.append(f"{part('bounds')} {json.dumps(label, ensure_ascii=False)}{ident}{' (focused)' if focused else ''}")
    return lines


def flow(steps):
    """What was asked for, as a whole Maestro flow: a list of steps gets its heading here."""
    return steps if re.search(r"^---\s*$", steps, re.M) else f"appId: {APP}\n---\n{steps}\n"


def variables():
    state = json.loads((ROOT.parent / "flows" / ".state" / "server.json").read_text())
    query = urllib.parse.urlencode({"apiUrl": state["server"], "username": state["user"], "password": state["password"]})
    return {"LOGIN": f"adafin://login?{query}", "SERVER": state["server"].removeprefix("http://"), "WALK_USER": state["user"],
            "PASSWORD": state["password"], "TOKEN": state["token"], "USER_ID": state["userId"],
            "NIGHT": state["movies"]["Night of the Living Dead"], "CHARADE": state["movies"]["Charade"],
            "HILLBILLIES": state["shows"]["The Beverly Hillbillies"], "EPISODE": state["episode"]}


def started_devices():
    """What machine.sh started beside the other steps, once it has."""
    file = Path(os.environ["RUNNER_TEMP"]) / "devices"
    for _ in range(300):
        if file.is_file() and file.read_text().strip():
            found = dict(line.split("=", 1) for line in file.read_text().split())
            os.environ.update(found)
            CLEAN.update(found)
            return
        time.sleep(1)
    raise RuntimeError(f"No device started: {(file.parent / 'device.log').read_text()[-3000:]}")


def wait_until_ready():
    """The last step of the workflow says so, once the server runs and the app is there."""
    file = Path(os.environ["RUNNER_TEMP"]) / "ready"
    end = time.monotonic() + 40 * 60
    while not file.exists():
        if time.monotonic() > end:
            raise RuntimeError("The server or the app never came: see the steps before.")
        time.sleep(1)


class Walk:
    def __init__(self, on, run):
        self.ios = on.startswith("iphone")
        self.devices = {name: os.environ[key] for name, key in (("phone", "WALK_PHONE"), ("tv", "WALK_TV"), ("watch", "WALK_WATCH")) if os.environ.get(key)}
        self.main = "phone" if "phone" in self.devices else "tv"
        self.run, self.maestro, self.count, self.variables = run, Maestro(), 0, {}
        self.remote = f"https://x-access-token:{os.environ.get('GH_TOKEN', '')}@github.com/{os.environ.get('GITHUB_REPOSITORY', '')}"

    # --- the device ---------------------------------------------------------------------------

    def adb(self, name, *arguments, timeout=60):
        return subprocess.run(["adb", "-s", self.devices[name], *arguments], capture_output=True, timeout=timeout, check=False).stdout

    def wait_for_devices(self):
        for name, serial in self.devices.items():
            if name == "watch":
                continue
            if self.ios:
                subprocess.run(["xcrun", "simctl", "bootstatus", serial], stdout=subprocess.DEVNULL, timeout=600, check=True)
                subprocess.run(["xcrun", "simctl", "ui", serial, "appearance", "dark"], check=False)
                continue
            for _ in range(200):
                if self.adb(name, "shell", "getprop", "sys.boot_completed").strip() == b"1":
                    break
                time.sleep(2)
            else:
                raise RuntimeError(f"The {name} emulator did not start.")
            for setting in ("global hide_error_dialogs 1", "secure show_ime_with_hard_keyboard 0", "secure immersive_mode_confirmations confirmed"):
                self.adb(name, "shell", f"settings put {setting}")
            self.adb(name, "shell", "am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS")
            if name == "phone":
                self.adb(name, "shell", "cmd uimode night yes")

    def picture(self, name, target):
        if self.ios:
            subprocess.run(["xcrun", "simctl", "io", self.devices[name], "screenshot", str(target)], capture_output=True, timeout=60, check=False)
        else:
            target.write_bytes(self.adb(name, "exec-out", "screencap", "-p"))

    def words(self, name):
        if name == "watch":
            return "Maestro reads no watch: see its picture. To press something there, tests/watch."
        if name == "tv":
            self.adb(name, "shell", "rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml")
            return "\n".join(android_elements(self.adb(name, "exec-out", "cat", "/sdcard/ui.xml").decode(errors="ignore")))
        _, tree = self.maestro.tool("inspect_screen", timeout=90, device_id=self.devices[name])
        try:
            # An iPhone lists most things twice, and its scroll bars.
            return "\n".join(line for line in dict.fromkeys(elements(json.loads(tree)["elements"])) if " scroll bar, " not in line)
        except (ValueError, KeyError, TypeError):
            return tree

    def sign_in(self):
        worked, said = True, []
        for name in self.devices:
            if name == "watch":
                continue
            if name == "tv":
                self.adb("tv", "shell", f"pm clear {APP}")
                self.adb("tv", "shell", f"monkey -p {APP} -c android.intent.category.LEANBACK_LAUNCHER 1")
                time.sleep(12)
                self.adb("tv", "shell", f"am start -a android.intent.action.VIEW -d '{self.variables['LOGIN']}' {APP}")
                time.sleep(12)
                continue
            for again in (False, True):
                self.variables["CLEAR"] = "yes" if again else "no"
                worked, text = self.steps("- runFlow: steps/sign-in.yaml", name)
                said.append(text)
                if worked:
                    break
        self.variables["CLEAR"] = "yes"
        return worked, "\n".join(said)

    # --- what can be asked ----------------------------------------------------------------------

    def steps(self, text, device):
        # Beside steps/ and walks/, so an ask can use both by their short names.
        file = ROOT / "asked.yaml"
        file.write_text(flow(text))
        worked, answer = self.maestro.tool("run", device_id=self.devices[device], files=[str(file)], env=self.variables)
        return worked, outcome(answer)

    def shell(self, text, device):
        env = CLEAN | self.variables | {"DEVICE": self.devices[device], "ANDROID_SERIAL": self.devices[device]}
        try:
            done = subprocess.run(["bash", "-c", text], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=300, check=False)
        except subprocess.TimeoutExpired as error:
            return False, f"stopped after 300 s\n{error.stdout or ''}"
        return done.returncode == 0, done.stdout

    def code(self, ask):
        """The app with another commit's JavaScript, still signed in."""
        folder = HOME / f"code-{ask['run']}"
        subprocess.run(["gh", "run", "download", ask["run"], "-R", os.environ["GITHUB_REPOSITORY"], "-n", "code", "-D", str(folder)], check=True)
        said = []
        for app in os.environ["WALK_APPS"].split():
            built = HOME / "built" / app
            # Up to the first dash: what follows says how it was built.
            needs, has = ((each / app / "native").read_text().strip().split("-")[0] for each in (folder, HOME / "code"))
            if needs != has:
                return False, "That commit needs another native build, which only a new walk can install."
            done = subprocess.run(["bash", str(ROOT / "machine.sh"), "app", str(folder / app / "new"), app, str(built)], env=CLEAN,
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, check=False)
            said.append(done.stdout)
            if done.returncode:
                return False, "\n".join(said)
        for name in self.devices:
            if name == "watch":
                continue
            if self.ios:
                subprocess.run(["xcrun", "simctl", "launch", "--terminate-running-process", self.devices[name], APP], capture_output=True, check=False)
            else:
                self.adb(name, "shell", f"am force-stop {APP}; monkey -p {APP} 1")
        return True, f"now at {ask['text']}"

    def scripted(self, name):
        """One of walks/, and once more when it fails: a slow machine is told from a broken app that way."""
        worked, text = self.steps(f"- runFlow: walks/{name}.yaml", self.main)
        if worked:
            return True, "passed"
        self.answer(f"{name}-first-try", False, text)
        again, more = self.steps(f"- runFlow: walks/{name}.yaml", self.main)
        return again, "passed on the second try: look at the first one's picture before you trust it" if again else more

    # --- answers --------------------------------------------------------------------------------

    def git(self, *arguments, check=True):
        return subprocess.run(["git", "-C", str(SAID), *arguments], capture_output=True, text=True, check=check, timeout=120)

    def open_branch(self):
        SAID.mkdir(parents=True, exist_ok=True)
        self.git("init", "-q")
        self.git("config", "user.name", "app walk")
        self.git("config", "user.email", "noreply@github.com")

    def answer(self, name, worked, text, started=None, screens=True):
        """The outcome, the pictures the steps took, and each device's screen as it is now."""
        self.count += 1
        folder = SAID / f"{self.count:03d}-{name}"
        folder.mkdir(parents=True)
        took = f", {time.monotonic() - started:.0f} s" if started else ""
        (folder / "said.txt").write_text(f"{'worked' if worked else 'FAILED'}{took} at {time.strftime('%H:%M:%S')} UTC\n{text}\n")
        if screens:
            for device in self.devices:
                try:
                    self.picture(device, SHOTS / f"now-{device}.png")
                    words = self.words(device)
                except (OSError, subprocess.SubprocessError) as error:
                    words = f"The {device} did not answer: {error!r}"
                (folder / f"screen-{device}.txt").write_text(words + "\n")
        for shot in sorted(SHOTS.rglob("*.png")):
            if shot.stat().st_size:
                subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(shot), "-vf", "scale='min(1280,iw)':-2", "-q:v", "4",
                                str(folder / f"{shot.stem}.jpg")], check=False)
            shot.unlink()
        self.git("add", "-A")
        self.git("commit", "-qm", f"{folder.name}: {'worked' if worked else 'failed'}")
        for wait in (1, 3, 8, 0):
            pushed = self.git("push", "-q", self.remote, f"HEAD:refs/heads/walk/{self.run}/said", check=False)
            if pushed.returncode == 0:
                break
            time.sleep(wait)
        else:
            # GitHub hides the token in a log by itself.
            print(f"::error::The answer could not be sent: {pushed.stderr}", flush=True)
        print(f"{folder.name}: {'worked' if worked else 'FAILED'}{took}\n{text[:3000]}", flush=True)

    def new_asks(self, seen):
        """Asks come by git, not by GitHub's API: that one is shared by every run here and runs out."""
        branch = f"refs/heads/walk/{self.run}/asks"
        head = self.git("ls-remote", self.remote, branch, check=False).stdout.split()
        if not head or head[0] == seen.get("head"):
            return []
        if self.git("fetch", "-q", "--depth", "1", self.remote, branch, check=False).returncode:
            return []
        seen["head"] = head[0]
        names = [name for name in self.git("ls-tree", "--name-only", "FETCH_HEAD").stdout.split() if name.endswith(".json") and name not in seen]
        asks = []
        for name in sorted(names):
            seen[name] = True
            asks.append(json.loads(self.git("show", f"FETCH_HEAD:{name}").stdout))
        return asks

    def do(self, ask):
        started, device = time.monotonic(), ask.get("device") or self.main
        if device not in self.devices:
            return self.answer(ask["name"], False, f"There is no {device} here, only {', '.join(self.devices)}.", screens=False)
        try:
            if ask["kind"] == "steps":
                worked, text = self.steps(ask["text"], device)
            elif ask["kind"] == "walk":
                worked, text = self.scripted(ask["text"])
            elif ask["kind"] == "code":
                worked, text = self.code(ask)
            else:
                worked, text = self.shell(ask["text"], device)
        except Exception as error:  # noqa: BLE001 - one bad ask must not end the walk
            worked, text = False, repr(error)
        self.answer(ask["name"], worked, text, started)
        return worked


def main():
    started_devices()
    walk = Walk(os.environ["WALK_ON"], os.environ["GITHUB_RUN_ID"])
    SHOTS.mkdir(parents=True, exist_ok=True)
    walk.open_branch()
    walk.wait_for_devices()
    # The first call puts Maestro's own app on the device and starts it, minutes on an iPhone.
    for name in walk.devices.keys() - {"watch"}:
        walk.steps("- waitForAnimationToEnd:\n    timeout: 1", name)
    wait_until_ready()
    walk.variables = variables()
    for app in os.environ["WALK_APPS"].split():
        subprocess.run(["bash", str(ROOT / "machine.sh"), "app", str(HOME / "code" / app / "new"), app, str(HOME / "built" / app)], env=CLEAN, check=True)
    started = time.monotonic()
    worked, text = walk.sign_in()
    if worked and "watch" in walk.devices:
        subprocess.run(["bash", str(ROOT / "machine.sh"), "watch"], env=CLEAN, timeout=900, check=True)
    walk.answer("signed-in", worked, text, started)
    if not worked:
        return 1
    failed = 0
    for name in os.environ.get("WALKS", "").split():
        failed += not walk.do({"kind": "walk", "name": name, "text": name})
    idle, latest, seen = float(os.environ.get("WALK_IDLE") or 0) * 60, time.monotonic(), {}
    while idle and time.monotonic() - latest < idle:
        for ask in walk.new_asks(seen):
            if ask["kind"] == "close":
                idle = 0
                break
            walk.do(ask)
            latest = time.monotonic()
        time.sleep(2)
    walk.answer("closed", True, "This walk is over.", screens=False)
    walk.maestro.stop()
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
