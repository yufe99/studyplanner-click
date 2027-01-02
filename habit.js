/* Habit Tracker — StudyPlanner.click
   Free forever, no sign-in. Habits and check-ins live only in this
   browser's localStorage. Pure date/streak helpers are exported for
   Node tests; DOM code only runs in a browser. */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'sp_habits_v1';

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* Local-date ISO string (YYYY-MM-DD). Deliberately not toISOString(),
     which is UTC and would flip the day near midnight. */
  function iso(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function todayISO(now) { return iso(now || new Date()); }

  function parseISO(s) {
    var p = String(s).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function addDaysISO(s, n) {
    var d = parseISO(s);
    d.setDate(d.getDate() + n);
    return iso(d);
  }
  /* Monday of the week containing s (weeks start on Monday). */
  function mondayOf(s) {
    var d = parseISO(s);
    var dow = (d.getDay() + 6) % 7; /* Mon=0 ... Sun=6 */
    d.setDate(d.getDate() - dow);
    return iso(d);
  }
  function weekDates(s) {
    var mon = mondayOf(s), out = [];
    for (var i = 0; i < 7; i++) out.push(addDaysISO(mon, i));
    return out;
  }

  /* Current streak: consecutive checked days ending today — or ending
     yesterday if today is not checked yet, so an unfinished today does
     not read as a broken streak before the day is over. */
  function calcStreak(checks, today) {
    checks = checks || {};
    var cur = checks[today] ? today : addDaysISO(today, -1);
    var n = 0;
    while (checks[cur]) { n++; cur = addDaysISO(cur, -1); }
    return n;
  }
  function bestStreak(checks) {
    var days = Object.keys(checks || {}).filter(function (d) { return checks[d]; }).sort();
    var best = 0, run = 0, prev = null;
    days.forEach(function (d) {
      run = (prev && addDaysISO(prev, 1) === d) ? run + 1 : 1;
      if (run > best) best = run;
      prev = d;
    });
    return best;
  }
  function weekCount(checks, anyDayInWeek) {
    checks = checks || {};
    return weekDates(anyDayInWeek).filter(function (d) { return checks[d]; }).length;
  }
  function totalChecks(checks) {
    return Object.keys(checks || {}).filter(function (d) { return checks[d]; }).length;
  }

  /* ---- state helpers (pure, testable) ---- */
  function emptyState() { return { habits: [], checks: {} }; }

  function addHabit(state, name, minimum, cue, id, created) {
    name = String(name || '').trim();
    if (!name) return null;
    var habit = {
      id: id || ('h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)),
      name: name.slice(0, 80),
      minimum: String(minimum || '').trim().slice(0, 120),
      cue: String(cue || '').trim().slice(0, 120),
      created: created || todayISO()
    };
    state.habits.push(habit);
    if (!state.checks[habit.id]) state.checks[habit.id] = {};
    return habit;
  }
  function removeHabit(state, id) {
    state.habits = state.habits.filter(function (h) { return h.id !== id; });
    delete state.checks[id];
  }
  /* Toggle one day. Future days cannot be checked — a streak you have
     not lived yet is not a streak. Returns the new checked state, or
     null if the toggle was refused. */
  function toggleCheck(state, id, date, today) {
    if (date > today) return null;
    if (!state.checks[id]) state.checks[id] = {};
    if (state.checks[id][date]) delete state.checks[id][date];
    else state.checks[id][date] = true;
    return !!state.checks[id][date];
  }
  function isValidState(s) {
    return !!s && Array.isArray(s.habits) && !!s.checks && typeof s.checks === 'object' &&
      s.habits.every(function (h) { return h && typeof h.id === 'string' && typeof h.name === 'string'; });
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY, iso: iso, todayISO: todayISO, parseISO: parseISO,
    addDaysISO: addDaysISO, mondayOf: mondayOf, weekDates: weekDates,
    calcStreak: calcStreak, bestStreak: bestStreak, weekCount: weekCount,
    totalChecks: totalChecks, emptyState: emptyState, addHabit: addHabit,
    removeHabit: removeHabit, toggleCheck: toggleCheck, isValidState: isValidState
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.HabitTracker = api;

  if (typeof document === 'undefined') return;

  /* ---- browser UI ---- */
  var PRESETS = [
    { name: 'Study session', minimum: 'Open my notes and set a 10-minute timer', cue: 'After dinner' },
    { name: 'Read', minimum: '2 pages in bed', cue: 'After I plug in my phone' },
    { name: 'Walk outside', minimum: 'Shoes on, walk to the corner and back', cue: 'After lunch' },
    { name: 'Language practice', minimum: '5 new words, said out loud', cue: 'With morning coffee' },
    { name: 'No phone in bed', minimum: 'Phone charges outside the bedroom tonight', cue: 'After brushing my teeth' }
  ];
  var DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var state = load();
  var weekOffset = 0; /* 0 = this week, -1 = last week, ... */

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyState();
      var parsed = JSON.parse(raw);
      return isValidState(parsed) ? parsed : emptyState();
    } catch (e) { return emptyState(); }
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* private mode: keep working in memory */ }
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function prettyDate(s) {
    var d = parseISO(s);
    return MONTHS[d.getMonth()] + ' ' + d.getDate();
  }

  function render() {
    var today = todayISO();
    var anchor = addDaysISO(mondayOf(today), weekOffset * 7);
    var days = weekDates(anchor);
    var board = document.getElementById('habit-board');
    var summary = document.getElementById('habit-summary');
    var weekLabel = document.getElementById('week-label');
    if (!board) return;

    weekLabel.textContent = (weekOffset === 0 ? 'This week · ' : weekOffset === -1 ? 'Last week · ' : '') +
      prettyDate(days[0]) + ' – ' + prettyDate(days[6]);
    document.getElementById('week-next').disabled = weekOffset >= 0;

    var doneToday = state.habits.filter(function (h) {
      return state.checks[h.id] && state.checks[h.id][today];
    }).length;
    var bestCurrent = state.habits.reduce(function (m, h) {
      return Math.max(m, calcStreak(state.checks[h.id], today));
    }, 0);
    var allTime = state.habits.reduce(function (m, h) { return m + totalChecks(state.checks[h.id]); }, 0);
    summary.innerHTML =
      '<div class="sumcard"><strong>' + doneToday + ' / ' + state.habits.length + '</strong><span>done today</span></div>' +
      '<div class="sumcard"><strong>' + bestCurrent + (bestCurrent === 1 ? ' day' : ' days') + '</strong><span>longest current streak</span></div>' +
      '<div class="sumcard"><strong>' + allTime + '</strong><span>check-ins all time</span></div>';

    if (!state.habits.length) {
      board.innerHTML = '<p class="habit-empty">No habits yet — and that is the right starting size. ' +
        'Add <strong>one</strong> habit above, sized so small a bad day can still carry it, ' +
        'or start from a preset. You can add a second once the first feels boring.</p>';
      return;
    }

    var head = '<tr><th class="habit-name-col">Habit</th>' + days.map(function (d, i) {
      return '<th class="' + (d === today ? 'is-today' : '') + '">' + DAY_NAMES[i] +
        '<span>' + parseISO(d).getDate() + '</span></th>';
    }).join('') + '<th>Streak</th><th></th></tr>';

    var rows = state.habits.map(function (h) {
      var checks = state.checks[h.id] || {};
      var streak = calcStreak(checks, today);
      var best = bestStreak(checks);
      var cells = days.map(function (d) {
        var on = !!checks[d];
        var future = d > today;
        return '<td class="' + (d === today ? 'is-today' : '') + '">' +
          '<button type="button" class="check-cell' + (on ? ' on' : '') + '" data-toggle="' + esc(h.id) +
          '" data-date="' + d + '"' + (future ? ' disabled' : '') +
          ' aria-pressed="' + on + '" aria-label="' + esc(h.name) + ' on ' + prettyDate(d) +
          (future ? ' (future day)' : on ? ': done, tap to undo' : ': not done, tap to check in') + '">' +
          (on ? '&#10003;' : '') + '</button></td>';
      }).join('');
      var meta = [];
      if (h.minimum) meta.push('Minimum: ' + esc(h.minimum));
      if (h.cue) meta.push('Cue: ' + esc(h.cue));
      var doneBtn = checks[today]
        ? '<button type="button" class="mini" data-toggle="' + esc(h.id) + '" data-date="' + today + '">Undo today</button>'
        : '<button type="button" class="mini done-today" data-toggle="' + esc(h.id) + '" data-date="' + today + '">Done today</button>';
      return '<tr><td class="habit-name-col"><strong>' + esc(h.name) + '</strong>' +
        (meta.length ? '<span class="habit-meta">' + meta.join(' · ') + '</span>' : '') +
        '<span class="habit-actions">' + doneBtn + '</span></td>' + cells +
        '<td class="streak-cell"><strong>' + streak + (streak === 1 ? ' day' : ' days') + '</strong>' +
        '<span>best ' + best + ' · ' + weekCount(checks, anchor) + '/7 ' +
        (weekOffset === 0 ? 'this week' : 'that week') + '</span></td>' +
        '<td><button type="button" class="del habit-del" data-delete="' + esc(h.id) +
        '" aria-label="Delete habit ' + esc(h.name) + '">Delete</button></td></tr>';
    }).join('');

    board.innerHTML = '<div class="tablewrap"><table class="habit-table"><thead>' + head +
      '</thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="habit-hint">Tap any day up to today to check in or undo — backfilling yesterday honestly is fine, ' +
      'future days stay locked. A streak survives an unchecked today until midnight; it only breaks when a full day passes empty.</p>';
  }

  function init() {
    var form = document.getElementById('habit-form');
    if (!form) return;

    var presetBox = document.getElementById('habit-presets');
    presetBox.innerHTML = PRESETS.map(function (p, i) {
      return '<button type="button" class="ghost preset-chip" data-preset="' + i + '">+ ' + esc(p.name) + '</button>';
    }).join('');
    presetBox.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-preset]');
      if (!btn) return;
      var p = PRESETS[Number(btn.getAttribute('data-preset'))];
      if (state.habits.some(function (h) { return h.name.toLowerCase() === p.name.toLowerCase(); })) {
        document.getElementById('habit-msg').textContent = '"' + p.name + '" is already on your board.';
        return;
      }
      addHabit(state, p.name, p.minimum, p.cue);
      save(); render();
      document.getElementById('habit-msg').textContent =
        'Added "' + p.name + '" with its minimum version. Edit the words any time by deleting and re-adding — the minimum is the part that matters.';
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = document.getElementById('habit-name').value;
      var minimum = document.getElementById('habit-minimum').value;
      var cue = document.getElementById('habit-cue').value;
      var habit = addHabit(state, name, minimum, cue);
      if (!habit) {
        document.getElementById('habit-msg').textContent = 'Give the habit a name first — short beats perfect.';
        return;
      }
      save(); render(); form.reset();
      document.getElementById('habit-msg').textContent = state.habits.length >= 4
        ? 'Added. Four or more new habits at once is where most January plans quietly collapse — consider letting this one settle before adding another.'
        : 'Added "' + habit.name + '". Check in today, even at the minimum size, and the chain starts at 1.';
      document.getElementById('habit-name').focus();
    });

    document.getElementById('habit-board').addEventListener('click', function (e) {
      var del = e.target.closest('[data-delete]');
      if (del) {
        var id = del.getAttribute('data-delete');
        var habit = state.habits.filter(function (h) { return h.id === id; })[0];
        if (habit && confirm('Delete "' + habit.name + '" and its check-in history? This cannot be undone.')) {
          removeHabit(state, id); save(); render();
        }
        return;
      }
      var btn = e.target.closest('[data-toggle]');
      if (!btn || btn.disabled) return;
      var result = toggleCheck(state, btn.getAttribute('data-toggle'), btn.getAttribute('data-date'), todayISO());
      if (result !== null) { save(); render(); }
    });

    document.getElementById('week-prev').addEventListener('click', function () { weekOffset--; render(); });
    document.getElementById('week-next').addEventListener('click', function () {
      if (weekOffset < 0) { weekOffset++; render(); }
    });

    document.getElementById('habit-export').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'habit-tracker-backup.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
    var importInput = document.getElementById('habit-import');
    document.getElementById('habit-import-btn').addEventListener('click', function () { importInput.click(); });
    importInput.addEventListener('change', function () {
      var file = importInput.files && importInput.files[0];
      if (!file) return;
      file.text().then(function (text) {
        try {
          var parsed = JSON.parse(text);
          if (!isValidState(parsed)) throw new Error('bad shape');
          state = parsed; weekOffset = 0; save(); render();
          document.getElementById('habit-msg').textContent = 'Backup imported: ' + state.habits.length + ' habit(s) restored.';
        } catch (err) {
          document.getElementById('habit-msg').textContent = 'That file does not look like a habit tracker backup — nothing was changed.';
        }
        importInput.value = '';
      });
    });

    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : globalThis);
