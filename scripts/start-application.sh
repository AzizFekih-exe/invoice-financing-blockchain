#!/usr/bin/env bash

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

NETWORK="$ROOT/fabric-samples/test-network"

TOKEN_FILE="$HOME/.config/invoice-financing/http-tokens.json"

echo "=== INVOICE FINANCING APPLICATION ==="

test -d "$NETWORK/organizations" || {
    echo "Fabric network credentials are missing."
    echo "Complete network setup and participant enrollment."
    exit 1
}

echo "=== VERIFYING PEER CONTAINERS ==="

for PEER in \
    peer0.org1.example.com \
    peer0.org2.example.com
do
    test "$(docker inspect \
        -f '{{.State.Running}}' "$PEER")" = true
done

echo "=== INSTALLING APPLICATION DEPENDENCIES ==="

cd "$ROOT/application"

npm ci --no-audit --no-fund

echo "=== VERIFYING HTTP AUTHENTICATION ==="

if [ ! -f "$TOKEN_FILE" ]; then

    node "$ROOT/scripts/generate-http-tokens.js"

else

    echo "Existing authentication file preserved."

fi

test -s "$TOKEN_FILE"

echo "Authentication file: $TOKEN_FILE"
echo "Keep participant tokens private."

echo "=== STARTING READ-ONLY DASHBOARD ==="

echo "Dashboard: http://127.0.0.1:${PORT:-3000}"

exec node server.js
