/**
 * PLANNING GARDE 2 — CIS PONT DE VEYLE
 * ------------------------------------------------------------------
 * Installation : Extensions > Apps Script > coller ce fichier > Enregistrer.
 * Recharger le Google Sheet : un menu « 🚒 Planning » apparaît.
 *   1. « Initialiser les onglets »  (une seule fois : crée Paramètres, Effectif,
 *      Calendrier, Remplacements, pré-remplis pour 2027)
 *   2. « Générer toute l'année »    (crée / recrée les 12 onglets mensuels + Compteurs)
 * Ensuite, chaque saisie dans l'onglet « Remplacements » met à jour
 * automatiquement le mois concerné (déclencheur installé par « Initialiser »).
 *   3. « 🔒 Verrouiller » : tout en lecture seule sauf « Remplacements ».
 *
 * Les onglets mensuels sont GÉNÉRÉS : ne pas les modifier à la main,
 * toute modification passe par « Remplacements » ou « Paramètres ».
 */

// ======================= CONFIGURATION ============================

const ONGLET = {
  PARAM: 'Paramètres',
  EFFECTIF: 'Effectif',
  CAL: 'Calendrier',
  REMP: 'Remplacements',
  CPT: 'Compteurs',
  NOTICE: '📱 Mode d\'emploi',
};

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet',
  'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/** Compétences suivies (colonnes de l'onglet Effectif, dans cet ordre). */
const COMPETENCES = ['CA FPTSR', 'CA VSAV', 'CA EPC', 'COD0', 'COD1', 'COD2', 'COD6', "Chef d'équipe"];

/** « Qui peut le plus peut le moins » : une compétence en inclut d'autres. */
const INCLUT = {
  'CA FPTSR': ['CA VSAV'],
  'CA VSAV': ["Chef d'équipe"],
  'CA EPC': ["Chef d'équipe"],
  'COD2': ['COD1'],
  'COD1': ['COD0'],
  'COD6': ['COD1'],   // COD2 (hors chemin) et COD6 (échelle) sont des spécialités : elles supposent COD1, donc COD0
};

/**
 * Codes officiels du tableau « Équipe de garde » → compétences utilisées par le planning.
 * Fonction : CA-TE = CATE + MEA ; CA MEA / CA SR/MEA = EPC + VSAV ; CA SUAP / CA 1E = VSAV ; CE = chef d'équipe.
 * Permis : COD TE = COD1 + MEA (COD6) ; COD 0 = VL/VSAV ; COD NO = non opérationnel.
 */
const FONCTIONS = {
  'CA-TE': ['CA FPTSR', 'CA EPC'], 'CAFPT': ['CA FPTSR'], 'CASR/MEA': ['CA EPC', 'CA VSAV'], 'CAMEA': ['CA EPC', 'CA VSAV'],
  'CASR': ['CA VSAV'], 'CA1E': ['CA VSAV'], 'CASUAP': ['CA VSAV'], 'CAOD': ["Chef d'équipe"], 'CE': ["Chef d'équipe"],
  'FI': [], 'INC': [], 'INC/MEA': [], 'SAP': [], 'PS': [], 'INT': [], 'OD': [],
};
const PERMIS = { 'CODTE': ['COD1', 'COD6'], 'COD1PL': ['COD1'], 'COD6MEA': ['COD6'], 'COD2PL': ['COD2', 'COD1'], 'COD0': ['COD0'], 'COD0/PL': ['COD0'], 'CODNO': [], 'CODNO/PL': [] };
const LISTE_FONCTIONS = ['CA-TE', 'CA FPT', 'CA SR/MEA', 'CA MEA', 'CA SR', 'CA 1E', 'CA OD', 'CA SUAP', 'CE', 'FI', 'INC', 'INC/MEA', 'OD', 'SAP', 'PS', 'INT'];
const LISTE_PERMIS = ['COD TE', 'COD1 PL', 'COD6 MEA', 'COD2 PL', 'COD 0', 'COD 0/PL', 'COD NO', 'COD NO/PL'];
const ENTETE_COMP_AUTO = 'Compétences retenues (auto)';
/** « Cod 0 / pl » -> « COD0/PL » ; « COD O » -> « COD0 ». */
function cleCode(x) { return String(x || '').toUpperCase().replace(/\s+/g, '').replace(/^CODO\b/, 'COD0').replace(/^CODO(?=\/|$)/, 'COD0'); }

/** Armement minimum des engins. */
const ENGINS = {
  FPTSR: { effectif: 6, roles: ['CA FPTSR', 'COD1'] },
  VSAV: { effectif: 3, roles: ['CA VSAV', 'COD0'] },
  EPC: { effectif: 3, roles: ['CA EPC', 'COD6'] },
};

/** Types de créneaux : heures depuis minuit du jour J (31 = 07h à J+1). */
const CRENEAU = {
  NUIT: { debut: 19, fin: 31, label: 'Nuit 19h-07h', heures: 12 },
  JOUR: { debut: 7, fin: 19, label: 'Jour 07h-19h', heures: 12 },
  MATIN: { debut: 7, fin: 13, label: 'Matin 07h-13h', heures: 6 },
  APREM: { debut: 13, fin: 19, label: 'Après-midi 13h-19h', heures: 6 },
};
/** Valeurs de la liste « Créneau » de l'onglet Remplacements. */
const CRENEAU_SAISIE = { 'Nuit': 'NUIT', 'Jour': 'JOUR', 'Matin': 'MATIN', 'Après-midi': 'APREM' };

const COULEUR = {
  titre: '#a51d1d', texte: '#202124', texteDoux: '#5f6368',
  enteteWeekend: '#e9e3f5', enteteSemaine: '#e3eefb', enteteFerie: '#fbe2e2',
  labelPoste: '#f6c445', cellPoste: '#fff6d6', sansObjet: '#f4f4f4',
  labelAst1: '#1a56b8', labelAst2: '#3b78d8', labelAst3: '#6b8fd6', labelStagiaire: '#2e8b45', cellStagiaire: '#e3f4e6',
  cellAst1: '#dce8fb', cellAst2: '#e9f1fd', cellAst3: '#f1f4fb',
  remplace: '#fbd0a6', echange: '#e4dcf5', partiel: '#fde6cf', nonRemplace: '#d93025',
  ok: '#dff3e2', okTexte: '#137333', moyen: '#fff4d1', moyenTexte: '#8a6100', ko: '#fce1df', koTexte: '#a50e0e',
  bordure: '#dadce0', bordureForte: '#9aa0a6',
};

// ======================= MENU & DÉCLENCHEURS ======================

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🚒 Planning')
    .addItem("Initialiser les onglets (1ère fois)", 'initialiser')
    .addSeparator()
    .addItem("Générer toute l'année", 'genererTout')
    .addItem('Mettre à jour le mois affiché', 'genererMoisActif')
    .addSeparator()
    .addItem('🔒 Verrouiller le fichier (seul « Remplacements » modifiable)', 'verrouiller')
    .addItem('🔓 Déverrouiller (pour modifier Paramètres, Effectif…)', 'deverrouiller')
    .addSeparator()
    .addItem('☑️ Cocher les compétences d\'après Permis / Fonction', 'cocherDepuisCodes')
    .addItem('📱 Liens personnels de l\'appli', 'afficherLiens')
    .addItem('📱 Régénérer le lien d\'une personne', 'regenererLien')
    .addToUi();
}

const STAGIAIRE_EN_PLUS = '➕ Stagiaire en plus';

// ----------------------- Déclencheurs & verrouillage -----------------

/** Installe les automatismes (ils tournent avec les droits du propriétaire). */
function installerDeclencheurs() {
  const ss = SpreadsheetApp.getActive();
  PropertiesService.getScriptProperties().setProperty('SS_ID', ss.getId());
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['surModification', 'surChangement'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('surModification').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('surChangement').forSpreadsheet(ss).onChange().create();
}

/** Tous les onglets en lecture seule pour l'équipe, sauf « Remplacements ». */
/** Seul le propriétaire du fichier peut verrouiller / déverrouiller / générer. */
function estProprietaire(ss) {
  const owner = ss.getOwner();
  const moi = Session.getEffectiveUser().getEmail();
  if (!owner || !moi || owner.getEmail() === moi) return true;
  ss.toast('Réservé au chef de garde (propriétaire du fichier).', '🚒 Planning', 6);
  return false;
}

function verrouiller() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  installerDeclencheurs();
  const moi = Session.getEffectiveUser();
  const proteger = function (p) {
    p.setWarningOnly(false);
    p.addEditor(moi);
    p.removeEditors(p.getEditors().filter(function (u) { return u.getEmail() !== moi.getEmail(); }));
    if (p.canDomainEdit()) p.setDomainEdit(false);
  };
  ss.getSheets().forEach(function (sh) {
    if (sh.getName() === ONGLET.REMP) {
      // seuls l'en-tête et la colonne « Vérification » sont bloqués
      sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (p) { p.remove(); });
      proteger(sh.getRange(1, 1, 1, ENTETE_REMP.length).protect().setDescription('En-tête'));
      proteger(sh.getRange(2, 8, sh.getMaxRows() - 1, 1).protect().setDescription('Vérification automatique'));
      return;
    }
    const ex = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET);
    proteger(ex.length ? ex[0] : sh.protect().setDescription('Lecture seule'));
  });
  PropertiesService.getDocumentProperties().setProperty('VERROU', '1');
  ss.toast('Fichier verrouillé 🔒 Seul l\'onglet « Remplacements » est modifiable par l\'équipe.', '🚒 Planning', 8);
}

function deverrouiller() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  ss.getSheets().forEach(function (sh) {
    sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) { p.setWarningOnly(true); });
    sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (p) { p.remove(); });
  });
  PropertiesService.getDocumentProperties().setProperty('VERROU', '0');
  ss.toast('Fichier déverrouillé 🔓 Pensez à reverrouiller après vos modifications.', '🚒 Planning', 8);
}

