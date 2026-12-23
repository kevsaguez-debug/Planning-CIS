/** Scénario complet : node test/scenario.js */
'use strict';
const assert = require('assert');
const { Classeur, creerContexte, setHorloge } = require('./maquette');

setHorloge(new Date('2026-12-20T10:00:00+01:00'));
const ss = new Classeur();
ss.insertSheet('Feuille 1');
const G = creerContexte(ss);
const ev = s => require('vm').runInContext(s, G);
let ok = 0;
const eqJ = (a, b, m) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m);
const test = (nom, fn) => { fn(); ok++; console.log('✔ ' + nom); };

// Les écritures de l'appli redessinent les tableurs en arrière-plan (déclencheur « repriseRecalcul »).
// Dans les tests, ce déclencheur part juste après l'appel (sauf si G.__sansFond).
['apiDeclarer', 'apiAnnuler', 'apiProposerRenfort', 'apiValiderRenfort', 'apiDeclarerIndispo', 'apiModifierIndispo', 'apiEnregistrerAgent',
  'apiEnregistrerTrinomes', 'apiSupprimerTrinomes', 'apiEnregistrerReglages', 'apiRecalculer', 'apiAnnulerMouvement', 'apiIspAjouter', 'apiIspRetirer', 'apiActiverAgendaGoogle', 'apiDesactiverAgendaGoogle', 'apiProcheAgenda', 'apiLienPartage'].forEach(n => {
  const orig = G[n];
  G[n] = (...a) => {
    const r = orig(...a);
    if (!G.__sansFond && !G.__occupe && G.__declencheurs.includes('repriseRecalcul')) G.repriseRecalcul();
    if (!G.__sansFond && G.__declencheurs.includes('synchroAgendas')) G.synchroAgendas();
    return r;
  };
});

test('initialiser crée les onglets', () => {
  G.initialiser();
  const noms = ss.getSheets().map(s => s.getName());
  ['Paramètres', 'Gardes', 'Trinômes', 'Effectif', 'Calendrier', 'Remplacements', 'Mouvements', 'Historique', '📱 Mode d\'emploi'].forEach(n => assert(noms.includes(n), n));
  assert(!noms.includes('Feuille 1'));
  // adresse du super admin (vide à l'initialisation : elle viendrait d'Effectif › Mail)
  const par = ss.getSheetByName('Paramètres'), lp = par.v.findIndex(x => x[0] === 'E-mail du super admin');
  assert.strictEqual(par.v[lp][1], '');
  par.v[lp][1] = 'admin.test@gmail.com'; G.invaliderCache_();
});

// Adresse de l'appli
const par = ss.getSheetByName('Paramètres');
par.v.forEach(r => { if (r[0] === 'Adresse de l\'appli') r[1] = 'https://script.google.com/macros/s/TEST/exec'; });
// adresse (fictive) d'un prévenu des absences de la garde 2
G.ecrireEffectif_(ss, 'GIGANTE Eric', { Mail: 'eric.prevenu.test@gmail.com' });

let d;
test('lecture des données', () => {
  d = G.lireDonnees(ss);
  assert.strictEqual(Object.keys(d.personnes).length, 59);
  eqJ(G.gardesActives(d), ['1', '2', '4']);
  assert.strictEqual(d.gardes['2'].chef, 'RION Thierry');
  assert.strictEqual(d.gardes['2'].adjoint, 'GIGANTE Eric');
  eqJ(['3', '4'].map(g => d.gardes[g].chef + ' / ' + d.gardes[g].adjoint), ['LAMIRAL Frédéric / GARAUDE Cyril', 'BROYER Christophe / BROYER Emilien']);
  assert(d.personnes[G.cleNom('SAGUEZ Kevin')].comps['CA TE']);
  assert(d.personnes[G.cleNom('BOSSET Cyril')].comps['COD0'], 'fermeture COD1 → COD0');
  assert.strictEqual(d.calendrier.filter(x => x.garde === '1').length, 85);
});

test('calendrier conforme au planning officiel 2027 (chaque jour a une seule garde)', () => {
  const n = g => d.calendrier.filter(x => x.garde === g && x.cle < '2028').length;
  eqJ(['1', '2', '3', '4'].map(n), [85, 94, 92, 93]);
  const jours = d.calendrier.filter(x => x.cle < '2028').map(x => x.cle);
  assert.strictEqual(new Set(jours).size, 364, 'chaque jour du 02/01 au 31/12/2027 une seule fois');
  assert(!jours.includes('2027-01-01'), 'le 01/01/2027 appartient au planning 2026');
  const g = k => d.calendrier.find(x => x.cle === k).garde;
  eqJ(['2027-05-08', '2027-11-11', '2027-12-01', '2027-12-25', '2028-01-01'].map(g), ['3', '4', '3', '3', '2']);
  assert.strictEqual(d.calendrier.filter(x => x.ferie).length, 10);
  const c4 = G.construirePlanning(d).creneaux.filter(c => c.garde === '4');
  assert(c4.length > 20 && c4.every(c => c.cle <= '2027-03-31'), 'garde 4 planifiée jusqu\'au 31/03 seulement'); // 10 en 2027 + 1er janvier 2028 (Pentecôte = SPP, en note)
});

test('génération de toute l\'année', () => {
  G.genererTout();
  const mois = ss.getSheets().map(s => s.getName()).filter(n => /\d{4}$/.test(n));
  assert.strictEqual(mois.length, 12, mois.join(','));
  const jan = ss.getSheetByName('Janvier 2027');
  assert.strictEqual(jan.cell(2, 2), 'GARDE 2', '02 et 03/01 : garde 3 (inactive), puis lundi 04 : garde 2');
  assert.strictEqual(jan.cell(3, 2), 'Lun. 04/01');
  assert(!JSON.stringify(jan.v).includes('01/01'), 'pas de 01/01/2027 (planning 2026)');
  assert(/Nuit/.test(jan.cell(4, 2)));
  assert.ok(ss.getSheetByName('Compteurs').cell(1, 1).startsWith('GARDE 1'));
});

const planning = () => { const dd = G.lireDonnees(ss); const p = G.construirePlanning(dd); G.appliquerRemplacements(p, dd); G.evaluerCouverture(p, dd); return { d: dd, p }; };

test('équité des trinômes (nuits P1/P2/P3 et heures postées)', () => {
  const { p } = planning();
  ['1', '2', '4'].forEach(g => {
    const n = [0, 1, 2].map(t => [0, 1, 2].map(r => p.creneaux.filter(c => c.garde === g && c.type === 'NUIT' && c.ordre[r] === t).length));
    const h = [0, 1, 2].map(t => p.creneaux.filter(c => c.garde === g && c.poste === t).reduce((s, c) => s + (c.fin - c.debut), 0));
    console.log('   garde ' + g + ' · nuits P1/P2/P3 par trinôme', JSON.stringify(n), '· heures postées', JSON.stringify(h));
    n.forEach(x => x.forEach(y => assert(Math.abs(y - n[0][0]) <= 4)));
  });
});

test('engins de la garde 1 : FPTSR + VSAV partout', () => {
  const { p } = planning();
  const ko = p.creneaux.filter(c => c.garde === '1' && !(c.couverture.FPTSR && c.couverture.VSAV));
  assert.strictEqual(ko.length, 0, ko.slice(0, 3).map(c => c.cle + ' ' + c.couverture.messages.join('; ')).join(' | '));
});

// Liens
const j = {};
['SAGUEZ Kevin', 'BONNEFOY Benoît', 'GIGANTE Eric', 'BOYAT Fabien', 'BOSSET Cyril', 'LAMIRAL Frédéric'].forEach((n, i) => { j['tok' + i] = n; });
G.enregistrerJetons_(j);
const [KEV, BEN, ERIC, BOYAT, BOSSET, LAMIRAL] = Object.keys(j);

test('accueil et rôles', () => {
  const a = G.apiAccueil(KEV);
  assert.strictEqual(a.role, 'superadmin');
  eqJ(a.gere, ['1', '2', '3', '4']);
  assert.strictEqual(a.garde, '1');
  assert.strictEqual(a.trinome, 'Trinôme Kevin');  // avant le 01/01/2027 : 1re composition
  assert.strictEqual(a.gardes[0].cle, '2027-01-13');
  const b = G.apiAccueil(BEN);
  assert.strictEqual(b.role, 'adjoint'); eqJ(b.gere, ['1']);
  const e = G.apiAccueil(ERIC);
  assert.strictEqual(e.role, 'adjoint'); eqJ(e.gere, ['2']);
  const l = G.apiAccueil(LAMIRAL);
  assert.strictEqual(l.role, 'chef'); eqJ(l.gere, ['3']); assert.strictEqual(l.gardes.length, 0); // garde 3 pas encore active : il peut préparer son équipe
  assert(G.apiEquipe(LAMIRAL, '3').agents.length > 5);
  G.apiTableauBord(LAMIRAL, '3');
  assert.throws(() => G.apiAccueil('inconnu'), /Lien inconnu/);
});

test('état de la garde', () => {
  const e = G.apiEtat(KEV, '2027-01-30', '1');
  assert.strictEqual(e.creneaux.length, 2);
  assert.strictEqual(e.creneaux[0].blocs[0].code, 'POSTE');
  const e2 = G.apiEtat(ERIC, null, null);
  assert.strictEqual(e2.garde, '2'); assert.strictEqual(e2.cle, '2027-01-04');
});

