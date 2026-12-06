#!/usr/bin/env bash
# One-time setup + start for ChromeOS / ChromeOS Flex (Linux development environment, Debian).
# Run from the project folder:  bash scripts/chromeos-setup.sh
set -e
cd "$(dirname "$0")/.."
need=22
cur=$(node -v 2>/dev/null | sed 's/v\([0-9]*\).*/\1/' || echo 0)
if [ -z "$cur" ] || [ "$cur" -lt "$need" ]; then
  echo "Installing Node.js $need ..."
  sudo apt-get update -y && sudo apt-get install -y curl ca-certificates
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
echo "Node $(node -v)"
npm install --omit=dev
echo
echo "Starting Isaiah 3D. Open  http://penguin.linux.test:3000  (or http://localhost:3000)  in Chrome."
echo "Keep this window open while the site is running. Press Ctrl+C to stop."
exec npm start
