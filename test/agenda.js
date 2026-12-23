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

test('le refus suivant double la pause', () => {
  const props = G.PropertiesService.getScriptProperties();
  assert.strictEqual(props.getProperty('AGENDA_ECHECS'), '1');
  setHorloge(new Date('2026-12-20T11:00:00+01:00')); // pause de 45 min passée
  G.invaliderCache_();
  const r = G.synchroAgendas_(ss, 60000);
  assert.ok(r.panne);
  assert.strictEqual(props.getProperty('AGENDA_ECHECS'), '2');
  const dur = Number(props.getProperty('AGENDA_PAUSE')) - new Date('2026-12-20T11:00:00+01:00').getTime();
  assert.ok(Math.abs(dur - 90 * 60 * 1000) < 120000, 'pause d\'environ 1 h 30');
});

test('après la pause, la synchro reprend et termine sans doublon', () => {
  setHorloge(new Date('2026-12-20T14:00:00+01:00'));
  Object.values(G.__agendas).forEach(a => { a.createEvent = a.createOrig; });
  let r, tours = 0;
  do { r = G.synchroAgendas_(ss, 600000); tours++; } while (r.reste > 0 && tours < 400);
  assert.strictEqual(r.reste, 0, 'tout est recréé');
  assert.strictEqual(r.panne, '');
  const avant = nbEvenements();
  assert.ok(avant > 0);
  G.invaliderCache_();
  r = G.synchroAgendas_(ss, 600000);
  assert.strictEqual(r.crees + r.supprimes, 0, 'rien à refaire');
  assert.strictEqual(nbEvenements(), avant, 'pas de doublon');
});

const invitations = () => { let n = 0; Object.values(G.__agendas).forEach(a => a.evs.forEach(e => { if (!e.suppr && e.o.sendInvites) n++; })); return n; };
const toutSupprimer = () => { Object.values(G.__agendas).forEach(a => a.evs.forEach(e => { e.suppr = true; })); G.invaliderCache_(); };
const props = () => G.PropertiesService.getScriptProperties();

test('notifications coupées par défaut : aucune invitation envoyée', () => {
  toutSupprimer();
  let r, t = 0; do { r = G.synchroAgendas_(ss, 600000); t++; } while (r.reste > 0 && t < 400);
  assert.ok(nbEvenements() > 0);
  assert.strictEqual(invitations(), 0);
});

test('notifications activées : un petit changement notifie, un gros lot reste silencieux', () => {
  props().setProperty('AGENDA_NOTIFS', '1');
  // petit changement : on retire 2 événements de l'agent, ils sont recréés avec invitation
  const evs = Object.values(G.__agendas)[0].evs.filter(e => !e.suppr);
  evs.slice(0, 2).forEach(e => { e.suppr = true; });
  G.invaliderCache_();
  const r = G.synchroAgendas_(ss, 600000);
  assert.strictEqual(r.crees, 2);
  assert.strictEqual(invitations(), 2, 'les 2 recréés sont notifiés');
  // gros lot : tout est recréé, aucune nouvelle invitation
  const avant = invitations();
  toutSupprimer();
  let r2, t = 0; do { r2 = G.synchroAgendas_(ss, 600000); t++; } while (r2.reste > 0 && t < 400);
  assert.strictEqual(invitations(), 0, 'gros lot silencieux');
});

console.log(ok + ' tests OK');
