#!/bin/sh
# Installs cloudhatch on Linux or macOS, or upgrades it when run again.
#
#   curl -fsSL https://raw.githubusercontent.com/abappi19/cloudhatch/main/packaging/install.sh | sh
#   … | sh -s -- --join <token>     install, then join the cluster the token names
#   … | sh -s -- --version 0.1.0    a given release instead of the latest
#   … | sh -s -- --dry-run          print what it would do, and do nothing
#
# On Debian, Ubuntu and Fedora it installs our .deb or .rpm, which starts the cloudhatch service. On a Mac it
# installs with Homebrew and starts it with brew services. Elsewhere it installs the plain binary. The
# release's SHA256SUMS must carry our minisign signature, and every download must match it. Incus is
# installed by cloudhatch itself, from its pinned manifest, when the node is set up or joins.
#
# Nothing runs until the last line, so a download cut off midway does nothing.
set -eu

REPO=abappi19/cloudhatch
# The key release.yml signs SHA256SUMS with. ponytail: empty until the release key is made (plan M9).
RELEASE_PUBLIC_KEY=
# minisign 0.12, as pinned in vendor/minisign/0.12/manifest.json (a test checks they match).
MINISIGN_LINUX_URL=https://github.com/jedisct1/minisign/releases/download/0.12/minisign-0.12-linux.tar.gz
MINISIGN_LINUX_SHA256=9a599b48ba6eb7b1e80f12f36b94ceca7c00b7a5173c95c3efc88d9822957e73
MINISIGN_MACOS_URL=https://github.com/jedisct1/minisign/releases/download/0.12/minisign-0.12-macos.zip
MINISIGN_MACOS_SHA256=89000b19535765f9cffc65a65d64a820f433ef6db8020667f7570e06bf6aac63

say() { printf '%s\n' "$*"; }
fail() { say "$*" >&2; exit 1; }
run() { if [ -n "$dry" ]; then say "+ $*"; else "$@"; fi; }
as_root() { if [ "$(id -u)" = 0 ]; then run "$@"; else run sudo "$@"; fi; }

sha256() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }

# Downloads $1 to $2 and checks it against the SHA-256 $3.
fetch_pinned() {
  curl -fsSL -o "$2" "$1"
  [ "$(sha256 "$2")" = "$3" ] || fail "$1 doesn't match its pinned SHA-256. Not using it."
}

# Puts a minisign in $tmp unless one is installed, and prints its path.
minisign_tool() {
  if command -v minisign >/dev/null; then command -v minisign; return; fi
  if [ "$os" = Darwin ]; then
    fetch_pinned "$MINISIGN_MACOS_URL" "$tmp/minisign.zip" "$MINISIGN_MACOS_SHA256"
    unzip -q -o "$tmp/minisign.zip" minisign -d "$tmp"
  else
    fetch_pinned "$MINISIGN_LINUX_URL" "$tmp/minisign.tar.gz" "$MINISIGN_LINUX_SHA256"
    tar -xzf "$tmp/minisign.tar.gz" -C "$tmp" 2>/dev/null
    if [ "$arch" = x64 ]; then mv "$tmp/minisign-linux/x86_64/minisign" "$tmp/minisign"; else mv "$tmp/minisign-linux/aarch64/minisign" "$tmp/minisign"; fi
  fi
  echo "$tmp/minisign"
}

# Downloads SHA256SUMS and its signature once, and refuses them unless the signature is ours.
signed_sums() {
  [ -f "$tmp/SHA256SUMS" ] && return
  [ -n "$RELEASE_PUBLIC_KEY" ] || fail "This install.sh has no release signing key yet, so it can't check a release."
  curl -fsSL -o "$tmp/SHA256SUMS" "$base/SHA256SUMS"
  curl -fsSL -o "$tmp/SHA256SUMS.minisig" "$base/SHA256SUMS.minisig"
  "$(minisign_tool)" -Vqm "$tmp/SHA256SUMS" -P "$RELEASE_PUBLIC_KEY" || fail "SHA256SUMS isn't signed by the cloudhatch release key. Not installing."
}

# Downloads a release file into $tmp and checks it against the signed SHA256SUMS.
fetch() {
  say "Downloading $1"
  [ -n "$dry" ] && return
  signed_sums
  curl -fsSL -o "$tmp/$1" "$base/$1"
  expected=$(awk -v f="$1" '$2 == f { print $1 }' "$tmp/SHA256SUMS")
  [ -n "$expected" ] && [ "$(sha256 "$tmp/$1")" = "$expected" ] || fail "$1 doesn't match the release's SHA256SUMS. Not installing it."
}

# The Linux ID and ID_LIKE of /etc/os-release, which pick the package format.
distro() {
  # shellcheck disable=SC1090,SC1091
  (. "${CLOUDHATCH_TEST_OS_RELEASE:-/etc/os-release}" && echo "${ID:-} ${ID_LIKE:-}")
}