/** Fichier verrouillé : supprime tout onglet ajouté par erreur. */
function surChangement(e) {
  if (!e || e.changeType !== 'INSERT_GRID') return;
  if (PropertiesService.getDocumentProperties().getProperty('VERROU') !== '1') return;
  const ss = SpreadsheetApp.getActive();
  const autorises = Object.keys(ONGLET).map(function (k) { return ONGLET[k]; });
  const moisRe = new RegExp('^(' + MOIS.join('|') + ') \\d{4}$');
  ss.getSheets().forEach(function (sh) {
    if (autorises.indexOf(sh.getName()) < 0 && !moisRe.test(sh.getName()) && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
}

/** Mise à jour automatique quand quelqu'un saisit un remplacement. */
function surModification(e) {
  if (!e || !e.range) return;
  const sh = e.range.getSheet();
  if (sh.getName() !== ONGLET.REMP || e.range.getRow() < 2) return;
  const ss = sh.getParent();
  const tz = ss.getSpreadsheetTimeZone();
  const mois = {};
  const vals = sh.getRange(e.range.getRow(), 1, e.range.getNumRows(), 1).getValues();
  vals.forEach(function (v) { const k = cleDate(v[0], tz); if (k) mois[k.slice(0, 7)] = true; });
  if (e.oldValue && e.range.getColumn() === 1 && e.range.getNumRows() === 1) {
    const k = cleDate(e.oldValue, tz); if (k) mois[k.slice(0, 7)] = true;
  }
  generer(ss, Object.keys(mois));
  if (e.range.getNumRows() === 1 && e.range.getColumn() <= 3) {
    try { listesIntelligentes(ss, e.range.getRow()); } catch (err) { /* l'aide à la saisie ne doit jamais bloquer */ }
  }
}

/**
 * Aide à la saisie d'une ligne de Remplacements :
 *  - Créneau : seulement les créneaux qui existent ce jour-là (rempli d'office s'il n'y en a qu'un) ;
 *  - Absent : seulement les personnes de garde sur ce créneau ;
 *  - Remplacé par : d'abord les personnes de compétence égale ou supérieure, puis les autres,
 *    sans celles déjà de garde sur ce créneau.
 */
function listesIntelligentes(ss, ligne) {
  const sh = feuille(ss, ONGLET.REMP);
  const d = lireDonnees(ss);
  const v = sh.getRange(ligne, 1, 1, 4).getValues()[0];
  const cle = cleDate(v[0], d.tz);
  if (!cle) return;
  const planning = construirePlanning(d);
  const duJour = planning.creneaux.filter(function (c) { return c.cle === cle; });
  if (!duJour.length) return;

  // 1. Créneaux possibles
  const possibles = [];
  duJour.forEach(function (c) {
    const lib = { NUIT: 'Nuit', JOUR: 'Jour', MATIN: 'Matin', APREM: 'Après-midi' }[c.type];
    if (possibles.indexOf(lib) < 0) possibles.push(lib);
    if ((c.type === 'MATIN' || c.type === 'APREM') && possibles.indexOf('Jour') < 0) possibles.push('Jour');
  });
  const cellCreneau = sh.getRange(ligne, 2);
  cellCreneau.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(possibles, true).setAllowInvalid(false).build());
  let creneau = String(v[1] || '');
  if (possibles.length === 1 && creneau !== possibles[0]) { creneau = possibles[0]; cellCreneau.setValue(creneau); }
  if (!CRENEAU_SAISIE[creneau]) return;

  // 2. Personnes de garde sur ce créneau
  const cr = CRENEAU[CRENEAU_SAISIE[creneau]];
  const vises = duJour.filter(function (c) { return c.debut < cr.fin && cr.debut < c.fin; });
  const deGarde = [];
  vises.forEach(function (c) { c.positions.forEach(function (p) { if (deGarde.indexOf(p.titulaire) < 0) deGarde.push(p.titulaire); }); });
  sh.getRange(ligne, 3).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(deGarde.sort().concat([STAGIAIRE_EN_PLUS]), true).setAllowInvalid(true).build());

  // 3. Remplaçants classés : compétence égale d'abord
  const stagiaires = Object.keys(d.personnes).filter(function (k) { return d.personnes[k].stagiaire; })
    .map(function (k) { return d.personnes[k].nom; }).sort();
  const absentEstStagiaire = d.personnes[cleNom(v[2])] && d.personnes[cleNom(v[2])].stagiaire;
  if (String(v[2]) === STAGIAIRE_EN_PLUS || absentEstStagiaire) {
    const cell = sh.getRange(ligne, 4);
    const autresStag = stagiaires.filter(function (n) { return cleNom(n) !== cleNom(v[2]); });
    if (autresStag.length) cell.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(autresStag, true).setAllowInvalid(false).build());
    cell.setNote(absentEstStagiaire
      ? 'Un autre stagiaire vient à sa place ? Choisis-le. Sinon laisse vide : pas de remplacement obligatoire.'
      : 'Choisis le stagiaire présent. Début / Fin s\'il n\'est là qu\'une partie du créneau.');
    return;
  }
  const absent = d.personnes[cleNom(v[2])];
  const pris = {}; deGarde.forEach(function (n) { pris[cleNom(n)] = true; });
  const egaux = [], autres = [];
  Object.keys(d.personnes).forEach(function (k) {
    const p = d.personnes[k];
    if (pris[k] || p.stagiaire) return;
    const ok = absent && COMPETENCES.every(function (c) { return !absent.comps[c] || p.comps[c]; });
    (ok ? egaux : autres).push(p.nom);
  });
  egaux.sort(); autres.sort();
  const echanges = deGarde.filter(function (n) { return cleNom(n) !== cleNom(v[2]) && !(d.personnes[cleNom(n)] || {}).stagiaire; });
  const liste = egaux.concat(autres).concat(echanges);
  if (liste.length) {
    sh.getRange(ligne, 4).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(liste.slice(0, 450), true).setAllowInvalid(false).build());
  }
  if (absent) {
    sh.getRange(ligne, 4).setNote(egaux.length
      ? 'Compétence égale (' + egaux.length + ') en haut de la liste : ' + egaux.slice(0, 8).join(', ') + (egaux.length > 8 ? '…' : '')
      : 'Aucun remplaçant de compétence égale trouvé dans « Effectif ».');
  }
}

function genererTout() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  generer(ss, null);
  ss.toast('Planning généré ✔', '🚒 Planning', 5);
}

function genererMoisActif() {
  const ss = SpreadsheetApp.getActive();
  const nom = ss.getActiveSheet().getName();
  const m = nom.match(/^(\S+) (\d{4})$/);
  if (!m || MOIS.indexOf(m[1]) < 0) { ss.toast('Placez-vous sur un onglet mensuel (ex. « Mars 2027 »).'); return; }
  const cle = m[2] + '-' + pad2(MOIS.indexOf(m[1]) + 1);
  generer(ss, [cle]);
  ss.toast(nom + ' mis à jour ✔', '🚒 Planning', 5);
}

// ======================= GÉNÉRATION ===============================

/** moisCibles : liste 'yyyy-mm' à régénérer, ou null pour tout. */
function generer(ss, moisCibles) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) return;
  try {
    genererSansVerrou(ss, moisCibles);
  } finally {
    lock.releaseLock();
  }
}

function genererSansVerrou(ss, moisCibles) {
  {
    const d = lireDonnees(ss);
    const planning = construirePlanning(d);
    appliquerRemplacements(planning, d);
    evaluerCouverture(planning, d);
    const tousMois = [];
    planning.creneaux.forEach(function (c) { if (tousMois.indexOf(c.mois) < 0) tousMois.push(c.mois); });
    const cibles = moisCibles ? tousMois.filter(function (m) { return moisCibles.indexOf(m) >= 0; }) : tousMois;
    cibles.forEach(function (m) { dessinerMois(ss, planning, d, m); });
    ecrireStatutsRemplacements(ss, d);
    dessinerCompteurs(ss, planning, d);
    if (!moisCibles) { ecrireLibellesDates(ss); ecrireCompetencesRetenues(ss, d); }
  }
}

// ----------------------- Lecture des onglets ----------------------

function lireDonnees(ss) {
  const tz = ss.getSpreadsheetTimeZone();
  const d = { tz: tz, erreurs: [] };

  // Paramètres : colonne A = clé, colonnes B.. = valeurs
  const p = feuille(ss, ONGLET.PARAM).getDataRange().getValues();
  const kv = {};
  p.forEach(function (r) { if (r[0]) kv[String(r[0]).trim()] = r.slice(1); });
  d.trinomes = [1, 2, 3].map(function (i) {
    const r = kv['Trinôme T' + i];
    if (!r) throw new Error('Paramètres : ligne « Trinôme T' + i + ' » introuvable');
    return { id: 'T' + i, nom: String(r[0] || ('T' + i)), membres: r.slice(1, 4).map(nettoyer).filter(String) };
  });
  const idx = function (cle, defaut) {
    const v = kv[cle] ? String(kv[cle][0]).trim().toUpperCase() : defaut;
    const i = ['T1', 'T2', 'T3'].indexOf(v);
    return i < 0 ? ['T1', 'T2', 'T3'].indexOf(defaut) : i;
  };
  d.p1Fixe = { 2: idx('P1 le mardi', 'T2'), 3: idx('P1 le mercredi', 'T3'), 4: idx('P1 le jeudi', 'T1') };
  d.p1Lundi = idx('P1 du 1er lundi', 'T1');
  d.p1Weekend = idx('P1 du 1er vendredi de week-end', 'T1');
  d.annee = Number(kv['Année'] ? kv['Année'][0] : 0) || null;
  d.stagiaireDefaut = kv['Stagiaire par défaut'] ? nettoyer(kv['Stagiaire par défaut'][0]) : '';
  d.chef = kv['Chef de garde'] ? nettoyer(kv['Chef de garde'][0]) : '';
  d.adjoint = kv['Adjoint'] ? nettoyer(kv['Adjoint'][0]) : '';
  d.urlAppli = kv['Adresse de l\'appli'] ? nettoyer(kv['Adresse de l\'appli'][0]) : '';
  d.urlAccueil = kv['Adresse de la page d\'accueil'] ? nettoyer(kv['Adresse de la page d\'accueil'][0]) : '';
  d.notifications = (kv['Notifications e-mail'] || []).map(nettoyer).filter(function (x) { return /@/.test(x); });

  // Effectif : Équipe | Grade | Nom | Permis | Fonction | Stagiaire | COD2 | Compétences retenues
  // (les anciennes colonnes à cocher CA FPTSR, CA VSAV… restent comprises si elles existent)
  const e = feuille(ss, ONGLET.EFFECTIF).getDataRange().getValues();
  let h = 0;
  while (h < e.length && e[h].map(function (x) { return String(x).trim(); }).indexOf('Nom') < 0) h++;
  const ent = (e[h] || []).map(function (x) { return String(x).trim(); });
  const col = function (n) { return ent.indexOf(n); };
  const cNom = col('Nom'), cGarde = col('Équipe') >= 0 ? col('Équipe') : col('Garde');
  const cPermis = col('Permis'), cFonc = col('Fonction'), cStag = col('Stagiaire'), cCod2 = col('COD2');
  d.personnes = {};
  d.colCompetencesEffectif = col(ENTETE_COMP_AUTO);
  for (let i = h + 1; i < e.length; i++) {
    const nom = nettoyer(e[i][cNom]);
    if (!nom) continue;
    const comps = {};
    let renseigne = false;
    const fonction = cFonc >= 0 ? nettoyer(e[i][cFonc]) : '';
    const permis = cPermis >= 0 ? nettoyer(e[i][cPermis]) : '';
    // Les cases à cocher font foi ; sans colonnes de cases, on déduit de Permis + Fonction.
    const casesPresentes = COMPETENCES.some(function (c) { return col(c) >= 0 && c !== 'COD2'; });
    if (casesPresentes) {
      COMPETENCES.forEach(function (c) { const j = col(c); if (j >= 0 && e[i][j] === true) { comps[c] = true; renseigne = true; } });
      if (fonction || permis) renseigne = true;
    } else {
      if (fonction) { renseigne = true; (FONCTIONS[cleCode(fonction)] || []).forEach(function (c) { comps[c] = true; }); }
      if (permis) { renseigne = true; (PERMIS[cleCode(permis)] || []).forEach(function (c) { comps[c] = true; }); }
      if (cCod2 >= 0 && e[i][cCod2] === true) { comps['COD2'] = true; renseigne = true; }
    }
    d.personnes[cleNom(nom)] = {
      nom: nom, garde: cGarde >= 0 ? String(e[i][cGarde] || '') : '', fonction: fonction, permis: permis,
      comps: fermeture(comps), renseigne: renseigne, ligne: i + 1,
      stagiaire: cStag >= 0 && e[i][cStag] === true,
    };
  }

  // Calendrier : Date | Jour | Férié | Note
  const c = feuille(ss, ONGLET.CAL).getDataRange().getValues();
  d.calendrier = [];
  for (let i = 1; i < c.length; i++) {
    const k = cleDate(c[i][0], tz);
    if (k) d.calendrier.push({ cle: k, ferie: String(c[i][2] || '').trim() });
  }
  d.calendrier.sort(function (a, b) { return a.cle < b.cle ? -1 : 1; });

  // Remplacements : Date | Créneau | Titulaire | Remplaçant | De | À | Motif | Statut
  const r = feuille(ss, ONGLET.REMP).getDataRange().getValues();
  d.remplacements = [];
  for (let i = 1; i < r.length; i++) {
    const k = cleDate(r[i][0], tz);
    const vide = !r[i][0] && !r[i][2] && !r[i][3];
    if (vide) continue;
    d.remplacements.push({
      ligne: i + 1, cle: k, creneau: CRENEAU_SAISIE[String(r[i][1]).trim()] || null,
      titulaire: nettoyer(r[i][2]) === STAGIAIRE_EN_PLUS ? '' : nettoyer(r[i][2]), remplacant: nettoyer(r[i][3]),
      de: heure(r[i][4], tz), a: heure(r[i][5], tz), statut: [],
    });
  }
  return d;
}

