/**
 * PLANNING DES GARDES — CIS PONT-DE-VEYLE (version centre)
 * ------------------------------------------------------------------
 * Un seul classeur, une seule appli, les 4 gardes.
 * Installation : Extensions > Apps Script > coller Code, Init, AppliServeur, Appli > Enregistrer.
 * Recharger le Google Sheet : menu « 🚒 Planning ».
 *   1. « Initialiser le classeur »   (une seule fois : crée tous les onglets pré-remplis 2027)
 *   2. « Générer toute l'année »     (12 onglets mensuels + Compteurs)
 *   3. « 🔒 Verrouiller »             (tout en lecture seule sauf « Remplacements »)
 *
 * Onglets de saisie : Paramètres · Gardes · Trinômes · Effectif · Calendrier · Remplacements · Mouvements
 * Onglets générés   : « Janvier 2027 »… · Compteurs · Historique (journal des modifications)
 * Les chefs de garde font vivre leur équipe depuis l'appli (écran « Mon équipe »).
 */

// ======================= CONFIGURATION ============================

const ONGLET = {
  PARAM: 'Paramètres',
  GARDES: 'Gardes',
  TRI: 'Trinômes',
  EFFECTIF: 'Effectif',
  CAL: 'Calendrier',
  REMP: 'Remplacements',
  MVT: 'Mouvements',
  INDISPO: 'Indisponibilités',
  HIST: 'Historique',
  CPT: 'Compteurs',
  NOTICE: '📱 Mode d\'emploi',
};

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet',
  'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const JOURS_COURTS = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];

const GARDES_IDS = ['1', '2', '3', '4'];
const COULEURS_GARDE = { '1': '#1e6fd9', '2': '#2e8b45', '3': '#e07b00', '4': '#8e3fb5' };
/** Valeurs possibles de la colonne « Garde » d'Effectif, en plus de 1 à 4. */
const STATUTS_HORS_GARDE = ['Hors garde', 'En disponibilité', 'SPP', 'Chef de centre', 'Adjoint', 'SSSM', 'Parti'];

/** Compétences suivies (cases de l'onglet Effectif). */
const COMPETENCES = ['CA TE', 'CA VSAV', 'CA EPC', 'COD0', 'COD1', 'COD2', 'COD6', "Chef d'équipe", 'CA SR', 'CA FDF', 'Équipier VSAV', 'Équipier OD', 'Équipier INC', 'Équipier FDF', 'Équipier SR'];
/** Les 8 premières cases d'Effectif (positions fixes). */
const ORDRE_CASES = ['CA TE', 'CA EPC', 'CA VSAV', "Chef d'équipe", 'COD0', 'COD1', 'COD2', 'COD6'];
/** Cases ajoutées après coup dans Effectif, repérées par leur titre (équipiers : VSAV = SAP, VTU = OD, INC = incendie, FDF = feux de forêt, SR = secours routier). */
const EQUIPIERS = ['Équipier VSAV', 'Équipier OD', 'Équipier INC', 'Équipier FDF', 'Équipier SR'];
/** Anciens titres de colonne encore lus (le temps du changement de nom dans Effectif). */
const ANCIENS_TITRES = { 'CA TE': 'CA FPTSR', 'Équipier OD': 'Équipier VTU' };
const CASES_SUPPL = ['CA SR', 'CA FDF'].concat(EQUIPIERS);
/** Toutes les cases, par ordre croissant (colonnes d'Effectif et fiche) : équipiers, chef d'équipe, chefs d'agrès, puis permis. */
const CASES_FICHE = EQUIPIERS.concat(["Chef d'équipe", 'CA VSAV', 'CA SR', 'CA EPC', 'CA TE', 'CA FDF', 'COD0', 'COD1', 'COD2', 'COD6']);

/** « Qui peut le plus peut le moins » : une compétence en inclut d'autres. */
const INCLUT = {
  'CA TE': ['CA VSAV', 'CA SR'],
  'CA VSAV': ["Chef d'équipe"],
  'CA SR': ["Chef d'équipe"],
  'CA EPC': ["Chef d'équipe"],
  'COD2': ['COD1'],
  'COD1': ['COD0'],
  'COD6': ['COD1'],   // COD2 (hors chemin) et COD6 (échelle) sont des spécialités : elles supposent COD1, donc COD0
};

/** Codes officiels du tableau « Équipe de garde » → compétences. */
const FONCTIONS = {
  'CA-TE': ['CA TE', 'CA EPC'], 'CAFPT': ['CA TE'], 'CASR/MEA': ['CA EPC', 'CA VSAV', 'CA SR'], 'CAMEA': ['CA EPC', 'CA VSAV'],
  'CASR': ['CA VSAV', 'CA SR'], 'CA1E': ['CA VSAV'], 'CASUAP': ['CA VSAV'], 'CAOD': ["Chef d'équipe"], 'CE': ["Chef d'équipe"],
  'FI': [], 'INC': [], 'INC/MEA': [], 'SAP': [], 'PS': [], 'INT': [], 'OD': [],
};
const PERMIS = { 'CODTE': ['COD1', 'COD6'], 'COD1': ['COD1'], 'COD1PL': ['COD1'], 'COD6MEA': ['COD6'], 'COD2PL': ['COD2', 'COD1'], 'COD0': ['COD0'], 'COD0/PL': ['COD0'], 'CODNO': [], 'CODNO/PL': [] };
const LISTE_FONCTIONS = ['CA-TE', 'CA FPT', 'CA SR/MEA', 'CA MEA', 'CA SR', 'CA 1E', 'CA OD', 'CA SUAP', 'CE', 'FI', 'INC', 'INC/MEA', 'OD', 'SAP', 'PS', 'INT'];
const LISTE_PERMIS = ['COD TE', 'COD1', 'COD1 PL', 'COD6 MEA', 'COD2 PL', 'COD 0', 'COD 0/PL', 'COD NO', 'COD NO/PL'];
const LISTE_GRADES = ['SA1', 'SA2', 'SA3', 'CAP', 'CPL', 'CCH', 'SGT', 'SCH', 'ADJ', 'ADC', 'LTN', 'CNE', 'ISP', 'MAD'];
/** « Cod 0 / pl » -> « COD0/PL » ; « COD O » -> « COD0 ». */
function cleCode(x) { return String(x || '').toUpperCase().replace(/\s+/g, '').replace(/^CODO(?=\/|$)/, 'COD0').replace(/^CODN0/, 'CODNO'); }
function compsDesCodes(fonction, permis) {
  const base = {};
  (FONCTIONS[cleCode(fonction)] || []).concat(PERMIS[cleCode(permis)] || []).forEach(function (c) { base[c] = true; });
  return fermeture(base);
}

/**
 * Armement minimum des engins : une compétence par place (null = n'importe qui).
 * « Qui peut le plus peut le moins » : un chef d'agrès compte comme chef d'équipe (voir INCLUT).
 * SR = le FPTSR en secours routier (3 personnes) ; il ne part pas en même temps que le FPTSR incendie.
 */
// Un poste « A|B » se tient avec A ou B. Mode dégradé de Nexsis : sans chef d'équipe, un équipier INC tient la place.
const CE_OU_INC = "Chef d'équipe|Équipier INC";
const ENGINS = {
  FPTSR: { postes: ['CA TE', 'COD1', CE_OU_INC, CE_OU_INC, 'Équipier INC', 'Équipier INC'] },
  VSAV: { postes: ['CA VSAV', 'COD0', 'Équipier VSAV'] },
  EPC: { postes: ['CA EPC', 'COD6', null] },
  SR: { postes: ['CA SR', 'COD1', 'Équipier SR'] },
};

/** Types de créneaux : heures depuis minuit du jour J (31 = 07h à J+1). */
const CRENEAU = {
  NUIT: { debut: 19, fin: 31, label: 'Nuit 19h-07h', heures: 12 },
  JOUR: { debut: 7, fin: 19, label: 'Jour 07h-19h', heures: 12 },
  MATIN: { debut: 7, fin: 13, label: 'Matin 07h-13h', heures: 6 },
  APREM: { debut: 13, fin: 19, label: 'Après-midi 13h-19h', heures: 6 },
};
const CRENEAU_SAISIE = { 'Nuit': 'NUIT', 'Jour': 'JOUR', 'Matin': 'MATIN', 'Après-midi': 'APREM' };
const LIB_TYPE = { NUIT: 'Nuit', JOUR: 'Jour', MATIN: 'Matin', APREM: 'Après-midi' };

const COULEUR = {
  titre: '#a51d1d', texte: '#202124', texteDoux: '#5f6368',
  enteteWeekend: '#e9e3f5', enteteSemaine: '#e3eefb', enteteFerie: '#fbe2e2',
  labelPoste: '#f6c445', cellPoste: '#fff6d6', sansObjet: '#f4f4f4',
  labelAst1: '#1a56b8', labelAst2: '#3b78d8', labelAst3: '#6b8fd6', labelStagiaire: '#2e8b45', cellStagiaire: '#e3f4e6', labelIsp: '#b0306f', cellIsp: '#fbe4ef', labelDispo: '#1e9e3e', cellDispo: '#e4f6e8',
  cellAst1: '#dce8fb', cellAst2: '#e9f1fd', cellAst3: '#f1f4fb',
  remplace: '#fbd0a6', echange: '#e4dcf5', partiel: '#fde6cf', nonRemplace: '#d93025', renfort: '#d4f0dc',
  ok: '#dff3e2', okTexte: '#137333', moyen: '#fff4d1', moyenTexte: '#8a6100', ko: '#fce1df', koTexte: '#a50e0e',
  bordure: '#dadce0', bordureForte: '#9aa0a6',
};

const STAGIAIRE_EN_PLUS = '➕ Stagiaire en plus';
const RENFORT = '➕ Renfort (place libre)';
const ISP_DISPO = '🩺 ISP disponible'; // colonne « Absent » : l'infirmier (colonne « Remplacé par ») se met sur la garde
/** Infirmier sapeur-pompier (grade ISP dans Effectif). */
function estIsp_(p) { return !!(p && /^ISP/i.test(p.grade || '')); }
const ENTETE_REMP = ['Date', 'Garde', 'Créneau', 'Absent', 'Remplacé par', 'Début\n(si partiel)', 'Fin\n(si partiel)', 'Commentaire', 'Vérification (auto)', 'Déclaré par', 'Validation\n(renforts)'];
const COL_REMP = { date: 1, garde: 2, creneau: 3, absent: 4, remplacant: 5, debut: 6, fin: 7, commentaire: 8, verif: 9, par: 10, validation: 11 };
const ENTETE_EFFECTIF = ['Garde', 'Grade', 'Nom', 'Permis', 'Fonction', 'Stagiaire'].concat(CASES_FICHE).concat(['Remarque']);
const ENTETE_GARDES = ['Garde', 'Active', 'Couleur', 'Chef de garde', 'Adjoint', 'Stagiaire par défaut',
  'AST1 le mardi', 'AST1 le mercredi', 'AST1 le jeudi', 'AST1 du 1er lundi\n(puis tourne)', 'AST1 du 1er week-end\n(puis tourne)', 'Prévenus des absences\n(noms de l\'effectif)', 'Planning jusqu\'au', 'Tableur de la garde'];
const ENTETE_TRI = ['Garde', 'À partir du', 'Trinôme', 'Nom affiché', 'Membre 1 (chef d\'agrès)', 'Membre 2', 'Membre 3'];
const ENTETE_INDISPO = ['Agent', 'Garde', 'Du', 'Au', 'Saisi par', 'Saisi le'];
const ENTETE_MVT = ['Date d\'effet', 'Agent', 'Changement', 'Nouvelle valeur', 'Saisi par', 'Saisi le', 'Appliqué le'];
const CHAMPS_MVT = { 'Garde': 1, 'Grade': 2, 'Permis': 4, 'Fonction': 5, 'Stagiaire': 6, 'Trinôme': 7 };
const ENTETE_HIST = ['Date', 'Par', 'Garde', 'Agent', 'Modification'];

// ======================= MENU & DÉCLENCHEURS ======================

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🚒 Planning')
    .addItem('Initialiser le classeur (1ère fois)', 'initialiser')
    .addItem('Reprendre les données de l\'ancien fichier garde 2', 'importerAncienneGarde2')
    .addSeparator()
    .addItem('Générer toute l\'année', 'genererTout')
    .addItem('Mettre à jour le mois affiché', 'genererMoisActif')
    .addSeparator()
    .addItem('🔒 Verrouiller (seul « Remplacements » modifiable)', 'verrouiller')
    .addItem('🔓 Déverrouiller', 'deverrouiller')
    .addSeparator()
    .addItem('☑️ Cocher les compétences d\'après Permis / Fonction', 'cocherDepuisCodes')
    .addItem('🧑‍🚒 Ajouter les cases CA SR et équipiers', 'ajouterEquipiers')
    .addItem('🔁 Appliquer les mouvements arrivés à échéance', 'appliquerMouvementsMenu')
    .addItem('🧩 Tout régler dans Effectif (trinômes, rôles, prévenus)', 'passerEnEffectifUnique')
    .addItem('📄 Créer / mettre à jour les tableurs par garde', 'creerTableursGarde')
    .addItem('📱 Liens personnels de l\'appli', 'afficherLiens')
    .addItem('📱 Régénérer le lien d\'une personne', 'regenererLien')
    .addItem('📅 Google Agenda : synchroniser maintenant', 'synchroAgendasMenu')
    .addItem('🔔 Google Agenda : notifications des remplacements', 'notificationsAgendaMenu')
    .addItem('📅 Google Agenda : retirer une adresse refusée', 'retirerAdresseAgendaMenu')
    .addItem('📅 Google Agenda : débloquer une adresse', 'debloquerAdresseAgendaMenu')
    .addToUi();
}

