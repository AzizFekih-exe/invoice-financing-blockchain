'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const InvoiceContract = require('../lib/invoiceContract');

function createContext(
    participantId, role, mspId, ledger = new Map()
) {
    return {
        clientIdentity: {
            getAttributeValue(name) {
                const attrs = { participantId, role };
                return attrs[name] ?? null;
            },

            getMSPID() {
                return mspId;
            }
        },

        stub: {
            createCompositeKey(type, attributes) {
                return '\u0000' +
                    [type, ...attributes].join('\u0000') +
                    '\u0000';
            },

            async getState(key) {
                return ledger.has(key)
                    ? Buffer.from(ledger.get(key))
                    : Buffer.alloc(0);
            },

            async putState(key, value) {
                ledger.set(key, Buffer.from(value));
            },

            getTxID() {
                return 'TEST-TRANSACTION-ID';
            }
        }
    };
}

function supplierContext(ledger = new Map()) {
    return createContext(
        'SUPPLIER-S', 'supplier', 'Org1MSP', ledger
    );
}

const invoiceArgs = [
    'INV-104',
    'BUYER-B',
    '10000000',
    'TND',
    '2026-12-03',
    '2027-02-01'
];

test('UT-01: Retrieve supplier identity', async () => {

    const contract = new InvoiceContract();
    const ctx = supplierContext();

    const result = JSON.parse(
        await contract.GetCallerIdentity(ctx)
    );

    assert.deepEqual(result, {
        participantId: 'SUPPLIER-S',
        role: 'supplier',
        mspId: 'Org1MSP'
    });
});

test('UT-02: Register and read a valid invoice', async () => {

    const contract = new InvoiceContract();
    const ctx = supplierContext();

    const invoice = JSON.parse(
        await contract.RegisterInvoice(ctx, ...invoiceArgs)
    );

    assert.equal(invoice.invoiceId, 'INV-104');
    assert.equal(invoice.supplierId, 'SUPPLIER-S');
    assert.equal(invoice.buyerId, 'BUYER-B');
    assert.equal(invoice.amountMinor, 10000000);
    assert.equal(invoice.confirmationStatus, 'PENDING');
    assert.equal(invoice.financingStatus, 'UNFINANCED');
    assert.equal(invoice.paymentStatus, 'OUTSTANDING');
    assert.equal(invoice.financingRecordId, null);
    assert.equal(invoice.lastAction, 'RegisterInvoice');
    assert.equal(invoice.lastUpdatedBy, 'SUPPLIER-S');

    const stored = JSON.parse(
        await contract.ReadInvoice(
            ctx, 'SUPPLIER-S', 'INV-104'
        )
    );

    assert.deepEqual(stored, invoice);
});

test('UT-03: Reject duplicate invoice registration', async () => {

    const contract = new InvoiceContract();
    const ctx = supplierContext();

    await contract.RegisterInvoice(ctx, ...invoiceArgs);

    await assert.rejects(
        () => contract.RegisterInvoice(ctx, ...invoiceArgs),
        /INVOICE ALREADY EXISTS/
    );
});

test('UT-04: Reject buyer invoice registration', async () => {

    const contract = new InvoiceContract();

    const ctx = createContext(
        'BUYER-B', 'buyer', 'Org2MSP'
    );

    await assert.rejects(
        () => contract.RegisterInvoice(ctx, ...invoiceArgs),
        /ACCESS DENIED/
    );
});

test('UT-05: Reject negative invoice amount', async () => {

    const contract = new InvoiceContract();
    const ctx = supplierContext();

    const args = [...invoiceArgs];
    args[2] = '-10000000';

    await assert.rejects(
        () => contract.RegisterInvoice(ctx, ...args),
        /INVALID INVOICE AMOUNT/
    );
});

test('UT-06: Reject invalid due date', async () => {

    const contract = new InvoiceContract();
    const ctx = supplierContext();

    const args = [...invoiceArgs];
    args[5] = '2027-02-30';

    await assert.rejects(
        () => contract.RegisterInvoice(ctx, ...args),
        /INVALID DATE/
    );
});

