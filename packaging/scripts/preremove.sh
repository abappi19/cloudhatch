#!/bin/sh
# Stops cloudhatch when the package is removed, but not when it's upgraded (dpkg passes "remove", rpm passes 0).
set -e
case $1 in
  remove | 0) [ -d /run/systemd/system ] && systemctl disable --now cloudhatch || true ;;
esac
