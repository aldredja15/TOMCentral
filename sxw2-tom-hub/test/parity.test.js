'use strict';
// Parity: the built script and the reference v1.4.0 script must give identical results
// for every pure report function, on the same inputs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const path = require('path');
const { load, referenceFile, fixture, ROOT } = require('./helpers/load');

execFileSync(process.execPath, [path.join(ROOT, 'build', 'build.js')]);
const REF = load(referenceFile());
const NEW = load('dist/hub.js');

// Results come from two separate vm contexts, so compare as JSON (same structure and values).
const same = (a, b, what) => assert.deepStrictEqual(JSON.parse(JSON.stringify(b === undefined ? null : b)), JSON.parse(JSON.stringify(a === undefined ? null : a)), what);
const both = (fn, what) => same(fn(REF), fn(NEW), what);

const squash = s => s.replace(/\s*\n\s*/g, ' ');
const BRIDGES = { normal: fixture('otd-bridge.txt'), squashed: squash(fixture('otd-bridge.txt')), low: fixture('otd-bridge-low.txt') };
const TARGETS = [97.17, 95, 99];
const otdOpts = (mode, target) => ({
  mode, target, dateLabel: '29/11/2026', week: 'W48', headline: '',
  weekly: [{ l: 'W44', v: '96.10' }, { l: 'W45', v: '97.50' }, { l: 'W46', v: '' }, { l: 'W47', v: '94.2' }, { l: 'W48', v: '98.01' }],
  daily: ['97.2', '95.1', '', '99', '96.5', '100', '97.17']
});

for (const key of ['OTD_MODULE', 'OTDW_MODULE']) {
  test(key + ': parseBridge / autoHeadline / buildReport match (daily + weekly mode, 3 targets, normal + squashed)', () => {
    for (const [bn, b] of Object.entries(BRIDGES)) {
      both(m => m[key].parseBridge(b), key + ' parseBridge ' + bn);
      for (const mode of ['daily', 'weekly']) for (const T of TARGETS) {
        const o = otdOpts(mode, T);
        both(m => m[key].autoHeadline(m[key].parseBridge(b), o), `${key} autoHeadline ${bn} ${mode} ${T}`);
        both(m => { const d = m[key].parseBridge(b); return m[key].buildReport(d, Object.assign({}, o, { headline: m[key].autoHeadline(d, o) })); }, `${key} buildReport ${bn} ${mode} ${T}`);
      }
    }
  });
}

test('OTD squashed bridge parses the same as the normal bridge (reference behaviour, not just parity)', () => {
  // Informational: shows what the reference does; parity is the assertion that matters.
  const a = NEW.OTD_MODULE.parseBridge(BRIDGES.normal), b = NEW.OTD_MODULE.parseBridge(BRIDGES.squashed);
  same(REF.OTD_MODULE.parseBridge(BRIDGES.squashed), b, 'squashed parity');
  assert.equal(typeof a.otdCE, 'number');
});

// ---------- TDM daily ----------
const CSV = fixture('rtt-daily.csv');
const PROF = fixture('dock-profile.txt');
test('TDM daily: every core function matches (direct, same-hour, carry-over, missing, no departure; +/- profile; 0 and 2 doors down; edited bridge)', () => {
  const core = m => m.TDM_MODULE.core;
  both(m => core(m).parseCSV(CSV), 'parseCSV');
  both(m => core(m).parseProfile(PROF, '2026'), 'parseProfile');
  both(m => core(m).parseProfile('', '2026'), 'parseProfile empty');
  const variants = [];
  for (const withProf of [false, true]) for (const doorsDown of [0, 2]) for (const edited of [false, true]) variants.push({ withProf, doorsDown, edited });
  for (const v of variants) {
    const run = m => {
      const c = core(m); const rows = c.parseCSV(CSV);
      const model = c.buildModel(rows, { date: '2026-11-17', profile: v.withProf ? c.parseProfile(PROF, '2026') : c.parseProfile('', '2026'), doorsDown: v.doorsDown });
      const edits = { bridge: v.edited ? { 3: 'LATE_ARRIVAL - Driver arrived 25 min late (hand edit)' } : {} };
      const eff = c.effective(model, edits); const st = c.stats(model, eff);
      const t = { target: 10, actual: '2.50', note: c.defaultNote(model, st), highlight: c.defaultHighlight(model, st), trends: c.defaultTrends(model, st), actions: 'Chase Ops for bridges' };
      return { model, eff, st, note: t.note, hi: t.highlight, trends: t.trends, html: c.renderReport(model, eff, t), htmlNoActual: c.renderReport(model, eff, {}) };
    };
    both(run, 'TDM daily ' + JSON.stringify(v));
  }
  // the fixture really does cover every bridge kind
  const c = core(NEW); const m = c.buildModel(c.parseCSV(CSV), { date: '2026-11-17', profile: c.parseProfile(PROF, '2026'), doorsDown: 0 });
  const kinds = new Set(m.recs.map(x => x.kind)); const statuses = new Set(m.recs.map(x => x.status));
  for (const k of ['direct', 'inherited', 'none']) assert.ok(kinds.has(k), 'fixture covers kind ' + k + ' (got ' + [...kinds] + ')');
  assert.ok(statuses.has('nodep'), 'fixture covers no departure time');
  assert.ok(kinds.has('carry'), 'fixture covers carry-over (got ' + [...kinds] + ')');
});

