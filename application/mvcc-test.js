'use strict';

const grpc = require('@grpc/grpc-js');

const {
    connect,
    signers
} = require('@hyperledger/fabric-gateway');

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const PROJECT = path.resolve(__dirname, '..');

const NETWORK = path.join(
    PROJECT,
    'fabric-samples',
    'test-network'
);

const EVIDENCE = path.join(PROJECT, 'evidence');

const TARGET = ['SUPPLIER-S', 'INV-107'];

const ORGANIZATIONS = ['Org1MSP', 'Org2MSP'];

const connections = [];

fs.mkdirSync(EVIDENCE, { recursive: true });

function saveEvidence(name, value) {

    fs.writeFileSync(
        path.join(EVIDENCE, `ST-07-${name}.json`),
        JSON.stringify(
            value,
            (_, v) => typeof v === 'bigint'
                ? v.toString()
                : v,
            2
        ) + '\n'
    );
}

function decode(result) {
    return JSON.parse(
        Buffer.from(result).toString('utf8')
    );
}

function connectParticipant(org, username) {

    const domain = `org${org}.example.com`;

    const orgPath = path.join(
        NETWORK,
        'organizations',
        'peerOrganizations',
        domain
    );

    const msp = path.join(
        orgPath,
        'users',
        `${username}@${domain}`,
        'msp'
    );

    const tlsCert = fs.readFileSync(
        path.join(
            orgPath,
            'peers',
            `peer0.${domain}`,
            'tls',
            'ca.crt'
        )
    );

    const certificate = fs.readFileSync(
        path.join(msp, 'signcerts', 'cert.pem')
    );

    const keyDirectory = path.join(
        msp, 'keystore'
    );

    const keys = fs.readdirSync(keyDirectory)
        .filter(name =>
            fs.statSync(
                path.join(keyDirectory, name)
            ).isFile()
        );

    assert.equal(
        keys.length,
        1,
        `Expected exactly one private key for ${username}`
    );

    const privateKey = crypto.createPrivateKey(
        fs.readFileSync(
            path.join(keyDirectory, keys[0])
        )
    );

    const endpoint = org === 1
        ? 'localhost:7051'
        : 'localhost:9051';

    const client = new grpc.Client(
        endpoint,
        grpc.credentials.createSsl(tlsCert),
        {
            'grpc.ssl_target_name_override':
                `peer0.${domain}`
        }
    );

    const gateway = connect({

        client,

        identity: {
            mspId: `Org${org}MSP`,
            credentials: certificate
        },

        signer: signers.newPrivateKeySigner(
            privateKey
        ),

        evaluateOptions: () => ({
            deadline: Date.now() + 15000
        }),

        endorseOptions: () => ({
            deadline: Date.now() + 30000
        }),

        submitOptions: () => ({
            deadline: Date.now() + 30000
        }),

        commitStatusOptions: () => ({
            deadline: Date.now() + 60000
        })
    });

    connections.push({ gateway, client });

    return gateway
        .getNetwork('invoicechannel')
        .getContract('invoice');
}

async function verifyIdentity(
    contract, participantId, role, mspId
) {

    const result = decode(
        await contract.evaluateTransaction(
            'GetCallerIdentity'
        )
    );

    assert.deepEqual(result, {
        participantId,
        role,
        mspId
    });

    console.log('IDENTITY VERIFIED:', result);
}

async function readInvoice(
    contract, target = TARGET
) {

    return decode(
        await contract.evaluateTransaction(
            'ReadInvoice',
            ...target
        )
    );
}

async function readHistory(contract) {

    const result = decode(
        await contract.evaluateTransaction(
            'GetInvoiceHistory',
            ...TARGET
        )
    );

    const history = Array.isArray(result)
        ? result
        : result.history;

    assert.ok(Array.isArray(history));

    return history;
}

async function endorse(
    contract, name, args
) {

    return contract.newProposal(name, {
        arguments: args,
        endorsingOrganizations: ORGANIZATIONS
    }).endorse();
}

async function submitValid(
    contract, name, args
) {

    const transaction = await endorse(
        contract, name, args
    );

    const submitted = await transaction.submit();

    const status = await submitted.getStatus();

    assert.equal(status.code, 0);
    assert.equal(status.successful, true);

    console.log(
        `${name}: VALID | Block ${status.blockNumber}`
    );

    console.log(
        'Transaction ID:', status.transactionId
    );

    return status;
}

