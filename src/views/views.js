// views.js - komore workspace engine

// clean html to avoid xss or breaks
function cleanHTML(str) {
    if (!str) {
        return "";
    }
    return str.replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#x27;');
}

// tailwind styles for ui components
const screenCenterClass = "fixed inset-0 bg-[#F4F6F9] flex items-center justify-center z-50 p-4";
const mainBoxClass = "bg-white p-8 rounded-3xl border border-gray-100 shadow-xl w-full max-w-md flex flex-col gap-6";
const labelClass = "block text-xs font-semibold text-gray-400 uppercase mb-1";
const inputClass = "w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-blue-500";
const inputGrayClass = "w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs focus:outline-none focus:border-blue-500 font-medium";
const btnBlueClass = "w-full bg-blue-600 text-white py-2.5 rounded-xl text-xs font-medium hover:bg-blue-700 transition-colors cursor-pointer shadow-sm mt-2 flex items-center justify-center gap-2";
const btnSaveClass = "px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl cursor-pointer";
const btnCancelClass = "px-4 py-2 text-sm font-medium text-gray-500 hover:bg-gray-50 rounded-xl cursor-pointer";

// loop logs array and make html
function renderLogsMarkup(logs) {
    if (logs.length === 0) {
        return `<div class="text-xs text-gray-400 text-center py-6 italic">No recent workspace actions recorded.</div>`;
    }
    
    let htmlResult = "";
    for (let i = 0; i < logs.length; i++) {
        let log = logs[i];
        htmlResult += `
        <div class="py-2 text-xs flex flex-col gap-0.5">
            <p class="text-gray-600 leading-relaxed"><span class="font-semibold text-gray-900">${cleanHTML(log.userName)}</span> ${cleanHTML(log.actionText)}</p>
            <span class="text-[10px] text-gray-400 font-medium tracking-wide">${log.time}</span>
        </div>`;
    }
    return htmlResult;
}

// render kanban columns and tasks cards
function renderKanbanBoardContent(s) {
    const currentWorkspaceId = s.currentWorkspaceId;
    const allColumns = s.data.columns;
    
    // filter columns for current space
    const activeColumns = allColumns.filter(function(c) {
        return c.workspaceId === currentWorkspaceId;
    });
    
    let boardHtml = "";
    
    for (let j = 0; j < activeColumns.length; j++) {
        let column = activeColumns[j];
        
        // find tasks matching this column
        const tasks = s.data.tasks.filter(function(t) {
            if (t.columnId !== column.id) {
                return false;
            }
            if (!s.searchQuery) {
                return true;
            }
            
            let queryText = s.searchQuery.toLowerCase();
            let matchTitle = t.title.toLowerCase().includes(queryText);
            let matchCode = t.code && t.code.toLowerCase().includes(queryText);
            return matchTitle || matchCode;
        });

        let cardsHtml = "";
        for (let k = 0; k < tasks.length; k++) {
            let task = tasks[k];
            
            // priority colors for badges
            let prioColor = "bg-green-50 text-green-600 border-green-100";
            if (task.priority === "High") {
                prioColor = "bg-red-50 text-red-600 border-red-100";
            } else if (task.priority === "Medium") {
                prioColor = "bg-amber-50 text-amber-600 border-amber-100";
            }

            let traceMarkup = "";
            if (task.lastUser) {
                traceMarkup = `<div class="text-[10px] bg-slate-50 border border-slate-100 rounded-lg p-1 px-1.5 flex items-center gap-1 mt-1 pointer-events-none text-slate-500"><span><b>${cleanHTML(task.lastUser)}</b>: ${cleanHTML(task.lastAction)}</span></div>`;
            }
            
            cardsHtml += `
            <div class="task-card bg-white p-4 rounded-xl border border-gray-100 shadow-xs hover:shadow-md cursor-grab active:cursor-grabbing flex flex-col gap-2 relative group" draggable="true" ondragstart="event.dataTransfer.setData('text/plain', '${task.id}')">
                <div class="flex justify-between items-center pointer-events-none"><span class="text-[10px] font-mono text-gray-400">${cleanHTML(task.code || "")}</span><span class="text-[9px] px-2 py-0.5 rounded-md border ${prioColor}">${task.priority}</span></div>
                <h4 hx-get="/view/modal/task-edit/${task.id}" hx-target="#modal-container" class="text-[13px] font-medium text-gray-700 leading-snug cursor-pointer hover:text-blue-600 transition-colors">${cleanHTML(task.title)}</h4>
                ${traceMarkup}
                <div class="flex justify-between items-center mt-1">
                    <span class="text-[10px] text-gray-400 font-medium flex items-center gap-1 pointer-events-none"><i data-lucide="calendar" class="w-3 h-3"></i> ${task.date || 'No Date'}</span>
                    <div class="flex gap-1" onclick="event.stopPropagation()">
                        <button hx-get="/view/modal/task-edit/${task.id}" hx-target="#modal-container" class="text-gray-400 hover:text-black p-0.5 rounded cursor-pointer"><i data-lucide="edit-2" class="w-3 h-3"></i></button>
                        <button hx-delete="/api/tasks/${task.id}" hx-target="#spa-wrapper" hx-swap="outerHTML" hx-confirm="Delete card?" class="text-gray-400 hover:text-red-600 p-0.5 rounded cursor-pointer"><i data-lucide="trash-2" class="w-3 h-3"></i></button>
                    </div>
                </div>
            </div>`;
        }

        boardHtml += `
        <div class="column-container flex flex-col bg-white/70 w-80 min-w-[20rem] max-h-full rounded-2xl p-4 border border-gray-200/60 shadow-xs relative" ondragover="event.preventDefault()" ondrop="htmx.ajax('PUT', '/api/tasks/' + event.dataTransfer.getData('text/plain') + '/move', { values: { columnId: '${column.id}' }, target: '#spa-wrapper', swap: 'outerHTML' })">
            <div class="flex justify-between items-center mb-4 px-1 relative">
                <div class="flex items-center gap-2 max-w-[75%]">
                    <div class="color-badge-wrapper relative w-3.5 h-3.5 rounded-full border border-gray-300/30 shadow-xs flex-shrink-0" style="background-color: ${column.color}">
                        <input type="color" value="${column.color}" hx-put="/api/columns/${column.id}/color" hx-trigger="change" name="color" hx-target="#spa-wrapper" hx-swap="outerHTML" class="absolute inset-0 opacity-0 cursor-pointer w-full h-full scale-150">
                    </div>
                    <input type="text" name="title" value="${cleanHTML(column.title)}" hx-put="/api/columns/${column.id}/title" hx-trigger="blur, keydown[key=='Enter']" hx-target="#spa-wrapper" hx-swap="outerHTML" class="font-semibold text-gray-800 text-sm bg-transparent focus:outline-none focus:bg-gray-100 rounded px-1 w-full transition-all" autocomplete="off">
                    <span class="text-xs text-gray-400 font-medium bg-gray-100 px-2 py-0.5 rounded-md flex-shrink-0">${tasks.length}</span>
                </div>
                <div class="flex items-center gap-0.5 relative dropdown-container" onclick="event.stopPropagation()">
                    <button hx-get="/view/modal/task-add/${column.id}" hx-target="#modal-container" class="text-gray-400 hover:text-black p-1 rounded-md cursor-pointer"><i data-lucide="plus" class="w-4 h-4"></i></button>
                    <button hx-delete="/api/columns/${column.id}" hx-target="#spa-wrapper" hx-swap="outerHTML" hx-confirm="Drop column?" class="text-gray-400 hover:text-red-600 p-1 rounded-md cursor-pointer"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </div>
            </div>
            <div class="column-cards-container flex flex-col gap-3 overflow-y-auto flex-1 min-h-[200px] pb-20 pr-1">${cardsHtml}</div>
        </div>`;
    }
    
    return boardHtml;
}

