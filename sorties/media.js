/**
 * Nos sorties — photos et vidéos.
 * Elles sont gardées sur l'appareil dans IndexedDB (bien plus de place que le stockage simple du navigateur),
 * jamais envoyées sur internet. Les photos sont réduites à 1600 px ; les vidéos sont gardées telles quelles.
 * Enregistrement : { id, sortieId, type 'image'|'video', mime, name, created, blob, thumb (petite image ou null) }
 */
(function (root) {
  'use strict';
  var S = root.Sorties;
  var DB_NAME = 'nos-sorties', STORE = 'media';
  var PHOTO_MAX = 1600, THUMB_MAX = 360;
  var dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      if (!root.indexedDB) { reject(new Error('Ce navigateur ne permet pas de garder des photos.')); return; }
      var req = root.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('Stockage des photos indisponible.')); };
    });
    dbp['catch'](function () { dbp = null; });
    return dbp;
  }

  function tx(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, mode);
        var st = t.objectStore(STORE);
        var out = fn(st);
        t.oncomplete = function () { resolve(out && typeof out === 'object' && 'readyState' in out ? out.result : out); };
        t.onerror = function () { reject(t.error || new Error('Erreur de stockage.')); };
        t.onabort = function () {
          var e = t.error;
          reject(e && e.name === 'QuotaExceededError' ? new Error('Plus assez de place sur l\'appareil pour cette photo ou vidéo.') : (e || new Error('Erreur de stockage.')));
        };
      });
    });
  }

  function put(rec) { return tx('readwrite', function (st) { st.put(rec); }); }
  function get(id) { return tx('readonly', function (st) { return st.get(id); }).then(function (r) { return r || null; }); }
  function delMany(ids) {
    if (!ids || !ids.length) return Promise.resolve();
    return tx('readwrite', function (st) { ids.forEach(function (id) { st['delete'](id); }); });
  }
  function clear() { return tx('readwrite', function (st) { st.clear(); }); }
  function keys() {
    return tx('readonly', function (st) { return st.getAllKeys ? st.getAllKeys() : null; }).then(function (r) { return r || []; });
  }
  /** Parcourt les enregistrements un par un (pour la sauvegarde), sans tout charger en mémoire. */
  function each(fn) {
    return keys().then(function (ids) {
      var i = 0;
      function next() {
        if (i >= ids.length) return Promise.resolve();
        var id = ids[i++];
        return get(id).then(function (r) { return r ? fn(r, i, ids.length) : null; }).then(next);
      }
      return next();
    });
  }

  // ---------- Préparation d'un fichier choisi ----------

  function loadImage(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () { resolve({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
      img.src = url;
    });
  }

  function draw(source, w, h, max, quality) {
    var size = S.fitSize(w, h, max);
    var c = document.createElement('canvas');
    c.width = size.w; c.height = size.h;
    c.getContext('2d').drawImage(source, 0, 0, size.w, size.h);
    return new Promise(function (resolve) {
      if (c.toBlob) c.toBlob(function (b) { resolve(b); }, 'image/jpeg', quality);
      else resolve(null);
    });
  }

  function prepareImage(file) {
    // Les GIF animés sont gardés tels quels (les redessiner les figerait).
    if (file.type === 'image/gif') {
      return loadImage(file).then(function (r) {
        return draw(r.img, r.img.naturalWidth, r.img.naturalHeight, THUMB_MAX, 0.75).then(function (thumb) {
          URL.revokeObjectURL(r.url);
          return { type: 'image', mime: file.type, blob: file, thumb: thumb };
        });
      });
    }
    return loadImage(file).then(function (r) {
      var w = r.img.naturalWidth, h = r.img.naturalHeight;
      return Promise.all([draw(r.img, w, h, PHOTO_MAX, 0.86), draw(r.img, w, h, THUMB_MAX, 0.75)]).then(function (b) {
        URL.revokeObjectURL(r.url);
        var big = b[0] && b[0].size < file.size ? b[0] : file;
        return { type: 'image', mime: big.type || file.type || 'image/jpeg', blob: big, thumb: b[1] };
      });
    })['catch'](function () {
      // Format que le navigateur ne sait pas redessiner : on garde l'original, sans miniature.
      return { type: 'image', mime: file.type || 'image/jpeg', blob: file, thumb: null };
    });
  }

  function videoThumb(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var v = document.createElement('video');
      var done = false;
      function finish(b) { if (done) return; done = true; URL.revokeObjectURL(url); v.removeAttribute('src'); resolve(b || null); }
      var timer = setTimeout(function () { finish(null); }, 6000);
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.onloadeddata = function () { try { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); } catch (e) { finish(null); } };
      v.onseeked = function () {
        clearTimeout(timer);
        if (!v.videoWidth) { finish(null); return; }
        draw(v, v.videoWidth, v.videoHeight, THUMB_MAX, 0.75).then(finish, function () { finish(null); });
      };
      v.onerror = function () { clearTimeout(timer); finish(null); };
      v.src = url;
    });
  }

  /** Transforme un fichier choisi en enregistrement prêt à garder. */
  function prepare(file, sortieId) {
    var isVideo = /^video\//.test(file.type) || /\.(mp4|mov|m4v|webm|3gp)$/i.test(file.name || '');
    var p = isVideo
      ? videoThumb(file).then(function (thumb) { return { type: 'video', mime: file.type || 'video/mp4', blob: file, thumb: thumb }; })
      : prepareImage(file);
    return p.then(function (r) {
      r.id = S.uid();
      r.sortieId = sortieId;
      r.name = String(file.name || '').slice(0, 200);
      r.created = Date.now();
      return r;
    });
  }

  /** Range un fichier reçu de l'autre téléphone (avec son identifiant d'origine) et lui fait une miniature. */
  function fromDownload(id, sortieId, blob, type, thumb) {
    var mime = blob.type && blob.type !== 'application/octet-stream' ? blob.type : (type === 'video' ? 'video/mp4' : 'image/jpeg');
    var make = thumb ? Promise.resolve(thumb) : type === 'video' ? videoThumb(blob)
      : loadImage(blob).then(function (r) {
        return draw(r.img, r.img.naturalWidth, r.img.naturalHeight, THUMB_MAX, 0.75).then(function (t) { URL.revokeObjectURL(r.url); return t; });
      })['catch'](function () { return null; });
    return make.then(function (t) {
      var rec = { id: id, sortieId: sortieId, type: type, mime: mime, name: '', created: Date.now(), blob: blob, thumb: t || null };
      return put(rec).then(function () { return rec; });
    });
  }

  // ---------- Sauvegarde ----------

  function blobToBase64(blob) {
    if (!blob) return Promise.resolve('');
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result); resolve(s.slice(s.indexOf(',') + 1)); };
      r.onerror = function () { reject(r.error); };
      r.readAsDataURL(blob);
    });
  }
  function base64ToBlob(b64, mime) {
    var bin = atob(b64);
    var chunk = 1 << 16, parts = [];
    for (var off = 0; off < bin.length; off += chunk) {
      var s = bin.slice(off, off + chunk), a = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
      parts.push(a);
    }
    return new Blob(parts, { type: mime });
  }

  /** Une ligne de sauvegarde pour un enregistrement. */
  function toLine(rec) {
    return Promise.all([blobToBase64(rec.blob), blobToBase64(rec.thumb)]).then(function (b) {
      return JSON.stringify({ id: rec.id, sortieId: rec.sortieId, type: rec.type, mime: rec.mime, name: rec.name, created: rec.created, data: b[0], thumb: b[1] });
    });
  }
  function fromLine(m) {
    return { id: m.id, sortieId: m.sortieId, type: m.type, mime: m.mime, name: m.name, created: m.created,
      blob: base64ToBlob(m.data, m.mime), thumb: m.thumb ? base64ToBlob(m.thumb, 'image/jpeg') : null };
  }

  /** Lit un fichier ligne par ligne, par morceaux, sans le charger en entier. `onLine` renvoie false pour arrêter. */
  function readLines(file, onLine) {
    var CHUNK = 4 * 1024 * 1024, pos = 0, rest = '', stopped = false;
    var userLine = onLine;
    onLine = function (l) { if (stopped) return null; var r = userLine(l); if (r === false) stopped = true; return r; };
    var dec = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
    function readChunk(blob) {
      if (blob.arrayBuffer && dec) return blob.arrayBuffer().then(function (b) { return dec.decode(b, { stream: true }); });
      return new Promise(function (resolve, reject) {
        var r = new FileReader();
        r.onload = function () { resolve(String(r.result)); };
        r.onerror = function () { reject(r.error); };
        r.readAsText(blob);
      });
    }
    function step() {
      if (stopped) return Promise.resolve();
      if (pos >= file.size) {
        var last = rest; rest = '';
        return Promise.resolve(last.trim() ? onLine(last) : null);
      }
      var blob = file.slice(pos, pos + CHUNK);
      pos += CHUNK;
      return readChunk(blob).then(function (txt) {
        rest += txt;
        var lines = rest.split('\n');
        rest = lines.pop();
        var p = Promise.resolve();
        lines.forEach(function (l) { if (l.trim()) p = p.then(function () { return onLine(l); }); });
        return p.then(step);
      });
    }
    return step();
  }

  /** Demande au navigateur de ne pas effacer les données quand la place manque. */
  function persist() {
    try { if (navigator.storage && navigator.storage.persist) return navigator.storage.persist(); } catch (e) { /* rien */ }
    return Promise.resolve(false);
  }
  function estimate() {
    try { if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate(); } catch (e) { /* rien */ }
    return Promise.resolve(null);
  }

  root.Media = {
    fromDownload: fromDownload, open: open, put: put, get: get, delMany: delMany, clear: clear, keys: keys, each: each, prepare: prepare,
    toLine: toLine, fromLine: fromLine, readLines: readLines, persist: persist, estimate: estimate
  };
})(this);
