#!/usr/bin/env bash
# Starts and advances AI-assisted coding practice. Attempts live outside this repository so that a
# coding agent working in one can't read the answer keys.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
marker=".practice-project"

usage() {
  cat <<EOF
Usage:
  practice.sh start <project>    Create a new attempt and print its folder
  practice.sh next <attempt>     Add the next set of requirements
  practice.sh check <attempt>    Add the acceptance tests and run them

Projects: trace-analyzer, telemetry-exporter
Attempts go in \${AI_PRACTICE_HOME:-~/ai-assisted-practice}.
EOF
}

fail() {
  echo "$1" >&2
  exit 1
}

commit_all() {
  git -C "$1" add -A
  git -C "$1" -c user.name=practice -c user.email=practice@localhost -c commit.gpgsign=false \
    commit --quiet --no-verify -m "$2"
}

project_of() {
  [ -f "$1/$marker" ] || fail "Not a practice attempt: $1"
  cat "$1/$marker"
}

start() {
  local project="$1"
  [ -d "$here/$project/starter" ] || fail "Unknown project: $project"
  local home="${AI_PRACTICE_HOME:-$HOME/ai-assisted-practice}"
  local attempt
  attempt="$home/$project-$(date +%Y%m%d-%H%M%S)"
  [ ! -e "$attempt" ] || fail "Already exists: $attempt"

  mkdir -p "$attempt/gradle"
  cp -R "$here/$project/starter/." "$attempt/"
  cp "$here/../gradlew" "$here/../gradlew.bat" "$attempt/"
  cp -R "$here/../gradle/wrapper" "$attempt/gradle/"
  echo "$project" > "$attempt/$marker"
  printf '%s\n' build/ .gradle/ .idea/ '*.iml' > "$attempt/.gitignore"
  git -C "$attempt" init --quiet
  commit_all "$attempt" "Starter"

  echo "Attempt: $attempt"
  echo "Open that folder in IntelliJ IDEA (File > Open), then read BRIEF.md."
}

next() {
  local attempt="$1" project stage
  project="$(project_of "$attempt")"
  for stage in "$here/$project/stages"/*/; do
    [ -d "$stage" ] || fail "$project has no more requirements."
    if [ ! -f "$attempt/$(basename "$stage"/STAGE-*.md)" ]; then
      cp -R "$stage." "$attempt/"
      echo "Added $attempt/$(basename "$stage"/STAGE-*.md)"
      return
    fi
  done
  fail "$project has no more requirements."
}

check() {
  local attempt="$1" project tests found test target
  project="$(project_of "$attempt")"
  tests="$here/$project/answer-key/src/test/java"
  found="$(cd "$tests" && find . -name '*AcceptanceTest.java')"
  if [ -z "$found" ]; then
    echo "You chose the design of $project, so there are no tests to run against it."
    echo "Compare your output with $here/$project/answer-key/README.md"
    return
  fi
  while IFS= read -r test; do
    target="$attempt/src/test/java/${test#./}"
    if [ -f "$target" ] && ! cmp -s "$tests/$test" "$target"; then
      fail "Move or delete your own version first: $target"
    fi
    mkdir -p "$(dirname "$target")"
    cp "$tests/$test" "$target"
  done <<< "$found"
  (cd "$attempt" && ./gradlew test --console=plain)
}

[ $# -eq 2 ] || { usage >&2; exit 2; }
case "$1" in
  start) start "$2" ;;
  next | check)
    [ -d "$2" ] || fail "No such folder: $2"
    "$1" "$(cd "$2" && pwd)"
    ;;
  *) usage >&2; exit 2 ;;
esac
