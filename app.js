(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  // Franc CFA : pas de subdivision, montants arrondis à l'unité
  const num = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  const fmt = (n) => num.format(Math.round(n)) + ' FCFA';
  const dateFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const shortDate = new Intl.DateTimeFormat('fr-FR');

  const toInputDate = (d) =>
    [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');

  $('start').value = toInputDate(new Date());
  $('year').textContent = new Date().getFullYear();

  $('amount').addEventListener('input', () => { $('amount-range').value = $('amount').value; update(); });
  $('amount-range').addEventListener('input', () => { $('amount').value = $('amount-range').value; update(); });
  $('start').addEventListener('input', update);
  document.querySelectorAll('input[name="days"]').forEach((r) => r.addEventListener('change', update));
  $('loan-form').addEventListener('submit', (e) => e.preventDefault());

  function readInputs() {
    const principal = parseFloat($('amount').value);
    const days = parseInt(document.querySelector('input[name="days"]:checked').value, 10);
    const [y, m, d] = ($('start').value || '').split('-').map(Number);

    if (!(principal > 0)) return { error: 'Veuillez saisir un montant supérieur à 0 FCFA.' };
    if (principal > 1000000000) return { error: 'Le montant ne peut pas dépasser 1 000 000 000 FCFA.' };
    if (!y || !m || !d) return { error: 'Veuillez indiquer la date du prêt.' };

    return { principal, days, start: new Date(y, m - 1, d) };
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

    $('total').textContent = fmt(res.total);
    $('due').textContent = dateFmt.format(res.dueDate);
    $('sum-amount').textContent = fmt(res.principal);
    $('sum-days').textContent = res.days + ' jours';
    $('sum-rate').textContent = res.rate + ' %';
    $('sum-interest').textContent = fmt(res.interest);
    $('sum-total').textContent = fmt(res.total);

    $('bar-capital').style.width = (res.principal / res.total) * 100 + '%';
    $('bar-interest').style.width = (res.interest / res.total) * 100 + '%';

    renderCompare(input);
  }

  function renderCompare(input) {
    const tbody = document.querySelector('#compare tbody');
    const frag = document.createDocumentFragment();
    Object.keys(Loan.RATES).map(Number).forEach((days) => {
      const r = Loan.simulate({ ...input, days });
      const tr = document.createElement('tr');
      if (days === input.days) tr.className = 'selected';
      [days + ' jours', r.rate + ' %', fmt(r.interest), fmt(r.total), shortDate.format(r.dueDate)].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = v;
        tr.appendChild(td);
      });
      frag.appendChild(tr);
    });
    tbody.replaceChildren(frag);
  }

  update();
})();
