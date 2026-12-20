/**
 * APPLI WEB — CIS PONT-DE-VEYLE (4 gardes)
 * ------------------------------------------------------------------
 * Déploiement : Déployer > Nouveau déploiement > Application web
 *   Exécuter en tant que : Moi      Accès : Tout le monde
 * Mises à jour : Déployer > Gérer les déploiements > ✏️ > Version : Nouvelle version (le lien ne change pas).
 * Puis menu 🚒 Planning > 📱 Liens personnels de l'appli.
 *
 * Chaque agent a un lien personnel (…?id=XXXX). Les jetons sont gardés dans les propriétés
 * du script, jamais dans le classeur. L'appli tourne avec le compte du propriétaire.
 * Rôles : super admin (toutes les gardes) · chef / adjoint (leur garde) · agent.
 */

const PROP_JETONS = 'JETONS';
const LIB_ROLE = { POSTE: 'POSTÉ', AST1: 'AST 1', AST2: 'AST 2', AST3: 'AST 3', STAG: 'STAGIAIRE', ISP: 'ISP', DISPO: 'DISPO' };
const HORIZON_JOURS = 120;

// ======================= Pages & liens ============================

function doGet(e) {
  const jeton = (e && e.parameter && e.parameter.id) ? String(e.parameter.id).replace(/[^A-Za-z0-9]/g, '') : '';
  if (e && e.parameter && e.parameter.partage) { // lien donné à un proche : les gardes, rien d'autre
    return ContentService.createTextOutput(agendaPartageIcs_(String(e.parameter.partage).replace(/[^A-Za-z0-9]/g, ''))).setMimeType(ContentService.MimeType.ICAL);
  }
  if (e && e.parameter && e.parameter.agenda) {
    return ContentService.createTextOutput(agendaIcs_(jeton)).setMimeType(ContentService.MimeType.ICAL);
  }
  const t = HtmlService.createTemplateFromFile('Appli');
  t.jeton = jeton;
  // L'accueil part avec la page : un aller-retour de moins au démarrage.
  let accueil = null;
  try { if (jeton) accueil = apiAccueil(jeton); } catch (err) { accueil = null; }
  t.accueilJson = JSON.stringify(accueil).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return t.evaluate()
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .setTitle('Gardes · CIS Pont-de-Veyle')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

function classeur_() {
  let ss = null;
  try { ss = SpreadsheetApp.getActive(); } catch (e) { ss = null; }
  if (ss) return ss;
  const id = PropertiesService.getScriptProperties().getProperty('SS_ID');
  if (!id) throw new Error('Appli non initialisée : lancez 🚒 Planning > Initialiser le classeur.');
  return SpreadsheetApp.openById(id);
}

function jetons_() {
  const p = PropertiesService.getScriptProperties().getProperty(PROP_JETONS);
  return p ? JSON.parse(p) : {};
}
function enregistrerJetons_(j) { PropertiesService.getScriptProperties().setProperty(PROP_JETONS, JSON.stringify(j)); }
function nouveauJeton_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 12); }

function urlAppli_(d) {
  let url = d.urlAppli || '';
  try { if (!url) url = ScriptApp.getService().getUrl() || ''; } catch (e) { url = ''; }
  return /\/dev$/.test(url) ? '' : url;
}

/** Lien personnel d'un agent (créé s'il n'existe pas). nouveau = révoque l'ancien. */
function lienDe_(d, nom, nouveau) {
  const j = jetons_();
  let t = null;
  Object.keys(j).forEach(function (x) {
    if (cleNom(j[x]) !== cleNom(nom)) return;
    if (nouveau) delete j[x]; else t = x;
  });
  if (!t) { t = nouveauJeton_(); j[t] = nettoyer(nom); enregistrerJetons_(j); }
  else if (nouveau) enregistrerJetons_(j);
  const base = d.urlAccueil || urlAppli_(d);
  if (!base) throw new Error('Adresse de l\'appli manquante dans Paramètres.');
  return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'id=' + t;
}

/** Les personnes qui reçoivent un lien : agents des gardes actives, trinômes, chefs, adjoints, super admin. */
function membresAppli_(d) {
  const out = [];
  const vus = {};
  const add = function (n, g) { if (n && !vus[cleNom(n)]) { vus[cleNom(n)] = true; out.push({ nom: nettoyer(n), garde: g }); } };
  d.superAdmins.forEach(function (n) { add(n, ''); });
  gardesActives(d).forEach(function (g) {
    add(d.gardes[g].chef, g); add(d.gardes[g].adjoint, g);
    (d.trinomes[g] || []).forEach(function (v) { v.liste.forEach(function (t) { t.membres.forEach(function (n) { add(n, g); }); }); });
    Object.keys(d.personnes).forEach(function (k) { const p = d.personnes[k]; if (p.garde === g) add(p.nom, g); }); // ISP compris : ils se mettent disponibles dans l'appli
  });
  return out;
}

/** Menu : crée les jetons manquants et affiche les liens (visibles par le propriétaire seul). */
function afficherLiens() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  PropertiesService.getScriptProperties().setProperty('SS_ID', ss.getId());
  const d = lireDonnees(ss);
  if (!urlAppli_(d) && !d.urlAccueil) {
    SpreadsheetApp.getUi().alert('Déployez d\'abord l\'appli (Déployer > Nouveau déploiement > Application web, Exécuter en tant que : Moi, Accès : Tout le monde), puis collez l\'adresse « …/exec » dans Paramètres, ligne « Adresse de l\'appli ».');
    return;
  }
  const lignes = membresAppli_(d).map(function (m) { return { nom: m.nom, garde: m.garde, lien: lienDe_(d, m.nom, false) }; });
  const html = '<div style="font-family:Arial,sans-serif;font-size:13px">' +
    '<p>Envoie à chacun <b>son</b> lien en message privé. Le lien = son identité : ne pas le partager dans un groupe. ' +
    'Les chefs peuvent aussi envoyer les liens de leur garde depuis l\'appli (Mon équipe).</p>' +
    '<table style="border-collapse:collapse;width:100%">' + lignes.map(function (l) {
      return '<tr><td style="padding:6px;border-bottom:1px solid #ddd;white-space:nowrap">' + (l.garde ? 'G' + l.garde : '★') + '</td>' +
        '<td style="padding:6px;border-bottom:1px solid #ddd;white-space:nowrap"><b>' + echapper_(l.nom) + '</b></td>' +
        '<td style="padding:6px;border-bottom:1px solid #ddd"><input style="width:100%" readonly onclick="this.select()" value="' + echapper_(l.lien) + '"></td></tr>';
    }).join('') + '</table></div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(760).setHeight(560), '📱 Liens personnels de l\'appli');
}

/** Menu : révoque le lien d'une personne et lui en crée un nouveau. */
function regenererLien() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Régénérer un lien', 'Nom exact de la personne (ex. BOYAT Fabien) :', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  lienDe_(lireDonnees(ss), nettoyer(r.getResponseText()), true);
  afficherLiens();
}

// ======================= Contexte & droits ========================

function contexte_(jeton) {
  const code = String(jeton || '').replace(/[^A-Za-z0-9]/g, '');
  const tous = jetons_();
  const nom = tous[code];
  if (!nom) throw new Error('Lien inconnu ou expiré (code « ' + code.slice(0, 4) + '… »). Demande ton lien personnel à ton chef de garde.');
  const ss = classeur_();
  let d = lireDonnees(ss, true);
  const auj = Utilities.formatDate(new Date(), d.tz, 'yyyy-MM-dd');
  if (d.mouvements.some(function (m) { return !m.applique && m.cle && m.cle <= auj; })) {
    if (appliquerMouvementsDus(ss)) demanderRecalcul_(null);
    invaliderCache_();
    d = lireDonnees(ss, true);
  }
  const planning = construirePlanning(d);
  appliquerRemplacements(planning, d);
  evaluerCouverture(planning, d);
  const personne = d.personnes[cleNom(nom)] || null;
  if (personne && /^parti/i.test(personne.garde)) throw new Error('Ce lien n\'est plus actif.');
  const superAdmin = d.superAdmins.some(function (n) { return cleNom(n) === cleNom(nom); });
  const actives = gardesActives(d);
  const gere = superAdmin ? GARDES_IDS.slice() : GARDES_IDS.filter(function (g) {
    return cleNom(d.gardes[g].chef) === cleNom(nom) || cleNom(d.gardes[g].adjoint) === cleNom(nom);
  });
  const maGarde = personne && /^[1-4]$/.test(personne.garde) ? personne.garde : '';
  const chefDe = GARDES_IDS.filter(function (g) { return cleNom(d.gardes[g].chef) === cleNom(nom); })[0];
  const adjointDe = GARDES_IDS.filter(function (g) { return cleNom(d.gardes[g].adjoint) === cleNom(nom); })[0];
  // Cloisonnement : chacun ne voit que le planning de sa garde (et de celles qu'il gère) ; le super admin voit tout.
  const visibles = superAdmin ? actives.slice() : actives.filter(function (g) { return g === maGarde || gere.indexOf(g) >= 0; });
  const gardeDefaut = visibles.indexOf(maGarde) >= 0 ? maGarde : (visibles[0] || '');
  return { ss: ss, d: d, planning: planning, nom: nom, personne: personne, superAdmin: superAdmin, gere: gere,
    maGarde: maGarde, gardeDefaut: gardeDefaut, actives: actives, visibles: visibles,
    role: superAdmin ? 'superadmin' : chefDe ? 'chef' : adjointDe ? 'adjoint' : 'membre',
    roleTxt: superAdmin ? 'Super admin' : chefDe ? 'Chef de la garde ' + chefDe : adjointDe ? 'Adjoint de la garde ' + adjointDe : '',
    aujourdhui: auj };
}

function peutGerer_(ctx, g) { return ctx.superAdmin || ctx.gere.indexOf(String(g)) >= 0; }
function exigerGestion_(ctx, g) {
  if (!peutGerer_(ctx, g)) throw new Error('Réservé au chef et à l\'adjoint de la garde ' + g + '.');
}
function gardeValide_(ctx, g) {
  g = String(g || '');
  return GARDES_IDS.indexOf(g) >= 0 ? g : (ctx.gardeDefaut || ctx.gere[0] || '1');
}
/** A-t-on un rôle (titulaire, remplaçant, renfort) dans cette garde ce jour-là ? */
function aUnRole_(ctx, garde, cle) {
  return ctx.planning.creneaux.some(function (c) { return c.garde === garde && c.cle === cle && rolesDe_(c, ctx.nom).length; });
}
function infosVisibles_(ctx) { return ctx.visibles.map(function (g) { return infoGarde_(ctx.d, g); }); }
/** Lien vers le tableur (toutes les gardes) : réservé aux super admins. */
/** Super admin : le tableur principal. Les autres : le tableur (lecture seule) de leur garde, s'il existe. */
function urlTableur_(ctx) {
  if (ctx.superAdmin) return ctx.ss.getUrl();
  const g = ctx.d.gardes[ctx.gardeDefaut];
  return g && g.fichier && ctx.visibles.indexOf(ctx.gardeDefaut) >= 0 ? 'https://docs.google.com/spreadsheets/d/' + g.fichier + '/edit' : '';
}
function libTableur_(ctx) { return ctx.superAdmin ? 'Ouvrir le tableur principal (super admin)' : '📄 Planning de l\'année de la garde (tableur)'; }

/** Rôles tenus par « nom » sur un créneau (après remplacements). */
function rolesDe_(c, nom) {
  const out = [];
  c.positions.forEach(function (p) {
    p.segments.forEach(function (s) { if (s.nom && cleNom(s.nom) === cleNom(nom)) out.push({ role: p.role, d: s.d, f: s.f }); });
  });
  c.renforts.forEach(function (x) { if (cleNom(x.nom) === cleNom(nom)) out.push({ role: 'STAG', d: x.d, f: x.f }); });
  (c.isp || []).forEach(function (x) { if (cleNom(x.nom) === cleNom(nom)) out.push({ role: 'ISP', d: x.d, f: x.f }); });
  (c.dispo || []).forEach(function (n) { if (cleNom(n) === cleNom(nom)) out.push({ role: 'DISPO', d: c.debut, f: c.fin }); });
  return out;
}

function trinomeDe_(d, g, nom, cle) {
  const l = trinomesAu(d, g, cle);
  for (let i = 0; i < l.length; i++) if (l[i] && l[i].membres.map(cleNom).indexOf(cleNom(nom)) >= 0) return l[i].nom;
  return '';
}

function infoGarde_(d, g) { return { id: g, couleur: d.gardes[g].couleur, libelle: 'Garde ' + g }; }

/**
 * Regroupe les créneaux par « garde déclarable » : la nuit d'un jour, et le jour
 * (journée postée, ou matin + après-midi du dimanche). id = garde|date|Nature.
 */
function gardesDeclarables_(ctx, filtreNom, gardeFiltre, sansIsp) {
  const fin = ajouterJours(ctx.aujourdhui, HORIZON_JOURS);
  const groupes = {};
  const ordre = [];
  ctx.planning.creneaux.forEach(function (c) {
    if (c.cle < ctx.aujourdhui || c.cle > fin) return;
    if (gardeFiltre && c.garde !== gardeFiltre) return;
    const nature = c.type === 'NUIT' ? 'Nuit' : 'Jour';
    const roles = filtreNom ? rolesDe_(c, filtreNom).filter(function (r) { return !sansIsp || (r.role !== 'ISP' && r.role !== 'DISPO'); }) : [];
    if (filtreNom && !roles.length) return;
    const id = c.garde + '|' + c.cle + '|' + nature;
    if (!groupes[id]) { groupes[id] = { id: id, garde: c.garde, cle: c.cle, nature: nature, creneaux: [], roles: [], debut: c.debut, fin: c.fin, ferie: c.ferie, weekend: c.weekend }; ordre.push(id); }
    const g = groupes[id];
    g.creneaux.push(c); g.debut = Math.min(g.debut, c.debut); g.fin = Math.max(g.fin, c.fin);
    roles.forEach(function (r) { g.roles.push({ role: r.role, type: c.type, d: r.d, f: r.f }); });
  });
  return ordre.map(function (id) {
    const g = groupes[id];
    const j = jourSemaine(g.cle);
    let libelle;
    if (g.nature === 'Nuit') libelle = g.weekend ? 'Week-end · nuit' : 'Nuit';
    else if (g.creneaux.length === 1) libelle = { JOUR: g.ferie ? 'Férié · jour' : 'Week-end · jour', MATIN: 'Matin', APREM: 'Après-midi' }[g.creneaux[0].type];
    else libelle = 'Week-end · jour';
    const rolesTxt = [];
    g.roles.forEach(function (r) {
      let t = LIB_ROLE[r.role];
      if (g.creneaux.length > 1) t += ' ' + (r.type === 'MATIN' ? 'matin' : r.type === 'APREM' ? 'après-midi' : '');
      if (rolesTxt.indexOf(t.trim()) < 0) rolesTxt.push(t.trim());
    });
    return {
      id: g.id, garde: g.garde, couleur: ctx.d.gardes[g.garde].couleur, cle: g.cle, nature: g.nature, libelle: libelle, ferie: g.ferie,
      jourCourt: JOURS_COURTS[j], jourNum: g.cle.slice(8, 10), mois: moisCourt_(g.cle),
      dateTxt: JOURS_COURTS[j] + ' ' + g.cle.slice(8, 10) + '/' + g.cle.slice(5, 7),
      horaire: hh(g.debut) + ' – ' + hh(g.fin), debut: g.debut, fin: g.fin,
      role: rolesTxt.join(' / '), roleCode: g.roles.length ? g.roles[0].role : '',
    };
  });
}

function personneInfo_(d, nom) {
  const p = d.personnes[cleNom(nom)];
  if (!p) return '';
  return [libGarde(p.garde), p.fonction, p.permis].filter(String).join(' · ');
}

function trouverGarde_(ctx, id) {
  const parts = String(id).split('|');
  const crs = ctx.planning.creneaux.filter(function (c) { return c.garde === parts[0] && c.cle === parts[1] && ((c.type === 'NUIT') === (parts[2] === 'Nuit')); });
  if (!crs.length) throw new Error('Cette garde n\'existe pas (ou plus).');
  return { garde: parts[0], cle: parts[1], nature: parts[2], creneaux: crs,
    debut: Math.min.apply(null, crs.map(function (c) { return c.debut; })), fin: Math.max.apply(null, crs.map(function (c) { return c.fin; })) };
}

// ======================= API : planning ===========================

/** Tutos (pages publiques du site d'accueil, dossier aide/). */
function urlAide_(d) { return d.urlAccueil ? d.urlAccueil.replace(/\/?(index\.html)?$/, '/') + 'aide/' : ''; }

function apiAccueil(jeton) {
  const ctx = contexte_(jeton);
  marquerOuverture_(ctx);
  const p = ctx.personne;
  return {
    nom: ctx.nom, prenom: ctx.nom.split(' ').filter(function (w) { return w !== w.toUpperCase(); }).join(' ') || ctx.nom,
    centre: ctx.d.centre, garde: ctx.maGarde, couleur: ctx.maGarde ? ctx.d.gardes[ctx.maGarde].couleur : '#5c5853',
    libelleGarde: ctx.maGarde ? 'Garde ' + ctx.maGarde : (p ? p.garde : ''),
    trinome: ctx.maGarde ? trinomeDe_(ctx.d, ctx.maGarde, ctx.nom, ctx.aujourdhui) : '',
    role: ctx.role, roleTxt: ctx.roleTxt, superAdmin: ctx.superAdmin,
    gere: ctx.gere, gardeDefaut: ctx.gardeDefaut,
    actives: infosVisibles_(ctx),
    gardes: gardesDeclarables_(ctx, ctx.nom).slice(0, 6),
    urlPlanning: urlTableur_(ctx), libTableur: libTableur_(ctx), urlAgenda: urlAgenda_(ctx.d, jeton), urlAide: urlAide_(ctx.d),
    nbBesoins: peutRenforcer_(ctx.d, ctx.nom) ? besoinsRenfort_(ctx, ctx.nom).filter(function (b) { return ctx.gere.indexOf(b.garde) < 0; }).length : 0,
    nbDemandes: demandesPour_(ctx, ctx.nom).filter(function (x) { return !x.volontaires.some(function (n) { return cleNom(n) === cleNom(ctx.nom); }); }).length,
    nbAValider: renfortsAValider_(ctx, null).length,
    isp: estIsp_(p) && /^[1-4]$/.test(ctx.maGarde),
    agendaGoogle: (abonnesAgenda_()[cleNom(ctx.nom)] || {}).email || '',
    agendaProche: (abonnesAgenda_()[cleNom(ctx.nom)] || {}).proche || '',
    urlPartage: urlPartage_(ctx.d, ctx.nom),
  };
}

/** Détail d'un créneau pour l'appli : blocs (posté, AST 1-3, stagiaire) avec places libres et renforts. */
function detailCreneau_(c) {
  const blocs = [];
  const bloc = function (code, titre, sous) {
    const lignes = [];
    c.positions.filter(function (p) { return p.role === code; }).forEach(function (p) {
      if (code === 'STAG') {
        p.segments.forEach(function (s) { if (s.nom) lignes.push({ texte: s.nom, etat: cleNom(s.nom) === cleNom(p.titulaire) ? 'normal' : 'remplace', detail: (s.d > c.debut || s.f < c.fin) ? hh(s.d) + ' – ' + hh(s.f) : '' }); });
        return;
      }
      if (p.renfort) { const s = p.segments[0]; lignes.push({ texte: s.nom, etat: 'renfort', detail: 'renfort' + ((s.d > c.debut || s.f < c.fin) ? ' ' + hh(s.d) + ' – ' + hh(s.f) : '') }); return; }
      if (p.segments.length === 1) {
        const s = p.segments[0];
        if (!s.nom) lignes.push({ texte: p.titulaire, etat: 'absent', detail: 'non remplacé' });
        else lignes.push({ texte: s.nom, etat: cleNom(s.nom) === cleNom(p.titulaire) ? 'normal' : 'remplace', detail: cleNom(s.nom) === cleNom(p.titulaire) ? '' : (s.echange ? 'échange avec ' : 'remplace ') + nomCourt(p.titulaire) });
      } else {
        lignes.push({ etat: p.segments.some(function (s) { return !s.nom; }) ? 'absent' : 'partiel', sous: p.segments.map(function (s) {
          return { texte: s.nom || (p.titulaire + ' · non remplacé'), detail: hh(s.d) + ' – ' + hh(s.f) };
        }) });
      }
    });
    if (code !== 'STAG') {
      (c.propositions || []).filter(function (x) { return x.role === code; }).forEach(function (x) { lignes.push({ texte: x.nom, etat: 'propose', detail: 'renfort proposé, à valider' }); });
      const libres = 3 - c.positions.filter(function (p) { return p.role === code; }).length - (c.propositions || []).filter(function (x) { return x.role === code; }).length;
      for (let i = 0; i < libres; i++) lignes.push({ texte: 'Place libre', etat: 'libre', detail: '' });
    }
    if (code === 'STAG') c.renforts.forEach(function (x) { lignes.push({ texte: x.nom, etat: 'normal', detail: (x.d > c.debut || x.f < c.fin) ? hh(x.d) + ' – ' + hh(x.f) : 'en plus' }); });
    if (lignes.length || code === 'STAG') blocs.push({ code: code, titre: titre, sous: sous, lignes: lignes });
  };
  if (c.poste !== null) bloc('POSTE', 'GARDE POSTÉE', 'en caserne');
  bloc('AST1', 'AST 1', '');
  bloc('AST2', 'AST 2', '');
  if (c.poste === null) bloc('AST3', 'AST 3', '');
  bloc('STAG', 'STAGIAIRE', '');
  blocs.push({ code: 'ISP', titre: 'ISP', sous: '', lignes: (c.isp || []).map(function (x) {
    return { texte: x.nom, etat: 'normal', detail: (x.d > c.debut || x.f < c.fin) ? hh(x.d) + ' – ' + hh(x.f) : '' };
  }) });
  if ((c.dispo || []).length) blocs.push({ code: 'DISPO', titre: 'DISPO', sous: 'en plus', lignes: c.dispo.map(function (n) { return { texte: n, etat: 'normal', detail: '' }; }) });
  return { type: c.type, onglet: LIB_TYPE[c.type] + ' · ' + hh(c.debut) + ' – ' + hh(c.fin), blocs: blocs, engins: enginsDe_(c) };
}