// ----------------------- Rotation des trinômes --------------------

/**
 * Règles :
 *  - nuits de semaine : P1 fixe le mardi / mercredi / jeudi, le lundi tourne ;
 *  - week-end : chaque trinôme fait 1 nuit en P1, 1 en P2, 1 en P3,
 *    l'ordre décale d'un cran à chaque week-end (cycle de 3 mois) ;
 *  - postes : samedi jour / dimanche matin / dimanche après-midi,
 *    le P1 du samedi soir est posté le dimanche après-midi ;
 *  - férié de semaine : rattaché au week-end le plus proche, chacun fait 12h
 *    postées (samedi / dimanche / férié).
 */
function construirePlanning(d) {
  const dates = {};
  d.calendrier.forEach(function (x) { dates[x.cle] = x; });
  const annee = d.annee || Number(d.calendrier[0].cle.slice(0, 4));

  // 1. Regroupement des week-ends (vendredi, samedi, dimanche)
  const weekends = [];
  const parVendredi = {};
  d.calendrier.forEach(function (x) {
    const j = jourSemaine(x.cle);
    if (j === 5 || j === 6 || j === 0) {
      const ven = ajouterJours(x.cle, -((j + 2) % 7));
      if (!parVendredi[ven]) { parVendredi[ven] = { vendredi: ven, jours: [], feries: [] }; weekends.push(parVendredi[ven]); }
      parVendredi[ven].jours.push(x.cle);
    }
  });
  weekends.sort(function (a, b) { return a.vendredi < b.vendredi ? -1 : 1; });

  // 2. Fériés de semaine rattachés au week-end le plus proche
  d.calendrier.forEach(function (x) {
    const j = jourSemaine(x.cle);
    if (x.ferie && j >= 1 && j <= 4 && weekends.length) {
      let best = null, ecart = 1e9;
      weekends.forEach(function (w) {
        const e = Math.abs(ecartJours(w.vendredi, x.cle) - 1); // centre ≈ samedi
        if (e < ecart || (e === ecart && w.vendredi < x.cle)) { ecart = e; best = w; }
      });
      if (best && ecart <= 14) best.feries.push(x.cle);
    }
  });

  const creneaux = [];
  const nuitP1 = {}; // cle date -> index trinôme P1 de la nuit
  const ajouter = function (cle, type, extra) {
    const c = { cle: cle, type: type, debut: CRENEAU[type].debut, fin: CRENEAU[type].fin,
      ferie: dates[cle] ? dates[cle].ferie : '', poste: null, ordre: null, weekend: false, mois: cle.slice(0, 7) };
    Object.keys(extra || {}).forEach(function (k) { c[k] = extra[k]; });
    creneaux.push(c);
    return c;
  };

  // 3. Week-ends
  weekends.forEach(function (w, k) {
    const a = (d.p1Weekend + k) % 3, b = (a + 1) % 3, cc = (a + 2) % 3;
    const ven = w.vendredi, sam = ajouterJours(ven, 1), dim = ajouterJours(ven, 2);
    // mois de rattachement = mois du dimanche (sauf passage d'année)
    let mois = dim.slice(0, 7);
    if (Number(mois.slice(0, 4)) > annee) mois = ven.slice(0, 7);
    if (Number(mois.slice(0, 4)) > annee) return;
    const ordres = {}; ordres[ven] = [a, b, cc]; ordres[sam] = [cc, a, b]; ordres[dim] = [b, cc, a];
    const has = function (x) { return w.jours.indexOf(x) >= 0; };
    const ext = { weekend: true, mois: mois, wkIndex: k };

    const jour = function (cle, type, poste) {
      const autres = [0, 1, 2].filter(function (t) { return t !== poste; });
      const p1Soir = ordres[cle] ? ordres[cle][0] : nuitP1Prevue(d, cle, k);
      if (autres.indexOf(p1Soir) === 1) autres.reverse();
      const c = ajouter(cle, type, ext); c.poste = poste; c.ordre = [autres[0], autres[1], null];
      return c;
    };
    const nuit = function (cle) {
      const c = ajouter(cle, 'NUIT', ext); c.ordre = ordres[cle].slice(); nuitP1[cle] = c.ordre[0];
    };

    const feries = w.feries.slice().sort();
    if (has(ven)) nuit(ven);
    if (!feries.length) {
      if (has(sam)) { jour(sam, 'JOUR', b); nuit(sam); }
      if (has(dim)) { jour(dim, 'MATIN', a); jour(dim, 'APREM', cc); nuit(dim); }
    } else {
      // Mode férié : 12h postées chacun (samedi / dimanche / férié)
      const postes = [b, cc, a];
      if (has(sam)) { jour(sam, 'JOUR', postes[0]); nuit(sam); }
      if (has(dim)) { jour(dim, 'JOUR', postes[1]); nuit(dim); }
      feries.forEach(function (f, i) {
        const ce = jour(f, 'JOUR', postes[(2 + i) % 3]);
        ce.mois = f.slice(0, 7); ce.ferieRattache = ven;
      });
    }
  });

  // 4. Nuits de semaine : P1
  let lundis = 0;
  const nuitsSemaine = [];
  d.calendrier.forEach(function (x) {
    const j = jourSemaine(x.cle);
    if (j < 1 || j > 4) return;
    if (Number(x.cle.slice(0, 4)) > annee) return;
    let p1;
    if (j === 1) { p1 = (d.p1Lundi + lundis) % 3; lundis++; } else p1 = d.p1Fixe[j];
    const c = ajouter(x.cle, 'NUIT', {}); c.ordre = [p1, null, null]; nuitP1[x.cle] = p1;
    nuitsSemaine.push(c);
  });
  // Recalcule les jours fériés de semaine dont le P1 du soir n'était pas connu
  creneaux.forEach(function (c) {
    if (c.ferieRattache && c.type === 'JOUR' && nuitP1[c.cle] !== undefined) {
      const autres = [0, 1, 2].filter(function (t) { return t !== c.poste; });
      if (autres.indexOf(nuitP1[c.cle]) === 1) autres.reverse();
      c.ordre = [autres[0], autres[1], null];
    }
  });

  // 5. Nuits de semaine : P2 / P3 (repos + équilibre)
  const nbP2 = [0, 0, 0];
  creneaux.filter(function (c) { return c.weekend && c.type === 'NUIT'; })
    .forEach(function (c) { nbP2[c.ordre[1]]++; });
  nuitsSemaine.sort(function (x, y) { return x.cle < y.cle ? -1 : 1; });
  nuitsSemaine.forEach(function (c) {
    const p1 = c.ordre[0];
    const autres = [(p1 + 1) % 3, (p1 + 2) % 3];
    // Repos : le trinôme qui sort d'une nuit en P1 passe en P3 ; sinon on équilibre les P2.
    const veille = nuitP1[ajouterJours(c.cle, -1)];
    const penalite = function (t) { return t === veille ? 1 : 0; };
    autres.sort(function (x, y) { return penalite(x) - penalite(y) || nbP2[x] - nbP2[y] || x - y; });
    c.ordre[1] = autres[0]; c.ordre[2] = autres[1]; nbP2[autres[0]]++;
  });

  creneaux.sort(function (x, y) { return x.cle < y.cle ? -1 : x.cle > y.cle ? 1 : x.debut - y.debut; });

  // 6. Positions nominatives (avant remplacements)
  creneaux.forEach(function (c) {
    c.positions = [];
    if (c.poste !== null) d.trinomes[c.poste].membres.forEach(function (n) { c.positions.push(position('POSTE', c, n, c.poste)); });
    c.ordre.forEach(function (t, i) {
      if (t === null) return;
      d.trinomes[t].membres.forEach(function (n) { c.positions.push(position('AST' + (i + 1), c, n, t)); });
    });
    c.renforts = [];
    if (d.stagiaireDefaut) c.positions.push(position('STAG', c, d.stagiaireDefaut, null));
  });
  return { creneaux: creneaux, annee: annee };
}

function nuitP1Prevue(d, cle, k) {
  const j = jourSemaine(cle);
  if (j >= 2 && j <= 4) return d.p1Fixe[j];
  return null;
}

function position(role, c, nom, trinome) {
  return { role: role, titulaire: nom, trinome: trinome, segments: [{ d: c.debut, f: c.fin, nom: nom }] };
}

// ----------------------- Remplacements ----------------------------

