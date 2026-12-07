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
  constructor(ss, nom) { this.ss = ss; this.nom = nom; this.v = []; this.protections = []; this.filtre = null; this.maxRows = 1000; this.maxCols = 26; this.validations = {}; }
  getName() { return this.nom; }
  setName(n) { this.nom = n; return this; }
  getParent() { return this.ss; }
  getIndex() { return this.ss.feuilles.indexOf(this) + 1; }
  getLastRow() { for (let i = this.v.length - 1; i >= 0; i--) if ((this.v[i] || []).some(x => x !== '' && x !== null && x !== undefined)) return i + 1; return 0; }
  getLastColumn() { let m = 0; this.v.forEach(r => { for (let j = (r || []).length - 1; j >= 0; j--) if (r[j] !== '' && r[j] !== undefined) { m = Math.max(m, j + 1); break; } }); return m; }
  getMaxRows() { return Math.max(this.maxRows, this.v.length); }
  getMaxColumns() { return this.maxCols; }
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
  clear() { this.v = []; return this; }
  protect() { const p = protection(); this.protections.push(p); return p; }
  getProtections() { return this.protections; }
  getFilter() { return this.filtre; }
  getConditionalFormatRules() { return []; }
}
['setConditionalFormatRules', 'setColumnWidth', 'setColumnWidths', 'setRowHeight', 'setFrozenRows', 'setFrozenColumns', 'setHiddenGridlines',
  'hideColumns', 'clearNotes', 'insertRowsAfter', 'autoResizeColumns', 'setTabColor'].forEach(m => { Feuille.prototype[m] = function () { return this; }; });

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
  getUrl() { return 'https://docs.google.com/spreadsheets/d/SS-TEST/edit'; }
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

function creerContexte(ss) {
  const props = {}, docProps = {};
  const mails = [];
  const builder = () => chainable({ build() { return this; } });
  const ctx = {
    console, JSON, Math, Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(fakeNow().getTime()); } static now() { return fakeNow().getTime(); } },
    SpreadsheetApp: {
      getActive: () => ss, getActiveSpreadsheet: () => ss, openById: id => (ctx.__autres[id] || ss),
      getUi: () => chainable({ alert() { return 'OK'; }, prompt() { return { getSelectedButton: () => 'OK', getResponseText: () => '' }; }, ButtonSet: {}, Button: { OK: 'OK' }, createMenu() { return chainable({}); }, showModalDialog(h, t) { ctx.__dialogues.push(t); } }),
      newDataValidation: builder, newConditionalFormatRule: builder,
      BorderStyle: {}, ProtectionType: { SHEET: 'SHEET', RANGE: 'RANGE' },
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }),
      getDocumentProperties: () => ({ getProperty: k => (k in docProps ? docProps[k] : null), setProperty: (k, v) => { docProps[k] = String(v); } }),
    },
    LockService: { getDocumentLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'proprio@example.com' }) },
    MailApp: { sendEmail: m => mails.push(m) },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => chainable({}), getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }) },
    Utilities: {
      formatDate, getUuid: () => require('crypto').randomUUID(),
      newBlob: t => ({ getBytes: () => Buffer.from(String(t), 'utf8') }),
    },
    HtmlService: {
      createTemplateFromFile: () => chainable({ evaluate() { return chainable({}); } }), createHtmlOutput: () => chainable({}),
      XFrameOptionsMode: { ALLOWALL: 1 },
    },
    ContentService: { createTextOutput: t => chainable({ texte: t }), MimeType: { ICAL: 'ical' } },
    __mails: mails, __props: props, __dialogues: [], __autres: {},
  };
  vm.createContext(ctx);
  ['Code.gs', 'Init.gs', 'AppliServeur.gs'].forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), ctx, { filename: f });
  });
  return ctx;
}

module.exports = { Classeur, creerContexte, setHorloge: d => { horloge = d; } };
