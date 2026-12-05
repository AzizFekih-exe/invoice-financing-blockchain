'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

function createAuthenticator(participants) {

    const filename = path.join(
        os.homedir(),
        '.config',
        'invoice-financing',
        'http-tokens.json'
    );

    const permissions = fs.statSync(filename).mode;

    if ((permissions & 0o077) !== 0) {
        throw new Error(
            'INSECURE AUTHENTICATION FILE PERMISSIONS.'
        );
    }

    const credentials = JSON.parse(
        fs.readFileSync(filename, 'utf8')
    );

    if (
        !credentials ||
        typeof credentials !== 'object' ||
        Object.keys(credentials).length !== participants.size
    ) {
        throw new Error(
            'INVALID AUTHENTICATION CONFIGURATION.'
        );
    }

    const entries = [];
    const uniqueTokens = new Set();

    for (const participant of participants) {

        const token = credentials[participant];

        if (
            typeof token !== 'string' ||
            !/^[a-f0-9]{64}$/.test(token) ||
            uniqueTokens.has(token)
        ) {
            throw new Error(
                'INVALID OR DUPLICATE PARTICIPANT TOKEN.'
            );
        }

        uniqueTokens.add(token);

        entries.push({
            participant,
            token: Buffer.from(token, 'hex')
        });
    }

    return function authenticate(header) {

        if (typeof header !== 'string') {
            return null;
        }

        const match = /^Bearer ([a-f0-9]{64})$/i
            .exec(header);

        if (!match) {
            return null;
        }

        const supplied = Buffer.from(
            match[1], 'hex'
        );

        let authenticatedParticipant = null;

        for (const entry of entries) {

            if (
                crypto.timingSafeEqual(
                    supplied, entry.token
                )
            ) {
                authenticatedParticipant =
                    entry.participant;
            }
        }

        return authenticatedParticipant;
    };
}

module.exports = createAuthenticator;
