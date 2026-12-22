/**
 * Maquette minimale de Google Apps Script (SpreadsheetApp & co) pour tester le code hors ligne.
 * Les valeurs sont réellement stockées ; la mise en forme est ignorée (méthodes « chaînables »).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function chainable(cible) {
  return new Proxy(cible, {
    get(t, p) {
      if (p in t) return t[p];
      if (typeof p === 'symbol') return undefined;
      return function () { return this; };
    },
  });
}

let horloge = null; // Date simulée (aujourd'hui)
const fakeNow = () => (horloge ? new Date(horloge.getTime()) : new Date());

class Feuille {
  constructor(ss, nom) {
    this.ss = ss; this.nom = nom; this.v = []; this.protections = []; this.filtre = null; this.maxRows = 1000; this.maxCols = 26; this.validations = {};
    // mise en forme mémorisée (pour l'aperçu visuel)
    this.st = {}; this.cw = {}; this.rh = {}; this.merges = []; this.cf = []; this.notes = {}; this.tab = null; this.gel = [0, 0]; this.cachees = {};
  }
  getName() { return this.nom; }
  setName(n) { this.nom = n; return this; }
  getParent() { return this.ss; }
  getIndex() { return this.ss.feuilles.indexOf(this) + 1; }
  getLastRow() { for (let i = this.v.length - 1; i >= 0; i--) if ((this.v[i] || []).some(x => x !== '' && x !== null && x !== undefined)) return i + 1; return 0; }
  getLastColumn() { let m = 0; this.v.forEach(r => { for (let j = (r || []).length - 1; j >= 0; j--) if (r[j] !== '' && r[j] !== undefined) { m = Math.max(m, j + 1); break; } }); return m; }
  getMaxRows() { return Math.max(this.maxRows, this.v.length); }
  getMaxColumns() { return this.maxCols; }
  insertColumnsAfter(c, n) { this.maxCols += n; return this; }
  cell(r, c) { return ((this.v[r - 1] || [])[c - 1]); }
  set(r, c, x) { while (this.v.length < r) this.v.push([]); const row = this.v[r - 1]; while (row.length < c) row.push(''); row[c - 1] = x; this.maxCols = Math.max(this.maxCols, c); }
  getRange(a, b, c, d) {
    if (typeof a === 'string') {
      const m = a.replace(/^.*!/, '').match(/^\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/);
      const col = s => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
      return plage(this, Number(m[2]), col(m[1]), m[3] ? Number(m[4]) - Number(m[2]) + 1 : 1, m[3] ? col(m[3]) - col(m[1]) + 1 : 1);
    }
    return plage(this, a, b, c || 1, d || 1);
  }
  getDataRange() { return plage(this, 1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
  deleteRow(r) { this.v.splice(r - 1, 1); return this; }
  appendRow(row) { const r = this.getLastRow() + 1; row.forEach((x, j) => this.set(r, j + 1, x)); return this; }
  clear() { this.v = []; this.st = {}; this.merges = []; return this; }
  protect() { const p = protection(); this.protections.push(p); return p; }
  getProtections() { return this.protections; }
  getFilter() { return this.filtre; }
  getConditionalFormatRules() { return this.cf; }
}
['setConditionalFormatRules', 'setColumnWidth', 'setColumnWidths', 'setRowHeight', 'setFrozenRows', 'setFrozenColumns', 'setHiddenGridlines',
  'hideColumns', 'clearNotes', 'insertRowsAfter', 'autoResizeColumns', 'setTabColor'].forEach(m => { Feuille.prototype[m] = function () { return this; }; });
Object.assign(Feuille.prototype, {
  setColumnWidth(c, w) { this.cw[c] = w; return this; },
  setColumnWidths(c, n, w) { for (let i = 0; i < n; i++) this.cw[c + i] = w; return this; },
  setRowHeight(r, h) { this.rh[r] = h; return this; },
  setRowHeights(r, n, h) { for (let i = 0; i < n; i++) this.rh[r + i] = h; return this; },
  setFrozenRows(n) { this.gel[0] = n; return this; },
  setFrozenColumns(n) { this.gel[1] = n; return this; },
  setTabColor(c) { this.tab = c; return this; },
  setConditionalFormatRules(r) { this.cf = r || []; return this; },
  hideColumns(c, n) { for (let i = 0; i < (n || 1); i++) this.cachees[c + i] = true; return this; },
  hideSheet() { this.masquee = true; return this; },
  showSheet() { this.masquee = false; return this; },
  isSheetHidden() { return !!this.masquee; },
});
const LARGEUR_BORD = { SOLID: 1, SOLID_MEDIUM: 2, SOLID_THICK: 3, DOTTED: 1, DASHED: 1 };

function protection() {
  return chainable({ remove() {}, getEditors() { return []; }, canDomainEdit() { return false; } });
}

function plage(sh, r, c, nr, nc) {
  const o = {
    getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc, getSheet: () => sh,
    getValues() { const out = []; for (let i = 0; i < nr; i++) { const l = []; for (let j = 0; j < nc; j++) { const x = sh.cell(r + i, c + j); l.push(x === undefined ? '' : x); } out.push(l); } return out; },
    getDisplayValues() { return o.getValues().map(l => l.map(String)); },
    getValue() { const x = sh.cell(r, c); return x === undefined ? '' : x; },
    setValues(v) {
      if (v.length !== nr || v.some(l => l.length !== nc)) throw new Error('setValues : dimensions ' + v.length + 'x' + (v[0] || []).length + ' ≠ ' + nr + 'x' + nc + ' (' + sh.nom + ')');
      v.forEach((l, i) => l.forEach((x, j) => sh.set(r + i, c + j, x))); return px;
    },
    setValue(x) { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) sh.set(r + i, c + j, x); return px; },
    clearContent() { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (sh.cell(r + i, c + j) !== undefined) sh.set(r + i, c + j, ''); return px; },
    insertCheckboxes() { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) { const x = sh.cell(r + i, c + j); if (x === undefined || x === '') sh.set(r + i, c + j, false); } return px; },
    protect() { return protection(); },
    createFilter() { sh.filtre = { remove() { sh.filtre = null; } }; return sh.filtre; },
    setDataValidation(dv) { sh.validations[r + ':' + c] = dv; return px; },
  };
  // Mise en forme mémorisée
  const S = (i, j) => { const k = (r + i) + ':' + (c + j); return sh.st[k] || (sh.st[k] = {}); };
  const chaque = f => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) f(S(i, j), i, j); return px; };
  const un = cle => x => chaque(s => { s[cle] = x; });
  const plusieurs = cle => m => chaque((s, i, j) => { s[cle] = m[i][j]; });
  Object.assign(o, {
    setBackground: un('bg'), setBackgrounds: plusieurs('bg'), setFontColor: un('fc'), setFontColors: plusieurs('fc'),
    setFontWeight: un('fw'), setFontWeights: plusieurs('fw'), setFontSize: un('fs'), setFontStyle: un('fi'), setFontFamily: un('ff'),
    setHorizontalAlignment: un('ha'), setHorizontalAlignments: plusieurs('ha'), setVerticalAlignment: un('va'), setWrap: un('wr'), setNumberFormat: un('nf'),
    setNote(t) { sh.notes[r + ':' + c] = t; return px; },
    merge() { sh.merges.push([r, c, nr, nc]); return px; },
    breakApart() { sh.merges = sh.merges.filter(m => m[0] + m[2] <= r || m[0] >= r + nr || m[1] + m[3] <= c || m[1] >= c + nc); return px; },
    setBorder(haut, gauche, bas, droite, vert, horiz, couleur, style) {
      const b = { c: couleur || '#000', w: LARGEUR_BORD[style] || 1 };
      const pose = (s, cote, val) => { if (val === true) s[cote] = b; else if (val === false) delete s[cote]; };
      return chaque((s, i, j) => {
        if (i === 0) pose(s, 'bt', haut); else pose(s, 'bt', horiz);
        if (i === nr - 1) pose(s, 'bb', bas); else pose(s, 'bb', horiz);
        if (j === 0) pose(s, 'bl', gauche); else pose(s, 'bl', vert);
        if (j === nc - 1) pose(s, 'br', droite); else pose(s, 'br', vert);
      });
    },
  });
  const px = chainable(o);
  return px;
}

class Classeur {
  constructor() { this.feuilles = []; this.id = 'SS-TEST'; this.toasts = []; this.actif = null; }
  getSheetByName(n) { return this.feuilles.find(f => f.nom === n) || null; }
  getSheets() { return this.feuilles.slice(); }
  insertSheet(n, idx) { if (this.getSheetByName(n)) throw new Error('Feuille existe : ' + n); const f = new Feuille(this, n); if (idx === undefined || idx > this.feuilles.length) this.feuilles.push(f); else this.feuilles.splice(idx, 0, f); return f; }
  deleteSheet(f) { this.feuilles.splice(this.feuilles.indexOf(f), 1); }
  getSpreadsheetTimeZone() { return 'Europe/Paris'; }
  getId() { return this.id; }
  getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id + '/edit'; }
  getOwner() { return { getEmail: () => 'proprio@example.com' }; }
  toast(m) { this.toasts.push(m); }
  getRange(a1) { const m = a1.match(/^'?(.+?)'?!(.+)$/); return this.getSheetByName(m[1]).getRange(m[2]); }
  getActiveSheet() { return this.actif || this.feuilles[0]; }
  setActiveSheet(f) { this.actif = f; return f; }
  moveActiveSheet(i) { const f = this.actif; this.feuilles.splice(this.feuilles.indexOf(f), 1); this.feuilles.splice(i - 1, 0, f); }
}

function formatDate(date, tz, fmt) {
  const p = {};
  new Intl.DateTimeFormat('fr-FR', { timeZone: tz === 'UTC' ? 'UTC' : tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    .formatToParts(date).forEach(x => { p[x.type] = x.value; });
  if (p.hour === '24') p.hour = '00';
  return fmt.replace(/'([^']*)'/g, '\u0001$1\u0001').replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second).replace(/\u0001/g, '');
}

/** Faux Google Agenda : événements avec invités et tags. */
function agendaFactice(id, nom, ctx) {
  const evs = [];
  return {
    evs, getId: () => id, getName: () => nom, masque: false, selectionne: true,
    setHidden(v) { this.masque = v; return this; }, setSelected(v) { this.selectionne = v; return this; },
    createEvent(titre, debut, fin, o) {
      ctx.__appelsAgenda++;
      const ev = { titre, debut, fin, o, tags: {}, suppr: false,
        getTitle: () => ev.titre, getStartTime: () => ev.debut, getEndTime: () => ev.fin, getDescription: () => ev.o.description,
        getTag: k => (k in ev.tags ? ev.tags[k] : null), setTag(k, v) { ev.tags[k] = v; return ev; },
        deleteTag(k) { delete ev.tags[k]; return ev; }, getGuestList: () => String(ev.o.guests || '').split(',').filter(Boolean).map(x => ({ getEmail: () => x })),
        deleteEvent() { ctx.__appelsAgenda++; ev.suppr = true; } };
      evs.push(ev); return ev;
    },
    getEvents: (a, b) => evs.filter(e => !e.suppr && e.debut < b && a < e.fin),
    actifs: () => evs.filter(e => !e.suppr),
  };
}

