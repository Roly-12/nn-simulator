/**
 * Calculs de prêt à mensualités constantes (amortissement classique).
 * Fonctions pures, utilisables dans le navigateur et sous Node.js (tests).
 */
(function (root) {
  'use strict';

  /** Mensualité hors assurance pour un capital, un taux annuel (%) et un nombre de mois. */
  function monthlyPayment(principal, annualRatePct, months) {
    if (months <= 0) throw new Error('La durée doit être positive.');
    const r = annualRatePct / 100 / 12;
    if (r === 0) return principal / months;
    return (principal * r) / (1 - Math.pow(1 + r, -months));
  }

  /**
   * Simulation complète.
   * @param {object} p
   * @param {number} p.principal       Montant emprunté (€)
   * @param {number} p.annualRate      Taux nominal annuel (%)
   * @param {number} p.years           Durée (années)
   * @param {number} [p.insuranceRate] Taux d'assurance annuel (%) sur capital initial
   */
  function simulate({ principal, annualRate, years, insuranceRate = 0 }) {
    const months = Math.round(years * 12);
    const r = annualRate / 100 / 12;
    const payment = monthlyPayment(principal, annualRate, months);
    const insurance = (principal * insuranceRate) / 100 / 12;

    const schedule = [];
    let balance = principal;
    let totalInterest = 0;

    for (let m = 1; m <= months; m++) {
      const interest = balance * r;
      let capital = payment - interest;
      if (m === months) capital = balance; // solde l'arrondi flottant
      balance = Math.max(0, balance - capital);
      totalInterest += interest;
      schedule.push({
        month: m,
        payment: capital + interest,
        capital,
        interest,
        insurance,
        balance,
      });
    }

    const totalInsurance = insurance * months;
    return {
      months,
      monthlyPayment: payment,
      monthlyInsurance: insurance,
      monthlyTotal: payment + insurance,
      totalInterest,
      totalInsurance,
      totalCost: totalInterest + totalInsurance,
      totalRepaid: principal + totalInterest + totalInsurance,
      schedule,
    };
  }

  /** Regroupe un échéancier mensuel par année. */
  function yearly(schedule) {
    const out = [];
    for (const row of schedule) {
      const y = Math.ceil(row.month / 12);
      let acc = out[y - 1];
      if (!acc) {
        acc = out[y - 1] = { year: y, payment: 0, capital: 0, interest: 0, insurance: 0, balance: 0 };
      }
      acc.payment += row.payment;
      acc.capital += row.capital;
      acc.interest += row.interest;
      acc.insurance += row.insurance;
      acc.balance = row.balance;
    }
    return out;
  }

  const api = { monthlyPayment, simulate, yearly };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Loan = api;
})(typeof window !== 'undefined' ? window : globalThis);