/** État de la garde d'un jour. Cloisonné : sa garde (ou une garde où l'on est de service ce jour-là). */
function apiEtat(jeton, cle, garde) {
  const ctx = contexte_(jeton);
  garde = gardeValide_(ctx, garde);
  const visible = ctx.visibles.indexOf(garde) >= 0;
  if (!visible && !(cle && aUnRole_(ctx, garde, cle))) {
    if (!ctx.gardeDefaut) throw new Error('Tu n\'es rattaché à aucune garde active.');
    garde = ctx.gardeDefaut;
  }
  const libre = ctx.visibles.indexOf(garde) >= 0;
  const jours = [];
  ctx.planning.creneaux.forEach(function (c) {
    if (c.garde !== garde || jours.indexOf(c.cle) >= 0) return;
    if (libre || rolesDe_(c, ctx.nom).length) jours.push(c.cle);
  });
  jours.sort();
  if (!jours.length) throw new Error('Pas de planning pour la garde ' + garde + '.');
  if (!cle || jours.indexOf(cle) < 0) cle = jours.filter(function (k) { return k >= ajouterJours(ctx.aujourdhui, -1); })[0] || jours[jours.length - 1];
  const i = jours.indexOf(cle);
  const crs = ctx.planning.creneaux.filter(function (c) { return c.cle === cle && c.garde === garde; });
  const j = jourSemaine(cle);
  const nomJour = JOURS[j].charAt(0).toUpperCase() + JOURS[j].slice(1);
  return {
    cle: cle, garde: garde, couleur: ctx.d.gardes[garde].couleur, precedent: i > 0 ? jours[i - 1] : null, suivant: i < jours.length - 1 ? jours[i + 1] : null,
    actives: infosVisibles_(ctx),
    titre: nomJour + ' ' + Number(cle.slice(8, 10)) + ' ' + MOIS[Number(cle.slice(5, 7)) - 1].toLowerCase(),
    sousTitre: 'Garde ' + garde + ' · ' + (crs[0] && crs[0].ferie ? crs[0].ferie : crs.some(function (c) { return c.weekend; }) ? 'week-end' : 'nuit'),
    creneaux: crs.map(detailCreneau_),
  };
}

/** Planning d'un mois pour une garde visible (sa garde, ou toutes pour le super admin). */
function apiPlanningMois(jeton, garde, mois) {
  const ctx = contexte_(jeton);
  garde = gardeValide_(ctx, garde);
  if (ctx.visibles.indexOf(garde) < 0) {
    if (!ctx.gardeDefaut) throw new Error('Tu n\'es rattaché à aucune garde active.');
    garde = ctx.gardeDefaut;
  }
  const crs = ctx.planning.creneaux.filter(function (c) { return c.garde === garde; });
  const lesMois = [];
  crs.forEach(function (c) { if (lesMois.indexOf(c.cle.slice(0, 7)) < 0) lesMois.push(c.cle.slice(0, 7)); });
  lesMois.sort();
  if (!lesMois.length) throw new Error('Pas de planning pour la garde ' + garde + '.');
  if (lesMois.indexOf(mois) < 0) mois = lesMois.filter(function (m) { return m >= ctx.aujourdhui.slice(0, 7); })[0] || lesMois[lesMois.length - 1];
  const i = lesMois.indexOf(mois);
  const jours = [];
  crs.filter(function (c) { return c.cle.slice(0, 7) === mois; }).forEach(function (c) {
    let j = jours[jours.length - 1];
    if (!j || j.cle !== c.cle) {
      const js = jourSemaine(c.cle);
      j = { cle: c.cle, titre: JOURS_COURTS[js] + ' ' + c.cle.slice(8, 10) + '/' + c.cle.slice(5, 7), ferie: c.ferie || '', passe: c.cle < ctx.aujourdhui, creneaux: [] };
      jours.push(j);
    }
    j.creneaux.push(detailCreneau_(c));
  });
  return { garde: garde, couleur: ctx.d.gardes[garde].couleur, mois: mois, libelle: MOIS[Number(mois.slice(5, 7)) - 1] + ' ' + mois.slice(0, 4),
    precedent: i > 0 ? lesMois[i - 1] : null, suivant: i < lesMois.length - 1 ? lesMois[i + 1] : null,
    actives: infosVisibles_(ctx), jours: jours, urlPlanning: urlTableur_(ctx), libTableur: libTableur_(ctx) };
}

/** Gardes que je peux déclarer (les miennes, ou toutes celles d'une garde que je gère en mode « pour quelqu'un »). */
function apiGardesADeclarer(jeton, pourAutrui, garde) {
  const ctx = contexte_(jeton);
  if (pourAutrui) {
    garde = gardeValide_(ctx, garde);
    exigerGestion_(ctx, garde);
    return gardesDeclarables_(ctx, null, garde);
  }
  return gardesDeclarables_(ctx, ctx.nom, null, true); // ISP et dispo ne « déclarent » pas d'absence
}

function apiPersonnesDeGarde(jeton, id) {
  const ctx = contexte_(jeton);
  const g = trouverGarde_(ctx, id);
  exigerGestion_(ctx, g.garde);
  const noms = [];
  g.creneaux.forEach(function (c) {
    c.positions.forEach(function (p) { p.segments.forEach(function (s) { if (s.nom && noms.indexOf(s.nom) < 0) noms.push(s.nom); }); });
  });
  return noms.sort();
}

/** Agents libres sur une garde pour remplacer « absent » : {egaux, autres, estStagiaire}. */
function candidatsLibres_(ctx, g, absent) {
  const pris = {};
  g.creneaux.forEach(function (c) {
    c.positions.forEach(function (p) { p.segments.forEach(function (s) { if (s.nom) pris[cleNom(s.nom)] = true; }); });
    c.renforts.forEach(function (x) { pris[cleNom(x.nom)] = true; });
  });
  const pa = ctx.d.personnes[cleNom(absent)];
  const estStagiaire = !!(pa && pa.stagiaire);
  const egaux = [], autres = [];
  const enDispo = {}; // agents de la garde en dispo sur ce créneau : proposés en premier
  g.creneaux.forEach(function (c) { (c.dispo || []).forEach(function (n) { enDispo[cleNom(n)] = true; }); });
  Object.keys(ctx.d.personnes).sort().forEach(function (k) {
    const p = ctx.d.personnes[k];
    if (pris[k] || k === cleNom(absent) || !p.disponible || indisponible_(ctx.d, p.nom, g.cle)) return;
    if (estStagiaire !== !!p.stagiaire || estIsp_(p)) return; // un ISP ne remplace pas un sapeur-pompier
    if (estStagiaire) { egaux.push({ nom: p.nom, info: personneInfo_(ctx.d, p.nom) }); return; }
    const manque = pa ? competencesManquantes(pa, p) : [];
    const dispo = enDispo[k] ? '🟢 en dispo sur cette garde · ' : '';
    if (!manque.length && p.renseigne) egaux.push({ nom: p.nom, info: dispo + personneInfo_(ctx.d, p.nom), dispo: !!dispo });
    else autres.push({ nom: p.nom, info: dispo + (p.renseigne ? libGarde(p.garde) + ' · sans ' + manque.join(', ') : 'Compétences non renseignées'), dispo: !!dispo });
  });
  const dispoDabord = function (a, b) { return (b.dispo ? 1 : 0) - (a.dispo ? 1 : 0); }; // tri stable : ordre alphabétique conservé
  egaux.sort(dispoDabord); autres.sort(dispoDabord);
  return { egaux: egaux, autres: autres, estStagiaire: estStagiaire };
}

/** Remplaçants possibles (tout le centre), compétence égale d'abord, puis échanges avec un collègue de garde. */
function apiCandidats(jeton, id, absent) {
  const ctx = contexte_(jeton);
  const g = trouverGarde_(ctx, id);
  absent = absent && peutGerer_(ctx, g.garde) ? absent : ctx.nom;
  const lib = candidatsLibres_(ctx, g, absent);
  const egaux = lib.egaux, autres = lib.autres, estStagiaire = lib.estStagiaire;
  const echanges = [];
  if (!estStagiaire) {
    const monRole = {};
    g.creneaux.forEach(function (c) { rolesDe_(c, absent).forEach(function (r) { monRole[r.role] = true; }); });
    const vus = {};
    g.creneaux.forEach(function (c) {
      c.positions.forEach(function (p) {
        if (p.role === 'STAG' || monRole[p.role]) return;
        p.segments.forEach(function (s) {
          if (!s.nom || cleNom(s.nom) === cleNom(absent) || vus[cleNom(s.nom)]) return;
          vus[cleNom(s.nom)] = true;
          echanges.push({ nom: s.nom, info: 'Est en ' + LIB_ROLE[p.role] + ' · vous échangez vos places' });
        });
      });
    });
  }
  return { absent: absent, estStagiaire: estStagiaire, egaux: egaux, autres: autres, echanges: echanges, debut: g.debut, fin: g.fin };
}

/** Enregistre une déclaration. data = {id, absent, remplacant, debut, fin}. */
function apiDeclarer(jeton, data) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    let ctx = contexte_(jeton);
    const g = trouverGarde_(ctx, data.id);
    const absent = data.absent && peutGerer_(ctx, g.garde) ? nettoyer(data.absent) : ctx.nom;
    if (!g.creneaux.some(function (c) { return rolesDe_(c, absent).length; })) throw new Error(absent + ' n\'est pas de garde sur ce créneau.');
    const remplacant = nettoyer(data.remplacant || '');
    if (remplacant && !ctx.d.personnes[cleNom(remplacant)]) throw new Error('Remplaçant inconnu.');
    if (remplacant && indisponible_(ctx.d, remplacant, g.cle)) throw new Error(remplacant + ' est déclaré(e) indisponible ce jour-là.');
    const partiel = data.debut !== null && data.debut !== undefined && (data.debut > g.debut || data.fin < g.fin);
    const fmt = function (h) { const x = ((h % 24) + 24) % 24; return pad2(Math.floor(x)) + ':' + pad2(Math.round((x % 1) * 60)); };
    const ferie = (ctx.d.calendrier.filter(function (x) { return x.cle === g.cle && x.garde === g.garde; })[0] || {}).ferie || '';
    const sh = feuille(ctx.ss, ONGLET.REMP);
    const ligne = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(ligne, 1, 1, ENTETE_REMP.length).setNumberFormat('@').setValues([[
      libelleDate(g.cle, ferie, g.garde), g.garde, g.nature, absent, remplacant,
      partiel ? fmt(data.debut) : '', partiel ? fmt(data.fin) : '',
      'via appli · ' + Utilities.formatDate(new Date(), ctx.d.tz, 'dd/MM HH:mm'), '', ctx.nom, '',
    ]]);
    demanderRecalcul_([g.cle.slice(0, 7)].concat(g.creneaux.map(function (c) { return c.mois; })), true);

    ctx = contexte_(jeton);
    const r = ctx.d.remplacements.filter(function (x) { return x.ligne === ligne; })[0];
    const statut = r ? r.statut.join(' · ') : '';
    const engins = trouverGarde_(ctx, data.id).creneaux.map(enginsDe_);
    const pire = engins.filter(function (e) { return e.niveau === 'ko'; })[0] || engins.filter(function (e) { return e.niveau === 'moyen'; })[0] || engins[0];
    const horaire = partiel ? hh(data.debut) + ' – ' + hh(data.fin) : hh(g.debut) + ' – ' + hh(g.fin);
    const quand = JOURS_COURTS[jourSemaine(g.cle)].toLowerCase() + ' ' + g.cle.slice(8, 10) + '/' + g.cle.slice(5, 7) + ' · ' + g.nature.toLowerCase() + ' ' + horaire;
    const estEchange = !!(r && r.echange);
    notifier_(ctx, g.garde, '[Garde ' + g.garde + '] ' + (estEchange ? 'Échange ' + nomCourt(absent) + ' ↔ ' + nomCourt(remplacant) + ' · ' + quand
      : nomCourt(absent) + ' absent ' + quand + (remplacant ? ' → ' + nomCourt(remplacant) : ' · NON REMPLACÉ')),
      '<p><b>' + echapper_(absent) + '</b> ne peut pas assurer la garde du <b>' + echapper_(quand) + '</b>.</p>' +
      '<p>Remplaçant : <b>' + echapper_(remplacant || 'pas encore trouvé') + '</b></p>' +
      '<p>Engins : <b>' + echapper_(pire.texte) + '</b>' + (pire.messages.length ? '<br>' + pire.messages.map(echapper_).join('<br>') : '') + '</p>' +
      '<p>Contrôle : ' + echapper_(statut) + '</p><p style="color:#777">Déclaré par ' + echapper_(ctx.nom) + ' via l\'appli.</p>');
    return { ok: true, absent: absent, remplacant: remplacant, quand: quand, statut: statut, echange: estEchange,
      niveau: /⛔/.test(statut) ? 'ko' : /⚠/.test(statut) ? 'moyen' : 'ok', engins: pire, garde: g.garde, cle: g.cle };
  } finally {
    lock.releaseLock();
  }
}

// ===================== DEMANDES DE REMPLACEMENT =====================
//
// L'agent demande un remplaçant : la demande NE TOUCHE PAS au planning (il reste sur sa garde
// tant qu'il n'a pas choisi). Rien n'est envoyé à la création : l'agent partage lui-même la demande
// dans le groupe WhatsApp. Les agents libres répondent « Moi » dans l'appli ; le demandeur choisit,
// et c'est alors une déclaration ordinaire (e-mail aux prévenus de la garde, agendas à jour).
// Onglet « Demandes » : ignoré par le moteur du planning.

const ONGLET_DEMANDES = 'Demandes';
const ENTETE_DEM = ['N°', 'Créée le', 'Demandeur', 'Garde', 'Date', 'Créneau', 'De', 'À', 'Volontaires', 'Statut', 'Remplaçant', 'Id'];
const COL_DEM = { VOL: 9, STATUT: 10, REMPL: 11 };

function feuilleDemandes_(ss) {
  let sh = ss.getSheetByName(ONGLET_DEMANDES);
  if (!sh) {
    sh = ss.insertSheet(ONGLET_DEMANDES);
    sh.getRange(1, 1, 1, ENTETE_DEM.length).setValues([ENTETE_DEM]).setFontWeight('bold').setBackground('#efefef');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Demandes ouvertes et toujours valables (à venir, le demandeur est toujours sur la garde). */
function demandesActives_(ctx) {
  const sh = ctx.ss.getSheetByName(ONGLET_DEMANDES);
  if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, ENTETE_DEM.length).getValues();
  const out = [];
  v.forEach(function (r, i) {
    if (nettoyer(r[9]) !== 'Ouverte') return;
    const parts = String(r[11]).split('|');
    if (parts.length < 3 || parts[1] < ctx.aujourdhui) return;
    let g;
    try { g = trouverGarde_(ctx, parts.slice(0, 3).join('|')); } catch (e) { return; }
    const demandeur = nettoyer(r[2]);
    const roles = [];
    g.creneaux.forEach(function (c) { rolesDe_(c, demandeur).forEach(function (x) { if (x.role !== 'DISPO' && x.role !== 'ISP') roles.push(x); }); });
    if (!roles.length) return; // il s'est fait remplacer autrement, ou n'est plus de garde
    const de = parts[3] !== undefined && parts[3] !== '' ? Number(parts[3]) : null;
    const a = parts[4] !== undefined && parts[4] !== '' ? Number(parts[4]) : null;
    out.push({ ligne: i + 2, num: String(r[0]), demandeur: demandeur, g: g, gid: parts.slice(0, 3).join('|'), de: de, a: a,
      roles: roles, volontaires: String(r[8] || '').split(',').map(nettoyer).filter(Boolean) });
  });
  return out;
}

function quandDemande_(dem) {
  const g = dem.g, de = dem.de !== null ? dem.de : g.debut, a = dem.a !== null ? dem.a : g.fin;
  return JOURS_COURTS[jourSemaine(g.cle)].toLowerCase() + ' ' + g.cle.slice(8, 10) + '/' + g.cle.slice(5, 7) + ' · ' +
    (g.nature === 'Nuit' ? 'nuit' : 'jour') + ' ' + hh(de) + ' – ' + hh(a);
}
function rolesDemande_(dem) {
  const t = [];
  dem.roles.forEach(function (r) { const x = LIB_ROLE_COURT_[r.role] || r.role; if (t.indexOf(x) < 0) t.push(x); });
  return t.join(' / ');
}

/** Vue d'une demande. Pour le demandeur : volontaires avec compétences et « toujours libre ». */
function vueDemande_(ctx, dem, avecVolontaires) {
  const g = dem.g, quand = quandDemande_(dem), roles = rolesDemande_(dem);
  const v = { num: dem.num, garde: g.garde, couleur: ctx.d.gardes[g.garde].couleur, cle: g.cle,
    jourCourt: JOURS_COURTS[jourSemaine(g.cle)], jourNum: g.cle.slice(8, 10), mois: moisCourt_(g.cle),
    libelle: (g.nature === 'Nuit' ? 'Nuit' : 'Jour'), horaire: hh(dem.de !== null ? dem.de : g.debut) + ' – ' + hh(dem.a !== null ? dem.a : g.fin),
    quand: quand, roles: roles, demandeur: dem.demandeur, nb: dem.volontaires.length,
    moi: dem.volontaires.some(function (n) { return cleNom(n) === cleNom(ctx.nom); }),
    texte: '🚒 Qui peut me remplacer ' + quand + ' (' + roles + ', garde ' + g.garde + ') ? Réponds « Moi » dans l\'appli des gardes, rubrique ➕ Renforts. Merci 🙏' };
  if (avecVolontaires) {
    const lib = candidatsLibres_(ctx, g, dem.demandeur);
    v.volontaires = dem.volontaires.map(function (n) {
      const e = lib.egaux.filter(function (x) { return cleNom(x.nom) === cleNom(n); })[0];
      const o = lib.autres.filter(function (x) { return cleNom(x.nom) === cleNom(n); })[0];
      return { nom: n, libre: !!(e || o), egal: !!e, info: (e || o) ? (e || o).info : 'N\'est plus libre sur ce créneau' };
    });
  }
  return v;
}

function demandeParNum_(ctx, num) {
  const dem = demandesActives_(ctx).filter(function (x) { return x.num === String(num); })[0];
  if (!dem) throw new Error('Cette demande est close (pourvue, annulée ou passée).');
  return dem;
}
function peutRepondre_(ctx, dem, nom) {
  if (cleNom(nom) === cleNom(dem.demandeur)) return false;
  const lib = candidatsLibres_(ctx, dem.g, dem.demandeur);
  return lib.egaux.concat(lib.autres).some(function (x) { return cleNom(x.nom) === cleNom(nom); });
}
/** Demandes auxquelles cet agent peut répondre (ou a répondu). */
function demandesPour_(ctx, nom) {
  return demandesActives_(ctx).filter(function (dem) {
    return dem.volontaires.some(function (n) { return cleNom(n) === cleNom(nom); }) || peutRepondre_(ctx, dem, nom);
  });
}

/** Ouvre une demande pour soi. data = {id, debut, fin}. Aucun e-mail. */
function apiDemander(jeton, data) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const g = trouverGarde_(ctx, data.id);
    const p = ctx.d.personnes[cleNom(ctx.nom)];
    if (p && (p.stagiaire || estIsp_(p))) throw new Error('Les stagiaires et ISP n\'ont pas de remplaçant obligatoire.');
    if (!g.creneaux.some(function (c) { return rolesDe_(c, ctx.nom).some(function (r) { return r.role !== 'DISPO' && r.role !== 'ISP'; }); })) throw new Error('Tu n\'es pas de garde sur ce créneau.');
    if (demandesActives_(ctx).some(function (x) { return x.gid === g.garde + '|' + g.cle + '|' + g.nature && cleNom(x.demandeur) === cleNom(ctx.nom); }))
      throw new Error('Tu as déjà une demande ouverte pour cette garde : elle est dans « Mes déclarations ».');
    const partiel = data.debut !== null && data.debut !== undefined && (data.debut > g.debut || data.fin < g.fin);
    const ferie = (ctx.d.calendrier.filter(function (x) { return x.cle === g.cle && x.garde === g.garde; })[0] || {}).ferie || '';
    const num = Date.now().toString(36);
    const fmt = function (h) { const x = ((h % 24) + 24) % 24; return pad2(Math.floor(x)) + ':' + pad2(Math.round((x % 1) * 60)); };
    const sh = feuilleDemandes_(ctx.ss);
    const ligne = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(ligne, 1, 1, ENTETE_DEM.length).setNumberFormat('@').setValues([[
      num, Utilities.formatDate(new Date(), ctx.d.tz, 'dd/MM/yyyy HH:mm'), ctx.nom, g.garde, libelleDate(g.cle, ferie, g.garde), g.nature,
      partiel ? fmt(data.debut) : '', partiel ? fmt(data.fin) : '', '', 'Ouverte', '',
      [g.garde, g.cle, g.nature, partiel ? data.debut : '', partiel ? data.fin : ''].join('|'),
    ]]);
    return vueDemande_(ctx, demandeParNum_(ctx, num), false);
  } finally {
    lock.releaseLock();
  }
}

