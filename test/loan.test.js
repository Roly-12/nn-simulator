const test = require('node:test');
const assert = require('node:assert');
const { rateFor, simulate } = require('../loan.js');

test('grille de base : 10 j = 10 %, 20 j = 20 %, 30 j = 30 %', () => {
  assert.strictEqual(rateFor(10), 10);
  assert.strictEqual(rateFor(20), 20);
  assert.strictEqual(rateFor(30), 30);
});

test('durées intermédiaires : 1 % par jour', () => {
  assert.strictEqual(rateFor(12), 12);
  assert.strictEqual(rateFor(15), 15);
  assert.strictEqual(rateFor(25), 25);
  assert.strictEqual(rateFor(28), 28);
  assert.strictEqual(simulate({ principal: 200000, days: 15 }).total, 230000);
});

test('100 000 FCFA sur 10 jours', () => {
  const r = simulate({ principal: 100000, days: 10, start: new Date(2026, 11, 11) });
  assert.strictEqual(r.interest, 10000);
  assert.strictEqual(r.total, 110000);
  assert.deepStrictEqual(r.dueDate, new Date(2026, 11, 21));
});

test('250 000 FCFA sur 20 et 30 jours', () => {
  assert.strictEqual(simulate({ principal: 250000, days: 20 }).total, 300000);
  assert.strictEqual(simulate({ principal: 250000, days: 30 }).total, 325000);
});

test("l'échéance passe correctement d'un mois et d'une année à l'autre", () => {
  const r = simulate({ principal: 50000, days: 30, start: new Date(2026, 11, 15) });
  assert.deepStrictEqual(r.dueDate, new Date(2027, 0, 14));
});

test('durée hors limites refusée', () => {
  assert.throws(() => simulate({ principal: 50000, days: 0 }));
  assert.throws(() => simulate({ principal: 50000, days: 31 }));
  assert.throws(() => simulate({ principal: 50000, days: 12.5 }));
});
