#!/bin/zsh
# 캘린더 메모를 이 Mac에 설치하고 Dock의 Rawfi Apps 폴더에 넣는다.
#   curl -fsSL https://rawfi-rgb.github.io/rawfi-calendar-memo/mac/install.sh | zsh
set -euo pipefail
URL="https://rawfi-rgb.github.io/rawfi-calendar-memo/mac/CalendarMemo-mac.zip"
APP_NAME="캘린더 메모"
DEST="$HOME/Applications/$APP_NAME.app"
FOLDER="$HOME/Applications/Rawfi Apps"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "▸ 내려받는 중"
curl -fsSL "$URL" -o "$WORK/app.zip"
ditto -x -k "$WORK/app.zip" "$WORK/x"

echo "▸ 설치 → $DEST"
mkdir -p "$HOME/Applications"
pkill -x CalendarMemo 2>/dev/null || true
rm -rf "$DEST"
ditto "$WORK/x/$APP_NAME.app" "$DEST"
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true
touch "$DEST"

echo "▸ Rawfi Apps 폴더에 바로가기"
mkdir -p "$FOLDER"
rm -f "$FOLDER/$APP_NAME.app"
osascript -e "tell application \"Finder\" to set a to make new alias file at POSIX file \"$FOLDER\" to POSIX file \"$DEST\"" \
          -e "set name of a to \"$APP_NAME.app\"" >/dev/null

if ! defaults read com.apple.dock persistent-others 2>/dev/null | grep -q "Rawfi%20Apps"; then
  echo "▸ Dock에 Rawfi Apps 폴더 추가"
  FURL="file://${FOLDER// /%20}/"
  defaults write com.apple.dock persistent-others -array-add \
    "<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>$FURL</string><key>_CFURLStringType</key><integer>15</integer></dict><key>file-label</key><string>Rawfi Apps</string><key>arrangement</key><integer>1</integer><key>displayas</key><integer>1</integer><key>showas</key><integer>2</integer></dict><key>tile-type</key><string>directory-tile</string></dict>"
  killall Dock
fi

open "$DEST"
echo "✓ 완료. 처음 일정을 추가할 때 캘린더 접근을 '허용'해주세요."
