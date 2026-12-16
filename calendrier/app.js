/* N&N Calendrier — interface. Écrit sans syntaxe récente pour fonctionner
   aussi sur les navigateurs de téléphone plus anciens. */
(function () {
  'use strict';

  var A = window.Agenda, L = window.SuiviLock, U = window.UI;
  var $ = U.$, qsa = U.qsa, h = U.h, clear = U.clear, today = U.today, openForm = U.openForm;

  var STORAGE_KEY = 'nn-calendrier-v1';
  var FILTER_KEY = 'nn-calendrier-filtres';
  var BACKUP_KEY = 'nn-calendrier-last-backup';
  var JOURS_COURTS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
  var MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  // ---------- Stockage ----------

  function getLS(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function setLS(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }

  var storageOk = true;
  function load() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) { var st = A.normalizeState(JSON.parse(raw)); if (st) return st; }
    } catch (e) { storageOk = false; }
    return A.createState();
  }
  function save() {
    storageOk = setLS(STORAGE_KEY, JSON.stringify(state));
    $('storage-warning').hidden = storageOk;
  }

  var state = load();
  var hidden = {};
  try { hidden = JSON.parse(getLS(FILTER_KEY) || '{}') || {}; } catch (e) { hidden = {}; }
  var ui = { view: 'mois', cursor: today(), agendaDays: 60 };
  function visible(ev) { return !hidden[ev.category]; }

  // ---------- Textes ----------

  function hm(t) { var p = t.split(':'); return Number(p[0]) + ' h' + (p[1] === '00' ? '' : ' ' + p[1]); }
  function shortDate(iso) { var d = A.parseISO(iso); return d.getDate() + ' ' + MOIS_COURTS[d.getMonth()]; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /** Horaire d'une occurrence, vu depuis un jour donné. */
  function when(o, day) {
    var ev = o.event;
    var multi = o.endDate !== o.date;
    if (ev.allDay) return multi ? 'Du ' + shortDate(o.date) + ' au ' + shortDate(o.endDate) : 'Toute la journée';
    if (!multi) return hm(ev.start) + ' – ' + hm(ev.end);
    if (day === o.date) return 'À partir de ' + hm(ev.start);
    if (day === o.endDate) return 'Jusqu\'à ' + hm(ev.end);
    return 'Toute la journée';
  }

  var flashTimer = null;
  function flash(msg) {
    var el = $('flash');
    el.textContent = msg; el.hidden = false;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { el.hidden = true; }, 2800);
  }
  function commit(msg) { save(); render(); if (msg) flash(msg); }

  // ---------- Navigation ----------

  function show(view) {
    ui.view = view;
    qsa('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + view; });
    qsa('.tab').forEach(function (t) {
      if (t.getAttribute('data-view') === view) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
    $('filters').hidden = view === 'reglages';
    $('fab').hidden = view === 'reglages';
    if (window.history && window.history.replaceState && window.location.hash !== '#' + view && !pendingImport) {
      window.history.replaceState(null, '', '#' + view);
    }
    render();
    window.scrollTo(0, 0);
  }

  qsa('.tab').forEach(function (t) { t.addEventListener('click', function () { show(t.getAttribute('data-view')); }); });
  qsa('[data-step]').forEach(function (b) {
    b.addEventListener('click', function () {
      var n = Number(b.getAttribute('data-step'));
      ui.cursor = ui.view === 'semaine' ? A.addDays(ui.cursor, 7 * n) : A.addMonths(ui.cursor, n);
      render();
    });
  });
  $('today-btn').addEventListener('click', function () {
    ui.cursor = today();
    if (ui.view === 'reglages' || ui.view === 'agenda') show('mois'); else render();
  });
  $('fab').addEventListener('click', function () { eventDialog(null, ui.view === 'agenda' ? today() : ui.cursor); });
  $('day-add').addEventListener('click', function () { eventDialog(null, ui.cursor); });
  $('modal-close').addEventListener('click', U.closeModal);
  $('modal').addEventListener('click', function (e) { if (e.target === this) U.closeModal(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && U.isModalOpen()) U.closeModal();
  });

  // ---------- Rendu ----------

  function render() {
    $('lock-btn').hidden = !L.isEnabled();
    renderFilters();
    if (ui.view === 'mois') renderMonth();
    if (ui.view === 'semaine') renderWeek();
    if (ui.view === 'agenda') renderAgenda();
    if (ui.view === 'reglages') renderSettings();
  }

  function renderFilters() {
    var box = clear($('filters'));
    A.CATEGORIES.forEach(function (c) {
      box.appendChild(h('button', {
        type: 'button', className: 'filter', 'aria-pressed': String(!hidden[c.id]),
        title: hidden[c.id] ? 'Afficher : ' + c.label : 'Masquer : ' + c.label,
        onclick: function () {
          if (hidden[c.id]) delete hidden[c.id]; else hidden[c.id] = true;
          setLS(FILTER_KEY, JSON.stringify(hidden));
          render();
        }
      }, [h('i', { className: 'cat-dot', style: 'background:' + c.color }), c.label]));
    });
  }

  function evItem(o, day) {
    var ev = o.event, c = A.category(ev.category);
    var meta = [];
    if (ev.location) meta.push('📍 ' + ev.location);
    if (ev.people) meta.push('👥 ' + ev.people);
    return h('li', null, h('button', {
      type: 'button', className: 'ev', style: 'border-left-color:' + c.color,
      onclick: function () { eventDialog(o); }
    }, [
      h('span', { className: 'ev-time' }, when(o, day || o.date)),
      h('span', { className: 'ev-title' }, [
        h('i', { className: 'cat-dot', style: 'background:' + c.color, 'aria-hidden': 'true' }),
        ev.title,
        ev.repeat !== 'none' ? h('span', { className: 'ev-icon', title: A.REPEATS[ev.repeat], 'aria-label': A.REPEATS[ev.repeat] }, ' ↻') : null,
        ev.reminder >= 0 ? h('span', { className: 'ev-icon', title: A.reminderLabel(ev.reminder), 'aria-label': 'Rappel : ' + A.reminderLabel(ev.reminder) }, ' 🔔') : null
      ]),
      meta.length ? h('span', { className: 'ev-meta' }, meta.join(' · ')) : null,
      h('span', { className: 'sr-only' }, c.label)
    ]));
  }

  function renderMonth() {
    var d = A.parseISO(ui.cursor), y = d.getFullYear(), m = d.getMonth(), t = today();
    $('month-title').textContent = cap(A.monthLabel(y, m));
    var days = A.monthGrid(y, m);
    var occ = A.expand(state, days[0], days[41], visible);
    var byDay = {};
    occ.forEach(function (o) {
      for (var x = o.date; x <= o.endDate; x = A.addDays(x, 1)) {
        if (x < days[0] || x > days[41]) continue;
        (byDay[x] = byDay[x] || []).push(o);
      }
    });
    var grid = clear($('cal-grid'));
    JOURS_COURTS.forEach(function (j, i) { grid.appendChild(h('div', { className: 'cal-dow' + (i > 4 ? ' we' : ''), role: 'columnheader' }, j)); });
    days.forEach(function (day, i) {
      var list = (byDay[day] || []).sort(function (a, b) {
        var aa = a.event.allDay || a.date < day, bb = b.event.allDay || b.date < day;
        if (aa !== bb) return aa ? -1 : 1;
        return a.event.start < b.event.start ? -1 : 1;
      });
      var cls = 'cal-day';
      if (A.parseISO(day).getMonth() !== m) cls += ' other';
      if (day === t) cls += ' today';
      if (day === ui.cursor) cls += ' selected';
      if (i % 7 > 4) cls += ' we';
      var chips = h('span', { className: 'cal-chips' });
      list.slice(0, 3).forEach(function (o) {
        var c = A.category(o.event.category);
        chips.appendChild(h('span', { className: 'chip-ev', style: 'border-left-color:' + c.color },
          [h('i', { className: 'cat-dot', style: 'background:' + c.color }), h('span', { className: 'chip-txt' }, (o.event.allDay || o.date < day ? '' : hm(o.event.start) + ' ') + o.event.title)]));
      });
      if (list.length > 3) chips.appendChild(h('span', { className: 'chip-more' }, '+' + (list.length - 3)));
      grid.appendChild(h('button', {
        type: 'button', className: cls, role: 'gridcell',
        'aria-label': A.longDate(day) + (list.length ? ', ' + list.length + ' événement' + (list.length > 1 ? 's' : '') : ''),
        'aria-selected': String(day === ui.cursor),
        onclick: function () {
          var again = ui.cursor === day;
          ui.cursor = day; render();
          if (again) eventDialog(null, day);
          else if (window.innerWidth < 800) { var p = $('day-list'); if (p.scrollIntoView) p.parentNode.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
        }
      }, [h('span', { className: 'cal-num' }, String(A.parseISO(day).getDate())), chips]));
    });

    $('day-title').textContent = cap(A.longDate(ui.cursor)) + (ui.cursor === t ? ' · aujourd\'hui' : '');
    var dl = clear($('day-list'));
    var items = A.onDay(state, ui.cursor, visible);
    if (!items.length) dl.appendChild(h('li', null, h('p', { className: 'empty' }, 'Aucun événement ce jour-là. Appuyez sur « + Ajouter », ou touchez deux fois un jour du calendrier.')));
    items.forEach(function (o) { dl.appendChild(evItem(o, ui.cursor)); });
  }

  function renderWeek() {
    var start = A.weekStart(ui.cursor), end = A.addDays(start, 6), t = today();
    var s = A.parseISO(start), e = A.parseISO(end);
    $('week-title').textContent = 'Du ' + s.getDate() + (s.getMonth() !== e.getMonth() ? ' ' + MOIS_COURTS[s.getMonth()] : '') +
      ' au ' + e.getDate() + ' ' + MOIS_COURTS[e.getMonth()] + ' ' + e.getFullYear();
    var box = clear($('week'));
    for (var i = 0; i < 7; i++) {
      (function (day) {
        var items = A.onDay(state, day, visible);
        var list = h('ul', { className: 'ev-list' });
        if (!items.length) list.appendChild(h('li', null, h('p', { className: 'empty' }, '—')));
        items.forEach(function (o) { list.appendChild(evItem(o, day)); });
        box.appendChild(h('section', { className: 'card week-day' + (day === t ? ' today' : '') }, [
          h('div', { className: 'card-head' }, [
            h('h2', null, cap(A.longDate(day).replace(/ \d{4}$/, ''))),
            h('button', { type: 'button', className: 'icon-btn add', 'aria-label': 'Ajouter un événement le ' + A.longDate(day),
              onclick: function () { ui.cursor = day; eventDialog(null, day); } }, '+')
          ]),
          list
        ]));
      })(A.addDays(start, i));
    }
  }

  var searchTimer = null;
  $('search').addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderAgenda, 150);
  });
  $('agenda-more').addEventListener('click', function () { ui.agendaDays += 90; renderAgenda(); });

  function renderAgenda() {
    var q = $('search').value.trim(), t = today();
    var from = q ? A.addDays(t, -365) : t;
    var to = q ? A.addDays(t, 730) : A.addDays(t, ui.agendaDays);
    var occ = A.expand(state, from, to, function (ev) { return visible(ev) && A.matches(ev, q); });
    var box = clear($('agenda'));
    var groups = {}, order = [];
    occ.slice(0, 400).forEach(function (o) {
      var key = o.date < from ? from : o.date;
      if (!groups[key]) { groups[key] = []; order.push(key); }
      groups[key].push(o);
    });
    $('agenda-info').textContent = q
      ? (occ.length ? occ.length + ' résultat' + (occ.length > 1 ? 's' : '') + ' (un an en arrière et deux ans en avant).' : 'Aucun événement ne correspond à « ' + q + ' ».')
      : 'Les ' + ui.agendaDays + ' prochains jours.' + (occ.length ? '' : ' Aucun événement prévu.');
    order.forEach(function (day) {
      var list = h('ul', { className: 'ev-list' });
      groups[day].forEach(function (o) { list.appendChild(evItem(o, day)); });
      box.appendChild(h('section', { className: 'agenda-day' + (day === t ? ' today' : '') + (day < t ? ' past' : '') }, [
        h('h2', null, [cap(A.longDate(day)), day === t ? h('span', { className: 'tag' }, 'aujourd\'hui') : null]),
        list
      ]));
    });
    $('agenda-more').hidden = !!q;
  }

  // ---------- Saisie d'un événement ----------

  function catOptions() { return A.CATEGORIES.map(function (c) { return { value: c.id, label: c.label }; }); }
  function repeatOptions() { return Object.keys(A.REPEATS).map(function (k) { return { value: k, label: A.REPEATS[k] }; }); }
  function reminderOptions() { return A.REMINDERS.map(function (r) { return { value: String(r.value), label: r.label }; }); }

  function toggleFields(v) {
    var allDay = !!v.allDay;
    qsa('#modal-form [data-field="start"], #modal-form [data-field="end"]').forEach(function (f) { f.style.visibility = allDay ? 'hidden' : ''; });
    var until = document.querySelector('#modal-form [data-field="repeatUntil"]');
    if (until) until.style.visibility = v.repeat === 'none' ? 'hidden' : '';
  }

  /** o : occurrence à modifier, ou null pour un nouvel événement le jour `day`. */
  function eventDialog(o, day) {
    var ev = o ? o.event : null;
    var series = ev && ev.repeat !== 'none';
    var now = new Date();
    var defStart = A.fromMinutes(Math.min(22 * 60, (now.getHours() + 1) * 60));
    var v0 = ev ? {
      title: ev.title, category: ev.category, allDay: ev.allDay, date: o.date, endDate: o.endDate,
      start: ev.start || '09:00', end: ev.end || '10:00', location: ev.location, people: ev.people,
      repeat: ev.repeat, repeatUntil: ev.repeatUntil, reminder: String(ev.reminder), notes: ev.notes
    } : {
      title: '', category: 'reunion', allDay: false, date: day, endDate: day,
      start: defStart, end: A.fromMinutes(A.toMinutes(defStart) + 60), location: '', people: '',
      repeat: 'none', repeatUntil: '', reminder: '30', notes: ''
    };
    var last = { date: v0.date, start: v0.start, end: v0.end, endDate: v0.endDate };

    openForm({
      title: ev ? 'Modifier l\'événement' : 'Nouvel événement',
      fields: [
        series ? { name: 'scope', label: 'Cet événement se répète. Modifier :', type: 'select', value: 'one',
          options: [{ value: 'one', label: 'Cette date seulement (' + shortDate(o.date) + ')' }, { value: 'all', label: 'Toute la série' }] } : null,
        { name: 'title', label: 'Titre', type: 'text', value: v0.title, max: '100', placeholder: 'Ex. : Rendez-vous M. Koné, comité de crédit…' },
        { name: 'category', label: 'Catégorie', type: 'select', options: catOptions(), value: v0.category },
        { name: 'allDay', label: 'Toute la journée', type: 'checkbox', value: v0.allDay },
        { name: 'date', label: 'Date', type: 'date', value: v0.date, half: true },
        { name: 'start', label: 'Début', type: 'time', value: v0.start, half: true },
        { name: 'endDate', label: 'Date de fin', type: 'date', value: v0.endDate, half: true },
        { name: 'end', label: 'Fin', type: 'time', value: v0.end, half: true },
        { name: 'location', label: 'Lieu', type: 'text', value: v0.location, optional: true },
        { name: 'people', label: 'Participants', type: 'text', value: v0.people, optional: true, max: '200' },
        { name: 'repeat', label: 'Répétition', type: 'select', options: repeatOptions(), value: v0.repeat, half: true },
        { name: 'repeatUntil', label: 'Jusqu\'au', type: 'date', value: v0.repeatUntil, optional: true, half: true },
        { name: 'reminder', label: 'Rappel', type: 'select', options: reminderOptions(), value: v0.reminder },
        { name: 'notes', label: 'Notes', type: 'textarea', value: v0.notes, optional: true }
      ].filter(Boolean),
      onChange: function (name, v, api) {
        // Garder la durée quand on déplace le début.
        if (name === 'date' && A.isValidISO(v.date) && A.isValidISO(last.date)) {
          var span = A.isValidISO(last.endDate) ? Math.max(0, A.daysBetween(last.date, last.endDate)) : 0;
          api.field('endDate').value = A.addDays(v.date, span);
        }
        if (name === 'start' && A.isValidTime(v.start) && A.isValidTime(last.start) && A.isValidTime(last.end)) {
          var dur = A.toMinutes(last.end) - A.toMinutes(last.start);
          if (dur > 0 && A.toMinutes(v.start) + dur < 24 * 60) api.field('end').value = A.fromMinutes(A.toMinutes(v.start) + dur);
        }
        if (name === 'scope' && series) {
          api.field('repeat').disabled = v.scope === 'one';
          api.field('repeatUntil').disabled = v.scope === 'one';
        }
        var cur = api.values();
        last = { date: cur.date, start: cur.start, end: cur.end, endDate: cur.endDate };
        toggleFields(cur);
        if (name === '' && series) { api.field('repeat').disabled = true; api.field('repeatUntil').disabled = true; }
      },
      submit: ev ? 'Enregistrer' : 'Ajouter',
      onSubmit: function (v) {
        v.allDay = !!v.allDay;
        if (!ev) {
          var created = A.addEvent(state, v);
          ui.cursor = created.date;
          commit('Événement ajouté' + (created.reminder >= 0 ? ' (rappel : ' + A.reminderLabel(created.reminder).toLowerCase() + ').' : '.'));
          return;
        }
        if (series && v.scope === 'one') {
          A.updateOccurrence(state, ev.id, o.date, v);
          ui.cursor = v.date;
          commit('Cette date a été modifiée ; le reste de la série ne change pas.');
          return;
        }
        if (series) {
          // Les dates saisies sont celles de l'occurrence : on décale toute la série d'autant.
          var delta = A.daysBetween(o.date, v.date);
          var span = A.daysBetween(v.date, v.endDate);
          v.date = A.addDays(ev.date, delta);
          v.endDate = A.addDays(v.date, span);
        }
        A.updateEvent(state, ev.id, v);
        commit(series ? 'Toute la série a été modifiée.' : 'Événement modifié.');
      },
      extra: ev ? { label: 'Partager', onClick: function () { shareEvents([ev]); } } : null,
      danger: ev ? { label: 'Supprimer', onClick: function () {
        if (!series) {
          if (!window.confirm('Supprimer « ' + ev.title + ' » ?')) return false;
          A.deleteEvent(state, ev.id, 'all');
          commit('Événement supprimé.');
          return;
        }
        deleteSeriesDialog(o);
        return false;
      } } : null
    });
  }

  // ---------- Partage et ajout par lien ----------

  function shareLink(events) {
    return location.origin + location.pathname + '#ajouter=' + A.encodeShare(events);
  }

  function shareEvents(events) {
    var url = shareLink(events);
    var title = events.length === 1 ? events[0].title : events.length + ' événements';
    if (navigator.share) {
      navigator.share({ title: title, text: 'À ajouter dans N&N Calendrier : ' + title, url: url })['catch'](function () { /* annulé */ });
      return;
    }
    var done = function () { flash('Lien copié : envoyez-le par WhatsApp, SMS ou e-mail.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { window.prompt('Copiez ce lien et envoyez-le :', url); });
    } else {
      window.prompt('Copiez ce lien et envoyez-le :', url);
    }
  }

  function describe(ev) {
    var d = A.parseISO(ev.date);
    var day = (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + A.MOIS[d.getMonth()];
    var when = ev.repeat === 'yearly' ? 'chaque année le ' + day
      : ev.repeat === 'none' ? A.longDate(ev.date) : A.REPEATS[ev.repeat].toLowerCase() + ', à partir du ' + A.longDate(ev.date);
    return ev.title + ' — ' + when + (ev.allDay ? '' : ', ' + hm(ev.start)) + (ev.reminder >= 0 ? ' (rappel : ' + A.reminderLabel(ev.reminder).toLowerCase() + ')' : '');
  }

  var pendingImport = null;
  function readImportFromHash() {
    var m = /^#ajouter=([A-Za-z0-9_-]+)/.exec(window.location.hash || '');
    if (m) pendingImport = m[1];
  }

  function handleImport() {
    if (!pendingImport || !started || L.isLocked()) return;
    var code = pendingImport;
    pendingImport = null;
    if (window.history && window.history.replaceState) window.history.replaceState(null, '', '#' + ui.view);
    var events;
    try { events = A.decodeShare(code); }
    catch (e) { window.alert(e.message); return; }
    var fresh = events.filter(function (e) { return !state.events.some(function (x) { return A.sameEvent(x, e); }); });
    if (!fresh.length) { flash(events.length > 1 ? 'Ces événements sont déjà dans votre agenda.' : 'Cet événement est déjà dans votre agenda.'); return; }
    var n = fresh.length;
    openForm({
      title: n > 1 ? 'Ajouter ' + n + ' événements ?' : 'Ajouter cet événement ?',
      fields: fresh.map(function (e, i) {
        return { type: 'info', name: 'ev' + i, label: '• ' + describe(e) };
      }).concat(events.length > n ? [{ type: 'info', name: 'dup', label: (events.length - n) + ' autre(s) déjà présent(s) dans votre agenda.' }] : []),
      submit: 'Ajouter à mon agenda',
      onSubmit: function () {
        var added = A.mergeEvents(state, fresh);
        if (added.length) ui.cursor = added[0].date >= today() ? added[0].date : ui.cursor;
        commit(added.length > 1 ? added.length + ' événements ajoutés.' : 'Événement ajouté.');
      }
    });
  }

  // Lien collé à la main (iPhone : les liens s'ouvrent dans Safari, pas dans l'app de l'écran d'accueil).
  $('link-add').addEventListener('click', function () {
    var txt = ($('link-input').value || '').replace(/\s+/g, '');
    var m = /ajouter=([A-Za-z0-9_-]+)/.exec(txt) || /^([A-Za-z0-9_-]{20,})$/.exec(txt);
    var err = $('link-error');
    if (!m) { err.textContent = 'Collez le lien complet, qui contient « #ajouter= ».'; err.hidden = false; return; }
    try { A.decodeShare(m[1]); } catch (e) { err.textContent = e.message; err.hidden = false; return; }
    err.hidden = true;
    $('link-input').value = '';
    pendingImport = m[1];
    handleImport();
  });
  window.addEventListener('hashchange', function () { readImportFromHash(); handleImport(); });

  function deleteSeriesDialog(o) {
    openForm({
      title: 'Supprimer « ' + o.event.title + ' »',
      fields: [{ name: 'mode', label: 'Cet événement se répète. Supprimer :', type: 'select', value: 'one', options: [
        { value: 'one', label: 'Cette date seulement (' + shortDate(o.date) + ')' },
        { value: 'following', label: 'Cette date et les suivantes' },
        { value: 'all', label: 'Toute la série' }
      ] }],
      submit: 'Supprimer',
      onSubmit: function (v) {
        A.deleteEvent(state, o.event.id, v.mode, o.date);
        commit('Supprimé.');
      }
    });
  }

  // ---------- Rappels ----------

  var lastCheck = new Date();
  function notifyAllowed() { return 'Notification' in window && window.Notification.permission === 'granted'; }

  function showReminder(r) {
    var o = r.occ, ev = o.event;
    var text = (ev.allDay ? A.longDate(o.date) : cap(A.longDate(o.date)) + ', ' + hm(ev.start)) + (ev.location ? ' · ' + ev.location : '');
    var card = h('div', { className: 'reminder', role: 'alert', style: 'border-left-color:' + A.category(ev.category).color }, [
      h('span', { className: 'reminder-icon', 'aria-hidden': 'true' }, '🔔'),
      h('div', { className: 'reminder-main' }, [h('strong', null, ev.title), h('div', { className: 'hint' }, text)]),
      h('button', { type: 'button', className: 'icon-btn', 'aria-label': 'Fermer le rappel', onclick: function () { card.parentNode.removeChild(card); } }, '✕')
    ]);
    $('reminders').appendChild(card);
    if (navigator.vibrate) { try { navigator.vibrate([200, 100, 200]); } catch (e) { /* rien */ } }
    if (notifyAllowed()) {
      var opts = { body: text, icon: '../assets/icon-192.png', tag: o.key };
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then(function (reg) { reg.showNotification(ev.title, opts); });
      } else {
        try { new window.Notification(ev.title, opts); } catch (e) { /* rien */ }
      }
    }
  }

  function checkReminders() {
    if (L.isLocked && L.isLocked()) return;
    var now = new Date();
    A.dueReminders(state, lastCheck, now).forEach(showReminder);
    lastCheck = now;
  }

  // ---------- Réglages ----------

  function renderSettings() {
    var n = 'Notification' in window;
    $('notif-status').textContent = !n ? 'Ce navigateur ne gère pas les notifications : les rappels s\'affichent seulement dans l\'application.'
      : window.Notification.permission === 'granted' ? 'Notifications autorisées.'
        : window.Notification.permission === 'denied' ? 'Notifications refusées. Vous pouvez les réactiver dans les réglages du navigateur.'
          : 'Notifications pas encore autorisées.';
    $('notif-btn').hidden = !n || window.Notification.permission !== 'default';
    renderPinCard();
    var last = getLS(BACKUP_KEY);
    $('backup-last').textContent = (state.events.length ? state.events.length + ' événement' + (state.events.length > 1 ? 's' : '') + ' enregistré' + (state.events.length > 1 ? 's' : '') + '. ' : '') +
      (last ? 'Dernière sauvegarde : ' + A.longDate(last) + '.' : 'Aucune sauvegarde pour l\'instant.');
    renderInstall();
  }

  $('notif-btn').addEventListener('click', function () {
    var p = window.Notification.requestPermission(function () { renderSettings(); });
    if (p && p.then) p.then(function () { renderSettings(); });
  });

  $('export-ics').addEventListener('click', function () {
    if (!state.events.length) { flash('Aucun événement à exporter.'); return; }
    U.download('nn-calendrier.ics', A.toICS(state.events, today()), 'text/calendar;charset=utf-8');
  });

  function pinDialog(change) {
    openForm({
      title: change ? 'Changer le code' : 'Créer un code de verrouillage',
      fields: [
        change ? { name: 'old', label: 'Code actuel', type: 'password' } : null,
        { name: 'pin', label: 'Nouveau code (4 à 6 chiffres)', type: 'password', half: true },
        { name: 'pin2', label: 'Confirmez le code', type: 'password', half: true },
        { type: 'info', name: 'i', label: 'Retenez bien ce code : il ne peut pas être récupéré. En cas d\'oubli, il faudra effacer les données de cet appareil puis restaurer une sauvegarde.' }
      ].filter(Boolean),
      onSubmit: function (v) {
        if (change && !L.check(v.old)) throw new Error('Le code actuel est incorrect.');
        if (!L.validPin(v.pin)) throw new Error('Le code doit comporter de 4 à 6 chiffres.');
        if (v.pin !== v.pin2) throw new Error('Les deux codes ne sont pas identiques.');
        L.setPin(v.pin);
        render();
        flash(change ? 'Code modifié.' : 'Code activé : il sera demandé à chaque ouverture.');
      }
    });
    qsa('#modal-form input[type=password]').forEach(function (i) { i.setAttribute('inputmode', 'numeric'); i.setAttribute('maxlength', '6'); i.setAttribute('autocomplete', 'off'); });
  }

  function renderPinCard() {
    var on = L.isEnabled();
    $('pin-status').textContent = on ? 'Code activé : il est demandé à chaque ouverture.' : 'Aucun code : toute personne qui ouvre l\'application sur ce téléphone voit votre agenda.';
    var box = clear($('pin-actions'));
    if (!on) {
      box.appendChild(h('button', { type: 'button', className: 'btn', onclick: function () { pinDialog(false); } }, 'Activer un code'));
      return;
    }
    box.appendChild(h('button', { type: 'button', className: 'btn ghost', onclick: function () { pinDialog(true); } }, 'Changer le code'));
    box.appendChild(h('button', { type: 'button', className: 'btn ghost', onclick: function () { L.lockNow(); } }, 'Verrouiller maintenant'));
    box.appendChild(h('button', { type: 'button', className: 'btn danger', onclick: function () {
      openForm({
        title: 'Désactiver le code',
        fields: [{ name: 'old', label: 'Code actuel', type: 'password' }],
        submit: 'Désactiver',
        onSubmit: function (v) {
          if (!L.check(v.old)) throw new Error('Le code est incorrect.');
          L.disable(); render(); flash('Code désactivé.');
        }
      });
    } }, 'Désactiver'));
  }
  $('lock-btn').addEventListener('click', function () { L.lockNow(); });

  $('backup-export').addEventListener('click', function () {
    U.download('nn-calendrier-sauvegarde-' + today() + '.json', JSON.stringify(state, null, 2), 'application/json');
    setLS(BACKUP_KEY, today());
    render();
  });

  $('backup-import').addEventListener('change', function () {
    var file = this.files && this.files[0], input = this, err = $('backup-error');
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var st = null;
      try { st = A.normalizeState(JSON.parse(reader.result)); } catch (e) { st = null; }
      input.value = '';
      if (!st) { err.textContent = 'Ce fichier n\'est pas une sauvegarde N&N Calendrier valide.'; err.hidden = false; return; }
      if (!window.confirm('Remplacer votre agenda par cette sauvegarde (' + st.events.length + ' événement' + (st.events.length > 1 ? 's' : '') + ') ?')) return;
      err.hidden = true;
      state = st; save(); show('mois'); flash('Sauvegarde restaurée.');
    };
    reader.readAsText(file);
  });

  function wipeAll() {
    try { window.localStorage.removeItem(STORAGE_KEY); window.localStorage.removeItem(BACKUP_KEY); window.localStorage.removeItem(FILTER_KEY); } catch (e) { /* rien */ }
    L.disable();
    hidden = {};
    state = A.createState(); save();
  }

  $('reset-all').addEventListener('click', function () {
    if (!window.confirm('Effacer définitivement tous les événements de N&N Calendrier sur cet appareil ?')) return;
    if (!window.confirm('Dernière confirmation : tout sera perdu. Continuer ?')) return;
    wipeAll(); show('mois'); flash('Agenda effacé.');
  });

  // ---------- Hors ligne & installation ----------

  var installEvent = null, offlineReady = false;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); installEvent = e;
    if (ui.view === 'reglages') renderInstall();
  });
  $('install-btn').addEventListener('click', function () {
    if (!installEvent) return;
    installEvent.prompt(); installEvent = null; renderInstall();
  });
  function renderInstall() {
    $('install-btn').hidden = !installEvent;
    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone;
    $('offline-status').textContent = (standalone ? 'N&N Calendrier est installée sur cet appareil. ' : '') +
      (offlineReady ? 'Fonctionnement hors ligne : prêt.' : 'Fonctionnement hors ligne : disponible une fois l\'application ouverte depuis internet (adresse en https).');
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; })
      .then(function () { offlineReady = true; if (ui.view === 'reglages') renderInstall(); })['catch'](function () { /* en ligne seulement */ });
  }

  // ---------- Démarrage ----------

  var started = false;
  function start() {
    if (started) { render(); return; }
    started = true;
    $('year').textContent = new Date().getFullYear();
    $('storage-warning').hidden = storageOk;
    var hash = (window.location.hash || '').replace('#', '');
    show(document.getElementById('view-' + hash) ? hash : 'mois');
    setInterval(checkReminders, 20000);
    handleImport();
  }

  function forgot() {
    if (!window.confirm('Le code ne peut pas être récupéré. Pour continuer, il faut effacer l\'agenda de cet appareil, puis restaurer une sauvegarde si vous en avez une. Effacer maintenant ?')) return;
    if (!window.confirm('Dernière confirmation : tous les événements de cet appareil seront effacés. Continuer ?')) return;
    wipeAll();
    window.location.reload();
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && started) { checkReminders(); if (ui.view !== 'reglages') render(); }
  });

  readImportFromHash();
  L.init(function () { start(); handleImport(); }, forgot);
})();
