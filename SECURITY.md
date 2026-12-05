# Security Policy

## Project Scope

This repository contains an academic Hyperledger Fabric
invoice financing proof of concept.

It is not intended for production banking operations
or the processing of real financial transactions.

## Implemented Security Controls

The prototype implements:

- Certificate-based business identities.
- Role-based smart contract authorization.
- Participant-specific ownership enforcement.
- Duplicate invoice registration prevention.
- Invoice financing eligibility checks.
- Double-financing prevention.
- MVCC transaction conflict detection.
- TLS-protected Fabric connections.
- HTTP bearer token authentication.
- Timing-safe authentication token comparisons.
- Restricted credential file permissions.
- Localhost-only HTTP access.

## Credential Handling

Never commit:

- Fabric enrollment secrets.
- MSP private signing keys.
- Generated Fabric organization directories.
- HTTP authentication tokens.
- Environment files containing secrets.
- Certificate authority databases.
- Unreviewed credential-bearing logs.

HTTP authentication credentials are stored locally at:

    ~/.config/invoice-financing/http-tokens.json

Generate independent credentials using:

    node scripts/generate-http-tokens.js

The file must have restricted permissions.

The provided generator uses permission mode 600
and refuses to overwrite existing credentials.

## Experimental Evidence

The evidence directory contains sanitized summaries
of controlled academic experiments.

Historical test results must not be interpreted as a
guarantee of production security.

The submitted chaincode was independently unit-tested,
with all 42 tests passing.

Historical HTTP verification predates the subsequent
application authentication enhancement.

## Known Security Boundaries

The prototype does not independently verify the
authenticity of external invoices or detect financing
outside the participating network.

It does not detect every possible fraudulent invoice
registered under a different identifier.

The local token authentication mechanism is intended
for demonstration use.

Production deployment would require comprehensive
identity management, access control, credential rotation,
private data protection, governance, infrastructure
resilience and independent security assessment.

## Reporting Security Concerns

Security concerns should be reported privately to the
project team through the institution's appropriate
communication channels.

Do not publish actual private keys, enrollment secrets,
authentication tokens or sensitive configuration data
in public GitHub issues.

The separate academic security auditing assignment
is not included in this project repository.
