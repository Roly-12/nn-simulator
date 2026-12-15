/**
 * N&N Calendrier — logique (fonctions pures, sans accès à la page).
 * Utilisable dans le navigateur (window.Agenda) et sous Node.js (tests).
 * Écrit sans syntaxe récente pour fonctionner sur les téléphones plus anciens.
 *
 * Dates « AAAA-MM-JJ », heures « HH:MM », heure locale du téléphone.
 *
 * Un événement : { id, title, category, allDay, date, endDate, start, end, location, people, notes,
 *                  reminder (minutes avant, -1 = aucun), repeat, repeatUntil, exceptions: [dates] }
 * Pour un événement « toute la journée », le rappel est calculé à partir de 8 h le jour même.
 */
(function (root) {
  'use strict';

  var VERSION = 1;

  var CATEGORIES = [
    { id: 'reunion', label: 'Réunion', color: '#257de0' },
    { id: 'client', label: 'Rendez-vous client', color: '#f47230' },
    { id: 'echeance', label: 'Échéance / paiement', color: '#00b894' },
    { id: 'deplacement', label: 'Déplacement', color: '#f2a600' },
    { id: 'formation', label: 'Formation', color: '#ee7fac' },
    { id: 'personnel', label: 'Personnel', color: '#008a17' },
    { id: 'autre', label: 'Autre', color: '#6a4ce2' },
    { id: 'anniversaire', label: 'Anniversaire / fête', color: '#ec4647' }
  ];

  var REPEATS = {
    none: 'Ne se répète pas',
    daily: 'Chaque jour',
    weekdays: 'Du lundi au vendredi',
    weekly: 'Chaque semaine',
    biweekly: 'Toutes les 2 semaines',
    monthly: 'Chaque mois',
    yearly: 'Chaque année'
  };

  var REMINDERS = [
    { value: -1, label: 'Aucun rappel' },
    { value: 0, label: 'À l\'heure de l\'événement' },
    { value: 10, label: '10 minutes avant' },
    { value: 30, label: '30 minutes avant' },
    { value: 60, label: '1 heure avant' },
    { value: 120, label: '2 heures avant' },
    { value: 1440, label: '1 jour avant' },
    { value: 2880, label: '2 jours avant' },
    { value: 10080, label: '1 semaine avant' }
  ];

  var ALL_DAY_HOUR = 8;
  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
    'septembre', 'octobre', 'novembre', 'décembre'];

  // ---------- Dates ----------

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) {
    var p = String(s || '').split('-');
    var y = Number(p[0]), m = Number(p[1]), d = Number(p[2]);
    if (!y || !m || !d) return null;
    var date = new Date(y, m - 1, d);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
    return date;
  }
  function isValidISO(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && parseISO(s) !== null; }
  function isValidTime(t) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t)); }
  function addDays(iso, n) {
    var d = parseISO(iso);
    return toISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
  }
  function daysBetween(a, b) {
    var da = parseISO(a), db = parseISO(b);
    return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate()) -
      Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / 86400000);
  }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
  /** n mois plus tard, au même jour (31 → dernier jour des mois plus courts). */
  function addMonths(iso, n, day) {
    var d = parseISO(iso);
    var dd = day || d.getDate();
    var total = d.getMonth() + n;
    var y = d.getFullYear() + Math.floor(total / 12);
    var m = ((total % 12) + 12) % 12;
    return toISO(new Date(y, m, Math.min(dd, daysInMonth(y, m))));
  }
  function weekday(iso) { return parseISO(iso).getDay(); }
  function toMinutes(t) { var p = String(t).split(':'); return Number(p[0]) * 60 + Number(p[1]); }
  function fromMinutes(m) { m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function dateTime(iso, time) {
    var d = parseISO(iso), t = toMinutes(time);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(t / 60), t % 60);
  }

  function longDate(iso) {
    var d = parseISO(iso);
    return JOURS[d.getDay()] + ' ' + (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + MOIS[d.getMonth()] + ' ' + d.getFullYear();
  }
  function monthLabel(y, m) { return MOIS[m] + ' ' + y; }
  function timeLabel(t) { return String(t).replace(':', ' h '); }

  /** Les 42 jours (6 semaines, du lundi au dimanche) affichés pour un mois. */
  function monthGrid(year, month) {
    var first = new Date(year, month, 1);
    var shift = (first.getDay() + 6) % 7; // lundi = 0
    var start = toISO(new Date(year, month, 1 - shift));
    var out = [];
    for (var i = 0; i < 42; i++) out.push(addDays(start, i));
    return out;
  }

  /** Lundi de la semaine d'une date. */
  function weekStart(iso) { return addDays(iso, -((weekday(iso) + 6) % 7)); }

  // ---------- Événements ----------

  var counter = 0;
  function uid() {
    counter += 1;
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + counter.toString(36);
  }

  function category(id) {
    for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].id === id) return CATEGORIES[i];
    return CATEGORIES[6];
  }

  /** Vérifie et nettoie une saisie. Lève une erreur en français si elle n'est pas valide. */
  function cleanEvent(e) {
    var ev = {
      title: String(e.title || '').trim().slice(0, 100),
      category: category(e.category).id,
      allDay: !!e.allDay,
      date: e.date,
      endDate: e.endDate || e.date,
      start: e.allDay ? '' : (e.start || ''),
      end: e.allDay ? '' : (e.end || ''),
      location: String(e.location || '').trim().slice(0, 120),
      people: String(e.people || '').trim().slice(0, 200),
      notes: String(e.notes || '').trim().slice(0, 1000),
      reminder: e.reminder === undefined || e.reminder === '' ? -1 : Number(e.reminder),
      repeat: REPEATS[e.repeat] ? e.repeat : 'none',
      repeatUntil: e.repeatUntil || ''
    };
    if (!ev.title) throw new Error('Donnez un titre à l\'événement.');
    if (!isValidISO(ev.date)) throw new Error('La date n\'est pas valide.');
    if (!isValidISO(ev.endDate)) throw new Error('La date de fin n\'est pas valide.');
    if (ev.endDate < ev.date) throw new Error('La date de fin doit être le même jour ou après la date de début.');
    if (!ev.allDay) {
      if (!isValidTime(ev.start)) throw new Error('Indiquez l\'heure de début.');
      if (!ev.end) ev.end = fromMinutes(Math.min(toMinutes(ev.start) + 60, 23 * 60 + 59));
      if (!isValidTime(ev.end)) throw new Error('L\'heure de fin n\'est pas valide.');
      if (ev.endDate === ev.date && toMinutes(ev.end) <= toMinutes(ev.start)) {
        throw new Error('L\'heure de fin doit être après l\'heure de début.');
      }
    }
    var okReminder = REMINDERS.some(function (r) { return r.value === ev.reminder; });
    if (!okReminder) ev.reminder = -1;
    if (ev.repeat === 'none') ev.repeatUntil = '';
    if (ev.repeatUntil && !isValidISO(ev.repeatUntil)) throw new Error('La date de fin de répétition n\'est pas valide.');
    if (ev.repeatUntil && ev.repeatUntil < ev.date) throw new Error('La répétition doit se terminer après la première date.');
    if (ev.repeat !== 'none' && daysBetween(ev.date, ev.endDate) >= minGap(ev.repeat)) {
      throw new Error('Un événement répété ne peut pas durer plus longtemps que l\'intervalle entre deux répétitions.');
    }
    return ev;
  }

  function minGap(repeat) {
    return { daily: 1, weekdays: 1, weekly: 7, biweekly: 14, monthly: 28, yearly: 365 }[repeat] || 100000;
  }

  function addEvent(state, e) {
    var ev = cleanEvent(e);
    ev.id = uid();
    ev.exceptions = [];
    state.events.push(ev);
    return ev;
  }

  function findEvent(state, id) {
    for (var i = 0; i < state.events.length; i++) if (state.events[i].id === id) return state.events[i];
    return null;
  }

  /** Modifie l'événement (toute la série s'il se répète). */
  function updateEvent(state, id, e) {
    var ev = findEvent(state, id);
    if (!ev) throw new Error('Événement introuvable.');
    var clean = cleanEvent(e);
    Object.keys(clean).forEach(function (k) { ev[k] = clean[k]; });
    // Les exceptions qui ne tombent plus sur une date de la série n'ont plus de sens.
    ev.exceptions = ev.exceptions.filter(function (x) { return isStartDate(ev, x); });
    return ev;
  }

  /** Modifie une seule date d'une série : elle devient un événement à part. */
  function updateOccurrence(state, id, occDate, e) {
    var ev = findEvent(state, id);
    if (!ev) throw new Error('Événement introuvable.');
    var copy = cleanEvent(e);
    copy.repeat = 'none'; copy.repeatUntil = '';
    copy.id = uid(); copy.exceptions = [];
    if (ev.exceptions.indexOf(occDate) === -1) ev.exceptions.push(occDate);
    state.events.push(copy);
    return copy;
  }

  /** Supprime : 'one' = cette date seulement, 'following' = cette date et les suivantes, 'all' = tout. */
  function deleteEvent(state, id, mode, occDate) {
    var ev = findEvent(state, id);
    if (!ev) return false;
    if (ev.repeat === 'none' || mode === 'all' || (mode === 'following' && occDate <= ev.date)) {
      state.events.splice(state.events.indexOf(ev), 1);
      return true;
    }
    if (mode === 'one') {
      if (ev.exceptions.indexOf(occDate) === -1) ev.exceptions.push(occDate);
    } else if (mode === 'following') {
      ev.repeatUntil = addDays(occDate, -1);
      ev.exceptions = ev.exceptions.filter(function (x) { return x < occDate; });
    }
    return true;
  }

  // ---------- Répétitions ----------

  /** Date de début de la n-ième répétition (n = 0 pour la première). */
  function nthStart(ev, n) {
    var day = parseISO(ev.date).getDate();
    switch (ev.repeat) {
      case 'daily': return addDays(ev.date, n);
      case 'weekly': return addDays(ev.date, 7 * n);
      case 'biweekly': return addDays(ev.date, 14 * n);
      case 'monthly': return addMonths(ev.date, n, day);
      case 'yearly': return addMonths(ev.date, 12 * n, day);
      default: return n === 0 ? ev.date : null;
    }
  }

  function isStartDate(ev, iso) {
    if (iso < ev.date || (ev.repeatUntil && iso > ev.repeatUntil)) return false;
    if (ev.repeat === 'weekdays') { var w = weekday(iso); return w >= 1 && w <= 5; }
    if (ev.repeat === 'none') return iso === ev.date;
    var list = starts(ev, iso, iso, true);
    return list.length === 1;
  }

  /** Dates de début des répétitions qui commencent entre from et to (exceptions comprises si raw). */
  function starts(ev, from, to, raw) {
    var out = [];
    var last = ev.repeatUntil && ev.repeatUntil < to ? ev.repeatUntil : to;
    if (ev.repeat === 'none') {
      if (ev.date >= from && ev.date <= last) out.push(ev.date);
    } else if (ev.repeat === 'weekdays') {
      var d = ev.date > from ? ev.date : from;
      for (var k = 0; d <= last && k < 4000; k++, d = addDays(d, 1)) {
        var w = weekday(d);
        if (w >= 1 && w <= 5) out.push(d);
      }
    } else {
      // Saut direct près de `from` pour les répétitions à pas fixe en jours.
      var step = { daily: 1, weekly: 7, biweekly: 14 }[ev.repeat];
      var n = 0;
      if (step && from > ev.date) n = Math.max(0, Math.floor(daysBetween(ev.date, from) / step) - 1);
      if (!step && from > ev.date) {
        var months = (parseISO(from).getFullYear() - parseISO(ev.date).getFullYear()) * 12 + (parseISO(from).getMonth() - parseISO(ev.date).getMonth());
        n = Math.max(0, Math.floor(months / (ev.repeat === 'yearly' ? 12 : 1)) - 1);
      }
      for (var i = 0; i < 4000; i++, n++) {
        var s = nthStart(ev, n);
        if (s > last) break;
        if (s >= from) out.push(s);
      }
    }
    if (raw) return out;
    return out.filter(function (x) { return ev.exceptions.indexOf(x) === -1; });
  }

  /** Occurrences d'un événement qui touchent la période [from, to] (y compris celles commencées avant). */
  function occurrences(ev, from, to) {
    var span = daysBetween(ev.date, ev.endDate);
    return starts(ev, addDays(from, -span), to).map(function (s) {
      return { event: ev, date: s, endDate: addDays(s, span), key: ev.id + '@' + s };
    });
  }

  function sortOcc(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.event.allDay !== b.event.allDay) return a.event.allDay ? -1 : 1;
    if (a.event.start !== b.event.start) return a.event.start < b.event.start ? -1 : 1;
    return a.event.title < b.event.title ? -1 : 1;
  }

  /** Toutes les occurrences de la période, triées. `filter(ev)` facultatif. */
  function expand(state, from, to, filter) {
    var out = [];
    state.events.forEach(function (ev) {
      if (filter && !filter(ev)) return;
      occurrences(ev, from, to).forEach(function (o) { out.push(o); });
    });
    return out.sort(sortOcc);
  }

  /** Occurrences présentes un jour donné (événements de plusieurs jours compris), triées. */
  function onDay(state, iso, filter) {
    return expand(state, iso, iso, filter).sort(function (a, b) {
      var aa = a.event.allDay || a.date < iso, bb = b.event.allDay || b.date < iso;
      if (aa !== bb) return aa ? -1 : 1;
      return sortOcc(a, b);
    });
  }

  /** Recherche dans le titre, le lieu, les participants et les notes (sans tenir compte des accents). */
  function fold(s) {
    return String(s || '').toLowerCase().replace(/[àâä]/g, 'a').replace(/[éèêë]/g, 'e').replace(/[îï]/g, 'i')
      .replace(/[ôö]/g, 'o').replace(/[ùûü]/g, 'u').replace(/ç/g, 'c');
  }
  function matches(ev, query) {
    var q = fold(query).trim();
    if (!q) return true;
    var text = fold([ev.title, ev.location, ev.people, ev.notes, category(ev.category).label].join(' '));
    return q.split(/\s+/).every(function (w) { return text.indexOf(w) !== -1; });
  }

  // ---------- Rappels ----------

  function occurrenceStart(o) {
    return dateTime(o.date, o.event.allDay ? pad(ALL_DAY_HOUR) + ':00' : o.event.start);
  }

  /** Rappels à déclencher entre `since` (exclu) et `now` (inclus), deux objets Date. */
  function dueReminders(state, since, now) {
    var from = toISO(since), to = addDays(toISO(now), 8);
    var out = [];
    expand(state, addDays(from, -1), to, function (ev) { return ev.reminder >= 0; }).forEach(function (o) {
      var at = new Date(occurrenceStart(o).getTime() - o.event.reminder * 60000);
      if (at > since && at <= now) out.push({ occ: o, at: at });
    });
    return out;
  }

  function reminderLabel(min) {
    for (var i = 0; i < REMINDERS.length; i++) if (REMINDERS[i].value === min) return REMINDERS[i].label;
    return '';
  }

  // ---------- État ----------

  function createState() { return { version: VERSION, events: [] }; }

  function normalizeState(s) {
    if (!s || typeof s !== 'object' || Object.prototype.toString.call(s.events) !== '[object Array]') return null;
    var events = [];
    s.events.forEach(function (e) {
      if (!e || typeof e !== 'object') return;
      try {
        var ev = cleanEvent(e);
        ev.id = e.id || uid();
        ev.exceptions = Object.prototype.toString.call(e.exceptions) === '[object Array]'
          ? e.exceptions.filter(isValidISO) : [];
        events.push(ev);
      } catch (err) { /* événement illisible : ignoré */ }
    });
    return { version: VERSION, events: events };
  }

  // ---------- Partage d'événements par lien ----------

  var SHARE_FIELDS = ['title', 'category', 'allDay', 'date', 'endDate', 'start', 'end', 'location', 'people', 'notes',
    'reminder', 'repeat', 'repeatUntil'];

  function b64encode(str) {
    if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(str)));
    return Buffer.from(str, 'utf8').toString('base64');
  }
  function b64decode(b64) {
    if (typeof atob === 'function') return decodeURIComponent(escape(atob(b64)));
    return Buffer.from(b64, 'base64').toString('utf8');
  }

  /** Texte à mettre après « #ajouter= » dans l'adresse : les événements, sans leurs identifiants. */
  function encodeShare(events) {
    var list = events.map(function (ev) {
      var o = {};
      SHARE_FIELDS.forEach(function (k) {
        var v = ev[k];
        if (v === '' || v === false || v === undefined || (k === 'endDate' && v === ev.date) || (k === 'repeat' && v === 'none')) return;
        o[k] = v;
      });
      return o;
    });
    return b64encode(JSON.stringify({ v: 1, e: list })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /** Relit un lien de partage. Renvoie les événements valides (sans identifiant), ou lève une erreur. */
  function decodeShare(code) {
    var data;
    try {
      var b64 = String(code || '').replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      data = JSON.parse(b64decode(b64));
    } catch (e) { throw new Error('Ce lien d\'ajout n\'est pas valide ou est incomplet.'); }
    if (!data || Object.prototype.toString.call(data.e) !== '[object Array]') throw new Error('Ce lien d\'ajout ne contient aucun événement.');
    var out = [];
    data.e.slice(0, 200).forEach(function (e) {
      try { out.push(cleanEvent(e || {})); } catch (err) { /* ignoré */ }
    });
    if (!out.length) throw new Error('Ce lien d\'ajout ne contient aucun événement valide.');
    return out;
  }

  function sameEvent(a, b) {
    return a.title === b.title && a.date === b.date && a.allDay === b.allDay && (a.start || '') === (b.start || '') && a.repeat === b.repeat;
  }

  /** Ajoute les événements reçus qui ne sont pas déjà dans l'agenda. Renvoie ceux ajoutés. */
  function mergeEvents(state, events) {
    var added = [];
    events.forEach(function (e) {
      var exists = state.events.some(function (x) { return sameEvent(x, e); });
      if (!exists) added.push(addEvent(state, e));
    });
    return added;
  }

  // ---------- Export vers l'agenda du téléphone (.ics) ----------

  function icsText(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function icsDate(iso) { return iso.replace(/-/g, ''); }
  function icsDateTime(iso, time) { return icsDate(iso) + 'T' + time.replace(':', '') + '00'; }

  function rrule(ev) {
    if (ev.repeat === 'none') return null;
    var day = parseISO(ev.date).getDate();
    var r;
    switch (ev.repeat) {
      case 'daily': r = 'FREQ=DAILY'; break;
      case 'weekdays': r = 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'; break;
      case 'weekly': r = 'FREQ=WEEKLY'; break;
      case 'biweekly': r = 'FREQ=WEEKLY;INTERVAL=2'; break;
      // Le 29, 30 ou 31 : ce jour-là, ou le dernier jour du mois s'il est plus court (comme dans l'application).
      case 'monthly': r = day > 28 ? 'FREQ=MONTHLY;BYMONTHDAY=' + day + ',-1;BYSETPOS=1' : 'FREQ=MONTHLY'; break;
      case 'yearly':
        r = day > 28 ? 'FREQ=YEARLY;BYMONTH=' + (parseISO(ev.date).getMonth() + 1) + ';BYMONTHDAY=' + day + ',-1;BYSETPOS=1' : 'FREQ=YEARLY';
        break;
    }
    if (ev.repeatUntil) r += ';UNTIL=' + (ev.allDay ? icsDate(ev.repeatUntil) : icsDateTime(ev.repeatUntil, '23:59'));
    return r;
  }

  function fold75(line) {
    var out = [];
    while (line.length > 74) { out.push(line.slice(0, 74)); line = ' ' + line.slice(74); }
    out.push(line);
    return out.join('\r\n');
  }

  /** Calendrier .ics (répétitions, exceptions et rappels compris) à ouvrir sur le téléphone. */
  function toICS(events, stampDate) {
    var stamp = icsDate(stampDate || toISO(new Date())) + 'T000000Z';
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//N&N Groupe//N&N Calendrier//FR', 'CALSCALE:GREGORIAN',
      'X-WR-CALNAME:N&N Groupe'];
    events.forEach(function (ev) {
      lines.push('BEGIN:VEVENT', 'UID:' + ev.id + '@nn-calendrier', 'DTSTAMP:' + stamp);
      if (ev.allDay) {
        lines.push('DTSTART;VALUE=DATE:' + icsDate(ev.date), 'DTEND;VALUE=DATE:' + icsDate(addDays(ev.endDate, 1)));
      } else {
        lines.push('DTSTART:' + icsDateTime(ev.date, ev.start), 'DTEND:' + icsDateTime(ev.endDate, ev.end));
      }
      lines.push('SUMMARY:' + icsText(ev.title));
      if (ev.location) lines.push('LOCATION:' + icsText(ev.location));
      var desc = [category(ev.category).label];
      if (ev.people) desc.push('Participants : ' + ev.people);
      if (ev.notes) desc.push(ev.notes);
      lines.push('DESCRIPTION:' + icsText(desc.join('\n')), 'CATEGORIES:' + icsText(category(ev.category).label));
      var r = rrule(ev);
      if (r) lines.push('RRULE:' + r);
      ev.exceptions.forEach(function (x) {
        lines.push(ev.allDay ? 'EXDATE;VALUE=DATE:' + icsDate(x) : 'EXDATE:' + icsDateTime(x, ev.start));
      });
      if (ev.reminder >= 0) {
        var trig;
        if (ev.allDay) {
          var m = ALL_DAY_HOUR * 60 - ev.reminder;
          trig = (m < 0 ? '-PT' + (-m) : 'PT' + m) + 'M';
        } else {
          trig = ev.reminder === 0 ? 'PT0M' : '-PT' + ev.reminder + 'M';
        }
        lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(ev.title), 'TRIGGER:' + trig, 'END:VALARM');
      }
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold75).join('\r\n');
  }

  var api = {
    VERSION: VERSION, CATEGORIES: CATEGORIES, REPEATS: REPEATS, REMINDERS: REMINDERS, ALL_DAY_HOUR: ALL_DAY_HOUR,
    JOURS: JOURS, MOIS: MOIS,
    toISO: toISO, parseISO: parseISO, isValidISO: isValidISO, isValidTime: isValidTime, addDays: addDays,
    addMonths: addMonths, daysBetween: daysBetween, weekday: weekday, toMinutes: toMinutes, fromMinutes: fromMinutes,
    longDate: longDate, monthLabel: monthLabel, timeLabel: timeLabel, monthGrid: monthGrid, weekStart: weekStart,
    category: category, cleanEvent: cleanEvent, addEvent: addEvent, findEvent: findEvent, updateEvent: updateEvent,
    updateOccurrence: updateOccurrence, deleteEvent: deleteEvent, occurrences: occurrences, expand: expand, onDay: onDay,
    matches: matches, dueReminders: dueReminders, reminderLabel: reminderLabel, occurrenceStart: occurrenceStart,
    encodeShare: encodeShare, decodeShare: decodeShare, mergeEvents: mergeEvents, sameEvent: sameEvent,
    createState: createState, normalizeState: normalizeState, toICS: toICS, rrule: rrule
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Agenda = api;
})(this);
