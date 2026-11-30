#!/usr/bin/env node
// Builds the website: dist/index.html
// = src/web/page-start.html + the hub script (plain concatenation of src/ in a fixed order,
//   inside one IIFE with 'use strict') + src/web/page-end.html.
// No bundler, no minifying, no transpiling, no reordering, no external files.
// Usage: node build/build.js          -> writes dist/index.html (and dist/hub.js for checking)
//        node build/build.js --check  -> also compares the hub script with reference/
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// The order here IS the order in the output. Do not sort or glob.
const ORDER = [
  'src/config.js',
  'src/shared.js',
  'src/reports/otd-daily.js',
  'src/reports/otd-weekly.js',
  'src/reports/tdm-daily.js',
  'src/reports/tdm-weekly.js',
  'src/reports/nearmiss-dxw3.js',
  'src/registry.js',
  'src/hub-ui.js'
];

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

function buildScript() {
  let out = "(function () {\n  'use strict';\n\n";
  for (const f of ORDER) out += read(f);
  out += '})();\n';
  if (/<\/script/i.test(out)) throw new Error('Script contains </script> - it cannot be inlined safely.');
  return out;
}

function buildPage() { return read('src/web/page-start.html') + buildScript() + read('src/web/page-end.html'); }

// The reference is the v1.4.0 Tampermonkey file: its ==UserScript== header + blank line, then the same script.
function referenceBody(ref) { return ref.slice(ref.indexOf('// ==/UserScript==\n') + '// ==/UserScript==\n\n'.length); }

function diff(a, b) {
  const A = a.split('\n'), B = b.split('\n'); const out = [];
  const n = Math.max(A.length, B.length);
  for (let i = 0; i < n && out.length < 40; i++) if (A[i] !== B[i]) out.push(`line ${i + 1}\n  ref:   ${A[i]}\n  built: ${B[i]}`);
  return out;
}

module.exports = { buildScript, buildPage, referenceBody, ORDER, diff };

if (require.main === module) {
  const script = buildScript();
  fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'dist', 'index.html'), buildPage());
  fs.writeFileSync(path.join(ROOT, 'dist', 'hub.js'), script);
  fs.writeFileSync(path.join(ROOT, 'dist', '.nojekyll'), '');
  console.log('Built dist/index.html');
  if (process.argv.includes('--check')) {
    const refFile = fs.readdirSync(path.join(ROOT, 'reference')).find(f => f.endsWith('.user.js'));
    const ref = referenceBody(read('reference/' + refFile));
    if (script === ref) console.log('Hub script is identical to reference/' + refFile + ' (below its Tampermonkey header).');
    else { console.log('DIFFERS from reference:'); diff(ref, script).forEach(l => console.log(l)); process.exitCode = 1; }
  }
}
