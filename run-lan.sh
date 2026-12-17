#!/bin/bash
# Use the same preparation and port guard for terminal and LAN launches.
set -euo pipefail
exec "$(dirname "$0")/run.sh" --lan "$@"
