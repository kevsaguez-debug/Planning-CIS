/** Demandes de remplacement : node test/demandes.js */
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
['apiDeclarer', 'apiChoisirDemande'].forEach(n => { const o = G[n]; G[n] = (...a) => { const r = o(...a); recalcul(); return r; }; });
const planning = () => { G.invaliderCache_(); const d = G.lireDonnees(ss), p = G.construirePlanning(d); G.appliquerRemplacements(p, d); return p; };

G.initialiser();
G.passerEnEffectifUnique();
G.ecrireEffectif_(ss, 'SAGUEZ Kevin', { Mail: 'kevin.test@gmail.com' });
G.invaliderCache_();
const d = G.lireDonnees(ss);
const g1 = Object.values(d.personnes).filter(p => p.garde === '1' && p.trinome && !p.role && !p.stagiaire && !G.estIsp_(p));
const A = g1[0].nom;
G.enregistrerJetons_({ tA: A, tK: 'SAGUEZ Kevin', tA2: g1[1].nom });

let gid, dem, volontaires, B, C;
test('demander : la demande ne touche ni au planning ni aux e-mails', () => {
  const avant = JSON.stringify(planning().creneaux), mails = G.__mails.length;
  gid = G.apiGardesADeclarer('tA', false)[0].id;
  dem = G.apiDemander('tA', { id: gid });
  assert(/^🚒 Qui peut me remplacer .+ garde 1\) \? Réponds « Moi »/.test(dem.texte), dem.texte);
  assert.strictEqual(JSON.stringify(planning().creneaux), avant, 'planning inchangé : l\'agent reste sur sa garde');
  assert.strictEqual(G.__mails.length, mails, 'aucun e-mail');
  assert.strictEqual(ss.getSheetByName('Demandes').getRange(2, 10).getValue(), 'Ouverte');
  assert.throws(() => G.apiDemander('tA', { id: gid }), /déjà une demande/);
});

test('les agents libres la voient dans Renforts, pas le demandeur ni ceux de garde', () => {
  const c = G.candidatsLibres_(G.contexte_('tA'), G.trouverGarde_(G.contexte_('tA'), gid), A);
  volontaires = c.egaux.concat(c.autres).map(x => x.nom);
  B = c.egaux[0].nom; C = c.egaux[1].nom;
  const jB = { tA: A, tK: 'SAGUEZ Kevin', tA2: g1[1].nom, tB: B, tC: C };
  G.enregistrerJetons_(jB);
  assert(G.apiRenforts('tB').demandes.some(x => x.num === dem.num));
  assert(!G.apiRenforts('tA').demandes.some(x => x.num === dem.num), 'pas le demandeur');
  const pris = G.trouverGarde_(G.contexte_('tA'), gid).creneaux[0].positions.flatMap(p => p.segments.map(s => s.nom)).find(n => n && n !== A);
  if (pris && !volontaires.includes(pris)) { G.enregistrerJetons_(Object.assign(jB, { tP: pris })); assert(!G.apiRenforts('tP').demandes.some(x => x.num === dem.num), 'pas ceux déjà de garde'); }
  assert.strictEqual(G.apiAccueil('tB').nbDemandes, 1);
});

test('plusieurs répondent « Moi », sans e-mail ; on peut retirer sa réponse', () => {
  const mails = G.__mails.length;
  G.apiRepondreDemande('tB', dem.num, true);
  G.apiRepondreDemande('tC', dem.num, true);
  G.apiRepondreDemande('tC', dem.num, false);
  G.apiRepondreDemande('tC', dem.num, true);
  assert.strictEqual(G.__mails.length, mails);
  assert.strictEqual(G.apiAccueil('tB').nbDemandes, 0, 'déjà répondu');
  assert(G.apiRenforts('tB').demandes.find(x => x.num === dem.num).moi);
  const m = G.apiMesDeclarations('tA', true).demandes[0];
  assert.strictEqual(JSON.stringify(m.volontaires.map(v => v.nom)), JSON.stringify([B, C]));
  assert(m.volontaires.every(v => v.libre && v.egal));
  assert.throws(() => G.apiRepondreDemande('tA', dem.num, true), /pas libre/);
});

test('seul le demandeur choisit ; le choix = déclaration ordinaire + 1 e-mail aux gérants', () => {
  assert.throws(() => G.apiChoisirDemande('tB', dem.num, B), /Seul/);
  const mails = G.__mails.length;
  const r = G.apiChoisirDemande('tA', dem.num, B);
  assert.strictEqual(r.remplacant, B);
  const nouveaux = G.__mails.slice(mails);
  assert(nouveaux.some(m => /absent .* → /.test(m.subject)), 'e-mail aux prévenus de la garde');
  assert(nouveaux.length <= 2, 'au plus : gérants + remplaçant choisi');
  assert.strictEqual(ss.getSheetByName('Demandes').getRange(2, 10).getValue(), 'Pourvue');
  assert.strictEqual(G.apiMesDeclarations('tA', true).demandes.length, 0);
  assert(!G.apiRenforts('tC').demandes.some(x => x.num === dem.num), 'les autres volontaires : demande close');
  assert.throws(() => G.apiRepondreDemande('tC', dem.num, true), /close/);
});

test('annuler sa demande : il garde sa garde, aucun e-mail', () => {
  const id2 = G.apiGardesADeclarer('tA2', false)[0].id;
  const d2 = G.apiDemander('tA2', { id: id2 });
  const mails = G.__mails.length;
  assert.throws(() => G.apiAnnulerDemande('tA', d2.num), /Seul/);
  G.apiAnnulerDemande('tA2', d2.num);
  assert.strictEqual(G.__mails.length, mails);
  assert.strictEqual(G.apiMesDeclarations('tA2', true).demandes.length, 0);
});

test('remplacé autrement : la demande disparaît d\'elle-même', () => {
  const id3 = G.apiGardesADeclarer('tA2', false)[1].id;
  const d3 = G.apiDemander('tA2', { id: id3 });
  const cand = G.apiCandidats('tA2', id3).egaux[0].nom;
  G.apiDeclarer('tA2', { id: id3, remplacant: cand });
  assert(!G.apiMesDeclarations('tA2', true).demandes.some(x => x.num === d3.num));
});

test('demande partielle : horaire et choix sur la seule partie', () => {
  const g = G.apiGardesADeclarer('tA', false).find(x => x.nature === 'Nuit' && x.id !== gid);
  const d4 = G.apiDemander('tA', { id: g.id, debut: g.debut, fin: g.debut + 4 });
  assert(d4.horaire.endsWith(G.hh(g.debut + 4)), d4.horaire);
  const v = G.apiCandidats('tA', g.id).egaux.find(x => x.nom !== B).nom;
  const jx = G.jetons_(); jx.tV = v; G.enregistrerJetons_(jx);
  G.apiRepondreDemande('tV', d4.num, true);
  G.apiChoisirDemande('tA', d4.num, v);
  const r = G.lireDonnees(ss).remplacements.find(x => x.titulaire === A && x.remplacant === v);
  assert(r && r.de === g.debut % 24, JSON.stringify(r && { de: r.de, a: r.a }));
});

console.log(ok + ' tests OK · ' + G.__mails.length + ' e-mails simulés');
