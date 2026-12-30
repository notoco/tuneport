#!/bin/sh
# Tries on an emulator what broke the player before: stop, starts in the background, sound taken by another app.
# Usage before each release: sh test/player.sh [file.apk]. Takes about three minutes and needs a running emulator with the network.
# Never on a phone: the app is installed anew there, so its favorites would be lost.
cd "$(dirname "$0")/.."
APK=${1:-build/outputs/apk/release/tuneport-release.apk}
OTHER=build/tuneport-test.apk # made by ./build.sh test; it plays the part of another app
SDK=${ANDROID_HOME:-$HOME/Android/Sdk}
APP=pl.domowe.tuneport
bad=0

DEVICE=$("$SDK/platform-tools/adb" devices | awk '/^emulator-.*device$/ {print $1; exit}')
[ -n "$DEVICE" ] || { echo "No emulator is running."; exit 2; }
[ -f "$APK" ] || { echo "No file $APK"; exit 2; }
phone() { timeout 60 "$SDK/platform-tools/adb" -s "$DEVICE" "$@" < /dev/null; }

state() { # 3 plays, 2 paused, "none" without a player
    found=$(phone shell dumpsys media_session | grep -A9 "package=$1\r*\$" | grep -oE "state=PlaybackState \{state=[A-Z]*\(?[0-9]+" | grep -oE "[0-9]+$" | head -1)
    echo "${found:-none}"
}
check() { # name, what is, what should be
    if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "WRONG $1: $2, not $3"; bad=$((bad + 1)); fi
}
becomes() { # name, app, state: waits up to 15 s for it
    now=
    for _ in 1 2 3 4 5 6 7 8 9 10; do
        now=$(state "$2")
        [ "$now" != "$3" ] || break
        sleep 1.5
    done
    check "$1" "$now" "$3"
}
open() { phone shell monkey -p "$1" -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1; }
touch_at() { # percent across, percent down
    phone shell input tap $((WIDE * $1 / 100)) $((TALL * $2 / 100))
}
station() { # the first tile of the list
    if phone shell dumpsys window | grep mCurrentFocus | grep -q "Not Responding"; then
        touch_at 28 55 # "Wait" in the window of a slow emulator, open since its start
        sleep 2
    fi
    touch_at 18 22
}
starts() { # name, app: a touch may come before a slow emulator has drawn the list
    for _ in 1 2 3 4; do
        [ "$(state "$2")" != 3 ] || break
        [ -n "$(phone shell pidof "$2")" ] || { open "$2"; sleep 8; } # closed by Android, which did not get an answer in time: told at the end
        station
        sleep 6
    done
    becomes "$1" "$2" 3
}
last() { phone shell am start-foreground-service -n $APP/.PlayerService -a $APP.PLAY_LAST "$@" > /dev/null; }
key() { phone shell cmd media_session dispatch "$1" > /dev/null; }
# The library once started the ended service again; Android tells of each such start in its log.
returns() { phone logcat -d | grep "Background started FGS" | grep "callingPackage: $APP;" | grep -vc "act="; }

size=$(phone shell wm size | grep -oE "[0-9]+x[0-9]+" | tail -1)
WIDE=${size%x*} TALL=${size#*x}
phone shell settings put global hide_error_dialogs 1 # a slow emulator covers the app with its own windows
phone uninstall $APP > /dev/null
phone install "$APK" | grep -q Success || { echo "Could not install $APK"; exit 2; }
phone shell pm grant $APP android.permission.POST_NOTIFICATIONS
phone logcat -c
phone logcat -b crash -c
echo "$(phone shell dumpsys package $APP | grep -m1 -oE "versionName=[^ ]+") on $DEVICE"

open $APP
sleep 14
starts "a station plays" $APP
[ $bad = 0 ] || { echo "Nothing to try without a station. Is the network there?"; exit 1; }
key pause
becomes "pause" $APP 2
key play
becomes "play" $APP 3

phone shell input keyevent 3
phone shell am force-stop $APP
last
becomes "started in the background" $APP 3
last --ei step 1
sleep 1
becomes "next station" $APP 3

if phone shell pm path $APP.test > /dev/null || { [ -f $OTHER ] && phone install $OTHER > /dev/null; }; then
    open $APP.test
    sleep 12
    starts "another app plays" $APP.test
    becomes "it took the sound" $APP 2
    phone shell am force-stop $APP.test
    last
    becomes "plays after it" $APP 3
else
    echo "-     sound taken by another app: left out, no $OTHER"
fi

for try in 1 2 3; do
    last
    becomes "plays before stop $try" $APP 3
    before=$(returns)
    key stop
    sleep 2
    back=$((${back:-0} + $(returns) - before))
done
check "the service came back after stop" "$back" 0
last
sleep 1.5
phone shell am stopservice -n $APP/.PlayerService > /dev/null

open $APP
sleep 10
for turn in 1 0 1 0; do
    phone shell settings put system accelerometer_rotation 0
    phone shell settings put system user_rotation $turn
    sleep 3
    phone shell input keyevent 3
    sleep 1
    open $APP
    sleep 3
done
starts "a station plays after turning and coming back" $APP
phone shell input keyevent 3
key stop

sleep 32 # Android ends an app for an unfulfilled promise only after 30 s
check "crashes" "$(phone logcat -b crash -d | grep -c "Process: $APP,")" 0
slow=$(phone logcat -d | grep -c "ANR in $APP ")
[ "$slow" = 0 ] || echo "-     did not respond $slow times: see /data/anr; an emulator without a graphics card is often to blame"
if [ $bad = 0 ]; then echo "ALL GOOD"; else echo "$bad WRONG, do not release"; exit 1; fi
