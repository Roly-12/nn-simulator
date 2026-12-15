/* NN Suivi — interface. Écrit sans syntaxe récente pour fonctionner
   aussi sur les navigateurs de téléphone plus anciens. */
(function () {
  'use strict';

  var S = window.Suivi;
  var STORAGE_KEY = 'nn-suivi-v1';
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
    'septembre', 'octobre', 'novembre', 'décembre'];
  var MOIS_COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var ICONS = {
    'Alimentation': '🛒', 'Logement': '🏠', 'Transport': '🚕', 'Factures (eau, électricité, internet)': '💡',
    'Communication': '📱', 'Santé': '💊', 'Éducation': '🎓', 'Famille & dons': '🤝', 'Habillement': '👕',
    'Loisirs & sorties': '🎉', 'Remboursement de dette': '💳', 'Salaire': '💼', 'Activité / commerce': '🏪',
    'Prime': '⭐', 'Transfert reçu': '📩', 'Loyer perçu': '🔑', 'Gain d\'investissement': '📈', 'Autre': '•'
  };
  var GOAL_IDEAS = ['Épargne de précaution', 'Rentrée scolaire', 'Fêtes de fin d\'année', 'Terrain / maison', 'Tontine', 'Projet commercial'];

  function $(id) { return document.getElementById(id); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  var fmt = S.fmt;

  /** Création d'élément : h('div', { className: 'x', onclick: fn }, [enfants ou texte]) */
  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else if (k === 'className' || k === 'textContent' || k === 'value') el[k] = v;
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    (children === undefined ? [] : [].concat(children)).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  function today() { return S.toISO(new Date()); }
  function monthLabel(m) { var p = m.split('-'); return MOIS[Number(p[1]) - 1] + ' ' + p[0]; }
  function shortDate(iso) { var p = iso.split('-'); return Number(p[2]) + ' ' + MOIS_COURT[Number(p[1]) - 1] + ' ' + p[0]; }
  function datePill(iso, late) {
    var p = iso.split('-');
    return h('span', { className: 'date-pill' + (late ? ' late' : '') }, [h('b', null, String(Number(p[2]))), MOIS_COURT[Number(p[1]) - 1]]);
  }
  function relDays(iso) {
    var n = S.daysBetween(today(), iso);
    if (n === 0) return 'aujourd\'hui';
    if (n === 1) return 'demain';
    if (n === -1) return 'hier';
    return n > 0 ? 'dans ' + n + ' jours' : 'il y a ' + (-n) + ' jours';
  }

  // ---------- Stockage ----------

  var storageOk = true;
  function load() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) { var st = S.normalizeState(JSON.parse(raw)); if (st) return st; }
    } catch (e) { storageOk = false; }
    return S.createState('Mon compte');
  }
  function save() {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); storageOk = true; }
    catch (e) { storageOk = false; }
    $('storage-warning').hidden = storageOk;
  }

  var state = load();
  var ui = { view: 'accueil', month: S.monthKey(today()), txType: 'depense' };
  function acc() { return S.getAccount(state); }

  var flashTimer = null;
  function flash(msg) {
    var el = $('flash');
    el.textContent = msg; el.hidden = false;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { el.hidden = true; }, 2600);
  }

  function formError(form, msg) {
    var el = form.querySelector('.error');
    if (!el) return;
    el.textContent = msg || ''; el.hidden = !msg;
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    if (window.navigator && window.navigator.msSaveBlob) { window.navigator.msSaveBlob(blob, name); return; }
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'compte'; }

  // ---------- Navigation ----------

  function show(view) {
    ui.view = view;
    qsa('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + view; });
    qsa('.tab').forEach(function (t) {
      if (t.getAttribute('data-view') === view) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
    if (window.location.hash !== '#' + view && window.history && window.history.replaceState) {
      window.history.replaceState(null, '', '#' + view);
    }
    render();
    window.scrollTo(0, 0);
  }

  qsa('.tab').forEach(function (t) { t.addEventListener('click', function () { show(t.getAttribute('data-view')); }); });
  qsa('[data-goto]').forEach(function (b) { b.addEventListener('click', function () { show(b.getAttribute('data-goto')); }); });
  qsa('[data-month-step]').forEach(function (b) {
    b.addEventListener('click', function () {
      ui.month = S.addMonths(ui.month + '-01', Number(b.getAttribute('data-month-step'))).slice(0, 7);
      render();
    });
  });
  qsa('[data-quick]').forEach(function (b) {
    b.addEventListener('click', function () {
      setTxType(b.getAttribute('data-quick'));
      show('operations');
      $('tx-amount').focus();
    });
  });

  $('account-select').addEventListener('change', function () {
    state.activeId = this.value; save(); render();
    flash('Compte affiché : ' + acc().name);
  });

  // ---------- Rendu ----------

  function render() {
    renderHeader();
    if (ui.view === 'accueil') renderDashboard();
    if (ui.view === 'operations') renderOperations();
    if (ui.view === 'epargne') renderGoals();
    if (ui.view === 'investir') renderPlans();
    if (ui.view === 'conseils') renderAdvice();
    if (ui.view === 'comptes') renderAccounts();
  }

  function renderHeader() {
    var sel = clear($('account-select'));
    state.accounts.forEach(function (a) {
      sel.appendChild(h('option', { value: a.id }, a.name));
    });
    sel.value = state.activeId;
    $('account-dot').style.background = acc().color;
    var late = S.upcoming(acc(), today(), 0).filter(function (u) { return u.overdue; }).length;
    $('badge-late').hidden = !late;
    $('badge-late').textContent = late;
  }

  function renderDashboard() {
    var a = acc(), t = today();
    var s = S.monthSummary(a, ui.month);
    $('dash-month').textContent = monthLabel(ui.month);
    $('dash-rest').textContent = fmt(s.rest);
    $('dash-rest').className = 'big' + (s.rest < 0 ? ' neg' : '');
    $('dash-income').textContent = fmt(s.income);
    $('dash-expense').textContent = fmt(s.expense);
    $('dash-saved').textContent = fmt(s.saved);
    $('dash-rate').textContent = s.income ? s.savingsRate + ' %' : '—';
    $('dash-rate').className = s.income ? (s.savingsRate >= 20 ? 'good' : s.savingsRate < 10 ? 'bad' : '') : '';

    var cats = clear($('dash-cats'));
    if (!s.categories.length) cats.appendChild(h('p', { className: 'empty' }, 'Aucune dépense enregistrée ce mois-ci.'));
    var max = 0;
    s.categories.forEach(function (c) { max = Math.max(max, c.amount, c.budget); });
    s.categories.forEach(function (c) {
      var ref = c.budget || max;
      var pct = ref ? Math.min(100, (c.amount / ref) * 100) : 0;
      var cls = c.budget ? (c.over ? 'over' : c.amount >= c.budget * 0.8 ? 'warn' : 'green') : '';
      cats.appendChild(h('div', { className: 'cat' }, [
        h('div', { className: 'cat-head' }, [h('span', null, (ICONS[c.category] || '•') + ' ' + c.category), h('b', null, fmt(c.amount))]),
        h('div', { className: 'meter ' + cls }, h('span', { style: 'width:' + pct + '%' })),
        c.budget ? h('div', { className: 'cat-sub' + (c.over ? ' over' : '') },
          c.over ? 'Budget de ' + fmt(c.budget) + ' dépassé de ' + fmt(c.amount - c.budget)
            : 'Budget ' + fmt(c.budget) + ' · reste ' + fmt(c.budget - c.amount)) : null
      ]));
    });

    var up = clear($('dash-upcoming'));
    var items = S.upcoming(a, t, 45).slice(0, 6);
    if (!items.length) {
      up.appendChild(h('li', null, h('p', { className: 'empty' }, a.plans.length
        ? 'Aucun versement prévu dans les 45 prochains jours.'
        : 'Aucun investissement programmé pour le moment.')));
    }
    items.forEach(function (u) { up.appendChild(dueItem(u)); });

    var goals = clear($('dash-goals'));
    if (!a.goals.length) goals.appendChild(h('p', { className: 'empty' }, 'Pas encore d\'objectif d\'épargne.'));
    a.goals.slice(0, 4).forEach(function (g) {
      var p = S.goalProgress(g, t);
      goals.appendChild(h('div', { className: 'cat' }, [
        h('div', { className: 'cat-head' }, [h('span', null, g.name), h('b', null, p.pct + ' %')]),
        h('div', { className: 'meter green' }, h('span', { style: 'width:' + p.pct + '%' })),
        h('div', { className: 'cat-sub' }, fmt(p.saved) + ' sur ' + fmt(g.target) +
          (p.perMonth ? ' · ' + fmt(p.perMonth) + ' / mois' : ''))
      ]));
    });

    var adv = S.advice(a, t);
    var box = clear($('dash-advice'));
    var tip = S.TIPS[(new Date().getDate()) % S.TIPS.length];
    var list = h('ul', { className: 'advice' });
    var order = ['alerte', 'attention', 'bravo', 'info'];
    adv.sort(function (x, y) { return order.indexOf(x.level) - order.indexOf(y.level); });
    adv.slice(0, 2).forEach(function (x) { list.appendChild(h('li', { className: x.level }, x.text)); });
    box.appendChild(list);
    box.appendChild(h('div', { className: 'tip', style: 'margin-top:10px' }, [h('h3', null, 'Astuce : ' + tip.t), h('p', null, tip.d)]));

    var tot = S.totals(a);
    $('tot-saved').textContent = fmt(tot.saved);
    $('tot-invested').textContent = fmt(tot.invested);
    $('tot-all').textContent = fmt(tot.total);
  }

  /** Ligne d'échéance avec bouton « Fait ». */
  function dueItem(u) {
    var paid = !!S.findPayment(u.plan, u.date);
    return h('li', null, [
      datePill(u.date, u.overdue && !paid),
      h('div', { className: 'li-main' }, [
        h('div', { className: 'li-title' }, u.plan.name),
        h('div', { className: 'li-sub' + (u.overdue && !paid ? ' late' : '') },
          fmt(u.plan.amount) + ' · ' + (u.overdue && !paid ? 'en attente depuis ' + shortDate(u.date) : relDays(u.date)))
      ]),
      h('button', {
        type: 'button', className: 'check-btn' + (paid ? ' done' : ''),
        'aria-label': (paid ? 'Annuler le versement du ' : 'Marquer comme fait le versement du ') + shortDate(u.date),
        onclick: function () {
          var t = today();
          S.markPaid(u.plan, u.date, u.date > t ? t : u.date);
          save(); render();
          flash(paid ? 'Versement annulé.' : 'Versement enregistré : ' + fmt(u.plan.amount) + '.');
        }
      }, paid ? '✓ Fait' : 'Fait')
    ]);
  }

  // ---------- Opérations ----------

  function setTxType(type) {
    ui.txType = type;
    qsa('.seg-btn').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-type') === type)); });
    var sel = clear($('tx-category'));
    (type === 'revenu' ? S.INCOME_CATEGORIES : S.EXPENSE_CATEGORIES).forEach(function (c) {
      sel.appendChild(h('option', { value: c }, (ICONS[c] || '•') + ' ' + c));
    });
  }
  qsa('.seg-btn').forEach(function (b) { b.addEventListener('click', function () { setTxType(b.getAttribute('data-type')); }); });

  $('tx-form').addEventListener('submit', function (e) {
    e.preventDefault();
    try {
      var tx = S.addTransaction(acc(), {
        type: ui.txType, amount: S.toAmount($('tx-amount').value), category: $('tx-category').value,
        date: $('tx-date').value, note: $('tx-note').value
      });
      formError(this, null);
      save();
      ui.month = S.monthKey(tx.date);
      $('tx-amount').value = ''; $('tx-note').value = '';
      render();
      flash((tx.type === 'revenu' ? 'Revenu' : 'Dépense') + ' de ' + fmt(tx.amount) + ' enregistré' + (tx.type === 'revenu' ? '.' : 'e.'));
      $('tx-amount').focus();
    } catch (err) { formError(this, err.message); }
  });

  $('tx-filter').addEventListener('change', function () { renderOperations(); });

  function renderOperations() {
    var a = acc();
    if (!$('tx-date').value) $('tx-date').value = today();
    $('tx-month').textContent = monthLabel(ui.month);
    var s = S.monthSummary(a, ui.month);
    $('tx-totals').textContent = 'Revenus ' + fmt(s.income) + ' · Dépenses ' + fmt(s.expense);

    var filter = $('tx-filter').value;
    var list = clear($('tx-list'));
    var txs = S.sortByDateDesc(a.transactions).filter(function (t) {
      return S.monthKey(t.date) === ui.month && (filter === 'all' || t.type === filter);
    });
    if (!txs.length) list.appendChild(h('li', null, h('p', { className: 'empty' }, 'Aucune opération pour ce mois.')));
    txs.forEach(function (t) {
      var inc = t.type === 'revenu';
      list.appendChild(h('li', null, [
        h('span', { className: 'cat-icon' + (inc ? ' in' : ''), 'aria-hidden': 'true' }, ICONS[t.category] || '•'),
        h('div', { className: 'li-main' }, [
          h('div', { className: 'li-title' }, t.note || t.category),
          h('div', { className: 'li-sub' }, shortDate(t.date) + (t.note ? ' · ' + t.category : ''))
        ]),
        h('span', { className: 'amount ' + (inc ? 'in' : 'out') }, (inc ? '+ ' : '− ') + fmt(t.amount)),
        h('button', {
          type: 'button', className: 'icon-btn del', 'aria-label': 'Supprimer cette opération', title: 'Supprimer',
          onclick: function () {
            if (!window.confirm('Supprimer cette opération de ' + fmt(t.amount) + ' ?')) return;
            S.removeById(a.transactions, t.id); save(); render();
          }
        }, '✕')
      ]));
    });

    var form = clear($('budget-form'));
    S.EXPENSE_CATEGORIES.forEach(function (c, i) {
      var id = 'budget-' + i;
      form.appendChild(h('div', null, [
        h('label', { 'for': id }, (ICONS[c] || '•') + ' ' + c),
        h('div', { className: 'input-wrap' }, [
          h('input', { type: 'number', id: id, min: '0', step: '1', inputmode: 'numeric', 'data-cat': c,
            value: a.budgets[c] ? String(a.budgets[c]) : '', placeholder: '—' }),
          h('span', { className: 'unit' }, 'FCFA')
        ])
      ]));
    });
  }

  $('budget-save').addEventListener('click', function () {
    var a = acc();
    a.budgets = {};
    qsa('#budget-form input').forEach(function (inp) {
      var v = S.toAmount(inp.value);
      if (v > 0) a.budgets[inp.getAttribute('data-cat')] = v;
    });
    save(); render();
    flash('Budgets enregistrés.');
  });

  $('export-csv').addEventListener('click', function () {
    var a = acc();
    if (!a.transactions.length) { flash('Aucune opération à exporter.'); return; }
    download('nn-suivi-' + slug(a.name) + '-operations.csv', '﻿' + S.toCSV(a), 'text/csv;charset=utf-8');
  });

  // ---------- Épargne ----------

  GOAL_IDEAS.forEach(function (idea) {
    $('goal-ideas').appendChild(h('button', { type: 'button', className: 'chip', onclick: function () { $('goal-name').value = idea; $('goal-target').focus(); } }, idea));
  });

  $('goal-form').addEventListener('submit', function (e) {
    e.preventDefault();
    try {
      var g = S.addGoal(acc(), { name: $('goal-name').value, target: $('goal-target').value, deadline: $('goal-deadline').value });
      var init = S.toAmount($('goal-initial').value);
      if (init > 0) S.addContribution(g, init, today());
      formError(this, null);
      save();
      this.reset();
      render();
      flash('Objectif « ' + g.name + ' » créé.');
    } catch (err) { formError(this, err.message); }
  });

  function renderGoals() {
    var a = acc(), t = today();
    var box = clear($('goal-list'));
    if (!a.goals.length) {
      box.appendChild(h('div', { className: 'card' }, [
        h('h2', null, 'Aucun objectif pour l\'instant'),
        h('p', { className: 'empty' }, 'Commencez par une épargne de précaution : 3 mois de dépenses, disponibles à tout moment.')
      ]));
    }
    a.goals.forEach(function (g) {
      var p = S.goalProgress(g, t);
      var tipText, tipCls = '';
      if (p.done) { tipText = 'Objectif atteint, bravo !'; tipCls = 'ok'; }
      else if (p.late) { tipText = 'Date limite dépassée : il manque ' + fmt(p.remaining) + '.'; tipCls = 'late'; }
      else if (p.perMonth) tipText = 'Mettez de côté ' + fmt(p.perMonth) + ' par mois pendant ' + p.monthsLeft + ' mois pour l\'atteindre le ' + shortDate(g.deadline) + '.';
      else tipText = 'Ajoutez une date limite pour savoir combien épargner chaque mois.';

      var amountIn = h('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', placeholder: 'Montant', 'aria-label': 'Montant à ajouter' });
      var dateIn = h('input', { type: 'date', value: t, 'aria-label': 'Date du versement' });
      var err = h('p', { className: 'error', role: 'alert', hidden: true });

      var hist = h('ul', { className: 'list' });
      S.sortByDateDesc(g.contributions).forEach(function (c) {
        hist.appendChild(h('li', null, [
          h('div', { className: 'li-main' }, shortDate(c.date)),
          h('span', { className: 'amount ' + (c.amount < 0 ? 'out' : 'in') }, (c.amount < 0 ? '− ' : '+ ') + fmt(Math.abs(c.amount))),
          h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Supprimer ce versement',
            onclick: function () { if (window.confirm('Supprimer ce versement ?')) { S.removeById(g.contributions, c.id); save(); render(); } } }, '✕')
        ]));
      });

      function contribute(sign) {
        try {
          var v = S.toAmount(amountIn.value);
          if (!(v > 0)) throw new Error('Saisissez un montant supérieur à 0.');
          if (sign < 0 && v > p.saved) throw new Error('Vous ne pouvez pas retirer plus que le montant épargné (' + fmt(p.saved) + ').');
          S.addContribution(g, sign * v, dateIn.value);
          save(); render();
          flash(sign > 0 ? fmt(v) + ' ajoutés à « ' + g.name + ' ».' : fmt(v) + ' retirés de « ' + g.name + ' ».');
        } catch (e2) { err.textContent = e2.message; err.hidden = false; }
      }

      box.appendChild(h('article', { className: 'card goal' }, [
        h('div', { className: 'goal-head' }, [
          h('div', null, [h('h3', null, g.name), h('div', { className: 'plan-sub' }, 'Objectif ' + fmt(g.target) + (g.deadline ? ' · avant le ' + shortDate(g.deadline) : ''))]),
          h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Supprimer l\'objectif ' + g.name,
            onclick: function () { if (window.confirm('Supprimer l\'objectif « ' + g.name + ' » et son historique ?')) { S.removeById(a.goals, g.id); save(); render(); } } }, '✕')
        ]),
        h('div', { className: 'meter green' }, h('span', { style: 'width:' + p.pct + '%' })),
        h('div', { className: 'goal-figs' }, [h('span', null, ['Épargné ', h('b', null, fmt(p.saved))]), h('span', null, [h('b', null, p.pct + ' %')]), h('span', null, ['Reste ', h('b', null, fmt(p.remaining))])]),
        h('div', { className: 'goal-tip ' + tipCls }, tipText),
        err,
        h('div', { className: 'contrib-form' }, [amountIn, dateIn,
          h('button', { type: 'button', className: 'btn small', onclick: function () { contribute(1); } }, '+ Ajouter')]),
        h('details', null, [
          h('summary', null, 'Historique (' + g.contributions.length + ') et retrait'),
          g.contributions.length ? hist : h('p', { className: 'empty' }, 'Aucun versement.'),
          h('button', { type: 'button', className: 'btn danger small', style: 'margin-top:8px',
            onclick: function () { contribute(-1); } }, 'Retirer le montant saisi')
        ])
      ]));
    });
  }

  // ---------- Investissements ----------

  Object.keys(S.FREQUENCIES).forEach(function (k) {
    $('plan-frequency').appendChild(h('option', { value: k }, S.FREQUENCIES[k].label));
  });
  $('plan-frequency').value = 'mensuel';

  $('plan-form').addEventListener('submit', function (e) {
    e.preventDefault();
    try {
      var p = S.addPlan(acc(), {
        name: $('plan-name').value, amount: $('plan-amount').value, frequency: $('plan-frequency').value,
        start: $('plan-start').value, end: $('plan-end').value, note: $('plan-note').value
      });
      formError(this, null);
      save();
      this.reset(); $('plan-frequency').value = 'mensuel'; $('plan-start').value = today();
      render();
      flash('Versement programmé : ' + fmt(p.amount) + ', ' + S.FREQUENCIES[p.frequency].label.toLowerCase() + '.');
    } catch (err) { formError(this, err.message); }
  });

  $('export-ics').addEventListener('click', function () {
    var a = acc();
    if (!a.plans.length) { flash('Programmez d\'abord un versement.'); return; }
    download('nn-suivi-' + slug(a.name) + '-versements.ics', S.toICS(a, today(), 12), 'text/calendar;charset=utf-8');
  });

  function renderPlans() {
    var a = acc(), t = today();
    if (!$('plan-start').value) $('plan-start').value = t;
    var box = clear($('plan-list'));
    if (!a.plans.length) {
      box.appendChild(h('div', { className: 'card' }, [
        h('h2', null, 'Aucun versement programmé'),
        h('p', { className: 'empty' }, 'Choisissez un montant que vous pouvez tenir dans la durée et une date juste après votre revenu (par exemple le 5 de chaque mois).')
      ]));
    }
    a.plans.forEach(function (plan) {
      var st = S.planStatus(plan, t);
      var freq = S.FREQUENCIES[plan.frequency].label.toLowerCase();

      var dueList = h('ul', { className: 'list' });
      st.overdue.forEach(function (d) { dueList.appendChild(dueItem({ plan: plan, date: d, overdue: true })); });
      S.schedule(plan, S.addDays(t, 1), null, 3).forEach(function (d) { dueList.appendChild(dueItem({ plan: plan, date: d, overdue: false })); });
      if (!dueList.firstChild) dueList.appendChild(h('li', null, h('p', { className: 'empty' }, st.ended ? 'Ce placement est terminé.' : 'Aucune échéance.')));

      var hist = h('ul', { className: 'list' });
      plan.payments.slice().sort(function (x, y) { return x.due < y.due ? 1 : -1; }).forEach(function (pay) {
        hist.appendChild(h('li', null, [
          h('div', { className: 'li-main' }, [h('div', null, 'Échéance du ' + shortDate(pay.due)),
            h('div', { className: 'li-sub' }, 'versé le ' + shortDate(pay.paidOn))]),
          h('span', { className: 'amount in' }, fmt(pay.amount)),
          h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Annuler ce versement',
            onclick: function () { if (window.confirm('Annuler le versement du ' + shortDate(pay.due) + ' ?')) { S.markPaid(plan, pay.due); save(); render(); } } }, '✕')
        ]));
      });

      var rate = h('input', { type: 'number', min: '0', max: '50', step: '0.5', value: '5', 'aria-label': 'Rendement annuel estimé en %' });
      var years = h('select', { 'aria-label': 'Durée de la projection' }, [1, 3, 5, 10, 20].map(function (y) {
        return h('option', { value: String(y) }, y + ' an' + (y > 1 ? 's' : ''));
      }));
      years.value = '5';
      var out = h('div', { className: 'projection-out' });
      function project() {
        var r = parseFloat(String(rate.value).replace(',', '.')) || 0;
        var pr = S.projectPlan(plan, Number(years.value), r);
        clear(out).appendChild(h('span', null, ['Versé : ' + fmt(pr.paid) + ' → valeur estimée ', h('b', null, fmt(pr.value)),
          ' (dont ' + fmt(pr.gain) + ' de gains).']));
      }
      rate.addEventListener('input', project); years.addEventListener('change', project);
      project();

      box.appendChild(h('article', { className: 'card plan' }, [
        h('div', { className: 'goal-head' }, [
          h('div', null, [h('h3', null, plan.name),
            h('div', { className: 'plan-sub' }, fmt(plan.amount) + ' · ' + freq + ' · depuis le ' + shortDate(plan.start) +
              (plan.end ? ' · jusqu\'au ' + shortDate(plan.end) : '') + (plan.note ? ' · ' + plan.note : ''))]),
          h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Supprimer le placement ' + plan.name,
            onclick: function () { if (window.confirm('Supprimer « ' + plan.name + ' » et tout son historique de versements ?')) { S.removeById(a.plans, plan.id); save(); render(); } } }, '✕')
        ]),
        h('div', { className: 'plan-meta' }, [
          h('div', null, [h('span', null, 'Prochain versement'), h('b', null, st.next ? shortDate(st.next) : '—')]),
          h('div', null, [h('span', null, 'Total investi'), h('b', null, fmt(st.invested))]),
          h('div', null, [h('span', null, 'Par an'), h('b', null, fmt(st.perYear))])
        ]),
        st.overdue.length ? h('div', { className: 'goal-tip late' }, st.overdue.length + (st.overdue.length > 1 ? ' versements en attente.' : ' versement en attente.') + ' Cochez « Fait » une fois versé.') : null,
        dueList,
        h('details', null, [h('summary', null, 'Historique (' + plan.payments.length + ')'),
          plan.payments.length ? hist : h('p', { className: 'empty' }, 'Aucun versement enregistré.')]),
        h('details', null, [h('summary', null, 'Projection'),
          h('div', { className: 'projection', style: 'margin-top:8px' }, ['Rendement estimé', rate, '% par an sur', years]),
          out,
          h('p', { className: 'hint', style: 'margin-top:6px' }, 'Estimation indicative avec un rendement constant ; un rendement réel varie et n\'est jamais garanti.')])
      ]));
    });
  }

  // ---------- Conseils ----------

  function renderAdvice() {
    var list = clear($('advice-list'));
    var order = ['alerte', 'attention', 'bravo', 'info'];
    S.advice(acc(), today()).sort(function (x, y) { return order.indexOf(x.level) - order.indexOf(y.level); })
      .forEach(function (x) { list.appendChild(h('li', { className: x.level }, x.text)); });
    var tips = $('tips');
    if (!tips.firstChild) {
      S.TIPS.forEach(function (tip) { tips.appendChild(h('div', { className: 'tip' }, [h('h3', null, tip.t), h('p', null, tip.d)])); });
    }
  }

  // ---------- Comptes ----------

  function renderAccounts() {
    $('acc-count').textContent = '(' + state.accounts.length + ' / ' + S.MAX_ACCOUNTS + ')';
    var full = state.accounts.length >= S.MAX_ACCOUNTS;
    $('acc-form').hidden = full;
    var err = $('acc-error');
    if (full) { err.textContent = 'Vous avez atteint le maximum de ' + S.MAX_ACCOUNTS + ' comptes.'; err.hidden = false; }
    else if (err.textContent.indexOf('maximum') !== -1) err.hidden = true;

    var list = clear($('acc-list'));
    state.accounts.forEach(function (a) {
      var active = a.id === state.activeId;
      var s = S.monthSummary(a, S.monthKey(today()));
      list.appendChild(h('li', null, [
        h('i', { className: 'dot', style: 'background:' + a.color }),
        h('div', { className: 'li-main' }, [
          h('div', { className: 'acc-name' }, a.name),
          h('div', { className: 'li-sub' }, active ? h('span', { className: 'acc-active' }, 'Compte affiché')
            : 'Dépenses du mois : ' + fmt(s.expense))
        ]),
        h('div', { className: 'acc-actions' }, [
          active ? null : h('button', { type: 'button', className: 'btn small', onclick: function () {
            state.activeId = a.id; save(); show('accueil'); flash('Compte affiché : ' + a.name);
          } }, 'Ouvrir'),
          h('button', { type: 'button', className: 'btn ghost small', onclick: function () {
            var n = window.prompt('Nouveau nom du compte :', a.name);
            if (n && n.trim()) { a.name = n.trim().slice(0, 40); save(); render(); }
          } }, 'Renommer'),
          state.accounts.length > 1 ? h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Supprimer le compte ' + a.name, onclick: function () {
            if (!window.confirm('Supprimer le compte « ' + a.name + ' » et toutes ses données ? Cette action est définitive.')) return;
            S.removeAccount(state, a.id); save(); render(); flash('Compte supprimé.');
          } }, '✕') : null
        ])
      ]));
    });
  }

  $('acc-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('acc-error');
    try {
      var name = $('acc-name').value.trim();
      if (!name) throw new Error('Donnez un nom au compte (ex. : le prénom de la personne).');
      var a = S.addAccount(state, name.slice(0, 40));
      err.hidden = true;
      $('acc-name').value = '';
      save(); render();
      flash('Compte « ' + a.name + ' » créé. Sélectionnez-le en haut de l\'écran pour le remplir.');
    } catch (e2) { err.textContent = e2.message; err.hidden = false; }
  });

  $('backup-export').addEventListener('click', function () {
    download('nn-suivi-sauvegarde-' + today() + '.json', JSON.stringify(state, null, 2), 'application/json');
  });

  $('backup-import').addEventListener('change', function () {
    var file = this.files && this.files[0];
    var input = this;
    var err = $('backup-error');
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var st = null;
      try { st = S.normalizeState(JSON.parse(reader.result)); } catch (e) { st = null; }
      input.value = '';
      if (!st) { err.textContent = 'Ce fichier n\'est pas une sauvegarde NN Suivi valide.'; err.hidden = false; return; }
      if (!window.confirm('Remplacer toutes les données actuelles par cette sauvegarde (' + st.accounts.length + ' compte' + (st.accounts.length > 1 ? 's' : '') + ') ?')) return;
      err.hidden = true;
      state = st; save(); show('accueil'); flash('Sauvegarde restaurée.');
    };
    reader.readAsText(file);
  });

  $('reset-all').addEventListener('click', function () {
    if (!window.confirm('Effacer définitivement tous les comptes et toutes les données de NN Suivi sur cet appareil ?')) return;
    if (!window.confirm('Dernière confirmation : tout sera perdu. Continuer ?')) return;
    state = S.createState('Mon compte'); save(); show('accueil'); flash('Toutes les données ont été effacées.');
  });

  // ---------- Démarrage ----------

  $('year').textContent = new Date().getFullYear();
  $('tx-date').value = today();
  $('plan-start').value = today();
  setTxType('depense');
  $('storage-warning').hidden = storageOk;
  var start = (window.location.hash || '').replace('#', '');
  show(document.getElementById('view-' + start) ? start : 'accueil');
})();
