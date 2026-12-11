/** Effectif unique (trinômes, rôles, prévenus dans Effectif) : node test/effectif.js */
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
['apiEnregistrerAgent', 'apiEnregistrerTrinomes', 'apiSupprimerTrinomes', 'apiEnregistrerReglages', 'apiActiverAgendaGoogle'].forEach(n => {
  const orig = G[n];
  G[n] = (...a) => { const r = orig(...a); while (G.__declencheurs.includes('repriseRecalcul')) G.repriseRecalcul(); return r; };
});
const synchro = () => { let t = { crees: 0, supprimes: 0 }, r; do { r = G.synchroAgendas_(ss, 600000); t.crees += r.crees; t.supprimes += r.supprimes; } while (r.reste > 0); return t; };
const etat = () => {
  G.invaliderCache_();
  const d = G.lireDonnees(ss), p = G.construirePlanning(d); G.appliquerRemplacements(p, d); G.evaluerCouverture(p, d);
  const evs = {}; Object.values(d.personnes).forEach(x => { evs[x.nom] = G.evenementsAgenda_(d, p, x.nom, x.garde, '2026-12-01', '2028-01-31'); });
  return { d, p, planning: JSON.stringify(p.creneaux), evs: JSON.stringify(evs) };
};
const eff = () => ss.getSheetByName('Effectif');
const cellule = (nom, col) => { const v = eff().v, h = v.findIndex(r => r.includes('Nom')); return v.find(r => r[v[h].indexOf('Nom')] === nom)[v[h].indexOf(col)]; };
const membres = (d, g, k) => G.trinomesAu(d, g, k).map(t => t.nom + ':' + t.membres.join('/'));

G.initialiser();
const j = {};
['SAGUEZ Kevin', 'BONNEFOY Benoît', 'GIGANTE Eric', 'BROYER Christophe', 'MICHEL Valérie'].forEach((n, i) => { j['tok' + i] = n; });
G.enregistrerJetons_(j);
const [KEV, BEN, ERIC, CHRIS, VAL] = Object.keys(j);
const ADMIN = 'kevin.test@gmail.com';

let avant;
test('passage à l\'effectif unique : planning et agendas identiques, aucun e-mail', () => {
  G.apiActiverAgendaGoogle(KEV, ADMIN);
  G.apiActiverAgendaGoogle(ERIC, 'eric.test@gmail.com');
  synchro();
  avant = etat();
  assert(!avant.d.modeEffectif);
  const mails = G.__mails.length, appels = G.__appelsAgenda;
  G.passerEnEffectifUnique();
  const apres = etat();
  assert(apres.d.modeEffectif && apres.d.rolesEffectif && apres.d.prevenusEffectif);
  assert.strictEqual(apres.planning, avant.planning, 'planning identique');
  assert.strictEqual(apres.evs, avant.evs, 'agendas identiques');
  ['1', '2', '3', '4'].forEach(g => eqJ([apres.d.gardes[g].chef, apres.d.gardes[g].adjoint, apres.d.gardes[g].stagiaireDefaut],
    [avant.d.gardes[g].chef, avant.d.gardes[g].adjoint, avant.d.gardes[g].stagiaireDefaut], 'rôles garde ' + g));
  const s = synchro();
  assert.strictEqual(s.crees + s.supprimes, 0, 'aucune invitation touchée');
  assert.strictEqual(G.__appelsAgenda, appels);
  assert.strictEqual(G.__mails.length, mails, 'aucun e-mail');
  assert.strictEqual(cellule('SAGUEZ Kevin', 'Trinôme'), 'T1');
  assert.strictEqual(cellule('SAGUEZ Kevin', 'Rôle'), 'Chef de garde');
  assert.strictEqual(cellule('BONNEFOY Benoît', 'Rôle'), 'Adjoint');
  assert(ss.getSheetByName('Gardes').isSheetHidden() && ss.getSheetByName('Trinômes').isSheetHidden());
  const gv = ss.getSheetByName('Gardes').v;
  assert(gv.slice(1).every(r => !r[3] && !r[4] && !r[5] && !r[11]), 'plus de doublon dans Gardes');
  // une seconde fois : rien ne change
  G.passerEnEffectifUnique();
  assert.strictEqual(etat().planning, avant.planning);
});

