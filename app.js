(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  // Franc CFA : pas de subdivision, montants arrondis à l'unité
  const num = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  const fmt = (n) => num.format(Math.round(n)) + '\u00a0FCFA';

  const pairs = [
    ['amount', 'amount-range'],
    ['rate', 'rate-range'],
    ['years', 'years-range'],
  ];

  let last = null;

  // Synchronise les champs numériques et les curseurs
  pairs.forEach(([num, range]) => {
    $(num).addEventListener('input', () => { $(range).value = $(num).value; update(); });
    $(range).addEventListener('input', () => { $(num).value = $(range).value; update(); });
  });
  $('insurance').addEventListener('input', update);
  $('monthly-view').addEventListener('change', renderTable);
  $('export-csv').addEventListener('click', exportCsv);
  $('loan-form').addEventListener('submit', (e) => e.preventDefault());
  $('year').textContent = new Date().getFullYear();

  function readInputs() {
    const principal = parseFloat($('amount').value);
    const annualRate = parseFloat($('rate').value);
    const years = parseInt($('years').value, 10);
    const insuranceRate = parseFloat($('insurance').value) || 0;

    if (!(principal > 0)) return { error: 'Veuillez saisir un montant supérieur à 0 FCFA.' };
    if (principal > 5000000000) return { error: 'Le montant ne peut pas dépasser 5 000 000 000 FCFA.' };
    if (!(annualRate >= 0) || annualRate > 30) return { error: 'Le taux doit être compris entre 0 % et 30 %.' };
    if (!(years >= 1) || years > 40) return { error: 'La durée doit être comprise entre 1 et 40 ans.' };
    if (insuranceRate < 0 || insuranceRate > 5) return { error: "Le taux d'assurance doit être compris entre 0 % et 5 %." };

    return { principal, annualRate, years, insuranceRate };
  }

  function update() {
    const input = readInputs();
    const err = $('error');
    if (input.error) {
      err.textContent = input.error;
      err.hidden = false;
      return;
    }
    err.hidden = true;

    const res = Loan.simulate(input);
    last = { input, res };

    $('monthly-total').textContent = fmt(res.monthlyTotal);
    $('monthly-loan').textContent = fmt(res.monthlyPayment);
    $('monthly-ins').textContent = fmt(res.monthlyInsurance);
    $('sum-amount').textContent = fmt(input.principal);
    $('sum-interest').textContent = fmt(res.totalInterest);
    $('sum-insurance').textContent = fmt(res.totalInsurance);
    $('sum-cost').textContent = fmt(res.totalCost);
    $('sum-total').textContent = fmt(res.totalRepaid);

    const t = res.totalRepaid;
    $('bar-capital').style.width = (input.principal / t) * 100 + '%';
    $('bar-interest').style.width = (res.totalInterest / t) * 100 + '%';
    $('bar-insurance').style.width = (res.totalInsurance / t) * 100 + '%';

    renderTable();
  }

  function rows() {
    if (!last) return [];
    const monthly = $('monthly-view').checked;
    return monthly
      ? last.res.schedule.map((r) => ({ label: 'Mois ' + r.month, ...r }))
      : Loan.yearly(last.res.schedule).map((r) => ({ label: 'Année ' + r.year, ...r }));
  }

  function renderTable() {
    $('col-period').textContent = $('monthly-view').checked ? 'Mois' : 'Année';
    const tbody = document.querySelector('#schedule tbody');
    const frag = document.createDocumentFragment();
    for (const r of rows()) {
      const tr = document.createElement('tr');
      [r.label, fmt(r.payment + r.insurance), fmt(r.capital), fmt(r.interest), fmt(r.insurance), fmt(r.balance)]
        .forEach((v) => {
          const td = document.createElement('td');
          td.textContent = v;
          tr.appendChild(td);
        });
      frag.appendChild(tr);
    }
    tbody.replaceChildren(frag);
  }

  function exportCsv() {
    if (!last) return;
    const n = (x) => Math.round(x).toString();
    const header = ['Période', 'Échéance assurance incluse (FCFA)', 'Capital remboursé (FCFA)', 'Intérêts (FCFA)', 'Assurance (FCFA)', 'Capital restant dû (FCFA)'];
    const lines = [header.join(';')].concat(
      rows().map((r) => [r.label, n(r.payment + r.insurance), n(r.capital), n(r.interest), n(r.insurance), n(r.balance)].join(';'))
    );
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tableau-amortissement-nn-investissement.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  update();
})();
