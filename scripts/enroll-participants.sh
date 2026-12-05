#!/usr/bin/env bash

set -euo pipefail

umask 077

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NETWORK="$ROOT/fabric-samples/test-network"

export PATH="$ROOT/fabric-samples/bin:$PATH"

command -v fabric-ca-client >/dev/null
command -v openssl >/dev/null

test -d "$NETWORK/organizations"

echo "=== VERIFYING RUNNING CERTIFICATE AUTHORITIES ==="

for CA in ca_org1 ca_org2
do
    test "$(docker inspect \
        -f '{{.State.Running}}' "$CA")" = true
done

enroll_participant() {

    local ORG="$1"
    local PORT="$2"
    local USERNAME="$3"
    local ROLE="$4"
    local PARTICIPANT="$5"

    local ORG_PATH
    local CA_CERT
    local MSP_PATH
    local SECRET
    local LOG

    ORG_PATH="$NETWORK/organizations/peerOrganizations/org${ORG}.example.com"

    CA_CERT="$NETWORK/organizations/fabric-ca/org${ORG}/tls-cert.pem"

    MSP_PATH="$ORG_PATH/users/${USERNAME}@org${ORG}.example.com/msp"

    test -s "$CA_CERT"
    test -s "$ORG_PATH/msp/config.yaml"

    if [ -e "$MSP_PATH" ]; then
        echo "Existing MSP detected for $PARTICIPANT."
        echo "Refusing to overwrite credentials."
        return 1
    fi

    export FABRIC_CA_CLIENT_HOME="$ORG_PATH"

    SECRET="$(openssl rand -hex 24)"

    LOG="$(mktemp)"

    echo "Registering $PARTICIPANT..."

    if ! fabric-ca-client register \
        --caname "ca-org${ORG}" \
        --id.name "$USERNAME" \
        --id.secret "$SECRET" \
        --id.type client \
        --id.affiliation "org${ORG}" \
        --id.attrs "role=${ROLE}:ecert,participantId=${PARTICIPANT}:ecert" \
        --tls.certfiles "$CA_CERT" \
        >"$LOG" 2>&1
    then
        rm -f "$LOG"
        echo "Registration failed for $PARTICIPANT."
        return 1
    fi

    echo "Enrolling $PARTICIPANT..."

    if ! fabric-ca-client enroll \
        -u "https://${USERNAME}:${SECRET}@localhost:${PORT}" \
        --caname "ca-org${ORG}" \
        -M "$MSP_PATH" \
        --tls.certfiles "$CA_CERT" \
        >"$LOG" 2>&1
    then
        rm -f "$LOG"
        echo "Enrollment failed for $PARTICIPANT."
        return 1
    fi

    rm -f "$LOG"

    cp "$ORG_PATH/msp/config.yaml" \
       "$MSP_PATH/config.yaml"

    test -d "$MSP_PATH/signcerts"
    test -d "$MSP_PATH/keystore"

    unset SECRET

    echo "SUCCESS: $PARTICIPANT enrolled."
}

enroll_participant \
    1 7054 supplierS supplier SUPPLIER-S

enroll_participant \
    2 8054 buyerB buyer BUYER-B

enroll_participant \
    1 7054 bankA bank BANK-A

enroll_participant \
    2 8054 bankB bank BANK-B

echo "============================================"
echo "PARTICIPANT ENROLLMENT COMPLETED"
echo "FOUR BUSINESS IDENTITIES CREATED"
echo "KEEP GENERATED MSP FILES PRIVATE"
echo "============================================"
