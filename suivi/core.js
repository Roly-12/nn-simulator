/**
 * N&N Suivi — logique métier (fonctions pures, sans accès à la page).
 * Utilisable dans le navigateur (window.Suivi) et sous Node.js (tests).
 * Écrit sans syntaxe récente pour fonctionner sur les téléphones plus anciens.
 *
 * Les dates sont manipulées sous forme de texte « AAAA-MM-JJ ».
 * Les montants sont en FCFA, entiers.
 *
 * Données d'un compte :
 *   wallets       moyens de paiement (espèces, mobile money, banque…) avec solde de départ
 *   transactions  revenus et dépenses, rattachés à un moyen de paiement
 *   recurring     opérations automatiques (salaire, loyer…) qui créent les transactions à leur date
 *   transfers     mouvements entre moyens de paiement (retrait, dépôt…)
 *   goals         objectifs d'épargne et leurs versements
 *   plans         investissements réguliers, versements effectués et valeurs actuelles
 */
(function (root) {
  'use strict';

  var MAX_ACCOUNTS = 5;
  var VERSION = 2;

  var EXPENSE_CATEGORIES = [
    'Alimentation', 'Logement', 'Transport', 'Factures (eau, électricité, internet)',
    'Communication', 'Santé', 'Éducation', 'Famille & dons', 'Habillement',
    'Loisirs & sorties', 'Remboursement de dette', 'Frais bancaires / mobile money', 'Autre'
  ];
  var INCOME_CATEGORIES = [
    'Salaire', 'Activité / commerce', 'Prime', 'Transfert reçu', 'Loyer perçu',
    'Gain d\'investissement', 'Autre'
  ];
  /** Catégories « essentielles » pour la règle 50/30/20. */
  var NEEDS = [
    'Alimentation', 'Logement', 'Transport', 'Factures (eau, électricité, internet)',
    'Santé', 'Éducation', 'Remboursement de dette'
  ];

  var FREQUENCIES = {
    hebdo: { label: 'Chaque semaine', days: 7 },
    quinzaine: { label: 'Toutes les 2 semaines', days: 14 },
    mensuel: { label: 'Chaque mois', months: 1 },
    trimestriel: { label: 'Chaque trimestre', months: 3 },
    semestriel: { label: 'Chaque semestre', months: 6 },
    annuel: { label: 'Chaque année', months: 12 }
  };

  var WALLET_KINDS = {
    especes: 'Espèces',
    mobile: 'Mobile money',
    banque: 'Banque',
    autre: 'Autre'
  };

  var ACCOUNT_COLORS = ['#1a7a52', '#0d2f57', '#b7791f', '#7b3fa0', '#c0392b'];

  // ---------- Dates ----------

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function toISO(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function parseISO(s) {
    var p = String(s || '').split('-');
    var y = Number(p[0]), m = Number(p[1]), d = Number(p[2]);
    if (!y || !m || !d) return null;
    var date = new Date(y, m - 1, d);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
    return date;
  }

  function isValidISO(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && parseISO(s) !== null; }

  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }

  /** Ajoute n mois à une date ISO en gardant le jour d'origine (31 → 28/29/30 si besoin). */
  function addMonths(iso, n, dayOfMonth) {
    var d = parseISO(iso);
    var day = dayOfMonth || d.getDate();
    var total = d.getMonth() + n;
    var y = d.getFullYear() + Math.floor(total / 12);
    var m = ((total % 12) + 12) % 12;
    return toISO(new Date(y, m, Math.min(day, daysInMonth(y, m))));
  }

  function addDays(iso, n) {
    var d = parseISO(iso);
    return toISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
  }

  /** Nombre de jours entre deux dates ISO (b − a). */
  function daysBetween(a, b) {
    var da = parseISO(a), db = parseISO(b);
    return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate()) -
      Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / 86400000);
  }

  function monthKey(iso) { return String(iso).slice(0, 7); }

  /** Mois entiers restants entre aujourd'hui et une date (au moins 1 si la date est future). */
  function monthsUntil(today, iso) {
    var a = parseISO(today), b = parseISO(iso);
    if (!a || !b || b <= a) return 0;
    var months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() < a.getDate()) months -= 1;
    return Math.max(1, months);
  }

  function previousMonth(month) { return addMonths(month + '-01', -1).slice(0, 7); }
  function nextMonth(month) { return addMonths(month + '-01', 1).slice(0, 7); }

  // ---------- Identifiants & montants ----------

  var counter = 0;
  function uid() {
    counter += 1;
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + counter.toString(36);
  }

  function toAmount(v) {
    var n = parseFloat(String(v === undefined || v === null ? '' : v).replace(/\s/g, '').replace(',', '.'));
    return isFinite(n) ? Math.round(n) : NaN;
  }

  function sum(list, fn) {
    var t = 0;
    for (var i = 0; i < list.length; i++) t += fn ? fn(list[i]) : list[i];
    return t;
  }

  function findById(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function removeById(list, id) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { list.splice(i, 1); return true; }
    }
    return false;
  }

  function sortByDateDesc(list) {
    return list.slice().sort(function (a, b) {
      return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
    });
  }

  /** Montant lisible avec espaces insécables (« 1 000 000 FCFA » ne se coupe pas en fin de ligne). */
  function fmt(n) {
    var r = Math.round(n);
    return (r < 0 ? '-' : '') + String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0FCFA';
  }

  // ---------- État & comptes ----------

  function defaultWallets() {
    return [
      { id: uid(), name: 'Espèces', kind: 'especes', opening: 0 },
      { id: uid(), name: 'Mobile money', kind: 'mobile', opening: 0 }
    ];
  }

  function newAccount(name, index) {
    return {
      id: uid(),
      name: String(name || '').trim() || 'Mon compte',
      color: ACCOUNT_COLORS[(index || 0) % ACCOUNT_COLORS.length],
      wallets: defaultWallets(),
      transactions: [],
      recurring: [],
      transfers: [],
      carryovers: [],
      budgets: {},
      goals: [],
      plans: []
    };
  }

  function createState(firstName) {
    var acc = newAccount(firstName || 'Mon compte', 0);
    return { version: VERSION, activeId: acc.id, accounts: [acc] };
  }

  function arr(v) { return Object.prototype.toString.call(v) === '[object Array]' ? v : []; }

  /** Vérifie, complète et met à jour un état chargé (sauvegarde, import, ancienne version). */
  function normalizeState(s) {
    if (!s || typeof s !== 'object' || !arr(s.accounts).length) return null;
    var accounts = [];
    for (var i = 0; i < s.accounts.length && accounts.length < MAX_ACCOUNTS; i++) {
      var a = s.accounts[i];
      if (!a || typeof a !== 'object') continue;
      var wallets = arr(a.wallets).filter(function (w) { return w && w.id; }).map(function (w) {
        return { id: w.id, name: String(w.name || 'Moyen de paiement'), kind: WALLET_KINDS[w.kind] ? w.kind : 'autre', opening: toAmount(w.opening) || 0 };
      });
      if (!wallets.length) wallets = defaultWallets();
      var ids = wallets.map(function (w) { return w.id; });
      var fixWallet = function (o) { if (ids.indexOf(o.walletId) === -1) o.walletId = ids[0]; return o; };

      accounts.push({
        id: a.id || uid(),
        name: String(a.name || 'Compte ' + (accounts.length + 1)),
        color: a.color || ACCOUNT_COLORS[accounts.length % ACCOUNT_COLORS.length],
        wallets: wallets,
        transactions: arr(a.transactions).filter(function (t) {
          return t && isValidISO(t.date) && t.amount > 0 && (t.type === 'revenu' || t.type === 'depense');
        }).map(fixWallet),
        recurring: arr(a.recurring).filter(function (r) {
          return r && isValidISO(r.start) && FREQUENCIES[r.frequency] && r.amount > 0;
        }).map(fixWallet),
        transfers: arr(a.transfers).filter(function (t) {
          return t && isValidISO(t.date) && t.amount > 0 && ids.indexOf(t.from) !== -1 && ids.indexOf(t.to) !== -1;
        }),
        carryovers: arr(a.carryovers).filter(function (c) {
          return c && /^\d{4}-\d{2}$/.test(c.from) && c.to === nextMonth(c.from) && c.amount > 0;
        }),
        budgets: a.budgets && typeof a.budgets === 'object' ? a.budgets : {},
        goals: arr(a.goals).filter(function (g) { return g && g.id; }).map(function (g) {
          g.contributions = arr(g.contributions).filter(function (c) { return c && c.amount && isValidISO(c.date); })
            .map(function (c) { return c.opening ? c : fixWallet(c); });
          return g;
        }),
        plans: arr(a.plans).filter(function (p) { return p && isValidISO(p.start) && FREQUENCIES[p.frequency]; })
          .map(function (p) {
            p.payments = arr(p.payments).filter(function (x) { return x && isValidISO(x.due); }).map(function (x) {
              if (!isValidISO(x.paidOn)) x.paidOn = x.due;
              return fixWallet(x);
            });
            p.valuations = arr(p.valuations).filter(function (v) { return v && isValidISO(v.date) && v.value >= 0; });
            return p;
          })
      });
    }
    if (!accounts.length) return null;
    var activeId = s.activeId;
    if (!accounts.some(function (a) { return a.id === activeId; })) activeId = accounts[0].id;
    return { version: VERSION, activeId: activeId, accounts: accounts };
  }

  function getAccount(state, id) {
    return findById(state.accounts, id || state.activeId) || state.accounts[0];
  }

  function addAccount(state, name) {
    if (state.accounts.length >= MAX_ACCOUNTS) {
      throw new Error('Vous avez déjà ' + MAX_ACCOUNTS + ' comptes, le maximum.');
    }
    var used = state.accounts.map(function (a) { return a.color; });
    var acc = newAccount(name, state.accounts.length);
    for (var i = 0; i < ACCOUNT_COLORS.length; i++) {
      if (used.indexOf(ACCOUNT_COLORS[i]) === -1) { acc.color = ACCOUNT_COLORS[i]; break; }
    }
    state.accounts.push(acc);
    return acc;
  }

  function removeAccount(state, id) {
    if (state.accounts.length <= 1) throw new Error('Il faut garder au moins un compte.');
    state.accounts = state.accounts.filter(function (a) { return a.id !== id; });
    if (state.activeId === id) state.activeId = state.accounts[0].id;
  }

  // ---------- Moyens de paiement ----------

  function checkWallet(account, id) {
    if (!findById(account.wallets, id)) throw new Error('Choisissez un moyen de paiement.');
    return id;
  }

  function addWallet(account, w) {
    var name = String(w.name || '').trim();
    if (!name) throw new Error('Donnez un nom au moyen de paiement (ex. : Orange Money).');
    if (account.wallets.length >= 10) throw new Error('10 moyens de paiement au maximum par compte.');
    var opening = w.opening === '' || w.opening === undefined ? 0 : toAmount(w.opening);
    if (!isFinite(opening)) throw new Error('Le solde n\'est pas valide.');
    var wallet = { id: uid(), name: name.slice(0, 40), kind: WALLET_KINDS[w.kind] ? w.kind : 'autre', opening: opening };
    account.wallets.push(wallet);
    return wallet;
  }

  function updateWallet(account, id, w) {
    var wallet = findById(account.wallets, id);
    if (!wallet) throw new Error('Moyen de paiement introuvable.');
    var name = String(w.name || '').trim();
    if (!name) throw new Error('Donnez un nom au moyen de paiement.');
    wallet.name = name.slice(0, 40);
    if (WALLET_KINDS[w.kind]) wallet.kind = w.kind;
    return wallet;
  }

  function walletUsed(account, id) {
    var used = account.transactions.some(function (t) { return t.walletId === id; }) ||
      account.recurring.some(function (r) { return r.walletId === id; }) ||
      account.transfers.some(function (t) { return t.from === id || t.to === id; });
    account.goals.forEach(function (g) { if (g.contributions.some(function (c) { return c.walletId === id && !c.opening; })) used = true; });
    account.plans.forEach(function (p) { if (p.payments.some(function (x) { return x.walletId === id; })) used = true; });
    return used;
  }

  function removeWallet(account, id) {
    if (account.wallets.length <= 1) throw new Error('Il faut garder au moins un moyen de paiement.');
    if (walletUsed(account, id)) throw new Error('Ce moyen de paiement est utilisé par des opérations : il ne peut pas être supprimé. Vous pouvez le renommer.');
    removeById(account.wallets, id);
  }

  /** Mouvements d'un moyen de paiement (hors solde de départ). */
  function walletMovement(account, id) {
    var m = 0;
    account.transactions.forEach(function (t) {
      if (t.walletId === id) m += t.type === 'revenu' ? t.amount : -t.amount;
    });
    account.transfers.forEach(function (t) {
      if (t.from === id) m -= t.amount;
      if (t.to === id) m += t.amount;
    });
    account.goals.forEach(function (g) {
      g.contributions.forEach(function (c) { if (!c.opening && c.walletId === id) m -= c.amount; });
    });
    account.plans.forEach(function (p) {
      p.payments.forEach(function (x) { if (x.walletId === id) m -= x.amount; });
    });
    return m;
  }

  function walletBalances(account) {
    return account.wallets.map(function (w) {
      return { wallet: w, balance: w.opening + walletMovement(account, w.id) };
    });
  }

  /** Corrige le solde actuel d'un moyen de paiement (ajuste le solde de départ). */
  function setWalletBalance(account, id, balance) {
    var w = findById(account.wallets, id);
    var b = toAmount(balance);
    if (!w) throw new Error('Moyen de paiement introuvable.');
    if (!isFinite(b)) throw new Error('Saisissez le solde réel.');
    w.opening = b - walletMovement(account, id);
    return w;
  }

  function addTransfer(account, t) {
    var amount = toAmount(t.amount);
    if (!(amount > 0)) throw new Error('Le montant doit être supérieur à 0 FCFA.');
    checkWallet(account, t.from); checkWallet(account, t.to);
    if (t.from === t.to) throw new Error('Choisissez deux moyens de paiement différents.');
    if (!isValidISO(t.date)) throw new Error('La date n\'est pas valide.');
    var tr = { id: uid(), from: t.from, to: t.to, amount: amount, date: t.date, note: String(t.note || '').trim() };
    account.transfers.push(tr);
    var fee = t.fee ? toAmount(t.fee) : 0;
    if (fee > 0) {
      addTransaction(account, { type: 'depense', amount: fee, category: 'Frais bancaires / mobile money',
        date: t.date, note: 'Frais de transfert', walletId: t.from });
    }
    return tr;
  }

  // ---------- Opérations (revenus / dépenses) ----------

  function cleanTransaction(account, t) {
    var tx = {
      type: t.type, amount: toAmount(t.amount), category: t.category,
      date: t.date, note: String(t.note || '').trim().slice(0, 120),
      walletId: t.walletId || account.wallets[0].id
    };
    if (tx.type !== 'revenu' && tx.type !== 'depense') throw new Error('Choisissez « Dépense » ou « Revenu ».');
    if (!(tx.amount > 0)) throw new Error('Le montant doit être supérieur à 0 FCFA.');
    if (!isValidISO(tx.date)) throw new Error('La date n\'est pas valide.');
    if (!tx.category) throw new Error('Choisissez une catégorie.');
    checkWallet(account, tx.walletId);
    return tx;
  }

  function addTransaction(account, t) {
    var tx = cleanTransaction(account, t);
    tx.id = uid();
    if (t.recurringId) tx.recurringId = t.recurringId;
    account.transactions.push(tx);
    return tx;
  }

  function updateTransaction(account, id, t) {
    var tx = findById(account.transactions, id);
    if (!tx) throw new Error('Opération introuvable.');
    var clean = cleanTransaction(account, t);
    Object.keys(clean).forEach(function (k) { tx[k] = clean[k]; });
    return tx;
  }

  // ---------- Opérations automatiques ----------

  function cleanRecurring(account, r) {
    var rec = {
      type: r.type, amount: toAmount(r.amount), category: r.category, note: String(r.note || '').trim().slice(0, 120),
      walletId: r.walletId || account.wallets[0].id, frequency: r.frequency || 'mensuel', start: r.start, end: r.end || ''
    };
    if (rec.type !== 'revenu' && rec.type !== 'depense') throw new Error('Choisissez « Dépense » ou « Revenu ».');
    if (!(rec.amount > 0)) throw new Error('Le montant doit être supérieur à 0 FCFA.');
    if (!rec.category) throw new Error('Choisissez une catégorie.');
    if (!FREQUENCIES[rec.frequency]) throw new Error('Choisissez une fréquence.');
    if (!isValidISO(rec.start)) throw new Error('La date de la première opération n\'est pas valide.');
    if (rec.end && !isValidISO(rec.end)) throw new Error('La date de fin n\'est pas valide.');
    if (rec.end && rec.end < rec.start) throw new Error('La date de fin doit être après la date de début.');
    checkWallet(account, rec.walletId);
    return rec;
  }

  /** Crée une opération automatique. `done` : date de la dernière opération déjà créée (facultatif). */
  function addRecurring(account, r, done) {
    var rec = cleanRecurring(account, r);
    rec.id = uid();
    rec.done = done || '';
    account.recurring.push(rec);
    return rec;
  }

  /** Modifie une opération automatique : seules les prochaines opérations changent. */
  function updateRecurring(account, id, r) {
    var rec = findById(account.recurring, id);
    if (!rec) throw new Error('Opération automatique introuvable.');
    var clean = cleanRecurring(account, r);
    var startChanged = clean.start !== rec.start || clean.frequency !== rec.frequency;
    Object.keys(clean).forEach(function (k) { rec[k] = clean[k]; });
    // Nouvelle date de départ : on repart d'elle, sans recréer ce qui l'a précédée.
    if (startChanged && rec.done && rec.start > rec.done) rec.done = '';
    return rec;
  }

  function recurringNext(rec, today) {
    var from = rec.done ? addDays(rec.done, 1) : rec.start;
    var next = schedule(rec, from, null, 1);
    return next.length ? next[0] : null;
  }

  /** Crée les opérations automatiques arrivées à échéance (jusqu'à `today` inclus). Renvoie celles créées. */
  function applyRecurring(account, today) {
    var created = [];
    account.recurring.forEach(function (rec) {
      var from = rec.done ? addDays(rec.done, 1) : rec.start;
      schedule(rec, from, today, 400).forEach(function (d) {
        created.push(addTransaction(account, {
          type: rec.type, amount: rec.amount, category: rec.category, date: d,
          note: rec.note, walletId: rec.walletId, recurringId: rec.id
        }));
        rec.done = d;
      });
    });
    return created;
  }

  // ---------- Épargne (objectifs) ----------

  function cleanGoal(g) {
    var goal = { name: String(g.name || '').trim().slice(0, 60), target: toAmount(g.target), deadline: g.deadline || '' };
    if (!goal.name) throw new Error('Donnez un nom à l\'objectif.');
    if (!(goal.target > 0)) throw new Error('Le montant visé doit être supérieur à 0 FCFA.');
    if (goal.deadline && !isValidISO(goal.deadline)) throw new Error('La date limite n\'est pas valide.');
    return goal;
  }

  /**
   * Crée un objectif. `g.initial` : somme déjà épargnée avant d'utiliser N&N Suivi.
   * Elle compte dans la progression, mais pas dans l'épargne du mois ni dans les moyens de paiement.
   */
  function addGoal(account, g, today) {
    var goal = cleanGoal(g);
    goal.id = uid();
    goal.contributions = [];
    var initial = g.initial === '' || g.initial === undefined ? 0 : toAmount(g.initial);
    if (initial < 0 || !isFinite(initial)) throw new Error('Le montant déjà épargné n\'est pas valide.');
    if (initial > 0) goal.contributions.push({ id: uid(), amount: initial, date: today || toISO(new Date()), opening: true });
    account.goals.push(goal);
    return goal;
  }

  function updateGoal(account, id, g) {
    var goal = findById(account.goals, id);
    if (!goal) throw new Error('Objectif introuvable.');
    var clean = cleanGoal(g);
    goal.name = clean.name; goal.target = clean.target; goal.deadline = clean.deadline;
    return goal;
  }

  /** Versement (montant positif) ou retrait (négatif) sur un objectif, depuis / vers un moyen de paiement. */
  function addContribution(goal, amount, date, walletId) {
    var a = toAmount(amount);
    if (!a || !isFinite(a)) throw new Error('Saisissez un montant.');
    if (!isValidISO(date)) throw new Error('La date n\'est pas valide.');
    var c = { id: uid(), amount: a, date: date };
    if (walletId) c.walletId = walletId;
    goal.contributions.push(c);
    return c;
  }

  function goalProgress(goal, today) {
    var saved = sum(goal.contributions, function (c) { return c.amount; });
    var remaining = Math.max(0, goal.target - saved);
    var pct = goal.target > 0 ? Math.max(0, Math.min(100, Math.round((saved / goal.target) * 100))) : 0;
    var res = { saved: saved, remaining: remaining, pct: pct, done: remaining === 0,
      monthsLeft: null, perMonth: null, late: false };
    if (goal.deadline) {
      var m = monthsUntil(today, goal.deadline);
      res.monthsLeft = m;
      if (remaining > 0) {
        if (m === 0) res.late = true;
        else res.perMonth = Math.ceil(remaining / m);
      }
    }
    return res;
  }

  // ---------- Investissements réguliers ----------

  function cleanPlan(p) {
    var plan = {
      name: String(p.name || '').trim().slice(0, 60), amount: toAmount(p.amount), frequency: p.frequency,
      start: p.start, end: p.end || '', note: String(p.note || '').trim().slice(0, 120)
    };
    if (!plan.name) throw new Error('Donnez un nom au placement.');
    if (!(plan.amount > 0)) throw new Error('Le montant doit être supérieur à 0 FCFA.');
    if (!FREQUENCIES[plan.frequency]) throw new Error('Choisissez une fréquence.');
    if (!isValidISO(plan.start)) throw new Error('La date du premier versement n\'est pas valide.');
    if (plan.end && !isValidISO(plan.end)) throw new Error('La date de fin n\'est pas valide.');
    if (plan.end && plan.end < plan.start) throw new Error('La date de fin doit être après la date de début.');
    return plan;
  }

  function addPlan(account, p) {
    var plan = cleanPlan(p);
    plan.id = uid();
    plan.payments = [];
    plan.valuations = [];
    account.plans.push(plan);
    return plan;
  }

  /** Modifie un placement. Les versements déjà faits restent dans l'historique. */
  function updatePlan(account, id, p) {
    var plan = findById(account.plans, id);
    if (!plan) throw new Error('Placement introuvable.');
    var clean = cleanPlan(p);
    Object.keys(clean).forEach(function (k) { plan[k] = clean[k]; });
    return plan;
  }

  /** Dates de versement prévues d'un plan, de `from` à `to` inclus (au plus `limit`). */
  function schedule(plan, from, to, limit) {
    var f = FREQUENCIES[plan.frequency];
    var out = [];
    var max = limit || 1000;
    var startDay = parseISO(plan.start).getDate();
    for (var i = 0; out.length < max && i < 5000; i++) {
      var d = f.months ? addMonths(plan.start, i * f.months, startDay) : addDays(plan.start, i * f.days);
      if (plan.end && d > plan.end) break;
      if (to && d > to) break;
      if (!from || d >= from) out.push(d);
    }
    return out;
  }

  function findPayment(plan, dueDate) {
    for (var i = 0; i < plan.payments.length; i++) {
      if (plan.payments[i].due === dueDate) return plan.payments[i];
    }
    return null;
  }

  /**
   * Enregistre le versement de l'échéance `due` : montant réellement versé, date réelle,
   * moyen de paiement. Remplace un versement déjà enregistré pour cette échéance.
   */
  function recordPayment(plan, due, p) {
    p = p || {};
    var amount = p.amount === undefined || p.amount === '' ? plan.amount : toAmount(p.amount);
    if (!(amount > 0)) throw new Error('Le montant versé doit être supérieur à 0 FCFA.');
    var paidOn = p.paidOn || due;
    if (!isValidISO(paidOn)) throw new Error('La date du versement n\'est pas valide.');
    var pay = findPayment(plan, due);
    if (!pay) { pay = { due: due }; plan.payments.push(pay); }
    pay.paidOn = paidOn; pay.amount = amount;
    if (p.walletId) pay.walletId = p.walletId;
    return pay;
  }

  function cancelPayment(plan, due) {
    var pay = findPayment(plan, due);
    if (pay) plan.payments.splice(plan.payments.indexOf(pay), 1);
    return !!pay;
  }

  /** Valeur actuelle relevée (relevé de compte, cours…) à une date. */
  function addValuation(plan, date, value) {
    var v = toAmount(value);
    if (!(v >= 0) || !isFinite(v)) throw new Error('Saisissez la valeur actuelle du placement.');
    if (!isValidISO(date)) throw new Error('La date n\'est pas valide.');
    var val = { id: uid(), date: date, value: v };
    plan.valuations.push(val);
    return val;
  }

  /**
   * Valeur d'un placement : dernière valeur relevée + versements faits après ce relevé.
   * Sans relevé, la valeur est égale aux sommes versées.
   */
  function currentValue(plan) {
    var invested = sum(plan.payments, function (p) { return p.amount; });
    var vals = plan.valuations.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var last = vals.length ? vals[vals.length - 1] : null;
    var value = invested;
    if (last) {
      value = last.value + sum(plan.payments, function (p) { return p.paidOn > last.date ? p.amount : 0; });
    }
    var gain = value - invested;
    return {
      invested: invested, value: value, gain: gain,
      gainPct: invested > 0 ? Math.round((gain / invested) * 1000) / 10 : 0,
      valuedOn: last ? last.date : null
    };
  }

  function planStatus(plan, today) {
    var past = schedule(plan, null, today);
    var overdue = past.filter(function (d) { return !findPayment(plan, d); });
    var next = null;
    var future = schedule(plan, addDays(today, 1), null, 1);
    if (future.length) next = future[0];
    var cv = currentValue(plan);
    var ended = !next && plan.end && plan.end < today;
    return {
      dueCount: past.length, paidCount: plan.payments.length, overdue: overdue,
      next: next, invested: cv.invested, value: cv.value, gain: cv.gain, gainPct: cv.gainPct, valuedOn: cv.valuedOn,
      ended: !!ended, perYear: annualAmount(plan)
    };
  }

  function annualAmount(plan) {
    var f = FREQUENCIES[plan.frequency];
    return Math.round(f.months ? plan.amount * (12 / f.months) : plan.amount * (365 / f.days));
  }

  /** Échéances à venir et en retard pour tous les plans d'un compte. */
  function upcoming(account, today, horizonDays) {
    var to = addDays(today, horizonDays || 30);
    var items = [];
    account.plans.forEach(function (plan) {
      var st = planStatus(plan, today);
      st.overdue.forEach(function (d) {
        items.push({ plan: plan, date: d, overdue: true, today: d === today });
      });
      schedule(plan, addDays(today, 1), to).forEach(function (d) {
        if (!findPayment(plan, d)) items.push({ plan: plan, date: d, overdue: false });
      });
    });
    items.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return items;
  }

  /** Valeur estimée d'un plan régulier après n années à un rendement annuel donné (%). */
  function projectPlan(plan, years, annualRatePct) {
    var f = FREQUENCIES[plan.frequency];
    var perYear = f.months ? 12 / f.months : 365 / f.days;
    var n = Math.round(perYear * years);
    var r = Math.pow(1 + (annualRatePct || 0) / 100, 1 / perYear) - 1;
    var value = r === 0 ? plan.amount * n : plan.amount * ((Math.pow(1 + r, n) - 1) / r) * (1 + r);
    return { paid: plan.amount * n, value: Math.round(value), gain: Math.round(value - plan.amount * n) };
  }

  // ---------- Synthèses ----------

  function monthSummary(account, month) {
    var tx = account.transactions.filter(function (t) { return monthKey(t.date) === month; });
    var income = sum(tx, function (t) { return t.type === 'revenu' ? t.amount : 0; });
    var expense = sum(tx, function (t) { return t.type === 'depense' ? t.amount : 0; });

    // Les sommes « déjà épargnées » avant N&N Suivi (opening) ne comptent pas comme épargne du mois.
    var savedGoals = 0;
    account.goals.forEach(function (g) {
      g.contributions.forEach(function (c) { if (!c.opening && monthKey(c.date) === month) savedGoals += c.amount; });
    });
    // Les versements comptent au mois où ils ont réellement été faits.
    var invested = 0;
    account.plans.forEach(function (p) {
      p.payments.forEach(function (pay) { if (monthKey(pay.paidOn) === month) invested += pay.amount; });
    });

    var byCat = {};
    tx.forEach(function (t) {
      if (t.type === 'depense') byCat[t.category] = (byCat[t.category] || 0) + t.amount;
    });
    Object.keys(account.budgets || {}).forEach(function (c) {
      if (account.budgets[c] > 0 && !byCat[c]) byCat[c] = 0;
    });
    var categories = Object.keys(byCat).map(function (c) {
      var budget = account.budgets[c] > 0 ? account.budgets[c] : 0;
      return { category: c, amount: byCat[c], budget: budget, over: budget > 0 && byCat[c] > budget };
    }).sort(function (a, b) { return b.amount - a.amount; });

    var needs = sum(categories, function (c) { return NEEDS.indexOf(c.category) !== -1 ? c.amount : 0; });
    var saved = savedGoals + invested;
    // Reports de reste : reçu du mois précédent, envoyé au mois suivant.
    var carriedIn = 0, carriedOut = 0;
    (account.carryovers || []).forEach(function (c) {
      if (c.to === month) carriedIn += c.amount;
      if (c.from === month) carriedOut += c.amount;
    });
    var available = carriedIn + income - expense - saved;
    return {
      month: month, income: income, expense: expense, savedGoals: savedGoals, invested: invested,
      saved: saved, carriedIn: carriedIn, carriedOut: carriedOut, available: available,
      rest: available - carriedOut,
      savingsRate: income > 0 ? Math.round((saved / income) * 100) : 0,
      needs: needs, wants: expense - needs, categories: categories, count: tx.length
    };
  }

  /** Synthèses des `n` mois se terminant par `endMonth` (du plus ancien au plus récent). */
  function monthHistory(account, endMonth, n) {
    var months = [];
    var m = endMonth;
    for (var i = 0; i < n; i++) { months.unshift(m); m = previousMonth(m); }
    return months.map(function (mm) { return monthSummary(account, mm); });
  }

  /** Moyenne des dépenses mensuelles sur les n mois précédant `month` (mois sans opération ignorés). */
  function averageExpense(account, month, n) {
    var totalsList = [];
    var m = month;
    for (var i = 0; i < n; i++) {
      m = previousMonth(m);
      var s = monthSummary(account, m);
      if (s.count) totalsList.push(s.expense);
    }
    return totalsList.length ? Math.round(sum(totalsList) / totalsList.length) : 0;
  }

  function totals(account) {
    var saved = 0;
    account.goals.forEach(function (g) { saved += sum(g.contributions, function (c) { return c.amount; }); });
    var invested = 0, investValue = 0;
    account.plans.forEach(function (p) { var cv = currentValue(p); invested += cv.invested; investValue += cv.value; });
    var cash = sum(walletBalances(account), function (w) { return w.balance; });
    return {
      saved: saved, invested: invested, investValue: investValue, investGain: investValue - invested,
      cash: cash, total: cash + saved + investValue
    };
  }

  /** Vue d'ensemble de tous les comptes pour un mois donné, avec la ligne de total. */
  function overview(state, month, today) {
    var rows = state.accounts.map(function (a) {
      var s = monthSummary(a, month);
      var t = totals(a);
      return {
        account: a, income: s.income, expense: s.expense, saved: s.saved, rest: s.rest,
        cash: t.cash, savedTotal: t.saved, investValue: t.investValue, total: t.total,
        late: upcoming(a, today, 0).filter(function (u) { return u.overdue; }).length
      };
    });
    var total = { income: 0, expense: 0, saved: 0, rest: 0, cash: 0, savedTotal: 0, investValue: 0, total: 0, late: 0 };
    rows.forEach(function (r) { Object.keys(total).forEach(function (k) { total[k] += r[k]; }); });
    return { rows: rows, total: total };
  }

  // ---------- Report du reste d'un mois sur le suivant ----------

  function findCarryover(account, from) {
    var list = account.carryovers || [];
    for (var i = 0; i < list.length; i++) if (list[i].from === from) return list[i];
    return null;
  }

  /** Reste qu'un mois peut reporter (sans compter son propre report déjà fait). */
  function carryableAmount(account, month) {
    return Math.max(0, monthSummary(account, month).available);
  }

  /**
   * Reporte tout ou partie du reste du mois `from` sur le mois suivant (jamais sur un mois passé).
   * Un seul report par mois : un nouveau report remplace l'ancien. `amount` vide = tout le reste.
   */
  function carryOver(account, from, amount, today) {
    if (!/^\d{4}-\d{2}$/.test(String(from))) throw new Error('Mois non valide.');
    if (today && from > monthKey(today)) throw new Error('Ce mois n\'a pas encore commencé : son reste ne peut pas être reporté.');
    var max = carryableAmount(account, from);
    var a = amount === undefined || amount === '' ? max : toAmount(amount);
    if (!(a > 0)) throw new Error(max > 0 ? 'Le montant à reporter doit être supérieur à 0 FCFA.' : 'Il n\'y a pas de reste à reporter pour ce mois.');
    if (a > max) throw new Error('Vous ne pouvez pas reporter plus que le reste du mois (' + fmt(max) + ').');
    if (!account.carryovers) account.carryovers = [];
    var c = findCarryover(account, from);
    if (!c) { c = { id: uid(), from: from, to: nextMonth(from) }; account.carryovers.push(c); }
    c.amount = a;
    return c;
  }

  /** Annule un report. Refusé si le mois suivant a lui-même reporté ce qu'il avait reçu. */
  function cancelCarryover(account, from) {
    var c = findCarryover(account, from);
    if (!c) return false;
    var next = findCarryover(account, c.to);
    if (next) {
      var after = monthSummary(account, c.to).available - c.amount;
      if (after < next.amount) {
        throw new Error('Le mois suivant a déjà reporté ce montant plus loin. Modifiez ou annulez d\'abord ce report-là.');
      }
    }
    account.carryovers.splice(account.carryovers.indexOf(c), 1);
    return true;
  }

  // ---------- Conseils ----------

  var TIPS = [
    { t: 'Payez-vous en premier', d: 'Dès que votre revenu arrive, mettez de côté votre épargne avant toute autre dépense. Ce qui reste sert au quotidien.' },
    { t: 'La règle 50 / 30 / 20', d: 'Visez 50 % du revenu pour les besoins essentiels, 30 % pour les envies et au moins 20 % pour l\'épargne et l\'investissement.' },
    { t: 'Une épargne de précaution', d: 'Gardez l\'équivalent de 3 à 6 mois de dépenses sur un compte disponible à tout moment, pour faire face aux imprévus sans vous endetter.' },
    { t: 'Notez chaque dépense', d: 'Même les petites : transport, crédit téléphone, boissons… Ce sont elles qui, cumulées, font fondre le budget.' },
    { t: 'Automatisez ce qui revient', d: 'Salaire, loyer, abonnements : enregistrez-les une fois en opération automatique, N&N Suivi les ajoute chaque mois.' },
    { t: 'Investissez à date fixe', d: 'Un versement régulier, même modeste, vaut mieux qu\'un gros versement occasionnel. Choisissez une date juste après votre salaire.' },
    { t: 'Ne mettez pas tout au même endroit', d: 'Répartissez votre épargne entre plusieurs supports (épargne disponible, placement à terme, projet) pour limiter les risques.' },
    { t: 'Surveillez les frais mobile money', d: 'Les frais de retrait et de transfert s\'additionnent vite. Notez-les lors des transferts pour savoir ce qu\'ils vous coûtent par mois.' },
    { t: 'La tontine, oui, mais avec méthode', d: 'Une tontine discipline l\'épargne. Notez chaque cotisation comme un versement d\'objectif et choisissez des membres de confiance.' },
    { t: 'Attendez 48 heures', d: 'Avant un achat important non prévu, attendez deux jours. Si l\'envie est passée, l\'argent reste dans votre poche.' },
    { t: 'Remboursez d\'abord les dettes chères', d: 'Un crédit à taux élevé coûte souvent plus que ce que rapporte un placement. Soldez-le en priorité.' },
    { t: 'Fixez des objectifs précis', d: '« Épargner » est vague ; « 500 000 FCFA pour la rentrée en septembre » se planifie. N&N Suivi calcule le montant à mettre de côté chaque mois.' },
    { t: 'Prévoyez les dépenses annuelles', d: 'Rentrée scolaire, fêtes, assurances : divisez leur coût par 12 et épargnez-le chaque mois pour ne pas être surpris.' },
    { t: 'Faites le point chaque mois', d: 'En fin de mois, comparez vos dépenses à vos budgets, vérifiez vos soldes et ajustez le mois suivant. Cinq minutes suffisent.' },
    { t: 'Relevez la valeur de vos placements', d: 'Une fois par mois ou par trimestre, notez la valeur affichée sur votre relevé : vous verrez si le placement rapporte vraiment.' },
    { t: 'Augmentez l\'épargne avec le revenu', d: 'À chaque hausse de salaire ou prime, augmentez votre versement régulier d\'au moins la moitié de la hausse.' },
    { t: 'Méfiez-vous des promesses de gains rapides', d: 'Un rendement très élevé « garanti » cache presque toujours un risque important, voire une arnaque. Renseignez-vous avant d\'investir.' }
  ];

  /** Conseils personnalisés selon les données du compte. level : alerte | attention | bravo | info */
  function advice(account, today) {
    var month = monthKey(today);
    var s = monthSummary(account, month);
    var out = [];

    if (!account.transactions.length) {
      out.push({ level: 'info', text: 'Commencez par enregistrer vos revenus et dépenses de ce mois : les conseils s\'adapteront à votre situation.' });
    }
    if (s.income > 0 && s.expense > s.income + s.carriedIn) {
      out.push({ level: 'alerte', text: 'Ce mois-ci, vos dépenses (' + fmt(s.expense) + ') dépassent vos revenus (' + fmt(s.income) + ')' +
        (s.carriedIn ? ', même avec le reste reporté du mois dernier (' + fmt(s.carriedIn) + ')' : '') + '. Repérez les postes à réduire en priorité.' });
    }
    if (s.carriedOut > 0 && s.rest < 0) {
      out.push({ level: 'attention', text: 'Vous avez reporté ' + fmt(s.carriedOut) + ' sur le mois suivant, mais de nouvelles dépenses ont réduit ce reste. Le report dépasse maintenant de ' + fmt(-s.rest) + ' : pensez à le modifier.' });
    }
    if (s.income > 0) {
      if (s.savingsRate >= 20) {
        out.push({ level: 'bravo', text: 'Bravo : vous épargnez ou investissez ' + s.savingsRate + ' % de vos revenus ce mois-ci. L\'objectif de 20 % est atteint.' });
      } else {
        var missing = Math.ceil(s.income * 0.2) - s.saved;
        out.push({ level: 'attention', text: 'Vous épargnez ' + s.savingsRate + ' % de vos revenus ce mois-ci. Pour atteindre 20 %, il faudrait mettre de côté encore ' + fmt(missing) + '.' });
      }
      if (s.needs > s.income * 0.5) {
        out.push({ level: 'attention', text: 'Les dépenses essentielles représentent ' + Math.round((s.needs / s.income) * 100) + ' % de vos revenus (repère : 50 %). Logement, transport et factures sont souvent les leviers.' });
      }
      if (s.wants > s.income * 0.3) {
        out.push({ level: 'attention', text: 'Les dépenses non essentielles atteignent ' + Math.round((s.wants / s.income) * 100) + ' % de vos revenus (repère : 30 %).' });
      }
    }

    s.categories.forEach(function (c) {
      if (c.over) {
        out.push({ level: 'alerte', text: 'Budget « ' + c.category + ' » dépassé de ' + fmt(c.amount - c.budget) + '.' });
      } else if (c.budget > 0 && c.amount >= c.budget * 0.8) {
        out.push({ level: 'attention', text: 'Budget « ' + c.category + ' » utilisé à ' + Math.round((c.amount / c.budget) * 100) + ' %.' });
      }
    });

    var prev = monthSummary(account, previousMonth(month));
    if (prev.count && prev.categories.length && s.categories.length) {
      s.categories.forEach(function (c) {
        var p = null;
        prev.categories.forEach(function (x) { if (x.category === c.category) p = x; });
        if (p && p.amount > 0 && c.amount > p.amount * 1.3 && c.amount - p.amount >= 5000) {
          out.push({ level: 'info', text: '« ' + c.category + ' » : ' + fmt(c.amount) + ' ce mois-ci contre ' + fmt(p.amount) + ' le mois dernier (+' + Math.round(((c.amount - p.amount) / p.amount) * 100) + ' %).' });
        }
      });
    }

    walletBalances(account).forEach(function (w) {
      if (w.balance < 0) {
        out.push({ level: 'attention', text: 'Le solde « ' + w.wallet.name + ' » est négatif (' + fmt(w.balance) + '). Une opération a peut-être été notée sur le mauvais moyen de paiement, ou le solde est à corriger dans « Comptes ».' });
      }
    });

    var late = upcoming(account, today, 0).filter(function (u) { return u.overdue; });
    if (late.length) {
      out.push({ level: 'alerte', text: late.length === 1
        ? 'Un versement d\'investissement est en attente (« ' + late[0].plan.name + ' »). Pensez à le faire et à le cocher.'
        : late.length + ' versements d\'investissement sont en attente. Rattrapez-les dès que possible.' });
    }
    if (!account.plans.length) {
      out.push({ level: 'info', text: 'Vous n\'avez pas encore de placement régulier. Programmez un versement à date fixe, juste après votre revenu.' });
    }
    account.plans.forEach(function (p) {
      var cv = currentValue(p);
      if (cv.valuedOn && cv.gain < 0) {
        out.push({ level: 'attention', text: '« ' + p.name + ' » vaut ' + fmt(cv.value) + ' pour ' + fmt(cv.invested) + ' versés (' + cv.gainPct + ' %). Vérifiez si ce placement vous convient toujours.' });
      } else if (p.payments.length >= 3 && (!cv.valuedOn || daysBetween(cv.valuedOn, today) > 120)) {
        out.push({ level: 'info', text: 'Pensez à relever la valeur actuelle de « ' + p.name + ' » pour suivre ce qu\'il rapporte.' });
      }
    });

    var avg = averageExpense(account, month, 3) || s.expense;
    if (avg > 0) {
      var t = totals(account);
      var target = avg * 3;
      if (t.saved < target) {
        out.push({ level: 'info', text: 'Épargne de précaution conseillée : environ ' + fmt(target) + ' (3 mois de dépenses). Vous avez mis de côté ' + fmt(t.saved) + ' dans vos objectifs.' });
      }
    }

    account.goals.forEach(function (g) {
      var p = goalProgress(g, today);
      if (p.late) out.push({ level: 'alerte', text: 'L\'objectif « ' + g.name + ' » a dépassé sa date limite. Il manque ' + fmt(p.remaining) + '.' });
      else if (p.done) out.push({ level: 'bravo', text: 'Objectif « ' + g.name + ' » atteint. Félicitations !' });
    });

    return out;
  }

  // ---------- Exports ----------

  function csvCell(v) {
    var s = String(v === undefined || v === null ? '' : v);
    if (/^[=+\-@]/.test(s)) s = '\'' + s;
    return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /** Opérations au format CSV (séparateur « ; », lisible par Excel en français). */
  function toCSV(account) {
    var rows = [['Date', 'Type', 'Catégorie', 'Montant (FCFA)', 'Moyen de paiement', 'Note']];
    sortByDateDesc(account.transactions).forEach(function (t) {
      var w = findById(account.wallets, t.walletId);
      rows.push([t.date, t.type === 'revenu' ? 'Revenu' : 'Dépense', t.category, t.amount, w ? w.name : '', t.note]);
    });
    return rows.map(function (r) { return r.map(csvCell).join(';'); }).join('\r\n');
  }

  function icsText(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }

  /** Calendrier (.ics) des prochains versements, avec rappel le jour même à 8 h. */
  function toICS(account, today, count) {
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//N&N Groupe//N&N Suivi//FR', 'CALSCALE:GREGORIAN'];
    var stamp = today.replace(/-/g, '') + 'T000000Z';
    account.plans.forEach(function (plan) {
      schedule(plan, today, null, count || 12).forEach(function (d) {
        var day = d.replace(/-/g, '');
        lines.push('BEGIN:VEVENT', 'UID:' + plan.id + '-' + day + '@nn-suivi', 'DTSTAMP:' + stamp,
          'DTSTART;VALUE=DATE:' + day, 'DTEND;VALUE=DATE:' + addDays(d, 1).replace(/-/g, ''),
          'SUMMARY:' + icsText('Investir ' + fmt(plan.amount).replace(/\u00a0/g, ' ') + ' — ' + plan.name),
          'DESCRIPTION:' + icsText('Versement prévu dans N&N Suivi (' + account.name + '). Pensez à le cocher une fois fait.'),
          'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText('Investir — ' + plan.name), 'TRIGGER:PT8H', 'END:VALARM',
          'END:VEVENT');
      });
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  var api = {
    VERSION: VERSION, MAX_ACCOUNTS: MAX_ACCOUNTS, FREQUENCIES: FREQUENCIES, WALLET_KINDS: WALLET_KINDS,
    EXPENSE_CATEGORIES: EXPENSE_CATEGORIES, INCOME_CATEGORIES: INCOME_CATEGORIES, NEEDS: NEEDS, TIPS: TIPS,
    toISO: toISO, parseISO: parseISO, isValidISO: isValidISO, addMonths: addMonths, addDays: addDays,
    daysBetween: daysBetween, monthKey: monthKey, monthsUntil: monthsUntil, previousMonth: previousMonth, nextMonth: nextMonth,
    uid: uid, toAmount: toAmount, fmt: fmt, findById: findById, removeById: removeById, sortByDateDesc: sortByDateDesc,
    createState: createState, normalizeState: normalizeState, getAccount: getAccount,
    addAccount: addAccount, removeAccount: removeAccount,
    addWallet: addWallet, updateWallet: updateWallet, removeWallet: removeWallet, walletUsed: walletUsed,
    walletBalances: walletBalances, setWalletBalance: setWalletBalance, addTransfer: addTransfer,
    addTransaction: addTransaction, updateTransaction: updateTransaction,
    addRecurring: addRecurring, updateRecurring: updateRecurring, recurringNext: recurringNext, applyRecurring: applyRecurring,
    addGoal: addGoal, updateGoal: updateGoal, addContribution: addContribution, goalProgress: goalProgress,
    addPlan: addPlan, updatePlan: updatePlan, schedule: schedule, findPayment: findPayment,
    recordPayment: recordPayment, cancelPayment: cancelPayment, addValuation: addValuation, currentValue: currentValue,
    planStatus: planStatus, annualAmount: annualAmount, upcoming: upcoming, projectPlan: projectPlan,
    findCarryover: findCarryover, carryableAmount: carryableAmount, carryOver: carryOver, cancelCarryover: cancelCarryover,
    monthSummary: monthSummary, monthHistory: monthHistory, averageExpense: averageExpense, totals: totals,
    overview: overview, advice: advice, toCSV: toCSV, toICS: toICS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Suivi = api;
})(this);