function appliquerRemplacements(planning, d) {
  const parDate = {};
  planning.creneaux.forEach(function (c) { (parDate[c.cle] = parDate[c.cle] || []).push(c); });
  d.remplacements.forEach(function (r) {
    if (!r.cle) { r.statut.push('⚠ date manquante'); return; }
    if (!r.creneau) { r.statut.push('⚠ créneau manquant'); return; }
    const cr = CRENEAU[r.creneau];
    let deb = cr.debut, fin = cr.fin;
    if (r.de !== null) deb = r.creneau === 'NUIT' && r.de < 12 ? r.de + 24 : r.de;
    if (r.a !== null) fin = r.creneau === 'NUIT' && r.a <= 12 ? r.a + 24 : r.a;
    if (fin <= deb) { r.statut.push('⚠ horaires incohérents'); return; }
    r.debut = deb; r.fin = fin;
    const cibles = (parDate[r.cle] || []).filter(function (c) { return c.debut < fin && deb < c.fin; });
    if (!cibles.length) { r.statut.push('⚠ la garde 2 n\'est pas de garde ce jour-là : vérifier la date'); return; }

    if (!r.titulaire) { // renfort / stagiaire ajouté
      if (!r.remplacant) return;
      cibles.forEach(function (c) { c.renforts.push({ nom: r.remplacant, d: Math.max(deb, c.debut), f: Math.min(fin, c.fin) }); });
      r.statut.push('➕ stagiaire ajouté au planning');
      verifierPersonne(r.remplacant, d, r);
      return;
    }
    // Échange de rang : le « remplaçant » est déjà de garde sur ce créneau (hors stagiaire) -> permutation
    const tient = function (nom) {
      return cibles.some(function (c) {
        return c.positions.some(function (p) {
          return p.role !== 'STAG' && p.segments.some(function (s) { return s.nom && cleNom(s.nom) === cleNom(nom) && s.d < fin && deb < s.f; });
        });
      });
    };
    if (r.remplacant && tient(r.titulaire) && tient(r.remplacant)) {
      const A = r.titulaire, B = r.remplacant, roles = {};
      cibles.forEach(function (c) {
        c.positions.forEach(function (p) {
          if (p.role === 'STAG') return;
          const segs = [];
          p.segments.forEach(function (s) {
            const k = cleNom(s.nom || '');
            const autre = k === cleNom(A) ? B : k === cleNom(B) ? A : null;
            if (!autre || s.f <= deb || fin <= s.d) { segs.push(s); return; }
            roles[k] = p.role;
            if (s.d < deb) segs.push({ d: s.d, f: deb, nom: s.nom });
            segs.push({ d: Math.max(s.d, deb), f: Math.min(s.f, fin), nom: autre, ligne: r.ligne, echange: true });
            if (fin < s.f) segs.push({ d: fin, f: s.f, nom: s.nom });
          });
          p.segments = segs;
        });
      });
      const lib = function (x) { return String(x || '').replace('AST', 'AST ').replace('POSTE', 'garde postée'); };
      r.statut.push('🔄 échange : ' + nomCourt(A) + ' (' + lib(roles[cleNom(A)]) + ') ↔ ' + nomCourt(B) + ' (' + lib(roles[cleNom(B)]) + ')');
      r.echange = true;
      return;
    }

    let trouve = false, roleStag = false;
    cibles.forEach(function (c) {
      c.positions.forEach(function (p) {
        if (p.role === 'STAG' && p.segments.some(function (s) { return cleNom(s.nom || '') === cleNom(r.titulaire); })) roleStag = true;
        const segs = [];
        p.segments.forEach(function (s) {
          if (cleNom(s.nom || '') !== cleNom(r.titulaire) || s.f <= deb || fin <= s.d) { segs.push(s); return; }
          trouve = true;
          if (s.d < deb) segs.push({ d: s.d, f: deb, nom: s.nom });
          segs.push({ d: Math.max(s.d, deb), f: Math.min(s.f, fin), nom: r.remplacant || null, ligne: r.ligne });
          if (fin < s.f) segs.push({ d: fin, f: s.f, nom: s.nom });
        });
        p.segments = segs;
      });
    });
    if (!trouve) { r.statut.push('⚠ ' + r.titulaire + ' n\'est pas de garde sur ce créneau : vérifier date / créneau'); return; }
    if (roleStag) {
      r.statut.push(r.remplacant ? '✅ stagiaire remplacé par ' + r.remplacant : '✅ stagiaire absent (pas de remplacement obligatoire)');
      return;
    }
    if (!r.remplacant) { r.statut.push('⛔ pas encore remplacé'); return; }
    // Comparaison des compétences
    const t = d.personnes[cleNom(r.titulaire)], rp = d.personnes[cleNom(r.remplacant)];
    if (!rp) { r.statut.push('⚠ remplaçant absent de l\'onglet Effectif'); return; }
    if (!rp.renseigne) r.statut.push('ℹ compétences du remplaçant non renseignées');
    else if (t) {
      let manque = COMPETENCES.filter(function (c) { return t.comps[c] && !rp.comps[c]; });
      manque = manque.filter(function (c) { // n'affiche pas ce qui découle d'une autre compétence manquante
        return !manque.some(function (m) { return m !== c && fermeture({ [m]: true })[c]; });
      });
      if (manque.length) r.statut.push('⚠ remplaçant sans : ' + manque.join(', ') + ' (voir ligne « Engins » du mois)');
    }
    if (!r.statut.length) r.statut.push('✅ OK, compétences équivalentes');
  });
}

function verifierPersonne(nom, d, r) {
  const p = d.personnes[cleNom(nom)];
  if (!p) r.statut.push('⚠ absent de l\'onglet Effectif');
}

// ----------------------- Couverture engins ------------------------

function evaluerCouverture(planning, d) {
  planning.creneaux.forEach(function (c) {
    const bornes = [c.debut, c.fin];
    c.positions.forEach(function (p) { p.segments.forEach(function (s) { bornes.push(s.d, s.f); }); });
    const uniq = bornes.filter(function (b, i) { return bornes.indexOf(b) === i; }).sort(function (a, b) { return a - b; });
    const res = { FPTSR: true, VSAV: true, EPC: true, messages: [] };
    for (let i = 0; i + 1 < uniq.length; i++) {
      const t = (uniq[i] + uniq[i + 1]) / 2;
      const quiEst = function (roles) {
        const l = [];
        c.positions.forEach(function (p) {
          if (roles.indexOf(p.role) < 0) return;
          p.segments.forEach(function (s) { if (s.d <= t && t < s.f) l.push(s.nom); });
        });
        return l;
      };
      const tranche = uniq.length > 2 ? ' (' + hh(uniq[i]) + '-' + hh(uniq[i + 1]) + ')' : '';
      const tous = quiEst(['POSTE', 'AST1', 'AST2', 'AST3']).filter(Boolean);
      tous.forEach(function (n, j) {
        if (tous.indexOf(n) !== j) res.messages.push('Doublon : ' + n + tranche);
      });
      const fpt = verifierEngin('FPTSR', quiEst(['AST1', 'AST2']), d);
      const secours = c.poste !== null ? quiEst(['POSTE']) : quiEst(['AST3']);
      const vsav = verifierEngin('VSAV', secours, d);
      const epc = verifierEngin('EPC', secours, d);
      if (!fpt.ok) { res.FPTSR = false; res.messages.push('FPTSR : ' + fpt.manque + tranche); }
      if (!vsav.ok) { res.VSAV = false; res.messages.push('VSAV : ' + vsav.manque + tranche); }
      if (!epc.ok) res.EPC = false;
    }
    res.messages = res.messages.filter(function (m, i) { return res.messages.indexOf(m) === i; });
    c.couverture = res;
  });
}

function verifierEngin(engin, noms, d) {
  const E = ENGINS[engin];
  const pers = noms.filter(Boolean).map(function (n) {
    return d.personnes[cleNom(n)] || { nom: n, comps: {}, stagiaire: false };
  }).filter(function (p) { return !p.stagiaire; });
  const manque = [];
  if (pers.length < E.effectif) manque.push('effectif ' + pers.length + '/' + E.effectif);
  const r1 = E.roles[0], r2 = E.roles[1];
  let ok12 = false;
  for (let i = 0; i < pers.length && !ok12; i++) {
    if (!pers[i].comps[r1]) continue;
    for (let j = 0; j < pers.length; j++) if (j !== i && pers[j].comps[r2]) { ok12 = true; break; }
  }
  if (!ok12) {
    const a1 = pers.some(function (p) { return p.comps[r1]; });
    const a2 = pers.some(function (p) { return p.comps[r2]; });
    if (!a1) manque.push('pas de ' + r1);
    if (!a2) manque.push('pas de ' + r2);
    if (a1 && a2) manque.push(r1 + ' et ' + r2 + ' = même personne');
  }
  return { ok: manque.length === 0, manque: manque.join(', ') };
}

// ----------------------- Dessin d'un mois -------------------------

const L = { // lignes de l'onglet mensuel (les lignes « sep » sont des espaces)
  titre: 1, date: 2, creneau: 3, poste: 4, ast1: 8, ast2: 12, ast3: 16,
  stagiaire: 20, engins: 22, alertes: 23, total: 23,
  seps: [7, 11, 15, 19, 21],
};
const BLOCS = [['poste', 3], ['ast1', 3], ['ast2', 3], ['ast3', 3], ['stagiaire', 1]];
const H_LIGNE = 24;      // hauteur d'une ligne de nom (px)
const LARG_COL = 168;    // largeur identique sur les 12 mois : tient « DUSSOULIER M. 07h-13h » sur une ligne
const JOURS_COURTS = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];

