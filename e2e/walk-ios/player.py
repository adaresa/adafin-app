"""The iPhone's native player, with walk.py's steps: player.py ios <out> [area ...]"""
from pathlib import Path
source = Path(__file__).resolve().parents[1] / "walk" / "walk.py"
text = source.read_text().rsplit("\nmain()", 1)[0]
__file__ = str(source)
exec(compile(text, str(source), "exec"))

EPISODE = state["episodes"]["1x5"]
FILM = movie("Big Buck Bunny")


def sideways():
    # The app turns itself; Maestro's taps only follow the device.
    return [*tap("Rotate"), *pause(2), "- setOrientation: LANDSCAPE_LEFT", *pause(2)]


def play(item, seconds=9):
    return [*start(), *link(f"items/page?id={item}"), "- setOrientation: PORTRAIT", *pause(4), *tap("(?s)(Resume|Play)( .*)?", index=0), *pause(seconds)]


def shown():
    """Stops the video with the controls up (this build hides them after 90 s, not 4)."""
    return [*tap("Show controls"), *tap("Pause")]


def clean():
    return [*tap("Hide controls"), *pause(1)]


def panel(button, name, *more):
    return [*tap(button), *pause(1), *shot_now(name), *more, *tap("Close"), *pause(1)]


def controls(name):
    return [*shot_now(f"{name}-paused"),
            *panel("Audio & subtitles", f"{name}-tracks", *tap("Subtitle sync"), *pause(1), *shot_now(f"{name}-sync"), *tap("Back")),
            *panel("More", f"{name}-more", *tap("Quality"), *pause(1), *shot_now(f"{name}-quality"), *tap("Back"), *tap("Sleep timer"), *pause(1), *shot_now(f"{name}-sleep"), *tap("Back"))]


def scrub(name, direction="RIGHT"):
    # The swipe is long, so a screenshot from outside lands in its middle (shots.sh).
    return [f'- swipe:\n    from:\n      text: "Position"\n    direction: {direction}\n    duration: 4000\n    optional: true', *pause(1), *shot_now(f"{name}-scrubbed")]


def area_film():
    return ["- setOrientation: PORTRAIT", *play(FILM, 1), *shot_now("loading"), *pause(12), *shot_now("controls"), *shown(), *controls("port"),
            *panel("Chapters", "port-chapters"), *scrub("port"), *shown(), *shot_now("port-after-scrub"),
            *sideways(), *shown(), *shot_now("land"), *controls("land"), *panel("Chapters", "land-chapters"), *scrub("land", "LEFT"), *shown(), *shot_now("land-after-scrub"),
            *clean(), *shot_now("land-clean"), *shown(),
            *tap("Audio & subtitles"), *tap("Subtitle size"), *pause(1), *shot_now("land-size"), *tap("Close"), *shown(),
            *tap("More"), *tap("Technical info"), *tap("Close"), *pause(2), *shot_now("land-info"), *tap("More"), *tap("Technical info"), *tap("Lock controls"), *pause(1), *shot_now("land-locked")]


def area_show():
    return ["- setOrientation: PORTRAIT", *play(EPISODE, 12), *shown(), *shot_now("port"), *panel("Episodes", "port-episodes"),
            *sideways(), *shown(), *shot_now("land"), *panel("Episodes", "land-episodes"),
            *clean(), *shot_now("land-clean"), *tap("Show controls"), *tap("Play"), *tap("Hide controls"), *pause(4), *shot_now("land-next")]


def area_ending():
    # Its last seconds, where the next episode's card is, over a white frame.
    return [*play(state["episodes"]["1x6"], 12), *shown(), *shot_now("white-port"), *sideways(), *shot_now("white-land"),
            *tap("Play"), *shot_now("white-next-controls"), *tap("Watch the credits"), *pause(2), *shot_now("white-next-closed")]


def area_stand():
    return [*play(EPISODE, 12), *shown(), "- setOrientation: PORTRAIT"]


def area_motion():
    # Recorded: the picture stands still, so every new frame is the panel's.
    return [*tap("Episodes"), *pause(2), *tap("Close"), *pause(2), *tap("Hide controls"), *pause(2)]


def area_largeplayer():
    return [*play(EPISODE, 12), *shown(), *shot_now("port"), *panel("Audio & subtitles", "tracks"), *panel("More", "more"), *panel("Episodes", "episodes"), *sideways(), *shot_now("land")]


main()
