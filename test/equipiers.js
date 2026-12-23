/** Équipiers (VSAV, VTU, incendie), CA SR et armement du FPTSR : node test/equipiers.js */
'use strict';
const assert = require('assert');
const { Classeur, creerContexte, setHorloge } = require('./maquette');

setHorloge(new Date('2026-12-20T10:00:00+01:00'));
const ss = new Classeur();
ss.insertSheet('Feuille 1');
const G = creerContexte(ss);
let ok = 0;
const eqJ = (a, b, m) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m);
const test = (nom, fn) => { fn(); ok++; console.log('✔ ' + nom); };
const eff = () => ss.getSheetByName('Effectif');
const entete = () => { const v = eff().v, h = v.findIndex(r => r.includes('Nom')); return { v, h, ent: v[h] }; };
const ligne = nom => { const { v, h, ent } = entete(); return Object.fromEntries(ent.map((t, i) => [t, v.find(r => r[ent.indexOf('Nom')] === nom)[i]])); };
const SUPPL = ['CA SR', 'CA FDF', 'Équipier VSAV', 'Équipier OD', 'Équipier INC', 'Équipier FDF', 'Équipier SR'];
const EQ3 = ['Équipier VSAV', 'Équipier OD', 'Équipier INC'];

// --- armement : personnes fictives ---
const COMPS_EQ = { 'Équipier VSAV': true, 'Équipier OD': true, 'Équipier INC': true, 'Équipier SR': true };
const pers = (nom, comps, stagiaire) => ({ nom, comps: G.fermeture(comps), stagiaire: !!stagiaire });
const monde = liste => { const d = { personnes: {} }; liste.forEach(p => { d.personnes[G.cleNom(p.nom)] = p; }); return d; };
const noms = d => Object.values(d.personnes).map(p => p.nom);
const equipe = {
  CA: pers('A CA', { 'CA TE': true, 'COD0': true, ...COMPS_EQ }),
  COD: pers('B COD', { 'COD1': true, ...COMPS_EQ }),
  CE1: pers('C CE', { "Chef d'équipe": true, ...COMPS_EQ }),
  CE2: pers('D CE', { "Chef d'équipe": true, ...COMPS_EQ }),
  EQ1: pers('E EQ', { ...COMPS_EQ }),
  EQ2: pers('F EQ', { ...COMPS_EQ }),
};

test('FPTSR : COD1 + chef d\'agrès + 2 chefs d\'équipe + 2 équipiers', () => {
  const d = monde(Object.values(equipe));
  const a = G.armement_(noms(d), d);
  assert(a.fpt.ok, a.fpt.manque);
});

test('un seul chef d\'équipe : le FPTSR part en mode dégradé (un équipier INC tient la place, comme Nexsis)', () => {
  const d = monde([equipe.CA, equipe.COD, equipe.CE1, equipe.EQ1, equipe.EQ2, pers('G EQ', { ...COMPS_EQ })]);
  assert(G.armement_(noms(d), d).fpt.ok);
});

test('mode dégradé : il faut quand même assez d\'équipiers incendie', () => {
  const lisa = pers('I Lisa', { 'Équipier VSAV': true, 'Équipier OD': true });
  const d = monde([equipe.CA, equipe.COD, equipe.CE1, equipe.EQ1, equipe.EQ2, lisa]);
  const a = G.armement_(noms(d), d);
  assert(!a.fpt.ok);
  assert.strictEqual(a.fpt.manque, 'Équipier INC 1/2');
});

