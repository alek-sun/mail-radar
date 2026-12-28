#!/bin/sh
# Prints the folder with a `node` and `npm` that can run Mail Radar. A double-clicked installer may get a short PATH, so
# the usual install places are looked through after it.
# Exit code 1: there is no Node.js. Exit code 2: there are only older versions, one of them is printed.
old=

# 22.9 is the first version with --env-file-if-exists (`npm start`).
try() {
  { [ -x "$1/node" ] && [ -x "$1/npm" ]; } || return 0
  version=$("$1/node" -p process.versions.node </dev/null 2>/dev/null) || return 0
  major=${version%%.*}
  rest=${version#*.}
  minor=${rest%%.*}
  if [ "$major" -gt 22 ] || { [ "$major" -eq 22 ] && [ "$minor" -ge 9 ]; }; then
    printf '%s\n' "$1"
    exit 0
  fi
  [ -n "$old" ] || old=$version
}

set -f
IFS=:
for dir in $PATH; do
  case $dir in
    # fnm makes these for one Terminal window: the path would be gone later.
    *fnm_multishells*) ;;
    /*) try "$dir" ;;
  esac
done
unset IFS
set +f

# nodejs.org, Homebrew (also the versioned node@22), MacPorts, Volta, nvm, fnm.
for dir in /usr/local/bin /opt/homebrew/bin /opt/homebrew/opt/node*/bin /usr/local/opt/node*/bin /opt/local/bin \
  "$HOME"/.volta/bin "$HOME"/.nvm/versions/node/*/bin \
  "$HOME"/.local/share/fnm/node-versions/*/installation/bin \
  "$HOME/Library/Application Support"/fnm/node-versions/*/installation/bin; do
  try "$dir"
done

[ -n "$old" ] || exit 1
printf '%s\n' "$old"
exit 2
