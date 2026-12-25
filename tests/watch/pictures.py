"""Names the tests' pictures by what they show, and prints them as base64 with PRINT_PICTURES set."""

import base64
import json
import os
from pathlib import Path
import subprocess
import sys

folder = Path(sys.argv[1])
manifest = folder / "manifest.json"
for test in json.loads(manifest.read_text()) if manifest.exists() else []:
    for each in test["attachments"]:
        file, name = folder / each["exportedFileName"], each["suggestedHumanReadableName"]
        if name.endswith(".png") and name[0].isdigit():
            file.rename(folder / f"{name.split('_')[0]}.png")
        else:
            file.unlink()
if os.environ.get("PRINT_PICTURES"):
    for picture in sorted(folder.glob("*.png")):
        small = picture.with_suffix(".jpg")
        subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "80", str(picture), "--out", str(small)], capture_output=True, check=True)
        print(f"picture {folder.name}/{small.name} {base64.b64encode(small.read_bytes()).decode()}")
        small.unlink()
