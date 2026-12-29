#!/bin/bash
# Folds a factory branch into one commit on top of master and prints its SHA: the owner is the author, the bot the co-author.
# A branch taken from another person's PR (factory-outside.mjs) keeps that person as the author.
# GitHub's own squash would make the bot the author, because the bot opens the PRs.
# Usage: factory-squash.sh <branch head> <master> <subject>
# SPLIT=true (the auto mode): up to four commits instead of one — code, tests, translations and documents.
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
message=$(mktemp)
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
} | git stripspace > "$message"
commit() { git -c user.name="$bot" -c user.email="$bot_email" commit-tree "$1" -p "$2"; }
if [ "${SPLIT:-}" != true ]; then
  commit "$(git rev-parse "$head^{tree}")" "$master" < "$message"
  exit 0
fi
part() {
  case "$1" in
    *.test.js) echo tests ;; */i18n/*) echo translations ;; *.md|docs/*) echo docs ;; *) echo code ;;
  esac
}
GIT_INDEX_FILE=$(mktemp -u); export GIT_INDEX_FILE
git read-tree "$master"
parent=$master
for group in code tests translations docs; do
  while IFS= read -r file; do
    [ "$(part "$file")" = "$group" ] || continue
    entry=$(git ls-tree "$head" -- "$file")
    if [ -n "$entry" ]; then git update-index --add --index-info <<< "$entry"; else git update-index --force-remove -- "$file"; fi
  done < <(git -c core.quotePath=false diff --name-only --no-renames "$master" "$head")
  tree=$(git write-tree)
  [ "$tree" != "$(git rev-parse "$parent^{tree}")" ] || continue
  if [ "$parent" = "$master" ]; then parent=$(commit "$tree" "$parent" < "$message")
  else
    # The subject keeps «(#N)» at its end: the rollback finds the commits by it.
    parent=$(printf '%s, %s (#%s\n\nCo-authored-by: %s <%s>\n' "${subject% (#*}" "$group" "${subject##*(#}" "$bot" "$bot_email" | commit "$tree" "$parent")
  fi
done
rm -f "$GIT_INDEX_FILE"
[ "$(git rev-parse "$parent^{tree}")" = "$(git rev-parse "$head^{tree}")" ] || { echo "::error::The split commits differ from the branch" >&2; exit 1; }
echo "$parent"
