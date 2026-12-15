/**
 * N&N Calendrier — code PIN (même fonctionnement que N&N Suivi, code séparé).
 * Le code n'est jamais enregistré en clair : seule son empreinte (SHA-256 répété, avec sel) l'est.
 * Le code empêche une autre personne qui prend le téléphone d'ouvrir l'application ;
 * il ne chiffre pas les données enregistrées dans le navigateur.
 */
(function (root) {
  'use strict';

  // ---------- SHA-256 (sans dépendre de crypto.subtle, absent des vieux navigateurs et hors https) ----------

  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function utf8Bytes(str) {
    var s = unescape(encodeURIComponent(str));
    var out = [];
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  function sha256(str) {
    var bytes = utf8Bytes(str);
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 0x100000000), lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255,
      (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);

    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

    for (var off = 0; off < bytes.length; off += 64) {
      for (var i = 0; i < 16; i++) {
        w[i] = (bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3];
      }
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[i] + w[i]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var hex = '';
    for (i = 0; i < 8; i++) hex += ('00000000' + (H[i] >>> 0).toString(16)).slice(-8);
    return hex;
  }

  var ROUNDS = 2000;
  function hashPin(pin, salt) {
    var h = salt + ':' + pin;
    for (var i = 0; i < ROUNDS; i++) h = sha256(h + ':' + pin);
    return h;
  }

  function validPin(pin) { return /^\d{4,6}$/.test(String(pin)); }

  var api = { sha256: sha256, hashPin: hashPin, validPin: validPin };

  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.SuiviLock = api; // même nom que dans N&N Suivi

  // ---------- Écran de verrouillage (navigateur) ----------

  var KEY = 'nn-calendrier-pin';
  var RELOCK_AFTER_MS = 60 * 1000;

  function read() {
    try { var r = JSON.parse(root.localStorage.getItem(KEY) || 'null'); return r && r.hash ? r : null; }
    catch (e) { return null; }
  }
  function write(rec) {
    try {
      if (rec) root.localStorage.setItem(KEY, JSON.stringify(rec));
      else root.localStorage.removeItem(KEY);
      return true;
    } catch (e) { return false; }
  }

  function newSalt() {
    var s = '';
    var c = root.crypto || root.msCrypto;
    if (c && c.getRandomValues) {
      var a = new Uint32Array(4); c.getRandomValues(a);
      for (var i = 0; i < 4; i++) s += a[i].toString(36);
    } else {
      s = Math.random().toString(36).slice(2) + Date.now().toString(36);
    }
    return s;
  }

  api.isEnabled = function () { return !!read(); };
  api.setPin = function (pin) {
    if (!validPin(pin)) throw new Error('Le code doit comporter de 4 à 6 chiffres.');
    var salt = newSalt();
    if (!write({ salt: salt, hash: hashPin(pin, salt) })) throw new Error('Impossible d\'enregistrer le code sur ce navigateur.');
  };
  api.check = function (pin) {
    var r = read();
    return !r || hashPin(String(pin), r.salt) === r.hash;
  };
  api.disable = function () { write(null); };

  var locked = false;
  var hiddenAt = 0;
  var failures = 0;
  var blockedUntil = 0;
  var onUnlock = null;
  var onForgot = null;

  function el(id) { return document.getElementById(id); }

  function setDots(n) {
    var dots = el('lock-dots').children;
    for (var i = 0; i < dots.length; i++) dots[i].className = i < n ? 'on' : '';
  }

  var entry = '';
  function message(text, isError) {
    var m = el('lock-msg');
    m.textContent = text;
    m.className = isError ? 'lock-msg error-text' : 'lock-msg';
  }

  function tryEntry() {
    if (Date.now() < blockedUntil) return;
    if (api.check(entry)) {
      failures = 0; entry = ''; setDots(0);
      unlock();
      return;
    }
    failures += 1;
    entry = ''; setDots(0);
    if (failures >= 5) {
      blockedUntil = Date.now() + 30000;
      message('Trop d\'essais. Réessayez dans 30 secondes.', true);
      setTimeout(function () { if (locked) message('Saisissez votre code', false); }, 30000);
    } else {
      message('Code incorrect. Réessayez.', true);
    }
  }

  function press(d) {
    if (!locked || Date.now() < blockedUntil) return;
    if (d === 'del') { entry = entry.slice(0, -1); setDots(entry.length); return; }
    if (d === 'ok') { if (entry.length >= 4) tryEntry(); return; }
    if (entry.length >= 6) return;
    entry += d;
    setDots(entry.length);
    // Validation automatique dès que la longueur du code enregistré est atteinte (4, 5 ou 6 chiffres).
    var r = read();
    if (r && r.len && entry.length === r.len) tryEntry();
  }

  function lock() {
    if (!api.isEnabled()) return;
    locked = true; entry = ''; setDots(0);
    message('Saisissez votre code', false);
    document.documentElement.className += ' is-locked';
    el('lock-screen').hidden = false;
  }

  function unlock() {
    locked = false;
    document.documentElement.className = document.documentElement.className.replace(/\s*is-locked/g, '');
    el('lock-screen').hidden = true;
    if (onUnlock) { var f = onUnlock; f(); }
  }

  api.lockNow = lock;
  api.isLocked = function () { return locked; };

  /** Branche l'écran de verrouillage. `unlocked` est appelé à chaque déverrouillage (et tout de suite si aucun code). */
  api.init = function (unlocked, forgot) {
    onUnlock = unlocked;
    onForgot = forgot;
    var pad = el('lock-pad');
    pad.addEventListener('click', function (e) {
      var t = e.target;
      while (t && t !== pad && !t.getAttribute('data-k')) t = t.parentNode;
      if (t && t !== pad) press(t.getAttribute('data-k'));
    });
    document.addEventListener('keydown', function (e) {
      if (!locked) return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('del');
      else if (e.key === 'Enter') press('ok');
    });
    el('lock-forgot').addEventListener('click', function () { if (onForgot) onForgot(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > RELOCK_AFTER_MS) lock();
    });
    if (api.isEnabled()) lock();
    else unlocked();
  };

  // Mémorise la longueur pour la validation automatique.
  var setPin = api.setPin;
  api.setPin = function (pin) {
    setPin(pin);
    var r = read(); r.len = String(pin).length; write(r);
  };
})(this);