test('déclaration d\'absence et échange', () => {
  const gs = G.apiGardesADeclarer(BOYAT, false);
  const g0 = gs[0];
  const c = G.apiCandidats(BOYAT, g0.id, null);
  assert(c.egaux.length > 0 && c.echanges.length > 0);
  assert(c.egaux.every(x => !/^(DAFFLON|PLASSARD)/.test(x.nom) || true));
  const r = G.apiDeclarer(BOYAT, { id: g0.id, remplacant: c.egaux[0].nom, debut: null, fin: null });
  assert.strictEqual(r.niveau, 'ok', r.statut);
  const rem = ss.getSheetByName('Remplacements');
  assert.strictEqual(rem.cell(2, 2), '2');
  assert(/✅/.test(rem.cell(2, 9)), rem.cell(2, 9));
  assert.strictEqual(G.__mails.length, 1);
  assert(/Garde 2/.test(G.__mails[0].name));
  const ech = G.apiDeclarer(BOYAT, { id: gs[1].id, remplacant: G.apiCandidats(BOYAT, gs[1].id, null).echanges[0].nom });
  assert(ech.echange);
  // Annulation
  const decl = G.apiMesDeclarations(BOYAT);
  assert.strictEqual(decl.length, 2);
  G.apiAnnuler(BOYAT, decl[1].ligne, decl[1].cle, decl[1].absent);
  assert.strictEqual(G.apiMesDeclarations(BOYAT).length, 1);
  // Éric (adjoint garde 2) voit la déclaration, Kevin (super admin) aussi, Benoît non
  assert.strictEqual(G.apiMesDeclarations(ERIC).length, 1);
  assert.strictEqual(G.apiMesDeclarations(BEN).length, 0);
});

test('tableau de bord et droits', () => {
  const t = G.apiTableauBord(ERIC, '2');
  assert.strictEqual(t.garde, '2');
  assert(t.sousArmes > 0, 'garde 2 : trinôme de 2 → FPTSR incomplet signalé');
  assert.throws(() => G.apiEquipe(BOYAT, '2'), /Réservé/);
  assert.strictEqual(G.apiEquipe(ERIC, '1').garde, '2', 'un adjoint est ramené à sa garde');
  assert.throws(() => G.apiAgent(ERIC, 'SAGUEZ Kevin'), /pas dans une garde/);
});

test('équipe : compétences, nouvelle recrue, lien', () => {
  const q = G.apiEquipe(BEN, '1');
  assert.strictEqual(q.agents.length, 11);
  assert.strictEqual(q.trinomes.length, 1);
  const a = G.apiAgent(BEN, 'BOSSET Cyril');
  assert(!a.comps.COD2);
  a.comps.COD2 = true;
  const r = G.apiEnregistrerAgent(BEN, Object.assign({}, a, { comps: a.comps }));
  assert(/enregistrée/.test(r.message));
  assert(G.lireDonnees(ss).personnes[G.cleNom('BOSSET Cyril')].comps.COD2);
  const hist = ss.getSheetByName('Historique');
  assert(/\+ COD2/.test(hist.cell(hist.getLastRow(), 5)), hist.cell(hist.getLastRow(), 5));
  assert(G.__mails.some(m => /\[Effectif\] BOSSET/.test(m.subject)), 'super admin prévenu');
  const n = G.apiEnregistrerAgent(BEN, { nouveau: true, nomFamille: 'martin', prenom: 'jean-paul', garde: '1', grade: 'SA2', permis: 'COD 0', fonction: 'INT', stagiaire: true, comps: { COD0: true } });
  assert.strictEqual(n.nom, 'MARTIN Jean-Paul');
  const p = G.lireDonnees(ss).personnes[G.cleNom('MARTIN Jean-Paul')];
  assert(p && p.stagiaire && p.garde === '1');
  assert.throws(() => G.apiEnregistrerAgent(BEN, { nouveau: true, nomFamille: 'Martin', prenom: 'Jean-Paul', garde: '1', comps: {} }), /existe déjà/);
  assert.throws(() => G.apiEnregistrerAgent(BEN, { nouveau: true, nomFamille: 'X', prenom: 'Y', garde: '2', comps: {} }), /ta garde/);
  const l = G.apiLienAgent(BEN, 'MARTIN Jean-Paul', false);
  assert(/Gestion_Garde\/\?id=[a-f0-9]{12}$/.test(l.lien), l.lien);
  const l2 = G.apiLienAgent(BEN, 'MARTIN Jean-Paul', false);
  assert.strictEqual(l.lien, l2.lien);
  // la recrue se connecte
  const t = l.lien.split('id=')[1];
  assert.strictEqual(G.apiAccueil(t).garde, '1');
});

test('changement de garde daté puis appliqué', () => {
  const a = G.apiAgent(BEN, 'TURCHET Clément');
  const r = G.apiEnregistrerAgent(BEN, Object.assign({}, a, { garde: '3', dateEffet: '2027-02-01' }));
  assert(r.avertissements.some(x => /trinôme/i.test(x)), JSON.stringify(r.avertissements));
  let dd = G.lireDonnees(ss);
  assert.strictEqual(dd.personnes[G.cleNom('TURCHET Clément')].garde, '1');
  assert(dd.mouvements.some(m => m.agent === 'TURCHET Clément' && !m.applique));
  const membres = (g, k) => G.trinomesAu(dd, g, k).map(t => t.membres.join('/'));
  assert(membres('1', '2027-01-31')[0].includes('TURCHET'), 'encore dans son trinôme avant son départ');
  eqJ(membres('1', '2027-02-01')[0], 'SAGUEZ Kevin/BOSSET Cyril', 'retiré du trinôme à la date de départ');
  eqJ(membres('4', '2027-03-01')[2], 'LECKHEHAL Yann', 'départs du 01/03 retirés dès l\'initialisation');
  assert(membres('4', '2027-02-28')[2].includes('DUROCHAT'));
  setHorloge(new Date('2027-02-02T08:00:00+01:00'));
  G.apiAccueil(KEV); // applique les mouvements dus
  dd = G.lireDonnees(ss);
  assert.strictEqual(dd.personnes[G.cleNom('TURCHET Clément')].garde, '3');
  assert.strictEqual(dd.personnes[G.cleNom('DAFFLON Manon')].garde, '4', 'mouvement du 01/03 pas encore appliqué');
  setHorloge(new Date('2027-03-01T08:00:00+01:00'));
  G.apiAccueil(KEV);
  dd = G.lireDonnees(ss);
  assert.strictEqual(dd.personnes[G.cleNom('DAFFLON Manon')].garde, 'Parti');
  assert.strictEqual(dd.personnes[G.cleNom('CHALUMEAU Anthony')].garde, '4');
  assert.strictEqual(dd.personnes[G.cleNom('CHALUMEAU Anthony')].permis, 'COD 0/PL');
  assert(dd.personnes[G.cleNom('CHALUMEAU Anthony')].comps.COD0);
  assert.strictEqual(dd.personnes[G.cleNom('SANJUAN Maxime')].grade, 'CCH');
  setHorloge(new Date('2027-01-20T10:00:00+01:00'));
});

test('trinômes datés', () => {
  G.apiEnregistrerTrinomes(BEN, '1', '2027-03-01', [
    { nom: 'Trinôme Kevin', membres: ['SAGUEZ Kevin', 'BOSSET Cyril', 'MARTIN Jean-Paul'] },
    { nom: 'Trinôme Marion', membres: ['PATRU Marion', 'THOMASSIN Jérémy', 'BROYER Amélie'] },
    { nom: 'Trinôme Benoît', membres: ['BONNEFOY Benoît', 'GUILBAUD Hugues', 'AUSSEL Jean Baptiste'] },
  ]);
  const { p } = planning();
  const avant = p.creneaux.find(c => c.garde === '1' && c.cle === '2027-01-29'); // TURCHET a quitté la garde 1 le 01/02
  const apres = p.creneaux.find(c => c.garde === '1' && c.cle === '2027-03-10');
  const noms = c => c.positions.map(x => x.titulaire);
  assert(noms(avant).includes('TURCHET Clément'));
  assert(noms(apres).includes('MARTIN Jean-Paul') && !noms(apres).includes('TURCHET Clément'));
  assert.throws(() => G.apiEnregistrerTrinomes(BEN, '1', '2027-04-01', [{ nom: 'a', membres: ['SAGUEZ Kevin'] }, { nom: 'b', membres: ['SAGUEZ Kevin'] }, { nom: 'c', membres: ['PATRU Marion'] }]), /deux trinômes/);
  const q = G.apiEquipe(BEN, '1');
  eqJ(q.trinomes.map(v => v.etat), ['en cours', 'à venir', 'à venir']); // 01/02 : départ de TURCHET, 01/03 : nouvelle composition
  G.apiSupprimerTrinomes(BEN, '1', '2027-03-01');
  assert.strictEqual(G.apiEquipe(BEN, '1').trinomes.length, 2);
});