// render calendar cells for current month
function renderCalendarGridContent(s) {
    let firstDay = new Date(s.currentYear, s.currentMonth, 1).getDay();
    
    // sunday index for euro calendar starting monday
    if (firstDay === 0) {
        firstDay = 6;
    } else {
        firstDay = firstDay - 1;
    }
    
    const totalDays = new Date(s.currentYear, s.currentMonth + 1, 0).getDate();
    let gridCellsHTML = "";

    // blank spaces before month starts
    for (let i = 0; i < firstDay; i++) {
        gridCellsHTML += `<div class="bg-gray-50/40 rounded-xl border border-gray-100/50 min-h-[110px]"></div>`;
    }

    // loop through all month days
    for (let day = 1; day <= totalDays; day++) {
        const m = String(s.currentMonth + 1).padStart(2, '0');
        const d = String(day).padStart(2, '0');
        const currentISO = `${s.currentYear}-${m}-${d}`;
        
        const cellTasks = s.data.tasks.filter(function(t) { return t.date === currentISO; });
        const cellEvents = s.data.events.filter(function(e) { return e.date === currentISO; });

        let itemsMarkup = "";
        
        // render task tags
        for (let x = 0; x < cellTasks.length; x++) {
            let t = cellTasks[x];
            itemsMarkup += `<div class="text-[9px] text-white bg-zinc-800 px-1.5 py-0.5 rounded-md truncate font-medium flex items-center gap-1"><i class="w-2.5 h-2.5" data-lucide="pin"></i><span><b>${cleanHTML(t.code || "")}</b>: ${cleanHTML(t.title)}</span></div>`;
        }
        
        // render user custom events
        for (let y = 0; y < cellEvents.length; y++) {
            let ev = cellEvents[y];
            let badgeIcon = "coffee";
            if (ev.visibility === 'team') {
                badgeIcon = "users";
            } else if (ev.type === 'Meeting') {
                badgeIcon = "briefcase";
            }
            
            itemsMarkup += `<div hx-get="/view/modal/event-edit/${ev.id}" hx-target="#modal-container" onclick="event.stopPropagation()" style="background-color: ${ev.color || '#2563EB'}" class="text-[9px] text-white px-1.5 py-0.5 rounded-md truncate font-semibold flex flex-col gap-0.5 items-start cursor-pointer"><div class="flex items-center gap-1 w-full truncate"><i class="w-2.5 h-2.5 shrink-0" data-lucide="${badgeIcon}"></i><span class="truncate">[${ev.time}] ${cleanHTML(ev.title)}</span></div></div>`;
        }

        gridCellsHTML += `
        <div hx-get="/view/modal/event-add/${currentISO}" hx-target="#modal-container" class="bg-white p-2 rounded-xl border border-gray-100 flex flex-col gap-1 overflow-y-auto min-h-[110px] text-left hover:border-blue-300 relative cursor-pointer">
            <span class="text-xs font-bold text-gray-400 block mb-1">${day}</span>
            ${itemsMarkup}
        </div>`;
    }
    return gridCellsHTML;
}

