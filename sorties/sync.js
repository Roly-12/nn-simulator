/**
 * Nos sorties — synchronisation en direct entre les deux téléphones (Supabase).
 *
 * - Chaque modification locale est mise dans une file d'attente (gardée sur le téléphone) puis envoyée dès qu'il y a du réseau.
 * - Les modifications de l'autre arrivent en direct ; au retour du réseau, tout ce qui a été manqué est rattrapé.
 * - Pour une même sortie, la version modifiée le plus récemment gagne ; une suppression passe aussi chez l'autre.
 * - Photos et vidéos : envoyées dans le stockage privé de l'espace. Les photos reçues sont téléchargées tout de suite,
 *   les vidéos seulement quand on les ouvre (pour ne pas vider le forfait internet).
 */
(function (root) {
  'use strict';
  var S = root.Sorties, M = root.Media;
  var CFG_KEY = 'nos-sorties-cloud', BOX_KEY = 'nos-sorties-outbox', STATE_KEY = 'nos-sorties-sync';
  var MAX_UPLOAD = 50 * 1024 * 1024; // limite par fichier de l'offre gratuite de Supabase

  function readJSON(k, def) { try { return JSON.parse(root.localStorage.getItem(k) || 'null') || def; } catch (e) { return def; } }
  function writeJSON(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* plein */ } }

  // ---------- Accès au serveur (Supabase) ----------

  function supabaseAdapter(url, key) {
    var client = root.supabase.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'nos-sorties-auth' } });
    function chk(r) { if (r.error) throw new Error(frenchError(r.error)); return r.data; }
    return {
      user: function () { return client.auth.getSession().then(function (r) { return r.data && r.data.session ? r.data.session.user : null; }); },
      signUp: function (email, pw) {
        return client.auth.signUp({ email: email, password: pw }).then(function (r) { chk(r); return { needsConfirm: !r.data.session }; });
      },
      signIn: function (email, pw) { return client.auth.signInWithPassword({ email: email, password: pw }).then(chk); },
      signOut: function () { return client.auth.signOut().then(function () { /* rien */ }); },
      myCouple: function () {
        return client.from('couples').select('id,code').limit(1).then(function (r) { var d = chk(r); return d && d[0] ? d[0] : null; });
      },
      rpc: function (name, args) { return client.rpc(name, args).then(chk); },
      pull: function (since) {
        var out = [];
        function page() {
          return client.from('items').select('id,kind,data,updated,deleted,rev').gt('rev', since).order('rev', { ascending: true }).range(0, 499)
            .then(function (r) {
              var rows = chk(r) || [];
              out = out.concat(rows);
              if (rows.length === 500) { since = rows[rows.length - 1].rev; return page(); }
              return out;
            });
        }
        return page();
      },
      subscribe: function (coupleId, onRow, onStatus) {
        var ch = client.channel('items-' + coupleId)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: 'couple_id=eq.' + coupleId }, function (p) { if (p.new && p.new.id) onRow(p.new); })
          .subscribe(function (status) { onStatus(status); });
        return function () { client.removeChannel(ch); };
      },
      upload: function (path, blob, mime) {
        return client.storage.from('media').upload(path, blob, { upsert: true, contentType: mime }).then(chk);
      },
      download: function (path) { return client.storage.from('media').download(path).then(chk); },
      remove: function (paths) { return client.storage.from('media').remove(paths).then(chk); }
    };
  }

  function frenchError(e) {
    var m = String(e && (e.message || e.error_description || e) || '');
    if (/Invalid login credentials/i.test(m)) return 'E-mail ou mot de passe incorrect.';
    if (/Email not confirmed/i.test(m)) return 'Confirmez d\'abord votre adresse : ouvrez l\'e-mail reçu et touchez le lien.';
    if (/already registered|already been registered/i.test(m)) return 'Un compte existe déjà avec cet e-mail : utilisez « Se connecter ».';
    if (/Password should be at least/i.test(m)) return 'Le mot de passe doit faire au moins 6 caractères.';
    if (/invalid.*email|Unable to validate email/i.test(m)) return 'Adresse e-mail invalide.';
    if (/rate limit/i.test(m)) return 'Trop d\'essais. Réessayez dans quelques minutes.';
    if (/maximum allowed size|Payload too large|too large/i.test(m)) return 'Fichier trop lourd pour être partagé (50 Mo au plus).';
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return 'Pas de connexion internet.';
    return m || 'Erreur inconnue.';
  }

  // ---------- État ----------

  var app = null;          // { data(), save(), changed(), formOpen() }
  var api = null;
  var cfg = readJSON(CFG_KEY, {});
  var box = readJSON(BOX_KEY, { items: {}, up: [], rm: [] });
  var st = readJSON(STATE_KEY, { couple: null, code: '', rev: 0, email: '' });
  var status = 'off';      // off | login | space | connecting | live | offline | error
  var detail = '';
  var unsub = null, flushing = false, pulling = false, again = false;
  var downloads = {}, dlQueue = [], dlRunning = false;
  var listeners = [];

  function saveBox() { writeJSON(BOX_KEY, box); }
  function saveSt() { writeJSON(STATE_KEY, st); }
  function emit() { listeners.forEach(function (f) { try { f(); } catch (e) { /* rien */ } }); }
  function setStatus(s, d) { status = s; detail = d || ''; emit(); }

  function config() {
    var c = root.NOS_SORTIES_CLOUD || {};
    return { url: cfg.url || c.url || '', key: cfg.key || c.key || '' };
  }
  function makeApi() {
    if (root.SORTIES_SYNC_ADAPTER) return root.SORTIES_SYNC_ADAPTER; // pour les essais
    var c = config();
    if (!c.url || !c.key || !root.supabase) return null;
    try { return supabaseAdapter(c.url, c.key); } catch (e) { return null; }
  }
  function online() { return root.navigator.onLine !== false; }

  function pendingCount() { return Object.keys(box.items).length + box.up.length; }

  // ---------- File d'attente ----------

  function queue(kind, x) {
    if (!st.couple) return;
    var row = S.toRow(kind, x);
    box.items[row.id] = row;
    saveBox(); kick();
  }
  function queueDelete(kind, id, at) {
    if (!st.couple) return;
    box.items[id] = { id: id, kind: kind, data: null, updated: at || Date.now(), deleted: true };
    saveBox(); kick();
  }
  function queueMedia(ids) {
    if (!st.couple || !ids || !ids.length) return;
    ids.forEach(function (id) { if (box.up.indexOf(id) < 0) box.up.push(id); });
    saveBox(); kick();
  }
  function queueMediaDelete(ids) {
    if (!st.couple || !ids || !ids.length) return;
    ids.forEach(function (id) {
      box.up = box.up.filter(function (x) { return x !== id; });
      [st.couple + '/' + id, st.couple + '/' + id + '.t'].forEach(function (p) { if (box.rm.indexOf(p) < 0) box.rm.push(p); });
    });
    saveBox(); kick();
  }

  var kickTimer = null;
  function kick() { clearTimeout(kickTimer); kickTimer = setTimeout(flush, 300); emit(); }

  /** Types (photo / vidéo) des fichiers d'une sortie, pour que l'autre téléphone sache quoi télécharger. */
  function withTypes(s) {
    var copy = JSON.parse(JSON.stringify(s));
    var mt = S.cleanTypes(s.mt);
    return Promise.all((s.media || []).map(function (id) {
      return M.get(id).then(function (r) { if (r) mt[id] = r.type === 'video' ? 'v' : 'i'; }, function () { /* rien */ });
    })).then(function () { copy.mt = mt; return copy; });
  }

  function flush() {
    if (!api || !st.couple || !online()) { refreshStatus(); return Promise.resolve(); }
    if (flushing) { again = true; return Promise.resolve(); }
    flushing = true;
    var ids = Object.keys(box.items);
    var p = Promise.resolve();
    ids.forEach(function (id) {
      p = p.then(function () {
        var row = box.items[id];
        if (!row) return null;
        var ready = row.kind === 'sortie' && !row.deleted ? withTypes(row.data) : Promise.resolve(row.data);
        return ready.then(function (data) {
          return api.rpc('put_item', { p_id: row.id, p_kind: row.kind, p_data: data, p_updated: row.updated, p_deleted: !!row.deleted });
        }).then(function () {
          if (box.items[id] === row || (box.items[id] && box.items[id].updated === row.updated)) delete box.items[id];
          saveBox(); emit();
        });
      });
    });
    // Fichiers à supprimer
    p = p.then(function () {
      if (!box.rm.length) return null;
      var paths = box.rm.slice(0, 100);
      return api.remove(paths).then(function () { box.rm = box.rm.filter(function (x) { return paths.indexOf(x) < 0; }); saveBox(); emit(); });
    });
    // Photos et vidéos à envoyer, une à une
    p = p.then(function upNext() {
      if (!box.up.length) return null;
      var id = box.up[0];
      return M.get(id).then(function (r) {
        if (!r || !r.blob) return null; // supprimée entre-temps, ou reçue de l'autre
        if (r.blob.size > MAX_UPLOAD) { r.tooBig = true; return M.put(r); }
        setStatus('connecting', 'Envoi des photos et vidéos (' + box.up.length + ' restante' + (box.up.length > 1 ? 's' : '') + ')…');
        return api.upload(st.couple + '/' + id, r.blob, r.mime).then(function () {
          return r.thumb ? api.upload(st.couple + '/' + id + '.t', r.thumb, 'image/jpeg') : null;
        });
      }).then(function () {
        box.up = box.up.filter(function (x) { return x !== id; }); saveBox(); emit();
        return upNext();
      });
    });
    return p.then(function () {
      flushing = false;
      refreshStatus();
      if (again) { again = false; return flush(); }
    }, function (e) {
      flushing = false;
      refreshStatus(frenchError(e));
      setTimeout(kick, 15000);
    });
  }

  // ---------- Réception ----------

  function applyRows(rows) {
    if (!rows.length) return;
    var data = app.data(), changed = false;
    rows.forEach(function (row) {
      if (row.rev && row.rev > st.rev) st.rev = row.rev;
      // Notre propre modification encore en attente, plus récente : elle gagnera à l'envoi.
      var mine = box.items[row.id];
      if (mine && mine.updated >= Number(row.updated)) return;
      if (S.applyRemote(data, row)) changed = true;
    });
    saveSt();
    if (changed) {
      app.save();
      app.changed();
      fetchMissing();
    }
  }

  function pull() {
    if (!api || !st.couple || !online() || pulling) return Promise.resolve();
    pulling = true;
    return api.pull(st.rev || 0).then(function (rows) { pulling = false; applyRows(rows); refreshStatus(); }, function (e) {
      pulling = false; refreshStatus(frenchError(e));
    });
  }

  function connect() {
    if (unsub) { unsub(); unsub = null; }
    if (!api || !st.couple) return;
    setStatus('connecting', 'Connexion…');
    unsub = api.subscribe(st.couple, function (row) { applyRows([row]); }, function (s) {
      if (s === 'SUBSCRIBED') { pull(); flush(); refreshStatus(); }
      else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') { live = false; refreshStatus(); }
      if (s === 'SUBSCRIBED') { live = true; refreshStatus(); }
    });
    pull().then(flush);
    fetchMissing();
  }
  var live = false;

  function refreshStatus(err) {
    if (!api) { setStatus('off'); return; }
    if (!st.couple) { setStatus(st.email ? 'space' : 'login'); return; }
    var n = pendingCount();
    if (!online()) { setStatus('offline', n ? n + ' modification' + (n > 1 ? 's' : '') + ' en attente' : ''); return; }
    if (err) { setStatus('error', err); return; }
    if (flushing && box.up.length) return; // le message d'envoi est déjà affiché
    if (n) { setStatus('connecting', 'Envoi de ' + n + ' modification' + (n > 1 ? 's' : '') + '…'); return; }
    setStatus(live ? 'live' : 'connecting', live ? '' : 'Connexion…');
  }

  // ---------- Téléchargement des photos et vidéos de l'autre ----------

  function knownTypes() {
    var t = {};
    app.data().sorties.forEach(function (s) { (s.media || []).forEach(function (id) { t[id] = { sortie: s.id, v: s.mt && s.mt[id] === 'v' }; }); });
    return t;
  }

  /** Repère les fichiers des sorties qu'on n'a pas encore et les télécharge (vidéos : miniature seulement). */
  function fetchMissing() {
    if (!api || !st.couple) return;
    var t = knownTypes();
    M.keys().then(function (have) {
      var h = {}; have.forEach(function (id) { h[id] = 1; });
      Object.keys(t).forEach(function (id) {
        if (!h[id] && dlQueue.indexOf(id) < 0 && box.up.indexOf(id) < 0) dlQueue.push(id);
      });
      runDownloads();
    });
  }
  function runDownloads() {
    if (dlRunning || !dlQueue.length || !online()) return;
    dlRunning = true;
    var id = dlQueue.shift();
    var info = knownTypes()[id];
    var p = !info ? Promise.resolve() : info.v
      ? api.download(st.couple + '/' + id + '.t').then(function (thumb) {
        return M.put({ id: id, sortieId: info.sortie, type: 'video', mime: 'video/mp4', name: '', created: Date.now(), blob: null, thumb: thumb, remote: true });
      }, function () {
        return M.put({ id: id, sortieId: info.sortie, type: 'video', mime: 'video/mp4', name: '', created: Date.now(), blob: null, thumb: null, remote: true });
      })
      : api.download(st.couple + '/' + id).then(function (blob) { return M.fromDownload(id, info.sortie, blob, 'image'); });
    p.then(function () { app.mediaArrived(id); }, function () { /* l'autre ne l'a peut-être pas encore envoyée : on réessaiera */ })
      .then(function () { dlRunning = false; runDownloads(); });
  }

  /** Renvoie l'enregistrement complet (avec le fichier), en téléchargeant la vidéo si besoin. */
  function ensureMedia(id) {
    return M.get(id).then(function (r) {
      if (r && r.blob) return r;
      if (!api || !st.couple) return r;
      if (!downloads[id]) {
        downloads[id] = api.download(st.couple + '/' + id).then(function (blob) {
          var info = knownTypes()[id] || {};
          return M.fromDownload(id, info.sortie || (r && r.sortieId) || '', blob, info.v ? 'video' : 'image', r && r.thumb);
        }).then(function (rec) { delete downloads[id]; return rec; }, function (e) { delete downloads[id]; throw new Error(frenchError(e)); });
      }
      return downloads[id];
    });
  }

  // ---------- Compte et espace ----------

  function afterLogin() {
    return api.user().then(function (u) {
      st.email = u ? u.email : '';
      saveSt();
      if (!u) { refreshStatus(); return null; }
      return api.myCouple().then(function (c) {
        if (c && c.id === st.couple && unsub) { refreshStatus(); return c.code; }
        if (c) return linked(c.id, c.code, false);
        refreshStatus();
      });
    });
  }

  /** Premier lien avec l'espace : on envoie tout ce qu'on a déjà, puis on reçoit ce qu'a l'autre. */
  function linked(id, code, fresh) {
    var first = st.couple !== id;
    st.couple = id; st.code = code;
    if (first) { st.rev = 0; box = { items: {}, up: [], rm: [] }; }
    saveSt();
    if (first || fresh) {
      var d = app.data();
      d.sorties.forEach(function (s) { box.items[s.id] = S.toRow('sortie', s); });
      d.idees.forEach(function (s) { box.items[s.id] = S.toRow('idee', s); });
      if ((d.settings.names || []).some(Boolean) || d.settings.since) box.items.settings = S.toRow('settings', d.settings);
      (d.deleted || []).slice(0, 500).forEach(function (t) { if (!box.items[t.id]) box.items[t.id] = { id: t.id, kind: 'sortie', data: null, updated: t.at, deleted: true }; });
      d.sorties.forEach(function (s) { (s.media || []).forEach(function (m) { if (box.up.indexOf(m) < 0) box.up.push(m); }); });
      saveBox();
    }
    connect();
    return code;
  }

  /** Renvoie tout (après une restauration ou un échange par fichier). */
  function pushAll() { if (st.couple) linked(st.couple, st.code, true); }

  function signUp(email, pw) { return api.signUp(email, pw).then(function (r) { if (r.needsConfirm) return 'confirm'; return afterLogin(); }); }
  function signIn(email, pw) { return api.signIn(email, pw).then(afterLogin); }
  function createSpace() {
    return api.rpc('create_couple', {}).then(function () { return api.myCouple(); }).then(function (c) { return linked(c.id, c.code, true); });
  }
  function joinSpace(code) {
    return api.rpc('join_couple', { p_code: String(code || '').trim() }).then(function () { return api.myCouple(); }).then(function (c) { return linked(c.id, c.code, true); });
  }
  function signOut() {
    if (unsub) { unsub(); unsub = null; }
    live = false;
    st = { couple: null, code: '', rev: 0, email: '' }; saveSt();
    box = { items: {}, up: [], rm: [] }; saveBox();
    return (api ? api.signOut() : Promise.resolve())['catch'](function () { /* hors ligne */ }).then(function () { refreshStatus(); });
  }
  function setConfig(url, key) {
    cfg = { url: String(url || '').trim().replace(/\/+$/, ''), key: String(key || '').trim() };
    writeJSON(CFG_KEY, cfg);
    api = makeApi();
    refreshStatus();
    if (api) return afterLogin()['catch'](function () { /* rien */ });
    return Promise.resolve();
  }

  // ---------- Démarrage ----------

  function init(hooks) {
    app = hooks;
    api = makeApi();
    root.addEventListener('online', function () { refreshStatus(); if (st.couple) { if (!unsub) connect(); else { pull(); flush(); } runDownloads(); } });
    root.addEventListener('offline', function () { refreshStatus(); });
    root.document.addEventListener('visibilitychange', function () { if (!root.document.hidden && st.couple) { pull(); flush(); } });
    setInterval(function () { if (!root.document.hidden && st.couple && online()) pull(); }, 60000);
    if (!api) { refreshStatus(); return; }
    if (st.couple) connect(); else refreshStatus();
    afterLogin()['catch'](function () { refreshStatus(); });
  }

  root.Sync = {
    init: init, queue: queue, queueDelete: queueDelete, queueMedia: queueMedia, queueMediaDelete: queueMediaDelete,
    ensureMedia: ensureMedia, signUp: signUp, signIn: signIn, signOut: signOut, createSpace: createSpace, joinSpace: joinSpace,
    setConfig: setConfig, config: config, onChange: function (f) { listeners.push(f); },
    active: function () { return !!st.couple; },
    info: function () { return { status: status, detail: detail, email: st.email, code: st.code, pending: pendingCount(), configured: !!api }; },
    flush: flush, pull: pull, pushAll: pushAll, error: frenchError
  };
})(this);
