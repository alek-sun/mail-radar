#!/bin/bash
# Turns the bundle from an agent's job into a commit made here and prints its SHA. Only the file tree is taken:
# the agent's job could be tampered with, so its commits, authors and history are not trusted.
# Usage: factory-take.sh <bundle> <message file> <parent> [<second parent>]
# SECRET (optional): a value that must not appear in the change, such as the Claude token the agent's job had.
set -euo pipefail
bundle=$1 message=$2
shift 2
git bundle verify -q "$bundle" > /dev/null 2>&1 || { git bundle verify "$bundle"; exit 1; }
git fetch -q "$bundle" HEAD
if [ -n "${SECRET:-}" ] && git diff "$1" FETCH_HEAD | grep -qF -e "$SECRET"; then
  echo "::error::The change contains the Claude token: nothing is published" >&2
  exit 1
fi
parents=()
for parent in "$@"; do parents+=(-p "$parent"); done
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$(git rev-parse 'FETCH_HEAD^{tree}')" "${parents[@]}" -F "$message"