test('garde réelle : FPTSR + VSAV avec 9 présents dont un seul vrai chef d\'équipe de plus', () => {
  const ca = (n, extra) => pers(n, { 'CA TE': true, 'COD1': true, ...COMPS_EQ, ...extra });
  const d = monde([
    ca('LAM CA'), ca('GAR CA'),
    pers('BAL COD', { 'CA EPC': true, 'COD1': true, ...COMPS_EQ }),
    pers('MES CAVSAV', { 'CA VSAV': true, 'COD0': true, ...COMPS_EQ }),
    pers('TUV CE', { "Chef d'équipe": true, 'COD0': true, ...COMPS_EQ }),
    pers('COL EQ', { ...COMPS_EQ }), pers('TUC EQ', { ...COMPS_EQ }), pers('BRU EQ', { ...COMPS_EQ }), pers('CHA EQ', { ...COMPS_EQ }),
  ]);
  const a = G.armement_(noms(d), d);
  assert(a.fpt.ok, a.fpt.manque);
  assert(a.vsav.ok, a.vsav.manque);
});

test('qui peut le plus peut le moins : un deuxième chef d\'agrès tient une place de chef d\'équipe', () => {
  const ca2 = pers('H CA VSAV', { 'CA VSAV': true, ...COMPS_EQ });
  const d = monde([equipe.CA, equipe.COD, equipe.CE1, ca2, equipe.EQ1, equipe.EQ2]);
  assert(G.armement_(noms(d), d).fpt.ok);
});

test('équipier sans incendie : compte pour le VSAV et le VTU, pas pour le FPTSR', () => {
  const lisa = pers('I Lisa', { 'Équipier VSAV': true, 'Équipier OD': true });
  const d = monde([equipe.CA, equipe.COD, equipe.CE1, equipe.CE2, equipe.EQ1, lisa]);
  const a = G.armement_(noms(d), d);
  assert(!a.fpt.ok);
  assert.strictEqual(a.fpt.manque, 'Équipier INC 1/2');
  // ... mais un chef d'équipe sans incendie reste chef d'équipe
  const sylvie = pers('J Sylvie', { 'CA VSAV': true, 'Équipier VSAV': true, 'Équipier OD': true });
  const d2 = monde([equipe.CA, equipe.COD, equipe.CE1, sylvie, equipe.EQ1, equipe.EQ2]);
  assert(G.armement_(noms(d2), d2).fpt.ok);
});

test('stagiaires et inconnus ne comptent pas', () => {
  const stag = pers('K Stagiaire', {}, true);
  const d = monde([equipe.CA, equipe.COD, equipe.CE1, equipe.CE2, equipe.EQ1, stag]);
  const a = G.armement_(noms(d), d);
  assert(!a.fpt.ok);
  assert(/effectif 5\/6/.test(a.fpt.manque), a.fpt.manque);
});

test('FPTSR + VSAV ensemble : 9 personnes', () => {
  const vs = [pers('L CA VSAV', { 'CA VSAV': true, ...COMPS_EQ }), pers('M COD0', { 'COD0': true, ...COMPS_EQ }), pers('N EQ', { ...COMPS_EQ })];
  const d = monde(Object.values(equipe).concat(vs));
  const a = G.armement_(noms(d), d);
  assert(a.fpt.ok && a.vsav.ok, a.vsav.manque);
  const d8 = monde(Object.values(equipe).concat(vs.slice(0, 2)));
  const a8 = G.armement_(noms(d8), d8);
  assert(a8.fpt.ok && !a8.vsav.ok && a8.vsavSeul.ok);
  assert.strictEqual(a8.vsav.manque, 'effectif 8/9');
});

test('secours routier : COD1 + CA SR + équipier SR', () => {
  const ca = pers('O CA SR', { 'CA SR': true, ...COMPS_EQ });
  const d = monde([ca, equipe.COD, pers('P EQ', { 'Équipier SR': true })]);
  const a = G.armement_(noms(d), d);
  assert(a.sr.ok && !a.fpt.ok);
  const seul = monde([equipe.COD, pers('P EQ', { 'Équipier SR': true }), pers('Q EQ', { 'Équipier SR': true })]);
  const b = G.armement_(noms(seul), seul);
  assert(!b.sr.ok);
  assert.strictEqual(b.sr.manque, 'pas de CA SR');
  // un CA TE est aussi CA SR
  const f = monde([equipe.CA, equipe.COD, equipe.EQ1]);
  assert(G.armement_(noms(f), f).sr.ok);
});