/** Installe les automatismes (ils tournent avec les droits du propriétaire). */
function installerDeclencheurs() {
  const ss = SpreadsheetApp.getActive();
  PropertiesService.getScriptProperties().setProperty('SS_ID', ss.getId());
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['surModification', 'surChangement', 'tacheNocturne'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('surModification').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('surChangement').forSpreadsheet(ss).onChange().create();
  ScriptApp.newTrigger('tacheNocturne').timeBased().everyDays(1).atHour(3).create();
}

/** Chaque nuit : mouvements arrivés à échéance, puis toute l'année recalculée. */
function tacheNocturne() {
  const id = PropertiesService.getScriptProperties().getProperty('SS_ID');
  const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive();
  appliquerMouvementsDus(ss);
  generer(ss, null);
}

/** Seul le propriétaire du fichier (le super admin) peut verrouiller / déverrouiller / générer. */
function estProprietaire(ss) {
  const owner = ss.getOwner();
  const moi = Session.getEffectiveUser().getEmail();
  if (!owner || !moi || owner.getEmail() === moi) return true;
  ss.toast('Réservé au propriétaire du fichier.', '🚒 Planning', 6);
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
      sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (p) { p.remove(); });
      proteger(sh.getRange(1, 1, 1, ENTETE_REMP.length).protect().setDescription('En-tête'));
      proteger(sh.getRange(2, COL_REMP.verif, sh.getMaxRows() - 1, 1).protect().setDescription('Vérification automatique'));
      return;
    }
    const ex = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET);
    proteger(ex.length ? ex[0] : sh.protect().setDescription('Lecture seule'));
  });
  PropertiesService.getDocumentProperties().setProperty('VERROU', '1');
  ss.toast('Fichier verrouillé 🔒 Seul l\'onglet « Remplacements » est modifiable. Les chefs gèrent leur équipe depuis l\'appli.', '🚒 Planning', 8);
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
  invaliderCache_();
  if (!e || e.changeType !== 'INSERT_GRID') return;
  if (PropertiesService.getDocumentProperties().getProperty('VERROU') !== '1') return;
  const ss = SpreadsheetApp.getActive();
  const autorises = Object.keys(ONGLET).map(function (k) { return ONGLET[k]; });
  const moisRe = new RegExp('^(' + MOIS.join('|') + ') \\d{4}$');
  ss.getSheets().forEach(function (sh) {
    if (autorises.indexOf(sh.getName()) < 0 && !moisRe.test(sh.getName()) && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
}

/** Mise à jour automatique quand quelqu'un modifie un onglet de saisie. */
function surModification(e) {
  if (!e || !e.range) return;
  invaliderCache_();
  const sh = e.range.getSheet();
  const nom = sh.getName();
  const ss = sh.getParent();
  if (nom === ONGLET.REMP) {
    if (e.range.getRow() < 2) return;
    const tz = ss.getSpreadsheetTimeZone();
    const mois = {};
    sh.getRange(e.range.getRow(), 1, e.range.getNumRows(), 1).getValues().forEach(function (v) {
      const k = cleDate(v[0], tz); if (k) mois[k.slice(0, 7)] = true;
    });
    if (e.oldValue && e.range.getColumn() === 1 && e.range.getNumRows() === 1) {
      const k = cleDate(e.oldValue, tz); if (k) mois[k.slice(0, 7)] = true;
    }
    if (e.range.getNumRows() === 1 && e.range.getColumn() <= COL_REMP.absent) {
      try { listesIntelligentes(ss, e.range.getRow()); } catch (err) { /* l'aide à la saisie ne doit jamais bloquer */ }
    }
    generer(ss, Object.keys(mois));
    return;
  }
  // AST1 du mardi / mercredi / jeudi réglé dans l'onglet Gardes : vaut confirmation (plus de rappel dans l'appli).
  if (nom === ONGLET.GARDES && e.range.getColumn() <= 9 && e.range.getColumn() + e.range.getNumColumns() - 1 >= 7) {
    sh.getRange(e.range.getRow(), 1, e.range.getNumRows(), 1).getValues().forEach(function (v) {
      const g = gardeDe(v[0]);
      if (g) PropertiesService.getScriptProperties().setProperty('AST1_OK_' + g, 'tableur · ' + Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'dd/MM/yyyy'));
    });
  }
  // Case « Recalculer tout maintenant » (utile sur iPhone, où le menu n'existe pas) : on la décoche et on recalcule.
  if (nom === ONGLET.PARAM && e.range.getNumRows() === 1 && String(sh.getRange(e.range.getRow(), 1).getValue()).trim() === CASE_RECALCUL) {
    sh.getRange(e.range.getRow(), 2).setValue(false);
    ss.toast('Recalcul de toute l\'année en cours (1 à 2 minutes)…', '🚒 Planning', 10);
  }
  // Colonne Mail de l'effectif : seulement la synchro Google Agenda (pas de recalcul du planning).
  if (nom === ONGLET.EFFECTIF && e.range.getNumColumns() === 1) {
    const haut = sh.getRange(1, 1, Math.min(5, sh.getLastRow()), sh.getLastColumn()).getValues();
    const ent = haut.filter(function (r) { return r.map(function (x) { return String(x).trim(); }).indexOf('Nom') >= 0; })[0] || [];
    const entT = ent.map(function (x) { return String(x).trim(); });
    if ([entT.indexOf('Mail') + 1, entT.indexOf(COL_AGENDA) + 1].indexOf(e.range.getColumn()) >= 0) {
      programmerSynchro_();
      ss.toast('Noté : Google Agenda mis à jour d\'ici une minute.', '📅 Google Agenda', 6);
      return;
    }
    // Garde changée à la main (une case) : l'agent quitte le trinôme, le rôle et « prévenu » de son ancienne garde
    const cG = (entT.indexOf('Garde') >= 0 ? entT.indexOf('Garde') : entT.indexOf('Équipe')) + 1;
    if (cG && e.range.getColumn() === cG && e.range.getNumRows() === 1 && entT.indexOf(COL_TRINOME) >= 0 && e.oldValue !== undefined &&
        (gardeDe(e.oldValue) || nettoyer(e.oldValue)) !== (gardeDe(e.value) || nettoyer(e.value))) {
      const r = e.range.getRow();
      [[COL_TRINOME, ''], [COL_ROLE, ''], [COL_PREVENU, false]].forEach(function (x) {
        const c = entT.indexOf(x[0]) + 1;
        if (c && sh.getRange(r, c).getValue() !== x[1]) sh.getRange(r, c).setValue(x[1]);
      });
      ss.toast('Changement de garde : l\'agent est maintenant hors trinôme (colonne Trinôme vidée). Rôle et « prévenu » aussi remis à zéro.', '🚒 Planning', 8);
    }
  }
  // Paramètres, Gardes, Trinômes, Effectif, Calendrier modifiés à la main : tout est recalculé.
  if ([ONGLET.PARAM, ONGLET.GARDES, ONGLET.TRI, ONGLET.EFFECTIF, ONGLET.CAL].indexOf(nom) >= 0) generer(ss, null);
}

/**
 * Aide à la saisie d'une ligne de Remplacements (dans le tableur) :
 *  Garde déduite de la date · Créneaux du jour · Absent parmi les personnes de garde ·
 *  Remplacé par : compétence égale d'abord, puis les autres, puis les collègues de garde (échange).
 */
function listesIntelligentes(ss, ligne) {
  const sh = feuille(ss, ONGLET.REMP);
  const d = lireDonnees(ss);
  const v = sh.getRange(ligne, 1, 1, COL_REMP.remplacant).getValues()[0];
  const cle = cleDate(v[0], d.tz);
  if (!cle) return;
  let garde = gardeDe(v[1]) || gardeDeLibelle(v[0]);
  const duCal = d.calendrier.filter(function (x) { return x.cle === cle; });
  if (!garde && duCal.length === 1) { garde = duCal[0].garde; sh.getRange(ligne, COL_REMP.garde).setValue(garde); }
  if (!garde) return;
  const planning = construirePlanning(d);
  const duJour = planning.creneaux.filter(function (c) { return c.cle === cle && c.garde === garde; });
  if (!duJour.length) return;

  const possibles = [];
  duJour.forEach(function (c) {
    if (possibles.indexOf(LIB_TYPE[c.type]) < 0) possibles.push(LIB_TYPE[c.type]);
    if ((c.type === 'MATIN' || c.type === 'APREM') && possibles.indexOf('Jour') < 0) possibles.push('Jour');
  });
  const cellCreneau = sh.getRange(ligne, COL_REMP.creneau);
  cellCreneau.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(possibles, true).setAllowInvalid(false).build());
  let creneau = String(v[2] || '');
  if (possibles.length === 1 && creneau !== possibles[0]) { creneau = possibles[0]; cellCreneau.setValue(creneau); }
  if (!CRENEAU_SAISIE[creneau]) return;

  const cr = CRENEAU[CRENEAU_SAISIE[creneau]];
  const vises = duJour.filter(function (c) { return c.debut < cr.fin && cr.debut < c.fin; });
  const deGarde = [];
  vises.forEach(function (c) { c.positions.forEach(function (p) { if (deGarde.indexOf(p.titulaire) < 0) deGarde.push(p.titulaire); }); });
  sh.getRange(ligne, COL_REMP.absent).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(deGarde.filter(Boolean).sort().concat([STAGIAIRE_EN_PLUS, RENFORT, ISP_DISPO]), true).setAllowInvalid(true).build());

  const absentNom = String(v[3] || '');
  const cell = sh.getRange(ligne, COL_REMP.remplacant);
  const actifs = Object.keys(d.personnes).filter(function (k) { return d.personnes[k].disponible; });
  const pa = d.personnes[cleNom(absentNom)];
  if (absentNom === ISP_DISPO) {
    const isp = actifs.filter(function (k) { return estIsp_(d.personnes[k]); }).map(function (k) { return d.personnes[k]; })
      .sort(function (a, b) { return (a.garde === garde ? 0 : 1) - (b.garde === garde ? 0 : 1) || (a.nom < b.nom ? -1 : 1); }).map(function (p) { return p.nom; });
    if (isp.length) cell.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(isp, true).setAllowInvalid(false).build());
    return;
  }
  if (absentNom === STAGIAIRE_EN_PLUS || (pa && pa.stagiaire)) {
    const stag = actifs.filter(function (k) { return d.personnes[k].stagiaire && k !== cleNom(absentNom); })
      .map(function (k) { return d.personnes[k].nom; }).sort();
    if (stag.length) cell.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(stag, true).setAllowInvalid(false).build());
    return;
  }
  const pris = {}; deGarde.forEach(function (n) { pris[cleNom(n)] = true; });
  const egaux = [], autres = [];
  actifs.forEach(function (k) {
    const p = d.personnes[k];
    if (pris[k] || p.stagiaire || estIsp_(p)) return;
    const ok = pa && COMPETENCES.every(function (c) { return !pa.comps[c] || p.comps[c]; });
    (ok ? egaux : autres).push(p.nom);
  });
  egaux.sort(); autres.sort();
  const echanges = deGarde.filter(function (n) { return cleNom(n) !== cleNom(absentNom) && !(d.personnes[cleNom(n)] || {}).stagiaire; });
  const liste = egaux.concat(autres).concat(echanges);
  if (liste.length) cell.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(liste.slice(0, 450), true).setAllowInvalid(false).build());
  if (pa) cell.setNote(egaux.length ? 'Compétence égale (' + egaux.length + ') en haut de la liste.' : 'Aucun remplaçant de compétence égale dans « Effectif ».');
}

function genererTout() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  appliquerMouvementsDus(ss);
  generer(ss, null);
  ss.toast('Planning généré ✔', '🚒 Planning', 5);
}

function genererMoisActif() {
  const ss = SpreadsheetApp.getActive();
  const nom = ss.getActiveSheet().getName();
  const m = nom.match(/^(\S+) (\d{4})$/);
  if (!m || MOIS.indexOf(m[1]) < 0) { ss.toast('Placez-vous sur un onglet mensuel (ex. « Mars 2027 »).'); return; }
  generer(ss, [m[2] + '-' + pad2(MOIS.indexOf(m[1]) + 1)]);
  ss.toast(nom + ' mis à jour ✔', '🚒 Planning', 5);
}

// ======================= GÉNÉRATION ===============================

/** moisCibles : liste 'yyyy-mm' à régénérer, ou null pour tout. */
/**
 * Recalcul avec file d'attente : une demande qui arrive pendant un recalcul n'est jamais perdue
 * (plusieurs cases modifiées d'affilée, sur iPhone par exemple). Elle est notée, et le recalcul
 * en cours la traite en sortant ; s'il manque de temps, une reprise est programmée une minute après.
 */
const PROP_ATTENTE = 'RECALCUL_EN_ATTENTE';

// Verrous : le recalcul (long) prend le verrou du SCRIPT ; la file d'attente et les écritures de l'appli
// (courtes) prennent celui du DOCUMENT. Ainsi une déclaration dans l'appli n'attend jamais la fin d'un recalcul.
function noterAttente_(moisCibles, dejaVerrouille) {
  const props = PropertiesService.getScriptProperties();
  const verrou = dejaVerrouille ? null : LockService.getDocumentLock();
  if (verrou) verrou.tryLock(10000);
  try {
    const avant = props.getProperty(PROP_ATTENTE);
    let v;
    if (!moisCibles || avant === 'TOUT') v = 'TOUT';
    else {
      const l = avant ? JSON.parse(avant) : [];
      moisCibles.forEach(function (m) { if (l.indexOf(m) < 0) l.push(m); });
      v = JSON.stringify(l);
    }
    props.setProperty(PROP_ATTENTE, v);
  } finally { if (verrou) verrou.releaseLock(); }
}

function prendreAttente_() {
  const props = PropertiesService.getScriptProperties();
  const verrou = LockService.getDocumentLock();
  verrou.tryLock(10000);
  try {
    const v = props.getProperty(PROP_ATTENTE);
    if (!v) return undefined;
    props.deleteProperty(PROP_ATTENTE);
    return v === 'TOUT' ? null : JSON.parse(v);
  } finally { verrou.releaseLock(); }
}

/** Recalcul immédiat (menus, déclencheurs du tableur). */
function generer(ss, moisCibles) {
  noterAttente_(moisCibles);
  traiterAttente_(ss);
}

/** Traite la file d'attente des recalculs (un seul à la fois). */
function traiterAttente_(ss) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { programmerReprise_(); return; } // le recalcul en cours (ou la reprise) s'en chargera
  const debut = Date.now();
  try {
    let m;
    while ((m = prendreAttente_()) !== undefined) {
      genererSansVerrou(ss, m);
      if (Date.now() - debut > 240000 && PropertiesService.getScriptProperties().getProperty(PROP_ATTENTE)) { programmerReprise_(); break; }
    }
  } finally {
    lock.releaseLock();
  }
}

/**
 * Après une écriture faite depuis l'appli : ce que montre l'appli est à jour tout de suite (cache
 * invalidé, l'appli calcule depuis les données) ; les onglets dessinés (tableur principal et tableurs
 * des gardes) sont redessinés en arrière-plan, dans la minute. L'agent n'attend plus ce dessin.
 */
