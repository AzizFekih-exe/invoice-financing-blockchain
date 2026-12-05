'use strict';

const http = require('node:http');

const service = require('./invoiceService');
const createAuthenticator = require('./httpAuth');

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 3000);

const PARTICIPANTS = new Set([
    'SUPPLIER-S',
    'BUYER-B',
    'BANK-A',
    'BANK-B'
]);

const authenticate = createAuthenticator(PARTICIPANTS);

function sendJson(res, status, data) {

    const body = JSON.stringify(
        data,
        (_, value) =>
            typeof value === 'bigint'
                ? value.toString()
                : value,
        2
    );

    res.writeHead(status, {
        'Content-Type':
            'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...(status === 401
            ? { 'WWW-Authenticate': 'Bearer' }
            : {})
    });

    res.end(body + '\n');
}

function errorDetails(error) {

    const messages = [];
    const visited = new Set();

    while (error && !visited.has(error)) {

        visited.add(error);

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

    return [...new Set(messages)]
        .filter(Boolean)
        .join('\n');
}

const server = http.createServer(
    async (req, res) => {

        try {

            const allowedHosts = [
                `localhost:${PORT}`,
                `127.0.0.1:${PORT}`
            ];

            if (!allowedHosts.includes(
                req.headers.host
            )) {

                return sendJson(res, 403, {
                    success: false,
                    error: 'INVALID HOST.'
                });
            }

            if (req.method !== 'GET') {

                return sendJson(res, 405, {
                    success: false,
                    error: 'METHOD NOT ALLOWED.'
                });
            }

            const url = new URL(
                req.url,
                `http://${HOST}:${PORT}`
            );

            // DASHBOARD_STATIC_ROUTE
            if (req.method === 'GET' && url.pathname === '/') {
                const html = require('node:fs').readFileSync(
                    require('node:path').join(
                        __dirname, 'public', 'index.html'
                    )
                );

                res.writeHead(200, {
                    'Content-Type': 'text/html; charset=utf-8',
                    'Cache-Control': 'no-store',
                    'X-Content-Type-Options': 'nosniff'
                });

                res.end(html);
                return;
            }

            if (url.pathname === '/api/health') {

                return sendJson(res, 200, {
                    success: true,
                    application:
                        'Invoice Financing Blockchain',
                    status: 'RUNNING',
                    channel: 'invoicechannel',
                    chaincode: 'invoice',
                    mode: 'READ_ONLY'
                });
            }

            if (![
                '/api/identity',
                '/api/invoice',
                '/api/history'
            ].includes(url.pathname)) {

                return sendJson(res, 404, {
                    success: false,
                    error: 'ENDPOINT NOT FOUND.'
                });
            }

            const participant = authenticate(
                req.headers.authorization
            );

            if (!participant) {

                return sendJson(res, 401, {
                    success: false,
                    error: 'AUTHENTICATION REQUIRED.'
                });
            }

            const requestedParticipant =
                url.searchParams.get('participant');

            if (
                requestedParticipant !== null &&
                requestedParticipant !== participant
            ) {

                return sendJson(res, 403, {
                    success: false,
                    error: 'PARTICIPANT IDENTITY MISMATCH.'
                });
            }

            if (url.pathname === '/api/identity') {

                const identity =
                    await service.getCallerIdentity(
                        participant
                    );

                return sendJson(res, 200, {
                    success: true,
                    data: identity
                });
            }

            const supplierId =
                url.searchParams.get('supplierId')
                || 'SUPPLIER-S';

            const invoiceId =
                url.searchParams.get('invoiceId');

            if (
                supplierId !== 'SUPPLIER-S' ||
                !invoiceId ||
                !/^[A-Z0-9][A-Z0-9-]{0,63}$/
                    .test(invoiceId)
            ) {

                return sendJson(res, 400, {
                    success: false,
                    error: 'INVALID INVOICE PARAMETERS.'
                });
            }

            let data;

            if (url.pathname === '/api/invoice') {

                data = await service.readInvoice(
                    participant,
                    supplierId,
                    invoiceId
                );

            } else {

                data =
                    await service.getInvoiceHistory(
                        participant,
                        supplierId,
                        invoiceId
                    );
            }

            return sendJson(res, 200, {
                success: true,
                data
            });

        } catch (error) {

            const details = errorDetails(error);

            let status = 500;

            if (/INVOICE NOT FOUND/i.test(details)) {

                status = 404;

            } else if (/ACCESS DENIED/i.test(details)) {

                status = 403;
            }

            console.error(details);

            return sendJson(res, status, {
                success: false,
                error: status === 500
                    ? 'BLOCKCHAIN QUERY FAILED.'
                    : details
            });
        }
    }
);

server.on('error', error => {

    console.error('HTTP SERVER ERROR:', error.message);

    process.exitCode = 1;
});

server.listen(PORT, HOST, () => {

    console.log('========================================');
    console.log('INVOICE FINANCING HTTP API');
    console.log(`Listening: http://${HOST}:${PORT}`);
    console.log('Channel: invoicechannel');
    console.log('Chaincode: invoice');
    console.log('Mode: READ_ONLY');
    console.log('========================================');
});
