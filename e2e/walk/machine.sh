#!/usr/bin/env bash
# Sets a hosted runner up for a walk. machine.sh <what>:
#   maestro Maestro, into ~/walk
#   fetch_ffmpeg  Jellyfin's ffmpeg, into ~/walk/ffmpeg
#   tools   Jellyfin, its ffmpeg and the Adafin plugin, into ~/walk
#   device  creates and boots the simulator or emulators of $WALK_ON, and writes which to
#           $RUNNER_TEMP/devices; it runs beside the other steps, and run.py waits for it
#   serve   starts the test server, and fills it first when it is empty; `serve seed` stops it
#           again afterwards, so its files can be kept for the next walk
#   watch   boots the watch and installs its app, once the iPhone is signed in: three cores
#           can't start both at once
#   app     puts the walked commit's JavaScript into the app and installs it
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
home="$HOME/walk"
mkdir -p "$home"
mac=$([ "$(uname)" = Darwin ] && echo 1 || echo 0)
android_sdk="${ANDROID_HOME:-}"
devices="$RUNNER_TEMP/devices"

maestro() {
  curl -fsSL -o "$home/maestro.zip" "https://github.com/mobile-dev-inc/Maestro/releases/download/cli-$MAESTRO_VERSION/maestro.zip"
  unzip -q "$home/maestro.zip" -d "$home" && rm "$home/maestro.zip"
}

fetch_ffmpeg() {
  local kind base file
  # Not the runner's own package manager: that once took over five minutes to answer.
  if [ "$mac" = 1 ]; then kind=macos/latest-7.x/arm64; else kind=linux/latest-7.x/amd64; fi
  base="https://repo.jellyfin.org/files/ffmpeg/$kind"
  file=$(curl -fsSL "$base/" | grep -oE "jellyfin-ffmpeg_[^\"<>/]*portable[^\"<>/]*\.tar\.(xz|gz)" | head -1)
  mkdir -p "$home/ffmpeg"
  curl -fsSL -o "$home/ffmpeg.tar" "$base/$file" && tar xf "$home/ffmpeg.tar" -C "$home/ffmpeg" && rm "$home/ffmpeg.tar"
  "$home/ffmpeg/ffmpeg" -version | head -1
}

tools() {
  if [ "$mac" = 1 ]; then kind=macos/stable/v$JELLYFIN_VERSION/arm64; else kind=linux/stable/v$JELLYFIN_VERSION/amd64; fi
  base="https://repo.jellyfin.org/files/server/$kind"
  file=$(curl -fsSL "$base/" | grep -oE "jellyfin_[^\"<>/]*\.tar\.(xz|gz)" | head -1)
  mkdir -p "$home/server"
  curl -fsSL -o "$home/jellyfin.tar" "$base/$file" && tar xf "$home/jellyfin.tar" -C "$home/server" && rm "$home/jellyfin.tar"
  fetch_ffmpeg
  git clone -q --depth 1 https://github.com/adaresa/jellyfin-plugin-adafin "$home/plugin"
  dotnet publish "$home/plugin/Jellyfin.Plugin.Adafin/Jellyfin.Plugin.Adafin.csproj" -c Release -o "$home/data/plugins/Adafin" --nologo -v quiet
  echo '{"guid":"07f9d51f-020f-4b90-84b3-8e575fec0bea","name":"Adafin","version":"99.0.0.0","targetAbi":"12.0.0.0","status":"Active","autoUpdate":false,"category":"General","overview":"","description":"","owner":"walk","changelog":"","assemblies":[]}' > "$home/data/plugins/Adafin/meta.json"
  rm -rf "$home/plugin"
}

emulator() { # <name> <system image> <model> <port> <memory> [more emulator options]
  local name=$1 image=$2 model=$3 port=$4 memory=$5
  shift 5
  echo no | "$android_sdk/cmdline-tools/latest/bin/avdmanager" create avd -n "$name" -k "$image" -d "$model" > /dev/null
  echo "hw.ramSize=$memory" >> "$ANDROID_AVD_HOME/$name.avd/config.ini"
  nohup "$android_sdk/emulator/emulator" -avd "$name" -port "$port" -no-window -no-audio -no-boot-anim -no-snapshot -gpu swangle "$@" > "$RUNNER_TEMP/emulator-$name.log" 2>&1 &
}