function dessinerMois(ss, planning, d, mois) {
  const cr = planning.creneaux.filter(function (c) { return c.mois === mois; });
  const m = Number(mois.slice(5, 7)), a = mois.slice(0, 4);
  const nom = MOIS[m - 1] + ' ' + a;
  let sh = ss.getSheetByName(nom);
  if (!sh) {
    sh = ss.insertSheet(nom, ss.getSheets().length);
  } else {
    sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
    sh.clear();
    sh.clearNotes();
  }
  const nc = cr.length + 1, nr = L.total;
  const V = grille(nr, nc, ''), B = grille(nr, nc, '#ffffff'), F = grille(nr, nc, COULEUR.texte),
    W = grille(nr, nc, 'normal'), N = grille(nr, nc, '');
  const lignes = grille(nr, 1, 1); // nb de lignes de texte par ligne (hauteur)

  // Colonne A : libellés
  const lab = function (r, txt, bg, fc) { V[r - 1][0] = txt; B[r - 1][0] = bg; F[r - 1][0] = fc || COULEUR.texte; W[r - 1][0] = 'bold'; };
  lab(L.date, '', '#ffffff'); lab(L.creneau, '', '#ffffff');
  const bloc = function (r, txt, bg, fc) { for (let k = 0; k < 3; k++) lab(r + k, k === 0 ? txt : '', bg, fc); };
  bloc(L.poste, 'GARDE POSTÉE', COULEUR.labelPoste);
  bloc(L.ast1, 'ASTREINTE 1', COULEUR.labelAst1, '#ffffff');
  bloc(L.ast2, 'ASTREINTE 2', COULEUR.labelAst2, '#ffffff');
  bloc(L.ast3, 'ASTREINTE 3', COULEUR.labelAst3, '#ffffff');
  lab(L.stagiaire, 'STAGIAIRE', COULEUR.labelStagiaire, '#ffffff');
  lab(L.engins, 'Engins', '#ffffff');
  lab(L.alertes, 'Alertes', '#ffffff');

  cr.forEach(function (c, i) {
    const col = i + 1;
    const j = jourSemaine(c.cle);
    // En-têtes
    V[L.date - 1][col] = JOURS_COURTS[j] + ' ' + c.cle.slice(8, 10) + '/' + c.cle.slice(5, 7) + (c.ferie ? '\n' + c.ferie : '');
    if (c.ferie) lignes[L.date - 1][0] = 2;
    const libelle = { NUIT: 'Nuit', JOUR: 'Postée jour', MATIN: 'Postée matin', APREM: 'Postée aprèm' }[c.type];
    V[L.creneau - 1][col] = libelle + '\n' + hh(c.debut) + ' – ' + hh(c.fin);
    const bgEnt = c.ferie ? COULEUR.enteteFerie : c.weekend ? COULEUR.enteteWeekend : COULEUR.enteteSemaine;
    B[L.date - 1][col] = bgEnt; B[L.creneau - 1][col] = bgEnt; W[L.date - 1][col] = 'bold';
    F[L.creneau - 1][col] = COULEUR.texteDoux;

    // Fonds des cases nominatives
    for (let k = 0; k < 3; k++) B[L.poste - 1 + k][col] = c.poste !== null ? COULEUR.cellPoste : COULEUR.sansObjet;
    [[L.ast1, COULEUR.cellAst1], [L.ast2, COULEUR.cellAst2], [L.ast3, COULEUR.cellAst3]].forEach(function (b) {
      for (let k = 0; k < 3; k++) B[b[0] - 1 + k][col] = b[1];
    });
    if (c.poste !== null) for (let k = 0; k < 3; k++) B[L.ast3 - 1 + k][col] = COULEUR.sansObjet;
    B[L.stagiaire - 1][col] = COULEUR.cellStagiaire;

    const cellules = { POSTE: L.poste, AST1: L.ast1, AST2: L.ast2, AST3: L.ast3 };
    const compteur = { POSTE: 0, AST1: 0, AST2: 0, AST3: 0 };
    const lignesStag = [], notesStag = [];
    c.positions.forEach(function (p) {
      if (p.role === 'STAG') {
        p.segments.forEach(function (s) {
          if (!s.nom) return; // stagiaire absent : case vide, pas d'alerte
          const partiel = s.d > c.debut || s.f < c.fin;
          lignesStag.push(nomCourt(s.nom) + (partiel ? ' ' + hh(s.d) + '-' + hh(s.f) : ''));
          if (cleNom(s.nom) !== cleNom(p.titulaire)) notesStag.push(s.nom + ' remplace ' + p.titulaire);
        });
        return;
      }
      const r = cellules[p.role] + compteur[p.role]++ - 1;
      const rendu = rendreCellule(p, c);
      V[r][col] = rendu.texte; N[r][col] = rendu.note;
      if (rendu.bg) B[r][col] = rendu.bg;
      if (rendu.bg === COULEUR.nonRemplace) { F[r][col] = '#ffffff'; W[r][col] = 'bold'; }
      lignes[r][0] = Math.max(lignes[r][0], rendu.texte.split('\n').length);
    });
    c.renforts.forEach(function (x) {
      lignesStag.push(nomCourt(x.nom) + ((x.d > c.debut || x.f < c.fin) ? ' ' + hh(x.d) + '-' + hh(x.f) : ''));
      notesStag.push(x.nom + ' en plus');
    });
    if (lignesStag.length) {
      V[L.stagiaire - 1][col] = lignesStag.join('\n');
      N[L.stagiaire - 1][col] = notesStag.join('\n');
      lignes[L.stagiaire - 1][0] = Math.max(lignes[L.stagiaire - 1][0], lignesStag.length);
    }

    // Engins armés : on n'affiche que ce qui part
    // 9 SP : AST1 + AST2 = FPTSR, et les 3 restants arment le VSAV OU l'EPC (pas les deux).
    const cv = c.couverture;
    if (cv.FPTSR && cv.VSAV) {
      const nuitAvecEpc = c.poste === null && cv.EPC;
      V[L.engins - 1][col] = c.poste !== null ? 'FPTSR + VSAV' : nuitAvecEpc ? 'FPTSR + VSAV ou EPC' : 'FPTSR + VSAV';
      const bien = c.poste !== null || nuitAvecEpc;
      B[L.engins - 1][col] = bien ? COULEUR.ok : COULEUR.moyen;
      F[L.engins - 1][col] = bien ? COULEUR.okTexte : COULEUR.moyenTexte;
    } else {
      V[L.engins - 1][col] = '⚠ ' + ['FPTSR', 'VSAV'].filter(function (e) { return !cv[e]; }).join(' + ') + ' non armé';
      B[L.engins - 1][col] = COULEUR.ko; F[L.engins - 1][col] = COULEUR.koTexte;
    }
    W[L.engins - 1][col] = 'bold';
    N[L.engins - 1][col] = c.poste !== null
      ? 'FPTSR = AST 1 + AST 2 · VSAV = garde postée (4 min)'
      : 'FPTSR = AST 1 + AST 2 · AST 3 = VSAV ou EPC (3 SP, un seul des deux)\n' +
        'Vert : AST 3 peut armer VSAV ET EPC (au choix) · Jaune : VSAV seulement · Rouge : minimum non tenu';
    if (cv.messages.length) {
      V[L.alertes - 1][col] = cv.messages.join('\n');
      B[L.alertes - 1][col] = COULEUR.ko; F[L.alertes - 1][col] = COULEUR.koTexte;
      lignes[L.alertes - 1][0] = Math.max(lignes[L.alertes - 1][0], cv.messages.length);
    }
  });

  // Écriture groupée (format texte : sinon Sheets transforme « Lun. 04/01 » en date)
  const tout = sh.getRange(1, 1, nr, nc);
  tout.setNumberFormat('@');
  tout.setValues(V).setBackgrounds(B).setFontColors(F).setFontWeights(W).setNotes(N)
    .setFontFamily('Arial').setFontSize(10).setWrap(true)
    .setVerticalAlignment('middle').setHorizontalAlignment('center');

  // Titre (la colonne A est figée : on ne fusionne qu'à partir de B)
  sh.getRange(1, 1).setBackground(COULEUR.titre);
  const rgTitre = sh.getRange(1, 2, 1, Math.max(nc - 1, 1));
  if (nc > 2) rgTitre.merge();
  rgTitre.setValue('GARDE 2  ·  ' + nom.toUpperCase())
    .setBackground(COULEUR.titre).setFontColor('#ffffff').setFontWeight('bold').setFontSize(14);

  // Libellés de gauche fusionnés par bloc
  [L.poste, L.ast1, L.ast2, L.ast3].forEach(function (r) {
    sh.getRange(r, 1, 3, 1).merge().setVerticalAlignment('middle').setHorizontalAlignment('center').setFontWeight('bold');
  });
  sh.getRange(L.poste, 1, L.alertes - L.poste + 1, 1).setFontSize(11);
  sh.getRange(L.poste, 1, 15, 1).setFontSize(12);

  // Bordures : fines partout, épaisses autour des blocs, séparation entre les jours
  const fin = SpreadsheetApp.BorderStyle.SOLID, epais = SpreadsheetApp.BorderStyle.SOLID_MEDIUM;
  const blocs = [[L.date, 2], [L.engins, 2]].concat(BLOCS.map(function (b) { return [L[b[0]], b[1]]; }));
  blocs.forEach(function (b) {
    const rg = sh.getRange(b[0], 1, b[1], nc);
    rg.setBorder(true, true, true, true, true, true, COULEUR.bordure, fin);
    rg.setBorder(true, true, true, true, null, null, COULEUR.bordureForte, epais);
    cr.forEach(function (c, i) { // trait épais entre deux jours
      if (i > 0 && cr[i - 1].cle !== c.cle) sh.getRange(b[0], i + 2, b[1], 1).setBorder(null, true, null, null, null, null, COULEUR.bordureForte, epais);
    });
  });

  // Dimensions
  sh.setColumnWidth(1, 140);
  if (nc > 1) sh.setColumnWidths(2, nc - 1, LARG_COL);
  sh.setRowHeight(L.titre, 36);
  for (let r = 2; r <= nr; r++) sh.setRowHeight(r, Math.max(1, lignes[r - 1][0]) * (r <= L.creneau ? 20 : H_LIGNE) + (r <= L.creneau ? 6 : 0));
  sh.setRowHeight(L.creneau, 40);
  L.seps.forEach(function (r) { sh.setRowHeight(r, 16); });
  sh.setFrozenRows(L.creneau); sh.setFrozenColumns(1);
  sh.setHiddenGridlines(true);
  if (!sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
    sh.protect().setDescription('Onglet généré automatiquement').setWarningOnly(true);
  }
}

/** « SAGUEZ Kevin » -> « SAGUEZ K. » ; « GONNARD-BOURGEOIS Victor » -> « GONNARD-B. V. » */
function nomCourt(n) {
  const mots = nettoyer(n).split(' ');
  const nomFam = mots.filter(function (w) { return w === w.toUpperCase() && /[A-Z]/.test(w); });
  const prenoms = mots.filter(function (w) { return nomFam.indexOf(w) < 0; });
  let f = nomFam.join(' ') || mots[0];
  if (f.length > 12 && f.indexOf('-') > 0) f = f.split('-')[0] + '-' + f.split('-')[1][0] + '.';
  return f + (prenoms.length ? ' ' + prenoms[0][0] + '.' : '');
}

function rendreCellule(p, c) {
  const segs = p.segments;
  if (segs.length === 1 && segs[0].nom === p.titulaire) return { texte: nomCourt(p.titulaire), note: '', bg: null };
  if (segs.length === 1) {
    if (!segs[0].nom) return { texte: '⛔ ' + nomCourt(p.titulaire), note: 'NON REMPLACÉ — titulaire : ' + p.titulaire, bg: COULEUR.nonRemplace };
    if (segs[0].echange) return { texte: '🔄 ' + nomCourt(segs[0].nom), note: 'Échange de rang avec ' + p.titulaire, bg: COULEUR.echange };
    return { texte: nomCourt(segs[0].nom), note: segs[0].nom + ' remplace ' + p.titulaire, bg: COULEUR.remplace };
  }
  const lignes = segs.map(function (s) { return (s.nom ? nomCourt(s.nom) : '⛔') + ' ' + hh(s.d) + '-' + hh(s.f); });
  const trou = segs.some(function (s) { return !s.nom; });
  return { texte: lignes.join('\n'), note: 'Titulaire : ' + p.titulaire + '\n' + segs.map(function (s) {
    return hh(s.d) + '-' + hh(s.f) + ' : ' + (s.nom || 'NON REMPLACÉ'); }).join('\n'), bg: trou ? COULEUR.nonRemplace : COULEUR.partiel };
}

// ----------------------- Statuts des remplacements -----------------

const ENTETE_REMP = ['Date', 'Créneau', 'Absent', 'Remplacé par', 'Début\n(si partiel)', 'Fin\n(si partiel)', 'Commentaire', 'Vérification (auto)', 'Déclaré par'];

function ecrireStatutsRemplacements(ss, d) {
  const sh = feuille(ss, ONGLET.REMP);
  sh.getRange(1, 1, 1, ENTETE_REMP.length).setValues([ENTETE_REMP]).setFontWeight('bold').setBackground('#efefef')
    .setWrap(true).setHorizontalAlignment('center').setVerticalAlignment('middle');
  const last = sh.getLastRow();
  if (last < 2) return;
  const out = grille(last - 1, 1, '');
  const bg = grille(last - 1, 1, null);
  d.remplacements.forEach(function (r) {
    const txt = r.statut.join(' · ');
    out[r.ligne - 2][0] = txt;
    bg[r.ligne - 2][0] = /⛔/.test(txt) ? COULEUR.ko : /⚠/.test(txt) ? COULEUR.moyen : /✅|➕/.test(txt) ? COULEUR.ok : null;
  });
  sh.getRange(2, 8, last - 1, 1).setValues(out).setBackgrounds(bg);
}

// ----------------------- Compteurs --------------------------------