/** « Moi » (oui = true) ou retrait de sa réponse. Aucun e-mail. */
function apiRepondreDemande(jeton, num, oui) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const dem = demandeParNum_(ctx, num);
    let vol = dem.volontaires.filter(function (n) { return cleNom(n) !== cleNom(ctx.nom); });
    if (oui) {
      if (!peutRepondre_(ctx, dem, ctx.nom)) throw new Error('Tu n\'es pas libre sur ce créneau (ou tu es déjà de garde).');
      vol.push(ctx.nom);
    }
    feuilleDemandes_(ctx.ss).getRange(dem.ligne, COL_DEM.VOL).setNumberFormat('@').setValue(vol.join(', '));
    return { ok: true, nb: vol.length };
  } finally {
    lock.releaseLock();
  }
}

/** Le demandeur choisit son remplaçant : déclaration ordinaire (e-mail aux prévenus), demande pourvue. */
function apiChoisirDemande(jeton, num, nom) {
  const ctx = contexte_(jeton);
  const dem = demandeParNum_(ctx, num);
  if (cleNom(dem.demandeur) !== cleNom(ctx.nom)) throw new Error('Seul ' + nomCourt(dem.demandeur) + ' peut choisir son remplaçant.');
  if (!dem.volontaires.some(function (n) { return cleNom(n) === cleNom(nom); })) throw new Error(nom + ' n\'a pas répondu à cette demande.');
  if (!peutRepondre_(ctx, dem, nom)) throw new Error(nomCourt(nom) + ' n\'est plus libre sur ce créneau.');
  const r = apiDeclarer(jeton, { id: dem.gid, remplacant: nom, debut: dem.de, fin: dem.a });
  const lock = LockService.getDocumentLock();
  if (lock.tryLock(25000)) {
    try {
      const sh = feuilleDemandes_(ctx.ss);
      sh.getRange(dem.ligne, COL_DEM.STATUT, 1, 2).setNumberFormat('@').setValues([['Pourvue', nettoyer(nom)]]);
    } finally { lock.releaseLock(); }
  }
  notifierAgent_(ctx, nom, '[Garde ' + dem.g.garde + '] Tu remplaces ' + nomCourt(ctx.nom) + ' · ' + quandDemande_(dem),
    '<p><b>' + echapper_(ctx.nom) + '</b> t\'a choisi(e) pour le remplacer : <b>' + echapper_(quandDemande_(dem)) + '</b> (' + echapper_(rolesDemande_(dem)) + ', garde ' + echapper_(dem.g.garde) + ').</p>' +
    '<p>C\'est dans ton planning et ton agenda. Merci !</p>');
  return r;
}

/** Le demandeur retire sa demande (il garde sa garde). Aucun e-mail. */
function apiAnnulerDemande(jeton, num) {
  const ctx = contexte_(jeton);
  const dem = demandeParNum_(ctx, num);
  if (cleNom(dem.demandeur) !== cleNom(ctx.nom)) throw new Error('Seul ' + nomCourt(dem.demandeur) + ' peut retirer sa demande.');
  feuilleDemandes_(ctx.ss).getRange(dem.ligne, COL_DEM.STATUT).setNumberFormat('@').setValue('Annulée');
  return { ok: true };
}

// ======================= ÉCHANGE DE WEEK-END =======================
//
// Un agent cède tout son week-end de garde à un agent d'une autre garde, et prend (ou non) un
// week-end de celui-ci en retour. Mêmes lignes que des déclarations ordinaires dans Remplacements
// (une par nuit / jour), regroupées par une étiquette dans le commentaire : un seul e-mail aux
// prévenus des deux gardes, annulation en une fois. Les agendas suivent le planning.

const TAG_ECHANGE = '🔁 échange week-end #';
const HORIZON_ECHANGE = 366;
const LIB_CRENEAU_WE = { NUIT: 'nuit', JOUR: 'jour', MATIN: 'matin', APREM: 'après-midi' };

const MOIS_COURTS_ = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
function moisCourt_(k) { return MOIS_COURTS_[Number(k.slice(5, 7)) - 1]; }
function plageWe_(du, au) {
  const j = function (k) { return String(Number(k.slice(8, 10))); };
  return du.slice(0, 7) === au.slice(0, 7) ? j(du) + ' → ' + j(au) + ' ' + moisCourt_(au) : j(du) + ' ' + moisCourt_(du) + ' → ' + j(au) + ' ' + moisCourt_(au);
}

/** Week-ends de garde à venir d'un agent, dans sa garde : {id: garde|vendredi, garde, du, au, decl: [{id, cle, nature, ferie, creneaux, lignes}]}. */
function weekendsDe_(ctx, nom) {
  const fin = ajouterJours(ctx.aujourdhui, HORIZON_ECHANGE), par = {}, ordre = [];
  const p = ctx.d.personnes[cleNom(nom)];
  // Étendue de chaque week-end (vendredi → dernier férié rattaché) : la nuit d'un lundi de Pâques en fait partie
  const etendue = {}, weDe = {};
  ctx.planning.creneaux.forEach(function (c) {
    if (!c.weekend) return;
    const id = c.garde + '|' + (c.vendredi || c.ferieRattache || ajouterJours(c.cle, -((jourSemaine(c.cle) + 2) % 7)));
    const e = etendue[id] = etendue[id] || { du: c.cle, au: c.cle };
    if (c.cle < e.du) e.du = c.cle;
    if (c.cle > e.au) e.au = c.cle;
  });
  Object.keys(etendue).forEach(function (id) {
    for (let k = etendue[id].du; k <= etendue[id].au; k = ajouterJours(k, 1)) weDe[id.split('|')[0] + '|' + k] = id;
  });
  ctx.planning.creneaux.forEach(function (c) {
    if (c.cle < ctx.aujourdhui || c.cle > fin) return;
    const id = weDe[c.garde + '|' + c.cle];
    if (!id || !p || c.garde !== gardeAu_(ctx.d, p, c.cle)) return; // les week-ends de SA garde (pas ceux pris en échange)
    const roles = rolesDe_(c, nom).filter(function (r) { return r.role !== 'ISP' && r.role !== 'DISPO'; });
    if (!roles.length) return;
    const ven = id.split('|')[1];
    let w = par[id];
    if (!w) { w = par[id] = { id: id, garde: c.garde, vendredi: ven, du: c.cle, au: c.cle, decl: [] }; ordre.push(w); }
    if (c.cle < w.du) w.du = c.cle;
    if (c.cle > w.au) w.au = c.cle;
    const nature = c.type === 'NUIT' ? 'Nuit' : 'Jour', k = c.garde + '|' + c.cle + '|' + nature;
    let x = w.decl.filter(function (y) { return y.id === k; })[0];
    if (!x) { x = { id: k, cle: c.cle, nature: nature, ferie: c.ferie || '', creneaux: [], lignes: [] }; w.decl.push(x); }
    x.creneaux.push(c);
    roles.forEach(function (r) {
      x.lignes.push({ cle: c.cle, date: JOURS_COURTS[jourSemaine(c.cle)] + ' ' + c.cle.slice(8, 10),
        libelle: LIB_CRENEAU_WE[c.type] + ' ' + hh(r.d) + ' – ' + hh(r.f) + (c.ferie ? ' · ' + c.ferie : ''), role: r.role, roleTxt: LIB_ROLE_COURT_[r.role] || r.role, debut: r.d });
    });
  });
  ordre.forEach(function (w) {
    w.decl.sort(function (a, b) { return a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : (a.nature === 'Nuit') - (b.nature === 'Nuit'); });
  });
  return ordre.sort(function (a, b) { return a.du < b.du ? -1 : 1; });
}
const LIB_ROLE_COURT_ = { POSTE: 'Posté', AST1: 'AST 1', AST2: 'AST 2', AST3: 'AST 3', STAG: 'Stagiaire' };

/** Vue d'un week-end pour l'appli. */
function vueWe_(ctx, w) {
  const lignes = [];
  w.decl.forEach(function (x) { x.lignes.forEach(function (l) { lignes.push(l); }); });
  lignes.sort(function (a, b) { return a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : a.debut - b.debut; });
  return { id: w.id, garde: w.garde, couleur: ctx.d.gardes[w.garde].couleur, du: w.du, au: w.au,
    jourCourt: JOURS_COURTS[jourSemaine(w.du)], jourNum: w.du.slice(8, 10), mois: moisCourt_(w.du),
    libelle: 'Week-end · ' + plageWe_(w.du, w.au), plage: plageWe_(w.du, w.au), nb: lignes.length,
    lignes: lignes.map(function (l) { return { date: l.date, libelle: l.libelle, role: l.role, roleTxt: l.roleTxt }; }) };
}

/** L'agent est-il déjà pris (ou indisponible) sur l'un des créneaux de ce week-end ? */
function occupeSurWe_(ctx, nom, w) {
  const k = cleNom(nom);
  if (!ctx.parCle) { ctx.parCle = {}; ctx.planning.creneaux.forEach(function (c) { (ctx.parCle[c.cle] = ctx.parCle[c.cle] || []).push(c); }); }
  return w.decl.some(function (x) {
    if (indisponible_(ctx.d, nom, x.cle)) return true;
    return x.creneaux.some(function (cw) {
      return (ctx.parCle[cw.cle] || []).some(function (c) {
        if (c.fin <= cw.debut || cw.fin <= c.debut) return false;
        return rolesDe_(c, nom).some(function (r) { return r.role !== 'DISPO' && r.d < cw.fin && cw.debut < r.f; }) ||
          (c.propositions || []).some(function (p) { return cleNom(p.nom) === k; });
      });
    });
  });
}

/** Agent concerné : soi-même, ou un agent d'une garde qu'on gère. */
function agentEchange_(ctx, absent) {
  absent = nettoyer(absent || '') || ctx.nom;
  const p = ctx.d.personnes[cleNom(absent)];
  if (!p) throw new Error(absent + ' n\'est pas dans l\'effectif.');
  if (cleNom(p.nom) !== cleNom(ctx.nom) && !peutGerer_(ctx, p.garde)) throw new Error('Tu ne peux faire un échange que pour toi, ou pour un agent de ta garde.');
  return p;
}
function weekendTrouve_(ctx, nom, id) {
  const w = weekendsDe_(ctx, nom).filter(function (x) { return x.id === id; })[0];
  if (!w) throw new Error('Ce week-end n\'est plus dans le planning de ' + nomCourt(nom) + ', recharge la page.');
  return w;
}

/** Agents d'une garde (pour le chef qui fait l'échange à la place d'un agent). */
function apiEchangeAgents(jeton, garde) {
  const ctx = contexte_(jeton);
  garde = gardeValide_(ctx, garde);
  exigerGestion_(ctx, garde);
  return { garde: garde, agents: Object.keys(ctx.d.personnes).map(function (k) { return ctx.d.personnes[k]; })
    .filter(function (p) { return p.garde === garde && p.disponible && !estIsp_(p); })
    .sort(function (a, b) { return a.nom < b.nom ? -1 : 1; }).map(function (p) { return p.nom; }) };
}

/** Étape 1 : les week-ends de garde à venir de l'agent. */
function apiEchangeWeekends(jeton, absent) {
  const ctx = contexte_(jeton);
  const p = agentEchange_(ctx, absent);
  return { absent: p.nom, moi: cleNom(p.nom) === cleNom(ctx.nom), garde: p.garde,
    weekends: weekendsDe_(ctx, p.nom).map(function (w) { return vueWe_(ctx, w); }) };
}

/** Étape 2 : agents des autres gardes, libres sur tout le week-end. */
function apiEchangeCandidats(jeton, weId, absent) {
  const ctx = contexte_(jeton);
  const pa = agentEchange_(ctx, absent);
  const w = weekendTrouve_(ctx, pa.nom, weId);
  const egaux = [], autres = [];
  Object.keys(ctx.d.personnes).sort().forEach(function (k) {
    const p = ctx.d.personnes[k];
    if (k === cleNom(pa.nom) || !p.disponible || !/^[1-4]$/.test(p.garde) || p.garde === w.garde || estIsp_(p) || !!p.stagiaire !== !!pa.stagiaire) return;
    if (occupeSurWe_(ctx, p.nom, w)) return;
    const manque = pa.stagiaire ? [] : competencesManquantes(pa, p);
    if (!manque.length && (p.renseigne || pa.stagiaire)) egaux.push({ nom: p.nom, garde: p.garde, info: personneInfo_(ctx.d, p.nom), manque: [] });
    else autres.push({ nom: p.nom, garde: p.garde, info: libGarde(p.garde) + ' · ' + (p.renseigne ? 'sans ' + manque.join(', ') : 'compétences non renseignées'), manque: manque });
  });
  return { absent: pa.nom, estStagiaire: !!pa.stagiaire, we: vueWe_(ctx, w), egaux: egaux, autres: autres };
}

/** Étape 3 : week-ends de garde du collègue où l'agent est libre (pour l'échange en retour). */
function apiEchangeRetours(jeton, weId, absent, collegue) {
  const ctx = contexte_(jeton);
  const pa = agentEchange_(ctx, absent);
  const w = weekendTrouve_(ctx, pa.nom, weId);
  const pc = ctx.d.personnes[cleNom(collegue)];
  if (!pc) throw new Error('Collègue inconnu.');
  const manque = pa.stagiaire ? [] : competencesManquantes(pc, pa);
  const retours = weekendsDe_(ctx, pc.nom).filter(function (x) { return x.garde !== w.garde && !occupeSurWe_(ctx, pa.nom, x); })
    .map(function (x) { return vueWe_(ctx, x); });
  return { absent: pa.nom, collegue: pc.nom, we: vueWe_(ctx, w), retours: retours, manque: manque };
}

/** Enregistre l'échange. data = {we, absent, remplacant, retour (id du week-end du collègue, ou '')}. */
function apiEchangerWeekend(jeton, data) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    let ctx = contexte_(jeton);
    const pa = agentEchange_(ctx, data.absent);
    const w = weekendTrouve_(ctx, pa.nom, data.we);
    const pb = ctx.d.personnes[cleNom(data.remplacant)];
    if (!pb || !pb.disponible) throw new Error('Remplaçant inconnu.');
    if (pb.garde === w.garde) throw new Error('L\'échange de week-end se fait avec un agent d\'une autre garde. Dans ta garde, échange créneau par créneau.');
    if (occupeSurWe_(ctx, pb.nom, w)) throw new Error(pb.nom + ' n\'est plus libre sur tout ce week-end, recharge la page.');
    let w2 = null;
    if (data.retour) {
      w2 = weekendTrouve_(ctx, pb.nom, data.retour);
      if (w2.garde === w.garde) throw new Error('Le week-end en retour doit être dans une autre garde.');
      if (occupeSurWe_(ctx, pa.nom, w2)) throw new Error(pa.nom + ' n\'est pas libre sur le week-end en retour, recharge la page.');
    }
    const tag = TAG_ECHANGE + Date.now().toString(36);
    const quand = Utilities.formatDate(new Date(), ctx.d.tz, 'dd/MM HH:mm');
    const lignes = [], mois = [];
    const ajouter = function (we, absent, rempl) {
      we.decl.forEach(function (x) {
        lignes.push([libelleDate(x.cle, x.ferie, we.garde), we.garde, x.nature, absent, rempl, '', '', tag + ' · via appli · ' + quand, '', ctx.nom, '']);
        x.creneaux.forEach(function (c) { if (mois.indexOf(c.mois) < 0) mois.push(c.mois); });
        if (mois.indexOf(x.cle.slice(0, 7)) < 0) mois.push(x.cle.slice(0, 7));
      });
    };
    ajouter(w, pa.nom, pb.nom);
    if (w2) ajouter(w2, pb.nom, pa.nom);
    const sh = feuille(ctx.ss, ONGLET.REMP);
    const premiere = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(premiere, 1, lignes.length, ENTETE_REMP.length).setNumberFormat('@').setValues(lignes);
    demanderRecalcul_(mois, true);

    ctx = contexte_(jeton);
    const statuts = ctx.d.remplacements.filter(function (r) { return r.ligne >= premiere && r.ligne < premiere + lignes.length; })
      .map(function (r) { return r.statut.join(' · '); });
    const alerte = statuts.filter(function (s, i) { return /⚠|⛔/.test(s) && statuts.indexOf(s) === i; });
    const vw = vueWe_(ctx, w), vw2 = w2 ? vueWe_(ctx, w2) : null;
    const bloc = function (v, absent, rempl) {
      return '<p><b>' + echapper_(libGarde(v.garde) + ' · week-end ' + v.plage) + '</b> : <b>' + echapper_(rempl) + '</b> remplace ' + echapper_(absent) + '<br>' +
        v.lignes.map(function (l) { return echapper_(l.date + ' · ' + l.libelle + ' · ' + l.roleTxt); }).join('<br>') + '</p>';
    };
    notifier_(ctx, w2 ? [w.garde, w2.garde] : w.garde, '[Garde ' + w.garde + (w2 ? ' ↔ ' + w2.garde : '') + '] 🔁 Échange de week-end : ' + nomCourt(pa.nom) + (w2 ? ' ↔ ' : ' → ') + nomCourt(pb.nom),
      bloc(vw, pa.nom, pb.nom) + (vw2 ? bloc(vw2, pb.nom, pa.nom) : '<p>Pas d\'échange en retour.</p>') +
      '<p>Contrôle : ' + echapper_(alerte.length ? alerte.join(' · ') : '✅ compétences équivalentes') + '</p><p style="color:#777">Déclaré par ' + echapper_(ctx.nom) + ' via l\'appli.</p>');
    return { ok: true, absent: pa.nom, remplacant: pb.nom, we: vw, retour: vw2, alertes: alerte, n: lignes.length };
  } finally { lock.releaseLock(); }
}

/** Annule tout un échange de week-end (toutes ses lignes). */
function apiAnnulerEchange(jeton, tag) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const rs = ctx.d.remplacements.filter(function (r) { return tag && r.echange === tag; });
    if (!rs.length) throw new Error('Cet échange n\'existe plus, recharge la page.');
    const moi = rs.some(function (r) { return [r.par, r.titulaire, r.remplacant].some(function (n) { return cleNom(n) === cleNom(ctx.nom); }); });
    if (!moi && !rs.some(function (r) { return peutGerer_(ctx, r.garde); })) throw new Error('Tu ne peux annuler que tes propres échanges.');
    const sh = feuille(ctx.ss, ONGLET.REMP);
    rs.map(function (r) { return r.ligne; }).sort(function (a, b) { return b - a; }).forEach(function (l) { sh.deleteRow(l); });
    const mois = [], gardes = [];
    rs.forEach(function (r) {
      [r.cle.slice(0, 7), ajouterJours(r.cle, 2).slice(0, 7)].forEach(function (m) { if (mois.indexOf(m) < 0) mois.push(m); });
      if (gardes.indexOf(r.garde) < 0) gardes.push(r.garde);
    });
    demanderRecalcul_(mois, true);
    const a = rs[0];
    notifier_(ctx, gardes, '[Garde ' + gardes.join(' ↔ ') + '] 🔁 Échange de week-end annulé : ' + nomCourt(a.titulaire) + ' / ' + nomCourt(a.remplacant),
      '<p>L\'échange de week-end entre <b>' + echapper_(a.titulaire) + '</b> et <b>' + echapper_(a.remplacant) + '</b> est annulé : chacun reprend ses gardes.</p>' +
      '<p style="color:#777">Annulé par ' + echapper_(ctx.nom) + '.</p>');
    return { ok: true, n: rs.length };
  } finally { lock.releaseLock(); }
}

/** Mes déclarations à venir (et celles des gardes que je gère). */
function apiMesDeclarations(jeton, avecDemandes) {
  const ctx = contexte_(jeton);
  const out = [];
  ctx.d.remplacements.forEach(function (r) {
    if (!r.cle || r.cle < ctx.aujourdhui) return;
    const moi = cleNom(r.par) === cleNom(ctx.nom) || cleNom(r.titulaire) === cleNom(ctx.nom) || ((r.renfort || r.isp || r.echange) && cleNom(r.remplacant) === cleNom(ctx.nom));
    if (!moi && !peutGerer_(ctx, r.garde)) return;
    out.push({ ligne: r.ligne, cle: r.cle, garde: r.garde, date: libelleDate(r.cle, '', r.garde), creneau: LIB_TYPE[r.creneau] || '', echange: r.echange || '',
      absent: libelleAbsent_(r), remplacant: r.remplacant, renfort: !!r.renfort,
      horaire: r.de !== null ? hh(r.de) + ' – ' + hh(r.a) : '', statut: r.statut.join(' · '), moi: moi });
  });
  // statuts : recalculés par contexte_ (appliquerRemplacements a rempli r.statut)
  out.sort(function (a, b) { return a.cle < b.cle ? -1 : 1; });
  if (!avecDemandes) return out;
  const demandes = demandesActives_(ctx).filter(function (x) { return cleNom(x.demandeur) === cleNom(ctx.nom); })
    .sort(function (a, b) { return a.g.cle < b.g.cle ? -1 : 1; }).map(function (x) { return vueDemande_(ctx, x, true); });
  return { decls: out, demandes: demandes };
}

