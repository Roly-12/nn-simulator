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
  S.markPaid(plan, '2026-10-05', '2026-10-05');
  const st = S.planStatus(plan, '2026-12-15');
  assert.deepStrictEqual(st.overdue, ['2026-11-05', '2026-12-05']);
  assert.strictEqual(st.next, '2027-01-05');
  assert.strictEqual(st.invested, 25000);
  assert.strictEqual(st.perYear, 300000);
  // Cocher deux fois annule
  S.markPaid(plan, '2026-11-05');
  S.markPaid(plan, '2026-11-05');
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
  S.markPaid(p, '2026-12-05', '2026-12-06');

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
  assert.strictEqual(csv[1], '2026-12-01;Dépense;Transport;1500;"\'=taxi; aller"');
  S.addPlan(acc, { name: 'Épargne', amount: 10000, frequency: 'mensuel', start: '2026-12-20' });
  const ics = S.toICS(acc, '2026-12-15', 3);
  assert.strictEqual((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
  assert.match(ics, /DTSTART;VALUE=DATE:20270220/);
});