function dessinerCompteurs(ss, planning, d) {
  let sh = ss.getSheetByName(ONGLET.CPT);
  if (!sh) sh = ss.insertSheet(ONGLET.CPT, ss.getSheets().length);
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
  sh.clear();
  const rows = [], fmt = [];
  const push = function (r, style) { rows.push(r); fmt.push(style || ''); };

  // A. Équité des trinômes par mois (théorique, hors remplacements)
  const moisListe = [];
  planning.creneaux.forEach(function (c) { if (moisListe.indexOf(c.mois) < 0) moisListe.push(c.mois); });
  push(['ÉQUITÉ DES TRINÔMES (rotation théorique)'], 'titre');
  push(['Trinôme', 'Indicateur'].concat(moisListe.map(function (m) { return MOIS[Number(m.slice(5)) - 1].slice(0, 4) + '.'; })).concat(['TOTAL']), 'entete');
  d.trinomes.forEach(function (t, ti) {
    [['Nuits P1', function (c) { return c.type === 'NUIT' && c.ordre[0] === ti ? 1 : 0; }],
     ['Nuits P2', function (c) { return c.type === 'NUIT' && c.ordre[1] === ti ? 1 : 0; }],
     ['Nuits P3', function (c) { return c.type === 'NUIT' && c.ordre[2] === ti ? 1 : 0; }],
     ['Heures postées', function (c) { return c.poste === ti ? CRENEAU[c.type].heures : 0; }],
    ].forEach(function (ind, k) {
      let tot = 0;
      const vals = moisListe.map(function (m) {
        let s = 0; planning.creneaux.forEach(function (c) { if (c.mois === m) s += ind[1](c); });
        tot += s; return s;
      });
      push([k === 0 ? t.nom : '', ind[0]].concat(vals).concat([tot]), k === 0 ? 'groupe' : '');
    });
  });
  push([]);

  // B. Bilan individuel (réel, après remplacements)
  const stats = {};
  const st = function (n) { const k = cleNom(n); return stats[k] = stats[k] || { nom: n, prevu: 0, fait: 0, remplace: 0, remplacant: 0, nb: 0, poste: 0 }; };
  planning.creneaux.forEach(function (c) {
    c.positions.forEach(function (p) {
      st(p.titulaire).prevu += c.fin - c.debut;
      p.segments.forEach(function (s) {
        const h = s.f - s.d;
        if (s.nom) { st(s.nom).fait += h; if (p.role === 'POSTE') st(s.nom).poste += h; }
        if (cleNom(s.nom || '') !== cleNom(p.titulaire) && !s.echange) {
          st(p.titulaire).remplace += h;
          if (s.nom) { st(s.nom).remplacant += h; st(s.nom).nb++; }
        }
      });
    });
    c.renforts.forEach(function (x) { st(x.nom).fait += x.f - x.d; st(x.nom).remplacant += x.f - x.d; st(x.nom).nb++; });
  });
  push(['BILAN INDIVIDUEL (après remplacements)'], 'titre');
  push(['Personne', 'Trinôme', 'Heures de garde prévues', 'Heures remplacées', 'Heures effectuées', 'dont postées', 'Taux de présence'], 'entete');
  d.trinomes.forEach(function (t) {
    t.membres.forEach(function (n) {
      const s = st(n);
      push([n, t.nom, s.prevu, s.remplace, s.fait, s.poste, s.prevu ? Math.round(100 * (s.prevu - s.remplace) / s.prevu) + ' %' : '']);
    });
  });
  push([]);
  push(['REMPLAÇANTS (hors titulaires)'], 'titre');
  push(['Personne', 'Garde', 'Nb remplacements', 'Heures'], 'entete');
  const titulaires = {};
  d.trinomes.forEach(function (t) { t.membres.forEach(function (n) { titulaires[cleNom(n)] = true; }); });
  Object.keys(stats).filter(function (k) { return !titulaires[k] && stats[k].remplacant; })
    .sort(function (a, b) { return stats[b].remplacant - stats[a].remplacant; })
    .forEach(function (k) {
      const s = stats[k], p = d.personnes[k];
      push([s.nom, p ? p.garde : '?', s.nb, s.remplacant]);
    });
  push([]);
  push(['Mis à jour le ' + Utilities.formatDate(new Date(), d.tz, 'dd/MM/yyyy à HH:mm')]);

  const nc = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 1);
  const V = rows.map(function (r) { const x = r.slice(); while (x.length < nc) x.push(''); return x; });
  sh.getRange(1, 1, V.length, nc).setValues(V).setFontSize(10).setVerticalAlignment('middle');
  fmt.forEach(function (f, i) {
    const rg = sh.getRange(i + 1, 1, 1, nc);
    if (f === 'titre') rg.setFontWeight('bold').setBackground(COULEUR.titre).setFontColor('#ffffff');
    if (f === 'entete') rg.setFontWeight('bold').setBackground('#efefef');
    if (f === 'groupe') sh.getRange(i + 1, 1).setFontWeight('bold');
  });
  sh.setColumnWidth(1, 210); sh.setColumnWidth(2, 130);
  sh.setFrozenRows(0);
}

// ======================= INITIALISATION ===========================

/** Crée les onglets de saisie pré-remplis (n'écrase jamais un onglet existant). */
function initialiser() {
  const ss = SpreadsheetApp.getActive();
  const crees = [];
  if (!ss.getSheetByName(ONGLET.PARAM)) { initParametres(ss); crees.push(ONGLET.PARAM); }
  if (!ss.getSheetByName(ONGLET.EFFECTIF)) { initEffectif(ss); crees.push(ONGLET.EFFECTIF); }
  if (!ss.getSheetByName(ONGLET.CAL)) { initCalendrier(ss); crees.push(ONGLET.CAL); }
  if (!ss.getSheetByName(ONGLET.REMP)) { initRemplacements(ss); crees.push(ONGLET.REMP); }
  const ancienne = ss.getSheetByName(ONGLET.NOTICE);
  if (ancienne) ss.deleteSheet(ancienne); // la notice est toujours recréée à jour
  initNotice(ss); crees.push(ONGLET.NOTICE);
  appliquerListesRemplacements(ss);
  installerDeclencheurs();
  ss.toast(crees.length ? 'Onglets créés : ' + crees.join(', ') : 'Tous les onglets existent déjà.', '🚒 Planning', 8);
}

const INIT = {
  annee: 2027,
  trinomes: [
    ['Trinôme Kévin', 'SAGUEZ Kevin', 'PAQUELIER Fabien', 'GONNARD-BOURGEOIS Victor'],
    ['Trinôme Éric', 'GIGANTE Eric', 'DUSSOULIER Marylène', 'BONNET Charline'],
    ['Trinôme Fabien', 'BOYAT Fabien', 'BROYER Amélie', 'DUPAIX Austine'],
  ],
  competences: {
    'SAGUEZ Kevin': ['CA FPTSR', 'COD1', 'COD6', 'CA EPC'],
    'PAQUELIER Fabien': ['COD1', 'COD2', 'COD6', "Chef d'équipe"],
    'GONNARD-BOURGEOIS Victor': ["Chef d'équipe"],
    'GIGANTE Eric': ['CA FPTSR', 'COD0', 'CA VSAV', 'CA EPC'],
    'DUSSOULIER Marylène': ['COD0', 'CA VSAV'],
    'BONNET Charline': ['COD0', "Chef d'équipe", 'CA VSAV'],
    'BOYAT Fabien': ['COD1', 'COD2', 'COD6', 'CA VSAV'],
    'BROYER Amélie': ["Chef d'équipe", 'COD0'],
    'DUPAIX Austine': ["Chef d'équipe", 'COD0'],
  },
  stagiaires: ['GILLIER Vincent', 'HOTTIN Noé'],
  effectif: { // grade, permis, fonction (tableau « Équipe de garde » du 01/01/2027)
    'SAGUEZ Kevin': ['ADC', 'COD TE', 'CA-TE'], 'PAQUELIER Fabien': ['CCH', 'COD TE', 'CE'], 'GONNARD-BOURGEOIS Victor': ['CPL', 'COD NO', 'CE'],
    'GIGANTE Eric': ['ADC', 'COD 0', 'CA-TE'], 'DUSSOULIER Marylène': ['SCH', 'COD 0', 'CA MEA'], 'BONNET Charline': ['CPL', 'COD 0', 'CA SUAP'],
    'BOYAT Fabien': ['SGT', 'COD TE', 'CA MEA'], 'BROYER Amélie': ['CPL', 'COD 0', 'CE'], 'DUPAIX Austine': ['CCH', 'COD 0', 'CE'],
  },
  // Dates de la garde 2 — planning CIS Pont de Veyle 2027 (version 06/10/2026)
  dates: ['2027-01-04', '2027-01-08', '2027-01-09', '2027-01-10', '2027-01-20', '2027-01-21', '2027-01-26',
    '2027-02-01', '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-17', '2027-02-18', '2027-02-23',
    '2027-03-01', '2027-03-05', '2027-03-06', '2027-03-07', '2027-03-17', '2027-03-18', '2027-03-23', '2027-03-30',
    '2027-04-02', '2027-04-03', '2027-04-04', '2027-04-14', '2027-04-15', '2027-04-20', '2027-04-26', '2027-04-30',
    '2027-05-01', '2027-05-02', '2027-05-05', '2027-05-06', '2027-05-12', '2027-05-13', '2027-05-18', '2027-05-24',
    '2027-05-28', '2027-05-29', '2027-05-30', '2027-06-09', '2027-06-10', '2027-06-15', '2027-06-21', '2027-06-25',
    '2027-06-26', '2027-06-27', '2027-07-07', '2027-07-08', '2027-07-13', '2027-07-19', '2027-07-23', '2027-07-24',
    '2027-07-25', '2027-08-04', '2027-08-05', '2027-08-10', '2027-08-16', '2027-08-20', '2027-08-21', '2027-08-22',
    '2027-09-01', '2027-09-02', '2027-09-07', '2027-09-13', '2027-09-17', '2027-09-18', '2027-09-19', '2027-09-29',
    '2027-09-30', '2027-10-05', '2027-10-11', '2027-10-15', '2027-10-16', '2027-10-17', '2027-10-27', '2027-10-28',
    '2027-11-02', '2027-11-08', '2027-11-12', '2027-11-13', '2027-11-14', '2027-11-24', '2027-11-25', '2027-11-30',
    '2027-12-06', '2027-12-10', '2027-12-11', '2027-12-12', '2027-12-15', '2027-12-16', '2027-12-27', '2027-12-31',
    '2028-01-01', '2028-01-02'],
  feries: { '2027-05-01': 'Fête du travail', '2027-05-06': 'Ascension', '2028-01-01': "Jour de l'an" },
  notes: { '2028-01-02': 'Hypothèse : fin du week-end du 31/12 (à confirmer sur le planning 2028)' },
};

