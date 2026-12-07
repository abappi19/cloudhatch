#!/bin/sh
# Builds a release into dist/: the cloudhatch binary for Linux and macOS on x64 and arm64, the .deb and .rpm
# for Linux, SHA256SUMS over all of them, and the Homebrew formula with their checksums.
# Needs bun and nfpm (https://nfpm.goreleaser.com) on PATH. The version is apps/cloudhatch/package.json's.
set -eu

cd "$(dirname "$0")/.."
version=$(bun -e 'console.log(require("./apps/cloudhatch/package.json").version)')
mkdir -p dist

# The console's built files go into the binary at compile time (apps/cloudhatch's console-files macro).
bun run --cwd apps/console build

for target in linux-x64 linux-arm64 darwin-x64 darwin-arm64; do
  bun build --compile --target="bun-$target" apps/cloudhatch/src/main.ts --outfile "dist/cloudhatch-$target"
done

# The compiled macOS binaries carry a broken signature (Bun's, or one that doesn't match the added code), and
# Apple Silicon kills a binary whose signature doesn't check out. rcodesign signs them ad hoc, here on Linux.
rcodesign=$(command -v rcodesign || true)
if [ -z "$rcodesign" ]; then
  manifest=vendor/rcodesign/0.29.0/manifest.json
  download=$(bun -e "const d = require('./$manifest').downloads[process.platform + '-' + process.arch]; console.log(d.url, d.sha256)")
  curl -fsSL -o dist/rcodesign.tar.gz "${download% *}"
  echo "${download#* }  dist/rcodesign.tar.gz" | sha256sum -c --quiet
  tar -xzf dist/rcodesign.tar.gz -C dist --strip-components=1 --wildcards '*/rcodesign'
  rm dist/rcodesign.tar.gz
  rcodesign=dist/rcodesign
fi
for target in darwin-x64 darwin-arm64; do "$rcodesign" sign "dist/cloudhatch-$target"; done
rm -f dist/rcodesign

for arch in x64 arm64; do
  # nfpm.yaml packages dist/cloudhatch, and takes Go's arch names.
  cp "dist/cloudhatch-linux-$arch" dist/cloudhatch
  for format in deb rpm; do
    VERSION=$version ARCH=$(echo "$arch" | sed s/x64/amd64/) nfpm package -f packaging/nfpm.yaml -p "$format" -t "dist/cloudhatch-linux-$arch.$format"
  done
done
rm dist/cloudhatch

# The release notes, which `cloudhatch upgrade` shows, must name the version and say what defaults changed.
notes=packaging/release-notes/$version.md
if ! grep -q "^# cloudhatch $version\$" "$notes" || ! grep -q '^## Changed defaults$' "$notes"; then
  echo "$notes must start with '# cloudhatch $version' and have a '## Changed defaults' section (write 'None.' if nothing changed)." >&2
  exit 1
fi
cp "$notes" dist/RELEASE_NOTES.md
# The migrations this release runs, so `cloudhatch upgrade` can list the ones a database doesn't have yet.
bun -e 'console.log(JSON.stringify(require("./packages/db/drizzle/meta/_journal.json").entries.map((e) => ({ tag: e.tag, when: e.when }))))' >dist/migrations.json

(cd dist && sha256sum cloudhatch-linux-* cloudhatch-darwin-* RELEASE_NOTES.md migrations.json >SHA256SUMS)
# install.sh trusts SHA256SUMS only with the release key's signature. release.yml passes the key's file in
# MINISIGN_SECRET_KEY; a local build without it is unsigned, and install.sh refuses it.
if [ -n "${MINISIGN_SECRET_KEY:-}" ]; then
  minisign -S -s "$MINISIGN_SECRET_KEY" -m dist/SHA256SUMS -t "cloudhatch $version"
else
  echo "MINISIGN_SECRET_KEY isn't set, so SHA256SUMS isn't signed and install.sh won't take this build."
fi

sum() { awk -v f="cloudhatch-$1" '$2 == f { print $1 }' dist/SHA256SUMS; }
sed -e "s/@VERSION@/$version/g" \
  -e "s/@SHA256_DARWIN_ARM64@/$(sum darwin-arm64)/" -e "s/@SHA256_DARWIN_X64@/$(sum darwin-x64)/" \
  -e "s/@SHA256_LINUX_ARM64@/$(sum linux-arm64)/" -e "s/@SHA256_LINUX_X64@/$(sum linux-x64)/" \
  packaging/homebrew/cloudhatch.rb >dist/cloudhatch.rb
echo "Built cloudhatch $version in dist/"
