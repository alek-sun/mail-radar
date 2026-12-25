#!/bin/bash
# Installs the Mac side of «Открыть на Mac»: Playwright in ~/Library/Caches/MailRadarPreview/pw and a launchd agent that
# runs factory-preview.mjs every 30 seconds while the user is logged in. The three preview files are copied next to the
# cache: macOS does not let a background agent read ~/Documents. Run again after these files change.
# Remove: ./install-factory-preview.sh --remove
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
label=com.mailradar.factory-preview
plist="$HOME/Library/LaunchAgents/$label.plist"
cache="$HOME/Library/Caches/MailRadarPreview"

launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
if [ "${1:-}" = --remove ]; then rm -f "$plist"; rm -rf "$cache"; echo "Removed."; exit 0; fi

node=$(command -v node); gh=$(command -v gh)
[ -n "$node" ] && [ -n "$gh" ] || { echo "node and gh are needed"; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "gh is not signed in: gh auth login"; exit 1; }

mkdir -p "$cache/pw"
if [ ! -d "$cache/pw/node_modules/playwright" ]; then
  (cd "$cache/pw" && npm init -y >/dev/null && npm i --silent --no-audit --no-fund playwright && npx playwright install chromium)
fi

mkdir -p "$cache/bin"
cp "$here/factory-preview.mjs" "$here/factory-preview-open.mjs" "$here/factory-preview.sb" "$cache/bin/"

mkdir -p "$HOME/Library/LaunchAgents"
cat > "$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array><string>$node</string><string>$cache/bin/factory-preview.mjs</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$(dirname "$node"):$(dirname "$gh"):/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>StartInterval</key><integer>30</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$cache/agent.log</string>
  <key>StandardErrorPath</key><string>$cache/agent.log</string>
</dict>
</plist>
EOF
launchctl bootstrap "gui/$(id -u)" "$plist"
echo "Installed: $label checks for PRs to preview every 30 seconds (log: $cache/agent.log)."
