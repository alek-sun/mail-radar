#!/bin/sh
# Puts a 512 px PNG into Mail Radar.app as its Dock icon. Usage: update-icon.sh <icon-512.png>
set -e
app="$HOME/Applications/Mail Radar.app"
[ -d "$app" ] || exit 0
tmp=$(mktemp -d)
mkdir -p "$tmp/icon.iconset"
for size in 16 32 128 256 512; do
  sips -z $size $size "$1" --out "$tmp/icon.iconset/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z $double $double "$1" --out "$tmp/icon.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$tmp/icon.iconset" -o "$app/Contents/Resources/applet.icns"
codesign --force --sign - "$app" >/dev/null 2>&1 || true
touch "$app"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app"
rm -rf "$tmp"
