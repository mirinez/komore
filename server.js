// server.js - main backend app

require('dotenv').config(); // load env variables
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const session = require('express-session');

// get view components 
const { UI, UI_Views, UI_Modals, renderLogsMarkup, renderKanbanBoardContent, renderCalendarGridContent } = require('./src/views/views');

const app = express();
const PORT = process.env.PORT || 3000;

// default middlewares setup
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// session secret and cookies config
app.use(session({
    secret: process.env.SESSION_SECRET || 'komore_workspace_key',
    resave: false,
    saveUninitialized: false,
    cookie: { 
        secure: process.env.NODE_ENV === 'production', 
        maxAge: 1000 * 60 * 60 * 24 // 24h expiration
    }
}));

// setup session defaults if empty
app.use((req, res, next) => {
    if (req.session && !req.session.currentView) {
        req.session.user = null;
        req.session.currentView = "board";
        req.session.currentWorkspaceId = "";
        req.session.currentYear = new Date().getFullYear();
        req.session.currentMonth = new Date().getMonth();
        req.session.searchQuery = "";
        req.session.showHistoryPanel = false;
        req.session.data = {};
    }
    next();
});

// database path and connect
const dbPath = process.env.DB_PATH || path.join(__dirname, 'src', 'data', 'database.db');
const db = new sqlite3.Database(dbPath, (err) => {
    if (!err) { 
        console.log("SQLite connected."); 
        initDatabase(); 
    } else {
        console.error("DB connection error:", err);
    }
});

// sql promise wrapper to avoid callback hell
let dbQueue = Promise.resolve();

const addToQueue = (dbOperation) => {
    const nextInQueue = dbQueue.then(() => dbOperation());
    dbQueue = nextInQueue.catch(() => {}); 
    return nextInQueue;
};

const query = {
    run: (sql, params = []) => addToQueue(() => new Promise(res => db.run(sql, params, function(err) { 
        if (err) console.error("SQL [Run] Error:", err.message); 
        res(this); 
    }))),
    all: (sql, params = []) => addToQueue(() => new Promise(res => db.all(sql, params, (err, rows) => { 
        if (err) console.error("SQL [All] Error:", err.message); 
        res(rows || []); 
    }))),
    get: (sql, params = []) => addToQueue(() => new Promise(res => db.get(sql, params, (err, row) => { 
        if (err) console.error("SQL [Get] Error:", err.message); 
        res(row); 
    })))
};

