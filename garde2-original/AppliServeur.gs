/**
 * APPLI WEB — GARDE 2
 * ------------------------------------------------------------------
 * Déploiement : Déployer > Nouveau déploiement > Application web
 *   Exécuter en tant que : Moi      Accès : Tout le monde
 * Puis menu 🚒 Planning > 📱 Liens personnels de l'appli.
 *
 * Chaque pompier a un lien personnel (…/exec?id=XXXX). Les jetons sont gardés
 * dans les propriétés du script, jamais dans le classeur (que tout le monde lit).
 * L'appli tourne avec le compte du propriétaire : l'équipe reste en lecture seule
 * sur le Google Sheet.
 */

const PROP_JETONS = 'JETONS';
const LIB_ROLE = { POSTE: 'POSTÉ', AST1: 'AST 1', AST2: 'AST 2', AST3: 'AST 3', STAG: 'STAGIAIRE' };
const HORIZON_JOURS = 120; // gardes proposées à la déclaration

// ======================= Pages & liens ============================

function doGet(e) {
  const jeton = (e && e.parameter && e.parameter.id) ? String(e.parameter.id).replace(/[^A-Za-z0-9]/g, '') : '';
  if (e && e.parameter && e.parameter.agenda) {
    return ContentService.createTextOutput(agendaIcs_(jeton)).setMimeType(ContentService.MimeType.ICAL);
  }
  const t = HtmlService.createTemplateFromFile('Appli');
  t.jeton = jeton;
  return t.evaluate()
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL) // affichage dans la page d'accueil GitHub
    .setTitle('Garde 2 · Pont de Veyle')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

function classeur_() {
  let ss = null;
  try { ss = SpreadsheetApp.getActive(); } catch (e) { ss = null; }
  if (ss) return ss;
  const id = PropertiesService.getScriptProperties().getProperty('SS_ID');
  if (!id) throw new Error('Appli non initialisée : lancez 🚒 Planning > Initialiser les onglets.');
  return SpreadsheetApp.openById(id);
}

function jetons_() {
  const p = PropertiesService.getScriptProperties().getProperty(PROP_JETONS);
  return p ? JSON.parse(p) : {};
}
function enregistrerJetons_(j) { PropertiesService.getScriptProperties().setProperty(PROP_JETONS, JSON.stringify(j)); }

/** Les personnes qui reçoivent un lien : trinômes, stagiaires de la garde, chef et adjoint. */
function membresAppli_(d) {
  const noms = [];
  const add = function (n) { if (n && noms.map(cleNom).indexOf(cleNom(n)) < 0) noms.push(nettoyer(n)); };
  add(d.chef); add(d.adjoint);
  d.trinomes.forEach(function (t) { t.membres.forEach(add); });
  Object.keys(d.personnes).forEach(function (k) {
    const p = d.personnes[k];
    if (p.stagiaire && (p.garde === '2' || cleNom(p.nom) === cleNom(d.stagiaireDefaut))) add(p.nom);
  });
  return noms;
}

function nouveauJeton_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 12); }

