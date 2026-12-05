# Testing Guide

## 1. Smart Contract Unit Tests

From the repository root:

    cd chaincode
    npm ci
    npm test

Expected result:

- Total tests: 42
- Passed: 42
- Failed: 0

These tests use mocked Fabric contexts.

They do not require a running Fabric network and
do not modify an existing blockchain.

Fresh submission test evidence is available in:

    evidence/submission-unit-tests.log

## 2. Live Application Tests

Install dependencies:

    cd application
    npm ci

The live test scripts are:

- gateway-test.js
- mvcc-test.js
- invoiceService-test.js

These require an operational Fabric network with
the invoice chaincode deployed and participant
identities correctly enrolled.

### Important

The scripts were originally developed for a specific
experimental sequence.

Some expect existing invoice records, while others
expect predefined invoice identifiers to be unused.

Inspect their preconditions before executing them.

The original experimental ledger contains invoices
INV-104 through INV-109.

Do not blindly rerun state-changing tests against
that preserved ledger.

A fresh network does not automatically contain
those invoice records.

## 3. Gateway Connectivity

    node gateway-test.js

The original test verifies the four enrolled identities
and reads an existing invoice.

The original expected invoice must be available.

## 4. MVCC Concurrency Test

    node mvcc-test.js

The original test creates a controlled concurrency
conflict between two bank financing proposals.

It submits actual blockchain transactions and must
only be executed when its invoice preconditions hold.

Expected historical outcome:

- First financing transaction: VALID.
- Conflicting transaction: MVCC_READ_CONFLICT.
- One financing arrangement in world state.

## 5. Business Service Integration

    node invoiceService-test.js

The original test executes the invoice lifecycle and
dispute scenarios using predefined invoice identifiers.

It requires the expected initial ledger state.

Historical results:

- Nine valid business transactions.
- Three prohibited operations rejected.
- Eleven business functions exercised.

## 6. HTTP Authentication

Generate local credentials if none exist:

    node scripts/generate-http-tokens.js

Start the application:

    bash scripts/start-application.sh

The token generator was independently verified for:

- Four unique participant credentials.
- Correct token format.
- Restricted file permissions.
- Compatibility with the authentication module.
- Protection against overwriting existing credentials.

Do not include generated credentials in test evidence.

## 7. Evidence Verification

From the repository root:

    cd evidence
    sha256sum -c SHA256SUMS

The checksums verify the integrity of the distributed
evidence files.

They do not independently prove the underlying
historical experiments.

## 8. Results Interpretation

The original experiments recorded:

| Indicator | Result |
| --- | --- |
| Unit tests | 42/42 |
| Live security groups | 7/7 |
| Prohibited operations prevented | 17/17 |
| Valid business transactions | 27 |
| Invalid MVCC transactions | 1 |
| Original HTTP requests verified | 34/34 |
| Final blockchain height | 34 |

The original HTTP tests predate the subsequent
authentication enhancements.

The new deployment scripts have been syntax-checked,
but a separate complete fresh-network reproduction
has not been performed.

No production throughput, latency or availability
benchmarks were conducted.
