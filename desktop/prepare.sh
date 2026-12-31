#!/bin/sh
# Puts together what goes inside the desktop app: the app, the index of projects that its built-in extension searches, and
# the version, which Settings shows. The service worker stays out: the files are already here.
set -e
cd "$(dirname "$0")"
version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' tauri.conf.json)
[ -n "$version" ] || { echo "no version in tauri.conf.json" >&2; exit 1; }
rm -rf ui
cp -R ../app ui
cp ../site/projects.json ui/projects.json
rm -f ui/sw.js
printf '{"id":"%s"}\n' "$version" > ui/build.json