function demanderRecalcul_(moisCibles, dejaVerrouille) {
  invaliderCache_();
  noterAttente_(moisCibles, dejaVerrouille);
  programmerReprise_();
}

function programmerReprise_() {
  const deja = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'repriseRecalcul'; });
  if (!deja) ScriptApp.newTrigger('repriseRecalcul').timeBased().after(1000).create(); // part dans la minute
}

/** Déclencheur ponctuel : termine les recalculs restés en attente. */
function repriseRecalcul() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'repriseRecalcul') ScriptApp.deleteTrigger(t); });
  const id = PropertiesService.getScriptProperties().getProperty('SS_ID');
  const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive();
  if (PropertiesService.getScriptProperties().getProperty(PROP_ATTENTE)) traiterAttente_(ss);
}

const CASE_RECALCUL = '🔄 Recalculer tout maintenant';

/** Ajoute (une fois) la case à cocher de recalcul en bas de Paramètres, et y note l'heure du dernier recalcul. */
function caseRecalcul_(ss, tz) {
  const sh = ss.getSheetByName(ONGLET.PARAM);
  if (!sh) return;
  const a = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 1).getValues();
  let l = 0;
  a.forEach(function (r, i) { if (String(r[0]).trim() === CASE_RECALCUL) l = i + 1; });
  if (!l) {
    l = sh.getLastRow() + 2;
    sh.getRange(l, 1).setValue(CASE_RECALCUL).setFontWeight('bold').setBackground('#fff4d1');
    sh.getRange(l, 2).insertCheckboxes().setValue(false);
  }
  sh.getRange(l, 3).setValue('Coche la case : toute l\'année est recalculée (1 à 2 min), puis elle se décoche. Dernier recalcul : ' +
    Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy à HH:mm'));
}

function genererSansVerrou(ss, moisCibles) {
  if (!moisCibles) PropertiesService.getScriptProperties().setProperty('DERNIER_RECALCUL', String(Date.now()));
  const d = lireDonnees(ss);
  try { ecrireFeuilleTrinomes_(ss, d); } catch (e) { console.error('Historique des trinômes : ' + e); }
  const planning = construirePlanning(d);
  appliquerRemplacements(planning, d);
  evaluerCouverture(planning, d);
  const tousMois = [];
  planning.creneaux.forEach(function (c) { if (tousMois.indexOf(c.mois) < 0) tousMois.push(c.mois); });
  tousMois.sort();
  const cibles = moisCibles ? tousMois.filter(function (m) { return moisCibles.indexOf(m) >= 0; }) : tousMois;
  cibles.forEach(function (m) { dessinerMois(ss, planning, d, m); });
  ecrireStatutsRemplacements(ss, d);
  dessinerCompteurs(ss, planning, d);
  if (!moisCibles) { ecrireLibellesDates(ss); try { caseRecalcul_(ss, d.tz); } catch (e) { /* jamais bloquant */ } }
  invaliderCache_();
  majTableursGarde_(ss, d, planning, moisCibles);
  try { if (aDesAbonnesAgenda_()) programmerSynchro_(); } catch (e) { /* Google Agenda : jamais bloquant */ }
}

// ======================= TABLEURS PAR GARDE =======================
//
// Un tableur par garde, en lecture seule : ses mois de janvier à décembre + ses compteurs.
// Créé par le menu, mis à jour à chaque recalcul. Le tableur principal (toutes les gardes) reste au super admin.

function idFichier_(x) {
  const t = String(x || '').trim();
  const m = t.match(/\/d\/([A-Za-z0-9_-]{20,})/);
  return m ? m[1] : (/^[A-Za-z0-9_-]{20,}$/.test(t) ? t : '');
}

/** Données « vues d'une seule garde » : les autres gardes sont considérées inactives. */
function donneesGarde_(d, g) {
  const gardes = {};
  Object.keys(d.gardes).forEach(function (id) { gardes[id] = Object.assign({}, d.gardes[id], { active: id === g && d.gardes[id].active }); });
  return Object.assign({}, d, { gardes: gardes });
}

function majTableursGarde_(ss, d, planning, moisCibles) {
  const gardes = gardesActives(d).filter(function (g) { return d.gardes[g].fichier; });
  if (!gardes.length) return;
  const brut = feuille(ss, ONGLET.REMP).getDataRange().getValues();
  gardes.forEach(function (g) {
    try {
      const ssG = SpreadsheetApp.openById(d.gardes[g].fichier);
      dessinerRemplacementsGarde_(ssG, d, g, brut);
      dessinerTableurGarde_(ssG, d, planning, g, moisCibles);
    } catch (e) { console.error('Tableur de la garde ' + g + ' : ' + e); }
  });
}

function dessinerTableurGarde_(ssG, d, planning, g, moisCibles) {
  const annee = String(d.annee || planning.annee);
  const plan = { creneaux: planning.creneaux.filter(function (c) { return c.garde === g && c.mois.slice(0, 4) === annee; }), annee: planning.annee };
  const lesMois = [];
  plan.creneaux.forEach(function (c) { if (lesMois.indexOf(c.mois) < 0) lesMois.push(c.mois); });
  lesMois.sort();
  const cibles = moisCibles ? lesMois.filter(function (m) { return moisCibles.indexOf(m) >= 0; }) : lesMois;
  const dG = donneesGarde_(d, g);
  cibles.forEach(function (m) { dessinerMois(ssG, plan, dG, m); });
  dessinerCompteurs(ssG, plan, dG);
  if (!moisCibles) {
    // ordre : Lisez-moi, mois, Compteurs ; onglets de mois devenus vides supprimés
    const noms = lesMois.map(function (m) { return MOIS[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4); });
    ssG.getSheets().forEach(function (sh) {
      const n = sh.getName();
      if (/^\S+ \d{4}$/.test(n) && MOIS.indexOf(n.split(' ')[0]) >= 0 && noms.indexOf(n) < 0 && ssG.getSheets().length > 1) ssG.deleteSheet(sh);
    });
    [LISEZ_MOI].concat(noms).concat([ONGLET.REMP, ONGLET.CPT]).forEach(function (n, i) {
      const sh = ssG.getSheetByName(n);
      if (sh) { ssG.setActiveSheet(sh); ssG.moveActiveSheet(i + 1); }
    });
    const mois = ssG.getSheetByName(noms.filter(function (n, i) { return lesMois[i] >= Utilities.formatDate(new Date(), d.tz, 'yyyy-MM'); })[0] || noms[0]);
    if (mois) ssG.setActiveSheet(mois);
  }
}

const LISEZ_MOI = 'ℹ️ Lisez-moi';

/**
 * Onglet « Remplacements » du tableur de la garde : uniquement ses lignes, triées par date,
 * le passé grisé, avec un filtre. Lecture seule : on déclare dans l'appli.
 */
function dessinerRemplacementsGarde_(ssG, d, g, brut) {
  let sh = ssG.getSheetByName(ONGLET.REMP);
  if (!sh) sh = ssG.insertSheet(ONGLET.REMP, ssG.getSheets().length);
  try { if (sh.getFilter()) sh.getFilter().remove(); } catch (e) { /* pas de filtre */ }
  sh.clear();
  const ent = ['Date', 'Créneau', 'Absent', 'Remplacé par', 'Horaires', 'Commentaire', 'Vérification', 'Déclaré par', 'Renfort'];
  const auj = Utilities.formatDate(new Date(), d.tz, 'yyyy-MM-dd');
  const lignes = d.remplacements.filter(function (r) { return r.garde === g && r.cle; })
    .sort(function (a, b) { return a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : a.ligne - b.ligne; });
  const v = lignes.map(function (r) {
    const x = brut[r.ligne - 1] || [];
    const hor = r.de !== null && r.de !== undefined && r.a !== null && r.a !== undefined ? hh(r.de) + "–" + hh(r.a) : '';
    return [dateMidi(r.cle), String(x[COL_REMP.creneau - 1] || ''), r.renfort ? '➕ Renfort' : String(x[COL_REMP.absent - 1] || ''),
      r.remplacant || '', hor, String(x[COL_REMP.commentaire - 1] || ''), r.statut.join(' · '), r.par || '', r.renfort ? (r.validation || 'En attente') : ''];
  });
  sh.getRange(1, 1, 1, ent.length).setValues([ent]).setFontWeight('bold').setBackground(d.gardes[g].couleur).setFontColor('#ffffff')
    .setHorizontalAlignment('center');
  sh.setFrozenRows(1);
  [100, 110, 190, 190, 95, 240, 300, 150, 95].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  if (!v.length) { sh.getRange(2, 1).setValue('Aucun remplacement déclaré pour la garde ' + g + '.').setFontStyle('italic'); return; }
  sh.getRange(2, 1, v.length, ent.length).setValues(v);
  sh.getRange(2, 1, v.length, 1).setNumberFormat('ddd dd/MM/yyyy');
  const fc = lignes.map(function (r) { return [r.cle < auj ? '#9aa0a6' : '#202124']; });
  sh.getRange(2, 1, v.length, ent.length).setFontColors(fc.map(function (c) { return Array(ent.length).fill(c[0]); }));
  sh.getRange(2, 7, v.length, 1).setBackgrounds(lignes.map(function (r) {
    const t = r.statut.join(' '); return [/⛔/.test(t) ? COULEUR.ko : /⚠|⏳/.test(t) ? COULEUR.moyen : /✅|➕|🔄/.test(t) ? COULEUR.ok : null];
  }));
  sh.getRange(1, 1, v.length + 1, ent.length).createFilter();
  sh.getRange(2, 6, v.length, 2).setWrap(true);
  const proch = lignes.findIndex(function (r) { return r.cle >= auj; });
  if (proch > 0) sh.getRange(proch + 2, 1, 1, ent.length).setBorder(true, null, null, null, null, null, '#1a73e8', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
}

/** Menu : crée les tableurs des gardes actives qui n'en ont pas, puis les remplit. */
function creerTableursGarde() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  const d = lireDonnees(ss);
  const sh = feuille(ss, ONGLET.GARDES);
  const crees = [];
  let dossier = null;
  try { const it = DriveApp.getFileById(ss.getId()).getParents(); if (it.hasNext()) dossier = it.next(); } catch (e) { /* dossier racine */ }
  gardesActives(d).forEach(function (g) {
    if (d.gardes[g].fichier) return;
    const ssG = SpreadsheetApp.create('Planning Garde ' + g + ' · ' + d.centre + ' ' + (d.annee || ''));
    const f = DriveApp.getFileById(ssG.getId());
    if (dossier) f.moveTo(dossier);
    if (d.partageLien) f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const lm = ssG.getSheets()[0].setName(LISEZ_MOI);
    lm.getRange(1, 1, 5, 1).setValues([
      ['Planning de la garde ' + g + ' · ' + d.centre],
      ['Ce tableur est en lecture seule et se met à jour tout seul (remplacements, renforts, trinômes).'],
      ['Une absence, un échange, un renfort, une disponibilité ISP : passe par l\'appli, avec ton lien personnel.'],
      ['Un onglet par mois, de janvier à décembre, l\'onglet « Remplacements » (ceux de la garde uniquement, filtrables) et « Compteurs ».'],
      ['Ne partage pas ce lien en dehors de la garde.'],
    ]).setWrap(true).setFontSize(12);
    lm.getRange(1, 1).setFontWeight('bold').setFontSize(15).setBackground(d.gardes[g].couleur).setFontColor('#ffffff');
    lm.setColumnWidth(1, 620);
    sh.getRange(d.gardes[g].ligne, 14).setValue(ssG.getUrl());
    d.gardes[g].fichier = ssG.getId();
    crees.push('Garde ' + g);
  });
  const planning = construirePlanning(d);
  appliquerRemplacements(planning, d);
  evaluerCouverture(planning, d);
  majTableursGarde_(ss, d, planning, null);
  ss.toast((crees.length ? 'Créés : ' + crees.join(', ') + '. ' : '') + 'Tableurs des gardes à jour ✔ (liens dans l\'onglet Gardes).', '🚒 Planning', 10);
}

/** Mois du jour et suivant (mise à jour rapide après une modification depuis l'appli). */
function moisProches(d) {
  const k = Utilities.formatDate(new Date(), d.tz, 'yyyy-MM-dd');
  return [k.slice(0, 7), ajouterJours(k.slice(0, 7) + '-01', 32).slice(0, 7)];
}

// ----------------------- Lecture des onglets ----------------------

/** Valeurs brutes des onglets de saisie (une lecture par onglet). */
function lireBrut_(ss) {
  const v = function (nom, requis) {
    const sh = requis ? feuille(ss, nom) : ss.getSheetByName(nom);
    return sh ? sh.getDataRange().getValues() : null;
  };
  return { tz: ss.getSpreadsheetTimeZone(), param: v(ONGLET.PARAM, true), gardes: v(ONGLET.GARDES, true), tri: v(ONGLET.TRI, true),
    effectif: v(ONGLET.EFFECTIF, true), cal: v(ONGLET.CAL, true), remp: v(ONGLET.REMP, true), indispo: v(ONGLET.INDISPO), mvt: v(ONGLET.MVT) };
}

// ---- Cache de lecture pour l'appli : évite de relire 8 onglets à chaque écran ----
// Invalidé à chaque écriture (appli, modification du tableur, recalcul) ; 10 min au plus sinon.
const CACHE_DUREE = 600, CACHE_MORCEAU = 30000;

function invaliderCache_() {
  try { CacheService.getScriptCache().put('BRUT_V', Utilities.getUuid().slice(0, 8), CACHE_DUREE); } catch (e) { /* jamais bloquant */ }
}

