#!/bin/sh
# Thin wrapper so cron and systemd timers have a shell entry point.
# The work is in backup.py, which also runs on Windows: python deploy/backup.py
exec python3 "$(dirname "$0")/backup.py" "$@"
