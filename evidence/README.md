# Experimental Evidence

This directory contains verification results for the
Blockchain-Based Invoice Financing and Double-Financing
Prevention System.

## Evidence inventory

| File | Description |
| --- | --- |
| submission-unit-tests.log | Fresh execution of all 42 submitted smart contract unit tests |
| security-summary.json | Consolidated Phase 9 security verification |
| ST-07-block-verification.json | Independent MVCC validation across both organizations |
| service-test-summary.json | Live business service integration results |
| http-api-summary.json | Original read-only HTTP API verification |
| dashboard-ledger-summary.json | Final dashboard ledger integrity verification |

## Consolidated results

| Indicator | Observed result |
| --- | --- |
| Smart contract unit tests | 42/42 passed |
| Security test groups | 7/7 passed |
| Phase 9 prohibited operations prevented | 14/14 |
| Additional business service rejections | 3/3 |
| Total prohibited operations prevented | 17/17 |
| Business service functions exercised | 11/11 |
| Original HTTP API verification | 34/34 requests |
| Valid business transactions | 27 |
| MVCC-invalidated transactions | 1 |
| Final verified blockchain height | 34 |
| New blocks created during dashboard verification | 0 |

## Concurrent financing experiment

Both banks obtained endorsements for competing
financing proposals against invoice INV-107.

Both proposals read invoice version (22, 0).

Bank A's transaction was validated in block 23
with validation code 0 (VALID).

Bank B's transaction was invalidated in block 24
with validation code 11 (MVCC_READ_CONFLICT).

The invalid transaction remained recorded in
the blockchain but did not update the invoice
world state.

Only one financing arrangement was preserved.

## Version correspondence

The submitted smart contract source is identical
to the original verified implementation.

The 42 unit tests were independently repeated
against an isolated copy of the submission source.

The HTTP server and dashboard received subsequent
authentication enhancements.

Therefore, the historical 34 HTTP API tests and
dashboard results describe the original verified
read-only application, before those enhancements.

The authentication module was subsequently checked
for compatibility with the local token generator.

## Evidence sanitization

The JSON summaries contain explicitly selected
experimental fields derived from the original
local verification files.

They are sanitized summaries rather than complete
byte-for-byte copies of the original evidence.

Private keys, credentials, enrollment secrets,
raw network configuration and separate audit
materials are intentionally excluded.

## Experimental limitations

These results describe controlled academic tests.

They do not establish production-level security,
transaction throughput, sustained availability
or real-world financial loss reduction.

All financial operations are simulated.
