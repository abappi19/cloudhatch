#!/bin/sh
# Runs the node's object storage: one `weed server` with the master, a volume server, the filer and the S3
# gateway. The master, volume server and filer listen on 127.0.0.1 only, and ask for a JWT on every read
# and write (security.toml, made below), so a user of this machine can't reach files or identities past S3.
#
# CLOUDHATCH_S3_ADMIN_KEY and CLOUDHATCH_S3_ADMIN_SECRET are the control plane's own S3 key, with every
# right: it makes buckets and sets their CORS, lifecycle and policy. The access keys users get are files
# the control plane writes to the filer under /etc/iam/identities/, signed with CLOUDHATCH_S3_FILER_JWT_KEY,
# which the gateway reloads by itself. Every key comes from the installer's root-only env file.
set -eu
: "${CLOUDHATCH_S3_ADMIN_KEY:?CLOUDHATCH_S3_ADMIN_KEY is not set}"
: "${CLOUDHATCH_S3_ADMIN_SECRET:?CLOUDHATCH_S3_ADMIN_SECRET is not set}"
: "${CLOUDHATCH_S3_FILER_JWT_KEY:?CLOUDHATCH_S3_FILER_JWT_KEY is not set}"
: "${CLOUDHATCH_SEAWEEDFS_FILER_READ_JWT_KEY:?CLOUDHATCH_SEAWEEDFS_FILER_READ_JWT_KEY is not set}"
: "${CLOUDHATCH_SEAWEEDFS_VOLUME_JWT_KEY:?CLOUDHATCH_SEAWEEDFS_VOLUME_JWT_KEY is not set}"
: "${CLOUDHATCH_SEAWEEDFS_VOLUME_READ_JWT_KEY:?CLOUDHATCH_SEAWEEDFS_VOLUME_READ_JWT_KEY is not set}"
weed=${CLOUDHATCH_SEAWEEDFS_BIN:-$(dirname "$0")/weed}
data=${CLOUDHATCH_SEAWEEDFS_DIR:-/var/lib/cloudhatch/seaweedfs}

mkdir -p "$data"
umask 077
cat >"$data/s3.json" <<JSON
{"identities":[{"name":"cloudhatch-control","credentials":[{"accessKey":"$CLOUDHATCH_S3_ADMIN_KEY","secretKey":"$CLOUDHATCH_S3_ADMIN_SECRET"}],"actions":["Admin","Read","Write","List","Tagging"]}]}
JSON
cat >"$data/security.toml" <<TOML
[jwt.signing]
key = "$CLOUDHATCH_SEAWEEDFS_VOLUME_JWT_KEY"
[jwt.signing.read]
key = "$CLOUDHATCH_SEAWEEDFS_VOLUME_READ_JWT_KEY"
[jwt.filer_signing]
key = "$CLOUDHATCH_S3_FILER_JWT_KEY"
[jwt.filer_signing.read]
key = "$CLOUDHATCH_SEAWEEDFS_FILER_READ_JWT_KEY"
TOML
cd "$data" # weed reads ./security.toml

# -volume.max=0 sizes the volume count to the free disk; 1 GiB volumes keep a small disk from filling up
# with the empty volumes each bucket preallocates. The volume server moves off 8080, the API's port.
exec "$weed" server \
  -dir="$data" -ip=127.0.0.1 -ip.bind=127.0.0.1 \
  -master.port=9333 -master.volumeSizeLimitMB=1024 \
  -volume.port=8380 -volume.max=0 \
  -filer -filer.port=8888 \
  -s3 -s3.port=8333 -s3.ip.bind=0.0.0.0 -s3.config="$data/s3.json" \
  -s3.port.iceberg=0 -s3.port.lance=0
