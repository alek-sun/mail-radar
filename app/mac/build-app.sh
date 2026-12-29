#!/bin/sh
# Builds ~/Applications/Mail Radar.app: launcher for the local server and sender of macOS notifications.
set -e
here=$(cd "$(dirname "$0")" && pwd)
project=$(cd "$here/.." && pwd)
node_dir=$(sh "$here/find-node.sh") || { echo "Node.js 22.9 or newer was not found: install it from https://nodejs.org" >&2; exit 1; }
app="$HOME/Applications/Mail Radar.app"
tmp=$(mktemp -d)
# A path as an AppleScript string and then as a sed replacement: a folder may be called «R&D».
quoted() { printf '%s' "$1" | sed -e 's/[\\"]/\\&/g' -e 's/[\\&|]/\\&/g'; }
sed -e "s|PROJECT_DIR|$(quoted "$project")|" -e "s|NODE_DIR|$(quoted "$node_dir")|" "$here/MailRadar.applescript" > "$tmp/MailRadar.applescript"
# A new Mac has no Applications folder in the home folder.
mkdir -p "$HOME/Applications"
rm -rf "$app"
osacompile -o "$app" "$tmp/MailRadar.applescript"
# The owl, drawn by docs/factory/bot-avatar.py.
icon="$here/dock-icon.png"
mkdir -p "$tmp/icon.iconset"
for size in 16 32 128 256 512; do
  sips -z $size $size "$icon" --out "$tmp/icon.iconset/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z $double $double "$icon" --out "$tmp/icon.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$tmp/icon.iconset" -o "$app/Contents/Resources/applet.icns"
plutil -replace CFBundleIdentifier -string "local.mailradar.app" "$app/Contents/Info.plist"
plutil -replace CFBundleName -string "Mail Radar" "$app/Contents/Info.plist"
# Our icon instead of the default script icon from Assets.car.
plutil -remove CFBundleIconName "$app/Contents/Info.plist" 2>/dev/null || true
rm -f "$app/Contents/Resources/Assets.car"
plutil -replace CFBundleIconFile -string "applet" "$app/Contents/Info.plist"
# mailradar://start lets the page start a stopped server.
plutil -replace CFBundleURLTypes -json '[{"CFBundleURLName":"local.mailradar.start","CFBundleURLSchemes":["mailradar"]}]' "$app/Contents/Info.plist"
codesign --force --sign - "$app" >/dev/null 2>&1 || true
# macOS 26+ puts a transparent bundle icon on a grey tile; a custom file icon is shown as is. After signing: codesign rejects it.
osascript -l JavaScript - "$icon" "$app" >/dev/null <<'JS' || echo "The Dock icon was not set: macOS will show it on a grey tile." >&2
ObjC.import('AppKit');
function run([icon, app]) {
  if (!$.NSWorkspace.sharedWorkspace.setIconForFileOptions($.NSImage.alloc.initWithContentsOfFile(icon), app, 0)) throw new Error('setIcon failed');
}
JS
touch "$app"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app" >/dev/null || true
rm -rf "$tmp"
echo "$app"