// ui layouts screens
const UI_Views = {
    shell: function(innerContent, s) {
        let activeClass = "nav-btn p-3 rounded-xl transition-all cursor-pointer bg-blue-50 text-blue-600 border border-blue-100";
        let inactiveClass = "nav-btn p-3 rounded-xl transition-all cursor-pointer text-gray-400 hover:text-gray-800 border border-transparent";
        
        let userAvatar = s.user?.avatar || 'img/avatar/user.png';
        
        return `
        <div id="spa-wrapper" class="w-full h-full flex gap-4">
            <aside class="w-20 bg-white rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center py-6 justify-between h-full flex-shrink-0">
                <div class="flex flex-col items-center gap-8 w-full">
                    <div class="p-1 bg-white rounded-2xl overflow-hidden w-12 h-12 flex items-center justify-center"><img src="img/logo/k-logo.png" class="w-full h-full object-contain"></div>
                    <hr class="w-8 border-gray-100">
                    <nav class="flex flex-col gap-4 w-full items-center" id="spa-nav">
                        <button hx-get="/view/route/board" hx-target="#spa-wrapper" hx-swap="outerHTML" class="${s.currentView === 'board' ? activeClass : inactiveClass}" title="Kanban Board"><i data-lucide="kanban" class="w-5 h-5"></i></button>
                        <button hx-get="/view/route/calendar" hx-target="#spa-wrapper" hx-swap="outerHTML" class="${s.currentView === 'calendar' ? activeClass : inactiveClass}" title="Calendar Schedule"><i data-lucide="calendar" class="w-5 h-5"></i></button>
                        <button hx-get="/view/route/forum" hx-target="#spa-wrapper" hx-swap="outerHTML" class="${s.currentView === 'forum' ? activeClass : inactiveClass}" title="Team Forum"><i data-lucide="messages-square" class="w-5 h-5"></i></button>
                    </nav>
                </div>
                <button hx-get="/view/route/settings" hx-target="#spa-wrapper" hx-swap="outerHTML" class="nav-btn group relative flex items-center justify-center cursor-pointer transition-all focus:outline-none" title="User Settings Profile Preferences">
                    <div class="relative w-11 h-11">
                        <img src="${userAvatar}" class="w-full h-full rounded-full object-cover border-2 border-transparent shadow-xs transition-all">
                        <span class="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white rounded-full"></span>
                    </div>
                </button>
            </aside>
            <main id="spa-content" class="flex-1 flex flex-col overflow-hidden h-full py-2 pl-2">
                ${innerContent}
                <div id="modal-container"></div>
            </main>
        </div>`;
    },

    login: function(err) {
        let errorBlock = `<div id="login-error-msg" class="hidden text-xs text-red-500 bg-red-50 border border-red-100 p-2.5 rounded-xl font-medium items-center gap-1.5"><i data-lucide="alert-circle" class="w-3.5 h-3.5"></i><span>Credentials wrong</span></div>`;
        if (err) {
            errorBlock = `<div class="text-xs text-red-500 bg-red-50 border border-red-100 p-2.5 rounded-xl font-medium flex items-center gap-1.5"><i data-lucide="alert-circle" class="w-3.5 h-3.5"></i><span>${cleanHTML(err)}</span></div>`;
        }
        
        return `
        <div id="spa-wrapper" class="${screenCenterClass}">
            <div class="${mainBoxClass}">
                <div class="text-center">
                    <div class="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl border border-blue-100 flex items-center justify-center mx-auto mb-3"><i data-lucide="lock" class="w-6 h-6"></i></div>
                    <h2 class="text-xl font-bold text-gray-900">Welcome to Komore</h2>
                    <p class="text-xs text-gray-400 mt-1">Please enter your workspace credentials</p>
                </div>
                <form hx-post="/api/auth/login" hx-target="#spa-wrapper" hx-swap="outerHTML" class="flex flex-col gap-4">
                    <div><label class="${labelClass}">Email</label><input type="email" name="username" required placeholder="user@komore.com" class="${inputGrayClass}"></div>
                    <div><label class="${labelClass}">Password</label><input type="password" name="password" required placeholder="••••••••" class="${inputGrayClass}" autocomplete="off"></div>
                    ${errorBlock}
                    <button type="submit" class="${btnBlueClass}">Sign In to Workspace</button>
                </form>
            </div>
        </div>`;
    },

    board: function(s) {
        const curWS = s.data.workspaces.find(function(w) { return w.id === s.currentWorkspaceId; });
        const isPriv = curWS ? curWS.isPrivate : false;
        const panelOpen = s.showHistoryPanel && !isPriv;

        let tabsMarkup = "";
        for (let i = 0; i < s.data.workspaces.length; i++) {
            let space = s.data.workspaces[i];
            let act = s.currentWorkspaceId === space.id;
            let tabStyle = act ? 'bg-[#E0F2FE] text-[#0284C7] border-[#B3E0F5] font-medium' : 'bg-white text-gray-600 hover:text-black border-transparent hover:bg-gray-50';
            let lockIcon = space.isPrivate ? `<i data-lucide="lock" class="w-3.5 h-3.5 pointer-events-none"></i>` : '';
            
            tabsMarkup += `<button hx-get="/view/switch-workspace/${space.id}" hx-target="#spa-wrapper" hx-swap="outerHTML" class="space-tab-btn inline-flex items-center gap-1 px-4 py-1 text-sm rounded-full border transition-all cursor-pointer ${tabStyle}"><span>${cleanHTML(space.title || space.name)}</span>${lockIcon}</button>`;
        }

        const activeLogs = s.data.activityLogs.filter(function(log) { return log.workspaceId === s.currentWorkspaceId; });
        let historyPanelVisibility = panelOpen ? '' : 'hidden';
        
        return `
        <div class="flex-1 flex w-full h-full overflow-hidden relative">
            <div id="main-board-container" class="flex-1 flex flex-col min-w-0 h-full overflow-hidden transition-all duration-200 ${panelOpen ? 'mr-80' : ''}">
                <header class="mb-5 flex flex-col gap-4 flex-shrink-0 pr-2">
                    <div class="flex justify-between items-center gap-4">
                        <div id="workspace-tabs-container" class="flex items-center gap-2 overflow-x-auto py-1">
                            ${tabsMarkup}
                            <button hx-get="/view/modal/workspace-create" hx-target="#modal-container" class="px-2.5 py-1 text-xs rounded-full border border-dashed border-gray-300 text-gray-500 hover:text-black hover:bg-gray-50 flex items-center gap-1 cursor-pointer"><i data-lucide="plus" class="w-3 h-3"></i> New Board</button>
                            <button hx-delete="/api/workspaces/${s.currentWorkspaceId}" hx-target="#spa-wrapper" hx-swap="outerHTML" hx-confirm="Drop workspace?" class="px-2 py-1 text-xs rounded-full border border-red-100 text-red-500 hover:bg-red-50 transition-all cursor-pointer flex items-center justify-center"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
                        </div>
                        <div class="flex items-center gap-2 flex-shrink-0">
                            <div class="relative w-56">
                                <i data-lucide="search" class="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
                                <input type="text" name="query" value="${cleanHTML(s.searchQuery || '')}" hx-post="/api/board/search" hx-trigger="keyup changed delay:200ms" hx-target="#spa-wrapper" hx-swap="outerHTML" placeholder="Search..." class="w-full bg-white border border-gray-200/80 rounded-xl pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-blue-400 shadow-3xs transition-all" autocomplete="off">
                            </div>
                            ${!isPriv ? `<button hx-get="/api/board/toggle-history" hx-target="#spa-wrapper" hx-swap="outerHTML" class="bg-white hover:bg-gray-50 text-gray-500 p-2 rounded-xl flex items-center justify-center border border-gray-200/80 transition-all cursor-pointer shadow-3xs"><i data-lucide="history" class="w-4 h-4"></i></button>` : ''}
                            <button hx-get="/view/modal/column-create" hx-target="#modal-container" class="bg-black hover:bg-gray-800 text-white p-2 rounded-xl flex items-center justify-center transition-all cursor-pointer shadow-sm"><i data-lucide="plus" class="w-4 h-4"></i></button>
                        </div>
                    </div>
                </header>
                <section id="kanban-board" hx-get="/api/sync/kanban-board" hx-trigger="every 5s" hx-target="this" hx-swap="innerHTML" class="flex-1 flex gap-5 overflow-x-auto pb-4 items-start select-none">
                    ${renderKanbanBoardContent(s)}
                </section>
            </div>
            <div id="history-panel" class="${historyPanelVisibility} fixed right-0 top-0 bottom-0 w-80 bg-white border-l border-gray-200/70 p-5 flex flex-col h-full z-40 overflow-hidden font-sans rounded-none shadow-xs">
                <div class="flex justify-between items-center border-b border-gray-100 pb-3 flex-shrink-0">
                    <h4 class="text-xs font-bold text-gray-900 flex items-center gap-1.5"><i data-lucide="activity" class="w-3.5 h-3.5 text-blue-500"></i> Board Activity Traces</h4>
                    <button hx-get="/api/board/toggle-history" hx-target="#spa-wrapper" hx-swap="outerHTML" class="text-gray-400 hover:text-gray-700 cursor-pointer p-0.5 rounded-lg transition-colors"><i data-lucide="x" class="w-4 h-4"></i></button>
                </div>
                <div id="history-panel-content" hx-get="/api/sync/history" hx-trigger="every 5s" hx-target="this" hx-swap="innerHTML" class="flex flex-col overflow-y-auto flex-1 pr-1">${renderLogsMarkup(activeLogs)}</div>
            </div>
        </div>`;
    },

    calendar: function(s) {
        let monthsArray = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        let currentMonthName = monthsArray[s.currentMonth];
        
        let daysHeader = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(function(d) {
            return `<div class="text-center text-xs font-semibold text-gray-400 uppercase tracking-wider py-2">${d}</div>`;
        }).join("");

        return `
        <header class="mb-5 flex justify-between items-center flex-shrink-0">
            <div><h2 class="text-lg font-bold text-gray-900">Calendar Schedule</h2><p class="text-xs text-gray-400">Unified Schedule View</p></div>
            <div class="flex items-center gap-3 bg-white px-3 py-1.5 rounded-xl border border-gray-200/60 shadow-3xs">
                <span class="text-sm font-bold text-gray-800 min-w-[110px] text-center">${currentMonthName} ${s.currentYear}</span>
                <div class="flex gap-0.5 border-l border-gray-100 pl-2">
                    <button hx-get="/api/calendar/month-change/-1" hx-target="#spa-wrapper" hx-swap="outerHTML" class="p-1 hover:bg-gray-50 rounded-lg cursor-pointer transition-colors"><i data-lucide="chevron-left" class="w-4 h-4 text-gray-600"></i></button>
                    <button hx-get="/api/calendar/month-change/1" hx-target="#spa-wrapper" hx-swap="outerHTML" class="p-1 hover:bg-gray-50 rounded-lg cursor-pointer transition-colors"><i data-lucide="chevron-right" class="w-4 h-4 text-gray-600"></i></button>
                </div>
            </div>
        </header>
        <div class="flex-1 bg-white rounded-3xl border border-gray-100 shadow-3xs p-4 flex flex-col overflow-hidden">
            <div class="grid grid-calendar-fixed border-b border-gray-100 mb-2">${daysHeader}</div>
            <div id="calendar-grid" hx-get="/api/sync/calendar-grid" hx-trigger="every 5s" hx-target="this" hx-swap="innerHTML" class="grid-calendar-fixed flex-1 overflow-y-auto pr-1 pb-1">
                ${renderCalendarGridContent(s)}
            </div>
        </div>`;
    },

    forum: function(s) {
        let lastDateStr = null;
        let msgList = "";
        
        for (let i = 0; i < s.data.forumMessages.length; i++) {
            let msg = s.data.forumMessages[i];
            let isMe = String(msg.userId) === String(s.user.id);
            let msgDate = new Date();
            let displayTime = msg.time || "";
            
            if (msg.time && (msg.time.includes('T') || !isNaN(Date.parse(msg.time)))) {
                let parsedDate = new Date(msg.time);
                if (!isNaN(parsedDate.getTime())) {
                    msgDate = parsedDate;
                    displayTime = parsedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                }
            }
            
            let displayDate = msgDate.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
            let dateSeparator = "";
            if (displayDate !== lastDateStr) {
                lastDateStr = displayDate;
                dateSeparator = `<div class="flex justify-center my-3 w-full"><span class="bg-gray-100 text-gray-400 text-[10px] font-semibold uppercase tracking-wider px-3 py-1 rounded-xl border border-gray-200/50 shadow-3xs">${displayDate}</span></div>`;
            }

            let boxSideClass = isMe ? 'justify-end' : 'justify-start';
            let rowDirectionClass = isMe ? 'flex-row-reverse' : 'flex-row';
            let bubbleStyleClass = isMe ? 'bg-blue-50 border-blue-100' : 'bg-gray-50 border border-gray-200/60';

            msgList += `
            ${dateSeparator}
            <div class="flex w-full ${boxSideClass} mb-1">
                <div class="flex gap-3 max-w-sm ${rowDirectionClass}">
                    <img src="${msg.avatar}" class="w-7 h-7 rounded-full object-cover">
                    <div class="border p-3 rounded-2xl ${bubbleStyleClass}">
                        <span class="text-[11px] font-bold block">${cleanHTML(msg.user)}</span>
                        <p class="text-xs break-all text-gray-700">${cleanHTML(msg.text)}</p>
                        <span class="text-[9px] text-gray-400 block text-right mt-1 font-medium tracking-wide">${displayTime}</span>
                    </div>
                </div>
            </div>`;
        }

        return `
        <header class="mb-5 flex-shrink-0"><h2 class="text-lg font-bold text-gray-900">Developer Forum</h2><p class="text-xs text-gray-400">Workspace channel</p></header>
        <div class="flex-1 bg-white rounded-3xl border border-gray-100 shadow-2xs p-4 flex flex-col overflow-hidden max-w-3xl">
            <div id="forum-chat-container" class="flex-1 overflow-y-auto flex flex-col gap-4 mb-4 pr-1 scroll-smooth">${msgList}</div>
            <form hx-post="/api/forum/message" hx-target="#spa-wrapper" hx-swap="outerHTML" class="flex gap-2 items-center border-t border-gray-50 pt-3">
                <input type="text" name="text" required placeholder="Write a message to your team..." class="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-4 py-2 text-xs focus:outline-none focus:border-blue-500 transition-all" autocomplete="off">
                <button type="submit" class="bg-black text-white px-4 py-2 rounded-xl text-xs font-medium hover:bg-gray-800 transition-colors cursor-pointer">Send</button>
            </form>
        </div>
        <script>var c = document.getElementById("forum-chat-container"); if(c) c.scrollTop = c.scrollHeight;</script>`;
    },

    settings: function(s) {
        return `
        <div class="p-6 max-w-2xl mx-auto flex flex-col gap-6 animate-fade-in">
            <div><h1 class="text-xl font-bold text-gray-800">Account Settings</h1><p class="text-xs text-gray-400">Profile information</p></div>
            <div class="bg-white border border-gray-100 rounded-2xl p-6 shadow-2xs flex flex-col gap-6">
                <form hx-put="/api/profile/update" hx-target="#spa-wrapper" hx-swap="outerHTML" class="flex flex-col gap-4">
                    <div class="flex items-center gap-4 pb-4 border-b border-gray-50">
                        <div class="relative w-16 h-16 rounded-full border border-gray-100 overflow-hidden bg-gray-50 flex-shrink-0 shadow-inner"><img id="settings-avatar-img" src="${s.user.avatar}" class="w-full h-full object-cover"></div>
                        <div class="flex flex-col gap-1.5 text-left">
                            <label class="text-xs font-semibold text-gray-700">Profile Picture</label>
                            <label class="cursor-pointer inline-block bg-blue-50 text-blue-600 hover:bg-blue-100 font-medium text-xs py-1.5 px-3 rounded-lg transition-colors">Choose Image File<input type="file" id="settings-input-avatar" accept="image/*" onchange="var r = new FileReader(); r.onload = function(e){ document.getElementById('settings-avatar-img').src = e.target.result; document.getElementById('avatar-hidden-input').value = e.target.result; }; r.readAsDataURL(this.files[0]);" class="hidden"></label>
                            <input type="hidden" name="avatar" id="avatar-hidden-input" value="${s.user.avatar}">
                        </div>
                    </div>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                        <div class="flex flex-col gap-1"><label class="${labelClass}">Full Name</label><input type="text" name="name" value="${cleanHTML(s.user.name)}" required class="${inputClass}" autocomplete="off"></div>
                        <div class="flex flex-col gap-1"><label class="${labelClass}">Job Title / Role</label><input type="text" name="role" value="${cleanHTML(s.user.role)}" required class="${inputClass}" autocomplete="off"></div>
                        <div class="flex flex-col gap-1 md:col-span-2"><label class="${labelClass}">Office / Department Location</label><input type="text" name="office" value="${cleanHTML(s.user.office)}" class="${inputClass}" autocomplete="off"></div>
                    </div>
                    <button type="submit" class="mt-2 bg-zinc-900 hover:bg-black text-white text-xs font-medium p-3 rounded-xl shadow-xs transition-all cursor-pointer">Save Profile Changes</button>
                </form>
                <div class="border-t border-gray-100 pt-4 mt-2"><button hx-post="/api/auth/logout" hx-target="#spa-wrapper" hx-swap="outerHTML" class="w-full bg-red-50 text-red-600 hover:bg-red-100 font-medium text-xs p-3 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"><i data-lucide="log-out" class="w-4 h-4"></i>Sign Out</button></div>
            </div>
        </div>`;
    }
};

