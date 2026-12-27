#!/bin/bash
# Folds a factory branch into one commit on top of master and prints its SHA: the owner is the author, the bot the co-author.
# A branch taken from another person's PR (factory-outside.mjs) keeps that person as the author.
# GitHub's own squash would make the bot the author, because the bot opens the PRs.
# Usage: factory-squash.sh <branch head> <master> <subject>
set -euo pipefail
head=$1 master=$2 subject=$3
bot='github-actions[bot]' bot_email='41898282+github-actions[bot]@users.noreply.github.com'
export GIT_AUTHOR_NAME='Irina Fediaeva' GIT_AUTHOR_EMAIL='const.sunrise@gmail.com'
# Without the fresh master in the branch, its tree would undo what landed in master meanwhile.
git merge-base --is-ancestor "$master" "$head" || { echo "::error::The branch does not contain master $master" >&2; exit 1; }
commits=$(git rev-list --topo-order --reverse --no-merges "$master..$head")
# Only the first commit counts, the one made by factory-outside.mjs: the later ones hold messages by agents.
first=$(head -1 <<< "$commits")
outside=$(git log -1 --format='%(trailers:key=Factory-outside-pr,key=Factory-outside-head)' "$first")
if [ -n "$outside" ]; then
  GIT_AUTHOR_NAME=$(git log -1 --format=%an "$first")
  GIT_AUTHOR_EMAIL=$(git log -1 --format=%ae "$first")
fi
# GitHub reads co-authors only at the end of the message, so they are gathered there.
people=$(for commit in $commits; do git log -1 --format='%(trailers:key=Co-authored-by)' "$commit"; done | grep -vixF "Co-authored-by: $bot <$bot_email>" | awk 'NF && !seen[$0]++' || true)
{
  printf '%s\n\n' "$subject"
  # The messages stay whole: Factory-rework lines in them count the QA rounds.
  if [ "$(wc -w <<< "$commits")" -eq 1 ]; then
    git log -1 --format=%b "$commits"
  else
    for commit in $commits; do git log -1 --format='* %B' "$commit"; done
  fi | { grep -viE '^(Co-authored-by|Factory-outside-(pr|head)):' || true; }
  printf '\n'
  [ -z "$outside" ] || printf '%s\n' "$outside"
  [ -z "$people" ] || printf '%s\n' "$people"
  printf 'Co-authored-by: %s <%s>\n' "$bot" "$bot_email"
} | git stripspace | git -c user.name="$bot" -c user.email="$bot_email" commit-tree "$(git rev-parse "$head^{tree}")" -p "$master"
