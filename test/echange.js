/** Échange de week-end entre deux gardes : node test/echange.js */
'use strict';
const assert = require('assert');
const { Classeur, creerContexte, setHorloge } = require('./maquette');

setHorloge(new Date('2026-12-20T10:00:00+01:00'));
const ss = new Classeur();
ss.insertSheet('Feuille 1');
const G = creerContexte(ss);
let ok = 0;
const test = (nom, fn) => { fn(); ok++; console.log('✔ ' + nom); };
const recalcul = () => { while (G.__declencheurs.includes('repriseRecalcul')) G.repriseRecalcul(); };
['apiEchangerWeekend', 'apiAnnulerEchange'].forEach(n => { const o = G[n]; G[n] = (...a) => { const r = o(...a); recalcul(); return r; }; });
const etat = () => { G.invaliderCache_(); const d = G.lireDonnees(ss), p = G.construirePlanning(d); G.appliquerRemplacements(p, d); G.evaluerCouverture(p, d); return { d, p }; };
const evs = (e, nom) => G.evenementsAgenda_(e.d, e.p, nom, e.d.personnes[G.cleNom(nom)].garde, '2026-12-20', '2027-12-31');
const surWe = (e, nom, w) => evs(e, nom).filter(x => x.cle >= w.du && x.cle <= w.au && !/Dispo|ISP/.test(x.titre));

G.initialiser();
G.passerEnEffectifUnique();
G.ecrireEffectif_(ss, 'SAGUEZ Kevin', { Mail: 'kevin.test@gmail.com' });
G.ecrireEffectif_(ss, 'GIGANTE Eric', { Mail: 'eric.test@gmail.com' });
let e0 = etat();
const g1 = Object.values(e0.d.personnes).filter(p => p.garde === '1' && p.trinome && !p.role && !p.stagiaire && !G.estIsp_(p));
const A = g1[0].nom;
const j = { tA: A, tK: 'SAGUEZ Kevin', tX: g1[1].nom };
G.enregistrerJetons_(j);

let w, cand, B, ret, w2, avantPlanning, avantA, avantB, res;
test('étape 1 : les week-ends de garde de l\'agent, avec tous ses créneaux', () => {
  const q = G.apiEchangeWeekends('tA');
  assert(q.moi && q.garde === '1' && q.weekends.length >= 10);
  w = q.weekends[0];
  assert(w.garde === '1' && w.nb >= 3 && w.lignes.every(l => /^(POSTE|AST[123])$/.test(l.role)), JSON.stringify(w));
  assert(/^Week-end · \d+ → \d+ /.test(w.libelle));
  assert.throws(() => G.apiEchangeWeekends('tX', 'SAGUEZ Kevin'), /pour toi/);
});

test('étape 2 : agents des autres gardes, libres sur tout le week-end', () => {
  cand = G.apiEchangeCandidats('tA', w.id);
  const tous = cand.egaux.concat(cand.autres);
  assert(tous.length > 5 && tous.every(p => p.garde !== '1'), 'jamais la même garde');
  assert(cand.egaux.length > 0);
  B = cand.egaux.find(p => p.garde === '2').nom;
});

test('étape 3 : ses week-ends où l\'agent est libre', () => {
  ret = G.apiEchangeRetours('tA', w.id, '', B);
  assert(ret.retours.length >= 5 && ret.retours.every(x => x.garde === '2'));
  w2 = ret.retours[1];
});

test('validation : une ligne par nuit / jour, un seul e-mail, planning et agendas des deux agents à jour', () => {
  e0 = etat();
  avantPlanning = JSON.stringify(e0.p.creneaux);
  avantA = evs(e0, A).length; avantB = evs(e0, B).length;
  assert(surWe(e0, A, w).length > 0 && surWe(e0, B, w).length === 0);
  const mails = G.__mails.length, lignes = ss.getSheetByName('Remplacements').getLastRow();
  res = G.apiEchangerWeekend('tA', { we: w.id, remplacant: B, retour: w2.id });
  assert.strictEqual(G.__mails.length, mails + 1, 'un seul e-mail');
  const m = G.__mails[mails];
  assert(/Échange de week-end/.test(m.subject) && /kevin\.test/.test(m.to) && /eric\.test/.test(m.to), m.to + ' ' + m.subject);
  const ajout = ss.getSheetByName('Remplacements').getLastRow() - lignes;
  assert(ajout >= 4, 'lignes : ' + ajout);
  const e1 = etat();
  assert.strictEqual(surWe(e1, A, w).length, 0, 'A n\'est plus sur son week-end');
  assert.strictEqual(surWe(e1, B, w).length, surWe(e0, A, w).length, 'B prend tous ses créneaux');
  assert.strictEqual(surWe(e1, B, w2).length, 0, 'B n\'est plus sur son week-end');
  assert.strictEqual(surWe(e1, A, w2).length, surWe(e0, B, w2).length, 'A prend tous ses créneaux');
  assert(e1.d.remplacements.filter(r => r.echange).every(r => !/⚠|⛔/.test(r.statut.join())), 'pas d\'alerte');
  // les deux voient l'échange dans Mes déclarations
  G.enregistrerJetons_(Object.assign(j, { tB: B }));
  assert(G.apiMesDeclarations('tB').filter(x => x.echange).length === ajout);
  assert(G.apiMesDeclarations('tA').filter(x => x.echange).length === ajout);
  // plus libre : ne revient pas dans les propositions
  assert(!G.apiEchangeWeekends('tA').weekends.some(x => x.id === w.id), 'week-end cédé');
});

test('refus : même garde, collègue déjà pris, autre agent sans être chef', () => {
  const w3 = G.apiEchangeWeekends('tA').weekends[0];
  assert.strictEqual(w3.garde, '1', 'seulement les week-ends de sa garde');
  assert.throws(() => G.apiEchangerWeekend('tA', { we: w3.id, remplacant: j.tX, retour: '' }), /autre garde/);
  assert.throws(() => G.apiEchangeCandidats('tX', w3.id, A), /pour toi/);
  // le chef peut le faire pour un agent de sa garde
  assert(G.apiEchangeAgents('tK', '1').agents.includes(A));
  assert(G.apiEchangeWeekends('tK', A).weekends.length > 0);
});

test('annulation en une fois (par l\'autre agent) : tout revient comme avant', () => {
  const mails = G.__mails.length;
  const tag = G.apiMesDeclarations('tB').find(x => x.echange).echange;
  G.apiAnnulerEchange('tB', tag);
  assert.strictEqual(G.__mails.length, mails + 1);
  assert(/annulé/.test(G.__mails[mails].subject));
  const e2 = etat();
  assert.strictEqual(JSON.stringify(e2.p.creneaux), avantPlanning, 'planning d\'origine');
  assert.strictEqual(evs(e2, A).length, avantA); assert.strictEqual(evs(e2, B).length, avantB);
  assert(!e2.d.remplacements.some(r => r.echange));
});

test('sans échange en retour', () => {
  const w4 = G.apiEchangeWeekends('tA').weekends[2];
  const b = G.apiEchangeCandidats('tA', w4.id).egaux[0].nom;
  const r = G.apiEchangerWeekend('tA', { we: w4.id, remplacant: b, retour: '' });
  assert(!r.retour && r.n >= 3);
  const e = etat();
  assert.strictEqual(surWe(e, A, w4).length, 0);
  assert(e.d.remplacements.filter(x => x.echange).every(x => x.titulaire === A));
});

console.log('\n' + ok + ' tests OK · ' + G.__mails.length + ' e-mails simulés');