// popups overlays layouts templates
const UI_Modals = {
    workspaceCreate: function() {
        return `
        <div id="workspace-modal" class="fixed inset-0 bg-black/40 backdrop-blur-xs justify-center items-center flex z-50 p-4 animate-fade-in">
            <div class="bg-white rounded-3xl border border-gray-100 shadow-2xl p-6 w-full max-w-md flex flex-col gap-4 relative">
                <h3 class="font-bold text-gray-900 text-base">Create New Workspace</h3>
                <form hx-post="/api/workspaces" hx-target="#spa-wrapper" hx-swap="outerHTML" hx-on::after-request="document.getElementById('workspace-modal').remove()" class="flex flex-col gap-4 text-left">
                    <div><label class="${labelClass}">Board Title</label><input type="text" name="title" required class="${inputClass}" autocomplete="off"></div>
                    <div class="flex items-center gap-2 py-1 select-none"><input type="checkbox" name="isPrivate" value="1" id="w-priv" class="rounded border-gray-300 text-blue-600 w-4 h-4"><label for="w-priv" class="text-xs font-semibold text-gray-500 cursor-pointer">Keep this Kanban board private</label></div>
                    <div class="flex justify-end gap-2 mt-2"><button type="button" onclick="document.getElementById('workspace-modal').remove()" class="${btnCancelClass}">Cancel</button><button type="submit" class="${btnSaveClass}">Create Board</button></div>
                </form>
            </div>
        </div>`;
    },

    columnCreate: function() {
        return `
        <div id="col-modal" class="fixed inset-0 bg-black/40 backdrop-blur-xs justify-center items-center flex z-50 p-4 animate-fade-in">
            <div class="bg-white rounded-3xl border border-gray-100 shadow-2xl p-6 w-full max-w-md flex flex-col gap-4 relative">
                <h3 class="font-bold text-gray-900 text-base">Create New Column</h3>
                <form hx-post="/api/columns" hx-target="#spa-wrapper" hx-swap="outerHTML" hx-on::after-request="document.getElementById('col-modal').remove()" class="flex flex-col gap-4 text-left">
                    <div><label class="${labelClass}">Column Title</label><input type="text" name="title" required class="${inputClass}" autocomplete="off"></div>
                    <div class="flex justify-end gap-2 mt-2"><button type="button" onclick="document.getElementById('col-modal').remove()" class="${btnCancelClass}">Cancel</button><button type="submit" class="${btnSaveClass}">Add Column</button></div>
                </form>
            </div>
        </div>`;
    },

    taskAdd: function(colId, defaultDate) {
        return `
        <div id="task-modal" class="fixed inset-0 bg-black/40 backdrop-blur-xs justify-center items-center flex z-50 p-4 animate-fade-in">
            <div class="bg-white rounded-3xl border border-gray-100 shadow-2xl p-6 w-full max-w-md flex flex-col gap-4 relative">
                <h3 class="font-bold text-gray-900 text-base">Workspace Card</h3>
                <form hx-post="/api/tasks" hx-target="#spa-wrapper" hx-swap="outerHTML" hx-on::after-request="document.getElementById('task-modal').remove()" class="flex flex-col gap-4 text-left">
                    <input type="hidden" name="columnId" value="${colId}">
                    <div><label class="${labelClass}">Card Title</label><input type="text" name="title" required placeholder="Describe task..." class="${inputClass}" autocomplete="off"></div>
                    <div class="grid grid-cols-2 gap-3">
                        <div><label class="${labelClass}">Task Code</label><input type="text" name="code" required class="${inputClass}" autocomplete="off"></div>
                        <div><label class="${labelClass}">Priority</label><select name="priority" class="${inputClass}"><option value="High">High</option><option value="Medium" selected>Medium</option><option value="Low">Low</option></select></div>
                    </div>
                    <div><label class="${labelClass}">Due Date</label><input type="date" name="date" value="${defaultDate}" required class="${inputClass}"></div>
                    <div class="flex justify-end gap-2 mt-2"><button type="button" onclick="document.getElementById('task-modal').remove()" class="${btnCancelClass}">Cancel</button><button type="submit" class="${btnSaveClass}">Save Changes</button></div>
                </form>
            </div>
        </div>`;
    },

    taskEdit: function(t) {
        let isHigh = t.priority === 'High' ? 'selected' : '';
        let isMedium = t.priority === 'Medium' ? 'selected' : '';
        let isLow = t.priority === 'Low' ? 'selected' : '';
        
        return `
        <div id="task-modal" class="fixed inset-0 bg-black/40 backdrop-blur-xs justify-center items-center flex z-50 p-4 animate-fade-in">
            <div class="bg-white rounded-3xl border border-gray-100 shadow-2xl p-6 w-full max-w-md flex flex-col gap-4 relative">
                <h3 class="font-bold text-gray-900 text-base">Workspace Card</h3>
                <form hx-put="/api/tasks/${t.id}" hx-target="#spa-wrapper" hx-swap="outerHTML" hx-on::after-request="document.getElementById('task-modal').remove()" class="flex flex-col gap-4 text-left">
                    <input type="hidden" name="columnId" value="${t.columnId}">
                    <div><label class="${labelClass}">Card Title</label><input type="text" name="title" value="${cleanHTML(t.title)}" required class="${inputClass}" autocomplete="off"></div>
                    <div class="grid grid-cols-2 gap-3">
                        <div><label class="${labelClass}">Task Code</label><input type="text" name="code" value="${cleanHTML(t.code || '')}" required class="${inputClass}" autocomplete="off"></div>
                        <div><label class="${labelClass}">Priority</label><select name="priority" class="${inputClass}"><option value="High" ${isHigh}>High</option><option value="Medium" ${isMedium}>Medium</option><option value="Low" ${isLow}>Low</option></select></div>
                    </div>
                    <div><label class="${labelClass}">Due Date</label><input type="date" name="date" value="${t.date || ''}" required class="${inputClass}"></div>
                    <div class="flex justify-end gap-2 mt-2"><button type="button" onclick="document.getElementById('task-modal').remove()" class="${btnCancelClass}">Cancel</button><button type="submit" class="${btnSaveClass}">Save Changes</button></div>
                </form>
            </div>
        </div>`;
    },

    eventAdd: function(date) {
        return `
        <div id="event-modal" class="fixed inset-0 bg-black/40 backdrop-blur-xs justify-center items-center flex z-50 p-4 animate-fade-in">
            <div class="bg-white rounded-3xl border border-gray-100 shadow-2xl p-6 w-full max-w-md flex flex-col gap-4 relative">
                <h3 class="font-bold text-gray-900 text-base">New Event</h3>
                <form hx-post="/api/events" hx-target="#spa-wrapper" hx-swap="outerHTML" hx-on::after-request="document.getElementById('event-modal').remove()" class="flex flex-col gap-4 text-left">
                    <input type="hidden" name="date" value="${date}">
                    <div><label class="${labelClass}">Title</label><input type="text" name="title" required class="${inputClass}" autocomplete="off"></div>
                    <div class="grid grid-cols-2 gap-3">
                        <div><label class="${labelClass}">Execution Time</label><input type="time" name="time" required class="${inputClass}"></div>
                        <div><label class="${labelClass}">Event Tag Type</label><select name="type" class="${inputClass}"><option value="Meeting">Meeting / Sync</option><option value="Urgent">Urgent Deadline</option><option value="Personal">Break / Personal</option></select></div>
                    </div>
                    <div><label class="${labelClass}">Visibility Scope</label><select name="visibility" class="${inputClass}"><option value="private">Private</option><option value="team" selected>Team</option></select></div>
                    <div>
                        <label class="block text-xs font-semibold text-gray-400 uppercase mb-1">Custom Display Color</label>
                        <div class="flex items-center gap-3 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 w-full">
                            <div class="relative w-6 h-6 rounded-full border border-gray-300 shadow-xs shrink-0 overflow-hidden" id="event-color-preview" style="background-color: #2563EB;">
                                <input type="color" name="color" value="#2563EB" oninput="document.getElementById('event-color-preview').style.backgroundColor = this.value" class="absolute inset-0 opacity-0 cursor-pointer w-full h-full scale-150">
                        </div>
                            <span class="text-xs text-gray-500 font-medium">Custom event tint</span>
                        </div>
                    </div>
                    <div class="flex justify-end gap-2 mt-2"><button type="button" onclick="document.getElementById('event-modal').remove()" class="${btnCancelClass}">Cancel</button><button type="submit" class="${btnSaveClass}">Save Event</button></div>
                </form>
            </div>
        </div>`;
    },

    eventEdit: function(e) {
        let isMeeting = e.type === 'Meeting' ? 'selected' : '';
        let isUrgent = e.type === 'Urgent' ? 'selected' : '';
        let isPersonal = e.type === 'Personal' ? 'selected' : '';
        
        let isPrivate = e.visibility === 'private' ? 'selected' : '';
        let isTeam = e.visibility === 'team' ? 'selected' : '';
        
        let customColor = e.color || '#2563EB';

        return `
        <div id="event-modal" class="fixed inset-0 bg-black/40 backdrop-blur-xs justify-center items-center flex z-50 p-4 animate-fade-in">
            <div class="bg-white rounded-3xl border border-gray-100 shadow-2xl p-6 w-full max-w-md flex flex-col gap-4 relative">
                <h3 class="font-bold text-gray-900 text-base">Modify Event</h3>
                <form hx-put="/api/events/${e.id}" hx-target="#spa-wrapper" hx-swap="outerHTML" hx-on::after-request="document.getElementById('event-modal').remove()" class="flex flex-col gap-4 text-left">
                    <input type="hidden" name="date" value="${e.date}">
                    <div><label class="${labelClass}">Title</label><input type="text" name="title" value="${cleanHTML(e.title)}" required class="${inputClass}" autocomplete="off"></div>
                    <div class="grid grid-cols-2 gap-3">
                        <div><label class="${labelClass}">Execution Time</label><input type="time" name="time" value="${e.time}" required class="${inputClass}"></div>
                        <div><label class="${labelClass}">Event Tag Type</label><select name="type" class="${inputClass}"><option value="Meeting" ${isMeeting}>Meeting / Sync</option><option value="Urgent" ${isUrgent}>Urgent Deadline</option><option value="Personal" ${isPersonal}>Break / Personal</option></select></div>
                    </div>
                    <div><label class="${labelClass}">Visibility Scope</label><select name="visibility" class="${inputClass}"><option value="private" ${isPrivate}>Private</option><option value="team" ${isTeam}>Team</option></select></div>
                    <div>
                        <label class="block text-xs font-semibold text-gray-400 uppercase mb-1">Custom Display Color</label>
                        <div class="flex items-center gap-3 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 w-full">
                            <div class="relative w-6 h-6 rounded-full border border-gray-300 shadow-xs shrink-0 overflow-hidden" id="event-color-preview" style="background-color: ${customColor};">
                                <input type="color" name="color" value="${customColor}" oninput="document.getElementById('event-color-preview').style.backgroundColor = this.value" class="absolute inset-0 opacity-0 cursor-pointer w-full h-full scale-150">
                            </div>
                            <span class="text-xs text-gray-500 font-medium">Custom event tint</span>
                        </div>
                    </div>
                    <div class="flex justify-between items-center mt-2">
                        <button type="button" hx-delete="/api/events/${e.id}" hx-target="#spa-wrapper" hx-swap="outerHTML" hx-confirm="Drop event row?" class="px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-xl cursor-pointer flex items-center gap-1"><i data-lucide="trash-2" class="w-4 h-4"></i> Delete</button>
                        <div class="flex gap-2 ml-auto"><button type="button" onclick="document.getElementById('event-modal').remove()" class="${btnCancelClass}">Cancel</button><button type="submit" class="${btnSaveClass}">Save Event</button></div>
                    </div>
                </form>
            </div>
        </div>`;
    }
};

// export views modules
module.exports = { 
    UI: {
        screenCenter: screenCenterClass,
        mainBox: mainBoxClass,
        label: labelClass,
        input: inputClass,
        inputGray: inputGrayClass,
        btnBlue: btnBlueClass,
        btnSave: btnSaveClass,
        btnCancel: btnCancelClass
    }, 
    UI_Views, 
    UI_Modals, 
    renderLogsMarkup, 
    renderKanbanBoardContent, 
    renderCalendarGridContent 
};