/** Menu : crée les jetons manquants et affiche les liens (visibles par le propriétaire seul). */
function afficherLiens() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  PropertiesService.getScriptProperties().setProperty('SS_ID', ss.getId());
  const d0 = lireDonnees(ss);
  let url = d0.urlAppli || ScriptApp.getService().getUrl() || '';
  if (/\/dev$/.test(url)) url = '';
  if (!url) {
    SpreadsheetApp.getUi().alert('Déployez d\'abord l\'appli : Extensions > Apps Script > Déployer > Nouveau déploiement > Application web (Exécuter en tant que : Moi · Accès : Tout le monde), puis colle l\'adresse « …/exec » dans Paramètres, ligne « Adresse de l\'appli ».');
    return;
  }
  const d = lireDonnees(ss);
  const j = jetons_();
  const parNom = {};
  Object.keys(j).forEach(function (t) { parNom[cleNom(j[t])] = t; });
  const base = d.urlAccueil || url; // page d'accueil GitHub (icône + installation) si elle est renseignée
  const lignes = membresAppli_(d).map(function (n) {
    let t = parNom[cleNom(n)];
    if (!t) { t = nouveauJeton_(); j[t] = n; }
    return { nom: n, lien: base + (base.indexOf('?') >= 0 ? '&' : '?') + 'id=' + t };
  });
  enregistrerJetons_(j);
  const html = '<div style="font-family:Arial,sans-serif;font-size:13px">' +
    '<p>Envoie à chacun <b>son</b> lien en message privé. Le lien = son identité : ne pas le partager dans le groupe.</p>' +
    '<table style="border-collapse:collapse;width:100%">' + lignes.map(function (l) {
      return '<tr><td style="padding:6px;border-bottom:1px solid #ddd;white-space:nowrap"><b>' + echapper_(l.nom) + '</b></td>' +
        '<td style="padding:6px;border-bottom:1px solid #ddd"><input style="width:100%" readonly onclick="this.select()" value="' + echapper_(l.lien) + '"></td></tr>';
    }).join('') + '</table></div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(720).setHeight(520), '📱 Liens personnels de l\'appli');
}

/** Menu : révoque le lien d'une personne et lui en crée un nouveau. */
function regenererLien() {
  const ss = SpreadsheetApp.getActive();
  if (!estProprietaire(ss)) return;
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Régénérer un lien', 'Nom exact de la personne (ex. BOYAT Fabien) :', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const nom = nettoyer(r.getResponseText());
  const j = jetons_();
  Object.keys(j).forEach(function (t) { if (cleNom(j[t]) === cleNom(nom)) delete j[t]; });
  j[nouveauJeton_()] = nom;
  enregistrerJetons_(j);
  afficherLiens();
}

// ======================= Contexte & calculs =======================

function contexte_(jeton) {
  const code = String(jeton || '').replace(/[^A-Za-z0-9]/g, '');
  const tous = jetons_();
  const nom = tous[code];
  if (!nom) throw new Error('Lien inconnu ou expiré (code « ' + code.slice(0, 4) + '… », ' + Object.keys(tous).length + ' liens actifs). Demande ton lien personnel au chef de garde.');
  const ss = classeur_();
  const d = lireDonnees(ss);
  const planning = construirePlanning(d);
  appliquerRemplacements(planning, d);
  evaluerCouverture(planning, d);
  const role = cleNom(nom) === cleNom(d.chef) ? 'chef' : cleNom(nom) === cleNom(d.adjoint) ? 'adjoint' : 'membre';
  return { ss: ss, d: d, planning: planning, nom: nom, role: role, aujourdhui: Utilities.formatDate(new Date(), d.tz, 'yyyy-MM-dd') };
}

function estResponsable_(ctx) { return ctx.role === 'chef' || ctx.role === 'adjoint'; }

/** Rôles tenus par « nom » sur un créneau (après remplacements). */
function rolesDe_(c, nom) {
  const out = [];
  c.positions.forEach(function (p) {
    p.segments.forEach(function (s) {
      if (s.nom && cleNom(s.nom) === cleNom(nom)) out.push({ role: p.role, d: s.d, f: s.f });
    });
  });
  c.renforts.forEach(function (x) { if (cleNom(x.nom) === cleNom(nom)) out.push({ role: 'STAG', d: x.d, f: x.f }); });
  return out;
}

function trinomeDe_(d, nom) {
  for (let i = 0; i < d.trinomes.length; i++) {
    if (d.trinomes[i].membres.map(cleNom).indexOf(cleNom(nom)) >= 0) return d.trinomes[i].nom;
  }
  return '';
}

/**
 * Regroupe les créneaux par « garde déclarable » : la nuit d'un jour, et le jour
 * (journée postée, ou matin + après-midi du dimanche).
 */
