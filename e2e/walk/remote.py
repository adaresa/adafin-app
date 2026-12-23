"""A second device on the test server that takes a Play command, until it is stopped: it signs in
as sam, keeps a socket open as the web client does, and writes what it is told to remote.txt.
remote.py <folder>"""

import base64
import json
import os
import socket
import struct
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "flows"))
import server as flows  # noqa: E402

out = Path(sys.argv[1]) / "remote.txt"
WHO = 'MediaBrowser Client="Jellyfin Web", Device="Living room TV", DeviceId="walk-tv", Version="12.4"'


def note(text):
    with out.open("a") as file:
        file.write(f"{time.strftime('%H:%M:%S')} {text}\n")


def post(path, body, token=""):
    who = WHO + (f', Token="{token}"' if token else "")
    request = urllib.request.Request(flows.JELLYFIN + path, json.dumps(body).encode(),
                                     {"Content-Type": "application/json", "Authorization": who})
    return urllib.request.urlopen(request, timeout=20).read()


token = json.loads(post("/Users/AuthenticateByName", {"Username": "sam", "Pw": flows.PASSWORD}))["AccessToken"]
line = socket.create_connection(("127.0.0.1", flows.JELLYFIN_PORT), 20)
line.sendall((f"GET /socket?ApiKey={token}&deviceId=walk-tv HTTP/1.1\r\nHost: 127.0.0.1:{flows.JELLYFIN_PORT}\r\n"
              f"Authorization: {WHO}, Token=\"{token}\"\r\n"
              f"Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\n"
              f"Sec-WebSocket-Key: {base64.b64encode(os.urandom(16)).decode()}\r\n\r\n").encode())
note(line.recv(4096).split(b"\r\n")[0].decode())
post("/Sessions/Capabilities/Full", {"PlayableMediaTypes": ["Audio", "Video"], "SupportsMediaControl": True,
                                     "SupportedCommands": ["DisplayMessage"]}, token)
note("ready")
line.settimeout(20)
while True:
    try:
        got = line.recv(65536)
        if not got:
            note("closed")
            break
        if b'"Play"' in got or b"PlayNow" in got:
            note(got.decode(errors="replace"))
    except TimeoutError:
        text, mask = b'{"MessageType":"KeepAlive"}', os.urandom(4)
        line.sendall(struct.pack("!BB", 0x81, 0x80 | len(text)) + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(text)))