function brutEnCache_(ss) {
  let cache = null, version = null;
  try {
    cache = CacheService.getScriptCache();
    version = cache.get('BRUT_V');
    if (!version) { version = Utilities.getUuid().slice(0, 8); cache.put('BRUT_V', version, CACHE_DUREE); }
    const n = Number(cache.get('BRUT_' + version + '_N') || 0);
    if (n) {
      const cles = [];
      for (let i = 0; i < n; i++) cles.push('BRUT_' + version + '_' + i);
      const m = cache.getAll(cles);
      if (cles.every(function (k) { return typeof m[k] === 'string'; })) {
        return JSON.parse(cles.map(function (k) { return m[k]; }).join(''), function (k, x) {
          return x && typeof x === 'object' && x.$d !== undefined ? new Date(x.$d) : x;
        });
      }
    }
  } catch (e) { cache = null; }
  const brut = lireBrut_(ss);
  if (cache) {
    try {
      const txt = JSON.stringify(brut, function (k, x) { const o = this[k]; return o instanceof Date ? { $d: o.getTime() } : x; });
      const morceaux = {};
      let n = 0;
      for (let i = 0; i < txt.length; i += CACHE_MORCEAU) morceaux['BRUT_' + version + '_' + (n++)] = txt.slice(i, i + CACHE_MORCEAU);
      cache.putAll(morceaux, CACHE_DUREE);
      cache.put('BRUT_' + version + '_N', String(n), CACHE_DUREE);
    } catch (e) { /* trop gros ou cache indisponible : on relira le classeur */ }
  }
  return brut;
}

/** depuisCache : lecture via le cache (appli) ; sinon lecture directe du classeur (recalculs). */
function lireDonnees(ss, depuisCache) {
  const b = depuisCache ? brutEnCache_(ss) : lireBrut_(ss);
  const tz = b.tz;
  const d = { tz: tz };

  // Paramètres : colonne A = clé, colonne B = valeur
  const kv = {};
  b.param.forEach(function (r) { if (r[0]) kv[String(r[0]).trim()] = r[1]; });
  const val = function (k) { return kv[k] === undefined ? '' : nettoyer(kv[k]); };
  d.centre = val('Centre') || 'CIS Pont-de-Veyle';
  d.annee = Number(val('Année')) || null;
  // Un ou plusieurs super admins (noms séparés par des virgules), idem pour leurs e-mails
  d.superAdmins = String(val('Super admin') || '').split(/\s*[,;\n]\s*/).map(nettoyer).filter(String);
  d.superAdmin = d.superAdmins[0] || '';
  // vide = l'adresse des super admins dans Effectif › Mail (complété plus bas)
  d.emailsSuperAdmin = String(val('E-mail du super admin') || '').split(/[\s,;]+/).filter(function (x) { return /@/.test(x); });
  d.copieSuperAdmin = /^(oui|true|vrai|x)$/i.test(val('Copie de toutes les notifications au super admin'));
  d.urlAppli = val('Adresse de l\'appli');
  d.urlAccueil = val('Adresse de la page d\'accueil');
  d.partageLien = !/^(non|false|faux)$/i.test(val('Tableurs de garde lisibles par lien'));

  // Gardes
  d.gardes = {};
  const g = b.gardes;
  const t = function (x, def) { const i = ['T1', 'T2', 'T3'].indexOf(String(x || '').trim().toUpperCase()); return i < 0 ? def : i; };
  for (let i = 1; i < g.length; i++) {
    const id = gardeDe(g[i][0]);
    if (!id) continue;
    d.gardes[id] = {
      id: id, ligne: i + 1, active: g[i][1] === true || /^(oui|x|vrai)$/i.test(String(g[i][1])),
      couleur: /^#[0-9a-f]{6}$/i.test(String(g[i][2]).trim()) ? String(g[i][2]).trim() : COULEURS_GARDE[id],
      chef: nettoyer(g[i][3]), adjoint: nettoyer(g[i][4]), stagiaireDefaut: nettoyer(g[i][5]),
      p1Fixe: { 2: t(g[i][6], 1), 3: t(g[i][7], 2), 4: t(g[i][8], 0) }, p1Lundi: t(g[i][9], 0), p1Weekend: t(g[i][10], 0),
      // noms de l'effectif (adresse prise dans Effectif › Mail) ou adresses e-mail
      prevenus: String(g[i][11] || '').split(/\s*[,;\n]\s*/).map(nettoyer).filter(String), notifications: [],
      jusquau: cleDate(g[i][12], tz) || '', // vide = toute l'année
      fichier: idFichier_(g[i][13]), // tableur de la garde (lecture seule), créé par le menu
    };
  }
  GARDES_IDS.forEach(function (id) {
    if (!d.gardes[id]) d.gardes[id] = { id: id, active: false, couleur: COULEURS_GARDE[id], chef: '', adjoint: '', stagiaireDefaut: '',
      p1Fixe: { 2: 1, 3: 2, 4: 0 }, p1Lundi: 0, p1Weekend: 0, prevenus: [], notifications: [] };
  });

  // Trinômes (versions datées : une version s'applique à partir de sa date)
  d.trinomes = {};
  const tr = b.tri;
  for (let i = 1; i < tr.length; i++) {
    const id = gardeDe(tr[i][0]);
    const slot = ['T1', 'T2', 'T3'].indexOf(String(tr[i][2]).trim().toUpperCase());
    if (!id || slot < 0) continue;
    const depuis = cleDate(tr[i][1], tz) || '0000-00-00';
    const vs = d.trinomes[id] = d.trinomes[id] || [];
    let v = vs.filter(function (x) { return x.depuis === depuis; })[0];
    if (!v) { v = { depuis: depuis, liste: [0, 1, 2].map(function (k) { return { id: 'T' + (k + 1), nom: 'T' + (k + 1), membres: [], lignes: [] }; }) }; vs.push(v); }
    v.liste[slot] = { id: 'T' + (slot + 1), nom: nettoyer(tr[i][3]) || 'T' + (slot + 1),
      membres: tr[i].slice(4, 7).map(nettoyer).filter(String), ligne: i + 1 };
  }
  Object.keys(d.trinomes).forEach(function (id) { d.trinomes[id].sort(function (a, b) { return a.depuis < b.depuis ? -1 : 1; }); });

  // Effectif : Garde | Grade | Nom | Permis | Fonction | Stagiaire | cases | Remarque
  const e = b.effectif;
  let h = 0;
  while (h < e.length && e[h].map(function (x) { return String(x).trim(); }).indexOf('Nom') < 0) h++;
  const ent = (e[h] || []).map(function (x) { return String(x).trim(); });
  const col = function (n) { const i = ent.indexOf(n); return i < 0 && ANCIENS_TITRES[n] ? ent.indexOf(ANCIENS_TITRES[n]) : i; };
  d.colEffectif = {};
  ent.forEach(function (n, j) { if (n) d.colEffectif[n] = j + 1; });
  Object.keys(ANCIENS_TITRES).forEach(function (n) { if (!d.colEffectif[n] && d.colEffectif[ANCIENS_TITRES[n]]) d.colEffectif[n] = d.colEffectif[ANCIENS_TITRES[n]]; });
  const cNom = col('Nom'), cGarde = col('Garde') >= 0 ? col('Garde') : col('Équipe');
  const cPermis = col('Permis'), cFonc = col('Fonction'), cStag = col('Stagiaire'), cGrade = col('Grade'), cRem = col('Remarque'), cMail = col('Mail'), cAgenda = col(COL_AGENDA);
  const cTri = col(COL_TRINOME), cRole = col(COL_ROLE), cPrev = col(COL_PREVENU);
  const suiviEquipiers = EQUIPIERS.some(function (c) { return col(c) >= 0; });
  d.equipiersSuivis = suiviEquipiers;
  d.modeEffectif = cTri >= 0;        // trinômes calculés depuis Effectif (+ Mouvements)
  d.rolesEffectif = cRole >= 0;      // chef / adjoint / stagiaire de garde dans Effectif
  d.prevenusEffectif = cPrev >= 0;   // prévenus des absences dans Effectif
  d.personnes = {};
  for (let i = h + 1; i < e.length; i++) {
    const nom = nettoyer(e[i][cNom]);
    if (!nom) continue;
    const comps = {};
    let renseigne = false;
    const fonction = cFonc >= 0 ? nettoyer(e[i][cFonc]) : '';
    const permis = cPermis >= 0 ? nettoyer(e[i][cPermis]) : '';
    COMPETENCES.forEach(function (c) { const j = col(c); if (j >= 0 && e[i][j] === true) { comps[c] = true; renseigne = true; } });
    if (fonction || permis) renseigne = true;
    // Avant l'ajout des cases (CA SR, équipiers) : CA SR d'après le code Fonction ; tout le monde équipier
    if (col('CA SR') < 0 && compsDesCodes(fonction, permis)['CA SR']) comps['CA SR'] = true;
    if (!suiviEquipiers) EQUIPIERS.forEach(function (c) { comps[c] = true; });
    if (col('Équipier SR') < 0 && comps['Équipier OD']) comps['Équipier SR'] = true; // avant la case « Équipier SR » : comme VTU
    const garde = cGarde >= 0 ? (gardeDe(e[i][cGarde]) || nettoyer(e[i][cGarde])) : '';
    d.personnes[cleNom(nom)] = {
      nom: nom, garde: garde, grade: cGrade >= 0 ? nettoyer(e[i][cGrade]) : '', fonction: fonction, permis: permis,
      comps: fermeture(comps), renseigne: renseigne, ligne: i + 1, remarque: cRem >= 0 ? nettoyer(e[i][cRem]) : '',
      stagiaire: cStag >= 0 && e[i][cStag] === true,
      mail: cMail >= 0 ? String(e[i][cMail] || '').trim().toLowerCase() : '',
      agenda: cAgenda >= 0 && e[i][cAgenda] === true,
      trinome: cTri >= 0 ? trinomeCode_(e[i][cTri]) : '', role: cRole >= 0 ? roleCode_(e[i][cRole]) : '', prevenu: cPrev >= 0 && e[i][cPrev] === true,
      disponible: !/^(parti|en disponibilit)/i.test(garde),
    };
  }

  // Chef, adjoint, stagiaire de garde et prévenus : colonnes de l'effectif (sinon onglet Gardes)
  const parLigne = Object.keys(d.personnes).map(function (k) { return d.personnes[k]; }).sort(function (a, b) { return a.ligne - b.ligne; });
  if (d.rolesEffectif) {
    GARDES_IDS.forEach(function (id) { d.gardes[id].chef = ''; d.gardes[id].adjoint = ''; d.gardes[id].stagiaireDefaut = ''; });
    parLigne.forEach(function (p) {
      if (!/^[1-4]$/.test(p.garde) || !p.role || p.role === ROLES[3]) return;
      const G = d.gardes[p.garde], champ = p.role === ROLES[0] ? 'chef' : p.role === ROLES[1] ? 'adjoint' : 'stagiaireDefaut';
      if (!G[champ]) G[champ] = p.nom;
    });
  }
  // ISP de garde : sur toutes les gardes de sa garde par défaut, il se retire quand il n'est pas là
  d.ispDefaut = d.rolesEffectif ? parLigne.filter(function (p) { return p.role === ROLES[3] && estIsp_(p) && p.disponible; }) : [];
  if (d.prevenusEffectif) {
    GARDES_IDS.forEach(function (id) {
      d.gardes[id].prevenus = parLigne.filter(function (p) { return p.prevenu && p.garde === id; }).map(function (p) { return p.nom; });
    });
  }

  // Adresses : une seule source, Effectif › Mail
  GARDES_IDS.forEach(function (id) {
    const G = d.gardes[id];
    G.sansMail = [];
    G.prevenus.forEach(function (x) {
      let m = '';
      if (/@/.test(x)) m = x.toLowerCase();
      else { const p = personneParNom(d, x); m = p && EMAIL_RE.test(p.mail) ? p.mail : ''; if (!m) G.sansMail.push(x); }
      if (m && G.notifications.indexOf(m) < 0) G.notifications.push(m);
    });
  });
  if (!d.emailsSuperAdmin.length) d.superAdmins.forEach(function (n) { const p = personneParNom(d, n); if (p && EMAIL_RE.test(p.mail)) d.emailsSuperAdmin.push(p.mail); });
  d.emailSuperAdmin = d.emailsSuperAdmin.join(',');

  // Calendrier : Date | Garde | Jour | Férié | Note
  const c = b.cal;
  d.calendrier = [];
  for (let i = 1; i < c.length; i++) {
    const k = cleDate(c[i][0], tz), id = gardeDe(c[i][1]);
    if (k && id) d.calendrier.push({ cle: k, garde: id, ferie: String(c[i][3] || '').trim(), note: String(c[i][4] || '') });
  }
  d.calendrier.sort(function (a, b) { return a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : 0; });

  // Remplacements
  const r = b.remp;
  d.remplacements = [];
  for (let i = 1; i < r.length; i++) {
    const k = cleDate(r[i][0], tz);
    if (!r[i][0] && !r[i][3] && !r[i][4]) continue;
    let garde = gardeDe(r[i][1]) || gardeDeLibelle(r[i][0]);
    if (!garde && k) {
      const gs = d.calendrier.filter(function (x) { return x.cle === k; });
      if (gs.length === 1) garde = gs[0].garde;
    }
    d.remplacements.push({
      ligne: i + 1, cle: k, garde: garde, creneau: CRENEAU_SAISIE[String(r[i][2]).trim()] || null,
      titulaire: [STAGIAIRE_EN_PLUS, RENFORT, ISP_DISPO].indexOf(nettoyer(r[i][3])) >= 0 ? '' : nettoyer(r[i][3]), remplacant: nettoyer(r[i][4]),
      renfort: nettoyer(r[i][3]) === RENFORT, isp: nettoyer(r[i][3]) === ISP_DISPO, validation: /^valid/i.test(String(r[i][10] || '').trim()) ? 'Validé' : /^refus/i.test(String(r[i][10] || '').trim()) ? 'Refusé' : '',
      de: heure(r[i][5], tz), a: heure(r[i][6], tz), par: nettoyer(r[i][9]), statut: [],
      echange: (String(r[i][7] || '').match(/🔁 échange week-end #(\w+)/) || [])[1] || '',
    });
  }

  // Mouvements planifiés
  // Indisponibilités (arrêt, blessure… : le motif n'est pas noté)
  d.indispos = [];
  if (b.indispo) {
    const v = b.indispo;
    for (let i = 1; i < v.length; i++) {
      const du = cleDate(v[i][2], tz), au = cleDate(v[i][3], tz) || du;
      if (v[i][0] && du) d.indispos.push({ ligne: i + 1, agent: nettoyer(v[i][0]), garde: String(v[i][1] || ''), du: du, au: au, par: nettoyer(v[i][4]) });
    }
  }

  d.mouvements = [];
  if (b.mvt) {
    const m = b.mvt;
    for (let i = 1; i < m.length; i++) {
      if (!m[i][1]) continue;
      d.mouvements.push({ ligne: i + 1, cle: cleDate(m[i][0], tz), agent: nettoyer(m[i][1]), champ: nettoyer(m[i][2]),
        valeur: nettoyer(m[i][3]), par: nettoyer(m[i][4]), applique: !!m[i][6] });
    }
  }
  if (d.modeEffectif) { d.trinomesFeuille = d.trinomes; d.trinomes = genererTrinomes_(d); }
  return d;
}

// ----------------------- Trinômes calculés depuis l'effectif ------
//
// Effectif › Trinôme (T1, T2, T3 ; vide = hors trinôme, donc DISPO) donne la composition d'aujourd'hui.
// Les changements datés (Mouvements « Garde » ou « Trinôme ») donnent les compositions à venir.
// Les compositions passées restent dans l'onglet Trinômes (masqué), qui sert d'historique :
// on ne recalcule jamais le passé.

/** Versions datées des trinômes de chaque garde. */
/** Date à partir de laquelle les trinômes sont calculés : aujourd'hui, ou le 1er janvier de l'année du planning s'il est à venir. */
function baseTrinomes_(d) {
  const auj = Utilities.formatDate(new Date(), d.tz, 'yyyy-MM-dd');
  const debutAnnee = (d.annee || Number(auj.slice(0, 4))) + '-01-01';
  return auj > debutAnnee ? auj : debutAnnee;
}

function genererTrinomes_(d) {
  const base = baseTrinomes_(d);
  const feuilleT = d.trinomesFeuille || {};
  const etat = {};
  Object.keys(d.personnes).forEach(function (k) { const p = d.personnes[k]; etat[k] = { garde: p.garde, trinome: p.trinome, p: p }; });
  const mvts = (d.mouvements || []).filter(function (m) {
    return !m.applique && m.cle && (m.champ === 'Garde' || m.champ === 'Trinôme') && etat[cleNom(m.agent)];
  }).sort(function (a, b) { return a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : (a.champ === 'Garde' ? 0 : 1) - (b.champ === 'Garde' ? 0 : 1); });
  const appliquer = function (m) {
    const e = etat[cleNom(m.agent)];
    if (m.champ === 'Garde') {
      e.garde = gardeDe(m.valeur) || nettoyer(m.valeur);
      // changement de garde sans trinôme précisé le même jour : hors trinôme dans sa nouvelle garde
      if (!mvts.some(function (x) { return x.champ === 'Trinôme' && x.cle === m.cle && cleNom(x.agent) === cleNom(m.agent); })) e.trinome = '';
    } else e.trinome = trinomeCode_(m.valeur);
  };
  const rang = function (p) {
    const c = p.comps || {};
    return (c['CA TE'] ? 0 : c['CA VSAV'] || c['CA EPC'] ? 1 : c['Chef d\'équipe'] ? 2 : 3) * 1000 + (p.ligne || 0);
  };
  const versionFeuille = function (g, x) { let v = null; (feuilleT[g] || []).forEach(function (y) { if (y.depuis <= x) v = y; }); return v; };
  const compo = function (g, x, precedente) {
    const ref = versionFeuille(g, x) || precedente;
    return [0, 1, 2].map(function (i) {
      const id = 'T' + (i + 1);
      const membres = Object.keys(etat).filter(function (k) { return etat[k].garde === g && etat[k].trinome === id; }).map(function (k) { return etat[k].p; });
      const avant = ref && ref.liste[i] ? ref.liste[i] : null;
      const ordreAvant = avant ? avant.membres.map(cleNom) : [];
      const garde1 = avant && avant.membres.length && membres.some(function (p) { return cleNom(p.nom) === ordreAvant[0]; });
      membres.sort(function (a, b) {
        const ia = ordreAvant.indexOf(cleNom(a.nom)), ib = ordreAvant.indexOf(cleNom(b.nom));
        if (garde1 && (ia >= 0 || ib >= 0)) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || rang(a) - rang(b);
        return rang(a) - rang(b);
      });
      const noms = membres.map(function (p) { return p.nom; });
      const nom = avant && avant.nom && (avant.membres.length ? noms.length && cleNom(avant.membres[0]) === cleNom(noms[0]) : !noms.length) ? avant.nom
        : noms.length ? 'Trinôme ' + (noms[0].split(' ').filter(function (w) { return w !== w.toUpperCase(); }).join(' ') || nomCourt(noms[0])) : id;
      return { id: id, nom: nom, membres: noms };
    });
  };
  const meme = function (a, b) { return JSON.stringify(a.map(function (t) { return [t.nom, t.membres]; })) === JSON.stringify(b.map(function (t) { return [t.nom, t.membres]; })); };
  const out = {};
  GARDES_IDS.forEach(function (g) { out[g] = (feuilleT[g] || []).filter(function (v) { return v.depuis < base; }); });
  mvts.filter(function (m) { return m.cle <= base; }).forEach(appliquer);
  const dates = [base];
  mvts.forEach(function (m) { if (m.cle > base && dates.indexOf(m.cle) < 0) dates.push(m.cle); });
  // versions à venir de l'onglet (nom affiché ou ordre choisi dans l'appli à partir d'une date)
  GARDES_IDS.forEach(function (g) { (feuilleT[g] || []).forEach(function (v) { if (v.depuis > base && dates.indexOf(v.depuis) < 0) dates.push(v.depuis); }); });
  dates.sort();
  dates.forEach(function (x) {
    if (x > base) mvts.filter(function (m) { return m.cle === x; }).forEach(appliquer);
    GARDES_IDS.forEach(function (g) {
      const vs = out[g], prec = vs[vs.length - 1] || null;
      const liste = compo(g, x, prec);
      const vide = liste.every(function (t) { return !t.membres.length; });
      if (prec ? !meme(prec.liste, liste) : !vide) vs.push({ depuis: x, liste: liste });
    });
  });
  GARDES_IDS.forEach(function (g) { if (!out[g].length) delete out[g]; });
  return out;
}

/** Recopie les trinômes calculés dans l'onglet Trinômes (historique), s'ils ont changé. */
function ecrireFeuilleTrinomes_(ss, d) {
  if (!d.modeEffectif) return false;
  const lignes = [];
  GARDES_IDS.forEach(function (g) {
    (d.trinomes[g] || []).forEach(function (v) {
      v.liste.forEach(function (t, i) { lignes.push([g, dateMidi(v.depuis), 'T' + (i + 1), t.nom, t.membres[0] || '', t.membres[1] || '', t.membres[2] || '']); });
    });
  });
  const sh = feuille(ss, ONGLET.TRI);
  const cle = function (r) { return [gardeDe(r[0]), cleDate(r[1], d.tz), r[2], nettoyer(r[3]), nettoyer(r[4]), nettoyer(r[5]), nettoyer(r[6])].join('|'); };
  const avant = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, ENTETE_TRI.length).getValues().filter(function (r) { return r[0] !== ''; }) : [];
  if (avant.map(cle).join('\n') === lignes.map(cle).join('\n')) return false;
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, ENTETE_TRI.length).clearContent();
  if (lignes.length) sh.getRange(2, 1, lignes.length, ENTETE_TRI.length).setValues(lignes);
  invaliderCache_();
  return true;
}

