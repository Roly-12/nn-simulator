/* Interface du simulateur. Écrit sans syntaxe récente pour fonctionner
   aussi sur les navigateurs de téléphone plus anciens. */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function showError(msg) {
    var err = $('error');
    if (!err) return;
    err.textContent = msg;
    err.hidden = false;
  }

  // Toute erreur inattendue s'affiche dans la page au lieu de tout bloquer en silence
  window.addEventListener('error', function (e) {
    showError('Une erreur empêche le calcul (' + (e.message || 'inconnue') + '). Rechargez la page.');
  });

  if (!window.Loan) {
    showError('Le module de calcul ne s’est pas chargé. Rechargez la page.');
    return;
  }

  function group(n) {
    // Séparateur de milliers « 1 000 000 », sans dépendre d'Intl
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }
  function fmt(n) { return group(n) + ' FCFA'; }

  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
    'septembre', 'octobre', 'novembre', 'décembre'];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function longDate(d) {
    return JOURS[d.getDay()] + ' ' + (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + MOIS[d.getMonth()] + ' ' + d.getFullYear();
  }
  function shortDate(d) { return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(); }
  function toInputDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  function on(el, events, fn) {
    events.split(' ').forEach(function (ev) { el.addEventListener(ev, fn); });
  }

  $('start').value = toInputDate(new Date());
  $('year').textContent = new Date().getFullYear();

  [['amount', 'amount-range'], ['days', 'days-range']].forEach(function (pair) {
    var num = $(pair[0]), range = $(pair[1]);
    on(num, 'input change keyup', function () { range.value = num.value; update(); });
    on(range, 'input change', function () { num.value = range.value; update(); });
  });
  on($('start'), 'input change', update);

  var choices = document.querySelectorAll('.choice');
  Array.prototype.forEach.call(choices, function (btn) {
    btn.addEventListener('click', function () {
      $('days').value = $('days-range').value = btn.getAttribute('data-days');
      update();
    });
  });

  $('loan-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (update()) {
      var res = document.querySelector('.results');
      if (res && res.scrollIntoView && window.innerWidth < 800) res.scrollIntoView({ behavior: 'smooth' });
    }
  });

  function readInputs() {
    var principal = parseFloat(String($('amount').value).replace(/\s/g, '').replace(',', '.'));
    var days = Number($('days').value);
    var parts = String($('start').value || '').split('-');
    var y = Number(parts[0]), m = Number(parts[1]), d = Number(parts[2]);

    if (!(principal > 0)) return { error: 'Veuillez saisir un montant supérieur à 0 FCFA.' };
    if (principal > 1000000000) return { error: 'Le montant ne peut pas dépasser 1 000 000 000 FCFA.' };
    if (!(days >= Loan.MIN_DAYS && days <= Loan.MAX_DAYS && Math.floor(days) === days)) {
      return { error: 'La durée doit être un nombre entier de jours entre ' + Loan.MIN_DAYS + ' et ' + Loan.MAX_DAYS + '.' };
    }
    var start = (y && m && d) ? new Date(y, m - 1, d) : new Date();
    return { principal: principal, days: days, start: start };
  }

  function update() {
    var input = readInputs();
    if (input.error) { showError(input.error); return false; }
    $('error').hidden = true;

    Array.prototype.forEach.call(choices, function (btn) {
      btn.setAttribute('aria-pressed', String(Number(btn.getAttribute('data-days')) === input.days));
    });

    var res = Loan.simulate(input);

    $('total').textContent = fmt(res.total);
    $('due').textContent = longDate(res.dueDate);
    $('sum-amount').textContent = fmt(res.principal);
    $('sum-days').textContent = res.days + ' jours';
    $('sum-rate').textContent = res.rate + ' %';
    $('sum-interest').textContent = fmt(res.interest);
    $('sum-total').textContent = fmt(res.total);

    $('bar-capital').style.width = (res.principal / res.total) * 100 + '%';
    $('bar-interest').style.width = (res.interest / res.total) * 100 + '%';

    renderCompare(input);
    return true;
  }

  function renderCompare(input) {
    var tbody = document.querySelector('#compare tbody');
    var list = Loan.BASE_DAYS.slice();
    if (list.indexOf(input.days) === -1) list.push(input.days);
    list.sort(function (a, b) { return a - b; });

    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
    list.forEach(function (days) {
      var r = Loan.simulate({ principal: input.principal, days: days, start: input.start });
      var tr = document.createElement('tr');
      if (days === input.days) tr.className = 'selected';
      [days + ' jours', r.rate + ' %', fmt(r.interest), fmt(r.total), shortDate(r.dueDate)].forEach(function (v) {
        var td = document.createElement('td');
        td.textContent = v;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  update();
})();
