#!/usr/bin/env python3
"""Deletes every file in a results folder that holds the test account's password: scrub.py <login.json> <folder>."""

import json
from pathlib import Path
import sys

password = json.loads(Path(sys.argv[1]).read_text())["password"].encode()
for path in Path(sys.argv[2]).rglob("*"):
    if path.is_file() and password in path.read_bytes():
        path.unlink()
        print("removed a file that held the password")