function initParametres(ss) {
  const sh = ss.insertSheet(ONGLET.PARAM, 0);
  const v = [
    ['PARAMÈTRES DU PLANNING — GARDE 2', '', '', '', ''],
    ['', '', '', '', ''],
    ['Clé (ne pas modifier)', 'Valeur', '', '', ''],
    ['Année', INIT.annee, '', '', ''],
    ['', 'Nom affiché', 'Membre 1 (CA)', 'Membre 2', 'Membre 3'],
    ['Trinôme T1'].concat(INIT.trinomes[0]),
    ['Trinôme T2'].concat(INIT.trinomes[1]),
    ['Trinôme T3'].concat(INIT.trinomes[2]),
    ['', '', '', '', ''],
    ['ROTATION', 'Trinôme (T1/T2/T3)', '', '', ''],
    ['P1 le mardi', 'T2', '', '', ''],
    ['P1 le mercredi', 'T3', '', '', ''],
    ['P1 le jeudi', 'T1', '', '', ''],
    ['P1 du 1er lundi', 'T1', 'puis le lundi tourne T1 → T2 → T3', '', ''],
    ['P1 du 1er vendredi de week-end', 'T1', 'puis décalage d\'un cran à chaque week-end', '', ''],
    ['Stagiaire par défaut', 'HOTTIN Noé', 'présent sur toutes les gardes, sauf absence déclarée', '', ''],
    ['Chef de garde', 'SAGUEZ Kevin', 'tableau de bord de l\'appli', '', ''],
    ['Adjoint', 'GIGANTE Eric', 'même vue que le chef dans l\'appli', '', ''],
    ['Adresse de l\'appli', '', 'à coller après le déploiement (se termine par /exec)', '', ''],
    ['Adresse de la page d\'accueil', '', 'page GitHub avec l\'icône (facultatif) : les liens personnels l\'utilisent', '', ''],
    ['Notifications e-mail', 'kevsaguez@gmail.com', 'ericgigante85@gmail.com', 'FabienBoyat@gmail.com', 'marydus16@gmail.com'],
    ['', '', '', '', ''],
    ['RÈGLES APPLIQUÉES', '', '', '', ''],
    ['• Nuit 19h-07h : AST1 + AST2 = FPTSR (6), AST3 = VSAV ou EPC.', '', '', '', ''],
    ['• Week-end : chaque trinôme fait une nuit en P1, une en P2, une en P3 (ven → sam → dim).', '', '', '', ''],
    ['• Postes (VSAV en 4 min) : samedi jour, dimanche matin, dimanche après-midi. Le P1 du samedi soir est posté le dimanche après-midi.', '', '', '', ''],
    ['• Férié de semaine : rattaché au week-end le plus proche, chaque trinôme fait 12h postées (samedi / dimanche / férié).', '', '', '', ''],
    ['• Le jour, le trinôme P1 en astreinte est celui qui est P1 la nuit suivante.', '', '', '', ''],
    ['• Nuits de semaine : le trinôme qui sort d\'une nuit en P1 passe en P3, sinon P2/P3 équilibrés sur l\'année.', '', '', '', ''],
    ['• Compétences : « qui peut le plus peut le moins » (CA FPTSR ⊃ CA VSAV ⊃ Chef d\'équipe ; CA EPC ⊃ Chef d\'équipe ; COD2 et COD6 ⊃ COD1 ⊃ COD0 ; COD2 et COD6 indépendants).', '', '', '', ''],
    ['', '', '', '', ''],
    ['MODE D\'EMPLOI', '', '', '', ''],
    ['1. Un remplacement = une ligne dans l\'onglet « Remplacements ». Le mois se met à jour tout seul.', '', '', '', ''],
    ['2. Remplacement partiel : remplir « De » et « À » (ex. 07:00 → 13:00).', '', '', '', ''],
    ['3. Absent sans remplaçant : laisser « Remplaçant » vide → la case passe en rouge.', '', '', '', ''],
    ['4. Stagiaire / renfort en plus : laisser « Titulaire » vide et mettre le nom dans « Remplaçant ».', '', '', '', ''],
    ['5. Changement de trinôme ou de rotation : modifier ici puis menu 🚒 Planning > Générer toute l\'année.', '', '', '', ''],
    ['6. Ne pas écrire dans les onglets mensuels : ils sont recalculés.', '', '', '', ''],
  ];
  sh.getRange(1, 1, v.length, 5).setValues(v);
  sh.getRange(1, 1, 1, 5).merge().setFontWeight('bold').setFontSize(13).setBackground(COULEUR.titre).setFontColor('#ffffff');
  [3, 5, 10, 23, 32].forEach(function (r) { sh.getRange(r, 1, 1, 5).setFontWeight('bold').setBackground('#efefef'); });
  sh.getRange(4, 2).setBackground('#fff2cc');
  sh.getRange(6, 2, 3, 4).setBackground('#fff2cc');
  sh.getRange(11, 2, 5, 1).setBackground('#fff2cc')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['T1', 'T2', 'T3'], true).build());
  const noms = SpreadsheetApp.newDataValidation().requireValueInRange(ss.getRange("'" + ONGLET.EFFECTIF + "'!C2:C400"), true).setAllowInvalid(true).build();
  sh.getRange(6, 3, 3, 3).setDataValidation(noms);
  sh.setColumnWidth(1, 230); sh.setColumnWidths(2, 4, 190);
}

const ORDRE_CASES = ['CA FPTSR', 'CA EPC', 'CA VSAV', "Chef d'équipe", 'COD0', 'COD1', 'COD2', 'COD6'];

function initEffectif(ss) {
  const sh = ss.insertSheet(ONGLET.EFFECTIF, 1);
  const entete = ['Équipe', 'Grade', 'Nom', 'Permis', 'Fonction', 'Stagiaire'].concat(ORDRE_CASES);
  const v = [entete];
  const ligne = function (eq, gr, n, p, f, stag) {
    const tout = fermeture((FONCTIONS[cleCode(f)] || []).concat(PERMIS[cleCode(p)] || []).reduce(function (o, c) { o[c] = true; return o; }, {}));
    v.push([eq, gr, n, p, f, stag].concat(ORDRE_CASES.map(function (c) { return !!tout[c]; })));
  };
  INIT.trinomes.forEach(function (t) {
    t.slice(1).forEach(function (n) { const x = INIT.effectif[n] || ['', '', '']; ligne('2', x[0], n, x[1], x[2], false); });
  });
  INIT.stagiaires.forEach(function (n) { ligne('2', 'SA2', n, '', 'PS', true); });
  sh.getRange(1, 1, v.length, entete.length).setValues(v);
  formaterEffectif(ss);
}

/** Mise en forme d'Effectif : listes Permis / Fonction, cases à cocher, couleurs du tableau officiel. */
function formaterEffectif(ss) {
  const sh = feuille(ss, ONGLET.EFFECTIF);
  const n = Math.max(sh.getLastRow() + 15, 40) - 1; // quelques lignes vides prêtes pour les nouveaux
  const nc = 6 + ORDRE_CASES.length;
  sh.getRange(1, 1, 1, nc).setFontWeight('bold').setBackground('#d9d9d9').setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
  sh.getRange(2, 4, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(LISTE_PERMIS, true).setAllowInvalid(true).build());
  sh.getRange(2, 5, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(LISTE_FONCTIONS, true).setAllowInvalid(true).build());
  sh.getRange(2, 6, n, 1 + ORDRE_CASES.length).insertCheckboxes();
  sh.getRange(2, 1, n, nc).setHorizontalAlignment('center').setFontSize(10);
  sh.getRange(2, 3, n, 1).setHorizontalAlignment('left');
  const couleurs = { 'CA-TE': '#00e676', 'CA FPT': '#f5a3f5', 'CA SR/MEA': '#f4511e', 'CA MEA': '#f8b4c0', 'CA SR': '#c9a227',
    'CA 1E': '#9ccc65', 'CA OD': '#f9d4a8', 'CA SUAP': '#80f2d4', 'CE': '#ffb300', 'FI': '#29b6f6', 'INC': '#ffff00', 'INC/MEA': '#ffff00' };
  const plage = sh.getRange(2, 5, n, 1);
  const regles = sh.getConditionalFormatRules().filter(function (r) {
    return !r.getRanges().some(function (g) { return g.getColumn() === 5; });
  });
  Object.keys(couleurs).forEach(function (f) {
    regles.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(f).setBackground(couleurs[f]).setRanges([plage]).build());
  });
  sh.setConditionalFormatRules(regles);
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 110); sh.setColumnWidth(2, 70); sh.setColumnWidth(3, 220); sh.setColumnWidths(4, 2, 95);
  sh.setColumnWidths(6, 1 + ORDRE_CASES.length, 78);
  sh.getRange(1, 7).setNote('Les cases font foi pour le planning et l\'appli. Menu 🚒 Planning > « Cocher les compétences d\'après Permis / Fonction » pour les recalculer à partir des codes officiels.');
  sh.getRange(1, 5).setNote('Codes du tableau officiel : CA-TE = CATE + MEA · CA MEA = chef d\'agrès MEA (EPC) et VSAV · CA SUAP = VSAV · CE = chef d\'équipe · FI / INC = équipier.');
  sh.getRange(1, 4).setNote('COD TE = COD1 + MEA (FPT et EPC) · COD 0 = VL / VSAV · COD NO = pas de conduite.');
}

function initCalendrier(ss) {
  const sh = ss.insertSheet(ONGLET.CAL, 2);
  const v = [['Date', 'Jour', 'Férié', 'Note']];
  INIT.dates.forEach(function (k) {
    const y = Number(k.slice(0, 4)), m = Number(k.slice(5, 7)), dd = Number(k.slice(8, 10));
    // midi : évite tout décalage de jour lié au fuseau horaire du script
    v.push([new Date(y, m - 1, dd, 12, 0, 0), JOURS[jourSemaine(k)], INIT.feries[k] || '', INIT.notes[k] || '']);
  });
  sh.getRange(1, 1, v.length, 4).setValues(v);
  const rgDates = sh.getRange(2, 1, v.length - 1, 1);
  rgDates.setNumberFormat('dd/mm/yyyy');
  sh.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#efefef');
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 110); sh.setColumnWidth(3, 160); sh.setColumnWidth(4, 420);
  sh.getRange(1, 1).setNote('Une ligne par jour où la garde 2 est de service (planning CIS). Vendredi/samedi/dimanche = week-end. Un jour de semaine avec un férié = garde postée de jour + nuit.');
}

