'use strict';
// Code-structure guards on the built script and the src/ files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { referenceFile, ROOT } = require('./helpers/load');

execFileSync(process.execPath, [path.join(ROOT, 'build', 'build.js')]);
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const BUILT = read('dist/hub.js');
const PAGE = read('dist/index.html');
const REF = read(referenceFile());
const { referenceBody, diff } = require('../build/build.js');
const REPORT_FILES = fs.readdirSync(path.join(ROOT, 'src', 'reports')).map(f => 'src/reports/' + f);

test('build: hub script equals the reference script byte for byte (below its Tampermonkey header)', () => {
  const ref = referenceBody(REF);
  if (BUILT !== ref) assert.fail('Built script differs from reference:\n' + diff(ref, BUILT).join('\n'));
});

test('page: index.html is the page shell + the unchanged hub script, with no external files', () => {
  assert.ok(PAGE.includes(BUILT), 'hub script is inlined unchanged');
  assert.doesNotMatch(PAGE, /<script[^>]+src=|<link[^>]+href=|@import|https?:\/\/(?!trans-logistics-eu\.amazon\.com)[^'"\s]*\.(js|css)/i);
  assert.match(PAGE, /noindex, nofollow/);
  assert.match(PAGE, /window\.GM_getValue = function/);
  assert.match(PAGE, /window\.GM_setValue = function/);
  assert.doesNotMatch(PAGE.replace(BUILT, ''), /GM_setClipboard\s*=/, 'adapter must not fake GM_setClipboard');
});

test('exactly one createPolicy( call, named sxw2TomHub', () => {
  assert.equal((BUILT.match(/createPolicy\(/g) || []).length, 1);
  assert.match(BUILT, /createPolicy\('sxw2TomHub'/);
  for (const f of REPORT_FILES) assert.equal((read(f).match(/createPolicy\(/g) || []).length, 0, f + ' must not create a policy');
});

test('.innerHTML = only appears inside setHTML()', () => {
  const lines = BUILT.split('\n').filter(l => /\.innerHTML\s*=(?!=)/.test(l));
  assert.equal(lines.length, 1, 'innerHTML writes: ' + lines.join('\n'));
  assert.match(lines[0], /^\s*function setHTML\(el, html\) \{ el\.innerHTML = /);
});

test('no position:fixed floating buttons inside report modules; only tomhub-fab exists', () => {
  for (const f of REPORT_FILES) assert.doesNotMatch(read(f), /position\s*:\s*fixed/i, f);
  const ids = [...BUILT.matchAll(/\b\w*-fab\b/g)].map(m => m[0]);
  assert.deepEqual([...new Set(ids)], ['tomhub-fab']);
});

test('no external network calls, CDN scripts or telemetry', () => {
  assert.doesNotMatch(BUILT, /\bfetch\s*\(|XMLHttpRequest|GM_xmlhttpRequest|sendBeacon|<script[^>]+src=|@require/);
});

// Pull a named function's full text out of a module by brace matching.
function fnText(src, name, from) {
  const re = new RegExp('(?:^|\\n)\\s*(?:async\\s+)?function ' + name + '\\s*\\(', 'g'); re.lastIndex = from || 0;
  const m = re.exec(src); if (!m) return null;
  let i = src.indexOf('{', m.index + m[0].length - 1); let depth = 0, q = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (q) { if (c === '\\') { j++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return src.slice(m.index, j + 1); }
  }
  return null;
}
const MODULE_MARKERS = { OTD_MODULE: 'const OTD_MODULE', OTDW_MODULE: 'const OTDW_MODULE', TDM_MODULE: 'const TDM_MODULE', TDMW_MODULE: 'const TDMW_MODULE', NEARMISS_MODULE: 'const NEARMISS_MODULE' };
const UI_FNS = {
  OTD_MODULE: ['outlookify', 'copyPreview', 'download', 'buildPanel', 'renderLists', 'refresh', 'msg', 'opts', 'saveInputs'],
  OTDW_MODULE: ['outlookify', 'copyPreview', 'download', 'buildPanel', 'renderLists', 'refresh', 'msg', 'opts', 'saveInputs', 'setMode'],
  TDM_MODULE: ['openPanel', 'build', 'regenText', 'renderEditor', 'updateSources', 'reportHTML', 'schedulePreview', 'copyReport', 'downloadReport', 'msg', 'esc'],
  TDMW_MODULE: ['openPanel', 'build', 'renderTrend', 'renderAfter', 'updateSources', 'refreshHeadline', 'reportHTML', 'schedulePreview', 'copyReport', 'downloadReport', 'msg', 'esc'],
  NEARMISS_MODULE: ['narrative', 'read', 'msg', 'refresh', 'copyText', 'mount']
};
test('UI functions (copy, download, build, render, editor...) are textually identical to the reference', () => {
  for (const [mod, fns] of Object.entries(UI_FNS)) for (const fn of fns) {
    const a = fnText(REF, fn, REF.indexOf(MODULE_MARKERS[mod])), b = fnText(BUILT, fn, BUILT.indexOf(MODULE_MARKERS[mod]));
    assert.ok(a, mod + '.' + fn + ' found in reference');
    assert.equal(b, a, mod + '.' + fn);
  }
  for (const fn of ['buildShell', 'go', 'openHub', 'addFab', 'setCrumbs']) assert.equal(fnText(BUILT, fn, BUILT.indexOf('HUB UI')), fnText(REF, fn, REF.indexOf('HUB UI')), 'hub ' + fn);
});

test('each src/reports file holds exactly one module, unchanged from the reference', () => {
  for (const f of REPORT_FILES) assert.ok(REF.includes(read(f)), f + ' is a verbatim slice of the reference');
});
