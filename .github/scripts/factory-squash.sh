#!/bin/bash
# Folds a factory branch into one commit on top of master and prints its SHA: the owner is the author, the bot the co-author.
# GitHub's own squash would make the bot the author, because the bot opens the PRs.
# Usage: factory-squash.sh <branch head> <master> <subject>
set -euo pipefail
head=$1 master=$2 subject=$3
bot='github-actions[bot]' bot_email='41898282+github-actions[bot]@users.noreply.github.com'
# Without the fresh master in the branch, its tree would undo what landed in master meanwhile.
git merge-base --is-ancestor "$master" "$head" || { echo "::error::The branch does not contain master $master" >&2; exit 1; }
commits=$(git rev-list --reverse --no-merges "$master..$head")
{
  printf '%s\n\n' "$subject"
  # The messages stay whole: Factory-rework lines in them count the QA rounds.
  if [ "$(wc -w <<< "$commits")" -eq 1 ]; then
    git log -1 --format=%b "$commits"
  else
    for commit in $commits; do git log -1 --format='* %B' "$commit"; done
  fi | { grep -vixF "Co-authored-by: $bot <$bot_email>" || true; }
  printf '\nCo-authored-by: %s <%s>\n' "$bot" "$bot_email"
} | git stripspace | GIT_AUTHOR_NAME='Irina Fediaeva' GIT_AUTHOR_EMAIL='const.sunrise@gmail.com' \
  git -c user.name="$bot" -c user.email="$bot_email" commit-tree "$(git rev-parse "$head^{tree}")" -p "$master"