test('trinômes depuis l\'appli, dès le début : écrits dans Effectif › Trinôme', () => {
  const d = etat().d;
  const l = G.trinomesAu(d, '1', '2027-01-01').map(t => ({ nom: t.nom, membres: t.membres.slice() }));
  // échange du 3e membre entre T2 et T3, et nouveau nom pour T3
  const a = l[1].membres[2], b = l[2].membres[2];
  l[1].membres[2] = b; l[2].membres[2] = a; l[2].nom = 'Les Benoît';
  const nMvt = ss.getSheetByName('Mouvements').getLastRow();
  G.apiEnregistrerTrinomes(BEN, '1', '2026-12-20', l);
  assert.strictEqual(ss.getSheetByName('Mouvements').getLastRow(), nMvt, 'pas de mouvement : effet immédiat');
  assert.strictEqual(cellule(a, 'Trinôme'), 'T3'); assert.strictEqual(cellule(b, 'Trinôme'), 'T2');
  const d2 = etat().d;
  eqJ(G.trinomesAu(d2, '1', '2027-01-05').map(t => [t.nom, t.membres]), l.map(t => [t.nom, t.membres]), 'ordre et noms gardés');
  // un agent d'une autre garde : refusé
  const l2 = JSON.parse(JSON.stringify(l)); l2[0].membres[2] = 'GIGANTE Eric';
  assert.throws(() => G.apiEnregistrerTrinomes(BEN, '1', '2026-12-20', l2), /pas dans la garde 1/);
  assert.throws(() => G.apiEnregistrerTrinomes(KEV, '1', '2026-12-01', l), /passées/);
});

test('trinômes à partir d\'une date à venir : mouvements « Trinôme », supprimables', () => {
  let d = etat().d;
  const l = G.trinomesAu(d, '1', '2027-05-01').map(t => ({ nom: t.nom, membres: t.membres.slice() }));
  const sort = l[0].membres.pop();
  G.apiEnregistrerTrinomes(BEN, '1', '2027-05-01', l);
  d = etat().d;
  assert(membres(d, '1', '2027-04-30')[0].includes(sort), 'avant la date : inchangé');
  assert(!membres(d, '1', '2027-05-01')[0].includes(sort), 'à partir de la date : retiré');
  assert.strictEqual(cellule(sort, 'Trinôme'), 'T1', 'Effectif ne change qu\'à la date');
  const mv = ss.getSheetByName('Mouvements').v.filter(r => r[2] === 'Trinôme');
  eqJ(mv.map(r => [r[1], r[3]]), [[sort, 'Aucun']]);
  // la composition à venir apparaît dans l'appli et se supprime
  const v = G.apiEquipe(BEN, '1').trinomes.find(x => x.depuis === '2027-05-01');
  assert(v && v.etat === 'à venir');
  G.apiSupprimerTrinomes(BEN, '1', '2027-05-01');
  d = etat().d;
  assert(membres(d, '1', '2027-05-02')[0].includes(sort), 'composition supprimée');
  assert(!ss.getSheetByName('Mouvements').v.some(r => r[2] === 'Trinôme'));
  // une composition issue d'un changement de garde prévu ne se supprime pas ici
  assert.throws(() => G.apiSupprimerTrinomes(CHRIS, '4', '2027-03-01'), /changement de garde prévu/);
});

