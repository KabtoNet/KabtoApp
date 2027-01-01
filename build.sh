#!/bin/sh
# Assembles dist/: site/ at /, app/ at /app/. Run: sh build.sh
# Needs only sh and the standard tools. Any missing file stops the build and leaves the previous dist/ alone.
set -eu
export LC_ALL=C
cd "$(dirname "$0")"
root=$(pwd -P)
new=$root/dist.new
errors=$root/dist.errors
trap 'rm -rf "$new" "$errors"' EXIT
trap 'exit 1' HUP INT TERM

stop() { echo "BUILD FAILED: $*" >&2; exit 1; }

rm -rf "$new" "$errors"
[ -d site ] || stop "site/ is missing"
[ -d app ] || stop "app/ is missing"
mkdir "$new"

# ---------- copy ----------
# Left out: hidden files, python, markdown (drafts and notes), tests, editor leftovers. Licenses are .txt and stay.
copy() { # copy <from> <to>
  mkdir -p "$2"
  (cd "$1" && find . \
    \( -name '.?*' -o -name '__pycache__' -o -name 'node_modules' -o -name 'tests' \) -prune -o \
    -type l -exec echo {} \;) > "$errors"
  if [ -s "$errors" ]; then sed "s|^|  $1/|" "$errors" >&2; stop "links are not copied, use real files"; fi
  (cd "$1" && find . \
    \( -name '.?*' -o -name '__pycache__' -o -name 'node_modules' -o -name 'tests' \) -prune -o \
    -type f ! -name '*.py' ! -name '*.pyc' ! -name '*.md' ! -name '*.map' ! -name '*.orig' ! -name '*.bak' ! -name '*~' \
    -exec sh -c 'to=$1; shift; for f do mkdir -p "$to/$(dirname "$f")" && cp "$f" "$to/$f" || exit 1; done' sh "$2" {} +) \
    || stop "copying $1/ did not work"
}
[ ! -e site/app ] || stop "site/app would mix with the app"
copy site "$new"
copy app "$new/app"

# ---------- the address of the site ----------
# DOMAIN in site/settings.js is the only place for it. The pages say {{domain}}.
domain=$(sed -n "s/^export const DOMAIN = '\(https:[^']*[^'\/]\)'.*/\1/p" site/settings.js)
[ -n "$domain" ] || stop "DOMAIN in site/settings.js must be an https:// address without a slash at the end"
find "$new" -type f -name '*.html' ! -path "$new/app/*" | while read -r f; do
  sed "s|{{domain}}|$domain|g" "$f" > "$errors" && cat "$errors" > "$f" || exit 1
done
{
  echo '<?xml version="1.0" encoding="UTF-8"?>'
  echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
  # Not 404.html, which is no page to look for.
  (cd "$new" && echo app/index.html && echo app/check.html && find . -type f -name '*.html' ! -path './app/*' ! -name 404.html) | sed "s|^\./||; s|^index\.html\$||; s|/index\.html\$|/|; s|.*|  <url><loc>$domain/&</loc></url>|" | sort
  echo '</urlset>'
} > "$new/sitemap.xml"
printf 'User-agent: *\nAllow: /\n\nSitemap: %s/sitemap.xml\n' "$domain" > "$new/robots.txt"

# ---------- what must be there ----------
: > "$errors"
while read -r f; do
  [ -z "$f" ] || [ -s "$new/$f" ] || echo "missing or empty: $f" >> "$errors"
