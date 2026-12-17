const test = require('node:test');
const assert = require('node:assert');
const S = require('../sorties/core.js');

const base = (extra) => Object.assign({ title: 'Dîner', date: '2026-12-12', cat: 'resto' }, extra);

test('grille du mois : 6 semaines, du lundi au dimanche', () => {
  const g = S.monthGrid(2026, 11);
  assert.strictEqual(g.length, 42);
  assert.strictEqual(g[0], '2026-11-30');
  assert.strictEqual(g[1], '2026-12-01');
  assert.strictEqual(S.weekday(g[0]), 1);
});

test('saisie : vérifications et nettoyage', () => {
  assert.throws(() => S.cleanSortie(base({ title: '  ' })), /nom/);
  assert.throws(() => S.cleanSortie(base({ date: '2026-02-30' })), /date/);
  assert.throws(() => S.cleanSortie(base({ time: '25:00' })), /heure/);
  assert.throws(() => S.cleanSortie(base({ cost: '-3' })), /montant/);
  const s = S.cleanSortie(base({ cost: '12 500', cat: 'inconnue', rating: '4', media: ['a', '', 3, 'b'] }));
  assert.strictEqual(s.cost, 12500);
  assert.strictEqual(s.cat, 'autre');
  assert.strictEqual(s.rating, 4);
  assert.deepStrictEqual(s.media, ['a', 'b']);
  assert.ok(s.id);
});

test('à venir, passées, jour, recherche sans accents', () => {
  const list = [
    S.cleanSortie(base({ title: 'Cinéma', date: '2026-12-20', cat: 'cine', time: '20:00' })),
    S.cleanSortie(base({ title: 'Dîner chez Mama', date: '2026-12-17', time: '19:30' })),
    S.cleanSortie(base({ title: 'Balade', date: '2026-12-17', time: '15:00', place: 'Corniche' })),
    S.cleanSortie(base({ title: 'Plage', date: '2026-11-02', note: 'Le coucher de soleil était magnifique' }))
  ];
  assert.deepStrictEqual(S.upcoming(list, '2026-12-17').map((s) => s.title), ['Balade', 'Dîner chez Mama', 'Cinéma']);
  assert.deepStrictEqual(S.past(list, '2026-12-17').map((s) => s.title), ['Plage']);
  assert.deepStrictEqual(S.onDay(list, '2026-12-17').map((s) => s.title), ['Balade', 'Dîner chez Mama']);
  assert.deepStrictEqual(S.search(list, 'cinema').map((s) => s.title), ['Cinéma']);
  assert.deepStrictEqual(S.search(list, 'soleil MAGNIFIQUE').map((s) => s.title), ['Plage']);
  assert.deepStrictEqual(S.search(list, '', 'cine').map((s) => s.title), ['Cinéma']);
  assert.deepStrictEqual(S.search(list, 'corniche').map((s) => s.title), ['Balade']);
});

test('bilan de l\'année : seules les sorties faites comptent', () => {
  const list = [
    S.cleanSortie(base({ date: '2026-01-10', rating: 5, cost: 20000 })),
    S.cleanSortie(base({ date: '2026-01-25', cat: 'cine', rating: 3, cost: 5000 })),
    S.cleanSortie(base({ date: '2026-06-01', cost: 15000 })),
    S.cleanSortie(base({ date: '2026-12-25', cost: 99999 })),
    S.cleanSortie(base({ date: '2025-05-05' }))
  ];
  const st = S.stats(list, '2026-12-17');
  assert.strictEqual(st.count, 3);
  assert.strictEqual(st.total, 4);
  assert.strictEqual(st.months[0], 2);
  assert.strictEqual(st.months[5], 1);
  assert.strictEqual(st.spent, 40000);
  assert.strictEqual(st.avgCost, 13333);
  assert.strictEqual(st.avgRating, 4);
  assert.strictEqual(st.cats[0].id, 'resto');
  assert.strictEqual(st.best.date, '2026-01-10');
  assert.strictEqual(st.next.date, '2026-12-25');
  assert.strictEqual(st.daysSinceLast, 199);
  assert.deepStrictEqual(S.years(list, '2026-12-17'), ['2026', '2025']);
});

test('ensemble depuis', () => {
  assert.deepStrictEqual(S.together('2024-03-10', '2026-12-17'), { years: 2, months: 9, days: 7, total: 1012 });
  assert.deepStrictEqual(S.together('2026-01-31', '2026-03-01'), { years: 0, months: 1, days: 1, total: 29 });
  assert.strictEqual(S.together('2027-01-01', '2026-12-17'), null);
  assert.strictEqual(S.together('', '2026-12-17'), null);
});

test('sauvegarde : en-tête puis une ligne par photo ou vidéo', () => {
  const state = { sorties: [S.cleanSortie(base({ media: ['m1'] }))], idees: [S.cleanIdee({ title: 'Pique-nique' })], settings: { names: ['A', 'B'], since: '2024-01-01' } };
  const head = S.makeBackup(state, 1);
  assert.ok(!head.includes('\n'), 'l\'en-tête tient sur une ligne');
  const back = S.readBackup(head);
  assert.strictEqual(back.sorties.length, 1);
  assert.deepStrictEqual(back.sorties[0].media, ['m1']);
  assert.strictEqual(back.idees[0].title, 'Pique-nique');
  assert.deepStrictEqual(back.settings, { names: ['A', 'B'], since: '2024-01-01' });
  assert.throws(() => S.readBackup('{"app":"autre"}'), /sauvegarde/);
  assert.throws(() => S.readBackup('pas du json'), /sauvegarde/);
  const line = JSON.stringify({ id: 'm1', sortieId: 'x', type: 'video', mime: 'text/html', data: 'AAAA' });
  assert.strictEqual(S.readMediaLine(line).mime, 'video/mp4', 'type de fichier inattendu remplacé');
  assert.strictEqual(S.readMediaLine('{"id":"m1","type":"image"}'), null);
});