test('UT-07: Reject incorrect MSP identity', async () => {

    const contract = new InvoiceContract();

    const ctx = createContext(
        'SUPPLIER-S', 'supplier', 'Org2MSP'
    );

    await assert.rejects(
        () => contract.RegisterInvoice(ctx, ...invoiceArgs),
        /ACCESS DENIED/
    );
});

function buyerContext(ledger = new Map()) {
    return createContext(
        'BUYER-B', 'buyer', 'Org2MSP', ledger
    );
}

function bankAContext(ledger = new Map()) {
    return createContext(
        'BANK-A', 'bank', 'Org1MSP', ledger
    );
}

test('UT-08: Buyer confirms invoice', async () => {

    const contract = new InvoiceContract();
    const ledger = new Map();

    const supplier = supplierContext(ledger);
    const buyer = buyerContext(ledger);

    await contract.RegisterInvoice(
        supplier, ...invoiceArgs
    );

    const result = JSON.parse(
        await contract.ConfirmInvoice(
            buyer, 'SUPPLIER-S', 'INV-104'
        )
    );

    assert.equal(
        result.confirmationStatus, 'CONFIRMED'
    );

    assert.equal(result.financingStatus, 'UNFINANCED');
    assert.equal(result.lastAction, 'ConfirmInvoice');
    assert.equal(result.lastUpdatedBy, 'BUYER-B');

    const stored = JSON.parse(
        await contract.ReadInvoice(
            supplier, 'SUPPLIER-S', 'INV-104'
        )
    );

    assert.deepEqual(stored, result);
});

test('UT-09: Reject supplier confirmation', async () => {

    const contract = new InvoiceContract();
    const supplier = supplierContext();

    await contract.RegisterInvoice(
        supplier, ...invoiceArgs
    );

    await assert.rejects(
        () => contract.ConfirmInvoice(
            supplier, 'SUPPLIER-S', 'INV-104'
        ),
        /ACCESS DENIED/
    );
});

test('UT-10: Reject bank confirmation', async () => {

    const contract = new InvoiceContract();
    const ledger = new Map();

    const supplier = supplierContext(ledger);
    const bank = bankAContext(ledger);

    await contract.RegisterInvoice(
        supplier, ...invoiceArgs
    );

    await assert.rejects(
        () => contract.ConfirmInvoice(
            bank, 'SUPPLIER-S', 'INV-104'
        ),
        /ACCESS DENIED/
    );
});

test('UT-11: Reject repeated confirmation', async () => {

    const contract = new InvoiceContract();
    const ledger = new Map();

    const supplier = supplierContext(ledger);
    const buyer = buyerContext(ledger);

    await contract.RegisterInvoice(
        supplier, ...invoiceArgs
    );

    await contract.ConfirmInvoice(
        buyer, 'SUPPLIER-S', 'INV-104'
    );

    await assert.rejects(
        () => contract.ConfirmInvoice(
            buyer, 'SUPPLIER-S', 'INV-104'
        ),
        /INVOICE IS NOT AWAITING CONFIRMATION/
    );
});

test('UT-12: Buyer disputes invoice', async () => {

    const contract = new InvoiceContract();
    const ledger = new Map();

    const supplier = supplierContext(ledger);
    const buyer = buyerContext(ledger);

    await contract.RegisterInvoice(
        supplier, ...invoiceArgs
    );

    const result = JSON.parse(
        await contract.DisputeInvoice(
            buyer, 'SUPPLIER-S', 'INV-104'
        )
    );

    assert.equal(result.confirmationStatus, 'DISPUTED');
    assert.equal(result.financingStatus, 'UNFINANCED');
    assert.equal(result.lastAction, 'DisputeInvoice');
    assert.equal(result.lastUpdatedBy, 'BUYER-B');

    const stored = JSON.parse(
        await contract.ReadInvoice(
            supplier, 'SUPPLIER-S', 'INV-104'
        )
    );

    assert.deepEqual(stored, result);
});

