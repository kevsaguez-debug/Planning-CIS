/**
 * INITIALISATION, DONNÉES DE DÉPART, MOUVEMENTS ET HISTORIQUE
 * ------------------------------------------------------------------
 * « Initialiser le classeur » crée les onglets pré-remplis pour 2027
 * (n'écrase jamais un onglet existant, sauf le mode d'emploi).
 */

function initialiser() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  const crees = [];
  // Effectif d'abord : les listes déroulantes de noms des autres onglets pointent dessus.
  const etapes = [
    [ONGLET.EFFECTIF, initEffectif], [ONGLET.PARAM, initParametres], [ONGLET.GARDES, initGardes], [ONGLET.TRI, initTrinomes],
    [ONGLET.CAL, initCalendrier], [ONGLET.REMP, initRemplacements], [ONGLET.MVT, initMouvements], [ONGLET.HIST, initHistorique],
  ];
  etapes.forEach(function (e) { if (!ss.getSheetByName(e[0])) { e[1](ss); crees.push(e[0]); } });
  // Départs déjà prévus (onglet Mouvements) : l'agent sort de son trinôme à la date de son départ
  if (crees.indexOf(ONGLET.TRI) >= 0) {
    const d0 = lireDonnees(ss);
    INIT.mouvements.filter(function (m) { return m[2] === 'Garde'; }).forEach(function (m) { retirerDesTrinomes_(ss, d0, m[1], m[0], m[3], 'Initialisation'); });
  }
  const ancienne = ss.getSheetByName(ONGLET.NOTICE);
  if (ancienne) ss.deleteSheet(ancienne);
  initNotice(ss);
  // Ordre des onglets
  [ONGLET.PARAM, ONGLET.GARDES, ONGLET.TRI, ONGLET.EFFECTIF, ONGLET.CAL, ONGLET.NOTICE, ONGLET.REMP, ONGLET.MVT, ONGLET.HIST].forEach(function (n, i) {
    const sh = ss.getSheetByName(n);
    if (sh) { ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); }
  });
  // Onglet vide créé avec le classeur (« Feuille 1 ») : supprimé
  ss.getSheets().forEach(function (sh) {
    if (/^(Feuille|Sheet) ?1$/.test(sh.getName()) && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
  appliquerListesRemplacements(ss);
  installerDeclencheurs();
  ss.toast(crees.length ? 'Onglets créés : ' + crees.join(', ') + '. Lancez ensuite « Générer toute l\'année ».' : 'Tous les onglets existent déjà.', '🚒 Planning', 10);
}

// ======================= DONNÉES DE DÉPART 2027 ===================

const INIT = {
  annee: 2027,
  // [Garde, Actif, Chef, Adjoint, Stagiaire par défaut, AST1 mar, mer, jeu, 1er lundi, 1er WE, notifications, planning jusqu'au]
  gardes: [
    // AST1 fixe en semaine : G1 = mardi Kevin (T1), mercredi Marion (T2), jeudi Benoît (T3). Autres gardes : à confirmer par le chef dans l'appli.
    ['1', true, 'SAGUEZ Kevin', 'BONNEFOY Benoît', 'GRANGER Noé', 'T1', 'T2', 'T3', 'T1', 'T1', 'SAGUEZ Kevin, BONNEFOY Benoît, PATRU Marion'],
    ['2', true, 'RION Thierry', 'GIGANTE Eric', 'HOTTIN Noé', 'T2', 'T3', 'T1', 'T1', 'T1', 'GIGANTE Eric, BOYAT Fabien, DUSSOULIER Marylène'],
    ['3', false, 'LAMIRAL Frédéric', 'GARAUDE Cyril', '', 'T2', 'T3', 'T1', 'T1', 'T1', ''],
    ['4', true, 'BROYER Christophe', 'BROYER Emilien', 'GRANGER Baptiste', 'T2', 'T3', 'T1', 'T1', 'T1', '', '2027-03-31'],
  ],
  // [Garde, À partir du, Trinôme, Nom affiché, Membre 1 (CA), Membre 2, Membre 3] — propositions à valider par les chefs
  trinomes: [
    ['1', '2027-01-01', 'T1', 'Trinôme Kevin', 'SAGUEZ Kevin', 'BOSSET Cyril', 'TURCHET Clément'],
    ['1', '2027-01-01', 'T2', 'Trinôme Marion', 'PATRU Marion', 'THOMASSIN Jérémy', 'BROYER Amélie'],
    ['1', '2027-01-01', 'T3', 'Trinôme Benoît', 'BONNEFOY Benoît', 'GUILBAUD Hugues', 'AUSSEL Jean Baptiste'],
    ['2', '2027-01-01', 'T1', 'Trinôme Thierry', 'RION Thierry', 'PAQUELIER Fabien', 'GONNARD-BOURGEOIS Victor'],
    ['2', '2027-01-01', 'T2', 'Trinôme Éric', 'GIGANTE Eric', 'DUSSOULIER Marylène', 'BONNET Charline'],
    ['2', '2027-01-01', 'T3', 'Trinôme Fabien', 'BOYAT Fabien', 'GUILLOT Marie', ''],
    ['4', '2027-01-01', 'T1', 'Trinôme Christophe', 'BROYER Christophe', 'GUERNION Yohan', 'COLOTTE Lisa'],
    ['4', '2027-01-01', 'T2', 'Trinôme Emilien', 'BROYER Emilien', 'SANJUAN Maxime', 'REISSIER Titian'],
    ['4', '2027-01-01', 'T3', 'Trinôme Yann', 'LECKHEHAL Yann', 'DUROCHAT Guillaume', 'DAFFLON Manon'],
  ],
  // Équipiers OD (VTU) + SAP (VSAV) seulement, pas incendie (les autres non stagiaires sont équipiers VSAV, VTU et incendie ; les stagiaires aucun)
  sansIncendie: ['GRANGER Noé', 'COLOTTE Lisa', 'MESSON Sylvie'],
  // [Garde, Grade, Nom, Permis, Fonction, Stagiaire, cases (ORDRE_CASES : CA FPTSR, CA EPC, CA VSAV, CE, COD0, COD1, COD2, COD6), Remarque]
  // Tableau officiel « Équipe de garde » du 01/01/2027 + cases corrigées dans le fichier garde 2.
  effectif: [
    ['1', 'ADC', 'SAGUEZ Kevin', 'COD TE', 'CA-TE', 0, '11111101', ''],
    ['1', 'SCH', 'BONNEFOY Benoît', 'COD 0', 'CA SR/MEA', 0, '01111000', ''],
    ['1', 'ADC', 'PATRU Marion', 'COD 0', 'CA-TE', 0, '11111000', ''],
    ['1', 'SCH', 'GUILBAUD Hugues', 'COD 0', 'CA SR/MEA', 0, '01111000', ''],
    ['1', 'SCH', 'THOMASSIN Jérémy', 'COD TE', 'CA MEA', 0, '01111101', ''],
    ['1', 'CCH', 'AUSSEL Jean Baptiste', 'COD 0', 'CE', 0, '00011000', ''],
    ['1', 'CPL', 'BOSSET Cyril', 'COD TE', 'CE', 0, '00011101', ''],
    ['1', 'CPL', 'BROYER Amélie', 'COD 0/PL', 'CE', 0, '00011000', ''],
    ['1', 'SA1', 'TURCHET Clément', 'COD NO', 'INC/MEA', 0, '00000000', ''],
    ['1', 'SA2', 'GRANGER Noé', '', 'PS', 1, '00000000', ''],
    ['1', 'ISP', 'MICHEL Valérie', 'COD 0', 'SAP', 0, '00001000', ''],
    ['2', 'LTN', 'RION Thierry', 'COD TE', 'CA-TE', 0, '11111101', ''],
    ['2', 'ADC', 'GIGANTE Eric', 'COD 0', 'CA-TE', 0, '11111000', ''],
    ['2', 'SCH', 'DUSSOULIER Marylène', 'COD 0', 'CA MEA', 0, '01111000', ''],
    ['2', 'SGT', 'BOYAT Fabien', 'COD TE', 'CA MEA', 0, '01111111', ''],
    ['2', 'SGT', 'BONNET Charline', 'COD 0', 'CA SUAP', 0, '00111000', ''],
    ['2', 'CCH', 'PAQUELIER Fabien', 'COD TE', 'CE', 0, '00011111', ''],
    ['2', 'CPL', 'GONNARD-BOURGEOIS Victor', 'COD NO', 'CE', 0, '00010000', ''],
    ['2', 'SA1', 'GUILLOT Marie', 'COD 0', 'FI', 0, '00001000', ''],
    ['2', 'SA2', 'GILLIER Vincent', '', 'PS', 1, '00000000', ''],
    ['2', 'SA2', 'HOTTIN Noé', '', 'INT', 1, '00000000', ''],
    ['2', 'ISP', 'BAS Frédéric', 'COD 0', 'SAP', 0, '00001000', ''],
    ['3', 'ADC', 'LAMIRAL Frédéric', 'COD TE', 'CA-TE', 0, '11111101', ''],
    ['3', 'ADJ', 'GARAUDE Cyril', 'COD TE', 'CA-TE', 0, '11111101', ''],
    ['3', 'SCH', 'MESSON Sylvie', 'COD 0', 'CA 1E', 0, '00111000', ''],
    ['3', 'SGT', 'BALZANO Luca', 'COD TE', 'CA MEA', 0, '01111101', ''],
    ['3', 'CCH', 'DUPAIX Austine', 'COD 0', 'CE', 0, '00011000', ''],
    ['3', 'CPL', 'TURCHET Valentin', 'COD 0/PL', 'CE', 0, '00011000', ''],
    ['3', 'SA1', 'ARTERO Yanis', 'COD NO', 'CE', 0, '00010000', ''],
    ['3', 'SA1', 'CHALUMEAU Anthony', 'COD NO/PL', 'FI', 0, '00000000', ''],
    ['3', 'CAP', 'VEUILLET Elliot', 'COD 0', 'FI', 0, '00001000', ''],
    ['3', 'SA1', 'COLOMBIER Mathis', 'COD NO', 'INC/MEA', 0, '00000000', ''],
    ['3', 'SA2', 'BERNOLLIN Eva', '', 'PS', 1, '00000000', ''],
    ['3', 'ISP', 'BRUNET Nicolas', '', 'PS', 0, '00000000', ''],
    ['4', 'ADC', 'BROYER Christophe', 'COD TE', 'CA-TE', 0, '11111111', ''],
    ['4', 'SCH', 'BROYER Emilien', 'COD TE', 'CA MEA', 0, '01111101', ''],
    ['4', 'ADC', 'LECKHEHAL Yann', 'COD TE', 'CA-TE', 0, '11111111', ''],
    ['4', 'SGT', 'DUROCHAT Guillaume', 'COD 0/PL', 'CA MEA', 0, '01111000', ''],
    ['4', 'SCH', 'GUERNION Yohan', 'COD TE', 'CE', 0, '00011101', ''],
    ['4', 'CPL', 'BALUSSON Gaëlle', 'COD 1', 'CE', 0, '00011100', ''],
    ['4', 'CPL', 'SANJUAN Maxime', 'COD 0', 'CE', 0, '00011000', ''],
    ['4', 'SA1', 'DAFFLON Manon', 'COD NO', 'INC/MEA', 0, '00000000', ''],
    ['4', 'SA1', 'COLOTTE Lisa', 'COD NO', 'INC', 0, '00000000', ''],
    ['4', 'SA1', 'REISSIER Titian', '', 'INC', 0, '00000000', ''],
    ['4', 'SA2', 'GRANGER Baptiste', 'COD NO', 'PS', 1, '00000000', ''],
    ['4', 'ISP', 'CARLIER Amandine', 'COD 0', 'SAP', 0, '00001000', ''],
    ['Hors garde', 'CCH', 'PLASSARD Maeva', '', '', 0, '00000000', 'Absente du tableau officiel du 01/01/2027 : à vérifier'],
    ['Hors garde', 'CAP', 'DERAMOUDT Lucas', 'COD 0', 'CE', 0, '00011000', ''],
    ['Hors garde', 'MAD', 'FERRIER Coline', 'COD 0', '', 0, '00001000', ''],
    ['Hors garde', 'CPL', 'MARLOT-RABUEL Lauriane', 'COD 0', 'CE', 0, '00011000', ''],
    ['Hors garde', 'SCH', 'CARRAGE Solenn', '', '', 0, '00000000', ''],
    ['En disponibilité', 'CCH', 'DIOT Fabien', '', '', 0, '00000000', ''],
    ['SPP', 'ADC', 'DEFAIT Olivier', '', '', 0, '00000000', ''],
    ['SPP', 'ADC', 'GERAY Etienne', '', '', 0, '00000000', ''],
    ['SPP', 'ADC', 'LEBLANC Isabelle', '', 'CA FPT', 0, '10110000', ''],
    ['SPP', 'ADJ', 'LIMA Christophe', '', '', 0, '00000000', ''],
    ['Chef de centre', 'LTN', 'MERMOUX Cédric', '', 'CA FPT', 0, '10110000', ''],
    ['Adjoint', 'LTN', 'GRANGER Christophe', '', '', 0, '00000000', 'Adjoint au chef de centre, responsable des équipes SPV'],
    ['SSSM', 'Cadre', 'DESFETES Mathieu', '', '', 0, '00000000', ''],
  ],
  // Changements du tableau officiel du 01/03/2027, appliqués automatiquement à cette date
  mouvements: [
    ['2027-03-01', 'CHALUMEAU Anthony', 'Garde', '4'],
    ['2027-03-01', 'CHALUMEAU Anthony', 'Permis', 'COD 0/PL'],
    ['2027-03-01', 'DAFFLON Manon', 'Garde', 'Parti'],
    ['2027-03-01', 'DUROCHAT Guillaume', 'Garde', 'Parti'],
    ['2027-03-01', 'SANJUAN Maxime', 'Grade', 'CCH'],
  ],
  // Jours de garde : planning CIS Pont-de-Veyle 2027 (version du 06/10/2026).
  dates: {
    '1': ['2027-01-13', '2027-01-14', '2027-01-19', '2027-01-25', '2027-01-29', '2027-01-30', '2027-01-31',
      '2027-02-10', '2027-02-11', '2027-02-16', '2027-02-22', '2027-02-26', '2027-02-27', '2027-02-28',
      '2027-03-10', '2027-03-11', '2027-03-16', '2027-03-22', '2027-03-26', '2027-03-27', '2027-03-28', '2027-03-29',
      '2027-04-07', '2027-04-08', '2027-04-13', '2027-04-19', '2027-04-23', '2027-04-24', '2027-04-25',
      '2027-05-11', '2027-05-17', '2027-05-21', '2027-05-22', '2027-05-23',
      '2027-06-02', '2027-06-03', '2027-06-08', '2027-06-14', '2027-06-18', '2027-06-19', '2027-06-20', '2027-06-30',
      '2027-07-01', '2027-07-06', '2027-07-12', '2027-07-16', '2027-07-17', '2027-07-18', '2027-07-28', '2027-07-29',
      '2027-08-03', '2027-08-09', '2027-08-13', '2027-08-14', '2027-08-15', '2027-08-25', '2027-08-26', '2027-08-31',
      '2027-09-06', '2027-09-10', '2027-09-11', '2027-09-12', '2027-09-22', '2027-09-23', '2027-09-28',
      '2027-10-04', '2027-10-08', '2027-10-09', '2027-10-10', '2027-10-20', '2027-10-21', '2027-10-26',
      '2027-11-05', '2027-11-06', '2027-11-07', '2027-11-17', '2027-11-18', '2027-11-23', '2027-11-29',
      '2027-12-03', '2027-12-04', '2027-12-05', '2027-12-14', '2027-12-22', '2027-12-23'],
    '2': ['2027-01-04', '2027-01-08', '2027-01-09', '2027-01-10', '2027-01-20', '2027-01-21', '2027-01-26',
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
    '3': ['2027-01-02', '2027-01-03', '2027-01-05', '2027-01-11', '2027-01-15', '2027-01-16', '2027-01-17', '2027-01-27', '2027-01-28',
      '2027-02-02', '2027-02-08', '2027-02-12', '2027-02-13', '2027-02-14', '2027-02-24', '2027-02-25', '2027-03-02', '2027-03-08',
      '2027-03-12', '2027-03-13', '2027-03-14', '2027-03-24', '2027-03-25', '2027-03-31', '2027-04-05', '2027-04-09', '2027-04-10',
      '2027-04-11', '2027-04-21', '2027-04-22', '2027-04-27', '2027-05-03', '2027-05-07', '2027-05-08', '2027-05-09', '2027-05-19',
      '2027-05-20', '2027-05-25', '2027-05-31', '2027-06-04', '2027-06-05', '2027-06-06', '2027-06-16', '2027-06-17', '2027-06-22',
      '2027-06-28', '2027-07-02', '2027-07-03', '2027-07-04', '2027-07-14', '2027-07-15', '2027-07-20', '2027-07-26', '2027-07-30',
      '2027-07-31', '2027-08-01', '2027-08-11', '2027-08-12', '2027-08-17', '2027-08-23', '2027-08-27', '2027-08-28', '2027-08-29',
      '2027-09-08', '2027-09-09', '2027-09-14', '2027-09-20', '2027-09-24', '2027-09-25', '2027-09-26', '2027-10-06', '2027-10-07',
      '2027-10-12', '2027-10-18', '2027-10-22', '2027-10-23', '2027-10-24', '2027-11-03', '2027-11-04', '2027-11-09', '2027-11-15',
      '2027-11-19', '2027-11-20', '2027-11-21', '2027-12-01', '2027-12-02', '2027-12-07', '2027-12-20', '2027-12-24', '2027-12-25',
      '2027-12-26', '2027-12-28'],
    '4': ['2027-01-06', '2027-01-07', '2027-01-12', '2027-01-18', '2027-01-22', '2027-01-23', '2027-01-24', '2027-02-03', '2027-02-04',
      '2027-02-09', '2027-02-15', '2027-02-19', '2027-02-20', '2027-02-21', '2027-03-03', '2027-03-04', '2027-03-09', '2027-03-15',
      '2027-03-19', '2027-03-20', '2027-03-21', '2027-04-01', '2027-04-06', '2027-04-12', '2027-04-16', '2027-04-17', '2027-04-18',
      '2027-04-28', '2027-04-29', '2027-05-04', '2027-05-10', '2027-05-14', '2027-05-15', '2027-05-16', '2027-05-26', '2027-05-27',
      '2027-06-01', '2027-06-07', '2027-06-11', '2027-06-12', '2027-06-13', '2027-06-23', '2027-06-24', '2027-06-29', '2027-07-05',
      '2027-07-09', '2027-07-10', '2027-07-11', '2027-07-21', '2027-07-22', '2027-07-27', '2027-08-02', '2027-08-06', '2027-08-07',
      '2027-08-08', '2027-08-18', '2027-08-19', '2027-08-24', '2027-08-30', '2027-09-03', '2027-09-04', '2027-09-05', '2027-09-15',
      '2027-09-16', '2027-09-21', '2027-09-27', '2027-10-01', '2027-10-02', '2027-10-03', '2027-10-13', '2027-10-14', '2027-10-19',
      '2027-10-25', '2027-10-29', '2027-10-30', '2027-10-31', '2027-11-01', '2027-11-10', '2027-11-11', '2027-11-16', '2027-11-22',
      '2027-11-26', '2027-11-27', '2027-11-28', '2027-12-08', '2027-12-09', '2027-12-13', '2027-12-17', '2027-12-18', '2027-12-19',
      '2027-12-21', '2027-12-29', '2027-12-30'],
  },
  feries: { '2027-01-01': 'Jour de l\'an', '2027-03-29': 'Lundi de Pâques', '2027-05-01': 'Fête du travail', '2027-05-06': 'Ascension',
    '2027-05-08': 'Victoire 1945', '2027-07-14': 'Fête nationale',
    '2027-08-15': 'Assomption', '2027-11-01': 'Toussaint', '2027-11-11': 'Armistice 1918', '2027-12-25': 'Noël', '2028-01-01': 'Jour de l\'an' },
  notes: { '2027-05-17': 'Lundi de Pentecôte : journée assurée par les SPP, nuit seulement', '2028-01-02': 'Hypothèse : fin du week-end du 31/12 (à confirmer sur le planning 2028)' },
};

// ======================= CRÉATION DES ONGLETS =====================

function initParametres(ss) {
  const sh = ss.insertSheet(ONGLET.PARAM);
  const v = [
    ['PARAMÈTRES DU CENTRE', '', ''],
    ['Clé (ne pas modifier)', 'Valeur', 'Explication'],
    ['Centre', 'CIS Pont-de-Veyle', 'affiché dans l\'appli et en titre des mois'],
    ['Année', INIT.annee, ''],
    ['Super admin', 'SAGUEZ Kevin', 'voit et gère les 4 gardes dans l\'appli. Plusieurs : séparer les noms par des virgules'],
    ['E-mail du super admin', '', 'vide = son adresse dans Effectif › Mail. Reçoit les modifications d\'effectif faites par les chefs'],
    ['Copie de toutes les notifications au super admin', 'Non', 'Oui = reçoit aussi les absences de toutes les gardes'],
    ['Adresse de l\'appli', 'https://script.google.com/macros/s/AKfycbySx_wRAFeOJjLVCztmnk_CR0OthVvWim6jBWAQ_qvK8gJrna6igbylEngSS-SUjUhgGQ/exec', 'adresse du déploiement (se termine par /exec). Mise à jour du code : Gérer les déploiements › Nouvelle version, l\'adresse ne change pas'],
    ['Tableurs de garde lisibles par lien', 'Oui', 'Oui = toute personne ayant le lien peut LIRE le tableur de sa garde (pas besoin de compte Google). Non = partage à faire à la main dans Drive'],
    ['Adresse de la page d\'accueil', 'https://kevsaguez-debug.github.io/Gestion_Garde/', 'page avec l\'icône : les liens personnels l\'utilisent'],
    ['', '', ''],
    ['OÙ RÉGLER QUOI', '', ''],
    ['Gardes', 'chef, adjoint, stagiaire par défaut, trinôme d\'AST1 du mardi / mercredi / jeudi, e-mails, garde active ou non', ''],
    ['Trinômes', 'une version par date : la nouvelle composition s\'applique à partir de sa date', ''],
    ['Effectif', 'tous les agents du centre, leurs codes et compétences', ''],
    ['Calendrier', 'une ligne par jour de garde : date + n° de garde', ''],
    ['Mouvements', 'changements datés (changement de garde, départ, permis…) appliqués automatiquement', ''],
    ['Historique', 'journal de toutes les modifications faites depuis l\'appli', ''],
    ['', '', ''],
    ['RÈGLES APPLIQUÉES', '', ''],
    ['• Engins : avec tous les présents (postés + astreintes), le FPTSR part d\'abord (6), ceux qui restent arment le VSAV ou l\'EPC (3). Place vide d\'un trinôme = case rouge.', '', ''],
    ['• Week-end : chaque trinôme fait une nuit en AST1, une en AST2, une en AST3 (ven → sam → dim).', '', ''],
    ['• Postes (VSAV en 4 min) : samedi jour, dimanche matin, dimanche après-midi. L\'AST1 du samedi soir est posté le dimanche après-midi.', '', ''],
    ['• Férié de semaine : rattaché au week-end le plus proche, chaque trinôme fait 12h postées. Vendredi férié : journée postée par le P3 de la nuit.', '', ''],
    ['• Le jour, le trinôme en AST1 est celui qui est en AST1 la nuit suivante.', '', ''],
    ['• Nuits de semaine : le trinôme qui sort d\'une nuit en AST1 passe en AST3, sinon AST2/AST3 équilibrés sur l\'année.', '', ''],
    ['• Compétences : CA FPTSR ⊃ CA VSAV ⊃ Chef d\'équipe ; CA EPC ⊃ Chef d\'équipe ; COD2 et COD6 ⊃ COD1 ⊃ COD0.', '', ''],
  ];
  sh.getRange(1, 1, v.length, 3).setValues(v);
  sh.getRange(1, 1, 1, 3).merge().setFontWeight('bold').setFontSize(13).setBackground(COULEUR.titre).setFontColor('#ffffff');
  [2, 11, 19].forEach(function (r) { sh.getRange(r, 1, 1, 3).setFontWeight('bold').setBackground('#efefef'); });
  sh.getRange(3, 2, 7, 1).setBackground('#fff2cc');
  sh.getRange(7, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Oui', 'Non'], true).build());
  sh.setColumnWidth(1, 300); sh.setColumnWidth(2, 380); sh.setColumnWidth(3, 380);
}

function initGardes(ss) {
  const sh = ss.insertSheet(ONGLET.GARDES);
  const v = [ENTETE_GARDES].concat(INIT.gardes.map(function (g) {
    return [g[0], g[1], COULEURS_GARDE[g[0]], g[2], g[3], g[4], g[5], g[6], g[7], g[8], g[9], g[10], g[11] ? dateMidi(g[11]) : '', ''];
  }));
  sh.getRange(1, 1, v.length, ENTETE_GARDES.length).setValues(v);
  sh.getRange(2, 2, 4, 1).insertCheckboxes();
  INIT.gardes.forEach(function (g, i) { sh.getRange(i + 2, 3).setBackground(COULEURS_GARDE[g[0]]).setFontColor('#ffffff'); });
  sh.getRange(1, 1, 1, ENTETE_GARDES.length).setFontWeight('bold').setBackground('#d9d9d9').setWrap(true).setVerticalAlignment('middle');
  sh.getRange(2, 7, 4, 5).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['T1', 'T2', 'T3'], true).build());
  sh.getRange(2, 4, 4, 3).setDataValidation(validationNoms(ss));
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 60); sh.setColumnWidth(2, 60); sh.setColumnWidth(3, 80); sh.setColumnWidths(4, 3, 190);
  sh.setColumnWidths(7, 5, 90); sh.setColumnWidth(12, 420);
  sh.getRange(1, 2).setNote('Cochée : la garde a son planning et utilise l\'appli. Il faut aussi ses trinômes et ses dates dans Calendrier.');
  sh.getRange(1, 7).setNote('Trinôme d\'astreinte 1 fixe chaque soir de semaine : T1, T2 ou T3 (colonne C de l\'onglet Trinômes). Chaque chef de garde le règle dans l\'appli : Mon équipe › Réglages.');
  sh.getRange(2, 13, 4, 1).setNumberFormat('dd/MM/yyyy');
  sh.setColumnWidth(14, 260);
  sh.getRange(1, 14).setNote('Tableur en lecture seule de la garde (ses mois + compteurs). Créé par le menu « 📄 Créer / mettre à jour les tableurs par garde ». Effacer le lien = ne plus le mettre à jour.');
  sh.setColumnWidth(13, 110);
  sh.getRange(1, 13).setNote('Dernier jour planifié pour cette garde. Vide = toute l\'année. Prolonger plus tard : changer la date puis « Générer toute l\'année ».');
  sh.getRange(1, 12).setNote('E-mails qui reçoivent les absences déclarées sur cette garde, séparés par des virgules.');
}

function initTrinomes(ss) {
  const sh = ss.insertSheet(ONGLET.TRI);
  const v = [ENTETE_TRI].concat(INIT.trinomes.map(function (t) { return [t[0], dateMidi(t[1]), t[2], t[3], t[4], t[5], t[6]]; }));
  sh.getRange(1, 1, v.length, ENTETE_TRI.length).setValues(v);
  sh.getRange(2, 2, 200, 1).setNumberFormat('dd/mm/yyyy');
  sh.getRange(1, 1, 1, ENTETE_TRI.length).setFontWeight('bold').setBackground('#d9d9d9');
  sh.getRange(2, 5, 200, 3).setDataValidation(validationNoms(ss));
  sh.getRange(2, 3, 200, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['T1', 'T2', 'T3'], true).build());
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 60); sh.setColumnWidth(2, 100); sh.setColumnWidth(3, 70); sh.setColumnWidth(4, 160); sh.setColumnWidths(5, 3, 210);
  sh.getRange(1, 2).setNote('Une composition s\'applique à partir de sa date, jusqu\'à la composition suivante de la même garde. ' +
    'Pour changer un trinôme en cours d\'année : ajoutez T1, T2, T3 avec la nouvelle date (ou depuis l\'appli : Mon équipe › Trinômes).');
}