function gardesDeclarables_(ctx, filtreNom) {
  const fin = ajouterJours(ctx.aujourdhui, HORIZON_JOURS);
  const groupes = {};
  const ordre = [];
  ctx.planning.creneaux.forEach(function (c) {
    if (c.cle < ctx.aujourdhui || c.cle > fin) return;
    const nature = c.type === 'NUIT' ? 'Nuit' : 'Jour';
    const roles = filtreNom ? rolesDe_(c, filtreNom) : [];
    if (filtreNom && !roles.length) return;
    const id = c.cle + '|' + nature;
    if (!groupes[id]) { groupes[id] = { id: id, cle: c.cle, nature: nature, creneaux: [], roles: [], debut: c.debut, fin: c.fin, ferie: c.ferie, weekend: c.weekend }; ordre.push(id); }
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
    const principal = g.roles.length ? g.roles[0].role : '';
    return {
      id: g.id, cle: g.cle, nature: g.nature, libelle: libelle, ferie: g.ferie,
      jourCourt: JOURS_COURTS[j], jourNum: g.cle.slice(8, 10), mois: MOIS[Number(g.cle.slice(5, 7)) - 1].slice(0, 4).toLowerCase() + '.',
      dateTxt: JOURS_COURTS[j] + ' ' + g.cle.slice(8, 10) + '/' + g.cle.slice(5, 7),
      horaire: hh(g.debut) + ' – ' + hh(g.fin), debut: g.debut, fin: g.fin,
      role: rolesTxt.join(' / '), roleCode: principal,
    };
  });
}

function enginsDe_(c) {
  const cv = c.couverture;
  if (cv.FPTSR && cv.VSAV) {
    const epc = c.poste === null && cv.EPC;
    return { texte: c.poste !== null ? 'FPTSR + VSAV' : (epc ? 'FPTSR + VSAV ou EPC' : 'FPTSR + VSAV'),
      niveau: (c.poste !== null || epc) ? 'ok' : 'moyen', messages: cv.messages };
  }
  return { texte: ['FPTSR', 'VSAV'].filter(function (e) { return !cv[e]; }).join(' + ') + ' non armé', niveau: 'ko', messages: cv.messages };
}

function personneInfo_(d, nom) {
  const p = d.personnes[cleNom(nom)];
  if (!p) return '';
  const garde = p.garde ? (/^\d$/.test(p.garde) ? 'Équipe ' + p.garde : p.garde) : '';
  return [garde, p.fonction, p.permis].filter(String).join(' · ');
}

// ======================= API (google.script.run) ==================

function apiAccueil(jeton) {
  const ctx = contexte_(jeton);
  const gardes = gardesDeclarables_(ctx, ctx.nom).slice(0, 6);
  return {
    nom: ctx.nom, prenom: ctx.nom.split(' ').slice(1).join(' ') || ctx.nom,
    trinome: trinomeDe_(ctx.d, ctx.nom), role: ctx.role, gardes: gardes,
    urlPlanning: ctx.ss.getUrl(),
    urlAgenda: urlAgenda_(ctx.d, jeton),
  };
}

