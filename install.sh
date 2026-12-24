#!/bin/sh
# Install prebuilt inkvein binaries from GitHub Releases.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/husseymarcos/inkvein/main/install.sh | sh
#   curl -fsSL https://raw.githubusercontent.com/husseymarcos/inkvein/main/install.sh | sh -s -- --version v0.3.0
set -eu

REPO="husseymarcos/inkvein"
VERSION="${INKVEIN_VERSION:-latest}"
INSTALL_DIR="${INKVEIN_INSTALL_DIR:-$HOME/.local/bin}"

say() { printf '%s\n' "$*"; }
err() { printf 'inkvein-install: %s\n' "$*" >&2; }
die() { err "$*"; exit 1; }

usage() {
  cat <<'EOF'
usage: install.sh [options]
  --version TAG   Install a specific release tag (e.g. v0.3.0; default: latest)
  --dir DIR       Install directory (default: $INKVEIN_INSTALL_DIR or $HOME/.local/bin)
  -h, --help      Show this help
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --version)
      [ $# -ge 2 ] || die "--version requires an argument"
      VERSION="$2"
      shift 2
      ;;
    --version=*)
      VERSION="${1#--version=}"
      shift
      ;;
    --dir)
      [ $# -ge 2 ] || die "--dir requires an argument"
      INSTALL_DIR="$2"
      shift 2
      ;;
    --dir=*)
      INSTALL_DIR="${1#--dir=}"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      die "unknown option: $1 (try --help)"
      ;;
  esac
done

command -v curl >/dev/null 2>&1 || die "curl is required"
command -v tar >/dev/null 2>&1 || die "tar is required"

OS=$(uname -s)
ARCH=$(uname -m)

case "$OS" in
  Linux)  OS="linux" ;;
  Darwin) OS="macos" ;;
  *)      die "unsupported OS: $OS (build from source with Blood: https://github.com/$REPO)" ;;
esac

case "$ARCH" in
  x86_64|amd64)  ARCH="x86_64" ;;
  arm64|aarch64) ARCH="arm64" ;;
  *)             die "unsupported architecture: $ARCH (build from source with Blood: https://github.com/$REPO)" ;;
esac

TARGET="${OS}-${ARCH}"
case "$TARGET" in
  linux-x86_64|linux-arm64|macos-arm64) ;;
  *) die "no prebuilt binary for $TARGET (build from source with Blood: https://github.com/$REPO)" ;;
esac

if [ "$VERSION" = "latest" ]; then
  VERSION=$(curl -fsSL -o /dev/null -w '%{url_effective}' "https://github.com/$REPO/releases/latest" | sed 's#.*/tag/##')
  case "$VERSION" in
    v*) ;;
    *)  die "could not resolve latest release tag for $REPO" ;;
  esac
else
  case "$VERSION" in
    v*) ;;
    *)  VERSION="v$VERSION" ;;
  esac
fi

VER_NUM="${VERSION#v}"
ARCHIVE="inkvein-${VER_NUM}-${TARGET}.tar.gz"
BASE_URL="https://github.com/$REPO/releases/download/${VERSION}"

TMPDIR_WORK=$(mktemp -d)
trap 'rm -rf "$TMPDIR_WORK"' EXIT INT TERM

say "Downloading inkvein ${VERSION} (${TARGET})..."
curl -fsSL --proto '=https' --tlsv1.2 -o "$TMPDIR_WORK/$ARCHIVE" "$BASE_URL/$ARCHIVE"
curl -fsSL --proto '=https' --tlsv1.2 -o "$TMPDIR_WORK/SHA256SUMS.txt" "$BASE_URL/SHA256SUMS.txt"

EXPECTED=$(awk -v f="$ARCHIVE" '$2 == f || $2 == ("*" f) { print $1; exit }' "$TMPDIR_WORK/SHA256SUMS.txt")
[ -n "$EXPECTED" ] || die "checksum for $ARCHIVE not found in SHA256SUMS.txt"

if command -v sha256sum >/dev/null 2>&1; then
  ACTUAL=$(sha256sum "$TMPDIR_WORK/$ARCHIVE" | awk '{ print $1 }')
elif command -v shasum >/dev/null 2>&1; then
  ACTUAL=$(shasum -a 256 "$TMPDIR_WORK/$ARCHIVE" | awk '{ print $1 }')
else
  die "sha256sum or shasum is required to verify the download"
fi

[ "$ACTUAL" = "$EXPECTED" ] || die "checksum mismatch for $ARCHIVE (expected $EXPECTED, got $ACTUAL)"

tar -xzf "$TMPDIR_WORK/$ARCHIVE" -C "$TMPDIR_WORK"
[ -f "$TMPDIR_WORK/inkvein" ] || die "archive did not contain inkvein binary"

mkdir -p "$INSTALL_DIR"
chmod 755 "$TMPDIR_WORK/inkvein"
mv "$TMPDIR_WORK/inkvein" "$INSTALL_DIR/inkvein"

say "Installed inkvein ${VERSION} to $INSTALL_DIR/inkvein"
case ":${PATH:-}:" in
  *":$INSTALL_DIR:"*) ;;
  *)
    say ""
    say "Add $INSTALL_DIR to your PATH to run 'inkvein' directly:"
    say "  export PATH=\"$INSTALL_DIR:\$PATH\""
    ;;
esac