function initEffectif(ss) {
  const sh = ss.insertSheet(ONGLET.EFFECTIF);
  const v = [ENTETE_EFFECTIF];
  INIT.effectif.forEach(function (x) {
    const cases = String(x[6]).split('').map(function (b) { return b === '1'; });
    v.push([x[0], x[1], x[2], x[3], x[4], !!x[5]].concat(cases).concat([x[7]]));
  });
  sh.getRange(1, 1, v.length, ENTETE_EFFECTIF.length).setValues(v);
  const cols = CASES_SUPPL.map(function (c) { return colonneEffectif_(ss, c); });
  INIT.effectif.forEach(function (x, i) {
    const comps = {};
    String(x[6]).split('').forEach(function (b, k) { if (b === '1') comps[ORDRE_CASES[k]] = true; });
    const o = casesSuppl_(x[2], fermeture(comps), compsDesCodes(x[4], x[3]), !!x[5]);
    CASES_SUPPL.forEach(function (c, k) { sh.getRange(i + 2, cols[k]).setValue(o[c]); });
  });
  formaterEffectif(ss);
  trierEffectif(ss);
}

/**
 * CA SR et équipiers d'un agent, par défaut : CA SR si son chef d'agrès le permet (Fonction CA SR, CA FPTSR…) ;
 * équipier VSAV, VTU et incendie pour tous, sauf les stagiaires (aucun) et la liste INIT.sansIncendie (VSAV + VTU seulement).
 */
