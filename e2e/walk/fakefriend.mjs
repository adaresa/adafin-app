// Someone to watch together with, for a walk with one phone: joins or starts a group and does what it is told.
// node fakefriend.mjs <server> <user> <password> > /tmp/friend.txt 2>&1 &
// Then: curl "localhost:9099/new?id=<item>" (a group playing it), /play, /pause, /seek?sec=600, /next,
// /queue?id=<item>, /stop, /leave, and /groups for what the server says of everybody.
import { createServer } from "node:http";

const [server, user, password] = process.argv.slice(2);
let token = "";
const note = (text) =>
  console.log(
    `${new Date().toISOString().slice(11, 23)} ${text.replace(/\n|\r/g, "")}`,
  );
const call = async (path, body) => {
  const answer = await fetch(server + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `MediaBrowser Client="Adafin", Device="A friend's phone", DeviceId="walk-friend", Version="1.0"${token ? `, Token="${token}"` : ""}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await answer.text();
  note(`${path}: ${answer.status} ${text.slice(0, 200)}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};
const { AccessToken } = await call("/Users/AuthenticateByName", {
  Username: user,
  Pw: password,
});
token = AccessToken;

let playing = false;
let ticks = 0;
let entry = "";
const ready = () =>
  call("/SyncPlay/Ready", {
    When: new Date().toISOString(),
    PositionTicks: ticks,
    IsPlaying: playing,
    PlaylistItemId: entry,
  });

const socket = new WebSocket(
  `${server.replace("http", "ws")}/socket?ApiKey=${token}&deviceId=walk-friend`,
);
socket.onopen = () => {
  note("socket open");
  setInterval(
    () => socket.send(JSON.stringify({ MessageType: "KeepAlive" })),
    20_000,
  );
};
socket.onmessage = ({ data }) => {
  const { MessageType, Data } = JSON.parse(data);
  if (MessageType === "SyncPlayCommand") {
    note(`command ${Data.Command} at ${Data.PositionTicks / 1e7} s`);
    ticks = Data.PositionTicks ?? ticks;
    playing = Data.Command === "Unpause";
    // Nobody waits for this one: it is there at once.
    if (Data.Command === "Seek") void ready();
  } else if (MessageType === "SyncPlayGroupUpdate") {
    note(`group ${Data.Type} ${JSON.stringify(Data.Data).slice(0, 300)}`);
    if (Data.Type === "PlayQueue") {
      const { Playlist, PlayingItemIndex, StartPositionTicks } = Data.Data;
      const now = Playlist[PlayingItemIndex]?.PlaylistItemId;
      if (now && now !== entry) {
        entry = now;
        ticks = StartPositionTicks;
        void ready();
      }
    }
  }
};

const orders = {
  "/new": async ({ id, sec = 0 }) => {
    await call("/SyncPlay/New", { GroupName: "Movie night" });
    if (id)
      await call("/SyncPlay/SetNewQueue", {
        PlayingQueue: id.split(","),
        PlayingItemPosition: 0,
        StartPositionTicks: sec * 1e7,
      });
  },
  "/join": async () => {
    const [group] = await call("/SyncPlay/List");
    await call("/SyncPlay/Join", { GroupId: group.GroupId });
  },
  "/groups": () => call("/SyncPlay/List"),
  "/play": () => call("/SyncPlay/Unpause", {}),
  "/pause": () => call("/SyncPlay/Pause", {}),
  "/seek": ({ sec }) => call("/SyncPlay/Seek", { PositionTicks: sec * 1e7 }),
  "/next": () => call("/SyncPlay/NextItem", { PlaylistItemId: entry }),
  "/queue": ({ id }) =>
    call("/SyncPlay/Queue", { ItemIds: id.split(","), Mode: "Queue" }),
  "/stop": () => call("/SyncPlay/Stop", {}),
  "/leave": () => call("/SyncPlay/Leave", {}),
};
createServer(async (request, response) => {
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  const order = orders[pathname];
  const answer = await order?.(Object.fromEntries(searchParams));
  response.end(
    `${JSON.stringify(answer ?? (order ? "ok" : "no such order"))}\n`,
  );
}).listen(9099, "127.0.0.1");