# Runs `cloudhatch join` with the token in CLOUDHATCH_JOIN_TOKEN, so it never shows in a process list.
join() {
  CLOUDHATCH_JOIN_TOKEN=$1
  export CLOUDHATCH_JOIN_TOKEN
  if [ "$os" = Darwin ] || [ "$(id -u)" = 0 ]; then run cloudhatch join; else run sudo --preserve-env=CLOUDHATCH_JOIN_TOKEN cloudhatch join; fi
}

main() {
  version=latest
  token=
  dry=
  while [ $# -gt 0 ]; do
    case $1 in
      --join) token=${2:?--join needs a token}; shift 2 ;;
      --version) version=${2:?--version needs a version}; shift 2 ;;
      --dry-run) dry=1; shift ;;
      *) fail "Unknown option: $1. The options are --join <token>, --version <version> and --dry-run." ;;
    esac
  done

  # CLOUDHATCH_TEST_* stand in for the machine in the install script's own tests.
  os=${CLOUDHATCH_TEST_OS:-$(uname -s)}
  machine=${CLOUDHATCH_TEST_ARCH:-$(uname -m)}
  case $machine in
    x86_64 | amd64) arch=x64 ;;
    aarch64 | arm64) arch=arm64 ;;
    *) fail "cloudhatch runs on x86_64 and arm64, not $machine." ;;
  esac

  if [ "$version" = latest ]; then base=https://github.com/$REPO/releases/latest/download; else base=https://github.com/$REPO/releases/download/v$version; fi
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT

  service=
  case $os in
    Linux)
      case " $(distro) " in
        *" debian "* | *" ubuntu "*)
          fetch "cloudhatch-linux-$arch.deb"
          as_root apt-get install -y "$tmp/cloudhatch-linux-$arch.deb"
          service=systemd ;;
        *" fedora "* | *" rhel "*)
          fetch "cloudhatch-linux-$arch.rpm"
          as_root dnf install -y "$tmp/cloudhatch-linux-$arch.rpm"
          service=systemd ;;
        *)
          fetch "cloudhatch-linux-$arch"
          as_root install -m 755 "$tmp/cloudhatch-linux-$arch" /usr/local/bin/cloudhatch ;;
      esac ;;
    Darwin)
      if command -v brew >/dev/null; then
        # Homebrew checks the formula's own SHA-256 for each download.
        [ "$version" = latest ] || say "Homebrew installs the latest release; --version applies to the plain binary only."
        if brew list cloudhatch >/dev/null 2>&1; then run brew upgrade abappi19/tap/cloudhatch; else run brew install abappi19/tap/cloudhatch; fi
        run brew services restart cloudhatch
        service=brew
      else
        fetch "cloudhatch-darwin-$arch"
        as_root install -m 755 "$tmp/cloudhatch-darwin-$arch" /usr/local/bin/cloudhatch
      fi ;;
    *) fail "cloudhatch installs on Linux and macOS, not $os." ;;
  esac

  if [ -n "$token" ]; then
    join "$token"
    [ "$service" = systemd ] && as_root systemctl restart cloudhatch
    [ -z "$dry" ] || say "Dry run: nothing was installed."
    say "cloudhatch is installed and has joined the cluster. Check it with: cloudhatch status"
    exit 0
  fi

  [ -z "$dry" ] || { say "Dry run: nothing was installed."; exit 0; }
  if [ -z "$service" ]; then
    if [ "$os" = Darwin ]; then say "cloudhatch is installed. Start it with: cloudhatch serve"; else say "cloudhatch is installed. Start it with: sudo cloudhatch serve"; fi
    exit 0
  fi

  if [ "$service" = brew ]; then
    # The first start downloads the VM's image and installs cloudhatch in it, which takes a few minutes.
    say "Starting the cloudhatch VM. The first start takes a few minutes."
    i=0
    until cloudhatch status >/dev/null 2>&1; do
      i=$((i + 1))
      [ $i -lt 120 ] || fail "cloudhatch didn't start. See $(brew --prefix)/var/log/cloudhatch.log"
      sleep 5
    done
    cloudhatch status
    exit 0
  fi

  i=0
  until curl -fsS -o /dev/null http://localhost:8080/health 2>/dev/null; do
    i=$((i + 1))
    [ $i -lt 30 ] || fail "cloudhatch didn't start. See: journalctl -u cloudhatch"
    sleep 2
  done
  address=$(hostname -I 2>/dev/null | awk '{ print $1 }')
  say "cloudhatch is running. Open the console at http://${address:-localhost}:8080"
  setup_token=$(as_root journalctl -u cloudhatch -o cat --no-pager | awk '/one-time setup token/ { f = 1; next } f && NF { t = $1; f = 0 } END { print t }')
  if curl -fsS http://localhost:8080/v1/setup | grep -q '"done":true'; then
    say "Setup is done already, so sign in there."
  elif [ -n "$setup_token" ]; then
    say "Finish setting up with this one-time setup token: $setup_token"
  fi
}

main "$@"
