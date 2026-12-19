/** Écran « Liens de l'appli » : node test/liens.js */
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
G.passerEnEffectifUnique();
G.invaliderCache_();
const d = G.lireDonnees(ss);
const g1 = Object.values(d.personnes).filter(p => p.garde === '1' && p.trinome && !p.role);
const g2 = Object.values(d.personnes).filter(p => p.garde === '2' && p.trinome && !p.role);
const chef2 = d.gardes['2'].chef;
G.enregistrerJetons_({ tK: 'SAGUEZ Kevin', tA: g1[0].nom, tC: chef2 });

test('super admin : toutes les gardes, personne n\'a encore ouvert l\'appli', () => {
  const q = G.apiLiens('tK', '1');
  assert.strictEqual(q.garde, '1');
  assert(q.gardes.length >= 3 && q.gardes.includes('2'));
  assert(q.agents.length > 5 && q.agents.some(a => a.nom === g1[1].nom));
  assert.strictEqual(q.nbOuverts, 0);
});

test('ouvrir l\'appli marque l\'agent (jour seulement), une fois', () => {
  G.apiAccueil('tA');
  const q = G.apiLiens('tK', '1');
  const a = q.agents.find(x => x.nom === g1[0].nom);
  assert(a.ouvert && q.nbOuverts === 1 && q.depuis === '20/12/2026');
  setHorloge(new Date('2026-12-22T10:00:00+01:00'));
  G.apiAccueil('tA');
  assert.strictEqual(G.PropertiesService.getScriptProperties().getProperty('OUVERT_' + G.cleNom(g1[0].nom)), '2026-12-20');
});

test('chef : seulement sa garde, et pas les liens des autres gardes', () => {
  const q = G.apiLiens('tC', '1');
  assert.strictEqual(q.garde, '2');
  assert(q.gardes.every(g => g === '2') && !q.horsGarde);
  assert(q.agents.some(a => a.nom === g2[0].nom));
  assert(/^https:.*id=/.test(G.apiLienAgent('tC', g2[0].nom, false).lien));
  assert.throws(() => G.apiLienAgent('tC', g1[1].nom, false), /garde que tu gères/);
});

test('agent : refusé', () => {
  assert.throws(() => G.apiLiens('tA', '1'), /Réservé/);
});

test('le lien envoyé est le même que celui du menu (pas de nouveau jeton)', () => {
  const l1 = G.apiLienAgent('tK', g1[1].nom, false).lien;
  const l2 = G.apiLienAgent('tK', g1[1].nom, false).lien;
  assert.strictEqual(l1, l2);
});

console.log(ok + ' tests OK');
