#!/usr/bin/env bash
# Assemble pages/*/ into site/, using the route declared in each page's netlify.toml.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/site"
google_tag="$root/shared/google-tag.html"
rm -rf "$dest"
mkdir -p "$dest"

if [ ! -f "$google_tag" ]; then
  echo "Missing shared/google-tag.html" >&2
  exit 1
fi

inject_google_tag() {
  local html="$1"
  local tmp
  if grep -q 'GTM-5RGXKTBG' "$html"; then
    echo "Google tag already present in $html" >&2
    exit 1
  fi
  if ! grep -q 'name="viewport"' "$html"; then
    echo "No viewport meta in $html" >&2
    exit 1
  fi
  tmp="$(mktemp)"
  sed "/name=\"viewport\"/r $google_tag" "$html" > "$tmp"
  mv "$tmp" "$html"
}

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
  if [ -f "$target/index.html" ] && grep -q 'id="contato"' "$target/index.html"; then
    cp "$root/shared/natal-contact.css" "$target/contact.css"
    cp "$root/shared/natal-contact.js" "$target/contact.js"
  fi
  while IFS= read -r -d '' html; do
    inject_google_tag "$html"
  done < <(find "$target" -name '*.html' -print0)
  found=$((found + 1))
  echo "Published ${page#"$root"/} -> ${route}"
done

if [ "$found" -eq 0 ]; then
  echo "No pages found under pages/" >&2
  exit 1
fi

