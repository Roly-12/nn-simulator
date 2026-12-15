/**
 * NN Suivi — logique métier (fonctions pures, sans accès à la page).
 * Utilisable dans le navigateur (window.Suivi) et sous Node.js (tests).
 * Écrit sans syntaxe récente pour fonctionner sur les téléphones plus anciens.
 *
 * Les dates sont manipulées sous forme de texte « AAAA-MM-JJ ».
 * Les montants sont en FCFA, entiers.
 */
(function (root) {
  'use strict';

  var MAX_ACCOUNTS = 5;
  var VERSION = 1;

  var EXPENSE_CATEGORIES = [
    'Alimentation', 'Logement', 'Transport', 'Factures (eau, électricité, internet)',
    'Communication', 'Santé', 'Éducation', 'Famille & dons', 'Habillement',
    'Loisirs & sorties', 'Remboursement de dette', 'Autre'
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

  // ---------- État & comptes ----------

  function newAccount(name, index) {
    return {
      id: uid(),
      name: String(name || '').trim() || 'Mon compte',
      color: ACCOUNT_COLORS[(index || 0) % ACCOUNT_COLORS.length],
      transactions: [],
      budgets: {},
      goals: [],
      plans: []
    };
  }

  function createState(firstName) {
    var acc = newAccount(firstName || 'Mon compte', 0);
    return { version: VERSION, activeId: acc.id, accounts: [acc] };
  }

  /** Vérifie et complète un état chargé (sauvegarde, import). Renvoie null s'il est inutilisable. */
  function normalizeState(s) {
    if (!s || typeof s !== 'object' || !s.accounts || !s.accounts.length) return null;
    var accounts = [];
    for (var i = 0; i < s.accounts.length && accounts.length < MAX_ACCOUNTS; i++) {
      var a = s.accounts[i];
      if (!a || typeof a !== 'object') continue;
      accounts.push({
        id: a.id || uid(),
        name: String(a.name || 'Compte ' + (accounts.length + 1)),
        color: a.color || ACCOUNT_COLORS[accounts.length % ACCOUNT_COLORS.length],
        transactions: (a.transactions || []).filter(function (t) { return t && isValidISO(t.date) && t.amount > 0; }),
        budgets: a.budgets && typeof a.budgets === 'object' ? a.budgets : {},
        goals: (a.goals || []).filter(Boolean).map(function (g) {
          g.contributions = (g.contributions || []).filter(function (c) { return c && c.amount; });
          return g;
        }),
        plans: (a.plans || []).filter(function (p) { return p && isValidISO(p.start) && FREQUENCIES[p.frequency]; })
          .map(function (p) { p.payments = p.payments || []; return p; })
      });
    }
    if (!accounts.length) return null;
    var activeId = s.activeId;
    if (!accounts.some(function (a) { return a.id === activeId; })) activeId = accounts[0].id;
    return { version: VERSION, activeId: activeId, accounts: accounts };
  }

  function getAccount(state, id) {
    for (var i = 0; i < state.accounts.length; i++) {
      if (state.accounts[i].id === (id || state.activeId)) return state.accounts[i];
    }
    return state.accounts[0];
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

  // ---------- Opérations (revenus / dépenses) ----------

  function validateTransaction(t) {
    if (t.type !== 'revenu' && t.type !== 'depense') return 'Choisissez « Dépense » ou « Revenu ».';
    if (!(t.amount > 0)) return 'Le montant doit être supérieur à 0 FCFA.';
    if (!isValidISO(t.date)) return 'La date n\'est pas valide.';
    if (!t.category) return 'Choisissez une catégorie.';
    return null;
  }

  function addTransaction(account, t) {
    var tx = {
      id: uid(), type: t.type, amount: toAmount(t.amount), category: t.category,
      date: t.date, note: String(t.note || '').trim()
    };
    var err = validateTransaction(tx);
    if (err) throw new Error(err);
    account.transactions.push(tx);
    return tx;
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

  // ---------- Épargne (objectifs) ----------

  function addGoal(account, g) {
    var goal = {
      id: uid(), name: String(g.name || '').trim(), target: toAmount(g.target),
      deadline: g.deadline || '', contributions: []
    };
    if (!goal.name) throw new Error('Donnez un nom à l\'objectif.');
    if (!(goal.target > 0)) throw new Error('Le montant visé doit être supérieur à 0 FCFA.');
    if (goal.deadline && !isValidISO(goal.deadline)) throw new Error('La date limite n\'est pas valide.');
    account.goals.push(goal);
    return goal;
  }

  function addContribution(goal, amount, date) {
    var a = toAmount(amount);
    if (!a || !isFinite(a)) throw new Error('Saisissez un montant.');
    if (!isValidISO(date)) throw new Error('La date n\'est pas valide.');
    var c = { id: uid(), amount: a, date: date };
    goal.contributions.push(c);
    return c;
  }

  function goalProgress(goal, today) {
    var saved = sum(goal.contributions, function (c) { return c.amount; });
    var remaining = Math.max(0, goal.target - saved);
    var pct = goal.target > 0 ? Math.min(100, Math.round((saved / goal.target) * 100)) : 0;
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

  function validatePlan(p) {
    if (!String(p.name || '').trim()) return 'Donnez un nom au placement.';
    if (!(toAmount(p.amount) > 0)) return 'Le montant doit être supérieur à 0 FCFA.';
    if (!FREQUENCIES[p.frequency]) return 'Choisissez une fréquence.';
    if (!isValidISO(p.start)) return 'La date du premier versement n\'est pas valide.';
    if (p.end && !isValidISO(p.end)) return 'La date de fin n\'est pas valide.';
    if (p.end && p.end < p.start) return 'La date de fin doit être après la date de début.';
    return null;
  }

  function addPlan(account, p) {
    var err = validatePlan(p);
    if (err) throw new Error(err);
    var plan = {
      id: uid(), name: String(p.name).trim(), amount: toAmount(p.amount),
      frequency: p.frequency, start: p.start, end: p.end || '',
      note: String(p.note || '').trim(), payments: []
    };
    account.plans.push(plan);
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

  /** Enregistre (ou annule) le versement prévu à la date `dueDate`. */
  function markPaid(plan, dueDate, paidOn, amount) {
    var existing = findPayment(plan, dueDate);
    if (existing) {
      plan.payments.splice(plan.payments.indexOf(existing), 1);
      return null;
    }
    var p = { due: dueDate, paidOn: paidOn || dueDate, amount: amount ? toAmount(amount) : plan.amount };
    plan.payments.push(p);
    return p;
  }

  function planStatus(plan, today) {
    var past = schedule(plan, null, today);
    var overdue = past.filter(function (d) { return !findPayment(plan, d); });
    var next = null;
    var future = schedule(plan, addDays(today, 1), null, 1);
    if (future.length) next = future[0];
    var invested = sum(plan.payments, function (p) { return p.amount; });
    var ended = !next && plan.end && plan.end < today;
    return {
      dueCount: past.length, paidCount: plan.payments.length, overdue: overdue,
      next: next, invested: invested, ended: !!ended,
      perYear: annualAmount(plan)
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

  // ---------- Synthèse mensuelle ----------

  function monthSummary(account, month) {
    var tx = account.transactions.filter(function (t) { return monthKey(t.date) === month; });
    var income = sum(tx, function (t) { return t.type === 'revenu' ? t.amount : 0; });
    var expense = sum(tx, function (t) { return t.type === 'depense' ? t.amount : 0; });

    var savedGoals = 0;
    account.goals.forEach(function (g) {
      g.contributions.forEach(function (c) { if (monthKey(c.date) === month) savedGoals += c.amount; });
    });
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
    return {
      month: month, income: income, expense: expense, savedGoals: savedGoals, invested: invested,
      saved: saved, rest: income - expense - saved,
      savingsRate: income > 0 ? Math.round((saved / income) * 100) : 0,
      needs: needs, wants: expense - needs, categories: categories, count: tx.length
    };
  }

  function previousMonth(month) { return addMonths(month + '-01', -1).slice(0, 7); }

  /** Moyenne des dépenses mensuelles sur les n mois précédant `month` (mois sans opération ignorés). */
  function averageExpense(account, month, n) {
    var totals = [];
    var m = month;
    for (var i = 0; i < n; i++) {
      m = previousMonth(m);
      var s = monthSummary(account, m);
      if (s.count) totals.push(s.expense);
    }
    return totals.length ? Math.round(sum(totals) / totals.length) : 0;
  }

  function totals(account) {
    var saved = 0;
    account.goals.forEach(function (g) { saved += sum(g.contributions, function (c) { return c.amount; }); });
    var invested = sum(account.plans, function (p) { return sum(p.payments, function (x) { return x.amount; }); });
    return { saved: saved, invested: invested, total: saved + invested };
  }

  // ---------- Conseils ----------

  var TIPS = [
    { t: 'Payez-vous en premier', d: 'Dès que votre revenu arrive, mettez de côté votre épargne avant toute autre dépense. Ce qui reste sert au quotidien.' },
    { t: 'La règle 50 / 30 / 20', d: 'Visez 50 % du revenu pour les besoins essentiels, 30 % pour les envies et au moins 20 % pour l\'épargne et l\'investissement.' },
    { t: 'Une épargne de précaution', d: 'Gardez l\'équivalent de 3 à 6 mois de dépenses sur un compte disponible à tout moment, pour faire face aux imprévus sans vous endetter.' },
    { t: 'Notez chaque dépense', d: 'Même les petites : transport, crédit téléphone, boissons… Ce sont elles qui, cumulées, font fondre le budget.' },
    { t: 'Investissez à date fixe', d: 'Un versement régulier, même modeste, vaut mieux qu\'un gros versement occasionnel. Choisissez une date juste après votre salaire.' },
    { t: 'Ne mettez pas tout au même endroit', d: 'Répartissez votre épargne entre plusieurs supports (épargne disponible, placement à terme, projet) pour limiter les risques.' },
    { t: 'La tontine, oui, mais avec méthode', d: 'Une tontine discipline l\'épargne. Notez chaque cotisation comme un versement d\'objectif et choisissez des membres de confiance.' },
    { t: 'Attendez 48 heures', d: 'Avant un achat important non prévu, attendez deux jours. Si l\'envie est passée, l\'argent reste dans votre poche.' },
    { t: 'Remboursez d\'abord les dettes chères', d: 'Un crédit à taux élevé coûte souvent plus que ce que rapporte un placement. Soldez-le en priorité.' },
    { t: 'Fixez des objectifs précis', d: '« Épargner » est vague ; « 500 000 FCFA pour la rentrée en septembre » se planifie. NN Suivi calcule le montant à mettre de côté chaque mois.' },
    { t: 'Prévoyez les dépenses annuelles', d: 'Rentrée scolaire, fêtes, assurances : divisez leur coût par 12 et épargnez-le chaque mois pour ne pas être surpris.' },
    { t: 'Faites le point chaque mois', d: 'En fin de mois, comparez vos dépenses à vos budgets et ajustez le mois suivant. Cinq minutes suffisent.' },
    { t: 'Augmentez l\'épargne avec le revenu', d: 'À chaque hausse de salaire ou prime, augmentez votre versement régulier d\'au moins la moitié de la hausse.' },
    { t: 'Méfiez-vous des promesses de gains rapides', d: 'Un rendement très élevé « garanti » cache presque toujours un risque important, voire une arnaque. Renseignez-vous avant d\'investir.' }
  ];

  /** Montant lisible avec espaces insécables (« 1 000 000 FCFA » ne se coupe pas en fin de ligne). */
  function fmt(n) {
    var r = Math.round(n);
    return (r < 0 ? '-' : '') + String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0FCFA';
  }

  /** Conseils personnalisés selon les données du compte. level : alerte | attention | bravo | info */
  function advice(account, today) {
    var month = monthKey(today);
    var s = monthSummary(account, month);
    var out = [];

    if (!account.transactions.length) {
      out.push({ level: 'info', text: 'Commencez par enregistrer vos revenus et dépenses de ce mois : les conseils s\'adapteront à votre situation.' });
    }
    if (s.income > 0 && s.expense > s.income) {
      out.push({ level: 'alerte', text: 'Ce mois-ci, vos dépenses (' + fmt(s.expense) + ') dépassent vos revenus (' + fmt(s.income) + '). Repérez les postes à réduire en priorité.' });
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

    var late = upcoming(account, today, 0).filter(function (u) { return u.overdue; });
    if (late.length) {
      out.push({ level: 'alerte', text: late.length === 1
        ? 'Un versement d\'investissement est en attente (« ' + late[0].plan.name + ' »). Pensez à le faire et à le cocher.'
        : late.length + ' versements d\'investissement sont en attente. Rattrapez-les dès que possible.' });
    }
    if (!account.plans.length) {
      out.push({ level: 'info', text: 'Vous n\'avez pas encore de placement régulier. Programmez un versement à date fixe, juste après votre revenu.' });
    }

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
    var rows = [['Date', 'Type', 'Catégorie', 'Montant (FCFA)', 'Note']];
    sortByDateDesc(account.transactions).forEach(function (t) {
      rows.push([t.date, t.type === 'revenu' ? 'Revenu' : 'Dépense', t.category, t.amount, t.note]);
    });
    return rows.map(function (r) { return r.map(csvCell).join(';'); }).join('\r\n');
  }

  function icsText(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }

  /** Calendrier (.ics) des prochains versements, avec rappel le jour même à 8 h. */
  function toICS(account, today, count) {
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//N&N Groupe//NN Suivi//FR', 'CALSCALE:GREGORIAN'];
    var stamp = today.replace(/-/g, '') + 'T000000Z';
    account.plans.forEach(function (plan) {
      schedule(plan, today, null, count || 12).forEach(function (d) {
        var day = d.replace(/-/g, '');
        lines.push('BEGIN:VEVENT', 'UID:' + plan.id + '-' + day + '@nn-suivi', 'DTSTAMP:' + stamp,
          'DTSTART;VALUE=DATE:' + day, 'DTEND;VALUE=DATE:' + addDays(d, 1).replace(/-/g, ''),
          'SUMMARY:' + icsText('Investir ' + fmt(plan.amount) + ' — ' + plan.name),
          'DESCRIPTION:' + icsText('Versement prévu dans NN Suivi (' + account.name + '). Pensez à le cocher une fois fait.'),
          'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText('Investir — ' + plan.name), 'TRIGGER:PT8H', 'END:VALARM',
          'END:VEVENT');
      });
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  var api = {
    VERSION: VERSION, MAX_ACCOUNTS: MAX_ACCOUNTS, FREQUENCIES: FREQUENCIES,
    EXPENSE_CATEGORIES: EXPENSE_CATEGORIES, INCOME_CATEGORIES: INCOME_CATEGORIES, NEEDS: NEEDS, TIPS: TIPS,
    toISO: toISO, parseISO: parseISO, isValidISO: isValidISO, addMonths: addMonths, addDays: addDays,
    daysBetween: daysBetween, monthKey: monthKey, monthsUntil: monthsUntil, previousMonth: previousMonth,
    uid: uid, toAmount: toAmount, fmt: fmt,
    createState: createState, normalizeState: normalizeState, getAccount: getAccount,
    addAccount: addAccount, removeAccount: removeAccount,
    addTransaction: addTransaction, removeById: removeById, sortByDateDesc: sortByDateDesc,
    addGoal: addGoal, addContribution: addContribution, goalProgress: goalProgress,
    validatePlan: validatePlan, addPlan: addPlan, schedule: schedule, findPayment: findPayment, markPaid: markPaid,
    planStatus: planStatus, annualAmount: annualAmount, upcoming: upcoming, projectPlan: projectPlan,
    monthSummary: monthSummary, averageExpense: averageExpense, totals: totals, advice: advice,
    toCSV: toCSV, toICS: toICS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Suivi = api;
})(this);