async function main() {

    console.log(
        '=== SECURITY TEST ST-07: MVCC CONCURRENCY ==='
    );

    const supplier = connectParticipant(
        1, 'supplierS'
    );

    const buyer = connectParticipant(
        2, 'buyerB'
    );

    const bankA = connectParticipant(
        1, 'bankA'
    );

    const bankB = connectParticipant(
        2, 'bankB'
    );

    console.log(
        '=== VERIFYING ALL PARTICIPANT IDENTITIES ==='
    );

    await verifyIdentity(
        supplier, 'SUPPLIER-S', 'supplier', 'Org1MSP'
    );

    await verifyIdentity(
        buyer, 'BUYER-B', 'buyer', 'Org2MSP'
    );

    await verifyIdentity(
        bankA, 'BANK-A', 'bank', 'Org1MSP'
    );

    await verifyIdentity(
        bankB, 'BANK-B', 'bank', 'Org2MSP'
    );

    console.log(
        '=== PREPARING INVOICE INV-107 ==='
    );

    await submitValid(
        supplier,
        'RegisterInvoice',
        [
            'INV-107',
            'BUYER-B',
            '12000000',
            'TND',
            '2026-12-04',
            '2027-02-01'
        ]
    );

    await submitValid(
        buyer,
        'ConfirmInvoice',
        TARGET
    );

    await submitValid(
        supplier,
        'RequestFinancing',
        TARGET
    );

    console.log(
        '=== VERIFYING SHARED FINANCING BASELINE ==='
    );

    const beforeA = await readInvoice(bankA);
    const beforeB = await readInvoice(bankB);

    assert.deepEqual(beforeA, beforeB);

    assert.equal(
        beforeA.confirmationStatus, 'CONFIRMED'
    );

    assert.equal(
        beforeA.financingStatus, 'REQUESTED'
    );

    assert.equal(
        beforeA.paymentStatus, 'OUTSTANDING'
    );

    assert.equal(beforeA.financedBy, null);
    assert.equal(beforeA.financingRecordId, null);
    assert.equal(beforeA.advanceAmountMinor, null);

    console.log(beforeA);

    const historyBefore = await readHistory(bankA);

    assert.equal(historyBefore.length, 3);

    assert.deepEqual(
        historyBefore,
        await readHistory(bankB)
    );

    saveEvidence('baseline-state', beforeA);

    saveEvidence(
        'baseline-history', historyBefore
    );

    console.log(
        '=== ENDORSING BOTH FINANCING PROPOSALS ==='
    );

    const [transactionA, transactionB] =
        await Promise.all([

            endorse(
                bankA,
                'ApproveFinancing',
                [...TARGET, '11400000']
            ),

            endorse(
                bankB,
                'ApproveFinancing',
                [...TARGET, '10800000']
            )
        ]);

    const txIdA = transactionA.getTransactionId();
    const txIdB = transactionB.getTransactionId();

    assert.notEqual(txIdA, txIdB);

    const simulationA = decode(
        transactionA.getResult()
    );

    const simulationB = decode(
        transactionB.getResult()
    );

    assert.equal(
        simulationA.financedBy, 'BANK-A'
    );

    assert.equal(
        simulationB.financedBy, 'BANK-B'
    );

    assert.equal(
        simulationA.financingStatus, 'APPROVED'
    );

    assert.equal(
        simulationB.financingStatus, 'APPROVED'
    );

    assert.equal(
        simulationA.advanceAmountMinor, 11400000
    );

    assert.equal(
        simulationB.advanceAmountMinor, 10800000
    );

    assert.equal(
        simulationA.financingRecordId, txIdA
    );

    assert.equal(
        simulationB.financingRecordId, txIdB
    );

    console.log('BANK A: ENDORSEMENT SUCCESSFUL');
    console.log('Transaction ID:', txIdA);
    console.log(simulationA);

    console.log('BANK B: ENDORSEMENT SUCCESSFUL');
    console.log('Transaction ID:', txIdB);
    console.log(simulationB);

    saveEvidence('simulation-bank-a', simulationA);
    saveEvidence('simulation-bank-b', simulationB);

    console.log(
        '=== VERIFYING ENDORSEMENT DID NOT UPDATE STATE ==='
    );

    assert.deepEqual(
        await readInvoice(bankA), beforeA
    );

    assert.deepEqual(
        await readInvoice(bankB), beforeA
    );

    assert.deepEqual(
        await readHistory(bankA), historyBefore
    );

    console.log(
        'SUCCESS: Both proposals endorsed before submission.'
    );

    console.log(
        'SUCCESS: Invoice still REQUESTED and unassigned.'
    );

    console.log(
        '=== SUBMITTING BANK A ENDORSED TRANSACTION ==='
    );

    const submittedA = await transactionA.submit();

    const statusA = await submittedA.getStatus();

    saveEvidence('commit-bank-a', statusA);

    console.log('BANK A COMMIT STATUS:', statusA);

    assert.equal(statusA.transactionId, txIdA);
    assert.equal(statusA.code, 0);
    assert.equal(statusA.successful, true);

    console.log('BANK A RESULT: VALID');

    const afterA = await readInvoice(bankA);

    assert.deepEqual(afterA, simulationA);

    const historyAfterA = await readHistory(bankA);

    assert.equal(historyAfterA.length, 4);

    saveEvidence('state-after-bank-a', afterA);

    console.log(
        '=== SUBMITTING BANK B PRE-ENDORSED TRANSACTION ==='
    );

    console.log(
        'Submitting original proposal without re-endorsement.'
    );

    const submittedB = await transactionB.submit();

    const statusB = await submittedB.getStatus();

    saveEvidence('commit-bank-b', statusB);

    console.log('BANK B COMMIT STATUS:', statusB);

    assert.equal(statusB.transactionId, txIdB);
    assert.equal(statusB.successful, false);
    assert.equal(statusB.code, 11);

    console.log(
        'BANK B RESULT: MVCC_READ_CONFLICT (11)'
    );

    console.log(
        '=== VERIFYING FINAL DISTRIBUTED WORLD STATE ==='
    );

    const finalA = await readInvoice(bankA);
    const finalB = await readInvoice(bankB);

    assert.deepEqual(finalA, finalB);
    assert.deepEqual(finalA, afterA);

    assert.equal(finalA.financedBy, 'BANK-A');

    assert.equal(
        finalA.advanceAmountMinor, 11400000
    );

    assert.equal(
        finalA.financingRecordId, txIdA
    );

    assert.equal(
        finalA.financingStatus, 'APPROVED'
    );

    assert.equal(
        finalA.disbursementStatus, 'NOT_DISBURSED'
    );

    assert.equal(
        finalA.paymentStatus, 'OUTSTANDING'
    );

    console.log(finalA);

    console.log(
        'SUCCESS: Only Bank A financing arrangement exists.'
    );

    console.log(
        '=== VERIFYING COMMITTED INVOICE HISTORY ==='
    );

    const finalHistoryA = await readHistory(bankA);
    const finalHistoryB = await readHistory(bankB);

    assert.deepEqual(finalHistoryA, finalHistoryB);

    assert.deepEqual(finalHistoryA, historyAfterA);

    assert.equal(finalHistoryA.length, 4);

    assert.ok(
        JSON.stringify(finalHistoryA).includes(txIdA)
    );

    assert.ok(
        !JSON.stringify(finalHistoryA).includes(txIdB)
    );

    console.log(
        'Historical modifications:', finalHistoryA.length
    );

    console.log(
        'SUCCESS: Invalid transaction did not modify invoice history.'
    );

    console.log(
        '=== VERIFYING PREVIOUS INVOICES ==='
    );

    const previousInvoices = [

        [
            'INV-104',
            'INV-104-final-state.json'
        ],

        [
            'INV-105',
            'ST-05-after-org2.json'
        ],

        [
            'INV-106',
            'ST-06-active-after-ST-06C-org1-state.json'
        ]
    ];

    for (const [id, filename] of previousInvoices) {

        const expected = JSON.parse(
            fs.readFileSync(
                path.join(EVIDENCE, filename),
                'utf8'
            )
        );

        const target = ['SUPPLIER-S', id];

        assert.deepEqual(
            await readInvoice(bankA, target),
            expected
        );

        assert.deepEqual(
            await readInvoice(bankB, target),
            expected
        );

        console.log(
            `SUCCESS: ${id} remains unchanged.`
        );
    }

    saveEvidence('final-state-org1', finalA);
    saveEvidence('final-state-org2', finalB);

    saveEvidence(
        'final-history-org1', finalHistoryA
    );

    saveEvidence(
        'final-history-org2', finalHistoryB
    );

    console.log(
        '=============================================='
    );

    console.log('ST-07 OVERALL RESULT: PASS');

    console.log('BOTH FINANCING PROPOSALS ENDORSED');

    console.log('BANK A: VALID (0)');

    console.log('BANK B: MVCC_READ_CONFLICT (11)');

    console.log('CONCURRENT DOUBLE FINANCING PREVENTED');

    console.log('SINGLE FINANCING ARRANGEMENT PRESERVED');

    console.log('DISTRIBUTED WORLD STATE CONSISTENT');

    console.log(
        '=============================================='
    );
}

main()
    .catch(error => {

        console.error('ST-07 ERROR:', error);

        process.exitCode = 1;
    })
    .finally(() => {

        for (const { gateway, client } of connections) {

            gateway.close();

            client.close();
        }
    });