/** L'agent est-il déclaré indisponible ce jour-là ? */
function indisponible_(d, nom, cle) {
  const k = cleNom(nom);
  return (d.indispos || []).some(function (x) { return cleNom(x.agent) === k && x.du <= cle && cle <= x.au; });
}

/** « 2 », 2, « Garde 2 », « G2 » -> '2' ; sinon ''. */
function gardeDe(x) {
  const m = String(x === null || x === undefined ? '' : x).trim().match(/^(?:garde\s*|g\s*|équipe\s*|equipe\s*)?([1-4])(?:\.0)?$/i);
  return m ? m[1] : '';
}
/** « 🌙 Mar. 26/01/2027 · nuit · G2 » -> '2' */
function gardeDeLibelle(x) { const m = String(x || '').match(/·\s*G([1-4])\s*$/); return m ? m[1] : ''; }

/** Trinômes d'une garde valables à une date. */
function trinomesAu(d, g, cle) {
  const vs = d.trinomes[g] || [];
  let v = null;
  vs.forEach(function (x) { if (x.depuis <= cle) v = x; });
  return (v || vs[0] || { liste: [] }).liste;
}

/** Gardes dont le planning est calculé : actives, avec des trinômes et des dates. */
function gardesActives(d) {
  return GARDES_IDS.filter(function (id) {
    return d.gardes[id].active && (d.trinomes[id] || []).length && d.calendrier.some(function (x) { return x.garde === id; });
  });
}

// ----------------------- Rotation des trinômes --------------------

function construirePlanning(d) {
  let creneaux = [];
  let annee = d.annee;
  gardesActives(d).forEach(function (g) {
    const p = construirePlanningGarde(d, g);
    annee = annee || p.annee;
    creneaux = creneaux.concat(p.creneaux);
  });
  creneaux.sort(function (x, y) { return x.cle < y.cle ? -1 : x.cle > y.cle ? 1 : x.garde < y.garde ? -1 : x.garde > y.garde ? 1 : x.debut - y.debut; });
  return { creneaux: creneaux, annee: annee };
}

/**
 * Règles (par garde) :
 *  - nuits de semaine : P1 fixe le mardi / mercredi / jeudi, le lundi tourne ;
 *  - week-end : chaque trinôme fait 1 nuit en P1, 1 en P2, 1 en P3, l'ordre décale d'un cran à chaque week-end ;
 *  - postes : samedi jour / dimanche matin / dimanche après-midi (le P1 du samedi soir est posté le dimanche après-midi) ;
 *  - férié de semaine : rattaché au week-end le plus proche, chacun fait 12h postées (samedi / dimanche / férié) ;
 *  - vendredi férié : garde postée de jour en plus, par le trinôme P3 de la nuit.
 */
function construirePlanningGarde(d, g) {
  const G = d.gardes[g];
  const cal = d.calendrier.filter(function (x) { return x.garde === g && (!G.jusquau || x.cle <= G.jusquau); });
  const dates = {};
  cal.forEach(function (x) { dates[x.cle] = x; });
  const annee = d.annee || Number(cal[0].cle.slice(0, 4));

  // 1. Week-ends (vendredi, samedi, dimanche)
  const weekends = [];
  const parVendredi = {};
  cal.forEach(function (x) {
    const j = jourSemaine(x.cle);
    if (j === 5 || j === 6 || j === 0) {
      const ven = ajouterJours(x.cle, -((j + 2) % 7));
      if (!parVendredi[ven]) { parVendredi[ven] = { vendredi: ven, jours: [], feries: [] }; weekends.push(parVendredi[ven]); }
      parVendredi[ven].jours.push(x.cle);
    }
  });
  weekends.sort(function (a, b) { return a.vendredi < b.vendredi ? -1 : 1; });

  // 2. Fériés de semaine rattachés au week-end le plus proche
  cal.forEach(function (x) {
    const j = jourSemaine(x.cle);
    if (x.ferie && j >= 1 && j <= 4 && weekends.length) {
      let best = null, ecart = 1e9;
      weekends.forEach(function (w) {
        const e = Math.abs(ecartJours(w.vendredi, x.cle) - 1);
        if (e < ecart || (e === ecart && w.vendredi < x.cle)) { ecart = e; best = w; }
      });
      if (best && ecart <= 14) best.feries.push(x.cle);
    }
  });

  const creneaux = [];
  const nuitP1 = {};
  const ajouter = function (cle, type, extra) {
    const c = { cle: cle, garde: g, type: type, debut: CRENEAU[type].debut, fin: CRENEAU[type].fin,
      ferie: dates[cle] ? dates[cle].ferie : '', poste: null, ordre: null, weekend: false, mois: cle.slice(0, 7) };
    Object.keys(extra || {}).forEach(function (k) { c[k] = extra[k]; });
    creneaux.push(c);
    return c;
  };

  // 3. Week-ends
  weekends.forEach(function (w, k) {
    const a = (G.p1Weekend + k) % 3, b = (a + 1) % 3, cc = (a + 2) % 3;
    const ven = w.vendredi, sam = ajouterJours(ven, 1), dim = ajouterJours(ven, 2);
    let mois = w.jours[w.jours.length - 1].slice(0, 7);
    if (Number(mois.slice(0, 4)) > annee) mois = w.jours[0].slice(0, 7);
    if (Number(mois.slice(0, 4)) > annee) return;
    const ordres = {}; ordres[ven] = [a, b, cc]; ordres[sam] = [cc, a, b]; ordres[dim] = [b, cc, a];
    const has = function (x) { return w.jours.indexOf(x) >= 0; };
    const ext = { weekend: true, mois: mois, wkIndex: k, vendredi: ven };

    const jour = function (cle, type, poste) {
      const autres = [0, 1, 2].filter(function (t) { return t !== poste; });
      const p1Soir = ordres[cle] ? ordres[cle][0] : nuitP1Prevue(G, cle);
      if (autres.indexOf(p1Soir) === 1) autres.reverse();
      const c = ajouter(cle, type, ext); c.poste = poste; c.ordre = [autres[0], autres[1], null];
      return c;
    };
    const nuit = function (cle) {
      const c = ajouter(cle, 'NUIT', ext); c.ordre = ordres[cle].slice(); nuitP1[cle] = c.ordre[0];
    };

    if (has(ven)) {
      if (dates[ven] && dates[ven].ferie) jour(ven, 'JOUR', cc).vendrediFerie = true; // vendredi férié : journée postée
      nuit(ven);
    }
    const feries = w.feries.slice().sort();
    if (!feries.length) {
      if (has(sam)) { jour(sam, 'JOUR', b); nuit(sam); }
      if (has(dim)) { jour(dim, 'MATIN', a); jour(dim, 'APREM', cc); nuit(dim); }
    } else {
      const postes = [b, cc, a];
      if (has(sam)) { jour(sam, 'JOUR', postes[0]); nuit(sam); }
      if (has(dim)) { jour(dim, 'JOUR', postes[1]); nuit(dim); }
      feries.forEach(function (f, i) {
        const ce = jour(f, 'JOUR', postes[(2 + i) % 3]);
        ce.mois = f.slice(0, 7); ce.ferieRattache = ven;
      });
    }
  });

  // 3 bis. Vendredi férié : posté par le trinôme qui a le moins d'heures postées (hors P1 de la nuit)
  creneaux.filter(function (c) { return c.vendrediFerie; }).forEach(function (c) {
    const h = [0, 0, 0];
    creneaux.forEach(function (x) { if (x !== c && x.poste !== null) h[x.poste] += x.fin - x.debut; });
    const p1 = nuitP1[c.cle];
    const choix = [0, 1, 2].filter(function (t) { return t !== p1; }).sort(function (a, b) { return h[a] - h[b] || a - b; })[0];
    const autres = [0, 1, 2].filter(function (t) { return t !== choix; });
    if (autres.indexOf(p1) === 1) autres.reverse();
    c.poste = choix; c.ordre = [autres[0], autres[1], null];
  });

  // 4. Nuits de semaine : P1
  let lundis = 0;
  const nuitsSemaine = [];
  cal.forEach(function (x) {
    const j = jourSemaine(x.cle);
    if (j < 1 || j > 4) return;
    if (Number(x.cle.slice(0, 4)) > annee) return;
    let p1;
    if (j === 1) { p1 = (G.p1Lundi + lundis) % 3; lundis++; } else p1 = G.p1Fixe[j];
    const c = ajouter(x.cle, 'NUIT', {}); c.ordre = [p1, null, null]; nuitP1[x.cle] = p1;
    nuitsSemaine.push(c);
  });
  creneaux.forEach(function (c) {
    if (c.ferieRattache && c.type === 'JOUR' && nuitP1[c.cle] !== undefined) {
      const autres = [0, 1, 2].filter(function (t) { return t !== c.poste; });
      if (autres.indexOf(nuitP1[c.cle]) === 1) autres.reverse();
      c.ordre = [autres[0], autres[1], null];
    }
  });

  // 5. Nuits de semaine : P2 / P3 (repos + équilibre)
  const nbP2 = [0, 0, 0];
  creneaux.filter(function (c) { return c.weekend && c.type === 'NUIT'; }).forEach(function (c) { nbP2[c.ordre[1]]++; });
  nuitsSemaine.sort(function (x, y) { return x.cle < y.cle ? -1 : 1; });
  nuitsSemaine.forEach(function (c) {
    const p1 = c.ordre[0];
    const autres = [(p1 + 1) % 3, (p1 + 2) % 3];
    const veille = nuitP1[ajouterJours(c.cle, -1)];
    const penalite = function (t) { return t === veille ? 1 : 0; };
    autres.sort(function (x, y) { return penalite(x) - penalite(y) || nbP2[x] - nbP2[y] || x - y; });
    c.ordre[1] = autres[0]; c.ordre[2] = autres[1]; nbP2[autres[0]]++;
  });

  creneaux.sort(function (x, y) { return x.cle < y.cle ? -1 : x.cle > y.cle ? 1 : x.debut - y.debut; });

  // 6. Positions nominatives (trinômes valables à la date du créneau)
  creneaux.forEach(function (c) {
    const tri = trinomesAu(d, g, c.cle);
    const membres = function (t) { return tri[t] ? tri[t].membres : []; };
    c.positions = [];
    if (c.poste !== null) membres(c.poste).forEach(function (n) { c.positions.push(position('POSTE', c, n, c.poste)); });
    c.ordre.forEach(function (t, i) {
      if (t === null) return;
      membres(t).forEach(function (n) { c.positions.push(position('AST' + (i + 1), c, n, t)); });
    });
    c.renforts = [];
    // infirmiers : les « ISP de garde » par défaut, puis ceux qui se mettent disponibles (Remplacements)
    c.isp = (d.ispDefaut || []).filter(function (p) { return gardeAu_(d, p, c.cle) === g && !indisponible_(d, p.nom, c.cle); })
      .map(function (p) { return { nom: p.nom, d: c.debut, f: c.fin, defaut: true }; });
    if (G.stagiaireDefaut) c.positions.push(position('STAG', c, G.stagiaireDefaut, null));
  });
  return { creneaux: creneaux, annee: annee };
}

