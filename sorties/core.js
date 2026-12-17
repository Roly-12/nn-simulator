/**
 * Nos sorties — calculs (fonctions pures, testées dans test/sorties.test.js).
 * Une « sortie » : { id, title, date 'AAAA-MM-JJ', time 'HH:MM' ou '', place, cat, rating 0-5, cost, note, media [ids], created, updated }
 * Les photos et vidéos elles-mêmes sont dans IndexedDB (voir media.js) ; la sortie garde seulement leurs identifiants, dans l'ordre.
 * Une « idée » : { id, title, cat, note, created }
 */
(function (root) {
  'use strict';

  var CATS = [
    { id: 'resto', label: 'Restaurant', color: '#e0503a' },
    { id: 'cine', label: 'Cinéma', color: '#3b4bb5' },
    { id: 'balade', label: 'Balade', color: '#2e8b6a' },
    { id: 'soiree', label: 'Soirée / fête', color: '#a12aa0' },
    { id: 'culture', label: 'Expo / concert', color: '#d48a00' },
    { id: 'voyage', label: 'Voyage / week-end', color: '#0f7fb8' },
    { id: 'sport', label: 'Sport / activité', color: '#5a7d14' },
    { id: 'maison', label: 'Soirée à la maison', color: '#8a5a3c' },
    { id: 'autre', label: 'Autre', color: '#6b6170' }
  ];
  var CAT_IDS = CATS.map(function (c) { return c.id; });

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) { var p = String(s).split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
  function isISO(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
    return toISO(parseISO(s)) === s;
  }
  function addDays(iso, n) { var d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
  /** Nombre de jours de a à b (b - a), sans souci d'heure d'été. */
  function daysBetween(a, b) {
    var x = parseISO(a), y = parseISO(b);
    return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 86400000);
  }
  /** 0 = dimanche … 6 = samedi */
  function weekday(iso) { return parseISO(iso).getDay(); }

  /** 42 jours (6 semaines, lundi → dimanche) couvrant le mois `m` (0-11) de l'année `y`. */
  function monthGrid(y, m) {
    var first = new Date(y, m, 1);
    var back = (first.getDay() + 6) % 7;
    var start = toISO(new Date(y, m, 1 - back));
    var out = [];
    for (var i = 0; i < 42; i++) out.push(addDays(start, i));
    return out;
  }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  /** Vérifie et nettoie une sortie saisie. Lève une erreur en français si quelque chose ne va pas. */
  function cleanSortie(input) {
    var s = input || {};
    var title = String(s.title || '').trim();
    if (!title) throw new Error('Donnez un nom à la sortie.');
    if (!isISO(s.date)) throw new Error('Choisissez une date valide.');
    var time = String(s.time || '').trim();
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('L\'heure doit être au format HH:MM.');
    var cost = s.cost === '' || s.cost == null ? 0 : Number(String(s.cost).replace(/\s/g, '').replace(',', '.'));
    if (!isFinite(cost) || cost < 0) throw new Error('Le montant doit être un nombre positif.');
    var rating = Math.round(Number(s.rating) || 0);
    if (rating < 0 || rating > 5) throw new Error('La note va de 0 à 5 cœurs.');
    return {
      id: s.id || uid(),
      title: title.slice(0, 120),
      date: s.date,
      time: time,
      place: String(s.place || '').trim().slice(0, 120),
      cat: CAT_IDS.indexOf(s.cat) >= 0 ? s.cat : 'autre',
      rating: rating,
      cost: Math.round(cost),
      note: String(s.note || '').trim().slice(0, 4000),
      media: Array.isArray(s.media) ? s.media.filter(function (m) { return typeof m === 'string' && m; }).slice(0, 500) : [],
      mt: s.mt ? cleanTypes(s.mt) : undefined,
      created: s.created || Date.now(),
      updated: Date.now()
    };
  }

  function cleanIdee(input) {
    var s = input || {};
    var title = String(s.title || '').trim();
    if (!title) throw new Error('Écrivez l\'idée de sortie.');
    return {
      id: s.id || uid(),
      title: title.slice(0, 120),
      cat: CAT_IDS.indexOf(s.cat) >= 0 ? s.cat : 'autre',
      note: String(s.note || '').trim().slice(0, 1000),
      created: s.created || Date.now()
    };
  }

  function sortKey(s) { return s.date + ' ' + (s.time || '99:99'); }
  function byDate(a, b) { return sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0; }

  /** Sorties d'un jour, par heure. */
  function onDay(list, iso) { return list.filter(function (s) { return s.date === iso; }).sort(byDate); }

  /** Prochaines sorties (aujourd'hui compris), de la plus proche à la plus lointaine. */
  function upcoming(list, today) { return list.filter(function (s) { return s.date >= today; }).sort(byDate); }
  /** Sorties passées, de la plus récente à la plus ancienne. */
  function past(list, today) { return list.filter(function (s) { return s.date < today; }).sort(byDate).reverse(); }

  function fold(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  /** Recherche sans tenir compte des accents ni des majuscules (nom, lieu, souvenir, catégorie). */
  function search(list, q, cat) {
    var words = fold(q).split(/\s+/).filter(Boolean);
    return list.filter(function (s) {
      if (cat && s.cat !== cat) return false;
      if (!words.length) return true;
      var hay = fold([s.title, s.place, s.note, catLabel(s.cat)].join(' '));
      return words.every(function (w) { return hay.indexOf(w) >= 0; });
    });
  }

  function catOf(id) { for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i]; return CATS[CATS.length - 1]; }
  function catLabel(id) { return catOf(id).label; }

  /** Bilan : chiffres d'ensemble, de l'année et par catégorie. Ne compte que les sorties déjà faites (jusqu'à aujourd'hui). */
  function stats(list, today, year) {
    var done = list.filter(function (s) { return s.date <= today; });
    var y = String(year || today.slice(0, 4));
    var inYear = done.filter(function (s) { return s.date.slice(0, 4) === y; });
    var months = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    inYear.forEach(function (s) { months[Number(s.date.slice(5, 7)) - 1] += 1; });
    var cats = {};
    inYear.forEach(function (s) { cats[s.cat] = (cats[s.cat] || 0) + 1; });
    var catList = Object.keys(cats).map(function (k) { return { id: k, label: catLabel(k), color: catOf(k).color, count: cats[k] }; })
      .sort(function (a, b) { return b.count - a.count || (a.label < b.label ? -1 : 1); });
    var rated = inYear.filter(function (s) { return s.rating > 0; });
    var avg = rated.length ? rated.reduce(function (t, s) { return t + s.rating; }, 0) / rated.length : 0;
    var spent = inYear.reduce(function (t, s) { return t + (s.cost || 0); }, 0);
    var last = past(list, today)[0] || onDay(list, today)[0] || null;
    var best = rated.slice().sort(function (a, b) { return b.rating - a.rating || byDate(b, a); })[0] || null;
    return {
      year: y,
      total: done.length,
      count: inYear.length,
      months: months,
      cats: catList,
      avgRating: Math.round(avg * 10) / 10,
      spent: spent,
      avgCost: inYear.length ? Math.round(spent / inYear.length) : 0,
      last: last,
      daysSinceLast: last ? daysBetween(last.date, today) : null,
      best: best,
      next: upcoming(list, today)[0] || null
    };
  }

  /** Années qui ont au moins une sortie, plus l'année en cours, de la plus récente à la plus ancienne. */
  function years(list, today) {
    var set = {}; set[today.slice(0, 4)] = 1;
    list.forEach(function (s) { set[s.date.slice(0, 4)] = 1; });
    return Object.keys(set).sort().reverse();
  }

  /** Lit une sauvegarde. Garde seulement les éléments valides. */
  function readBackup(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('Ce fichier n\'est pas une sauvegarde de Nos sorties.'); }
    if (!data || data.app !== 'nos-sorties' || !Array.isArray(data.sorties)) throw new Error('Ce fichier n\'est pas une sauvegarde de Nos sorties.');
    var sorties = [], idees = [];
    data.sorties.forEach(function (s) { try { sorties.push(Object.assign(cleanSortie(s), { updated: Number(s.updated) || Date.now() })); } catch (e) { /* ignorée */ } });
    (data.idees || []).forEach(function (s) { try { idees.push(cleanIdee(s)); } catch (e) { /* ignorée */ } });
    var st = data.settings || {};
    var deleted = (Array.isArray(data.deleted) ? data.deleted : []).filter(function (d) { return d && typeof d.id === 'string' && Number(d.at) > 0; })
      .map(function (d) { return { id: d.id, at: Number(d.at) }; });
    return {
      sorties: sorties,
      idees: idees,
      deleted: deleted,
      settings: { names: [String((st.names || [])[0] || '').slice(0, 40), String((st.names || [])[1] || '').slice(0, 40)], since: isISO(st.since) ? st.since : '' }
    };
  }

  /**
   * Fichier de sauvegarde : une ligne par élément (JSON par ligne), pour ne jamais tout charger d'un coup.
   * Ligne 1 : sorties, idées et réglages. Lignes suivantes : une photo ou vidéo chacune (contenu en base64).
   */
  function makeBackup(state, mediaCount) {
    return JSON.stringify({ app: 'nos-sorties', version: 1, saved: new Date().toISOString(), mediaCount: mediaCount || 0, sorties: state.sorties, idees: state.idees, settings: state.settings, deleted: state.deleted || [] });
  }

  /** Vérifie une ligne « photo ou vidéo » d'une sauvegarde. Renvoie null si elle n'est pas valable. */
  function readMediaLine(line) {
    var m;
    try { m = JSON.parse(line); } catch (e) { return null; }
    if (!m || typeof m.id !== 'string' || !m.id || typeof m.sortieId !== 'string' || typeof m.data !== 'string') return null;
    if (m.type !== 'image' && m.type !== 'video') return null;
    var mime = String(m.mime || '');
    if (!/^(image|video)\/[\w.+-]+$/.test(mime)) mime = m.type === 'image' ? 'image/jpeg' : 'video/mp4';
    return { id: m.id, sortieId: m.sortieId, type: m.type, mime: mime, name: String(m.name || '').slice(0, 200),
      created: Number(m.created) || Date.now(), data: m.data, thumb: typeof m.thumb === 'string' ? m.thumb : '' };
  }

  /**
   * Fusionne les sorties reçues de l'autre téléphone avec les nôtres, sans rien écraser à l'aveugle :
   * pour une même sortie, la version modifiée le plus récemment gagne ; une sortie supprimée d'un côté
   * (après sa dernière modification) disparaît des deux. Les prénoms et la date gardent nos valeurs si elles sont remplies.
   */
  function mergeData(local, inc) {
    var tomb = {};
    (local.deleted || []).concat(inc.deleted || []).forEach(function (d) { if (!tomb[d.id] || d.at > tomb[d.id]) tomb[d.id] = d.at; });
    function merge(a, b, stamp) {
      var map = {}, order = [];
      a.concat(b).forEach(function (x) {
        if (!map[x.id]) { map[x.id] = x; order.push(x.id); }
        else if (stamp(x) > stamp(map[x.id])) map[x.id] = x;
      });
      return order.map(function (id) { return map[id]; }).filter(function (x) { return !(tomb[x.id] && tomb[x.id] >= stamp(x)); });
    }
    var before = {};
    local.sorties.forEach(function (x) { before[x.id] = x.updated || 0; });
    var sorties = merge(local.sorties, inc.sorties, function (x) { return x.updated || x.created || 0; });
    var idees = merge(local.idees, inc.idees, function (x) { return x.created || 0; });
    var added = 0, changed = 0;
    sorties.forEach(function (x) { if (!(x.id in before)) added += 1; else if ((x.updated || 0) > before[x.id]) changed += 1; });
    var removed = local.sorties.filter(function (x) { return sorties.indexOf(x) < 0 && !sorties.some(function (y) { return y.id === x.id; }); }).length;
    var ls = local.settings || {}, is = inc.settings || {};
    var ln = ls.names || [], inn = is.names || [];
    var deleted = Object.keys(tomb).map(function (id) { return { id: id, at: tomb[id] }; })
      .sort(function (a, b) { return b.at - a.at; }).slice(0, 2000);
    return {
      sorties: sorties,
      idees: idees,
      deleted: deleted,
      settings: { names: [ln[0] || inn[0] || '', ln[1] || inn[1] || ''], since: ls.since || is.since || '' },
      added: added, changed: changed, removed: removed
    };
  }

  // ---------- Synchronisation en direct ----------

  function stampOf(kind, x) { return x ? (Number(x.updated) || Number(x.created) || 0) : 0; }

  /** Ligne à envoyer au serveur pour un élément local. */
  function toRow(kind, x) {
    return { id: kind === 'settings' ? 'settings' : x.id, kind: kind, data: x, updated: stampOf(kind, x) || Date.now(), deleted: false };
  }

  /**
   * Applique une ligne reçue du serveur ({ id, kind, data, updated, deleted }) à nos données, si elle est plus récente.
   * Les photos et vidéos d'une sortie restent celles de ce téléphone.
   * Renvoie true si quelque chose a changé.
   */
  function applyRemote(data, row) {
    if (!row || !row.id || !row.kind) return false;
    var up = Number(row.updated) || 0;
    if (row.kind === 'settings') {
      if (row.deleted || !row.data) return false;
      var cur = data.settings || {};
      if (up <= stampOf('settings', cur)) return false;
      var st = row.data;
      data.settings = { names: [String((st.names || [])[0] || '').slice(0, 40), String((st.names || [])[1] || '').slice(0, 40)], since: isISO(st.since) ? st.since : '', updated: up };
      return true;
    }
    var key = row.kind === 'sortie' ? 'sorties' : row.kind === 'idee' ? 'idees' : null;
    if (!key) return false;
    var list = data[key], idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === row.id) { idx = i; break; }
    var local = idx >= 0 ? list[idx] : null;
    if (row.deleted) {
      data.deleted = (data.deleted || []).filter(function (d) { return d.id !== row.id; });
      data.deleted.unshift({ id: row.id, at: up });
      if (!local || stampOf(row.kind, local) > up) return false;
      list.splice(idx, 1);
      return true;
    }
    if (local && stampOf(row.kind, local) >= up) return false;
    var tomb = (data.deleted || []).filter(function (d) { return d.id === row.id; })[0];
    if (tomb && tomb.at >= up) return false;
    var clean;
    try {
      clean = row.kind === 'sortie' ? cleanSortie(row.data) : cleanIdee(row.data);
    } catch (e) { return false; }
    clean.id = row.id;
    if (row.kind === 'sortie') {
      clean.updated = up;
      // Les photos et vidéos ne voyagent pas : on garde celles de ce téléphone.
      clean.media = local && local.media ? local.media.slice() : [];
      delete clean.mt;
    } else clean.created = up;
    if (idx >= 0) list[idx] = clean; else list.push(clean);
    return true;
  }

  /** Types des photos et vidéos d'une sortie ({ id: 'v' } pour une vidéo), utile pour les télécharger. */
  function cleanTypes(mt) {
    var out = {};
    if (mt && typeof mt === 'object') Object.keys(mt).slice(0, 500).forEach(function (k) { if (mt[k] === 'v' || mt[k] === 'i') out[k] = mt[k]; });
    return out;
  }

  /** Taille lisible : 1,2 Mo */
  function sizeLabel(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' Ko';
    if (n < 1024 * 1024 * 1024) return (Math.round(n / 1024 / 1024 * 10) / 10).toString().replace('.', ',') + ' Mo';
    return (Math.round(n / 1024 / 1024 / 1024 * 10) / 10).toString().replace('.', ',') + ' Go';
  }

  /** Dimensions réduites pour tenir dans un carré de `max` pixels, sans agrandir. */
  function fitSize(w, h, max) {
    if (w <= max && h <= max) return { w: w, h: h };
    var r = Math.min(max / w, max / h);
    return { w: Math.round(w * r), h: Math.round(h * r) };
  }

  /** « Ensemble depuis » : années, mois et jours entre deux dates. */
  function together(since, today) {
    if (!isISO(since) || since > today) return null;
    var a = parseISO(since), b = parseISO(today);
    var months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() < a.getDate()) months -= 1;
    var anchor = new Date(a.getFullYear(), a.getMonth() + months, a.getDate());
    // 31 janvier + 1 mois → fin février
    if (anchor.getDate() !== a.getDate()) anchor = new Date(a.getFullYear(), a.getMonth() + months + 1, 0);
    return { years: Math.floor(months / 12), months: months % 12, days: daysBetween(toISO(anchor), today), total: daysBetween(since, today) };
  }

  var api = {
    CATS: CATS, toISO: toISO, parseISO: parseISO, isISO: isISO, addDays: addDays, daysBetween: daysBetween, weekday: weekday,
    monthGrid: monthGrid, cleanSortie: cleanSortie, cleanIdee: cleanIdee, byDate: byDate, onDay: onDay,
    upcoming: upcoming, past: past, search: search, fold: fold, catOf: catOf, catLabel: catLabel,
    stats: stats, years: years, readBackup: readBackup, makeBackup: makeBackup, together: together, uid: uid,
    sizeLabel: sizeLabel, fitSize: fitSize, readMediaLine: readMediaLine, mergeData: mergeData,
    toRow: toRow, applyRemote: applyRemote, cleanTypes: cleanTypes
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sorties = api;
})(this);
