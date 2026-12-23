#!/usr/bin/env python3
"""Chooses what to walk from the real library and times the server: pick.py <login.json> <picks.json> <report.txt>.

Read-only, with a device of its own. Nothing about the library is printed."""

import json
import os
from pathlib import Path
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

login, picks_file, report_file = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]), Path(sys.argv[3])
report, token = [], ""
# Signing in on a device again ends its earlier session, so each machine is a device of its own.
DEVICE = os.environ.get("RUNNER_NAME", "x").replace(" ", "-")


def call(path, body=None, quiet=False, **query):
    url = login["server"] + path + ("?" + urllib.parse.urlencode(query) if query else "")
    auth = f'MediaBrowser Client="Adafin", Device="Walk", DeviceId="walk-pick-{DEVICE}", Version="1.0"' + (f', Token="{token}"' if token else "")
    request = urllib.request.Request(url, None if body is None else json.dumps(body).encode(),
                                     headers={"Authorization": auth, "Content-Type": "application/json"})
    started = time.monotonic()
    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            raw = response.read()
            status = response.status
    except urllib.error.HTTPError as error:
        raw, status = b"", error.code
    if not quiet:
        report.append(f"{(time.monotonic() - started) * 1000:7.0f} ms  {len(raw) / 1024:8.0f} KB  {status}  {path.split('?')[0]} {query.get('IncludeItemTypes', '')}")
    try:
        return json.loads(raw)
    except ValueError:
        return None


session = call("/Users/AuthenticateByName", {"Username": login["user"], "Pw": login["password"]})
token = session["AccessToken"]
me = session["User"]["Id"]
policy = session["User"]["Policy"]
report.append("limits: " + json.dumps({k: policy.get(k) for k in ("IsAdministrator", "EnableContentDeletion", "SyncPlayAccess", "EnableSubtitleManagement")}))
capabilities = call("/adafin/v1/capabilities")
report.append("capabilities: " + json.dumps(capabilities))
for path in ("/UserViews", "/adafin/v1/home/continue", "/adafin/v1/home/new", "/manhwa-requests/v1/catalog"):
    for _ in range(2):
        call(path)
everything = dict(Recursive="true", UserId=me)
films = call("/Items", **everything, IncludeItemTypes="Movie", Fields="MediaSources,MediaStreams,Overview")["Items"]
shows = call("/Items", **everything, IncludeItemTypes="Series", Fields="RecursiveItemCount,Overview,ChildCount")["Items"]
episodes = call("/Items", **everything, IncludeItemTypes="Episode", Fields="MediaSources,MediaStreams", Limit=600, SortBy="Random")["Items"]
library = (call("/adafin/v1/manhwa/library") or {}).get("series") or []
report.append(f"films {len(films)}, shows {len(shows)}, episodes looked at {len(episodes)}, manhwa {len(library)}")


def streams(item, kind):
    return [s for s in item.get("MediaStreams") or [] if s.get("Type") == kind]


def video(item):
    return (streams(item, "Video") or [{}])[0]


def size(item):
    return max([source.get("Size") or 0 for source in item.get("MediaSources") or []] or [0])


def told(item):
    v = video(item)
    return " | ".join(str(part) for part in (
        item["Type"], item.get("SeriesName"), item["Name"], item["Id"], (item.get("MediaSources") or [{}])[0].get("Container"),
        v.get("Codec"), f"{v.get('Width')}x{v.get('Height')}", v.get("VideoRangeType"), v.get("Profile"), f"{v.get('BitDepth')} bit",
        f"{size(item) / 1e9:.1f} GB", "audio " + ",".join(sorted({f"{s.get('Codec')} {s.get('Channels')}" for s in streams(item, 'Audio')})),
        "subtitles " + ",".join(sorted({str(s.get("Codec")) for s in streams(item, "Subtitle")}))))


files = films + episodes
picks = {}


def pick(name, candidates, key=None):
    chosen = [item for item in candidates if item["Id"] not in {p["id"] for p in picks.values()}]
    if chosen:
        item = max(chosen, key=key) if key else chosen[0]
        picks[name] = {"id": item["Id"], "name": item["Name"], "type": item["Type"]}
        report.append(f"pick {name}: {told(item) if item.get('MediaSources') else item['Name']}")


def subtitles(*codecs):
    return [item for item in files if any((s.get("Codec") or "").lower() in codecs for s in streams(item, "Subtitle"))]