function nuitP1Prevue(G, cle) {
  const j = jourSemaine(cle);
  if (j >= 2 && j <= 4) return G.p1Fixe[j];
  return null;
}

function position(role, c, nom, trinome) {
  return { role: role, titulaire: nom, trinome: trinome, segments: [{ d: c.debut, f: c.fin, nom: nom }] };
}

// ----------------------- Remplacements ----------------------------

function appliquerRemplacements(planning, d) {
  const parDate = {};
  planning.creneaux.forEach(function (c) { (parDate[c.garde + '|' + c.cle] = parDate[c.garde + '|' + c.cle] || []).push(c); });
  d.remplacements.forEach(function (r) {
    if (!r.cle) { r.statut.push('⚠ date manquante'); return; }
    if (!r.garde) { r.statut.push('⚠ garde manquante (colonne B)'); return; }
    if (!r.creneau) { r.statut.push('⚠ créneau manquant'); return; }
    const cr = CRENEAU[r.creneau];
    let deb = cr.debut, fin = cr.fin;
    if (r.de !== null) deb = r.creneau === 'NUIT' && r.de < 12 ? r.de + 24 : r.de;
    if (r.a !== null) fin = r.creneau === 'NUIT' && r.a <= 12 ? r.a + 24 : r.a;
    if (fin <= deb) { r.statut.push('⚠ horaires incohérents'); return; }
    r.debut = deb; r.fin = fin;
    const cibles = (parDate[r.garde + '|' + r.cle] || []).filter(function (c) { return c.debut < fin && deb < c.fin; });
    if (!cibles.length) { r.statut.push('⚠ la garde ' + r.garde + ' n\'est pas de garde ce jour-là : vérifier la date'); return; }
    if (r.remplacant && indisponible_(d, r.remplacant, r.cle)) r.statut.push('⚠ ' + nomCourt(r.remplacant) + ' est indisponible ce jour-là');

    if (r.renfort) { appliquerRenfort_(r, cibles, deb, fin, d); return; }
    if (r.isp) { // infirmier disponible : ligne ISP, ne compte pas dans l'armement des engins
      if (!r.remplacant) { r.statut.push('⚠ ISP sans nom (colonne « Remplacé par »)'); return; }
      cibles.forEach(function (c) { c.isp.push({ nom: r.remplacant, d: Math.max(deb, c.debut), f: Math.min(fin, c.fin), ligne: r.ligne }); });
      const pi = d.personnes[cleNom(r.remplacant)];
      if (!pi) r.statut.push('⚠ absent de l\'onglet Effectif');
      else if (!estIsp_(pi)) r.statut.push('⚠ ' + nomCourt(r.remplacant) + ' n\'a pas le grade ISP dans l\'Effectif');
      r.statut.unshift('🩺 ISP sur la garde');
      return;
    }
    if (!r.titulaire) { // stagiaire en plus
      if (!r.remplacant) return;
      cibles.forEach(function (c) { c.renforts.push({ nom: r.remplacant, d: Math.max(deb, c.debut), f: Math.min(fin, c.fin) }); });
      r.statut.push('➕ stagiaire ajouté au planning');
      if (!d.personnes[cleNom(r.remplacant)]) r.statut.push('⚠ absent de l\'onglet Effectif');
      return;
    }
    // Échange de rang : le « remplaçant » est déjà de garde sur ce créneau -> permutation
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
    if (!trouve && estIsp_(d.personnes[cleNom(r.titulaire)])) { // infirmier qui se retire d'une garde
      cibles.forEach(function (c) {
        const l = [];
        c.isp.forEach(function (x) {
          if (cleNom(x.nom) !== cleNom(r.titulaire) || x.f <= deb || fin <= x.d) { l.push(x); return; }
          if (x.d < deb) l.push({ nom: x.nom, d: x.d, f: deb, ligne: x.ligne, defaut: x.defaut });
          if (fin < x.f) l.push({ nom: x.nom, d: fin, f: x.f, ligne: x.ligne, defaut: x.defaut });
        });
        if (r.remplacant) l.push({ nom: r.remplacant, d: Math.max(deb, c.debut), f: Math.min(fin, c.fin), ligne: r.ligne });
        c.isp = l;
      });
      r.ispAbsent = true;
      r.statut.push(r.remplacant ? '🩺 ISP remplacé(e) par ' + r.remplacant : '🩺 ISP absent(e) (pas de remplacement obligatoire)');
      return;
    }
    if (!trouve) { r.statut.push('⚠ ' + r.titulaire + ' n\'est pas de garde sur ce créneau : vérifier date / créneau'); return; }
    if (roleStag) {
      r.statut.push(r.remplacant ? '✅ stagiaire remplacé par ' + r.remplacant : '✅ stagiaire absent (pas de remplacement obligatoire)');
      return;
    }
    if (!r.remplacant) { r.statut.push('⛔ pas encore remplacé'); return; }
    const t = d.personnes[cleNom(r.titulaire)], rp = d.personnes[cleNom(r.remplacant)];
    if (!rp) { r.statut.push('⚠ remplaçant absent de l\'onglet Effectif'); return; }
    if (!rp.renseigne) r.statut.push('ℹ compétences du remplaçant non renseignées');
    else if (t) {
      const manque = competencesManquantes(t, rp);
      if (manque.length) r.statut.push('⚠ remplaçant sans : ' + manque.join(', ') + ' (voir ligne « Engins » du mois)');
    }
    if (!r.statut.length) r.statut.push('✅ OK, compétences équivalentes');
  });
  calculerDispos_(planning, d);
}

/** Garde d'un agent à une date, en tenant compte des changements de garde planifiés (onglet Mouvements). */
function gardeAu_(d, p, cle) {
  let g = p.garde;
  (d.mouvements || []).filter(function (m) { return !m.applique && m.champ === 'Garde' && m.cle && m.cle <= cle && cleNom(m.agent) === cleNom(p.nom); })
    .sort(function (a, b) { return a.cle < b.cle ? -1 : 1; }).forEach(function (m) { g = gardeDe(m.valeur) || m.valeur; });
  return g;
}

/**
 * Ligne DISPO : les agents de la garde qui ne sont ni de garde ni d'astreinte sur le créneau
 * (le 10e quand les trinômes sont complets, ou quelqu'un hors trinôme). Information seulement :
 * ne compte pas dans l'armement des engins. Ni stagiaires, ni ISP (ils ont leur ligne), ni renforts,
 * ni agents indisponibles, ni agents déjà de service ce jour-là (remplacement, renfort…).
 */
function calculerDispos_(planning, d) {
  const presents = {}; // cle → noms de service ce jour-là (toutes gardes)
  planning.creneaux.forEach(function (c) {
    const l = presents[c.cle] = presents[c.cle] || {};
    c.positions.forEach(function (p) {
      if (p.titulaire) l[cleNom(p.titulaire)] = true;
      p.segments.forEach(function (x) { if (x.nom) l[cleNom(x.nom)] = true; });
    });
    c.renforts.forEach(function (x) { l[cleNom(x.nom)] = true; });
    (c.isp || []).forEach(function (x) { l[cleNom(x.nom)] = true; });
    (c.propositions || []).forEach(function (x) { l[cleNom(x.nom)] = true; });
  });
  const candidats = Object.keys(d.personnes).map(function (k) { return d.personnes[k]; })
    .filter(function (p) { return p.disponible && !p.stagiaire && !estIsp_(p); });
  planning.creneaux.forEach(function (c) {
    const pris = presents[c.cle] || {};
    c.dispo = candidats.filter(function (p) {
      return !pris[cleNom(p.nom)] && gardeAu_(d, p, c.cle) === c.garde && !indisponible_(d, p.nom, c.cle);
    }).map(function (p) { return p.nom; }).sort();
  });
}

/** Rôles d'un créneau (sans le stagiaire), dans l'ordre où l'on comble une place libre. */
function rolesCreneau_(c) { return c.poste !== null ? ['AST1', 'AST2', 'POSTE'] : ['AST1', 'AST2', 'AST3']; }

/** Places libres d'un créneau (trinômes à moins de 3) : [{role, n}] */
function placesLibres_(c) {
  return rolesCreneau_(c).map(function (role) {
    return { role: role, n: 3 - c.positions.filter(function (p) { return p.role === role; }).length };
  }).filter(function (x) { return x.n > 0; });
}

/**
 * Renfort : un pompier se propose sur une place libre. Validé par le chef → il prend la place
 * (et compte dans l'armement). En attente → affiché « proposé », ne compte pas. Refusé → ignoré.
 */
function appliquerRenfort_(r, cibles, deb, fin, d) {
  if (!r.remplacant) { r.statut.push('⚠ renfort sans nom (colonne « Remplacé par »)'); return; }
  if (r.validation === 'Refusé') { r.statut.push('✖ renfort refusé par le chef de garde'); return; }
  const rp = d.personnes[cleNom(r.remplacant)];
  if (!rp) r.statut.push('⚠ absent de l\'onglet Effectif');
  const roles = [];
  cibles.forEach(function (c) {
    c.propositions = c.propositions || [];
    const libre = placesLibres_(c)[0];
    const role = libre ? libre.role : null;
    if (role && roles.indexOf(role) < 0) roles.push(role);
    const seg = { d: Math.max(deb, c.debut), f: Math.min(fin, c.fin), nom: r.remplacant, ligne: r.ligne, renfort: true };
    if (r.validation === 'Validé' && role) c.positions.push({ role: role, titulaire: '', trinome: null, renfort: true, segments: [seg] });
    else if (r.validation === 'Validé') c.renforts.push({ nom: r.remplacant, d: seg.d, f: seg.f }); // plus de place libre : en plus
    else c.propositions.push({ nom: r.remplacant, role: role, d: seg.d, f: seg.f, ligne: r.ligne });
  });
  const lib = roles.map(function (x) { return x.replace('AST', 'AST ').replace('POSTE', 'garde postée'); }).join(', ');
  if (r.validation === 'Validé') r.statut.push('➕ renfort validé' + (lib ? ' (' + lib + ')' : ' (en plus, plus de place libre)'));
  else r.statut.push('⏳ renfort proposé' + (lib ? ' (' + lib + ')' : '') + ' : à valider par le chef de garde');
}

/** Compétences de « titulaire » que « remplacant » n'a pas (sans répéter ce qui en découle). */
function competencesManquantes(titulaire, remplacant) {
  const manque = COMPETENCES.filter(function (c) { return titulaire.comps[c] && !remplacant.comps[c]; });
  return manque.filter(function (c) { return !manque.some(function (m) { return m !== c && fermeture({ [m]: true })[c]; }); });
}

// ----------------------- Couverture engins ------------------------