/** « Je reprends ma garde » : supprime la déclaration. */
function apiAnnuler(jeton, ligne, cle, absent) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const sh = feuille(ctx.ss, ONGLET.REMP);
    const r = ctx.d.remplacements.filter(function (x) { return x.ligne === ligne; })[0];
    if (!r || r.cle !== cle || cleNom(libelleAbsent_(r)) !== cleNom(absent)) throw new Error('Cette déclaration a changé entre-temps, recharge la page.');
    const moi = cleNom(r.par) === cleNom(ctx.nom) || cleNom(r.titulaire) === cleNom(ctx.nom) || (r.renfort && cleNom(r.remplacant) === cleNom(ctx.nom));
    if (!moi && !peutGerer_(ctx, r.garde)) throw new Error('Tu ne peux annuler que tes propres déclarations.');
    sh.deleteRow(ligne);
    demanderRecalcul_([cle.slice(0, 7), ajouterJours(cle, 2).slice(0, 7)], true);
    if (r.renfort || r.isp) return { ok: true };
    notifier_(ctx, r.garde, '[Garde ' + r.garde + '] Annulation : ' + nomCourt(r.titulaire || 'stagiaire') + ' reprend sa garde du ' + libelleDate(cle, '', '').replace(/^\S+ /, ''),
      '<p><b>' + echapper_(r.titulaire || 'Stagiaire') + '</b> reprend sa garde (' + echapper_(libelleDate(cle, '', r.garde)) + ', ' + echapper_(LIB_TYPE[r.creneau] || '') + ').</p><p style="color:#777">Annulé par ' + echapper_(ctx.nom) + '.</p>');
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Tableau de bord d'une garde (chef, adjoint, super admin). */
function apiTableauBord(jeton, garde) {
  const ctx = contexte_(jeton);
  garde = gardeValide_(ctx, garde);
  if (ctx.gere.indexOf(garde) < 0) garde = ctx.gere.filter(function (g) { return ctx.actives.indexOf(g) >= 0; })[0] || garde;
  exigerGestion_(ctx, garde);
  const aTraiter = [];
  let nonRemplaces = 0, sousArmes = 0;
  ctx.planning.creneaux.forEach(function (c) {
    if (c.cle < ctx.aujourdhui || c.garde !== garde) return;
    const absents = [];
    c.positions.forEach(function (p) {
      if (p.role === 'STAG') return;
      p.segments.forEach(function (s) { if (!s.nom) absents.push(nomCourt(p.titulaire)); });
    });
    const e = enginsDe_(c);
    if (!absents.length && e.niveau !== 'ko') return;
    if (absents.length) nonRemplaces += absents.length;
    if (e.niveau === 'ko') sousArmes++;
    aTraiter.push({
      cle: c.cle, garde: c.garde, quand: JOURS_COURTS[jourSemaine(c.cle)] + ' ' + c.cle.slice(8, 10) + '/' + c.cle.slice(5, 7) + ' · ' + LIB_TYPE[c.type],
      texte: absents.length ? absents.join(', ') + ' absent' + (absents.length > 1 ? 's' : '') + ', pas de remplaçant' : 'Garde sous-armée',
      detail: e.niveau === 'ko' ? e.texte + (e.messages[0] ? ' · ' + e.messages[0] : '') : (e.messages[0] || ''), niveau: absents.length ? 'ko' : 'moyen',
    });
  });
  const moisCourant = ctx.aujourdhui.slice(0, 7);
  let nbMois = 0;
  const dernieres = [];
  for (let i = ctx.d.remplacements.length - 1; i >= 0; i--) {
    const r = ctx.d.remplacements[i];
    if (!r.cle || r.garde !== garde) continue;
    if (r.isp) { if (dernieres.length < 6) dernieres.push({ texte: '🩺 ISP ' + nomCourt(r.remplacant), quand: JOURS_COURTS[jourSemaine(r.cle)] + ' ' + r.cle.slice(8, 10) + '/' + r.cle.slice(5, 7) + ' · ' + String(LIB_TYPE[r.creneau] || '').toLowerCase() }); continue; }
    if (r.cle.slice(0, 7) === moisCourant) nbMois++;
    if (dernieres.length < 6) dernieres.push({
      texte: r.renfort ? '➕ Renfort ' + nomCourt(r.remplacant) + (r.validation === 'Validé' ? '' : r.validation === 'Refusé' ? ' · refusé' : ' · à valider')
        : (r.titulaire ? nomCourt(r.titulaire) : 'Stagiaire en plus') + (r.remplacant ? (r.echange ? ' ↔ ' : ' → ') + nomCourt(r.remplacant) : ' · non remplacé'),
      quand: JOURS_COURTS[jourSemaine(r.cle)] + ' ' + r.cle.slice(8, 10) + '/' + r.cle.slice(5, 7) + ' · ' + String(LIB_TYPE[r.creneau] || '').toLowerCase(),
    });
  }
  return { garde: garde, couleur: ctx.d.gardes[garde].couleur, gere: ctx.gere.filter(function (g) { return ctx.actives.indexOf(g) >= 0; }),
    nonRemplaces: nonRemplaces, sousArmes: sousArmes, nbMois: nbMois, aTraiter: aTraiter.slice(0, 12), dernieres: dernieres, urlPlanning: urlTableur_(ctx), libTableur: libTableur_(ctx),
    renforts: renfortsAValider_(ctx, garde),
    dernierRecalcul: dernierRecalcul_(ctx.d),
    ast1AConfirmer: !PropertiesService.getScriptProperties().getProperty('AST1_OK_' + garde), ast1: ast1Libelles_(ctx.d, garde) };
}

/** « Mar. Trinôme Kevin · Mer. Trinôme Marion · Jeu. Trinôme Benoît » (version de trinômes en cours). */
function ast1Libelles_(d, garde) {
  const G = d.gardes[garde], noms = nomsTrinomes_(d, garde);
  return 'Mardi : ' + noms[G.p1Fixe[2]] + ' · mercredi : ' + noms[G.p1Fixe[3]] + ' · jeudi : ' + noms[G.p1Fixe[4]];
}
function nomsTrinomes_(d, garde) {
  const auj = Utilities.formatDate(new Date(), d.tz, 'yyyy-MM-dd');
  const vs = (d.trinomes[garde] || []).filter(function (v) { return v.depuis <= auj; });
  const v = vs[vs.length - 1] || (d.trinomes[garde] || [])[0];
  return [0, 1, 2].map(function (i) {
    const t = v && v.liste[i];
    return t && t.nom ? t.nom : 'T' + (i + 1);
  });
}

// ======================= API : renforts ===========================
//
// Une garde à 8 a une place libre dans un trinôme. Un pompier de n'importe quelle garde peut s'y proposer
// (« Renforts recherchés ») ; le chef ou l'adjoint valide d'un geste et la garde passe à 9.
// Les autres gardes ne voient que le besoin (date, heure, place), jamais le planning nominatif.

function libelleAbsent_(r) { return r.renfort ? 'Renfort (place libre)' : r.isp ? 'ISP disponible' : (r.titulaire || 'Stagiaire en plus'); }

/** Peut se proposer en renfort : agent disponible, ni stagiaire, ni ISP. */
function peutRenforcer_(d, nom) {
  const p = d.personnes[cleNom(nom)];
  return !!(p && p.disponible && !p.stagiaire && !/^ISP/i.test(p.grade));
}

/** Heures absolues d'un créneau (pour savoir si quelqu'un est déjà pris ailleurs à ce moment-là). */
function bornesAbsolues_(cle, debut, fin) {
  const j = Math.round(Date.UTC(Number(cle.slice(0, 4)), Number(cle.slice(5, 7)) - 1, Number(cle.slice(8, 10))) / 864e5);
  return [j * 24 + debut, j * 24 + fin];
}
function estPris_(ctx, nom, cle, debut, fin) {
  if (indisponible_(ctx.d, nom, cle)) return true;
  const b = bornesAbsolues_(cle, debut, fin);
  return ctx.planning.creneaux.some(function (c) {
    const x = bornesAbsolues_(c.cle, c.debut, c.fin);
    if (x[1] <= b[0] || b[1] <= x[0]) return false;
    return rolesDe_(c, nom).length || (c.propositions || []).some(function (p) { return cleNom(p.nom) === cleNom(nom); });
  });
}

/** Besoins de renfort à venir (toutes gardes), regroupés comme les gardes déclarables. pourNom : ne garder que ceux où il est libre. */
function besoinsRenfort_(ctx, pourNom, gardeFiltre) {
  const fin = ajouterJours(ctx.aujourdhui, HORIZON_JOURS);
  const groupes = {}, ordre = [];
  ctx.planning.creneaux.forEach(function (c) {
    if (c.cle < ctx.aujourdhui || c.cle > fin) return;
    if (gardeFiltre && c.garde !== gardeFiltre) return;
    const libres = placesLibres_(c).map(function (x) { return { role: x.role, n: x.n - (c.propositions || []).filter(function (p) { return p.role === x.role; }).length }; })
      .filter(function (x) { return x.n > 0; });
    if (!libres.length) return;
    const nature = c.type === 'NUIT' ? 'Nuit' : 'Jour';
    const id = c.garde + '|' + c.cle + '|' + nature;
    if (!groupes[id]) { groupes[id] = { id: id, garde: c.garde, cle: c.cle, nature: nature, debut: c.debut, fin: c.fin, places: {}, manque: [], ferie: c.ferie, weekend: c.weekend }; ordre.push(id); }
    const g = groupes[id];
    g.debut = Math.min(g.debut, c.debut); g.fin = Math.max(g.fin, c.fin);
    libres.forEach(function (x) { g.places[x.role] = Math.max(g.places[x.role] || 0, x.n); });
    c.couverture.messages.forEach(function (m) { if (g.manque.indexOf(m) < 0) g.manque.push(m); });
  });
  return ordre.map(function (id) { return groupes[id]; }).filter(function (g) {
    return !pourNom || !estPris_(ctx, pourNom, g.cle, g.debut, g.fin);
  }).map(function (g) {
    const j = jourSemaine(g.cle);
    const LIB = { AST1: 'AST 1', AST2: 'AST 2', AST3: 'AST 3', POSTE: 'garde postée' };
    return { id: g.id, garde: g.garde, couleur: ctx.d.gardes[g.garde].couleur, cle: g.cle,
      jourCourt: JOURS_COURTS[j], jourNum: g.cle.slice(8, 10), mois: moisCourt_(g.cle),
      libelle: (g.nature === 'Nuit' ? (g.weekend ? 'Week-end · nuit' : 'Nuit') : (g.ferie ? 'Férié · jour' : 'Week-end · jour')),
      ferie: g.ferie, horaire: hh(g.debut) + ' – ' + hh(g.fin),
      places: Object.keys(g.places).map(function (r) { return g.places[r] + ' place' + (g.places[r] > 1 ? 's' : '') + ' en ' + LIB[r]; }).join(' · '),
      manque: g.manque.join(' · ') };
  });
}

/** Renforts proposés en attente de validation, pour les gardes que je gère (ou une seule). */
function renfortsAValider_(ctx, garde) {
  return ctx.d.remplacements.filter(function (r) {
    return r.renfort && !r.validation && r.remplacant && r.cle && r.cle >= ctx.aujourdhui &&
      (garde ? r.garde === garde : true) && peutGerer_(ctx, r.garde) && (ctx.gere.length > 0);
  }).map(function (r) {
    const p = ctx.d.personnes[cleNom(r.remplacant)];
    return { ligne: r.ligne, cle: r.cle, garde: r.garde, nom: r.remplacant, info: personneInfo_(ctx.d, r.remplacant), comps: p ? resumeComps_(p) : '',
      quand: JOURS_COURTS[jourSemaine(r.cle)] + ' ' + r.cle.slice(8, 10) + '/' + r.cle.slice(5, 7) + ' · ' + String(LIB_TYPE[r.creneau] || '').toLowerCase(),
      statut: r.statut.join(' · ') };
  });
}

/** Écran « Renforts recherchés » : besoins où je suis libre + mes propositions. */
function apiRenforts(jeton) {
  const ctx = contexte_(jeton);
  const peut = peutRenforcer_(ctx.d, ctx.nom);
  const miens = ctx.d.remplacements.filter(function (r) { return r.renfort && r.cle && r.cle >= ctx.aujourdhui && cleNom(r.remplacant) === cleNom(ctx.nom); })
    .map(function (r) { return { ligne: r.ligne, cle: r.cle, garde: r.garde, date: libelleDate(r.cle, '', r.garde), creneau: LIB_TYPE[r.creneau] || '',
      etat: r.validation === 'Validé' ? 'valide' : r.validation === 'Refusé' ? 'refuse' : 'attente', statut: r.statut.join(' · ') }; });
  const gere = ctx.gere.filter(function (g) { return ctx.actives.indexOf(g) >= 0; });
  let besoinsGarde = [];
  gere.forEach(function (g) { besoinsGarde = besoinsGarde.concat(besoinsRenfort_(ctx, null, g)); });
  besoinsGarde.sort(function (a, b) { return a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : 0; });
  // dans « Où je peux aider », pas les besoins de ma propre garde déjà listés au-dessus
  const besoins = peut ? besoinsRenfort_(ctx, ctx.nom).filter(function (b) { return gere.indexOf(b.garde) < 0; }) : [];
  const demandes = demandesPour_(ctx, ctx.nom).sort(function (a, b) { return a.g.cle < b.g.cle ? -1 : 1; }).map(function (x) { return vueDemande_(ctx, x, false); });
  return { peut: peut, besoins: besoins, miens: miens, gere: gere, besoinsGarde: besoinsGarde.slice(0, 40), demandes: demandes };
}

/** Pompiers libres pour un besoin (le chef ajoute directement quelqu'un qu'il a eu au téléphone). */
function apiCandidatsRenfort(jeton, id) {
  const ctx = contexte_(jeton);
  const g = trouverGarde_(ctx, id);
  exigerGestion_(ctx, g.garde);
  return Object.keys(ctx.d.personnes).sort().map(function (k) { return ctx.d.personnes[k]; }).filter(function (p) {
    return peutRenforcer_(ctx.d, p.nom) && !estPris_(ctx, p.nom, g.cle, g.debut, g.fin);
  }).map(function (p) { return { nom: p.nom, info: personneInfo_(ctx.d, p.nom), comps: resumeComps_(p) }; });
}

/** Se proposer en renfort (ou, pour un chef de cette garde, ajouter quelqu'un : validé d'office). */
function apiProposerRenfort(jeton, id, pour) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const g = trouverGarde_(ctx, id);
    const parChef = !!pour && peutGerer_(ctx, g.garde);
    if (pour && !parChef) throw new Error('Seuls le chef et l\'adjoint de la garde ' + g.garde + ' peuvent ajouter quelqu\'un.');
    const nom = parChef ? nettoyer(pour) : ctx.nom;
    const p = ctx.d.personnes[cleNom(nom)];
    if (!p) throw new Error(nom + ' n\'est pas dans l\'effectif.');
    if (!peutRenforcer_(ctx.d, nom)) throw new Error(nom + ' ne peut pas être renfort (stagiaire, ISP ou indisponible).');
    if (!besoinsRenfort_(ctx, null, g.garde).some(function (b) { return b.id === id; })) throw new Error('Il n\'y a plus de place libre sur cette garde.');
    if (estPris_(ctx, nom, g.cle, g.debut, g.fin)) throw new Error(nom + ' est déjà de service (ou proposé) à ce moment-là.');
    const ferie = (ctx.d.calendrier.filter(function (x) { return x.cle === g.cle && x.garde === g.garde; })[0] || {}).ferie || '';
    const sh = feuille(ctx.ss, ONGLET.REMP);
    const ligne = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(ligne, 1, 1, ENTETE_REMP.length).setNumberFormat('@').setValues([[
      libelleDate(g.cle, ferie, g.garde), g.garde, g.nature, RENFORT, nom, '', '',
      (parChef ? 'ajouté par le chef' : 'proposé') + ' via appli · ' + Utilities.formatDate(new Date(), ctx.d.tz, 'dd/MM HH:mm'), '', ctx.nom, parChef ? 'Validé' : '',
    ]]);
    demanderRecalcul_([g.cle.slice(0, 7)].concat(g.creneaux.map(function (c) { return c.mois; })), true);
    const quand = JOURS_COURTS[jourSemaine(g.cle)].toLowerCase() + ' ' + g.cle.slice(8, 10) + '/' + g.cle.slice(5, 7) + ' · ' + g.nature.toLowerCase() + ' ' + hh(g.debut) + ' – ' + hh(g.fin);
    if (parChef) {
      journaliser(ctx.ss, ctx.nom, g.garde, nom, 'Renfort ajouté : ' + quand);
      const libre = g.creneaux.map(function (c) { return placesLibres_(c)[0]; }).filter(Boolean)[0]; // place prise (planning d'avant l'ajout)
      const role = libre ? libre.role : '';
      const lib = role ? role.replace('AST', 'AST ').replace('POSTE', 'garde postée') : '';
      if (cleNom(nom) !== cleNom(ctx.nom)) notifierAgent_(ctx, nom, '[Garde ' + g.garde + '] Tu es ' + phraseRenfort_(lib) + ' le ' + quand,
        '<p>' + echapper_(nomCourt(ctx.nom)) + ' t\'a ajouté en renfort : tu es <b>' + echapper_(phraseRenfort_(lib)) + '</b> sur la garde ' + g.garde + ', le <b>' + echapper_(quand) + '</b>.</p>' +
        '<p>Un empêchement ? Préviens ' + echapper_(nomCourt(ctx.nom)) + '.</p>');
    }
    else notifier_(ctx, g.garde, '[Garde ' + g.garde + '] Renfort proposé : ' + nomCourt(nom) + ' · ' + quand + ' (à valider)',
      '<p><b>' + echapper_(nom) + '</b> (' + echapper_(personneInfo_(ctx.d, nom)) + ') se propose en renfort sur la place libre du <b>' + echapper_(quand) + '</b>.</p>' +
      '<p>Compétences : ' + echapper_(resumeComps_(p)) + '</p><p>Pour valider ou refuser : appli → Tableau de bord.</p>');
    return { ok: true, valide: parChef, quand: quand, garde: g.garde };
  } finally {
    lock.releaseLock();
  }
}

/** Le chef (ou l'adjoint) valide ou refuse un renfort proposé. */
function apiValiderRenfort(jeton, ligne, accepter) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const r = ctx.d.remplacements.filter(function (x) { return x.ligne === ligne && x.renfort; })[0];
    if (!r) throw new Error('Cette proposition n\'existe plus, recharge la page.');
    exigerGestion_(ctx, r.garde);
    feuille(ctx.ss, ONGLET.REMP).getRange(ligne, COL_REMP.validation).setValue(accepter ? 'Validé' : 'Refusé');
    { // l'agent est prévenu (s'il a une adresse dans l'effectif)
      const m = (r.statut || []).join(' ').match(/renfort proposé \(([^)]+)\)/);
      const quand = JOURS[jourSemaine(r.cle)] + ' ' + r.cle.split('-').reverse().join('/') + ' · ' + (LIB_TYPE[r.creneau] || r.creneau || '').toLowerCase() +
        (r.debut !== undefined ? ' ' + hh(r.debut) + ' – ' + hh(r.fin) : '');
      notifierAgent_(ctx, r.remplacant, accepter
        ? '[Garde ' + r.garde + '] Renfort validé : tu es ' + phraseRenfort_(m ? m[1] : '') + ' le ' + quand
        : '[Garde ' + r.garde + '] Renfort non retenu · ' + quand,
        accepter
          ? '<p>' + echapper_(nomCourt(ctx.nom)) + ' a validé ton renfort : tu es <b>' + echapper_(phraseRenfort_(m ? m[1] : '')) + '</b> sur la garde ' + r.garde + ', le <b>' + echapper_(quand) + '</b>.</p>'
          : '<p>' + echapper_(nomCourt(ctx.nom)) + ' n\'a pas retenu ta proposition de renfort sur la garde ' + r.garde + ' (' + echapper_(quand) + '). Merci quand même !</p>');
    }
    journaliser(ctx.ss, ctx.nom, r.garde, r.remplacant, 'Renfort ' + (accepter ? 'validé' : 'refusé') + ' : ' + libelleDate(r.cle, '', r.garde) + ' · ' + (LIB_TYPE[r.creneau] || ''));
    demanderRecalcul_([r.cle.slice(0, 7), ajouterJours(r.cle, 2).slice(0, 7)], true);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

// ======================= ISP (infirmiers) ==========================
//
// Les infirmiers affectés à une garde ne sont pas dans les trinômes : ils se mettent sur les gardes
// quand ils sont disponibles (ou le chef les ajoute). Une ligne « 🩺 ISP disponible » dans Remplacements.
// Rôle « ISP de garde » (Effectif) : l'infirmier est sur toutes les gardes de sa garde par défaut et
// se retire quand il n'est pas là (une absence dans Remplacements, sans remplaçant).

/** Garde dont on gère les ISP : celle de l'infirmier, ou une garde que l'on gère. */
function gardeIsp_(ctx, garde) {
  const moiIsp = estIsp_(ctx.personne) && /^[1-4]$/.test(ctx.maGarde);
  if (garde && peutGerer_(ctx, garde)) return String(garde);
  if (moiIsp) return ctx.maGarde;
  if (ctx.gere.length) return ctx.gere.indexOf(ctx.maGarde) >= 0 ? ctx.maGarde : ctx.gere[0];
  throw new Error('Réservé aux infirmiers (ISP) et aux chefs de garde.');
}

/** Créneaux à venir de la garde, avec les ISP disponibles. */
function apiIsp(jeton, garde) {
  const ctx = contexte_(jeton);
  garde = gardeIsp_(ctx, garde);
  const chef = peutGerer_(ctx, garde);
  const fin = ajouterJours(ctx.aujourdhui, HORIZON_JOURS);
  const creneaux = ctx.planning.creneaux.filter(function (c) { return c.garde === garde && c.cle >= ctx.aujourdhui && c.cle <= fin; }).map(function (c) {
    const j = jourSemaine(c.cle);
    return { id: c.garde + '|' + c.cle + '|' + c.type, cle: c.cle, jourCourt: JOURS_COURTS[j], jourNum: c.cle.slice(8, 10),
      mois: moisCourt_(c.cle),
      libelle: LIB_TYPE[c.type] + (c.ferie ? ' · ' + c.ferie : c.weekend ? ' · week-end' : ''), horaire: hh(c.debut) + ' – ' + hh(c.fin),
      presents: c.isp.map(function (x) {
        return { nom: x.nom, ligne: x.ligne || 0, defaut: !!x.defaut, moi: cleNom(x.nom) === cleNom(ctx.nom), partiel: (x.d > c.debut || x.f < c.fin) ? hh(x.d) + ' – ' + hh(x.f) : '' };
      }),
      absents: ctx.d.remplacements.filter(function (r) {
        return r.ispAbsent && r.garde === c.garde && r.cle === c.cle && r.debut < c.fin && c.debut < r.fin && !indisponible_(ctx.d, r.titulaire, c.cle);
      }).map(function (r) { return { nom: r.titulaire, ligne: r.ligne, moi: cleNom(r.titulaire) === cleNom(ctx.nom) }; }) };
  });
  const infirmiers = chef ? Object.keys(ctx.d.personnes).map(function (k) { return ctx.d.personnes[k]; })
    .filter(function (p) { return estIsp_(p) && p.disponible; })
    .sort(function (a, b) { return (a.garde === garde ? 0 : 1) - (b.garde === garde ? 0 : 1) || (a.nom < b.nom ? -1 : 1); })
    .map(function (p) { return { nom: p.nom, garde: p.garde }; }) : [];
  const moiDefaut = (ctx.d.ispDefaut || []).some(function (p) { return cleNom(p.nom) === cleNom(ctx.nom) && p.garde === garde; });
  return { garde: garde, couleur: ctx.d.gardes[garde].couleur, chef: chef, moiIsp: estIsp_(ctx.personne), moiDefaut: moiDefaut, nom: ctx.nom,
    gardesGerees: ctx.gere.filter(function (g) { return ctx.actives.indexOf(g) >= 0; }), creneaux: creneaux, infirmiers: infirmiers };
}