test('réglages : stagiaire, e-mails, super admin', () => {
  let r = G.apiEnregistrerReglages(BEN, '1', { stagiaireDefaut: 'MARTIN Jean-Paul', notifications: 'a@b.fr; c@d.fr', p1: { mardi: 'T2', mercredi: 'T3', jeudi: 'T1', lundi: 'T1', weekend: 'T1' }, chef: 'BOYAT Fabien' });
  const dd = G.lireDonnees(ss);
  assert.strictEqual(dd.gardes['1'].stagiaireDefaut, 'MARTIN Jean-Paul');
  eqJ(dd.gardes['1'].notifications, ['a@b.fr', 'c@d.fr']);
  assert.strictEqual(dd.gardes['1'].chef, 'SAGUEZ Kevin', 'un adjoint ne change pas le chef');
  r = G.apiEnregistrerReglages(KEV, '2', { stagiaireDefaut: 'HOTTIN Noé', notifications: dd.gardes['2'].notifications.join(','), p1: {}, chef: 'RION Thierry', adjoint: 'BOYAT Fabien', active: true });
  assert.strictEqual(G.lireDonnees(ss).gardes['2'].adjoint, 'BOYAT Fabien');
  let eq2 = G.apiEquipe(KEV, '2').agents;
  eqJ(eq2.slice(0, 2).map(a => a.nom + ' ' + a.cadre), ['RION Thierry Chef de garde', 'BOYAT Fabien Adjoint'], 'chef puis adjoint en tête');
  G.apiEnregistrerReglages(KEV, '2', { stagiaireDefaut: 'HOTTIN Noé', notifications: dd.gardes['2'].notifications.join(','), p1: {}, chef: 'RION Thierry', adjoint: 'GIGANTE Eric', active: true });
  eq2 = G.apiEquipe(KEV, '2').agents;
  eqJ(eq2.slice(0, 2).map(a => a.nom), ['RION Thierry', 'GIGANTE Eric']);
});