function evaluerCouverture(planning, d) {
  const memo = {}; // mêmes présents → même armement (les trinômes reviennent toute l'année)
  const armer = function (noms) { const k = noms.join('|'); return memo[k] || (memo[k] = armement_(noms, d)); };
  planning.creneaux.forEach(function (c) {
    const bornes = [c.debut, c.fin];
    c.positions.forEach(function (p) { p.segments.forEach(function (s) { bornes.push(s.d, s.f); }); });
    const uniq = bornes.filter(function (b, i) { return bornes.indexOf(b) === i; }).sort(function (a, b) { return a - b; });
    // FPTSR / VSAV / EPC : armés ENSEMBLE (FPTSR + VSAV au départ) ; seul : chaque engin pourrait partir seul
    const res = { FPTSR: true, VSAV: true, EPC: true, SR: true, seul: { FPTSR: true, VSAV: true }, messages: [] };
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
      tous.forEach(function (n, j) { if (tous.indexOf(n) !== j) res.messages.push('Doublon : ' + n + tranche); });
      const arm = armer(tous);
      const fpt = arm.fpt, vsav = arm.vsav, epc = arm.epc;
      if (!fpt.ok) res.seul.FPTSR = false;
      if (!arm.vsavSeul.ok) res.seul.VSAV = false;
      if (!arm.sr.ok) res.SR = false;
      if (fpt.ok && !vsav.ok && arm.vsavSeul.ok) {
        // chacun peut partir, mais pas les deux en même temps
        res.VSAV = false;
        res.messages.push('FPTSR + VSAV : ' + vsav.manque + tranche);
      } else {
        if (!fpt.ok) { res.FPTSR = false; res.messages.push('FPTSR : ' + fpt.manque + (arm.sr.ok ? ' (secours routier possible)' : '') + tranche); }
        if (!vsav.ok) { res.VSAV = false; res.messages.push('VSAV : ' + (fpt.ok ? arm.vsavSeul.manque : vsav.manque) + tranche); }
      }
      if (!epc.ok) res.EPC = false;
    }
    res.messages = res.messages.filter(function (m, i) { return res.messages.indexOf(m) === i; });
    c.couverture = res;
  });
}

/**
 * Armement avec tous les présents (postés + astreintes), comme au départ réel :
 * le FPTSR d'abord (6 : CA TE + COD1 + 2 chefs d'équipe + 2 équipiers incendie), puis le VSAV (ou l'EPC)
 * avec ceux qui restent. Si le FPTSR ne peut pas partir, les présents arment le VSAV / l'EPC.
 * Le secours routier (SR : CA SR + COD1 + équipier VTU) est vérifié à part : c'est le FPTSR en configuration réduite.
 */
function armement_(noms, d) {
  const vus = {};
  const pers = noms.filter(function (n) { const k = cleNom(n || ''); if (!n || vus[k]) return false; vus[k] = true; return true; })
    .map(function (n) { return d.personnes[cleNom(n)] || { nom: n, comps: {}, stagiaire: false }; })
    .filter(function (p) { return !p.stagiaire; });
  const seul = function (e) { return verifierPostes_(pers, ENGINS[e].postes); };
  const fpt = seul('FPTSR'), vsavSeul = seul('VSAV'), epcSeul = seul('EPC'), sr = seul('SR');
  if (!fpt.ok) return { fpt: fpt, vsav: vsavSeul, epc: epcSeul, vsavSeul: vsavSeul, sr: sr, n: pers.length };
  const avecFpt = function (e) { return verifierPostes_(pers, ENGINS.FPTSR.postes.concat(ENGINS[e].postes)); };
  return { fpt: fpt, vsav: avecFpt('VSAV'), epc: avecFpt('EPC'), vsavSeul: vsavSeul, sr: sr, n: pers.length };
}

/** La personne a-t-elle la compétence du poste (ou l'une des deux, pour un poste « A|B ») ? */
function peutTenir_(p, poste) {
  return poste.split('|').some(function (c) { return p.comps[c]; });
}

/** Une personne différente pour chaque poste (affectation maximale, un poste null = n'importe qui). */
function affecter_(pers, postes) {
  const tenu = []; // personne -> poste
  const essayer = function (k, vu) {
    for (let i = 0; i < pers.length; i++) {
      if (vu[i] || (postes[k] && !peutTenir_(pers[i], postes[k]))) continue;
      vu[i] = true;
      if (tenu[i] === undefined || essayer(tenu[i], vu)) { tenu[i] = k; return true; }
    }
    return false;
  };
  for (let k = 0; k < postes.length; k++) if (!essayer(k, [])) return false;
  return true;
}

/** { ok, manque } pour une liste de postes ; « manque » dit ce qui fait défaut. */
function verifierPostes_(pers, postes) {
  if (affecter_(pers, postes)) return { ok: true, manque: '' };
  const manque = [];
  const insuffisant = pers.length < postes.length;
  if (insuffisant) manque.push('effectif ' + pers.length + '/' + postes.length);
  const besoins = {}, ordre = [];
  // un poste « A|B » est décrit par A (le chef d'équipe) dans les messages
  const poste1 = postes.map(function (c) { return c ? c.split('|')[0] : c; });
  postes.forEach(function (c, k) { const n = poste1[k]; if (!n) return; if (!besoins[n]) { besoins[n] = 0; ordre.push(n); } besoins[n]++; });
  // Ce qui coince : la compétence dont il suffit d'ajouter 1, 2… personnes pour que tout le monde ait sa place
  const coince = [];
  ordre.forEach(function (c) {
    const tenable = postes.filter(function (q, k) { return poste1[k] === c; })[0];
    if (!pers.some(function (p) { return peutTenir_(p, tenable); })) { manque.push('pas de ' + c); return; }
    if (insuffisant) return;
    const joker = { nom: '?', comps: fermeture({ [c]: true }), stagiaire: false };
    for (let m = 1; m <= besoins[c]; m++) {
      if (affecter_(pers.concat(new Array(m).fill(joker)), postes)) { coince.push([c, c + ' ' + (besoins[c] - m) + '/' + besoins[c]]); break; }
    }
  });
  // Plusieurs compétences pourraient combler le manque : on cite la plus modeste (équipier avant chef d'équipe avant chef d'agrès)
  coince.sort(function (x, y) {
    return Object.keys(fermeture({ [x[0]]: true })).length - Object.keys(fermeture({ [y[0]]: true })).length || CASES_FICHE.indexOf(x[0]) - CASES_FICHE.indexOf(y[0]);
  });
  if (coince.length) manque.push(coince[0][1]);
  if (!manque.length) manque.push(ordre.length === 2 ? ordre[0] + ' et ' + ordre[1] + ' = même personne' : 'compétences sur les mêmes personnes (' + ordre.join(', ') + ')');
  return { ok: false, manque: manque.join(', ') };
}

function verifierEngin(engin, noms, d) {
  const pers = noms.filter(Boolean).map(function (n) {
    return d.personnes[cleNom(n)] || { nom: n, comps: {}, stagiaire: false };
  }).filter(function (p) { return !p.stagiaire; });
  return verifierPostes_(pers, ENGINS[engin].postes);
}

/** Texte et niveau « Engins armés » d'un créneau. */
function enginsDe_(c) {
  const cv = c.couverture;
  if (cv.FPTSR && cv.VSAV) {
    const epc = c.poste === null && cv.EPC;
    return { texte: c.poste !== null ? 'FPTSR + VSAV' : (epc ? 'FPTSR + VSAV ou EPC' : 'FPTSR + VSAV'),
      niveau: (c.poste !== null || epc) ? 'ok' : 'moyen', messages: cv.messages };
  }
  if (cv.seul && cv.seul.FPTSR && cv.seul.VSAV) return { texte: 'FPTSR ou VSAV', niveau: 'ko', messages: cv.messages };
  const manque = ['FPTSR', 'VSAV'].filter(function (e) { return !(cv.seul ? cv.seul[e] : cv[e]); });
  if (manque.length === 1 && manque[0] === 'FPTSR' && cv.SR) return { texte: 'FPTSR : secours routier seul', niveau: 'ko', messages: cv.messages };
  return { texte: manque.join(' + ') + ' non armé', niveau: 'ko', messages: cv.messages };
}

// ----------------------- Dessin d'un mois -------------------------

const L = { // lignes de l'onglet mensuel (les lignes « sep » sont des espaces)
  titre: 1, garde: 2, date: 3, creneau: 4, poste: 5, ast1: 9, ast2: 13, ast3: 17,
  stagiaire: 21, isp: 23, dispo: 25, engins: 27, alertes: 28, total: 28,
  seps: [8, 12, 16, 20, 22, 24, 26],
};
const BLOCS = [['poste', 3], ['ast1', 3], ['ast2', 3], ['ast3', 3], ['stagiaire', 1], ['isp', 1], ['dispo', 1]];
const H_LIGNE = 24;
const LARG_COL = 168;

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
  const lignes = grille(nr, 1, 1);

  const lab = function (r, txt, bg, fc) { V[r - 1][0] = txt; B[r - 1][0] = bg; F[r - 1][0] = fc || COULEUR.texte; W[r - 1][0] = 'bold'; };
  lab(L.garde, '', '#ffffff'); lab(L.date, '', '#ffffff'); lab(L.creneau, '', '#ffffff');
  const bloc = function (r, txt, bg, fc) { for (let k = 0; k < 3; k++) lab(r + k, k === 0 ? txt : '', bg, fc); };
  bloc(L.poste, 'GARDE POSTÉE', COULEUR.labelPoste);
  bloc(L.ast1, 'ASTREINTE 1', COULEUR.labelAst1, '#ffffff');
  bloc(L.ast2, 'ASTREINTE 2', COULEUR.labelAst2, '#ffffff');
  bloc(L.ast3, 'ASTREINTE 3', COULEUR.labelAst3, '#ffffff');
  lab(L.stagiaire, 'STAGIAIRE', COULEUR.labelStagiaire, '#ffffff');
  lab(L.isp, 'ISP', COULEUR.labelIsp, '#ffffff');
  lab(L.dispo, 'DISPO', COULEUR.labelDispo, '#ffffff');
  lab(L.engins, 'Engins', '#ffffff');
  lab(L.alertes, 'Alertes', '#ffffff');

  cr.forEach(function (c, i) {
    const col = i + 1;
    const j = jourSemaine(c.cle);
    V[L.garde - 1][col] = 'GARDE ' + c.garde;
    B[L.garde - 1][col] = d.gardes[c.garde].couleur; F[L.garde - 1][col] = '#ffffff'; W[L.garde - 1][col] = 'bold';
    V[L.date - 1][col] = JOURS_COURTS[j] + ' ' + c.cle.slice(8, 10) + '/' + c.cle.slice(5, 7) + (c.ferie ? '\n' + c.ferie : '');
    if (c.ferie) lignes[L.date - 1][0] = 2;
    const libelle = { NUIT: 'Nuit', JOUR: 'Postée jour', MATIN: 'Postée matin', APREM: 'Postée aprèm' }[c.type];
    V[L.creneau - 1][col] = libelle + '\n' + hh(c.debut) + ' – ' + hh(c.fin);
    const bgEnt = c.ferie ? COULEUR.enteteFerie : c.weekend ? COULEUR.enteteWeekend : COULEUR.enteteSemaine;
    B[L.date - 1][col] = bgEnt; B[L.creneau - 1][col] = bgEnt; W[L.date - 1][col] = 'bold';
    F[L.creneau - 1][col] = COULEUR.texteDoux;

    for (let k = 0; k < 3; k++) B[L.poste - 1 + k][col] = c.poste !== null ? COULEUR.cellPoste : COULEUR.sansObjet;
    [[L.ast1, COULEUR.cellAst1], [L.ast2, COULEUR.cellAst2], [L.ast3, COULEUR.cellAst3]].forEach(function (b) {
      for (let k = 0; k < 3; k++) B[b[0] - 1 + k][col] = b[1];
    });
    if (c.poste !== null) for (let k = 0; k < 3; k++) B[L.ast3 - 1 + k][col] = COULEUR.sansObjet;
    B[L.stagiaire - 1][col] = COULEUR.cellStagiaire;
    B[L.isp - 1][col] = COULEUR.cellIsp;
    B[L.dispo - 1][col] = COULEUR.cellDispo;
    if (c.dispo && c.dispo.length) {
      V[L.dispo - 1][col] = c.dispo.map(nomCourt).join('\n');
      N[L.dispo - 1][col] = 'Agents de la garde ni de garde ni d\'astreinte sur ce créneau (hors trinômes) : disponibles en plus. Ne comptent pas dans l\'armement des engins.';
      lignes[L.dispo - 1][0] = Math.max(lignes[L.dispo - 1][0], c.dispo.length);
    }
    if (c.isp.length) {
      V[L.isp - 1][col] = c.isp.map(function (x) { return nomCourt(x.nom) + ((x.d > c.debut || x.f < c.fin) ? ' ' + hh(x.d) + '-' + hh(x.f) : ''); }).join('\n');
      N[L.isp - 1][col] = 'Infirmier(s) sur cette garde : ISP de garde (Effectif › Rôle, présent par défaut) ou ISP qui se met disponible (appli, ou Remplacements : Absent = « ' + ISP_DISPO + ' »). Ne compte pas dans l\'armement des engins.';
      lignes[L.isp - 1][0] = Math.max(lignes[L.isp - 1][0], c.isp.length);
    }

    const cellules = { POSTE: L.poste, AST1: L.ast1, AST2: L.ast2, AST3: L.ast3 };
    const compteur = { POSTE: 0, AST1: 0, AST2: 0, AST3: 0 };
    const lignesStag = [], notesStag = [];
    c.positions.forEach(function (p) {
      if (p.role === 'STAG') {
        p.segments.forEach(function (s) {
          if (!s.nom) return;
          const partiel = s.d > c.debut || s.f < c.fin;
          lignesStag.push(nomCourt(s.nom) + (partiel ? ' ' + hh(s.d) + '-' + hh(s.f) : ''));
          if (cleNom(s.nom) !== cleNom(p.titulaire)) notesStag.push(s.nom + ' remplace ' + p.titulaire);
        });
        return;
      }
      if (compteur[p.role] >= 3) return; // trinôme de plus de 3 : le surplus figure dans la note
      const r = cellules[p.role] + compteur[p.role]++ - 1;
      const rendu = rendreCellule(p, c);
      V[r][col] = rendu.texte; N[r][col] = rendu.note;
      if (rendu.bg) B[r][col] = rendu.bg;
      if (rendu.bg === COULEUR.nonRemplace) { F[r][col] = '#ffffff'; W[r][col] = 'bold'; }
      lignes[r][0] = Math.max(lignes[r][0], rendu.texte.split('\n').length);
    });
    // trinôme incomplet : la place vide passe en rouge (un renfort peut la prendre)
    Object.keys(cellules).forEach(function (role) {
      if (!compteur[role]) return;
      for (let k = compteur[role]; k < 3; k++) {
        const r = cellules[role] + k - 1;
        B[r][col] = COULEUR.ko;
        N[r][col] = 'Trinôme incomplet : place libre. Un renfort peut se proposer dans l\'appli (➕ Renforts).';
      }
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

    const e = enginsDe_(c);
    V[L.engins - 1][col] = (e.niveau === 'ko' ? '⚠ ' : '') + e.texte;
    B[L.engins - 1][col] = COULEUR[e.niveau]; F[L.engins - 1][col] = COULEUR[e.niveau + 'Texte'];
    W[L.engins - 1][col] = 'bold';
    N[L.engins - 1][col] = 'Tous les présents (postés + astreintes) : le FPTSR part d\'abord (6, dont CA TE et COD1), ceux qui restent arment le VSAV (3) ou l\'EPC. FPTSR + VSAV ensemble = 9.' +
      (c.poste !== null ? '' : '\nVert : il reste de quoi armer VSAV ET EPC · Jaune : VSAV seulement') + ' · Rouge : minimum non tenu';
    if (c.couverture.messages.length) {
      V[L.alertes - 1][col] = c.couverture.messages.join('\n');
      B[L.alertes - 1][col] = COULEUR.ko; F[L.alertes - 1][col] = COULEUR.koTexte;
      lignes[L.alertes - 1][0] = Math.max(lignes[L.alertes - 1][0], c.couverture.messages.length);
    }
  });

  const tout = sh.getRange(1, 1, nr, nc);
  tout.setNumberFormat('@');
  tout.setValues(V).setBackgrounds(B).setFontColors(F).setFontWeights(W).setNotes(N)
    .setFontFamily('Arial').setFontSize(10).setWrap(true)
    .setVerticalAlignment('middle').setHorizontalAlignment('center');

  // Titre (la colonne A est figée : on ne fusionne qu'à partir de B)
  sh.getRange(1, 1).setBackground(COULEUR.titre);
  const rgTitre = sh.getRange(1, 2, 1, Math.max(nc - 1, 1));
  if (nc > 2) rgTitre.merge();
  rgTitre.setValue(d.centre.toUpperCase() + '  ·  ' + nom.toUpperCase())
    .setBackground(COULEUR.titre).setFontColor('#ffffff').setFontWeight('bold').setFontSize(14);

  // Bandeau « GARDE n » fusionné par suite de colonnes de la même garde
  let debutRun = 0;
  for (let i = 1; i <= cr.length; i++) {
    if (i === cr.length || cr[i].garde !== cr[debutRun].garde) {
      if (i - debutRun > 1) sh.getRange(L.garde, debutRun + 2, 1, i - debutRun).merge();
      debutRun = i;
    }
  }

  [L.poste, L.ast1, L.ast2, L.ast3].forEach(function (r) {
    sh.getRange(r, 1, 3, 1).merge().setVerticalAlignment('middle').setHorizontalAlignment('center').setFontWeight('bold');
  });
  sh.getRange(L.poste, 1, 15, 1).setFontSize(12);

  const fin = SpreadsheetApp.BorderStyle.SOLID, epais = SpreadsheetApp.BorderStyle.SOLID_MEDIUM;
  const blocs = [[L.garde, 3], [L.engins, 2]].concat(BLOCS.map(function (b) { return [L[b[0]], b[1]]; }));
  blocs.forEach(function (b) {
    const rg = sh.getRange(b[0], 1, b[1], nc);
    rg.setBorder(true, true, true, true, true, true, COULEUR.bordure, fin);
    rg.setBorder(true, true, true, true, null, null, COULEUR.bordureForte, epais);
    cr.forEach(function (c, i) {
      if (i > 0 && (cr[i - 1].cle !== c.cle || cr[i - 1].garde !== c.garde)) sh.getRange(b[0], i + 2, b[1], 1).setBorder(null, true, null, null, null, null, COULEUR.bordureForte, epais);
    });
  });

  sh.setColumnWidth(1, 140);
  if (nc > 1) sh.setColumnWidths(2, nc - 1, LARG_COL);
  sh.setRowHeight(L.titre, 36);
  sh.setRowHeight(L.garde, 24);
  for (let r = L.date; r <= nr; r++) sh.setRowHeight(r, Math.max(1, lignes[r - 1][0]) * (r <= L.creneau ? 20 : H_LIGNE) + (r <= L.creneau ? 6 : 0));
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
  if (p.renfort) return { texte: '➕ ' + nomCourt(segs[0].nom) + ((segs[0].d > c.debut || segs[0].f < c.fin) ? ' ' + hh(segs[0].d) + '-' + hh(segs[0].f) : ''), note: segs[0].nom + ' en renfort (place libre, validé)', bg: COULEUR.renfort };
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
    bg[r.ligne - 2][0] = /⛔/.test(txt) ? COULEUR.ko : /⚠|⏳/.test(txt) ? COULEUR.moyen : /✅|➕|🔄/.test(txt) ? COULEUR.ok : null;
  });
  sh.getRange(2, COL_REMP.verif, last - 1, 1).setValues(out).setBackgrounds(bg);
  // filtre (par garde, par date…) ; dans les tableurs de garde, chacun ne voit que les siens
  try { if (!sh.getFilter()) sh.getRange(1, 1, Math.max(last, 2), ENTETE_REMP.length).createFilter(); } catch (e) { /* déjà filtré autrement */ }
}

