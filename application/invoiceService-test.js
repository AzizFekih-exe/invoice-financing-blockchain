'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const service = require('./invoiceService');

const EVIDENCE = path.resolve(
    __dirname, '../evidence'
);

const S = 'SUPPLIER-S';
const B = 'BUYER-B';
const A = 'BANK-A';
const BANKB = 'BANK-B';

const validTransactions = [];
const rejectedTransactions = [];

function save(name, data) {

    fs.writeFileSync(
        path.join(EVIDENCE, name),
        JSON.stringify(data, null, 2) + '\n'
    );
}

function errorDetails(error) {

    const messages = [];

    while (error) {

        messages.push(error.message || '');

        if (Array.isArray(error.details)) {

            for (const detail of error.details) {

                messages.push(
                    typeof detail === 'string'
                        ? detail
                        : detail.message || ''
                );
            }
        }

        error = error.cause;
    }

    return messages.join('\n');
}

async function verifyAbsent(invoiceId) {

    let failure;

    try {

        await service.readInvoice(
            S, S, invoiceId
        );

    } catch (error) {

        failure = error;
    }

    assert.ok(
        failure,
        invoiceId + ' already exists. Do not rerun.'
    );

    assert.match(
        errorDetails(failure),
        /INVOICE NOT FOUND/i
    );

    console.log(
        'SUCCESS: ' + invoiceId +
        ' available for registration.'
    );
}

async function execute(name, action, expected) {

    console.log('\n=== ' + name + ' ===');

    const result = await action();

    assert.equal(result.successful, true);
    assert.equal(result.validationCode, 0);

    assert.match(
        result.transactionId,
        /^[a-f0-9]{64}$/i
    );

    for (const [key, value] of
        Object.entries(expected)) {

        assert.deepEqual(
            result.invoice[key],
            value,
            'Unexpected field: ' + key
        );
    }

    validTransactions.push({
        operation: name,
        ...result
    });

    console.log('Validation: VALID (0)');
    console.log(
        'Block number: ' + result.blockNumber
    );
    console.log(
        'Transaction ID: ' + result.transactionId
    );

    console.log(
        JSON.stringify(result.invoice, null, 2)
    );

    console.log('SUCCESS: ' + name);

    return result.invoice;
}

async function reject(name, action, pattern) {

    console.log('\n=== ' + name + ' ===');

    let failure;

    try {

        await action();

    } catch (error) {

        failure = error;
    }

    assert.ok(
        failure,
        'ERROR: Prohibited transaction succeeded.'
    );

    assert.equal(
        failure.stage,
        'ENDORSEMENT'
    );

    const details = errorDetails(failure);

    assert.match(details, pattern);

    rejectedTransactions.push({
        operation: name,
        stage: failure.stage,
        transactionId: failure.transactionId,
        reason: details
    });

    console.log(details);
    console.log(
        'SUCCESS: Expected rejection verified.'
    );
}

async function snapshot(invoiceId) {

    const stateA =
        await service.readInvoice(
            A, S, invoiceId
        );

    const stateB =
        await service.readInvoice(
            BANKB, S, invoiceId
        );

    const historyA =
        await service.getInvoiceHistory(
            A, S, invoiceId
        );

    const historyB =
        await service.getInvoiceHistory(
            BANKB, S, invoiceId
        );

    assert.deepEqual(stateA, stateB);
    assert.deepEqual(historyA, historyB);

    return {
        state: stateA,
        history: historyA
    };
}

function historyCount(history) {

    if (Array.isArray(history)) {

        return history.length;
    }

    const arrays = Object.values(history)
        .filter(Array.isArray);

    assert.equal(
        arrays.length, 1,
        'Unexpected history structure.'
    );

    return arrays[0].length;
}

