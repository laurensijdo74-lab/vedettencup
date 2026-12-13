'use strict';

const MAX_BYTES = 850000;
function bad(message, code = 'INVALID_STATE') { const e = new Error(message); e.code = code; throw e; }
function identifier(value, label = 'Identificatie') {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(value)) bad(label + ' is ongeldig.');
  return value;
}
function text(value, max, label) { if (typeof value !== 'string' || !value.trim() || value.length > max) bad(label + ' is ongeldig.'); return value; }
function unique(items, label) { if (new Set(items).size !== items.length) bad(label + ' bevat dubbele nummers.'); }
function safeJSON(value) {
  const json = JSON.stringify(value);
  if (!json || Buffer.byteLength(json, 'utf8') > MAX_BYTES) bad('Toernooi is te groot voor deze versie (maximaal 850 kB).');
  const clean = JSON.parse(json);
  function walk(x) {
    if (!x || typeof x !== 'object') return;
    for (const k of Object.keys(x)) {
      if (['__proto__', 'prototype', 'constructor'].includes(k)) bad('Ongeldige eigenschap in bestand.');
      walk(x[k]);
    }
  }
  walk(clean);
  return clean;
}
function validateState(value) {
  const s = safeJSON(value);
  if (!s || s.schemaVersion !== 1) bad('Dit is geen Vedettencup-back-up van deze versie.');
  identifier(s.id, 'Toernooi-ID'); text(s.name, 180, 'Toernooinaam');
  if (!Number.isInteger(s.revision) || s.revision < 0) bad('Ongeldige toernooiversie.');
  if (!Array.isArray(s.pairs) || s.pairs.length > 128 || !Array.isArray(s.tables) || s.tables.length < 1 || s.tables.length > 32 || !Array.isArray(s.stages) || s.stages.length > 10) bad('Ongeldige koppels, tafels of rondes.');
  if (!s.settings || typeof s.settings !== 'object') bad('Instellingen ontbreken.');
  const pairIds = s.pairs.map(p => { identifier(p.id, 'Koppel-ID'); text(p.name, 240, 'Koppelnaam'); return p.id; });
  const tableIds = s.tables.map(t => { identifier(String(t.id), 'Tafel-ID'); text(t.name, 100, 'Tafelnaam'); if (!['tablet','central'].includes(t.mode)) bad('Ongeldige tafelmodus.'); return String(t.id); });
  unique(pairIds, 'Koppellijst'); unique(tableIds, 'Tafellijst');
  const stageIds = [], matchIds = [];
  for (const stage of s.stages) {
    identifier(stage.id, 'Ronde-ID'); stageIds.push(stage.id);
    if (!Array.isArray(stage.pools) || !Array.isArray(stage.matches) || stage.matches.length > 2000) bad('Ongeldige ronde.');
    const assigned = [];
    for (const pool of stage.pools) {
      identifier(pool.id, 'Poule-ID');
      if (!Array.isArray(pool.pairIds) || !tableIds.includes(String(pool.tableId))) bad('Ongeldige poule of tafel.');
      for (const id of pool.pairIds) { if (!pairIds.includes(id)) bad('Onbekend koppel in poule.'); assigned.push(id); }
    }
    unique(assigned, 'Poule-indeling');
    for (const m of stage.matches) {
      identifier(m.id, 'Wedstrijd-ID'); matchIds.push(m.id);
      if (m.stageId !== stage.id || !pairIds.includes(m.a) || !pairIds.includes(m.b) || m.a === m.b || !tableIds.includes(String(m.tableId))) bad('Ongeldige wedstrijdverwijzing.');
      if (!['scheduled','completed','void'].includes(m.status) || !Number.isInteger(m.revision) || m.revision < 0) bad('Ongeldige wedstrijdstatus.');
      if (m.status === 'completed' && ![m.a,m.b].includes(m.winner)) bad('Afgeronde wedstrijd heeft geen geldige winnaar.');
      if (m.winner !== null && m.winner !== undefined && ![m.a,m.b].includes(m.winner)) bad('Ongeldige winnaar.');
      for (const k of ['bankA','bankB','framesA','framesB']) if (!Number.isFinite(m[k]) || m[k] < 0 || !Number.isInteger(m[k])) bad('Ongeldige uitslag.');
    }
  }
  unique(stageIds, 'Rondes'); unique(matchIds, 'Wedstrijden');
  if (s.activeStageId && !stageIds.includes(s.activeStageId)) bad('Actieve ronde ontbreekt.');
  return s;
}
function validateAction(value) {
  const a = safeJSON(value); identifier(a.id, 'Actienummer'); text(a.type, 50, 'Actietype');
  if (!a.payload || typeof a.payload !== 'object' || Array.isArray(a.payload)) bad('Ongeldige opdracht.');
  return a;
}
function clampState(state) {
  const next = { ...state, log:(state.log || []).slice(-250), appliedActionIds:(state.appliedActionIds || []).slice(-600) };
  return validateState(next);
}
module.exports = { identifier, validateState, validateAction, clampState, MAX_BYTES };
