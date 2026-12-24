// The public demo of Komore. It does not change the app: it starts server.js once for each
// visitor, with its own database, and passes every request to the right copy.
//
//   node demo/server.js

const { spawn } = require('child_process');
const { randomUUID } = require('crypto');
const express = require('express');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { addSampleData } = require('./sample-data');
const [guest] = require('../src/data/users.json');

const MINUTE = 60000;
const LIFE = 60 * MINUTE;
const PAUSE_AFTER = 10 * MINUTE; // a copy nobody is using stops, and starts again with a click
const PAUSE_IF_FULL_AFTER = 2 * MINUTE;
const MAX_RUNNING = Number(process.env.DEMO_MAX_RUNNING) || 5; // each one needs about 60 MB
const MAX_COPIES = 200;
const MAX_CHANGES = 300;
const MAX_BYTES = 2000000;

const root = path.join(__dirname, '..');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'komore-'));
const copies = new Map();

// COPIES

/** Starts the real app. It listens on a private socket, so only this file can reach it. */
function startApp(dbPath) {
    const name = `komore-${randomUUID()}`;
    const socketPath = process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : path.join(folder, `${name.slice(0, 20)}.sock`);
    const app = spawn(process.execPath, ['--max-old-space-size=64', path.join(root, 'server.js')], {
        cwd: root,
        env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TZ: process.env.TZ, NODE_ENV: 'development', SESSION_SECRET: randomUUID(), DB_PATH: dbPath, PORT: socketPath },
        stdio: ['ignore', 'ignore', 'inherit'],
    });
    return { app, socketPath };
}