test('tailles et réduction des photos', () => {
  assert.strictEqual(S.sizeLabel(2048), '2 Ko');
  assert.strictEqual(S.sizeLabel(5.25 * 1024 * 1024), '5,3 Mo');
  assert.deepStrictEqual(S.fitSize(4000, 3000, 1600), { w: 1600, h: 1200 });
  assert.deepStrictEqual(S.fitSize(800, 600, 1600), { w: 800, h: 600 });
});

test('échange à deux : fusion sans rien perdre, suppressions suivies', () => {
  const mk = (id, title, updated) => Object.assign(S.cleanSortie(base({ id, title })), { updated, created: 1 });
  const moi = { sorties: [mk('a', 'Plage', 100), mk('b', 'Ciné', 100), mk('c', 'Resto', 100)], idees: [], deleted: [{ id: 'z', at: 50 }], settings: { names: ['Awa', ''], since: '' } };
  const elle = { sorties: [mk('a', 'Plage au soleil', 200), mk('b', 'Ciné', 90), mk('d', 'Concert', 150)], idees: [S.cleanIdee({ id: 'i1', title: 'Zoo' })], deleted: [{ id: 'c', at: 300 }], settings: { names: ['X', 'Kofi'], since: '2024-01-01' } };
  const r = S.mergeData(moi, elle);
  assert.deepStrictEqual(r.sorties.map((s) => s.id + ':' + s.title), ['a:Plage au soleil', 'b:Ciné', 'd:Concert']);
  assert.strictEqual(r.idees.length, 1);
  assert.deepStrictEqual(r.settings, { names: ['Awa', 'Kofi'], since: '2024-01-01' });
  assert.deepStrictEqual([r.added, r.changed, r.removed], [1, 1, 1]);
  assert.deepStrictEqual(r.deleted.map((d) => d.id).sort(), ['c', 'z']);
  // une sortie modifiée après sa suppression de l'autre côté est gardée
  const r2 = S.mergeData({ sorties: [mk('c', 'Resto', 400)], idees: [], deleted: [], settings: {} }, { sorties: [], idees: [], deleted: [{ id: 'c', at: 300 }], settings: {} });
  assert.strictEqual(r2.sorties.length, 1);
  // la sauvegarde transporte les suppressions
  assert.deepStrictEqual(S.readBackup(S.makeBackup(moi, 0)).deleted, [{ id: 'z', at: 50 }]);
});

test('synchronisation en direct : une modification reçue ne remplace que plus ancien', () => {
  const d = { sorties: [Object.assign(S.cleanSortie(base({ id: 'a', title: 'Plage' })), { updated: 100 })], idees: [], deleted: [], settings: { names: ['', ''], since: '' } };
  assert.strictEqual(S.applyRemote(d, { id: 'a', kind: 'sortie', data: { title: 'Ancien', date: '2026-12-01' }, updated: 50 }), false);
  d.sorties[0].media = ['photo-locale'];
  assert.strictEqual(S.applyRemote(d, { id: 'a', kind: 'sortie', data: { title: 'Plage au soleil', date: '2026-12-01', media: ['autre'] }, updated: 150 }), true);
  assert.strictEqual(d.sorties[0].title, 'Plage au soleil');
  assert.strictEqual(d.sorties[0].updated, 150);
  assert.deepStrictEqual(d.sorties[0].media, ['photo-locale'], 'les photos de ce téléphone restent, celles de l\'autre ne viennent pas');
  assert.strictEqual(S.applyRemote(d, { id: 'b', kind: 'sortie', data: { title: 'Ciné', date: '2026-12-02' }, updated: 10 }), true);
  assert.strictEqual(d.sorties.length, 2);
  assert.deepStrictEqual(d.sorties[1].media, []);
  // suppression reçue
  assert.strictEqual(S.applyRemote(d, { id: 'b', kind: 'sortie', data: null, updated: 20, deleted: true }), true);
  assert.deepStrictEqual(d.sorties.map((s) => s.id), ['a']);
  // une ancienne version de la sortie supprimée ne revient pas
  assert.strictEqual(S.applyRemote(d, { id: 'b', kind: 'sortie', data: { title: 'Ciné', date: '2026-12-02' }, updated: 15 }), false);
  // données invalides ignorées
  assert.strictEqual(S.applyRemote(d, { id: 'c', kind: 'sortie', data: { title: '' }, updated: 99 }), false);
  // idées et réglages
  assert.strictEqual(S.applyRemote(d, { id: 'i', kind: 'idee', data: { title: 'Zoo' }, updated: 5 }), true);
  assert.strictEqual(S.applyRemote(d, { id: 'settings', kind: 'settings', data: { names: ['Awa', 'Kofi'], since: '2024-01-01' }, updated: 7 }), true);
  assert.deepStrictEqual(d.settings.names, ['Awa', 'Kofi']);
  assert.strictEqual(S.applyRemote(d, { id: 'settings', kind: 'settings', data: { names: ['?', '?'] }, updated: 6 }), false);
  assert.deepStrictEqual(S.toRow('settings', d.settings), { id: 'settings', kind: 'settings', data: d.settings, updated: 7, deleted: false });
});