/** Met un ISP sur un créneau (lui-même, ou n'importe quel ISP pour le chef de la garde). */
function apiIspAjouter(jeton, id, nom) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const parts = String(id).split('|');
    const c = ctx.planning.creneaux.filter(function (x) { return x.garde === parts[0] && x.cle === parts[1] && x.type === parts[2]; })[0];
    if (!c) throw new Error('Cette garde n\'existe pas (ou plus).');
    if (c.cle < ctx.aujourdhui) throw new Error('Cette garde est passée.');
    const chef = peutGerer_(ctx, c.garde);
    nom = nettoyer(nom || ctx.nom);
    const p = ctx.d.personnes[cleNom(nom)];
    if (!p || !estIsp_(p)) throw new Error(nom + ' n\'est pas ISP dans l\'effectif.');
    if (!chef && !(cleNom(nom) === cleNom(ctx.nom) && p.garde === c.garde)) throw new Error('Tu peux te mettre disponible sur les gardes de ta garde. Pour une autre, demande à son chef de garde.');
    if (indisponible_(ctx.d, p.nom, c.cle)) throw new Error(p.nom + ' est déclaré(e) indisponible ce jour-là.');
    if (c.isp.some(function (x) { return cleNom(x.nom) === cleNom(p.nom); })) throw new Error(p.nom + ' est déjà sur cette garde.');
    const ferie = (ctx.d.calendrier.filter(function (x) { return x.cle === c.cle && x.garde === c.garde; })[0] || {}).ferie || '';
    const sh = feuille(ctx.ss, ONGLET.REMP);
    const ligne = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(ligne, 1, 1, ENTETE_REMP.length).setNumberFormat('@').setValues([[
      libelleDate(c.cle, ferie, c.garde), c.garde, LIB_TYPE[c.type], ISP_DISPO, p.nom, '', '',
      'via appli · ' + Utilities.formatDate(new Date(), ctx.d.tz, 'dd/MM HH:mm'), '', ctx.nom, '',
    ]]);
    demanderRecalcul_([c.mois], true);
    const quand = JOURS_COURTS[jourSemaine(c.cle)].toLowerCase() + ' ' + c.cle.slice(8, 10) + '/' + c.cle.slice(5, 7) + ' · ' + LIB_TYPE[c.type].toLowerCase() + ' ' + hh(c.debut) + ' – ' + hh(c.fin);
    if (!chef) notifier_(ctx, c.garde, '[Garde ' + c.garde + '] 🩺 ISP disponible : ' + nomCourt(p.nom) + ' · ' + quand,
      '<p><b>' + echapper_(p.nom) + '</b> (ISP) se met disponible sur la garde du <b>' + echapper_(quand) + '</b>.</p>');
    else journaliser(ctx.ss, ctx.nom, c.garde, p.nom, 'ISP ajouté : ' + quand);
    return { ok: true, quand: quand };
  } finally { lock.releaseLock(); }
}

/** Un ISP de garde (présent par défaut) se retire d'une garde : absence sans remplaçant dans Remplacements. */
function apiIspAbsent(jeton, id, nom) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const parts = String(id).split('|');
    const c = ctx.planning.creneaux.filter(function (x) { return x.garde === parts[0] && x.cle === parts[1] && x.type === parts[2]; })[0];
    if (!c) throw new Error('Cette garde n\'existe pas (ou plus).');
    if (c.cle < ctx.aujourdhui) throw new Error('Cette garde est passée.');
    const chef = peutGerer_(ctx, c.garde);
    nom = nettoyer(nom || ctx.nom);
    const p = ctx.d.personnes[cleNom(nom)];
    if (!p || !estIsp_(p)) throw new Error(nom + ' n\'est pas ISP dans l\'effectif.');
    if (!chef && cleNom(nom) !== cleNom(ctx.nom)) throw new Error('Tu ne peux modifier que tes propres disponibilités.');
    if (!c.isp.some(function (x) { return x.defaut && cleNom(x.nom) === cleNom(p.nom); })) throw new Error(p.nom + ' n\'est pas sur cette garde par défaut, recharge la page.');
    const ferie = (ctx.d.calendrier.filter(function (x) { return x.cle === c.cle && x.garde === c.garde; })[0] || {}).ferie || '';
    const sh = feuille(ctx.ss, ONGLET.REMP);
    const ligne = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(ligne, 1, 1, ENTETE_REMP.length).setNumberFormat('@').setValues([[
      libelleDate(c.cle, ferie, c.garde), c.garde, LIB_TYPE[c.type], p.nom, '', '', '',
      'ISP absent(e) · via appli · ' + Utilities.formatDate(new Date(), ctx.d.tz, 'dd/MM HH:mm'), '', ctx.nom, '',
    ]]);
    demanderRecalcul_([c.mois], true);
    const quand = JOURS_COURTS[jourSemaine(c.cle)].toLowerCase() + ' ' + c.cle.slice(8, 10) + '/' + c.cle.slice(5, 7) + ' · ' + LIB_TYPE[c.type].toLowerCase() + ' ' + hh(c.debut) + ' – ' + hh(c.fin);
    if (!chef) notifier_(ctx, c.garde, '[Garde ' + c.garde + '] 🩺 ISP absent(e) : ' + nomCourt(p.nom) + ' · ' + quand,
      '<p><b>' + echapper_(p.nom) + '</b> (ISP) ne sera pas là sur la garde du <b>' + echapper_(quand) + '</b>. Pas de remplacement obligatoire.</p>');
    else journaliser(ctx.ss, ctx.nom, c.garde, p.nom, 'ISP absent : ' + quand);
    return { ok: true, quand: quand };
  } finally { lock.releaseLock(); }
}

/** Retire un ISP d'un créneau (l'infirmier lui-même, ou le chef de la garde). */
function apiIspRetirer(jeton, ligne) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const r = ctx.d.remplacements.filter(function (x) { return x.ligne === ligne && (x.isp || x.ispAbsent); })[0];
    if (!r) throw new Error('Cette disponibilité n\'existe plus, recharge la page.');
    const chef = peutGerer_(ctx, r.garde);
    const qui = r.ispAbsent ? r.titulaire : r.remplacant;
    if (!chef && cleNom(qui) !== cleNom(ctx.nom)) throw new Error('Tu ne peux modifier que tes propres disponibilités.');
    feuille(ctx.ss, ONGLET.REMP).deleteRow(ligne);
    demanderRecalcul_([r.cle.slice(0, 7), ajouterJours(r.cle, 2).slice(0, 7)], true);
    const quand = libelleDate(r.cle, '', '').replace(/^\S+ /, '') + ' · ' + (LIB_TYPE[r.creneau] || '').toLowerCase();
    if (r.ispAbsent) { // l'ISP de garde revient sur cette garde
      if (!chef) notifier_(ctx, r.garde, '[Garde ' + r.garde + '] 🩺 ISP finalement présent(e) : ' + nomCourt(qui) + ' · ' + quand,
        '<p><b>' + echapper_(qui) + '</b> (ISP) sera finalement là le ' + echapper_(quand) + '.</p>');
      else journaliser(ctx.ss, ctx.nom, r.garde, qui, 'ISP de nouveau présent : ' + quand);
      return { ok: true };
    }
    if (!chef) notifier_(ctx, r.garde, '[Garde ' + r.garde + '] 🩺 ISP plus disponible : ' + nomCourt(r.remplacant) + ' · ' + quand,
      '<p><b>' + echapper_(r.remplacant) + '</b> (ISP) n\'est plus disponible le ' + echapper_(quand) + '.</p>');
    else journaliser(ctx.ss, ctx.nom, r.garde, r.remplacant, 'ISP retiré : ' + quand);
    return { ok: true };
  } finally { lock.releaseLock(); }
}

// ======================= API : vie de l'équipe ====================

function resumeComps_(p) {
  const garde = ORDRE_CASES.filter(function (c) { return p.comps[c]; })
    .filter(function (c) { return !ORDRE_CASES.some(function (m) { return m !== c && p.comps[m] && (INCLUT[m] || []).indexOf(c) >= 0; }); });
  return garde.length ? garde.join(' · ') : (p.renseigne ? 'Équipier' : 'Compétences non renseignées');
}

function agentsDe_(d, garde) {
  const hors = garde === 'HG';
  return Object.keys(d.personnes).map(function (k) { return d.personnes[k]; })
    .filter(function (p) { return hors ? !/^[1-4]$/.test(p.garde) : p.garde === garde; })
    .sort(function (a, b) { return a.ligne - b.ligne; })
    .map(function (p) {
      return { nom: p.nom, garde: p.garde, grade: p.grade, fonction: p.fonction, permis: p.permis, stagiaire: p.stagiaire,
        isp: /^ISP/i.test(p.grade), resume: resumeComps_(p), remarque: p.remarque,
        cadre: d.gardes[p.garde] ? (d.gardes[p.garde].chef === p.nom ? 'Chef de garde' : d.gardes[p.garde].adjoint === p.nom ? 'Adjoint' : '') : '' };
    });
}

/** Écran « Mon équipe » d'une garde. garde = '1'..'4' ou 'HG' (hors garde, super admin). */
function apiEquipe(jeton, garde) {
  const ctx = contexte_(jeton);
  garde = garde === 'HG' ? 'HG' : gardeValide_(ctx, garde);
  if (garde === 'HG') { if (!ctx.superAdmin) throw new Error('Réservé au super admin.'); }
  else {
    if (ctx.gere.indexOf(garde) < 0) garde = ctx.gere[0] || garde;
    exigerGestion_(ctx, garde);
  }
  const d = ctx.d;
  const out = {
    garde: garde, libelle: garde === 'HG' ? 'Hors garde' : 'Garde ' + garde, couleur: garde === 'HG' ? '#5c5853' : d.gardes[garde].couleur,
    gere: ctx.gere, superAdmin: ctx.superAdmin, agents: agentsDe_(d, garde),
    listes: { grades: LISTE_GRADES, permis: LISTE_PERMIS, fonctions: LISTE_FONCTIONS, competences: ORDRE_CASES, inclut: INCLUT,
      codesFonction: FONCTIONS, codesPermis: PERMIS, gardes: GARDES_IDS.concat(STATUTS_HORS_GARDE) },
    aujourdhui: ctx.aujourdhui,
  };
  // Mouvements à venir
  out.mouvements = d.mouvements.filter(function (m) {
    if (m.applique) return false;
    const p = d.personnes[cleNom(m.agent)];
    return garde === 'HG' ? ctx.superAdmin : ((p && p.garde === garde) || (m.champ === 'Garde' && gardeDe(m.valeur) === garde));
  }).map(function (m) { return { ligne: m.ligne, date: m.cle ? m.cle.split('-').reverse().join('/') : '?', agent: m.agent, champ: m.champ, valeur: m.valeur }; });
  // Historique
  const hist = ctx.ss.getSheetByName(ONGLET.HIST);
  out.historique = [];
  if (hist && hist.getLastRow() > 1) {
    const v = hist.getRange(2, 1, hist.getLastRow() - 1, 5).getValues();
    for (let i = v.length - 1; i >= 0 && out.historique.length < 15; i--) {
      if (garde !== 'HG' && String(v[i][2]) !== garde) continue;
      out.historique.push({ quand: v[i][0] instanceof Date ? Utilities.formatDate(v[i][0], d.tz, 'dd/MM HH:mm') : String(v[i][0]),
        par: nomCourt(v[i][1]), agent: String(v[i][3]), texte: String(v[i][4]) });
    }
  }
  if (garde === 'HG') return out;
  const G = d.gardes[garde];
  const membres = Object.keys(d.personnes).map(function (k) { return d.personnes[k]; }).filter(function (p) { return p.garde === garde; })
    .sort(function (a, b) { return a.ligne - b.ligne; });
  out.reglages = { active: G.active, chef: G.chef, adjoint: G.adjoint, stagiaireDefaut: G.stagiaireDefaut, notifications: G.prevenus.join(', '), sansMail: G.sansMail,
    effectif: !!d.prevenusEffectif, roles: !!d.rolesEffectif, membres: membres.map(function (p) { return p.nom; }),
    prevenus: d.prevenusEffectif ? membres.map(function (p) { return { nom: p.nom, coche: !!p.prevenu, mail: EMAIL_RE.test(p.mail) }; }) : [],
    noms: nomsTrinomes_(d, garde),
    ast1Confirme: !!PropertiesService.getScriptProperties().getProperty('AST1_OK_' + garde),
    p1: { mardi: 'T' + (G.p1Fixe[2] + 1), mercredi: 'T' + (G.p1Fixe[3] + 1), jeudi: 'T' + (G.p1Fixe[4] + 1), lundi: 'T' + (G.p1Lundi + 1), weekend: 'T' + (G.p1Weekend + 1) } };
  const versions = (d.trinomes[garde] || []).map(function (v) {
    return { depuis: v.depuis, date: v.depuis === '0000-00-00' ? 'début' : v.depuis.split('-').reverse().join('/'),
      liste: v.liste.map(function (t) { return { id: t.id, nom: t.nom, membres: t.membres }; }) };
  });
  let courante = 0;
  versions.forEach(function (v, i) { if (v.depuis <= ctx.aujourdhui) courante = i; });
  versions.forEach(function (v, i) { v.etat = i < courante ? 'passee' : i === courante ? 'en cours' : 'à venir'; });
  out.trinomes = versions;
  out.candidatsTrinome = Object.keys(d.personnes).map(function (k) { return d.personnes[k]; })
    .filter(function (p) {
      if (!p.disponible || p.stagiaire) return false;
      // mode Effectif : seulement les agents de la garde (ou qui y arrivent par un changement prévu)
      if (d.modeEffectif) return p.garde === garde || d.mouvements.some(function (m) { return !m.applique && m.champ === 'Garde' && gardeDe(m.valeur) === garde && cleNom(m.agent) === cleNom(p.nom); });
      return p.garde === garde || ctx.superAdmin;
    })
    .sort(function (a, b) { return (a.garde === garde ? 0 : 1) - (b.garde === garde ? 0 : 1) || (cleNom(a.nom) < cleNom(b.nom) ? -1 : 1); })
    .map(function (p) { return { nom: p.nom, info: libGarde(p.garde) + ' · ' + resumeComps_(p) }; });
  out.stagiaires = Object.keys(d.personnes).map(function (k) { return d.personnes[k]; })
    .filter(function (p) { return p.disponible && p.stagiaire && (!d.rolesEffectif || p.garde === garde); }).map(function (p) { return p.nom; }).sort();
  return out;
}

function agentGerable_(ctx, nom) {
  const p = ctx.d.personnes[cleNom(nom)];
  if (!p) throw new Error('Agent introuvable : ' + nom);
  if (!ctx.superAdmin && !(/^[1-4]$/.test(p.garde) && peutGerer_(ctx, p.garde))) throw new Error('Cet agent n\'est pas dans une garde que tu gères.');
  return p;
}

/** Fiche d'un agent. */
function apiAgent(jeton, nom) {
  const ctx = contexte_(jeton);
  const p = agentGerable_(ctx, nom);
  const tri = [];
  GARDES_IDS.forEach(function (g) {
    (ctx.d.trinomes[g] || []).forEach(function (v) {
      v.liste.forEach(function (t) {
        if (t.membres.map(cleNom).indexOf(cleNom(p.nom)) >= 0 && (v.depuis >= ctx.aujourdhui || trinomesAu(ctx.d, g, ctx.aujourdhui) === v.liste)) {
          tri.push('Garde ' + g + ' · ' + t.nom + (v.depuis > ctx.aujourdhui ? ' (à partir du ' + v.depuis.split('-').reverse().join('/') + ')' : ''));
        }
      });
    });
  });
  return { nom: p.nom, garde: p.garde, grade: p.grade, permis: p.permis, fonction: p.fonction, stagiaire: p.stagiaire,
    remarque: p.remarque, comps: ORDRE_CASES.reduce(function (o, c) { o[c] = !!p.comps[c]; return o; }, {}),
    trinomes: tri,
    indispos: ctx.d.indispos.filter(function (x) { return cleNom(x.agent) === cleNom(p.nom) && x.au >= ajouterJours(ctx.aujourdhui, -31); })
      .map(function (x) { return { ligne: x.ligne, du: x.du, au: x.au, enCours: x.du <= ctx.aujourdhui && ctx.aujourdhui <= x.au }; }),
    mouvements: ctx.d.mouvements.filter(function (m) { return !m.applique && cleNom(m.agent) === cleNom(p.nom); })
      .map(function (m) { return { ligne: m.ligne, date: m.cle ? m.cle.split('-').reverse().join('/') : '?', champ: m.champ, valeur: m.valeur }; }) };
}

// ======================= INDISPONIBILITÉS ==========================
//
// Arrêt maladie, blessure, indisponibilité : le chef saisit une période sur la fiche de l'agent.
// Chaque garde de l'agent dans la période devient une absence « pas encore remplacé » (onglet Remplacements),
// et l'agent n'est plus proposé comme remplaçant ou renfort ces jours-là. Le motif n'est jamais noté.

const TAG_INDISPO = 'indisponible du ';

function feuilleIndispo_(ss) {
  let sh = ss.getSheetByName(ONGLET.INDISPO);
  if (!sh) {
    sh = ss.insertSheet(ONGLET.INDISPO, ss.getSheets().length);
    sh.getRange(1, 1, 1, ENTETE_INDISPO.length).setValues([ENTETE_INDISPO]).setFontWeight('bold').setBackground('#d9d9d9');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 220);
    sh.getRange(1, 1).setNote('Saisi depuis l\'appli (fiche de l\'agent). Le motif n\'est pas noté. Les gardes de la période sont dans Remplacements.');
  }
  return sh;
}

function jj_(k) { return k.slice(8, 10) + '/' + k.slice(5, 7); }

/** Ajoute dans Remplacements une absence pour chaque garde de « nom » entre du et au (s'il y est encore de garde). */
function absencesPeriode_(ctx, nom, du, au, etiquette) {
  const groupes = {}, ordre = [];
  ctx.planning.creneaux.forEach(function (c) {
    if (c.cle < du || c.cle > au || !rolesDe_(c, nom).length) return;
    const nature = c.type === 'NUIT' ? 'Nuit' : 'Jour';
    const id = c.garde + '|' + c.cle + '|' + nature;
    if (!groupes[id]) { groupes[id] = { garde: c.garde, cle: c.cle, nature: nature, ferie: c.ferie, mois: [] }; ordre.push(id); }
    if (groupes[id].mois.indexOf(c.mois) < 0) groupes[id].mois.push(c.mois);
  });
  if (!ordre.length) return { n: 0, mois: [], gardes: [] };
  const quand = Utilities.formatDate(new Date(), ctx.d.tz, 'dd/MM HH:mm');
  const lignes = ordre.map(function (id) {
    const g = groupes[id];
    return [libelleDate(g.cle, g.ferie || '', g.garde), g.garde, g.nature, nom, '', '', '', etiquette + ' · via appli · ' + quand, '', ctx.nom, ''];
  });
  const sh = feuille(ctx.ss, ONGLET.REMP);
  sh.getRange(Math.max(sh.getLastRow(), 1) + 1, 1, lignes.length, ENTETE_REMP.length).setNumberFormat('@').setValues(lignes);
  const mois = [];
  ordre.forEach(function (id) { groupes[id].mois.concat([groupes[id].cle.slice(0, 7)]).forEach(function (m) { if (mois.indexOf(m) < 0) mois.push(m); }); });
  return { n: ordre.length, mois: mois, gardes: ordre.map(function (id) { const g = groupes[id]; return JOURS_COURTS[jourSemaine(g.cle)] + ' ' + jj_(g.cle) + ' ' + g.nature.toLowerCase(); }) };
}

/** Retire les absences « indisponible » de nom encore non remplacées après « apres » (exclu). Retourne {n, gardees, mois}. */
function retirerAbsencesPeriode_(ctx, nom, du, au, apres) {
  const sh = feuille(ctx.ss, ONGLET.REMP);
  const v = sh.getDataRange().getValues();
  const suppr = [], mois = [];
  let gardees = 0;
  for (let i = 1; i < v.length; i++) {
    const k = cleDate(v[i][0], ctx.d.tz);
    if (!k || k < du || k > au || k <= apres) continue;
    if (cleNom(nettoyer(v[i][COL_REMP.absent - 1])) !== cleNom(nom) || String(v[i][COL_REMP.commentaire - 1]).indexOf(TAG_INDISPO) < 0) continue;
    if (nettoyer(v[i][COL_REMP.remplacant - 1])) { gardees++; continue; }
    suppr.push(i + 1);
    if (mois.indexOf(k.slice(0, 7)) < 0) mois.push(k.slice(0, 7));
  }
  suppr.reverse().forEach(function (l) { sh.deleteRow(l); });
  return { n: suppr.length, gardees: gardees, mois: mois };
}