function casesSuppl_(nom, comps, base, stagiaire) {
  const sans = INIT.sansIncendie.indexOf(nom) >= 0;
  const o = { 'CA SR': !!(comps['CA SR'] || base['CA SR']) };
  o['Équipier VSAV'] = sans || !stagiaire;
  o['Équipier VTU'] = sans || !stagiaire;
  o['Équipier INC'] = !sans && !stagiaire;
  return o;
}

/** Menu : ajoute à Effectif les cases « CA SR », « Équipier VSAV / VTU / INC », remplies d'après les règles habituelles. */
function ajouterEquipiers() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  const ui = SpreadsheetApp.getUi();
  const d0 = lireDonnees(ss);
  if (CASES_SUPPL.every(function (c) { return d0.colEffectif[c]; })) { ui.alert('Les cases CA SR et équipiers existent déjà dans Effectif.'); return; }
  if (ui.alert('Cases équipiers', 'Ajoute dans Effectif : CA SR, Équipier VSAV, Équipier VTU, Équipier INC. Tous les agents (hors stagiaires) sont équipiers VSAV, VTU et incendie, sauf ' +
    INIT.sansIncendie.join(', ') + ' (VSAV + VTU). Continuer ?', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  const n = migrerEquipiers_(ss);
  ss.toast(n + ' agent(s) mis à jour. Pense à « Générer toute l\'année ».', '🚒 Planning', 8);
}

function migrerEquipiers_(ss) {
  const d = lireDonnees(ss);
  const nouvelles = CASES_SUPPL.filter(function (c) { return !d.colEffectif[c]; });
  const cols = {};
  nouvelles.forEach(function (c) { cols[c] = colonneEffectif_(ss, c); });
  const sh = feuille(ss, ONGLET.EFFECTIF);
  let n = 0;
  Object.keys(d.personnes).forEach(function (k) {
    const p = d.personnes[k];
    const o = casesSuppl_(p.nom, p.comps, compsDesCodes(p.fonction, p.permis), p.stagiaire);
    nouvelles.forEach(function (c) { sh.getRange(p.ligne, cols[c]).setValue(o[c]); });
    n++;
  });
  invaliderCache_();
  return n;
}

/** Mise en forme d'Effectif : listes, cases à cocher, couleurs du tableau officiel. */
function formaterEffectif(ss) {
  const sh = feuille(ss, ONGLET.EFFECTIF);
  const n = Math.max(sh.getLastRow() + 30, 120) - 1;
  const nc = ENTETE_EFFECTIF.length;
  sh.getRange(1, 1, 1, nc).setFontWeight('bold').setBackground('#d9d9d9').setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
  sh.getRange(2, 1, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(GARDES_IDS.concat(STATUTS_HORS_GARDE), true).setAllowInvalid(true).build());
  sh.getRange(2, 4, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(LISTE_PERMIS, true).setAllowInvalid(true).build());
  sh.getRange(2, 5, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(LISTE_FONCTIONS, true).setAllowInvalid(true).build());
  sh.getRange(2, 6, n, 1 + ORDRE_CASES.length).insertCheckboxes();
  sh.getRange(2, 1, n, nc).setHorizontalAlignment('center').setFontSize(10);
  sh.getRange(2, 3, n, 1).setHorizontalAlignment('left');
  sh.getRange(2, nc, n, 1).setHorizontalAlignment('left');
  const couleurs = { 'CA-TE': '#00e676', 'CA FPT': '#f5a3f5', 'CA SR/MEA': '#f4511e', 'CA MEA': '#f8b4c0', 'CA SR': '#c9a227',
    'CA 1E': '#9ccc65', 'CA OD': '#f9d4a8', 'CA SUAP': '#80f2d4', 'CE': '#ffb300', 'FI': '#29b6f6', 'INC': '#ffff00', 'INC/MEA': '#ffff00' };
  const plageF = sh.getRange(2, 5, n, 1), plageG = sh.getRange(2, 1, n, 1);
  const regles = [];
  Object.keys(couleurs).forEach(function (f) {
    regles.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(f).setBackground(couleurs[f]).setRanges([plageF]).build());
  });
  GARDES_IDS.forEach(function (g) {
    regles.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(g).setBackground(COULEURS_GARDE[g]).setFontColor('#ffffff').setBold(true).setRanges([plageG]).build());
  });
  regles.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Parti').setBackground('#e0e0e0').setFontColor('#777777').setRanges([sh.getRange(2, 1, n, nc)]).build());
  sh.setConditionalFormatRules(regles);
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 110); sh.setColumnWidth(2, 60); sh.setColumnWidth(3, 220); sh.setColumnWidths(4, 2, 95);
  sh.setColumnWidths(6, 1 + ORDRE_CASES.length, 74); sh.setColumnWidth(nc, 280);
  sh.getRange(1, 1).setNote('1 à 4 = garde de l\'agent. Sinon : Hors garde, En disponibilité, SPP, Chef de centre, Adjoint, SSSM, Parti (garde l\'historique sans apparaître dans les listes).');
  sh.getRange(1, 7).setNote('Les cases font foi pour le planning et l\'appli. Les chefs les modifient depuis l\'appli (Mon équipe).');
  if (sh.getFilter()) sh.getFilter().remove();
  sh.getRange(1, 1, Math.max(sh.getLastRow(), 2), nc).createFilter();
}

