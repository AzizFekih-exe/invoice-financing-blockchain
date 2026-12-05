'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const participants = [
    'SUPPLIER-S',
    'BUYER-B',
    'BANK-A',
    'BANK-B'
];

const directory = path.join(
    os.homedir(),
    '.config',
    'invoice-financing'
);

const filename = path.join(
    directory,
    'http-tokens.json'
);

if (fs.existsSync(filename)) {
    console.error(
        'Credential file already exists.'
    );

    console.error(
        'Existing credentials will not be overwritten.'
    );

    process.exit(1);
}

fs.mkdirSync(directory, {
    recursive: true,
    mode: 0o700
});

fs.chmodSync(directory, 0o700);

const credentials = Object.fromEntries(
    participants.map(participant => [
        participant,
        crypto.randomBytes(32).toString('hex')
    ])
);

fs.writeFileSync(
    filename,
    JSON.stringify(credentials, null, 2) + '\n',
    {
        mode: 0o600,
        flag: 'wx'
    }
);

console.log(
    'SUCCESS: Four authentication tokens generated.'
);

console.log('Credential file:', filename);

console.log(
    'Keep this file private. Never commit it to Git.'
);