test('réglages : stagiaire, prévenus (cases), chef et adjoint dans Effectif › Rôle', () => {
  let d = etat().d;
  const stag = G.apiEquipe(BEN, '1').stagiaires;
  assert(stag.every(n => d.personnes[G.cleNom(n)].garde === '1'), 'stagiaires de la garde seulement');
  const q = G.apiEquipe(BEN, '1').reglages;
  assert(q.effectif && q.roles && q.prevenus.length > 5);
  G.apiEnregistrerReglages(BEN, '1', { stagiaireDefaut: q.stagiaireDefaut, notifications: ['SAGUEZ Kevin', 'PATRU Marion'], p1: {} });
  assert.strictEqual(cellule('PATRU Marion', 'Prévenu des absences'), true);
  assert.strictEqual(cellule('BONNEFOY Benoît', 'Prévenu des absences'), false);
  d = etat().d;
  eqJ(d.gardes['1'].prevenus, ['SAGUEZ Kevin', 'PATRU Marion']);
  assert.throws(() => G.apiEnregistrerReglages(BEN, '1', { stagiaireDefaut: q.stagiaireDefaut, notifications: ['GIGANTE Eric'], p1: {} }), /pas dans la garde 1/);
  assert.throws(() => G.apiEnregistrerReglages(BEN, '1', { stagiaireDefaut: q.stagiaireDefaut, notifications: 'x@y.fr', p1: {} }), /coche plutôt/);
  // super admin : nouvel adjoint (de la garde), l'ancien perd son rôle
  G.apiEnregistrerReglages(KEV, '1', { stagiaireDefaut: q.stagiaireDefaut, notifications: ['SAGUEZ Kevin'], p1: {}, chef: 'SAGUEZ Kevin', adjoint: 'PATRU Marion', active: true });
  assert.strictEqual(cellule('PATRU Marion', 'Rôle'), 'Adjoint');
  assert.strictEqual(cellule('BONNEFOY Benoît', 'Rôle'), '');
  assert.strictEqual(etat().d.gardes['1'].adjoint, 'PATRU Marion');
  assert.throws(() => G.apiEnregistrerReglages(KEV, '1', { stagiaireDefaut: q.stagiaireDefaut, notifications: [], p1: {}, chef: 'SAGUEZ Kevin', adjoint: 'GIGANTE Eric', active: true }), /pas dans la garde 1/);
  G.apiEnregistrerReglages(KEV, '1', { stagiaireDefaut: q.stagiaireDefaut, notifications: ['SAGUEZ Kevin', 'BONNEFOY Benoît'], p1: {}, chef: 'SAGUEZ Kevin', adjoint: 'BONNEFOY Benoît', active: true });
  assert.strictEqual(cellule('BONNEFOY Benoît', 'Rôle'), 'Adjoint');
});

test('changement de garde : sort du trinôme, du rôle et des prévenus (tout de suite ou à la date)', () => {
  let d = etat().d;
  const p = d.personnes[G.cleNom('PATRU Marion')];
  G.ecrireChampEffectif(ss, d, p, 'Prévenu des absences', true);
  const fiche = n => { const x = etat().d.personnes[G.cleNom(n)]; return { nom: x.nom, garde: x.garde, grade: x.grade, permis: x.permis, fonction: x.fonction, stagiaire: x.stagiaire, remarque: x.remarque, comps: x.comps }; };
  // à une date : mouvement seulement
  const f = Object.assign(fiche('PATRU Marion'), { garde: '2', dateEffet: '2027-06-01' });
  const r = G.apiEnregistrerAgent(KEV, f);
  assert(r.avertissements.some(m => /hors trinôme/.test(m)));
  assert.strictEqual(cellule('PATRU Marion', 'Trinôme'), 'T2', 'pas encore');
  d = etat().d;
  assert(membres(d, '1', '2027-05-31')[1].includes('PATRU'));
  assert(!membres(d, '1', '2027-06-01')[1].includes('PATRU'), 'sort de son trinôme à la date');
  assert(!membres(d, '2', '2027-06-01').join().includes('PATRU'), 'hors trinôme dans la garde 2');
  setHorloge(new Date('2027-06-01T08:00:00+02:00'));
  G.appliquerMouvementsDus(ss);
  assert.strictEqual(cellule('PATRU Marion', 'Garde'), '2');
  eqJ([cellule('PATRU Marion', 'Trinôme'), cellule('PATRU Marion', 'Rôle'), cellule('PATRU Marion', 'Prévenu des absences')], ['', '', false]);
  d = etat().d;
  assert(membres(d, '1', '2027-05-31')[1].includes('PATRU'), 'le passé ne change pas');
  // tout de suite, depuis l'appli
  G.apiEnregistrerAgent(KEV, Object.assign(fiche('BOSSET Cyril'), { garde: '3' }));
  eqJ([cellule('BOSSET Cyril', 'Garde'), cellule('BOSSET Cyril', 'Trinôme')], ['3', '']);
  // à la main dans le tableur
  const v = eff().v, h = v.findIndex(x => x.includes('Nom')), li = v.findIndex(x => x[v[h].indexOf('Nom')] === 'THOMASSIN Jérémy') + 1;
  assert.strictEqual(cellule('THOMASSIN Jérémy', 'Trinôme') !== '', true);
  eff().set(li, v[h].indexOf('Garde') + 1, '4');
  G.surModification({ range: eff().getRange(li, v[h].indexOf('Garde') + 1), oldValue: '1', value: '4' });
  assert.strictEqual(cellule('THOMASSIN Jérémy', 'Trinôme'), '');
  setHorloge(new Date('2026-12-20T10:00:00+01:00'));
});