/** Trie l'effectif : garde 1 → 4 puis hors garde ; chefs d'agrès d'abord ; stagiaires et ISP à la fin de leur garde. */
/** {cleNom: 0 = chef, 1 = adjoint} d'après l'onglet Gardes (ou les valeurs de départ s'il n'existe pas encore). */
function chefsAdjoints_(ss) {
  try {
    const d = lireDonnees(ss);
    if (d.rolesEffectif) { // rôles dans l'effectif
      const out = {};
      GARDES_IDS.forEach(function (g) { if (d.gardes[g].adjoint) out[cleNom(d.gardes[g].adjoint)] = 1; if (d.gardes[g].chef) out[cleNom(d.gardes[g].chef)] = 0; });
      return out;
    }
  } catch (e) { /* onglets incomplets (initialisation) : comme avant */ }
  const sh = ss.getSheetByName(ONGLET.GARDES);
  const lignes = sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().map(function (r) { return [r[3], r[4]]; })
    : INIT.gardes.map(function (g) { return [g[2], g[3]]; });
  const out = {};
  lignes.forEach(function (l) { if (nettoyer(l[1])) out[cleNom(l[1])] = 1; if (nettoyer(l[0])) out[cleNom(l[0])] = 0; });
  return out;
}

function trierEffectif(ss) {
  const sh = feuille(ss, ONGLET.EFFECTIF);
  const last = sh.getLastRow();
  if (last < 3) return;
  // toute la largeur : les colonnes ajoutées après coup (Mail, Agenda Google…) suivent leur ligne
  const nc = Math.max(ENTETE_EFFECTIF.length, sh.getLastColumn());
  const v = sh.getRange(2, 1, last - 1, nc).getValues().filter(function (r) { return nettoyer(r[2]); });
  const ordreG = GARDES_IDS.concat(STATUTS_HORS_GARDE);
  const rangG = function (g) { const i = ordreG.indexOf(gardeDe(g) || nettoyer(g)); return i < 0 ? 99 : i; };
  const cadres = chefsAdjoints_(ss);
  const rangF = function (r) {
    const c = cadres[cleNom(r[2])];
    if (c !== undefined && gardeDe(r[0])) return -2 + c; // chef puis adjoint en tête de la garde
    if (r[5] === true) return 90;
    if (/^ISP/i.test(r[1])) return 95;
    const i = LISTE_FONCTIONS.indexOf(nettoyer(r[4]).toUpperCase().replace(/\s+/g, ' '));
    return i < 0 ? 50 : i;
  };
  v.sort(function (a, b) { return rangG(a[0]) - rangG(b[0]) || rangF(a) - rangF(b) || (cleNom(a[2]) < cleNom(b[2]) ? -1 : 1); });
  const filtre = sh.getFilter();
  if (filtre) filtre.remove();
  sh.getRange(2, 1, last - 1, nc).clearContent();
  sh.getRange(2, 1, v.length, nc).setValues(v);
  sh.getRange(1, 1, Math.max(sh.getLastRow(), 2), nc).createFilter();
}

