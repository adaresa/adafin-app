"""The iPhone's native player, with walk.py's steps: player.py ios <out> [area ...]"""
from pathlib import Path
source = Path(__file__).resolve().parents[1] / "walk" / "walk.py"
text = source.read_text().rsplit("\nmain()", 1)[0]
__file__ = str(source)
exec(compile(text, str(source), "exec"))

EPISODE = state["episodes"]["1x5"]
FILM = movie("Big Buck Bunny")


def play(item, seconds=9):
    return [*start(), *link(f"items/page?id={item}"), *pause(4), *tap("(?s)(Resume|Play)( .*)?", index=0), *pause(seconds)]


def shown():
    """Shows the controls and stops the video, so they stay. Once it is stopped neither label is there, so a second go does nothing."""
    return [*tap("Show controls"), *tap("Pause")] * 3


def panel(button, name, *more):
    return [*tap(button), *pause(1), *shot_now(name), *more, *tap("Close"), *pause(1)]


def controls(name):
    return [*shot_now(f"{name}-paused"),
            *panel("Audio & subtitles", f"{name}-tracks", *tap("Subtitle sync"), *pause(1), *shot_now(f"{name}-sync"), *tap("Back")),
            *panel("More", f"{name}-more", *tap("Quality"), *pause(1), *shot_now(f"{name}-quality"), *tap("Back"), *tap("Sleep timer"), *pause(1), *shot_now(f"{name}-sleep"), *tap("Back"))]


def scrub(name):
    # The swipe is long, so a screenshot from outside lands in its middle (shots.sh).
    return ['- swipe:\n    from:\n      text: "Position"\n    direction: RIGHT\n    duration: 4000\n    optional: true', *pause(1), *shot_now(f"{name}-scrubbed")]


def area_film():
    return [*play(FILM, 1), *shot_now("loading"), *pause(8), *shot_now("playing"), *tap("Show controls"), *shot_now("controls"), *shown(), *controls("port"),
            *panel("Chapters", "port-chapters"), *scrub("port"), *shown(),
            *tap("Rotate"), *pause(3), *shot_now("land"), *shown(), *controls("land"), *panel("Chapters", "land-chapters"), *scrub("land"), *pause(2), *shown(),
            *tap("More"), *tap("Technical info"), *tap("Close"), *pause(2), *shot_now("land-info"), *tap("More"), *tap("Technical info"), *tap("Lock controls"), *pause(1), *shot_now("land-locked"),
            *tap("Unlock"), *tap("Audio & subtitles"), *tap("Subtitle size"), *pause(1), *shot_now("land-size")]


def area_show():
    return [*play(EPISODE, 6), *shot_now("skip-intro"), *shown(), *shot_now("port-white"), *panel("Episodes", "port-episodes"),
            *tap("Rotate"), *pause(3), *shown(), *shot_now("land-white"), *panel("Episodes", "land-episodes"),
            *tap("Next episode"), *pause(8), *shot_now("next-started")]


def area_ending():
    # Its last seconds, where the next episode's card is.
    return [*play(state["episodes"]["1x6"], 7), *shot_now("next"), *tap("Show controls"), *shot_now("next-controls"), *pause(12), *shot_now("after")]


def area_largeplayer():
    return [*play(EPISODE, 6), *shown(), *shot_now("port"), *panel("Audio & subtitles", "tracks"), *panel("More", "more")]


main()
