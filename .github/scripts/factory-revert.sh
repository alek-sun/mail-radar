#!/bin/bash
# Reverts merged factory PRs on the checked out branch, one commit per PR; prints «done N» or «skipped N» for each.
# A PR whose code was changed again later is skipped whole. In documents the later text wins: the Docs worker fixes it.
# Usage: factory-revert.sh <PR number>… (the newest first)
set -euo pipefail
export GIT_AUTHOR_NAME='Irina Fediaeva' GIT_AUTHOR_EMAIL='const.sunrise@gmail.com'
export GIT_COMMITTER_NAME='github-actions[bot]' GIT_COMMITTER_EMAIL='41898282+github-actions[bot]@users.noreply.github.com'
revert() {
  local commit file
  for commit in $1; do
    git revert --no-commit "$commit" > /dev/null 2>&1 && continue
    while IFS= read -r file; do
      case "$file" in *.md|docs/*) ;; *) return 1 ;; esac
      if git checkout -q --ours -- "$file" 2> /dev/null; then git add -- "$file"; else git rm -q --cached -- "$file"; rm -f -- "$file"; fi
    done < <(git -c core.quotePath=false diff --name-only --diff-filter=U)
    # A failure without a conflict: nothing to resolve, so nothing was reverted.
    [ -f "$(git rev-parse --git-path REVERT_HEAD)" ] || return 1
    git update-ref -d REVERT_HEAD
  done
}
for pr in "$@"; do
  [[ "$pr" =~ ^[0-9]+$ ]] || { echo "Not a PR number: $pr" >&2; exit 1; }
  start=$(git rev-parse HEAD)
  # Every commit of a factory PR ends its subject with «(#N)».
  commits=$(git log --no-merges --format='%H %s' | awk -v end="(#$pr)" 'substr($0, length($0) - length(end) + 1) == end { print $1 }')
  title=$(git log -1 --format=%s "$(tail -1 <<< "$commits")" 2> /dev/null | sed "s/ (#$pr)\$//; s/^Mail Radar: //") || true
  if [ -n "$commits" ] && revert "$commits" && ! git diff --cached --quiet; then
    git commit -q -m "fix Mail Radar: roll back PR #$pr" -m "The owner undid a change of the auto mode: $title"
    echo "done $pr"
  else
    git reset -q --hard "$start"
    echo "skipped $pr"
  fi
done
