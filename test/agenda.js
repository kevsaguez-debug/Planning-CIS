/** Synchro Google Agenda : pause quand Google refuse de créer trop d'événements : node test/agenda.js */
'use strict';
const assert = require('assert');
const { Classeur, creerContexte, setHorloge } = require('./maquette');

setHorloge(new Date('2026-12-20T10:00:00+01:00'));
const ss = new Classeur();
ss.insertSheet('Feuille 1');
const G = creerContexte(ss);
let ok = 0;
const test = (nom, fn) => { fn(); ok++; console.log('✔ ' + nom); };
G.initialiser();
G.enregistrerJetons_({ tok0: 'SAGUEZ Kevin' });
G.apiActiverAgendaGoogle('tok0', 'kevin.test@gmail.com');
while (G.__declencheurs.includes('repriseRecalcul')) G.repriseRecalcul();
while (G.__declencheurs.includes('synchroAgendas')) G.synchroAgendas();
const nbEvenements = () => Object.values(G.__agendas).reduce((n, a) => n + a.evs.filter(e => !e.suppr).length, 0);

test('Google refuse la création : pause, aucun nouvel essai avant la fin', () => {
  // on vide l'agenda pour forcer des créations, puis Google les refuse
  Object.values(G.__agendas).forEach(a => a.evs.forEach(e => { e.suppr = true; }));
  Object.values(G.__agendas).forEach(a => { a.createOrig = a.createEvent; a.createEvent = () => { throw new Error('Vous avez créé un trop grand nombre d\'agendas ou d\'événements d\'agenda en peu de temps.'); }; });
  G.invaliderCache_();
  let r = G.synchroAgendas_(ss, 60000);
  assert.ok(r.panne.includes('trop grand nombre'), 'erreur remontée');
  assert.ok(r.reste > 0);
  assert.ok(G.__declencheurs.includes('synchroAgendas'), 'reprise programmée');
  const appels = G.__appelsAgenda;
  r = G.synchroAgendas_(ss, 60000);
  assert.strictEqual(r.pauseJusqua > 0, true, 'en pause');
  assert.strictEqual(G.__appelsAgenda, appels, 'aucun appel à Google pendant la pause');
});

test('après la pause, la synchro reprend et termine sans doublon', () => {
  setHorloge(new Date('2026-12-20T11:30:00+01:00'));
  Object.values(G.__agendas).forEach(a => { a.createEvent = a.createOrig; });
  let r, tours = 0;
  do { r = G.synchroAgendas_(ss, 600000); tours++; } while (r.reste > 0 && tours < 20);
  assert.strictEqual(r.reste, 0, 'tout est recréé');
  assert.strictEqual(r.panne, '');
  const avant = nbEvenements();
  assert.ok(avant > 0);
  G.invaliderCache_();
  r = G.synchroAgendas_(ss, 600000);
  assert.strictEqual(r.crees + r.supprimes, 0, 'rien à refaire');
  assert.strictEqual(nbEvenements(), avant, 'pas de doublon');
});
console.log(ok + ' tests OK');
