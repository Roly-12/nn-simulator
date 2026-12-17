/* Nos sorties — interface */
(function () {
  'use strict';
  var S = window.Sorties, M = window.Media, L = window.SuiviLock, Y = window.Sync;
  var KEY = 'nos-sorties-data', UI_KEY = 'nos-sorties-ui';
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MOIS_L = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var HEART = 'M12 21s-7.5-4.6-9.6-9.2C.9 8.3 3 4.5 6.6 4.5c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.6 0 5.7 3.8 4.2 7.3C19.5 16.4 12 21 12 21z';

  function $(id) { return document.getElementById(id); }
  /** Crée un élément ; les textes passent toujours par des nœuds texte (jamais du HTML). */
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'className') el.className = v;
      else if (k === 'style') el.setAttribute('style', v);
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v);
    });
    [].concat(kids == null ? [] : kids).forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return el;
  }
  function svg(path, cls) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    var p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', path); p.setAttribute('fill', 'currentColor');
    s.appendChild(p);
    return s;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  function today() { return S.toISO(new Date()); }
  function money(n) { return Math.round(n || 0).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ') + ' FCFA'; }
  function longDate(iso) { var d = S.parseISO(iso); return JOURS[d.getDay()] + ' ' + d.getDate() + ' ' + MOIS[d.getMonth()] + ' ' + d.getFullYear(); }
  function shortDate(iso) { var d = S.parseISO(iso); return d.getDate() + ' ' + MOIS_C[d.getMonth()] + ' ' + d.getFullYear(); }
  function plural(n, one, many) { return n + ' ' + (n > 1 ? many : one); }
  function hearts(n) { var s = ''; for (var i = 0; i < 5; i++) s += i < n ? '♥' : '♡'; return s; }
  function relDays(n) {
    if (n === 0) return 'Aujourd\'hui';
    if (n === 1) return 'Demain';
    if (n === -1) return 'Hier';
    return n > 0 ? 'Dans ' + n + ' jours' : 'Il y a ' + (-n) + ' jours';
  }

  // ---------- Données ----------

  var storageOk = true;
  function load() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { storageOk = false; }
    d = d || {};
    return {
      sorties: Array.isArray(d.sorties) ? d.sorties : [],
      idees: Array.isArray(d.idees) ? d.idees : [],
      settings: d.settings || { names: ['', ''], since: '' },
      deleted: Array.isArray(d.deleted) ? d.deleted : [],
      lastBackup: d.lastBackup || 0
    };
  }
  var data = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); storageOk = true; }
    catch (e) { storageOk = false; }
    $('storage-warning').hidden = storageOk;
  }
  var ui = { view: 'agenda', y: 0, m: 0, sel: today(), q: '', cat: '', year: '' };
  try { Object.assign(ui, JSON.parse(localStorage.getItem(UI_KEY) || '{}')); } catch (e) { /* rien */ }
  var now = new Date();
  if (!ui.y) { ui.y = now.getFullYear(); ui.m = now.getMonth(); }
  if (!S.isISO(ui.sel)) ui.sel = today();
  function saveUi() { try { localStorage.setItem(UI_KEY, JSON.stringify({ view: ui.view, y: ui.y, m: ui.m, sel: ui.sel, cat: ui.cat })); } catch (e) { /* rien */ } }

  /** Garde la trace d'une suppression, pour qu'elle passe aussi sur le téléphone de l'autre lors d'un échange. */
  function forget(id) {
    data.deleted = (data.deleted || []).filter(function (d) { return d.id !== id; });
    data.deleted.unshift({ id: id, at: Date.now() });
    if (data.deleted.length > 2000) data.deleted.length = 2000;
  }
  function findSortie(id) { for (var i = 0; i < data.sorties.length; i++) if (data.sorties[i].id === id) return data.sorties[i]; return null; }

  // ---------- Miniatures ----------

  var thumbUrls = {}; // id → Promise<{url, type}>
  function thumbOf(id) {
    if (!thumbUrls[id]) {
      thumbUrls[id] = M.get(id).then(function (r) {
        if (!r) return null;
        var src = r.thumb || (r.type === 'image' ? r.blob : null);
        return { url: src ? URL.createObjectURL(src) : '', type: r.type };
      })['catch'](function () { return null; });
    }
    return thumbUrls[id];
  }
  function forgetThumbs(ids) {
    (ids || []).forEach(function (id) {
      var p = thumbUrls[id];
      if (p) p.then(function (t) { if (t && t.url) URL.revokeObjectURL(t.url); });
      delete thumbUrls[id];
    });
  }
  function thumbEl(id, extra) {
    var b = h('button', { type: 'button', className: 'thumb', 'aria-label': 'Voir la photo ou la vidéo' });
    thumbOf(id).then(function (t) {
      if (!t) { b.appendChild(h('span', { className: 'play' }, '?')); return; }
      if (t.url) b.insertBefore(h('img', { src: t.url, alt: '', loading: 'lazy' }), b.firstChild);
      if (t.type === 'video') {
        var p = h('span', { className: 'play' }); p.appendChild(svg('M8 5v14l11-7z')); b.appendChild(p);
        b.setAttribute('aria-label', 'Voir la vidéo');
      } else b.setAttribute('aria-label', 'Voir la photo');
    });
    if (extra) b.appendChild(extra);
    return b;
  }
  function thumbsRow(ids, max) {
    var row = h('div', { className: 'thumbs' });
    var shown = ids.slice(0, max);
    shown.forEach(function (id, i) {
      var more = (i === shown.length - 1 && ids.length > max) ? h('span', { className: 'plus' }, '+' + (ids.length - max + 1)) : null;
      var b = thumbEl(id, more);
      b.addEventListener('click', function (e) { e.stopPropagation(); openViewer(ids, i); });
      row.appendChild(b);
    });
    return row;
  }

  // ---------- Éléments de liste ----------

  function itemEl(s, opts) {
    opts = opts || {};
    var cat = S.catOf(s.cat);
    var d = S.parseISO(s.date);
    var meta = [cat.label];
    if (s.time) meta.push(s.time.replace(':', 'h'));
    if (s.place) meta.push(s.place);
    if (s.cost) meta.push(money(s.cost));
    var li = h('li', { className: 'item', style: '--c:' + cat.color }, [
      opts.noDate ? null : h('div', { className: 'when' }, [h('b', null, String(d.getDate())), h('span', null, MOIS_C[d.getMonth()])]),
      h('div', { className: 'body' }, [
        h('button', { type: 'button', className: 'title link-plain', onclick: function () { openSortie(s); } }, s.title),
        h('div', { className: 'meta' }, meta.join(' · ')),
        s.rating ? h('div', { className: 'rate', 'aria-label': 'Note : ' + s.rating + ' sur 5' }, hearts(s.rating)) : null,
        opts.note && s.note ? h('div', { className: 'note' }, s.note) : null,
        s.media && s.media.length ? thumbsRow(s.media, opts.max || 4) : null
      ])
    ]);
    li.addEventListener('click', function (e) { if (e.target === li || e.target.closest('.when')) openSortie(s); });
    return li;
  }
  function emptyBig(text, btnLabel, onClick) {
    var box = h('div', { className: 'empty-big' });
    box.appendChild(svg(HEART));
    box.appendChild(h('p', null, text));
    if (btnLabel) box.appendChild(h('button', { type: 'button', className: 'btn', onclick: onClick }, btnLabel));
    return box;
  }

  // ---------- En-tête ----------

  function renderHeader() {
    var st = data.settings, n = (st.names || []).filter(Boolean);
    var t = S.together(st.since, today());
    var line = n.length === 2 ? n[0] + ' & ' + n[1] : 'L\'agenda de nos moments à deux';
    if (t) {
      var parts = [];
      if (t.years) parts.push(plural(t.years, 'an', 'ans'));
      if (t.months) parts.push(t.months + ' mois');
      if (t.days || !parts.length) parts.push(plural(t.days, 'jour', 'jours'));
      var txt = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' et ' + parts[parts.length - 1] : parts[0];
      line += (n.length === 2 ? ' · ' : ' · ') + 'ensemble depuis ' + txt;
    }
    $('together').textContent = line;
  }

  // ---------- Agenda ----------

  function renderGlance() {
    var box = clear($('glance')), t = today();
    var next = S.upcoming(data.sorties, t)[0];
    var last = S.past(data.sorties, t)[0];
    var a = h('div', { className: 'glance-card next' });
    if (next) {
      a.appendChild(h('span', { className: 'k' }, 'Prochaine sortie'));
      a.appendChild(h('span', { className: 'big' }, relDays(S.daysBetween(t, next.date))));
      a.appendChild(h('span', { className: 't' }, next.title + ' · ' + longDate(next.date) + (next.time ? ' à ' + next.time.replace(':', 'h') : '')));
      a.appendChild(h('button', { type: 'button', className: 'link-btn', style: 'color:inherit', onclick: function () { openSortie(next); } }, 'Voir'));
    } else {
      a.appendChild(h('span', { className: 'k' }, 'Prochaine sortie'));
      a.appendChild(h('span', { className: 'big' }, 'Rien de prévu'));
      a.appendChild(h('button', { type: 'button', className: 'btn', style: 'background:#2a1000', onclick: function () { openSortie(null, { date: ui.sel >= t ? ui.sel : t }); } }, 'Planifier une sortie'));
    }
    var b = h('div', { className: 'glance-card' });
    b.appendChild(h('span', { className: 'k' }, 'Dernière sortie'));
    if (last) {
      b.appendChild(h('span', { className: 'big' }, relDays(S.daysBetween(t, last.date))));
      b.appendChild(h('span', { className: 't' }, last.title));
    } else {
      b.appendChild(h('span', { className: 'big' }, '—'));
      b.appendChild(h('span', { className: 't' }, 'Vos sorties passées apparaîtront ici.'));
    }
    box.appendChild(a); box.appendChild(b);
  }

  function renderCalendar() {
    $('month-title').textContent = MOIS[ui.m] + ' ' + ui.y;
    var grid = clear($('cal-grid')), t = today();
    var byDay = {};
    data.sorties.forEach(function (s) { (byDay[s.date] = byDay[s.date] || []).push(s); });
    S.monthGrid(ui.y, ui.m).forEach(function (iso) {
      var list = (byDay[iso] || []).sort(S.byDate);
      var d = S.parseISO(iso);
      var cls = 'd' + (d.getMonth() !== ui.m ? ' out' : '') + (iso === t ? ' today' : '') + (iso === ui.sel ? ' sel' : '') + (list.length ? ' has' : '');
      var label = longDate(iso) + (list.length ? ', ' + plural(list.length, 'sortie', 'sorties') : '');
      var cell = h('button', { type: 'button', className: cls, 'aria-label': label, 'aria-pressed': iso === ui.sel ? 'true' : 'false', onclick: function () {
        ui.sel = iso;
        if (d.getMonth() !== ui.m) { ui.y = d.getFullYear(); ui.m = d.getMonth(); }
        saveUi(); renderAgenda();
        if (window.innerWidth < 860) { var p = document.querySelector('.day'); if (p && p.scrollIntoView) p.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      } }, h('span', { className: 'n' }, String(d.getDate())));
      if (list.length) {
        cell.appendChild(svg(HEART, 'heart'));
        list.slice(0, 2).forEach(function (s) { cell.appendChild(h('span', { className: 'ev', style: '--c:' + S.catOf(s.cat).color }, s.title)); });
        if (list.length > 2) cell.appendChild(h('span', { className: 'more' }, '+' + (list.length - 2)));
      }
      grid.appendChild(cell);
    });
  }

  function renderDay() {
    var t = today();
    var title = ui.sel === t ? 'Aujourd\'hui' : longDate(ui.sel);
    $('day-title').textContent = title.charAt(0).toUpperCase() + title.slice(1);
    var ul = clear($('day-list'));
    var list = S.onDay(data.sorties, ui.sel);
    if (!list.length) ul.appendChild(h('li', { className: 'empty' }, ui.sel < t ? 'Pas de sortie notée ce jour-là.' : 'Rien de prévu ce jour-là.'));
    list.forEach(function (s) { ul.appendChild(itemEl(s, { noDate: true, note: true, max: 6 })); });
    var nx = clear($('next-list'));
    var up = S.upcoming(data.sorties, t).slice(0, 5);
    if (!up.length) nx.appendChild(h('li', { className: 'empty' }, 'Aucune sortie prévue. Appuyez sur + pour en ajouter une.'));
    up.forEach(function (s) { nx.appendChild(itemEl(s, { max: 3 })); });
    nx.parentNode.querySelector('.sub').hidden = false;
  }

  function renderAgenda() { renderGlance(); renderCalendar(); renderDay(); }

  // ---------- Souvenirs ----------

  function renderMemories() {
    var t = today();
    var all = S.past(data.sorties, t).concat(S.onDay(data.sorties, t));
    all.sort(S.byDate).reverse();
    var list = S.search(all, ui.q, ui.cat);
    var box = clear($('memories'));
    var info = $('search-info');
    if (!all.length) {
      info.textContent = '';
      box.appendChild(emptyBig('Ici s\'afficheront vos sorties passées, avec vos photos, vos vidéos et vos souvenirs.', 'Noter une sortie', function () { openSortie(null, { date: t }); }));
      return;
    }
    var photos = list.reduce(function (n, s) { return n + (s.media ? s.media.length : 0); }, 0);
    info.textContent = (ui.q || ui.cat ? plural(list.length, 'sortie trouvée', 'sorties trouvées') : plural(list.length, 'souvenir', 'souvenirs')) +
      (photos ? ' · ' + plural(photos, 'photo ou vidéo', 'photos et vidéos') : '');
    var groups = [], cur = null;
    list.forEach(function (s) {
      var k = s.date.slice(0, 7);
      if (!cur || cur.k !== k) { cur = { k: k, items: [] }; groups.push(cur); }
      cur.items.push(s);
    });
    groups.forEach(function (g) {
      var p = g.k.split('-');
      var sec = h('section', { className: 'month-group' }, [
        h('h3', null, [MOIS[Number(p[1]) - 1] + ' ' + p[0], h('span', null, plural(g.items.length, 'sortie', 'sorties'))]),
        h('ul', { className: 'list memories' }, g.items.map(function (s) { return itemEl(s, { note: true, max: 5 }); }))
      ]);
      box.appendChild(sec);
    });
  }

  // ---------- Idées ----------

  function renderIdeas() {
    var ul = clear($('idea-list'));
    if (!data.idees.length) {
      ul.appendChild(h('li', { style: 'grid-column:1/-1' }, emptyBig('Pas encore d\'idée. Restaurant à tester, film à voir, week-end à organiser : notez-les ci-dessus.')));
      return;
    }
    data.idees.slice().reverse().forEach(function (idea) {
      var cat = S.catOf(idea.cat);
      ul.appendChild(h('li', { className: 'idea', style: '--c:' + cat.color }, [
        h('div', { className: 'title' }, idea.title),
        h('div', { className: 'meta' }, cat.label),
        h('div', { className: 'btns' }, [
          h('button', { type: 'button', className: 'btn small', onclick: function () {
            openSortie(null, { title: idea.title, cat: idea.cat, note: idea.note, date: ui.sel >= today() ? ui.sel : today() }, idea.id);
          } }, 'Planifier'),
          h('button', { type: 'button', className: 'btn small ghost', onclick: function () {
            var i = data.idees.indexOf(idea);
            data.idees.splice(i, 1); save(); renderIdeas();
            var undone = false;
            toast('Idée supprimée', function () { undone = true; data.idees.splice(i, 0, idea); save(); renderIdeas(); },
              function () { if (!undone) { forget(idea.id); save(); Y.queueDelete('idee', idea.id); } });
          } }, 'Supprimer')
        ])
      ]));
    });
  }

  // ---------- Bilan ----------

  function renderBilan() {
    var t = today();
    var ys = S.years(data.sorties, t);
    if (ys.indexOf(ui.year) < 0) ui.year = ys[0];
    var sel = clear($('bilan-year'));
    ys.forEach(function (y) { sel.appendChild(h('option', { value: y, selected: y === ui.year }, y)); });
    var st = S.stats(data.sorties, t, ui.year);
    $('bilan-title').textContent = 'Notre année ' + ui.year;
    var box = clear($('bilan'));
    if (!st.count) {
      box.appendChild(emptyBig(st.total ? 'Aucune sortie notée en ' + ui.year + '.' : 'Le bilan se remplira au fil de vos sorties : nombre de sorties, dépenses, catégories préférées, plus belle sortie.'));
      return;
    }
    var mediaN = data.sorties.filter(function (s) { return s.date.slice(0, 4) === ui.year && s.date <= t; })
      .reduce(function (n, s) { return n + (s.media ? s.media.length : 0); }, 0);
    box.appendChild(h('div', { className: 'kpis' }, [
      h('div', { className: 'kpi main' }, [h('b', null, String(st.count)), h('span', null, st.count > 1 ? 'sorties ensemble' : 'sortie ensemble')]),
      h('div', { className: 'kpi' }, [h('b', null, st.avgRating ? String(st.avgRating).replace('.', ',') + ' ♥' : '—'), h('span', null, 'note moyenne sur 5')]),
      h('div', { className: 'kpi' }, [h('b', null, String(mediaN)), h('span', null, 'photos et vidéos')]),
      h('div', { className: 'kpi' }, [h('b', { style: 'font-size:clamp(20px,3vw,28px)' }, money(st.spent)), h('span', null, 'dépensés · ' + money(st.avgCost) + ' par sortie')])
    ]));
    var max = Math.max.apply(null, st.months.concat([1]));
    var months = h('div', { className: 'months', role: 'img', 'aria-label': 'Sorties par mois : ' + st.months.map(function (v, i) { return MOIS[i] + ' ' + v; }).join(', ') });
    st.months.forEach(function (v, i) {
      months.appendChild(h('div', { className: 'col' }, [
        h('span', { className: 'v' }, v ? String(v) : ''),
        h('div', { className: 'bar-v' + (v ? '' : ' zero'), style: 'height:' + (v ? Math.max(4, v / max * 100) : 2) + '%' }),
        h('span', { className: 'm', title: MOIS[i] }, [h('span', { className: 'l' }, MOIS_L[i]), h('span', { className: 's' }, MOIS_L[i].charAt(0))])
      ]));
    });
    var cmax = st.cats.length ? st.cats[0].count : 1;
    var cats = h('div', { className: 'cats' }, st.cats.map(function (c) {
      return h('div', { className: 'cat-row', style: '--c:' + c.color }, [
        h('span', null, c.label),
        h('div', { className: 'track' }, h('div', { className: 'fill', style: 'width:' + (c.count / cmax * 100) + '%' })),
        h('b', null, String(c.count))
      ]);
    }));
    var right = h('section', { className: 'card' }, [h('h2', null, st.cats[0].label + ', notre sortie préférée'), cats]);
    if (st.best) {
      right.appendChild(h('h3', { className: 'sub' }, 'Notre plus belle sortie'));
      right.appendChild(h('ul', { className: 'list best' }, itemEl(st.best, { max: 4 })));
    }
    box.appendChild(h('div', { className: 'grid-2' }, [h('section', { className: 'card' }, [h('h2', null, 'Mois par mois'), months]), right]));
  }

  // ---------- Réglages ----------

  function renderSettings() {
    var st = data.settings;
    $('name1').value = (st.names || [])[0] || '';
    $('name2').value = (st.names || [])[1] || '';
    $('since').value = st.since || '';
    $('since').max = today();
    renderPin();
    renderSync();
    $('backup-last').textContent = data.lastBackup ? 'Dernière sauvegarde : ' + shortDate(S.toISO(new Date(data.lastBackup))) + '.' : 'Aucune sauvegarde pour l\'instant.';
    var n = data.sorties.reduce(function (t, s) { return t + (s.media ? s.media.length : 0); }, 0);
    $('storage-use').textContent = plural(data.sorties.length, 'sortie', 'sorties') + ', ' + plural(n, 'photo ou vidéo', 'photos et vidéos') + '.';
    M.estimate().then(function (e) {
      if (e && e.usage != null) $('storage-use').textContent += ' Espace utilisé : ' + S.sizeLabel(e.usage) + (e.quota ? ' sur ' + S.sizeLabel(e.quota) + ' possibles.' : '.');
    });
    renderInstall();
  }

  function renderPin() {
    var on = L.isEnabled();
    $('pin-status').textContent = on ? 'Un code est demandé à l\'ouverture.' : 'Aucun code : l\'application s\'ouvre directement.';
    $('lock-btn').hidden = !on;
    var box = clear($('pin-actions'));
    if ($('pin-form').hidden) {
      box.appendChild(h('button', { type: 'button', className: 'btn', onclick: function () { $('pin-form').hidden = false; $('pin-new').value = ''; $('pin-again').value = ''; $('pin-error').hidden = true; renderPin(); $('pin-new').focus(); } }, on ? 'Changer le code' : 'Créer un code'));
      if (on) {
        box.appendChild(h('button', { type: 'button', className: 'btn ghost', onclick: function () { L.lockNow(); } }, 'Verrouiller maintenant'));
        box.appendChild(h('button', { type: 'button', className: 'btn danger ghost', onclick: function () {
          ask('Supprimer le code ? L\'application s\'ouvrira sans code.', 'Supprimer', function () { L.disable(); renderPin(); toast('Code supprimé'); });
        } }, 'Supprimer le code'));
      }
    }
  }

  var installEvent = null, offlineReady = false;
  function renderInstall() {
    $('install-btn').hidden = !installEvent;
    var standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    $('offline-status').textContent = standalone ? 'L\'application est installée.' + (offlineReady ? ' Elle fonctionne sans connexion.' : '')
      : offlineReady ? 'Prête à fonctionner sans connexion.' : 'Le fonctionnement sans connexion s\'active à la première ouverture depuis le site (https).';
  }

  // ---------- Navigation ----------

  var renderers = { agenda: renderAgenda, souvenirs: renderMemories, idees: renderIdeas, bilan: renderBilan, reglages: renderSettings };
  function show(view) {
    if (!renderers[view]) view = 'agenda';
    ui.view = view; saveUi();
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      var on = b.getAttribute('data-view') === view;
      b.className = 'tab' + (on ? ' on' : '');
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    Object.keys(renderers).forEach(function (k) { $('view-' + k).hidden = k !== view; });
    renderers[view]();
  }
  function refresh() { renderHeader(); renderers[ui.view](); }

  // ---------- Toast et confirmation ----------

  var toastTimer = null, toastUndo = null, toastDone = null;
  function toast(text, undo, done) {
    if (toastTimer) { clearTimeout(toastTimer); finishToast(); }
    $('toast-text').textContent = text;
    $('toast-undo').hidden = !undo;
    toastUndo = undo || null; toastDone = done || null;
    $('toast').hidden = false;
    toastTimer = setTimeout(function () { finishToast(); }, undo ? 7000 : 2500);
  }
  function finishToast() {
    clearTimeout(toastTimer); toastTimer = null;
    $('toast').hidden = true;
    var d = toastDone; toastDone = null; toastUndo = null;
    if (d) d();
  }

  var askYes = null;
  function ask(text, yesLabel, yes) {
    $('confirm-text').textContent = text;
    $('confirm-yes').textContent = yesLabel || 'Confirmer';
    askYes = yes;
    $('confirm').hidden = false;
    $('confirm-no').focus();
  }

  // ---------- Fenêtre : sortie ----------

  var form = null; // { id, original, media, added, removed, ideaId, rating, cat }
  var lastFocus = null;

  function openSortie(s, preset, ideaId) {
    lastFocus = document.activeElement;
    var src = s || Object.assign({ date: ui.sel || today(), cat: 'resto', rating: 0 }, preset || {});
    form = {
      id: s ? s.id : S.uid(), original: s, media: (src.media || []).slice(), added: [], removed: [], ideaId: ideaId || null,
      rating: src.rating || 0, cat: src.cat || 'resto', busy: 0
    };
    $('modal-title').textContent = s ? 'Notre sortie' : 'Nouvelle sortie';
    $('f-title').value = src.title || '';
    $('f-date').value = src.date || today();
    $('f-time').value = src.time || '';
    $('f-place').value = src.place || '';
    $('f-cost').value = src.cost ? String(src.cost) : '';
    $('f-note').value = src.note || '';
    $('f-delete').hidden = !s;
    $('form-error').hidden = true;
    $('f-media-info').textContent = '';
    renderCats(); renderRating(); renderFormMedia();
    $('modal').hidden = false;
    document.body.style.overflow = 'hidden';
    if (!s && !('ontouchstart' in window)) $('f-title').focus();
  }

  function renderCats() {
    var box = clear($('f-cats'));
    S.CATS.forEach(function (c) {
      box.appendChild(h('button', { type: 'button', className: 'chip' + (form.cat === c.id ? ' on' : ''), style: '--c:' + c.color, 'aria-pressed': form.cat === c.id ? 'true' : 'false',
        onclick: function () { form.cat = c.id; renderCats(); } }, [h('i'), c.label]));
    });
  }
  function renderRating() {
    var box = clear($('f-rating'));
    for (var i = 1; i <= 5; i++) (function (n) {
      var b = h('button', { type: 'button', className: n <= form.rating ? 'on' : '', role: 'radio', 'aria-checked': n === form.rating ? 'true' : 'false', 'aria-label': plural(n, 'cœur', 'cœurs'),
        onclick: function () { form.rating = n; renderRating(); } });
      b.appendChild(svg(HEART));
      box.appendChild(b);
    })(i);
    if (form.rating) box.appendChild(h('button', { type: 'button', className: 'clear', onclick: function () { form.rating = 0; renderRating(); } }, 'Effacer'));
  }
  function renderFormMedia() {
    var box = clear($('f-media'));
    form.media.forEach(function (id, i) {
      var rm = h('button', { type: 'button', className: 'rm', 'aria-label': 'Retirer', onclick: function (e) {
        e.stopPropagation();
        form.media.splice(form.media.indexOf(id), 1);
        form.removed.push(id);
        renderFormMedia();
      } }, '✕');
      var b = thumbEl(id);
      b.addEventListener('click', function () { openViewer(form.media, form.media.indexOf(id)); });
      var wrap = h('div', { className: 'thumb', style: 'overflow:visible;background:none' }, [b, rm]);
      b.style.width = '100%'; b.style.height = '100%';
      box.appendChild(wrap);
    });
    for (var k = 0; k < form.busy; k++) box.appendChild(h('div', { className: 'thumb busy' }, '…'));
  }

  function addFiles(files) {
    if (!form || !files.length) return;
    var f = form;
    var list = Array.prototype.slice.call(files);
    f.busy += list.length; renderFormMedia();
    $('f-media-info').textContent = 'Préparation de ' + plural(list.length, 'fichier', 'fichiers') + '…';
    M.persist();
    var errors = 0, total = 0;
    var p = Promise.resolve();
    list.forEach(function (file) {
      p = p.then(function () {
        return M.prepare(file, f.id).then(function (rec) {
          total += rec.blob.size;
          return M.put(rec).then(function () { f.media.push(rec.id); f.added.push(rec.id); });
        })['catch'](function (e) {
          errors += 1;
          $('f-media-info').textContent = e && e.message ? e.message : 'Ce fichier n\'a pas pu être ajouté.';
        }).then(function () { f.busy -= 1; if (form === f) renderFormMedia(); });
      });
    });
    p.then(function () {
      if (form !== f) return;
      var ok = list.length - errors;
      if (!errors) $('f-media-info').textContent = plural(ok, 'fichier ajouté', 'fichiers ajoutés') + ' (' + S.sizeLabel(total) + '). Pensez à enregistrer.';
      else if (ok) $('f-media-info').textContent += ' ' + plural(ok, 'autre fichier ajouté', 'autres fichiers ajoutés') + '.';
    });
  }

  function closeSortie(discard) {
    if (!form) return;
    if (discard) { M.delMany(form.added); forgetThumbs(form.added); }
    form = null;
    $('modal').hidden = true;
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus();
  }

  function saveSortie() {
    if (form.busy) { $('form-error').textContent = 'Attendez la fin de l\'ajout des photos et vidéos.'; $('form-error').hidden = false; return; }
    var rec;
    try {
      rec = S.cleanSortie({
        id: form.id, title: $('f-title').value, date: $('f-date').value, time: $('f-time').value, place: $('f-place').value,
        cat: form.cat, rating: form.rating, cost: $('f-cost').value, note: $('f-note').value, media: form.media,
        created: form.original ? form.original.created : null, mt: form.original ? form.original.mt : null
      });
    } catch (e) {
      $('form-error').textContent = e.message; $('form-error').hidden = false; return;
    }
    var isNew = !form.original;
    if (isNew) data.sorties.push(rec);
    else data.sorties[data.sorties.indexOf(form.original)] = rec;
    if (form.ideaId) { data.idees = data.idees.filter(function (i) { return i.id !== form.ideaId; }); forget(form.ideaId); Y.queueDelete('idee', form.ideaId); }
    M.delMany(form.removed); forgetThumbs(form.removed);
    save();
    Y.queueMediaDelete(form.removed);
    Y.queueMedia(form.added);
    Y.queue('sortie', rec);
    form.added = [];
    closeSortie(false);
    ui.sel = rec.date;
    var d = S.parseISO(rec.date); ui.y = d.getFullYear(); ui.m = d.getMonth(); saveUi();
    refresh();
    toast(isNew ? 'Sortie ajoutée' : 'Sortie enregistrée');
  }

  function deleteSortie() {
    var orig = form.original;
    var added = form.added.slice();
    var all = (orig.media || []).concat(added);
    closeSortie(false);
    var i = data.sorties.indexOf(orig);
    data.sorties.splice(i, 1); save(); refresh();
    var undone = false;
    toast('Sortie supprimée', function () {
      undone = true;
      data.sorties.splice(i, 0, orig); save(); refresh();
      M.delMany(added); forgetThumbs(added);
    }, function () {
      if (!undone) { M.delMany(all); forgetThumbs(all); forget(orig.id); save(); Y.queueDelete('sortie', orig.id); Y.queueMediaDelete(all); }
    });
  }

  // ---------- Visionneuse ----------

  var viewer = { ids: [], i: 0, url: '' };
  function openViewer(ids, i) {
    viewer.ids = ids.slice(); viewer.i = Math.max(0, Math.min(i, ids.length - 1));
    $('viewer').hidden = false;
    showMedia();
    $('viewer-close').focus();
  }
  function showMedia() {
    var stage = clear($('viewer-stage'));
    if (viewer.url) { URL.revokeObjectURL(viewer.url); viewer.url = ''; }
    var n = viewer.ids.length;
    $('viewer-count').textContent = n > 1 ? (viewer.i + 1) + ' / ' + n : '';
    $('viewer-prev').hidden = $('viewer-next').hidden = n < 2;
    var id = viewer.ids[viewer.i];
    M.get(id).then(function (r) {
      if (r && r.blob) return r;
      stage.appendChild(h('p', null, r && r.type === 'video' ? 'Téléchargement de la vidéo…' : 'Téléchargement…'));
      return Y.ensureMedia(id);
    }).then(function (r) {
      if (viewer.ids[viewer.i] !== id || $('viewer').hidden) return;
      clear(stage);
      if (!r || !r.blob) { stage.appendChild(h('p', null, 'Ce fichier n\'est pas encore arrivé. Réessayez quand l\'autre téléphone aura une connexion.')); return; }
      viewer.url = URL.createObjectURL(r.blob);
      if (r.type === 'video') stage.appendChild(h('video', { src: viewer.url, controls: true, playsInline: true, preload: 'metadata' }));
      else stage.appendChild(h('img', { src: viewer.url, alt: r.name || 'Photo' }));
    })['catch'](function (e) { clear(stage); stage.appendChild(h('p', null, 'Impossible d\'afficher ce fichier' + (e && e.message ? ' : ' + e.message : '.'))); });
  }
  function stepViewer(d) {
    var n = viewer.ids.length; if (n < 2) return;
    viewer.i = (viewer.i + d + n) % n; showMedia();
  }
  function closeViewer() {
    $('viewer').hidden = true; clear($('viewer-stage'));
    if (viewer.url) { URL.revokeObjectURL(viewer.url); viewer.url = ''; }
  }

  // ---------- Sauvegarde ----------

  function exportBackup(forPartner) {
    var withMedia = forPartner ? $('share-media').checked : $('backup-media').checked;
    var parts = [], count = 0, bytes = 0;
    var prog = forPartner ? $('share-progress') : $('backup-progress');
    var errBox = forPartner ? $('share-error') : $('backup-error');
    var btn = forPartner ? $('share-send') : $('backup-export');
    errBox.hidden = true;
    btn.disabled = true;
    var ids = {};
    data.sorties.forEach(function (s) { (s.media || []).forEach(function (id) { ids[id] = 1; }); });
    var p = withMedia ? M.each(function (rec, i, n) {
      if (!ids[rec.id] || !rec.blob) return null;
      prog.textContent = 'Préparation : ' + i + ' / ' + n + '…';
      return M.toLine(rec).then(function (line) { parts.push('\n', line); count += 1; bytes += line.length; });
    })['catch'](function () { /* pas de photos lisibles */ }) : Promise.resolve();
    p.then(function () {
      parts.unshift(S.makeBackup(data, count));
      var name = (forPartner ? 'nos-sorties-a-partager-' : 'nos-sorties-') + today() + '.json';
      var blob = new Blob(parts, { type: 'application/json' });
      var file = null;
      try { file = new File([blob], name, { type: 'application/json' }); } catch (e) { /* vieux navigateur */ }
      var standalone = window.navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
      if (file && (standalone || forPartner) && navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: name }).then(done, function (e) { if (!e || e.name !== 'AbortError') download(blob, name); else prog.textContent = ''; });
      }
      download(blob, name);
      done();
      function done() {
        data.lastBackup = Date.now(); save();
        renderSettings();
        prog.textContent = (forPartner ? 'Fichier prêt à envoyer (' : 'Sauvegarde prête (') + S.sizeLabel(blob.size) + (count ? ', ' + plural(count, 'photo ou vidéo', 'photos et vidéos') : '') + ').' +
          (forPartner ? ' Envoyez-le (WhatsApp, e-mail…) ; l\'autre l\'ouvre avec « Recevoir ses sorties ».' : '');
      }
    })['catch'](function (e) {
      errBox.textContent = 'Le fichier n\'a pas pu être créé' + (e && e.message ? ' : ' + e.message : '.');
      errBox.hidden = false;
    }).then(function () { btn.disabled = false; });
  }
  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: name, style: 'display:none' });
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 60000);
  }

  function importBackup(file) {
    var err = $('backup-error'), prog = $('backup-progress');
    err.hidden = true;
    var header = null;
    M.readLines(file, function (line) { header = S.readBackup(line); return false; }).then(function () {
      if (!header) throw new Error('Ce fichier est vide.');
      var n = header.sorties.length;
      ask('Remplacer toutes les sorties, idées, photos et vidéos de cet appareil par celles de la sauvegarde (' + plural(n, 'sortie', 'sorties') + ') ?', 'Remplacer', function () {
        prog.textContent = 'Restauration…';
        var first = true, count = 0, bad = 0;
        M.clear().then(function () {
          return M.readLines(file, function (line) {
            if (first) { first = false; return null; }
            var m = S.readMediaLine(line);
            if (!m) { bad += 1; return null; }
            return M.put(M.fromLine(m)).then(function () { count += 1; prog.textContent = 'Restauration : ' + plural(count, 'photo ou vidéo', 'photos et vidéos') + '…'; });
          });
        }).then(function () {
          forgetThumbs(Object.keys(thumbUrls));
          data.sorties = header.sorties; data.idees = header.idees; data.settings = header.settings; data.deleted = header.deleted;
          save(); refresh();
          if (Y.active()) Y.pushAll();
          prog.textContent = 'Sauvegarde restaurée : ' + plural(header.sorties.length, 'sortie', 'sorties') + ', ' + plural(count, 'photo ou vidéo', 'photos et vidéos') + (bad ? ' (' + bad + ' illisible' + (bad > 1 ? 's' : '') + ')' : '') + '.';
        })['catch'](function (e) {
          prog.textContent = '';
          err.textContent = 'Restauration interrompue' + (e && e.message ? ' : ' + e.message : '.');
          err.hidden = false;
        });
      });
    })['catch'](function (e) { err.textContent = e.message; err.hidden = false; });
  }

  /** Reçoit le fichier envoyé par l'autre téléphone et l'ajoute à nos sorties (fusion, rien n'est remplacé en bloc). */
  function receiveShared(file) {
    var err = $('share-error'), prog = $('share-progress');
    err.hidden = true;
    var header = null;
    M.readLines(file, function (line) { header = S.readBackup(line); return false; }).then(function () {
      if (!header) throw new Error('Ce fichier est vide.');
      var merged = S.mergeData(data, header);
      var keep = {};
      merged.sorties.forEach(function (x) { (x.media || []).forEach(function (id) { keep[id] = 1; }); });
      prog.textContent = 'Réception…';
      var first = true, count = 0;
      return M.keys().then(function (have) {
        var exists = {};
        have.forEach(function (id) { exists[id] = 1; });
        return M.readLines(file, function (line) {
          if (first) { first = false; return null; }
          var m = S.readMediaLine(line);
          if (!m || exists[m.id] || !keep[m.id]) return null;
          return M.put(M.fromLine(m)).then(function () { exists[m.id] = 1; count += 1; prog.textContent = 'Réception : ' + plural(count, 'photo ou vidéo', 'photos et vidéos') + '…'; });
        }).then(function () {
          // Les photos et vidéos des sorties supprimées ne servent plus.
          var unused = have.filter(function (id) { return !keep[id]; });
          if (!form) { M.delMany(unused); forgetThumbs(unused); }
          data.sorties = merged.sorties; data.idees = merged.idees; data.deleted = merged.deleted; data.settings = merged.settings;
          save(); refresh();
          if (Y.active()) Y.pushAll();
          var bits = [];
          if (merged.added) bits.push(plural(merged.added, 'nouvelle sortie', 'nouvelles sorties'));
          if (merged.changed) bits.push(plural(merged.changed, 'sortie mise à jour', 'sorties mises à jour'));
          if (merged.removed) bits.push(plural(merged.removed, 'sortie supprimée', 'sorties supprimées'));
          if (count) bits.push(plural(count, 'photo ou vidéo reçue', 'photos et vidéos reçues'));
          prog.textContent = bits.length ? 'C\'est fait : ' + bits.join(', ') + '.' : 'Rien de nouveau : vous aviez déjà les mêmes sorties.';
        });
      });
    })['catch'](function (e) { prog.textContent = ''; err.textContent = e && e.message ? e.message : 'Réception impossible.'; err.hidden = false; });
  }

  function resetAll(then) {
    if (Y.active()) Y.signOut();
    data = { sorties: [], idees: [], settings: { names: ['', ''], since: '' }, deleted: [], lastBackup: 0 };
    save();
    forgetThumbs(Object.keys(thumbUrls));
    M.clear()['catch'](function () { /* rien */ }).then(function () { refresh(); if (then) then(); });
  }

  // ---------- Événements ----------

  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    b.addEventListener('click', function () { show(b.getAttribute('data-view')); window.scrollTo(0, 0); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-step]'), function (b) {
    b.addEventListener('click', function () {
      var d = new Date(ui.y, ui.m + Number(b.getAttribute('data-step')), 1);
      ui.y = d.getFullYear(); ui.m = d.getMonth(); saveUi(); renderCalendar();
    });
  });
  $('today-btn').addEventListener('click', function () { var d = new Date(); ui.y = d.getFullYear(); ui.m = d.getMonth(); ui.sel = today(); saveUi(); renderAgenda(); });
  $('day-add').addEventListener('click', function () { openSortie(null, { date: ui.sel }); });
  $('fab').addEventListener('click', function () { openSortie(null, { date: ui.view === 'agenda' ? ui.sel : today() }); });

  $('sortie-form').addEventListener('submit', function (e) { e.preventDefault(); saveSortie(); });
  $('f-cancel').addEventListener('click', function () { closeSortie(true); });
  $('modal-close').addEventListener('click', function () { closeSortie(true); });
  $('f-delete').addEventListener('click', function () {
    ask('Supprimer « ' + form.original.title + ' » et ses photos et vidéos ?', 'Supprimer', deleteSortie);
  });
  $('f-files').addEventListener('change', function () { var f = this.files; addFiles(f); this.value = ''; });

  $('search').addEventListener('input', function () { ui.q = this.value; renderMemories(); });
  var sc = $('search-cat'), ic = $('idea-cat');
  S.CATS.forEach(function (c) { sc.appendChild(h('option', { value: c.id }, c.label)); ic.appendChild(h('option', { value: c.id }, c.label)); });
  sc.value = ui.cat || '';
  sc.addEventListener('change', function () { ui.cat = this.value; saveUi(); renderMemories(); });
  ic.value = 'resto';

  $('idea-form').addEventListener('submit', function (e) {
    e.preventDefault();
    try {
      var idea = S.cleanIdee({ title: $('idea-title').value, cat: ic.value });
      data.idees.push(idea);
      $('idea-title').value = ''; $('idea-error').hidden = true;
      save(); renderIdeas();
      Y.queue('idee', idea);
    } catch (er) { $('idea-error').textContent = er.message; $('idea-error').hidden = false; }
  });

  $('bilan-year').addEventListener('change', function () { ui.year = this.value; renderBilan(); });

  $('couple-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var since = $('since').value;
    data.settings = { names: [$('name1').value.trim().slice(0, 40), $('name2').value.trim().slice(0, 40)], since: S.isISO(since) && since <= today() ? since : '', updated: Date.now() };
    save(); renderHeader();
    Y.queue('settings', data.settings);
    $('couple-saved').textContent = 'Enregistré';
    setTimeout(function () { $('couple-saved').textContent = ''; }, 2000);
  });

  $('pin-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var a = $('pin-new').value, b = $('pin-again').value, er = $('pin-error');
    if (!L.validPin(a)) { er.textContent = 'Le code doit comporter de 4 à 6 chiffres.'; er.hidden = false; return; }
    if (a !== b) { er.textContent = 'Les deux codes ne sont pas identiques.'; er.hidden = false; return; }
    try { L.setPin(a); } catch (x) { er.textContent = x.message; er.hidden = false; return; }
    $('pin-new').value = ''; $('pin-again').value = '';
    $('pin-form').hidden = true; renderPin(); toast('Code enregistré');
  });
  $('pin-cancel').addEventListener('click', function () { $('pin-form').hidden = true; renderPin(); });
  $('lock-btn').addEventListener('click', function () { L.lockNow(); });
  $('sync-pill').addEventListener('click', function () { show('reglages'); var c = $('sync-card'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'start' }); });

  $('backup-export').addEventListener('click', function () { exportBackup(false); });
  $('share-send').addEventListener('click', function () { exportBackup(true); });
  $('share-receive').addEventListener('change', function () { var f = this.files[0]; this.value = ''; if (f) receiveShared(f); });
  $('backup-import').addEventListener('change', function () { var f = this.files[0]; this.value = ''; if (f) importBackup(f); });
  $('reset-all').addEventListener('click', function () {
    ask(Y.active() ? 'Effacer toutes les sorties, idées, photos et vidéos de cet appareil ? Ce téléphone sera aussi déconnecté de votre espace partagé ; ce qui est en ligne reste, pour vous deux.'
      : 'Effacer toutes les sorties, idées, photos et vidéos de cet appareil ? Cette action est définitive.', 'Tout effacer', function () { resetAll(function () { toast('Tout a été effacé'); }); });
  });

  $('confirm-no').addEventListener('click', function () { $('confirm').hidden = true; askYes = null; });
  $('confirm-yes').addEventListener('click', function () { $('confirm').hidden = true; var f = askYes; askYes = null; if (f) f(); });
  $('toast-undo').addEventListener('click', function () { var u = toastUndo; toastDone = null; finishToast(); if (u) u(); });

  $('viewer-close').addEventListener('click', closeViewer);
  $('viewer-prev').addEventListener('click', function () { stepViewer(-1); });
  $('viewer-next').addEventListener('click', function () { stepViewer(1); });
  var touchX = null;
  $('viewer-stage').addEventListener('touchstart', function (e) { touchX = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  $('viewer-stage').addEventListener('touchend', function (e) {
    if (touchX == null) return;
    var dx = e.changedTouches[0].clientX - touchX; touchX = null;
    if (Math.abs(dx) > 60 && e.target.tagName !== 'VIDEO') stepViewer(dx < 0 ? 1 : -1);
  });

  document.addEventListener('keydown', function (e) {
    if (L.isLocked && L.isLocked()) return;
    if (!$('viewer').hidden) {
      if (e.key === 'Escape') closeViewer();
      else if (e.key === 'ArrowLeft') stepViewer(-1);
      else if (e.key === 'ArrowRight') stepViewer(1);
      return;
    }
    if (e.key !== 'Escape') return;
    if (!$('confirm').hidden) { $('confirm').hidden = true; askYes = null; }
    else if (!$('modal').hidden) closeSortie(true);
  });

  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvent = e; if (ui.view === 'reglages') renderInstall(); });
  $('install-btn').addEventListener('click', function () {
    if (!installEvent) return;
    installEvent.prompt();
    installEvent.userChoice.then(function () { installEvent = null; renderInstall(); });
  });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; })
      .then(function () { offlineReady = true; if (ui.view === 'reglages') renderInstall(); })['catch'](function () { /* en ligne seulement */ });
  }

  // Le jour change pendant que l'application reste ouverte.
  var shownDay = today();
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && today() !== shownDay) { shownDay = today(); refresh(); }
  });

  // ---------- Synchronisation en direct ----------

  var SYNC_LABEL = { live: 'En direct', connecting: 'Synchronisation…', offline: 'Hors ligne', error: 'Synchronisation en pause' };
  function renderSyncPill() {
    var i = Y.info(), pill = $('sync-pill');
    var on = !!SYNC_LABEL[i.status];
    pill.hidden = !on;
    if (!on) return;
    pill.className = 'sync-pill ' + i.status;
    $('sync-pill-text').textContent = SYNC_LABEL[i.status] + (i.status === 'offline' && i.pending ? ' · ' + i.pending + ' en attente' : '');
    pill.title = i.detail || SYNC_LABEL[i.status];
  }

  function renderSync() {
    var i = Y.info(), box = clear($('sync-box'));
    var c = Y.config();
    function field(id, label, type, value, extra) {
      return h('div', { className: 'field' }, [h('label', { htmlFor: id }, label), h('input', Object.assign({ type: type, id: id, value: value || '', autocomplete: 'off', autocapitalize: 'off', spellcheck: false }, extra || {}))]);
    }
    function msg(text, err) { var m = $('sync-msg'); m.textContent = text || ''; m.className = err ? 'error' : 'hint'; }
    function busy(btn, p) {
      btn.disabled = true; msg('');
      return p.then(function (r) { btn.disabled = false; renderSync(); return r; }, function (e) { btn.disabled = false; msg(Y.error(e), true); });
    }
    var desc = h('p', { className: 'hint' });
    box.appendChild(desc);
    if (!i.configured) {
      desc.textContent = 'Pour que vos deux téléphones partagent les mêmes sorties en direct, l\'application a besoin d\'un espace en ligne gratuit (Supabase). Une seule personne le crée, une seule fois ; les étapes sont dans le fichier « sorties/SYNCHRO.md » du projet. Collez ensuite ici l\'adresse et la clé publique du projet, sur les deux téléphones.';
      box.appendChild(field('cloud-url', 'Adresse du projet (Project URL)', 'url', c.url, { placeholder: 'https://xxxx.supabase.co' }));
      box.appendChild(field('cloud-key', 'Clé publique (anon / publishable key)', 'text', c.key));
      var b0 = h('button', { type: 'button', className: 'btn' }, 'Enregistrer');
      b0.addEventListener('click', function () {
        var u = $('cloud-url').value.trim(), k = $('cloud-key').value.trim();
        if (!/^https:\/\/[\w.-]+$/.test(u.replace(/\/+$/, '')) || k.length < 20) { msg('Vérifiez l\'adresse (https://…supabase.co) et la clé.', true); return; }
        busy(b0, Y.setConfig(u, k));
      });
      box.appendChild(h('div', { className: 'btns' }, b0));
    } else if (i.status === 'login') {
      desc.textContent = 'Chacun se connecte avec son propre compte (e-mail et mot de passe), sur son téléphone. La première fois, choisissez « Créer un compte ».';
      box.appendChild(field('sync-email', 'E-mail', 'email', '', { autocomplete: 'email', inputMode: 'email' }));
      box.appendChild(field('sync-pass', 'Mot de passe (6 caractères au moins)', 'password', '', { autocomplete: 'current-password' }));
      var b1 = h('button', { type: 'button', className: 'btn' }, 'Se connecter');
      var b2 = h('button', { type: 'button', className: 'btn ghost' }, 'Créer un compte');
      b1.addEventListener('click', function () { busy(b1, Y.signIn($('sync-email').value.trim(), $('sync-pass').value)); });
      b2.addEventListener('click', function () {
        var e = $('sync-email').value.trim(), pw = $('sync-pass').value;
        if (pw.length < 6) { msg('Le mot de passe doit faire au moins 6 caractères.', true); return; }
        busy(b2, Y.signUp(e, pw)).then(function (r) { if (r === 'confirm') msg('Compte créé. Ouvrez l\'e-mail de confirmation, touchez le lien, puis revenez ici et appuyez sur « Se connecter ».'); });
      });
      box.appendChild(h('div', { className: 'btns' }, [b1, b2]));
    } else if (i.status === 'space') {
      desc.textContent = 'Connecté·e : ' + i.email + '. L\'un de vous crée votre espace et donne le code à l\'autre, qui le saisit pour le rejoindre. Les sorties déjà notées sur chaque téléphone sont mises en commun.';
      var b3 = h('button', { type: 'button', className: 'btn' }, 'Créer notre espace');
      b3.addEventListener('click', function () { busy(b3, Y.createSpace()); });
      box.appendChild(h('div', { className: 'btns' }, b3));
      box.appendChild(h('hr'));
      box.appendChild(field('sync-code', 'Code reçu de l\'autre', 'text', '', { maxLength: 6, placeholder: 'Ex. : 7K2D9F', style: 'text-transform:uppercase' }));
      var b4 = h('button', { type: 'button', className: 'btn ghost' }, 'Rejoindre son espace');
      b4.addEventListener('click', function () { busy(b4, Y.joinSpace($('sync-code').value)); });
      var b5 = h('button', { type: 'button', className: 'link-btn' }, 'Se déconnecter');
      b5.addEventListener('click', function () { busy(b5, Y.signOut()); });
      box.appendChild(h('div', { className: 'btns' }, [b4, b5]));
    } else {
      desc.textContent = 'Vos sorties, idées, photos et vidéos se mettent à jour en direct sur vos deux téléphones. Sans connexion, l\'application marche normalement et envoie tout au retour du réseau. Les vidéos de plus de 50 Mo restent sur le téléphone qui les a prises.';
      box.appendChild(h('div', { className: 'code-box' }, [h('span', null, 'Code de votre espace'), h('b', null, i.code || '—')]));
      box.appendChild(h('p', { className: 'hint' }, 'Connecté·e : ' + (i.email || '') + '. ' + (SYNC_LABEL[i.status] || '') + (i.detail ? ' · ' + i.detail : '') + '.'));
      var b6 = h('button', { type: 'button', className: 'btn ghost' }, 'Se déconnecter');
      b6.addEventListener('click', function () {
        ask('Déconnecter ce téléphone ? Vos sorties restent ici, mais ne se mettront plus à jour avec l\'autre téléphone jusqu\'à la prochaine connexion.', 'Se déconnecter', function () { busy(b6, Y.signOut()); });
      });
      box.appendChild(h('div', { className: 'btns' }, b6));
    }
    box.appendChild(h('p', { id: 'sync-msg', className: 'hint', role: 'status' }));
  }

  /** Photos et vidéos qui ne servent plus à aucune sortie (après une suppression reçue de l'autre). */
  function cleanupMedia() {
    if (form) return;
    var keep = {};
    data.sorties.forEach(function (x) { (x.media || []).forEach(function (id) { keep[id] = 1; }); });
    M.keys().then(function (have) {
      if (form) return;
      var unused = have.filter(function (id) { return !keep[id]; });
      if (unused.length) { M.delMany(unused); forgetThumbs(unused); }
    })['catch'](function () { /* rien */ });
  }

  var syncRefresh = null;
  Y.onChange(function () {
    renderSyncPill();
    if (ui.view === 'reglages' && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#sync-box input'))) {
      clearTimeout(syncRefresh); syncRefresh = setTimeout(renderSync, 50);
    }
  });

  // ---------- Démarrage ----------

  var started = false, mediaRefresh = null;
  L.init(function () {
    if (started) return;
    started = true;
    $('storage-warning').hidden = storageOk;
    renderHeader();
    show(ui.view);
    Y.init({
      data: function () { return data; },
      save: save,
      changed: function () { refresh(); cleanupMedia(); },
      mediaArrived: function (id) {
        forgetThumbs([id]);
        clearTimeout(mediaRefresh);
        mediaRefresh = setTimeout(function () { if (!form && $('viewer').hidden) refresh(); }, 400);
      }
    });
  }, function () {
    ask('Code oublié : pour protéger vos souvenirs, le code ne peut être supprimé qu\'en effaçant toutes les données de l\'application sur cet appareil (sorties, photos, vidéos). Si vous avez une sauvegarde, vous pourrez la restaurer ensuite. Tout effacer ?', 'Tout effacer', function () {
      resetAll(function () { L.disable(); location.reload(); });
    });
  });
})();
