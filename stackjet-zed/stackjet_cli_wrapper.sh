#!/usr/bin/env bash
# POSIX helper wrapper for StackJet CLI (Zed integration prototype)
set -euo pipefail
CMD="$1"; shift || true
exec aivc "$CMD" "$@"
