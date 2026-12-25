#!/usr/bin/env python3
"""The apps and extensions inside an .ipa: id, version, build number and whether each is signed for the store."""

import plistlib
import re
import sys
import zipfile

ipa = zipfile.ZipFile(sys.argv[1])
names = set(ipa.namelist())
print("| Inside the build | Id | Version | Profile |\n|---|---|---|---|")
for name in sorted(names):
    if not re.fullmatch(r"Payload/[^/]+\.app/((Watch|PlugIns)/[^/]+\.(app|appex)/)?Info\.plist", name):
        continue
    folder, info = name.removesuffix("Info.plist"), plistlib.loads(ipa.read(name))
    profile = "embedded" if folder + "embedded.mobileprovision" in names else "MISSING"
    version = f"{info.get('CFBundleShortVersionString')}({info.get('CFBundleVersion')})"
    print(f"| {folder.removeprefix('Payload/')} | {info['CFBundleIdentifier']} | {version} | {profile} |")