async function main() {

    console.log(
        '=== LIVE BUSINESS SERVICE TEST ==='
    );

    const identities = [
        [S, 'supplier', 'Org1MSP'],
        [B, 'buyer', 'Org2MSP'],
        [A, 'bank', 'Org1MSP'],
        [BANKB, 'bank', 'Org2MSP']
    ];

    for (const [id, role, mspId] of identities) {

        assert.deepEqual(
            await service.getCallerIdentity(id),
            { participantId: id, role, mspId }
        );

        console.log('IDENTITY VERIFIED: ' + id);
    }

    await verifyAbsent('INV-108');
    await verifyAbsent('INV-109');

    console.log(
        '\n=== PRESERVING PREVIOUS TEST INVOICES ==='
    );

    const originals = {};

    for (const id of [
        'INV-104',
        'INV-105',
        'INV-106',
        'INV-107'
    ]) {

        originals[id] = await snapshot(id);

        console.log('BASELINE CAPTURED: ' + id);
    }

    save(
        'service-original-invoices-before.json',
        originals
    );

    await execute(
        'RegisterInvoice',
        () => service.registerInvoice(
            S, 'INV-108', B,
            6000000, 'TND',
            '2026-12-04', '2027-02-01'
        ),
        {
            invoiceId: 'INV-108',
            amountMinor: 6000000,
            confirmationStatus: 'PENDING',
            financingStatus: 'UNFINANCED',
            lastUpdatedBy: S
        }
    );

    await execute(
        'ConfirmInvoice',
        () => service.confirmInvoice(
            B, S, 'INV-108'
        ),
        {
            confirmationStatus: 'CONFIRMED',
            financingStatus: 'UNFINANCED',
            lastUpdatedBy: B
        }
    );

    await execute(
        'RequestFinancing',
        () => service.requestFinancing(
            S, S, 'INV-108'
        ),
        {
            financingStatus: 'REQUESTED',
            financedBy: null,
            lastUpdatedBy: S
        }
    );

    const approved = await execute(
        'ApproveFinancing',
        () => service.approveFinancing(
            BANKB, S, 'INV-108', 5700000
        ),
        {
            financingStatus: 'APPROVED',
            financedBy: BANKB,
            advanceAmountMinor: 5700000,
            lastUpdatedBy: BANKB
        }
    );

    assert.equal(
        approved.financingRecordId,
        validTransactions[3].transactionId
    );

    const approvedBaseline =
        await snapshot('INV-108');

    await reject(
        'Bank A attempts double financing',
        () => service.approveFinancing(
            A, S, 'INV-108', 5400000
        ),
        /DOUBLE FINANCING PREVENTED/i
    );

    assert.deepEqual(
        await snapshot('INV-108'),
        approvedBaseline
    );

    console.log(
        'SUCCESS: Bank B financing preserved.'
    );

    await execute(
        'RecordDisbursement',
        () => service.recordDisbursement(
            BANKB, S, 'INV-108'
        ),
        {
            financingStatus: 'ACTIVE',
            disbursementStatus: 'DISBURSED',
            financedBy: BANKB,
            lastUpdatedBy: BANKB
        }
    );

    await execute(
        'RecordPayment',
        () => service.recordPayment(
            B, S, 'INV-108', 6000000
        ),
        {
            financingStatus: 'ACTIVE',
            paymentStatus: 'PAID',
            lastUpdatedBy: B
        }
    );

    await execute(
        'SettleInvoice',
        () => service.settleInvoice(
            BANKB, S, 'INV-108'
        ),
        {
            confirmationStatus: 'CONFIRMED',
            financingStatus: 'SETTLED',
            paymentStatus: 'PAID',
            disbursementStatus: 'DISBURSED',
            financedBy: BANKB,
            advanceAmountMinor: 5700000,
            financingRecordId:
                approved.financingRecordId,
            lastUpdatedBy: BANKB
        }
    );

    const settled = await snapshot('INV-108');

    assert.equal(
        historyCount(settled.history), 7
    );

    console.log(
        'SUCCESS: Complete seven-step lifecycle verified.'
    );

    await execute(
        'RegisterInvoice - dispute scenario',
        () => service.registerInvoice(
            S, 'INV-109', B,
            4000000, 'TND',
            '2026-12-04', '2027-02-01'
        ),
        {
            invoiceId: 'INV-109',
            confirmationStatus: 'PENDING',
            financingStatus: 'UNFINANCED'
        }
    );

    await execute(
        'DisputeInvoice',
        () => service.disputeInvoice(
            B, S, 'INV-109'
        ),
        {
            confirmationStatus: 'DISPUTED',
            financingStatus: 'UNFINANCED',
            financedBy: null,
            lastUpdatedBy: B
        }
    );

    const disputed = await snapshot('INV-109');

    await reject(
        'Financing request for disputed invoice',
        () => service.requestFinancing(
            S, S, 'INV-109'
        ),
        /INVOICE MUST BE CONFIRMED/i
    );

    await reject(
        'Bank approval of disputed invoice',
        () => service.approveFinancing(
            BANKB, S, 'INV-109', 3600000
        ),
        /INVOICE IS NOT CONFIRMED/i
    );

    assert.deepEqual(
        await snapshot('INV-109'),
        disputed
    );

    assert.equal(
        historyCount(disputed.history), 2
    );

    assert.equal(
        disputed.state.financingRecordId,
        null
    );

    console.log(
        '\n=== VERIFYING ORIGINAL INVOICES ==='
    );

    const originalsAfter = {};

    for (const id of Object.keys(originals)) {

        originalsAfter[id] = await snapshot(id);

        assert.deepEqual(
            originalsAfter[id],
            originals[id]
        );

        console.log(
            'SUCCESS: ' + id + ' unchanged.'
        );
    }

    assert.deepEqual(
        await snapshot('INV-108'),
        settled
    );

    assert.equal(validTransactions.length, 9);
    assert.equal(rejectedTransactions.length, 3);

    assert.equal(
        new Set(
            validTransactions.map(
                tx => tx.transactionId
            )
        ).size,
        9
    );

    save(
        'service-original-invoices-after.json',
        originalsAfter
    );

    save('service-INV-108.json', settled);
    save('service-INV-109.json', disputed);

    save(
        'service-valid-transactions.json',
        validTransactions
    );

    save(
        'service-rejected-transactions.json',
        rejectedTransactions
    );

    save(
        'service-test-summary.json',
        {
            result: 'PASS',
            identitiesVerified: 4,
            validTransactions: 9,
            rejectedTransactions: 3,
            originalInvoicesPreserved: 4,
            settledInvoice: 'INV-108',
            financingBank: BANKB,
            disputedInvoice: 'INV-109'
        }
    );

    console.log(
        '\n========================================'
    );
    console.log('STEP 10.3.2 RESULT: PASS');
    console.log('PARTICIPANT IDENTITIES: 4/4');
    console.log('VALID BUSINESS TRANSACTIONS: 9/9');
    console.log('PROHIBITED TRANSACTIONS REJECTED: 3/3');
    console.log('INV-108 SETTLED BY BANK B');
    console.log('INV-109 DISPUTED AND UNFINANCED');
    console.log('ORIGINAL INVOICES PRESERVED: 4/4');
    console.log('DISTRIBUTED STATE CONSISTENCY VERIFIED');
    console.log('ALL 11 BUSINESS FUNCTIONS EXERCISED');
    console.log(
        '========================================'
    );
}

main().catch(error => {

    console.error('TEST FAILED:', error);
    process.exitCode = 1;
});