test('texte « Engins armés » : secours routier seul', () => {
  const cv = { FPTSR: false, VSAV: true, EPC: true, SR: true, seul: { FPTSR: false, VSAV: true }, messages: [] };
  assert.strictEqual(G.enginsDe_({ poste: 1, couverture: cv }).texte, 'FPTSR : secours routier seul');
  cv.SR = false;
  assert.strictEqual(G.enginsDe_({ poste: 1, couverture: cv }).texte, 'FPTSR non armé');
});

// --- le classeur ---
test('initialiser : colonnes CA SR et équipiers, remplies d\'après les règles', () => {
  G.initialiser();
  const { ent } = entete();
  SUPPL.forEach(t => assert(ent.includes(t), t));
  const kev = ligne('SAGUEZ Kevin');
  eqJ(['CA SR', 'Équipier INC', 'Équipier SR', 'Équipier FDF'].map(t => kev[t]), [true, true, true, false]);
  ['GRANGER Noé', 'COLOTTE Lisa', 'MESSON Sylvie'].forEach(n => eqJ(EQ3.map(t => ligne(n)[t]), [true, true, false], n));
  eqJ(EQ3.map(t => ligne('GRANGER Baptiste')[t]), [false, false, false], 'autre stagiaire');
  const turchet = ligne('TURCHET Clément');
  eqJ([turchet['CA SR'], turchet['Équipier INC']], [false, true]);
  assert.strictEqual(ligne('BONNEFOY Benoît')['CA SR'], true, 'Fonction CA SR/MEA');
});

test('Effectif : cases par ordre croissant (équipiers, chef d\'équipe, chefs d\'agrès, COD)', () => {
  const { ent } = entete();
  eqJ(ent.slice(0, 22), ['Garde', 'Grade', 'Nom', 'Permis', 'Fonction', 'Stagiaire', 'Équipier VSAV', 'Équipier OD', 'Équipier INC', 'Équipier FDF', 'Équipier SR',
    "Chef d'équipe", 'CA VSAV', 'CA SR', 'CA EPC', 'CA TE', 'CA FDF', 'COD0', 'COD1', 'COD2', 'COD6', 'Remarque']);
});

let d;
test('anciens titres de colonne (CA FPTSR, Équipier VTU) encore lus', () => {
  const { v, h } = entete();
  const ren = (de, vers) => { const i = v[h].indexOf(de); v[h][i] = vers; };
  ren('CA TE', 'CA FPTSR'); ren('Équipier OD', 'Équipier VTU');
  G.invaliderCache_();
  const x = G.lireDonnees(ss);
  assert(x.personnes[G.cleNom('SAGUEZ Kevin')].comps['CA TE']);
  assert(x.personnes[G.cleNom('COLOTTE Lisa')].comps['Équipier OD']);
  assert.strictEqual(x.colEffectif['CA TE'], x.colEffectif['CA FPTSR']);
  ren('CA FPTSR', 'CA TE'); ren('Équipier VTU', 'Équipier OD');
  G.invaliderCache_();
});

test('lecture : compétences équipiers et CA SR', () => {
  d = G.lireDonnees(ss);
  assert(d.equipiersSuivis);
  const c = n => d.personnes[G.cleNom(n)].comps;
  assert(c('COLOTTE Lisa')['Équipier VSAV'] && !c('COLOTTE Lisa')['Équipier INC']);
  assert(c('SAGUEZ Kevin')['CA SR'] && c('SAGUEZ Kevin')['Chef d\'équipe']);
  assert(!c('GRANGER Baptiste')['Équipier OD']);
});