function initCalendrier(ss) {
  const sh = ss.insertSheet(ONGLET.CAL);
  const lignes = [];
  Object.keys(INIT.dates).forEach(function (g) { INIT.dates[g].forEach(function (k) { lignes.push([k, g]); }); });
  lignes.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1; });
  const v = [['Date', 'Garde', 'Jour', 'Férié', 'Note']].concat(lignes.map(function (x) {
    return [dateMidi(x[0]), x[1], JOURS[jourSemaine(x[0])], INIT.feries[x[0]] || '', INIT.notes[x[0]] || ''];
  }));
  sh.getRange(1, 1, v.length, 5).setValues(v);
  sh.getRange(2, 1, 600, 1).setNumberFormat('dd/mm/yyyy');
  sh.getRange(2, 2, 600, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(GARDES_IDS, true).build());
  sh.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#efefef');
  const plage = sh.getRange(2, 2, 600, 1);
  sh.setConditionalFormatRules(GARDES_IDS.map(function (g) {
    return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(g).setBackground(COULEURS_GARDE[g]).setFontColor('#ffffff').setBold(true).setRanges([plage]).build();
  }));
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 110); sh.setColumnWidth(2, 60); sh.setColumnWidth(4, 160); sh.setColumnWidth(5, 420);
  sh.getRange(1, 1).setNote('Une ligne par jour de garde : la date et le numéro de la garde de service. Vendredi/samedi/dimanche = week-end. ' +
    'Un jour de semaine avec un férié = garde postée de jour + nuit. La colonne Jour est indicative.');
}

function initRemplacements(ss) {
  const sh = ss.insertSheet(ONGLET.REMP);
  sh.getRange(1, 1, 1, ENTETE_REMP.length).setValues([ENTETE_REMP]).setFontWeight('bold').setBackground('#efefef').setWrap(true);
  const n = 1000;
  sh.getRange(2, COL_REMP.garde, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(GARDES_IDS, true).setAllowInvalid(false).build());
  sh.getRange(2, COL_REMP.creneau, n, 1).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(Object.keys(CRENEAU_SAISIE), true).setAllowInvalid(false).build());
  sh.getRange(2, COL_REMP.absent, n, 2).setDataValidation(validationNoms(ss));
  sh.getRange(2, COL_REMP.debut, n, 2).setNumberFormat('HH:mm');
  sh.getRange(2, COL_REMP.verif, n, 1).setFontColor('#555555').setFontSize(9);
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 210); sh.setColumnWidth(2, 55); sh.setColumnWidth(3, 85); sh.setColumnWidths(4, 2, 200); sh.setColumnWidths(6, 2, 75);
  sh.setColumnWidth(8, 200); sh.setColumnWidth(9, 320); sh.setColumnWidth(10, 170);
  sh.getRange(1, 1).setNote('Une ligne par absence. Le plus simple : passer par l\'appli. La garde se remplit toute seule d\'après la date.');
  sh.getRange(2, COL_REMP.validation, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Validé', 'Refusé'], true).setAllowInvalid(false).build());
  sh.getRange(1, COL_REMP.validation).setNote('Renforts (Absent = « ' + RENFORT + ' ») : le chef ou l\'adjoint met Validé ou Refusé (ou le fait dans l\'appli). Vide = en attente.');
  sh.getRange(1, COL_REMP.verif).setNote('Rempli par le script : ✅ OK, ⚠ alerte, ⛔ non remplacé. Ne pas écrire dans cette colonne.');
}

function initMouvements(ss) {
  const sh = ss.insertSheet(ONGLET.MVT);
  const now = new Date();
  const v = [ENTETE_MVT].concat(INIT.mouvements.map(function (m) { return [dateMidi(m[0]), m[1], m[2], m[3], 'Tableau officiel du 01/03/2027', now, '']; }));
  sh.getRange(1, 1, v.length, ENTETE_MVT.length).setValues(v);
  sh.getRange(1, 1, 1, ENTETE_MVT.length).setFontWeight('bold').setBackground('#d9d9d9');
  sh.getRange(2, 1, 500, 1).setNumberFormat('dd/mm/yyyy');
  sh.getRange(2, 6, 500, 2).setNumberFormat('dd/mm/yyyy HH:mm');
  sh.getRange(2, 2, 500, 1).setDataValidation(validationNoms(ss));
  sh.getRange(2, 3, 500, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(Object.keys(CHAMPS_MVT), true).build());
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 100); sh.setColumnWidth(2, 220); sh.setColumnWidth(3, 110); sh.setColumnWidth(4, 130); sh.setColumnWidth(5, 220); sh.setColumnWidths(6, 2, 130);
  sh.getRange(1, 1).setNote('Changements planifiés : à la date d\'effet (chaque nuit), la valeur est reportée dans Effectif, notée dans Historique, et la ligne est marquée « Appliqué le ». ' +
    'Garde : 1 à 4, Hors garde, Parti… · Stagiaire : Oui / Non.');
}

function initHistorique(ss) {
  const sh = ss.insertSheet(ONGLET.HIST);
  sh.getRange(1, 1, 1, ENTETE_HIST.length).setValues([ENTETE_HIST]).setFontWeight('bold').setBackground('#d9d9d9');
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 130); sh.setColumnWidth(2, 190); sh.setColumnWidth(3, 60); sh.setColumnWidth(4, 220); sh.setColumnWidth(5, 520);
}

function validationNoms(ss) {
  return SpreadsheetApp.newDataValidation().requireValueInRange(ss.getRange("'" + ONGLET.EFFECTIF + "'!C2:C500"), true).setAllowInvalid(true).build();
}

function initNotice(ss) {
  const sh = ss.insertSheet(ONGLET.NOTICE);
  const T = 'titre', S = 'section', X = 'texte';
  const lignes = [
    [T, '🚒 Planning CIS Pont-de-Veyle'],
    [X, 'Ce tableur contient toutes les gardes : il est réservé au(x) super admin(s). Chefs, adjoints et pompiers utilisent l\'appli (lien personnel), où chacun ne voit que le planning de sa garde.'],
    [S, 'Je ne peux pas assurer une garde'],
    [X, 'Appli › « Je ne peux pas assurer une garde » : choisis la garde, le remplaçant (compétence égale en haut), valide.'],
    [S, 'Dans le tableur (onglet « Remplacements »)'],
    [X, '📅 Date : choisis la garde dans la liste (🌙 nuit · 🟣 week-end · 🎉 férié · G1 à G4).\n🕒 Créneau : Nuit 19h→07h, Jour 07h→19h, Matin 07h→13h, Après-midi 13h→19h.\n🙋 Absent, 🔁 Remplacé par. Début / Fin seulement si remplacement partiel.'],
    [X, '✅ OK · ⚠ compétence ou date à vérifier · ⛔ pas encore remplacé.'],
    [S, 'Chefs de garde et adjoints'],
    [X, 'Appli › « Mon équipe » : compétences, permis, fonction, nouvelle recrue, changement de garde, départ, trinômes datés, stagiaire par défaut, e-mails. Tout est noté dans « Historique ».'],
    [S, 'Renforts (garde à 8 : une place libre)'],
    [X, 'Appli › « Renforts » : chacun voit les places libres de toutes les gardes (date, heure, place), sans les noms, et peut se proposer. Le chef ou l\'adjoint valide dans son Tableau de bord : le renfort prend la place et compte dans l\'armement. Il peut aussi ajouter directement quelqu\'un.\nDans « Remplacements » : Absent = « ' + RENFORT + ' », colonne Validation = Validé / Refusé.'],
    [X, 'Infirmiers (ISP) : pas de trinôme, ils se mettent sur les gardes quand ils sont disponibles. Appli › « 🩺 Mes disponibilités ISP » (l\'infirmier) ou Tableau de bord › « 🩺 Infirmiers (ISP) » (le chef). Ligne ISP sur le planning, hors armement des engins.\nISP de garde (Effectif › Rôle) : sur toutes les gardes de sa garde par défaut, il se retire dans l\'appli quand il n\'est pas là.\nDans « Remplacements » : Absent = « ' + ISP_DISPO + ' », Remplacé par = l\'infirmier.'],
    [S, 'À savoir'],
    [X, '• N\'écris jamais dans les onglets des mois : ils sont recalculés.\n• Erreur dans Remplacements ? Corrige la ligne ou efface-la entièrement.'],
  ];
  sh.getRange(1, 1, lignes.length, 1).setValues(lignes.map(function (l) { return [l[1]]; }))
    .setWrap(true).setVerticalAlignment('middle').setFontSize(12).setFontFamily('Arial');
  lignes.forEach(function (l, i) {
    const rg = sh.getRange(i + 1, 1);
    if (l[0] === T) rg.setFontSize(16).setFontWeight('bold').setBackground(COULEUR.titre).setFontColor('#ffffff');
    if (l[0] === S) rg.setFontSize(13).setFontWeight('bold').setBackground('#e3eefb').setFontColor('#1a56b8');
    sh.setRowHeight(i + 1, Math.max(34, 22 * (String(l[1]).split('\n').length + (String(l[1]).length > 60 ? 1 : 0))));
  });
  sh.setColumnWidth(1, 420);
  sh.setHiddenGridlines(true);
  sh.protect().setDescription('Mode d\'emploi').setWarningOnly(true);
}