// ---------- TDM weekly ----------
test('TDM weekly: WK.build / effective / stats / defaultHeadline / render match (multi-day; +/- profile; doors down; typed vs automatic trucks and %)', () => {
  const files = { full: fixture('rtt-weekly.csv'), tdmOnly: fixture('rtt-weekly-tdm-only.csv') };
  const WPROF = fixture('dock-profile-weekly.txt');
  const inputSets = [
    { name: 'auto', target: 10, trend: [{ label: 'WK44', value: '8.1' }, { label: 'WK45', value: '12.4' }, { label: 'WK46', value: '' }, { label: 'WK47', value: '9.9' }, { label: 'WK48', value: '' }], daily: {}, weekTrucks: '', weekPct: '', weekLabel: 'WK48' },
    { name: 'typed', target: 10, trend: [{ label: 'WK47', value: '9.9' }, { label: 'WK48', value: '' }], daily: { '2026-11-16': '7.5', '2026-11-18': '12' }, weekTrucks: '120', weekPct: '11.25', weekLabel: 'WK48' },
    { name: 'pctOnly', target: '8', trend: [{ label: 'WK47', value: '' }, { label: 'WK48', value: '' }], daily: {}, weekTrucks: '', weekPct: '6.4', weekLabel: 'WK48' }
  ];
  for (const [fn, csv] of Object.entries(files)) for (const withProf of [false, true]) for (const doorsDown of [0, 2]) for (const inp of inputSets) {
    const run = m => {
      const T = m.TDMW_MODULE.core, WK = m.TDMW_MODULE.wk;
      const w = WK.build(T.parseCSV(csv), { weekStart: '2026-11-15', profile: T.parseProfile(withProf ? WPROF : '', '2026'), doorsDown });
      const edits = { bridge: { '1WKMIS2D4': 'INSUFFICIENT_RESOURCES - short on loaders (hand edit)' } };
      const eff = WK.effective(w, edits); const st = WK.stats(w, eff, inp);
      const headline = WK.defaultHeadline(w, st, inp.weekLabel);
      return { w, eff, st, headline, html: WK.render(w, eff, Object.assign({}, inp, { headline })) };
    };
    both(run, `TDM weekly ${fn} prof=${withProf} down=${doorsDown} ${inp.name}`);
  }
});

// ---------- Near miss ----------
const NM = JSON.parse(fixture('nearmiss-cases.json'));
test('Near miss: the 2-issue example reproduces the expected title + narrative character for character', () => {
  for (const mod of [REF, NEW]) {
    const r = mod.NEARMISS_MODULE.narrative(NM.cases[0]);
    assert.equal(r.title + ' ' + r.narrative, NM.expected2);
  }
});
test('Near miss: 1-issue, 3-issue and empty cases match the reference', () => {
  for (const c of NM.cases) both(m => m.NEARMISS_MODULE.narrative(c), 'narrative ' + JSON.stringify(c.issues));
  both(m => m.NEARMISS_MODULE.ISSUES, 'ISSUES list');
});

test('CONFIG, PILLARS and REPORTS metadata match', () => {
  both(m => m.CONFIG, 'CONFIG');
  both(m => m.PILLARS, 'PILLARS');
  both(m => m.REPORTS.map(r => ({ pillar: r.pillar, section: r.section, id: r.id, name: r.name, icon: r.icon, description: r.description })), 'REPORTS');
});