device() {
  if [ "$mac" = 1 ]; then
    local name id watch=""
    # Three cores: Spotlight reading the server's files is what the simulator waits for.
    sudo mdutil -a -i off > /dev/null 2>&1 || true
    name=$(xcrun simctl list devices available | grep -oE "iPhone 1[78] Pro \(" | head -1 | sed 's/ ($//')
    id=$(xcrun simctl list devices available | grep -F "$name (" | tail -1 | grep -oE "[0-9A-F-]{36}")
    if [ "$WALK_ON" = iphone-watch ]; then
      # A new one: those that are there belong to other iPhones.
      watch=$(xcrun simctl create "Walk watch" "Apple Watch Series 11 (46mm)")
      xcrun simctl pair "$watch" "$id"
    fi
    xcrun simctl boot "$id"
    echo "WALK_PHONE=$id${watch:+ WALK_WATCH=$watch}" > "$devices"
    # Its push service can't reach Apple from here. It tries again without a pause and logs every
    # try, which took a third of the Mac.
    for _ in $(seq 60); do xcrun simctl spawn "$id" launchctl bootout system/com.apple.apsd && break; sleep 2; done
    # Says "Open" beforehand to "Open in Adafin?", which otherwise covers the sign-in link.
    xcrun simctl spawn "$id" defaults write com.apple.launchservices.schemeapproval "com.apple.CoreSimulator.CoreSimulatorBridge-->adafin" com.kvaus.adafin
    return
  fi
  echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules > /dev/null
  sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm
  mkdir -p "$ANDROID_AVD_HOME" ~/.android
  local sdk="$android_sdk/cmdline-tools/latest/bin" phone="system-images;android-36;google_apis;x86_64" tv="" cores=3
  [ "$WALK_ON" = android ] || tv=$("$sdk/sdkmanager" --list 2> /dev/null | grep -oE "system-images;[^ ]*-tv[^ ]*;x86_64" | sort -uV | tail -1)
  [ "$WALK_ON" = android-tv ] && phone=""
  [ "$WALK_ON" = pair ] && cores=2
  # shellcheck disable=SC2086 # an empty image must not become an argument
  (yes || true) | "$sdk/sdkmanager" --install emulator platform-tools ${phone:+"$phone"} ${tv:+"$tv"} > /dev/null
  # The TV image only takes a key that was there when it booted.
  [ -f ~/.android/adbkey ] || "$android_sdk/platform-tools/adb" keygen ~/.android/adbkey
  "$android_sdk/platform-tools/adb" start-server
  if [ -n "$phone" ]; then
    emulator phone "$phone" pixel_7 5556 3584 -cores $cores
  fi
  if [ -n "$tv" ]; then
    emulator tv "$tv" tv_1080p 5554 3072 -skip-adb-auth -cores $cores
  fi
  echo "${phone:+WALK_PHONE=emulator-5556 }${tv:+WALK_TV=emulator-5554}" | xargs -n 1 > "$devices.new"
  mv "$devices.new" "$devices"
}

jellyfin() {
  local binary
  binary=$(find "$home/server" -name jellyfin -type f -perm -100 | head -1)
  nohup "$binary" --datadir "$home/data" --cachedir "$home/cache" --ffmpeg "$(command -v ffmpeg)" > "$home/jellyfin.log" 2>&1 &
  echo $! > "$home/jellyfin.pid"
  for _ in $(seq 90); do
    [ "$(curl -fs http://127.0.0.1:8096/health)" = Healthy ] && return
    sleep 1
  done
  tail -50 "$home/jellyfin.log"
  return 1
}

serve() {
  jellyfin
  grep -q "Loaded plugin: Adafin" "$home/jellyfin.log" || { tail -50 "$home/jellyfin.log"; exit 1; }
  [ "${1:-}" = seed ] || return 0
  python3 "$here/seed.py"
  local pid
  pid=$(cat "$home/jellyfin.pid")
  kill "$pid"
  for _ in $(seq 60); do kill -0 "$pid" 2> /dev/null || return 0; sleep 1; done
  echo "Jellyfin did not stop" && return 1
}

watch_app() {
  xcrun simctl install "$WALK_WATCH" "$home"/Adafin.app/Watch/*.app
}

watch() {
  xcrun simctl bootstatus "$WALK_WATCH" -b > /dev/null
  xcrun simctl spawn "$WALK_WATCH" launchctl bootout system/com.apple.apsd || true
  watch_app
}

app() { # <folder with the bundle> <app> <folder with the built app>
  local new=$1 kind=$2 built=$3
  if [ "$kind" = ios ]; then
    [ -d "$home/Adafin.app" ] || { tar xzf "$built"/*.tgz -C "$home"; }
    cp -R "$new/." "$home/Adafin.app/"
    codesign --force --sign - --preserve-metadata=entitlements "$home/Adafin.app"
    xcrun simctl install "$WALK_PHONE" "$home/Adafin.app"
    [ -z "${WALK_WATCH:-}" ] || ! xcrun simctl list devices booted | grep "$WALK_WATCH" > /dev/null || watch_app
    return
  fi
  local tools apk="$home/$kind.apk" serial=${WALK_PHONE:-}
  [ "$kind" = android-tv ] && serial=$WALK_TV
  tools=$(find "$android_sdk/build-tools" -mindepth 1 -maxdepth 1 | sort -V | tail -1)
  # One key for every walk machine's life: an app signed with another could not replace this one.
  [ -f "$home/walk.jks" ] || keytool -genkeypair -keystore "$home/walk.jks" -storepass android -alias walk -keyalg RSA -dname CN=walk 2> /dev/null
  [ -f "$apk.built" ] || cp "$built"/*.apk "$apk.built"
  cp "$apk.built" "$apk.new"
  (cd "$new" && zip -q -0 "$apk.new" assets/index.android.bundle)
  "$tools/zipalign" -f -p 4 "$apk.new" "$apk"
  "$tools/apksigner" sign --ks "$home/walk.jks" --ks-pass pass:android "$apk"
  "$android_sdk/platform-tools/adb" -s "$serial" install -r "$apk"
}

"$@"
