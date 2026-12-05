'use strict';

const { Contract } = require('fabric-contract-api');

const {
    getIdentity,
    requireRole,
    requireParticipant
} = require('./authorization');

function invoiceKey(ctx, supplierId, invoiceId) {

    if (typeof invoiceId !== 'string' ||
        invoiceId !== invoiceId.trim() ||
        !/^[A-Z0-9][A-Z0-9-]{0,63}$/.test(invoiceId)) {
        throw new Error('INVALID INVOICE ID.');
    }

    return ctx.stub.createCompositeKey(
        'invoice', [supplierId, invoiceId]
    );
}

function validateDate(value) {

    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new Error('INVALID DATE FORMAT.');
    }

    const date = new Date(value + 'T00:00:00Z');

    if (Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value) {
        throw new Error('INVALID DATE.');
    }
}

async function loadInvoice(ctx, supplierId, invoiceId) {

    const key = invoiceKey(ctx, supplierId, invoiceId);
    const data = await ctx.stub.getState(key);

    if (!data || data.length === 0) {
        throw new Error('INVOICE NOT FOUND.');
    }

    return {
        key,
        invoice: JSON.parse(Buffer.from(data).toString('utf8'))
    };
}

class InvoiceContract extends Contract {

    constructor() {
        super('InvoiceContract');
    }

    async GetCallerIdentity(ctx) {

        const identity = {
            participantId:
                ctx.clientIdentity.getAttributeValue('participantId'),
            role:
                ctx.clientIdentity.getAttributeValue('role'),
            mspId:
                ctx.clientIdentity.getMSPID()
        };

        return JSON.stringify(identity);
    }

    async RegisterInvoice(
        ctx, invoiceId, buyerId, amountMinor,
        currency, issueDate, dueDate
    ) {

        const identity = requireRole(ctx, 'supplier');

        const supplierId = identity.participantId;

        if (buyerId !== 'BUYER-B') {
            throw new Error('INVALID BUYER.');
        }

        const amount = Number(amountMinor);

        if (!/^[1-9]\d*$/.test(amountMinor) ||
            !Number.isSafeInteger(amount) ||
            amount <= 0) {
            throw new Error('INVALID INVOICE AMOUNT.');
        }

        if (currency !== 'TND') {
            throw new Error('UNSUPPORTED CURRENCY.');
        }

        validateDate(issueDate);
        validateDate(dueDate);

        if (dueDate <= issueDate) {
            throw new Error(
                'DUE DATE MUST FOLLOW ISSUE DATE.'
            );
        }

        const key = invoiceKey(
            ctx, supplierId, invoiceId
        );

        const existing = await ctx.stub.getState(key);

        if (existing && existing.length > 0) {
            throw new Error('INVOICE ALREADY EXISTS.');
        }

        const invoice = {
            invoiceId,
            supplierId,
            buyerId,
            amountMinor: amount,
            currency,
            issueDate,
            dueDate,
            confirmationStatus: 'PENDING',
            financingStatus: 'UNFINANCED',
            financingRecordId: null,
            financedBy: null,
            advanceAmountMinor: null,
            disbursementStatus: 'NOT_DISBURSED',
            paymentStatus: 'OUTSTANDING'
        };

        invoice.lastAction = 'RegisterInvoice';
        invoice.lastUpdatedBy = identity.participantId;

        await ctx.stub.putState(
            key,
            Buffer.from(JSON.stringify(invoice))
        );

        return JSON.stringify(invoice);
    }


    async ConfirmInvoice(ctx, supplierId, invoiceId) {

        const identity = requireRole(ctx, 'buyer');

        const { key, invoice } = await loadInvoice(
            ctx, supplierId, invoiceId
        );

        requireParticipant(identity, invoice.buyerId);

        if (invoice.confirmationStatus !== 'PENDING') {
            throw new Error(
                'INVOICE IS NOT AWAITING CONFIRMATION.'
            );
        }

        if (invoice.financingStatus !== 'UNFINANCED') {
            throw new Error(
                'INVALID FINANCING STATUS.'
            );
        }

        invoice.confirmationStatus = 'CONFIRMED';

        invoice.lastAction = 'ConfirmInvoice';
        invoice.lastUpdatedBy = identity.participantId;

        await ctx.stub.putState(
            key,
            Buffer.from(JSON.stringify(invoice))
        );

        return JSON.stringify(invoice);
    }