pick("hdr", [i for i in files if video(i).get("VideoRangeType") not in (None, "SDR", "Unknown")], size)
pick("picturesubs", subtitles("pgssub", "dvdsub", "dvbsub"))
pick("asssubs", subtitles("ass", "ssa"))
pick("oldcodec", [i for i in files if video(i).get("Codec") not in ("h264", "hevc", None)])
pick("tenbit", [i for i in files if video(i).get("BitDepth") == 10 and video(i).get("Codec") == "h264"] or [i for i in files if video(i).get("BitDepth") == 10])
pick("plainfilm", films, size)
pick("textsubs", subtitles("subrip", "srt", "mov_text"), lambda i: len(streams(i, "Subtitle")))
pick("small", [i for i in episodes if size(i)], lambda i: -size(i))
pick("longshow", shows, lambda i: i.get("RecursiveItemCount") or 0)
pick("longname", films + shows, lambda i: len(i["Name"]))
pick("noart", [i for i in films + shows if not i.get("BackdropImageTags")])
pick("nologo", [i for i in films + shows if "Logo" not in (i.get("ImageTags") or {})])
if library:
    count = lambda s: s.get("chapterCount") or s.get("chapters") or 0
    series = max(library, key=lambda s: count(s) if isinstance(count(s), int) else 0)
    picks["manhwa"] = {"id": series["id"], "name": series.get("title") or series.get("name"), "type": "Manhwa"}
    report.append("pick manhwa: " + json.dumps(series)[:500])
    for one in [series, series, *[other for other in library if other is not series]]:
        call(f"/adafin/v1/manhwa/series/{one['id']}")
        report.append(f"        {one.get('title')}: {one.get('chapters')} chapters")

report.append("video kinds: " + json.dumps(sorted({f"{video(i).get('Codec')} {video(i).get('VideoRangeType')} {video(i).get('BitDepth')}" for i in files})))
report.append("subtitle kinds: " + json.dumps(sorted({str(s.get("Codec")) for i in files for s in streams(i, "Subtitle")})))
for label, wrong in (("no picture", [i for i in films + shows if "Primary" not in (i.get("ImageTags") or {})]),
                     ("no backdrop", [i for i in films + shows if not i.get("BackdropImageTags")]),
                     ("no overview", [i for i in films + shows if not i.get("Overview")]),
                     ("no streams", [i for i in files if not i.get("MediaStreams")])):
    report.append(f"{label}: {len(wrong)}: " + ", ".join(i["Name"] for i in wrong[:20]))
if films:
    detail = films[0]["Id"]
    for path in (f"/Items/{detail}", f"/Items/{detail}/Similar", f"/Items/{detail}/Images/Primary", f"/Items/{detail}/Images/Backdrop"):
        call(path, fillWidth=800)
# What Home, Watch and the player are told, to explain what they show.
for feed in ("/adafin/v1/home/continue", "/adafin/v1/home/new", "/UserItems/Resume", "/Shows/NextUp"):
    body = call(feed, **({} if "adafin" in feed else {"UserId": me, "Limit": 20, "EnableResumable": "false"})) or {}
    for entry in body.get("entries") or body.get("Items") or []:
        item = entry.get("item") or entry
        report.append(f"        {feed}: {item.get('SeriesName') or ''} {item.get('Name')} S{item.get('ParentIndexNumber')}E{item.get('IndexNumber')} "
                      f"next={entry.get('nextUp')} pictures={sorted(item.get('ImageTags') or {})}+{len(item.get('BackdropImageTags') or [])} "
                      f"at={((item.get('UserData') or {}).get('PlaybackPositionTicks') or 0) // 600000000} min played={(item.get('UserData') or {}).get('Played')}")
report.append("preferences: " + json.dumps({k: v for k, v in session["User"]["Configuration"].items() if "anguage" in k or "Mode" in k or "Default" in k}))
for name in ("tenbit", "textsubs"):
    for source in (call(f"/Items/{picks[name]['id']}/PlaybackInfo", UserId=me) or {}).get("MediaSources") or []:
        report.append(f"{picks[name]['name']}: audio {source.get('DefaultAudioStreamIndex')}, subtitle {source.get('DefaultSubtitleStreamIndex')}")
        report.extend(f"        {s['Index']} {s['Type']} {s.get('Language')} default={s.get('IsDefault')} forced={s.get('IsForced')} external={s.get('IsExternal')} {s.get('DisplayTitle')}"
                      for s in source["MediaStreams"] if s["Type"] in ("Audio", "Subtitle"))
picks["words"] = {"id": "", "name": (films or shows)[0]["Name"].split()[0], "type": "Word"}
call("/Sessions/Logout", {})
picks_file.write_text(json.dumps(picks))
report_file.write_text("\n".join(report) + "\n")
print("chose", len(picks), "titles")
