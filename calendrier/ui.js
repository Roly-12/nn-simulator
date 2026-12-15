/* N&N Calendrier — outils d'interface : création d'éléments, fenêtre de saisie.
   (Repris de N&N Suivi.) Écrit sans syntaxe récente pour les navigateurs de téléphone plus anciens. */
(function (root) {
  'use strict';

  var A = root.Agenda;
    var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
    'septembre', 'octobre', 'novembre', 'décembre'];
  var MOIS_COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  function $(id) { return document.getElementById(id); }
  function qsa(sel, rootEl) { return Array.prototype.slice.call((rootEl || document).querySelectorAll(sel)); }

  /** Création d'élément : h('div', { className: 'x', onclick: fn }, [enfants ou texte]) */
  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else if (k === 'className' || k === 'textContent' || k === 'value' || k === 'checked') el[k] = v;
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    (children === undefined ? [] : [].concat(children)).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  function today() { return A.toISO(new Date()); }
  function monthLabel(m) { var p = m.split('-'); return MOIS[Number(p[1]) - 1] + ' ' + p[0]; }
  function monthShort(m) { var p = m.split('-'); return MOIS_COURT[Number(p[1]) - 1]; }
  function shortDate(iso) { var p = iso.split('-'); return Number(p[2]) + ' ' + MOIS_COURT[Number(p[1]) - 1] + ' ' + p[0]; }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    if (root.navigator && root.navigator.msSaveBlob) { root.navigator.msSaveBlob(blob, name); return; }
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // ---------- Fenêtre de saisie ----------

  var modalState = null;

  function closeModal() {
    if (!modalState) return;
    $('modal').hidden = true;
    document.body.className = document.body.className.replace(/\s*modal-open/g, '');
    var back = modalState.returnFocus, pageY = modalState.pageY;
    modalState = null;
    if (/\bmodal-page\b/.test(document.body.className)) {
      // Mode page (téléphone) : on retrouve la page là où on l'avait laissée.
      document.body.className = document.body.className.replace(/\s*modal-page/g, '');
      if (pageY) root.scrollTo(0, pageY);
      return;
    }
    if (back && back.focus) back.focus();
  }

  function fieldControl(f) {
    var id = 'mf-' + f.name;
    var input;
    if (f.type === 'select') {
      input = h('select', { id: id, name: f.name });
      (f.options || []).forEach(function (o) { input.appendChild(h('option', { value: o.value }, o.label)); });
      if (f.value !== undefined) input.value = f.value;
    } else if (f.type === 'checkbox') {
      input = h('input', { type: 'checkbox', id: id, name: f.name, checked: !!f.value });
      return h('div', { className: 'field' }, [h('label', { className: 'check' }, [input, ' ' + f.label]),
        f.hint ? h('small', { className: 'hint' }, f.hint) : null]);
    } else if (f.type === 'textarea') {
      input = h('textarea', { id: id, name: f.name, rows: '3', maxlength: '1000', placeholder: f.placeholder || null });
      input.value = f.value || '';
    } else if (f.type === 'info') {
      return h('div', { className: 'field modal-info' }, f.label);
    } else {
      var t = f.type === 'amount' ? 'number' : (f.type || 'text');
      input = h('input', {
        type: t, id: id, name: f.name, value: f.value === undefined || f.value === null ? '' : String(f.value),
        inputmode: f.type === 'amount' ? 'numeric' : null, step: f.type === 'amount' ? '1' : null,
        min: f.type === 'amount' && !f.allowNegative ? '0' : null, maxlength: f.type === 'text' ? (f.max || '120') : null,
        placeholder: f.placeholder || null
      });
      if (f.type === 'amount') input = h('div', { className: 'input-wrap' }, [input, h('span', { className: 'unit' }, 'FCFA')]);
    }
    return h('div', { className: 'field' + (f.half ? ' half' : ''), 'data-field': f.name }, [
      h('label', { 'for': id }, [f.label, f.optional ? h('span', { className: 'optional' }, ' (facultatif)') : null]),
      input,
      f.hint ? h('small', { className: 'hint' }, f.hint) : null
    ]);
  }

  /**
   * Ouvre une fenêtre de saisie.
   * opts : { title, fields: [...], submit: 'Enregistrer', onSubmit(values) (lève une erreur pour la montrer),
   *          onChange(name, values, api), danger: { label, onClick } }
   */
  function openForm(opts) {
    var form = clear($('modal-form'));
    $('modal-title').textContent = opts.title;
    var rows = null;
    opts.fields.forEach(function (f) {
      var node = fieldControl(f);
      if (f.half) {
        if (!rows) { rows = h('div', { className: 'field-row' }); form.appendChild(rows); }
        rows.appendChild(node);
        if (rows.children.length === 2) rows = null;
      } else { rows = null; form.appendChild(node); }
    });
    var err = h('p', { className: 'error', role: 'alert', hidden: true });
    form.appendChild(err);
    var actions = h('div', { className: 'modal-actions' }, [
      h('div', { className: 'btn-row' }, [
        opts.danger ? h('button', { type: 'button', className: 'btn danger', onclick: function () {
          if (opts.danger.onClick() !== false) closeModal();
        } }, opts.danger.label) : null,
        opts.extra ? h('button', { type: 'button', className: 'btn ghost', onclick: function () { opts.extra.onClick(); } }, opts.extra.label) : null
      ]),
      h('div', { className: 'btn-row' }, [
        h('button', { type: 'button', className: 'btn ghost', onclick: closeModal }, 'Annuler'),
        h('button', { type: 'submit', className: 'btn' }, opts.submit || 'Enregistrer')
      ])
    ]);
    form.appendChild(actions);

    function values() {
      var v = {};
      opts.fields.forEach(function (f) {
        var el = $('mf-' + f.name);
        if (!el) return;
        v[f.name] = f.type === 'checkbox' ? el.checked : el.value;
      });
      return v;
    }
    var api = {
      values: values,
      setOptions: function (name, options, value) {
        var sel = clear($('mf-' + name));
        options.forEach(function (o) { sel.appendChild(h('option', { value: o.value }, o.label)); });
        if (value !== undefined) sel.value = value;
      },
      field: function (name) { return $('mf-' + name); }
    };
    if (opts.onChange) {
      form.onchange = function (e) { var n = e.target && e.target.name; if (n) opts.onChange(n, values(), api); };
    } else { form.onchange = null; }

    form.onsubmit = function (e) {
      e.preventDefault();
      try {
        if (opts.onSubmit(values(), api) !== false) closeModal();
      } catch (ex) { err.textContent = ex.message; err.hidden = false; }
    };

    var wasOpen = !!modalState;
    modalState = { returnFocus: document.activeElement, pageY: wasOpen ? 0 : (root.pageYOffset || 0) };
    $('modal').hidden = false;
    if (isTouch()) {
      // Sur téléphone, la saisie s'affiche comme une page normale et non comme une fenêtre posée
      // par-dessus : sur iPhone (app installée sur l'écran d'accueil), une fenêtre fixe par-dessus
      // la page peut empêcher le clavier de sortir.
      if (!/\bmodal-page\b/.test(document.body.className)) document.body.className += ' modal-page';
      root.scrollTo(0, 0);
    } else if (!/\bmodal-open\b/.test(document.body.className)) document.body.className += ' modal-open';
    if (opts.onChange) opts.onChange('', values(), api);
    fitModal();
    var card = form.parentNode;
    card.scrollTop = 0;
    if (isTouch()) {
      // Sur téléphone (surtout l'app installée sur l'écran d'accueil d'un iPhone), placer le curseur
      // automatiquement ne fait pas sortir le clavier, et toucher ensuite ce champ ne le fait plus
      // sortir non plus. On ne place donc pas le curseur : le clavier sort quand on touche un champ.
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      card.setAttribute('tabindex', '-1');
      try { card.focus({ preventScroll: true }); } catch (e1) { /* rien */ }
    } else {
      var first = form.querySelector('input:not([type=checkbox]), select');
      if (first && first.focus) { try { first.focus(); } catch (e2) { /* rien */ } }
    }
  }

  function isTouch() {
    try {
      return !!(root.matchMedia && root.matchMedia('(hover: none), (pointer: coarse)').matches) ||
        ('ontouchstart' in root && !(root.matchMedia && root.matchMedia('(pointer: fine)').matches));
    } catch (e) { return false; }
  }

  // Quand le clavier est ouvert, la fenêtre se place au-dessus de lui (sinon le clavier cache les champs).
  function fitModal() {
    var m = $('modal'), vv = root.visualViewport;
    if (!m || !vv) return;
    if (/\bmodal-page\b/.test(document.body.className)) { m.style.top = ''; m.style.height = ''; m.style.bottom = ''; return; }
    m.style.top = vv.offsetTop + 'px';
    m.style.height = vv.height + 'px';
    m.style.bottom = 'auto';
  }
  if (root.visualViewport) {
    root.visualViewport.addEventListener('resize', fitModal);
    root.visualViewport.addEventListener('scroll', fitModal);
  }
  // Le champ touché reste visible au-dessus du clavier.
  if (root.document) {
    root.document.addEventListener('focusin', function (e) {
      var t = e.target;
      if (!modalState || !t || !/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
      setTimeout(function () {
        if (document.activeElement === t && t.scrollIntoView) { try { t.scrollIntoView({ block: 'center' }); } catch (e3) { t.scrollIntoView(false); } }
      }, 350);
    });
  }

  root.UI = {
    $: $, qsa: qsa, h: h, clear: clear, today: today, download: download,
    openForm: openForm, closeModal: closeModal, isModalOpen: function () { return !!modalState; }
  };
})(this);
