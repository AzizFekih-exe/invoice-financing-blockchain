'use strict';

const grpc = require('@grpc/grpc-js');

const {
    connect,
    signers
} = require('@hyperledger/fabric-gateway');

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const NETWORK = path.resolve(
    __dirname,
    '../fabric-samples/test-network'
);

const CHANNEL = 'invoicechannel';
const CHAINCODE = 'invoice';

const PARTICIPANTS = Object.freeze({
    'SUPPLIER-S': {
        org: 1,
        username: 'supplierS',
        role: 'supplier'
    },
    'BUYER-B': {
        org: 2,
        username: 'buyerB',
        role: 'buyer'
    },
    'BANK-A': {
        org: 1,
        username: 'bankA',
        role: 'bank'
    },
    'BANK-B': {
        org: 2,
        username: 'bankB',
        role: 'bank'
    }
});

function readSingleFile(directory) {

    const files = fs.readdirSync(directory, {
        withFileTypes: true
    }).filter(entry => entry.isFile());

    if (files.length !== 1) {
        throw new Error(
            `Expected exactly one file in ${directory}`
        );
    }

    return fs.readFileSync(
        path.join(directory, files[0].name)
    );
}

function connectParticipant(participantId) {

    if (!Object.hasOwn(PARTICIPANTS, participantId)) {
        throw new Error('UNKNOWN PARTICIPANT.');
    }

    const participant = PARTICIPANTS[participantId];

    const org = participant.org;
    const domain = `org${org}.example.com`;
    const mspId = `Org${org}MSP`;

    const orgPath = path.join(
        NETWORK,
        'organizations',
        'peerOrganizations',
        domain
    );

    const mspPath = path.join(
        orgPath,
        'users',
        `${participant.username}@${domain}`,
        'msp'
    );

    const certificate = readSingleFile(
        path.join(mspPath, 'signcerts')
    );

    const privateKey = crypto.createPrivateKey(
        readSingleFile(
            path.join(mspPath, 'keystore')
        )
    );

    const peerHost = `peer0.${domain}`;

    const endpoint = org === 1
        ? 'localhost:7051'
        : 'localhost:9051';

    const tlsCertificate = fs.readFileSync(
        path.join(
            orgPath,
            'peers',
            peerHost,
            'tls',
            'ca.crt'
        )
    );

    const client = new grpc.Client(
        endpoint,
        grpc.credentials.createSsl(tlsCertificate),
        {
            'grpc.ssl_target_name_override': peerHost
        }
    );

    let gateway;

    try {

        gateway = connect({
            client,
            identity: {
                mspId,
                credentials: certificate
            },
            signer: signers.newPrivateKeySigner(
                privateKey
            ),
            evaluateOptions: () => ({
                deadline: Date.now() + 10000
            }),
            endorseOptions: () => ({
                deadline: Date.now() + 15000
            }),
            submitOptions: () => ({
                deadline: Date.now() + 15000
            }),
            commitStatusOptions: () => ({
                deadline: Date.now() + 60000
            })
        });

        const network = gateway.getNetwork(CHANNEL);

        const contract = network.getContract(CHAINCODE);

        return {
            participantId,
            role: participant.role,
            mspId,
            contract,

            close() {
                try {
                    gateway.close();
                } finally {
                    client.close();
                }
            }
        };

    } catch (error) {

        if (gateway) {
            gateway.close();
        }

        client.close();

        throw error;
    }
}

function decodeResult(result) {
    return JSON.parse(
        Buffer.from(result).toString('utf8')
    );
}

module.exports = {
    connectParticipant,
    decodeResult,
    PARTICIPANTS
};

