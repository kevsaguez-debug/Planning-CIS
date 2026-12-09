/**
 * Aperçu du classeur tel que le code le construit (valeurs + mise en forme), en une page HTML avec onglets.
 * node test/apercu.js <dossier>  → apercu.html (+ captures PNG des onglets principaux si Playwright est là)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { Classeur, creerContexte, setHorloge } = require('./maquette');

const sortie = process.argv[2] || path.join(__dirname, 'apercu');
fs.mkdirSync(sortie, { recursive: true });
setHorloge(new Date('2027-01-06T10:00:00+01:00'));
const ss = new Classeur();
const G = creerContexte(ss);
G.initialiser();
ss.getSheetByName('Paramètres').v.forEach(r => { if (r[0] === 'Adresse de l\'appli') r[1] = 'https://script.google.com/macros/s/…/exec'; });
G.genererTout();
// Exemple de vie : un remplacement et une absence non remplacée
G.enregistrerJetons_({ boyat: 'BOYAT Fabien', kev: 'SAGUEZ Kevin' });
const gs = G.apiGardesADeclarer('boyat', false);
G.apiDeclarer('boyat', { id: gs[0].id, remplacant: 'LAMIRAL Frédéric' });
const g1 = G.apiGardesADeclarer('kev', true, '1');
G.apiDeclarer('kev', { id: g1[1].id, absent: 'BOSSET Cyril', remplacant: '' });
// un ISP disponible (ligne ISP)
const ci = G.apiIsp('kev', '1').creneaux;
G.apiIspAjouter('kev', ci[1].id, 'MICHEL Valérie');
// un 10e agent dans la garde 1 (hors trinômes) : ligne DISPO
ss.getSheetByName('Effectif').v.forEach(r => { if (r[2] === 'DERAMOUDT Lucas') r[0] = '1'; });
G.invaliderCache_(); G.genererTout();
while (G.__declencheurs.includes('repriseRecalcul')) G.repriseRecalcul();

// GARDE=1 node test/apercu.js … → aperçu du tableur de la garde 1 (au lieu du tableur principal)
let cible = ss;
if (process.env.GARDE) {
  G.creerTableursGarde();
  const id = G.idFichier_(ss.getSheetByName('Gardes').v.find(r => String(r[0]) === process.env.GARDE)[13]);
  cible = G.__autres[id];
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lettre = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const deux = n => String(n).padStart(2, '0');

function texte(x, st) {
  if (x === true) return '<span class="cb on">✓</span>';
  if (x === false) return '<span class="cb"></span>';
  if (x instanceof Date) {
    const j = deux(x.getDate()) + '/' + deux(x.getMonth() + 1) + '/' + x.getFullYear();
    return /HH/.test(st.nf || '') ? j + ' ' + deux(x.getHours()) + ':' + deux(x.getMinutes()) : j;
  }
  return esc(x === undefined ? '' : x).replace(/\n/g, '<br>');
}

function rendreFeuille(sh) {
  const MAXL = { Remplacements: 40, Historique: 40, Mouvements: 30, Calendrier: 60 }[sh.nom] || 400;
  const nr = Math.min(Math.max(sh.getLastRow(), 1), MAXL);
  const nc = Math.max(sh.getLastColumn(), 1);
  // Mises en forme conditionnelles (égalité de texte)
  const cf = {};
  sh.cf.forEach(r => (r.plages || []).forEach(p => {
    const r0 = p.getRow(), c0 = p.getColumn();
    for (let i = 0; i < p.getNumRows(); i++) for (let j = 0; j < p.getNumColumns(); j++) {
      const k = (r0 + i) + ':' + (c0 + j);
      if (cf[k]) continue;
      if (String(sh.cell(r0 + i, c0 + j) || '') === String(r.texte)) cf[k] = r;
    }
  }));
  const fusion = {}, cache = {};
  sh.merges.forEach(m => {
    fusion[m[0] + ':' + m[1]] = m;
    for (let i = 0; i < m[2]; i++) for (let j = 0; j < m[3]; j++) if (i || j) cache[(m[0] + i) + ':' + (m[1] + j)] = true;
  });
  const cols = [];
  for (let c = 1; c <= nc; c++) if (!sh.cachees[c]) cols.push(c);
  let h = '<table><colgroup><col style="width:42px">' + cols.map(c => '<col style="width:' + (sh.cw[c] || 100) + 'px">').join('') + '</colgroup>';
  h += '<tr class="ent"><th></th>' + cols.map(c => '<th>' + lettre(c) + '</th>').join('') + '</tr>';
  for (let r = 1; r <= nr; r++) {
    h += '<tr style="height:' + (sh.rh[r] || 21) + 'px"><th class="num' + (r <= sh.gel[0] ? ' gel' : '') + '">' + r + '</th>';
    cols.forEach(c => {
      const k = r + ':' + c;
      if (cache[k]) return;
      const st = sh.st[k] || {}, x = sh.cell(r, c), regle = cf[k];
      const css = [];
      const bg = (regle && regle.bg) || st.bg; if (bg) css.push('background:' + bg);
      const fc = (regle && regle.fc) || st.fc; if (fc) css.push('color:' + fc);
      if ((regle && regle.gras) || st.fw === 'bold') css.push('font-weight:700');
      if (st.fs) css.push('font-size:' + Math.round(st.fs * 1.33) + 'px');
      if (st.fi === 'italic') css.push('font-style:italic');
      const ha = st.ha || (typeof x === 'number' || x instanceof Date ? 'right' : typeof x === 'boolean' ? 'center' : 'left');
      css.push('text-align:' + ha);
      css.push('vertical-align:' + ({ middle: 'middle', top: 'top', bottom: 'bottom' }[st.va] || 'bottom'));
      if (st.wr) css.push('white-space:normal');
      [['bt', 'top'], ['bb', 'bottom'], ['bl', 'left'], ['br', 'right']].forEach(b => { if (st[b[0]]) css.push('border-' + b[1] + ':' + st[b[0]].w + 'px solid ' + st[b[0]].c); });
      const m = fusion[k];
      const span = m ? (m[2] > 1 ? ' rowspan="' + m[2] + '"' : '') + (m[3] > 1 ? ' colspan="' + m[3] + '"' : '') : '';
      const note = sh.notes[k] ? ' title="' + esc(sh.notes[k]) + '" class="note"' : '';
      const liste = sh.validations[k] ? ' data-liste="1"' : '';
      h += '<td' + span + note + liste + ' style="' + css.join(';') + '">' + texte(x, st) + '</td>';
    });
    h += '</tr>';
  }
  if (sh.getLastRow() > nr) h += '<tr><th class="num">…</th><td colspan="' + cols.length + '" class="suite">… ' + (sh.getLastRow() - nr) + ' lignes de plus</td></tr>';
  return h + '</table>';
}

const feuilles = cible.getSheets();
const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Aperçu du classeur</title><style>
:root{--fond:#f8f9fa;--grille:#e2e3e3;--ent:#f1f3f4;--texte:#202124}
body{margin:0;font:13px Arial,Helvetica,sans-serif;color:var(--texte);background:#fff;display:flex;flex-direction:column;height:100vh}
header{padding:10px 16px;border-bottom:1px solid var(--grille);display:flex;gap:12px;align-items:center;flex-wrap:wrap}
header b{font-size:18px;font-weight:400}header small{color:#5f6368}
.zone{flex:1;overflow:auto;background:#fff}
.feuille{display:none}.feuille.active{display:block}
table{border-collapse:collapse;table-layout:fixed}
td{border:1px solid var(--grille);padding:2px 4px;white-space:nowrap;overflow:hidden;text-overflow:clip;font-size:13px;line-height:1.25}
th{background:var(--ent);border:1px solid #c7c7c7;font-weight:400;color:#5f6368;font-size:11px;position:sticky;top:0;z-index:2}
th.num{position:sticky;left:0;z-index:1;text-align:center}th.gel{border-bottom:3px solid #bdc1c6}
tr.ent th:first-child{left:0;z-index:3}
td.note{position:relative}td.note::after{content:"";position:absolute;top:0;right:0;border:4px solid transparent;border-top-color:#f9ab00;border-right-color:#f9ab00}
td[data-liste]::before{content:"▾";float:right;color:#9aa0a6;margin-left:4px}
.cb{display:inline-block;width:12px;height:12px;border:1.5px solid #5f6368;border-radius:2px;vertical-align:middle;line-height:11px;font-size:11px;color:#fff;text-align:center}
.cb.on{background:#1a73e8;border-color:#1a73e8}
.suite{color:#80868b;font-style:italic}
nav{display:flex;gap:2px;overflow-x:auto;background:var(--ent);border-top:1px solid #c7c7c7;padding:0 8px}
nav button{border:0;background:none;padding:8px 14px;font:13px Arial;color:#3c4043;cursor:pointer;white-space:nowrap;border-bottom:3px solid transparent}
nav button.active{background:#fff;color:#1a73e8;font-weight:700}
</style></head><body>
<header><b>${process.env.GARDE ? 'Planning Garde ' + process.env.GARDE + ' (tableur de la garde, lecture seule)' : 'Planning CIS Pont-de-Veyle'}</b><small>Aperçu généré depuis le code · état au 06/01/2027 avec un remplacement et une absence d'exemple · survoler un coin orange pour lire la note</small></header>
<div class="zone">${feuilles.map((sh, i) => '<div class="feuille' + (i ? '' : ' active') + '" id="f' + i + '">' + rendreFeuille(sh) + '</div>').join('')}</div>
<nav>${feuilles.map((sh, i) => '<button' + (i ? '' : ' class="active"') + ' style="' + (sh.tab ? 'border-bottom-color:' + sh.tab : '') + '" onclick="voir(' + i + ',this)">' + esc(sh.nom) + '</button>').join('')}</nav>
<script>function voir(i,b){document.querySelectorAll('.feuille').forEach(function(f){f.classList.remove('active')});document.getElementById('f'+i).classList.add('active');document.querySelectorAll('nav button').forEach(function(x){x.classList.remove('active')});b.classList.add('active');document.querySelector('.zone').scrollTo(0,0);}
var q=location.hash.slice(1);if(q){var bs=document.querySelectorAll('nav button');bs.forEach(function(b,i){if(b.textContent===decodeURIComponent(q))voir(i,b);});}</script>
</body></html>`;
const fichier = path.join(sortie, process.env.GARDE ? 'apercu-tableur-garde-' + process.env.GARDE + '.html' : 'apercu-classeur.html');
fs.writeFileSync(fichier, html);
console.log(fichier, feuilles.map(f => f.nom).join(' | '));

// Captures des onglets principaux
let pw;
try { pw = require('playwright'); } catch (e) { process.exit(0); }
(async () => {
  const browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 2 });
  await page.goto('file://' + fichier);
  for (const nom of process.argv.slice(3)) {
    await page.evaluate(n => { document.querySelectorAll('nav button').forEach((b, i) => { if (b.textContent === n) window.voir(i, b); }); }, nom);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(sortie, nom.replace(/[^\wÀ-ÿ]+/g, '-') + '.png') });
  }
  await browser.close();
})();
