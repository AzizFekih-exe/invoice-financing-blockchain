'use strict';

const assert = require('node:assert/strict');

const {
    connectParticipant,
    decodeResult
} = require('./gateway');

const EXPECTED = [
    ['SUPPLIER-S', 'supplier', 'Org1MSP'],
    ['BUYER-B', 'buyer', 'Org2MSP'],
    ['BANK-A', 'bank', 'Org1MSP'],
    ['BANK-B', 'bank', 'Org2MSP']
];

async function main() {

    const records = [];

    console.log(
        '=== LIVE FABRIC GATEWAY VERIFICATION ==='
    );

    for (const [id, role, mspId] of EXPECTED) {

        console.log(
            '\n=== PARTICIPANT: ' + id + ' ==='
        );

        const connection = connectParticipant(id);

        try {

            const identity = decodeResult(
                await connection.contract.evaluateTransaction(
                    'GetCallerIdentity'
                )
            );

            assert.deepEqual(identity, {
                participantId: id,
                role,
                mspId
            });

            console.log(
                JSON.stringify(identity, null, 2)
            );

            console.log(
                'SUCCESS: Certificate identity verified.'
            );

            const invoice = decodeResult(
                await connection.contract.evaluateTransaction(
                    'ReadInvoice',
                    'SUPPLIER-S',
                    'INV-104'
                )
            );

            assert.equal(
                invoice.invoiceId, 'INV-104'
            );

            assert.equal(
                invoice.supplierId, 'SUPPLIER-S'
            );

            assert.equal(
                invoice.buyerId, 'BUYER-B'
            );

            assert.equal(
                invoice.confirmationStatus, 'CONFIRMED'
            );

            assert.equal(
                invoice.financingStatus, 'SETTLED'
            );

            assert.equal(
                invoice.paymentStatus, 'PAID'
            );

            assert.equal(
                invoice.financedBy, 'BANK-A'
            );

            assert.equal(
                invoice.amountMinor, 10000000
            );

            assert.equal(
                invoice.advanceAmountMinor, 9500000
            );

            assert.equal(
                invoice.disbursementStatus, 'DISBURSED'
            );

            assert.ok(invoice.financingRecordId);

            records.push(invoice);

            console.log(
                'SUCCESS: INV-104 retrieved and verified.'
            );

        } finally {

            connection.close();

            console.log(
                'SUCCESS: Gateway connection closed.'
            );
        }
    }

    console.log(
        '\n=== CROSS-ORGANIZATIONAL CONSISTENCY ==='
    );

    for (const record of records) {
        assert.deepEqual(record, records[0]);
    }

    console.log(
        'SUCCESS: All four participants retrieved identical invoice records.'
    );

    console.log(
        JSON.stringify(records[0], null, 2)
    );

    console.log(
        '\n=== UNKNOWN PARTICIPANT REJECTION ==='
    );

    assert.throws(
        () => connectParticipant('UNKNOWN-USER'),
        /UNKNOWN PARTICIPANT/
    );

    console.log(
        'SUCCESS: Unknown participant rejected.'
    );

    console.log(
        '\n========================================'
    );
    console.log('STEP 10.2.2 RESULT: PASS');
    console.log('LIVE GATEWAY CONNECTIONS: 4/4');
    console.log('PARTICIPANT IDENTITIES VERIFIED: 4/4');
    console.log('INVOICE QUERIES VERIFIED: 4/4');
    console.log('CROSS-ORGANIZATIONAL CONSISTENCY VERIFIED');
    console.log('UNKNOWN PARTICIPANT REJECTED');
    console.log('========================================');
}

main().catch(error => {
    console.error('GATEWAY TEST FAILED:', error);
    process.exitCode = 1;
});