function creerContexte(ss) {
  const props = {}, docProps = {};
  const mails = [];
  const builder = () => {
    const regle = { build() { return px; }, getRanges() { return regle.plages || []; } };
    const enr = cle => function (x) { regle[cle] = x; return px; };
    Object.assign(regle, { whenTextEqualTo: enr('texte'), setBackground: enr('bg'), setFontColor: enr('fc'), setBold: enr('gras'), setRanges: enr('plages') });
    const px = chainable(regle);
    return px;
  };
  const ctx = {
    console, JSON, Math, Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(fakeNow().getTime()); } static now() { return fakeNow().getTime(); } },
    SpreadsheetApp: {
      getActive: () => ss, getActiveSpreadsheet: () => ss, openById: id => (ctx.__autres[id] || ss),
      create: nom => { const c = new Classeur(); c.nom = nom; c.id = 'TABLEUR-GARDE-' + String(Object.keys(ctx.__autres).length + 1).padStart(10, '0'); c.insertSheet('Feuille 1'); ctx.__autres[c.id] = c; return c; },
      getUi: () => chainable({ alert() { return 'OK'; }, prompt() { return { getSelectedButton: () => 'OK', getResponseText: () => '' }; }, ButtonSet: {}, Button: { OK: 'OK' }, createMenu() { return chainable({}); }, showModalDialog(h, t) { ctx.__dialogues.push(t); } }),
      newDataValidation: builder, newConditionalFormatRule: builder,
      BorderStyle: { SOLID: 'SOLID', SOLID_MEDIUM: 'SOLID_MEDIUM', SOLID_THICK: 'SOLID_THICK', DOTTED: 'DOTTED', DASHED: 'DASHED' }, ProtectionType: { SHEET: 'SHEET', RANGE: 'RANGE' },
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; } }),
      getDocumentProperties: () => ({ getProperty: k => (k in docProps ? docProps[k] : null), setProperty: (k, v) => { docProps[k] = String(v); } }),
    },
    LockService: { getDocumentLock: () => ({ tryLock: () => true, releaseLock() {} }), getScriptLock: () => ({ tryLock: () => !ctx.__occupe, releaseLock() {} }), getUserLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({
      get: k => (ctx.__cache.has(k) ? ctx.__cache.get(k) : null), put: (k, v) => { ctx.__cache.set(k, String(v)); },
      getAll: ks => { const o = {}; ks.forEach(k => { if (ctx.__cache.has(k)) o[k] = ctx.__cache.get(k); }); return o; },
      putAll: o => { Object.keys(o).forEach(k => ctx.__cache.set(k, String(o[k]))); }, remove: k => { ctx.__cache.delete(k); },
    }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'proprio@example.com' }) },
    MailApp: { sendEmail: m => mails.push(m) },
    DriveApp: {
      getFileById: id => ({ getParents: () => ({ hasNext: () => false }), moveTo() {}, setSharing(a, p) { ctx.__partages[id] = a + ':' + p; } }),
      Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
    },
    ScriptApp: { getProjectTriggers: () => ctx.__declencheurs.map(n => ({ getHandlerFunction: () => n })), deleteTrigger(t) { ctx.__declencheurs.splice(ctx.__declencheurs.indexOf(t.getHandlerFunction()), 1); }, newTrigger: n => chainable({ create() { if (n === 'repriseRecalcul' || n === 'synchroAgendas') ctx.__declencheurs.push(n); } }), getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }) },
    Utilities: {
      sleep: () => {},
      formatDate, getUuid: () => require('crypto').randomUUID(),
      // « yyyy-MM-dd HH:mm » dans le fuseau tz (Europe/Paris)
      parseDate: (t, tz, fmt) => {
        const m = String(t).match(/^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/);
        const naif = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
        const vu = formatDate(new Date(naif), tz, 'yyyy-MM-dd HH:mm').match(/^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/);
        const decal = Date.UTC(+vu[1], +vu[2] - 1, +vu[3], +vu[4], +vu[5]) - naif;
        return new Date(naif - decal);
      },
      newBlob: t => ({ getBytes: () => Buffer.from(String(t), 'utf8') }),
    },
    HtmlService: {
      createTemplateFromFile: () => chainable({ evaluate() { return chainable({}); } }), createHtmlOutput: () => chainable({}),
      XFrameOptionsMode: { ALLOWALL: 1 },
    },
    ContentService: { createTextOutput: t => chainable({ texte: t }), MimeType: { ICAL: 'ical' } },
    CalendarApp: {
      createCalendar(nom) { const id = 'agenda-' + Object.keys(ctx.__agendas).length; ctx.__agendas[id] = agendaFactice(id, nom, ctx); return ctx.__agendas[id]; },
      getCalendarById: id => ctx.__agendas[id] || null,
    },
    __agendas: {}, __appelsAgenda: 0,
    __mails: mails, __props: props, __dialogues: [], __autres: {}, __partages: {}, __declencheurs: [], __occupe: false, __cache: new Map(),
  };
  vm.createContext(ctx);
  ['Code.gs', 'Init.gs', 'AppliServeur.gs'].forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), ctx, { filename: f });
  });
  return ctx;
}

module.exports = { Classeur, creerContexte, setHorloge: d => { horloge = d; } };
