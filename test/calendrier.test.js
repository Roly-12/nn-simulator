const test = require('node:test');
const assert = require('node:assert');
const A = require('../calendrier/core.js');

const dates = (list) => list.map((o) => o.date);
const base = (extra) => Object.assign({ title: 'Réunion', category: 'reunion', date: '2026-12-15', start: '09:00', end: '10:00' }, extra);

test('grille du mois : 6 semaines, du lundi au dimanche', () => {
  const g = A.monthGrid(2026, 11); // décembre 2026, commence un mardi
  assert.strictEqual(g.length, 42);
  assert.strictEqual(g[0], '2026-11-30');
  assert.strictEqual(g[1], '2026-12-01');
  assert.strictEqual(A.weekday(g[0]), 1);
  assert.strictEqual(A.weekStart('2026-12-20'), '2026-12-14');
});

test('saisie : vérifications et valeurs par défaut', () => {
  const st = A.createState();
  assert.throws(() => A.addEvent(st, base({ title: ' ' })), /titre/);
  assert.throws(() => A.addEvent(st, base({ start: '' })), /heure de début/);
  assert.throws(() => A.addEvent(st, base({ end: '08:00' })), /après l'heure de début/);
  assert.throws(() => A.addEvent(st, base({ endDate: '2026-12-14' })), /date de fin/);
  const ev = A.addEvent(st, base({ end: '' }));
  assert.strictEqual(ev.end, '10:00', 'une heure par défaut');
  const day = A.addEvent(st, { title: 'Paiement loyer', category: 'echeance', allDay: true, date: '2026-12-05', start: '09:00' });
  assert.deepStrictEqual([day.start, day.end, day.reminder], ['', '', -1]);
});

test('répétitions : semaine, jours ouvrés, mois (31 → fin de mois), année', () => {
  const st = A.createState();
  const w = A.addEvent(st, base({ repeat: 'weekly' }));
  assert.deepStrictEqual(dates(A.occurrences(w, '2026-12-01', '2027-01-05')), ['2026-12-15', '2026-12-22', '2026-12-29', '2027-01-05']);
  const wd = A.addEvent(st, base({ repeat: 'weekdays', date: '2026-12-17' }));
  assert.deepStrictEqual(dates(A.occurrences(wd, '2026-12-17', '2026-12-22')), ['2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22']);
  const m = A.addEvent(st, base({ repeat: 'monthly', date: '2027-01-31', allDay: true }));
  assert.deepStrictEqual(dates(A.occurrences(m, '2027-01-01', '2027-05-31')), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  const y = A.addEvent(st, base({ repeat: 'yearly', date: '2028-02-29', allDay: true }));
  assert.deepStrictEqual(dates(A.occurrences(y, '2028-01-01', '2030-12-31')), ['2028-02-29', '2029-02-28', '2030-02-28']);
  // loin dans le futur, sans tout parcourir
  assert.deepStrictEqual(dates(A.occurrences(w, '2036-12-01', '2036-12-14')), ['2036-12-02', '2036-12-09']);
  const until = A.addEvent(st, base({ repeat: 'daily', repeatUntil: '2026-12-17' }));
  assert.deepStrictEqual(dates(A.occurrences(until, '2026-12-01', '2026-12-31')), ['2026-12-15', '2026-12-16', '2026-12-17']);
});

test('événement sur plusieurs jours : visible chaque jour', () => {
  const st = A.createState();
  A.addEvent(st, { title: 'Mission Abidjan', category: 'deplacement', allDay: true, date: '2026-12-20', endDate: '2026-12-23' });
  assert.strictEqual(A.onDay(st, '2026-12-19').length, 0);
  assert.strictEqual(A.onDay(st, '2026-12-22').length, 1);
  assert.strictEqual(A.onDay(st, '2026-12-23').length, 1);
  assert.strictEqual(A.onDay(st, '2026-12-24').length, 0);
  assert.throws(() => A.addEvent(st, { title: 'x', allDay: true, date: '2026-12-01', endDate: '2026-12-09', repeat: 'weekly' }), /intervalle/);
});

test('ordre d\'un jour : toute la journée d\'abord, puis par heure', () => {
  const st = A.createState();
  A.addEvent(st, base({ title: 'B', start: '14:00', end: '15:00' }));
  A.addEvent(st, base({ title: 'A', start: '08:30', end: '09:00' }));
  A.addEvent(st, { title: 'Échéance', category: 'echeance', allDay: true, date: '2026-12-15' });
  assert.deepStrictEqual(A.onDay(st, '2026-12-15').map((o) => o.event.title), ['Échéance', 'A', 'B']);
});

test('modifier ou supprimer une seule date, les suivantes, ou toute la série', () => {
  const st = A.createState();
  const ev = A.addEvent(st, base({ repeat: 'weekly' }));
  const copy = A.updateOccurrence(st, ev.id, '2026-12-22', base({ title: 'Réunion déplacée', date: '2026-12-23' }));
  assert.strictEqual(copy.repeat, 'none');
  let d = A.expand(st, '2026-12-14', '2027-01-06').map((o) => o.date + ' ' + o.event.title);
  assert.deepStrictEqual(d, ['2026-12-15 Réunion', '2026-12-23 Réunion déplacée', '2026-12-29 Réunion', '2027-01-05 Réunion']);
  A.deleteEvent(st, ev.id, 'one', '2026-12-29');
  A.deleteEvent(st, ev.id, 'following', '2027-01-12');
  d = dates(A.occurrences(ev, '2026-12-01', '2027-02-28'));
  assert.deepStrictEqual(d, ['2026-12-15', '2027-01-05']);
  A.deleteEvent(st, ev.id, 'all');
  assert.strictEqual(st.events.length, 1);
  // modifier toute la série garde les exceptions encore valables
  const s2 = A.addEvent(st, base({ repeat: 'weekly', date: '2027-03-01' }));
  A.deleteEvent(st, s2.id, 'one', '2027-03-08');
  A.updateEvent(st, s2.id, base({ title: 'Point hebdo', repeat: 'weekly', date: '2027-03-01' }));
  assert.deepStrictEqual(s2.exceptions, ['2027-03-08']);
  A.updateEvent(st, s2.id, base({ title: 'Point hebdo', repeat: 'weekly', date: '2027-03-02' }));
  assert.deepStrictEqual(s2.exceptions, []);
});

test('recherche sans accents', () => {
  const st = A.createState();
  const ev = A.addEvent(st, base({ title: 'Échéance prêt Koné', location: 'Siège N&N', people: 'Awa, Moussa' }));
  assert.ok(A.matches(ev, 'echeance kone'));
  assert.ok(A.matches(ev, 'moussa'));
  assert.ok(A.matches(ev, 'réunion'), 'catégorie');
  assert.ok(!A.matches(ev, 'banque'));
});

test('rappels : déclenchés une fois, à la bonne heure', () => {
  const st = A.createState();
  A.addEvent(st, base({ title: 'RDV', reminder: 30 }));
  A.addEvent(st, { title: 'Loyer', category: 'echeance', allDay: true, date: '2026-12-16', reminder: 1440 });
  A.addEvent(st, base({ title: 'Sans rappel', start: '08:40', end: '09:00' }));
  const at = (h, m, d) => new Date(2026, 11, d || 15, h, m);
  assert.deepStrictEqual(A.dueReminders(st, at(8, 0), at(8, 29)).length, 0);
  let due = A.dueReminders(st, at(8, 0), at(8, 30));
  assert.deepStrictEqual(due.map((r) => r.occ.event.title), ['RDV']);
  assert.strictEqual(A.dueReminders(st, at(8, 30), at(8, 45)).length, 0, 'pas deux fois');
  // toute la journée : à 8 h, ici la veille
  due = A.dueReminders(st, at(7, 0), at(8, 0));
  assert.deepStrictEqual(due.map((r) => r.occ.event.title), ['Loyer']);
});

test('export .ics : répétitions, exceptions, rappels', () => {
  const st = A.createState();
  const ev = A.addEvent(st, base({ title: 'Comité, crédit; N&N', repeat: 'monthly', date: '2027-01-31', reminder: 60, repeatUntil: '2027-12-31' }));
  A.deleteEvent(st, ev.id, 'one', '2027-02-28');
  A.addEvent(st, { title: 'Fête', category: 'personnel', allDay: true, date: '2026-12-24', endDate: '2026-12-25', reminder: 1440 });
  const ics = A.toICS(st.events, '2026-12-15');
  assert.match(ics, /DTSTART:20270131T090000/);
  assert.match(ics, /RRULE:FREQ=MONTHLY;BYMONTHDAY=31,-1;BYSETPOS=1;UNTIL=20271231T235900/);
  assert.match(ics, /EXDATE:20270228T090000/);
  assert.match(ics, /TRIGGER:-PT60M/);
  assert.match(ics, /SUMMARY:Comité\\, crédit\\; N&N/);
  assert.match(ics, /DTEND;VALUE=DATE:20261226/);
  assert.match(ics, /TRIGGER:-PT960M/, 'toute la journée : la veille à 8 h');
  assert.ok(ics.split('\r\n').every((l) => l.length <= 75));
});

test('sauvegarde : relue et nettoyée', () => {
  assert.strictEqual(A.normalizeState(null), null);
  const st = A.normalizeState({ events: [base({ id: 'a', exceptions: ['2026-12-22', 'x'] }), { title: '' }, null] });
  assert.strictEqual(st.events.length, 1);
  assert.deepStrictEqual(st.events[0].exceptions, ['2026-12-22']);
});

test('lien de partage : aller-retour, accents, sans doublon', () => {
  const st = A.createState();
  const ev = A.addEvent(st, { title: 'Anniversaire d\'Éloïse', category: 'anniversaire', allDay: true, date: '2026-06-15', repeat: 'yearly', reminder: 1440, notes: 'Fête & gâteau' });
  const code = A.encodeShare([ev]);
  assert.match(code, /^[A-Za-z0-9_-]+$/, 'utilisable tel quel dans une adresse');
  const back = A.decodeShare(code);
  assert.strictEqual(back.length, 1);
  assert.deepStrictEqual([back[0].title, back[0].category, back[0].repeat, back[0].reminder, back[0].notes],
    ['Anniversaire d\'Éloïse', 'anniversaire', 'yearly', 1440, 'Fête & gâteau']);
  assert.strictEqual(A.category('anniversaire').label, 'Anniversaire / fête');
  assert.strictEqual(A.category('inconnue').id, 'autre');
  const other = A.createState();
  assert.strictEqual(A.mergeEvents(other, back).length, 1);
  assert.strictEqual(A.mergeEvents(other, A.decodeShare(code)).length, 0, 'deuxième ouverture du lien : rien en double');
  assert.deepStrictEqual(A.occurrences(other.events[0], '2027-01-01', '2028-12-31').map((o) => o.date), ['2027-06-15', '2028-06-15']);
  assert.throws(() => A.decodeShare('nimporte-quoi'), /pas valide/);
  assert.throws(() => A.decodeShare(A.encodeShare([])), /aucun événement/);
});
