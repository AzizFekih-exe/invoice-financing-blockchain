'use strict';

const {
    connectParticipant,
    decodeResult
} = require('./gateway');

const ENDORSING_ORGANIZATIONS = [
    'Org1MSP',
    'Org2MSP'
];

async function evaluate(participantId, name, ...args) {

    const connection = connectParticipant(participantId);

    try {

        const result =
            await connection.contract.evaluateTransaction(
                name,
                ...args
            );

        return decodeResult(result);

    } finally {

        connection.close();
    }
}

async function submit(participantId, name, ...args) {

    const connection = connectParticipant(participantId);

    let transactionId = null;
    let stage = 'PROPOSAL';

    try {

        const proposal = connection.contract.newProposal(
            name,
            {
                arguments: args,
                endorsingOrganizations:
                    ENDORSING_ORGANIZATIONS
            }
        );

        transactionId = proposal.getTransactionId();

        stage = 'ENDORSEMENT';

        const transaction = await proposal.endorse();

        stage = 'SUBMISSION';

        const commit = await transaction.submit();

        stage = 'COMMIT_STATUS';

        const status = await commit.getStatus();

        if (!status.successful) {

            throw new Error(
                'TRANSACTION INVALID: ' +
                status.transactionId +
                ' | Validation code: ' +
                status.code
            );
        }

        stage = 'RESULT_DECODING';

        return {
            transactionId: status.transactionId,
            blockNumber: status.blockNumber.toString(),
            validationCode: status.code,
            successful: status.successful,
            invoice: decodeResult(
                transaction.getResult()
            )
        };

    } catch (error) {

        const failure = new Error(
            name + ' failed at ' + stage +
            ': ' + error.message,
            { cause: error }
        );

        failure.transactionId = transactionId;
        failure.stage = stage;

        throw failure;

    } finally {

        connection.close();
    }
}

function getCallerIdentity(participantId) {

    return evaluate(
        participantId,
        'GetCallerIdentity'
    );
}

function registerInvoice(
    participantId,
    invoiceId,
    buyerId,
    amountMinor,
    currency,
    issueDate,
    dueDate
) {

    return submit(
        participantId,
        'RegisterInvoice',
        invoiceId,
        buyerId,
        String(amountMinor),
        currency,
        issueDate,
        dueDate
    );
}

function confirmInvoice(
    participantId, supplierId, invoiceId
) {

    return submit(
        participantId,
        'ConfirmInvoice',
        supplierId,
        invoiceId
    );
}

function disputeInvoice(
    participantId, supplierId, invoiceId
) {

    return submit(
        participantId,
        'DisputeInvoice',
        supplierId,
        invoiceId
    );
}

function requestFinancing(
    participantId, supplierId, invoiceId
) {

    return submit(
        participantId,
        'RequestFinancing',
        supplierId,
        invoiceId
    );
}

function approveFinancing(
    participantId,
    supplierId,
    invoiceId,
    advanceAmountMinor
) {

    return submit(
        participantId,
        'ApproveFinancing',
        supplierId,
        invoiceId,
        String(advanceAmountMinor)
    );
}

function recordDisbursement(
    participantId, supplierId, invoiceId
) {

    return submit(
        participantId,
        'RecordDisbursement',
        supplierId,
        invoiceId
    );
}

function recordPayment(
    participantId,
    supplierId,
    invoiceId,
    paymentAmountMinor
) {

    return submit(
        participantId,
        'RecordPayment',
        supplierId,
        invoiceId,
        String(paymentAmountMinor)
    );
}

function settleInvoice(
    participantId, supplierId, invoiceId
) {

    return submit(
        participantId,
        'SettleInvoice',
        supplierId,
        invoiceId
    );
}

function readInvoice(
    participantId, supplierId, invoiceId
) {

    return evaluate(
        participantId,
        'ReadInvoice',
        supplierId,
        invoiceId
    );
}

function getInvoiceHistory(
    participantId, supplierId, invoiceId
) {

    return evaluate(
        participantId,
        'GetInvoiceHistory',
        supplierId,
        invoiceId
    );
}

module.exports = {
    getCallerIdentity,
    registerInvoice,
    confirmInvoice,
    disputeInvoice,
    requestFinancing,
    approveFinancing,
    recordDisbursement,
    recordPayment,
    settleInvoice,
    readInvoice,
    getInvoiceHistory
};