// build tables and load json data if db is new
async function initDatabase() {
    await query.run(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT UNIQUE, password TEXT, name TEXT, role TEXT, office TEXT, avatar TEXT, projectId TEXT)`);
    await query.run(`CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, userId TEXT, name TEXT, isPrivate INTEGER, projectId TEXT)`);
    await query.run(`CREATE TABLE IF NOT EXISTS columns (id TEXT PRIMARY KEY, workspaceId TEXT, title TEXT, color TEXT, position INTEGER)`);
    await query.run(`CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, columnId TEXT, title TEXT, description TEXT, priority TEXT, tags TEXT, date TEXT, code TEXT, lastUser TEXT, lastAction TEXT)`);
    await query.run(`CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, userId TEXT, projectId TEXT, title TEXT, time TEXT, type TEXT, color TEXT, date TEXT, visibility TEXT, lastUser TEXT, lastAction TEXT)`);
    await query.run(`CREATE TABLE IF NOT EXISTS forum_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, userId TEXT, user TEXT, text TEXT, time TEXT, avatar TEXT)`);
    await query.run(`CREATE TABLE IF NOT EXISTS activity_log (id INTEGER PRIMARY KEY AUTOINCREMENT, workspaceId TEXT, userName TEXT, actionText TEXT, time TEXT)`);

    const userCount = await query.get("SELECT COUNT(*) as count FROM users");
    if (userCount?.count === 0) {
        try {
            const usersPath = path.join(__dirname, 'src', 'data', 'users.json');
            const raw = fs.readFileSync(usersPath, 'utf8');
            const defaultUsers = JSON.parse(raw);
            
            for (const u of defaultUsers) {
                await query.run(`INSERT INTO users VALUES (?,?,?,?,?,?,?,?)`, [
                    u.id, 
                    u.username.toLowerCase().trim(), 
                    bcrypt.hashSync(u.password, 10), // change to async later if we add register feature
                    u.name, 
                    u.role, 
                    "", 
                    "img/avatar/user.png", 
                    ""
                ]);
            }
            console.log("Database tables initialized and default users loaded.");
        } catch (e) { 
            console.error("Error loading default users:", e); 
        }
    }
}

// helper to add logs
async function logActivity(workspaceId, userName, actionText) {
    if (!userName || !actionText) return;
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    await query.run(`INSERT INTO activity_log (workspaceId, userName, actionText, time) VALUES (?, ?, ?, ?)`, [workspaceId, userName, actionText, `${dateStr} at ${timeStr}`]);
}

// sync db data to active session state
async function syncState(s) {
    if (!s.user) return;
    const d = s.data;
    d.workspaces = (await query.all("SELECT * FROM workspaces WHERE userId = ? OR isPrivate = 0", [s.user.id])).map(w => ({ ...w, isPrivate: Boolean(w.isPrivate), title: w.name }));
    if (!s.currentWorkspaceId && d.workspaces.length > 0) s.currentWorkspaceId = d.workspaces[0].id;
    
    // fix data leak: query only tasks and columns for the current active space context
    const currentSpace = s.currentWorkspaceId || "";
    d.columns = await query.all("SELECT * FROM columns WHERE workspaceId = ? ORDER BY position ASC, id ASC", [currentSpace]);
    d.tasks = await query.all("SELECT * FROM tasks WHERE columnId IN (SELECT id FROM columns WHERE workspaceId = ?)", [currentSpace]);
    
    d.events = await query.all("SELECT * FROM events WHERE userId = ? OR visibility = 'team'", [s.user.id]);
    d.forumMessages = await query.all("SELECT f.*, COALESCE(u.avatar, f.avatar) as avatar FROM forum_messages f LEFT JOIN users u ON f.userId = u.id ORDER BY f.id ASC", []);
    d.activityLogs = await query.all("SELECT * FROM activity_log WHERE workspaceId = ? ORDER BY id DESC LIMIT 15", [currentSpace]);
}

function renderLoginView(err) { return UI_Views.login(err); }

// AUTH ROUTES

// check if session cookies exist
app.get('/api/auth/check', async (req, res) => {
    if (!req.session.user) return res.send(renderLoginView());
    req.session.currentYear = new Date().getFullYear();
    req.session.currentMonth = new Date().getMonth();
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// login controller
app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body;
    const user = await query.get("SELECT * FROM users WHERE username = ?", [String(username).toLowerCase().trim()]);
    if (!user || !bcrypt.compareSync(password, user.password)) return res.send(renderLoginView("Invalid username or password"));
    
    console.log(`User logged in: ${username} (session: ${req.sessionID.substring(0,6)})`);
    req.session.user = { id: user.id, name: user.name, role: user.role, office: user.office || "", avatar: user.avatar, projectId: user.projectId };
    req.session.currentYear = new Date().getFullYear();
    req.session.currentMonth = new Date().getMonth();
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// handle logout
app.post('/api/auth/logout', (req, res) => { 
    console.log("User logged out.");
    req.session.destroy();
    res.send(renderLoginView()); 
});

// SECURITY CHECKS

// from here on, only logged in users can continue (htmx reloads the page and shows the login)
const deny = (res, status) => res.set('HX-Refresh', 'true').status(status).end();

app.use((req, res, next) => {
    if (!req.session.user) return deny(res, 401);
    next();
});

// a private board, with its columns and tasks, can only be used by its owner
const ownSpace = `SELECT id FROM workspaces WHERE (isPrivate = 0 OR userId = ?) AND id = `;
const canUseSpace = (user, id) => query.get(ownSpace + `?`, [user.id, id]);
const canUseColumn = (user, id) => query.get(ownSpace + `(SELECT workspaceId FROM columns WHERE id = ?)`, [user.id, id]);
const canUseTask = (user, id) => query.get(ownSpace + `(SELECT c.workspaceId FROM tasks t JOIN columns c ON c.id = t.columnId WHERE t.id = ?)`, [user.id, id]);

// a private event can only be used by the person who made it
const canUseEvent = (user, id) => query.get(`SELECT id FROM events WHERE (visibility = 'team' OR userId = ?) AND id = ?`, [user.id, id]);

const checkId = (canUse) => async (req, res, next) => {
    if (!await canUse(req.session.user, req.params.id)) return deny(res, 403);
    next();
};

app.use(['/view/switch-workspace/:id', '/api/workspaces/:id'], checkId(canUseSpace));
app.use('/api/columns/:id', checkId(canUseColumn));
app.use('/api/tasks/:id', checkId(canUseTask));
app.use('/api/events/:id', checkId(canUseEvent));

// the column where a task is created or moved to
app.use('/api/tasks', async (req, res, next) => {
    const columnId = req.body?.columnId;
    if (columnId && !await canUseColumn(req.session.user, columnId)) return deny(res, 403);
    next();
});

// VIEW ROUTING

// change active layout screen
app.get('/view/route/:viewName', async (req, res) => {
    req.session.currentView = req.params.viewName;
    if (req.session.currentView === 'calendar') {
        req.session.currentYear = new Date().getFullYear();
        req.session.currentMonth = new Date().getMonth();
    }
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views[req.session.currentView](req.session), req.session));
});

// switch active workspace id
app.get('/view/switch-workspace/:id', async (req, res) => {
    req.session.currentWorkspaceId = req.params.id;
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// HTMX MODALS HTML ENDPOINTS

app.get('/view/modal/workspace-create', (req, res) => res.send(UI_Modals.workspaceCreate()));
app.get('/view/modal/column-create', (req, res) => res.send(UI_Modals.columnCreate()));

// open task modal form
app.get('/view/modal/task-add/:colId', (req, res) => {
    const defaultDate = new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0');
    res.send(UI_Modals.taskAdd(req.params.colId, defaultDate));
});

// open task edit popup modal
app.get('/view/modal/task-edit/:id', async (req, res) => {
    await syncState(req.session);
    const t = req.session.data.tasks.find(x => x.id === req.params.id);
    if (!t) return res.send("");
    res.send(UI_Modals.taskEdit(t));
});

app.get('/view/modal/event-add/:date', (req, res) => res.send(UI_Modals.eventAdd(req.params.date)));

app.get('/view/modal/event-edit/:id', async (req, res) => {
    await syncState(req.session);
    const e = req.session.data.events.find(x => x.id === req.params.id);
    if (!e) return res.send("");
    res.send(UI_Modals.eventEdit(e));
});

// HTMX LIVE SYNC

app.get('/api/sync/kanban-board', async (req, res) => { await syncState(req.session); res.send(renderKanbanBoardContent(req.session)); });
app.get('/api/sync/calendar-grid', async (req, res) => { await syncState(req.session); res.send(renderCalendarGridContent(req.session)); });
app.get('/api/sync/history', async (req, res) => {
    await syncState(req.session);
    const activeLogs = req.session.data.activityLogs.filter(l => l.workspaceId === req.session.currentWorkspaceId);
    res.send(renderLogsMarkup(activeLogs));
});

// BOARD ACTIONS 

// filter cards by typing text query
app.post('/api/board/search', async (req, res) => { 
    req.session.searchQuery = req.body.query || ""; 
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session)); 
});

// toggle history side panel
app.get('/api/board/toggle-history', async (req, res) => { 
    req.session.showHistoryPanel = !req.session.showHistoryPanel; 
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session)); 
});

// drag drop card between columns
app.put('/api/tasks/:id/move', async (req, res) => {
    console.log(`Moving card ${req.params.id} to column ${req.body.columnId}`);
    const col = req.session.data.columns.find(c => c.id === req.body.columnId);
    const curWS = req.session.data.workspaces.find(w => w.id === req.session.currentWorkspaceId);
    const user = curWS && !curWS.isPrivate ? req.session.user.name : "";
    const action = user ? `moved this card to "${col?.title || 'another column'}"` : "";

    await query.run(`UPDATE tasks SET columnId=?, lastUser=?, lastAction=? WHERE id=?`, [req.body.columnId, user, action, req.params.id]);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// delete task card
app.delete('/api/tasks/:id', async (req, res) => {
    const t = req.session.data.tasks.find(x => x.id === req.params.id);
    const curWS = req.session.data.workspaces.find(w => w.id === req.session.currentWorkspaceId);
    const user = curWS && !curWS.isPrivate ? req.session.user.name : "";
    
    await query.run(`DELETE FROM tasks WHERE id = ?`, [req.params.id]);
    if (user) await logActivity(req.session.currentWorkspaceId, user, `deleted task "${t?.title || ''}"`);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// delete column component and tasks inside it
app.delete('/api/columns/:id', async (req, res) => {
    const c = req.session.data.columns.find(x => x.id === req.params.id);
    const curWS = req.session.data.workspaces.find(w => w.id === req.session.currentWorkspaceId);
    const user = curWS && !curWS.isPrivate ? req.session.user.name : "";
    
    await query.run(`DELETE FROM columns WHERE id = ?`, [req.params.id]);
    await query.run(`DELETE FROM tasks WHERE columnId = ?`, [req.params.id]);
    if (user) await logActivity(req.session.currentWorkspaceId, user, `removed column "${c?.title || ''}"`);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// update column hex color badge
app.put('/api/columns/:id/color', async (req, res) => {
    await query.run(`UPDATE columns SET color=? WHERE id=?`, [req.body.color, req.params.id]);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// change column text title
app.put('/api/columns/:id/title', async (req, res) => {
    await query.run(`UPDATE columns SET title=? WHERE id=?`, [req.body.title, req.params.id]);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// delete active workspace canvas board
app.delete('/api/workspaces/:id', async (req, res) => {
    if (req.session.data.workspaces.length <= 1) return res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
    if (req.session.user?.name) {
        const wsTitle = req.session.data.workspaces.find(w => w.id === req.params.id)?.title || "Workspace";
        const nextWS = req.session.data.workspaces.find(w => w.id !== req.params.id)?.id || "";
        if (nextWS) await logActivity(nextWS, req.session.user.name, `deleted workspace board "${wsTitle}"`);
    }
    await query.run(`DELETE FROM tasks WHERE columnId IN (SELECT id FROM columns WHERE workspaceId = ?)`, [req.params.id]); // delete all tasks
    await query.run(`DELETE FROM columns WHERE workspaceId = ?`, [req.params.id]); // delete all columns
    await query.run(`DELETE FROM workspaces WHERE id = ?`, [req.params.id]); // delete workspace
    req.session.currentWorkspaceId = req.session.data.workspaces.find(w => w.id !== req.params.id)?.id || "";
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// make new workspace and create 3 default columns
app.post('/api/workspaces', async (req, res) => {
    const id = "space-" + Date.now();
    const priv = req.body.isPrivate ? 1 : 0;
    await query.run(`INSERT INTO workspaces VALUES (?, ?, ?, ?, ?)`, [id, req.session.user.id, req.body.title, priv, priv ? null : req.session.user.projectId]);
    await query.run(`INSERT INTO columns VALUES (?, ?, ?, ?, ?)`, [`col-1-${Date.now()}-a`, id, "To Do", "#27272A", 0]);
    await query.run(`INSERT INTO columns VALUES (?, ?, ?, ?, ?)`, [`col-2-${Date.now()}-b`, id, "In Progress", "#2563EB", 1]);
    await query.run(`INSERT INTO columns VALUES (?, ?, ?, ?, ?)`, [`col-3-${Date.now()}-c`, id, "Done", "#16A34A", 2]);
    req.session.currentWorkspaceId = id;
    if (req.session.user?.name) await logActivity(id, req.session.user.name, `created new workspace board "${req.body.title}"`);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// CRUD FOR COLUMNS AND TASKS

// route to add new column
app.post('/api/columns', async (req, res) => {
    const curWS = req.session.data.workspaces.find(w => w.id === req.session.currentWorkspaceId);
    const user = curWS && !curWS.isPrivate ? req.session.user.name : "";
    await query.run(`INSERT INTO columns VALUES (?, ?, ?, ?, ?)`, ["col-" + Date.now(), req.session.currentWorkspaceId, req.body.title, "#64748B", 99]);
    if (user) await logActivity(req.session.currentWorkspaceId, user, `added column "${req.body.title}"`);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// add new task card inside db
app.post('/api/tasks', async (req, res) => {
    const curWS = req.session.data.workspaces.find(w => w.id === req.session.currentWorkspaceId);
    const user = curWS && !curWS.isPrivate ? req.session.user.name : "";
    await query.run(`INSERT INTO tasks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, ["task-" + Date.now(), req.body.columnId, req.body.title, "", req.body.priority, "[]", req.body.date, req.body.code, user, user ? "created card":""]);
    if (user) await logActivity(req.session.currentWorkspaceId, user, `added task "${req.body.title}"`);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// update task card fields row data