test('ISP de garde : sur toutes les gardes par défaut, se retire et revient', () => {
  let { d } = etat();
  const stag = d.gardes['1'].stagiaireDefaut;
  G.ecrireChampEffectif(ss, d, d.personnes[G.cleNom('MICHEL Valérie')], 'Rôle', 'ISP de garde');
  G.ecrireChampEffectif(ss, d, d.personnes[G.cleNom('SAGUEZ Kevin')], 'Prévenu des absences', true);
  let e = etat(); d = e.d;
  assert.strictEqual(d.gardes['1'].stagiaireDefaut, stag, 'le rôle ISP ne touche pas au stagiaire');
  const g1 = e.p.creneaux.filter(c => c.garde === '1' && c.cle >= '2026-12-20');
  assert(g1.length > 20 && g1.every(c => c.isp.some(x => x.nom === 'MICHEL Valérie' && x.defaut)), 'sur toutes les gardes de la garde 1');
  assert(e.p.creneaux.filter(c => c.garde !== '1').every(c => !c.isp.some(x => x.nom === 'MICHEL Valérie')), 'pas sur les autres gardes');
  const nEvs = G.evenementsAgenda_(d, e.p, 'MICHEL Valérie', '1', '2026-12-20', '2027-12-31').length;
  assert(nEvs >= g1.length, 'gardes dans son agenda');
  let q = G.apiIsp(VAL);
  assert(q.moiDefaut && q.creneaux[0].presents.some(x => x.moi && x.defaut));
  // elle se retire : prévenus avertis, plus sur la garde, toujours sur les autres
  const c0 = q.creneaux[0], mails = G.__mails.length;
  G.apiIspAbsent(VAL, c0.id);
  while (G.__declencheurs.includes('repriseRecalcul')) G.repriseRecalcul();
  assert.strictEqual(G.__mails.length, mails + 1); assert(/ISP absent/.test(G.__mails[mails].subject));
  q = G.apiIsp(VAL);
  const c1 = q.creneaux.find(x => x.id === c0.id);
  assert(!c1.presents.some(x => x.moi) && c1.absents.some(x => x.moi), 'retirée de cette garde');
  assert(q.creneaux.filter(x => x.id !== c0.id).every(x => x.presents.some(y => y.moi)), 'toujours sur les autres');
  e = etat();
  assert.strictEqual(G.evenementsAgenda_(e.d, e.p, 'MICHEL Valérie', '1', '2026-12-20', '2027-12-31').length, nEvs - 1, 'agenda à jour');
  assert(/ISP absent/.test(e.d.remplacements.find(r => r.ispAbsent).statut.join()), 'pas d\'alerte « pas de garde »');
  assert.throws(() => G.apiIspAbsent(VAL, c0.id), /pas sur cette garde/);
  assert.throws(() => G.apiIspAbsent(CHRIS, q.creneaux[1].id, 'MICHEL Valérie'), /propres disponibilités/);
  // elle revient
  G.apiIspRetirer(VAL, c1.absents[0].ligne);
  while (G.__declencheurs.includes('repriseRecalcul')) G.repriseRecalcul();
  assert(G.apiIsp(VAL).creneaux.find(x => x.id === c0.id).presents.some(x => x.moi), 'de nouveau sur la garde');
  // le chef la retire : journal, pas d'e-mail
  const m2 = G.__mails.length;
  G.apiIspAbsent(BEN, q.creneaux[2].id, 'MICHEL Valérie');
  assert.strictEqual(G.__mails.length, m2);
  // rôle enlevé : plus par défaut
  G.ecrireChampEffectif(ss, etat().d, etat().d.personnes[G.cleNom('MICHEL Valérie')], 'Rôle', '');
  assert(etat().p.creneaux.every(c => !c.isp.some(x => x.defaut)));
});

test('aucun e-mail aux agents (seulement au super admin)', () => {
  const autres = G.__mails.filter(m => String(m.to).split(',').some(x => x && x !== 'admin.test@gmail.com' && x !== ADMIN));
  eqJ(autres.map(m => m.to + ' · ' + m.subject), []);
});

console.log('\n' + ok + ' tests OK · ' + G.__mails.length + ' e-mails simulés');