test('la garde 1 est armée toute l\'année avec les règles du FPTSR', () => {
  const p = G.construirePlanning(d); G.appliquerRemplacements(p, d); G.evaluerCouverture(p, d);
  const ko = p.creneaux.filter(c => c.garde === '1' && !(c.couverture.FPTSR && c.couverture.VSAV));
  assert.strictEqual(ko.length, 0, ko.slice(0, 3).map(c => c.cle + ' ' + c.couverture.messages.join('; ')).join(' | '));
  assert(p.creneaux.filter(c => c.garde === '1').every(c => c.couverture.SR));
});

test('avant l\'ajout des colonnes : tout le monde est équipier, CA SR d\'après la Fonction', () => {
  const { v, h, ent } = entete();
  SUPPL.forEach(t => { const i = eff().v[h].indexOf(t); eff().v.forEach(r => r.splice(i, 1)); });
  G.invaliderCache_();
  const old = G.lireDonnees(ss);
  assert(!old.equipiersSuivis);
  const c = n => old.personnes[G.cleNom(n)].comps;
  assert(c('COLOTTE Lisa')['Équipier INC'], 'tout le monde équipier');
  assert(c('BONNEFOY Benoît')['CA SR'] && !c('TURCHET Clément')['CA SR']);
});

test('menu « Ajouter les cases » : mêmes valeurs qu\'à l\'initialisation, sans rien changer d\'autre', () => {
  const n = G.migrerEquipiers_(ss);
  assert(n > 50);
  const { ent } = entete();
  SUPPL.forEach(t => assert(ent.includes(t), t));
  eqJ(EQ3.map(t => ligne('COLOTTE Lisa')[t]), [true, true, false]);
  eqJ(EQ3.map(t => ligne('GRANGER Baptiste')[t]), [false, false, false]);
  assert.strictEqual(ligne('BONNEFOY Benoît')['CA SR'], true);
  assert(G.lireDonnees(ss).equipiersSuivis);
});

// --- la fiche d'un agent ---
test('fiche : cases équipiers modifiables par le chef, écrites dans Effectif', () => {
  const j = { tok0: 'SAGUEZ Kevin' };
  G.enregistrerJetons_(j);
  const f = G.apiFicheAgent ? G.apiFicheAgent('tok0', 'COLOTTE Lisa') : null;
  const eq = G.apiEquipe('tok0', '4');
  const lisa = eq.agents.find(a => a.nom === 'COLOTTE Lisa');
  assert(lisa.resume.includes('sans incendie'), lisa.resume);
  assert(eq.listes.competences.includes('Équipier INC') && eq.listes.competences.includes('CA SR'));
});

test('fiche : cocher « Équipier INC » écrit la case ; nouvel agent : cases écrites', () => {
  const ch = (nom) => G.apiEquipe('tok0', '4').agents.find(a => a.nom === nom);
  const fiche = G.apiEquipe('tok0', '4').agents.find(a => a.nom === 'COLOTTE Lisa');
  const data = { nom: 'COLOTTE Lisa', garde: '4', grade: fiche.grade, permis: fiche.permis, fonction: fiche.fonction, stagiaire: false, remarque: fiche.remarque || '',
    comps: Object.assign({}, G.lireDonnees(ss).personnes[G.cleNom('COLOTTE Lisa')].comps, { 'Équipier INC': true }) };
  G.apiEnregistrerAgent('tok0', data);
  assert.strictEqual(ligne('COLOTTE Lisa')['Équipier INC'], true);
  assert(!ch('COLOTTE Lisa').resume.includes('sans incendie'));
  G.apiEnregistrerAgent('tok0', { nouveau: true, nomFamille: 'Test', prenom: 'Alex', garde: '4', grade: 'SA1', permis: 'COD NO', fonction: 'INC', stagiaire: false, remarque: '',
    comps: { 'Équipier VSAV': true, 'Équipier OD': true, 'Équipier INC': true } });
  eqJ(EQ3.map(t => ligne('TEST Alex')[t]), [true, true, true]);
});

console.log('\n' + ok + ' tests OK');
