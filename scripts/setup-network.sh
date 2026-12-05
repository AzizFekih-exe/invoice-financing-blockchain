#!/usr/bin/env bash

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NETWORK="$ROOT/fabric-samples/test-network"

echo "=== INVOICE FINANCING NETWORK SETUP ==="

# Verify required dependencies.
for COMMAND in docker node npm jq openssl
do
    command -v "$COMMAND" >/dev/null || {
        echo "Missing dependency: $COMMAND"
        exit 1
    }
done

docker info >/dev/null
docker compose version

# Fabric must be installed inside the repository.
if [ ! -f "$NETWORK/network.sh" ]; then
    echo "Fabric test network not found."
    echo "Install Fabric 2.5.16 and Fabric CA 1.5.17."
    echo "See deployment/README.md."
    exit 1
fi

# Protect existing Fabric containers.
for NAME in \
    peer0.org1.example.com \
    peer0.org2.example.com \
    orderer.example.com \
    ca_org1 \
    ca_org2 \
    ca_orderer
do
    if docker container inspect "$NAME" \
        >/dev/null 2>&1
    then
        echo "Existing Fabric container detected: $NAME"
        echo "Setup aborted to protect existing network."
        exit 1
    fi
done

# Protect existing ledger volumes.
for NAME in \
    compose_peer0.org1.example.com \
    compose_peer0.org2.example.com \
    compose_orderer.example.com
do
    if docker volume inspect "$NAME" \
        >/dev/null 2>&1
    then
        echo "Existing ledger volume detected: $NAME"
        echo "Setup aborted to protect existing ledger."
        exit 1
    fi
done

export PATH="$ROOT/fabric-samples/bin:$PATH"
export FABRIC_CFG_PATH="$ROOT/fabric-samples/config"

echo "=== FABRIC VERSION ==="

peer version
fabric-ca-client version

echo "=== VERIFYING REQUIRED VERSIONS ==="

peer version | grep -q 'Version: v2.5.16'
fabric-ca-client version | grep -q 'Version: v1.5.17'

echo "=== STARTING FABRIC NETWORK ==="

cd "$NETWORK"

./network.sh up createChannel \
    -c invoicechannel \
    -ca \
    -i 2.5.16 \
    -cai 1.5.17

echo "=== DEPLOYING INVOICE SMART CONTRACT ==="

./network.sh deployCC \
    -c invoicechannel \
    -ccn invoice \
    -ccp "$ROOT/chaincode" \
    -ccl javascript \
    -ccv 1.0 \
    -ccs 1 \
    -ccep "AND('Org1MSP.peer','Org2MSP.peer')"

echo "=== VERIFYING BOTH ORGANIZATIONS ==="

source scripts/envVar.sh

for ORG in 1 2
do
    setGlobals "$ORG"

    peer lifecycle chaincode querycommitted \
        -C invoicechannel \
        -n invoice

    peer channel getinfo \
        -c invoicechannel
done

echo "============================================"
echo "NETWORK SETUP COMPLETED"
echo "CHANNEL: invoicechannel"
echo "CHAINCODE: invoice"
echo "VERSION: 1.0"
echo "SEQUENCE: 1"
echo "NEXT: ENROLL BUSINESS PARTICIPANTS"
echo "============================================"
