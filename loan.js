/**
 * Calculs du prêt de courte durée N&N Investissement.
 * Taux fixe selon la durée, appliqué une seule fois au montant emprunté,
 * remboursement en une fois à l'échéance.
 * Fonctions pures, utilisables dans le navigateur et sous Node.js (tests).
 */
(function (root) {
  'use strict';

  /** Grille des taux : durée en jours -> taux en %. */
  const RATES = { 10: 10, 20: 20, 30: 30 };

  /** Ajoute un nombre de jours à une date (sans modifier l'originale). */
  function addDays(date, days) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() + days);
    return d;
  }

  /**
   * @param {object} p
   * @param {number} p.principal Montant emprunté (FCFA)
   * @param {number} p.days      Durée : 10, 20 ou 30 jours
   * @param {Date}   [p.start]   Date du prêt
   */
  function simulate({ principal, days, start = new Date() }) {
    const rate = RATES[days];
    if (rate === undefined) throw new Error('Durée non proposée : ' + days + ' jours.');
    if (!(principal > 0)) throw new Error('Le montant doit être positif.');
    const interest = Math.round((principal * rate) / 100);
    return {
      principal,
      days,
      rate,
      interest,
      total: principal + interest,
      dueDate: addDays(start, days),
    };
  }

  const api = { RATES, addDays, simulate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Loan = api;
})(typeof window !== 'undefined' ? window : globalThis);