/** Déclare une indisponibilité (arrêt, blessure…) de nom, du → au (dates yyyy-mm-dd). */
function apiDeclarerIndispo(jeton, nom, du, au) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const p = agentGerable_(ctx, nom);
    du = cleDate(du, ctx.d.tz); au = cleDate(au, ctx.d.tz);
    if (!du || !au) throw new Error('Indique la date de début et la date de fin (même approximative, tu pourras la changer).');
    if (au < du) throw new Error('La date de fin est avant la date de début.');
    if (ctx.d.indispos.some(function (x) { return cleNom(x.agent) === cleNom(p.nom) && x.du <= au && du <= x.au; })) throw new Error(p.nom + ' a déjà une indisponibilité sur cette période : modifie-la plutôt.');
    feuilleIndispo_(ctx.ss).appendRow([p.nom, p.garde, dateMidi(du), dateMidi(au), ctx.nom, new Date()]);
    const etiquette = TAG_INDISPO + jj_(du) + ' au ' + jj_(au);
    const r = absencesPeriode_(ctx, p.nom, du, au, etiquette);
    journaliser(ctx.ss, ctx.nom, p.garde, p.nom, 'Indisponible du ' + jj_(du) + ' au ' + jj_(au) + ' · ' + r.n + ' garde(s) à remplacer');
    demanderRecalcul_(r.mois.length ? r.mois : [du.slice(0, 7)], true);
    if (/^[1-4]$/.test(p.garde)) notifier_(ctx, p.garde, '[Garde ' + p.garde + '] ' + nomCourt(p.nom) + ' indisponible du ' + jj_(du) + ' au ' + jj_(au) + (r.n ? ' · ' + r.n + ' garde(s) à remplacer' : ''),
      '<p><b>' + echapper_(p.nom) + '</b> est indisponible du <b>' + jj_(du) + '</b> au <b>' + jj_(au) + '</b>.</p>' +
      (r.n ? '<p>Gardes à remplacer :<br>' + r.gardes.map(echapper_).join('<br>') + '</p>' : '<p>Aucune garde de son trinôme sur la période.</p>') +
      '<p style="color:#777">Saisi par ' + echapper_(ctx.nom) + '.</p>');
    return { ok: true, n: r.n, gardes: r.gardes };
  } finally { lock.releaseLock(); }
}

/** Change la fin d'une indisponibilité (écourter ou prolonger), ou la supprime (fin vide). */
function apiModifierIndispo(jeton, ligne, nouvelleFin) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const x = ctx.d.indispos.filter(function (i) { return i.ligne === ligne; })[0];
    if (!x) throw new Error('Cette indisponibilité n\'existe plus.');
    const p = agentGerable_(ctx, x.agent);
    const sh = feuilleIndispo_(ctx.ss);
    let msg, mois = [];
    if (!nouvelleFin) {
      const r = retirerAbsencesPeriode_(ctx, p.nom, x.du, x.au, '0000-00-00');
      sh.deleteRow(ligne);
      mois = r.mois;
      msg = 'Indisponibilité supprimée · ' + r.n + ' absence(s) retirée(s)' + (r.gardees ? ' · ' + r.gardees + ' remplacement(s) déjà trouvé(s) conservé(s) : à annuler à la main si besoin' : '');
    } else {
      const fin = cleDate(nouvelleFin, ctx.d.tz);
      if (!fin || fin < x.du) throw new Error('Date de fin invalide.');
      sh.getRange(ligne, 4).setValue(dateMidi(fin));
      if (fin < x.au) {
        const r = retirerAbsencesPeriode_(ctx, p.nom, x.du, x.au, fin);
        mois = r.mois;
        msg = 'Retour le ' + jj_(ajouterJours(fin, 1)) + ' · ' + r.n + ' absence(s) retirée(s)' + (r.gardees ? ' · ' + r.gardees + ' remplacement(s) déjà trouvé(s) conservé(s) : à annuler à la main si besoin' : '');
      } else {
        const r = absencesPeriode_(ctx, p.nom, ajouterJours(x.au, 1), fin, TAG_INDISPO + jj_(x.du) + ' au ' + jj_(fin));
        mois = r.mois;
        msg = 'Prolongée jusqu\'au ' + jj_(fin) + ' · ' + r.n + ' garde(s) de plus à remplacer';
      }
    }
    journaliser(ctx.ss, ctx.nom, p.garde, p.nom, msg);
    demanderRecalcul_(mois.length ? mois : [x.du.slice(0, 7)], true);
    if (/^[1-4]$/.test(p.garde)) notifier_(ctx, p.garde, '[Garde ' + p.garde + '] ' + nomCourt(p.nom) + ' · ' + msg, '<p><b>' + echapper_(p.nom) + '</b> : ' + echapper_(msg) + '.</p><p style="color:#777">Par ' + echapper_(ctx.nom) + '.</p>');
    return { ok: true, message: msg };
  } finally { lock.releaseLock(); }
}

function premiereLigneLibre_(sh, col) {
  const last = sh.getLastRow();
  if (last < 2) return 2;
  const v = sh.getRange(2, col, last - 1, 1).getValues();
  let i = v.length;
  while (i > 0 && !nettoyer(v[i - 1][0])) i--;
  return i + 2;
}

/**
 * Crée ou modifie un agent.
 * data = { nouveau, nom | nomFamille + prenom, garde, grade, permis, fonction, stagiaire, comps:{}, remarque, dateEffet }
 * Un changement de garde avec une date d'effet future devient un mouvement planifié.
 */
function apiEnregistrerAgent(jeton, data) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const d = ctx.d, ss = ctx.ss;
    const sh = feuille(ss, ONGLET.EFFECTIF);
    const garde = gardeDe(data.garde) || nettoyer(data.garde);
    if (GARDES_IDS.concat(STATUTS_HORS_GARDE).indexOf(garde) < 0) throw new Error('Garde inconnue : ' + garde);
    const comps = fermeture(data.comps || {});
    const cases = ORDRE_CASES.map(function (c) { return !!comps[c]; });
    const avert = [];
    let moisDepart = null; // jour de départ d'un trinôme : les mois suivants sont recalculés
    let nom, garDeJournal;

    if (data.nouveau) {
      const fam = nettoyer(data.nomFamille).toUpperCase();
      const pre = nettoyer(data.prenom).toLowerCase().replace(/(^|[\s-])(\S)/g, function (m, a, b) { return a + b.toUpperCase(); });
      if (!fam || !pre) throw new Error('Nom et prénom obligatoires.');
      nom = fam + ' ' + pre;
      if (d.personnes[cleNom(nom)]) throw new Error(nom + ' existe déjà dans l\'effectif.');
      if (!ctx.superAdmin && !(/^[1-4]$/.test(garde) && peutGerer_(ctx, garde))) throw new Error('Tu peux ajouter un agent seulement dans ta garde.');
      const ligne = premiereLigneLibre_(sh, d.colEffectif['Nom'] || 3);
      sh.getRange(ligne, 1, 1, ENTETE_EFFECTIF.length).setValues([[garde, nettoyer(data.grade), nom, nettoyer(data.permis), nettoyer(data.fonction), !!data.stagiaire]
        .concat(cases).concat([nettoyer(data.remarque)])]);
      journaliser(ss, ctx.nom, garde, nom, 'Nouvel agent : ' + [libGarde(garde), data.grade, data.fonction, data.permis, data.stagiaire ? 'stagiaire' : ''].filter(String).join(' · '));
      garDeJournal = garde;
      trierEffectif(ss);
    } else {
      const p = agentGerable_(ctx, data.nom);
      nom = p.nom; garDeJournal = /^[1-4]$/.test(p.garde) ? p.garde : garde;
      const modifs = [];
      const champ = function (lib, ancien, nouveau) {
        if (nettoyer(ancien) === nettoyer(nouveau)) return;
        ecrireChampEffectif(ss, d, p, lib, nouveau);
        modifs.push(lib + ' : ' + (nettoyer(ancien) || '—') + ' → ' + (nettoyer(nouveau) || '—'));
      };
      champ('Grade', p.grade, data.grade);
      champ('Permis', p.permis, data.permis);
      champ('Fonction', p.fonction, data.fonction);
      champ('Remarque', p.remarque, data.remarque);
      if (!!p.stagiaire !== !!data.stagiaire) { ecrireChampEffectif(ss, d, p, 'Stagiaire', !!data.stagiaire); modifs.push(data.stagiaire ? 'devient stagiaire' : 'n\'est plus stagiaire'); }
      const plus = ORDRE_CASES.filter(function (c) { return comps[c] && !p.comps[c]; });
      const moins = ORDRE_CASES.filter(function (c) { return !comps[c] && p.comps[c]; });
      if (plus.length || moins.length) {
        ecrireCompetences(ss, d, p, comps);
        modifs.push('Compétences : ' + plus.map(function (c) { return '+ ' + c; }).concat(moins.map(function (c) { return '− ' + c; })).join(', '));
      }
      if (garde !== p.garde) {
        if (!ctx.superAdmin && !peutGerer_(ctx, p.garde)) throw new Error('Seul le chef de sa garde actuelle peut le changer de garde.');
        const effet = cleDate(data.dateEffet, d.tz);
        if (effet && effet > ctx.aujourdhui) {
          feuille(ss, ONGLET.MVT).appendRow([dateMidi(effet), p.nom, 'Garde', garde, ctx.nom, new Date(), '']);
          modifs.push('Changement prévu le ' + effet.split('-').reverse().join('/') + ' : ' + libGarde(p.garde) + ' → ' + libGarde(garde));
        } else {
          ecrireChampEffectif(ss, d, p, 'Garde', garde);
          modifs.push('Garde : ' + libGarde(p.garde) + ' → ' + libGarde(garde));
          if (d.modeEffectif) quitterGardeEffectif_(ss, d, p);
        }
        // Il sort de ses trinômes à la date du changement
        const kDepart = effet && effet > ctx.aujourdhui ? effet : ctx.aujourdhui;
        if (d.modeEffectif) {
          // mode Effectif : sa nouvelle garde le compte hors trinôme (DISPO) jusqu'à ce qu'on le place
          if (p.trinome && /^[1-4]$/.test(p.garde)) avert.push(p.nom + ' sort du trinôme ' + p.trinome + ' de la garde ' + p.garde + ' à partir du ' + kDepart.split('-').reverse().join('/') + ' : le trinôme est à compléter.');
          if (/^[1-4]$/.test(garde)) avert.push('Dans la garde ' + garde + ', ' + nomCourt(p.nom) + ' est hors trinôme (DISPO) : place-le dans Mon équipe › Trinômes si besoin.');
        } else retirerDesTrinomes_(ss, d, p.nom, kDepart, garde, ctx.nom).forEach(function (m) { avert.push(m); });
        moisDepart = kDepart;
        GARDES_IDS.forEach(function (g) {
          if (g === garde) return;
          if (cleNom(d.gardes[g].stagiaireDefaut) === cleNom(p.nom)) avert.push(p.nom + ' est le stagiaire par défaut de la garde ' + g + ' : pense à le changer dans les réglages.');
        });
      }
      if (!modifs.length) return { ok: true, message: 'Aucune modification.', avertissements: [] };
      modifs.forEach(function (m) { journaliser(ss, ctx.nom, garDeJournal, p.nom, m); });
      if (garde !== p.garde) trierEffectif(ss);
      if (!ctx.superAdmin) notifierAdmin_(ctx, '[Effectif] ' + p.nom + ' modifié par ' + nomCourt(ctx.nom), '<p>' + modifs.map(echapper_).join('<br>') + '</p>');
    }
    if (data.nouveau && !ctx.superAdmin) notifierAdmin_(ctx, '[Effectif] Nouvel agent : ' + nom, '<p>Ajouté par ' + echapper_(ctx.nom) + ' en ' + echapper_(libGarde(garde)) + '.</p>');
    const mois = moisProches(d);
    if (moisDepart) for (let m = moisDepart.slice(0, 7); m <= ajouterJours(moisDepart, 400).slice(0, 7); m = ajouterJours(m + '-01', 32).slice(0, 7)) if (mois.indexOf(m) < 0) mois.push(m);
    demanderRecalcul_(mois, true);
    return { ok: true, nom: nom, message: data.nouveau ? nom + ' est ajouté à l\'effectif.' : 'Fiche enregistrée.', avertissements: avert };
  } finally {
    lock.releaseLock();
  }
}

/** Mode Effectif : un agent change de garde, il perd son trinôme, son rôle et « prévenu des absences » de l'ancienne. */
function quitterGardeEffectif_(ss, d, p) {
  if (d.modeEffectif && p.trinome) ecrireChampEffectif(ss, d, p, COL_TRINOME, '');
  if (d.rolesEffectif && p.role) ecrireChampEffectif(ss, d, p, COL_ROLE, '');
  if (d.prevenusEffectif && p.prevenu) ecrireChampEffectif(ss, d, p, COL_PREVENU, false);
}

/** Lien personnel d'un agent pour le lui envoyer (nouveau = révoque l'ancien). */
function apiLienAgent(jeton, nom, nouveau) {
  const ctx = contexte_(jeton);
  // Un super admin hors Effectif (rare) a quand même un lien.
  const p = (ctx.superAdmin && !ctx.d.personnes[cleNom(nom)] && membresAppli_(ctx.d).some(function (m) { return cleNom(m.nom) === cleNom(nom); }))
    ? { nom: nettoyer(nom), garde: '' } : agentGerable_(ctx, nom);
  const lien = lienDe_(ctx.d, p.nom, !!nouveau);
  if (nouveau) journaliser(ctx.ss, ctx.nom, p.garde, p.nom, 'Nouveau lien personnel (l\'ancien ne marche plus)');
  return { nom: p.nom, lien: lien, prenom: p.nom.split(' ').filter(function (w) { return w !== w.toUpperCase(); }).join(' ') };
}

// ===================== Liens de l'appli (envoi en série) =====================
// On note seulement le JOUR de la première ouverture de l'appli (pas de suivi d'activité).
const PROP_OUVERT = 'OUVERT_';
const PROP_OUVERT_DEPUIS = 'OUVERT_DEPUIS';

function marquerOuverture_(ctx) {
  try {
    const props = PropertiesService.getScriptProperties();
    const k = PROP_OUVERT + cleNom(ctx.nom);
    if (props.getProperty(k)) return;
    props.setProperty(k, ctx.aujourdhui);
    if (!props.getProperty(PROP_OUVERT_DEPUIS)) props.setProperty(PROP_OUVERT_DEPUIS, ctx.aujourdhui);
  } catch (e) { /* jamais bloquant */ }
}

/** Liste des personnes d'une garde avec « a déjà ouvert l'appli » (chefs : leur garde ; super admin : toutes + « Autres »). */
function apiLiens(jeton, garde) {
  const ctx = contexte_(jeton);
  if (!ctx.superAdmin && !ctx.gere.length) throw new Error('Réservé aux chefs de garde, adjoints et super admins.');
  const d = ctx.d;
  const actives = gardesActives(d);
  const gardeDe_ = function (nom) { const p = d.personnes[cleNom(nom)]; return p && actives.indexOf(p.garde) >= 0 ? p.garde : 'HG'; };
  const membres = membresAppli_(d).map(function (m) { return { nom: m.nom, garde: gardeDe_(m.nom) }; });
  const gardes = actives.filter(function (g) { return peutGerer_(ctx, g); });
  const horsGarde = ctx.superAdmin && membres.some(function (m) { return m.garde === 'HG'; });
  let g = String(garde || '');
  if (!(gardes.indexOf(g) >= 0 || (g === 'HG' && horsGarde))) g = gardes.indexOf(ctx.gardeDefaut) >= 0 ? ctx.gardeDefaut : (gardes[0] || 'HG');
  const props = PropertiesService.getScriptProperties();
  const depuis = props.getProperty(PROP_OUVERT_DEPUIS) || ctx.aujourdhui;
  const agents = membres.filter(function (m) { return m.garde === g; }).map(function (m) {
    const p = d.personnes[cleNom(m.nom)];
    return { nom: m.nom, ouvert: !!props.getProperty(PROP_OUVERT + cleNom(m.nom)),
      sous: p ? [p.grade, p.stagiaire ? 'Stagiaire' : ''].filter(Boolean).join(' · ') : 'Super admin' };
  }).sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
  return { garde: g, gardes: gardes, horsGarde: horsGarde, libelle: g === 'HG' ? 'Autres (hors garde)' : 'Garde ' + g,
    couleur: g === 'HG' ? '#5c5853' : d.gardes[g].couleur, agents: agents,
    nbOuverts: agents.filter(function (a) { return a.ouvert; }).length, depuis: depuis.split('-').reverse().join('/') };
}

/**
 * Nouvelle composition des trinômes d'une garde, à partir d'une date.
 * liste = [{nom, membres:[3 noms]}] pour T1, T2, T3. Remplace une version existante à la même date.
 */
