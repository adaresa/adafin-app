// A Jellyfin with a TV that isn't there, for the watch app's tests: standin.mjs <port>.
// POST /test/<scene> sets what the TV does; GET /test/said lists the commands it got.
import { createServer } from "node:http";

const TICKS = 10_000_000;
const MINUTE = 60 * TICKS;
const episode = {
  Id: "e3",
  Name: "The Long Way Round",
  Type: "Episode",
  MediaType: "Video",
  SeriesId: "show",
  SeriesName: "Harbour Lights",
  ParentIndexNumber: 1,
  IndexNumber: 3,
  RunTimeTicks: 48 * MINUTE,
};
const film = {
  Id: "f1",
  Name: "The Extraordinary Voyage of the Lighthouse Keeper",
  Type: "Movie",
  MediaType: "Video",
  ProductionYear: 2024,
  RunTimeTicks: 131 * MINUTE,
};
const segments = [
  { Type: "Intro", StartTicks: 60 * TICKS, EndTicks: 150 * TICKS },
  { Type: "Outro", StartTicks: 46 * MINUTE, EndTicks: 48 * MINUTE },
];

let mode = "ok";
let playing = null;
let said = [];
const play = (item, minutes) => {
  playing = { item, ticks: minutes * MINUTE, since: Date.now(), paused: false };
};
const scenes = {
  nothing: () => {
    playing = null;
  },
  episode: () => play(episode, 12.5),
  intro: () => play(episode, 1.2),
  credits: () => play(episode, 46.5),
  film: () => play(film, 74),
  down: () => {
    mode = "down";
  },
  "signed-out": () => {
    mode = "signed-out";
  },
  deaf: () => {
    mode = "deaf";
  },
};

const position = () =>
  playing.ticks + (playing.paused ? 0 : (Date.now() - playing.since) * 10_000);
const move = (change) => {
  if (!playing) return;
  playing = {
    ...playing,
    ticks: position(),
    since: Date.now(),
    ...change,
  };
};
const session = () => ({
  Id: "tv-session",
  UserId: "me",
  DeviceId: "tv",
  DeviceName: playing?.item.SeriesName ? "SHIELD" : "Living room TV",
  Client: "Adafin",
  SupportsRemoteControl: true,
  SupportedCommands: ["SetSubtitleStreamIndex", "VolumeUp", "VolumeDown"],
  NowPlayingItem: playing?.item,
  PlayState: {
    CanSeek: !!playing,
    IsPaused: playing?.paused ?? false,
    PositionTicks: playing ? Math.round(position()) : undefined,
  },
});

createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url, "http://x");
  const answer = (body, status = 200) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(body === undefined ? "" : JSON.stringify(body));
  };
  if (pathname === "/test/said") return answer(said);
  if (pathname.startsWith("/test/")) {
    mode = "ok";
    said = [];
    scenes[pathname.slice(6)]();
    return answer("ok");
  }
  if (mode === "down") return answer("a proxy's page", 502);
  if (
    mode === "signed-out" ||
    request.headers.authorization !== 'MediaBrowser Token="secret"' ||
    request.headers["x-proxy"] !== "let-me-in"
  )
    return answer(undefined, 401);
  if (pathname === "/Sessions") return answer([session()]);
  if (pathname.startsWith("/MediaSegments/"))
    return answer({ Items: playing?.item === episode ? segments : [] });
  if (pathname === "/Shows/show/Episodes")
    return answer({ Items: [{ Id: "e2" }, { Id: "e3" }, { Id: "e4" }] });

  if (mode === "deaf") return answer("no such session", 500);
  const command = pathname.split("/").pop();
  said.push(command);
  if (command === "Pause") move({ paused: true });
  if (command === "Unpause") move({ paused: false });
  if (command === "Seek")
    move({ ticks: Number(searchParams.get("seekPositionTicks")) });
  if (command === "NextTrack")
    play({ ...episode, Id: "e4", Name: "Low Tide", IndexNumber: 4 }, 0);
  answer(undefined, 204);
}).listen(Number(process.argv[2]), "127.0.0.1");
