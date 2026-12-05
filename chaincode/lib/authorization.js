'use strict';

const PARTICIPANTS = new Map([
    ['SUPPLIER-S', {
        role: 'supplier',
        mspId: 'Org1MSP'
    }],
    ['BUYER-B', {
        role: 'buyer',
        mspId: 'Org2MSP'
    }],
    ['BANK-A', {
        role: 'bank',
        mspId: 'Org1MSP'
    }],
    ['BANK-B', {
        role: 'bank',
        mspId: 'Org2MSP'
    }]
]);

function getIdentity(ctx) {

    const participantId =
        ctx.clientIdentity.getAttributeValue('participantId');

    const role =
        ctx.clientIdentity.getAttributeValue('role');

    const mspId =
        ctx.clientIdentity.getMSPID();

    const expected = PARTICIPANTS.get(participantId);

    if (!expected ||
        expected.role !== role ||
        expected.mspId !== mspId) {

        throw new Error(
            'ACCESS DENIED: Unrecognized participant identity.'
        );
    }

    return { participantId, role, mspId };
}

function requireRole(ctx, requiredRole) {

    const identity = getIdentity(ctx);

    if (identity.role !== requiredRole) {
        throw new Error(
            `ACCESS DENIED: ${requiredRole} role required.`
        );
    }

    return identity;
}

function requireParticipant(identity, expectedId) {

    if (identity.participantId !== expectedId) {
        throw new Error(
            'ACCESS DENIED: Unauthorized participant.'
        );
    }
}

module.exports = {
    getIdentity,
    requireRole,
    requireParticipant
};