function apiEnregistrerTrinomes(jeton, garde, depuis, liste) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    garde = gardeValide_(ctx, garde);
    exigerGestion_(ctx, garde);
    const d = ctx.d, ss = ctx.ss;
    const k = cleDate(depuis, d.tz);
    if (!k) throw new Error('Date de début manquante.');
    if (!Array.isArray(liste) || liste.length !== 3) throw new Error('Il faut les 3 trinômes.');
    const vus = {};
    liste.forEach(function (t, i) {
      t.membres = (t.membres || []).map(nettoyer).filter(String);
      if (!t.membres.length) throw new Error('Le trinôme T' + (i + 1) + ' est vide.');
      t.membres.forEach(function (n) {
        if (!d.personnes[cleNom(n)]) throw new Error(n + ' n\'est pas dans l\'effectif.');
        if (vus[cleNom(n)]) throw new Error(n + ' est dans deux trinômes.');
        vus[cleNom(n)] = true;
      });
    });
    let kTab = k;
    if (d.modeEffectif) kTab = enregistrerTrinomesEffectif_(ctx, garde, k, liste);
    const sh = feuille(ss, ONGLET.TRI);
    const v = sh.getDataRange().getValues();
    for (let i = v.length - 1; i >= 1; i--) {
      if (gardeDe(v[i][0]) === garde && (cleDate(v[i][1], d.tz) || '0000-00-00') === kTab) sh.deleteRow(i + 1);
    }
    // mode Effectif : l'onglet (masqué) garde le nom affiché et l'ordre choisis ; la composition vient d'Effectif et des Mouvements
    const lignes = liste.map(function (t, i) {
      return [garde, dateMidi(kTab), 'T' + (i + 1), nettoyer(t.nom) || 'T' + (i + 1), t.membres[0] || '', t.membres[1] || '', t.membres[2] || ''];
    });
    sh.getRange(Math.max(sh.getLastRow(), 1) + 1, 1, 3, ENTETE_TRI.length).setValues(lignes);
    invaliderCache_();
    journaliser(ss, ctx.nom, garde, '', 'Trinômes à partir du ' + k.split('-').reverse().join('/') + ' : ' +
      liste.map(function (t, i) { return 'T' + (i + 1) + ' ' + nettoyer(t.nom) + ' (' + t.membres.map(nomCourt).join(', ') + ')'; }).join(' · '));
    if (!ctx.superAdmin) notifierAdmin_(ctx, '[Garde ' + garde + '] Trinômes modifiés à partir du ' + k.split('-').reverse().join('/'), '<p>Par ' + echapper_(ctx.nom) + '</p>');
    const mois = [];
    for (let m = k.slice(0, 7); m <= ajouterJours(k, 400).slice(0, 7); m = ajouterJours(m + '-01', 32).slice(0, 7)) mois.push(m);
    demanderRecalcul_(mois, true);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Mode Effectif : la composition voulue à partir du jour k est écrite dans Effectif › Trinôme (si elle vaut dès aujourd'hui)
 * ou en mouvements « Trinôme » datés (si elle est à venir). Renvoie la date de la version à noter dans l'onglet Trinômes.
 */
function enregistrerTrinomesEffectif_(ctx, garde, k, liste) {
  const d = ctx.d, ss = ctx.ss, base = baseTrinomes_(d);
  if (k < ctx.aujourdhui) throw new Error('Les gardes passées ne changent pas : choisis une date à partir d\'aujourd\'hui.');
  const kEff = k < base ? base : k;
  const voulu = {};
  liste.forEach(function (t, i) {
    t.membres.forEach(function (n) {
      const p = d.personnes[cleNom(n)];
      const g = gardeAu_(d, p, kEff);
      if (g !== garde) throw new Error(p.nom + ' n\'est pas dans la garde ' + garde + ' au ' + kEff.split('-').reverse().join('/') +
        ' (' + libGarde(g) + '). Change d\'abord sa garde dans sa fiche.');
      voulu[cleNom(p.nom)] = 'T' + (i + 1);
    });
  });
  // composition en vigueur ce jour-là, pour cette garde
  const actuel = {};
  trinomesAu(d, garde, kEff).forEach(function (t, i) { t.membres.forEach(function (n) { actuel[cleNom(n)] = 'T' + (i + 1); }); });
  const concernes = Object.keys(voulu).concat(Object.keys(actuel)).filter(function (x, i, a) { return a.indexOf(x) === i && d.personnes[x]; });
  // mouvements « Trinôme » déjà prévus ce jour-là pour ces agents : remplacés
  const shM = feuille(ss, ONGLET.MVT);
  const supprimes = d.mouvements.filter(function (m) { return !m.applique && m.champ === 'Trinôme' && m.cle === kEff && concernes.indexOf(cleNom(m.agent)) >= 0; });
  supprimes.map(function (m) { return m.ligne; }).sort(function (a, b) { return b - a; }).forEach(function (l) { shM.deleteRow(l); });
  const sansMvt = function (x) { return !d.mouvements.some(function (m) { return !m.applique && m.cle && m.cle <= kEff && cleNom(m.agent) === x && (m.champ === 'Garde' || m.champ === 'Trinôme'); }); };
  const nouveaux = [];
  concernes.forEach(function (x) {
    const p = d.personnes[x], val = voulu[x] || '';
    const refait = supprimes.some(function (m) { return cleNom(m.agent) === x; });
    if (!refait && (actuel[x] || '') === val) return;
    if (kEff === base && sansMvt(x)) ecrireChampEffectif(ss, d, p, COL_TRINOME, val); // dès aujourd'hui : directement dans Effectif
    else nouveaux.push([dateMidi(kEff), p.nom, 'Trinôme', val || 'Aucun', ctx.nom, new Date(), '']);
  });
  if (nouveaux.length) shM.getRange(shM.getLastRow() + 1, 1, nouveaux.length, ENTETE_MVT.length).setValues(nouveaux);
  return kEff;
}

/** Supprime une composition future des trinômes. */
function apiSupprimerTrinomes(jeton, garde, depuis) {
  const ctx = contexte_(jeton);
  exigerGestion_(ctx, garde);
  if (!(depuis > ctx.aujourdhui)) throw new Error('Seule une composition à venir peut être supprimée.');
  if (ctx.d.modeEffectif) {
    const d = ctx.d;
    const mvts = d.mouvements.filter(function (m) { const p = d.personnes[cleNom(m.agent)]; return !m.applique && m.cle === depuis && p && (gardeAu_(d, p, depuis) === garde || gardeDe(p.garde) === garde); });
    const tri = mvts.filter(function (m) { return m.champ === 'Trinôme'; });
    const gardes = mvts.filter(function (m) { return m.champ === 'Garde'; });
    if (!tri.length && gardes.length) throw new Error('Cette composition vient d\'un changement de garde prévu le ' + depuis.split('-').reverse().join('/') + ' (' +
      gardes.map(function (m) { return nomCourt(m.agent); }).join(', ') + ') : annule-le dans la fiche de l\'agent (Mon équipe › Agents).');
    const shM = feuille(ctx.ss, ONGLET.MVT);
    tri.map(function (m) { return m.ligne; }).sort(function (a, b) { return b - a; }).forEach(function (l) { shM.deleteRow(l); });
  }
  const sh = feuille(ctx.ss, ONGLET.TRI);
  const v = sh.getDataRange().getValues();
  for (let i = v.length - 1; i >= 1; i--) if (gardeDe(v[i][0]) === garde && cleDate(v[i][1], ctx.d.tz) === depuis) sh.deleteRow(i + 1);
  journaliser(ctx.ss, ctx.nom, garde, '', 'Composition des trinômes du ' + depuis.split('-').reverse().join('/') + ' supprimée');
  demanderRecalcul_(null);
  return { ok: true };
}

/** Réglages d'une garde. Chef / adjoint : stagiaire, e-mails, rotation. Super admin : aussi chef, adjoint, active. */
/** Bouton « Recalculer le planning » (utile sur téléphone, où le menu du tableur n'existe pas). */
function apiRecalculer(jeton) {
  const ctx = contexte_(jeton);
  if (!ctx.superAdmin && !ctx.gere.length) throw new Error('Réservé aux chefs de garde, adjoints et super admins.');
  appliquerMouvementsDus(ctx.ss);
  demanderRecalcul_(null); // en arrière-plan : l'appli ne reste pas bloquée pendant les 2 à 3 minutes du recalcul
  journaliser(ctx.ss, ctx.nom, ctx.gere[0] || '', '', 'Recalcul complet du planning (bouton de l\'appli)');
  return { ok: true, enCours: true, dernier: dernierRecalcul_(ctx.d) };
}
function dernierRecalcul_(d) {
  const t = Number(PropertiesService.getScriptProperties().getProperty('DERNIER_RECALCUL') || 0);
  return t ? Utilities.formatDate(new Date(t), d.tz, 'dd/MM/yyyy à HH:mm') : 'jamais';
}

function apiEnregistrerReglages(jeton, garde, data) {
  const ctx = contexte_(jeton);
  garde = gardeValide_(ctx, garde);
  exigerGestion_(ctx, garde);
  const G = ctx.d.gardes[garde];
  const sh = feuille(ctx.ss, ONGLET.GARDES);
  const modifs = [];
  const T = ['T1', 'T2', 'T3'];
  const ecrire = function (col, lib, ancien, nouveau) {
    if (nettoyer(ancien) === nettoyer(nouveau)) return;
    sh.getRange(G.ligne, col).setValue(nouveau);
    modifs.push(lib + ' : ' + (nettoyer(ancien) || '—') + ' → ' + (nettoyer(nouveau) || '—'));
  };
  if (!G.ligne) throw new Error('Ligne de la garde ' + garde + ' absente de l\'onglet Gardes.');
  const d = ctx.d;
  // Mode Effectif : rôle dans la garde = colonne Effectif › Rôle (une personne de la garde)
  const role = function (r, lib, ancien, nouveau) {
    if (cleNom(ancien) === cleNom(nouveau)) return;
    const pn = nouveau ? d.personnes[cleNom(nouveau)] : null;
    if (nouveau && !pn) throw new Error(nouveau + ' n\'est pas dans l\'effectif.');
    if (pn && pn.garde !== garde) throw new Error(lib + ' : ' + pn.nom + ' n\'est pas dans la garde ' + garde + '.');
    const pa = ancien ? d.personnes[cleNom(ancien)] : null;
    if (pa && pa.role === r) { ecrireChampEffectif(ctx.ss, d, pa, COL_ROLE, ''); pa.role = ''; }
    if (pn) {
      if (pn.role && pn.role !== r) modifs.push(pn.nom + ' n\'est plus ' + pn.role.toLowerCase());
      ecrireChampEffectif(ctx.ss, d, pn, COL_ROLE, r); pn.role = r;
    }
    modifs.push(lib + ' : ' + (nettoyer(ancien) || '—') + ' → ' + (nettoyer(nouveau) || '—'));
  };
  if (d.rolesEffectif) role(ROLES[2], 'Stagiaire par défaut', G.stagiaireDefaut, nettoyer(data.stagiaireDefaut));
  else ecrire(6, 'Stagiaire par défaut', G.stagiaireDefaut, data.stagiaireDefaut || '');
  // Prévenus des absences : des noms de l'effectif (leur adresse est dans Effectif › Mail), ou des adresses
  const prevenus = [];
  (Array.isArray(data.notifications) ? data.notifications : String(data.notifications || '').split(/\s*[,;\n]\s*/)).map(nettoyer).filter(String).forEach(function (x) {
    if (/@/.test(x)) {
      if (d.prevenusEffectif) throw new Error('« ' + x + ' » : coche plutôt la personne (son adresse se met dans sa fiche ou dans Effectif › Mail).');
      if (!EMAIL_RE.test(x)) throw new Error('Adresse e-mail invalide : ' + x); prevenus.push(x.toLowerCase()); return;
    }
    const p = personneParNom(d, x);
    if (!p) throw new Error('« ' + x + ' » n\'est pas dans l\'effectif. Écris le nom complet (ex. BONNEFOY Benoît).');
    if (d.prevenusEffectif && p.garde !== garde) throw new Error(p.nom + ' n\'est pas dans la garde ' + garde + '.');
    if (prevenus.indexOf(p.nom) < 0) prevenus.push(p.nom);
  });
  if (d.prevenusEffectif) {
    const avant = G.prevenus.slice();
    Object.keys(d.personnes).forEach(function (k) {
      const p = d.personnes[k], veut = prevenus.indexOf(p.nom) >= 0;
      if (p.garde === garde && !!p.prevenu !== veut) ecrireChampEffectif(ctx.ss, d, p, COL_PREVENU, veut);
    });
    if (avant.map(cleNom).sort().join() !== prevenus.map(cleNom).sort().join()) modifs.push('Prévenus des absences : ' + (avant.join(', ') || '—') + ' → ' + (prevenus.join(', ') || '—'));
  } else ecrire(12, 'Prévenus des absences', G.prevenus.join(', '), prevenus.join(', '));
  const p1 = data.p1 || {};
  if (p1.mardi && (p1.mardi === p1.mercredi || p1.mardi === p1.jeudi || p1.mercredi === p1.jeudi)) {
    throw new Error('Mardi, mercredi et jeudi : il faut trois trinômes différents en AST1.');
  }
  [[7, 'AST1 le mardi', G.p1Fixe[2], p1.mardi], [8, 'AST1 le mercredi', G.p1Fixe[3], p1.mercredi], [9, 'AST1 le jeudi', G.p1Fixe[4], p1.jeudi],
   [10, 'AST1 du 1er lundi', G.p1Lundi, p1.lundi], [11, 'AST1 du 1er week-end', G.p1Weekend, p1.weekend]].forEach(function (x) {
    if (T.indexOf(x[3]) >= 0) ecrire(x[0], x[1], T[x[2]], x[3]);
  });
  if (ctx.superAdmin && d.rolesEffectif) {
    if (data.chef !== undefined) role(ROLES[0], 'Chef', G.chef, nettoyer(data.chef));
    if (data.adjoint !== undefined) role(ROLES[1], 'Adjoint', G.adjoint, nettoyer(data.adjoint));
  }
  if (ctx.superAdmin) {
    if (!d.rolesEffectif) {
      ecrire(4, 'Chef', G.chef, data.chef || '');
      ecrire(5, 'Adjoint', G.adjoint, data.adjoint || '');
    }
    if (data.active !== undefined && !!data.active !== !!G.active) { sh.getRange(G.ligne, 2).setValue(!!data.active); modifs.push(data.active ? 'Garde activée' : 'Garde désactivée'); }
  }
  if (data.p1 && data.p1.mardi) PropertiesService.getScriptProperties().setProperty('AST1_OK_' + garde, nettoyer(ctx.nom) + ' · ' + Utilities.formatDate(new Date(), ctx.d.tz, 'dd/MM/yyyy'));
  if (!modifs.length) return { ok: true, message: data.p1 && data.p1.mardi ? 'Jours d\'AST1 confirmés, rien n\'a changé.' : 'Aucune modification.' };
  if (modifs.some(function (m) { return /^(Chef|Adjoint)/.test(m); })) trierEffectif(ctx.ss);
  modifs.forEach(function (m) { journaliser(ctx.ss, ctx.nom, garde, '', m); });
  if (!ctx.superAdmin) notifierAdmin_(ctx, '[Garde ' + garde + '] Réglages modifiés', '<p>' + modifs.map(echapper_).join('<br>') + '</p><p>Par ' + echapper_(ctx.nom) + '</p>');
  demanderRecalcul_(null);
  return { ok: true, message: 'Réglages enregistrés. Le tableur se met à jour dans une ou deux minutes.' };
}

function apiAnnulerMouvement(jeton, ligne) {
  const ctx = contexte_(jeton);
  const m = ctx.d.mouvements.filter(function (x) { return x.ligne === ligne; })[0];
  if (!m || m.applique) throw new Error('Ce changement n\'existe plus ou a déjà été appliqué.');
  agentGerable_(ctx, m.agent);
  feuille(ctx.ss, ONGLET.MVT).deleteRow(ligne);
  invaliderCache_();
  const p = ctx.d.personnes[cleNom(m.agent)];
  journaliser(ctx.ss, ctx.nom, p ? p.garde : '', m.agent, 'Changement annulé : ' + m.champ + ' → ' + m.valeur + ' prévu le ' + (m.cle || '?').split('-').reverse().join('/'));
  return { ok: true };
}

// ======================= Outils ===================================

function notifier_(ctx, garde, sujet, html) {
  const gardes = [].concat(garde), to = [];
  gardes.forEach(function (g) { (ctx.d.gardes[g] ? ctx.d.gardes[g].notifications : []).forEach(function (m) { if (to.indexOf(m) < 0) to.push(m); }); });
  garde = gardes.join(' et ');
  if (ctx.d.copieSuperAdmin) ctx.d.emailsSuperAdmin.forEach(function (m) { if (to.indexOf(m) < 0) to.push(m); });
  if (!to.length) return;
  try {
    // Pas de lien vers le tableur (il contient toutes les gardes) : le détail est dans l'appli
    MailApp.sendEmail({ to: to.join(','), subject: sujet, htmlBody: html + '<p style="color:#777">Détail dans l\'appli, avec ton lien personnel.</p>', name: 'Planning Garde ' + garde });
  } catch (e) { console.error('E-mail non envoyé : ' + e); }
}

/** Mail à un agent (adresse dans Effectif › Mail). Sans adresse : rien. */
function notifierAgent_(ctx, nom, sujet, html) {
  const p = personneParNom(ctx.d, nom);
  if (!p || !EMAIL_RE.test(p.mail || '')) return false;
  try {
    MailApp.sendEmail({ to: p.mail, subject: sujet, htmlBody: html + '<p style="color:#777">Détail dans l\'appli, avec ton lien personnel.</p>', name: 'Planning ' + ctx.d.centre });
    return true;
  } catch (e) { console.error('E-mail non envoyé : ' + e); return false; }
}

/** « d'astreinte (AST 3) », « de garde (postée en caserne) »… d'après le rôle d'un renfort. */
function phraseRenfort_(lib) {
  if (/^AST/.test(lib || '')) return 'd\'astreinte (' + lib + ')';
  if (/post/i.test(lib || '')) return 'de garde (postée en caserne)';
  return 'en renfort (en plus de l\'équipe)';
}

function notifierAdmin_(ctx, sujet, html) {
  if (!ctx.d.emailSuperAdmin) return;
  try {
    MailApp.sendEmail({ to: ctx.d.emailSuperAdmin, subject: sujet, htmlBody: html + '<p style="color:#777">Détail dans l\'onglet Historique.</p>', name: 'Planning ' + ctx.d.centre });
  } catch (e) { console.error('E-mail non envoyé : ' + e); }
}

function echapper_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ======================= Agenda « Mes gardes » (abonnement iCal) ===

function urlAgenda_(d, jeton) {
  const url = urlAppli_(d);
  return url ? url + '?id=' + String(jeton).replace(/[^A-Za-z0-9]/g, '') + '&agenda=1' : '';
}

/** Flux iCal personnel : toutes les gardes de la personne (toutes gardes confondues, remplacements compris). */
function agendaIcs_(jeton) {
  let ctx;
  try { ctx = contexte_(jeton); } catch (err) {
    return calendrierIcs_('Mes gardes · lien invalide', []);
  }
  const evs = evenementsAgenda_(ctx.d, ctx.planning, ctx.nom, ctx.maGarde, ajouterJours(ctx.aujourdhui, -31), '9999-12-31').map(function (e) {
    return evenementIcs_(e.uid, e.cle, e.d, e.f, e.titre, e.desc, e.sansAlarme);
  });
  return calendrierIcs_('Mes gardes · ' + ctx.d.centre, evs);
}

/** Événements d'agenda d'un agent (lien iCal et Google Agenda) : un par rôle tenu sur un créneau. */
function evenementsAgenda_(d, planning, nom, maGarde, depuis, jusqua) {
  const LIB = { POSTE: 'Garde postée', AST1: 'AST 1', AST2: 'AST 2', AST3: 'AST 3', STAG: 'Stagiaire', ISP: 'ISP', DISPO: 'Dispo' };
  const ENG = { POSTE: ' (en caserne)', AST1: '', AST2: '', AST3: '', STAG: '', ISP: '', DISPO: ' (en plus, hors trinôme)' };
  const evs = [];
  planning.creneaux.forEach(function (c) {
    if (c.cle < depuis || c.cle > jusqua) return;
    rolesDe_(c, nom).forEach(function (r, j) {
      const autre = maGarde && c.garde !== maGarde ? ' · G' + c.garde : '';
      const titre = (r.role === 'POSTE' ? '🟡 ' : r.role === 'ISP' ? '🩺 ' : r.role === 'DISPO' ? '🟢 ' : '🚒 ') + LIB[r.role] + ' · ' + LIB_TYPE[c.type] + (c.ferie ? ' · ' + c.ferie : '') + autre;
      const avec = [];
      c.positions.forEach(function (p) {
        if (p.role !== r.role) return;
        p.segments.forEach(function (s) { if (s.nom && cleNom(s.nom) !== cleNom(nom) && avec.indexOf(nomCourt(s.nom)) < 0) avec.push(nomCourt(s.nom)); });
      });
      const desc = 'Garde ' + c.garde + ' · ' + hh(r.d) + ' – ' + hh(r.f) + '\nTu es en ' + LIB[r.role] + ENG[r.role] +
        (avec.length ? '\nAvec : ' + avec.join(', ') : '') + '\nEngins : ' + enginsDe_(c).texte +
        (r.role === 'ISP' ? '\n\nPlus disponible ? Retire-toi dans l\'appli (🩺 Disponibilités ISP).' : '\n\nUne absence ? Déclare-la dans l\'appli.');
      evs.push({ uid: 'g' + c.garde + '-' + c.cle + '-' + c.type + '-' + r.role + '-' + j, cle: c.cle, d: r.d, f: r.f, titre: titre, desc: desc, sansAlarme: r.role === 'DISPO' });
    });
  });
  return evs;
}

// ======================= GOOGLE AGENDA =============================
//
// L'agent donne l'adresse de son compte Google dans l'appli : ses gardes arrivent dans son Google Agenda
// comme des invitations, envoyées depuis un agenda dédié du propriétaire (« Gardes · … (synchro) »),
// sans e-mail. Mises à jour quelques minutes après chaque recalcul (et chaque nuit), sur HORIZON_JOURS.
// Les adresses sont gardées dans les propriétés du script, jamais dans le classeur.

const PROP_AGENDAS = 'AGENDAS_GOOGLE', PROP_AGENDA_ID = 'AGENDA_SYNCHRO_ID';

function abonnesAgenda_() {
  const p = PropertiesService.getScriptProperties().getProperty(PROP_AGENDAS);
  return p ? JSON.parse(p) : {};
}
function enregistrerAbonnes_(a) { PropertiesService.getScriptProperties().setProperty(PROP_AGENDAS, JSON.stringify(a)); }
function aDesAbonnesAgenda_() { return !!PropertiesService.getScriptProperties().getProperty(PROP_AGENDA_ID) || Object.keys(abonnesAgenda_()).length > 0; }

function apiActiverAgendaGoogle(jeton, email) {
  const ctx = contexte_(jeton);
  email = adresseValide_(email);
  const a = abonnesAgenda_(), k = cleNom(ctx.nom);
  if (a[k] && a[k].proche === email) throw new Error('Cette adresse est celle de ton proche.');
  a[k] = a[k] || { nom: ctx.nom, depuis: ctx.aujourdhui };
  a[k].email = email;
  enregistrerAbonnes_(a);
  ecrireEffectif_(ctx.ss, ctx.nom, { Mail: email, 'Agenda Google': true });
  programmerSynchro_();
  return { ok: true, email: email };
}

function apiDesactiverAgendaGoogle(jeton) {
  const ctx = contexte_(jeton);
  const a = abonnesAgenda_(), k = cleNom(ctx.nom);
  if (a[k]) { delete a[k].email; if (!a[k].proche) delete a[k]; }
  enregistrerAbonnes_(a);
  ecrireEffectif_(ctx.ss, ctx.nom, { 'Agenda Google': false }); // l'adresse reste dans l'effectif (notifications)
  programmerSynchro_(); // ses gardes à venir sont retirées de son agenda
  return { ok: true };
}

/**
 * Écrit dans l'onglet Effectif, sur la ligne d'un agent : { Mail: adresse, 'Agenda Google': true/false }.
 * Les colonnes sont créées au besoin en fin de tableau (Mail = carnet d'adresses du centre ;
 * Agenda Google = case à cocher : ses gardes arrivent dans son Google Agenda). L'adresse d'un proche n'y est jamais écrite.
 */
function ecrireEffectif_(ss, nom, valeurs) {
  try {
    const cols = {};
    Object.keys(valeurs).forEach(function (t) { cols[t] = colonneEffectif_(ss, t); });
    const sh = feuille(ss, ONGLET.EFFECTIF);
    const v = sh.getDataRange().getValues();
    const h = ligneEnteteEffectif_(v);
    if (h < 0) return;
    const cNom = v[h].map(function (x) { return String(x).trim(); }).indexOf('Nom');
    for (let i = h + 1; i < v.length; i++) {
      if (!nom || cleNom(nettoyer(v[i][cNom])) !== cleNom(nom)) continue; // nom vide : création des colonnes seulement
      Object.keys(cols).forEach(function (t) {
        const caseACocher = t === COL_AGENDA || t === COL_PREVENU;
        sh.getRange(i + 1, cols[t]).setValue(caseACocher ? !!valeurs[t] : (valeurs[t] || ''));
      });
      break;
    }
    invaliderCache_();
  } catch (e) { console.error('Écriture dans Effectif : ' + e); }
}

/** Ligne d'en-tête de l'effectif (celle qui contient « Nom »), 0-based ; -1 si absente. */
function ligneEnteteEffectif_(v) {
  for (let h = 0; h < v.length; h++) if (v[h].map(function (x) { return String(x).trim(); }).indexOf('Nom') >= 0) return h;
  return -1;
}

/**
 * Numéro (1-based) de la colonne « titre » de l'effectif ; la crée à la fin si elle n'existe pas
 * (Mail, Agenda Google, Trinôme, Rôle, Prévenu des absences), avec sa liste ou ses cases à cocher.
 */
function colonneEffectif_(ss, titre) {
  const sh = feuille(ss, ONGLET.EFFECTIF);
  const v = sh.getDataRange().getValues();
  const h = ligneEnteteEffectif_(v);
  if (h < 0) throw new Error('En-tête de l\'effectif introuvable.');
  const ent = v[h].map(function (x) { return String(x).trim(); });
  let c = ent.indexOf(titre);
  if (c >= 0) return c + 1;
  let der = ent.length - 1;
  while (der > 0 && !ent[der]) der--;
  c = der + 1;
  if (c + 1 > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), 1);
  sh.getRange(h + 1, c + 1).setValue(titre);
  try { sh.getRange(h + 1, der + 1).copyTo(sh.getRange(h + 1, c + 1), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false); } catch (e) {}
  try { sh.setColumnWidth(c + 1, titre === 'Mail' ? 220 : titre === COL_ROLE ? 140 : titre === COL_TRINOME ? 80 : 110); } catch (e) {}
  const n = Math.max(v.length - h - 1, 1) + 30;
  try {
    const plage = sh.getRange(h + 2, c + 1, n, 1);
    if (titre === COL_AGENDA || titre === COL_PREVENU) plage.insertCheckboxes();
    if (titre === COL_TRINOME) plage.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['T1', 'T2', 'T3'], true).setAllowInvalid(true)
      .setHelpText('T1, T2 ou T3 dans sa garde. Vide = hors trinôme (DISPO).').build());
    if (titre === COL_ROLE) plage.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(ROLES, true).setAllowInvalid(true).build());
    if (titre === COL_TRINOME || titre === COL_ROLE || titre === COL_PREVENU) plage.setHorizontalAlignment('center');
  } catch (e) {}
  if (titre === COL_TRINOME) try { sh.getRange(h + 1, c + 1).setNote('T1, T2 ou T3 : le trinôme de l\'agent dans SA garde. Vide = hors trinôme (DISPO). ' +
    'Changement à une date précise : onglet Mouvements, « Trinôme ».'); } catch (e) {}
  if (titre === COL_ROLE) try { sh.getRange(h + 1, c + 1).setNote('Chef de garde, Adjoint (ils gèrent la garde dans l\'appli), Stagiaire de garde (stagiaire par défaut) ou ISP de garde (infirmier sur toutes les gardes de sa garde, il se retire dans l\'appli quand il n\'est pas là).'); } catch (e) {}
  if (titre === COL_PREVENU) try { sh.getRange(h + 1, c + 1).setNote('Coché = reçoit un e-mail à chaque absence ou renfort de SA garde (adresse : colonne Mail).'); } catch (e) {}
  return c + 1;
}