function initNotice(ss) {
  const rem = ss.getSheetByName(ONGLET.REMP);
  const sh = ss.insertSheet(ONGLET.NOTICE, rem ? rem.getIndex() - 1 : 0);
  const T = 'titre', S = 'section', X = 'texte', E = 'exemple';
  const lignes = [
    [T, '🚒 Je ne peux pas assurer ma garde'],
    [X, 'Tu trouves ton remplaçant (même compétence), puis tu le notes ici. Le planning se met à jour tout seul.'],
    [S, '① Ouvre l\'onglet « Remplacements »'],
    [X, 'Sur téléphone : appli Google Sheets, onglets en bas de l\'écran. Va sur la 1ère ligne vide.'],
    [S, '② Remplis la ligne'],
    [X, '📅 Date : touche la case puis choisis ta garde dans la liste (🌙 nuit · 🟣 week-end · 🎉 férié). C\'est le jour où la garde COMMENCE.'],
    [X, '🕒 Créneau (seuls ceux du jour sont proposés) :\n• Nuit = 19h → 07h\n• Jour = 07h → 19h\n• Matin = 07h → 13h\n• Après-midi = 13h → 19h'],
    [X, '🙋 Absent : la liste ne propose que les personnes de garde ce jour-là.'],
    [X, '🔁 Remplacé par : en haut de la liste, ceux qui ont tes compétences. Pas encore trouvé ? Laisse vide.'],
    [X, '⏱ Début / Fin : UNIQUEMENT si ton remplaçant ne fait qu\'une partie du créneau. Sinon laisse vide.'],
    [S, '③ Regarde la colonne « Vérification »'],
    [X, '✅ OK, rien à faire.\n⚠ Le remplaçant n\'a pas tes compétences, ou la date ne correspond pas : corrige ou préviens le chef de garde.\n⛔ Pas encore remplacé.'],
    [S, 'Exemples'],
    [E, 'Absent toute la nuit du mardi 26/01 :\n🌙 Mar. 26/01/2027 · Nuit · Absent : toi · Remplacé par : X · Début et Fin vides'],
    [E, 'Remplacé seulement le matin de la garde postée du samedi 09/01 :\n🟣 Sam. 09/01/2027 · Jour · Absent : toi · Remplacé par : X · Début 07:00 · Fin 13:00'],
    [E, 'Remplacé de minuit à 7h la nuit du vendredi 08/01 :\n🟣 Ven. 08/01/2027 · Nuit · Début 00:00 · Fin 07:00'],
    [E, 'Noé (stagiaire) ne vient pas :\nDate · Créneau · Absent : HOTTIN Noé · Remplacé par : un autre stagiaire, ou vide'],
    [E, 'Un 2e stagiaire vient en plus :\nDate · Créneau · Absent : « ➕ Stagiaire en plus » · Remplacé par : le stagiaire'],
    [S, 'À savoir'],
    [X, '• Erreur ? Corrige la ligne ou efface-la entièrement.\n• N\'écris jamais dans les onglets des mois : ils sont recalculés.\n• Ton remplaçant n\'est pas dans la liste ? Demande au chef de garde de l\'ajouter dans « Effectif ».'],
  ];
  sh.getRange(1, 1, lignes.length, 1).setValues(lignes.map(function (l) { return [l[1]]; }))
    .setWrap(true).setVerticalAlignment('middle').setFontSize(12).setFontFamily('Arial');
  lignes.forEach(function (l, i) {
    const rg = sh.getRange(i + 1, 1);
    if (l[0] === T) rg.setFontSize(16).setFontWeight('bold').setBackground(COULEUR.titre).setFontColor('#ffffff');
    if (l[0] === S) rg.setFontSize(13).setFontWeight('bold').setBackground('#e3eefb').setFontColor('#1a56b8');
    if (l[0] === E) rg.setFontSize(11).setBackground('#fff6d6');
    sh.setRowHeight(i + 1, Math.max(34, 22 * (String(l[1]).split('\n').length + (String(l[1]).length > 60 ? 1 : 0))));
  });
  sh.setColumnWidth(1, 380);
  sh.setHiddenGridlines(true);
  sh.protect().setDescription('Mode d\'emploi').setWarningOnly(true);
}

/** Listes de base de l'onglet Remplacements (dates de garde, créneaux, noms). */
function appliquerListesRemplacements(ss) {
  const sh = feuille(ss, ONGLET.REMP);
  const n = 500;
  ecrireLibellesDates(ss);
  sh.getRange(2, 1, n, 1).setNumberFormat('@').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(ss.getRange("'" + ONGLET.CAL + "'!F2:F400"), true).setAllowInvalid(false)
    .setHelpText('Choisis ta garde dans la liste.').build());
}

/**
 * Menu : coche les cases de compétences de chaque personne d'après ses codes officiels
 * (Permis + Fonction), avec tout ce qui en découle. Aucune case n'est décochée.
 */
function cocherDepuisCodes() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  const ui = SpreadsheetApp.getUi();
  if (ui.alert('Cocher les compétences', 'Les cases correspondant à Permis et Fonction seront cochées (rien n\'est décoché). Continuer ?', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  const sh = feuille(ss, ONGLET.EFFECTIF);
  const v = sh.getDataRange().getValues();
  let h = 0;
  while (h < v.length && v[h].map(function (x) { return String(x).trim(); }).indexOf('Nom') < 0) h++;
  const ent = v[h].map(function (x) { return String(x).trim(); });
  const cNom = ent.indexOf('Nom'), cP = ent.indexOf('Permis'), cF = ent.indexOf('Fonction');
  let n = 0;
  for (let i = h + 1; i < v.length; i++) {
    if (!nettoyer(v[i][cNom])) continue;
    const f = nettoyer(v[i][cF]), p = nettoyer(v[i][cP]);
    if (!f && !p) continue;
    const base = {};
    (FONCTIONS[cleCode(f)] || []).concat(PERMIS[cleCode(p)] || []).forEach(function (c) { base[c] = true; });
    const tout = fermeture(base);
    COMPETENCES.forEach(function (c) {
      const j = ent.indexOf(c);
      if (j < 0) return;
      // Même règle pour toutes les cases (COD0, COD1, COD2, COD6, CA…) : on coche ce que donnent
      // les codes, on ne décoche jamais ce qui a été coché à la main.
      if (tout[c] && v[i][j] !== true) { sh.getRange(i + 1, j + 1).setValue(true); n++; }
    });
  }
  ss.toast(n + ' case(s) mise(s) à jour.', '🚒 Planning', 6);
}

/** Colonne « Compétences retenues (auto) » d'Effectif : ce que le script a compris de Permis + Fonction. */
function ecrireCompetencesRetenues(ss, d) {
  if (d.colCompetencesEffectif < 0) return;
  const sh = feuille(ss, ONGLET.EFFECTIF);
  const last = sh.getLastRow();
  if (last < 2) return;
  const out = grille(last, 1, '');
  const ordre = ['CA FPTSR', 'CA EPC', 'CA VSAV', "Chef d'équipe", 'COD2', 'COD1', 'COD6', 'COD0'];
  Object.keys(d.personnes).forEach(function (k) {
    const p = d.personnes[k];
    if (p.ligne > last) return;
    const garde = ordre.filter(function (c) { return p.comps[c]; })
      .filter(function (c) { return !ordre.some(function (m) { return m !== c && p.comps[m] && (INCLUT[m] || []).indexOf(c) >= 0; }); });
    out[p.ligne - 1][0] = garde.length ? garde.join(' · ') : (p.renseigne ? 'Équipier' : '');
  });
  const ligne1 = sh.getRange(1, d.colCompetencesEffectif + 1).getValue() === ENTETE_COMP_AUTO ? 2 : 1;
  sh.getRange(ligne1, d.colCompetencesEffectif + 1, last - ligne1 + 1, 1).setValues(out.slice(ligne1 - 1));
}

/** « 🌙 Mar. 26/01/2027 · nuit » — libellé d'une garde (liste déroulante, appli). */
function libelleDate(k, ferie) {
  const j = jourSemaine(k);
  const date = JOURS_COURTS[j] + ' ' + k.slice(8, 10) + '/' + k.slice(5, 7) + '/' + k.slice(0, 4);
  if (ferie) return '🎉 ' + date + ' · ' + ferie;
  if (j === 5 || j === 6 || j === 0) return '🟣 ' + date + ' · week-end';
  return '🌙 ' + date + ' · nuit';
}

/**
 * Colonne F (masquée) de « Calendrier » : un libellé par garde pour la liste déroulante.
 *   🌙 Mar. 26/01/2027 · nuit      🟣 Sam. 09/01/2027 · week-end      🎉 Jeu. 06/05/2027 · Ascension
 */
function ecrireLibellesDates(ss) {
  const cal = feuille(ss, ONGLET.CAL);
  const tz = ss.getSpreadsheetTimeZone();
  const last = Math.max(cal.getLastRow(), 2);
  const v = cal.getRange(2, 1, last - 1, 3).getValues();
  const out = v.map(function (r) {
    const k = cleDate(r[0], tz);
    return [k ? libelleDate(k, String(r[2] || '').trim()) : ''];
  });
  cal.getRange(1, 6).setValue('Liste déroulante (auto)');
  cal.getRange(2, 6, last + 50, 1).clearContent();
  cal.getRange(2, 6, out.length, 1).setNumberFormat('@').setValues(out);
  cal.hideColumns(6);
}

function initRemplacements(ss) {
  const sh = ss.insertSheet(ONGLET.REMP, 3);
  const ent = ENTETE_REMP;
  sh.getRange(1, 1, 1, ent.length).setValues([ent]).setFontWeight('bold').setBackground('#efefef').setWrap(true);
  const n = 500;
  appliquerListesRemplacements(ss);
  sh.getRange(2, 2, n, 1).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(Object.keys(CRENEAU_SAISIE), true).setAllowInvalid(false).build());
  const noms = SpreadsheetApp.newDataValidation().requireValueInRange(ss.getRange("'" + ONGLET.EFFECTIF + "'!C2:C400"), true).setAllowInvalid(false).build();
  sh.getRange(2, 3, n, 2).setDataValidation(noms);
  sh.getRange(2, 5, n, 2).setNumberFormat('HH:mm');
  sh.getRange(2, 8, n, 1).setFontColor('#555555').setFontSize(9);
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 95); sh.setColumnWidth(2, 95); sh.setColumnWidths(3, 2, 200); sh.setColumnWidths(5, 2, 75);
  sh.setColumnWidth(7, 220); sh.setColumnWidth(8, 320);
  sh.getRange(1, 1).setNote('Une ligne par remplacement. Créneau « Jour » = 07h-19h (couvre aussi matin et après-midi du dimanche). Pour un remplacement partiel, remplir De / À.');
  sh.getRange(1, 8).setNote('Rempli par le script : ✅ OK, ⚠ alerte, ⛔ non remplacé. Ne pas écrire dans cette colonne.');
}

// ======================= OUTILS ===================================

function feuille(ss, nom) {
  const sh = ss.getSheetByName(nom);
  if (!sh) throw new Error('Onglet « ' + nom + ' » introuvable. Lancez 🚒 Planning > Initialiser les onglets.');
  return sh;
}
function nettoyer(x) { return String(x === null || x === undefined ? '' : x).replace(/\s+/g, ' ').trim(); }
function cleNom(n) { return nettoyer(n).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function grille(r, c, v) { const g = []; for (let i = 0; i < r; i++) { const l = []; for (let j = 0; j < c; j++) l.push(v); g.push(l); } return g; }
function hh(h) { const x = ((h % 24) + 24) % 24; const m = Math.round((x % 1) * 60); return pad2(Math.floor(x)) + 'h' + (m ? pad2(m) : ''); }

function fermeture(comps) {
  const out = {};
  const pile = Object.keys(comps);
  while (pile.length) {
    const c = pile.pop();
    if (out[c]) continue;
    out[c] = true;
    (INCLUT[c] || []).forEach(function (x) { pile.push(x); });
  }
  return out;
}

/** Date (cellule) -> 'yyyy-mm-dd' ; accepte aussi un texte jj/mm/aaaa. */
function cleDate(v, tz) {
  if (!v) return null;
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? null : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  const s = String(v).trim();
  let m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + pad2(Number(m[2])) + '-' + pad2(Number(m[1]));
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  return null;
}

/** Heure (cellule) -> nombre d'heures décimal, ou null. Accepte 07:00, 7h, 7h30. */
function heure(v, tz) {
  if (v === '' || v === null || v === undefined) return null;
  if (Object.prototype.toString.call(v) === '[object Date]') {
    const s = Utilities.formatDate(v, tz, 'HH:mm').split(':');
    return Number(s[0]) + Number(s[1]) / 60;
  }
  if (typeof v === 'number') return v < 1 ? v * 24 : v; // fraction de jour
  const m = String(v).trim().match(/^(\d{1,2})\s*[h:H]\s*(\d{0,2})$/) || String(v).trim().match(/^(\d{1,2})$/);
  if (!m) return null;
  return Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0);
}

function dateUTC(k) { return new Date(Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)))); }
function jourSemaine(k) { return dateUTC(k).getUTCDay(); }
function ajouterJours(k, n) { const d = dateUTC(k); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function ecartJours(a, b) { return Math.round((dateUTC(b) - dateUTC(a)) / 86400000); }