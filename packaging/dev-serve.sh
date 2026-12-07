#!/bin/sh
# Runs `cloudhatch serve` from this checkout on a Mac: builds the console, compiles the Linux binary for this Mac's
# own arch, and has serve copy it into the VM (CLOUDHATCH_LOCAL_BINARY). Extra arguments go to serve.
set -eu

cd "$(dirname "$0")/.."
case $(uname -m) in arm64 | aarch64) target=bun-linux-arm64 ;; *) target=bun-linux-x64 ;; esac

bun run --cwd apps/console build
bun build --compile --target="$target" apps/cloudhatch/src/main.ts --outfile apps/cloudhatch/dist/cloudhatch-linux
CLOUDHATCH_LOCAL_BINARY=$PWD/apps/cloudhatch/dist/cloudhatch-linux exec bun apps/cloudhatch/src/main.ts serve "$@"
