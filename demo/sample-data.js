// The boards, events and messages a visitor finds in their copy of the public demo.
const sqlite3 = require('sqlite3');

const SPACE = 'space-1';
const PRIVATE_SPACE = 'space-2';
const GUEST = 'Guest';
const LEO = 'Leo Marín';

const COLUMNS = [
    ['todo', 'To Do', '#27272A'],
    ['progress', 'In Progress', '#2563EB'],
    ['done', 'Done', '#16A34A'],
    ['ideas', 'Ideas', '#7C3AED'],
];

// Board, column, code, title, priority, days from today, person
const TASKS = [
    [SPACE, 'todo', 'WEB-14', 'Write the text for the home page', 'High', 6, GUEST],
    [SPACE, 'todo', 'WEB-15', 'Test the site on small screens', 'Low', 8, LEO],
    [SPACE, 'progress', 'WEB-11', 'Design the contact form', 'High', 2, LEO],
    [SPACE, 'progress', 'WEB-12', 'Make the pictures lighter', 'Low', 3, GUEST],
    [SPACE, 'done', 'WEB-08', 'Choose the colours', 'Low', -5, GUEST],
    [SPACE, 'done', 'WEB-09', 'Set up the domain', 'High', -4, GUEST],
    [SPACE, 'ideas', 'WEB-20', 'Add a dark mode', 'Low', 15, LEO],
    [PRIVATE_SPACE, 'todo', 'ME-1', 'Learn TypeScript', 'High', 17, ''],
    [PRIVATE_SPACE, 'progress', 'ME-2', 'Update my portfolio', 'Low', 5, ''],
];

// Days from today, title, time, type, visibility, colour
const EVENTS = [
    [0, 'Team meeting', '09:30', 'Meeting', 'team', '#155DFC'],
    [1, 'Client call', '12:00', 'Meeting', 'team', '#0F9A80'],
    [3, 'Design review', '16:00', 'Meeting', 'team', '#7C3AED'],
    [4, 'Dentist', '17:30', 'Personal', 'private', '#64748B'],
    [7, 'Team meeting', '09:30', 'Meeting', 'team', '#155DFC'],
];

// Minutes ago, person, text
const MESSAGES = [
    [95, LEO, 'Morning! The new contact form is ready to try.'],
    [90, GUEST, 'Great, I will test it today.'],
    [22, GUEST, 'It works on my phone too. Nice job!'],
    [20, LEO, 'Thanks! Next one is the home page.'],
];

const day = (days) => {
    const date = new Date(Date.now() + days * 86400000);
    const two = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

/** Waits until server.js has created the tables and the users, and then adds the rest. */
async function addSampleData(file) {
    const db = await new Promise((resolve, reject) => {
        const opened = new sqlite3.Database(file, (err) => (err ? reject(err) : resolve(opened)));
    });
    db.configure('busyTimeout', 5000);
    const run = (sql, params = []) =>
        new Promise((resolve, reject) => db.run(sql, params, (err) => (err ? reject(err) : resolve())));
    const insert = (table, values) =>
        run(`INSERT INTO ${table} VALUES (${values.map(() => '?').join(', ')})`, values);
    const countUsers = () =>
        new Promise((resolve) => db.get('SELECT COUNT(*) AS n FROM users', (err, row) => resolve(row?.n ?? 0)));

    for (let i = 0; (await countUsers()) < 2; i++) {
        if (i > 100) throw new Error('The users were not created.');
        await new Promise((resolve) => setTimeout(resolve, 100));
    }

    await run('BEGIN');
    await run('UPDATE users SET name = ?, office = ? WHERE id = 1', [GUEST, 'Koblenz']);
    await run('UPDATE users SET name = ?, office = ? WHERE id = 2', [LEO, 'Madrid']);
    await insert('workspaces', [SPACE, '1', 'Website launch', 0, '']);
    await insert('workspaces', [PRIVATE_SPACE, '1', 'My plans', 1, null]);
    for (const [index, [id, title, colour]] of COLUMNS.entries()) {
        await insert('columns', [`${SPACE}-${id}`, SPACE, title, colour, index]);
        if (id !== 'ideas') await insert('columns', [`${PRIVATE_SPACE}-${id}`, PRIVATE_SPACE, title, colour, index]);
    }
    for (const [space, column, code, title, priority, days, person] of TASKS)
        await insert('tasks', [`task-${code}`, `${space}-${column}`, title, '', priority, '[]', day(days), code, person, person && 'created card']);
    for (const [index, [days, title, time, type, visibility, colour]] of EVENTS.entries())
        await insert('events', [`ev-${index}`, visibility === 'private' ? '1' : null, '', title, time, type, colour, day(days), visibility, GUEST, 'scheduled event']);
    for (const [minutes, name, text] of MESSAGES)
        await run('INSERT INTO forum_messages (userId, user, text, time, avatar) VALUES (?, ?, ?, ?, ?)',
            [name === GUEST ? '1' : '2', name, text, new Date(Date.now() - minutes * 60000).toISOString(), 'img/avatar/user.png']);
    await run('COMMIT');
    await new Promise((resolve) => db.close(resolve));
}

module.exports = { addSampleData };