test('UT-13: Reject disputed invoice confirmation', async () => {

    const contract = new InvoiceContract();
    const ledger = new Map();

    const supplier = supplierContext(ledger);
    const buyer = buyerContext(ledger);

    await contract.RegisterInvoice(
        supplier, ...invoiceArgs
    );

    await contract.DisputeInvoice(
        buyer, 'SUPPLIER-S', 'INV-104'
    );

    await assert.rejects(
        () => contract.ConfirmInvoice(
            buyer, 'SUPPLIER-S', 'INV-104'
        ),
        /INVOICE IS NOT AWAITING CONFIRMATION/
    );
});

test('UT-14: Reject financing of disputed invoice', async () => {

    const contract = new InvoiceContract();
    const ledger = new Map();

    const supplier = supplierContext(ledger);
    const buyer = buyerContext(ledger);

    await contract.RegisterInvoice(
        supplier, ...invoiceArgs
    );

    await contract.DisputeInvoice(
        buyer, 'SUPPLIER-S', 'INV-104'
    );

    await assert.rejects(
        () => contract.RequestFinancing(
            supplier, 'SUPPLIER-S', 'INV-104'
        ),
        /INVOICE MUST BE CONFIRMED BY THE BUYER/
    );

    const stored = JSON.parse(
        await contract.ReadInvoice(
            supplier, 'SUPPLIER-S', 'INV-104'
        )
    );

    assert.equal(stored.confirmationStatus, 'DISPUTED');
    assert.equal(stored.financingStatus, 'UNFINANCED');
    assert.equal(stored.financingRecordId, null);
});

function bankBContext(ledger = new Map()) {
    return createContext(
        'BANK-B', 'bank', 'Org2MSP', ledger
    );
}

async function financingFixture(stage = 'REQUESTED') {

    const contract = new InvoiceContract();
    const ledger = new Map();

    const supplier = supplierContext(ledger);
    const buyer = buyerContext(ledger);
    const bankA = bankAContext(ledger);
    const bankB = bankBContext(ledger);

    bankA.stub.getTxID = () => 'TEST-BANK-A-TX';
    bankB.stub.getTxID = () => 'TEST-BANK-B-TX';

    const target = ['SUPPLIER-S', 'INV-104'];

    await contract.RegisterInvoice(
        supplier, ...invoiceArgs
    );

    if (stage !== 'PENDING') {
        await contract.ConfirmInvoice(
            buyer, ...target
        );
    }

    if (stage === 'REQUESTED') {
        await contract.RequestFinancing(
            supplier, ...target
        );
    }

    async function readInvoice() {
        return JSON.parse(
            await contract.ReadInvoice(
                supplier, ...target
            )
        );
    }

    return {
        contract, ledger, supplier, buyer,
        bankA, bankB, target, readInvoice
    };
}

test('UT-15: Request financing for confirmed invoice', async () => {

    const f = await financingFixture('CONFIRMED');

    const result = JSON.parse(
        await f.contract.RequestFinancing(
            f.supplier, ...f.target
        )
    );

    assert.equal(result.confirmationStatus, 'CONFIRMED');
    assert.equal(result.financingStatus, 'REQUESTED');
    assert.equal(result.financingRecordId, null);
    assert.equal(result.lastAction, 'RequestFinancing');
    assert.equal(result.lastUpdatedBy, 'SUPPLIER-S');

    assert.deepEqual(await f.readInvoice(), result);
});

test('UT-16: Reject unconfirmed invoice financing', async () => {

    const f = await financingFixture('PENDING');

    await assert.rejects(
        () => f.contract.RequestFinancing(
            f.supplier, ...f.target
        ),
        /INVOICE MUST BE CONFIRMED BY THE BUYER/
    );

    assert.equal(
        (await f.readInvoice()).financingStatus,
        'UNFINANCED'
    );
});

test('UT-17: Reject buyer financing request', async () => {

    const f = await financingFixture('CONFIRMED');

    await assert.rejects(
        () => f.contract.RequestFinancing(
            f.buyer, ...f.target
        ),
        /ACCESS DENIED/
    );
});

test('UT-18: Reject repeated financing request', async () => {

    const f = await financingFixture();

    await assert.rejects(
        () => f.contract.RequestFinancing(
            f.supplier, ...f.target
        ),
        /INVOICE IS NOT AVAILABLE FOR FINANCING/
    );
});

