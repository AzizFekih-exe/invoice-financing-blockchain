# Blockchain-Based Invoice Financing and Double-Financing Prevention

![Fabric](https://img.shields.io/badge/Hyperledger%20Fabric-2.5.16-2F3134) ![Node.js](https://img.shields.io/badge/Node.js-24.13.1-339933) ![Unit tests](https://img.shields.io/badge/Recorded%20unit%20tests-42%2F42-brightgreen) ![Security tests](https://img.shields.io/badge/Recorded%20security%20groups-7%2F7-brightgreen)

A permissioned Hyperledger Fabric proof of concept for managing invoice financing across organizations, preventing conflicting financing arrangements, and preserving auditable invoice histories. All financial events are simulated.

## Academic information

| Field | Details |
| --- | --- |
| Institution | Tunis Business School, University of Tunis |
| Course | IT 440 Blockchain Development |
| Academic term | Fall 2026 |
| Professor | Dr. Mariam THAALBI |
| Authors | Aymen MSADDAK, Mohamed Aziz FEKIH, Noutayla NEFZAOUI |

## Contents

- [Business problem and solution](#business-problem-and-solution)
- [Architecture](#architecture)
- [Participants and invoice lifecycle](#participants-and-invoice-lifecycle)
- [Smart contract](#smart-contract)
- [Double-financing prevention](#double-financing-prevention)
- [Technology stack](#technology-stack)
- [Repository structure](#repository-structure)
- [Installation and execution](#installation-and-execution)
- [HTTP application](#http-application)
- [Testing and results](#testing-and-results)
- [Key performance indicators](#key-performance-indicators)
- [Security and limitations](#security-and-limitations)

## Business problem and solution

Invoice financing allows suppliers to access cash before invoices become due. When banks maintain separate records, the same receivable can be presented to multiple institutions, resulting in conflicting financing arrangements. Manual verification and reconciliation also complicate traceability.

This project maintains a shared invoice registry with certificate-based business identities, smart contract eligibility rules, lender-specific ownership controls, two-organization endorsement, and peer validation. A Node.js Gateway service exposes the business functions; a local authenticated read-only dashboard displays current records and their history.

The system protects the same registered supplier/invoice key within the network. It does not establish the authenticity of an underlying commercial invoice or detect all off-network financing.

## Architecture

```mermaid
flowchart TD
    UI[Browser dashboard] --> HTTP[Read-only HTTP server]
    HTTP --> AUTH[Bearer token authentication]
    AUTH --> SVC[Invoice business service]
    CLI[Live test scripts] --> SVC
    SVC --> GW[Fabric Gateway client]
    GW --> P1[Org1 peer]
    GW --> P2[Org2 peer]
    P1 --> C1[Invoice chaincode]
    P2 --> C2[Invoice chaincode]
    P1 --> L1[(Org1 ledger and world state)]
    P2 --> L2[(Org2 ledger and world state)]
    O[Ordering service] --> P1
    O --> P2
    CA1[Org1 CA] -. Issues identities .-> GW
    CA2[Org2 CA] -. Issues identities .-> GW
```

| Network parameter | Value |
| --- | --- |
| Channel | `invoicechannel` |
| Chaincode name | `invoice` |
| Version / sequence | 1.0 / 1 |
| Endorsement policy | `AND('Org1MSP.peer','Org2MSP.peer')` |
| Peer endpoints | `localhost:7051`, `localhost:9051` |
| Orderer | `localhost:7050` |
| HTTP dashboard | `127.0.0.1:3000` (default) |
| Initialization transaction | Not required |

Both organizations must endorse business writes. Ordering and peer validation are distinct from endorsement. Only valid transactions update world state. The two peer organizations model the consortium; the four client identities are not four independent blockchain organizations.

See [network configuration](deployment/network-config.json) and [historical package identifier](deployment/package-id.txt). A fresh package may have a different identifier.

## Participants and invoice lifecycle

| Participant | Enrollment ID | MSP | Responsibility |
| --- | --- | --- | --- |
| SUPPLIER-S | supplierS | Org1MSP | Register invoices and request financing |
| BUYER-B | buyerB | Org2MSP | Confirm or dispute invoices; record payment |
| BANK-A | bankA | Org1MSP | Approve, disburse and settle its financing |
| BANK-B | bankB | Org2MSP | Approve, disburse and settle its financing |

```mermaid
flowchart TD
    A[Register invoice] --> B[Pending confirmation]
    B -->|Confirm| C[Confirmed]
    B -->|Dispute| X[Disputed: financing blocked]
    C --> D[Request financing]
    D --> E[Approved]
    E --> F[Record disbursement]
    F --> G[Active financing]
    G --> H[Record full payment]
    H --> I[Settled]
    E -. Conflicting approval .-> R[Rejected]
    G -. Conflicting approval .-> R
    I -. Refinancing attempt .-> R
```

The invoice asset is keyed by supplier ID and invoice ID. It maintains independent confirmation, financing, disbursement and payment statuses. Monetary amounts are represented as integer minor units: 1 TND = 1,000 millimes. The original financing record and lender are retained after settlement.

See the [invoice example](models/invoice-example.json) and [business rules](models/business-rules.md).

## Smart contract

| Function | Purpose / authorization |
| --- | --- |
| `GetCallerIdentity` | Retrieve certificate-derived identity |
| `RegisterInvoice` | Supplier registers a unique invoice |
| `ConfirmInvoice` | Assigned buyer confirms invoice |
| `DisputeInvoice` | Assigned buyer disputes invoice |
| `RequestFinancing` | Supplier requests eligible financing |
| `ApproveFinancing` | Bank approves a single eligible arrangement |
| `RecordDisbursement` | Assigned lender records disbursement |
| `RecordPayment` | Assigned buyer records full payment |
| `SettleInvoice` | Assigned lender settles financing |
| `ReadInvoice` | Authorized participant reads world state |
| `GetInvoiceHistory` | Authorized participant retrieves valid modifications |

Implementation: [invoiceContract.js](chaincode/lib/invoiceContract.js), [authorization.js](chaincode/lib/authorization.js), [entry point](chaincode/index.js), [42 unit tests](chaincode/test/invoiceContract.test.js).

## Double-financing prevention

### Smart contract eligibility checks

A conflicting approval is rejected if the invoice already has a financing arrangement. The tested APPROVED, ACTIVE and SETTLED states remain protected. Role checks, buyer confirmation and lender ownership are enforced by the contract rather than the interface.

### Multi-Version Concurrency Control (MVCC)

Endorsement alone does not guarantee a transaction will be valid. Two competing proposals can be endorsed against the same invoice version. Once the first approval commits, the second proposal's read version is stale.

```mermaid
sequenceDiagram
    participant A as Bank A
    participant B as Bank B
    participant E as Endorsing peers
    participant O as Ordering service
    participant V as Peer validation
    A->>E: Propose approval
    B->>E: Propose competing approval
    E-->>A: Endorsed against version 22,0
    E-->>B: Endorsed against version 22,0
    A->>O: Submit endorsed approval
    O->>V: Block 23
    V-->>A: VALID (0)
    B->>O: Submit original endorsed approval
    O->>V: Block 24
    V-->>B: MVCC_READ_CONFLICT (11)
    Note over V: Only Bank A updates world state
```

The ST-07 experiment independently verified both blocks on both organizations. The invalid transaction remains in the blockchain but does not modify world state or the invoice's valid modification history. See [MVCC evidence](evidence/ST-07-block-verification.json).

## Technology stack

| Component | Verified development version |
| --- | --- |
| Hyperledger Fabric | 2.5.16 |
| Fabric CA | 1.5.17 |
| Fabric Contract API / Shim | 2.5.8 / 2.5.8 |
| Fabric Gateway SDK | 1.8.0 |
| gRPC | 1.14.7 |
| Node.js / npm | 24.13.1 / 11.8.0 |
| Docker / Compose | 28.5.1 / 2.40.3 |
| Frontend | HTML, CSS, JavaScript |
| Backend | Native Node.js HTTP server |
| Environment | Ubuntu under WSL 2 |

## Repository structure

```text
invoice-financing-blockchain/
├── application/
│   ├── gateway.js
│   ├── gateway-test.js
│   ├── httpAuth.js
│   ├── invoiceService.js
│   ├── invoiceService-test.js
│   ├── mvcc-test.js
│   ├── server.js
│   ├── package.json
│   ├── package-lock.json
│   └── public/index.html
├── chaincode/
│   ├── index.js
│   ├── lib/authorization.js
│   ├── lib/invoiceContract.js
│   ├── test/invoiceContract.test.js
│   ├── package.json
│   └── package-lock.json
├── deployment/             # Configuration and deployment guide
├── docs/TESTING.md          # Test instructions and preconditions
├── evidence/               # Sanitized summaries, test log, checksums
├── models/                 # Business rules and example asset
├── scripts/
│   ├── setup-network.sh
│   ├── enroll-participants.sh
│   ├── generate-http-tokens.js
│   └── start-application.sh
├── .gitignore
├── SECURITY.md
└── README.md
```

## Installation and execution

### Run the unit tests (no blockchain needed)

Clone the repository using GitHub's Code menu, then from its root run:

```bash
cd chaincode
npm ci
npm test
cd ..
```

Expected result: 42 tests, 42 passed, zero failed. Node.js 20 or newer is required by the chaincode package; the recorded environment is Node.js 24.13.1.

### Deploy a fresh demonstration network

Read the [deployment guide](deployment/README.md) first. Use a dedicated environment with Docker, Compose, Git, curl, jq, OpenSSL, and the versions of Fabric and Fabric CA listed above. Install the Fabric binaries, samples and images inside the repository root using the official [Fabric installation documentation](https://hyperledger-fabric.readthedocs.io/en/release-2.5/install.html).

The Gateway expects `fabric-samples/test-network` relative to the repository root. Generated network files and credentials are deliberately excluded from Git.

On a fresh dedicated environment only:

```bash
bash scripts/setup-network.sh
bash scripts/enroll-participants.sh
```

The setup script creates the channel and deploys the contract. Enrollment generates four business identities with the required `role` and `participantId` certificate attributes. Do not reset a preserved network simply to run these scripts.

### Launch the dashboard

Generate local tokens if they do not already exist:

```bash
node scripts/generate-http-tokens.js
```

Then launch the application from the repository root:

```bash
bash scripts/start-application.sh
```

Open `http://127.0.0.1:3000` locally. Enter the appropriate locally generated participant token. Cross-bank comparison requires both banks' tokens. The credential file is located at `~/.config/invoice-financing/http-tokens.json`; it must remain private.

A fresh network does not contain the original experimental invoices. The provided live test scripts have specific invoice preconditions; see [testing guide](docs/TESTING.md). Do not blindly run fixed-ID state-changing tests on the preserved experimental ledger.

**Verification boundary:** the newly prepared deployment scripts have passed syntax checks but have not been independently executed end-to-end on a fresh network.

## HTTP application

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Application health |
| GET | `/api/identity` | Authenticated participant identity |
| GET | `/api/invoice` | Invoice state |
| GET | `/api/history` | Valid invoice modification history |

Protected endpoints require bearer tokens. The dashboard supports invoice state inspection, financing status, provenance and cross-bank comparison. There are no public HTTP write endpoints. State-changing operations reside in the business service and chaincode.

The current server and frontend incorporate subsequent HTTP authentication enhancements. The original HTTP test campaign predates those changes.

## Testing and results

### Live security scenarios (historical)

| Test | Scenario | Result |
| --- | --- | --- |
| ST-01 | Settled invoice refinancing | PASS |
| ST-02 | Duplicate invoice registration | PASS |
| ST-03 | Unauthorized participant operations | PASS |
| ST-04 | Unconfirmed invoice financing | PASS |
| ST-05 | Disputed invoice financing | PASS |
| ST-06 | Approved/active financing and lender ownership | PASS |
| ST-07 | Competing endorsed approvals | PASS |

### Consolidated results

| Measure | Result |
| --- | ---: |
| Smart contract unit tests, repeated on submission source | 42/42 |
| Phase 9 prohibited operations prevented | 14/14 |
| Phase 10 additional prohibited operations prevented | 3/3 |
| Valid business transactions (historical) | 27 |
| Endorsement-stage rejections (historical) | 16 |
| MVCC-invalidated transactions (historical) | 1 |
| Final verified invoices (historical) | 6 |
| Final verified ledger height (historical) | 34 |

The observed height is reconciled as 6 deployment baseline blocks + 27 valid business transaction blocks + 1 invalid transaction block = 34. This is specific to the experiment; Fabric can batch multiple transactions into a block.

### Final historical invoice inventory

| Invoice | Face value (TND) | Advance (TND) | Financing status | Bank | History entries |
| --- | ---: | ---: | --- | --- | ---: |
| INV-104 | 10,000 | 9,500 | SETTLED | BANK-A | 7 |
| INV-105 | 5,000 | — | UNFINANCED | None | 2 |
| INV-106 | 8,000 | 7,600 | ACTIVE | BANK-A | 5 |
| INV-107 | 12,000 | 11,400 | APPROVED | BANK-A | 4 |
| INV-108 | 6,000 | 5,700 | SETTLED | BANK-B | 7 |
| INV-109 | 4,000 | — | UNFINANCED | None | 2 |

INV-105 and INV-109 are disputed. No real funds were transferred.

### Evidence integrity

```bash
(cd evidence && sha256sum -c SHA256SUMS)
```

The [experimental evidence guide](evidence/README.md) describes the sanitized summaries and version correspondence. Checksums verify file integrity, not independent proof of the underlying historical experiments.

## Key performance indicators

The primary KPI is the percentage of tested double-financing attempts successfully prevented: **DFPR = prevented attempts / total tested attempts × 100**.

| KPI | Target | Observed |
| --- | --- | --- |
| Double-financing prevention | 100% | 5/5 (100%) |
| Prohibited operations prevented | 100% | 17/17 (100%) |
| Duplicate invoice prevention | 100% | 1/1 (100%) |
| Concurrent conflict detection | 100% | 1/1 (100%) |
| Smart contract unit tests | 100% | 42/42 (100%) |
| Live security groups | 100% | 7/7 (100%) |
| Business function coverage | 100% | 11/11 (100%) |
| Participant identity verification | 100% | 4/4 (100%) |
| Cross-organization invoice consistency | 100% | 6/6 (100%) |
| Original HTTP API test success | 100% | 34/34 (100%) |
| New blocks during original dashboard verification | 0 | 0 |

These rates describe controlled test scenarios, not universal security guarantees. The unit tests were repeated against the submitted chaincode.

## Security and limitations

The project enforces certificate-derived participant identities, role and ownership checks, financing eligibility, MVCC validation, TLS connections to peers and local bearer-token authentication. The HTTP server is bound to localhost. See [Security Policy](SECURITY.md).


The prototype is not a production banking system. It does not independently validate underlying commercial invoices, detect all alternative-ID fraud or off-network financing, transfer real money, support partial repayments, or demonstrate multi-orderer fault tolerance. Production identity management, confidentiality controls, governance and resilient infrastructure would require additional work. Throughput, latency, cost reduction, financial loss reduction and sustained availability were not benchmarked.

## References

- [Hyperledger Fabric documentation](https://hyperledger-fabric.readthedocs.io/)
- [Hyperledger Fabric CA documentation](https://hyperledger-fabric-ca.readthedocs.io/)
- [Fabric Gateway Node.js SDK](https://hyperledger.github.io/fabric-gateway/)
- [Fabric samples](https://github.com/hyperledger/fabric-samples)
- IT 440 Blockchain Development course materials.

---

Tunis Business School — IT 440 Blockchain Development — Academic year 2026–2027.