/**
 * Effectif → inscriptions Google Agenda : case « Agenda Google » cochée + adresse dans Mail = inscrit ;
 * case décochée (ou adresse vidée) = désinscrit. L'appli écrit les deux colonnes : elles restent d'accord.
 * Adresse mal formée : ignorée ; adresse refusée par Google : effacée et case décochée.
 */
function reprendreMailsEffectif_(ss, d, abonnes) {
  const refusees = adressesRefusees_(), auj = Utilities.formatDate(new Date(), d.tz, 'yyyy-MM-dd');
  let change = false;
  Object.keys(d.personnes).forEach(function (k) {
    const p = d.personnes[k], a = abonnes[k], actuel = (a && a.email) || '';
    let voulu = p.agenda ? p.mail : '';
    if (voulu && refusees.indexOf(voulu) >= 0) { ecrireEffectif_(ss, p.nom, { Mail: '', 'Agenda Google': false }); voulu = ''; }
    if (voulu === actuel) return;
    if (voulu && (!EMAIL_RE.test(voulu) || (a && a.proche === voulu))) return;
    if (voulu) { abonnes[k] = a || { nom: p.nom, depuis: auj }; abonnes[k].email = voulu; }
    else { delete a.email; if (!a.proche) delete abonnes[k]; }
    change = true;
  });
  if (change) enregistrerAbonnes_(abonnes);
}

// ---- Partage avec un proche (conjoint…) : ses gardes seulement, jamais l'accès à l'appli ----

const PROP_PARTAGES = 'AGENDA_PARTAGES'; // { jeton de partage : clé du nom }

function adresseValide_(email) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) throw new Error('Adresse e-mail invalide.');
  if (adressesRefusees_().indexOf(email) >= 0) throw new Error('Google refuse cette adresse (introuvable ou désactivée). Vérifie-la : une lettre en trop ou en moins suffit.');
  return email;
}

// ---- Adresses refusées par Google (fautes de frappe, comptes fermés) ----
// Chaque invitation vers une telle adresse revient en « Delivery Status Notification (Failure) » chez le propriétaire.
// Le menu les retire et les bloque ; on ne touche plus aux invitations déjà faites (les supprimer en renverrait d'autres).

const PROP_REFUSEES = 'AGENDA_ADRESSES_REFUSEES';

function adressesRefusees_() {
  const p = PropertiesService.getScriptProperties().getProperty(PROP_REFUSEES);
  return p ? JSON.parse(p) : [];
}

/** Bloque une adresse et la retire des inscriptions (agent ou proche). Renvoie les noms concernés. */
function retirerAdresseAgenda_(email) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) throw new Error('Adresse e-mail invalide.');
  const props = PropertiesService.getScriptProperties();
  const r = adressesRefusees_();
  if (r.indexOf(email) < 0) { r.push(email); props.setProperty(PROP_REFUSEES, JSON.stringify(r)); }
  const a = abonnesAgenda_(), noms = [];
  Object.keys(a).forEach(function (k) {
    if (a[k].email === email) { delete a[k].email; noms.push(a[k].nom); ecrireEffectif_(classeur_(), a[k].nom, { Mail: '', 'Agenda Google': false }); }
    if (a[k].proche === email) { delete a[k].proche; noms.push(a[k].nom + ' (proche)'); }
    if (!a[k].email && !a[k].proche) delete a[k];
  });
  enregistrerAbonnes_(a);
  programmerSynchro_();
  return noms;
}

/** Retire une adresse de la liste des refusées (bloquée par erreur, ou compte rouvert). */
function debloquerAdresseAgenda_(email) {
  email = String(email || '').trim().toLowerCase();
  const r = adressesRefusees_(), i = r.indexOf(email);
  if (i < 0) return false;
  r.splice(i, 1);
  PropertiesService.getScriptProperties().setProperty(PROP_REFUSEES, JSON.stringify(r));
  return true;
}

/** Menu : liste les adresses bloquées et en débloque une. */
function debloquerAdresseAgendaMenu() {
  const ui = SpreadsheetApp.getUi();
  const r = adressesRefusees_();
  if (!r.length) { ui.alert('📅 Google Agenda', 'Aucune adresse bloquée.', ui.ButtonSet.OK); return; }
  const rep = ui.prompt('📅 Débloquer une adresse', 'Adresses bloquées :\n' + r.join('\n') + '\n\nColle celle à débloquer :', ui.ButtonSet.OK_CANCEL);
  if (rep.getSelectedButton() !== ui.Button.OK) return;
  ui.alert('📅 Google Agenda', debloquerAdresseAgenda_(rep.getResponseText())
    ? 'Adresse débloquée : l\'agent peut la donner dans l\'appli (ou tu peux la taper dans Effectif › Mail).'
    : 'Cette adresse n\'était pas bloquée.', ui.ButtonSet.OK);
}

/** Menu : coller l'adresse qui apparaît dans les « Delivery Status Notification (Failure) ». */
function retirerAdresseAgendaMenu() {
  const ui = SpreadsheetApp.getUi();
  const rep = ui.prompt('📅 Adresse refusée par Google', 'Colle l\'adresse qui revient en « Delivery Status Notification (Failure) » :', ui.ButtonSet.OK_CANCEL);
  if (rep.getSelectedButton() !== ui.Button.OK) return;
  let noms;
  try { noms = retirerAdresseAgenda_(rep.getResponseText()); } catch (e) { ui.alert('📅 Google Agenda', e.message, ui.ButtonSet.OK); return; }
  ui.alert('📅 Google Agenda', (noms.length ? 'Adresse retirée pour : ' + noms.join(', ') + '.' : 'Adresse bloquée (aucun inscrit ne l\'utilisait).') +
    '\n\nPlus aucune invitation ne partira vers elle. L\'agent verra de nouveau le champ dans l\'appli et pourra donner la bonne adresse.', ui.ButtonSet.OK);
}

/** Google Agenda du proche : email vide = retirer. */
function apiProcheAgenda(jeton, email) {
  const ctx = contexte_(jeton);
  const a = abonnesAgenda_(), k = cleNom(ctx.nom);
  if (email) {
    email = adresseValide_(email);
    if (a[k] && a[k].email === email) throw new Error('C\'est déjà ton adresse : mets celle de ton proche.');
    a[k] = a[k] || { nom: ctx.nom, depuis: ctx.aujourdhui };
    a[k].proche = email;
  } else if (a[k]) {
    delete a[k].proche;
    if (!a[k].email) delete a[k];
  }
  enregistrerAbonnes_(a);
  programmerSynchro_();
  return { ok: true, proche: email || '' };
}

function partages_() {
  const p = PropertiesService.getScriptProperties().getProperty(PROP_PARTAGES);
  return p ? JSON.parse(p) : {};
}
function enregistrerPartages_(t) { PropertiesService.getScriptProperties().setProperty(PROP_PARTAGES, JSON.stringify(t)); }

function urlPartage_(d, nom) {
  const t = partages_(), k = cleNom(nom);
  const code = Object.keys(t).filter(function (c) { return t[c] === k; })[0];
  const url = urlAppli_(d);
  return code && url ? url + '?partage=' + code : '';
}

/** Lien de partage en lecture seule : creer = nouveau lien (l'ancien ne marche plus), sinon révoque. */
function apiLienPartage(jeton, creer) {
  const ctx = contexte_(jeton);
  const t = partages_(), k = cleNom(ctx.nom);
  Object.keys(t).forEach(function (c) { if (t[c] === k) delete t[c]; });
  if (creer) t['p' + Utilities.getUuid().replace(/-/g, '')] = k;
  enregistrerPartages_(t);
  return { url: urlPartage_(ctx.d, ctx.nom) };
}

/** Prénom d'un « NOM Prénom ». */
function prenom_(nom) {
  return String(nom).split(' ').filter(function (w) { return w !== w.toUpperCase(); }).join(' ') || nomCourt(nom);
}

/** Version « pour un proche » d'un événement : prénom dans le titre, texte à la 3e personne. */
function pourProche_(e, nom) {
  const pr = prenom_(nom), i = e.titre.indexOf(' ');
  const desc = e.desc.split('\n\n')[0].replace('Tu es en ', pr + ' est en ');
  return { uid: e.uid, cle: e.cle, d: e.d, f: e.f, titre: e.titre.slice(0, i) + ' ' + pr + ' · ' + e.titre.slice(i + 1), desc: desc, sansAlarme: true };
}

/** Flux iCal du lien de partage. */
function agendaPartageIcs_(code) {
  const k = code ? partages_()[code] : null;
  if (!k) return calendrierIcs_('Gardes · lien de partage révoqué', []);
  const ss = classeur_();
  const d = lireDonnees(ss, true);
  const p = d.personnes[k];
  if (!p || /^parti/i.test(p.garde)) return calendrierIcs_('Gardes · lien de partage révoqué', []);
  const planning = construirePlanning(d);
  appliquerRemplacements(planning, d);
  evaluerCouverture(planning, d);
  const auj = Utilities.formatDate(new Date(), d.tz, 'yyyy-MM-dd');
  const evs = evenementsAgenda_(d, planning, p.nom, /^[1-4]$/.test(p.garde) ? p.garde : '', ajouterJours(auj, -31), '9999-12-31').map(function (e) {
    const x = pourProche_(e, p.nom);
    return evenementIcs_(x.uid + '-p', x.cle, x.d, x.f, x.titre, x.desc, true);
  });
  return calendrierIcs_('Gardes de ' + prenom_(p.nom) + ' · ' + d.centre, evs);
}

function programmerSynchro_() {
  const deja = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'synchroAgendas'; });
  if (!deja) ScriptApp.newTrigger('synchroAgendas').timeBased().after(1000).create(); // part dans la minute
}

/** Déclencheur ponctuel. */
function synchroAgendas() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'synchroAgendas') ScriptApp.deleteTrigger(t); });
  synchroAgendas_(classeur_(), 270000);
}

/** Menu : synchronise tout de suite (et fait accepter l'accès à Google Agenda la première fois). */
function synchroAgendasMenu() {
  const ss = SpreadsheetApp.getActive();
  PropertiesService.getScriptProperties().setProperty('SS_ID', ss.getId());
  const r = synchroAgendas_(ss, 240000);
  SpreadsheetApp.getUi().alert('📅 Google Agenda', r.abonnes + ' agent(s) inscrit(s) · ' + r.crees + ' événement(s) créé(s), ' + r.supprimes + ' retiré(s)' +
    (r.reste ? ' · ' + r.reste + ' restant(s) : la suite part toute seule dans une minute.' : ' · à jour.'), SpreadsheetApp.getUi().ButtonSet.OK);
}

function agendaSynchro_(ss, creer) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(PROP_AGENDA_ID);
  let cal = id ? CalendarApp.getCalendarById(id) : null;
  if (!cal && creer) {
    const centre = nettoyer((ss.getSheetByName(ONGLET.PARAM) ? lireDonnees(ss).centre : '') || 'CIS');
    cal = CalendarApp.createCalendar('Gardes · ' + centre + ' (synchro)', { summary: 'Envoie à chaque agent inscrit ses gardes en invitations. Ne pas modifier à la main : recalculé automatiquement.' });
    props.setProperty(PROP_AGENDA_ID, cal.getId());
  }
  // Cet agenda vit dans le compte du propriétaire du script et contient les gardes de TOUS les inscrits :
  // on le masque chez lui (sinon il voit tout le monde, et ses propres gardes en double avec l'invitation).
  if (cal && props.getProperty('AGENDA_SYNCHRO_MASQUE') !== '1') {
    try { cal.setSelected(false); cal.setHidden(true); props.setProperty('AGENDA_SYNCHRO_MASQUE', '1'); } catch (e) { console.error('Masquage agenda : ' + e); }
  }
  return cal;
}

/** Empreinte courte d'un texte (pour savoir si un événement a changé). */
function empreinte_(t) {
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/**
 * Met les agendas des inscrits en conformité avec le planning (de aujourd'hui à HORIZON_JOURS) :
 * crée ce qui manque, retire ce qui a changé ou disparu. S'arrête au bout de « budget » ms et reprend ensuite.
 */
function synchroAgendas_(ss, budget) {
  const debut = Date.now();
  const lock = LockService.getUserLock(); // toutes les exécutions tournent avec le compte du propriétaire
  if (!lock.tryLock(1000)) { programmerSynchro_(); return { abonnes: 0, crees: 0, supprimes: 0, reste: 1 }; }
  try {
    const abonnes = abonnesAgenda_();
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('MAILS_EFFECTIF') !== '1') { // inscrits d'avant la colonne Mail
      Object.keys(abonnes).forEach(function (k) { if (abonnes[k].email) ecrireEffectif_(ss, abonnes[k].nom, { Mail: abonnes[k].email }); });
      props.setProperty('MAILS_EFFECTIF', '1');
    }
    let d = lireDonnees(ss);
    if (!d.colEffectif[COL_AGENDA]) { // création de la case « Agenda Google » : cochée pour les inscrits actuels
      Object.keys(abonnes).forEach(function (k) { if (abonnes[k].email) ecrireEffectif_(ss, abonnes[k].nom, { Mail: abonnes[k].email, 'Agenda Google': true }); });
      ecrireEffectif_(ss, '', { 'Agenda Google': false }); // crée la colonne même sans inscrit
      d = lireDonnees(ss);
    }
    if (d.colEffectif['Mail'] && d.colEffectif[COL_AGENDA]) reprendreMailsEffectif_(ss, d, abonnes);
    const cal = agendaSynchro_(ss, Object.keys(abonnes).length > 0);
    if (!cal) return { abonnes: 0, crees: 0, supprimes: 0, reste: 0 };
    const planning = construirePlanning(d);
    appliquerRemplacements(planning, d);
    evaluerCouverture(planning, d);
    const auj = Utilities.formatDate(new Date(), d.tz, 'yyyy-MM-dd');
    const fin = ajouterJours(auj, HORIZON_JOURS);
    const date = function (cle, h) {
      const k = ajouterJours(cle, Math.floor(h / 24)), x = h % 24;
      return Utilities.parseDate(k + ' ' + pad2(Math.floor(x)) + ':' + pad2(Math.round((x % 1) * 60)), d.tz, 'yyyy-MM-dd HH:mm');
    };
    // Ce qui doit exister
    const voulu = {};
    Object.keys(abonnes).forEach(function (k) {
      const a = abonnes[k], p = d.personnes[k];
      if (!p || !p.disponible) return; // parti : ses gardes à venir sont retirées
      evenementsAgenda_(d, planning, p.nom, /^[1-4]$/.test(p.garde) ? p.garde : '', auj, fin).forEach(function (e0) {
        // l'agent (a.email) et son proche (a.proche, clé « ~P ») : un événement chacun
        [[a.email, ''], [a.proche, '~P']].forEach(function (dest) {
          if (!dest[0]) return;
          const e = dest[1] ? pourProche_(e0, p.nom) : e0;
          const cle = k.replace(/\s+/g, '_') + dest[1] + '|' + e.uid.replace(/-/g, '|');
          const desc = e.desc + '\n\nInvitation automatique : ne réponds pas Oui / Non, ça ne change rien au planning.';
          voulu[cle] = { titre: e.titre, debut: date(e.cle, e.d), fin: date(e.cle, e.f), desc: desc, email: dest[0], jour: e.cle,
            sig: empreinte_([e.titre, e.cle, e.d, e.f, desc, dest[0]].join('|')) };
        });
      });
    });
    // Ce qui existe (événements de l'agenda de synchro à partir d'aujourd'hui)
    const existe = {}, aSupprimer = [];
    cal.getEvents(date(auj, 0), date(fin, 48)).forEach(function (ev) {
      const t = String(ev.getTag('k') || ''), i = t.lastIndexOf('#');
      if (i < 0) return; // pas un événement de la synchro
      const cle = t.slice(0, i), sig = t.slice(i + 1);
      const jour = cle.split('|').slice(2, 5).join('-'); // nom|gG|aaaa|mm|jj|…
      if (jour < auj) return; // garde commencée la veille : on n'y touche plus
      if (!voulu[cle] || voulu[cle].sig !== sig || existe[cle]) aSupprimer.push(ev);
      else existe[cle] = true;
    });
    const aCreer = Object.keys(voulu).filter(function (k) { return !existe[k]; })
      .sort(function (x, y) { return voulu[x].jour < voulu[y].jour ? -1 : voulu[x].jour > voulu[y].jour ? 1 : 0; });
    let crees = 0, supprimes = 0, panne = '';
    const temps = function () { return Date.now() - debut < budget; };
    try {
      const refusees = adressesRefusees_();
      const versRefusee = function (ev) {
        if (!refusees.length) return false;
        try { return ev.getGuestList().some(function (g) { return refusees.indexOf(String(g.getEmail()).toLowerCase()) >= 0; }); } catch (e) { return false; }
      };
      for (let i = 0; i < aSupprimer.length && temps(); i++) {
        // invitation vers une adresse refusée : on la laisse (masquée) plutôt que de provoquer un nouveau retour d'erreur
        if (versRefusee(aSupprimer[i])) aSupprimer[i].deleteTag('k'); else aSupprimer[i].deleteEvent();
        supprimes++;
      }
      for (let i = 0; i < aCreer.length && temps(); i++) {
        const v = voulu[aCreer[i]];
        const ev = cal.createEvent(v.titre, v.debut, v.fin, { description: v.desc, guests: v.email, sendInvites: false });
        ev.setTag('k', aCreer[i] + '#' + v.sig);
        crees++;
      }
    } catch (err) { panne = String(err); console.error('Synchro Google Agenda : ' + panne); } // quota Google : on reprendra plus tard
    const reste = aSupprimer.length - supprimes + aCreer.length - crees;
    if (reste) programmerSynchro_();
    return { abonnes: Object.keys(abonnes).length, crees: crees, supprimes: supprimes, reste: reste, panne: panne };
  } finally { lock.releaseLock(); }
}


function calendrierIcs_(nom, evs) {
  const l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CIS Pont-de-Veyle//Planning//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:' + nom, 'X-APPLE-CALENDAR-COLOR:#A51D1D', 'X-WR-TIMEZONE:Europe/Paris',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
    'BEGIN:VTIMEZONE', 'TZID:Europe/Paris',
    'BEGIN:STANDARD', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'END:STANDARD',
    'BEGIN:DAYLIGHT', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'END:DAYLIGHT',
    'END:VTIMEZONE'];
  evs.forEach(function (e) { e.forEach(function (x) { l.push(x); }); });
  l.push('END:VCALENDAR');
  return l.map(plierIcs_).join('\r\n') + '\r\n';
}

function evenementIcs_(uid, cle, debut, fin, titre, desc, sansAlarme) {
  const dt = function (h) {
    const k = ajouterJours(cle, Math.floor(h / 24)), x = h % 24;
    return k.replace(/-/g, '') + 'T' + pad2(Math.floor(x)) + pad2(Math.round((x % 1) * 60)) + '00';
  };
  const esc = function (t) { return String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); };
  return ['BEGIN:VEVENT', 'UID:' + uid + '@cis-pdv',
    'DTSTAMP:' + Utilities.formatDate(new Date(), 'UTC', "yyyyMMdd'T'HHmmss'Z'"),
    'DTSTART;TZID=Europe/Paris:' + dt(debut), 'DTEND;TZID=Europe/Paris:' + dt(fin),
    'SUMMARY:' + esc(titre), 'LOCATION:' + esc('CIS Pont-de-Veyle'), 'DESCRIPTION:' + esc(desc),
  ].concat(sansAlarme ? [] : ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(titre), 'TRIGGER:-PT1H', 'END:VALARM'])
    .concat(['END:VEVENT']);
}

/** Lignes iCal de 75 octets maximum (RFC 5545). */
function plierIcs_(ligne) {
  const out = [];
  let s = ligne;
  const octets = function (t) { return Utilities.newBlob(t).getBytes().length; };
  while (octets(s) > 74) {
    let i = Math.min(s.length, 70);
    while (i > 1 && octets(s.slice(0, i)) > 74) i--;
    if (/[\uD800-\uDBFF]/.test(s.charAt(i - 1))) i--;
    out.push(s.slice(0, i));
    s = ' ' + s.slice(i);
  }
  out.push(s);
  return out.join('\r\n');
}