test('UT-19: Reject approval without financing request', async () => {

    const f = await financingFixture('CONFIRMED');

    await assert.rejects(
        () => f.contract.ApproveFinancing(
            f.bankA, ...f.target, '9500000'
        ),
        /NO PENDING FINANCING REQUEST/
    );
});

test('UT-20: Bank A approves eligible financing', async () => {

    const f = await financingFixture();

    const result = JSON.parse(
        await f.contract.ApproveFinancing(
            f.bankA, ...f.target, '9500000'
        )
    );

    assert.equal(result.financingStatus, 'APPROVED');
    assert.equal(result.financedBy, 'BANK-A');
    assert.equal(result.advanceAmountMinor, 9500000);
    assert.equal(result.financingRecordId, 'TEST-BANK-A-TX');
    assert.equal(result.disbursementStatus, 'NOT_DISBURSED');
    assert.equal(result.paymentStatus, 'OUTSTANDING');
    assert.equal(result.lastAction, 'ApproveFinancing');
    assert.equal(result.lastUpdatedBy, 'BANK-A');

    assert.deepEqual(await f.readInvoice(), result);
});

test('UT-21: Bank B can approve eligible financing', async () => {

    const f = await financingFixture();

    const result = JSON.parse(
        await f.contract.ApproveFinancing(
            f.bankB, ...f.target, '9500000'
        )
    );

    assert.equal(result.financingStatus, 'APPROVED');
    assert.equal(result.financedBy, 'BANK-B');
    assert.equal(result.financingRecordId, 'TEST-BANK-B-TX');
    assert.equal(result.lastUpdatedBy, 'BANK-B');

    assert.deepEqual(await f.readInvoice(), result);
});

test('UT-22: Prevent double financing and preserve invoice state', async () => {

    const f = await financingFixture();

    await f.contract.ApproveFinancing(
        f.bankA, ...f.target, '9500000'
    );

    const before = await f.readInvoice();

    await assert.rejects(
        () => f.contract.ApproveFinancing(
            f.bankB, ...f.target, '9000000'
        ),
        /DOUBLE FINANCING PREVENTED/
    );

    await assert.rejects(
        () => f.contract.ApproveFinancing(
            f.bankA, ...f.target, '9500000'
        ),
        /DOUBLE FINANCING PREVENTED/
    );

    const after = await f.readInvoice();

    assert.deepEqual(after, before);
    assert.equal(after.financedBy, 'BANK-A');
    assert.equal(after.advanceAmountMinor, 9500000);
    assert.equal(after.financingRecordId, 'TEST-BANK-A-TX');
    assert.equal(after.financingStatus, 'APPROVED');
});

test('UT-23: Reject invalid financing amounts', async () => {

    const f = await financingFixture();

    const before = await f.readInvoice();

    const invalidAmounts = [
        '0',
        '-1000',
        '10000001',
        '9500000.5',
        'invalid',
        '9007199254740992'
    ];

    for (const amount of invalidAmounts) {

        await assert.rejects(
            () => f.contract.ApproveFinancing(
                f.bankA, ...f.target, amount
            ),
            /INVALID FINANCING AMOUNT/
        );

        assert.deepEqual(
            await f.readInvoice(), before
        );
    }
});

test('UT-24: Reject supplier financing approval', async () => {

    const f = await financingFixture();

    await assert.rejects(
        () => f.contract.ApproveFinancing(
            f.supplier, ...f.target, '9500000'
        ),
        /ACCESS DENIED/
    );

    assert.equal(
        (await f.readInvoice()).financingStatus,
        'REQUESTED'
    );
});

async function approvedFixture(stage = 'APPROVED') {

    const f = await financingFixture();

    await f.contract.ApproveFinancing(
        f.bankA, ...f.target, '9500000'
    );

    if (['ACTIVE', 'PAID'].includes(stage)) {
        await f.contract.RecordDisbursement(
            f.bankA, ...f.target
        );
    }

    if (stage === 'PAID') {
        await f.contract.RecordPayment(
            f.buyer, ...f.target, '10000000'
        );
    }

    return f;
}

