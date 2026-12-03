#!/usr/bin/env bash
# Assemble pages/*/ into site/, using the route declared in each page's netlify.toml.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/site"
rm -rf "$dest"
mkdir -p "$dest"

found=0
for config in "$root"/pages/*/netlify.toml; do
  [ -f "$config" ] || continue
  page="$(dirname "$config")"
  route="$(awk '/^# route: / { print $3; exit }' "$config")"
  if [ -z "$route" ]; then
    echo "Missing '# route: /path' in $config" >&2
    exit 1
  fi
  case "$route" in
    /*) ;;
    *)
      echo "Route must start with / in $config" >&2
      exit 1
      ;;
  esac
  target="$dest${route%/}"
  if [ -e "$target/index.html" ]; then
    echo "Route $route is already used" >&2
    exit 1
  fi
  mkdir -p "$target"
  rsync -a --exclude 'netlify.toml' "$page"/ "$target"/
  found=$((found + 1))
  echo "Published ${page#"$root"/} -> ${route}"
done

if [ "$found" -eq 0 ]; then
  echo "No pages found under pages/" >&2
  exit 1
fi