/** Listes de base de l'onglet Remplacements (dates de garde). */
function appliquerListesRemplacements(ss) {
  const sh = feuille(ss, ONGLET.REMP);
  ecrireLibellesDates(ss);
  sh.getRange(2, 1, 1000, 1).setNumberFormat('@').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(ss.getRange("'" + ONGLET.CAL + "'!F2:F600"), true).setAllowInvalid(false)
    .setHelpText('Choisis ta garde dans la liste.').build());
}

/** « 🌙 Mar. 26/01/2027 · nuit · G2 » — libellé d'une garde (liste déroulante, appli). */
function libelleDate(k, ferie, garde) {
  const j = jourSemaine(k);
  const date = JOURS_COURTS[j] + ' ' + k.slice(8, 10) + '/' + k.slice(5, 7) + '/' + k.slice(0, 4);
  const g = garde ? ' · G' + garde : '';
  if (ferie) return '🎉 ' + date + ' · ' + ferie + g;
  if (j === 5 || j === 6 || j === 0) return '🟣 ' + date + ' · week-end' + g;
  return '🌙 ' + date + ' · nuit' + g;
}

/** Colonne F (masquée) de « Calendrier » : un libellé par jour de garde pour la liste déroulante. */
function ecrireLibellesDates(ss) {
  const cal = feuille(ss, ONGLET.CAL);
  const tz = ss.getSpreadsheetTimeZone();
  const last = Math.max(cal.getLastRow(), 2);
  const v = cal.getRange(2, 1, last - 1, 4).getValues();
  const out = v.map(function (r) {
    const k = cleDate(r[0], tz), g = gardeDe(r[1]);
    return [k && g ? libelleDate(k, String(r[3] || '').trim(), g) : ''];
  });
  cal.getRange(1, 6).setValue('Liste déroulante (auto)');
  cal.getRange(2, 6, last + 50, 1).clearContent();
  cal.getRange(2, 6, out.length, 1).setNumberFormat('@').setValues(out);
  cal.hideColumns(6);
}

// ======================= EFFECTIF : ÉCRITURE ======================

/** Menu : coche les cases d'après Permis + Fonction (rien n'est décoché). */
function cocherDepuisCodes() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  const ui = SpreadsheetApp.getUi();
  if (ui.alert('Cocher les compétences', 'Les cases correspondant à Permis et Fonction seront cochées (rien n\'est décoché). Continuer ?', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  const d = lireDonnees(ss);
  let n = 0;
  Object.keys(d.personnes).forEach(function (k) {
    const p = d.personnes[k];
    const tout = compsDesCodes(p.fonction, p.permis);
    const nouv = {};
    Object.keys(p.comps).forEach(function (c) { nouv[c] = true; });
    let change = false;
    Object.keys(tout).forEach(function (c) { if (!nouv[c]) { nouv[c] = true; change = true; } });
    if (change) { ecrireCompetences(ss, d, p, nouv); n++; }
  });
  ss.toast(n + ' agent(s) mis à jour.', '🚒 Planning', 6);
}

/** Écrit les cases de compétences d'un agent (avec ce qui en découle). */
function ecrireCompetences(ss, d, p, comps) {
  const sh = feuille(ss, ONGLET.EFFECTIF);
  const tout = fermeture(comps);
  CASES_FICHE.forEach(function (c) {
    const col = d.colEffectif[c];
    if (col) sh.getRange(p.ligne, col).setValue(!!tout[c]);
  });
}

/** Ajoute une ligne au journal « Historique ». */
function journaliser(ss, par, garde, agent, texte) {
  let sh = ss.getSheetByName(ONGLET.HIST);
  if (!sh) { initHistorique(ss); sh = ss.getSheetByName(ONGLET.HIST); }
  sh.appendRow([new Date(), par, garde ? String(garde) : '', agent, texte]);
}

/** Écrit une valeur de l'onglet Effectif pour un agent (champ = Garde, Grade, Permis, Fonction, Stagiaire, Remarque). */
function ecrireChampEffectif(ss, d, p, champ, valeur) {
  const col = d.colEffectif[champ] || (champ === 'Garde' ? d.colEffectif['Équipe'] : null);
  if (!col) throw new Error('Colonne « ' + champ + ' » introuvable dans Effectif.');
  feuille(ss, ONGLET.EFFECTIF).getRange(p.ligne, col).setValue(valeur);
}

// ======================= MOUVEMENTS PLANIFIÉS =====================

/**
 * Un agent quitte sa garde le jour k (changement de garde, départ…) : il est retiré des trinômes
 * à partir de ce jour (nouvelle version datée des trinômes ; les mois d'avant ne changent pas).
 * sauf = garde d'arrivée (non touchée). Renvoie les messages à afficher au chef.
 */
function retirerDesTrinomes_(ss, d, nom, k, sauf, par) {
  const cn = cleNom(nom);
  const sh = feuille(ss, ONGLET.TRI);
  const msgs = [];
  const fr = function (x) { return x.split('-').reverse().join('/'); };
  GARDES_IDS.forEach(function (g) {
    if (g === gardeDe(sauf)) return;
    const vs = d.trinomes[g] || [];
    const enVigueur = trinomesAu(d, g, k);
    vs.filter(function (v) { return v.depuis > k || v.liste === enVigueur; }).forEach(function (v) {
      const ou = v.liste.filter(function (t) { return t.membres.map(cleNom).indexOf(cn) >= 0; })[0];
      if (!ou) return;
      const depuis = v.depuis > k ? v.depuis : k;
      const liste = v.liste.map(function (t) {
        return { id: t.id, nom: t.nom, membres: t.membres.filter(function (n) { return cleNom(n) !== cn; }), ligne: depuis === v.depuis ? t.ligne : null };
      });
      liste.forEach(function (t, i) {
        const ligne = [g, dateMidi(depuis), 'T' + (i + 1), t.nom, t.membres[0] || '', t.membres[1] || '', t.membres[2] || ''];
        if (t.ligne) sh.getRange(t.ligne, 1, 1, ENTETE_TRI.length).setValues([ligne]);
        else { sh.appendRow(ligne); t.ligne = sh.getLastRow(); }
      });
      if (depuis === v.depuis) v.liste = liste;
      else { vs.push({ depuis: depuis, liste: liste }); vs.sort(function (a, b) { return a.depuis < b.depuis ? -1 : 1; }); }
      const m = nom + ' retiré du ' + ou.nom + ' (garde ' + g + ') à partir du ' + fr(depuis) + ' : le trinôme est à compléter.';
      journaliser(ss, par || '', g, nom, m);
      msgs.push(m);
    });
  });
  return msgs;
}

function appliquerMouvementsMenu() {
  const ss = SpreadsheetApp.getActive();
  const n = appliquerMouvementsDus(ss);
  if (n) generer(ss, null);
  ss.toast(n ? n + ' mouvement(s) appliqué(s).' : 'Aucun mouvement à appliquer aujourd\'hui.', '🚒 Planning', 6);
}

/** Reporte dans Effectif les mouvements dont la date est arrivée. Renvoie le nombre appliqué. */
function appliquerMouvementsDus(ss) {
  const sh = ss.getSheetByName(ONGLET.MVT);
  if (!sh || sh.getLastRow() < 2) return 0;
  const d = lireDonnees(ss);
  const auj = Utilities.formatDate(new Date(), d.tz, 'yyyy-MM-dd');
  const dus = d.mouvements.filter(function (m) { return !m.applique && m.cle && m.cle <= auj; });
  if (!dus.length) return 0;
  let n = 0;
  dus.forEach(function (m) {
    const p = d.personnes[cleNom(m.agent)];
    let resultat;
    if (!p) resultat = 'agent introuvable dans Effectif';
    else if (!CHAMPS_MVT[m.champ]) resultat = 'changement inconnu « ' + m.champ + ' »';
    else if (m.champ === 'Trinôme' && !d.modeEffectif) resultat = 'colonne « Trinôme » absente de l\'effectif';
    else {
      const ancien = m.champ === 'Garde' ? p.garde : m.champ === 'Grade' ? p.grade : m.champ === 'Permis' ? p.permis : m.champ === 'Fonction' ? p.fonction :
        m.champ === 'Trinôme' ? p.trinome : (p.stagiaire ? 'Oui' : 'Non');
      const valeur = m.champ === 'Stagiaire' ? /^(oui|x|vrai|true)$/i.test(m.valeur) : m.champ === 'Trinôme' ? trinomeCode_(m.valeur) : m.valeur;
      ecrireChampEffectif(ss, d, p, m.champ, valeur);
      if (m.champ === 'Garde' && d.modeEffectif) {
        // nouvelle garde : hors trinôme (sauf trinôme prévu le même jour), plus de rôle ni « prévenu » dans l'ancienne garde
        if (!dus.some(function (x) { return x.champ === 'Trinôme' && x.cle === m.cle && cleNom(x.agent) === cleNom(m.agent); })) ecrireChampEffectif(ss, d, p, COL_TRINOME, '');
        if (d.rolesEffectif && p.role) ecrireChampEffectif(ss, d, p, COL_ROLE, '');
        if (d.prevenusEffectif && p.prevenu) ecrireChampEffectif(ss, d, p, COL_PREVENU, false);
      } else if (m.champ === 'Garde') retirerDesTrinomes_(ss, d, p.nom, m.cle, m.valeur, 'Mouvement planifié');
      if (m.champ === 'Permis' || m.champ === 'Fonction') {
        const nouv = {};
        Object.keys(p.comps).forEach(function (c) { nouv[c] = true; });
        const codes = compsDesCodes(m.champ === 'Fonction' ? m.valeur : p.fonction, m.champ === 'Permis' ? m.valeur : p.permis);
        Object.keys(codes).forEach(function (c) { nouv[c] = true; });
        ecrireCompetences(ss, d, p, nouv);
      }
      journaliser(ss, 'Mouvement planifié (' + (m.par || '?') + ')', m.champ === 'Garde' ? m.valeur : p.garde, p.nom,
        m.champ + ' : ' + (ancien || '—') + ' → ' + (m.valeur || '—'));
      resultat = '';
      n++;
    }
    sh.getRange(m.ligne, 7).setValue(resultat ? '⚠ ' + resultat : new Date());
  });
  return n;
}

// ======================= REPRISE DE L'ANCIEN FICHIER GARDE 2 ======

const ANCIEN_FICHIER_GARDE2 = '1ax9_K5kz7d0zZiyxrFOhZ_4sbAR-c-7sBDHcM_sSHpc';

/**
 * Reprend dans ce classeur :
 *  - les remplacements déjà déclarés dans l'ancien fichier de la garde 2 (garde 2) ;
 *  - les liens personnels, si l'onglet « _liens » existe dans l'ancien fichier
 *    (créé par la fonction exporterLiens collée dans l'ancien projet) : les liens actuels continuent de marcher.
 */
function importerAncienneGarde2() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  const ancien = SpreadsheetApp.openById(ANCIEN_FICHIER_GARDE2);
  const msg = [];

  const r = ancien.getSheetByName('Remplacements');
  if (r && r.getLastRow() > 1) {
    const v = r.getRange(2, 1, r.getLastRow() - 1, 9).getValues().filter(function (x) { return x[0] && (x[2] || x[3]); });
    const sh = feuille(ss, ONGLET.REMP);
    const tz = ss.getSpreadsheetTimeZone();
    const deja = {};
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().forEach(function (x) { deja[[cleDate(x[0], tz), x[2], cleNom(x[3])].join('|')] = true; });
    const feries = {};
    lireDonnees(ss).calendrier.forEach(function (c) { if (c.garde === '2') feries[c.cle] = c.ferie; });
    const lignes = [];
    v.forEach(function (x) {
      const k = cleDate(x[0], tz);
      if (!k || deja[[k, x[1], cleNom(x[2])].join('|')]) return;
      lignes.push([libelleDate(k, feries[k] || '', '2'), '2', x[1], x[2], x[3], x[4], x[5],
        (x[6] ? x[6] + ' · ' : '') + 'repris de l\'ancien fichier garde 2', '', x[8] || '', '']);
    });
    if (lignes.length) sh.getRange(sh.getLastRow() + 1, 1, lignes.length, ENTETE_REMP.length).setNumberFormat('@').setValues(lignes);
    msg.push(lignes.length + ' remplacement(s) repris');
  }

  const l = ancien.getSheetByName('_liens');
  if (l) {
    const anciens = JSON.parse(String(l.getRange(1, 1).getValue() || '{}'));
    const j = jetons_();
    let n = 0;
    Object.keys(anciens).forEach(function (t) { if (!j[t]) { j[t] = anciens[t]; n++; } });
    enregistrerJetons_(j);
    msg.push(n + ' lien(s) personnel(s) repris');
  } else {
    msg.push('liens non repris (onglet « _liens » absent de l\'ancien fichier)');
  }
  generer(ss, null);
  SpreadsheetApp.getUi().alert('Reprise de la garde 2', msg.join('\n'), SpreadsheetApp.getUi().ButtonSet.OK);
}