test('UT-25: Financing bank records disbursement', async () => {

    const f = await approvedFixture();

    const result = JSON.parse(
        await f.contract.RecordDisbursement(
            f.bankA, ...f.target
        )
    );

    assert.equal(result.financingStatus, 'ACTIVE');
    assert.equal(result.disbursementStatus, 'DISBURSED');
    assert.equal(result.paymentStatus, 'OUTSTANDING');
    assert.equal(result.financedBy, 'BANK-A');
    assert.equal(result.advanceAmountMinor, 9500000);
    assert.equal(result.lastAction, 'RecordDisbursement');
    assert.equal(result.lastUpdatedBy, 'BANK-A');

    assert.deepEqual(await f.readInvoice(), result);
});

test('UT-26: Reject disbursement by another bank', async () => {

    const f = await approvedFixture();
    const before = await f.readInvoice();

    await assert.rejects(
        () => f.contract.RecordDisbursement(
            f.bankB, ...f.target
        ),
        /ACCESS DENIED/
    );

    assert.deepEqual(await f.readInvoice(), before);
});

test('UT-27: Reject repeated disbursement', async () => {

    const f = await approvedFixture('ACTIVE');
    const before = await f.readInvoice();

    await assert.rejects(
        () => f.contract.RecordDisbursement(
            f.bankA, ...f.target
        ),
        /FINANCING IS NOT APPROVED/
    );

    assert.deepEqual(await f.readInvoice(), before);
});

test('UT-28: Reject payment before approved funds are disbursed', async () => {

    const f = await approvedFixture();
    const before = await f.readInvoice();

    await assert.rejects(
        () => f.contract.RecordPayment(
            f.buyer, ...f.target, '10000000'
        ),
        /INVALID STATUS FOR PAYMENT/
    );

    assert.deepEqual(await f.readInvoice(), before);
});

test('UT-29: Buyer records full invoice payment', async () => {

    const f = await approvedFixture('ACTIVE');

    const result = JSON.parse(
        await f.contract.RecordPayment(
            f.buyer, ...f.target, '10000000'
        )
    );

    assert.equal(result.paymentStatus, 'PAID');
    assert.equal(result.financingStatus, 'ACTIVE');
    assert.equal(result.disbursementStatus, 'DISBURSED');
    assert.equal(result.lastAction, 'RecordPayment');
    assert.equal(result.lastUpdatedBy, 'BUYER-B');

    assert.deepEqual(await f.readInvoice(), result);

    await assert.rejects(
        () => f.contract.RecordPayment(
            f.buyer, ...f.target, '10000000'
        ),
        /INVOICE ALREADY PAID/
    );

    assert.deepEqual(await f.readInvoice(), result);
});

test('UT-30: Reject partial and invalid payments', async () => {

    const f = await approvedFixture('ACTIVE');
    const before = await f.readInvoice();

    for (const amount of [
        '5000000', '0', '-1000', '10000001'
    ]) {
        await assert.rejects(
            () => f.contract.RecordPayment(
                f.buyer, ...f.target, amount
            ),
            /FULL INVOICE PAYMENT REQUIRED/
        );

        assert.deepEqual(await f.readInvoice(), before);
    }
});

test('UT-31: Reject settlement before repayment', async () => {

    const f = await approvedFixture('ACTIVE');
    const before = await f.readInvoice();

    await assert.rejects(
        () => f.contract.SettleInvoice(
            f.bankA, ...f.target
        ),
        /INVOICE PAYMENT REQUIRED/
    );

    assert.deepEqual(await f.readInvoice(), before);
});

test('UT-32: Reject settlement by another bank', async () => {

    const f = await approvedFixture('PAID');
    const before = await f.readInvoice();

    await assert.rejects(
        () => f.contract.SettleInvoice(
            f.bankB, ...f.target
        ),
        /ACCESS DENIED/
    );

    assert.deepEqual(await f.readInvoice(), before);
});

