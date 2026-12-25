# Walks: the app on a simulator that stays open

A walk is the app on GitHub's iPhone simulator, Android emulator or Android TV emulator, beside a
throwaway server with a made-up library. It stays open: look at a screen, send the next steps, see
the answer. A wrong step costs seconds, not another run.

```sh
python3 e2e/walk/walk.py open iphone --code HEAD        # push first; also android, android-tv, pair
python3 e2e/walk/walk.py do RUN steps.yaml              # Maestro steps; `-` reads standard input
python3 e2e/walk/walk.py do RUN --walk player           # one of walks/
python3 e2e/walk/walk.py do RUN --shell 'adb shell input keyevent 20'
python3 e2e/walk/walk.py code RUN HEAD                  # the same phone with your newer commit
python3 e2e/walk/walk.py close RUN
```

Each answer has what failed, the words, ids and places on the screen (`screen-phone.txt`,
`screen-tv.txt`) and the pictures, in `/tmp/walk/RUN`. Write the next steps from that list instead of
guessing a button's name.

## Which check a change needs

| Change | Check |
| --- | --- |
| Words, a colour, spacing | The unit tests, and one picture of the screen on one platform |
| One screen or menu | Open a walk on the platforms it differs on and go through what changed |
| Player, downloads, sign-in, navigation, playing on a TV | The same, then `--walks "tabs pages player"` on each platform it reaches |
| Native code, or a build people install | All of that on every platform, and what only a real device shows goes on the person's list |

- After a failure, repeat the step that failed. Start over only when the phone itself is in a bad state.
- A fix during a walk goes in with `code`, not with a new walk.
- Finished parts go out by themselves; they don't wait for another part's walk.
- `walks/` run by name, one after another, and each starts from a fresh launch. One that fails runs once
  more, and the answer says so: look at the first try's picture before trusting the second.

## Steps that are already right

`steps/` holds what scripts kept getting wrong. Use them with `- runFlow: steps/<name>.yaml`:

- `pause-player.yaml` brings the phone player's controls and keeps them there. While a video plays they
  hide after four seconds, which is quicker than some steps. Do this before pressing anything in the player.
- `close-player.yaml` leaves the player.
- `play-film.yaml` opens a film and plays it (`env: FILM: ${NIGHT}`).
- `sign-in.yaml` is done for you when a walk opens.

A fix to one of these goes in here, by pull request, so the next walk has it too. Use `--tools BRANCH` to
try it before it is merged.

Known in every step: `${NIGHT}`, `${CHARADE}` (films), `${HILLBILLIES}` (a show), `${EPISODE}`,
`${LOGIN}`, `${SERVER}`, `${TOKEN}`, `${USER_ID}`. In `--shell` they are environment variables, with
`$DEVICE`.

A TV takes the remote's keys by `--shell`: 19 up, 20 down, 21 left, 22 right, 23 OK, 4 back. For an iPhone
without a TV beside it, `faketv.mjs` stands in for one:
`node faketv.mjs http://127.0.0.1:8096 $WALK_USER $PASSWORD > /tmp/tv.txt 2>&1 &`.

`iphone-watch` has an Apple Watch beside the iPhone, paired with it. Open its app with
`--shell 'xcrun simctl launch $WALK_WATCH com.kvaus.adafin.watchkitapp'`; every answer has its picture. Nothing here
can press a button on a watch: `tests/watch` does that, with the watch app alone.

To watch together with one phone, `fakefriend.mjs` stands in for the other: it says itself what it takes.

## What to know

- Close a walk when done. It closes itself after ten minutes without an ask, but GitHub gives us five Macs
  at a time, and an idle walk keeps one from everyone else.
- The app is built once for each version of the native code and kept for 30 days; a walk then only swaps in
  the JavaScript. The first walk after a native change also builds (20 to 25 minutes).
- The filled server is kept too. After a change to `seed.py` or the plugin the next walk fills it again
  (5 minutes, 11 on a Mac).
- An Android walk shows no pictures that are new in the app's own files: those are in the native build.
- There is no Seerr here, so requests can't be walked.
- Answers go to branches named `walk/<run>/said`, removed after two days. Never put the real server, its
  address or pictures of its library in a walk: this repository is public.
- Send asks one at a time. Two at once can swap places.
