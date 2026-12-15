const test = require('node:test');
const assert = require('node:assert');
const S = require('../suivi/core.js');
const plain = (s) => s.replace(/\u00a0/g, ' ');

test('jusqu\'à 5 comptes, au moins 1', () => {
  const st = S.createState('Moi');
  for (let i = 2; i <= 5; i++) S.addAccount(st, 'Compte ' + i);
  assert.strictEqual(st.accounts.length, 5);
  assert.throws(() => S.addAccount(st, 'Sixième'), /maximum/);
  const colors = new Set(st.accounts.map((a) => a.color));
  assert.strictEqual(colors.size, 5);
  st.accounts.slice(1).forEach((a) => S.removeAccount(st, a.id));
  assert.throws(() => S.removeAccount(st, st.accounts[0].id), /au moins un/);
});

test('suppression du compte actif : un autre devient actif', () => {
  const st = S.createState('A');
  const b = S.addAccount(st, 'B');
  st.activeId = b.id;
  S.removeAccount(st, b.id);
  assert.strictEqual(st.activeId, st.accounts[0].id);
});

test('versements mensuels : le 31 devient le dernier jour du mois', () => {
  const plan = { start: '2026-01-31', frequency: 'mensuel', amount: 10000, payments: [] };
  assert.deepStrictEqual(S.schedule(plan, null, '2026-05-31'),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
});

test('versements hebdomadaires, trimestriels et date de fin', () => {
  const w = { start: '2026-12-01', frequency: 'hebdo', amount: 5000, payments: [] };
  assert.deepStrictEqual(S.schedule(w, null, '2026-12-22'), ['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22']);
  const q = { start: '2026-01-15', frequency: 'trimestriel', end: '2026-12-31', amount: 1, payments: [] };
  assert.deepStrictEqual(S.schedule(q), ['2026-01-15', '2026-04-15', '2026-07-15', '2026-10-15']);
});

test('statut d\'un plan : retards, prochain versement, cumul investi', () => {
  const acc = S.createState('A').accounts[0];
  const plan = S.addPlan(acc, { name: 'Placement', amount: '25 000', frequency: 'mensuel', start: '2026-10-05' });
  S.recordPayment(plan, '2026-10-05', { paidOn: '2026-10-05' });
  const st = S.planStatus(plan, '2026-12-15');
  assert.deepStrictEqual(st.overdue, ['2026-11-05', '2026-12-05']);
  assert.strictEqual(st.next, '2027-01-05');
  assert.strictEqual(st.invested, 25000);
  assert.strictEqual(st.perYear, 300000);
  // Enregistrer puis annuler
  S.recordPayment(plan, '2026-11-05');
  assert.ok(S.cancelPayment(plan, '2026-11-05'));
  assert.strictEqual(S.planStatus(plan, '2026-12-15').overdue.length, 2);
  const up = S.upcoming(acc, '2026-12-15', 30);
  assert.deepStrictEqual(up.map((u) => [u.date, u.overdue]), [['2026-11-05', true], ['2026-12-05', true], ['2027-01-05', false]]);
});

test('plan invalide refusé', () => {
  const acc = S.createState('A').accounts[0];
  assert.throws(() => S.addPlan(acc, { name: 'X', amount: 0, frequency: 'mensuel', start: '2026-01-01' }), /supérieur/);
  assert.throws(() => S.addPlan(acc, { name: 'X', amount: 10, frequency: 'mensuel', start: '2026-01-01', end: '2025-01-01' }), /après/);
  assert.throws(() => S.addPlan(acc, { name: 'X', amount: 10, frequency: 'jamais', start: '2026-01-01' }), /fréquence/);
});

test('synthèse du mois : revenus, dépenses, épargne, budgets', () => {
  const acc = S.createState('A').accounts[0];
  S.addTransaction(acc, { type: 'revenu', amount: 300000, category: 'Salaire', date: '2026-12-01' });
  S.addTransaction(acc, { type: 'depense', amount: 90000, category: 'Logement', date: '2026-12-02' });
  S.addTransaction(acc, { type: 'depense', amount: 60000, category: 'Alimentation', date: '2026-12-05' });
  S.addTransaction(acc, { type: 'depense', amount: 30000, category: 'Loisirs & sorties', date: '2026-12-06' });
  S.addTransaction(acc, { type: 'depense', amount: 99999, category: 'Loisirs & sorties', date: '2026-11-06' });
  acc.budgets['Alimentation'] = 50000;
  acc.budgets['Santé'] = 20000;
  const g = S.addGoal(acc, { name: 'Rentrée', target: 500000, deadline: '2027-09-01' });
  S.addContribution(g, 40000, '2026-12-03');
  const p = S.addPlan(acc, { name: 'Bourse', amount: 20000, frequency: 'mensuel', start: '2026-12-05' });
  S.recordPayment(p, '2026-12-05', { paidOn: '2026-12-06' });

  const s = S.monthSummary(acc, '2026-12');
  assert.strictEqual(s.income, 300000);
  assert.strictEqual(s.expense, 180000);
  assert.strictEqual(s.saved, 60000);
  assert.strictEqual(s.rest, 60000);
  assert.strictEqual(s.savingsRate, 20);
  assert.strictEqual(s.needs, 150000);
  assert.strictEqual(s.wants, 30000);
  const food = s.categories.find((c) => c.category === 'Alimentation');
  assert.strictEqual(food.over, true);
  assert.ok(s.categories.find((c) => c.category === 'Santé' && c.amount === 0));

  const adv = plain(S.advice(acc, '2026-12-15').map((a) => a.text).join('\n'));
  assert.match(adv, /Bravo/);
  assert.match(adv, /Alimentation » dépassé de 10 000 FCFA/);
});

test('objectif : montant mensuel à épargner', () => {
  const acc = S.createState('A').accounts[0];
  const g = S.addGoal(acc, { name: 'Moto', target: 600000, deadline: '2027-06-15' });
  S.addContribution(g, 100000, '2026-12-01');
  const p = S.goalProgress(g, '2026-12-15');
  assert.strictEqual(p.saved, 100000);
  assert.strictEqual(p.pct, 17);
  assert.strictEqual(p.monthsLeft, 6);
  assert.strictEqual(p.perMonth, 83334);
  assert.strictEqual(S.goalProgress(g, '2027-07-01').late, true);
});

test('dépenses supérieures aux revenus : alerte', () => {
  const acc = S.createState('A').accounts[0];
  S.addTransaction(acc, { type: 'revenu', amount: 100000, category: 'Salaire', date: '2026-12-01' });
  S.addTransaction(acc, { type: 'depense', amount: 150000, category: 'Logement', date: '2026-12-02' });
  const adv = S.advice(acc, '2026-12-15');
  assert.ok(adv.some((a) => a.level === 'alerte' && /dépassent vos revenus/.test(a.text)));
});

test('format des montants', () => {
  assert.strictEqual(plain(S.fmt(1250000)), '1 250 000 FCFA');
  assert.strictEqual(plain(S.fmt(-5000)), '-5 000 FCFA');
  assert.strictEqual(S.fmt(0), '0\u00a0FCFA');
});

test('opération invalide refusée', () => {
  const acc = S.createState('A').accounts[0];
  assert.throws(() => S.addTransaction(acc, { type: 'depense', amount: -5, category: 'Autre', date: '2026-12-01' }));
  assert.throws(() => S.addTransaction(acc, { type: 'depense', amount: 5, category: 'Autre', date: '2026-02-30' }), /date/);
});

test('projection d\'un placement régulier', () => {
  const plan = { amount: 10000, frequency: 'mensuel' };
  assert.deepStrictEqual(S.projectPlan(plan, 1, 0), { paid: 120000, value: 120000, gain: 0 });
  const r = S.projectPlan(plan, 5, 6);
  assert.strictEqual(r.paid, 600000);
  assert.ok(r.value > 690000 && r.value < 710000, String(r.value));
});

test('import : état normalisé, 5 comptes au plus', () => {
  assert.strictEqual(S.normalizeState(null), null);
  assert.strictEqual(S.normalizeState({ accounts: [] }), null);
  const raw = { activeId: 'zzz', accounts: Array.from({ length: 7 }, (_, i) => ({ id: 'a' + i, name: 'C' + i,
    transactions: [{ id: 't', type: 'depense', amount: 10, category: 'Autre', date: '2026-12-01' }, { date: 'x' }],
    plans: [{ name: 'P', amount: 1, frequency: 'mensuel', start: '2026-01-01' }, { frequency: 'mensuel' }] })) };
  const st = S.normalizeState(raw);
  assert.strictEqual(st.accounts.length, 5);
  assert.strictEqual(st.activeId, 'a0');
  assert.strictEqual(st.accounts[0].transactions.length, 1);
  assert.strictEqual(st.accounts[0].plans.length, 1);
  assert.deepStrictEqual(st.accounts[0].plans[0].payments, []);
});

test('exports CSV et calendrier', () => {
  const acc = S.createState('A').accounts[0];
  S.addTransaction(acc, { type: 'depense', amount: 1500, category: 'Transport', date: '2026-12-01', note: '=taxi; aller' });
  const csv = S.toCSV(acc).split('\r\n');
  assert.strictEqual(csv[1], '2026-12-01;Dépense;Transport;1500;Espèces;"\'=taxi; aller"');
  S.addPlan(acc, { name: 'Épargne', amount: 10000, frequency: 'mensuel', start: '2026-12-20' });
  const ics = S.toICS(acc, '2026-12-15', 3);
  assert.strictEqual((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
  assert.match(ics, /DTSTART;VALUE=DATE:20270220/);
});

// ---------- Version 2 ----------

const W = (acc, i) => acc.wallets[i || 0].id;

test('correction : « déjà épargné » ne compte pas dans l\'épargne du mois', () => {
  const acc = S.createState('A').accounts[0];
  S.addTransaction(acc, { type: 'revenu', amount: 200000, category: 'Salaire', date: '2026-12-01' });
  const g = S.addGoal(acc, { name: 'Terrain', target: 2000000, initial: 500000 }, '2026-12-15');
  S.addContribution(g, 30000, '2026-12-10', W(acc));
  const s = S.monthSummary(acc, '2026-12');
  assert.strictEqual(s.savedGoals, 30000);
  assert.strictEqual(s.savingsRate, 15);
  assert.strictEqual(S.goalProgress(g, '2026-12-15').saved, 530000);
  assert.strictEqual(S.totals(acc).saved, 530000);
  // le versement de 30 000 sort des espèces, pas les 500 000 d'avant
  assert.strictEqual(S.walletBalances(acc)[0].balance, 170000);
});

test('correction : un versement en retard compte au mois où il est fait, avec le montant réel', () => {
  const acc = S.createState('A').accounts[0];
  const plan = S.addPlan(acc, { name: 'P', amount: 25000, frequency: 'mensuel', start: '2026-11-05' });
  S.recordPayment(plan, '2026-11-05', { paidOn: '2026-12-14', amount: '20 000', walletId: W(acc, 1) });
  assert.strictEqual(S.monthSummary(acc, '2026-11').invested, 0);
  assert.strictEqual(S.monthSummary(acc, '2026-12').invested, 20000);
  assert.strictEqual(S.walletBalances(acc)[1].balance, -20000);
  // corriger le versement remplace, sans doublon
  S.recordPayment(plan, '2026-11-05', { paidOn: '2026-12-14', amount: 25000 });
  assert.strictEqual(plan.payments.length, 1);
  assert.strictEqual(S.planStatus(plan, '2026-12-15').invested, 25000);
  assert.throws(() => S.recordPayment(plan, '2026-12-05', { amount: 0 }), /supérieur/);
});

test('modification des saisies', () => {
  const acc = S.createState('A').accounts[0];
  const tx = S.addTransaction(acc, { type: 'depense', amount: 1000, category: 'Transport', date: '2026-12-01' });
  S.updateTransaction(acc, tx.id, { type: 'revenu', amount: '5 000', category: 'Prime', date: '2026-12-02', note: 'x', walletId: W(acc, 1) });
  assert.deepStrictEqual([tx.type, tx.amount, tx.category, tx.walletId], ['revenu', 5000, 'Prime', W(acc, 1)]);
  assert.throws(() => S.updateTransaction(acc, tx.id, { type: 'revenu', amount: 0, category: 'Prime', date: '2026-12-02' }));
  assert.strictEqual(tx.amount, 5000, 'une modification refusée ne change rien');

  const g = S.addGoal(acc, { name: 'A', target: 100 });
  S.updateGoal(acc, g.id, { name: 'B', target: 200, deadline: '2027-01-01' });
  assert.deepStrictEqual([g.name, g.target, g.deadline], ['B', 200, '2027-01-01']);

  const p = S.addPlan(acc, { name: 'P', amount: 100, frequency: 'mensuel', start: '2026-01-01' });
  S.recordPayment(p, '2026-01-01');
  S.updatePlan(acc, p.id, { name: 'Q', amount: 300, frequency: 'trimestriel', start: '2026-01-01' });
  assert.deepStrictEqual([p.name, p.amount, p.frequency, p.payments.length], ['Q', 300, 'trimestriel', 1]);
});

test('opérations automatiques : créées à leur date, une seule fois', () => {
  const acc = S.createState('A').accounts[0];
  const rec = S.addRecurring(acc, { type: 'revenu', amount: 300000, category: 'Salaire', start: '2026-10-28', walletId: W(acc, 1) });
  let created = S.applyRecurring(acc, '2026-12-15');
  assert.deepStrictEqual(created.map((t) => t.date), ['2026-10-28', '2026-11-28']);
  assert.strictEqual(created[0].recurringId, rec.id);
  assert.strictEqual(S.applyRecurring(acc, '2026-12-15').length, 0, 'pas de doublon');
  assert.strictEqual(S.recurringNext(rec), '2026-12-28');
  // une opération supprimée n'est pas recréée
  S.removeById(acc.transactions, created[1].id);
  assert.strictEqual(S.applyRecurring(acc, '2026-12-20').length, 0);
  // modification : seules les prochaines changent
  S.updateRecurring(acc, rec.id, { type: 'revenu', amount: 350000, category: 'Salaire', start: '2026-10-28', walletId: W(acc, 1) });
  created = S.applyRecurring(acc, '2027-01-31');
  assert.deepStrictEqual(created.map((t) => [t.date, t.amount]), [['2026-12-28', 350000], ['2027-01-28', 350000]]);
  assert.strictEqual(acc.transactions[0].amount, 300000);
});

test('opérations automatiques : date de fin et « répéter » depuis une opération', () => {
  const acc = S.createState('A').accounts[0];
  const tx = S.addTransaction(acc, { type: 'depense', amount: 80000, category: 'Logement', date: '2026-12-05' });
  const rec = S.addRecurring(acc, { type: 'depense', amount: 80000, category: 'Logement', start: '2026-12-05', end: '2027-02-10' }, tx.date);
  tx.recurringId = rec.id;
  assert.deepStrictEqual(S.applyRecurring(acc, '2027-06-01').map((t) => t.date), ['2027-01-05', '2027-02-05']);
  assert.strictEqual(S.recurringNext(rec), null);
});

test('moyens de paiement : soldes, transferts avec frais, correction du solde', () => {
  const acc = S.createState('A').accounts[0];
  const [cash, momo] = [W(acc, 0), W(acc, 1)];
  const bank = S.addWallet(acc, { name: 'Banque', kind: 'banque', opening: 100000 }).id;
  S.addTransaction(acc, { type: 'revenu', amount: 300000, category: 'Salaire', date: '2026-12-01', walletId: bank });
  S.addTransaction(acc, { type: 'depense', amount: 15000, category: 'Transport', date: '2026-12-02', walletId: cash });
  S.addTransfer(acc, { from: bank, to: momo, amount: 50000, date: '2026-12-03', fee: 500 });
  const bal = Object.fromEntries(S.walletBalances(acc).map((w) => [w.wallet.id, w.balance]));
  assert.strictEqual(bal[bank], 100000 + 300000 - 50000 - 500);
  assert.strictEqual(bal[momo], 50000);
  assert.strictEqual(bal[cash], -15000);
  // les transferts ne sont ni des revenus ni des dépenses, les frais si
  assert.strictEqual(S.monthSummary(acc, '2026-12').expense, 15500);
  S.setWalletBalance(acc, cash, 20000);
  assert.strictEqual(S.walletBalances(acc)[0].balance, 20000);
  assert.throws(() => S.removeWallet(acc, bank), /utilisé/);
  assert.throws(() => S.addTransfer(acc, { from: bank, to: bank, amount: 1, date: '2026-12-03' }), /différents/);
  const unused = S.addWallet(acc, { name: 'Vide' });
  S.removeWallet(acc, unused.id);
  assert.strictEqual(acc.wallets.length, 3);
});

test('valeur actuelle des placements', () => {
  const acc = S.createState('A').accounts[0];
  const p = S.addPlan(acc, { name: 'BRVM', amount: 50000, frequency: 'mensuel', start: '2026-09-01' });
  ['2026-09-01', '2026-10-01', '2026-11-01'].forEach((d) => S.recordPayment(p, d, { paidOn: d }));
  assert.deepStrictEqual(S.currentValue(p), { invested: 150000, value: 150000, gain: 0, gainPct: 0, valuedOn: null });
  S.addValuation(p, '2026-11-15', 162000);
  S.recordPayment(p, '2026-12-01', { paidOn: '2026-12-01' });
  const cv = S.currentValue(p);
  assert.strictEqual(cv.invested, 200000);
  assert.strictEqual(cv.value, 212000);
  assert.strictEqual(cv.gain, 12000);
  assert.strictEqual(cv.gainPct, 6);
  assert.strictEqual(S.totals(acc).investValue, 212000);
});

test('historique mensuel et vue d\'ensemble des comptes', () => {
  const st = S.createState('Moi');
  const a = st.accounts[0];
  const b = S.addAccount(st, 'Maman');
  S.addTransaction(a, { type: 'revenu', amount: 100000, category: 'Salaire', date: '2026-12-01' });
  S.addTransaction(a, { type: 'depense', amount: 40000, category: 'Alimentation', date: '2026-11-01' });
  S.addTransaction(b, { type: 'depense', amount: 10000, category: 'Santé', date: '2026-12-03' });
  const h = S.monthHistory(a, '2026-12', 3);
  assert.deepStrictEqual(h.map((x) => [x.month, x.income, x.expense]), [['2026-10', 0, 0], ['2026-11', 0, 40000], ['2026-12', 100000, 0]]);
  const o = S.overview(st, '2026-12', '2026-12-15');
  assert.strictEqual(o.rows.length, 2);
  assert.strictEqual(o.total.income, 100000);
  assert.strictEqual(o.total.expense, 10000);
  assert.strictEqual(o.total.cash, 100000 - 40000 - 10000);
});

test('migration d\'une sauvegarde de la première version', () => {
  const old = { version: 1, activeId: 'a', accounts: [{ id: 'a', name: 'Moi',
    transactions: [{ id: 't', type: 'depense', amount: 10, category: 'Autre', date: '2026-12-01' }],
    goals: [{ id: 'g', name: 'G', target: 100, contributions: [{ id: 'c', amount: 5, date: '2026-12-01' }] }],
    plans: [{ id: 'p', name: 'P', amount: 1, frequency: 'mensuel', start: '2026-01-01', payments: [{ due: '2026-01-01', paidOn: '2026-01-01', amount: 1 }] }] }] };
  const st = S.normalizeState(old);
  const a = st.accounts[0];
  assert.strictEqual(st.version, 2);
  assert.strictEqual(a.wallets.length, 2);
  assert.strictEqual(a.transactions[0].walletId, a.wallets[0].id);
  assert.strictEqual(a.plans[0].payments[0].walletId, a.wallets[0].id);
  assert.deepStrictEqual(a.plans[0].valuations, []);
  assert.deepStrictEqual([a.recurring, a.transfers], [[], []]);
  assert.strictEqual(S.walletBalances(a)[0].balance, -16);
});

test('code PIN : empreinte SHA-256 correcte, code jamais stocké en clair', () => {
  const L = require('../suivi/lock.js');
  const crypto = require('node:crypto');
  for (const s of ['', 'abc', 'é€ N&N Suivi', 'x'.repeat(200)]) {
    assert.strictEqual(L.sha256(s), crypto.createHash('sha256').update(s, 'utf8').digest('hex'));
  }
  const h = L.hashPin('1234', 'sel');
  assert.strictEqual(h, L.hashPin('1234', 'sel'));
  assert.notStrictEqual(h, L.hashPin('1235', 'sel'));
  assert.notStrictEqual(h, L.hashPin('1234', 'autre'));
  assert.ok(!h.includes('1234'));
  assert.ok(L.validPin('0000') && L.validPin('123456'));
  assert.ok(!L.validPin('123') && !L.validPin('1234567') && !L.validPin('12a4'));
});

test('report du reste : octobre vers novembre, jamais l\'inverse', () => {
  const acc = S.createState('A').accounts[0];
  S.addTransaction(acc, { type: 'revenu', amount: 300000, category: 'Salaire', date: '2026-10-01' });
  S.addTransaction(acc, { type: 'depense', amount: 250000, category: 'Logement', date: '2026-10-02' });
  S.addTransaction(acc, { type: 'revenu', amount: 300000, category: 'Salaire', date: '2026-11-01' });
  S.addTransaction(acc, { type: 'depense', amount: 280000, category: 'Logement', date: '2026-11-02' });

  const c = S.carryOver(acc, '2026-10', undefined, '2026-12-15');
  assert.deepStrictEqual([c.from, c.to, c.amount], ['2026-10', '2026-11', 50000]);
  const oct = S.monthSummary(acc, '2026-10'), nov = S.monthSummary(acc, '2026-11');
  assert.strictEqual(oct.rest, 0);
  assert.strictEqual(nov.carriedIn, 50000);
  assert.strictEqual(nov.rest, 70000);
  // le report n'est pas un revenu : le taux d'épargne ne change pas
  assert.strictEqual(nov.income, 300000);
  // novembre peut reporter sur décembre, y compris ce qu'il a reçu
  S.carryOver(acc, '2026-11', '70000', '2026-12-15');
  assert.strictEqual(S.monthSummary(acc, '2026-12').carriedIn, 70000);
  // pas plus que le reste, pas depuis un mois futur
  assert.throws(() => S.carryOver(acc, '2026-10', 60000, '2026-12-15'), /plus que le reste/);
  assert.throws(() => S.carryOver(acc, '2027-01', 1, '2026-12-15'), /pas encore commencé/);
  // pas d'annulation d'octobre tant que novembre a reporté ce qu'il en a reçu
  assert.throws(() => S.cancelCarryover(acc, '2026-10'), /d'abord/);
  assert.ok(S.cancelCarryover(acc, '2026-11'));
  assert.ok(S.cancelCarryover(acc, '2026-10'));
  assert.strictEqual(S.monthSummary(acc, '2026-11').rest, 20000);
  // l'argent ne bouge pas des moyens de paiement
  assert.strictEqual(S.totals(acc).cash, 70000);
});

test('report du reste : partiel, remplacé, et conservé dans les sauvegardes', () => {
  const acc = S.createState('A').accounts[0];
  S.addTransaction(acc, { type: 'revenu', amount: 100000, category: 'Salaire', date: '2026-12-01' });
  S.carryOver(acc, '2026-12', 30000, '2026-12-15');
  S.carryOver(acc, '2026-12', 40000, '2026-12-15');
  assert.strictEqual(acc.carryovers.length, 1);
  assert.strictEqual(S.monthSummary(acc, '2027-01').carriedIn, 40000);
  assert.strictEqual(S.monthSummary(acc, '2026-12').rest, 60000);
  const st = S.normalizeState(JSON.parse(JSON.stringify({ accounts: [acc] })));
  assert.strictEqual(st.accounts[0].carryovers[0].amount, 40000);
  // un report incohérent (vers un mois passé) est écarté à l'import
  const bad = JSON.parse(JSON.stringify({ accounts: [acc] }));
  bad.accounts[0].carryovers.push({ id: 'x', from: '2026-11', to: '2026-10', amount: 5 });
  assert.strictEqual(S.normalizeState(bad).accounts[0].carryovers.length, 1);
  // une dépense ajoutée après coup : le reste devient négatif, un conseil le signale
  S.addTransaction(acc, { type: 'depense', amount: 80000, category: 'Santé', date: '2026-12-14' });
  assert.strictEqual(S.monthSummary(acc, '2026-12').rest, -20000);
  assert.ok(S.advice(acc, '2026-12-15').some((a) => /report dépasse/.test(a.text)));
});
