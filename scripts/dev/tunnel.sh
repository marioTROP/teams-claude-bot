#!/usr/bin/env bash
set -euo pipefail

# Simple public tunnel using cloudflared in Docker.
# Requires Docker socket access (provided by the devcontainer feature).

TARGET=${TARGET:-http://host.docker.internal:3000}

echo "Starting cloudflared tunnel to: $TARGET"
echo "Note: Copy the https URL printed by cloudflared (trycloudflare.com)"

exec docker run --rm -it \
  --name teams-agent-tunnel \
  cloudflare/cloudflared:latest \
  tunnel --no-autoupdate --url "$TARGET"

