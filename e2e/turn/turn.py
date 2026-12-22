"""Temporary: does the app stay upright when the phone turns, and does the video still turn?
turn.py android|ios <out> [area ...], with walk.py's steps."""
from pathlib import Path
source = Path(__file__).resolve().parents[1] / "walk" / "walk.py"
text = source.read_text().rsplit("\nmain()", 1)[0]
__file__ = str(source)
exec(compile(text, str(source), "exec"))

# The page's title says "Log in" too, and Maestro would tap that one.
plain_tap = tap
tap = lambda text, **more: plain_tap(text, **({"index": 1} if text == "Log in" and not ios else {}), **more)

FILM = f"items/page?id={movie('Big Buck Bunny')}"
SIDE, UP = ["- setOrientation: LANDSCAPE_LEFT", *pause(3)], ["- setOrientation: PORTRAIT", *pause(3)]
PLAY = [*tap("(?s)(Resume|Play)( .*)?", index=0), *pause(12), *tap("Got it")]
# Paused, the controls stay however slow the simulator is.
CLOSE = [*tap("Show controls"), *tap("Pause"), *tap("Close player"), *pause(3)]


def area_pages():
    return [*UP, *start(), *SIDE, *shot_now("home-turned"), "- killApp", *start(), *shot_now("home-opened-sideways"),
            *link(FILM), *pause(3), *shot_now("film"), *start(), *link("settings"), *shot_now("settings"),
            *start(), *link(f"manhwa/series/{manhwa('Pepper&Carrot')}"), *pause(3), *tap("(?s)(Resume|Start reading|Read).*", index=0),
            *pause(5), *shot_now("reader"), *UP]


def area_follow():
    """The default: the video follows the phone."""
    return [*UP, *start(), *link(FILM), *pause(4), *PLAY, *shot_now("upright"), *SIDE, *shot_now("turned"),
            *CLOSE, *shot_now("closed-phone-sideways"), *UP, *shot_now("closed-phone-upright")]


def area_button():
    """Turned by the player's own button, then left for the Home Screen and back, then closed."""
    return [*UP, *start(), *link(FILM), *pause(4), *PLAY, *tap("Show controls"), *tap("Rotate"), *pause(3), *shot_now("turned"),
            *SIDE, "- pressKey: Home", *pause(4), "- launchApp:\n    stopApp: false", *pause(4), *shot_now("back-from-home"),
            *CLOSE, *shot_now("closed"), *UP, *shot_now("closed-upright")]


def area_landscape():
    """The setting that always opens a video sideways."""
    return [*UP, *start(), *link("settings/advanced/player/page"), *pause(2), *down(), *tap("Follow device"), *pause(2), *shot_now("setting"),
            *tap("Landscape auto"), *pause(2), *shot_now("set"), *start(), *link(FILM), *pause(4), *PLAY, *shot_now("opened"),
            *SIDE, *CLOSE, *shot_now("closed"), *UP, *link("settings"), *pause(2), *shot_now("after")]


def turn_to(side):
    adb("shell", "settings", "put", "system", "accelerometer_rotation", "0")
    adb("shell", "settings", "put", "system", "user_rotation", str(side))
    time.sleep(3)


def adb_pages():
    turn_to(0)
    fresh = lambda: (adb("shell", "am", "force-stop", APP), adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1"), time.sleep(12))
    fresh(); turn_to(1); snap("home-turned")
    fresh(); snap("home-opened-sideways")
    visit_link(FILM); snap("film")
    visit_link("settings"); snap("settings")
    visit_link(f"manhwa/series/{manhwa('Pepper&Carrot')}")
    press("(Resume|Start reading|Read).*", playing=False); time.sleep(5); snap("reader")
    turn_to(0)


def adb_play():
    visit_link(FILM)
    press("(Resume|Play).*", playing=False)
    time.sleep(12)
    press("Got it", playing=False)


def film_closing(label="Close player"):
    """Closes the video, or presses something else, while the screen is recorded."""
    controls()
    recorder = subprocess.Popen(["adb", "shell", "screenrecord", "--time-limit", "20", "--bit-rate", "8000000", f"/sdcard/{area_name}.mp4"])
    time.sleep(3)
    press(label, playing=False)
    recorder.wait(timeout=60)
    time.sleep(2)
    adb("pull", f"/sdcard/{area_name}.mp4", str(out / f"{area_name}.mp4"))


def adb_follow():
    turn_to(0); adb_play(); snap("upright")
    turn_to(1); snap("turned")
    film_closing(); snap("closed-phone-sideways")
    turn_to(0); snap("closed-phone-upright")


def adb_button():
    turn_to(0); adb_play(); turn_to(1); time.sleep(8); snap("turned-by-hand"); turn_to(0); time.sleep(5); controls()
    press("Rotate|Toggle screen orientation|Turn.*", playing=False); time.sleep(3); snap("turned")
    adb("shell", "input", "keyevent", "3"); time.sleep(4)
    adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1"); time.sleep(4); time.sleep(6); snap("back-from-home")
    film_closing(); snap("closed"); adb("shell", "input", "swipe", "540", "1700", "540", "1200", "400"); time.sleep(4); snap("closed-scrolled")


adb_buttontwo = adb_buttonthree = lambda: adb_button()


def adb_upright():
    """Closed upright: no cover."""
    turn_to(0); adb_play(); film_closing(); snap("closed")


def adb_next():
    """The next episode, sideways."""
    turn_to(0); visit_link(f"items/page?id={state['episode']}")
    press("(Resume|Play).*", playing=False); time.sleep(12); press("Got it", playing=False)
    turn_to(1); film_closing("Next episode"); snap("next")
    turn_to(0)


def adb_landscape():
    turn_to(0); visit_link("settings/advanced/player/page")
    adb("shell", "input", "swipe", "540", "1700", "540", "700", "600"); time.sleep(2)
    press("Follow device", playing=False); snap("setting")
    press("Landscape auto", playing=False); snap("set")
    adb_play(); snap("opened")
    controls(); press("Close player", playing=False); snap("closing"); time.sleep(8); snap("closed"); adb("shell", "input", "swipe", "540", "1700", "540", "1200", "400"); time.sleep(4); snap("closed-scrolled")


def adb_tablet():
    """A tablet's size: the app still turns."""
    adb("shell", "wm", "size", "1600x2560"); adb("shell", "wm", "density", "320")
    turn_to(0); visit_link("settings"); snap("upright")
    turn_to(1); snap("turned")
    turn_to(0); adb("shell", "wm", "size", "reset"); adb("shell", "wm", "density", "reset")


main()
