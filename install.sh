#!/bin/sh
# Installs the kabto command for you alone, on Linux and macOS:
#   curl -fsSL https://raw.githubusercontent.com/KabtoNet/KabtoApp/main/install.sh | sh
# It takes the latest release from GitHub, compares it with the published SHA-256 sum, and puts the program in
# ~/.local/bin (or in KABTO_BIN) and the app for `kabto open` in ~/.local/share/kabto. No administrator, nothing else.
# To remove both:
#   curl -fsSL https://raw.githubusercontent.com/KabtoNet/KabtoApp/main/install.sh | sh -s -- --uninstall
# Everything is inside main, so that a download that stops halfway does nothing.
set -eu
repo=KabtoNet/KabtoApp
stop() { echo "kabto: $1" >&2; exit 1; }

main() {
  bin=${KABTO_BIN:-${HOME:?}/.local/bin}
  # The program looks for the app at this place, seen from its own folder.
  share=$(dirname "$bin")/share/kabto

  case "${1:-}" in
    '') ;;
    --uninstall) uninstall; return ;;
    *) stop "$1 is not an option here. There is only --uninstall" ;;
  esac
  [ "$(id -u)" != 0 ] || [ -n "${KABTO_BIN:-}" ] || echo "kabto: you are the administrator here, and do not need to be. It is installed for this account only." >&2

  case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) file=Kabto-command-linux-x64.tar.gz ;;
    Darwin-*) file=Kabto-command-macos-universal.tar.gz ;;
    *) stop "there is no ready-made file for $(uname -s) $(uname -m). With the source code and Rust: cargo build --release" ;;
  esac
  command -v curl > /dev/null || stop "curl is needed"
  if command -v sha256sum > /dev/null; then sum=sha256sum; elif command -v shasum > /dev/null; then sum='shasum -a 256'; else stop "sha256sum or shasum is needed, to check the file"; fi

  dir=$(mktemp -d)
  trap 'rm -rf "$dir"' EXIT
  trap 'exit 1' HUP INT TERM
  from=${KABTO_FROM:-https://github.com/$repo/releases/latest/download}
  get "$file"
  get SHA256SUMS.txt
  want=$(awk -v f="$file" '$2 == f || $2 == "*" f { print $1; exit }' "$dir/SHA256SUMS.txt")
  have=$($sum "$dir/$file" | awk '{ print $1 }')
  [ -n "$want" ] || stop "the list of sums does not name $file. Nothing was installed"
  [ "$want" = "$have" ] || stop "the file is not the one that was published: its SHA-256 sum is another one. Nothing was installed"

  mkdir "$dir/new"
  tar -xzf "$dir/$file" -C "$dir/new" || stop "the file could not be opened. Nothing was installed"
  [ -f "$dir/new/kabto" ] || stop "there is no program in the file. Nothing was installed"
  chmod 755 "$dir/new/kabto"
  version=$("$dir/new/kabto" version) || stop "the program does not run on this system. Nothing was installed"

  mkdir -p "$bin" || stop "$bin cannot be made. Choose another folder: KABTO_BIN=/a/folder"
  # Copied beside, then renamed: a program that runs is replaced safely, and never by half a file.
  cp "$dir/new/kabto" "$bin/.kabto.new" && mv -f "$bin/.kabto.new" "$bin/kabto" || stop "$bin/kabto could not be written"
  app=
  if [ -f "$dir/new/dist/app/index.html" ]; then
    mkdir -p "$share" && rm -rf "$share/dist.new" && cp -R "$dir/new/dist" "$share/dist.new" && rm -rf "$share/dist" && mv "$share/dist.new" "$share/dist" || stop "the app could not be written to $share. The command itself is in $bin"
    app=yes
  fi

  echo "$version is in $bin"
  if [ -n "$app" ]; then echo "The app is in $share. To open it: kabto open"; fi
  case ":$PATH:" in
    *":$bin:"*) echo "Try: kabto help" ;;
    *) echo "Your terminal does not look in $bin yet. Type this, then open a new terminal:"; echo "  echo 'export PATH=\"$bin:\$PATH\"' >> ~/.profile" ;;
  esac
}

get() { # get <name>: one file of the release, into $dir
  # GitHub sends on to another address of its own: only over https, or somebody on the way could answer in its place.
  code=$(curl -sSL --proto-redir =https -o "$dir/$1" -w '%{http_code}' "$from/$1") || stop "$1 could not be downloaded: there is no way to $from. Are you online?"
  case $code in
    200) ;;
    401 | 403 | 404) stop "there is nothing to download at the moment: the releases of Kabto are not public. Nothing was installed. The app works in the browser: https://www.kabto.cloud/app/" ;;
    *) stop "$1 could not be downloaded: the server answered $code. Try again later. Nothing was installed" ;;
  esac
}

uninstall() {
  found=
  if [ -f "$bin/kabto" ]; then rm -f "$bin/kabto"; found=yes; echo "Removed $bin/kabto"; fi
  if [ -f "$share/dist/app/index.html" ]; then rm -rf "$share/dist"; rmdir "$share" 2> /dev/null || true; found=yes; echo "Removed the app from $share"; fi
  [ -n "$found" ] || { echo "There is no kabto in $bin. Nothing was removed."; return; }
  echo "The models you made are files of yours, and stay. If you added $bin to your path in ~/.profile, you can take that line out."
}

main "$@"