// ----------------------- Compteurs --------------------------------

function dessinerCompteurs(ss, planning, d) {
  let sh = ss.getSheetByName(ONGLET.CPT);
  if (!sh) sh = ss.insertSheet(ONGLET.CPT, ss.getSheets().length);
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
  sh.clear();
  const rows = [], fmt = [];
  const push = function (r, style) { rows.push(r); fmt.push(style || ''); };

  // Bilan individuel (réel, après remplacements)
  const stats = {};
  const st = function (n) { const k = cleNom(n); return stats[k] = stats[k] || { nom: n, prevu: 0, fait: 0, remplace: 0, remplacant: 0, nb: 0, poste: 0 }; };
  planning.creneaux.forEach(function (c) {
    c.positions.forEach(function (p) {
      if (p.renfort) { p.segments.forEach(function (s) { const h = s.f - s.d; st(s.nom).fait += h; st(s.nom).remplacant += h; st(s.nom).nb++; }); return; }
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

  const titulaires = {};
  gardesActives(d).forEach(function (g) {
    const crs = planning.creneaux.filter(function (c) { return c.garde === g; });
    const moisListe = [];
    crs.forEach(function (c) { if (moisListe.indexOf(c.mois) < 0) moisListe.push(c.mois); });
    moisListe.sort();
    const derniere = trinomesAu(d, g, '9999-12-31');
    push(['GARDE ' + g + ' · ÉQUITÉ DES TRINÔMES (rotation théorique)'], 'titre');
    push(['Trinôme', 'Indicateur'].concat(moisListe.map(function (m) { return MOIS[Number(m.slice(5)) - 1].slice(0, 4) + '.'; })).concat(['TOTAL']), 'entete');
    [0, 1, 2].forEach(function (ti) {
      [['Nuits P1', function (c) { return c.type === 'NUIT' && c.ordre[0] === ti ? 1 : 0; }],
       ['Nuits P2', function (c) { return c.type === 'NUIT' && c.ordre[1] === ti ? 1 : 0; }],
       ['Nuits P3', function (c) { return c.type === 'NUIT' && c.ordre[2] === ti ? 1 : 0; }],
       ['Heures postées', function (c) { return c.poste === ti ? CRENEAU[c.type].heures : 0; }],
      ].forEach(function (ind, k) {
        let tot = 0;
        const vals = moisListe.map(function (m) {
          let s = 0; crs.forEach(function (c) { if (c.mois === m) s += ind[1](c); });
          tot += s; return s;
        });
        push([k === 0 ? 'T' + (ti + 1) + ' · ' + (derniere[ti] ? derniere[ti].nom : '') : '', ind[0]].concat(vals).concat([tot]), k === 0 ? 'groupe' : '');
      });
    });
    push([]);
    push(['GARDE ' + g + ' · BILAN INDIVIDUEL (après remplacements)'], 'titre');
    push(['Personne', 'Trinôme', 'Heures de garde prévues', 'Heures remplacées', 'Heures effectuées', 'dont postées', 'Taux de présence'], 'entete');
    const vus = {};
    (d.trinomes[g] || []).forEach(function (v) {
      v.liste.forEach(function (t) {
        t.membres.forEach(function (n) {
          const k = cleNom(n);
          titulaires[k] = true;
          if (vus[k]) return;
          vus[k] = true;
          const s = st(n);
          push([n, t.nom, s.prevu, s.remplace, s.fait, s.poste, s.prevu ? Math.round(100 * (s.prevu - s.remplace) / s.prevu) + ' %' : '']);
        });
      });
    });
    push([]);
    // Infirmiers : présences sur la garde (ils se mettent quand ils sont disponibles)
    const isp = {};
    crs.forEach(function (c) {
      (c.isp || []).forEach(function (x) {
        const k = cleNom(x.nom), e = isp[k] = isp[k] || { nom: x.nom, cles: {}, h: 0 };
        e.cles[c.cle + c.type] = true; e.h += x.f - x.d;
      });
    });
    Object.keys(d.personnes).forEach(function (k) {
      const p = d.personnes[k];
      if (estIsp_(p) && p.garde === g && p.disponible && !isp[k]) isp[k] = { nom: p.nom, cles: {}, h: 0 };
    });
    if (Object.keys(isp).length) {
      push(['GARDE ' + g + ' · ISP (présences sur la garde)'], 'titre');
      push(['Infirmier', 'Garde d\'affectation', 'Créneaux', 'Heures'], 'entete');
      Object.keys(isp).sort().forEach(function (k) {
        const e = isp[k], p = d.personnes[k];
        push([e.nom, p ? libGarde(p.garde) : '?', Object.keys(e.cles).length, e.h]);
      });
      push([]);
    }
  });

  push(['REMPLAÇANTS (toutes gardes, hors titulaires du créneau)'], 'titre');
  push(['Personne', 'Garde', 'Nb remplacements', 'Heures'], 'entete');
  Object.keys(stats).filter(function (k) { return !titulaires[k] && stats[k].remplacant; })
    .sort(function (a, b) { return stats[b].remplacant - stats[a].remplacant; })
    .forEach(function (k) {
      const s = stats[k], p = d.personnes[k];
      push([s.nom, p ? libGarde(p.garde) : '?', s.nb, s.remplacant]);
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
  sh.setColumnWidth(1, 230); sh.setColumnWidth(2, 150);
}

function libGarde(g) { return /^[1-4]$/.test(String(g)) ? 'Garde ' + g : String(g || ''); }

// ======================= OUTILS ===================================

function feuille(ss, nom) {
  const sh = ss.getSheetByName(nom);
  if (!sh) throw new Error('Onglet « ' + nom + ' » introuvable. Lancez 🚒 Planning > Initialiser le classeur.');
  return sh;
}
function nettoyer(x) { return String(x === null || x === undefined ? '' : x).replace(/\s+/g, ' ').trim(); }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const COL_AGENDA = 'Agenda Google';
// Effectif unique : trinôme, rôle dans la garde et « prévenu des absences » se règlent dans Effectif
const COL_TRINOME = 'Trinôme', COL_ROLE = 'Rôle', COL_PREVENU = 'Prévenu des absences';
const ROLES = ['Chef de garde', 'Adjoint', 'Stagiaire de garde', 'ISP de garde'];
function trinomeCode_(x) { const m = String(x === undefined || x === null ? '' : x).trim().toUpperCase().match(/^T?\s*([123])$/); return m ? 'T' + m[1] : ''; }
function roleCode_(x) { const t = String(x || '').trim(); return /^chef/i.test(t) ? ROLES[0] : /^adj/i.test(t) ? ROLES[1] : /^stag/i.test(t) ? ROLES[2] : /^(isp|inf)/i.test(t) ? ROLES[3] : ''; }

/** Personne de l'effectif d'après son nom complet (ou le début du nom s'il n'y a qu'une personne qui correspond). */
function personneParNom(d, x) {
  const k = cleNom(x);
  if (!k) return null;
  if (d.personnes[k]) return d.personnes[k];
  const c = Object.keys(d.personnes).filter(function (n) { return n.indexOf(k + ' ') === 0 || n === k; });
  return c.length === 1 ? d.personnes[c[0]] : null;
}

function cleNom(n) { return nettoyer(n).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/-/g, ' '); }
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function grille(r, c, v) { const g = []; for (let i = 0; i < r; i++) { const l = []; for (let j = 0; j < c; j++) l.push(v); g.push(l); } return g; }
function hh(h) { const x = ((h % 24) + 24) % 24; const m = Math.round((x % 1) * 60); return pad2(Math.floor(x)) + 'h' + (m ? pad2(m) : ''); }

function fermeture(comps) {
  const out = {};
  const pile = Object.keys(comps).filter(function (k) { return comps[k]; });
  while (pile.length) {
    const c = pile.pop();
    if (out[c]) continue;
    out[c] = true;
    (INCLUT[c] || []).forEach(function (x) { pile.push(x); });
  }
  return out;
}

/** Date (cellule) -> 'yyyy-mm-dd' ; accepte aussi un texte jj/mm/aaaa ou aaaa-mm-jj. */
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
  if (typeof v === 'number') return v < 1 ? v * 24 : v;
  const m = String(v).trim().match(/^(\d{1,2})\s*[h:H]\s*(\d{0,2})$/) || String(v).trim().match(/^(\d{1,2})$/);
  if (!m) return null;
  return Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0);
}

function dateUTC(k) { return new Date(Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)))); }
function jourSemaine(k) { return dateUTC(k).getUTCDay(); }
function ajouterJours(k, n) { const d = dateUTC(k); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function ecartJours(a, b) { return Math.round((dateUTC(b) - dateUTC(a)) / 86400000); }
/** Date à midi (évite tout décalage de fuseau) à partir de 'yyyy-mm-dd'. */
function dateMidi(k) { return new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)), 12, 0, 0); }