    async DisputeInvoice(ctx, supplierId, invoiceId) {

        const identity = requireRole(ctx, 'buyer');

        const { key, invoice } = await loadInvoice(
            ctx, supplierId, invoiceId
        );

        requireParticipant(identity, invoice.buyerId);

        if (invoice.confirmationStatus !== 'PENDING') {
            throw new Error(
                'INVOICE IS NOT AWAITING CONFIRMATION.'
            );
        }

        if (invoice.financingStatus !== 'UNFINANCED') {
            throw new Error(
                'INVALID FINANCING STATUS.'
            );
        }

        invoice.confirmationStatus = 'DISPUTED';

        invoice.lastAction = 'DisputeInvoice';
        invoice.lastUpdatedBy = identity.participantId;

        await ctx.stub.putState(
            key,
            Buffer.from(JSON.stringify(invoice))
        );

        return JSON.stringify(invoice);
    }


    async RequestFinancing(ctx, supplierId, invoiceId) {

        const identity = requireRole(ctx, 'supplier');

        const { key, invoice } = await loadInvoice(
            ctx, supplierId, invoiceId
        );

        requireParticipant(identity, invoice.supplierId);

        if (invoice.confirmationStatus !== 'CONFIRMED') {
            throw new Error(
                'INVOICE MUST BE CONFIRMED BY THE BUYER.'
            );
        }

        if (invoice.financingStatus !== 'UNFINANCED') {
            throw new Error(
                'INVOICE IS NOT AVAILABLE FOR FINANCING.'
            );
        }

        if (invoice.paymentStatus !== 'OUTSTANDING') {
            throw new Error('INVOICE IS NOT OUTSTANDING.');
        }

        invoice.financingStatus = 'REQUESTED';

        invoice.lastAction = 'RequestFinancing';
        invoice.lastUpdatedBy = identity.participantId;

        await ctx.stub.putState(
            key,
            Buffer.from(JSON.stringify(invoice))
        );

        return JSON.stringify(invoice);
    }

    async ApproveFinancing(
        ctx, supplierId, invoiceId, advanceAmountMinor
    ) {

        const identity = requireRole(ctx, 'bank');

        const { key, invoice } = await loadInvoice(
            ctx, supplierId, invoiceId
        );

        if (['APPROVED', 'ACTIVE', 'SETTLED'].includes(
            invoice.financingStatus
        ) || invoice.financingRecordId !== null) {

            throw new Error(
                'DOUBLE FINANCING PREVENTED: ' +
                'Invoice already has a financing arrangement.'
            );
        }

        if (invoice.confirmationStatus !== 'CONFIRMED') {
            throw new Error('INVOICE IS NOT CONFIRMED.');
        }

        if (invoice.financingStatus !== 'REQUESTED') {
            throw new Error('NO PENDING FINANCING REQUEST.');
        }

        if (invoice.paymentStatus !== 'OUTSTANDING') {
            throw new Error('INVOICE IS NOT OUTSTANDING.');
        }

        const advance = Number(advanceAmountMinor);

        if (!/^[1-9]\d*$/.test(advanceAmountMinor) ||
            !Number.isSafeInteger(advance) ||
            advance <= 0 ||
            advance > invoice.amountMinor) {

            throw new Error('INVALID FINANCING AMOUNT.');
        }

        invoice.financingStatus = 'APPROVED';
        invoice.financedBy = identity.participantId;
        invoice.advanceAmountMinor = advance;
        invoice.financingRecordId = ctx.stub.getTxID();

        invoice.lastAction = 'ApproveFinancing';
        invoice.lastUpdatedBy = identity.participantId;

        await ctx.stub.putState(
            key,
            Buffer.from(JSON.stringify(invoice))
        );

        return JSON.stringify(invoice);
    }


    async RecordDisbursement(ctx, supplierId, invoiceId) {

        const identity = requireRole(ctx, 'bank');

        const { key, invoice } = await loadInvoice(
            ctx, supplierId, invoiceId
        );

        requireParticipant(identity, invoice.financedBy);

        if (invoice.financingStatus !== 'APPROVED') {
            throw new Error('FINANCING IS NOT APPROVED.');
        }

        if (invoice.disbursementStatus !== 'NOT_DISBURSED') {
            throw new Error('FUNDS ALREADY DISBURSED.');
        }

        if (invoice.paymentStatus !== 'OUTSTANDING') {
            throw new Error('INVOICE IS NOT OUTSTANDING.');
        }

        invoice.disbursementStatus = 'DISBURSED';
        invoice.financingStatus = 'ACTIVE';

        invoice.lastAction = 'RecordDisbursement';
        invoice.lastUpdatedBy = identity.participantId;

        await ctx.stub.putState(
            key,
            Buffer.from(JSON.stringify(invoice))
        );

        return JSON.stringify(invoice);
    }

