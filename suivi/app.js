/* N&N Suivi — interface. Écrit sans syntaxe récente pour fonctionner
   aussi sur les navigateurs de téléphone plus anciens. */
(function () {
  'use strict';

  var S = window.Suivi, L = window.SuiviLock, U = window.UI;
  var $ = U.$, qsa = U.qsa, h = U.h, clear = U.clear, today = U.today,
    monthLabel = U.monthLabel, shortDate = U.shortDate, openForm = U.openForm;
  var fmt = S.fmt;

  var STORAGE_KEY = 'nn-suivi-v1';
  var BACKUP_KEY = 'nn-suivi-last-backup';
  var ICONS = {
    'Alimentation': '🛒', 'Logement': '🏠', 'Transport': '🚕', 'Factures (eau, électricité, internet)': '💡',
    'Communication': '📱', 'Santé': '💊', 'Éducation': '🎓', 'Famille & dons': '🤝', 'Habillement': '👕',
    'Loisirs & sorties': '🎉', 'Remboursement de dette': '💳', 'Frais bancaires / mobile money': '🏦',
    'Salaire': '💼', 'Activité / commerce': '🏪', 'Prime': '⭐', 'Transfert reçu': '📩', 'Loyer perçu': '🔑',
    'Gain d\'investissement': '📈', 'Autre': '•'
  };
  var WALLET_ICONS = { especes: '💵', mobile: '📱', banque: '🏦', autre: '👛' };
  var GOAL_IDEAS = ['Épargne de précaution', 'Rentrée scolaire', 'Fêtes de fin d\'année', 'Terrain / maison', 'Tontine', 'Projet commercial'];

  function icon(c) { return ICONS[c] || '•'; }
  function relDays(iso) {
    var n = S.daysBetween(today(), iso);
    if (n === 0) return 'aujourd\'hui';
    if (n === 1) return 'demain';
    if (n === -1) return 'hier';
    return n > 0 ? 'dans ' + n + ' jours' : 'il y a ' + (-n) + ' jours';
  }
  function datePill(iso, late) {
    var p = iso.split('-');
    var mois = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    return h('span', { className: 'date-pill' + (late ? ' late' : '') }, [h('b', null, String(Number(p[2]))), mois[Number(p[1]) - 1]]);
  }
  function plural(n, word) { return n + ' ' + word + (n > 1 ? 's' : ''); }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'compte'; }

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
  function getLS(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function setLS(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* rien */ } }

  var state = load();
  var ui = { view: 'accueil', month: S.monthKey(today()), txType: 'depense', range: 6 };
  function acc() { return S.getAccount(state); }

  var flashTimer = null;
  function flash(msg) {
    var el = $('flash');
    el.textContent = msg; el.hidden = false;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { el.hidden = true; }, 2800);
  }
  function formError(form, msg) {
    var el = form.querySelector('.error');
    if (!el) return;
    el.textContent = msg || ''; el.hidden = !msg;
  }
  /** Exécute une modification, enregistre et rafraîchit ; affiche l'erreur éventuelle. */
  function commit(fn, msg) {
    fn(); save(); render();
    if (msg) flash(msg);
  }

  /** Crée les opérations automatiques arrivées à échéance, sur tous les comptes. */
  function runRecurring() {
    var t = today(), created = 0;
    state.accounts.forEach(function (a) { created += S.applyRecurring(a, t).length; });
    if (created) { save(); flash(plural(created, 'opération automatique') + ' ajoutée' + (created > 1 ? 's' : '') + '.'); }
    return created;
  }

  // ---------- Listes d'options ----------

  function walletOptions(a) {
    return a.wallets.map(function (w) { return { value: w.id, label: (WALLET_ICONS[w.kind] || '') + ' ' + w.name }; });
  }
  function walletName(a, id) { var w = S.findById(a.wallets, id); return w ? w.name : '—'; }
  function categoryOptions(type) {
    return (type === 'revenu' ? S.INCOME_CATEGORIES : S.EXPENSE_CATEGORIES).map(function (c) { return { value: c, label: icon(c) + ' ' + c }; });
  }
  function freqOptions() {
    return Object.keys(S.FREQUENCIES).map(function (k) { return { value: k, label: S.FREQUENCIES[k].label }; });
  }
  var TYPE_OPTIONS = [{ value: 'depense', label: 'Dépense' }, { value: 'revenu', label: 'Revenu' }];
  function fillSelect(sel, options, value) {
    clear(sel);
    options.forEach(function (o) { sel.appendChild(h('option', { value: o.value }, o.label)); });
    if (value !== undefined && value !== null) sel.value = value;
  }

  // ---------- Navigation ----------

  function show(view, anchor) {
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
    var target = anchor && $(anchor);
    if (target && target.scrollIntoView) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }

  qsa('.tab').forEach(function (t) { t.addEventListener('click', function () { show(t.getAttribute('data-view')); }); });
  qsa('[data-goto]').forEach(function (b) {
    b.addEventListener('click', function () { show(b.getAttribute('data-goto'), b.getAttribute('data-anchor')); });
  });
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
  qsa('[data-range]').forEach(function (b) {
    b.addEventListener('click', function () {
      ui.range = Number(b.getAttribute('data-range'));
      qsa('[data-range]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      renderDashboard();
    });
  });

  $('account-select').addEventListener('change', function () {
    state.activeId = this.value; save(); render();
    flash('Compte affiché : ' + acc().name);
  });
  $('modal-close').addEventListener('click', U.closeModal);
  $('modal').addEventListener('click', function (e) { if (e.target === this) U.closeModal(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && U.isModalOpen()) U.closeModal(); });

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (ui.view === 'accueil') renderChartOnly(); }, 150);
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
    state.accounts.forEach(function (a) { sel.appendChild(h('option', { value: a.id }, a.name)); });
    sel.value = state.activeId;
    $('account-dot').style.background = acc().color;
    var late = S.upcoming(acc(), today(), 0).filter(function (u) { return u.overdue; }).length;
    $('badge-late').hidden = !late;
    $('badge-late').textContent = late;
    $('lock-btn').hidden = !L.isEnabled();
    renderBackupReminder();
  }

  function renderBackupReminder() {
    var box = $('backup-reminder');
    var count = 0;
    state.accounts.forEach(function (a) { count += a.transactions.length; });
    var last = getLS(BACKUP_KEY);
    var days = last && S.isValidISO(last) ? S.daysBetween(last, today()) : null;
    if (count < 10 || (days !== null && days < 30)) { box.hidden = true; return; }
    clear(box).appendChild(document.createTextNode(days === null
      ? 'Vous n\'avez encore jamais sauvegardé vos données. '
      : 'Dernière sauvegarde il y a ' + days + ' jours. '));
    box.appendChild(h('button', { type: 'button', className: 'link-btn inline', onclick: function () { show('comptes'); exportBackup(); } }, 'Sauvegarder maintenant'));
    box.hidden = false;
  }

  function renderChartOnly() {
    var data = S.monthHistory(acc(), S.monthKey(today()), ui.range);
    U.renderChart($('chart'), $('chart-tip'), data, ui.month);
    U.renderChartTable($('chart-table'), data);
  }

  function renderDashboard() {
    var a = acc(), t = today();
    var s = S.monthSummary(a, ui.month);
    $('dash-month').textContent = monthLabel(ui.month);
    $('dash-rest').textContent = fmt(s.rest);
    $('dash-rest').className = 'big' + (s.rest < 0 ? ' neg' : '');
    renderCarry(a, s);
    $('dash-income').textContent = fmt(s.income);
    $('dash-expense').textContent = fmt(s.expense);
    $('dash-saved').textContent = fmt(s.saved);
    $('dash-rate').textContent = s.income ? s.savingsRate + ' %' : '—';
    $('dash-rate').className = s.income ? (s.savingsRate >= 20 ? 'good' : s.savingsRate < 10 ? 'bad' : '') : '';

    // Moyens de paiement
    var wl = clear($('dash-wallets'));
    var balances = S.walletBalances(a);
    balances.forEach(function (b) {
      wl.appendChild(h('li', null, [
        h('span', { className: 'cat-icon', 'aria-hidden': 'true' }, WALLET_ICONS[b.wallet.kind] || '👛'),
        h('div', { className: 'li-main' }, h('div', { className: 'li-title' }, b.wallet.name)),
        h('span', { className: 'amount' + (b.balance < 0 ? ' neg' : '') }, fmt(b.balance))
      ]));
    });
    var cash = 0; balances.forEach(function (b) { cash += b.balance; });
    wl.appendChild(h('li', { className: 'li-total' }, [h('div', { className: 'li-main' }, 'Total disponible'), h('span', { className: 'amount' }, fmt(cash))]));

    // Prochains versements
    var up = clear($('dash-upcoming'));
    var items = S.upcoming(a, t, 45).slice(0, 5);
    if (!items.length) {
      up.appendChild(h('li', null, h('p', { className: 'empty' }, a.plans.length
        ? 'Aucun versement prévu dans les 45 prochains jours.'
        : 'Aucun investissement programmé pour le moment.')));
    }
    items.forEach(function (u) { up.appendChild(dueItem(u)); });

    renderChartOnly();

    // Catégories
    var cats = clear($('dash-cats'));
    if (!s.categories.length) cats.appendChild(h('p', { className: 'empty' }, 'Aucune dépense enregistrée ce mois-ci.'));
    var max = 0;
    s.categories.forEach(function (c) { max = Math.max(max, c.amount, c.budget); });
    s.categories.forEach(function (c) {
      var ref = c.budget || max;
      var pct = ref ? Math.min(100, (c.amount / ref) * 100) : 0;
      var cls = c.budget ? (c.over ? 'over' : c.amount >= c.budget * 0.8 ? 'warn' : 'green') : '';
      cats.appendChild(h('div', { className: 'cat' }, [
        h('div', { className: 'cat-head' }, [h('span', null, icon(c.category) + ' ' + c.category), h('b', null, fmt(c.amount))]),
        h('div', { className: 'meter ' + cls }, h('span', { style: 'width:' + pct + '%' })),
        c.budget ? h('div', { className: 'cat-sub' + (c.over ? ' over' : '') },
          c.over ? 'Budget de ' + fmt(c.budget) + ' dépassé de ' + fmt(c.amount - c.budget)
            : 'Budget ' + fmt(c.budget) + ' · reste ' + fmt(c.budget - c.amount)) : null
      ]));
    });

    // Objectifs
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

    // Conseils
    var adv = sortAdvice(S.advice(a, t));
    var box = clear($('dash-advice'));
    var tip = S.TIPS[(new Date().getDate()) % S.TIPS.length];
    var list = h('ul', { className: 'advice' });
    adv.slice(0, 2).forEach(function (x) { list.appendChild(h('li', { className: x.level }, x.text)); });
    box.appendChild(list);
    box.appendChild(h('div', { className: 'tip', style: 'margin-top:10px' }, [h('h3', null, 'Astuce : ' + tip.t), h('p', null, tip.d)]));

    // Patrimoine
    var tot = S.totals(a);
    $('tot-cash').textContent = fmt(tot.cash);
    $('tot-saved').textContent = fmt(tot.saved);
    $('tot-invest').textContent = fmt(tot.investValue);
    $('tot-all').textContent = fmt(tot.total);
    $('tot-gain').textContent = tot.invested
      ? 'Placements : ' + fmt(tot.invested) + ' versés, ' + (tot.investGain >= 0 ? 'gain de ' : 'perte de ') + fmt(Math.abs(tot.investGain)) + '.'
      : '';
  }

  // ---------- Report du reste sur le mois suivant ----------

  function monthName(m) { return monthLabel(m).split(' ')[0]; }
  function deMois(m) { var n = monthName(m); return (/^[aeiouyéèh]/i.test(n) ? 'd\'' : 'de ') + n; }

  function renderCarry(a, s) {
    $('dash-rest-detail').textContent = s.carriedIn
      ? 'report ' + deMois(S.previousMonth(s.month)) + ' + revenus − dépenses − épargne et investissements' + (s.carriedOut ? ' − report' : '')
      : 'revenus − dépenses − épargne et investissements du mois' + (s.carriedOut ? ' − report' : '');
    var box = clear($('dash-carry'));
    var next = S.nextMonth(s.month);
    var canCarry = s.month <= S.monthKey(today());
    if (s.carriedIn) {
      box.appendChild(h('div', { className: 'carry-line' }, '↘ ' + fmt(s.carriedIn) + ' reçus ' + deMois(S.previousMonth(s.month))));
    }
    if (s.carriedOut) {
      box.appendChild(h('div', { className: 'carry-line' }, [
        '↗ ' + fmt(s.carriedOut) + ' reportés sur ' + monthName(next) + ' ',
        h('button', { type: 'button', className: 'link-btn light inline', onclick: function () { carryDialog(s.month); } }, 'Modifier')
      ]));
    } else if (canCarry && s.available > 0) {
      box.appendChild(h('button', { type: 'button', className: 'btn light carry-btn', onclick: function () { carryDialog(s.month); } },
        'Reporter le reste sur ' + monthName(next) + ' →'));
    }
    box.hidden = !box.firstChild;
  }

  function carryDialog(month) {
    var a = acc();
    var existing = S.findCarryover(a, month);
    var max = S.carryableAmount(a, month);
    var next = S.nextMonth(month);
    openForm({
      title: 'Reporter le reste ' + deMois(month) + ' sur ' + monthName(next),
      fields: [
        { type: 'info', name: 'i', label: 'Reste ' + deMois(month) + ' : ' + fmt(max) + '. Le montant reporté s\'ajoute au reste disponible ' + deMois(next) +
          '. L\'argent ne change pas de place : vos soldes (espèces, mobile money…) restent les mêmes. Le report se fait toujours vers le mois suivant, jamais vers un mois passé.' },
        { name: 'amount', label: 'Montant à reporter', type: 'amount', value: existing ? Math.min(existing.amount, max) || existing.amount : max,
          hint: 'Tout le reste par défaut. Vous pouvez reporter seulement une partie.' }
      ],
      submit: existing ? 'Enregistrer' : 'Reporter',
      onSubmit: function (v) {
        var c = S.carryOver(a, month, v.amount, today());
        save(); render();
        flash(fmt(c.amount) + ' reportés sur ' + monthName(next) + '.');
      },
      danger: existing ? { label: 'Annuler le report', onClick: function () {
        try { S.cancelCarryover(a, month); }
        catch (e) { window.alert(e.message); return false; }
        save(); render(); flash('Report annulé.');
      } } : null
    });
  }

  function sortAdvice(list) {
    var order = ['alerte', 'attention', 'bravo', 'info'];
    return list.sort(function (x, y) { return order.indexOf(x.level) - order.indexOf(y.level); });
  }

  // ---------- Versements d'investissement ----------

  /** Ligne d'échéance avec bouton « Fait » (ouvre la saisie du montant réel). */
  function dueItem(u) {
    var pay = S.findPayment(u.plan, u.date);
    var late = u.overdue && !pay;
    return h('li', null, [
      datePill(u.date, late),
      h('div', { className: 'li-main' }, [
        h('div', { className: 'li-title' }, u.plan.name),
        h('div', { className: 'li-sub' + (late ? ' late' : '') },
          pay ? fmt(pay.amount) + ' versés le ' + shortDate(pay.paidOn)
            : fmt(u.plan.amount) + ' · ' + (late ? 'en attente depuis le ' + shortDate(u.date) : relDays(u.date)))
      ]),
      h('button', {
        type: 'button', className: 'check-btn' + (pay ? ' done' : ''),
        'aria-label': (pay ? 'Modifier le versement du ' : 'Noter le versement du ') + shortDate(u.date),
        onclick: function () { paymentDialog(u.plan, u.date); }
      }, pay ? '✓ Fait' : 'Fait')
    ]);
  }

  function paymentDialog(plan, due) {
    var a = acc(), pay = S.findPayment(plan, due);
    openForm({
      title: (pay ? 'Versement du ' : 'Noter le versement du ') + shortDate(due),
      fields: [
        { type: 'info', name: 'i', label: plan.name + ' · montant prévu : ' + fmt(plan.amount) },
        { name: 'amount', label: 'Montant réellement versé', type: 'amount', value: pay ? pay.amount : plan.amount },
        { name: 'paidOn', label: 'Date du versement', type: 'date', value: pay ? pay.paidOn : today(), half: true },
        { name: 'walletId', label: 'Payé avec', type: 'select', options: walletOptions(a), value: pay && S.findById(a.wallets, pay.walletId) ? pay.walletId : a.wallets[0].id, half: true }
      ],
      submit: pay ? 'Enregistrer' : 'Valider le versement',
      onSubmit: function (v) {
        S.recordPayment(plan, due, { amount: v.amount, paidOn: v.paidOn, walletId: v.walletId });
        save(); render();
        flash('Versement enregistré : ' + fmt(S.toAmount(v.amount)) + '.');
      },
      danger: pay ? { label: 'Annuler ce versement', onClick: function () {
        if (!window.confirm('Annuler le versement du ' + shortDate(due) + ' ?')) return false;
        commit(function () { S.cancelPayment(plan, due); }, 'Versement annulé.');
      } } : null
    });
  }

  // ---------- Opérations ----------

  function setTxType(type) {
    ui.txType = type;
    qsa('#tx-form .seg-btn').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-type') === type)); });
    fillSelect($('tx-category'), categoryOptions(type));
    $('tx-wallet-label').textContent = type === 'revenu' ? 'Reçu sur' : 'Payé avec';
  }
  qsa('#tx-form .seg-btn').forEach(function (b) { b.addEventListener('click', function () { setTxType(b.getAttribute('data-type')); }); });
  fillSelect($('tx-repeat-freq'), freqOptions(), 'mensuel');
  $('tx-repeat').addEventListener('change', function () { $('tx-repeat-box').hidden = !this.checked; });

  $('tx-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var a = acc();
    try {
      var data = {
        type: ui.txType, amount: $('tx-amount').value, category: $('tx-category').value,
        date: $('tx-date').value, note: $('tx-note').value, walletId: $('tx-wallet').value
      };
      var repeat = $('tx-repeat').checked;
      var tx = S.addTransaction(a, data);
      if (repeat) {
        data.frequency = $('tx-repeat-freq').value;
        data.start = tx.date;
        var rec = S.addRecurring(a, data, tx.date);
        tx.recurringId = rec.id;
        runRecurring();
      }
      formError(this, null);
      save();
      ui.month = S.monthKey(tx.date);
      $('tx-amount').value = ''; $('tx-note').value = '';
      $('tx-repeat').checked = false; $('tx-repeat-box').hidden = true;
      render();
      flash((tx.type === 'revenu' ? 'Revenu' : 'Dépense') + ' de ' + fmt(tx.amount) + ' enregistré' + (tx.type === 'revenu' ? '' : 'e') +
        (repeat ? ', et répété automatiquement.' : '.'));
      $('tx-amount').focus();
    } catch (err) { formError(this, err.message); }
  });

  $('tx-filter').addEventListener('change', function () { renderOperations(); });

  function txDialog(tx) {
    var a = acc();
    openForm({
      title: 'Modifier l\'opération',
      fields: [
        tx.recurringId ? { type: 'info', name: 'i', label: 'Créée par une opération automatique : la modifier ici ne change que celle-ci.' } : null,
        { name: 'type', label: 'Type', type: 'select', options: TYPE_OPTIONS, value: tx.type, half: true },
        { name: 'amount', label: 'Montant', type: 'amount', value: tx.amount, half: true },
        { name: 'category', label: 'Catégorie', type: 'select', options: categoryOptions(tx.type), value: tx.category },
        { name: 'date', label: 'Date', type: 'date', value: tx.date, half: true },
        { name: 'walletId', label: 'Moyen de paiement', type: 'select', options: walletOptions(a), value: tx.walletId, half: true },
        { name: 'note', label: 'Note', type: 'text', value: tx.note, optional: true }
      ].filter(Boolean),
      onChange: function (name, v, api) {
        if (name === 'type') api.setOptions('category', categoryOptions(v.type));
      },
      onSubmit: function (v) {
        S.updateTransaction(a, tx.id, v);
        save(); ui.month = S.monthKey(v.date); render();
        flash('Opération modifiée.');
      },
      danger: { label: 'Supprimer', onClick: function () {
        if (!window.confirm('Supprimer cette opération de ' + fmt(tx.amount) + ' ?')) return false;
        commit(function () { S.removeById(a.transactions, tx.id); }, 'Opération supprimée.');
      } }
    });
  }

  function recurringDialog(rec) {
    var a = acc();
    var r = rec || { type: 'depense', amount: '', category: S.EXPENSE_CATEGORIES[1], walletId: a.wallets[0].id, frequency: 'mensuel', start: today(), end: '', note: '' };
    openForm({
      title: rec ? 'Modifier l\'opération automatique' : 'Nouvelle opération automatique',
      fields: [
        { name: 'type', label: 'Type', type: 'select', options: TYPE_OPTIONS, value: r.type, half: true },
        { name: 'amount', label: 'Montant', type: 'amount', value: r.amount, half: true },
        { name: 'category', label: 'Catégorie', type: 'select', options: categoryOptions(r.type), value: r.category },
        { name: 'note', label: 'Libellé', type: 'text', value: r.note, optional: true, placeholder: 'Ex. : salaire, loyer, abonnement internet' },
        { name: 'frequency', label: 'Fréquence', type: 'select', options: freqOptions(), value: r.frequency, half: true },
        { name: 'walletId', label: 'Moyen de paiement', type: 'select', options: walletOptions(a), value: r.walletId, half: true },
        { name: 'start', label: rec ? 'Date de référence' : 'Première opération le', type: 'date', value: r.start, half: true,
          hint: rec ? null : 'Si la date est passée, les opérations manquantes depuis cette date seront ajoutées.' },
        { name: 'end', label: 'Jusqu\'au', type: 'date', value: r.end, optional: true, half: true }
      ],
      onChange: function (name, v, api) {
        if (name === 'type') api.setOptions('category', categoryOptions(v.type));
      },
      onSubmit: function (v) {
        if (rec) S.updateRecurring(a, rec.id, v); else S.addRecurring(a, v);
        save();
        var n = runRecurring();
        render();
        if (!n) flash(rec ? 'Opération automatique modifiée.' : 'Opération automatique créée.');
      },
      danger: rec ? { label: 'Arrêter', onClick: function () {
        if (!window.confirm('Arrêter cette opération automatique ? Les opérations déjà créées sont conservées.')) return false;
        commit(function () { S.removeById(a.recurring, rec.id); }, 'Opération automatique arrêtée.');
      } } : null
    });
  }
  $('rec-add').addEventListener('click', function () { recurringDialog(null); });

  function renderOperations() {
    var a = acc();
    if (!$('tx-date').value) $('tx-date').value = today();
    var curWallet = $('tx-wallet').value;
    fillSelect($('tx-wallet'), walletOptions(a), S.findById(a.wallets, curWallet) ? curWallet : a.wallets[0].id);
    $('tx-month').textContent = monthLabel(ui.month);
    var s = S.monthSummary(a, ui.month);
    $('tx-totals').textContent = (s.carriedIn ? 'Report reçu ' + fmt(s.carriedIn) + ' · ' : '') + 'Revenus ' + fmt(s.income) + ' · Dépenses ' + fmt(s.expense) +
      (s.carriedOut ? ' · Reporté ' + fmt(s.carriedOut) : '');

    var filter = $('tx-filter').value;
    var list = clear($('tx-list'));
    var txs = S.sortByDateDesc(a.transactions).filter(function (t) {
      return S.monthKey(t.date) === ui.month && (filter === 'all' || t.type === filter);
    });
    if (!txs.length) list.appendChild(h('li', null, h('p', { className: 'empty' }, 'Aucune opération pour ce mois.')));
    txs.forEach(function (t) {
      var inc = t.type === 'revenu';
      list.appendChild(h('li', { className: 'tappable', onclick: function () { txDialog(t); } }, [
        h('span', { className: 'cat-icon' + (inc ? ' in' : ''), 'aria-hidden': 'true' }, icon(t.category)),
        h('div', { className: 'li-main' }, [
          h('div', { className: 'li-title' }, (t.recurringId ? '↻ ' : '') + (t.note || t.category)),
          h('div', { className: 'li-sub' }, shortDate(t.date) + ' · ' + walletName(a, t.walletId) + (t.note ? ' · ' + t.category : ''))
        ]),
        h('span', { className: 'amount ' + (inc ? 'in' : 'out') }, (inc ? '+ ' : '− ') + fmt(t.amount)),
        h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Modifier cette opération', title: 'Modifier',
          onclick: function (e) { e.stopPropagation(); txDialog(t); } }, '✎')
      ]));
    });

    var rl = clear($('rec-list'));
    if (!a.recurring.length) rl.appendChild(h('li', null, h('p', { className: 'empty' }, 'Aucune opération automatique. Exemple : votre salaire chaque mois, le loyer, l\'abonnement internet.')));
    a.recurring.forEach(function (r) {
      var next = S.recurringNext(r, today());
      var inc = r.type === 'revenu';
      rl.appendChild(h('li', { className: 'tappable', onclick: function () { recurringDialog(r); } }, [
        h('span', { className: 'cat-icon' + (inc ? ' in' : ''), 'aria-hidden': 'true' }, icon(r.category)),
        h('div', { className: 'li-main' }, [
          h('div', { className: 'li-title' }, r.note || r.category),
          h('div', { className: 'li-sub' }, S.FREQUENCIES[r.frequency].label + ' · ' + walletName(a, r.walletId) + ' · ' +
            (next ? 'prochaine le ' + shortDate(next) : 'terminée'))
        ]),
        h('span', { className: 'amount ' + (inc ? 'in' : 'out') }, (inc ? '+ ' : '− ') + fmt(r.amount)),
        h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Modifier', title: 'Modifier',
          onclick: function (e) { e.stopPropagation(); recurringDialog(r); } }, '✎')
      ]));
    });

    var form = clear($('budget-form'));
    S.EXPENSE_CATEGORIES.forEach(function (c, i) {
      var id = 'budget-' + i;
      form.appendChild(h('div', null, [
        h('label', { 'for': id }, icon(c) + ' ' + c),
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
    U.download('nn-suivi-' + slug(a.name) + '-operations.csv', '﻿' + S.toCSV(a), 'text/csv;charset=utf-8');
  });

  // ---------- Transferts & moyens de paiement ----------

  function transferDialog() {
    var a = acc();
    if (a.wallets.length < 2) { flash('Ajoutez d\'abord un deuxième moyen de paiement.'); show('comptes', 'wallets-card'); return; }
    openForm({
      title: 'Transfert entre moyens de paiement',
      fields: [
        { type: 'info', name: 'i', label: 'Retrait mobile money, dépôt à la banque… Un transfert n\'est ni une dépense ni un revenu.' },
        { name: 'from', label: 'De', type: 'select', options: walletOptions(a), value: a.wallets[0].id, half: true },
        { name: 'to', label: 'Vers', type: 'select', options: walletOptions(a), value: a.wallets[1].id, half: true },
        { name: 'amount', label: 'Montant', type: 'amount', half: true },
        { name: 'fee', label: 'Frais', type: 'amount', optional: true, half: true, hint: 'Comptés en dépense' },
        { name: 'date', label: 'Date', type: 'date', value: today(), half: true },
        { name: 'note', label: 'Note', type: 'text', optional: true, half: true }
      ],
      submit: 'Transférer',
      onSubmit: function (v) {
        var tr = S.addTransfer(a, v);
        save(); render();
        flash('Transfert de ' + fmt(tr.amount) + ' enregistré.');
      }
    });
  }
  $('quick-transfer').addEventListener('click', transferDialog);
  $('wallet-transfer').addEventListener('click', transferDialog);

  function kindOptions() {
    return Object.keys(S.WALLET_KINDS).map(function (k) { return { value: k, label: WALLET_ICONS[k] + ' ' + S.WALLET_KINDS[k] }; });
  }

  function walletDialog(w) {
    var a = acc();
    openForm({
      title: w ? 'Modifier « ' + w.name + ' »' : 'Nouveau moyen de paiement',
      fields: [
        { name: 'name', label: 'Nom', type: 'text', value: w ? w.name : '', placeholder: 'Ex. : Orange Money, Wave, Ecobank' },
        { name: 'kind', label: 'Type', type: 'select', options: kindOptions(), value: w ? w.kind : 'mobile' },
        w ? null : { name: 'opening', label: 'Solde actuel', type: 'amount', allowNegative: true, optional: true }
      ].filter(Boolean),
      onSubmit: function (v) {
        if (w) S.updateWallet(a, w.id, v); else S.addWallet(a, v);
        save(); render();
        flash(w ? 'Moyen de paiement modifié.' : 'Moyen de paiement ajouté.');
      },
      danger: w ? { label: 'Supprimer', onClick: function () {
        try { S.removeWallet(a, w.id); }
        catch (e) { window.alert(e.message); return false; }
        save(); render(); flash('Moyen de paiement supprimé.');
      } } : null
    });
  }
  $('wallet-add').addEventListener('click', function () { walletDialog(null); });

  function balanceDialog(b) {
    var a = acc();
    openForm({
      title: 'Corriger le solde « ' + b.wallet.name + ' »',
      fields: [
        { type: 'info', name: 'i', label: 'Solde calculé par N&N Suivi : ' + fmt(b.balance) + '. Indiquez le montant réellement disponible (caisse comptée, solde affiché par le mobile money ou la banque).' },
        { name: 'balance', label: 'Solde réel aujourd\'hui', type: 'amount', allowNegative: true, value: b.balance }
      ],
      onSubmit: function (v) {
        S.setWalletBalance(a, b.wallet.id, v.balance);
        save(); render();
        flash('Solde corrigé.');
      }
    });
  }

  // ---------- Épargne ----------

  GOAL_IDEAS.forEach(function (idea) {
    $('goal-ideas').appendChild(h('button', { type: 'button', className: 'chip', onclick: function () { $('goal-name').value = idea; $('goal-target').focus(); } }, idea));
  });

  $('goal-form').addEventListener('submit', function (e) {
    e.preventDefault();
    try {
      var g = S.addGoal(acc(), { name: $('goal-name').value, target: $('goal-target').value,
        deadline: $('goal-deadline').value, initial: $('goal-initial').value }, today());
      formError(this, null);
      save(); this.reset(); render();
      flash('Objectif « ' + g.name + ' » créé.');
    } catch (err) { formError(this, err.message); }
  });

  function goalDialog(g) {
    var a = acc();
    openForm({
      title: 'Modifier l\'objectif',
      fields: [
        { name: 'name', label: 'Nom', type: 'text', value: g.name },
        { name: 'target', label: 'Montant visé', type: 'amount', value: g.target },
        { name: 'deadline', label: 'Date limite', type: 'date', value: g.deadline, optional: true }
      ],
      onSubmit: function (v) { S.updateGoal(a, g.id, v); save(); render(); flash('Objectif modifié.'); },
      danger: { label: 'Supprimer', onClick: function () {
        if (!window.confirm('Supprimer l\'objectif « ' + g.name + ' » et son historique ? Les sommes versées seront rendues au moyen de paiement d\'origine dans le calcul des soldes.')) return false;
        commit(function () { S.removeById(a.goals, g.id); }, 'Objectif supprimé.');
      } }
    });
  }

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
      else if (p.perMonth) tipText = 'Mettez de côté ' + fmt(p.perMonth) + ' par mois pendant ' + plural(p.monthsLeft, 'mois').replace('moiss', 'mois') + ' pour l\'atteindre le ' + shortDate(g.deadline) + '.';
      else tipText = 'Ajoutez une date limite pour savoir combien épargner chaque mois.';

      var amountIn = h('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', placeholder: 'Montant', 'aria-label': 'Montant' });
      var dateIn = h('input', { type: 'date', value: t, 'aria-label': 'Date' });
      var walletIn = h('select', { 'aria-label': 'Depuis le moyen de paiement' });
      fillSelect(walletIn, walletOptions(a), a.wallets[0].id);
      var err = h('p', { className: 'error', role: 'alert', hidden: true });

      var hist = h('ul', { className: 'list' });
      S.sortByDateDesc(g.contributions).forEach(function (c) {
        hist.appendChild(h('li', null, [
          h('div', { className: 'li-main' }, [h('div', null, c.opening ? 'Déjà épargné (avant N&N Suivi)' : shortDate(c.date)),
            c.opening ? null : h('div', { className: 'li-sub' }, (c.amount < 0 ? 'vers ' : 'depuis ') + walletName(a, c.walletId))]),
          h('span', { className: 'amount ' + (c.amount < 0 ? 'out' : 'in') }, (c.amount < 0 ? '− ' : '+ ') + fmt(Math.abs(c.amount))),
          h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Supprimer cette ligne',
            onclick: function () { if (window.confirm('Supprimer cette ligne ?')) commit(function () { S.removeById(g.contributions, c.id); }); } }, '✕')
        ]));
      });

      function contribute(sign) {
        try {
          var v = S.toAmount(amountIn.value);
          if (!(v > 0)) throw new Error('Saisissez un montant supérieur à 0.');
          if (sign < 0 && v > p.saved) throw new Error('Vous ne pouvez pas retirer plus que le montant épargné (' + fmt(p.saved) + ').');
          S.addContribution(g, sign * v, dateIn.value, walletIn.value);
          save(); render();
          flash(sign > 0 ? fmt(v) + ' ajoutés à « ' + g.name + ' ».' : fmt(v) + ' retirés de « ' + g.name + ' ».');
        } catch (e2) { err.textContent = e2.message; err.hidden = false; }
      }

      box.appendChild(h('article', { className: 'card goal' }, [
        h('div', { className: 'goal-head' }, [
          h('div', null, [h('h3', null, g.name), h('div', { className: 'plan-sub' }, 'Objectif ' + fmt(g.target) + (g.deadline ? ' · avant le ' + shortDate(g.deadline) : ''))]),
          h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Modifier l\'objectif ' + g.name, title: 'Modifier',
            onclick: function () { goalDialog(g); } }, '✎')
        ]),
        h('div', { className: 'meter green' }, h('span', { style: 'width:' + p.pct + '%' })),
        h('div', { className: 'goal-figs' }, [h('span', null, ['Épargné ', h('b', null, fmt(p.saved))]), h('span', null, [h('b', null, p.pct + ' %')]), h('span', null, ['Reste ', h('b', null, fmt(p.remaining))])]),
        h('div', { className: 'goal-tip ' + tipCls }, tipText),
        err,
        h('div', { className: 'contrib-form' }, [amountIn, dateIn, walletIn,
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

  fillSelect($('plan-frequency'), freqOptions(), 'mensuel');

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
    U.download('nn-suivi-' + slug(a.name) + '-versements.ics', S.toICS(a, today(), 12), 'text/calendar;charset=utf-8');
  });

  function planDialog(plan) {
    var a = acc();
    openForm({
      title: 'Modifier le placement',
      fields: [
        { name: 'name', label: 'Nom', type: 'text', value: plan.name },
        { name: 'amount', label: 'Montant de chaque versement', type: 'amount', value: plan.amount, half: true },
        { name: 'frequency', label: 'Fréquence', type: 'select', options: freqOptions(), value: plan.frequency, half: true },
        { name: 'start', label: 'Premier versement', type: 'date', value: plan.start, half: true },
        { name: 'end', label: 'Date de fin', type: 'date', value: plan.end, optional: true, half: true },
        { name: 'note', label: 'Note', type: 'text', value: plan.note, optional: true },
        { type: 'info', name: 'i', label: 'Les versements déjà notés restent dans l\'historique.' }
      ],
      onSubmit: function (v) { S.updatePlan(a, plan.id, v); save(); render(); flash('Placement modifié.'); },
      danger: { label: 'Supprimer', onClick: function () {
        if (!window.confirm('Supprimer « ' + plan.name + ' » et tout son historique de versements ?')) return false;
        commit(function () { S.removeById(a.plans, plan.id); }, 'Placement supprimé.');
      } }
    });
  }

  function valuationDialog(plan) {
    var cv = S.currentValue(plan);
    openForm({
      title: 'Valeur actuelle de « ' + plan.name + ' »',
      fields: [
        { type: 'info', name: 'i', label: 'Indiquez la valeur totale affichée sur votre relevé ou votre application (versements + gains ou pertes). Total versé à ce jour : ' + fmt(cv.invested) + '.' },
        { name: 'value', label: 'Valeur actuelle', type: 'amount', value: cv.value, half: true },
        { name: 'date', label: 'À la date du', type: 'date', value: today(), half: true }
      ],
      onSubmit: function (v) {
        S.addValuation(plan, v.date, v.value);
        save(); render();
        var n = S.currentValue(plan);
        flash('Valeur enregistrée : ' + (n.gain >= 0 ? 'gain de ' : 'perte de ') + fmt(Math.abs(n.gain)) + '.');
      }
    });
  }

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
        hist.appendChild(h('li', { className: 'tappable', onclick: function () { paymentDialog(plan, pay.due); } }, [
          h('div', { className: 'li-main' }, [h('div', null, 'Échéance du ' + shortDate(pay.due)),
            h('div', { className: 'li-sub' }, 'versé le ' + shortDate(pay.paidOn) + ' · ' + walletName(a, pay.walletId))]),
          h('span', { className: 'amount in' }, fmt(pay.amount)),
          h('span', { className: 'icon-btn del', 'aria-hidden': 'true' }, '✎')
        ]));
      });

      var vals = h('ul', { className: 'list' });
      S.sortByDateDesc(plan.valuations).forEach(function (v) {
        vals.appendChild(h('li', null, [
          h('div', { className: 'li-main' }, 'Relevé du ' + shortDate(v.date)),
          h('span', { className: 'amount' }, fmt(v.value)),
          h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Supprimer ce relevé',
            onclick: function () { if (window.confirm('Supprimer ce relevé ?')) commit(function () { S.removeById(plan.valuations, v.id); }); } }, '✕')
        ]));
      });

      var rate = h('input', { type: 'number', min: '0', max: '50', step: '0.5', value: '5', 'aria-label': 'Rendement annuel estimé en %' });
      var years = h('select', { 'aria-label': 'Durée de la projection' }, [1, 3, 5, 10, 20].map(function (y) {
        return h('option', { value: String(y) }, y + ' an' + (y > 1 ? 's' : ''));
      }));
      years.value = '5';
      var out = h('div', { className: 'projection-out' });
      var project = function () {
        var r = parseFloat(String(rate.value).replace(',', '.')) || 0;
        var pr = S.projectPlan(plan, Number(years.value), r);
        clear(out).appendChild(h('span', null, ['Versé : ' + fmt(pr.paid) + ' → valeur estimée ', h('b', null, fmt(pr.value)),
          ' (dont ' + fmt(pr.gain) + ' de gains).']));
      };
      rate.addEventListener('input', project); years.addEventListener('change', project);
      project();

      var gainCls = st.gain > 0 ? 'good' : st.gain < 0 ? 'bad' : '';
      box.appendChild(h('article', { className: 'card plan' }, [
        h('div', { className: 'goal-head' }, [
          h('div', null, [h('h3', null, plan.name),
            h('div', { className: 'plan-sub' }, fmt(plan.amount) + ' · ' + freq + ' · depuis le ' + shortDate(plan.start) +
              (plan.end ? ' · jusqu\'au ' + shortDate(plan.end) : '') + (plan.note ? ' · ' + plan.note : ''))]),
          h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Modifier le placement ' + plan.name, title: 'Modifier',
            onclick: function () { planDialog(plan); } }, '✎')
        ]),
        h('div', { className: 'plan-meta' }, [
          h('div', null, [h('span', null, 'Total versé'), h('b', null, fmt(st.invested))]),
          h('div', null, [h('span', null, 'Valeur actuelle'), h('b', null, fmt(st.value))]),
          h('div', null, [h('span', null, 'Gain / perte'), h('b', { className: gainCls },
            st.valuedOn ? (st.gain >= 0 ? '+' : '') + fmt(st.gain) + ' (' + (st.gainPct >= 0 ? '+' : '') + String(st.gainPct).replace('.', ',') + ' %)' : '—')])
        ]),
        h('div', { className: 'value-line' }, [
          h('span', { className: 'plan-sub' }, st.valuedOn ? 'Valeur relevée le ' + shortDate(st.valuedOn) + (st.next ? ' · prochain versement le ' + shortDate(st.next) : '')
            : 'Aucune valeur relevée : la valeur affichée est le total versé.'),
          h('button', { type: 'button', className: 'btn ghost small', onclick: function () { valuationDialog(plan); } }, 'Mettre à jour la valeur')
        ]),
        st.overdue.length ? h('div', { className: 'goal-tip late' }, plural(st.overdue.length, 'versement') + ' en attente. Appuyez sur « Fait » une fois versé.') : null,
        dueList,
        h('details', null, [h('summary', null, 'Historique des versements (' + plan.payments.length + ')'),
          plan.payments.length ? hist : h('p', { className: 'empty' }, 'Aucun versement enregistré.')]),
        h('details', null, [h('summary', null, 'Relevés de valeur (' + plan.valuations.length + ')'),
          plan.valuations.length ? vals : h('p', { className: 'empty' }, 'Aucun relevé.')]),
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
    sortAdvice(S.advice(acc(), today())).forEach(function (x) { list.appendChild(h('li', { className: x.level }, x.text)); });
    var tips = $('tips');
    if (!tips.firstChild) {
      S.TIPS.forEach(function (tip) { tips.appendChild(h('div', { className: 'tip' }, [h('h3', null, tip.t), h('p', null, tip.d)])); });
    }
  }

  // ---------- Comptes ----------

  function renderOverview() {
    $('ov-month').textContent = monthLabel(ui.month);
    var o = S.overview(state, ui.month, today());
    var table = clear($('overview'));
    var cols = ['Compte', 'Revenus', 'Dépenses', 'Épargné', 'Disponible', 'Patrimoine'];
    table.appendChild(h('thead', null, h('tr', null, cols.map(function (c) { return h('th', null, c); }))));
    var body = h('tbody');
    o.rows.forEach(function (r) {
      body.appendChild(h('tr', { className: r.account.id === state.activeId ? 'selected' : '' }, [
        h('td', null, h('button', { type: 'button', className: 'link-btn plain', onclick: function () {
          state.activeId = r.account.id; save(); show('accueil'); flash('Compte affiché : ' + r.account.name);
        } }, [h('i', { className: 'dot', style: 'background:' + r.account.color }), ' ' + r.account.name, r.late ? h('b', { className: 'badge' }, String(r.late)) : null])),
        h('td', null, fmt(r.income)), h('td', null, fmt(r.expense)), h('td', null, fmt(r.saved)),
        h('td', { className: r.cash < 0 ? 'neg' : '' }, fmt(r.cash)), h('td', null, fmt(r.total))
      ]));
    });
    table.appendChild(body);
    if (o.rows.length > 1) {
      table.appendChild(h('tfoot', null, h('tr', null, [h('td', null, 'Total'), h('td', null, fmt(o.total.income)), h('td', null, fmt(o.total.expense)),
        h('td', null, fmt(o.total.saved)), h('td', null, fmt(o.total.cash)), h('td', null, fmt(o.total.total))])));
    }
  }

  function renderAccounts() {
    renderOverview();
    $('acc-count').textContent = '(' + state.accounts.length + ' / ' + S.MAX_ACCOUNTS + ')';
    var full = state.accounts.length >= S.MAX_ACCOUNTS;
    $('acc-form').hidden = full;
    var err = $('acc-error');
    if (full) { err.textContent = 'Vous avez atteint le maximum de ' + S.MAX_ACCOUNTS + ' comptes.'; err.hidden = false; }
    else if (err.textContent.indexOf('maximum') !== -1) err.hidden = true;

    var list = clear($('acc-list'));
    state.accounts.forEach(function (a) {
      var active = a.id === state.activeId;
      list.appendChild(h('li', null, [
        h('i', { className: 'dot', style: 'background:' + a.color }),
        h('div', { className: 'li-main' }, [
          h('div', { className: 'acc-name' }, a.name),
          active ? h('div', { className: 'acc-active' }, 'Compte affiché') : null
        ]),
        h('div', { className: 'acc-actions' }, [
          active ? null : h('button', { type: 'button', className: 'btn small', onclick: function () {
            state.activeId = a.id; save(); show('accueil'); flash('Compte affiché : ' + a.name);
          } }, 'Ouvrir'),
          h('button', { type: 'button', className: 'btn ghost small', onclick: function () {
            openForm({
              title: 'Renommer le compte',
              fields: [{ name: 'name', label: 'Nom', type: 'text', value: a.name }],
              onSubmit: function (v) {
                var n = String(v.name || '').trim();
                if (!n) throw new Error('Donnez un nom au compte.');
                a.name = n.slice(0, 40); save(); render();
              },
              danger: state.accounts.length > 1 ? { label: 'Supprimer le compte', onClick: function () {
                if (!window.confirm('Supprimer le compte « ' + a.name + ' » et toutes ses données ? Cette action est définitive.')) return false;
                commit(function () { S.removeAccount(state, a.id); }, 'Compte supprimé.');
              } } : null
            });
          } }, 'Modifier')
        ])
      ]));
    });

    // Moyens de paiement du compte affiché
    var a = acc();
    $('wallets-owner').textContent = '— ' + a.name;
    var wl = clear($('wallet-list'));
    S.walletBalances(a).forEach(function (b) {
      wl.appendChild(h('li', null, [
        h('span', { className: 'cat-icon', 'aria-hidden': 'true' }, WALLET_ICONS[b.wallet.kind] || '👛'),
        h('div', { className: 'li-main' }, [h('div', { className: 'li-title' }, b.wallet.name),
          h('div', { className: 'li-sub' }, S.WALLET_KINDS[b.wallet.kind])]),
        h('span', { className: 'amount' + (b.balance < 0 ? ' neg' : '') }, fmt(b.balance)),
        h('div', { className: 'acc-actions' }, [
          h('button', { type: 'button', className: 'btn ghost small', onclick: function () { balanceDialog(b); } }, 'Corriger'),
          h('button', { type: 'button', className: 'icon-btn del', 'aria-label': 'Modifier ' + b.wallet.name, onclick: function () { walletDialog(b.wallet); } }, '✎')
        ])
      ]));
    });

    renderPinCard();
    var last = getLS(BACKUP_KEY);
    $('backup-last').textContent = last ? 'Dernière sauvegarde : ' + shortDate(last) + '.' : 'Aucune sauvegarde pour l\'instant.';
    renderInstall();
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

  // ---------- Code PIN ----------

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
    $('pin-status').textContent = on ? 'Code activé : il est demandé à chaque ouverture de N&N Suivi.' : 'Aucun code : toute personne qui ouvre l\'application sur ce téléphone voit vos comptes.';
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

  // ---------- Sauvegarde ----------

  function exportBackup() {
    U.download('nn-suivi-sauvegarde-' + today() + '.json', JSON.stringify(state, null, 2), 'application/json');
    setLS(BACKUP_KEY, today());
    render();
  }
  $('backup-export').addEventListener('click', exportBackup);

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
      if (!st) { err.textContent = 'Ce fichier n\'est pas une sauvegarde N&N Suivi valide.'; err.hidden = false; return; }
      if (!window.confirm('Remplacer toutes les données actuelles par cette sauvegarde (' + plural(st.accounts.length, 'compte') + ') ?')) return;
      err.hidden = true;
      state = st; save(); runRecurring(); show('accueil'); flash('Sauvegarde restaurée.');
    };
    reader.readAsText(file);
  });

  function wipeAll() {
    try { window.localStorage.removeItem(STORAGE_KEY); window.localStorage.removeItem(BACKUP_KEY); } catch (e) { /* rien */ }
    L.disable();
    state = S.createState('Mon compte'); save();
  }

  $('reset-all').addEventListener('click', function () {
    if (!window.confirm('Effacer définitivement tous les comptes et toutes les données de N&N Suivi sur cet appareil ?')) return;
    if (!window.confirm('Dernière confirmation : tout sera perdu. Continuer ?')) return;
    wipeAll(); show('accueil'); flash('Toutes les données ont été effacées.');
  });

  // ---------- Hors ligne & installation ----------

  var installEvent = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); installEvent = e;
    if (ui.view === 'comptes') renderInstall();
  });
  $('install-btn').addEventListener('click', function () {
    if (!installEvent) return;
    installEvent.prompt();
    installEvent = null; renderInstall();
  });

  var offlineReady = false;
  function renderInstall() {
    $('install-btn').hidden = !installEvent;
    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone;
    $('offline-status').textContent = (standalone ? 'N&N Suivi est installée sur cet appareil. ' : '') +
      (offlineReady ? 'Fonctionnement hors ligne : prêt.' : 'Fonctionnement hors ligne : disponible une fois l\'application ouverte depuis internet (adresse en https).');
  }

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').then(function () {
      return navigator.serviceWorker.ready;
    }).then(function () {
      offlineReady = true;
      if (ui.view === 'comptes') renderInstall();
    })['catch'](function () { /* le site reste utilisable en ligne */ });
  }

  // ---------- Démarrage ----------

  var started = false;
  function start() {
    if (started) { runRecurring(); render(); return; }
    started = true;
    $('year').textContent = new Date().getFullYear();
    $('tx-date').value = today();
    $('plan-start').value = today();
    setTxType('depense');
    $('storage-warning').hidden = storageOk;
    runRecurring();
    var hash = (window.location.hash || '').replace('#', '');
    show(document.getElementById('view-' + hash) ? hash : 'accueil');
  }

  function forgot() {
    if (!window.confirm('Le code ne peut pas être récupéré. Pour continuer, il faut effacer toutes les données de N&N Suivi sur cet appareil, puis restaurer une sauvegarde si vous en avez une. Effacer maintenant ?')) return;
    if (!window.confirm('Dernière confirmation : tous les comptes de cet appareil seront effacés. Continuer ?')) return;
    wipeAll();
    window.location.reload();
  }

  // Le jour change pendant que l'application reste ouverte : on crée les opérations automatiques du jour.
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && started && !L.isLocked() && runRecurring()) render();
  });

  L.init(start, forgot);
})();