/** État de la garde d'un jour (tous les créneaux de ce jour). */
function apiEtat(jeton, cle) {
  const ctx = contexte_(jeton);
  const jours = [];
  ctx.planning.creneaux.forEach(function (c) { if (jours.indexOf(c.cle) < 0) jours.push(c.cle); });
  jours.sort();
  if (!cle || jours.indexOf(cle) < 0) {
    cle = jours.filter(function (k) { return k >= ajouterJours(ctx.aujourdhui, -1); })[0] || jours[jours.length - 1];
  }
  const i = jours.indexOf(cle);
  const crs = ctx.planning.creneaux.filter(function (c) { return c.cle === cle; });
  const j = jourSemaine(cle);
  const mois = MOIS[Number(cle.slice(5, 7)) - 1].toLowerCase();
  const nomJour = JOURS[j].charAt(0).toUpperCase() + JOURS[j].slice(1);
  return {
    cle: cle, precedent: i > 0 ? jours[i - 1] : null, suivant: i < jours.length - 1 ? jours[i + 1] : null,
    titre: nomJour + ' ' + Number(cle.slice(8, 10)) + ' ' + mois,
    sousTitre: 'Garde 2 · ' + (crs[0] && crs[0].ferie ? crs[0].ferie : crs.some(function (c) { return c.weekend; }) ? 'week-end' : 'nuit'),
    creneaux: crs.map(function (c) {
      const lib = { NUIT: 'Nuit', JOUR: 'Jour', MATIN: 'Matin', APREM: 'Après-midi' }[c.type];
      const blocs = [];
      const bloc = function (code, titre, sous) {
        const lignes = [];
        c.positions.filter(function (p) { return p.role === code; }).forEach(function (p) {
          if (code === 'STAG') {
            p.segments.forEach(function (s) { if (s.nom) lignes.push({ texte: s.nom, etat: cleNom(s.nom) === cleNom(p.titulaire) ? 'normal' : 'remplace', detail: (s.d > c.debut || s.f < c.fin) ? hh(s.d) + ' – ' + hh(s.f) : '' }); });
            return;
          }
          if (p.segments.length === 1) {
            const s = p.segments[0];
            if (!s.nom) lignes.push({ texte: p.titulaire, etat: 'absent', detail: 'non remplacé' });
            else lignes.push({ texte: s.nom, etat: cleNom(s.nom) === cleNom(p.titulaire) ? 'normal' : 'remplace', detail: cleNom(s.nom) === cleNom(p.titulaire) ? '' : 'remplace ' + nomCourt(p.titulaire) });
          } else {
            lignes.push({ etat: p.segments.some(function (s) { return !s.nom; }) ? 'absent' : 'partiel', sous: p.segments.map(function (s) {
              return { texte: s.nom || (p.titulaire + ' · non remplacé'), detail: hh(s.d) + ' – ' + hh(s.f) };
            }) });
          }
        });
        if (code === 'STAG') c.renforts.forEach(function (x) { lignes.push({ texte: x.nom, etat: 'normal', detail: (x.d > c.debut || x.f < c.fin) ? hh(x.d) + ' – ' + hh(x.f) : 'en plus' }); });
        if (lignes.length || code === 'STAG') blocs.push({ code: code, titre: titre, sous: sous, lignes: lignes });
      };
      if (c.poste !== null) bloc('POSTE', 'GARDE POSTÉE', 'VSAV 4 min');
      bloc('AST1', 'AST 1', 'FPTSR');
      bloc('AST2', 'AST 2', 'FPTSR');
      if (c.poste === null) bloc('AST3', 'AST 3', 'VSAV ou EPC');
      bloc('STAG', 'STAGIAIRE', '');
      return { onglet: lib + ' · ' + hh(c.debut) + ' – ' + hh(c.fin), blocs: blocs, engins: enginsDe_(c) };
    }),
  };
}

/** Gardes que je peux déclarer (les miennes, ou toutes pour chef / adjoint en mode « pour quelqu'un »). */
function apiGardesADeclarer(jeton, pourAutrui) {
  const ctx = contexte_(jeton);
  if (pourAutrui && !estResponsable_(ctx)) throw new Error('Réservé au chef de garde et à son adjoint.');
  return gardesDeclarables_(ctx, pourAutrui ? null : ctx.nom);
}

/** Personnes de garde sur une garde déclarable (mode « pour quelqu'un »). */
function apiPersonnesDeGarde(jeton, id) {
  const ctx = contexte_(jeton);
  if (!estResponsable_(ctx)) throw new Error('Réservé au chef de garde et à son adjoint.');
  const g = trouverGarde_(ctx, id);
  const noms = [];
  g.creneaux.forEach(function (c) {
    c.positions.forEach(function (p) { p.segments.forEach(function (s) { if (s.nom && noms.indexOf(s.nom) < 0) noms.push(s.nom); }); });
  });
  return noms.sort();
}

function trouverGarde_(ctx, id) {
  const parts = String(id).split('|');
  const crs = ctx.planning.creneaux.filter(function (c) { return c.cle === parts[0] && ((c.type === 'NUIT') === (parts[1] === 'Nuit')); });
  if (!crs.length) throw new Error('Cette garde n\'existe pas (ou plus).');
  return { cle: parts[0], nature: parts[1], creneaux: crs,
    debut: Math.min.apply(null, crs.map(function (c) { return c.debut; })), fin: Math.max.apply(null, crs.map(function (c) { return c.fin; })) };
}

