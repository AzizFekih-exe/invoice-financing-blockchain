# Deployment and Reproducibility

## Overview

This project implements a permissioned Hyperledger
Fabric invoice financing prototype with two peer
organizations, four certificate-based business
identities, JavaScript chaincode, a Node.js Gateway
application and an authenticated read-only dashboard.

## Verified development environment

| Component | Version |
| --- | --- |
| Hyperledger Fabric | 2.5.16 |
| Hyperledger Fabric CA | 1.5.17 |
| Node.js | 24.13.1 |
| npm | 11.8.0 |
| Docker | 28.5.1 |
| Docker Compose | 2.40.3 |
| Fabric Contract API | 2.5.8 |
| Fabric Shim | 2.5.8 |
| Fabric Gateway | 1.8.0 |
| gRPC | 1.14.7 |

Linux or Ubuntu under WSL 2 is recommended.

Additional prerequisites include Git, curl, jq,
OpenSSL and a working Docker daemon.

## 1. Install Hyperledger Fabric

Follow the official installation instructions:

https://hyperledger-fabric.readthedocs.io/en/release-2.5/install.html

Install Fabric 2.5.16 and Fabric CA 1.5.17,
including the Fabric binaries, samples and images.

Run the installation from the repository root.

The resulting directory structure must contain:

    fabric-samples/
        bin/
        config/
        test-network/

The Gateway application resolves the network relative
to the repository root.

Generated Fabric files must remain untracked by Git.

## 2. Start a fresh test network

Use a dedicated development environment without
existing Fabric test-network containers or ledger
volumes.

From the repository root:

    bash scripts/setup-network.sh

The script creates invoicechannel and deploys the
invoice smart contract with version 1.0 and sequence 1.

The endorsement policy is:

    AND('Org1MSP.peer','Org2MSP.peer')

No chaincode initialization transaction is required.

The script refuses to proceed when known existing
Fabric containers or ledger volumes are detected.

Do not reset an existing network merely to execute
this setup procedure.

## 3. Enroll business participants

    bash scripts/enroll-participants.sh

The four participant identities are:

| Participant | Enrollment ID | Role | MSP |
| --- | --- | --- | --- |
| SUPPLIER-S | supplierS | supplier | Org1MSP |
| BUYER-B | buyerB | buyer | Org2MSP |
| BANK-A | bankA | bank | Org1MSP |
| BANK-B | bankB | bank | Org2MSP |

Certificate attributes include role and participantId.

All generated private keys and enrollment material
must remain local.

## 4. Run the smart contract unit tests

    cd chaincode
    npm ci
    npm test
    cd ..

Expected result: 42 passing tests.

Unit tests use mocked Fabric transaction contexts
and do not require a running blockchain network.

## 5. Run live application tests

Install the application dependencies:

    cd application
    npm ci

The following test scripts are provided:

    node gateway-test.js
    node mvcc-test.js
    node invoiceService-test.js

IMPORTANT:

These scripts use predefined invoice identifiers
and may require specific initial invoice states.

Inspect their source code before execution.

The MVCC and business service tests submit actual
ledger transactions within the demonstration network.

Do not rerun state-changing tests against a preserved
experimental ledger containing the same invoice IDs.

The Gateway connectivity test may require an existing
INV-104 record.

A new deployment contains no original invoice records.

## 6. Generate HTTP authentication tokens

From the repository root:

    node scripts/generate-http-tokens.js

Credentials are stored outside the repository at:

    ~/.config/invoice-financing/http-tokens.json

The generator creates four unique tokens with
restricted file permissions.

Existing credentials are never overwritten.

Do not publish or commit the generated file.

## 7. Start the application

From the repository root:

    bash scripts/start-application.sh

Open the dashboard locally:

    http://127.0.0.1:3000

Enter the appropriate locally generated participant
token in the dashboard.

Cross-bank comparisons require both bank tokens.

The HTTP API is read-only. State-changing operations
are implemented in the business service and chaincode,
not exposed as public HTTP write endpoints.

## 8. Deployment metadata

network-config.json documents the original network
configuration.

package-id.txt records the original experimental
chaincode package identifier.

A newly generated package may have a different
identifier.

The historical package identifier is not used as
a fixed input to a new deployment.

## 9. Verification status

The original implementation was deployed and tested
on a local Hyperledger Fabric network.

The submitted chaincode matches the verified original
source and historical deployment snapshot.

All 42 unit tests were independently repeated against
the submission source.

The HTTP server and dashboard were subsequently
enhanced with token-based authentication.

The new deployment scripts are provided to support
reproduction. Their complete execution on a separate
fresh network has not yet been independently verified.

The original historical test evidence is available
in the evidence directory.

## 10. Limitations

This is an academic proof of concept.

It does not provide production banking infrastructure,
external invoice authenticity verification, actual
payment processing, multi-orderer fault tolerance
or detection of financing outside the network.

All financial transactions represent simulated events.

The Fabric test network must not be treated as a
production deployment.