test('UT-33: Settle invoice and prevent refinancing', async () => {

    const f = await approvedFixture('PAID');

    const result = JSON.parse(
        await f.contract.SettleInvoice(
            f.bankA, ...f.target
        )
    );

    assert.equal(result.financingStatus, 'SETTLED');
    assert.equal(result.paymentStatus, 'PAID');
    assert.equal(result.disbursementStatus, 'DISBURSED');
    assert.equal(result.financedBy, 'BANK-A');
    assert.equal(result.advanceAmountMinor, 9500000);
    assert.equal(result.financingRecordId, 'TEST-BANK-A-TX');
    assert.equal(result.lastAction, 'SettleInvoice');
    assert.equal(result.lastUpdatedBy, 'BANK-A');

    await assert.rejects(
        () => f.contract.ApproveFinancing(
            f.bankB, ...f.target, '9000000'
        ),
        /DOUBLE FINANCING PREVENTED/
    );

    assert.deepEqual(await f.readInvoice(), result);
});

test('UT-34: Paid invoice cannot receive financing', async () => {

    const f = await financingFixture();

    const result = JSON.parse(
        await f.contract.RecordPayment(
            f.buyer, ...f.target, '10000000'
        )
    );

    assert.equal(result.paymentStatus, 'PAID');
    assert.equal(result.financingStatus, 'UNFINANCED');
    assert.equal(result.financingRecordId, null);

    await assert.rejects(
        () => f.contract.RequestFinancing(
            f.supplier, ...f.target
        ),
        /INVOICE IS NOT OUTSTANDING/
    );

    await assert.rejects(
        () => f.contract.ApproveFinancing(
            f.bankA, ...f.target, '9500000'
        ),
        /NO PENDING FINANCING REQUEST/
    );

    assert.deepEqual(await f.readInvoice(), result);
});

test('UT-35: Reject unauthorized payment recording', async () => {

    const f = await approvedFixture('ACTIVE');
    const before = await f.readInvoice();

    await assert.rejects(
        () => f.contract.RecordPayment(
            f.supplier, ...f.target, '10000000'
        ),
        /ACCESS DENIED/
    );

    assert.deepEqual(await f.readInvoice(), before);
});

test('UT-36: Prevent double financing of active invoice', async () => {

    const f = await approvedFixture('ACTIVE');
    const before = await f.readInvoice();

    await assert.rejects(
        () => f.contract.ApproveFinancing(
            f.bankB, ...f.target, '9000000'
        ),
        /DOUBLE FINANCING PREVENTED/
    );

    assert.deepEqual(await f.readInvoice(), before);
});

async function historyFixture() {

    const contract = new InvoiceContract();
    const ledger = new Map();
    const records = [];

    const supplier = supplierContext(ledger);
    const buyer = buyerContext(ledger);
    const bankA = bankAContext(ledger);
    const bankB = bankBContext(ledger);

    const target = ['SUPPLIER-S', 'INV-104'];

    const stats = {
        opened: 0,
        closed: 0
    };

    for (const ctx of [supplier, buyer, bankA, bankB]) {

        ctx.stub.getTxID = () =>
            `HISTORY-TX-${records.length + 1}`;

        const originalPutState =
            ctx.stub.putState.bind(ctx.stub);

        ctx.stub.putState = async (key, value) => {

            const txId = ctx.stub.getTxID();

            await originalPutState(key, value);

            records.push({
                key,
                txId,
                timestamp: {
                    seconds: 1796328000 + records.length,
                    nanos: 0
                },
                isDelete: false,
                value: Buffer.from(value)
            });
        };

        ctx.stub.getHistoryForKey = async (key) => {

            stats.opened++;

            const entries = records
                .filter(record => record.key === key)
                .reverse();

            let position = 0;

            return {
                async next() {
                    if (position >= entries.length) {
                        return { done: true };
                    }

                    return {
                        value: entries[position++],
                        done: false
                    };
                },

                async close() {
                    stats.closed++;
                }
            };
        };
    }

    await contract.RegisterInvoice(
        supplier, ...invoiceArgs
    );

    await contract.ConfirmInvoice(
        buyer, ...target
    );

    await contract.RequestFinancing(
        supplier, ...target
    );

    await contract.ApproveFinancing(
        bankA, ...target, '9500000'
    );

    await contract.RecordDisbursement(
        bankA, ...target
    );

    await contract.RecordPayment(
        buyer, ...target, '10000000'
    );

    await contract.SettleInvoice(
        bankA, ...target
    );

    async function readHistory(ctx = supplier) {
        return JSON.parse(
            await contract.GetInvoiceHistory(
                ctx, ...target
            )
        );
    }

    return {
        contract, ledger, records, stats,
        supplier, buyer, bankA, bankB,
        target, readHistory
    };
}

