'use strict';
// Loads a userscript in a Node vm with stubbed window/document/GM_* and returns its modules.
// The script keeps its modules as consts inside one IIFE, so for TESTS ONLY we add one line
// before the final "})();" that hands them out. The script under test is otherwise run as-is.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const EXPOSE = '\n;globalThis.__TOMHUB__ = { CONFIG, OTD_MODULE, OTDW_MODULE, TDM_MODULE, TDMW_MODULE, NEARMISS_MODULE, PILLARS, REPORTS, setHTML, hubStore };\n';

function expose(src) {
  const i = src.lastIndexOf('})();');
  if (i < 0) throw new Error('Could not find the closing })(); of the IIFE');
  return src.slice(0, i) + EXPOSE + src.slice(i);
}

function makeContext() {
  const gm = {};
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    URL, Blob: class {}, Date, Math, JSON,
    GM_getValue: (k, d) => (k in gm ? gm[k] : d),
    GM_setValue: (k, v) => { gm[k] = v; },
    GM_registerMenuCommand() {},
    GM_setClipboard() {},
    navigator: {},
    document: {
      body: null, readyState: 'complete',
      addEventListener() {}, getElementById: () => null, querySelector: () => null,
      createElement: () => ({ style: {}, addEventListener() {}, appendChild() {}, setAttribute() {} })
    }
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.window.addEventListener = () => {};
  return vm.createContext(ctx);
}

function load(file) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const ctx = makeContext();
  vm.runInContext(expose(src), ctx, { filename: file });
  return ctx.__TOMHUB__;
}

function referenceFile() {
  const f = fs.readdirSync(path.join(ROOT, 'reference')).find(x => x.endsWith('.user.js'));
  return 'reference/' + f;
}

const fixture = f => fs.readFileSync(path.join(ROOT, 'test', 'fixtures', f), 'utf8');

module.exports = { load, referenceFile, fixture, ROOT };
