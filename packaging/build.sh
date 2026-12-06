#!/bin/sh
# Builds a release into dist/: the cloudhatch binary for Linux and macOS on x64 and arm64, the .deb and .rpm
# for Linux, SHA256SUMS over all of them, and the Homebrew formula with their checksums.
# Needs bun and nfpm (https://nfpm.goreleaser.com) on PATH. The version is apps/cloudhatch/package.json's.
set -eu

cd "$(dirname "$0")/.."
version=$(bun -e 'console.log(require("./apps/cloudhatch/package.json").version)')
mkdir -p dist

for target in linux-x64 linux-arm64 darwin-x64 darwin-arm64; do
  bun build --compile --target="bun-$target" apps/cloudhatch/src/main.ts --outfile "dist/cloudhatch-$target"
done

for arch in x64 arm64; do
  # nfpm.yaml packages dist/cloudhatch, and takes Go's arch names.
  cp "dist/cloudhatch-linux-$arch" dist/cloudhatch
  for format in deb rpm; do
    VERSION=$version ARCH=$(echo "$arch" | sed s/x64/amd64/) nfpm package -f packaging/nfpm.yaml -p "$format" -t "dist/cloudhatch-linux-$arch.$format"
  done
done
rm dist/cloudhatch

(cd dist && sha256sum cloudhatch-linux-* cloudhatch-darwin-* >SHA256SUMS)

sum() { awk -v f="cloudhatch-$1" '$2 == f { print $1 }' dist/SHA256SUMS; }
sed -e "s/@VERSION@/$version/g" \
  -e "s/@SHA256_DARWIN_ARM64@/$(sum darwin-arm64)/" -e "s/@SHA256_DARWIN_X64@/$(sum darwin-x64)/" \
  -e "s/@SHA256_LINUX_ARM64@/$(sum linux-arm64)/" -e "s/@SHA256_LINUX_X64@/$(sum linux-x64)/" \
  packaging/homebrew/cloudhatch.rb >dist/cloudhatch.rb
echo "Built cloudhatch $version in dist/"