    async RecordPayment(
        ctx, supplierId, invoiceId, paymentAmountMinor
    ) {

        const identity = requireRole(ctx, 'buyer');

        const { key, invoice } = await loadInvoice(
            ctx, supplierId, invoiceId
        );

        requireParticipant(identity, invoice.buyerId);

        if (invoice.confirmationStatus !== 'CONFIRMED') {
            throw new Error('INVOICE IS NOT CONFIRMED.');
        }

        if (invoice.paymentStatus !== 'OUTSTANDING') {
            throw new Error('INVOICE ALREADY PAID.');
        }

        if (!['UNFINANCED', 'REQUESTED', 'ACTIVE'].includes(
            invoice.financingStatus
        )) {
            throw new Error('INVALID STATUS FOR PAYMENT.');
        }

        if (invoice.financingStatus === 'ACTIVE' &&
            invoice.disbursementStatus !== 'DISBURSED') {
            throw new Error('FUNDS NOT DISBURSED.');
        }

        const payment = Number(paymentAmountMinor);

        if (!/^[1-9]\d*$/.test(paymentAmountMinor) ||
            !Number.isSafeInteger(payment) ||
            payment !== invoice.amountMinor) {

            throw new Error('FULL INVOICE PAYMENT REQUIRED.');
        }

        invoice.paymentStatus = 'PAID';

        if (invoice.financingStatus === 'REQUESTED') {
            invoice.financingStatus = 'UNFINANCED';
        }

        invoice.lastAction = 'RecordPayment';
        invoice.lastUpdatedBy = identity.participantId;

        await ctx.stub.putState(
            key,
            Buffer.from(JSON.stringify(invoice))
        );

        return JSON.stringify(invoice);
    }

    async SettleInvoice(ctx, supplierId, invoiceId) {

        const identity = requireRole(ctx, 'bank');

        const { key, invoice } = await loadInvoice(
            ctx, supplierId, invoiceId
        );

        requireParticipant(identity, invoice.financedBy);

        if (invoice.financingStatus !== 'ACTIVE') {
            throw new Error('FINANCING IS NOT ACTIVE.');
        }

        if (invoice.disbursementStatus !== 'DISBURSED') {
            throw new Error('FUNDS NOT DISBURSED.');
        }

        if (invoice.paymentStatus !== 'PAID') {
            throw new Error('INVOICE PAYMENT REQUIRED.');
        }

        invoice.financingStatus = 'SETTLED';

        invoice.lastAction = 'SettleInvoice';
        invoice.lastUpdatedBy = identity.participantId;

        await ctx.stub.putState(
            key,
            Buffer.from(JSON.stringify(invoice))
        );

        return JSON.stringify(invoice);
    }


    async GetInvoiceHistory(ctx, supplierId, invoiceId) {

        const identity = getIdentity(ctx);

        const { key, invoice } = await loadInvoice(
            ctx, supplierId, invoiceId
        );

        if (identity.role !== 'bank' &&
            identity.participantId !== invoice.supplierId &&
            identity.participantId !== invoice.buyerId) {

            throw new Error(
                'ACCESS DENIED: Cannot read invoice history.'
            );
        }

        const iterator = await ctx.stub.getHistoryForKey(key);
        const history = [];

        try {
            while (true) {

                const result = await iterator.next();

                if (result.done) {
                    break;
                }

                const record = result.value;

                const state = record.isDelete
                    ? null
                    : JSON.parse(
                        Buffer.from(record.value).toString('utf8')
                    );

                history.push({
                    transactionId: record.txId,
                    timestamp: record.timestamp,
                    isDeleted: record.isDelete,
                    action: state ? state.lastAction : null,
                    participantId: state ? state.lastUpdatedBy : null,
                    invoice: state
                });
            }
        } finally {
            await iterator.close();
        }

        return JSON.stringify(history);
    }

    async ReadInvoice(ctx, supplierId, invoiceId) {

        const identity = getIdentity(ctx);

        const { invoice } = await loadInvoice(
            ctx, supplierId, invoiceId
        );

        if (identity.role !== 'bank' &&
            identity.participantId !== invoice.supplierId &&
            identity.participantId !== invoice.buyerId) {

            throw new Error(
                'ACCESS DENIED: Cannot read this invoice.'
            );
        }

        return JSON.stringify(invoice);
    }
}

module.exports = InvoiceContract;