// ======================= EFFECTIF UNIQUE (migration) ==============
//
// Avant : chef, adjoint, stagiaire de garde, prévenus dans l'onglet Gardes ; trinômes dans l'onglet Trinômes.
// Après : tout dans Effectif (colonnes Trinôme, Rôle, Prévenu des absences). L'onglet Trinômes devient
// un historique calculé (masqué) ; l'onglet Gardes ne garde que la rotation d'AST1 et « garde active » (masqué).
// Le passage ne change pas le planning : il est vérifié en mémoire avant d'écrire quoi que ce soit.

/** Différences entre deux jeux de trinômes datés (composition en vigueur à chaque date de version). */
function differencesTrinomes_(a, b) {
  const diffs = [];
  const resume = function (l) { return l.map(function (t) { return t.nom + ' (' + t.membres.map(nomCourt).join(', ') + ')'; }).join(' · '); };
  GARDES_IDS.forEach(function (g) {
    const dates = [];
    [a, b].forEach(function (t) { (t[g] || []).forEach(function (v) { if (dates.indexOf(v.depuis) < 0) dates.push(v.depuis); }); });
    dates.sort().forEach(function (x) {
      const la = trinomesAu({ trinomes: a }, g, x), lb = trinomesAu({ trinomes: b }, g, x);
      const f = function (l) { return JSON.stringify(l.map(function (t) { return [t.nom, t.membres.map(cleNom)]; })); };
      if (f(la) !== f(lb)) diffs.push('Garde ' + g + ' au ' + x.split('-').reverse().join('/') + ' : ' + resume(la) + '  ≠  ' + resume(lb));
    });
  });
  return diffs;
}

/**
 * Calcule (sans rien écrire) les valeurs des nouvelles colonnes d'Effectif et les mouvements « Trinôme »
 * nécessaires pour retrouver exactement les trinômes actuels. erreurs / diffs non vides = passage impossible.
 */
function preparerEffectifUnique_(d) {
  const base = baseTrinomes_(d);
  const erreurs = [], tri = {}, role = {}, prev = {};
  const pers = function (n) { return d.personnes[cleNom(n)] || personneParNom(d, n); };
  GARDES_IDS.forEach(function (g) {
    trinomesAu(d, g, base).forEach(function (t, i) {
      t.membres.forEach(function (n) {
        const p = pers(n);
        if (!p) erreurs.push(n + ' (trinômes de la garde ' + g + ') n\'est pas dans l\'effectif.');
        else if (p.garde === g) tri[cleNom(p.nom)] = 'T' + (i + 1);
      });
    });
    const G = d.gardes[g];
    [[G.chef, ROLES[0]], [G.adjoint, ROLES[1]], [G.stagiaireDefaut, ROLES[2]]].forEach(function (x) {
      if (!x[0]) return;
      const p = pers(x[0]);
      if (!p) erreurs.push(x[1] + ' de la garde ' + g + ' : « ' + x[0] + ' » n\'est pas dans l\'effectif.');
      else if (p.garde !== g) erreurs.push(x[1] + ' de la garde ' + g + ' : ' + p.nom + ' est noté « ' + (p.garde || '—') + ' » dans Effectif › Garde.');
      else if (role[cleNom(p.nom)]) erreurs.push(p.nom + ' a deux rôles dans la garde ' + g + '.');
      else role[cleNom(p.nom)] = x[1];
    });
    G.prevenus.forEach(function (x) {
      let p = /@/.test(x) ? null : pers(x);
      if (/@/.test(x)) Object.keys(d.personnes).forEach(function (k) { if (d.personnes[k].mail === x.toLowerCase()) p = d.personnes[k]; });
      if (!p) erreurs.push('Prévenus de la garde ' + g + ' : « ' + x + ' » ' + (/@/.test(x) ? 'n\'est l\'adresse de personne dans Effectif › Mail.' : 'n\'est pas dans l\'effectif.'));
      else if (p.garde !== g) erreurs.push('Prévenus de la garde ' + g + ' : ' + p.nom + ' est dans la garde « ' + (p.garde || '—') + ' ».');
      else prev[cleNom(p.nom)] = true;
    });
  });

  // Simulation : nouvelles colonnes + mouvements, jusqu'à retrouver les trinômes actuels
  const personnes = {};
  Object.keys(d.personnes).forEach(function (k) { personnes[k] = Object.assign({}, d.personnes[k], { trinome: tri[k] || '', role: role[k] || '', prevenu: !!prev[k] }); });
  const mvts = d.mouvements.slice(), ajouts = [], essayes = {};
  const d2 = Object.assign({}, d, { personnes: personnes, mouvements: mvts, trinomesFeuille: d.trinomes, modeEffectif: true });
  const ou = function (t, x) {
    const m = {};
    GARDES_IDS.forEach(function (g) { trinomesAu({ trinomes: t }, g, x).forEach(function (l, i) { l.membres.forEach(function (n) { m[cleNom(n)] = 'T' + (i + 1); }); }); });
    return m;
  };
  let gen = genererTrinomes_(d2);
  for (let tour = 0; tour < 60; tour++) {
    const dates = [];
    GARDES_IDS.forEach(function (g) { [d.trinomes, gen].forEach(function (t) { (t[g] || []).forEach(function (v) { if (v.depuis > base && dates.indexOf(v.depuis) < 0) dates.push(v.depuis); }); }); });
    dates.sort();
    let ajout = false;
    for (let j = 0; j < dates.length && !ajout; j++) {
      const x = dates[j], avant = ou(d.trinomes, x), apres = ou(gen, x);
      Object.keys(avant).concat(Object.keys(apres)).forEach(function (k) {
        if (avant[k] === apres[k] || !personnes[k] || essayes[k + x]) return;
        essayes[k + x] = true;
        const m = { cle: x, agent: personnes[k].nom, champ: 'Trinôme', valeur: avant[k] || 'Aucun', applique: false };
        mvts.push(m); ajouts.push(m); ajout = true;
      });
    }
    if (!ajout) break;
    gen = genererTrinomes_(d2);
  }
  return { base: base, tri: tri, role: role, prev: prev, ajouts: ajouts, erreurs: erreurs, diffs: differencesTrinomes_(d.trinomes, gen), trinomes: gen };
}

