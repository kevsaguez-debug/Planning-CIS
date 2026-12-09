/** Captures de l'appli avec la maquette : node test/captures.js <dossier> */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { Classeur, creerContexte, setHorloge } = require('./maquette');

const sortie = process.argv[2] || path.join(__dirname, 'captures');
fs.mkdirSync(sortie, { recursive: true });
setHorloge(new Date('2027-01-06T10:00:00+01:00'));
const ss = new Classeur();
const G = creerContexte(ss);
G.initialiser();
ss.getSheetByName('Paramètres').v.forEach(r => { if (r[0] === 'Adresse de l\'appli') r[1] = 'https://script.google.com/macros/s/TEST/exec'; });
G.genererTout();
G.enregistrerJetons_({ isp: 'MICHEL Valérie', kev: 'SAGUEZ Kevin', eric: 'GIGANTE Eric', boyat: 'BOYAT Fabien', lamiral: 'LAMIRAL Frédéric', bosset: 'BOSSET Cyril' });
// un peu de vie : une absence non remplacée et un remplacement
const gs = G.apiGardesADeclarer('boyat', false);
G.apiDeclarer('boyat', { id: gs[0].id, remplacant: 'LAMIRAL Frédéric' });
const g1 = G.apiGardesADeclarer('kev', true, '1');
G.apiDeclarer('kev', { id: g1[1].id, absent: 'BOSSET Cyril', remplacant: '' });
// un renfort proposé sur la garde 2 (en attente) et un validé
const besoins = G.apiRenforts('lamiral').besoins.filter(b => b.garde === '2');
G.apiProposerRenfort('lamiral', besoins[0].id, null);
G.apiProposerRenfort('bosset', G.apiRenforts('bosset').besoins.filter(b => b.garde === '2')[1].id, null);
G.apiValiderRenfort('eric', G.apiTableauBord('eric', '2').renforts.find(r => r.nom === 'BOSSET Cyril').ligne, true);

// un ISP disponible sur deux gardes de la garde 1
const ci = G.apiIsp('isp', null).creneaux;
G.apiIspAjouter('isp', ci[1].id); G.apiIspAjouter('kev', ci[3].id, 'BAS Frédéric');
while (G.__declencheurs.includes('repriseRecalcul')) G.repriseRecalcul();

const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'Appli.html'), 'utf8');

(async () => {
  const browser = await chromium.launch();
  const erreurs = [];
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => erreurs.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/fonts/.test(m.text())) erreurs.push(m.text()); });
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
  const shot = async (nom, plein) => { await page.waitForTimeout(350); await page.screenshot({ path: path.join(sortie, nom + '.png'), fullPage: !!plein }); };
  const clic = async texte => { await page.getByText(texte, { exact: false }).first().click(); };

  await ouvrir('kev');
  await shot('01-accueil-kevin');
  await clic('État de la garde'); await shot('02-etat-garde');
  await page.evaluate(() => accueil()); await clic('Mon équipe'); await shot('03-equipe-agents', true);
  await page.evaluate(() => fiche('BOSSET Cyril')); await shot('04-fiche-agent', true);
  await page.evaluate(() => equipe('1', 'trinomes')); await shot('05-trinomes');
  await page.evaluate(() => editerTrinomes()); await shot('06-trinomes-edition', true);
  await page.evaluate(() => equipe('1', 'reglages')); await shot('07-reglages', true);
  await page.evaluate(() => { equipe('1', 'agents'); });
  await page.waitForTimeout(300);
  await page.evaluate(() => ficheNouvelle()); await shot('08-nouvel-agent', true);
  await page.evaluate(() => tableau('1')); await shot('09-tableau-bord', true);
  await page.evaluate(() => lienAgent('BOSSET Cyril', false)); await shot('10-lien-agent');
  await page.evaluate(() => equipe('1', 'journal')); await shot('11-journal');
  await ouvrir('eric');
  await shot('12-accueil-eric');
  await page.evaluate(() => tableau('2')); await shot('14-tableau-renfort-a-valider', true);
  await page.evaluate(() => renforts()); await shot('15-renforts-chef', true);
  await ouvrir('lamiral');
  await shot('16-accueil-lamiral');
  await page.evaluate(() => renforts()); await shot('17-renforts-pompier', true);
  await ouvrir('bosset');
  await shot('18-accueil-membre');
  await page.evaluate(() => planningMois(null, '2027-01')); await shot('19-planning-mois', true);
  await page.evaluate(() => etat('2027-01-09', '2')); await shot('20-etat-garde-renfort');
  await ouvrir('boyat');
  await clic('Je ne peux pas assurer'); await page.waitForTimeout(300);
  await page.locator('.carte.garde').nth(1).click(); await shot('13-declarer', true);
  await ouvrir('isp');
  await shot('21-accueil-isp');
  await page.evaluate(() => ispEcran(null)); await shot('22-isp-disponibilites');
  await ouvrir('kev');
  await page.evaluate(() => ispEcran('1')); await shot('23-isp-chef');
  await page.evaluate(() => agenda()); await shot('24-agenda', true);
  await browser.close();
  console.log(erreurs.length ? 'ERREURS :\n' + erreurs.join('\n') : 'Aucune erreur JS');
})();