done <<LIST
index.html
site.css
site.js
settings.js
download.js
live.js
assets/logo/kabto.webp
licenses.js
app/skills.json
app/skills.seal.json
projects.json
featured.json
privacy.html
token.html
download.html
token.js
token-now.js
token-log.js
burns.json
assets/token.webp
404.html
assets/og.png
app/index.html
app/app.css
app/tokens.css
app/motion.css
app/manifest.webmanifest
app/sw.js
app/js/main.js
app/js/look.js
app/js/address.js
app/js/nearby.js
app/js/settings-view.js
app/js/health.js
app/js/store.js
app/js/llm.js
app/js/answers.js
app/js/read-calls.js
app/js/device-tools.js
app/js/table-tool.js
app/js/tables.js
app/js/tables-ask.js
app/js/tables-view.js
app/js/extension-list.js
app/js/markdown.js
app/js/math.js
app/js/import-chats.js
app/js/import-view.js
app/js/copy.js
app/js/read-parts.js
app/js/scans.js
app/js/search-words.js
app/js/chain.js
app/js/report-words.js
app/js/holders.js
app/js/token-changes.js
app/js/xlayer-read.js
app/js/flows.js
app/js/qr.js
app/js/words-card.js
app/js/aloud.js
app/js/tuning.js
app/js/tuning-view.js
app/js/updates.js
app/js/voice.js
app/js/voice-view.js
app/js/coin.js
app/js/create.js
app/js/create-view.js
app/js/ui.js
app/js/models.js
app/js/providers.js
app/js/skills.js
app/js/skills-view.js
app/js/skill-check.js
app/js/skill-seal.js
app/js/extensions.js
app/js/extensions-view.js
app/js/worked.js
app/js/agent.js
app/js/agent-store.js
app/js/agent-view.js
app/js/agent-chain.js
app/js/agent-check.js
app/js/words.js
app/js/lang/fr.js
app/js/lang/es.js
app/js/lang/zh.js
app/js/lang/pt.js
app/js/lang/ja.js
app/js/lang/ru.js
app/js/lang/de.js
app/js/lang/reports/fr.js
app/js/lang/reports/es.js
app/js/lang/reports/zh.js
app/js/lang/reports/pt.js
app/js/lang/reports/ja.js
app/js/lang/reports/ru.js
app/js/lang/reports/de.js
app/js/browser.js
app/js/open-models.js
app/js/marks.js
app/icons/makers.svg
app/js/catalogue.js
app/js/catalogue-view.js
app/js/hub.js
app/js/hub-view.js
app/js/downloads-view.js
app/js/browser-worker.js
app/js/openrouter.js
app/js/games-view.js
app/js/games.js
app/js/game-words.js
app/js/game-rules.js
app/js/game-run.js
app/js/scene-view.js
app/js/scene3d.js
app/js/things3d.js
app/js/draw3d.js
app/js/teach-view.js
app/js/teach-text.js
app/js/web-view.js
app/js/web-tools.js
app/js/web-read.js
app/js/web-panel.js
app/js/seal.js
app/js/wallet.js
app/js/xlayer.js
app/js/market.js
app/js/market-call.js
app/js/market-find.js
app/js/market-pay.js
app/js/market-sell.js
app/js/prize.js
app/js/prize-call.js
app/js/records.js
app/xlayer.html
app/market.html
app/market.css
app/market-contract.json
app/market-first.json
app/prize.html
app/prize.css
app/seal-contract.json
app/prize-contract.json
app/js/launch.js
app/js/launch-view.js
app/js/seal-view.js
app/js/seal-worker.js
app/js/maker.js
app/js/seal-check.js
app/js/repeat.js
app/js/repeat-view.js
app/js/seal-link.js
app/js/seal-name.js
app/js/seal-list.js
app/js/seal-example.js
app/js/seal-work.js
app/js/sealed.js
app/js/check-page.js
app/js/shell.js
app/check.html
app/vendor/pqc.min.js
app/js/learned.js
app/js/memory.js
app/js/files.js
app/js/read-files.js
app/js/passages.js
app/js/library.js
app/js/library-worker.js
app/js/library-chat.js
app/js/library-view.js
app/js/projects.js
app/js/projects-view.js
app/js/chat-search.js
app/vendor/pdfjs/pdf.min.mjs
app/vendor/pdfjs/pdf.worker.min.mjs
app/js/stories.js
app/js/engine.js
app/js/engine-worker.js
app/make.css
app/game.css
app/engine/kabto.wasm
app/vendor/transformers.min.js
app/vendor/ort-wasm-simd-threaded.mjs
app/vendor/ort-wasm-simd-threaded.wasm
app/vendor/ort-wasm-simd-threaded.asyncify.mjs
app/vendor/ort-wasm-simd-threaded.asyncify.wasm
docs/index.html
LIST