/** Remplaçants possibles, compétence égale d'abord. */
function apiCandidats(jeton, id, absent) {
  const ctx = contexte_(jeton);
  absent = absent && estResponsable_(ctx) ? absent : ctx.nom;
  const g = trouverGarde_(ctx, id);
  const pris = {};
  g.creneaux.forEach(function (c) {
    c.positions.forEach(function (p) { p.segments.forEach(function (s) { if (s.nom) pris[cleNom(s.nom)] = true; }); });
    c.renforts.forEach(function (x) { pris[cleNom(x.nom)] = true; });
  });
  const pa = ctx.d.personnes[cleNom(absent)];
  const estStagiaire = !!(pa && pa.stagiaire);
  const egaux = [], autres = [];
  Object.keys(ctx.d.personnes).sort().forEach(function (k) {
    const p = ctx.d.personnes[k];
    if (pris[k] || k === cleNom(absent)) return;
    if (estStagiaire !== !!p.stagiaire) return;
    if (/disponibilit/i.test(p.garde)) return;
    if (estStagiaire) { egaux.push({ nom: p.nom, info: personneInfo_(ctx.d, p.nom) }); return; }
    const manque = pa ? COMPETENCES.filter(function (c) { return pa.comps[c] && !p.comps[c]; }) : [];
    const manqueAff = manque.filter(function (c) { return !manque.some(function (m) { return m !== c && (fermeture({ [m]: true })[c]); }); });
    if (!manque.length && p.renseigne) egaux.push({ nom: p.nom, info: personneInfo_(ctx.d, p.nom) });
    else autres.push({ nom: p.nom, info: p.renseigne ? 'Sans ' + manqueAff.join(', ') : 'Compétences non renseignées' });
  });
  // Collègues de garde sur ce créneau : échange de rang possible (ex. AST 1 ↔ AST 2)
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

/** Enregistre une déclaration. data = {id, absent, remplacant, debut, fin} (heures décimales ou null). */
function apiDeclarer(jeton, data) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    let ctx = contexte_(jeton);
    const absent = data.absent && estResponsable_(ctx) ? nettoyer(data.absent) : ctx.nom;
    const g = trouverGarde_(ctx, data.id);
    const deGarde = g.creneaux.some(function (c) { return rolesDe_(c, absent).length; });
    if (!deGarde) throw new Error(absent + ' n\'est pas de garde sur ce créneau.');
    const remplacant = nettoyer(data.remplacant || '');
    if (remplacant && !ctx.d.personnes[cleNom(remplacant)]) throw new Error('Remplaçant inconnu.');
    const partiel = data.debut !== null && data.debut !== undefined && (data.debut > g.debut || data.fin < g.fin);
    const fmt = function (h) { const x = ((h % 24) + 24) % 24; return pad2(Math.floor(x)) + ':' + pad2(Math.round((x % 1) * 60)); };
    const ferie = (ctx.d.calendrier.filter(function (x) { return x.cle === g.cle; })[0] || {}).ferie || '';
    const sh = feuille(ctx.ss, ONGLET.REMP);
    const ligne = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(ligne, 1, 1, 9).setNumberFormat('@').setValues([[
      libelleDate(g.cle, ferie), g.nature, absent, remplacant,
      partiel ? fmt(data.debut) : '', partiel ? fmt(data.fin) : '',
      'via appli · ' + Utilities.formatDate(new Date(), ctx.d.tz, 'dd/MM HH:mm'), '', ctx.nom,
    ]]);
    genererSansVerrou(ctx.ss, [g.cle.slice(0, 7)]);

    // Résultat après enregistrement
    ctx = contexte_(jeton);
    const r = ctx.d.remplacements.filter(function (x) { return x.ligne === ligne; })[0];
    const statut = r ? r.statut.join(' · ') : '';
    const g2 = trouverGarde_(ctx, data.id);
    const engins = g2.creneaux.map(enginsDe_);
    const pire = engins.filter(function (e) { return e.niveau === 'ko'; })[0] || engins.filter(function (e) { return e.niveau === 'moyen'; })[0] || engins[0];
    const horaire = partiel ? hh(data.debut) + ' – ' + hh(data.fin) : hh(g.debut) + ' – ' + hh(g.fin);
    const quand = JOURS_COURTS[jourSemaine(g.cle)].toLowerCase() + ' ' + g.cle.slice(8, 10) + '/' + g.cle.slice(5, 7) + ' · ' + g.nature.toLowerCase() + ' ' + horaire;
    const estEchange = !!(r && r.echange);
    notifier_(ctx, '[Garde 2] ' + (estEchange ? 'Échange ' + nomCourt(absent) + ' ↔ ' + nomCourt(remplacant) + ' · ' + quand
      : nomCourt(absent) + ' absent ' + quand + (remplacant ? ' → ' + nomCourt(remplacant) : ' · NON REMPLACÉ')),
      '<p><b>' + echapper_(absent) + '</b> ne peut pas assurer la garde du <b>' + echapper_(quand) + '</b>.</p>' +
      '<p>Remplaçant : <b>' + echapper_(remplacant || 'pas encore trouvé') + '</b></p>' +
      '<p>Engins : <b>' + echapper_(pire.texte) + '</b>' + (pire.messages.length ? '<br>' + pire.messages.map(echapper_).join('<br>') : '') + '</p>' +
      '<p>Contrôle : ' + echapper_(statut) + '</p><p style="color:#777">Déclaré par ' + echapper_(ctx.nom) + ' via l\'appli.</p>');
    return { ok: true, absent: absent, remplacant: remplacant, quand: quand, statut: statut, echange: !!(r && r.echange),
      niveau: /⛔/.test(statut) ? 'ko' : /⚠/.test(statut) ? 'moyen' : 'ok', engins: pire };
  } finally {
    lock.releaseLock();
  }
}