async function waitFor(socketPath) {
    for (let i = 0; i < 150; i++) {
        const open = await new Promise((resolve) => {
            const socket = net.connect(socketPath);
            socket.on('connect', () => { socket.destroy(); resolve(true); });
            socket.on('error', () => resolve(false));
        });
        if (open) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('The copy did not start.');
}

// The first database is made once, a day at most, and copied for each visitor.
let template;

function getTemplate() {
    const day = new Date().toDateString();
    if (template?.day !== day) {
        const file = path.join(folder, `template-${Date.now()}.db`);
        template = { day, file: makeTemplate(file) };
        template.file.catch(() => { template = undefined; });
    }
    return template.file;
}

async function makeTemplate(file) {
    const { app } = startApp(file);
    try {
        await addSampleData(file);
    } finally {
        app.kill();
    }
    return file;
}

function pause(copy) {
    copy.app?.kill();
    copy.app = copy.starting = undefined;
}

function remove(copy) {
    pause(copy);
    copies.delete(copy.id);
    fs.rm(copy.db, { force: true }, () => {});
}

const isRunning = (copy) => Boolean(copy.starting);

/** Makes room for one more copy. Returns false if all of them are being used. */
function makeRoom() {
    const running = [...copies.values()].filter(isRunning).sort((a, b) => a.usedAt - b.usedAt);
    if (running.length < MAX_RUNNING) return true;
    if (Date.now() - running[0].usedAt < PAUSE_IF_FULL_AFTER) return false;
    pause(running[0]);
    return true;
}

/** Starts the copy if it is stopped. Two requests at the same time wait for the same start. */
function wake(copy) {
    copy.starting ??= (async () => {
        if (!copy.ready) await fs.promises.copyFile(await getTemplate(), copy.db);
        copy.ready = true;
        const { app, socketPath } = startApp(copy.db);
        copy.app = app;
        copy.socketPath = socketPath;
        copy.isFresh = true;
        app.on('exit', () => { if (copy.app === app) pause(copy); });
        await waitFor(socketPath);
    })().catch((error) => { pause(copy); throw error; });
    return copy.starting;
}

function newCopy() {
    if (copies.size >= MAX_COPIES) remove(copies.values().next().value);
    const id = randomUUID();
    const copy = { id, db: path.join(folder, `${id}.db`), createdAt: Date.now(), usedAt: Date.now(), changes: 0 };
    copies.set(id, copy);
    return copy;
}

setInterval(() => {
    for (const copy of copies.values()) {
        if (Date.now() - copy.createdAt > LIFE) remove(copy);
        else if (isRunning(copy) && Date.now() - copy.usedAt > PAUSE_AFTER) pause(copy);
    }
}, MINUTE / 2).unref();

// WHAT THE VISITOR SEES

const link = (text) => `<a href="/demo/new" style="color:#2563EB;font-weight:600">${text}</a>`;
const users = '<span class="demo-users">Sign in as user@komore.com or user2@komore.com, password user123.</span> ';
const note = `This copy of Komore is only yours, for 1 hour. ${users}${link('Start again')}`;
const noteStyle = '<style>.demo-users{display:none} body:has([name=password]) .demo-users{display:inline}</style>';
const noteBox = `${noteStyle}<div id="demo-note" role="status" style="position:fixed;bottom:3px;right:24px;z-index:60;max-width:92vw;padding:3px 12px;border:1px solid #E5E7EB;border-radius:12px;background:#fff;color:#4B5563;font-size:12px;box-shadow:0 2px 8px rgba(0,0,0,.06)">${note}</div>`;
const page = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8').replace('</body>', `    ${noteBox}\n</body>`);

const message = (title, text, button) => `
    <div id="spa-wrapper" class="fixed inset-0 bg-[#F4F6F9] flex items-center justify-center p-4">
        <div class="bg-white p-8 rounded-3xl border border-gray-100 shadow-xl w-full max-w-md text-center flex flex-col gap-3">
            <h2 class="text-xl font-bold text-gray-900">${title}</h2>
            <p class="text-sm text-gray-500">${text}</p>
            <a href="/" class="bg-blue-600 text-white py-2.5 rounded-xl text-sm font-medium hover:bg-blue-700">${button}</a>
        </div>
    </div>`;
const BUSY = message('Every copy is being used', 'Komore opens one copy for each visitor, and right now there is no room for more. Please try again in a few minutes.', 'Try again');

const showNote = (res, text) => res.set({ 'HX-Retarget': '#demo-note', 'HX-Reswap': 'innerHTML' }).send(text);
const reload = (res) => res.set('HX-Refresh', 'true').send('');

// REQUESTS

const cookie = (req, name) => (req.headers.cookie ?? '').split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

const setCookie = (req, res, value) =>
    res.append('Set-Cookie', `visit=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${value ? LIFE / 1000 : 0}${req.headers['x-forwarded-proto']?.startsWith('https') ? '; Secure' : ''}`);

/** Passes the request to the copy, and its answer back to the browser. */
function send(copy, req, res, { method = req.method, url = req.originalUrl, headers = req.headers, body = req.body } = {}) {
    const { 'transfer-encoding': _, ...rest } = headers;
    const request = http.request({ socketPath: copy.socketPath, method, path: url, headers: { ...rest, 'content-length': body?.length ?? 0 } }, (answer) => {
        const { 'set-cookie': cookies = [], ...answerHeaders } = answer.headers;
        res.status(answer.statusCode).set(answerHeaders);
        for (const value of cookies) res.append('Set-Cookie', value);
        answer.pipe(res);
    });
    request.on('error', () => (res.headersSent ? res.end() : reload(res)));
    request.end(body);
}

const server = express();
server.disable('x-powered-by');
server.use((req, res, next) => {
    // Other websites cannot show the demo inside theirs.
    res.set({ 'Content-Security-Policy': "base-uri 'self'; object-src 'none'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    next();
});
server.get('/', (req, res) => res.send(page));
server.get('/demo/new', (req, res) => {
    const copy = copies.get(cookie(req, 'visit'));
    if (copy) remove(copy);
    setCookie(req, res, '');
    res.append('Set-Cookie', 'connect.sid=; Path=/; Max-Age=0');
    res.redirect('/');
});
server.use(express.static(path.join(root, 'public'), { index: false }));

// The first thing the page asks for. The visitor gets a copy here, already signed in.
server.get('/api/auth/check', async (req, res) => {
    let copy = copies.get(cookie(req, 'visit'));
    if (!copy || !isRunning(copy)) {
        if (!makeRoom()) return res.send(BUSY);
        if (!copy) {
            copy = newCopy();
            setCookie(req, res, copy.id);
        }
    }
    copy.usedAt = Date.now();
    await wake(copy);
    if (!copy.isFresh) return send(copy, req, res);
    copy.isFresh = false;
    send(copy, req, res, {
        method: 'POST',
        url: '/api/auth/login',
        headers: { 'content-type': 'application/json' },
        body: Buffer.from(JSON.stringify({ username: guest.username, password: guest.password })),
    });
});

server.use(express.raw({ type: () => true, limit: MAX_BYTES }), async (req, res) => {
    const copy = copies.get(cookie(req, 'visit'));
    // The page asks for news every 5 seconds. That does not count as using it.
    const isSync = req.path.startsWith('/api/sync/');
    if (!copy) return isSync ? showNote(res, `Your hour is over. ${link('Open a new copy')}`) : reload(res);
    if (!isSync) copy.usedAt = Date.now();
    if (!isRunning(copy)) return isSync ? res.status(204).end() : reload(res);
    await copy.starting;

    if (req.method !== 'GET' && !req.path.startsWith('/api/auth/') && ++copy.changes > MAX_CHANGES)
        return showNote(res, `This demo has a limit of ${MAX_CHANGES} changes. ${link('Open a new copy')}`);
    send(copy, req, res, { body: Buffer.isBuffer(req.body) ? req.body : undefined });
});

server.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.too.large') return showNote(res, 'In this demo a file can be up to 1.4 MB.');
    console.error(error.message);
    res.send(message('Something went wrong', 'The copy could not be opened.', 'Try again'));
});

function close() {
    for (const copy of copies.values()) pause(copy);
    fs.rmSync(folder, { recursive: true, force: true });
    process.exit();
}
process.on('SIGTERM', close);
process.on('SIGINT', close);

const port = process.env.PORT || 3000;
server.listen(port, () => {
    console.log(`Komore demo on http://localhost:${port}`);
    getTemplate().catch((error) => console.error(error.message));
});