app.put('/api/tasks/:id', async (req, res) => {
    const curWS = req.session.data.workspaces.find(w => w.id === req.session.currentWorkspaceId);
    const user = curWS && !curWS.isPrivate ? req.session.user.name : "";
    await query.run(`UPDATE tasks SET columnId=?, title=?, priority=?, date=?, code=?, lastUser=?, lastAction=? WHERE id=?`, [req.body.columnId, req.body.title, req.body.priority, req.body.date, req.body.code, user, user ? "updated card":"", req.params.id]);
    if (user) await logActivity(req.session.currentWorkspaceId, user, `edited task "${req.body.title}"`);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.board(req.session), req.session));
});

// CALENDAR AND FORUM 

// change active calendar month rendering view
app.get('/api/calendar/month-change/:dir', async (req, res) => {
    req.session.currentMonth += parseInt(req.params.dir);
    if (req.session.currentMonth < 0) { req.session.currentMonth = 11; req.session.currentYear--; }
    else if (req.session.currentMonth > 11) { req.session.currentMonth = 0; req.session.currentYear++; }
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.calendar(req.session), req.session));
});

// insert new calendar event
app.post('/api/events', async (req, res) => {
    const id = "ev-" + Date.now();
    const uId = req.body.visibility === "private" ? req.session.user.id : null;
    const pId = req.body.visibility === "team" ? req.session.user.projectId : null;
    await query.run(`INSERT INTO events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [id, uId, pId, req.body.title, req.body.time, req.body.type, req.body.color, req.body.date, req.body.visibility, req.session.user.name, "scheduled event"]);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.calendar(req.session), req.session));
});

// update calendar event fields
app.put('/api/events/:id', async (req, res) => {
    const uId = req.body.visibility === "private" ? req.session.user.id : null;
    const pId = req.body.visibility === "team" ? req.session.user.projectId : null;
    await query.run(`UPDATE events SET userId=?, projectId=?, title=?, time=?, type=?, color=?, date=?, visibility=?, lastUser=?, lastAction=? WHERE id=?`, [uId, pId, req.body.title, req.body.time, req.body.type, req.body.color, req.body.date, req.body.visibility, req.session.user.name, "updated event", req.params.id]);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.calendar(req.session), req.session));
});

// delete custom event
app.delete('/api/events/:id', async (req, res) => { 
    await query.run(`DELETE FROM events WHERE id = ?`, [req.params.id]); 
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.calendar(req.session), req.session)); 
});

// save message in chat corporate forum table
app.post('/api/forum/message', async (req, res) => {
    console.log(`New forum message from ${req.session.user.name}`);
    await query.run(`INSERT INTO forum_messages (userId, user, text, time, avatar) VALUES (?, ?, ?, ?, ?)`, [req.session.user.id, req.session.user.name, req.body.text, new Date().toISOString(), req.session.user.avatar]);
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.forum(req.session), req.session));
});

// update user profile data inside settings view
app.put('/api/profile/update', async (req, res) => {
    await query.run(`UPDATE users SET name=?, role=?, office=?, avatar=? WHERE id=?`, [req.body.name, req.body.role, req.body.office, req.body.avatar, req.session.user.id]);
    req.session.user = { ...req.session.user, name: req.body.name, role: req.body.role, office: req.body.office, avatar: req.body.avatar };
    await syncState(req.session); 
    res.send(UI_Views.shell(UI_Views.settings(req.session), req.session));
});

// run application listener port
app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));