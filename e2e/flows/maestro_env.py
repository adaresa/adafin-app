"""Variables a Maestro flow reads to sign in to the flow test server (`server.py up`)."""

from __future__ import annotations

import json
from pathlib import Path

SERVER_FILE = Path(__file__).resolve().parent / ".state" / "server.json"
# The film the player smoke flow plays: a minute of test pattern.
FILM = "Flow Movie"


def flows_env(server_file: Path = SERVER_FILE) -> dict[str, str]:
    """SERVER_URL is the address an Android emulator reaches the server at (10.0.2.2, its host's
    loopback); HOST_SERVER_URL is the same server from the machine running Maestro, for a flow's
    scripts that read what the server recorded."""
    if not server_file.is_file():
        raise RuntimeError(f"{server_file} is missing; run `bun run e2e:flows:up` first")
    server = json.loads(server_file.read_text(encoding="utf-8"))
    root = server["users"]["root"]
    return {
        "SERVER_URL": server["emulator"]["url"],
        "HOST_SERVER_URL": server["url"],
        "USERNAME": root["name"],
        "PASSWORD": root["password"],
        "USER_ID": root["id"],
        "MOVIE_ID": server["movies"][FILM]["id"],
    }
