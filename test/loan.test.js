const test = require('node:test');
const assert = require('node:assert');
const { monthlyPayment, simulate, yearly } = require('../loan.js');

const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('mensualité classique : 150 000 € à 3,5 % sur 20 ans', () => {
  close(monthlyPayment(150000, 3.5, 240), 869.93);
});

test('taux nul : capital divisé par le nombre de mois', () => {
  close(monthlyPayment(12000, 0, 12), 1000);
});

test('le capital est entièrement remboursé', () => {
  const res = simulate({ principal: 200000, annualRate: 4, years: 25, insuranceRate: 0.3 });
  assert.strictEqual(res.schedule.length, 300);
  close(res.schedule.at(-1).balance, 0);
  const capital = res.schedule.reduce((s, r) => s + r.capital, 0);
  close(capital, 200000);
});

test('assurance et coût total', () => {
  const res = simulate({ principal: 100000, annualRate: 3, years: 10, insuranceRate: 0.36 });
  close(res.monthlyInsurance, 30);
  close(res.totalInsurance, 3600);
  close(res.totalCost, res.totalInterest + 3600);
  close(res.totalRepaid, 100000 + res.totalCost);
});

test('regroupement annuel', () => {
  const res = simulate({ principal: 50000, annualRate: 5, years: 5 });
  const y = yearly(res.schedule);
  assert.strictEqual(y.length, 5);
  close(y.reduce((s, r) => s + r.interest, 0), res.totalInterest);
});
