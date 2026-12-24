# Komore

Komore is a high-performance, framework-less Single Page Application (SPA) built as a Fullstack Dev bootcamp final project to showcase clean server-side architecture. 
Designed for corporate environments, the platform centralizes an advanced Kanban board, a shared corporate calendar, a team communication forum, and an automated activity auditing log. 

By leveraging a backend powered by Node.js, Express, and HTMX, the system delivers instant, fluid reactivity across all views while keeping client-side JavaScript to an absolute minimum. Data security and granular privacy are core pillars of the application, featuring a robust multi-user session architecture, bcryptjs password hashing, relational SQLite3 persistence, customizable profile dashboards, and strict workspace isolation for fully private task and event management.

---

## Local Installation & Setup

Follow these commands to initialize and run the application in a local development environment:

1. Install Node modules dependencies:
   npm install

2. Environment configuration (.env file included in the root directory):
   PORT=3000
   SESSION_SECRET=miri_dom_mart_komore
   NODE_ENV=development

3. Launch the Express server core:
   node server.js

4. URL Access:
   Open http://localhost:3000
   
---

## Test Accounts & Credentials

User accounts are managed and stored inside the `src/data/users.json` file. Two default accounts have been pre-loaded so you can easily test the application.

To log in, please enter the email (username) and password for either of these users:

### Account 1: Full Stack Developer
* **Email / Username:** `user@komore.com`
* **Password:** `user123`

### Account 2: UI/UX Designer
* **Email / Username:** `user2@komore.com`
* **Password:** `user123`

---

## Tech Stack

* Backend: Node.js, Express
* Frontend: HTMX v1.9.10, Tailwind CSS v4
* Database & Sessions: SQLite3, Express-Session
* Security: bcryptjs

---

## Key Features

* Advanced Kanban Board: Interactive pipeline mutations, custom column management, and live background state polling.
* Corporate Calendar: Operational schedule view aggregating workspace task deadlines and events with explicit private or team visibility scopes.
* Developer Forum: Communication channel utilizing asynchronous hypermedia swapping and input output character encoding against stored XSS.
* Activity Traces: Isolated workspace auditing panels that log atomic historical data updates per session.
* Account Settings: Multi-user profile management supporting custom metadata updates and sequential binary base64 profile image parsing.

---

## Project Structure

komore/
├── docs/                     # Academic and presentation files
│   └── komore-dch.pdf        # Project presentation (German)
├── demo/                     # Academic and presentation files
│   └── komore-demo.mp4       # A visual Demo
├── public/                   # Static assets served to the client
│   ├── css/
│   │   └── styles.css        # Custom layout overhauls & animations
│   ├── img/
│   │   ├── favicon.ico       # App branding icon
│   │   ├── logo/
│   │   │   ├── k-banner.png  # App branding banner
│   │   │   └── k-logo.png    # App branding logo
│   │   └── avatar/
│   │       └── user.png      # Avatar default profile picture
│   └── index.html            # Main SPA Wrapper & HTMX bootloader
├── src/
│   ├── data/
│   │   ├── database.db       # SQLite production file (auto-generated)
│   │   └── users.json        # Mock user credentials data seeds
│   └── views/
│       └── views.js          # Modular UI layouts & server-side components
├── .env                      # Local environment settings
├── package.json              # Node dependencies and project scripts
├── README.md                 # Project entry documentation
└── server.js                 # Secure server core engine & API routes


---
Developed by Míriam Domínguez Martínez — July 2026.