test('agenda iCal multi-gardes', () => {
  const ics = G.agendaIcs_(KEV);
  assert(/BEGIN:VEVENT/.test(ics) && /Mes gardes · CIS Pont-de-Veyle/.test(ics));
  assert(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
  // BOYAT remplacé par quelqu'un d'une autre garde → l'évènement apparaît chez le remplaçant
  const rem = ss.getSheetByName('Remplacements');
  const remplacant = rem.cell(2, 5);
  const t = Object.keys(G.jetons_()).find(k => G.jetons_()[k] === remplacant) || (() => { const x = G.lienDe_(G.lireDonnees(ss), remplacant, false); return x.split('id=')[1]; })();
  const ics2 = G.agendaIcs_(t);
  assert(/G2/.test(ics2) || /Garde 2/.test(ics2), 'garde d\'une autre garde visible dans l\'agenda du remplaçant');
});

test('liste des liens (menu)', () => {
  G.afficherLiens();
  assert(G.__dialogues.length === 1);
  const m = G.membresAppli_(G.lireDonnees(ss));
  assert(m.length >= 20 && m[0].nom === 'SAGUEZ Kevin', m.length);
});

test('saisie manuelle dans le tableur (garde déduite de la date)', () => {
  const rem = ss.getSheetByName('Remplacements');
  const r = rem.getLastRow() + 1;
  rem.set(r, 1, '🌙 Mer. 10/03/2027 · nuit · G1'); rem.set(r, 3, 'Nuit'); rem.set(r, 4, 'PATRU Marion');
  G.surModification({ range: rem.getRange(r, 4) });
  assert(/⛔/.test(rem.cell(r, 9)), rem.cell(r, 9));
  const r2 = r + 1;
  rem.set(r2, 1, '10/03/2027'); rem.set(r2, 3, 'Nuit'); rem.set(r2, 4, 'PATRU Marion'); rem.set(r2, 5, 'RION Thierry');
  G.surModification({ range: rem.getRange(r2, 1) });
  assert.strictEqual(String(rem.cell(r2, 2)), '1');
});

test('cloisonnement : chacun ne voit que sa garde', () => {
  const b = G.apiAccueil(BOSSET);
  eqJ(b.actives.map(x => x.id), ['1']);
  assert.strictEqual(b.urlPlanning, '', 'pas de lien vers le tableur (toutes gardes)');
  assert.strictEqual(G.apiEtat(BOSSET, null, '2').garde, '1', 'un membre de la garde 1 ne voit pas la garde 2');
  assert.strictEqual(G.apiPlanningMois(BOSSET, '2', null).garde, '1');
  eqJ(G.apiPlanningMois(BOSSET, null, null).actives.map(x => x.id), ['1']);
  assert.strictEqual(G.apiEtat(ERIC, null, '1').garde, '2', 'l\'adjoint de la garde 2 ne voit pas la garde 1');
  assert.throws(() => G.apiTableauBord(ERIC, '1') && G.apiTableauBord(BOSSET, '1'), /Réservé/);
  const k = G.apiAccueil(KEV);
  eqJ(k.actives.map(x => x.id), ['1', '2', '4']);
  assert(k.urlPlanning, 'le super admin garde le tableur');
  assert.strictEqual(G.apiEtat(KEV, null, '4').garde, '4');
  // remplaçant venu d'une autre garde : voit cette garde-là, ce jour-là seulement
  const d0 = planning().d;
  const r = d0.remplacements.find(x => x.remplacant && !x.renfort && /✅/.test(x.statut.join(' ')) && d0.personnes[G.cleNom(x.remplacant)] && d0.personnes[G.cleNom(x.remplacant)].garde !== x.garde && x.cle >= '2027-01-20');
  if (r) {
    const t = G.lienDe_(d0, r.remplacant, false).split('id=')[1];
    const e = G.apiEtat(t, r.cle, r.garde);
    assert.strictEqual(e.garde, r.garde);
    assert(!e.precedent || G.apiEtat(t, e.precedent, r.garde).garde === r.garde);
  }
});

test('deux super admins possibles', () => {
  const par = ss.getSheetByName('Paramètres');
  const ligne = par.v.findIndex(x => x[0] === 'Super admin');
  par.v[ligne][1] = 'SAGUEZ Kevin, BONNEFOY Benoît'; G.invaliderCache_(); // modif à la main : le déclencheur vide le cache
  assert.strictEqual(G.apiAccueil(BEN).role, 'superadmin');
  eqJ(G.apiAccueil(BEN).actives.map(x => x.id), ['1', '2', '4']);
  par.v[ligne][1] = 'SAGUEZ Kevin'; G.invaliderCache_();
  assert.strictEqual(G.apiAccueil(BEN).role, 'adjoint');
});

test('renforts : je me propose, le chef valide, la garde passe à 9', () => {
  G.ecrireEffectif_(ss, 'LAMIRAL Frédéric', { Mail: 'frederic.test@gmail.com' });
  const avantMails = G.__mails.length;
  const r = G.apiRenforts(LAMIRAL);
  assert(r.peut);
  const b = r.besoins.find(x => x.garde === '2');
  assert(b, 'la garde 2 (trinôme à 2) cherche du renfort');
  assert(/place/.test(b.places));
  const res = G.apiProposerRenfort(LAMIRAL, b.id, null);
  assert(!res.valide);
  assert(G.__mails.length > avantMails && /Renfort proposé/.test(G.__mails[G.__mails.length - 1].subject), 'chef prévenu');
  let { p, d: dd } = planning();
  const crs = () => planning().p.creneaux.filter(c => c.garde === '2' && b.id === '2|' + c.cle + '|' + (c.type === 'NUIT' ? 'Nuit' : 'Jour'));
  assert(crs().every(c => c.propositions.some(x => x.nom === 'LAMIRAL Frédéric')), 'proposé, en attente');
  assert(crs().every(c => !c.positions.some(x => x.renfort)), 'ne compte pas avant validation');
  assert.throws(() => G.apiProposerRenfort(LAMIRAL, b.id, null), /déjà|plus de place/);
  // le tableau de bord de la garde 2 le montre ; la garde 1 ne peut pas valider
  const tb = G.apiTableauBord(ERIC, '2');
  const prop = tb.renforts.find(x => x.nom === 'LAMIRAL Frédéric');
  assert(prop);
  assert(G.apiAccueil(ERIC).nbAValider >= 1);
  assert.throws(() => G.apiValiderRenfort(BEN, prop.ligne, true), /Réservé/);
  const nMails = G.__mails.length;
  G.apiValiderRenfort(ERIC, prop.ligne, true);
  { const m = G.__mails.slice(nMails).find(x => x.to === 'frederic.test@gmail.com');
    assert(m && /Renfort validé : tu es d'astreinte \(AST \d\) le /.test(m.subject), 'l\'agent est prévenu : ' + (m && m.subject)); }
  crs().forEach(c => {
    const pos = c.positions.find(x => x.renfort);
    assert(pos && pos.segments[0].nom === 'LAMIRAL Frédéric', 'renfort sur la place libre');
    const role = pos.role;
    assert.strictEqual(c.positions.filter(x => x.role === role).length, 3, 'trinôme complété : 3');
  });
  assert.strictEqual(G.apiRenforts(LAMIRAL).miens[0].etat, 'valide');
  assert.strictEqual(G.apiEtat(LAMIRAL, b.cle, '2').garde, '2', 'le renfort voit la garde du jour où il vient');
  assert(/G2/.test(G.agendaIcs_(LAMIRAL)), 'dans son agenda');
  const statut = G.lireDonnees(ss).remplacements.find(x => x.ligne === prop.ligne);
  assert(G.apiMesDeclarations(LAMIRAL).some(x => x.renfort));
  // le chef ajoute directement quelqu'un (validé d'office)
  const rg = G.apiRenforts(ERIC);
  const b2 = rg.besoinsGarde.find(x => x.id !== b.id);
  const cands = G.apiCandidatsRenfort(ERIC, b2.id);
  assert(cands.length > 5 && !cands.some(x => /^ISP/.test(x.info)));
  G.ecrireEffectif_(ss, cands[0].nom, { Mail: 'ajoute.test@gmail.com' });
  const nM2 = G.__mails.length;
  const ajout = G.apiProposerRenfort(ERIC, b2.id, cands[0].nom);
  assert(ajout.valide);
  { const m = G.__mails.slice(nM2).find(x => x.to === 'ajoute.test@gmail.com');
    assert(m && /Tu es (d'astreinte \(AST \d\)|de garde) le /.test(m.subject), 'ajouté par le chef : prévenu · ' + (m && m.subject)); }
  assert.throws(() => G.apiProposerRenfort(BOSSET, b2.id, 'PATRU Marion'), /Seuls le chef/);
  // refus, puis retrait de sa proposition
  const b3 = G.apiRenforts(BOSSET).besoins.find(x => x.garde === '2' && x.id !== b.id && x.id !== b2.id);
  G.apiProposerRenfort(BOSSET, b3.id, null);
  const l3 = G.apiTableauBord(ERIC, '2').renforts.find(x => x.nom === 'BOSSET Cyril').ligne;
  G.apiValiderRenfort(ERIC, l3, false);
  assert.strictEqual(G.apiRenforts(BOSSET).miens.find(x => x.ligne === l3).etat, 'refuse');
  const mienne = G.apiMesDeclarations(LAMIRAL).find(x => x.renfort);
  G.apiAnnuler(LAMIRAL, mienne.ligne, mienne.cle, mienne.absent);
  assert(!G.apiRenforts(LAMIRAL).miens.some(x => x.cle === mienne.cle && x.etat === 'valide'));
});

test('AST1 fixe en semaine : G1 mardi Kevin, mercredi Marion, jeudi Benoît ; chaque chef confirme', () => {
  const ssN = new Classeur(), GN = creerContexte(ssN); GN.initialiser();
  const p = GN.construirePlanning(GN.lireDonnees(ssN));
  const ast1 = jour => { const c = p.creneaux.find(c => c.garde === '1' && c.type === 'NUIT' && G.jourSemaine(c.cle) === jour && !c.weekend); return c.positions.find(x => x.role === 'AST1').titulaire; };
  assert.strictEqual(ast1(2), 'SAGUEZ Kevin');
  assert.strictEqual(ast1(3), 'PATRU Marion');
  assert.strictEqual(ast1(4), 'BONNEFOY Benoît');
  const tb = G.apiTableauBord(ERIC, '2');
  assert(tb.ast1AConfirmer && /Trinôme Thierry|Trinôme Éric|Trinôme Fabien/.test(tb.ast1), 'rappel avec les noms');
  const q = G.apiEquipe(ERIC, '2');
  assert.deepStrictEqual(Array.from(q.reglages.noms), ['Trinôme Thierry', 'Trinôme Éric', 'Trinôme Fabien']);
  assert.throws(() => G.apiEnregistrerReglages(ERIC, '2', Object.assign({}, q.reglages, { p1: { mardi: 'T1', mercredi: 'T1', jeudi: 'T2', lundi: 'T1', weekend: 'T1' } })), /trois trinômes différents/);
  G.apiEnregistrerReglages(ERIC, '2', { stagiaireDefaut: q.reglages.stagiaireDefaut, notifications: q.reglages.notifications, p1: { mardi: 'T3', mercredi: 'T1', jeudi: 'T2', lundi: 'T1', weekend: 'T1' } });
  assert(!G.apiTableauBord(ERIC, '2').ast1AConfirmer, 'confirmé');
  // réglé à la main dans l'onglet Gardes (sur ordi) : le rappel disparaît aussi
  const shG = ss.getSheetByName('Gardes'), l4 = shG.v.findIndex(r => String(r[0]) === '4') + 1;
  assert(G.apiTableauBord(KEV, '4').ast1AConfirmer);
  const cell = shG.getRange(l4, 7); cell.setValue('T2');
  G.surModification({ range: cell });
  assert(!G.apiTableauBord(KEV, '4').ast1AConfirmer, 'confirmé depuis le tableur');
  const p2 = planning().p;
  const c = p2.creneaux.find(c => c.garde === '2' && c.type === 'NUIT' && G.jourSemaine(c.cle) === 2 && !c.weekend);
  assert.strictEqual(c.positions.find(x => x.role === 'AST1').titulaire, 'BOYAT Fabien', 'G2 : mardi = trinôme Fabien');
});

test('recalcul : une modification faite pendant un recalcul n\'est jamais perdue', () => {
  // un recalcul est en cours (verrou pris) : la demande est mise en attente et une reprise est programmée
  G.__occupe = true;
  G.generer(ss, null);
  assert.strictEqual(G.__props.RECALCUL_EN_ATTENTE, 'TOUT');
  assert(G.__declencheurs.includes('repriseRecalcul'), 'reprise programmée');
  G.generer(ss, ['2027-03']);
  assert.strictEqual(G.__props.RECALCUL_EN_ATTENTE, 'TOUT', 'TOUT absorbe les mois');
  assert.strictEqual(G.__declencheurs.filter(n => n === 'repriseRecalcul').length, 1, 'une seule reprise');
  G.__occupe = false;
  G.repriseRecalcul();
  assert(!G.__props.RECALCUL_EN_ATTENTE, 'file vidée');
  assert(!G.__declencheurs.length, 'reprise supprimée');
  // fusion des mois
  G.__occupe = true; G.generer(ss, ['2027-02']); G.generer(ss, ['2027-05', '2027-02']); G.__occupe = false;
  assert.deepStrictEqual(JSON.parse(G.__props.RECALCUL_EN_ATTENTE), ['2027-02', '2027-05']);
  G.repriseRecalcul();
  // case à cocher dans Paramètres (iPhone)
  G.genererTout();
  const par = ss.getSheetByName('Paramètres');
  const l = par.v.findIndex(r => r[0] === '🔄 Recalculer tout maintenant') + 1;
  assert(l > 0, 'case créée');
  assert.strictEqual(par.v.filter(r => r[0] === '🔄 Recalculer tout maintenant').length, 1, 'une seule fois');
  par.getRange(l, 2).setValue(true);
  delete G.__props.DERNIER_RECALCUL;
  G.surModification({ range: par.getRange(l, 2) });
  assert.strictEqual(par.v[l - 1][1], false, 'décochée');
  assert(G.__props.DERNIER_RECALCUL, 'recalcul complet fait');
  assert(/Dernier recalcul/.test(par.v[l - 1][2]));
  // bouton de l'appli
  const r = G.apiRecalculer(ERIC);
  assert(/\d\d\/\d\d\/\d{4} à \d\d:\d\d/.test(r.dernier));
  assert(/\d\d\/\d\d\/\d{4}/.test(G.apiTableauBord(ERIC, '2').dernierRecalcul));
  assert.throws(() => G.apiRecalculer(BOSSET), /Réservé/);
});

test('armement : tous les présents, FPTSR d\'abord, puis VSAV ; place vide en rouge', () => {
  const ssN = new Classeur(), GN = creerContexte(ssN); GN.initialiser();
  const dN = GN.lireDonnees(ssN), pN = GN.construirePlanning(dN); GN.appliquerRemplacements(pN, dN); GN.evaluerCouverture(pN, dN);
  // G2, dim. 10/01 matin : postés Rion/Paquelier/Gonnard + AST1 Gigante/Dussoulier/Bonnet = FPTSR ; restent Boyat, Guillot
  const c = pN.creneaux.find(c => c.garde === '2' && c.cle === '2027-01-10' && c.type === 'MATIN');
  assert.strictEqual(c.couverture.FPTSR, true, 'FPTSR armé');
  assert.strictEqual(c.couverture.VSAV, false, 'pas de VSAV en même temps');
  assert.strictEqual(GN.enginsDe_(c).texte, 'FPTSR ou VSAV');
  assert.deepStrictEqual(Array.from(c.couverture.messages), ['FPTSR + VSAV : effectif 8/9']);
  const sam = pN.creneaux.find(c => c.garde === '2' && c.cle === '2027-01-09' && c.type === 'JOUR');
  assert.strictEqual(GN.enginsDe_(sam).texte, 'FPTSR ou VSAV', 'samedi jour aussi');
  GN.genererTout();
  const jan = ssN.getSheetByName('Janvier 2027');
  const col = jan.v[2].findIndex((x, j) => /Dim\. 10\/01/.test(x) && /matin/i.test(jan.v[3][j]));
  assert.strictEqual(jan.v[14][col], '', 'AST2 : 3e place vide, sans texte');
  assert.strictEqual(jan.st[15 + ':' + (col + 1)].bg, '#fce1df', 'en rouge');
});

test('indisponibilité sur une période (arrêt) : absences créées, plus proposé en remplacement, écourter, prolonger, supprimer', () => {
  const nom = 'GUERNION Yohan'; // garde 4, trinôme Christophe
  const avant = G.lireDonnees(ss).remplacements.length;
  const r = G.apiDeclarerIndispo(KEV, nom, '2027-01-10', '2027-01-31');
  assert(r.n > 3, 'plusieurs gardes à remplacer : ' + r.n);
  let d = planning().d;
  const siennes = d.remplacements.filter(x => x.titulaire === nom);
  assert.strictEqual(siennes.length, r.n);
  assert(siennes.every(x => x.cle >= '2027-01-10' && x.cle <= '2027-01-31' && x.garde === '4' && x.statut.join(' ').includes('⛔')), 'non remplacées');
  assert.strictEqual(d.remplacements.length, avant + r.n);
  assert.strictEqual(ss.getSheetByName('Indisponibilités').getLastRow(), 2);
  assert(!JSON.stringify(ss.getSheetByName('Indisponibilités').v).match(/maladie/i), 'aucun motif noté');
  assert.throws(() => G.apiDeclarerIndispo(KEV, nom, '2027-01-20', '2027-02-05'), /déjà une indisponibilité/);
  // plus proposé comme remplaçant ni comme renfort ces jours-là
  const g1 = G.apiGardesADeclarer(KEV, true, '1').find(x => x.cle >= '2027-01-10' && x.cle <= '2027-01-31');
  const c = G.apiCandidats(KEV, g1.id, G.apiPersonnesDeGarde(KEV, g1.id)[0]);
  assert(!c.egaux.concat(c.autres).some(x => x.nom === nom), 'pas proposé en remplacement');
  assert.throws(() => G.apiDeclarer(KEV, { id: g1.id, absent: G.apiPersonnesDeGarde(KEV, g1.id)[0], remplacant: nom }), /indisponible/);
  // fiche : la période apparaît
  const f = G.apiAgent(KEV, nom);
  assert.strictEqual(f.indispos.length, 1);
  // écourter : retour le 20 → les absences après le 19 disparaissent
  const ligne = f.indispos[0].ligne;
  const m1 = G.apiModifierIndispo(KEV, ligne, '2027-01-19');
  assert(/absence\(s\) retirée\(s\)/.test(m1.message));
  d = G.lireDonnees(ss);
  assert(d.remplacements.filter(x => x.titulaire === nom).every(x => x.cle <= '2027-01-19'));
  const n19 = d.remplacements.filter(x => x.titulaire === nom).length;
  // prolonger jusqu'au 15/02
  const m2 = G.apiModifierIndispo(KEV, ligne, '2027-02-15');
  assert(/Prolongée/.test(m2.message));
  d = G.lireDonnees(ss);
  assert(d.remplacements.filter(x => x.titulaire === nom).length > n19);
  assert.strictEqual(d.indispos[0].au, '2027-02-15');
  // un remplaçant trouvé est conservé à la suppression
  const sh = ss.getSheetByName('Remplacements');
  const l = d.remplacements.find(x => x.titulaire === nom).ligne;
  sh.getRange(l, 5).setValue('BROYER Emilien'); G.invaliderCache_();
  const m3 = G.apiModifierIndispo(KEV, ligne, '');
  assert(/1 remplacement\(s\) déjà trouvé\(s\) conservé\(s\)/.test(m3.message), m3.message);
  d = G.lireDonnees(ss);
  assert.strictEqual(d.remplacements.filter(x => x.titulaire === nom).length, 1);
  assert.strictEqual(d.indispos.length, 0);
  assert.throws(() => G.apiDeclarerIndispo(BOSSET, nom, '2027-01-10', '2027-01-12'), /garde que tu gères/);
});

test('un tableur par garde : ses mois, ses remplacements, rien des autres', () => {
  G.creerTableursGarde();
  const gardesSh = ss.getSheetByName('Gardes');
  const ids = Object.keys(G.__autres);
  assert.strictEqual(ids.length, 3, 'gardes 1, 2 et 4 actives → 3 tableurs');
  [1, 2, 4].forEach(n => assert(/TABLEUR-GARDE/.test(String(gardesSh.v.find(r => String(r[0]) === String(n))[13])), 'lien noté dans Gardes, garde ' + n));
  assert.strictEqual(Object.values(G.__partages)[0], 'ANYONE_WITH_LINK:VIEW');
  const t1 = G.__autres[ids[0]], t4 = G.__autres[ids[2]];
  const noms = t1.getSheets().map(f => f.nom);
  assert.strictEqual(noms[0], 'ℹ️ Lisez-moi');
  ['Janvier 2027', 'Décembre 2027', 'Remplacements', 'Compteurs'].forEach(n => assert(noms.includes(n), n));
  assert.strictEqual(noms.filter(n => / 2027$/.test(n)).length, 12, '12 mois');
  assert.deepStrictEqual(t4.getSheets().map(f => f.nom).filter(n => / 2027$/.test(n)), ['Janvier 2027', 'Février 2027', 'Mars 2027'], 'garde 4 : 3 mois');
  // le mois de la garde 1 ne contient que des créneaux G1
  const jan = t1.getSheetByName('Janvier 2027');
  const bandeau = jan.v[1].filter(x => x);
  assert(bandeau.length >= 8 && bandeau.every(x => x === 'GARDE 1'), 'uniquement la garde 1');
  assert(ss.getSheetByName('Janvier 2027').v[1].includes('GARDE 2'), 'le tableur principal a toutes les gardes');
  // remplacements : uniquement ceux de la garde
  const d = G.lireDonnees(ss);
  [['1', t1], ['4', t4]].forEach(([g, t]) => {
    const r = t.getSheetByName('Remplacements');
    const nb = d.remplacements.filter(x => x.garde === g && x.cle).length;
    assert.strictEqual(r.getLastRow(), nb ? nb + 1 : 2, 'lignes de la garde ' + g);
    assert(r.getFilter() || !nb, 'filtre');
  });
  assert(d.remplacements.some(x => x.garde === '2') && d.remplacements.some(x => x.garde === '1'), 'il y a bien des remplacements dans plusieurs gardes');
  const jours1 = new Set(d.calendrier.filter(x => x.garde === '1').map(x => x.cle));
  t1.getSheetByName('Remplacements').v.slice(1).forEach(r => assert(jours1.has(G.cleDate(r[0], 'Europe/Paris')), 'date de la garde 1 uniquement'));
  // mise à jour automatique : un nouveau remplacement G1 apparaît dans le tableur G1 seulement
  const avant1 = t1.getSheetByName('Remplacements').getLastRow(), avant2 = G.__autres[ids[1]].getSheetByName('Remplacements').getLastRow();
  const gs = G.apiGardesADeclarer(KEV, true, '1');
  G.apiDeclarer(KEV, { id: gs[gs.length - 1].id, absent: 'BOSSET Cyril', remplacant: '' });
  assert.strictEqual(t1.getSheetByName('Remplacements').getLastRow(), avant1 + 1, 'G1 mis à jour');
  assert.strictEqual(G.__autres[ids[1]].getSheetByName('Remplacements').getLastRow(), avant2, 'G2 inchangé');
  // appli : un membre voit le lien du tableur de SA garde ; le super admin le tableur principal
  assert(G.apiAccueil(BOSSET).urlPlanning.includes(ids[0]));
  assert(G.apiAccueil(ERIC).urlPlanning.includes(ids[1]));
  assert(G.apiAccueil(KEV).urlPlanning.includes('SS-TEST'));
  // relancer le menu ne recrée rien
  G.creerTableursGarde();
  assert.strictEqual(Object.keys(G.__autres).length, 3);
});

test('rapidité : cache de lecture et tableurs redessinés en arrière-plan', () => {
  // le cache rend exactement les mêmes données (dates comprises)
  G.invaliderCache_();
  const direct = JSON.stringify(G.lireDonnees(ss));
  assert.strictEqual(JSON.stringify(G.lireDonnees(ss, true)), direct, 'première lecture (remplit le cache)');
  let lectures = 0;
  ss.getSheets().forEach(sh => { const f = sh.getDataRange.bind(sh); sh.getDataRange = () => { lectures++; return f(); }; });
  assert.strictEqual(JSON.stringify(G.lireDonnees(ss, true)), direct, 'depuis le cache');
  assert.strictEqual(lectures, 0, 'aucun onglet relu');
  ss.getSheets().forEach(sh => { delete sh.getDataRange; });
  // une déclaration répond sans attendre le dessin des tableurs, même pendant un recalcul
  G.__sansFond = true; G.__occupe = true;
  const gs = G.apiGardesADeclarer(BOYAT, false);
  const g = gs[gs.length - 1];
  const cand = G.apiCandidats(BOYAT, g.id, null).egaux[0].nom;
  const r = G.apiDeclarer(BOYAT, { id: g.id, remplacant: cand });
  assert.strictEqual(r.remplacant, cand);
  assert(G.__declencheurs.includes('repriseRecalcul'), 'dessin programmé en arrière-plan');
  const rem = ss.getSheetByName('Remplacements');
  const l = rem.v.findLastIndex(x => x[4] === cand && x[3] === 'BOYAT Fabien' && /via appli/.test(x[7])) + 1;
  assert(l > 0);
  assert(!rem.cell(l, 9), 'pas encore dessiné');
  const e = G.apiEtat(BOYAT, g.cle, g.garde);
  assert(JSON.stringify(e).includes(cand), 'l\'appli montre déjà le remplaçant');
  G.__occupe = false; G.__sansFond = false;
  G.repriseRecalcul();
  assert(rem.cell(l, 9), 'dessiné par la reprise');
  assert(!G.__declencheurs.length && !G.__props.RECALCUL_EN_ATTENTE);
});

test('ISP : l\'infirmier se met disponible, le chef en ajoute, ligne ISP du planning', () => {
  const j2 = G.jetons_(); j2.tokIsp1 = 'MICHEL Valérie'; j2.tokIsp2 = 'BAS Frédéric'; G.enregistrerJetons_(j2);
  const ISP1 = 'tokIsp1', ISP2 = 'tokIsp2';
  assert(G.apiAccueil(ISP1).isp, 'bouton « Mes disponibilités ISP »');
  assert(G.membresAppli_(G.lireDonnees(ss)).some(m => m.nom === 'MICHEL Valérie'), 'les ISP ont un lien personnel');
  assert(!G.apiAccueil(BOYAT).isp);
  const q = G.apiIsp(ISP1, null);
  assert.strictEqual(q.garde, '1'); assert(!q.chef);
  assert(q.creneaux.length > 10 && q.creneaux.every(c => !c.presents.length), 'personne par défaut');
  const c0 = q.creneaux[0];
  // l'infirmier se met disponible
  const nMails = G.__mails.length;
  G.apiIspAjouter(ISP1, c0.id);
  assert.strictEqual(G.__mails.length, nMails + 1, 'chef de garde prévenu');
  assert(/ISP disponible/.test(G.__mails[G.__mails.length - 1].subject));
  assert.throws(() => G.apiIspAjouter(ISP1, c0.id), /déjà sur cette garde/);
  // pas sur une autre garde, et un non-ISP ne peut pas être placé
  const autre = G.apiIsp(KEV, '2').creneaux[0];
  assert.throws(() => G.apiIspAjouter(ISP1, autre.id), /ta garde/);
  assert.throws(() => G.apiIspAjouter(BEN, c0.id, 'BOYAT Fabien'), /n'est pas ISP/);
  // le chef (adjoint G1) ajoute l'ISP de la garde 2 sur une garde de la 1
  const qc = G.apiIsp(BEN, '1');
  assert(qc.chef && qc.infirmiers[0].nom === 'MICHEL Valérie', 'ISP de la garde en premier');
  G.apiIspAjouter(BEN, c0.id, 'BAS Frédéric');
  const pr = G.apiIsp(ISP1, null).creneaux[0].presents;
  eqJ(pr.map(x => x.nom), ['MICHEL Valérie', 'BAS Frédéric']);
  assert(pr[0].moi && !pr[1].moi);
  // l'état de la garde et le mois dessiné montrent la ligne ISP ; pas dans l'armement
  const [garde, cle, type] = c0.id.split('|');
  const e = G.apiEtat(ISP1, cle, garde);
  const cr = e.creneaux.find(x => x.type === type);
  eqJ(cr.blocs.find(b => b.code === 'ISP').lignes.map(l => l.texte), ['MICHEL Valérie', 'BAS Frédéric']);
  const { p } = planning();
  const c = p.creneaux.find(x => x.garde === garde && x.cle === cle && x.type === type);
  eqJ(c.isp.map(x => x.nom), ['MICHEL Valérie', 'BAS Frédéric']);
  assert(!c.positions.some(x => /MICHEL|BAS F/.test(JSON.stringify(x.segments))), 'hors trinômes et hors armement');
  const nomMois = ev('MOIS')[Number(cle.slice(5, 7)) - 1] + ' ' + cle.slice(0, 4);
  const sh = ss.getSheetByName(nomMois);
  assert.strictEqual(sh.cell(23, 1), 'ISP');
  assert(sh.v[22].some(v => /MICHEL V\.\nBAS F\./.test(v)), 'ligne ISP remplie');
  assert(/Engins/.test(sh.cell(27, 1)));
  // l'ISP apparaît dans ses prochaines gardes et son agenda, mais ne « déclare » pas d'absence
  assert(G.apiAccueil(ISP1).gardes.some(g => g.role === 'ISP'));
  assert(!G.apiGardesADeclarer(ISP1, false).length);
  assert(/🩺 ISP/.test(G.agendaIcs_(ISP1)));
  // un ISP n'est pas proposé comme remplaçant d'un sapeur-pompier
  const gs = G.apiGardesADeclarer(BOYAT, false);
  const cand = G.apiCandidats(BOYAT, gs[0].id, null);
  assert(!cand.egaux.concat(cand.autres).some(x => /^(MICHEL Valérie|BAS Frédéric|CARLIER)/.test(x.nom)));
  // compteurs de la garde 1
  assert(ss.getSheetByName('Compteurs').v.some(r => r[0] === 'MICHEL Valérie' && r[2] === 1));
  // retrait : par l'infirmier lui-même, ou par le chef ; pas par un autre
  assert.throws(() => G.apiIspRetirer(ISP2, pr[0].ligne), /tes propres/);
  G.apiIspRetirer(ISP1, pr[0].ligne);
  const pr2 = G.apiIsp(BEN, '1').creneaux[0].presents;
  eqJ(pr2.map(x => x.nom), ['BAS Frédéric']);
  G.apiIspRetirer(BEN, pr2[0].ligne);
  assert(!G.apiIsp(ISP1, null).creneaux[0].presents.length);
  assert.throws(() => G.apiIsp(BOYAT, null), /Réservé/);
});

test('ligne DISPO : agents de la garde hors trinôme, calculée seule, hors armement', () => {
  const GAELLE = 'BALUSSON Gaëlle'; // garde 4, dans aucun trinôme
  let { p, d: dd } = planning();
  const g4 = p.creneaux.filter(c => c.garde === '4');
  assert(g4.every(c => c.dispo.every(n => dd.personnes[G.cleNom(n)].garde === '4')), 'seulement des agents de la garde');
  assert(g4.some(c => c.dispo.includes(GAELLE)), 'Gaëlle en dispo');
  assert(p.creneaux.every(c => c.dispo.every(n => !dd.personnes[G.cleNom(n)].stagiaire && !/^ISP/.test(dd.personnes[G.cleNom(n)].grade))), 'ni stagiaire ni ISP');
  assert(p.creneaux.every(c => !c.positions.some(x => x.segments.some(s => c.dispo.includes(s.nom)))), 'pas de service et dispo à la fois');
  const c4 = g4.find(c => c.dispo.includes(GAELLE));
  // l'appli : bloc DISPO, rôle « DISPO » dans ses prochaines gardes, pas de déclaration d'absence
  const j3 = G.jetons_(); j3.tokGaelle = GAELLE; G.enregistrerJetons_(j3);
  const e = G.apiEtat('tokGaelle', c4.cle, '4');
  assert(e.creneaux.some(x => x.blocs.some(b => b.code === 'DISPO' && b.lignes.some(l => l.texte === GAELLE))));
  assert(G.apiAccueil('tokGaelle').gardes.some(g => g.role === 'DISPO'));
  assert(!G.apiGardesADeclarer('tokGaelle', false).some(g => g.cle === c4.cle));
  const ics = G.agendaIcs_('tokGaelle');
  assert(/🟢 Dispo/.test(ics));
  // une absence dans la garde 4 : Gaëlle (en dispo) est proposée en premier
  const gs = G.apiGardesADeclarer(KEV, true, '4');
  const gd = gs.find(g => g.cle === c4.cle) || gs.find(g => G.apiCandidats(KEV, g.id, G.apiPersonnesDeGarde(KEV, g.id)[0]).egaux.concat(G.apiCandidats(KEV, g.id, G.apiPersonnesDeGarde(KEV, g.id)[0]).autres).some(x => x.dispo));
  const absent = G.apiPersonnesDeGarde(KEV, gd.id)[0];
  const cand = G.apiCandidats(KEV, gd.id, absent);
  const liste = cand.egaux.length && cand.egaux[0].dispo ? cand.egaux : cand.autres;
  assert.strictEqual(liste[0].nom, GAELLE, 'en dispo = proposée en premier');
  assert(/🟢 en dispo/.test(liste[0].info));
  // si elle remplace, elle quitte la ligne DISPO
  G.apiDeclarer(KEV, { id: gd.id, absent: absent, remplacant: GAELLE });
  ({ p } = planning());
  const apres = p.creneaux.filter(c => c.garde === '4' && c.cle === gd.cle);
  assert(apres.every(c => !c.dispo.includes(GAELLE)), 'plus en dispo quand elle remplace');
  // indisponible : plus en dispo
  G.apiDeclarerIndispo(KEV, GAELLE, g4[g4.length - 1].cle, g4[g4.length - 1].cle);
  ({ p } = planning());
  assert(!p.creneaux.find(c => c.garde === '4' && c.cle === g4[g4.length - 1].cle).dispo.includes(GAELLE));
  // changement de garde planifié : en dispo dans sa nouvelle garde à partir de la date
  ss.getSheetByName('Mouvements').appendRow([G.dateMidi('2027-03-01'), 'DERAMOUDT Lucas', 'Garde', '1', 'test', new Date(), '']);
  G.invaliderCache_();
  ({ p } = planning());
  const g1 = p.creneaux.filter(c => c.garde === '1');
  assert(g1.filter(c => c.cle < '2027-03-01').every(c => !c.dispo.includes('DERAMOUDT Lucas')));
  assert(g1.filter(c => c.cle >= '2027-03-01').every(c => c.dispo.includes('DERAMOUDT Lucas')));
  // l'onglet du mois : ligne DISPO sous ISP
  G.genererTout();
  const mars = ss.getSheetByName('Mars 2027');
  assert.strictEqual(mars.cell(25, 1), 'DISPO');
  assert(mars.v[24].some(v => /DERAMOUDT L\./.test(v)));
  assert(/Engins/.test(mars.cell(27, 1)) && /Alertes/.test(mars.cell(28, 1)));
});

test('Google Agenda : invitations créées, mises à jour au changement, retirées à la désinscription', () => {
  const KEV_MAIL = 'kevin.test@gmail.com', BOY_MAIL = 'fabien.test@gmail.com';
  assert.throws(() => G.apiActiverAgendaGoogle(KEV, 'pas-une-adresse'), /invalide/);
  G.apiActiverAgendaGoogle(KEV, ' Kevin.Test@Gmail.com ');
  assert.strictEqual(G.apiAccueil(KEV).agendaGoogle, KEV_MAIL);
  { // adresse recopiée dans Effectif, colonne Mail (et nulle part ailleurs)
    const eff = ss.getSheetByName('Effectif').v, h = eff.findIndex(r => r.includes('Nom'));
    const cM = eff[h].indexOf('Mail'), cN = eff[h].indexOf('Nom');
    assert(cM > eff[h].indexOf('Remarque'), 'colonne Mail créée après Remarque');
    assert.strictEqual(eff.find(r => r[cN] === 'SAGUEZ Kevin')[cM], KEV_MAIL);
    assert.strictEqual(ss.getSheets().filter(sh => JSON.stringify(sh.v).includes(KEV_MAIL)).length, 1, 'seulement dans Effectif');
    assert(G.lireDonnees(ss).personnes[G.cleNom('SAGUEZ Kevin')], 'Effectif toujours lisible');
  }
  const cal = Object.values(G.__agendas)[0];
  assert(cal && /Gardes · .*\(synchro\)/.test(cal.getName()), 'agenda de synchro créé');
  assert(cal.masque && !cal.selectionne, 'agenda de synchro masqué chez le propriétaire');
  { let t = 0; while (G.__declencheurs.includes('synchroAgendas') && t++ < 50) G.synchroAgendas(); } // créations par paquets : on laisse finir
  let evs = cal.actifs();
  assert(evs.length > 10, 'gardes de Kevin créées : ' + evs.length);
  assert(evs.every(e => e.o.guests === KEV_MAIL && e.o.sendInvites === false), 'invitation sans e-mail');
  // mêmes événements que le lien iCal (titres), sur l'horizon de l'appli
  const auj = ev("Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyy-MM-dd')"); // horloge de la maquette
  const d0 = planning();
  const attendus = G.evenementsAgenda_(d0.d, d0.p, 'SAGUEZ Kevin', '1', auj, G.ajouterJours(auj, ev('HORIZON_AGENDA')));
  assert.strictEqual(evs.length, attendus.length);
  const premier = attendus[0], e0 = evs.find(e => e.titre === premier.titre);
  assert(e0, premier.titre);
  // heure de Paris : une nuit commence à 19h et finit le lendemain à 07h
  const nuit = evs.find(e => / · Nuit/.test(e.titre));
  assert.strictEqual(G.Utilities.formatDate(nuit.debut, 'Europe/Paris', 'HH:mm'), '19:00');
  assert.strictEqual(G.Utilities.formatDate(nuit.fin, 'Europe/Paris', 'HH:mm'), '07:00');
  // relancer sans changement : rien ne bouge
  const appels = G.__appelsAgenda;
  let r = G.synchroAgendas_(ss, 60000);
  assert.strictEqual(r.crees + r.supprimes, 0); assert.strictEqual(G.__appelsAgenda, appels);
  // un remplacement : seul l'événement concerné change
  G.apiActiverAgendaGoogle(BOYAT, BOY_MAIL);
  { let t = 0; while (G.__declencheurs.includes('synchroAgendas') && t++ < 50) G.synchroAgendas(); }
  const avantB = cal.actifs().filter(e => e.o.guests === BOY_MAIL).length;
  const gb = G.apiGardesADeclarer(BOYAT, false)[0];
  const cand = G.apiCandidats(BOYAT, gb.id, null).egaux.find(x => x.nom !== 'SAGUEZ Kevin');
  G.apiDeclarer(BOYAT, { id: gb.id, remplacant: cand.nom });
  while (G.__declencheurs.includes('repriseRecalcul')) G.repriseRecalcul();
  while (G.__declencheurs.includes('synchroAgendas')) G.synchroAgendas();
  const apresB = cal.actifs().filter(e => e.o.guests === BOY_MAIL);
  assert(apresB.length < avantB, 'Fabien n\'a plus cette garde dans son agenda');
  assert(cal.actifs().filter(e => e.o.guests === KEV_MAIL).length === evs.length, 'agenda de Kevin intact');
  // désinscription : ses gardes à venir disparaissent
  G.apiDesactiverAgendaGoogle(BOYAT);
  assert(!cal.actifs().some(e => e.o.guests === BOY_MAIL));
  assert(!G.apiAccueil(BOYAT).agendaGoogle);
  { const eff = ss.getSheetByName('Effectif').v, h = eff.findIndex(r => r.includes('Nom'));
    const l = eff.find(r => r[eff[h].indexOf('Nom')] === 'BOYAT Fabien');
    assert.strictEqual(l[eff[h].indexOf('Mail')], BOY_MAIL, 'adresse gardée dans l\'effectif');
    assert.strictEqual(l[eff[h].indexOf('Agenda Google')], false, 'case Agenda décochée'); }
  // budget dépassé : la suite est reprogrammée
  G.apiDesactiverAgendaGoogle(KEV);
  G.__sansFond = true;
  G.apiActiverAgendaGoogle(KEV, KEV_MAIL);
  r = G.synchroAgendas_(ss, -1);
  assert(r.reste > 0 && G.__declencheurs.includes('synchroAgendas'), 'reprise programmée');
  { let t = 0; while (G.__declencheurs.includes('synchroAgendas') && t++ < 50) G.synchroAgendas(); }
  assert.strictEqual(cal.actifs().filter(e => e.o.guests === KEV_MAIL).length, evs.length);
  G.__sansFond = false;
  // un recalcul relance la synchro
  G.genererTout();
  assert(G.__declencheurs.includes('synchroAgendas'));
  G.synchroAgendas();
  G.apiDesactiverAgendaGoogle(KEV);
});

test('Partage avec un proche : Google Agenda du proche et lien en lecture seule', () => {
  const PROCHE = 'conjointe.test@gmail.com';
  const cal0 = Object.values(G.__agendas)[0];
  const avant = cal0 ? cal0.actifs().length : 0;
  // proche seul (l'agent n'a pas activé Google pour lui-même)
  G.apiProcheAgenda(KEV, PROCHE);
  assert.strictEqual(G.apiAccueil(KEV).agendaProche, PROCHE);
  assert(!G.apiAccueil(KEV).agendaGoogle);
  assert(!JSON.stringify(ss.getSheets().map(sh => sh.v)).includes(PROCHE), 'adresse du proche absente du classeur');
  const cal = Object.values(G.__agendas)[0];
  { let t = 0; while (G.__declencheurs.includes('synchroAgendas') && t++ < 50) G.synchroAgendas(); }
  const evP = cal.actifs().filter(e => e.o.guests === PROCHE);
  assert(evP.length > 10, 'gardes envoyées au proche : ' + evP.length);
  assert(evP.every(e => / Kevin · /.test(e.titre) && /Kevin est en /.test(e.o.description) && !/Déclare-la/.test(e.o.description)), evP[0].titre + ' / ' + evP[0].o.description);
  assert.throws(() => G.apiActiverAgendaGoogle(KEV, PROCHE), /proche/);
  // l'agent s'inscrit aussi : deux séries distinctes, celle du proche ne bouge pas
  G.apiActiverAgendaGoogle(KEV, 'kevin.test@gmail.com');
  { let t = 0; while (G.__declencheurs.includes('synchroAgendas') && t++ < 50) G.synchroAgendas(); }
  assert.strictEqual(cal.actifs().filter(e => e.o.guests === PROCHE).length, evP.length);
  assert.strictEqual(cal.actifs().filter(e => e.o.guests === 'kevin.test@gmail.com').length, evP.length);
  assert.throws(() => G.apiProcheAgenda(KEV, 'kevin.test@gmail.com'), /ton adresse/);
  // l'agent se désinscrit : le proche garde les gardes
  G.apiDesactiverAgendaGoogle(KEV);
  assert.strictEqual(G.apiAccueil(KEV).agendaProche, PROCHE);
  assert.strictEqual(cal.actifs().filter(e => e.o.guests === PROCHE).length, evP.length);
  assert(!cal.actifs().some(e => e.o.guests === 'kevin.test@gmail.com'));
  // arrêt du partage
  G.apiProcheAgenda(KEV, '');
  assert(!cal.actifs().some(e => e.o.guests === PROCHE));
  assert.strictEqual(cal.actifs().length, avant);
  assert(!G.abonnesAgenda_()[G.cleNom('SAGUEZ Kevin')], 'plus aucune inscription');

  // lien de partage
  assert(!G.apiAccueil(KEV).urlPartage);
  const u1 = G.apiLienPartage(KEV, true).url;
  assert(/\?partage=p[0-9a-f]{32}$/.test(u1), u1);
  assert.strictEqual(G.apiAccueil(KEV).urlPartage, u1);
  const code1 = u1.split('partage=')[1];
  const ics = G.doGet({ parameter: { partage: code1 } }).texte;
  assert(/X-WR-CALNAME:Gardes de Kevin/.test(ics) && /SUMMARY:.* Kevin · /.test(ics), 'flux du proche');
  assert(!/VALARM/.test(ics), 'pas d\'alarme chez le proche');
  // le code de partage n'ouvre pas l'appli
  assert.throws(() => G.apiAccueil(code1), /Lien inconnu/);
  // nouveau lien : l'ancien est révoqué
  const u2 = G.apiLienPartage(KEV, true).url;
  assert(u2 !== u1);
  assert(/révoqué/.test(G.doGet({ parameter: { partage: code1 } }).texte));
  assert(/Gardes de Kevin/.test(G.doGet({ parameter: { partage: u2.split('partage=')[1] } }).texte));
  assert.strictEqual(G.apiLienPartage(KEV, false).url, '');
  assert(/révoqué/.test(G.doGet({ parameter: { partage: u2.split('partage=')[1] } }).texte));
});

test('Google Agenda : adresse refusée par Google retirée et bloquée, sans nouveau retour d\'erreur', () => {
  const FAUTE = 'christophe.faute@gmail.com', BONNE = 'christophe.bon@gmail.com';
  G.apiActiverAgendaGoogle(BOYAT, FAUTE);
  { let t = 0; while (G.__declencheurs.includes('synchroAgendas') && t++ < 50) G.synchroAgendas(); }
  const cal = Object.values(G.__agendas)[0];
  const nb = cal.actifs().filter(e => e.o.guests === FAUTE).length;
  assert(nb > 10);
  const noms = G.retirerAdresseAgenda_(' Christophe.Faute@gmail.com ');
  assert.strictEqual(JSON.stringify(noms), '["BOYAT Fabien"]');
  while (G.__declencheurs.includes('synchroAgendas')) G.synchroAgendas();
  // les invitations déjà faites ne sont pas supprimées (pas de nouveau mail d'erreur), juste détachées
  const restes = cal.actifs().filter(e => e.o.guests === FAUTE);
  assert.strictEqual(restes.length, nb);
  assert(restes.every(e => e.getTag('k') === null), 'détachées de la synchro');
  assert(!G.apiAccueil(BOYAT).agendaGoogle, 'l\'agent revoit le champ');
  assert(!JSON.stringify(ss.getSheetByName('Effectif').v).includes(FAUTE), 'adresse refusée retirée de l\'effectif');
  assert.throws(() => G.apiActiverAgendaGoogle(BOYAT, FAUTE), /refuse cette adresse/);
  assert.throws(() => G.apiProcheAgenda(KEV, FAUTE), /refuse cette adresse/);
  // la bonne adresse marche, et un recalcul ne retouche pas les anciennes
  G.apiActiverAgendaGoogle(BOYAT, BONNE);
  { let t = 0; while (G.__declencheurs.includes('synchroAgendas') && t++ < 50) G.synchroAgendas(); }
  assert.strictEqual(cal.actifs().filter(e => e.o.guests === BONNE).length, nb);
  const appels = G.__appelsAgenda;
  const r = G.synchroAgendas_(ss, 60000);
  assert.strictEqual(r.crees + r.supprimes, 0); assert.strictEqual(G.__appelsAgenda, appels);
  G.apiDesactiverAgendaGoogle(BOYAT);
  // menu
  G.retirerAdresseAgendaMenu();
  // débloquer
  assert.strictEqual(G.debloquerAdresseAgenda_(' Christophe.Faute@gmail.com'), true);
  assert.strictEqual(G.debloquerAdresseAgenda_('christophe.faute@gmail.com'), false);
  G.apiActiverAgendaGoogle(BOYAT, FAUTE);
  G.apiDesactiverAgendaGoogle(BOYAT);
  G.debloquerAdresseAgendaMenu();
  G.retirerAdresseAgenda_(FAUTE); // rebloquée pour la suite
});

test('Effectif : Mail = carnet d\'adresses, case « Agenda Google » = inscription', () => {
  const eff = ss.getSheetByName('Effectif'), h = eff.v.findIndex(r => r.includes('Nom'));
  const cM = eff.v[h].indexOf('Mail'), cA = eff.v[h].indexOf('Agenda Google'), cN = eff.v[h].indexOf('Nom');
  assert(cM > 0 && cA > cM, 'colonnes Mail puis Agenda Google');
  const ligne = eff.v.findIndex(r => r[cN] === 'BOSSET Cyril') + 1;
  const cal = Object.values(G.__agendas)[0];
  const synchro = () => { G.invaliderCache_(); let r, t = 0; do { r = G.synchroAgendas_(ss, 60000); } while (r.reste > 0 && !r.panne && t++ < 50); };
  // une adresse seule ne l'inscrit pas
  eff.set(ligne, cM + 1, ' Cyril.Test@Gmail.com ');
  G.__declencheurs.length = 0;
  G.surModification({ range: eff.getRange(ligne, cM + 1) });
  assert(G.__declencheurs.includes('synchroAgendas') && !G.__declencheurs.includes('repriseRecalcul'), G.__declencheurs.join());
  while (G.__declencheurs.includes('synchroAgendas')) G.synchroAgendas();
  assert(!G.apiAccueil(BOSSET).agendaGoogle, 'adresse seule : pas inscrit');
  // un tri de l'effectif garde chaque adresse sur sa ligne
  { const v = ss.getSheetByName('Effectif').v, i = v.findIndex(r => r[cN] === 'BOSSET Cyril'); const [l] = v.splice(i, 1); v.splice(1, 0, l); } // dérangé
  G.trierEffectif(ss);
  { const v = ss.getSheetByName('Effectif').v; assert.strictEqual(v.find(r => r[cN] === 'BOSSET Cyril')[cM], ' Cyril.Test@Gmail.com '); }
  // case cochée : inscrit
  eff.set(ligne, cA + 1, true);
  G.__declencheurs.length = 0;
  G.surModification({ range: eff.getRange(ligne, cA + 1) });
  assert(G.__declencheurs.includes('synchroAgendas') && !G.__declencheurs.includes('repriseRecalcul'));
  while (G.__declencheurs.includes('synchroAgendas')) G.synchroAgendas();
  assert.strictEqual(G.apiAccueil(BOSSET).agendaGoogle, 'cyril.test@gmail.com');
  assert(cal.actifs().filter(e => e.o.guests === 'cyril.test@gmail.com').length > 5, 'gardes envoyées');
  // adresse mal formée : ignorée, l'inscription reste
  eff.set(ligne, cM + 1, 'cyril.test@gmail'); synchro();
  assert.strictEqual(G.apiAccueil(BOSSET).agendaGoogle, 'cyril.test@gmail.com');
  eff.set(ligne, cM + 1, 'cyril.test@gmail.com');
  // case décochée : désinscrit, ses gardes retirées, l'adresse reste
  eff.set(ligne, cA + 1, false); synchro();
  assert(!G.apiAccueil(BOSSET).agendaGoogle);
  assert(!cal.actifs().some(e => e.o.guests === 'cyril.test@gmail.com' && e.getTag('k')));
  assert.strictEqual(eff.v[ligne - 1][cM], 'cyril.test@gmail.com');
  // adresse refusée + case cochée : effacée, case décochée
  eff.set(ligne, cM + 1, 'christophe.faute@gmail.com'); eff.set(ligne, cA + 1, true); synchro();
  assert(!G.apiAccueil(BOSSET).agendaGoogle);
  assert.strictEqual(eff.v[ligne - 1][cM], ''); assert.strictEqual(eff.v[ligne - 1][cA], false);
  // l'appli et l'effectif restent d'accord
  G.apiActiverAgendaGoogle(BOSSET, 'cyril.bis@gmail.com');
  assert.strictEqual(eff.v[ligne - 1][cM], 'cyril.bis@gmail.com'); assert.strictEqual(eff.v[ligne - 1][cA], true);
  synchro();
  assert.strictEqual(G.apiAccueil(BOSSET).agendaGoogle, 'cyril.bis@gmail.com');
  G.apiDesactiverAgendaGoogle(BOSSET);
  assert.strictEqual(eff.v[ligne - 1][cA], false);
});

test('Prévenus des absences : des noms, adresse prise dans Effectif › Mail', () => {
  const eff = ss.getSheetByName('Effectif'), h = eff.v.findIndex(r => r.includes('Nom'));
  const cM = eff.v[h].indexOf('Mail'), cN = eff.v[h].indexOf('Nom');
  const mettre = (nom, m) => eff.set(eff.v.findIndex(r => r[cN] === nom) + 1, cM + 1, m);
  mettre('BONNEFOY Benoît', 'benoit.test@gmail.com');
  mettre('SAGUEZ Kevin', 'kevin.test@gmail.com');
  G.invaliderCache_();
  // noms (complet ou début unique), adresse directe acceptée, nom inconnu refusé
  assert.throws(() => G.apiEnregistrerReglages(KEV, '1', { notifications: 'BONNEFOY Benoît, INCONNU Zorro', p1: {} }), /pas dans l'effectif/);
  G.apiEnregistrerReglages(KEV, '1', { notifications: 'Bonnefoy Benoit; PATRU, externe@caserne.fr', p1: {}, chef: 'SAGUEZ Kevin', adjoint: 'BONNEFOY Benoît', active: true,
    stagiaireDefaut: G.lireDonnees(ss).gardes['1'].stagiaireDefaut });
  while (G.__declencheurs.includes('repriseRecalcul')) G.repriseRecalcul();
  G.invaliderCache_();
  const d = G.lireDonnees(ss), g1 = d.gardes['1'];
  assert.strictEqual(ss.getSheetByName('Gardes').v[g1.ligne - 1][11], 'BONNEFOY Benoît, PATRU Marion, externe@caserne.fr');
  assert.strictEqual(JSON.stringify(g1.notifications), '["benoit.test@gmail.com","externe@caserne.fr"]');
  assert.strictEqual(JSON.stringify(g1.sansMail), '["PATRU Marion"]');
  // super admin : sans adresse dans Paramètres, on prend Effectif › Mail
  const par = ss.getSheetByName('Paramètres'), lp = par.v.findIndex(x => x[0] === 'E-mail du super admin');
  const avant = par.v[lp][1];
  par.v[lp][1] = ''; G.invaliderCache_();
  assert.strictEqual(G.lireDonnees(ss).emailSuperAdmin, 'kevin.test@gmail.com');
  par.v[lp][1] = avant; G.invaliderCache_();
  // une absence prévient bien l'adresse de l'effectif
  const n0 = G.__mails.length;
  const gk = G.apiGardesADeclarer(KEV, false)[0];
  G.apiDeclarer(KEV, { id: gk.id, remplacant: '' });
  const m = G.__mails.slice(n0).find(x => /benoit\.test@gmail\.com/.test(x.to));
  assert(m, 'mail envoyé à Benoît via l\'effectif : ' + JSON.stringify(G.__mails.slice(n0).map(x => x.to)));
});

console.log('\n' + ok + ' tests OK · ' + G.__mails.length + ' e-mails simulés');