# ---------- every local file a page, style, module, manifest or the service worker names ----------
check() { # check <file inside dist> <reference>
  ref=${2%%#*}; ref=${ref%%\?*}
  case $ref in
    '' | //* | [a-zA-Z]*:*) return 0 ;;
    /*) [ "$1" = 404.html ] || { echo "$1: \"$2\" must be a relative path" >> "$errors"; return 0; } ;; # shown at any address
  esac
  target=$(dirname "$new/$1")/$ref
  if [ -d "$target" ]; then
    case $1 in *.js) return 0 ;; esac # code names a folder to load files from it, not to open it as a page
    target=$target/index.html
  fi
  # The real folder must be inside dist, not a file that happens to sit next to it.
  if [ -f "$target" ]; then
    case $(cd "$(dirname "$target")" && pwd -P)/ in "$new"/*) return 0 ;; esac
  fi
  echo "$1: \"$2\" does not exist" >> "$errors"
}
refs() { # refs <file inside dist>: one reference per line
  case $1 in
    *.html) tr '\n' ' ' < "$new/$1" | grep -oE "[[:space:]](href|src|poster)=(\"[^\"]*\"|'[^']*')" | sed -E "s/^[^=]*=.//; s/.$//; s/&amp;/\&/g" ;;
    *.css) grep -oE 'url\([^)]*\)' "$new/$1" | sed -E "s/^url\([\"' ]*//; s/[\"' ]*\)$//" ;;
    *sw.js) sed -n '/^const FILES = \[/,/^\];/p' "$new/$1" | grep -oE "^[[:space:]]*'[^']+'" | sed "s/^[^']*'//; s/'$//" ;;
    *.js) grep -oE "(^import|[}*[:alnum:]_][[:space:]]+from|import\(|new URL\()[[:space:]]*['\"]\.\.?/[^'\"]+['\"]" "$new/$1" | sed -E "s/^[^'\"]*.//; s/.$//" ;;
    *.webmanifest) grep -oE '"(src|start_url)"[[:space:]]*:[[:space:]]*"[^"]*"' "$new/$1" | sed -E 's/^"[^"]*"[^"]*"//; s/"$//' ;;
  esac || true
}
(cd "$new" && find . -type f \( -name '*.html' -o -name '*.css' -o -name '*.js' -o -name '*.webmanifest' \) ! -path './app/vendor/*' | sed 's|^\./||' | sort) > "$new/.pages"
while read -r page; do
  refs "$page" | sort -u | while read -r ref; do check "$page" "$ref"; done
done < "$new/.pages"
rm "$new/.pages"

# ---------- nothing secret, nothing half-written ----------
secret=$(grep -rlE 'BEGIN [A-Z ]*PRIVATE KEY|sk-or-v1-[0-9a-f]{32}|hf_[A-Za-z0-9]{30}|gh[pousr]_[A-Za-z0-9]{30}' "$new" || true)
[ -z "$secret" ] || echo "looks like a secret: $secret" >> "$errors"

if [ -s "$errors" ]; then
  sed 's/^/  /' "$errors" >&2
  stop "$(wc -l < "$errors" | tr -d ' ') problem(s), dist/ was not changed"
fi
holes=$(grep -rnoE '\[(OWNER|LINK)\]' "$new" --include='*.html' --include='*.js' | sed "s|$new/||" || true)
[ -z "$holes" ] || printf 'WARNING, placeholders still in the pages:\n%s\n' "$holes" >&2

# ---------- addresses without .html ----------
# Only for the site: vercel.json knows them, a plain folder does not. ADDRESSES=short sh build.sh does it anywhere.
if [ -n "${VERCEL:-}" ] || [ "${ADDRESSES:-}" = short ]; then
  { find "$new" -type f \( -name '*.html' -o -name '*.js' \) ! -path "$new/app/*"; echo "$new/sitemap.xml"; } | while read -r f; do
    sed -E "s~(href=\"|href: ')index\.html~\1./~g; s~(href=\"[^\":]*/)index\.html~\1~g; s~(href=\"[^\":]+)\.html([\"#])~\1\2~g; s~(href: '[^':]+)\.html(['#])~\1\2~g; s~($domain/([a-z0-9-]+/)*)index\.html~\1~g; s~($domain/[a-z0-9/-]+)\.html~\1~g" "$f" > "$errors" && cat "$errors" > "$f" || exit 1
  done
fi

# ---------- build id ----------
# The same files always give the same id. The commit in front says where they came from.
if command -v sha256sum > /dev/null 2>&1; then sum=sha256sum; else sum='shasum -a 256'; fi
# shellcheck disable=SC2086
content=$(cd "$new" && find . -type f -exec $sum {} + | sort -k 2 | $sum | cut -c 1-12)
[ ${#content} -eq 12 ] || stop "no build id: sha256sum or shasum is needed"
commit=${VERCEL_GIT_COMMIT_SHA:-$(git rev-parse HEAD 2> /dev/null || true)}
commit=$(printf %s "$commit" | tr -cd '0-9a-f' | cut -c 1-7)
id=${commit:+$commit-}$content
version=$(sed -n 's/^ *"version": "\([0-9.]*\)".*/\1/p' desktop/tauri.conf.json | head -1)
[ -n "$version" ] || stop "no version in desktop/tauri.conf.json"
printf '{"id":"%s","version":"%s"}\n' "$id" "$version" > "$new/build.json"
cp "$new/build.json" "$new/app/build.json"

rm -rf "$root/dist"
mv "$new" "$root/dist"
echo "dist/ is ready: build $id, $(find dist -type f | wc -l | tr -d ' ') files, $(du -sk dist | cut -f 1) KB"