test('UT-37: Retrieve complete invoice lifecycle history', async () => {

    const f = await historyFixture();
    const history = await f.readHistory();

    assert.equal(history.length, 7);

    const expectedActions = [
        'RegisterInvoice',
        'ConfirmInvoice',
        'RequestFinancing',
        'ApproveFinancing',
        'RecordDisbursement',
        'RecordPayment',
        'SettleInvoice'
    ];

    const expectedActors = [
        'SUPPLIER-S',
        'BUYER-B',
        'SUPPLIER-S',
        'BANK-A',
        'BANK-A',
        'BUYER-B',
        'BANK-A'
    ];

    const chronological = [...history].reverse();

    assert.deepEqual(
        chronological.map(record => record.action),
        expectedActions
    );

    assert.deepEqual(
        chronological.map(record => record.participantId),
        expectedActors
    );

    for (let i = 0; i < chronological.length; i++) {

        const record = chronological[i];

        assert.equal(
            record.transactionId,
            `HISTORY-TX-${i + 1}`
        );

        assert.equal(record.isDeleted, false);
        assert.equal(record.invoice.invoiceId, 'INV-104');

        assert.equal(
            record.timestamp.seconds,
            1796328000 + i
        );

        assert.equal(
            record.invoice.lastUpdatedBy,
            expectedActors[i]
        );
    }

    assert.equal(
        chronological[3].invoice.financingRecordId,
        chronological[3].transactionId
    );

    assert.equal(
        history[0].invoice.financingStatus,
        'SETTLED'
    );

    const current = JSON.parse(
        await f.contract.ReadInvoice(
            f.supplier, ...f.target
        )
    );

    assert.deepEqual(history[0].invoice, current);

    assert.equal(f.stats.opened, 1);
    assert.equal(f.stats.closed, 1);
});

test('UT-38: Rejected financing does not alter history', async () => {

    const f = await historyFixture();

    const before = await f.readHistory();

    await assert.rejects(
        () => f.contract.ApproveFinancing(
            f.bankB, ...f.target, '9000000'
        ),
        /DOUBLE FINANCING PREVENTED/
    );

    const after = await f.readHistory();

    assert.deepEqual(after, before);
    assert.equal(after.length, 7);
    assert.equal(f.records.length, 7);
});

test('UT-39: Authorized participants can read history', async () => {

    const f = await historyFixture();

    const expected = await f.readHistory(f.supplier);

    for (const ctx of [f.buyer, f.bankA, f.bankB]) {
        assert.deepEqual(
            await f.readHistory(ctx), expected
        );
    }

    assert.equal(f.records.length, 7);
    assert.equal(f.stats.opened, 4);
    assert.equal(f.stats.closed, 4);
});

test('UT-40: Reject unrecognized history requester', async () => {

    const f = await historyFixture();

    const unknown = createContext(
        'UNKNOWN', 'bank', 'Org1MSP', f.ledger
    );

    await assert.rejects(
        () => f.contract.GetInvoiceHistory(
            unknown, ...f.target
        ),
        /ACCESS DENIED/
    );

    assert.equal(f.records.length, 7);
    assert.equal(f.stats.opened, 0);
});

test('UT-41: Reject history query for nonexistent invoice', async () => {

    const f = await historyFixture();

    await assert.rejects(
        () => f.contract.GetInvoiceHistory(
            f.supplier, 'SUPPLIER-S', 'INV-999'
        ),
        /INVOICE NOT FOUND/
    );

    assert.equal(f.stats.opened, 0);
});

test('UT-42: Close history iterator when query fails', async () => {

    const f = await historyFixture();

    let closed = false;

    f.supplier.stub.getHistoryForKey = async () => ({
        async next() {
            throw new Error('SIMULATED QUERY FAILURE');
        },

        async close() {
            closed = true;
        }
    });

    await assert.rejects(
        () => f.readHistory(),
        /SIMULATED QUERY FAILURE/
    );

    assert.equal(closed, true);
    assert.equal(f.records.length, 7);
});
