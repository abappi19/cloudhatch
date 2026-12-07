#!/bin/sh
# Starts cloudhatch on install and restarts it on upgrade, like nginx and Docker do.
set -e
if [ -d /run/systemd/system ]; then
  systemctl daemon-reload
  systemctl enable cloudhatch >/dev/null 2>&1
  systemctl restart cloudhatch
  echo "cloudhatch is running. Its console address and one-time setup token are in its log: journalctl -u cloudhatch"
fi
