// A TV that isn't there, for a walk with only a phone: signs in, takes every remote command and reports what it does.
// faketv.mjs <server> <user> <password> [old]
const [server, user, password, old] = process.argv.slice(2);
const device = old ? "Bedroom TV" : "Living room TV";
let token = "";
const note = (text) =>
  console.log(`${new Date().toISOString().slice(11, 19)} ${device}: ${text}`);
const call = async (path, body) => {
  const answer = await fetch(server + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `MediaBrowser Client="Adafin", Device="${device}", DeviceId="walk-${old ?? "tv"}", Version="1.0"${token ? `, Token="${token}"` : ""}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await answer.text();
  if (!answer.ok) note(`${path}: ${answer.status} ${text.slice(0, 200)}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};
const { AccessToken, User } = await call("/Users/AuthenticateByName", {
  Username: user,
  Pw: password,
});
token = AccessToken;
// Again once the socket is open, as the app does: only then does the server tell the phone.
const tellCapabilities = () =>
  call("/Sessions/Capabilities/Full", {
    PlayableMediaTypes: ["Audio", "Video"],
    SupportsMediaControl: true,
    SupportedCommands: old
      ? ["DisplayMessage"]
      : [
          "DisplayMessage",
          "SetAudioStreamIndex",
          "SetSubtitleStreamIndex",
          "VolumeUp",
          "VolumeDown",
        ],
  });
await tellCapabilities();

let now = null;
const at = () =>
  now.ticks + (now.paused ? 0 : (Date.now() - now.since) * 10_000);
const state = () => ({
  ItemId: now.id,
  MediaSourceId: now.id,
  PositionTicks: Math.round(at()),
  IsPaused: now.paused,
  CanSeek: true,
  AudioStreamIndex: now.audio,
  SubtitleStreamIndex: now.subtitle,
  PlayMethod: "DirectPlay",
  PlaySessionId: now.id,
});
const stop = async () => {
  if (now) {
    const last = state();
    now = null;
    await call("/Sessions/Playing/Stopped", last);
  }
};
const play = async (id, ticks = 0) => {
  await stop();
  await new Promise((done) => setTimeout(done, 1500));
  now = { id, ticks, since: Date.now(), paused: false, audio: 1, subtitle: -1 };
  await call("/Sessions/Playing", state());
};
const report = () => now && call("/Sessions/Playing/Progress", state());
const move = (change) => {
  if (now) {
    now.ticks = at();
    now.since = Date.now();
    Object.assign(now, change);
    report();
  }
};
const episode = async (step) => {
  if (!now) return;
  const item = await call(`/Items/${now.id}?userId=${User.Id}`);
  const { Items } = await call(
    `/Shows/${item.SeriesId}/Episodes?userId=${User.Id}`,
  );
  const next = Items[Items.findIndex(({ Id }) => Id === now.id) + step];
  if (next) await play(next.Id);
};
const socket = new WebSocket(
  `${server.replace("http", "ws")}/socket?ApiKey=${token}&deviceId=walk-${old ?? "tv"}`,
);
socket.onopen = async () => {
  await tellCapabilities();
  note("ready");
};
socket.onclose = () => {
  note("closed");
  process.exit(1);
};
socket.onmessage = async ({ data }) => {
  const { MessageType, Data } = JSON.parse(data);
  if (["Play", "Playstate", "GeneralCommand"].includes(MessageType))
    note(`${MessageType} ${JSON.stringify(Data).slice(0, 300)}`);
  if (MessageType === "Play" && !process.env.DEAF)
    await play(Data.ItemIds[0], Data.StartPositionTicks ?? 0);
  if (MessageType === "Playstate") {
    if (Data.Command === "Pause") move({ paused: true });
    if (Data.Command === "Unpause") move({ paused: false });
    if (Data.Command === "Seek") move({ ticks: Data.SeekPositionTicks });
    if (Data.Command === "Stop") await stop();
    if (Data.Command === "NextTrack") await episode(1);
    if (Data.Command === "PreviousTrack") await episode(-1);
  }
  if (MessageType === "GeneralCommand") {
    if (Data.Name === "SetAudioStreamIndex")
      move({ audio: Number(Data.Arguments.Index) });
    if (Data.Name === "SetSubtitleStreamIndex")
      move({ subtitle: Number(Data.Arguments.Index) });
  }
};
setInterval(() => socket.send('{"MessageType":"KeepAlive"}'), 20_000);
setInterval(report, 5000);