/** Passage à l'effectif unique. Ne fait rien (et renvoie pourquoi) si le planning risquait de changer. */
function migrerEffectifUnique_(ss) {
  const d = lireDonnees(ss);
  if (d.modeEffectif) return { deja: true, erreurs: [], diffs: [] };
  const plan = preparerEffectifUnique_(d);
  if (plan.erreurs.length || plan.diffs.length) return plan;

  // 1. Effectif : trois colonnes à la fin
  const cT = colonneEffectif_(ss, COL_TRINOME), cR = colonneEffectif_(ss, COL_ROLE), cP = colonneEffectif_(ss, COL_PREVENU);
  const sh = feuille(ss, ONGLET.EFFECTIF);
  const v = sh.getDataRange().getValues(), h = ligneEnteteEffectif_(v);
  const cNom = v[h].map(function (x) { return String(x).trim(); }).indexOf('Nom');
  const colT = [], colR = [], colP = [];
  for (let i = h + 1; i < v.length; i++) {
    const k = nettoyer(v[i][cNom]) ? cleNom(v[i][cNom]) : '';
    colT.push([plan.tri[k] || '']); colR.push([plan.role[k] || '']); colP.push([!!plan.prev[k]]);
  }
  if (colT.length) {
    sh.getRange(h + 2, cT, colT.length, 1).setValues(colT);
    sh.getRange(h + 2, cR, colR.length, 1).setValues(colR);
    sh.getRange(h + 2, cP, colP.length, 1).setValues(colP);
  }
  try { if (sh.getFilter()) sh.getFilter().remove(); sh.getRange(h + 1, 1, Math.max(sh.getLastRow() - h, 2), sh.getLastColumn()).createFilter(); } catch (e) { /* filtre : confort */ }

  // 2. Mouvements « Trinôme » pour les compositions à venir qui ne découlent pas des changements de garde
  let shM = ss.getSheetByName(ONGLET.MVT);
  if (!shM) { initMouvements(ss); shM = ss.getSheetByName(ONGLET.MVT); }
  if (plan.ajouts.length) {
    const maintenant = new Date();
    shM.getRange(shM.getLastRow() + 1, 1, plan.ajouts.length, ENTETE_MVT.length).setValues(plan.ajouts.map(function (m) {
      return [dateMidi(m.cle), m.agent, 'Trinôme', m.valeur, 'Passage à l\'effectif unique', maintenant, ''];
    }));
  }
  shM.getRange(2, 3, 500, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(Object.keys(CHAMPS_MVT), true).build());
  shM.getRange(1, 1).setNote('Changements planifiés : à la date d\'effet (chaque nuit), la valeur est reportée dans Effectif, notée dans Historique, et la ligne est marquée « Appliqué le ». ' +
    'Garde : 1 à 4, Hors garde, Parti… (l\'agent sort de son trinôme) · Trinôme : T1, T2, T3 ou Aucun · Stagiaire : Oui / Non.');

  // 3. Onglet Gardes : plus de doublon (chef, adjoint, stagiaire, prévenus sont dans Effectif), puis masqué
  const shG = feuille(ss, ONGLET.GARDES);
  const nG = Math.max(shG.getLastRow() - 1, 1);
  [[4, 'Chef de garde\n→ Effectif › Rôle'], [5, 'Adjoint\n→ Effectif › Rôle'], [6, 'Stagiaire par défaut\n→ Effectif › Rôle'], [12, 'Prévenus des absences\n→ Effectif']].forEach(function (x) {
    shG.getRange(2, x[0], nG, 1).clearContent();
    shG.getRange(1, x[0]).setValue(x[1]);
  });
  shG.getRange(1, 1).setNote('Chef, adjoint, stagiaire de garde, prévenus des absences et trinômes se règlent dans Effectif. ' +
    'Ici restent : garde active, trinôme d\'AST1 du mardi / mercredi / jeudi (réglé dans l\'appli › Réglages), planning jusqu\'au, tableur de la garde.');
  const shT = feuille(ss, ONGLET.TRI);
  shT.getRange(1, 1).setNote('Historique calculé à partir d\'Effectif › Trinôme et des Mouvements : ne pas modifier ici. ' +
    'Le nom affiché d\'un trinôme peut se changer dans l\'appli (Mon équipe › Trinômes).');
  [shG, shT].forEach(function (x) { try { x.hideSheet(); } catch (e) { /* déjà masqué */ } });

  // 4. Paramètres › Où régler quoi
  const shP = feuille(ss, ONGLET.PARAM);
  const p = shP.getDataRange().getValues();
  const textes = {
    'Gardes': 'onglet masqué : garde active, trinôme d\'AST1 du mardi / mercredi / jeudi (réglé dans l\'appli › Réglages)',
    'Trinômes': 'onglet masqué : historique calculé automatiquement, ne pas modifier',
    'Effectif': 'tous les agents : garde, trinôme (T1, T2, T3), rôle (chef de garde, adjoint, stagiaire de garde), prévenu des absences, mail, compétences',
    'Mouvements': 'changements datés (changement de garde, de trinôme, départ, permis…) appliqués automatiquement',
  };
  p.forEach(function (r, i) { const k = String(r[0]).trim(); if (textes[k]) shP.getRange(i + 1, 2).setValue(textes[k]); });

  journaliser(ss, 'Passage à l\'effectif unique', '', '', 'Trinôme, rôle et prévenus des absences déplacés dans Effectif' +
    (plan.ajouts.length ? ' ; mouvements « Trinôme » ajoutés : ' + plan.ajouts.map(function (m) { return m.agent + ' ' + m.valeur + ' le ' + m.cle.split('-').reverse().join('/'); }).join(', ') : ''));
  invaliderCache_();
  return plan;
}

/** Menu : passage à l'effectif unique (une seule fois). */
function passerEnEffectifUnique() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  const ui = SpreadsheetApp.getUi();
  if (ui.alert('Tout regrouper dans Effectif',
    'Ajoute à Effectif les colonnes Trinôme, Rôle et Prévenu des absences (remplies d\'après les onglets Gardes et Trinômes), ' +
    'puis masque ces deux onglets. Le planning ne change pas : c\'est vérifié avant d\'écrire quoi que ce soit.\n\nContinuer ?', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  const r = migrerEffectifUnique_(ss);
  if (r.deja) { ui.alert('C\'est déjà fait : les trinômes se règlent dans Effectif › Trinôme.'); return; }
  if (r.erreurs.length || r.diffs.length) {
    ui.alert('Rien n\'a été modifié', (r.erreurs.length ? 'À corriger d\'abord :\n• ' + r.erreurs.join('\n• ') + '\n\n' : '') +
      (r.diffs.length ? 'Le planning changerait :\n• ' + r.diffs.slice(0, 8).join('\n• ') : ''), ui.ButtonSet.OK);
    return;
  }
  generer(ss, null);
  ui.alert('C\'est fait ✔', 'Dans Effectif :\n• Trinôme : T1, T2 ou T3 dans sa garde (vide = hors trinôme, DISPO)\n• Rôle : Chef de garde, Adjoint, Stagiaire de garde ou ISP de garde\n' +
    '• Prévenu des absences : case cochée = reçoit un e-mail à chaque absence de sa garde\n\nLes onglets Gardes et Trinômes sont masqués (clic droit sur la barre des onglets pour les revoir).' +
    (r.ajouts.length ? '\n\nChangements de trinôme datés ajoutés dans Mouvements : ' + r.ajouts.map(function (m) { return nomCourt(m.agent) + ' → ' + m.valeur + ' le ' + m.cle.split('-').reverse().join('/'); }).join(', ') + '.' : ''), ui.ButtonSet.OK);
}
