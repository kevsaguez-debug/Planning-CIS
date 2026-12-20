/**
 * Captures pour les tutos publics (site d'accueil, dossier aide/) : node test/tutos.js <dossier>
 * Équipe entièrement FICTIVE : chaque vrai nom de l'effectif de départ est remplacé, et chaque capture
 * est refusée si un vrai nom ou prénom apparaît encore à l'écran.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { Classeur, creerContexte, setHorloge } = require('./maquette');

const sortie = process.argv[2] || path.join(__dirname, 'tutos');
fs.mkdirSync(sortie, { recursive: true });
setHorloge(new Date('2027-01-06T10:00:00+01:00'));
const ss = new Classeur();
const G = creerContexte(ss);
G.initialiser();

// ---- Noms fictifs ----
const NOMS = ['ARNAUD', 'BLANCHARD', 'CARON', 'DELORME', 'ESTEVE', 'FAURE', 'GAUTIER', 'HUET', 'JOLY', 'LACROIX', 'MAILLARD', 'NOEL',
  'OLLIVIER', 'PERRIN', 'QUENTIN', 'RENAUD', 'SAUNIER', 'TESSIER', 'VIDAL', 'WEBER', 'ADAM', 'BARRE', 'COLLET', 'DUFOUR', 'ETIENNE',
  'FLEURY', 'GILLET', 'HAMON', 'JACOB', 'LEBRUN', 'MARCHAND', 'NICOLAS', 'PICARD', 'ROCHE', 'SIMON', 'TRAN', 'VASSEUR', 'AUBERT',
  'BOUCHET', 'CHARPENTIER', 'DUMONT', 'FERRAND', 'GUYOT', 'HERVE', 'LAMBERT', 'MOREL', 'PAYET', 'REY', 'SCHMITT', 'VINCENT',
  'BRUN', 'CLEMENT', 'DEVAUX', 'GERMAIN', 'LEROUX', 'MEUNIER', 'POULAIN', 'RIVIERE', 'TISSOT', 'BAILLY', 'COSTE', 'LEGRAND'];
const PRENOMS = ['Alexis', 'Bastien', 'Camille', 'Damien', 'Élodie', 'Florian', 'Gaël', 'Hélène', 'Inès', 'Julien', 'Karine', 'Léo',
  'Mathilde', 'Nathan', 'Océane', 'Pascal', 'Quentin', 'Romain', 'Sophie', 'Thibault', 'Ugo', 'Victor', 'Wendy', 'Yohann', 'Zoé',
  'Adrien', 'Bruno', 'Chloé', 'Denis', 'Emma', 'Franck', 'Gilles', 'Hugo', 'Isabelle', 'Jules', 'Laura', 'Maxence', 'Nina', 'Olivier',
  'Pauline', 'Rémi', 'Sarah', 'Théo', 'Valentine', 'Xavier', 'Yanis', 'Arthur', 'Baptiste', 'Céline', 'David', 'Estelle', 'Fanny',
  'Grégory', 'Jade', 'Lucas', 'Manon', 'Nicolas', 'Patrice', 'Roxane', 'Sylvain', 'Tom', 'Vanessa'];
const sansAccent = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const plat = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const effectif = ss.getSheetByName('Effectif');
const vrais = effectif.v.slice(1).map(r => String(r[2] || '').trim()).filter(Boolean);
const mots = new Set();
vrais.forEach(n => n.split(/[\s-]+/).forEach(m => { if (m.length > 2) mots.add(sansAccent(m)); }));
const faux = {};
let iN = 0, iP = 0;
vrais.forEach(n => {
  let nom, prenom;
  do { nom = NOMS[iN++ % NOMS.length]; } while (mots.has(sansAccent(nom)));
  do { prenom = PRENOMS[iP++ % PRENOMS.length]; } while (mots.has(sansAccent(prenom)));
  faux[n] = nom + ' ' + prenom;
});
const remplacer = x => {
  if (typeof x !== 'string' || !x) return x;
  let s = x;
  Object.keys(faux).sort((a, b) => b.length - a.length).forEach(n => { s = s.split(n).join(faux[n]); });
  return s;
};
ss.getSheets().forEach(sh => { sh.v = sh.v.map(r => (r || []).map(remplacer)); });
// nom affiché des trinômes : prénom fictif du chef d'agrès
const tri = ss.getSheetByName('Trinômes');
tri.v.forEach((r, i) => { if (i && r[4]) r[3] = 'Trinôme ' + String(r[4]).split(' ').slice(1).join(' '); });
const F = n => faux[n] || n;
ss.getSheetByName('Paramètres').v.forEach(r => {
  if (r[0] === 'Adresse de l\'appli') r[1] = 'https://script.google.com/macros/s/TEST/exec';
  if (r[0] === 'Adresse de la page d\'accueil') r[1] = 'https://exemple.github.io/Gardes/';
});
G.invaliderCache_();

// ---- Situation : comme aujourd'hui (tout dans Effectif), un peu de vie ----
G.passerEnEffectifUnique();
G.genererTout();
const chef1 = F('SAGUEZ Kevin'), adj2 = F('GIGANTE Eric'), membre1 = F('BOSSET Cyril'), agent2 = F('BOYAT Fabien'), hg = F('LAMIRAL Frédéric'), isp1 = F('MICHEL Valérie');
// adresses fictives (domaine réservé aux exemples) pour une partie de la garde 1
['SAGUEZ Kevin', 'BONNEFOY Benoît', 'PATRU Marion', 'BOSSET Cyril', 'GUILBAUD Hugues', 'AUSSEL Jean Baptiste'].forEach((n, i) => G.ecrireEffectif_(ss, F(n), { Mail: 'agent' + i + '@example.com' }));
G.enregistrerJetons_({ chef: chef1, adj: adj2, membre: membre1, agent: agent2, autre: hg, isp: isp1 });
const gs = G.apiGardesADeclarer('agent', false);
G.apiDeclarer('agent', { id: gs[0].id, remplacant: hg });
const g1 = G.apiGardesADeclarer('chef', true, '1');
G.apiDeclarer('chef', { id: g1[1].id, absent: membre1, remplacant: '' });
const besoins = G.apiRenforts('autre').besoins.filter(b => b.garde === '2');
G.apiProposerRenfort('autre', besoins[0].id, null);
G.apiProposerRenfort('membre', G.apiRenforts('membre').besoins.filter(b => b.garde === '2')[1].id, null);
G.apiValiderRenfort('adj', G.apiTableauBord('adj', '2').renforts.find(r => r.nom === membre1).ligne, true);
const ci = G.apiIsp('isp', null).creneaux;
G.apiIspAjouter('isp', ci[1].id);
while (G.__declencheurs.includes('repriseRecalcul')) G.repriseRecalcul();

const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'Appli.html'), 'utf8');
// noms (en majuscules dans l'appli) et prénoms, tels qu'écrits : « en bas » n'est pas « BAS Frédéric »
const interdits = [];
vrais.forEach(n => n.split(/[\s-]+/).forEach(m => { if (m.length > 2 && interdits.indexOf(plat(m)) < 0) interdits.push(plat(m)); }));

(async () => {
  const browser = await chromium.launch();
  const erreurs = [];
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => erreurs.push(String(e)));
  await page.exposeFunction('__api', (nom, args) => {
    try { return { ok: JSON.parse(JSON.stringify(G[nom].apply(null, args))) }; } catch (e) { return { err: e.message }; }
  });
  await page.addInitScript(() => {
    function runner(ok, ko) {
      return new Proxy({}, { get(t, p) {
        if (p === 'withSuccessHandler') return f => runner(f, ko);
        if (p === 'withFailureHandler') return f => runner(ok, f);
        return (...args) => { window.__api(p, args).then(r => { if (r.err) ko && ko(new Error(r.err)); else ok && ok(r.ok); }); };
      } });
    }
    window.google = { script: { run: runner(null, null) } };
    window.alert = () => {}; window.confirm = () => true;
  });
  const ouvrir = async jeton => {
    await page.route('https://appli.test/', r => r.fulfill({ contentType: 'text/html', body: html.replace('<?= jeton ?>', jeton).replace('<?!= accueilJson ?>', 'null') }));
    await page.goto('https://appli.test/');
    await page.waitForTimeout(400);
  };
  const shot = async (nom, plein, clip) => {
    await page.waitForTimeout(350);
    const texte = plat(await page.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('input,select,option')].map(e => e.value || e.textContent).join(' ')));
    const vu = interdits.filter(m => new RegExp('(^|[^A-Za-z])' + m + '([^A-Za-z]|$)').test(texte));
    if (vu.length) throw new Error('Vrai nom visible sur « ' + nom + ' » : ' + vu.join(', '));
    await page.screenshot({ path: path.join(sortie, nom + '.png'), fullPage: !!plein, clip });
  };
  const clic = async texte => { await page.getByText(texte, { exact: false }).first().click(); };

  // Agent
  await ouvrir('membre'); await shot('a01-accueil');
  await clic('Je ne peux pas assurer'); await page.waitForTimeout(300); await shot('a02-choix-garde');
  await page.locator('.carte.garde').nth(0).click(); await page.waitForTimeout(400); await shot('a03-remplacants', true);
  await page.locator('.choix button').first().click(); await page.waitForTimeout(200);
  await page.getByText('Une partie').click(); await page.waitForTimeout(200); await shot('a04-partiel');
  await ouvrir('agent'); await page.evaluate(() => mesDeclarations()); await shot('a05-mes-declarations');
  await page.evaluate(() => etat(null, null)); await shot('a06-etat-garde');
  await page.evaluate(() => planningMois(null, '2027-01')); await shot('a07-planning-mois');
  await ouvrir('autre'); await page.evaluate(() => renforts()); await shot('a08-renforts', true);
  await ouvrir('membre'); await page.evaluate(() => agenda()); await shot('a09-agenda');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await shot('a10-agenda-proche');
  await ouvrir('isp'); await page.evaluate(() => ispEcran(null)); await shot('a11-isp');
  // Chefs
  await ouvrir('chef'); await shot('c01-accueil-chef');
  await page.evaluate(() => tableau('1')); await shot('c02-tableau-bord', true);
  await ouvrir('adj'); await page.evaluate(() => tableau('2')); await page.waitForTimeout(300);
  { // seulement le bloc « Renforts à valider »
    const a = await page.locator('.etiquette', { hasText: 'Renforts à valider' }).boundingBox();
    const b = await page.locator('.etiquette', { hasText: 'Renforts à valider' }).locator('xpath=following-sibling::div[1]').boundingBox();
    await shot('c03-renfort-a-valider', false, { x: 0, y: a.y - 8, width: 390, height: b.y + b.height - a.y + 16 });
  }
  await ouvrir('chef'); await page.evaluate(() => declarer(true, '1')); await page.waitForTimeout(300);
  await page.locator('.carte.garde').nth(2).click(); await page.waitForTimeout(400); await shot('c04-qui-est-absent');
  await page.evaluate(() => renforts()); await shot('c05-renforts-chef');
  await page.evaluate(() => equipe('1', 'agents')); await shot('c06-equipe');
  await page.evaluate(n => fiche(n), membre1); await shot('c07-fiche', true);
  await page.evaluate(() => equipe('1', 'agents')); await page.waitForTimeout(300);
  await page.evaluate(() => ficheNouvelle()); await shot('c08-nouvel-agent');
  await page.evaluate(n => lienAgent(n, false), membre1); await shot('c09-lien');
  await page.evaluate(() => equipe('1', 'trinomes')); await shot('c10-trinomes');
  await page.evaluate(() => editerTrinomes()); await shot('c11-trinomes-edition');
  await page.evaluate(() => equipe('1', 'reglages')); await shot('c12-reglages', true);
  await page.evaluate(() => equipe('1', 'journal')); await shot('c13-journal');
  await page.evaluate(() => ispEcran('1')); await shot('c14-isp-chef');
  await ouvrir('chef'); await page.evaluate(() => liens('1')); await page.waitForTimeout(300); await shot('c15-liens', true);
  await page.locator('.choix button').first().click(); await page.waitForTimeout(300); await shot('c16-lien-serie');

  // Échange de week-end (à la fin : il modifie le planning)
  await ouvrir('membre');
  await clic('Échanger un week-end'); await page.waitForTimeout(300);
  await page.locator('.carte.garde').nth(0).click(); await page.waitForTimeout(200); await shot('e01-echange-weekend');
  await clic('Suivant · qui le prend'); await page.waitForSelector('.choix button', { timeout: 60000 }); await page.waitForTimeout(200); await shot('e02-echange-qui', true);
  await page.locator('.choix button').first().click(); await page.waitForTimeout(200);
  await clic('Suivant · son week-end'); await page.waitForTimeout(400);
  await page.locator('.carte.garde').nth(1).click(); await page.waitForTimeout(200); await shot('e03-echange-retour', true);
  await clic('Suivant · vérifier'); await page.waitForTimeout(300); await shot('e04-echange-recap', true);
  await clic('Valider l\'échange'); await page.waitForTimeout(600); await shot('e05-echange-ok');
  await page.evaluate(() => mesDeclarations()); await shot('e06-echange-declarations', true);

  // Demande de remplacement (à la fin : elle modifie le planning)
  await ouvrir('membre');
  await clic('Je ne peux pas assurer'); await page.waitForTimeout(300);
  await page.locator('.carte.garde').nth(2).click(); await page.waitForTimeout(400);
  await clic('Pas encore de remplaçant'); await page.waitForTimeout(200); await shot('d01-demander', false);
  await clic('Ouvrir ma demande'); await page.waitForTimeout(500); await shot('d02-demande-ouverte', true);
  {
    const dm = G.apiMesDeclarations('membre', true).demandes[0];
    const ctxM = G.contexte_('membre'), lib = G.candidatsLibres_(ctxM, G.trouverGarde_(ctxM, dm.cle && G.demandesActives_(ctxM)[0].gid), membre1);
    const j = G.jetons_(); j.vol1 = lib.egaux[0].nom; j.vol2 = lib.egaux[1].nom; j.vol3 = lib.autres[0] ? lib.autres[0].nom : lib.egaux[2].nom; G.enregistrerJetons_(j);
    G.apiRepondreDemande('vol1', dm.num, true); G.apiRepondreDemande('vol3', dm.num, true);
  }
  await ouvrir('vol2'); await shot('d03-accueil-badge');
  await page.evaluate(() => renforts()); await page.waitForTimeout(300); await shot('d04-renforts-demande');
  await clic('✋ Moi'); await page.waitForTimeout(500); await shot('d05-renforts-repondu');
  await ouvrir('membre'); await page.evaluate(() => mesDeclarations()); await page.waitForTimeout(300); await shot('d06-choisir', true);
  await page.locator('.choix button').first().click(); await page.waitForTimeout(600); await shot('d07-choisi');
  await browser.close();
  console.log(erreurs.length ? 'ERREURS :\n' + erreurs.join('\n') : 'Captures OK, aucun vrai nom (' + interdits.length + ' mots contrôlés)');
})().catch(e => { console.error(e.message); process.exit(1); });
