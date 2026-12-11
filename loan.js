/**
 * Calculs du prêt de courte durée N&N Investissement.
 * Taux fixe selon la durée, appliqué une seule fois au montant emprunté,
 * remboursement en une fois à l'échéance.
 * Grille de base : 10 j = 10 %, 20 j = 20 %, 30 j = 30 %, soit 1 % par jour ;
 * les durées intermédiaires (12, 15, 25, 28 jours…) suivent la même règle.
 * Fonctions pures, utilisables dans le navigateur et sous Node.js (tests).
 */
(function (root) {
  'use strict';

  /** Taux par jour de prêt, en %. */
  const DAILY_RATE = 1;
  /** Durées autorisées, en jours. */
  const MIN_DAYS = 1;
  const MAX_DAYS = 30;
  /** Durées de référence proposées en raccourci. */
  const BASE_DAYS = [10, 20, 30];

  /** Taux (%) pour une durée en jours. */
  function rateFor(days) {
    if (!Number.isInteger(days) || days < MIN_DAYS || days > MAX_DAYS) {
      throw new Error('La durée doit être un nombre entier de jours entre ' + MIN_DAYS + ' et ' + MAX_DAYS + '.');
    }
    return days * DAILY_RATE;
  }

  /** Ajoute un nombre de jours à une date (sans modifier l'originale). */
  function addDays(date, days) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() + days);
    return d;
  }

  /**
   * @param {object} p
   * @param {number} p.principal Montant emprunté (FCFA)
   * @param {number} p.days      Durée en jours (1 à 30)
   * @param {Date}   [p.start]   Date du prêt
   */
  function simulate({ principal, days, start = new Date() }) {
    const rate = rateFor(days);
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

  const api = { DAILY_RATE, MIN_DAYS, MAX_DAYS, BASE_DAYS, rateFor, addDays, simulate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Loan = api;
})(typeof window !== 'undefined' ? window : globalThis);