/** Mes déclarations à venir (toutes pour chef / adjoint). */
function apiMesDeclarations(jeton) {
  const ctx = contexte_(jeton);
  const sh = feuille(ctx.ss, ONGLET.REMP);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const v = sh.getRange(2, 1, last - 1, 9).getValues();
  const out = [];
  v.forEach(function (r, i) {
    const k = cleDate(r[0], ctx.d.tz);
    if (!k || k < ctx.aujourdhui) return;
    const moi = cleNom(r[8]) === cleNom(ctx.nom) || cleNom(r[2]) === cleNom(ctx.nom);
    if (!moi && !estResponsable_(ctx)) return;
    out.push({ ligne: i + 2, cle: k, date: libelleDate(k, ''), creneau: String(r[1]), absent: nettoyer(r[2]) || 'Stagiaire en plus',
      remplacant: nettoyer(r[3]), horaire: r[4] ? heureTxt_(r[4], ctx.d.tz) + ' – ' + heureTxt_(r[5], ctx.d.tz) : '', statut: String(r[7] || ''), moi: moi });
  });
  return out.sort(function (a, b) { return a.cle < b.cle ? -1 : 1; });
}

/** « Je reprends ma garde » : supprime la déclaration. */
function apiAnnuler(jeton, ligne, cle, absent) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) throw new Error('Le planning est occupé, réessaie dans quelques secondes.');
  try {
    const ctx = contexte_(jeton);
    const sh = feuille(ctx.ss, ONGLET.REMP);
    const r = sh.getRange(ligne, 1, 1, 9).getValues()[0];
    if (cleDate(r[0], ctx.d.tz) !== cle || cleNom(r[2] || 'Stagiaire en plus') !== cleNom(absent)) throw new Error('Cette déclaration a changé entre-temps, recharge la page.');
    const moi = cleNom(r[8]) === cleNom(ctx.nom) || cleNom(r[2]) === cleNom(ctx.nom);
    if (!moi && !estResponsable_(ctx)) throw new Error('Tu ne peux annuler que tes propres déclarations.');
    sh.deleteRow(ligne);
    genererSansVerrou(ctx.ss, [cle.slice(0, 7)]);
    notifier_(ctx, '[Garde 2] Annulation : ' + nomCourt(r[2] || 'stagiaire') + ' reprend sa garde du ' + libelleDate(cle, '').replace(/^\S+ /, ''),
      '<p><b>' + echapper_(nettoyer(r[2]) || 'Stagiaire') + '</b> reprend sa garde (' + echapper_(libelleDate(cle, '')) + ', ' + echapper_(r[1]) + ').</p><p style="color:#777">Annulé par ' + echapper_(ctx.nom) + '.</p>');
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Tableau de bord du chef de garde et de l'adjoint. */
function apiTableauBord(jeton) {
  const ctx = contexte_(jeton);
  if (!estResponsable_(ctx)) throw new Error('Réservé au chef de garde et à son adjoint.');
  const aTraiter = [];
  let nonRemplaces = 0, sousArmes = 0;
  ctx.planning.creneaux.forEach(function (c) {
    if (c.cle < ctx.aujourdhui) return;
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
      cle: c.cle, quand: JOURS_COURTS[jourSemaine(c.cle)] + ' ' + c.cle.slice(8, 10) + '/' + c.cle.slice(5, 7) + ' · ' + { NUIT: 'Nuit', JOUR: 'Jour', MATIN: 'Matin', APREM: 'Après-midi' }[c.type],
      texte: absents.length ? absents.join(', ') + ' absent' + (absents.length > 1 ? 's' : '') + ', pas de remplaçant' : 'Garde sous-armée',
      detail: e.niveau === 'ko' ? e.texte : (e.messages[0] || ''), niveau: absents.length ? 'ko' : 'moyen',
    });
  });
  const sh = feuille(ctx.ss, ONGLET.REMP);
  const last = sh.getLastRow();
  const v = last >= 2 ? sh.getRange(2, 1, last - 1, 9).getValues() : [];
  const moisCourant = ctx.aujourdhui.slice(0, 7);
  let nbMois = 0;
  const dernieres = [];
  for (let i = v.length - 1; i >= 0; i--) {
    const k = cleDate(v[i][0], ctx.d.tz);
    if (!k) continue;
    if (k.slice(0, 7) === moisCourant) nbMois++;
    if (dernieres.length < 6) dernieres.push({
      texte: (nettoyer(v[i][2]) ? nomCourt(v[i][2]) : 'Stagiaire en plus') + (nettoyer(v[i][3]) ? ' → ' + nomCourt(v[i][3]) : ' · non remplacé'),
      quand: JOURS_COURTS[jourSemaine(k)] + ' ' + k.slice(8, 10) + '/' + k.slice(5, 7) + ' · ' + String(v[i][1]).toLowerCase(),
    });
  }
  return { nonRemplaces: nonRemplaces, sousArmes: sousArmes, nbMois: nbMois, aTraiter: aTraiter.slice(0, 12), dernieres: dernieres, urlPlanning: ctx.ss.getUrl() };
}

