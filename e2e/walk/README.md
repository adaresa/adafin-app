# Walks: the app on a simulator that stays open

A walk is the app on GitHub's iPhone simulator, Android emulator or Android TV emulator, beside a
throwaway server with a made-up library. It stays open, so you look at a screen, send the next steps
and see the answer, and a wrong step costs seconds, not another run.

```sh
python3 e2e/walk/walk.py open iphone --code HEAD        # push the commit first; prints the walk's number
python3 e2e/walk/walk.py do RUN steps.yaml              # Maestro steps; `-` reads them from standard input
python3 e2e/walk/walk.py do RUN --shell 'adb shell ...' # anything else on the machine
python3 e2e/walk/walk.py code RUN HEAD                  # the same phone with your newer commit
python3 e2e/walk/walk.py close RUN
```