// ======================= Outils ===================================

function notifier_(ctx, sujet, html) {
  if (!ctx.d.notifications.length) return;
  try {
    MailApp.sendEmail({ to: ctx.d.notifications.join(','), subject: sujet, htmlBody: html + '<p><a href="' + ctx.ss.getUrl() + '">Ouvrir le planning</a></p>', name: 'Planning Garde 2' });
  } catch (e) { console.error('E-mail non envoyé : ' + e); }
}

function heureTxt_(v, tz) { const h = heure(v, tz); return h === null ? '' : hh(h); }

function echapper_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ======================= Agenda « Mes gardes » (abonnement iCal) ===

function urlAppli_(d) {
  let url = d.urlAppli || '';
  try { if (!url) url = ScriptApp.getService().getUrl() || ''; } catch (e) { url = ''; }
  return url;
}

function urlAgenda_(d, jeton) {
  const url = urlAppli_(d);
  return url ? url + '?id=' + String(jeton).replace(/[^A-Za-z0-9]/g, '') + '&agenda=1' : '';
}

/**
 * Flux iCal personnel : les gardes de la personne (après remplacements), d'un mois en arrière
 * jusqu'à la fin du planning. Le téléphone s'y abonne et se met à jour tout seul.
 */
function agendaIcs_(jeton) {
  let ctx;
  try { ctx = contexte_(jeton); } catch (err) {
    return calendrierIcs_('Garde 2 · lien invalide', []);
  }
  const LIB = { POSTE: 'Garde postée', AST1: 'AST 1', AST2: 'AST 2', AST3: 'AST 3', STAG: 'Stagiaire' };
  const ENG = { POSTE: ' (VSAV 4 min)', AST1: ' (FPTSR)', AST2: ' (FPTSR)', AST3: ' (VSAV ou EPC)', STAG: '' };
  const TYPE = { NUIT: 'Nuit', JOUR: 'Jour', MATIN: 'Matin', APREM: 'Après-midi' };
  const depuis = ajouterJours(ctx.aujourdhui, -31);
  const evs = [];
  ctx.planning.creneaux.forEach(function (c) {
    if (c.cle < depuis) return;
    rolesDe_(c, ctx.nom).forEach(function (r, j) {
      const titre = (r.role === 'POSTE' ? '🟡 ' : '🚒 ') + LIB[r.role] + ' · ' + TYPE[c.type] + (c.ferie ? ' · ' + c.ferie : '');
      const avec = [];
      c.positions.forEach(function (p) {
        if (p.role !== r.role) return;
        p.segments.forEach(function (s) { if (s.nom && cleNom(s.nom) !== cleNom(ctx.nom) && avec.indexOf(nomCourt(s.nom)) < 0) avec.push(nomCourt(s.nom)); });
      });
      const desc = 'Garde 2 · ' + hh(r.d) + ' – ' + hh(r.f) + '\nTu es en ' + LIB[r.role] + ENG[r.role] +
        (avec.length ? '\nAvec : ' + avec.join(', ') : '') + '\nEngins : ' + enginsDe_(c).texte +
        '\n\nUne absence ? Déclare-la dans l\'appli Garde 2.';
      evs.push(evenementIcs_('g2-' + c.cle + '-' + c.type + '-' + r.role + '-' + j, c.cle, r.d, r.f, titre, desc, ctx.d.tz));
    });
  });
  return calendrierIcs_('Mes gardes · Garde 2', evs);
}

function calendrierIcs_(nom, evs) {
  const l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Garde 2 Pont de Veyle//Planning//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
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

function evenementIcs_(uid, cle, debut, fin, titre, desc, tz) {
  const dt = function (h) {
    const k = ajouterJours(cle, Math.floor(h / 24)), x = h % 24;
    return k.replace(/-/g, '') + 'T' + pad2(Math.floor(x)) + pad2(Math.round((x % 1) * 60)) + '00';
  };
  const esc = function (t) { return String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); };
  return ['BEGIN:VEVENT', 'UID:' + uid + '@garde2-pdv',
    'DTSTAMP:' + Utilities.formatDate(new Date(), 'UTC', "yyyyMMdd'T'HHmmss'Z'"),
    'DTSTART;TZID=Europe/Paris:' + dt(debut), 'DTEND;TZID=Europe/Paris:' + dt(fin),
    'SUMMARY:' + esc(titre), 'LOCATION:' + esc('CIS Pont-de-Veyle'), 'DESCRIPTION:' + esc(desc),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(titre), 'TRIGGER:-PT1H', 'END:VALARM',
    'END:VEVENT'];
}

/** Lignes iCal de 75 octets maximum (RFC 5545). */
function plierIcs_(ligne) {
  const out = [];
  let s = ligne;
  const octets = function (t) { return Utilities.newBlob(t).getBytes().length; };
  while (octets(s) > 74) {
    let i = Math.min(s.length, 70);
    while (i > 1 && octets(s.slice(0, i)) > 74) i--;
    if (/[\uD800-\uDBFF]/.test(s.charAt(i - 1))) i--; // ne pas couper un émoji
    out.push(s.slice(0, i));
    s = ' ' + s.slice(i);
  }
  out.push(s);
  return out.join('\r\n');
}